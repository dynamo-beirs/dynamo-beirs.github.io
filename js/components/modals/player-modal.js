/**
 * components/modals/player-modal.js — Player modal
 *
 * Displays detailed player information in a modal with FLIP animation.
 * Extends ModalBase and is exposed globally as window.playerModal.
 */

import { ModalBase } from './modal-base.js';
import { formatName, POSITION_LABEL_MAP } from '../../core/helpers.js';
import { playerLink } from '../../core/share.js';

class PlayerModal extends ModalBase {

    constructor() {
        super('player');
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
}

/* Global Instance */

window.playerModal = new PlayerModal();

document.addEventListener('DOMContentLoaded', () => {
    window.playerModal.init();
});