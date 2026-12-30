/**
 * components/match-image.js — Picture of a match, to post on Instagram
 *
 * Draws a 1080x1350 picture (4:5): the score and the scorers of a played match, or the day,
 * the time and the stadium of a match to come. Both with the match ball sponsor.
 * Loaded by the match window when someone asks for the picture.
 */

import { getOpponent, parseDate, resultToClass } from '../core/helpers.js';
import { matchKey } from '../core/share.js';

const WIDTH  = 1080;
const HEIGHT = 1350;
const CENTER = WIDTH / 2;
const MARGIN = 90;

const FOOTER      = 90;   // height of the red band at the bottom, with the address of the site
const LOGO        = '/img/logos/red-outlined-logo-large.png';
const LOGO_HEIGHT = 220;
const LOGO_TOP    = HEIGHT - FOOTER - LOGO_HEIGHT - 20;   // just above the band
const RESULT_TONE = { win: '--light-green', draw: '--golden-yellow', loss: '--soft-coral' };

const token = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

function loadImage(src) {
    return new Promise((resolve, reject) => {
        const image = new Image();
        image.crossOrigin = 'anonymous';   // a logo from a site that does not allow this cannot be drawn
        image.onload  = () => resolve(image);
        image.onerror = () => reject(new Error(`Image not loaded: ${src}`));
        image.src = src;
        setTimeout(() => reject(new Error(`Image too slow: ${src}`)), 8000);
    });
}

/** Text in the middle of the picture, smaller when it does not fit. */
function drawText(ctx, text, y, { size, weight, color, maxWidth = WIDTH - 2 * MARGIN }) {
    const font = px => `${weight} ${px}px Poppins, sans-serif`;
    ctx.font = font(size);
    const width = ctx.measureText(text).width;
    if (width > maxWidth) ctx.font = font(Math.floor(size * maxWidth / width));
    ctx.fillStyle = color;
    ctx.fillText(text, CENTER, y);
}

/** The score or the kick-off time, in a rounded box. */
function drawBox(ctx, text, y, tone) {
    ctx.beginPath();
    ctx.roundRect(CENTER - 210, y - 85, 420, 170, 85);
    ctx.fillStyle = 'white';
    ctx.fill();
    ctx.lineWidth   = 12;
    ctx.strokeStyle = tone;
    ctx.stroke();
    drawText(ctx, text, y + 8, { size: 110, weight: 800, color: token('--dark-gray'), maxWidth: 340 });
}

/** The scorers between two heights: smaller letters when there are many. */
function drawScorers(ctx, scorers, top, bottom) {
    if (!scorers.length) return;
    const line = Math.min(56, (bottom - top - 60) / scorers.length);
    const y    = top + (bottom - top - 60 - line * scorers.length) / 2;

    drawText(ctx, 'Doelpuntenmakers', y + 30, { size: 34, weight: 700, color: token('--dynamo-red') });
    scorers.forEach(([name, goals], i) => {
        const text = goals > 1 ? `${name} (${goals}x)` : name;
        drawText(ctx, text, y + 60 + line * (i + 0.5), { size: Math.round(line * 0.68), weight: 600, color: token('--dark-gray') });
    });
}

function drawSponsor(ctx, sponsor, logo, y) {
    drawText(ctx, 'Matchbalsponsor', y, { size: 28, weight: 600, color: token('--medium-gray') });
    if (!logo) {
        drawText(ctx, sponsor.name, y + 65, { size: 46, weight: 700, color: token('--dark-gray') });
        return;
    }
    const scale = Math.min(420 / logo.naturalWidth, 100 / logo.naturalHeight);
    const [w, h] = [logo.naturalWidth * scale, logo.naturalHeight * scale];
    ctx.drawImage(logo, CENTER - w / 2, y + 80 - h / 2, w, h);
}

/** "zondag 17 januari" */
const fullDate = ({ date }) => parseDate(date).toLocaleDateString('nl-BE', { weekday: 'long', day: 'numeric', month: 'long' });

function drawTeams(ctx, title, y) {
    const [home, away] = title.split(' vs ');
    drawText(ctx, home, y, { size: 68, weight: 800, color: token('--dark-gray') });
    drawText(ctx, 'vs', y + 64, { size: 34, weight: 600, color: token('--medium-gray') });
    drawText(ctx, away, y + 128, { size: 68, weight: 800, color: token('--dark-gray') });
}

function drawResult(ctx, match, scorers) {
    const { title, score, result, dateTime, stadium, sponsor } = match;
    const year = matchKey(match).slice(0, 4);

    ctx.save();
    if (!scorers.length) ctx.translate(0, sponsor ? 80 : 160);   // nothing below the date: use the space
    drawTeams(ctx, title, 140);
    drawBox(ctx, score.replace('-', ' - '), 430, token(RESULT_TONE[resultToClass(result)]));
    drawText(ctx, [`${dateTime.displayDate} ${year}`, stadium].filter(Boolean).join(', '), 565, { size: 32, weight: 600, color: token('--medium-gray') });
    ctx.restore();

    drawScorers(ctx, scorers, 595, sponsor ? 830 : LOGO_TOP - 20);
}

function drawAnnouncement(ctx, { title, dateTime, stadium, sponsor }) {
    ctx.save();
    if (!sponsor) ctx.translate(0, 90);
    drawText(ctx, 'Komende wedstrijd', 100, { size: 38, weight: 700, color: token('--dynamo-red') });
    drawTeams(ctx, title, 205);
    drawBox(ctx, dateTime.time, 495, token('--dusty-blue'));
    drawText(ctx, fullDate(dateTime), 650, { size: 50, weight: 700, color: token('--dark-gray') });
    drawText(ctx, stadium, 720, { size: 38, weight: 600, color: token('--medium-gray') });
    ctx.restore();
}

/**
 * match     a played match, or one to come (isUpcoming)
 * scorers   [[name, goals], ...]
 * Returns the picture as a PNG file.
 */
export async function createMatchImage(match, scorers) {
    const { title, stadium, sponsor, isUpcoming } = match;
    const words = [title, stadium, sponsor?.name, ...scorers.map(([name]) => name)].join('');

    const [clubLogo, sponsorLogo] = await Promise.all([
        loadImage(LOGO),
        sponsor ? loadImage(sponsor.logo).catch(() => null) : null,
        ...[600, 700, 800].map(weight => document.fonts.load(`${weight} 40px Poppins`, words).catch(() => null))
    ]);

    const canvas = document.createElement('canvas');
    canvas.width  = WIDTH;
    canvas.height = HEIGHT;
    const ctx = canvas.getContext('2d');
    ctx.textAlign    = 'center';
    ctx.textBaseline = 'middle';

    ctx.fillStyle = token('--off-white');
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.fillStyle = token('--dynamo-red');
    ctx.fillRect(0, HEIGHT - FOOTER, WIDTH, FOOTER);

    const logoWidth = LOGO_HEIGHT * clubLogo.naturalWidth / clubLogo.naturalHeight;
    ctx.drawImage(clubLogo, CENTER - logoWidth / 2, LOGO_TOP, logoWidth, LOGO_HEIGHT);

    if (isUpcoming) drawAnnouncement(ctx, match);
    else drawResult(ctx, match, scorers);
    if (sponsor) drawSponsor(ctx, sponsor, sponsorLogo, 860);
    drawText(ctx, window.location.host, HEIGHT - FOOTER / 2, { size: 32, weight: 600, color: 'white' });

    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('No picture');
    return new File([blob], `${matchKey(match)}${isUpcoming ? '-aankondiging' : ''}.png`, { type: 'image/png' });
}

/** What the picture shows, for people who cannot see it. */
export function imageLabel(match) {
    const { title, score, dateTime, stadium, isUpcoming } = match;
    const teams = title.replace(' vs ', ' - ');
    return isUpcoming
        ? `Aankondiging: ${teams}, ${fullDate(dateTime)} om ${dateTime.time}, ${stadium}`
        : `Uitslag tegen ${getOpponent(match)}: ${teams} ${score}`;
}
