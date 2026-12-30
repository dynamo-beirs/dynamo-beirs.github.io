/**
 * components/milestones.js — Milestones of players on the home page
 *
 * Who is close to a round number of matches or goals for Dynamo Beirs, or reached one in the last match.
 */

import { escapeHtml, formatName } from '../core/helpers.js';
import { playerLink } from '../core/share.js';

const CLOSE = 3;   // from this many matches or goals before the milestone
const SHOWN = 6;   // at most this many milestones

const everyQuarter = total => (Math.floor(total / 25) + 1) * 25;   // 25, 50, 75, ...
const nextGoalMark = total => (total < 10 ? 10 : everyQuarter(total));

const KINDS = [
    { icon: 'shirt',  one: 'wedstrijd', many: 'wedstrijden', done: 'gespeeld', next: everyQuarter, total: p => p.gamesTotal, last: p => (p.lastMatch.played ? 1 : 0) },
    { icon: 'futbol', one: 'doelpunt',  many: 'doelpunten',  done: 'gemaakt',  next: nextGoalMark, total: p => p.goalsTotal, last: p => p.lastMatch.goals }
];

/** Players from fetchSeasonPlayers() -> [{ name, kind, total, mark, left }], left is 0 when it was reached in the last match. */
export function findMilestones(players) {
    const found = [];
    for (const { name, ...player } of players) {
        for (const kind of KINDS) {
            const total = kind.total(player);
            const mark  = kind.next(total);
            const left  = mark - total;
            const due   = kind.next(total - kind.last(player));   // the mark they were heading for before the last match

            if (due <= total) found.push({ name, kind, total, mark: due, left: 0 });
            if (left <= CLOSE) found.push({ name, kind, total, mark, left });
        }
    }
    return found.sort((a, b) => a.left - b.left || b.mark - a.mark || a.name.localeCompare(b.name)).slice(0, SHOWN);
}

function milestoneItem({ name, kind, total, mark, left }) {
    const text = left
        ? `Nog ${left} ${left === 1 ? kind.one : kind.many} tot ${mark}`
        : `${mark} ${kind.many} ${kind.done}`;
    return `
        <li>
            <a class="milestone${left ? '' : ' reached'}" href="${escapeHtml(playerLink({ name }))}">
                <span class="milestone-text"><strong>${escapeHtml(formatName(name))}</strong><small>${text}</small></span>
                <span class="milestone-total" aria-hidden="true"><i class="icon-${left ? kind.icon : 'trophy'}-solid"></i> ${left ? total : mark}</span>
            </a>
        </li>`;
}

/** Shows the section, or leaves it out when nobody is close to a milestone. */
export function renderMilestones(players) {
    const milestones = findMilestones(players);
    document.getElementById('milestones').hidden        = milestones.length === 0;
    document.getElementById('milestones-list').innerHTML = milestones.map(milestoneItem).join('');
}
