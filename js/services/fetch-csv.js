/**
 * services/fetch-csv.js — Cached CSV fetcher (stale-while-revalidate)
 *
 * Tiers: L1 (in-memory, lives as long as the page) → L2 (localStorage, survives visits) → network.
 *
 *   age < FRESH_TTL   → served from cache, no network.
 *   age < MAX_STALE   → served from cache, unless the SNAPSHOT (see below) was renewed since that
 *                       copy was stored: then the snapshot is newer and is served instead. Waits at
 *                       most SNAPSHOT_WAIT for it. Google is checked in the background; if its data
 *                       differs, a small notice offers a reload (the page itself is not re-rendered
 *                       behind the visitor's back).
 *   older / no cache  → the SNAPSHOT first (data/gid-<gid>.csv, a copy of the sheet that a GitHub
 *                       Action refreshes; same host, so fast). It is served at once
 *                       and checked against Google after the page has loaded; Google's answer is stored
 *                       in localStorage and a differing answer shows the reload notice.
 *                       No snapshot (404, offline)? Then Google directly, and if that fails too an
 *                       old cached copy is still used.
 *
 * The page's own data stays consistent: L1 is never swapped mid-page, a background
 * refresh only updates localStorage (and thereby the next page the visitor opens).
 */

/* Constants */

const CACHE_PREFIX       = 'dynamo:csv:v1:';
const FRESH_TTL          = 5 * 60 * 1000;           // no revalidation needed
const MAX_STALE          = 24 * 60 * 60 * 1000;     // serve stale up to a day, refresh behind it
const SNAPSHOT_WAIT      = 1000;                    // slow connection: show the cached copy after this
const SHOW_UPDATE_NOTICE = true;                    // set to false to refresh silently

const _memoryCache = new Map();
const activeFetches = new Map();
let noticeShown = false;

/* Persistent cache (localStorage, every access guarded: it can be blocked or full) */

function readEntry(url) {
    try {
        const raw = localStorage.getItem(CACHE_PREFIX + url);
        if (!raw) return null;
        const entry = JSON.parse(raw);
        if (typeof entry?.data !== 'string' || typeof entry?.timestamp !== 'number') return null;
        return entry;
    } catch (e) {
        return null;
    }
}

function writeEntry(url, data) {
    // Which snapshot was online when this copy was stored: a later visit sees by this if it was renewed
    const snapshot = snapshotsSeen.get(url) ?? readEntry(url)?.snapshot;
    const payload  = JSON.stringify({ timestamp: Date.now(), data, snapshot });
    try {
        localStorage.setItem(CACHE_PREFIX + url, payload);
    } catch (e) {
        // Quota exceeded or storage unavailable: drop our own entries once and retry.
        try {
            clearOwnEntries();
            localStorage.setItem(CACHE_PREFIX + url, payload);
        } catch (e2) {
            console.warn('localStorage full or unavailable — cache skipped.');
        }
    }
}

function clearOwnEntries() {
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith(CACHE_PREFIX)) keys.push(key);
    }
    keys.forEach(key => localStorage.removeItem(key));
}

/* Network */

function looksLikeHtml(text) {
    // A published sheet that is unavailable can answer 200 with an HTML page; never cache that.
    return /^\s*<(!doctype|html)/i.test(text);
}

function networkFetch(url, { keepInMemory }) {
    if (activeFetches.has(url)) return activeFetches.get(url);

    const promise = (async () => {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);

        const text = await res.text();
        if (looksLikeHtml(text)) throw new Error('Unexpected HTML response');

        if (keepInMemory) _memoryCache.set(url, text);
        writeEntry(url, text);
        return text;
    })();

    activeFetches.set(url, promise);
    const clear = () => activeFetches.delete(url);
    promise.then(clear, clear);
    return promise;
}

/* Snapshot (same-origin copy of a sheet, see scripts/snapshot.mjs) */

function snapshotUrl(url) {
    try {
        const gid = new URL(url).searchParams.get('gid');
        if (!gid || !/^\d+$/.test(gid)) return null;
        // Resolved against this module, so it works under any base path (/, localhost, ...).
        // Keep the file naming in sync with scripts/snapshot.mjs and scripts/build.mjs.
        return new URL(`../../data/gid-${gid}.csv`, import.meta.url).href;
    } catch (e) {
        return null;
    }
}

const activeSnapshots = new Map();
const snapshotsSeen   = new Map();   // sheet URL -> fingerprint of its snapshot

/** Short fingerprint of a text: enough to see whether it changed. */
function fingerprint(text) {
    let hash = 0;
    for (const char of normalise(text)) hash = (hash * 31 + char.codePointAt(0)) | 0;
    return hash;
}

/** The snapshot, but only when it was renewed after this cached copy was stored; otherwise null. */
async function renewedSnapshot(url, entry) {
    const timeout  = new Promise(resolve => setTimeout(resolve, SNAPSHOT_WAIT, null));
    // no-cache: ask the server whether it changed, the browser may keep it for 10 minutes
    const snapshot = await Promise.race([fetchSnapshot(url, { cache: 'no-cache' }), timeout]);
    return snapshot !== null && fingerprint(snapshot) !== entry.snapshot ? snapshot : null;
}

function fetchSnapshot(url, options) {
    const snapUrl = snapshotUrl(url);
    if (!snapUrl) return Promise.resolve(null);
    if (activeSnapshots.has(snapUrl)) return activeSnapshots.get(snapUrl);

    const promise = (async () => {
        try {
            const res = await fetch(snapUrl, options);
            if (!res.ok) return null;
            const text = await res.text();
            if (!text.trim() || looksLikeHtml(text)) return null;
            snapshotsSeen.set(url, fingerprint(text));
            return text;
        } catch (e) {
            return null;   // no snapshot available: the caller falls back to Google
        }
    })();

    activeSnapshots.set(snapUrl, promise);
    promise.then(text => { if (text === null) activeSnapshots.delete(snapUrl); });   // a retry asks again
    return promise;
}

/* Run after the page has loaded, so the background check never competes with the first paint. */
function afterLoad(task) {
    if (typeof document === 'undefined' || document.readyState === 'complete') {
        setTimeout(task, 0);
    } else {
        window.addEventListener('load', () => setTimeout(task, 0), { once: true });
    }
}

/* Background refresh */

/**
 * Empties every cell that holds just a day/month (12/3 or 12/03/2001): only birthdays look like that.
 * scripts/snapshot.mjs uses this too, so birthdays never end up in data/ or the git history.
 */
export function withoutBirthdays(csvText) {
    return csvText.replace(/(^|,)"?\d{1,2}\/\d{1,2}(?:\/\d{2,4})?"?(?=,|\r?$)/gm, '$1');
}

function normalise(text) {
    // The snapshot has no birthdays; that difference alone is not "new data"
    return withoutBirthdays(text).replace(/\r\n/g, '\n').trim();
}

/**
 * The sheet as Google has it now (at most FRESH_TTL old), never the snapshot.
 * Shares its request with the background check below.
 */
export async function fetchCsvLive(url) {
    const entry = readEntry(url);
    if (entry && Date.now() - entry.timestamp < FRESH_TTL) return entry.data;
    return networkFetch(url, { keepInMemory: false });
}

function revalidate(url, servedText) {
    fetchCsvLive(url)
        .then(freshText => {
            if (normalise(freshText) !== normalise(servedText)) showUpdateNotice();
        })
        .catch(() => { /* offline or sheet unavailable: the cached copy stays in use */ });
}

function showUpdateNotice() {
    if (!SHOW_UPDATE_NOTICE || noticeShown || typeof document === 'undefined') return;
    noticeShown = true;

    const build = () => {
        const notice = document.createElement('div');
        notice.className = 'data-update-notice';
        notice.setAttribute('role', 'status');

        const text = document.createElement('span');
        text.textContent = 'Nieuwe gegevens beschikbaar';

        const reload = document.createElement('button');
        reload.type = 'button';
        reload.className = 'data-update-notice-reload';
        reload.textContent = 'Vernieuwen';
        reload.addEventListener('click', () => window.location.reload());

        const close = document.createElement('button');
        close.type = 'button';
        close.className = 'data-update-notice-close';
        close.setAttribute('aria-label', 'Sluiten');
        close.textContent = '×';
        close.addEventListener('click', () => notice.remove());

        notice.append(text, reload, close);
        document.body.appendChild(notice);
    };

    if (document.body) build();
    else document.addEventListener('DOMContentLoaded', build, { once: true });
}

/* Cached CSV Fetcher */

export async function fetchCsvCached(url) {
    // L1: Memory cache (fastest)
    if (_memoryCache.has(url)) {
        return _memoryCache.get(url);
    }

    // L2: localStorage
    const entry = readEntry(url);
    if (entry) {
        const age = Date.now() - entry.timestamp;
        if (age < FRESH_TTL) {
            _memoryCache.set(url, entry.data);
            return entry.data;
        }
        if (age < MAX_STALE) {
            const text = await renewedSnapshot(url, entry) ?? entry.data;
            if (_memoryCache.has(url)) return _memoryCache.get(url);   // a concurrent caller got there first
            _memoryCache.set(url, text);
            revalidate(url, text);
            return text;
        }
    }

    // Snapshot: a copy of the sheet next to the site, some hours old at most. Served at once;
    // Google is asked afterwards and that answer goes into localStorage (not the snapshot itself).
    const snapshot = await fetchSnapshot(url);
    if (_memoryCache.has(url)) return _memoryCache.get(url);   // a concurrent caller got there first
    if (snapshot !== null) {
        _memoryCache.set(url, snapshot);
        afterLoad(() => revalidate(url, snapshot));
        return snapshot;
    }

    // Network (L3), with the old copy as a last resort when the network fails
    try {
        return await networkFetch(url, { keepInMemory: true });
    } catch (error) {
        if (entry) {
            console.warn('Network failed — using an old cached copy.', error);
            _memoryCache.set(url, entry.data);
            return entry.data;
        }
        throw error;
    }
}
