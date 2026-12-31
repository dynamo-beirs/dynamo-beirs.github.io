/**
 * components/modals/linked-window.js — What a link to a match or player opens
 *
 * Links look like /html/matches.html?wedstrijd=... and /html/players.html?speler=... (core/share.js).
 * On the site itself they open a window on the page the visitor is on (see modal-base.js).
 * The windows are loaded when needed, so this works on every page.
 */

import { findMatch, findPlayer } from '../../core/share.js';
import { fetchAllPastMatches, fetchAllTimePlayers, fetchCurrentSeasonMatches, fetchSeasonPlayers } from '../../services/data-service.js';

/** The match, also one of a past season or one that was cancelled, or null. Only fails when neither list can be loaded. */
export async function linkedMatch(key) {
    const lists  = await Promise.allSettled([fetchCurrentSeasonMatches(), fetchAllPastMatches()]);
    if (lists.every(list => list.status === 'rejected')) throw lists[0].reason;
    const [season, all] = lists.map(list => list.value);
    const match  = findMatch([...(season?.all ?? []), ...(all ?? [])], key);
    return match && { ...match, isUpcoming: !match.score };
}

/** The player, or null. For someone of a past season only the all-time numbers are known. */
export async function linkedPlayer(key) {
    const current = findPlayer(await fetchSeasonPlayers(), key);
    if (current) return current;
    const player = findPlayer(await fetchAllTimePlayers(), key);
    return player && { name: player.name, position: player.position, gamesTotal: player.matches, goalsTotal: player.goals, isFormer: true };
}

/** { data, modal } of a link: what it points to (null when not found) and the window for it. */
export async function loadLinked({ type, key }) {
    const isMatch = type === 'wedstrijd';
    const [data]  = await Promise.all([
        isMatch ? linkedMatch(key) : linkedPlayer(key),
        isMatch ? import('./match-modal.js') : import('./player-modal.js')
    ]);
    return { data, modal: isMatch ? window.matchModal : window.playerModal };
}
