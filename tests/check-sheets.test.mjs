import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { cellName, checkSheets, looksSame } from '../scripts/check-sheets.mjs';
import { runSnapshot } from '../scripts/snapshot.mjs';
import { NOW, OPTIONS, sheets } from './fixture.mjs';

const check = (edit, options = {}) => checkSheets(sheets(edit), { ...OPTIONS, ...options });

/** The mistake gives a finding with this text at this cell, and names no player */
function finds(edit, pattern, cell, options) {
    const findings = check(edit, options);
    const found = findings.find(f => pattern.test(f.text));
    assert.ok(found, `${pattern} not in ${JSON.stringify(findings)}`);
    if (cell) assert.equal(found.cell, cell);
    assert.doesNotMatch(JSON.stringify(findings), /Piet|Gast|Jan Test/i);
    return findings;
}

test('correct sheets give no findings', () => assert.deepEqual(check(), []));

test('extra rows and columns give no findings', () => {
    assert.deepEqual(check(({ season }) => { season.unshift(season[0].map(() => '')); season.forEach(r => r.splice(5, 0, '')); }), []);
});

test('cell names', () => assert.deepEqual([[73, 5], [0, 25], [1, 26], [0, 701], [0, 702]].map(p => cellName(...p)), ['F74', 'Z1', 'AA2', 'ZZ1', 'AAA1']));

test('score and scorers differ',      () => finds(s => { s.season[18][5] = 'Piet Proef (x2)'; }, /3 doelpunten voor, maar 2 bij de doelpuntenmakers/, 'F19'));
test('result does not fit the score', () => finds(s => { s.season[14][6] = 'Winst'; }, /"Winst" past niet bij de score 0-2/, 'G15'));
test('missing score',                 () => finds(s => { s.season[16][5] = ''; }, /de score ontbreekt/, 'F17'));
test('missing stadium',               () => finds(s => { s.season[4][8] = ''; }, /stadion ontbreekt/, 'I5'));
test('unclear date',                  () => finds(s => { s.season[2][8] = '15/5'; }, /datum "15\/5" is onduidelijk/, 'I3'));
test('date in another season',        () => finds(s => { s.season[2][8] = '15 May 2026'; }, /valt buiten seizoen/, 'I3'));
test('scorer who is not in the list', () => finds(s => { s.season[18][5] = 'Piet Proev (x2);\nGast Speler'; }, /doelpuntenmaker staat niet in de spelerslijst/, 'F19'));
test('goals of a player differ',      () => finds(s => { s.season[9][10] = '5'; }, /5 doelpunten in de spelerslijst, maar 2/, 'K10'));
test('unknown position',              () => finds(s => { s.season[9][3] = 'SPITS'; }, /geen geldige positie/, 'D10'));
test('season total differs',          () => finds(s => { s.season[18][11] = '4'; }, /Totaal M is 4, maar de wedstrijden geven 3/, 'L19'));
test('STAT differs',                  () => finds(s => { s.stat[5][3] = '9'; }, /D\+ is 9, maar de seizoenssheets geven 4/));
test('VGL differs',                   () => finds(s => { s.overview[1][3] = '2'; }, /M\+ is 2, maar de seizoenssheet geeft 1/, 'D2'));
test('season missing in VGL',         () => finds(s => { s.overview.splice(1, 1); }, /ontbreekt, het staat daardoor niet in de grafieken/));
test('score differs in WEDSTRIJDEN',  () => finds(s => { s.matches[1][8] = '4'; }, /score 4-1, maar de seizoenssheet zegt 3-1/, 'I2'));
test('match missing in WEDSTRIJDEN',  () => finds(s => { s.matches.pop(); }, /ontbreekt, ze staat daardoor niet op de zoekpagina/));

test('scorer who is not ticked',      () => finds(s => { s.season[9][5] = 'FALSE'; }, /doelpuntenmaker is niet aangevinkt/, 'F10'));
test('nobody ticked',                 () => finds(s => { [7, 9].forEach(r => { s.season[r][6] = 'FALSE'; }); }, /niemand is aangevinkt/, 'G8'));
test('number of matches is empty',    () => finds(s => { s.season[7][11] = ''; }, /geen aantal wedstrijden in de spelerslijst, maar 3 keer aangevinkt/, 'L8'));
test('clean sheets differ',           () => finds(s => { s.stat[12][3] = '1'; }, /🧱 is 1, maar de seizoenssheets geven 0/));
test('points differ',                 () => finds(s => { s.stat[8][3] = '6'; }, /PTN is 6, maar de seizoenssheets geven 4/));
test('sign of the goal difference',   () => {
    const lost = s => { s.season[15][5] = '0'; s.season[18][5] = '/'; };   // 0-1, 0-2 and 1-1
    finds(s => { lost(s); s.stat[7][3] = '3'; }, /D± is 3, maar de seizoenssheets geven -3/);
    assert.ok(!check(s => { lost(s); s.stat[7][3] = '-3'; }).some(f => /^D±/.test(f.text) && f.sheet.startsWith('STAT')));
});
test('streak differs',                () => finds(s => { s.allTime[14][3] = '2'; }, /Langste Winstreak is 2, maar de seizoenssheets geven 1/));
test('largest win differs',           () => finds(s => { s.stat[15][3] = 'FC Beta'; }, /grootste overwinning is 3-1 tegen FC Beta, maar de seizoenssheet geeft 3-1 tegen FC Alfa/));

test('unclear time',                  () => ['10u00', '25:00', '9.30'].forEach(time => finds(s => { s.season[3][8] = time; }, /de tijd ".+" is onduidelijk/, 'I4')));
test('typing mistake in the result', () => {
    finds(s => { s.season[14][8] = 'Afgelas'; }, /"Afgelas" is geen gekend resultaat/, 'I15');
    assert.deepEqual(check(s => { s.season[14][8] = 'Afgelast'; }), []);
    assert.deepEqual(check(s => { s.season[14][8] = 'uitgesteld'; }), []);
});
test('two matches on one day', () => {
    const copied = result => s => {
        s.season[1][9] = 'VK Delta'; s.season[2][9] = '15 May 2027'; s.season[3][9] = '19:30'; s.season[4][9] = 'Weidehof'; s.season[5][9] = 'Uit';
        s.season[14][9] = result;
    };
    finds(copied(''), /valt op dezelfde dag als die tegen FC Alfa/, 'J3');
    assert.deepEqual(check(copied('Afgelast')), []);
});
test('nationality', () => {
    finds(s => { s.season[9][2] = ''; }, /geen nationaliteit/, 'C10');
    finds(s => { s.season[9][2] = 'BLE'; }, /een onbekende nationaliteit/, 'C10');
});
test('golden shoe', () => {
    finds(s => { s.season[21][10] = 'Piet Proev'; }, /de naam bij goud staat niet in de spelerslijst/, 'K22');
    finds(s => { s.season[23][10] = 'Iemand'; }, /de naam bij brons/, 'K24');
    assert.deepEqual(check(s => { s.season[21][10] = 'PIET PROEF'; s.season[22][10] = 'Gast Speler'; s.season[23][10] = '-'; }), []);
});
test('averages', () => {
    finds(s => { s.stat[10][3] = '1.43'; }, /D\+\/M is 1\.43, maar de seizoenssheets geven 1\.33/);
    finds(s => { s.stat[10][3] = '1,33'; }, /D\+\/M is 1,33/);   // the site would show 1
    finds(s => { s.stat[13][3] = ''; }, /🧱\/M is leeg/);
    finds(s => { s.allTime[9][3] = '50'; }, /% is 50, maar de seizoenssheets geven 44\.44/);
    finds(s => { s.overview[1][11] = '3'; }, /D\+\/M is 3, maar de seizoenssheet geeft 1\.33/, 'L2');
    assert.deepEqual(check(s => { s.stat[11][3] = '-1.3'; }), []);
});
test('club records in VGL', () => {
    finds(s => { s.overview[2][6] = '9'; }, /Record D\+ \(MAX\) is 9, maar de seizoenssheets geven 4/, 'G3');
    finds(s => { s.overview[3][3] = "'25-'26"; }, /Record M\+ staat bij seizoen '25-'26, maar het is van '26-'27/, 'D4');
});
test('details differ in WEDSTRIJDEN', () => {
    finds(s => { s.matches[1][5] = '12:00'; }, /de tijd is hier "12:00", maar "10:00"/, 'F2');
    finds(s => { s.matches[1][6] = 'Bosveld'; }, /het stadion is hier "Bosveld", maar "Parkstadion"/, 'G2');
    finds(s => { s.matches[1][1] = 'FC Omega'; }, /de tegenstander is hier "FC Omega", maar "FC Alfa"/, 'B2');
    finds(s => { s.matches[1][10] = 'Piet Proef (x3)'; }, /de doelpuntenmakers zijn anders/, 'K2');
    finds(s => { s.matches.push([...s.matches[1]]); }, /staat er twee keer in/, 'B5');
    assert.deepEqual(check(s => { s.matches[1][10] = 'GAST SPELER; Piet Proef (x2)'; }), []);
});

test('leftovers of the previous season', () => {
    finds(s => { s.season[14][8] = 'Winst'; }, /wordt nog gespeeld, maar heeft al een uitslag/, 'I15');
    finds(s => { s.season[18][8] = 'Piet Proef'; }, /wordt nog gespeeld, maar heeft al een uitslag/, 'I19');
    assert.ok(!check(s => { s.season[18][8] = '/'; }).length);

    const ticked = s => { s.season[7][8] = 'TRUE'; s.season[7][11] = '4'; s.players[2][5] = s.players[2][10] = '4'; };
    finds(ticked, /wordt nog gespeeld, maar er zijn al spelers aangevinkt/, 'I8');
    assert.deepEqual(check(ticked, { now: new Date(2027, 4, 13).getTime() }), []);   // two days before the match
});

test('ALL TIME: numbers per season and in total', () => {
    finds(s => { s.players[3][7] = '-'; }, /'26-'27: een speler heeft hier 0 doelpunten, maar 2/, 'H4');
    finds(s => { s.players[3][5] = '9'; }, /in totaal 9 wedstrijden, maar de seizoenen geven samen 3/, 'F4');
    finds(s => { s.players.splice(5, 1); }, /ontbreekt in deze lijst/, "SZN '26-'27 B13");
    finds(s => { s.players[3][2] = 'MID'; }, /andere positie/, "C4 en SZN '26-'27 D10");
    finds(s => { s.players[0][10] = "'25 - '26"; }, /Seizoen '26-'27 ontbreekt bij de wedstrijden/);
    finds(s => { s.players[0][11] = 'X'; }, /kolommen met de wedstrijden per seizoen zijn niet gevonden/);
});

test('a whole number with decimals is no mistake', () => {
    assert.deepEqual(check(s => { s.players[2][4] = '0.00'; s.players[3][5] = '3,0'; s.season[9][10] = '2.00'; }), []);
    finds(s => { s.players[3][5] = '3.50'; }, /in totaal 3\.50 wedstrijden/, 'F4');
});

test('ALL TIME: a column that is wrong as a whole is one finding', () => {
    const findings = finds(s => {
        for (let i = 0; i < 6; i++) s.players.splice(4, 0, ['', `X${i}`, 'AAN', '', '0', '1', '0', '0', '0', '', '1', '1']);
    }, /bij veel spelers verschillen de wedstrijden/, 'K1');
    assert.equal(findings.length, 1);
});

test('the player cards repeat the numbers of ALL TIME', () => {
    const add = goals => s => { [1, 7, 9].forEach((r, i) => s.season[r].splice(14, 0, ...Array(Math.max(0, 14 - s.season[r].length)).fill(''), ...[['ALL TIME', 'D', 'M'], ['', '0', '3'], ['', goals, '3']][i])); };
    assert.deepEqual(check(add('2')), []);
    finds(add('5'), /2 doelpunten, maar 5 bij ALL TIME in de seizoenssheet/);
});

test('renamed title gives one clear finding per sheet', () => {
    const findings = finds(s => { s.season[2][4] = 'DAG'; }, /titel "DATUM" is niet gevonden/);
    assert.equal(findings.filter(f => f.sheet.startsWith('SZN')).length, 1);
    assert.equal(findings.some(f => f.sheet === 'ALL TIME STAT'), false);
});

test('unreadable sheet', () => {
    const texts = sheets();
    delete texts.searchAll;
    assert.match(checkSheets(texts, OPTIONS)[0].text, /nog gepubliceerd/);
});

test('unpublished sheet with an old copy', () => {
    const findings = check(() => {}, { unpublished: ['searchAll'] });
    assert.deepEqual(findings.map(f => f.sheet), ['WEDSTRIJDEN']);
    assert.match(findings[0].text, /niet meer bereikbaar/);
});

test('snapshot tells a tab that is gone from Google being down for a moment', async t => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'snapshot-'));
    t.after(() => fs.rmSync(dataDir, { recursive: true }));
    const urls    = Object.fromEntries(['good', 'gone', 'busy', 'hiccup'].map((key, i) => [key, `https://example.com/?gid=${i}`]));
    const answers = { 0: [200], 1: [400, 400], 2: [500, 500], 3: [400, 200] };
    fs.writeFileSync(path.join(dataDir, 'gid-1.csv'), 'old');

    const result = await runSnapshot({ urls, dataDir, log() {}, fetchImpl: async url => new Response('a,b', { status: answers[new URL(url).searchParams.get('gid')].shift() }) });
    assert.deepEqual(result.failed, ['gone', 'busy']);
    assert.deepEqual(result.unpublished, ['gone']);
    assert.equal(fs.readFileSync(path.join(dataDir, 'gid-1.csv'), 'utf8'), 'old');
});

test('a match without a result is reported after two days, not before', () => {
    const now = new Date(2027, 4, 16).getTime();
    assert.deepEqual(check(() => {}, { now }), []);
    finds(() => {}, /nog geen resultaat ingevuld/, 'I15', { now: now + 2 * 86_400_000 });
    assert.ok(now > NOW);
});

test('cancelled match is no mistake', () => {
    assert.deepEqual(check(s => { s.season[14][8] = 'Afgelast'; }, { now: new Date(2027, 5, 1).getTime() }), []);
});

test('sponsor without a link', () => {
    const add = logo => ({ season }) => season.push(['', 'MATCHBAL SPONSOR', '', '', '', 'Bakkerij', 'Beschikbaar'], ['', 'LOGO URL', '', '', '', logo], ['', 'URL SPONSOR', '', '', '', 'https://example.com']);
    finds(add(''), /link naar het logo .* sponsor staat daardoor niet/, 'F26');
    assert.deepEqual(check(add('https://example.com/logo.png')), []);
});

test('names written in two ways', () => {
    for (const [a, b] of [['Fam. Bos', 'Fam Bos'], ['W.S. Dorp', 'W. S. Dorp'], ['Merkdorp Plein', 'Merksdorp Plein'], ['Bosveld', 'Sportpark Bosveld']]) assert.ok(looksSame(a, b), `${a} / ${b}`);
    for (const [a, b] of [['FC Dorp U17', 'FC Dorp U21'], ['FC Alfa', 'FC Beta'], ['W.S. Veteranen', 'Bos Veteranen'], ['FC Dorp', 'KFC Dorp Zuid']]) assert.ok(!looksSame(a, b), `${a} / ${b}`);
    finds(s => { s.season[1][7] = 'FC Alfa'; s.season[1][8] = 'F.C. Alfa'; }, /Ploeg "F\.C\. Alfa" lijkt op "FC Alfa"/, "SZN '26-'27 I2");
});
