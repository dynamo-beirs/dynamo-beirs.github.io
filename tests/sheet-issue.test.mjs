import assert from 'node:assert/strict';
import test from 'node:test';

import { issueBody, updateIssue } from '../scripts/sheet-issue.mjs';

const A = { sheet: 'VGL', text: 'fout A', cell: 'B2' };
const B = { sheet: 'VGL', text: 'fout B', cell: 'C3' };
const issue = (findings, state = 'open') => ({ number: 7, state, body: issueBody(findings), user: { login: 'github-actions[bot]' } });

/** Runs updateIssue against a pretend GitHub; returns the result and the writes */
async function run(findings, issues) {
    const writes = [];
    const result = await updateIssue(findings, async (method, path, body) => {
        if (method === 'GET') return issues;
        writes.push([method, path, body]);
        return {};
    });
    return { result, writes };
}

test('first finding opens an issue', async () => {
    const { writes } = await run([A], []);
    assert.deepEqual(writes.map(w => w.slice(0, 2)), [['POST', '/issues']]);
    assert.match(writes[0][2].body, /fout A/);
});
test('nothing found, no issue: nothing happens', async () => assert.deepEqual((await run([], [])).writes, []));
test('same findings: nothing happens', async () => assert.deepEqual((await run([A], [issue([A])])).writes, []));
test('moved cell updates the text without a comment', async () => {
    const { writes } = await run([{ ...A, cell: 'B3' }], [issue([A])]);
    assert.deepEqual(writes.map(w => w.slice(0, 2)), [['PATCH', '/issues/7']]);
});
test('new finding gets a comment with only that finding', async () => {
    const { writes } = await run([A, B], [issue([A])]);
    assert.deepEqual(writes.map(w => w[1]), ['/issues/7', '/issues/7/comments']);
    assert.match(writes[1][2].body, /fout B/);
    assert.doesNotMatch(writes[1][2].body, /fout A/);
});
test('the same mistake with a second player is new', async () => {
    const { writes } = await run([A, { ...A, cell: 'B9' }], [issue([A])]);
    assert.match(writes[1][2].body, /B9/);
    assert.doesNotMatch(writes[1][2].body, /B2/);
});
test('solved: closed, and a mistake that comes back is new again', async () => {
    const { writes } = await run([], [issue([A])]);
    assert.equal(writes[0][2].state, 'closed');
    assert.equal((await run([A], [{ ...issue([]), state: 'closed' }])).result, 'new findings');
    assert.deepEqual((await run([], [issue([], 'closed')])).writes, []);
});
test('closed by the owner: only something new opens it again', async () => {
    assert.deepEqual((await run([A], [issue([A], 'closed')])).writes, []);
    assert.equal((await run([A, B], [issue([A], 'closed')])).writes[0][2].state, 'open');
});
test('an issue of someone else is never touched', async () => {
    const { result } = await run([A], [{ ...issue([A]), user: { login: 'someone' } }]);
    assert.equal(result, 'opened');
});
test('sheet text cannot make mentions, links or HTML', () => {
    const body = issueBody([{ sheet: 'VGL', text: '@iemand #1 [x](https://a.be) <img src=x> -->', cell: '' }]);
    assert.doesNotMatch(body, /@iemand|#1|[^\\]\]\(|https:\/\/a|[^\\]<img/);
    assert.match(body, /<!-- sheet-check:[0-9a-f]{12} -->$/);
});
