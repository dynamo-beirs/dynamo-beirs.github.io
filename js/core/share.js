/**
 * core/share.js — Links that open one match or player
 *
 *   /html/matches.html?wedstrijd=2026-12-13-thuis-fc-royal    every match, also of past seasons
 *   /html/players.html?speler=voornaam-naam                   every player, also of past seasons
 *
 * The share button in the match and player windows makes them, the two pages open them.
 */

import { monthIndex, slug } from './helpers.js';

/* Links */

/** Date in "13 Dec 2026" (season sheets) or "13-12-2026" (list of all matches) as "2026-12-13". */
function isoDate(date) {
    const [day, month, year] = date.split(/[-\s]+/);
    const number = parseInt(month, 10) || monthIndex(month) + 1;
    return [year, number, parseInt(day, 10)].map(part => String(part).padStart(2, '0')).join('-');
}

export function matchKey({ title, isHome, dateTime }) {
    const [home, away] = title.split(' vs ');
    return `${isoDate(dateTime.date)}-${isHome ? 'thuis' : 'uit'}-${slug(isHome ? away : home)}`;
}

const link = (page, name, key) => `${window.location.origin}/html/${page}.html?${name}=${key}`;

export const matchLink  = match  => link('matches', 'wedstrijd', matchKey(match));
export const playerLink = player => link('players', 'speler', slug(player.name));

/* Finding what a link points to */

export function findMatch(matches, key) {
    const exact = matches.find(match => matchKey(match) === key);
    if (exact) return exact;

    // Moved to another day after the link was shared: the nearest match, home or away as in the link,
    // against the same opponent. Not further away than half a year, that is another season.
    const day     = k => Date.parse(k.slice(0, 10));
    const apart   = match => Math.abs(day(matchKey(match)) - day(key));
    const [moved] = matches
        .filter(match => matchKey(match).slice(10) === key.slice(10) && apart(match) < 180 * 24 * 60 * 60 * 1000)
        .sort((a, b) => apart(a) - apart(b));
    return moved ?? null;
}

export const findPlayer = (players, key) => players.find(player => slug(player.name) === key) ?? null;

/** Value of ?name=... in the address, or null. */
export const sharedKey = name => new URLSearchParams(window.location.search).get(name);

/** { type: 'wedstrijd' or 'speler', key } of a link to a match or player on this site, otherwise null. */
export function sharedTarget(href) {
    const url  = new URL(href, window.location.href);
    const type = ['wedstrijd', 'speler'].find(name => url.searchParams.get(name));
    return type && url.origin === window.location.origin ? { type, key: url.searchParams.get(type) } : null;
}

/** The address of this page without a shared match or player. */
export function withoutSharedKey() {
    const url = new URL(window.location.href);
    url.searchParams.delete('wedstrijd');
    url.searchParams.delete('speler');
    return url.href;
}

/** Takes the shared match or player out of the address, for when its window is closed. */
export function forgetSharedKey() {
    if (sharedKey('wedstrijd') !== null || sharedKey('speler') !== null) history.replaceState(history.state, '', withoutSharedKey());
}

/* Sharing */

let notice = null;

/** Short message at the bottom of the screen that goes away by itself. */
export function showNotice(text) {
    notice?.remove();
    const own = notice = document.createElement('div');
    own.className = 'share-notice';
    own.setAttribute('role', 'status');
    document.body.appendChild(own);
    own.textContent = text;
    setTimeout(() => own.remove(), 4000);
}

/** Hands a file to the share menu of a phone or tablet; a computer saves it. */
export const canShareFile = file => window.matchMedia('(pointer: coarse)').matches && !!navigator.canShare?.({ files: [file] });

export async function shareFile(file, url) {
    if (canShareFile(file)) {
        try {
            await navigator.share({ files: [file] });
            return;
        } catch (error) {
            if (error.name === 'AbortError') return;   // closed without choosing
        }
    }
    const link = document.createElement('a');
    link.href     = url;
    link.download = file.name;
    link.click();
}

/** Phones and tablets open their own share menu, a computer copies the link. */
export async function share(text, url) {
    if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
        try {
            await navigator.share({ text, url });
            return;
        } catch (error) {
            if (error.name === 'AbortError') return;   // closed without choosing
        }
    }
    try {
        await navigator.clipboard.writeText(url);
        showNotice('Link gekopieerd');
    } catch {
        window.prompt('Kopieer deze link:', url);
    }
}
