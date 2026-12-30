/**
 * components/countdown.js — Countdown timer
 *
 * Shows the next match with its sponsor and counts down to the kick-off
 * (#countdown, #next-match-title, #home-match-sponsor).
 */

import { escapeHtml, kickoffTime, MATCH_MINUTES } from '../core/helpers.js';

/* Internal Module State */

let _upcomingMatches   = [];
let _countdownInterval = null;
let _liveTimeout       = null;

/* Countdown Timer */

export function startCountdown(upcomingMatches) {
    _upcomingMatches = upcomingMatches;
    showNextMatch();
}

function showNextMatch() {
    const countdownEl = document.getElementById('countdown');
    const titleEl     = document.getElementById('next-match-title');
    if (!countdownEl || !titleEl) return;

    clearInterval(_countdownInterval);
    clearTimeout(_liveTimeout);
    showLive(countdownEl, false);

    // The first match that is not over yet: it may be going on now
    const now         = Date.now();
    const endOf       = match => kickoffTime(match.dateTime) + MATCH_MINUTES * 60 * 1000;
    const targetMatch = _upcomingMatches.find(match => endOf(match) > now);
    const targetDate  = targetMatch ? kickoffTime(targetMatch.dateTime) : NaN;

    showSponsor(targetMatch?.sponsor);
    if (!targetMatch) {
        titleEl.textContent       = 'Geen wedstrijden gepland in de nabije toekomst.';
        countdownEl.style.display = 'none';
        return;
    }

    titleEl.innerHTML = `<button type="button" class="next-match-btn" aria-haspopup="dialog">${escapeHtml(targetMatch.title)}</button>`;
    const button = titleEl.firstElementChild;
    button.addEventListener('click', () => window.matchModal?.show({ ...targetMatch, isUpcoming: true }, button));

    if (targetDate <= now) {
        countdownEl.style.display = 'none';
        showLive(countdownEl, true);
        _liveTimeout = setTimeout(showNextMatch, endOf(targetMatch) - now);   // then on to the next match
        return;
    }

    countdownEl.style.display = 'flex';

    const unitEls = {
        days:    document.getElementById('days'),
        hours:   document.getElementById('hours'),
        minutes: document.getElementById('minutes'),
        seconds: document.getElementById('seconds')
    };

    function tickCountdown() {
        const distance = targetDate - Date.now();

        if (distance <= 0) {
            clearInterval(_countdownInterval);
            showNextMatch();
            return;
        }

        const values = {
            days:    Math.floor(distance / 86400000),
            hours:   Math.floor((distance % 86400000) / 3600000),
            minutes: Math.floor((distance % 3600000)  / 60000),
            seconds: Math.floor((distance % 60000)    / 1000)
        };

        for (const key in values) {
            if (unitEls[key]) {
                unitEls[key].textContent = values[key] < 10 ? '0' + values[key] : values[key];
            }
        }
    }

    tickCountdown();
    _countdownInterval = setInterval(tickCountdown, 1000);
}

function showSponsor(sponsor) {
    const block = document.getElementById('home-match-sponsor');
    if (!block) return;

    block.style.display = sponsor ? 'block' : 'none';
    if (!sponsor) return;

    const link = document.getElementById('home-sponsor-link');
    const logo = document.getElementById('home-sponsor-logo');
    link.href  = sponsor.url;
    link.title = `Bezoek website van ${sponsor.name} - Matchbalsponsor`;
    logo.src   = sponsor.logo;
    logo.alt   = `Logo ${sponsor.name}`;
}

/** The line that takes the place of the countdown during a match. */
function showLive(countdownEl, live) {
    let line = document.getElementById('countdown-live');
    if (!line && live) {
        line = document.createElement('p');
        line.id          = 'countdown-live';
        line.className   = 'countdown-live';
        line.textContent = 'De wedstrijd is bezig';
        countdownEl.after(line);
    }
    if (line) line.hidden = !live;
}
