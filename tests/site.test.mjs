import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';

globalThis.window ??= {};
window.Papa ??= createRequire(import.meta.url)('../js/vendor/papaparse.min.js');
const { checkSeasons, shortSeason } = await import('../js/services/seasons.js');
const { locateSeasonSheet } = await import('../js/services/sheet-layout.js');
const { withoutBirthdays } = await import('../js/services/fetch-csv.js');
const { escapeHtml, formatDisplayDate, parseDate, parseGoalscorers } = await import('../js/core/helpers.js');
const { seasonRows } = await import('./fixture.mjs');

test('the list of seasons has no mistakes', () => assert.deepEqual(checkSeasons(), []));
test('mistakes in the list of seasons are found', () => {
    assert.equal(checkSeasons([{ season: '2026-2028', sheet: '1', stats: '2' }]).length, 1);
    assert.equal(checkSeasons([{ season: '2026-2027', sheet: '1' }]).length, 1);
    assert.equal(checkSeasons([{ season: '2026-2027', sheet: '1', stats: '2' }, { season: '2025-2026', sheet: '1' }]).length, 1);
    assert.equal(checkSeasons([{ season: '2025-2026', sheet: '1', stats: '2' }, { season: '2026-2027', sheet: '3' }]).length, 1);
});
test('short season', () => assert.equal(shortSeason('2026-2027'), "'26-'27"));

test('season sheet is found by its titles', () => {
    const layout = locateSeasonSheet(seasonRows());
    assert.deepEqual(layout.matchCols, { first: 5, last: 9 });
    assert.deepEqual(layout.playerRows, { first: 2, last: 10 });
    assert.deepEqual(layout.goldenShoe, [21, 10]);
    assert.equal(layout.matchRows.sponsorName, -1);
});

test('birthdays never reach data/, scores and dates do', () => {
    assert.equal(withoutBirthdays('Jan,12/3,"4/11/2001",3-1\nPiet,1/12\r\n'), 'Jan,,,3-1\nPiet,\r\n');
    assert.equal(withoutBirthdays('13 Sep 2026,13-09-2026,0.17'), '13 Sep 2026,13-09-2026,0.17');
});

test('goalscorers', () => {
    assert.deepEqual(parseGoalscorers('Jan Test (x2);\nPiet Proef'), [{ player: 'Jan Test', goals: 2 }, { player: 'Piet Proef', goals: 1 }]);
    assert.deepEqual(parseGoalscorers('/'), []);
});
test('dates in English and Dutch', () => {
    assert.equal(formatDisplayDate('07 Mar 2027'), '7 mrt');
    assert.equal(parseDate('9 June 2023').getMonth(), 5);
    assert.equal(parseDate('9 okt 2023').getMonth(), 9);
});
test('sheet text is shown as text', () => assert.equal(escapeHtml('<b>"x"</b>'), '&lt;b&gt;&quot;x&quot;&lt;/b&gt;'));

test('one season is read from its sheet', async () => {
    const { fetchSeason } = await import('../js/services/data-service.js');
    globalThis.fetch = async () => new Response(window.Papa.unparse(seasonRows()));

    const { matches, players, stats, goldenShoe } = await fetchSeason('2026-2027');
    assert.deepEqual(matches.map(m => [m.title, m.score, m.result, m.dateTime.displayDate]), [
        ['Dynamo Beirs vs FC Alfa', '3-1', 'winst', '13 sep'],
        ['FC Beta vs Dynamo Beirs', '2-0', 'verlies', '20 sep'],
        ['Dynamo Beirs vs VK Gamma', '1-1', 'gelijk', '4 okt']
    ]);
    assert.deepEqual(players.map(p => [p.name, p.position, p.goals]), [['Piet Proef', 'attacker', 2], ['Jan Test', 'goalkeeper', 0]]);
    assert.deepEqual(stats, { matches: 3, wins: 1, draws: 1, losses: 1, goalsFor: 4, goalsAgainst: 4 });   // own goal included
    assert.deepEqual(goldenShoe, { gold: '?', silver: '?', bronze: '?' });
});

test('a match stays on the site until its score is known', async () => {
    const { readCurrentSeason } = await import('../js/services/data-service.js');
    const at = (day, hour, minute = 0, result = '') => {
        const rows = seasonRows();
        rows.find(row => row[1] === 'GEBEURTENIS')[8] = result;   // the match of 15 May 2027 at 19:30
        const { upcoming, past, recent } = readCurrentSeason(rows, new Date(2027, 4, day, hour, minute).getTime());
        return [upcoming.length, past.length, recent.length];
    };
    assert.deepEqual(at(15, 10), [1, 3, 3]);      // match day
    assert.deepEqual(at(15, 20), [1, 3, 3]);      // being played
    assert.deepEqual(at(15, 21, 15), [0, 3, 4]);  // over: waiting for the score
    assert.deepEqual(at(29, 10), [0, 3, 4]);
    assert.deepEqual(at(30, 10), [0, 3, 3]);      // two weeks later: given up
    assert.deepEqual(at(15, 21, 15, 'Winst'), [0, 3, 4]);  // result without a score: still waiting
    assert.deepEqual(at(15, 22, 0, 'Afgelast'), [1, 3, 3]);
    assert.deepEqual(at(16, 10, 0, 'Afgelast'), [0, 3, 3]);
});

test('names keep their accents', async () => {
    const { formatName } = await import('../js/core/helpers.js');
    assert.deepEqual(['JÜRGEN PEETERS', 'ÉMILE D\'HAENE', 'JAN-PIET DE TEST'].map(formatName), ['Jürgen Peeters', 'Émile D\'Haene', 'Jan-Piet De Test']);
});

test('calendar', async () => {
    const { buildAgenda } = await import('../scripts/agenda.mjs');
    const { readCurrentSeason } = await import('../js/services/data-service.js');
    const agenda = edit => {
        const rows = seasonRows();
        edit?.(rows);
        return buildAgenda(readCurrentSeason(rows).all);
    };
    const text = agenda();
    assert.equal(text.match(/BEGIN:VEVENT/g).length, 4);
    assert.match(text, /DTSTART;TZID=Europe\/Brussels:20270515T193000\r\nDTEND;TZID=Europe\/Brussels:20270515T211500\r\nSUMMARY:FC Alfa - Dynamo Beirs\r\nLOCATION:Weidehof/);
    assert.match(text, /SUMMARY:Dynamo Beirs - FC Alfa \(3-1\)/);
    assert.equal(agenda(), text);   // same matches, same file: no commit

    const uids = t => [...t.matchAll(/UID:(.*)/g)].map(m => m[1]).sort();
    assert.equal(new Set(uids(text)).size, 4);
    assert.deepEqual(uids(agenda(rows => { rows[2][8] = '22 May 2027'; })), uids(text));   // moved: same appointment

    const off = agenda(rows => { rows[14][8] = 'Afgelast'; rows[4][8] = 'Zaal één, ' + 'é'.repeat(80); });
    assert.match(off, /DTSTART;VALUE=DATE:20270515\r\nDTEND;VALUE=DATE:20270516\r\nSUMMARY:Afgelast: FC Alfa/);
    assert.match(off, /LOCATION:Zaal één\\, /);
    assert.ok(off.split('\r\n').every(line => Buffer.byteLength(line) <= 75));
});

test('calendar: two matches against the same team never swap places', async () => {
    const { agendaMatches, buildAgenda } = await import('../scripts/agenda.mjs');
    const twoAway = (first, second) => {
        const rows = seasonRows();
        [rows[2][5], rows[5][5]] = [first, 'Uit'];   // both FC Alfa, both away
        rows[2][8] = second;
        return agendaMatches([{ season: '2026-2027' }], () => rows);
    };
    const days = text => Object.fromEntries([...text.replace(/\r\n /g, '').matchAll(/UID:26-27-uit-fc-alfa-(\d)@.*?DTSTART[^:]*:(\d{8})/gs)].map(m => [m[1], m[2]]));

    const text = buildAgenda(twoAway('13 Sep 2026', '15 May 2027'));
    assert.deepEqual(days(text), { 1: '20260913', 2: '20270515' });
    assert.equal(buildAgenda(twoAway('13 Sep 2026', '15 May 2027'), text), text);

    const moved = buildAgenda(twoAway('13 Sep 2026', '6 Sep 2026'), text);   // the second one is now the first
    assert.deepEqual(days(moved), { 1: '20260913', 2: '20260906' });
    assert.deepEqual(days(buildAgenda(twoAway('13 Sep 2026', '15 May 2027'), moved)), days(text));   // and back

    const one = buildAgenda(twoAway('13 Sep 2026', '15 May 2027').slice(1), text);   // the first one is dropped
    assert.deepEqual(days(one), { 2: '20270515' });
    assert.deepEqual(days(buildAgenda(twoAway('13 Sep 2026', '15 May 2027'), one)), { 2: '20270515', 3: '20260913' });
});

test('calendar: matches of the previous season stay', async () => {
    const { agendaMatches, buildAgenda } = await import('../scripts/agenda.mjs');
    const seasons = [{ season: '2027-2028' }, { season: '2026-2027' }, { season: '2025-2026' }];
    const agenda  = next => agendaMatches(seasons, season => { assert.notEqual(season, '2025-2026'); return season === '2027-2028' ? next : seasonRows(); });

    const before = buildAgenda(agendaMatches(seasons.slice(1), () => seasonRows()));
    assert.equal(buildAgenda(agenda(seasonRows()), before), before);   // the new sheet is still a copy of the old one

    const next = seasonRows();
    next[2].splice(5, 4, '12 Sep 2027', '19 Sep 2027', '3 Oct 2027', '14 May 2028');
    const after  = buildAgenda(agenda(next), before);
    const events = text => text.split('BEGIN:VEVENT').slice(1).map(e => e.split('END:VEVENT')[0]);
    assert.equal(events(after).length, 8);
    assert.deepEqual(events(after).slice(0, 4), events(before));
    assert.equal(new Set(after.match(/UID:.*/g)).size, 8);
});

test('shared links find their match and player', async () => {
    const { matchKey, findMatch, findPlayer } = await import('../js/core/share.js');
    const match = (date, isHome = true) => ({ title: isHome ? 'Dynamo Beirs vs Fam. Maës' : 'Fam. Maës vs Dynamo Beirs', isHome, dateTime: { date } });

    assert.equal(matchKey(match('9 June 2026')), '2026-06-09-thuis-fam-maes');
    assert.equal(matchKey(match('09-06-2026')), '2026-06-09-thuis-fam-maes');   // same link from both sheets

    const matches = [match('10-01-2026'), match('24-01-2026', false), match('09-05-2026'), match('10-01-2027')];
    assert.equal(findMatch(matches, '2026-05-09-thuis-fam-maes'), matches[2]);
    assert.equal(findMatch(matches, '2026-01-20-thuis-fam-maes'), matches[0]);   // moved
    assert.equal(findMatch(matches, '2024-01-20-thuis-fam-maes'), null);
    assert.equal(findMatch(matches, 'onzin'), null);
    assert.equal(findPlayer([{ name: 'Jan Tést' }], 'jan-test').name, 'Jan Tést');
});

test('links to a match or player on this site open a window', async t => {
    const { sharedTarget } = await import('../js/core/share.js');
    window.location = new URL('https://dynamo-beirs.github.io/');
    t.after(() => { delete window.location; });

    assert.deepEqual(sharedTarget('/html/players.html?speler=jan-test'), { type: 'speler', key: 'jan-test' });
    assert.deepEqual(sharedTarget('/html/matches.html?wedstrijd=2026-06-09-thuis-fam-maes'), { type: 'wedstrijd', key: '2026-06-09-thuis-fam-maes' });
    assert.equal(sharedTarget('/html/players.html'), null);
    assert.equal(sharedTarget('https://example.com/?speler=jan-test'), null);
});

test('head to head counts every match against one opponent', async () => {
    const { headToHead } = await import('../js/core/helpers.js');
    const match = (opponent, isHome, score, result) => ({ title: isHome ? `Dynamo Beirs vs ${opponent}` : `${opponent} vs Dynamo Beirs`, isHome, score, result });
    const matches = [match('FC Alfa', true, '3-1', 'winst'), match('FC Beta', true, '0-4', 'verlies'), match('FC alfa', false, '2-2', 'gelijk'), match('FC Alfa', false, '5-0', 'verlies')];

    const { matches: found, ...totals } = headToHead(matches, 'FC Alfa');
    assert.deepEqual(totals, { won: 1, drawn: 1, lost: 1, scored: 5, conceded: 8 });
    assert.deepEqual(found, [matches[0], matches[2], matches[3]]);
    assert.equal(headToHead(matches, 'FC Gamma').matches.length, 0);
});

test('milestones: close to one, or reached in the last match', async () => {
    const { findMilestones } = await import('../js/components/milestones.js');
    const player = (name, gamesTotal, goalsTotal, played = false, goals = 0) => ({ name, gamesTotal, goalsTotal, lastMatch: { played, goals } });
    const found  = players => findMilestones(players).map(m => [m.name, m.kind.many, m.mark, m.left]);

    assert.deepEqual(found([player('Ver Weg', 71, 21)]), []);
    assert.deepEqual(found([player('Bijna', 97, 9)]), [['Bijna', 'doelpunten', 10, 1], ['Bijna', 'wedstrijden', 100, 3]]);
    assert.deepEqual(found([player('Bereikt', 50, 11, true, 2)]), [['Bereikt', 'wedstrijden', 50, 0], ['Bereikt', 'doelpunten', 10, 0]]);
    assert.deepEqual(found([player('Al langer', 50, 10)]), []);
    assert.deepEqual(found([player('Nieuw', 0, 0)]), []);
    assert.equal(found(Array.from({ length: 9 }, (_, i) => player(`Speler ${i}`, 24, 0))).length, 6);
});

test('what a player did in the last match', async () => {
    const { readCurrentPlayers } = await import('../js/services/data-service.js');
    const rows = seasonRows();
    rows[14][7] = '';                  // the third match has no result yet, so the second is the last one
    rows[7][6]  = 'FALSE';
    rows[18][6] = 'PIET PROEF (x2)';

    const last = Object.fromEntries(readCurrentPlayers(rows).map(p => [p.name, p.lastMatch]));
    assert.deepEqual(last, { 'Jan Test': { played: false, goals: 0 }, 'Piet Proef': { played: true, goals: 2 } });
});

test('matches in which a player scored', async () => {
    const { scoringRecord } = await import('../js/core/helpers.js');
    const match   = (opponent, ...scorers) => ({ opponent, goalscorers: scorers.map(([player, goals]) => ({ player, goals })) });
    const matches = [match('FC Alfa', ['Piet Proef', 2]), match('FC Beta', ['Jan Test', 1]), match('FC Alfa', ['PIET PROEF', 1], ['Jan Test', 1]), match('FC Gamma', ['Piet Proef', 1])];

    const piet = scoringRecord(matches, 'PIET PROEF');
    assert.deepEqual(piet.matches.map(m => [m.match.opponent, m.goals]), [['FC Alfa', 2], ['FC Alfa', 1], ['FC Gamma', 1]]);
    assert.deepEqual([piet.favourites, piet.most], [['FC Alfa'], 3]);
    assert.deepEqual(scoringRecord(matches, 'Jan Test').favourites, ['FC Beta', 'FC Alfa']);
    assert.deepEqual(scoringRecord(matches, 'Niemand'), { matches: [], favourites: [], most: 0 });
});

test('all-time players with their numbers per season', async () => {
    const { readAllTimePlayers } = await import('../js/services/data-service.js');
    const { allTimePlayerRows }  = await import('./fixture.mjs');
    const players = readAllTimePlayers(allTimePlayerRows());
    assert.deepEqual(players.map(p => [p.name, p.seasons]), [
        ['PIET PROEF', [{ season: "'26-'27", matches: 3, goals: 2 }]],
        ['JAN TEST',   [{ season: "'26-'27", matches: 3, goals: 0 }]]
    ]);
});

test('on this day: matches of past years on the same date', async () => {
    const { findOnThisDay } = await import('../js/components/on-this-day.js');
    const match   = (date, score = '1-0') => ({ dateTime: { date }, score, result: score && 'winst' });
    const matches = [match('08-02-2027'), match('09-02-2026'), match('08-02-2024'), match('08-02-2026'), match('08-02-2025', ''), match('02-08-2025')];
    const found   = findOnThisDay(matches, new Date(2027, 1, 8, 23, 30));
    assert.deepEqual(found.map(f => [f.match.dateTime.date, f.years]), [['08-02-2026', 1], ['08-02-2024', 3]]);
});

test('a returning visitor sees the newest data that is on the site', async t => {
    const url    = 'https://docs.google.com/pub?gid=1&output=csv';
    const store  = new Map();
    const before = globalThis.fetch;
    globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) };
    t.after(() => { globalThis.fetch = before; delete globalThis.localStorage; });

    let visits = 0;
    const visit = async ({ snapshot, google, hoursLater = 0 }) => {
        for (const [key, value] of store) {
            const entry = JSON.parse(value);
            store.set(key, JSON.stringify({ ...entry, timestamp: entry.timestamp - hoursLater * 3600 * 1000 }));
        }
        globalThis.fetch = async u => {
            const text = String(u).includes('/data/') ? snapshot : google;
            if (text === 'never') return new Promise(() => {});
            if (text === null) throw new Error('offline');
            return new Response(text);
        };
        const { fetchCsvCached } = await import(`../js/services/fetch-csv.js?visit=${++visits}`);   // a new page
        const shown = await fetchCsvCached(url);
        await new Promise(resolve => setTimeout(resolve, 20));   // the check with Google
        return shown;
    };

    assert.equal(await visit({ snapshot: 'old', google: 'old' }), 'old', 'first visit');
    assert.equal(await visit({ snapshot: 'new', google: 'new', hoursLater: 2 }), 'new', 'snapshot renewed since');
    assert.equal(await visit({ snapshot: 'new', google: 'newest', hoursLater: 2 }), 'new', 'snapshot not renewed yet');
    assert.equal(await visit({ snapshot: 'new', google: 'newest', hoursLater: 2 }), 'newest', 'never back to an older snapshot');
    assert.equal(await visit({ snapshot: null, google: null, hoursLater: 2 }), 'newest', 'offline');
    assert.equal(await visit({ snapshot: 'never', google: null, hoursLater: 2 }), 'newest', 'slow connection');
});

test('all matches: one without a score only counts for its own link', async t => {
    const before = globalThis.fetch;
    t.after(() => { globalThis.fetch = before; });
    const header = ['', 'Tegenstander', 'Datum', 'Tijd', 'Stadion', 'Home/Away', 'D +', 'D -', 'Doelpuntenmakers'];
    const row    = (date, us, them) => ['', 'FC Test', date, '10:00', 'Veld', 'Uit', us, them, ''];
    globalThis.fetch = async () => new Response(window.Papa.unparse([header, row('18-10-2025', '7', '1'), row('17-01-2026', '', '')]));

    const { fetchAllMatches, fetchAllPastMatches } = await import('../js/services/data-service.js');
    const { findMatch } = await import('../js/core/share.js');
    assert.deepEqual((await fetchAllMatches()).map(m => m.score), ['1-7']);
    const linked = findMatch(await fetchAllPastMatches(), '2026-01-17-uit-fc-test');
    assert.deepEqual([linked.dateTime.date, linked.dateTime.time, linked.score], ['17-01-2026', 'Niet gespeeld', null]);
});

test('graphs leave out a season without matches', async t => {
    const before = globalThis.fetch;
    t.after(() => { globalThis.fetch = before; });
    const { default: fs } = await import('node:fs');
    const rows = window.Papa.parse(fs.readFileSync(new URL('../data/gid-39583142.csv', import.meta.url), 'utf8')).data;
    const max  = rows.findIndex(r => r[1] === 'MAX');
    rows.splice(max, 0, ['', "'98-'99", ...Array(8).fill('0'), '#DIV/0!', '#DIV/0!', '#DIV/0!', '0', '#N/A', '#N/A']);
    globalThis.fetch = async () => new Response(window.Papa.unparse(rows));

    const { fetchSeasonOverview } = await import('../js/services/data-service.js');
    const labels = (await fetchSeasonOverview()).map(s => s.seasonLabel);
    assert.ok(labels.includes("'25-'26"));
    assert.ok(!labels.includes("'98-'99"));
});

test('html that a script fetches has a version in every page', () => {
    for (const page of ['index.html', '404.html', 'html/players.html']) {
        const { imports } = JSON.parse(fs.readFileSync(page, 'utf8').match(/<script type="importmap">(.+?)<\/script>/)[1]);
        for (const file of ['layout/footer', 'components/modals/match-modal', 'components/modals/player-modal', 'components/modals/stat-modal']) {
            assert.match(imports[`/html/${file}.html`] ?? '', /\.html\?v=[0-9a-f]{8}$/, `${page}: ${file}`);
        }
    }
});
