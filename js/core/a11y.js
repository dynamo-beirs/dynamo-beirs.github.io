/**
 * core/a11y.js — Keyboard and screen reader support
 *
 * Small helpers that make the site's own controls (cards, lists, tables) work like
 * real buttons: reachable with Tab, usable with Enter and Space, with a spoken name.
 */

import { relativeDate } from './helpers.js';

/** Enter and Space do the same as a click, as on a real button. */
export function clickOnKeys(el) {
    if (el.dataset.keys) return;   // already done
    el.dataset.keys = 'true';

    el.addEventListener('keydown', (e) => {
        if (e.target !== el || (e.key !== 'Enter' && e.key !== ' ')) return;
        e.preventDefault();   // Space would also scroll the page
        el.click();
    });
}

/** label: what a screen reader says; without it the text inside the element. */
export function makeButton(el, { label = null, opensDialog = false } = {}) {
    if (!el) return;
    el.tabIndex = 0;
    el.setAttribute('role', 'button');
    if (label)       el.setAttribute('aria-label', label);
    if (opensDialog) el.setAttribute('aria-haspopup', 'dialog');
    clickOnKeys(el);
}

/**
 * "FC Alfa vs Dynamo Beirs, 1-2, 13 sep, winst". In the order of the text on the card,
 * so that voice control ("click on ...") finds the card by what it shows.
 */
export function matchLabel(match, { showSeason = false, waiting = false } = {}) {
    const { displayDate, time } = match.dateTime;
    const details = match.score ? [match.score, displayDate, showSeason ? match.season : null, match.result]
        : waiting ? ['Uitslag volgt', relativeDate(match.dateTime)]
        : [`${relativeDate(match.dateTime)} — ${time}`, match.stadium];
    return [match.title, ...details]
        .filter(Boolean).join(', ');
}
