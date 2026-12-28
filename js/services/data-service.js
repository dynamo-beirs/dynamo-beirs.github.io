/**
 * services/data-service.js — Data service
 *
 * Central module for all data-fetching, CSV parsing, and data transformation logic.
 * Used by home, matches, players, statistics, search, and archive pages.
 */

/* Imports */

import { fetchCsvCached, fetchCsvLive } from './fetch-csv.js';
import { SEASONS, shortSeason } from './seasons.js';
import { locateAllTimePlayers, locateHeader, locateSeasonOverview, locateSeasonSheet, readTotals } from './sheet-layout.js';
import { formatDisplayDate, monthIndex, parseDate, parseGoalscorers, POSITION_CODE_MAP, safeUrl } from '../core/helpers.js';

/* Exports */

export const gsap             = window.gsap;
export const Draggable        = window.Draggable;
export const MotionPathPlugin = window.MotionPathPlugin;

/* Constants */

const BASE_URL = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vQRCgon0xh9NuQ87NgqQzBNPCEmmZWcC_jrulRhLwmrudf5UQ2QBRA28F1qmWB9L5xP9uZ8-ct2aqfR';

const TITLE_ROWS = new Set(['keeper', 'verdedigers', 'middenvelders', 'aanvallers']);

const PLAYED_RESULTS = new Set(['winst', 'gelijk', 'verlies']);

const DUTCH_MONTH_NAMES = ['jan','feb','mrt','apr','mei','jun','jul','aug','sep','okt','nov','dec'];

const NATIONALITY_MAP = {
    'BEL': { name: 'Belgium',     flagSrc: '../img/icons/flags/belgium.svg' },
    'NLD': { name: 'Netherlands', flagSrc: '../img/icons/flags/netherlands.svg' }
};

const POSITION_RANK = {
    'goalkeeper': 1,
    'defender':   2,
    'midfielder': 3,
    'attacker':   4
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

/* Current Season Matches */

export async function fetchCurrentSeasonMatches() {
    const csvText = await fetchCsvCached(SHEET_URLS.currentSeason);
    return parseMatchesCsv(csvText);
}

function parseMatchesCsv(csvText) {
    const rows    = parseCsvRows(csvText);
    const { matchCols, matchRows } = locateSeasonSheet(rows);
    const matches = { upcoming: [], past: [], all: [] };
    const startOfToday = new Date().setHours(0, 0, 0, 0);

    for (let colIdx = matchCols.first; colIdx <= matchCols.last; colIdx++) {
        const opponent = rows[matchRows.opponent]?.[colIdx];
        const date     = rows[matchRows.date]?.[colIdx];
        const time     = rows[matchRows.time]?.[colIdx];
        const stadium  = rows[matchRows.stadium]?.[colIdx];
        const homeAway = rows[matchRows.homeAway]?.[colIdx].toLowerCase();

        if (!opponent || !date || !time || !stadium || !homeAway) continue;

        const isHome = homeAway === 'thuis';
        const title  = isHome ? `Dynamo Beirs vs ${opponent}` : `${opponent} vs Dynamo Beirs`;
        const result = rows[matchRows.result]?.[colIdx].toLowerCase();

        const sponsorName = rows[matchRows.sponsorName]?.[colIdx];
        const sponsorLogo = rows[matchRows.sponsorLogo]?.[colIdx];
        const sponsorUrl  = rows[matchRows.sponsorUrl]?.[colIdx];
        const hasSponsor  = sponsorName
            && !sponsorName.toLowerCase().includes('beschikbaar')
            && sponsorLogo && sponsorUrl && safeUrl(sponsorLogo) && safeUrl(sponsorUrl);

        const displayDate = formatDisplayDate(date);

        const match = {
            title,
            dateTime: { date, time, displayDate },
            season:   detectSeason(date),
            stadium,
            isHome,
            sponsor: hasSponsor ? { name: sponsorName, logo: sponsorLogo, url: sponsorUrl } : null
        };

        if (PLAYED_RESULTS.has(result)) {
            const goalsScoredRaw   = rows[matchRows.goalsFor]?.[colIdx];
            const goalsConcededRaw = rows[matchRows.goalsAgainst]?.[colIdx];
            const goalsScored      = isHome ? goalsScoredRaw : goalsConcededRaw;
            const goalsConceded    = isHome ? goalsConcededRaw : goalsScoredRaw;

            match.score       = `${goalsScored}-${goalsConceded}`;
            match.result      = result;
            match.goalscorers = parseGoalscorers(rows[matchRows.goalscorers]?.[colIdx]);
            matches.past.push(match);
        } else {
            // Any other text ("Afgelast", "Uitgesteld") is not a result: show it instead of
            // the kick-off time. The countdown skips a match without a valid time.
            if (result) match.dateTime.time = result.charAt(0).toUpperCase() + result.slice(1);

            // Not played and the match day is over: no longer an upcoming match
            const isOver = /\d{4}/.test(date) && parseDate(date) < startOfToday;
            if (!isOver) matches.upcoming.push(match);
        }
        matches.all.push(match);
    }

    const sortByDate = (a, b) => parseDate(a.dateTime.date) - parseDate(b.dateTime.date);
    matches.all.sort(sortByDate);
    matches.past.sort(sortByDate);
    matches.upcoming.sort(sortByDate);

    // The first match decides the season of the whole sheet
    matches.season = matches.all[0]?.season ?? null;

    return matches;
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
        largestWinScore:       get('W')       || '0-0',
        largestWinOpponent:    get('VS', 'W') || 'Unknown',
        largestLossScore:      get('L')       || '0-0',
        largestLossOpponent:   get('VS', 'L') || 'Unknown'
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
    const record = label => ({ value: toInt(records[cols[label]]), season: recordSeasons[cols[label]] || 'Unknown' });

    return {
        mostWins:           record('M+'),
        mostGoals:          record('D+'),
        bestGoalDifference: record('D+/-'),
        mostCleanSheets:    record('CS')
    };
}

/** One entry per season, oldest first, for the graphs on the archive page. */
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
    }));
}

/* Players */

export async function fetchSeasonPlayers(detailed = false) {
    const csvText = await fetchCsvCached(SHEET_URLS.currentSeason);
    const rows    = parseCsvRows(csvText);
    const players = [];
    const { playerRows, playerCols } = locateSeasonSheet(rows);

    for (const row of rows.slice(playerRows.first, playerRows.last + 1)) {
        const name         = row[playerCols.name];
        const positionCode = row[playerCols.position] || '';
        const goals        = parseInt(row[playerCols.goals], 10);
        const matches      = parseInt(row[playerCols.matches], 10);

        if (!name || name === '/' || name === '\\' || TITLE_ROWS.has(name.toLowerCase())) continue;

        const position = POSITION_CODE_MAP[positionCode.toUpperCase()] || POSITION_CODE_MAP[positionCode];
        if (!position || isNaN(goals) || isNaN(matches)) continue;

        const playerObj = { name, position, goals, matches };

        if (detailed) {
            const nationalityCode = row[playerCols.nationality];
            const nationality     = NATIONALITY_MAP[nationalityCode?.toUpperCase()]
                || { name: 'Unknown', flagSrc: '../img/icons/flags/belgium.svg' };

            playerObj.nationality     = nationality.name;
            playerObj.flagSrc         = nationality.flagSrc;
            playerObj.gamesThisSeason = matches;
            playerObj.gamesTotal      = parseInt(row[playerCols.allTimeMatches], 10) || 0;
            playerObj.goalsThisSeason = goals;
            playerObj.goalsTotal      = parseInt(row[playerCols.allTimeGoals], 10) || 0;
        }

        players.push(playerObj);
    }

    if (detailed) {
        return players.sort((a, b) => {
            const rankA = POSITION_RANK[a.position] || 99;
            const rankB = POSITION_RANK[b.position] || 99;
            if (rankA !== rankB)      return rankA - rankB;
            if (a.matches !== b.matches) return b.matches - a.matches;
            if (a.goals   !== b.goals)   return b.goals   - a.goals;
            return a.name.localeCompare(b.name);
        });
    }

    return players.sort((a, b) => b.goals - a.goals);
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
    const csvText = await fetchCsvCached(SHEET_URLS.allTimePlayers);
    const rows    = parseCsvRows(csvText);
    const players = [];

    const cols    = locateAllTimePlayers(rows);

    // Guest players (at the bottom of the sheet) have no position, so they are skipped below
    for (const row of rows.slice(cols.row + 1)) {
        const name         = row[cols.name];
        const positionCode = row[cols.position];
        const goals        = parseInt(row[cols.goals], 10);
        const matches      = parseInt(row[cols.matches], 10);

        if (!name || TITLE_ROWS.has(name.toLowerCase())) continue;
        const position = POSITION_CODE_MAP[positionCode];
        if (!position || isNaN(goals) || isNaN(matches) || matches <= 0) continue;

        players.push({ name, position, goals, matches });
    }
    return players.sort((a, b) => b.goals - a.goals);
}

/* Search Matches */

export async function fetchAllMatches() {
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

        // No numeric score = not played (postponed, cancelled, not filled in yet).
        // Counting it as a draw would distort the form and the statistics.
        if (isNaN(s) || isNaN(c)) continue;

        matches.push({
            title:        isHome ? `Dynamo Beirs vs ${opponent}` : `${opponent} vs Dynamo Beirs`,
            opponent,
            dateTime: { date: dateRaw, time: time || '??:??', displayDate },
            season,
            stadium:      stadium || 'Onbekend stadion',
            isHome,
            score:        isHome ? `${goalsScored}-${goalsConceded}` : `${goalsConceded}-${goalsScored}`,
            result:       s > c ? 'winst' : s === c ? 'gelijk' : 'verlies',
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
