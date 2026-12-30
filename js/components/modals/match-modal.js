/**
 * components/modals/match-modal.js — Match modal
 *
 * Displays detailed match information in a modal with FLIP animation.
 * Extends ModalBase and is exposed globally as window.matchModal.
 */

import { escapeHtml, getOpponent, headToHead, resultToClass } from '../../core/helpers.js';
import { canShareFile, matchKey, matchLink, shareFile, showNotice } from '../../core/share.js';
import { fetchAllMatches } from '../../services/data-service.js';
import { ModalBase } from './modal-base.js';

const H2H_SHOWN = 5;     // matches in the head to head before "Toon alle"
const H2H_WAIT  = 250;   // ms the window waits for the list of all matches, so that it does not grow while it opens

class MatchModal extends ModalBase {

    constructor() {
        super('match');
        this.current = null;   // the match in the window
        this.picture = null;   // { file, url } of the result, once it is made
    }

    async show(matchData = {}, originEl = null) {
        this.current     = matchData;
        const allMatches = fetchAllMatches().catch(() => null);
        this.allMatches  = await Promise.race([allMatches, new Promise(done => setTimeout(done, H2H_WAIT))]);
        if (this.current !== matchData) return;   // another match was clicked in the meantime

        const opened = super.show(matchData, originEl);
        if (!this.allMatches) {
            const late = await allMatches;
            await opened;
            if (late && this.isInitialized && this.current === matchData) this.renderHeadToHead(matchData, late);
        }
        return opened;
    }

    _fill(matchData) {
        const {
            title       = 'Wedstrijddetails',
            dateTime    = {},
            season      = '',
            stadium     = 'Onbekend stadion',
            goalscorers = [],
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
            this.renderContent(title, dateTime, season, stadium, goalscorers, score, isUpcoming, isHome, sponsor);
            this.renderHeadToHead(matchData, this.allMatches);
            this.resetResultImage(!isUpcoming && !!score && !!result);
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

    renderContent(title, dateTime, season, stadium, goalscorers, score, isUpcoming, isHome, sponsor) {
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
            if (!isUpcoming) this.renderGoalscorers(goalscorers);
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

    renderGoalscorers(goalscorers) {
        const list = this.modal.querySelector('#goalscorersList');
        if (!list) return;

        if (goalscorers.length === 0) {
            list.innerHTML = '<li class="goalscorer-item">Geen doelpuntenmakers</li>';
            return;
        }

        list.innerHTML = '';
        this.countGoals(goalscorers).forEach(([player, goals]) => {
            const li     = document.createElement('li');
            li.className = 'goalscorer-item';
            li.innerHTML = `${'<i class="icon-futbol-solid"></i> '.repeat(goals)}${escapeHtml(player)}`;
            list.appendChild(li);
        });
    }

    /* Picture of the result: the first click makes it, the next one shares or saves it */

    bindEvents() {
        super.bindEvents();
        this.modal.querySelector('.result-image-btn').addEventListener('click', () => {
            if (this.picture) shareFile(this.picture.file, this.picture.url);
            else this.makeResultImage();
        });
    }

    resetResultImage(isPlayed) {
        const section = this.modal.querySelector('#resultImage');
        const button  = section.querySelector('.result-image-btn');
        if (this.picture) URL.revokeObjectURL(this.picture.url);
        this.picture = null;

        section.hidden = !isPlayed;
        section.querySelector('img').hidden = true;
        button.disabled    = false;
        button.textContent = 'Maak afbeelding van uitslag';
    }

    async makeResultImage() {
        const match   = this.current;
        const button  = this.modal.querySelector('.result-image-btn');
        const preview = this.modal.querySelector('.result-image-preview');
        button.disabled    = true;
        button.textContent = 'Even geduld...';

        try {
            const { createResultImage, imageLabel } = await import('../result-image.js');
            const file = await createResultImage(match, this.countGoals(match.goalscorers ?? []));
            if (this.current !== match) return;   // another match was opened in the meantime

            this.picture       = { file, url: URL.createObjectURL(file) };
            preview.src        = this.picture.url;
            preview.alt        = imageLabel(match);
            preview.hidden     = false;
            button.textContent = canShareFile(file) ? 'Deel afbeelding' : 'Bewaar afbeelding';
        } catch (error) {
            console.error('Failed to make the picture:', error);
            if (this.current !== match) return;
            showNotice('De afbeelding kon niet worden gemaakt. Probeer het opnieuw.');
            button.textContent = 'Maak afbeelding van uitslag';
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
            <ul class="h2h-matches">${matches.map((match, i) => this.headToHeadItem(match, matchKey(match) === thisKey, i >= H2H_SHOWN)).join('')}</ul>
            ${matches.length > H2H_SHOWN ? `<button type="button" class="modal-btn h2h-more">Toon alle ${matches.length} wedstrijden</button>` : ''}`;

        const more = body.querySelector('.h2h-more');
        more?.addEventListener('click', () => {
            const rest = body.querySelectorAll('.h2h-matches [hidden]');
            rest.forEach(item => { item.hidden = false; });
            more.remove();
            rest[0].tabIndex = -1;
            rest[0].focus({ preventScroll: true });
        });
    }

    headToHeadItem(match, isThisMatch, isHidden) {
        const year    = match.dateTime.date.split('-')[2];
        const details = [match.isHome ? 'Thuis' : 'Uit', match.result, isThisMatch && 'deze wedstrijd'].filter(Boolean).join(', ');
        return `
            <li class="${resultToClass(match.result)}"${isHidden ? ' hidden' : ''}>
                <span><strong>${escapeHtml(`${match.dateTime.displayDate} ${year}`)}</strong><small>${escapeHtml(details)}</small></span>
                <span class="h2h-score">${escapeHtml(match.score)}</span>
            </li>`;
    }
}

/* Global Instance */

window.matchModal = new MatchModal();

document.addEventListener('DOMContentLoaded', () => {
    window.matchModal.init();
});