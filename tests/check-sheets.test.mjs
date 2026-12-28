import assert from 'node:assert/strict';
import test from 'node:test';

import { cellName, checkSheets, looksSame } from '../scripts/check-sheets.mjs';
import { NOW, OPTIONS, sheets } from './fixture.mjs';

const check = (edit, options = {}) => checkSheets(sheets(edit), { ...OPTIONS, ...options });

/** The mistake gives a finding with this text at this cell, and names no player */
function finds(edit, pattern, cell, options) {
    const findings = check(edit, options);
    const found = findings.find(f => pattern.test(f.text));
    assert.ok(found, `${pattern} not in ${JSON.stringify(findings)}`);
    if (cell) assert.equal(found.cell, cell);
    assert.doesNotMatch(JSON.stringify(findings), /Piet|Gast|Jan Test/);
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
