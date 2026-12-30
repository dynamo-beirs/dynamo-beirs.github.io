/**
 * components/countdown.js — Countdown timer
 *
 * Manages the countdown to the next upcoming match and updates
 * related DOM elements (#countdown, #next-match-title, #home-match-sponsor).
 * Shares internal state between initCountdown and setCountdownData.
 */

import { kickoffTime, MATCH_MINUTES } from '../core/helpers.js';

/* Internal Module State */

let _upcomingMatches = [];
let _countdownInterval = null;
let _liveTimeout       = null;

/* Countdown Timer */

export function initCountdown() {
    const countdownEl  = document.getElementById('countdown');
    const titleEl      = document.getElementById('next-match-title');
    const sponsorBlock = document.getElementById('home-match-sponsor');
    const sponsorLink  = document.getElementById('home-sponsor-link');
    const sponsorLogo  = document.getElementById('home-sponsor-logo');

    if (!countdownEl || !titleEl) return;

    const upcomingMatches = _upcomingMatches;

    clearInterval(_countdownInterval);
    clearTimeout(_liveTimeout);
    showLive(countdownEl, false);

    // The first match that is not over yet: it may be going on now
    const now         = Date.now();
    const endOf       = match => kickoffTime(match.dateTime) + MATCH_MINUTES * 60 * 1000;
    const targetMatch = upcomingMatches.find(match => endOf(match) > now);
    const targetDate  = targetMatch ? kickoffTime(targetMatch.dateTime) : NaN;

    if (!targetMatch) {
        if (titleEl)      titleEl.textContent       = 'Geen wedstrijden gepland in de nabije toekomst.';
        if (countdownEl)  countdownEl.style.display = 'none';
        if (sponsorBlock) sponsorBlock.style.display = 'none';
        return;
    }

    titleEl.textContent = targetMatch.title;

    if (targetMatch.sponsor && sponsorBlock) {
        sponsorLink.href   = targetMatch.sponsor.url;
        sponsorLogo.src    = targetMatch.sponsor.logo;
        sponsorLogo.alt    = `Logo ${targetMatch.sponsor.name}`;
        sponsorLink.title  = `Bezoek website van ${targetMatch.sponsor.name} - Matchbalsponsor`;
        sponsorBlock.style.display = 'block';
    } else if (sponsorBlock) {
        sponsorBlock.style.display = 'none';
    }

    if (targetDate <= now) {
        countdownEl.style.display = 'none';
        showLive(countdownEl, true);
        _liveTimeout = setTimeout(initCountdown, endOf(targetMatch) - now);   // then on to the next match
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
            initCountdown();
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

/* Upcoming Match Data Sync */

export function setCountdownData(upcomingMatches) {
    _upcomingMatches = upcomingMatches;

    const titleEl      = document.getElementById('next-match-title');
    const countdownEl  = document.getElementById('countdown');
    const sponsorBlock = document.getElementById('home-match-sponsor');

    if (upcomingMatches.length === 0) {
        if (titleEl)      titleEl.textContent       = 'Geen wedstrijden gepland in de nabije toekomst.';
        if (countdownEl)  countdownEl.style.display = 'none';
        if (sponsorBlock) sponsorBlock.style.display = 'none';
        return;
    }

    const nextMatch = upcomingMatches[0];
    if (titleEl) titleEl.textContent = nextMatch.title;

    if (nextMatch.sponsor && sponsorBlock) {
        document.getElementById('home-sponsor-link').href = nextMatch.sponsor.url;
        const logo = document.getElementById('home-sponsor-logo');
        logo.src  = nextMatch.sponsor.logo;
        logo.alt  = `Logo ${nextMatch.sponsor.name}`;
        sponsorBlock.style.display = 'block';
    } else if (sponsorBlock) {
        sponsorBlock.style.display = 'none';
    }
}