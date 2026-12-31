#!/usr/bin/env node
/**
 * scripts/check-sheets.mjs: looks for mistakes in the Google Sheets
 *
 * Only warns: it never changes a sheet and never stops the site or a workflow.
 * Reads the copy in data/, so run scripts/snapshot.mjs first for the newest data.
 *
 *   node scripts/check-sheets.mjs                    show the findings
 *   node scripts/check-sheets.mjs --report <file>    also write them as JSON for sheet-issue.mjs
 *
 *   ... --unpublished <file>                         list of snapshot.mjs: tabs that Google no longer gives
 *
 * The findings are in Dutch and point to a cell. They name no players: the report is public.
 */

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

globalThis.window ??= {};
window.Papa ??= createRequire(import.meta.url)('../js/vendor/papaparse.min.js');

const { NATIONALITY_MAP, parseCsvRows, parseDDMMYYYY, SHEET_URLS, seasonSheetUrl } = await import('../js/services/data-service.js');
const { SEASONS, shortSeason } = await import('../js/services/seasons.js');
const { locateAllTimePlayers, locateHeader, locateSeasonBlock, locateSeasonOverview, locateSeasonSheet, readTotals } = await import('../js/services/sheet-layout.js');
const { monthIndex, parseDate, parseGoalscorers, POSITION_CODE_MAP } = await import('../js/core/helpers.js');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DAY  = 24 * 60 * 60 * 1000;

/** Time to fill in a match before its missing score or scorers count as a mistake. */
const GRACE_DAYS = 2;

/** Players can be ticked as present this long before a match; earlier it is a leftover of the previous season. */
const TICK_DAYS = 7;

/** With more differences than this in one season, ALL TIME gets one finding for the whole column. */
const MAX_PER_SEASON = 5;

/** Texts in GEBEURTENIS for a match that was not played; the site shows them instead of the time. */
const NOT_PLAYED = ['afgelast', 'uitgesteld', 'geannuleerd', 'geschrapt', 'gestaakt', 'niet gespeeld', 'forfait'];

const RESULT_OF  = (us, them) => (us > them ? 'winst' : us < them ? 'verlies' : 'gelijk');
const OWN_GOAL   = /^(eigen doelpunt|own ?goal|owngoal|og)$/i;
const TITLE_ROWS = /^(KEEPERS?|VERDEDIGERS?|MIDDENVELDERS?|AANVALLERS?|EXTERNEN|TOTAAL)\s*(\(\d+\))?$/i;

/* Helpers */

/** (73, 5) -> "F74", as Google Sheets shows it */
export function cellName(row, col) {
    let letters = '';
    for (let n = col + 1; n > 0; n = Math.floor((n - 1) / 26)) letters = String.fromCharCode(65 + (n - 1) % 26) + letters;
    return `${letters}${row + 1}`;
}

const isNumber = cell => /^[+-]?\d+([.,]0+)?$/.test(cell ?? '');   // "3.00" is only another cell format
const isClock  = cell => /^([01]?\d|2[0-3]):[0-5]\d$/.test(cell);
const isPresent = cell => /^(true|waar)$/i.test(cell ?? '');
const toCount  = cell => Math.abs(parseInt(cell, 10)) || 0;   // losses and goals against can be written as -3

/** Same day in "13 Sep 2026" and "13-09-2026" */
const dayKey = time => { const d = new Date(time); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };

const isPlayerName = name => Boolean(name) && !/^[/\\]$/.test(name) && !TITLE_ROWS.test(name);

/* Season sheets */

function readSeason(rows) {
    const layout = locateSeasonSheet(rows);
    const { matchCols, matchRows } = layout;
    const matches = [];

    for (let col = matchCols.first; col <= matchCols.last; col++) {
        const cell  = Object.fromEntries(Object.keys(matchRows).map(key => [key, rows[matchRows[key]]?.[col] ?? '']));
        if (!cell.opponent && !cell.date) continue;

        const where = key => cellName(matchRows[key], col);
        const validDate = /^\d{1,2} [a-z]{3,}\.? \d{4}$/i.test(cell.date) && monthIndex(cell.date.split(' ')[1]) !== undefined;
        const played    = ['winst', 'gelijk', 'verlies'].includes(cell.result.toLowerCase());
        matches.push({ ...cell, col, where, validDate, played,
            day: validDate ? parseDate(cell.date).getTime() : null,
            us: parseInt(cell.goalsFor, 10), them: parseInt(cell.goalsAgainst, 10) });
    }
    return { rows, layout, matches, players: readPlayers(rows, layout, matches) };
}

/** Regular players and guests, with their matches and goals counted from the matches themselves */
function readPlayers(rows, { matchRows, playerRows, playerCols }, matches) {
    const goalsOf = new Map();
    matches.filter(m => m.played).flatMap(m => parseGoalscorers(m.goalscorers)).forEach(({ player, goals }) => {
        goalsOf.set(player.toLowerCase(), (goalsOf.get(player.toLowerCase()) ?? 0) + goals);
    });

    const players = [];
    for (let r = playerRows.first; r < matchRows.result; r++) {
        const name = rows[r][playerCols.name];
        if (!isPlayerName(name)) continue;
        players.push({
            r, name, isRegular: r <= playerRows.last,
            position: POSITION_CODE_MAP[rows[r][playerCols.position]?.toUpperCase()],
            goals:    goalsOf.get(name.toLowerCase()) ?? 0,
            matches:  matches.filter(m => isPresent(rows[r][m.col])).length,
        });
    }
    return players;
}

function checkSeason({ rows, layout, matches, players }, season, { now, isCurrent }, add) {
    const [startYear] = season.split('-').map(Number);
    const { playerCols } = layout;
    const firstTick  = m => cellName(players[0]?.r ?? 0, m.col);
    const isAttended = m => players.some(p => isPresent(rows[p.r][m.col]));
    const names = { date: 'datum', time: 'tijd', stadium: 'stadion', homeAway: 'H/A', opponent: 'tegenstander' };

    for (const m of matches) {
        const label = m.opponent ? `Wedstrijd tegen ${m.opponent}` : `Wedstrijd op ${m.date}`;

        // Without one of these the site leaves the match out
        for (const key of Object.keys(names)) {
            if (!m[key]) add(`${label}: ${names[key]} ontbreekt, de wedstrijd staat daardoor niet op de site`, m.where(key));
        }
        if (m.homeAway && !/^(thuis|uit)$/i.test(m.homeAway)) add(`${label}: H/A is "${m.homeAway}" in plaats van Thuis of Uit`, m.where('homeAway'));
        if (m.date && !m.validDate) add(`${label}: de datum "${m.date}" is onduidelijk (voorbeeld: 13 Sep 2026)`, m.where('date'));
        if (m.validDate) {
            const date = new Date(m.day);
            const seasonStart = date.getMonth() >= 6 ? date.getFullYear() : date.getFullYear() - 1;
            if (seasonStart !== startYear) add(`${label}: de datum ${m.date} valt buiten seizoen ${season}`, m.where('date'));
        }

        if (m.time && !isClock(m.time)) add(`${label}: de tijd "${m.time}" is onduidelijk (voorbeeld: 09:30)`, m.where('time'));
        if (m.result && !m.played && !NOT_PLAYED.includes(m.result.toLowerCase())) {
            add(`${label}: "${m.result}" is geen gekend resultaat (Winst, Gelijk, Verlies, Afgelast of Uitgesteld), tikfout?`, m.where('result'));
        }

        // Two played matches on one day can be right; as long as one has to be played it is probably a copied date
        const isOn = x => !x.result || x.played;   // not cancelled
        const twin = matches.find(x => x.col < m.col && x.day !== null && x.day === m.day && isOn(x));
        if (twin && isOn(m) && !(m.result && twin.result)) {
            add(`${label}: valt op dezelfde dag als die tegen ${twin.opponent} (${m.date}). Klopt de datum?`, m.where('date'));
        }

        if (m.day > now) {
            const filled = m.played ? 'result' : ['goalsFor', 'goalsAgainst', 'goalscorers'].find(key => /[^\s/]/.test(m[key]));
            if (filled) add(`${label} (${m.date}): wordt nog gespeeld, maar heeft al een uitslag. Vergeten leeg te maken, of een foute datum?`, m.where(filled));
            else if (m.day - now > TICK_DAYS * DAY && isAttended(m)) add(`${label} (${m.date}): wordt nog gespeeld, maar er zijn al spelers aangevinkt als aanwezig`, firstTick(m));
        }

        // The sheet may still be in the middle of being filled in
        if (m.day !== null && now - m.day < GRACE_DAYS * DAY) continue;

        if (!m.result) {
            if (m.day !== null) add(`${label} (${m.date}): nog geen resultaat ingevuld`, m.where('result'));
            continue;
        }
        if (!m.played) continue;   // "Afgelast", "Uitgesteld"

        if (isNaN(m.us) || isNaN(m.them)) {
            add(`${label} (${m.date}): de score ontbreekt`, m.where(isNaN(m.us) ? 'goalsFor' : 'goalsAgainst'));
            continue;
        }
        if (RESULT_OF(m.us, m.them) !== m.result.toLowerCase()) {
            add(`${label} (${m.date}): "${m.result}" past niet bij de score ${m.us}-${m.them}`, m.where('result'));
        }
        const goals = parseGoalscorers(m.goalscorers).reduce((sum, s) => sum + s.goals, 0);
        if (goals !== m.us) {
            add(`${label} (${m.date}): ${m.us} doelpunten voor, maar ${goals} bij de doelpuntenmakers`, m.where('goalscorers'));
        }
    }

    checkSponsors(matches, add);

    /* Players */
    const isFilledIn = m => m.played && m.day !== null && now - m.day >= GRACE_DAYS * DAY;
    const listed     = new Map();
    for (const p of players) {
        const key = p.name.toLowerCase();
        if (listed.has(key)) add('Een speler staat twee keer in de lijst', cellName(p.r, playerCols.name));
        listed.set(key, p);

        if (p.isRegular && !p.position) {
            add('Een speler heeft geen geldige positie (GK, VER, MID of AAN) en staat daardoor niet op de site', cellName(p.r, playerCols.position));
        }
        const nationality = rows[p.r][playerCols.nationality];
        if (isCurrent && p.isRegular && !NATIONALITY_MAP[nationality?.toUpperCase()]) {
            add(`Een speler heeft ${nationality ? 'een onbekende' : 'geen'} nationaliteit en staat daardoor zonder vlag op de site (gekend: ${Object.keys(NATIONALITY_MAP).join(', ')})`,
                cellName(p.r, playerCols.nationality));
        }
        const counts = [['goals', p.goals, 'doelpunten', 'bij de doelpuntenmakers'], ['matches', p.matches, 'wedstrijden', 'keer aangevinkt als aanwezig']];
        for (const [col, expected, what, where] of counts) {
            const cell = rows[p.r][playerCols[col]];
            if (isNumber(cell) ? toCount(cell) === expected : !expected && !p.isRegular) continue;
            add(`Een speler heeft ${cell || 'geen aantal'} ${what} in de spelerslijst, maar ${expected} ${where}`, cellName(p.r, playerCols[col]));
        }
    }

    for (const m of matches.filter(isFilledIn)) {
        const label = `Wedstrijd tegen ${m.opponent} (${m.date})`;
        if (!isAttended(m)) { add(`${label}: niemand is aangevinkt als aanwezig`, firstTick(m)); continue; }

        for (const { player } of parseGoalscorers(m.goalscorers)) {
            const p = listed.get(player.toLowerCase());
            if (p && !isPresent(rows[p.r][m.col])) add(`${label}: een doelpuntenmaker is niet aangevinkt als aanwezig`, cellName(p.r, m.col));
        }
    }
    const unknown = new Set();   // one finding per name
    for (const m of matches.filter(m => m.played)) {
        for (const { player } of parseGoalscorers(m.goalscorers)) {
            const key = player.toLowerCase();
            if (OWN_GOAL.test(player) || listed.has(key) || unknown.has(key)) continue;
            unknown.add(key);
            add(`Wedstrijd tegen ${m.opponent} (${m.date}): een doelpuntenmaker staat niet in de spelerslijst (tikfout?)`, m.where('goalscorers'));
        }
    }

    /* Golden shoe: "?" as long as the winners are not known */
    if (layout.goldenShoe) {
        const [row, col] = layout.goldenShoe;
        const known = new Set(players.map(p => simplify(p.name)));
        ['goud', 'zilver', 'brons'].forEach((place, i) => {
            const name = rows[row + i]?.[col];
            if (name && /[a-z]/i.test(name) && !known.has(simplify(name))) {
                add(`Gouden schoen: de naam bij ${place} staat niet in de spelerslijst (tikfout?)`, cellName(row + i, col));
            }
        });
    }

    /* Season totals in the sheet itself */
    const sum = totalsOf(matches);
    const statNames = { played: ['M', sum.M], wins: ['M+', sum['M+']], draws: ['M=', sum['M=']], losses: ['M-', sum['M-']], goalsAgainst: ['D-', sum['D-']] };
    for (const [key, [label, expected]] of Object.entries(statNames)) {
        const [r, c] = layout.stats[key];
        if (toCount(rows[r][c]) !== expected) add(`Totaal ${label} is ${rows[r][c] || 'leeg'}, maar de wedstrijden geven ${expected}`, cellName(r, c));
    }
}

function checkSponsors(matches, add) {
    for (const m of matches) {
        if (!m.sponsorName || /beschikbaar/i.test(m.sponsorName)) continue;
        for (const [key, what] of [['sponsorLogo', 'het logo'], ['sponsorUrl', 'de website']]) {
            if (!/^(https?:\/)?\//i.test(m[key])) {
                add(`Wedstrijd tegen ${m.opponent}: de link naar ${what} van de matchbalsponsor ontbreekt of klopt niet, de sponsor staat daardoor niet op de site`, m.where(key));
            }
        }
    }
}

function totalsOf(matches) {
    const played = matches.filter(m => m.played && !isNaN(m.us) && !isNaN(m.them));
    const count  = result => played.filter(m => m.result.toLowerCase() === result).length;
    return {
        'M': played.length, 'M+': count('winst'), 'M=': count('gelijk'), 'M-': count('verlies'),
        'D+': played.reduce((n, m) => n + m.us, 0), 'D-': played.reduce((n, m) => n + m.them, 0),
        'D±': played.reduce((n, m) => n + m.us - m.them, 0),
        'PTN': count('winst') * 3 + count('gelijk'),
        '🧱': played.filter(m => m.them === 0).length,
    };
}

/** The numbers with decimals, calculated from the totals; none without a match */
function averagesOf(totals) {
    const { M, PTN } = totals;
    return M ? { '%': PTN / (M * 3) * 100, 'D+/M': totals['D+'] / M, 'D-/M': totals['D-'] / M, '🧱/M': totals['🧱'] / M } : {};
}

/** Is this cell the number, rounded to the decimals it shows? Read as the site does: "3,42" would be 3 there. */
function sameAverage(cell, expected) {
    const decimals = cell.match(/[.,](\d+)/)?.[1].length ?? 0;
    return Math.abs(Math.abs(parseFloat(cell)) - expected) <= 0.5 * 10 ** -decimals + 1e-9;
}

/** Longest run of matches in a row, over the seasons, with one of these results */
function longestRun(matches, results) {
    let run = 0, longest = 0;
    for (const m of matches.filter(m => m.played && m.day !== null).sort((a, b) => a.day - b.day)) {
        run     = results.includes(m.result.toLowerCase()) ? run + 1 : 0;
        longest = Math.max(longest, run);
    }
    return longest;
}

function allTimeTotals(matches) {
    const scorers = matches.filter(m => m.played).flatMap(m => parseGoalscorers(m.goalscorers)).map(s => s.player.toLowerCase());
    return {
        ...totalsOf(matches),
        'Langste Winstreak':         longestRun(matches, ['winst']),
        'Langste Ongeslagen reeks':  longestRun(matches, ['winst', 'gelijk']),
        'Goalscorers':               new Set(scorers.filter(name => !OWN_GOAL.test(name))).size,
    };
}

/** "8 - 2 against X" has to be a match with the largest difference; with several of those any will do */
function checkLargest(rows, matches, add) {
    const get = readTotals(rows);
    for (const [label, result, what] of [['W', 'winst', 'grootste overwinning'], ['L', 'verlies', 'grootste nederlaag']]) {
        const margin = m => Math.abs(m.us - m.them);
        const those  = matches.filter(m => m.result.toLowerCase() === result && !isNaN(margin(m)));
        const most   = those.filter(m => margin(m) === Math.max(...those.map(margin)));
        const score  = get(label).replace(/\s/g, ''), opponent = get('VS', label);
        if (most.length && !most.some(m => `${m.us}-${m.them}` === score && simplify(m.opponent) === simplify(opponent))) {
            add(`De ${what} is ${score || 'leeg'} tegen ${opponent || 'niemand'}, maar de seizoenssheet geeft ${most[0].us}-${most[0].them} tegen ${most[0].opponent}`);
        }
    }
}

/* Other sheets, compared with the season sheets */

/** Losses and goals against can be written as -3; for the goal difference the sign matters */
const sameTotal = (label, cell, expected) => (label === 'D±' ? parseInt(cell, 10) || 0 : toCount(cell)) === expected;

function checkTotals(rows, totals, extraLabels, add) {
    const get = readTotals(rows);
    extraLabels.forEach(label => (Array.isArray(label) ? get(...label) : get(label)));   // throws when a title is gone
    const wrong = Object.entries(totals).filter(([label, expected]) => !sameTotal(label, get(label), expected));
    wrong.forEach(([label, expected]) => add(`${label} is ${get(label) || 'leeg'}, maar de seizoenssheets geven ${expected}`));
    if (wrong.length) return;   // the averages follow from the totals

    for (const [label, expected] of Object.entries(averagesOf(totals))) {
        if (!extraLabels.includes(label)) continue;   // not on the site
        const value = get(label);
        if (!sameAverage(value, expected)) add(`${label} is ${value || 'leeg'}, maar de seizoenssheets geven ${expected.toFixed(2)}`);
    }
}

function checkOverview(rows, seasons, complete, add) {
    const { cols, labelCol, seasons: seasonRows, records, recordSeasons } = locateSeasonOverview(rows);
    const titles = { 'D±': 'D+/-', '🧱': 'CS' };   // other names in this sheet; PTN is not on the site
    for (const { season, matches } of seasons) {
        const label = shortSeason(season);
        const row   = seasonRows.find(r => r[labelCol].replace(/[="\s]/g, '') === label);
        if (!row) { add(`Seizoen ${label} ontbreekt, het staat daardoor niet in de grafieken van het archief`); continue; }

        let   isRight = true;
        for (const [key, expected] of Object.entries(totalsOf(matches))) {
            const title = titles[key] ?? key;
            const cell  = row[cols[title]];
            if (key !== 'PTN' && !sameTotal(key, cell, expected)) {
                isRight = false;
                add(`${label}: ${title} is ${cell || 'leeg'}, maar de seizoenssheet geeft ${expected}`, cellName(rows.indexOf(row), cols[title]));
            }
        }
        const averages = isRight ? averagesOf(totalsOf(matches)) : {};   // they follow from the totals
        for (const title of ['D+/M', 'D-/M']) {
            const cell = row[cols[title]];
            if (title in averages && !sameAverage(cell, averages[title])) {
                add(`${label}: ${title} is ${cell || 'leeg'}, maar de seizoenssheet geeft ${averages[title].toFixed(2)}`, cellName(rows.indexOf(row), cols[title]));
            }
        }
    }

    // The club records on the site: the highest number and its season (with a tie any of them will do)
    if (!complete) return;
    const played = seasons.map(s => ({ label: shortSeason(s.season), totals: totalsOf(s.matches) })).filter(s => s.totals['M']);
    for (const key of played.length ? ['M+', 'D+', 'D±', '🧱'] : []) {
        const title = titles[key] ?? key, col = cols[title];
        const most  = Math.max(...played.map(s => s.totals[key]));
        const best  = played.filter(s => s.totals[key] === most).map(s => s.label);
        if (!sameTotal(key, records[col], most)) {
            add(`Record ${title} (MAX) is ${records[col] || 'leeg'}, maar de seizoenssheets geven ${most}`, cellName(rows.indexOf(records), col));
        }
        if (!best.includes((recordSeasons[col] ?? '').replace(/[="\s]/g, ''))) {
            add(`Record ${title} staat bij seizoen ${recordSeasons[col] || '(leeg)'}, maar het is van ${best.join(' of ')}`, cellName(rows.indexOf(recordSeasons), col));
        }
    }
}

/**
 * ALL TIME: per player the goals and matches of each season, and the totals the site shows.
 */
function checkAllTimePlayers(rows, seasons, add) {
    const cols   = locateAllTimePlayers(rows);
    const blocks = [['goals', 'doelpunten', locateSeasonBlock(rows[cols.row], 'D')], ['matches', 'wedstrijden', locateSeasonBlock(rows[cols.row], 'W')]];

    const listed = new Map();
    for (let r = cols.row + 1; r < rows.length && !/^TOTAAL/i.test(rows[r][cols.name]); r++) {
        const name = rows[r][cols.name];
        if (!isPlayerName(name)) continue;
        if (listed.has(simplify(name))) add('Een speler staat twee keer in de lijst', cellName(r, cols.name));
        listed.set(simplify(name), r);
    }

    for (const [key, what, block] of blocks) {
        if (!block.size) { add(`De kolommen met de ${what} per seizoen zijn niet gevonden, die zijn daardoor niet nagekeken`); continue; }

        for (const { season, players } of seasons) {
            const label = shortSeason(season), col = block.get(label);
            if (col === undefined) { add(`Seizoen ${label} ontbreekt bij de ${what}`); continue; }

            const counted = new Map(players.map(p => [simplify(p.name), p[key]]));
            const wrong   = [...listed].filter(([name, r]) => toCount(rows[r][col]) !== (counted.get(name) ?? 0));
            if (wrong.length > MAX_PER_SEASON) add(`${label}: bij veel spelers verschillen de ${what} van de seizoenssheet`, cellName(cols.row, col));
            else wrong.forEach(([name, r]) => add(`${label}: een speler heeft hier ${toCount(rows[r][col])} ${what}, maar ${counted.get(name) ?? 0} in de seizoenssheet`, cellName(r, col)));
        }
        for (const r of listed.values()) {
            const sum = [...block.values()].reduce((n, col) => n + toCount(rows[r][col]), 0);
            if (!isNumber(rows[r][cols[key]]) || toCount(rows[r][cols[key]]) !== sum) {
                add(`Een speler heeft in totaal ${rows[r][cols[key]] || 'geen'} ${what}, maar de seizoenen geven samen ${sum}`, cellName(r, cols[key]));
            }
        }
    }

    for (const { season, players, layout } of seasons) {
        const missing = players.filter(p => (p.matches || p.goals) && !listed.has(simplify(p.name)));
        missing.forEach(p => add('Een speler uit een seizoenssheet ontbreekt in deze lijst', `SZN ${shortSeason(season)} ${cellName(p.r, layout.playerCols.name)}`));
    }
    return { cols, listed };
}

/** The current season sheet repeats the all-time numbers, for the player cards on the site */
function checkCurrentPlayers(rows, { cols, listed }, { season, rows: seasonRows, layout, players }, add) {
    for (const p of players.filter(p => p.isRegular)) {
        const r = listed.get(simplify(p.name));
        if (r === undefined) continue;
        const inSeason = col => `SZN ${shortSeason(season)} ${cellName(p.r, layout.playerCols[col])}`;

        for (const [key, col, what] of [['goals', 'allTimeGoals', 'doelpunten'], ['matches', 'allTimeMatches', 'wedstrijden']]) {
            const cell = seasonRows[p.r][layout.playerCols[col]];
            if (layout.playerCols[col] !== -1 && toCount(cell) !== toCount(rows[r][cols[key]])) {
                add(`Een speler heeft hier ${toCount(rows[r][cols[key]])} ${what}, maar ${cell || 'niets'} bij ALL TIME in de seizoenssheet`, `${cellName(r, cols[key])} en ${inSeason(col)}`);
            }
        }
        if (p.position && POSITION_CODE_MAP[rows[r][cols.position]?.toUpperCase()] !== p.position) {
            add('Een speler heeft hier een andere positie dan in de seizoenssheet', `${cellName(r, cols.position)} en ${inSeason('position')}`);
        }
    }
}

function checkAllMatches(rows, seasons, now, add) {
    const { row: header, cols } = locateHeader(rows,
        ['Tegenstander', 'Datum', 'Tijd', 'Stadion', 'Home/Away', 'D +', 'D -', 'Doelpuntenmakers']);
    const list = [];

    rows.forEach((row, r) => {
        const opponent = row[cols['Tegenstander']], date = row[cols['Datum']];
        if (r <= header || !opponent || !date) return;
        if (!/^\d{1,2}-\d{1,2}-\d{4}$/.test(date)) return add(`Wedstrijd tegen ${opponent}: de datum "${date}" is onduidelijk (voorbeeld: 13-09-2026)`, cellName(r, cols['Datum']));
        const day = dayKey(parseDDMMYYYY(date));
        if (list.some(x => x.day === day && simplify(x.opponent) === simplify(opponent))) {
            add(`Wedstrijd tegen ${opponent} (${date}) staat er twee keer in`, cellName(r, cols['Tegenstander']));
            return;
        }
        list.push({ r, row, opponent, day });
    });

    const clock   = time => time.replace(/^0(?=\d:)/, '');   // "09:30" and "9:30"
    const scorers = raw => parseGoalscorers(raw).map(s => `${simplify(s.player)} ${s.goals}`).sort().join();

    for (const m of seasons.flatMap(s => s.matches)) {
        if (!m.played || m.day === null || isNaN(m.us) || isNaN(m.them) || now - m.day < GRACE_DAYS * DAY) continue;
        const sameDay = list.filter(x => x.day === dayKey(m.day));
        const other   = sameDay.find(x => simplify(x.opponent) === simplify(m.opponent)) ?? (sameDay.length === 1 ? sameDay[0] : null);
        const label   = `Wedstrijd tegen ${m.opponent} (${m.date})`;

        if (!other) { add(`${label} ontbreekt, ze staat daardoor niet op de zoekpagina`); continue; }
        const score = [other.row[cols['D +']], other.row[cols['D -']]];
        if (toCount(score[0]) !== m.us || toCount(score[1]) !== m.them || !score.every(isNumber)) {
            add(`${label}: score ${score.join('-')}, maar de seizoenssheet zegt ${m.us}-${m.them}`, cellName(other.r, cols['D +']));
        }
        if (other.row[cols['Home/Away']].toLowerCase() !== m.homeAway.toLowerCase()) {
            add(`${label}: thuis/uit is anders dan in de seizoenssheet`, cellName(other.r, cols['Home/Away']));
        }
        const inList = title => other.row[cols[title]];
        for (const [title, what, value, same] of [
            ['Tegenstander', 'de tegenstander', m.opponent, simplify(inList('Tegenstander')) === simplify(m.opponent)],
            ['Tijd', 'de tijd', m.time, clock(inList('Tijd')) === clock(m.time)],
            ['Stadion', 'het stadion', m.stadium, simplify(inList('Stadion')) === simplify(m.stadium)],
        ]) {
            if (!same) add(`${label}: ${what} is hier "${inList(title)}", maar "${value}" in de seizoenssheet`, cellName(other.r, cols[title]));
        }
        if (scorers(inList('Doelpuntenmakers')) !== scorers(m.goalscorers)) {
            add(`${label}: de doelpuntenmakers zijn anders dan in de seizoenssheet`, cellName(other.r, cols['Doelpuntenmakers']));
        }
    }
}

/* Names written in two ways */

const simplify = name => name.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');

/** At most one letter added, removed or replaced */
function oneLetterApart(a, b) {
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0;
    while (i < a.length && a[i] === b[i]) i++;
    return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i);
}

export function looksSame(a, b) {
    const [x, y] = [simplify(a), simplify(b)];
    if (x === y) return true;
    if (x.replace(/\D/g, '') !== y.replace(/\D/g, '')) return false;   // U17 and U21 are two teams
    if (Math.min(x.length, y.length) >= 7 && oneLetterApart(x, y)) return true;
    const [short, long] = [a, b].map(n => n.toLowerCase()).sort((p, q) => p.length - q.length);
    return short.length >= 7 && long.endsWith(` ${short}`);            // "Kattegat" and "Sportpark Kattegat"
}

function checkSpelling(seasons, key, what, add) {
    const cells = new Map();   // name -> where it is used
    seasons.forEach(({ season, matches }) => matches.forEach(m => {
        if (m[key]) cells.set(m[key], [...(cells.get(m[key]) ?? []), `SZN ${shortSeason(season)} ${m.where(key)}`]);
    }));
    const names = [...cells.keys()].sort((a, b) => cells.get(b).length - cells.get(a).length || a.localeCompare(b));

    names.forEach((usual, i) => names.slice(i + 1).forEach(other => {
        if (looksSame(usual, other)) add(`${what} "${other}" lijkt op "${usual}": is dat dezelfde? Schrijf die dan overal gelijk`, cells.get(other).join(', '));
    }));
}

/* All checks */

/**
 * texts: CSV text per key of SHEET_URLS (a missing sheet is reported).
 * unpublished: keys of the sheets that Google no longer gives. Their text is an old copy.
 * Returns [{ sheet, text, cell }]; the text stays the same when rows move, the cell does not.
 */
export function checkSheets(texts, { seasons: seasonList = SEASONS, seasonKeys = defaultSeasonKeys(), now = Date.now(), unpublished = [] } = {}) {
    const findings = [];
    const seasons  = [];

    const inSheet = (sheet, key, check) => {
        const add = (text, cell = '') => findings.push({ sheet, text, cell });
        try {
            if (!texts[key]) return add('De sheet kon niet gelezen worden. Is het tabblad nog gepubliceerd?');
            if (unpublished.includes(key)) add('Dit tabblad is niet meer bereikbaar. De site toont een oude kopie en nieuwe gegevens komen er niet meer op. Kijk na of het nog bestaat en nog gepubliceerd is');
            check(parseCsvRows(texts[key]), add);
        } catch (error) {
            const [, title] = error.message.match(/^Label "(.+)" not found/) ?? [];
            if (!title) throw error;
            add(`De titel "${title}" is niet gevonden: een deel van de site toont daardoor een foutmelding`);
        }
    };

    seasonList.forEach(({ season }, i) => inSheet(`SZN ${shortSeason(season)}`, seasonKeys[i], (rows, add) => {
        const data = { season, ...readSeason(rows) };
        seasons.push(data);
        checkSeason(data, season, { now, isCurrent: i === 0 }, add);
    }));

    const complete = seasons.length === seasonList.length;   // otherwise every total would seem wrong
    const totals   = complete ? allTimeTotals(seasons.flatMap(s => s.matches)) : {};
    const current  = seasons.find(s => s.season === seasonList[0].season);

    inSheet(`STAT ${shortSeason(seasonList[0].season)}`, 'teamSeasonStats', (rows, add) => {
        checkTotals(rows, current ? totalsOf(current.matches) : {},
            ['D±', 'PTN', 'D+/M', 'D-/M', '🧱', '🧱/M', 'W', ['VS', 'W'], 'L', ['VS', 'L']], add);
        if (current) checkLargest(rows, current.matches, add);
    });
    inSheet('ALL TIME STAT', 'teamAllTime', (rows, add) => checkTotals(rows, totals,
        ['D±', 'PTN', '%', 'D+/M', 'D-/M', '🧱', '🧱/M', 'Langste Winstreak', 'Langste Ongeslagen reeks', 'Goalscorers'], add));
    inSheet('ALL TIME', 'allTimePlayers', (rows, add) => {
        const list = checkAllTimePlayers(rows, seasons, add);
        if (current) checkCurrentPlayers(rows, list, current, add);
    });
    inSheet('VGL', 'seasonRecords', (rows, add) => checkOverview(rows, seasons, complete, add));
    inSheet('WEDSTRIJDEN', 'searchAll', (rows, add) => checkAllMatches(rows, seasons, now, add));

    const addName = (text, cell) => findings.push({ sheet: 'Schrijfwijze', text, cell });
    checkSpelling(seasons, 'opponent', 'Ploeg', addName);
    checkSpelling(seasons, 'stadium', 'Stadion', addName);
    return findings;
}

const defaultSeasonKeys = () => SEASONS.map(({ season }) => Object.keys(SHEET_URLS).find(key => SHEET_URLS[key] === seasonSheetUrl(season)));

/* CLI */

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const texts = {};
    for (const [key, url] of Object.entries(SHEET_URLS)) {
        const file = path.join(ROOT, 'data', `gid-${new URL(url).searchParams.get('gid')}.csv`);
        if (fs.existsSync(file)) texts[key] = fs.readFileSync(file, 'utf8');
    }
    const list     = process.argv.indexOf('--unpublished');
    const hasList  = list !== -1 && fs.existsSync(process.argv[list + 1]);   // not when snapshot.mjs broke off
    const findings = checkSheets(texts, { unpublished: hasList ? JSON.parse(fs.readFileSync(process.argv[list + 1], 'utf8')) : [] });

    console.log(findings.length ? `${findings.length} aandachtspunten in de sheets:` : 'Geen fouten gevonden in de sheets.');
    findings.forEach(f => console.log(`- ${f.sheet}: ${f.text}${f.cell ? ` (${f.cell})` : ''}`));

    const report = process.argv.indexOf('--report');
    if (report !== -1) fs.writeFileSync(process.argv[report + 1], JSON.stringify(findings, null, 1));
}
