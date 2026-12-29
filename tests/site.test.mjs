import assert from 'node:assert/strict';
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
