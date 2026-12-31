/**
 * core/helpers.js — Shared helpers
 *
 * Central location for constants, maps, and pure utility functions
 * used across multiple pages and components.
 */

/* Month Maps */

const MONTH_INDEX_MAP = {
    'jan': 0, 'feb': 1, 'mar': 2, 'mrt': 2, 'apr': 3, 'may': 4, 'mei': 4,
    'jun': 5, 'jul': 6, 'aug': 7, 'sep': 8, 'oct': 9, 'okt': 9, 'nov': 10, 'dec': 11
};

const MONTH_EN_TO_NL = {
    'jan': 'jan', 'feb': 'feb', 'mar': 'mrt', 'apr': 'apr', 'may': 'mei', 'jun': 'jun',
    'jul': 'jul', 'aug': 'aug', 'sep': 'sep', 'oct': 'okt', 'nov': 'nov', 'dec': 'dec'
};

/* Position Maps */

export const POSITION_CODE_MAP = {
    'GK': 'goalkeeper',
    'VER': 'defender',
    'MID': 'midfielder',
    'AAN': 'attacker'
};

export const POSITION_LABEL_MAP = {
    'goalkeeper': 'Doelman',
    'defender':   'Verdediger',
    'midfielder': 'Middenvelder',
    'attacker':   'Aanvaller'
};

export const POSITION_ICON_MAP = {
    'goalkeeper': '<i class="icon-hand-solid"></i>',
    'defender':   '<i class="icon-shield-halved-solid"></i>',
    'midfielder': '<i class="icon-person-running-solid"></i>',
    'attacker':   '<i class="icon-crosshairs-solid"></i>'
};

/* HTML Partials */

/** URL of a file in html/ with the version from the import map, so it always fits the scripts of the page. */
export const partialUrl = path => import.meta.resolve?.(path) ?? path;

/* Result Helpers */

export function resultToClass(result) {
    if (result === 'winst')  return 'win';
    if (result === 'gelijk') return 'draw';
    return 'loss';
}

export function resultToIcon(cls) {
    if (cls === 'win')  return 'icon-check-solid';
    if (cls === 'draw') return 'icon-minus-solid';
    return 'icon-xmark-solid';
}

/* Date Parsing */

// Only the first three letters count: the sheets contain "Jun" as well as "June".
const monthKey = month => (month || '').slice(0, 3).toLowerCase();

/** Month number (0-11) of an English or Dutch month name; undefined if unknown. */
export function monthIndex(month) {
    return MONTH_INDEX_MAP[monthKey(month)];
}

/** "07 Apr 2027" -> "7 apr" */
export function formatDisplayDate(dateStr) {
    const [day = '', month = ''] = dateStr.split(' ');
    return `${parseInt(day, 10) || day} ${MONTH_EN_TO_NL[monthKey(month)] || month.toLowerCase()}`;
}

/** "Fam. Maes" -> "fam-maes", for links and calendar ids */
export const slug = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function parseDate(dateStr) {
    if (!dateStr) return new Date(0);
    const [day, month, year] = dateStr.split(' ');

    return new Date(
        parseInt(year) || 2000,
        monthIndex(month) ?? 0,
        parseInt(day) || 1
    );
}

/* Match Time */

/** Two halves and the break */
export const MATCH_MINUTES = 105;

/** Kick-off as a time stamp; NaN without a full date or a clock time ("Afgelast"). */
export function kickoffTime({ date, time }) {
    const clock = (time || '').match(/^(\d{1,2}):(\d{2})$/);
    if (!clock || !/^\d{1,2} \S+ \d{4}$/.test(date || '') || monthIndex(date.split(' ')[1]) === undefined) return NaN;

    const day = parseDate(date);
    return new Date(day.getFullYear(), day.getMonth(), day.getDate(), clock[1], clock[2]).getTime();
}

/** "Vandaag" on the day itself, otherwise "17 jan" */
export function relativeDate({ date, displayDate }, now = Date.now()) {
    return /\d{4}/.test(date) && parseDate(date).getTime() === new Date(now).setHours(0, 0, 0, 0) ? 'Vandaag' : displayDate;
}

/* Goalscorer Parsing */

export function parseGoalscorers(raw) {
    if (!raw || raw.trim() === '' || raw.trim() === '/') return [];

    const cleaned = raw.replace(/^["'\s]+|["'\s]+$/g, '').trim();
    if (!cleaned) return [];

    const scorers = [];
    const entries = cleaned.split(';').map(s => s.trim()).filter(Boolean);

    for (const entry of entries) {
        const m = entry.match(/^(.+?)(?:\s*\(x(\d+)\))?$/i);
        if (m) {
            const player = m[1].trim();
            const goals  = m[2] ? parseInt(m[2], 10) : 1;
            if (player) scorers.push({ player, goals });
        }
    }
    return scorers;
}

/* Match Sort Margin Helpers */

export function calcWinMargin(item) {
    const [home, away] = item.score.split('-').map(Number);
    const us  = item.isHome ? home : away;
    const opp = item.isHome ? away : home;
    return us > opp ? us - opp : us === opp ? -0.5 : -1000 - (opp - us);
}

export function calcLossMargin(item) {
    const [home, away] = item.score.split('-').map(Number);
    const us  = item.isHome ? home : away;
    const opp = item.isHome ? away : home;
    return us < opp ? opp - us : us === opp ? -0.5 : -1000 - (us - opp);
}

/* Safe output: everything from the sheets that goes into HTML passes through one of these */

const HTML_ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Text for use in an HTML template, also inside a quoted attribute. */
export function escapeHtml(text) {
    return String(text ?? '').replace(/[&<>"']/g, c => HTML_ENTITIES[c]);
}

/** The URL if it is an ordinary web address or a path on this site, otherwise null (javascript: ...). */
export function safeUrl(url) {
    try {
        return ['https:', 'http:'].includes(new URL(url, document.baseURI).protocol) ? url : null;
    } catch (e) {
        return null;
    }
}

/* General Utilities */

export function debounce(fn, wait) {
    let timeout;
    return function(...args) {
        clearTimeout(timeout);
        timeout = setTimeout(() => fn(...args), wait);
    };
}


/* Match helpers (shared by statistics.js and archive.js) */

export function getOpponent(match) {
    if (match.opponent) return match.opponent;
    return match.isHome ? match.title.split(' vs ')[1] : match.title.split(' vs ')[0];
}

/** All matches against one opponent: { won, drawn, lost, scored, conceded, matches }, matches in the order given. */
export function headToHead(matches, opponent) {
    const played = matches.filter(m => slug(getOpponent(m)) === slug(opponent));
    const count  = result => played.filter(m => m.result === result).length;
    const sum    = goals  => played.reduce((total, m) => total + goals(m), 0);
    return {
        won: count('winst'), drawn: count('gelijk'), lost: count('verlies'),
        scored: sum(getDynamoGoals), conceded: sum(getOpponentGoals),
        matches: played
    };
}

/** Matches in which a player scored: { matches: [{ match, goals }], favourites: [opponents], most: goals against each of those } */
export function scoringRecord(matches, name) {
    const scored = matches
        .map(match => ({ match, goals: match.goalscorers.filter(s => slug(s.player) === slug(name)).reduce((sum, s) => sum + s.goals, 0) }))
        .filter(({ goals }) => goals > 0);

    const against = {};
    scored.forEach(({ match, goals }) => { against[getOpponent(match)] = (against[getOpponent(match)] || 0) + goals; });
    const most = Math.max(0, ...Object.values(against));
    return { matches: scored, favourites: Object.keys(against).filter(opponent => against[opponent] === most), most };
}

/** "D'HAENE" -> "D'Haene", also with accents: "JÜRGEN" -> "Jürgen" */
export function formatName(name) {
    return name.toLowerCase().replace(/(^|[^\p{L}\p{M}])\p{L}/gu, start => start.toUpperCase());
}

// Score is stored as dynamo-opponent (home) or opponent-dynamo (away).
export function getDynamoGoals(match) {
    const [a, b] = match.score.split('-').map(Number);
    return match.isHome ? a : b;
}

export function getOpponentGoals(match) {
    const [a, b] = match.score.split('-').map(Number);
    return match.isHome ? b : a;
}

export function goalsConcededByTeam(matches) {
    const map = {};
    matches.forEach(m => {
        const opp      = getOpponent(m);
        const conceded = getOpponentGoals(m);
        if (!isNaN(conceded)) map[opp] = (map[opp] || 0) + conceded;
    });
    return Object.entries(map)
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .map(([opp, count]) => ({ title: opp, badge: count }));
}
