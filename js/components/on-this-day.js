/**
 * components/on-this-day.js — "Op deze dag" on the home page
 *
 * The matches of past years that were played on today's date.
 */

import { escapeHtml, resultToClass } from '../core/helpers.js';

/** Matches from fetchAllMatches() -> [{ match, years }], the most recent year first. */
export function findOnThisDay(matches, today = new Date()) {
    return matches
        .filter(match => match.result && match.score)
        .map(match => {
            const [day, month, year] = match.dateTime.date.split('-').map(Number);
            const sameDay = day === today.getDate() && month === today.getMonth() + 1;
            return { match, years: sameDay ? today.getFullYear() - year : 0 };
        })
        .filter(({ years }) => years > 0)
        .sort((a, b) => a.years - b.years);
}

function matchItem({ match, years }) {
    const details = `${years} jaar geleden, ${match.isHome ? 'thuis' : 'uit'}, ${match.result}`;
    const item    = document.createElement('li');
    item.innerHTML = `
        <button type="button" class="highlight ${resultToClass(match.result)}" aria-haspopup="dialog">
            <span><strong>${escapeHtml(match.title)}</strong> <small>${escapeHtml(details)}</small></span>
            <span class="highlight-value">${escapeHtml(match.score)}</span>
        </button>`;

    const button = item.querySelector('button');
    button.addEventListener('click', () => window.matchModal?.show(match, button));
    return item;
}

/** Shows the section, or leaves it out when there was no match on this date. */
export function renderOnThisDay(matches, today = new Date()) {
    const found = findOnThisDay(matches, today);
    document.getElementById('on-this-day').hidden = found.length === 0;
    document.getElementById('on-this-day-date').textContent = today.toLocaleDateString('nl-BE', { day: 'numeric', month: 'long' });
    document.getElementById('on-this-day-list').replaceChildren(...found.map(matchItem));
}
