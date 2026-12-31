/**
 * services/data-service.js — Data service
 *
 * Central module for all data-fetching, CSV parsing, and data transformation logic.
 * Used by home, matches, players, statistics, search, and archive pages.
 */

/* Imports */

import { fetchCsvCached, fetchCsvLive } from './fetch-csv.js';
import { SEASONS, shortSeason } from './seasons.js';
import { locateAllTimePlayers, locateHeader, locateSeasonBlock, locateSeasonOverview, locateSeasonSheet, readTotals } from './sheet-layout.js';
import {
    formatDisplayDate, getDynamoGoals, kickoffTime, MATCH_MINUTES, monthIndex, parseDate, parseGoalscorers,
    POSITION_CODE_MAP, safeUrl, slug
} from '../core/helpers.js';

/* Constants */

const BASE_URL = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vQRCgon0xh9NuQ87NgqQzBNPCEmmZWcC_jrulRhLwmrudf5UQ2QBRA28F1qmWB9L5xP9uZ8-ct2aqfR';

const TITLE_ROWS = new Set(['keeper', 'verdedigers', 'middenvelders', 'aanvallers']);

const PLAYED_RESULTS = new Set(['winst', 'gelijk', 'verlies']);

const DUTCH_MONTH_NAMES = ['jan','feb','mrt','apr','mei','jun','jul','aug','sep','okt','nov','dec'];

export const NATIONALITY_MAP = {
    'BEL': { name: 'België',    flagSrc: '../img/icons/flags/belgium.svg' },
    'NLD': { name: 'Nederland', flagSrc: '../img/icons/flags/netherlands.svg' }
};

/* Sheet URLs */

const sheetUrl = gid => `${BASE_URL}/pub?gid=${gid}&single=true&output=csv`;

const [CURRENT_SEASON, ...PAST_SEASONS] = SEASONS;

/** Key in SHEET_URLS of a past season: '2025-2026' -> 'season2526' */
const pastSeasonKey = season => `season${shortSeason(season).replace(/\D/g, '')}`;

export const SHEET_URLS = {
    currentSeason:   sheetUrl(CURRENT_SEASON.sheet),
    teamSeasonStats: sheetUrl(CURRENT_SEASON.stats),
    teamAllTime:     sheetUrl('1146719775'),
    allTimePlayers:  sheetUrl('1401992067'),
    seasonRecords:   sheetUrl('39583142'),
    searchAll:       sheetUrl('890518549'),
    ...Object.fromEntries(PAST_SEASONS.map(({ season, sheet }) => [pastSeasonKey(season), sheetUrl(sheet)])),
};

/** URL of the season sheet of any season, current or past. */
export const seasonSheetUrl = season => sheetUrl(SEASONS.find(s => s.season === season).sheet);

/* CSV Parser Wrapper */

export function parseCsv(csvText, options = {}) {
    return window.Papa.parse(csvText, { delimiter: ',', ...options });
}

const SHEET_ERROR = /^#(N\/A|REF!|VALUE!|DIV\/0!|NUM!|NAME\?|NULL!|ERROR!)$/;

/**
 * Rows of a CSV as arrays of trimmed cells. Unlike a plain split(','), quoted cells
 * may contain commas and line breaks. Formula errors (#N/A, #DIV/0!), normal in a sheet
 * without played matches, become empty cells.
 */
export function parseCsvRows(csvText) {
    return parseCsv(csvText).data.map(row => row.map(cell => (SHEET_ERROR.test(cell.trim()) ? '' : cell.trim())));
}

/* Season Sheets: every column is a match */

const byDate = (a, b) => parseDate(a.dateTime.date) - parseDate(b.dateTime.date);

const matchTitle = (opponent, isHome) => (isHome ? `Dynamo Beirs vs ${opponent}` : `${opponent} vs Dynamo Beirs`);
const scoreResult = (scored, conceded) => (scored > conceded ? 'winst' : scored < conceded ? 'verlies' : 'gelijk');
const matchScore = (scored, conceded, isHome) => (isHome ? `${scored}-${conceded}` : `${conceded}-${scored}`);

/** One match, as { match, cell, col }: cell('result') reads another row of the same column. Null for an empty column. */
function readMatch(rows, matchRows, col) {
    const cell     = key => rows[matchRows[key]]?.[col] ?? '';
    const opponent = cell('opponent');
    const date     = cell('date');
    if (!opponent || !date) return null;

    const isHome = cell('homeAway').toLowerCase() === 'thuis';
    return {
        cell,
        col,
        match: {
            title:    matchTitle(opponent, isHome),
            dateTime: { date, time: cell('time'), displayDate: formatDisplayDate(date) },
            season:   detectSeason(date),
            stadium:  cell('stadium'),
            isHome
        }
    };
}

function readMatches(rows, { matchCols, matchRows }) {
    const found = [];
    for (let col = matchCols.first; col <= matchCols.last; col++) {
        const read = readMatch(rows, matchRows, col);
        if (read) found.push(read);
    }
    return found;
}

/* Current Season Matches */

export async function fetchCurrentSeasonMatches() {
    return readCurrentSeason(parseCsvRows(await fetchCsvCached(SHEET_URLS.currentSeason)));
}

/** How long a played match without a score stays on the site as "Uitslag volgt". */
const RESULT_WAIT_DAYS = 14;

/**
 * The matches of a season sheet, oldest first (also used by scripts/agenda.mjs):
 *   upcoming  still to play, or being played now
 *   past      with a result and a score
 *   recent    past, plus the matches that are over but have no score in the sheet yet
 *   all       everything
 */
export function readCurrentSeason(rows, now = Date.now()) {
    const matches = { upcoming: [], past: [], recent: [], all: [] };
    const startOfToday = new Date(now).setHours(0, 0, 0, 0);
    const waitingSince = new Date(startOfToday).setDate(new Date(startOfToday).getDate() - RESULT_WAIT_DAYS);

    for (const { match, cell } of readMatches(rows, locateSeasonSheet(rows))) {
        const { date, time } = match.dateTime;
        if (!time || !match.stadium || !cell('homeAway')) continue;

        const result      = cell('result').toLowerCase();
        const sponsorName = cell('sponsorName');
        const sponsorLogo = cell('sponsorLogo');
        const sponsorUrl  = cell('sponsorUrl');
        const hasSponsor  = sponsorName
            && !sponsorName.toLowerCase().includes('beschikbaar')
            && sponsorLogo && sponsorUrl && safeUrl(sponsorLogo) && safeUrl(sponsorUrl);

        match.sponsor = hasSponsor ? { name: sponsorName, logo: sponsorLogo, url: sponsorUrl } : null;

        const isResult = PLAYED_RESULTS.has(result);
        const hasScore = ['goalsFor', 'goalsAgainst'].every(key => !isNaN(parseInt(cell(key), 10)));

        if (isResult && hasScore) {
            match.score       = matchScore(cell('goalsFor'), cell('goalsAgainst'), match.isHome);
            match.result      = result;
            match.goalscorers = parseGoalscorers(cell('goalscorers'));
            matches.past.push(match);
            matches.recent.push(match);
        } else {
            // Any other text ("Afgelast", "Uitgesteld") is not a result: show it instead of
            // the kick-off time. The countdown skips a match without a valid time.
            if (result && !isResult) match.dateTime.time = result.charAt(0).toUpperCase() + result.slice(1);

            const dayIsOver = /\d{4}/.test(date) && parseDate(date) < startOfToday;
            const kickoff   = kickoffTime(match.dateTime);   // NaN: cancelled or no clear time
            const isPlayed  = dayIsOver || kickoff + MATCH_MINUTES * 60 * 1000 <= now;

            if (!isPlayed) matches.upcoming.push(match);
            else if (!isNaN(kickoff) && kickoff >= waitingSince) matches.recent.push(match);
        }
        matches.all.push(match);
    }

    matches.all.sort(byDate);
    matches.past.sort(byDate);
    matches.recent.sort(byDate);
    matches.upcoming.sort(byDate);

    // The first match decides the season of the whole sheet; without any match it is the one in seasons.js
    matches.season = matches.all[0]?.season ?? shortSeason(CURRENT_SEASON.season);

    return matches;
}

/* Archive: one season, current or past */

export async function fetchSeason(season) {
    const rows   = parseCsvRows(await fetchCsvCached(seasonSheetUrl(season)));
    const layout = locateSeasonSheet(rows);
    const total  = key => Math.abs(toInt(rows[layout.stats[key][0]]?.[layout.stats[key][1]]));

    const matches = [];
    for (const { match, cell } of readMatches(rows, layout)) {
        const scored   = parseInt(cell('goalsFor'), 10);
        const conceded = parseInt(cell('goalsAgainst'), 10);
        if (isNaN(scored) || isNaN(conceded)) continue;   // not played

        matches.push({
            ...match,
            season:      shortSeason(season),
            stadium:     match.stadium || 'Onbekend stadion',
            score:       matchScore(scored, conceded, match.isHome),
            result:      scoreResult(scored, conceded),
            goalscorers: parseGoalscorers(cell('goalscorers'))
        });
    }

    return {
        matches: matches.sort(byDate),
        players: readSeasonPlayers(rows, layout),
        stats: {
            matches:      total('played'),
            wins:         total('wins'),
            draws:        total('draws'),
            losses:       total('losses'),
            // Summed from the scores: the total in the sheet leaves out own goals by opponents
            goalsFor:     matches.reduce((sum, m) => sum + getDynamoGoals(m), 0),
            goalsAgainst: total('goalsAgainst')
        },
        goldenShoe: readGoldenShoe(rows, layout)
    };
}

/** { gold, silver, bronze }, or null when the sheet has no winner. */
function readGoldenShoe(rows, { goldenShoe }) {
    if (!goldenShoe) return null;
    const [row, col] = goldenShoe;
    const [gold, silver, bronze] = [0, 1, 2].map(place => rows[row + place]?.[col]);
    return gold && gold !== '0' ? { gold, silver: silver || '-', bronze: bronze || '-' } : null;
}

/* Team Stats & Records */

const toInt   = value => parseInt(value, 10) || 0;
const toFloat = value => parseFloat(value) || 0;

export async function fetchTeamSeasonStats() {
    const get = readTotals(parseCsvRows(await fetchCsvCached(SHEET_URLS.teamSeasonStats)));

    const matchesPlayed = toInt(get('M'));
    const wins          = toInt(get('M+'));

    return {
        matchesPlayed,
        wins,
        draws:                 toInt(get('M=')),
        losses:                Math.abs(toInt(get('M-'))),
        goalsScored:           toInt(get('D+')),
        goalsConceded:         Math.abs(toInt(get('D-'))),
        goalDifference:        toInt(get('D±')),
        points:                toInt(get('PTN')),
        // The "%" row of the sheet is the share of points, not of matches won
        winRate:               matchesPlayed ? wins / matchesPlayed * 100 : 0,
        goalsPerMatch:         toFloat(get('D+/M')),
        goalsConcededPerMatch: Math.abs(toFloat(get('D-/M'))),
        cleanSheets:           toInt(get('🧱')),
        cleanSheetsPerMatch:   toFloat(get('🧱/M')),
        largestWinScore:       (get('W') || '0-0').replace(/\s/g, ''),   // "8 - 2", but every other score is "2-1"
        largestWinOpponent:    get('VS', 'W') || 'Onbekend',
        largestLossScore:      get('L')       || '0-0',
        largestLossOpponent:   get('VS', 'L') || 'Onbekend'
    };
}

export async function fetchTeamAllTimeStats() {
    const get = readTotals(parseCsvRows(await fetchCsvCached(SHEET_URLS.teamAllTime)));

    return {
        matchesPlayed:         toInt(get('M')),
        wins:                  toInt(get('M+')),
        draws:                 toInt(get('M=')),
        losses:                Math.abs(toInt(get('M-'))),
        goalsScored:           toInt(get('D+')),
        goalsConceded:         Math.abs(toInt(get('D-'))),
        goalDifference:        toInt(get('D±')),
        points:                toInt(get('PTN')),
        pointPercentage:       toFloat(get('%')),
        goalsPerMatch:         toFloat(get('D+/M')),
        goalsConcededPerMatch: Math.abs(toFloat(get('D-/M'))),
        cleanSheets:           toInt(get('🧱')),
        cleanSheetsPerMatch:   toFloat(get('🧱/M')),
        longestWinStreak:      toInt(get('Langste Winstreak')),
        longestUnbeatenRun:    toInt(get('Langste Ongeslagen reeks')),
        differentGoalscorers:  toInt(get('Goalscorers'))
    };
}

export async function fetchSeasonRecords() {
    const { cols, records, recordSeasons } = locateSeasonOverview(parseCsvRows(await fetchCsvCached(SHEET_URLS.seasonRecords)));
    const record = label => ({ value: toInt(records[cols[label]]), season: recordSeasons[cols[label]] || 'Onbekend' });

    return {
        mostWins:           record('M+'),
        mostGoals:          record('D+'),
        bestGoalDifference: record('D+/-'),
        mostCleanSheets:    record('CS')
    };
}

/** One entry per season, oldest first, for the graphs on the archive page. A season without a match yet is left out. */
export async function fetchSeasonOverview() {
    const { cols, labelCol, seasons } = locateSeasonOverview(parseCsvRows(await fetchCsvCached(SHEET_URLS.seasonRecords)));
    const round = value => parseFloat(toFloat(value).toFixed(2));

    return seasons.map(row => ({
        seasonLabel: row[labelCol].replace(/[="]/g, '').trim(),
        matches:     toInt(row[cols['M']]),
        winst:       toInt(row[cols['M+']]),
        gelijk:      toInt(row[cols['M=']]),
        verlies:     Math.abs(toInt(row[cols['M-']])),
        totalVoor:   toInt(row[cols['D+']]),
        totalTegen:  Math.abs(toInt(row[cols['D-']])),
        avgVoor:     round(row[cols['D+/M']]),
        avgTegen:    Math.abs(round(row[cols['D-/M']])),
    })).filter(season => season.matches > 0);
}

/* Players */

/** Players in these rows, most goals first. Skips title rows, guest players (no position) and empty rows. */
function readPlayers(rows, cols, extra = () => ({})) {
    const players = [];

    for (const row of rows) {
        const name     = row[cols.name];
        const position = POSITION_CODE_MAP[(row[cols.position] || '').toUpperCase()];
        const goals    = parseInt(row[cols.goals], 10);
        const matches  = parseInt(row[cols.matches], 10);

        if (!name || name === '/' || name === '\\' || TITLE_ROWS.has(name.toLowerCase())) continue;
        if (!position || isNaN(goals) || isNaN(matches)) continue;

        players.push({ name, position, goals, matches, ...extra(row) });
    }
    return players.sort((a, b) => b.goals - a.goals);
}

const readSeasonPlayers = (rows, { playerRows, playerCols }, extra) =>
    readPlayers(rows.slice(playerRows.first, playerRows.last + 1), playerCols, extra);

/** Players of this season, with the details for the player cards. */
export async function fetchSeasonPlayers() {
    return readCurrentPlayers(parseCsvRows(await fetchCsvCached(SHEET_URLS.currentSeason)));
}

export function readCurrentPlayers(rows) {
    const layout = locateSeasonSheet(rows);
    const cols   = layout.playerCols;
    const inLast = readLastMatch(rows, layout);

    return readSeasonPlayers(rows, layout, row => {
        const flag = NATIONALITY_MAP[row[cols.nationality]?.toUpperCase()]
            || { name: '', flagSrc: null };   // no flag is better than a wrong one
        return {
            nationality:     flag.name,
            flagSrc:         flag.flagSrc,
            gamesThisSeason: parseInt(row[cols.matches], 10),
            goalsThisSeason: parseInt(row[cols.goals], 10),
            gamesTotal:      toInt(row[cols.allTimeMatches]),
            goalsTotal:      toInt(row[cols.allTimeGoals]),
            lastMatch:       inLast(row)
        };
    });
}

/** Function that tells what a player (row of the sheet) did in the last played match: { played, goals } */
function readLastMatch(rows, layout) {
    const last = readMatches(rows, layout)
        .filter(({ cell }) => PLAYED_RESULTS.has(cell('result').toLowerCase()))
        .sort((a, b) => byDate(a.match, b.match))
        .at(-1);
    if (!last) return () => ({ played: false, goals: 0 });

    const scorers = parseGoalscorers(last.cell('goalscorers'));
    return row => ({
        played: /^(true|waar)$/i.test(row[last.col] ?? ''),
        goals:  scorers.filter(s => slug(s.player) === slug(row[layout.playerCols.name])).reduce((sum, s) => sum + s.goals, 0)
    });
}

/**
 * Names of the players whose birthday is today. Read from Google itself: the snapshot has no
 * birthdays. The sheet only needs to show today's birthdays (dd/mm); an old cached copy is
 * harmless, because yesterday's date does not match today.
 */
export async function fetchBirthdayNames() {
    const rows  = parseCsvRows(await fetchCsvLive(SHEET_URLS.currentSeason));
    const today = new Date();
    const isToday = cell => {
        const [day, month] = (cell || '').split('/').map(Number);
        return day === today.getDate() && month === today.getMonth() + 1;
    };
    const { name, birthday } = locateSeasonSheet(rows).playerCols;
    return new Set(rows.filter(row => row[name] && isToday(row[birthday])).map(row => row[name]));
}

export async function fetchAllTimePlayers() {
    return readAllTimePlayers(parseCsvRows(await fetchCsvCached(SHEET_URLS.allTimePlayers)));
}

/** With `seasons`: [{ season: "'26-'27", matches, goals }], newest first, only the seasons someone played in. */
export function readAllTimePlayers(rows) {
    const cols    = locateAllTimePlayers(rows);
    const goals   = locateSeasonBlock(rows[cols.row], 'D');
    const matches = locateSeasonBlock(rows[cols.row], 'W');

    return readPlayers(rows.slice(cols.row + 1), cols, row => ({
        seasons: [...matches]
            .map(([season, col]) => ({ season, matches: toInt(row[col]), goals: toInt(row[goals.get(season)]) }))
            .filter(s => s.matches > 0)
    })).filter(p => p.matches > 0);
}

/* Search Matches */

/**
 * Every match that was played, newest first.
 * No numeric score = not played (postponed, cancelled, not filled in yet): counting it as a draw
 * would distort the form and the statistics.
 */
export const fetchAllMatches = async () => (await fetchAllPastMatches()).filter(match => match.score);

/** The same, with the matches that were not played: { score: null, result: null } and no time. */
export async function fetchAllPastMatches() {
    const csvText = await fetchCsvCached(SHEET_URLS.searchAll);
    const rows    = parseCsvRows(csvText);
    const matches = [];
    const now     = new Date();

    const { row: header, cols } = locateHeader(rows,
        ['Tegenstander', 'Datum', 'Tijd', 'Stadion', 'Home/Away', 'D +', 'D -', 'Doelpuntenmakers']);

    for (const row of rows.slice(header + 1)) {
        const opponent       = row[cols['Tegenstander']];
        const dateRaw        = row[cols['Datum']];
        const time           = row[cols['Tijd']];
        const stadium        = row[cols['Stadion']];
        const homeAwayRaw    = row[cols['Home/Away']];
        const goalsScored    = row[cols['D +']];
        const goalsConceded  = row[cols['D -']];
        const goalscorersRaw = row[cols['Doelpuntenmakers']];

        if (!opponent || !dateRaw || goalsScored === undefined || goalsConceded === undefined) continue;

        let displayDate = '', season = 'Onbekend seizoen';
        try {
            const [day, month, year] = dateRaw.split('-').map(Number);
            if (new Date(year, month - 1, day) > now) continue;

            displayDate = `${day} ${DUTCH_MONTH_NAMES[month - 1]}`;
            season = detectSeason(dateRaw);
        } catch (e) {
            console.warn('Failed to parse date/season for match:', opponent, dateRaw);
        }

        const isHome = homeAwayRaw?.toLowerCase() === 'thuis';
        const s = parseInt(goalsScored), c = parseInt(goalsConceded);
        const isPlayed = !isNaN(s) && !isNaN(c);

        matches.push({
            title:        matchTitle(opponent, isHome),
            opponent,
            dateTime: { date: dateRaw, time: isPlayed ? time || '??:??' : 'Niet gespeeld', displayDate },
            season,
            stadium:      stadium || 'Onbekend stadion',
            isHome,
            score:        isPlayed ? matchScore(goalsScored, goalsConceded, isHome) : null,
            result:       isPlayed ? scoreResult(s, c) : null,
            goalscorers:  parseGoalscorers(goalscorersRaw)
        });
    }

    return matches.sort((a, b) => parseDDMMYYYY(b.dateTime.date) - parseDDMMYYYY(a.dateTime.date));
}

/* Date Helpers */

export function parseDDMMYYYY(d) {
    if (!d) return 0;
    const parts = d.split('-');
    return parts.length === 3
        ? new Date(parts[2], parts[1] - 1, parts[0]).getTime()
        : 0;
}

/**
 * Season label ("'26-'27") for a match date, "DD-MM-YYYY" (all matches) or "D Mon YYYY"
 * (season sheets). A season runs from July to June, so summer friendlies count as the new one.
 * Without a year in the date, today's date decides.
 */
function detectSeason(dateStr) {
    const [, monthRaw, yearRaw] = dateStr.split(/[-\s]+/);
    let year  = parseInt(yearRaw, 10);
    let month = parseInt(monthRaw, 10) || monthIndex(monthRaw) + 1;

    if (!year || !month) {
        const now = new Date();
        year  = now.getFullYear();
        month = now.getMonth() + 1;
    }

    const startYear = month >= 7 ? year : year - 1;
    return `'${String(startYear).slice(-2)}-'${String(startYear + 1).slice(-2)}`;
}
