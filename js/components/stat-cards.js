/**
 * components/stat-cards.js — What opens when someone clicks a statistic
 *
 * One place for the lists behind the stat cards on the home, statistics and archive pages.
 */

import { makeButton } from '../core/a11y.js';
import { matchLink, playerLink } from '../core/share.js';
import { formatName, getOpponent, getDynamoGoals, getOpponentGoals, goalsConcededByTeam } from '../core/helpers.js';

const icon       = name => `<i class="icon-${name}-solid"></i>`;
const resultIcon = (cls, name) => `<div class="result-icon ${cls}">${icon(name)}</div>`;

const margin   = match => getDynamoGoals(match) - getOpponentGoals(match);
const byMargin = (a, b) => margin(b) - margin(a);   // biggest win first

/** What each card opens. `list` gets { matches, players, matchItem } and returns the lines. */
const STATS = {
    matches: {
        title: 'Tegenstanders', headerIconHtml: icon('handshake'), theme: 'var(--dark-blue)',
        list: ({ matches }) => {
            const counts = {};
            matches.forEach(m => { counts[getOpponent(m)] = (counts[getOpponent(m)] || 0) + 1; });
            return Object.entries(counts)
                .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
                .map(([opponent, count]) => ({ title: opponent, badge: `${count}x` }));
        }
    },
    wins: {
        title: 'Overwinningen', headerIconHtml: resultIcon('win', 'check'), theme: 'var(--light-green)',
        list: ({ matches, matchItem }) => matches.filter(m => m.result === 'winst').sort(byMargin).map(matchItem)
    },
    draws: {
        title: 'Gelijkspelen', headerIconHtml: resultIcon('draw', 'minus'), theme: 'var(--golden-yellow)',
        list: ({ matches, matchItem }) => matches.filter(m => m.result === 'gelijk')
            .sort((a, b) => getDynamoGoals(b) - getDynamoGoals(a)).map(matchItem)
    },
    losses: {
        title: 'Nederlagen', headerIconHtml: resultIcon('loss', 'xmark'), theme: 'var(--soft-coral)',
        list: ({ matches, matchItem }) => matches.filter(m => m.result === 'verlies')
            .sort((a, b) => byMargin(b, a)).map(matchItem)
    },
    goals: {
        title: 'Doelpunten', headerIconHtml: icon('futbol'), theme: 'var(--dynamo-red)',
        list: ({ players }) => players.filter(p => p.goals > 0)
            .sort((a, b) => b.goals - a.goals)
            .map(p => ({ title: formatName(p.name), badge: p.goals, href: playerLink(p) }))
    },
    conceded: {
        title: 'Tegendoelpunten', headerIconHtml: icon('futbol'), theme: 'var(--dynamo-red)',
        list: ({ matches }) => goalsConcededByTeam(matches)
    },
    cleanSheets: {
        title: 'Clean sheets', headerIconHtml: icon('shield-halved'), theme: 'var(--golden-yellow)',
        list: ({ matches, matchItem }) => matches.filter(m => getOpponentGoals(m) === 0).sort(byMargin).map(matchItem)
    }
};

/**
 * Makes the stat cards open their list.
 *   selector   the cards, in the order of `stats`
 *   stats      keys of STATS
 *   getData    returns { matches, players } when a card is clicked (may be a promise)
 *   showYear   also show the year of each match
 */
export function bindStatCards(selector, stats, getData, { showYear = false } = {}) {
    const matchItem = m => {
        const year = showYear ? m.dateTime.date.match(/\d{4}/)?.[0] : null;
        return { title: getOpponent(m), subtitle: [m.dateTime.displayDate, year].filter(Boolean).join(' '), badge: m.score, href: matchLink(m) };
    };

    document.querySelectorAll(selector).forEach((card, i) => {
        if (!stats[i]) return;
        const { list, ...header } = STATS[stats[i]];

        makeButton(card, { opensDialog: true });
        card.addEventListener('click', async () => {
            const data = await getData(stats[i]);
            window.statModal?.show({ ...header, data: list({ ...data, matchItem }) }, card);
        });
    });
}
