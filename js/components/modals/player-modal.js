/**
 * components/modals/player-modal.js — Player modal
 *
 * Displays detailed player information in a modal with FLIP animation.
 * Extends ModalBase and is exposed globally as window.playerModal.
 */

import { escapeHtml, formatName, getOpponent, POSITION_LABEL_MAP, resultToClass, scoringRecord, slug } from '../../core/helpers.js';
import { findPlayer, matchLink, playerLink } from '../../core/share.js';
import { fetchAllMatches, fetchAllTimePlayers } from '../../services/data-service.js';
import { ModalBase } from './modal-base.js';

/** A match in which the player scored, with a link to that match */
function scoredItem({ match, goals }) {
    const { date, displayDate } = match.dateTime;
    const details = `${displayDate} ${date.split('-')[2]}, ${match.isHome ? 'thuis' : 'uit'},`;
    return `
        <li class="${resultToClass(match.result)}">
            <a href="${escapeHtml(matchLink(match))}">
                <span><strong>${escapeHtml(getOpponent(match))}</strong><small>${escapeHtml(details)} <span class="nowrap">${escapeHtml(match.score)}</span></small></span>
                <span class="modal-list-value"><i class="icon-futbol-solid" aria-hidden="true"></i> ${goals}<span class="sr-only"> ${goals === 1 ? 'doelpunt' : 'doelpunten'}</span></span>
            </a>
        </li>`;
}

class PlayerModal extends ModalBase {

    constructor() {
        super('player');
    }

    async _loadExtra() {
        const [players, matches] = await Promise.all([fetchAllTimePlayers(), fetchAllMatches()]);
        return { players, matches };
    }

    _fillExtra({ name = '' }, extra) {
        this.renderSeasons((extra && findPlayer(extra.players, slug(name))?.seasons) ?? []);
        this.renderGoals(extra ? scoringRecord(extra.matches, name) : { matches: [] });
    }

    _fill(playerData) {
        const {
            name            = 'Onbekende speler',
            position        = '',
            flagSrc         = '../img/icons/flags/belgium.svg',
            gamesThisSeason = 0,
            gamesTotal      = 0,
            goalsThisSeason = 0,
            goalsTotal      = 0,
            isFormer        = false   // not in this season's team: only the all-time numbers are known
        } = playerData;

        this.shared = { text: `${formatName(name)} - Dynamo Beirs`, url: playerLink({ name }) };

        const modalContent = this.modal.querySelector('.modal-content');
        if (modalContent) {
            modalContent.classList.remove('goalkeeper', 'defender', 'midfielder', 'attacker');
            modalContent.classList.add(position.toLowerCase());
            this.renderContent(name, position, flagSrc, gamesThisSeason, gamesTotal, goalsThisSeason, goalsTotal);
            modalContent.querySelector('.season-stats-section').style.display = isFormer ? 'none' : '';
            modalContent.querySelector('#nationalityFlag').style.display      = isFormer ? 'none' : '';
            modalContent.scrollTop = 0;
        }
    }

    /* Content Population */

    renderContent(name, position, flagSrc, gamesThisSeason, gamesTotal, goalsThisSeason, goalsTotal) {
        const nameEl = this.modal.querySelector('#modalPlayerName');
        if (nameEl) nameEl.textContent = name;

        const positionEl = this.modal.querySelector('#playerPosition');
        if (positionEl) positionEl.textContent = POSITION_LABEL_MAP[position.toLowerCase()] || position;

        const flagEl = this.modal.querySelector('#nationalityFlag');
        if (flagEl) {
            flagEl.src = flagSrc;
            flagEl.alt = 'Vlag';
        }

        const gamesThisSeasonEl = this.modal.querySelector('#gamesThisSeason');
        if (gamesThisSeasonEl) gamesThisSeasonEl.textContent = gamesThisSeason;

        const gamesTotalEl = this.modal.querySelector('#gamesTotal');
        if (gamesTotalEl) gamesTotalEl.textContent = gamesTotal;

        const goalsThisSeasonEl = this.modal.querySelector('#goalsThisSeason');
        if (goalsThisSeasonEl) goalsThisSeasonEl.textContent = goalsThisSeason;

        const goalsTotalEl = this.modal.querySelector('#goalsTotal');
        if (goalsTotalEl) goalsTotalEl.textContent = goalsTotal;
    }

    renderSeasons(seasons) {
        const section = this.modal.querySelector('#playerSeasons');
        section.hidden = seasons.length === 0;
        section.querySelector('tbody').innerHTML = seasons
            .map(({ season, matches, goals }) => `<tr><th scope="row">${escapeHtml(season)}</th><td>${matches}</td><td>${goals}</td></tr>`)
            .join('');
    }

    renderGoals({ matches, favourites, most }) {
        const section = this.modal.querySelector('#playerGoals');
        section.hidden = matches.length === 0;
        if (section.hidden) return;

        // Only worth telling when it stands out
        const favourite = most > 1 && favourites.length <= 2
            ? `<p class="player-favourite">Het vaakst tegen ${favourites.map(escapeHtml).join(' en ')}: ${most} doelpunten</p>`
            : '';
        section.querySelector('.player-goals-body').innerHTML =
            favourite + this._listHtml(matches.map(scoredItem), `Toon alle ${matches.length} wedstrijden`);
    }
}

/* Global Instance */

window.playerModal = new PlayerModal();

document.addEventListener('DOMContentLoaded', () => {
    window.playerModal.init();
});