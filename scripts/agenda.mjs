#!/usr/bin/env node
/**
 * scripts/agenda.mjs: writes agenda.ics, the calendar people subscribe to
 *
 *   node scripts/agenda.mjs
 *
 * Reads the copies of the season sheets in data/ and holds every match since FIRST_SEASON: played ones
 * with their score. Phones and calendar apps download the file again by themselves, so a change in
 * the sheet reaches them without anyone doing anything. Run by .github/workflows/snapshot.yml.
 *
 * The same matches always give the same file, so nothing is committed when nothing changed.
 * The previous file is read too: it tells which appointment (UID) belongs to which match.
 */

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

globalThis.window ??= {};
window.Papa ??= createRequire(import.meta.url)('../js/vendor/papaparse.min.js');

const { parseCsvRows, readCurrentSeason, seasonSheetUrl } = await import('../js/services/data-service.js');
const { SEASONS, shortSeason } = await import('../js/services/seasons.js');
const { MATCH_MINUTES, parseDate, slug } = await import('../js/core/helpers.js');
const { snapshotFile } = await import('./snapshot.mjs');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PAGE = 'https://dynamo-beirs.github.io/html/matches.html';

/** The calendar started in this season; its matches stay when a new season begins. */
const FIRST_SEASON = '2026-2027';

/* Clock changes: last Sunday of March and October, as in the whole EU */
const TIMEZONE = [
    'BEGIN:VTIMEZONE', 'TZID:Europe/Brussels',
    'BEGIN:DAYLIGHT', 'TZOFFSETFROM:+0100', 'TZOFFSETTO:+0200', 'TZNAME:CEST',
    'DTSTART:19700329T020000', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU', 'END:DAYLIGHT',
    'BEGIN:STANDARD', 'TZOFFSETFROM:+0200', 'TZOFFSETTO:+0100', 'TZNAME:CET',
    'DTSTART:19701025T030000', 'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU', 'END:STANDARD',
    'END:VTIMEZONE'
];

/* Text format (RFC 5545) */

const escapeText = text => text.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');

/** Lines are at most 75 bytes long; the rest continues on a next line that starts with a space. */
function fold(line) {
    const parts = [''];
    let bytes = 0;
    for (const char of line) {
        const size = Buffer.byteLength(char);
        if (bytes + size > 75) { parts.push(' '); bytes = 1; }
        parts[parts.length - 1] += char;
        bytes += size;
    }
    return parts.join('\r\n');
}

const pad       = n => String(n).padStart(2, '0');
const dayStamp  = d => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
const timeStamp = d => `${dayStamp(d)}T${pad(d.getHours())}${pad(d.getMinutes())}00`;

/* Matches */

function event(match, uid) {
    const { date, time } = match.dateTime;
    const day    = parseDate(date);
    const clock  = time.match(/^(\d{1,2})[:.](\d{2})$/);
    const at     = minutes => new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, minutes);
    const start  = clock && Number(clock[1]) * 60 + Number(clock[2]);
    const title  = match.title.replace(' vs ', ' - ');

    // Without a kick-off time the sheet says something else, such as "Afgelast": show that, all day long
    const when = clock
        ? [`DTSTART;TZID=Europe/Brussels:${timeStamp(at(start))}`, `DTEND;TZID=Europe/Brussels:${timeStamp(at(start + MATCH_MINUTES))}`]
        : [`DTSTART;VALUE=DATE:${dayStamp(day)}`, `DTEND;VALUE=DATE:${dayStamp(at(24 * 60))}`];
    const summary = match.score ? `${title} (${match.score})` : clock ? title : `${time}: ${title}`;

    return [
        'BEGIN:VEVENT',
        `UID:${uid}@dynamo-beirs.github.io`,
        'DTSTAMP:20260101T000000Z',   // required, but fixed: the real time would change the file on every run
        ...when,
        `SUMMARY:${escapeText(summary)}`,
        `LOCATION:${escapeText(match.stadium)}`,
        `DESCRIPTION:${escapeText(`${match.isHome ? 'Thuiswedstrijd' : 'Uitwedstrijd'}\n${PAGE}`)}`,
        `URL:${PAGE}`,
        ...(clock ? [] : ['TRANSP:TRANSPARENT']),
        'END:VEVENT'
    ];
}

/** The appointments in a calendar file: { id, number, day } for UID "26-27-uit-fc-alfa-2" on 20270515 */
function readAppointments(text) {
    return text.replace(/\r?\n /g, '').split('BEGIN:VEVENT').slice(1).flatMap(part => {
        const uid = part.match(/^UID:(.+)-(\d+)@/m), day = part.match(/^DTSTART[^:]*:(\d{8})/m);
        return uid && day ? [{ id: uid[1], number: Number(uid[2]), day: day[1] }] : [];
    });
}

/**
 * Number of each match among the matches with the same id (same season, opponent and home/away).
 * A match on the same day as before keeps its number; the others, oldest first, take the numbers
 * that are left. So moving one match never swaps it with the other one.
 */
function numberMatches(days, before) {
    const numbers = days.map(day => before.find(a => a.day === day)?.number);
    const left    = before.map(a => a.number).filter(n => !numbers.includes(n));   // oldest first
    let   last    = Math.max(0, ...before.map(a => a.number));
    return numbers.map(n => n ?? left.shift() ?? ++last);
}

/** matches: oldest first. previous: text of the calendar as it is now. */
export function buildAgenda(matches, previous = '') {
    const appointments = readAppointments(previous);
    const groups       = new Map();   // id -> its matches
    const dated        = matches.filter(m => /\d{4}/.test(m.dateTime.date));

    dated.forEach(match => {
        // The id does not contain the date: a match that moves stays the same appointment
        const [home, away] = match.title.split(' vs ');
        const id = slug(`${match.season} ${match.isHome ? 'thuis' : 'uit'} ${match.isHome ? away : home}`);
        groups.set(id, [...(groups.get(id) ?? []), match]);
    });

    const uids = new Map();
    for (const [id, group] of groups) {
        const numbers = numberMatches(group.map(m => dayStamp(parseDate(m.dateTime.date))), appointments.filter(a => a.id === id));
        group.forEach((match, i) => uids.set(match, `${id}-${numbers[i]}`));
    }
    const events = dated.flatMap(match => event(match, uids.get(match)));

    return [
        'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Dynamo Beirs//Wedstrijden//NL', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
        'X-WR-CALNAME:Dynamo Beirs', 'X-WR-TIMEZONE:Europe/Brussels',
        'REFRESH-INTERVAL;VALUE=DURATION:PT4H', 'X-PUBLISHED-TTL:PT4H',
        ...TIMEZONE, ...events,
        'END:VCALENDAR'
    ].map(fold).join('\r\n') + '\r\n';
}

/**
 * The matches of these seasons, oldest first. rowsOf(season) gives the rows of its sheet.
 * Only matches with a date in the season of their sheet: a sheet that was copied for
 * the new season holds the old matches until they are filled in.
 */
export function agendaMatches(seasons, rowsOf) {
    return seasons.map(s => s.season).filter(season => season >= FIRST_SEASON).sort()
        .flatMap(season => readCurrentSeason(rowsOf(season)).all.filter(m => m.season === shortSeason(season)));
}

/* CLI */

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const file    = path.join(ROOT, 'agenda.ics');
    const rowsOf  = season => parseCsvRows(fs.readFileSync(path.join(ROOT, 'data', snapshotFile(seasonSheetUrl(season))), 'utf8'));
    const matches = agendaMatches(SEASONS, rowsOf);
    if (matches.length === 0) {
        console.log('No matches in the sheets: agenda.ics is kept as it is');
    } else {
        fs.writeFileSync(file, buildAgenda(matches, fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''));
        console.log(`agenda.ics: ${matches.length} matches`);
    }
}
