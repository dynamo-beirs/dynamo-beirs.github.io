/**
 * components/modals/match-modal.js — Match modal
 *
 * Displays detailed match information in a modal with FLIP animation.
 * Extends ModalBase and is exposed globally as window.matchModal.
 */

import { escapeHtml, getOpponent, headToHead, resultToClass } from '../../core/helpers.js';
import { matchKey, matchLink } from '../../core/share.js';
import { fetchAllMatches } from '../../services/data-service.js';
import { ModalBase } from './modal-base.js';

const H2H_SHOWN = 5;     // matches in the head to head before "Toon alle"
const H2H_WAIT  = 250;   // ms the window waits for the list of all matches, so that it does not grow while it opens

class MatchModal extends ModalBase {

    constructor() {
        super('match');
        this.current = null;   // the match in the window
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

    renderGoalscorers(goalscorers) {
        const list = this.modal.querySelector('#goalscorersList');
        if (!list) return;

        if (goalscorers.length === 0) {
            list.innerHTML = '<li class="goalscorer-item">Geen doelpuntenmakers</li>';
            return;
        }

        list.innerHTML = '';
        const counts = {};

        if (typeof goalscorers[0] === 'object') {
            goalscorers.forEach(s => {
                const name = s.player || s.name;
                counts[name] = (counts[name] || 0) + (s.goals || 1);
            });
        } else {
            goalscorers.forEach(name => {
                counts[name] = (counts[name] || 0) + 1;
            });
        }

        Object.entries(counts).forEach(([player, goals]) => {
            const li     = document.createElement('li');
            li.className = 'goalscorer-item';
            li.innerHTML = `${'<i class="icon-futbol-solid"></i> '.repeat(goals)}${escapeHtml(player)}`;
            list.appendChild(li);
        });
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
            ${matches.length > H2H_SHOWN ? `<button type="button" class="h2h-more">Toon alle ${matches.length} wedstrijden</button>` : ''}`;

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