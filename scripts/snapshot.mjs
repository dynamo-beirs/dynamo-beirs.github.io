#!/usr/bin/env node
/**
 * scripts/snapshot.mjs: keeps a copy of the published Google Sheets in data/
 *
 * Why: the site gets its data from Google Sheets (two redirects, unpredictable speed).
 * A copy next to the site is served from the same host and cached by the CDN, so a first
 * visit can show data at once; js/services/fetch-csv.js then checks Google in the background
 * and offers a reload when something is newer.
 *
 *   node scripts/snapshot.mjs          fetch every sheet in SHEET_URLS and write data/gid-<gid>.csv
 *
 * Files are only rewritten when the content really changed (line endings and trailing
 * whitespace are ignored), so unchanged sheets, such as past seasons, never cause a commit.
 * Birthdays are left out: this repository is public and git keeps every version.
 * A failed or invalid download keeps the existing file. The sheets that Google says are gone are written
 * to a file with --unpublished <file>, so that check-sheets.mjs reports them. Run by .github/workflows/snapshot.yml.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { withoutBirthdays } from '../js/services/fetch-csv.js';

const ROOT     = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = path.join(ROOT, 'data');

/* Helpers (exported for the tests) */

export function sheetGid(url) {
    const gid = new URL(url).searchParams.get('gid');
    if (!gid || !/^\d+$/.test(gid)) throw new Error(`No numeric gid in ${url}`);
    return gid;
}

export const snapshotFile = url => `gid-${sheetGid(url)}.csv`;

export const normalise = text => text.replace(/\r\n/g, '\n').trim();

export const looksLikeHtml = text => /^\s*<(!doctype|html)/i.test(text);

/** Google's answers for a tab that is no longer published. Anything else (busy, down, slow) can pass by itself. */
const GONE = new Set([400, 401, 403, 404, 410]);

async function download(url, fetchImpl) {
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { isGone: GONE.has(res.status) });
    const text = await res.text();
    if (!text.trim()) throw new Error('empty response');
    if (looksLikeHtml(text)) throw new Error('HTML instead of CSV');
    return withoutBirthdays(text);
}

/* Main routine */

export async function runSnapshot({ urls, dataDir = DATA_DIR, fetchImpl = fetch, log = console.log, retryDelay = 0 }) {
    fs.mkdirSync(dataDir, { recursive: true });
    const result = { changed: [], unchanged: [], failed: [], unpublished: [] };

    // What fails gets a second chance after all the others, a while later
    const texts = new Map(), errors = new Map();
    const downloadAll = async keys => {
        for (const key of keys) {
            try { texts.set(key, await download(urls[key], fetchImpl)); } catch (error) { errors.set(key, error); }
        }
        return keys.filter(key => !texts.has(key));
    };
    const missed = await downloadAll(Object.keys(urls));
    if (missed.length) {
        await new Promise(resolve => setTimeout(resolve, retryDelay));
        await downloadAll(missed);
    }

    for (const [key, url] of Object.entries(urls)) {
        const file = path.join(dataDir, snapshotFile(url));
        const text = texts.get(key);
        if (text === undefined) {
            log(`FAILED   ${key}: ${errors.get(key).message} (kept the existing file)`);
            result.failed.push(key);
            if (errors.get(key).isGone) result.unpublished.push(key);
            continue;
        }
        const existing = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
        if (existing !== null && normalise(existing) === normalise(text)) {
            result.unchanged.push(key);
            continue;
        }
        fs.writeFileSync(file, text);
        log(`${existing === null ? 'NEW     ' : 'CHANGED '} ${key} -> ${path.basename(file)}`);
        result.changed.push(key);
    }

    // data/README.md: which file belongs to which sheet (only changes when SHEET_URLS changes)
    const readme = [
        '# data/',
        '',
        'Generated copy of the published Google Sheets (`scripts/snapshot.mjs`, run by',
        '`.github/workflows/snapshot.yml`). Do not edit by hand: the next run overwrites it.',
        'Birthdays are left out on purpose.',
        '',
        '| Sheet | File |',
        '|---|---|',
        ...Object.entries(urls).map(([key, url]) => `| ${key} | ${snapshotFile(url)} |`),
        ''
    ].join('\n');
    const readmeFile = path.join(dataDir, 'README.md');
    if (!fs.existsSync(readmeFile) || fs.readFileSync(readmeFile, 'utf8') !== readme) fs.writeFileSync(readmeFile, readme);

    return result;
}

/* CLI */

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const { SHEET_URLS } = await import(pathToFileURL(path.join(ROOT, 'js', 'services', 'data-service.js')).href);
    const r = await runSnapshot({ urls: SHEET_URLS, retryDelay: 60_000 });
    const list = process.argv.indexOf('--unpublished');
    if (list !== -1) fs.writeFileSync(process.argv[list + 1], JSON.stringify(r.unpublished));
    console.log(`${r.changed.length} changed, ${r.unchanged.length} unchanged, ${r.failed.length} failed`);
    // Only a total failure counts as a failed run (one sheet being unavailable must not hide the rest).
    if (r.failed.length === Object.keys(SHEET_URLS).length) process.exit(1);
}
