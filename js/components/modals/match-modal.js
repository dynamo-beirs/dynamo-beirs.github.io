/**
 * components/modals/match-modal.js — Match modal
 *
 * Displays detailed match information in a modal with FLIP animation.
 * Extends ModalBase and is exposed globally as window.matchModal.
 */

import { escapeHtml, getOpponent, headToHead, kickoffTime, resultToClass, slug } from '../../core/helpers.js';
import { canShareFile, findPlayer, forgetSharedKey, matchKey, matchLink, playerLink, shareFile, showNotice } from '../../core/share.js';
import { fetchAllMatches, fetchAllTimePlayers } from '../../services/data-service.js';
import { ModalBase } from './modal-base.js';

class MatchModal extends ModalBase {

    constructor() {
        super('match');
        this.picture = null;   // { file, url } of the match, once it is made
    }

    async _loadExtra() {
        const [matches, players] = await Promise.all([fetchAllMatches(), fetchAllTimePlayers().catch(() => [])]);
        return { matches, players };
    }

    _fillExtra(matchData, extra) {
        this.renderHeadToHead(matchData, extra?.matches);
        this.renderGoalscorers(matchData.goalscorers ?? [], extra?.players);
    }

    _fill(matchData) {
        const {
            title       = 'Wedstrijddetails',
            dateTime    = {},
            season      = '',
            stadium     = 'Onbekend stadion',
            score       = null,
            result      = null,
            isUpcoming  = false,
            isHome      = true,
            sponsor     = null
        } = matchData;

        this.shared = {
            text: [`${title.replace(' vs ', ' - ')}${score ? ` ${score}` : ''}`, dateTime.displayDate, score ? season : dateTime.time].filter(Boolean).join(', '),
            url:  matchLink(matchData)
        };

        const resultClass = !isUpcoming && result
            ? (result === 'winst' ? 'win' : result === 'gelijk' ? 'draw' : 'loss')
            : '';

        this.modal.classList.remove('win', 'draw', 'loss');
        if (resultClass) this.modal.classList.add(resultClass);

        const modalContent = this.modal.querySelector('.modal-content');
        if (modalContent) {
            modalContent.classList.toggle('upcoming-match', isUpcoming);
            this.renderContent(title, dateTime, season, stadium, score, isUpcoming, isHome, sponsor);
            this.resetMatchImage(matchData);
            modalContent.scrollTop = 0;

            const sections = modalContent.querySelectorAll(
                '.modal-match-score, .goalscorers-section, .date-time-section, .stadium-section'
            );
            sections.forEach(s => {
                if ((s.matches('.modal-match-score') && (isUpcoming || !score)) ||
                    (s.matches('.goalscorers-section') && isUpcoming)) {
                    s.style.display = 'none';
                } else {
                    s.style.display = s.matches('.modal-match-score') ? 'flex' : 'block';
                }
            });
        }
    }

    /* Content Population */

    renderContent(title, dateTime, season, stadium, score, isUpcoming, isHome, sponsor) {
        const titleEl = this.modal.querySelector('#modalMatchTitle');
        if (titleEl) {
            const [homeTeam, awayTeam] = title.split(' vs ').map(t => t.trim());
            const homeEl = titleEl.querySelector('.home-team');
            const awayEl = titleEl.querySelector('.away-team');
            if (homeEl && awayEl) {
                homeEl.textContent = homeTeam || '';
                awayEl.textContent = awayTeam || '';
            }
        }

        const scoreEl        = this.modal.querySelector('#modalMatchScore');
        const scoreDisplayEl = this.modal.querySelector('.score-display');
        if (scoreEl && scoreDisplayEl) {
            scoreEl.style.display = isUpcoming ? 'none' : 'flex';
            if (score && !isUpcoming) scoreDisplayEl.textContent = score;
        }

        const dateEl = this.modal.querySelector('#matchDate');
        const timeEl = this.modal.querySelector('#matchTime');
        if (dateEl && timeEl) {
            dateEl.innerHTML = `<i class="icon-calendar-solid"></i> ${escapeHtml(dateTime.displayDate || 'Nog niet bekend')}`;
            timeEl.innerHTML = `<i class="icon-clock-solid"></i> ${escapeHtml(dateTime.time || 'Nog niet bekend')}`;
        }

        const seasonEl = this.modal.querySelector('#matchSeason');
        if (seasonEl) seasonEl.textContent = season;

        const stadiumEl = this.modal.querySelector('#stadiumName');
        if (stadiumEl) stadiumEl.innerHTML = `<i class="icon-location-dot-solid"></i> ${escapeHtml(stadium)}`;

        const goalscorersSection = this.modal.querySelector('.goalscorers-section');
        if (goalscorersSection) {
            goalscorersSection.style.display = isUpcoming ? 'none' : 'block';
        }

        const sponsorSection = this.modal.querySelector('#modalMatchSponsor');
        if (sponsorSection) {
            if (sponsor?.name && sponsor?.logo) {
                sponsorSection.style.display = 'block';

                const sponsorLogo = this.modal.querySelector('#modalSponsorLogo');
                if (sponsorLogo) {
                    sponsorLogo.src = sponsor.logo;
                    sponsorLogo.alt = `Sponsor: ${sponsor.name}`;
                }

                const sponsorLink = this.modal.querySelector('#modalSponsorLink');
                if (sponsorLink) {
                    sponsorLink.href = sponsor.url || '#';
                    sponsorLink.title = `Bezoek ${sponsor.name}`;
                }

                const sponsorName = this.modal.querySelector('#modalSponsorName');
                if (sponsorName) sponsorName.textContent = sponsor.name;
            } else {
                sponsorSection.style.display = 'none';
            }
        }
    }

    /** [[name, goals], ...], every player once */
    countGoals(goalscorers) {
        const counts = {};
        goalscorers.forEach(({ player, goals }) => { counts[player] = (counts[player] || 0) + goals; });
        return Object.entries(counts);
    }

    /** With a link to who has a profile: guest players and own goals have none. */
    renderGoalscorers(goalscorers, players = []) {
        const list = this.modal.querySelector('#goalscorersList');
        if (!list) return;

        if (goalscorers.length === 0) {
            list.innerHTML = '<li class="goalscorer-item">Geen doelpuntenmakers</li>';
            return;
        }

        list.innerHTML = '';
        this.countGoals(goalscorers).forEach(([player, goals]) => {
            const li      = document.createElement('li');
            const profile = findPlayer(players, slug(player));
            const text    = `${'<i class="icon-futbol-solid"></i> '.repeat(goals)}${escapeHtml(player)}`;
            li.innerHTML  = profile
                ? `<a class="goalscorer-item" href="${escapeHtml(playerLink(profile))}">${text}</a>`
                : `<div class="goalscorer-item">${text}</div>`;
            list.appendChild(li);
        });
    }

    /* Picture of the result, or of the match to come: the first click makes it, the next one shares or saves it */

    bindEvents() {
        super.bindEvents();
        this.modal.querySelector('.match-image-btn').addEventListener('click', () => {
            if (this.picture) shareFile(this.picture.file, this.picture.url);
            else this.makeMatchImage();
        });
    }

    resetMatchImage({ isUpcoming, score, result, dateTime }) {
        const section = this.modal.querySelector('#matchImage');
        const button  = section.querySelector('.match-image-btn');
        if (this.picture) URL.revokeObjectURL(this.picture.url);
        this.picture = null;

        // Not for a cancelled match, or one that still waits for its score
        section.hidden   = isUpcoming ? !(kickoffTime(dateTime) > Date.now()) : !score || !result;
        this.imageButton = isUpcoming ? 'Maak aankondiging' : 'Maak afbeelding van uitslag';
        section.querySelector('img').hidden = true;
        button.disabled    = false;
        button.textContent = this.imageButton;
    }

    async makeMatchImage() {
        const match   = this.current;
        const button  = this.modal.querySelector('.match-image-btn');
        const preview = this.modal.querySelector('.match-image-preview');
        button.disabled    = true;
        button.textContent = 'Even geduld...';

        try {
            const { createMatchImage, imageLabel } = await import('../match-image.js');
            const file = await createMatchImage(match, this.countGoals(match.goalscorers ?? []));
            if (this.current !== match) return;   // another match was opened in the meantime

            this.picture       = { file, url: URL.createObjectURL(file) };
            preview.src        = this.picture.url;
            preview.alt        = imageLabel(match);
            preview.hidden     = false;
            button.textContent = canShareFile(file) ? 'Deel afbeelding' : 'Bewaar afbeelding';

            // The picture pushes the button down: keep both in view
            const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            button.scrollIntoView({ block: 'end', behavior: calm ? 'auto' : 'smooth' });
        } catch (error) {
            console.error('Failed to make the picture:', error);
            if (this.current !== match) return;
            showNotice('De afbeelding kon niet worden gemaakt. Probeer het opnieuw.');
            button.textContent = this.imageButton;
        }
        button.disabled = false;
    }

    /* Head to Head */

    renderHeadToHead(matchData, allMatches) {
        const section = this.modal.querySelector('#headToHead');
        section.hidden = !allMatches || !matchData.title;
        if (section.hidden) return;

        const body    = section.querySelector('.h2h-body');
        const thisKey = matchKey(matchData);
        const { won, drawn, lost, scored, conceded, matches } = headToHead(allMatches, getOpponent(matchData));

        if (!matches.some(match => matchKey(match) !== thisKey)) {
            body.innerHTML = `<p class="h2h-note">${matchData.isUpcoming ? 'Dit wordt' : 'Dit was'} onze eerste wedstrijd tegen deze ploeg.</p>`;
            return;
        }

        const total = (cls, number, label) => `<li class="${cls}"><strong>${number}</strong> ${label}</li>`;
        body.innerHTML = `
            <ul class="h2h-totals">
                ${total('win', won, 'gewonnen')}${total('draw', drawn, 'gelijk')}${total('loss', lost, 'verloren')}
            </ul>
            <p class="h2h-note">Doelpunten: ${scored} voor, ${conceded} tegen</p>
            ${this._listHtml(matches.map(match => this.headToHeadItem(match, matchKey(match) === thisKey)), `Toon alle ${matches.length} wedstrijden`)}`;
        body.onclick = event => this.openFromList(event, matches);
    }

    headToHeadItem(match, isThisMatch) {
        const year    = match.dateTime.date.split('-')[2];
        const details = [match.isHome ? 'Thuis' : 'Uit', match.result, isThisMatch && 'deze wedstrijd'].filter(Boolean).join(', ');
        const content = `
                <span><strong>${escapeHtml(`${match.dateTime.displayDate} ${year}`)}</strong> <small>${escapeHtml(details)}</small></span>
                <span class="modal-list-value">${escapeHtml(match.score)}</span>`;
        return `
            <li class="${resultToClass(match.result)}">
                ${isThisMatch ? `<div>${content}</div>` : `<a href="${escapeHtml(matchLink(match))}">${content}</a>`}
            </li>`;
    }

    /** Another match from the list, in the same window. The link itself is for a new tab. */
    async openFromList(event, matches) {
        const link = event.target.closest('.modal-list a');
        if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();

        const card = this.originEl;   // where the window came from: closing goes back there
        forgetSharedKey();            // the address may still hold the previous match
        await this.show(matches.find(match => matchLink(match) === link.href));
        this.originEl = card;
    }
}

/* Global Instance */

window.matchModal = new MatchModal();

document.addEventListener('DOMContentLoaded', () => {
    window.matchModal.init();
});