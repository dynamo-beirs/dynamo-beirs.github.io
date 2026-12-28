import assert from 'node:assert/strict';
import test from 'node:test';

globalThis.window ??= {};
const { checkSeasons, shortSeason } = await import('../js/services/seasons.js');
const { locateSeasonSheet } = await import('../js/services/sheet-layout.js');
const { withoutBirthdays } = await import('../js/services/fetch-csv.js');
const { escapeHtml, formatDisplayDate, parseDate, parseGoalscorers } = await import('../js/core/helpers.js');
const { seasonRows } = await import('./fixture.mjs');

test('the list of seasons has no mistakes', () => assert.deepEqual(checkSeasons(), []));
test('mistakes in the list of seasons are found', () => {
    assert.equal(checkSeasons([{ season: '2026-2028', sheet: '1', stats: '2' }]).length, 1);
    assert.equal(checkSeasons([{ season: '2026-2027', sheet: '1' }]).length, 1);
    assert.equal(checkSeasons([{ season: '2026-2027', sheet: '1', stats: '2' }, { season: '2025-2026', sheet: '1' }]).length, 1);
    assert.equal(checkSeasons([{ season: '2025-2026', sheet: '1', stats: '2' }, { season: '2026-2027', sheet: '3' }]).length, 1);
});
test('short season', () => assert.equal(shortSeason('2026-2027'), "'26-'27"));

test('season sheet is found by its titles', () => {
    const layout = locateSeasonSheet(seasonRows());
    assert.deepEqual(layout.matchCols, { first: 5, last: 9 });
    assert.deepEqual(layout.playerRows, { first: 2, last: 10 });
    assert.deepEqual(layout.goldenShoe, [21, 10]);
    assert.equal(layout.matchRows.sponsorName, -1);
});

test('birthdays never reach data/, scores and dates do', () => {
    assert.equal(withoutBirthdays('Jan,12/3,"4/11/2001",3-1\nPiet,1/12\r\n'), 'Jan,,,3-1\nPiet,\r\n');
    assert.equal(withoutBirthdays('13 Sep 2026,13-09-2026,0.17'), '13 Sep 2026,13-09-2026,0.17');
});

test('goalscorers', () => {
    assert.deepEqual(parseGoalscorers('Jan Test (x2);\nPiet Proef'), [{ player: 'Jan Test', goals: 2 }, { player: 'Piet Proef', goals: 1 }]);
    assert.deepEqual(parseGoalscorers('/'), []);
});
test('dates in English and Dutch', () => {
    assert.equal(formatDisplayDate('07 Mar 2027'), '7 mrt');
    assert.equal(parseDate('9 June 2023').getMonth(), 5);
    assert.equal(parseDate('9 okt 2023').getMonth(), 9);
});
test('sheet text is shown as text', () => assert.equal(escapeHtml('<b>"x"</b>'), '&lt;b&gt;&quot;x&quot;&lt;/b&gt;'));
