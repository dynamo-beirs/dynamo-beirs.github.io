/**
 * components/result-image.js — Picture of a result, to post on Instagram
 *
 * Draws a 1080x1350 picture (4:5) with the score, the scorers and the match ball sponsor.
 * Loaded by the match window when someone asks for the picture.
 */

import { getOpponent, resultToClass } from '../core/helpers.js';
import { matchKey } from '../core/share.js';

const WIDTH  = 1080;
const HEIGHT = 1350;
const CENTER = WIDTH / 2;
const MARGIN = 90;

const BAND        = 200;                                      // height of the red band at the top
const FOOTER      = 90;                                       // and of the one at the bottom
const LOGO        = '/img/logos/original-logo.png';
const LOGO_SHAPE  = { x: 107, y: 348, w: 866, h: 1223 };      // the logo without the empty space around it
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

function drawScore(ctx, score, y, tone) {
    ctx.beginPath();
    ctx.roundRect(CENTER - 210, y - 85, 420, 170, 85);
    ctx.fillStyle = 'white';
    ctx.fill();
    ctx.lineWidth   = 12;
    ctx.strokeStyle = tone;
    ctx.stroke();
    drawText(ctx, score.replace('-', ' - '), y + 8, { size: 110, weight: 800, color: token('--dark-gray'), maxWidth: 340 });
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

/**
 * match     a played match
 * scorers   [[name, goals], ...]
 * Returns the picture as a PNG file.
 */
export async function createResultImage(match, scorers) {
    const { title, score, result, dateTime, stadium, sponsor } = match;
    const [home, away] = title.split(' vs ');
    const words = [title, sponsor?.name, ...scorers.map(([name]) => name)].join('');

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
    ctx.fillRect(0, 0, WIDTH, BAND);
    ctx.fillRect(0, HEIGHT - FOOTER, WIDTH, FOOTER);

    const logoHeight = 300;
    const logoWidth  = logoHeight * LOGO_SHAPE.w / LOGO_SHAPE.h;
    ctx.drawImage(clubLogo, LOGO_SHAPE.x, LOGO_SHAPE.y, LOGO_SHAPE.w, LOGO_SHAPE.h, CENTER - logoWidth / 2, 40, logoWidth, logoHeight);

    const dark = token('--dark-gray');
    const gray = token('--medium-gray');
    const year = matchKey(match).slice(0, 4);

    ctx.save();
    if (!scorers.length) ctx.translate(0, sponsor ? 60 : 130);   // nothing below the date: use the space
    drawText(ctx, home, 415, { size: 68, weight: 800, color: dark });
    drawText(ctx, 'vs', 476, { size: 34, weight: 600, color: gray });
    drawText(ctx, away, 538, { size: 68, weight: 800, color: dark });
    drawScore(ctx, score, 690, token(RESULT_TONE[resultToClass(result)]));
    drawText(ctx, [`${dateTime.displayDate} ${year}`, stadium].filter(Boolean).join(', '), 820, { size: 32, weight: 600, color: gray });
    ctx.restore();

    drawScorers(ctx, scorers, 860, sponsor ? 1070 : HEIGHT - FOOTER - 20);
    if (sponsor) drawSponsor(ctx, sponsor, sponsorLogo, 1110);
    drawText(ctx, window.location.host, HEIGHT - FOOTER / 2, { size: 32, weight: 600, color: 'white' });

    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('No picture');
    return new File([blob], `${matchKey(match)}.png`, { type: 'image/png' });
}

/** What the picture shows, for people who cannot see it. */
export const imageLabel = match => `Uitslag tegen ${getOpponent(match)}: ${match.title.replace(' vs ', ' - ')} ${match.score}`;
