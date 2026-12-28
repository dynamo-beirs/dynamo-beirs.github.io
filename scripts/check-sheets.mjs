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
 * The findings are in Dutch and point to a cell. They name no players: the report is public.
 */

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

globalThis.window ??= {};
window.Papa ??= createRequire(import.meta.url)('../js/vendor/papaparse.min.js');

const { parseCsvRows, parseDDMMYYYY, SHEET_URLS, seasonSheetUrl } = await import('../js/services/data-service.js');
const { SEASONS, shortSeason } = await import('../js/services/seasons.js');
const { locateAllTimePlayers, locateHeader, locateSeasonOverview, locateSeasonSheet, readTotals } = await import('../js/services/sheet-layout.js');
const { monthIndex, parseDate, parseGoalscorers, POSITION_CODE_MAP } = await import('../js/core/helpers.js');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DAY  = 24 * 60 * 60 * 1000;

/** Time to fill in a match before its missing score or scorers count as a mistake. */
const GRACE_DAYS = 2;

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

const isNumber = cell => /^[+-]?\d+$/.test(cell ?? '');
const toCount  = cell => Math.abs(parseInt(cell, 10)) || 0;   // losses and goals against can be written as -3

/** Same day in "13 Sep 2026" and "13-09-2026" */
const dayKey = time => { const d = new Date(time); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };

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
    return { rows, layout, matches };
}

function checkSeason({ rows, layout, matches }, season, now, add) {
    const [startYear] = season.split('-').map(Number);
    const { matchRows, playerRows, playerCols } = layout;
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

    /* Players: regular players and guests, everyone who can score */
    const goalsOf = new Map();
    matches.filter(m => m.played).forEach(m => parseGoalscorers(m.goalscorers).forEach(({ player, goals }) => {
        const key = player.toLowerCase();
        if (!OWN_GOAL.test(player)) goalsOf.set(key, { goals: (goalsOf.get(key)?.goals ?? 0) + goals, match: goalsOf.get(key)?.match ?? m });
    }));

    const listed = new Map();
    for (let r = playerRows.first; r < matchRows.result; r++) {
        const row  = rows[r];
        const name = row[playerCols.name];
        if (!name || /^[/\\]$/.test(name) || TITLE_ROWS.test(name)) continue;

        const key = name.toLowerCase();
        if (listed.has(key)) add('Een speler staat twee keer in de lijst', cellName(r, playerCols.name));
        listed.set(key, r);

        if (r <= playerRows.last && !POSITION_CODE_MAP[row[playerCols.position]?.toUpperCase()]) {
            add('Een speler heeft geen geldige positie (GK, VER, MID of AAN) en staat daardoor niet op de site', cellName(r, playerCols.position));
        }
        const total = row[playerCols.goals];
        if (isNumber(total) && toCount(total) !== (goalsOf.get(key)?.goals ?? 0)) {
            add(`Een speler heeft ${toCount(total)} doelpunten in de spelerslijst, maar ${goalsOf.get(key)?.goals ?? 0} bij de doelpuntenmakers`, cellName(r, playerCols.goals));
        }
    }
    for (const [key, { match }] of goalsOf) {
        if (!listed.has(key)) add(`Wedstrijd tegen ${match.opponent} (${match.date}): een doelpuntenmaker staat niet in de spelerslijst (tikfout?)`, match.where('goalscorers'));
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
    };
}

/* Other sheets, compared with the season sheets */

function checkTotals(rows, totals, extraLabels, add) {
    const get = readTotals(rows);
    extraLabels.forEach(label => (Array.isArray(label) ? get(...label) : get(label)));   // throws when a title is gone
    for (const [label, expected] of Object.entries(totals)) {
        const value = get(label);
        if (toCount(value) !== expected) add(`${label} is ${value || 'leeg'}, maar de seizoenssheets geven ${expected}`);
    }
}

function checkOverview(rows, seasons, add) {
    const { cols, labelCol, seasons: seasonRows } = locateSeasonOverview(rows);
    for (const { season, matches } of seasons) {
        const label = shortSeason(season);
        const row   = seasonRows.find(r => r[labelCol].replace(/[="\s]/g, '') === label);
        if (!row) { add(`Seizoen ${label} ontbreekt, het staat daardoor niet in de grafieken van het archief`); continue; }

        for (const [key, expected] of Object.entries(totalsOf(matches))) {
            if (toCount(row[cols[key]]) !== expected) {
                add(`${label}: ${key} is ${row[cols[key]] || 'leeg'}, maar de seizoenssheet geeft ${expected}`, cellName(rows.indexOf(row), cols[key]));
            }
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
        list.push({ r, row, opponent, day: dayKey(parseDDMMYYYY(date)) });
    });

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
 * Returns [{ sheet, text, cell }]; the text stays the same when rows move, the cell does not.
 */
export function checkSheets(texts, { seasons: seasonList = SEASONS, seasonKeys = defaultSeasonKeys(), now = Date.now() } = {}) {
    const findings = [];
    const seasons  = [];

    const inSheet = (sheet, key, check) => {
        const add = (text, cell = '') => findings.push({ sheet, text, cell });
        try {
            if (!texts[key]) return add('De sheet kon niet gelezen worden. Is het tabblad nog gepubliceerd?');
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
        checkSeason(data, season, now, add);
    }));

    const complete = seasons.length === seasonList.length;   // otherwise every total would seem wrong
    const totals   = complete ? totalsOf(seasons.flatMap(s => s.matches)) : {};
    const current  = seasons.find(s => s.season === seasonList[0].season);

    inSheet(`STAT ${shortSeason(seasonList[0].season)}`, 'teamSeasonStats', (rows, add) => checkTotals(rows, current ? totalsOf(current.matches) : {},
        ['D±', 'PTN', 'D+/M', 'D-/M', '🧱', '🧱/M', 'W', ['VS', 'W'], 'L', ['VS', 'L']], add));
    inSheet('ALL TIME STAT', 'teamAllTime', (rows, add) => checkTotals(rows, totals,
        ['D±', 'PTN', '%', 'D+/M', 'D-/M', '🧱', '🧱/M', 'Langste Winstreak', 'Langste Ongeslagen reeks', 'Goalscorers'], add));
    inSheet('ALL TIME', 'allTimePlayers', rows => { locateAllTimePlayers(rows); });
    inSheet('VGL', 'seasonRecords', (rows, add) => checkOverview(rows, seasons, add));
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
    const findings = checkSheets(texts);

    console.log(findings.length ? `${findings.length} aandachtspunten in de sheets:` : 'Geen fouten gevonden in de sheets.');
    findings.forEach(f => console.log(`- ${f.sheet}: ${f.text}${f.cell ? ` (${f.cell})` : ''}`));

    const report = process.argv.indexOf('--report');
    if (report !== -1) fs.writeFileSync(process.argv[report + 1], JSON.stringify(findings, null, 1));
}
