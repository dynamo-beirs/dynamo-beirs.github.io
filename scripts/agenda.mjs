#!/usr/bin/env node
/**
 * scripts/agenda.mjs: writes agenda.ics, the calendar people subscribe to
 *
 *   node scripts/agenda.mjs
 *
 * Reads the copy of this season's sheet in data/ and holds every match of the season: played ones
 * with their score. Phones and calendar apps download the file again by themselves, so a change in
 * the sheet reaches them without anyone doing anything. Run by .github/workflows/snapshot.yml.
 *
 * The same matches always give the same file, so nothing is committed when nothing changed.
 * A sheet without matches (a new season) keeps the previous file.
 */

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

globalThis.window ??= {};
window.Papa ??= createRequire(import.meta.url)('../js/vendor/papaparse.min.js');

const { parseCsvRows, readCurrentSeason, SHEET_URLS } = await import('../js/services/data-service.js');
const { parseDate } = await import('../js/core/helpers.js');
const { snapshotFile } = await import('./snapshot.mjs');

const ROOT          = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MATCH_MINUTES = 105;   // two halves and the break
const PAGE          = 'https://dynamo-beirs.github.io/html/matches.html';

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
const slug      = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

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

export function buildAgenda(matches) {
    const seen   = {};
    const events = matches.filter(m => /\d{4}/.test(m.dateTime.date)).flatMap(match => {
        // The id does not contain the date: a match that moves stays the same appointment
        const [home, away] = match.title.split(' vs ');
        const id = slug(`${match.season} ${match.isHome ? 'thuis' : 'uit'} ${match.isHome ? away : home}`);
        seen[id] = (seen[id] ?? 0) + 1;
        return event(match, `${id}-${seen[id]}`);
    });

    return [
        'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Dynamo Beirs//Wedstrijden//NL', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
        'X-WR-CALNAME:Dynamo Beirs', 'X-WR-TIMEZONE:Europe/Brussels',
        'REFRESH-INTERVAL;VALUE=DURATION:PT4H', 'X-PUBLISHED-TTL:PT4H',
        ...TIMEZONE, ...events,
        'END:VCALENDAR'
    ].map(fold).join('\r\n') + '\r\n';
}

/* CLI */

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const rows    = parseCsvRows(fs.readFileSync(path.join(ROOT, 'data', snapshotFile(SHEET_URLS.currentSeason)), 'utf8'));
    const matches = readCurrentSeason(rows).all;
    if (matches.length === 0) {
        console.log('No matches in the sheet: agenda.ics is kept as it is');
    } else {
        fs.writeFileSync(path.join(ROOT, 'agenda.ics'), buildAgenda(matches));
        console.log(`agenda.ics: ${matches.length} matches`);
    }
}
