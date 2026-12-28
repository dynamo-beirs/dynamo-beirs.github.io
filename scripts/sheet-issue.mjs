#!/usr/bin/env node
/**
 * scripts/sheet-issue.mjs: keeps one GitHub issue with the findings of check-sheets.mjs
 *
 *   node scripts/sheet-issue.mjs <report.json>     needs GITHUB_TOKEN and GITHUB_REPOSITORY
 *
 * - New finding: the issue is opened (or reopened) and gets a comment, so the owner gets a mail.
 * - Nothing new: at most the text is updated, without a mail.
 * - Everything solved: the issue is closed.
 * - Closed by the owner: stays closed until something new is found, so a finding can be ignored.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const TITLE  = 'Controle van de sheets';
const BOT    = 'github-actions[bot]';
const MARKER = /<!-- sheet-check:([0-9a-f,]*) -->/;

// Without the cell: a finding is not new because a row was added above it
const keyOf = ({ sheet, text }) => crypto.createHash('sha256').update(`${sheet}|${text}`).digest('hex').slice(0, 12);

/** Text from a sheet as plain text: no links, mentions (@name), issue numbers (#1) or HTML. */
const plain = text => text.replace(/[\r\n]+/g, ' ').replace(/[\\`*_[\]<>|~&]/g, '\\$&').replace(/([@#])/g, '$1\u200B').replace(/:\/\//g, ':\u200B//');

const line = f => `- **${plain(f.sheet)}:** ${plain(f.text)}${f.cell ? ` (${plain(f.cell)})` : ''}`;

export function issueBody(findings) {
    return [
        findings.length ? 'Deze punten vallen op in de Google Sheets:' : 'Alles is opgelost.',
        '',
        ...findings.map(line),
        '',
        'Pas ze aan in Google Sheets: deze lijst wordt daarna vanzelf bijgewerkt. Klopt een punt toch? Sluit dit issue: het gaat pas weer open als er iets nieuws gevonden wordt.',
        '',
        `<!-- sheet-check:${findings.map(keyOf).join(',')} -->`,
    ].join('\n');
}

/** api(method, path, body) talks to the GitHub API of this repository. Returns what was done. */
export async function updateIssue(findings, api) {
    const issues = await api('GET', `/issues?state=all&per_page=100&creator=${encodeURIComponent(BOT)}`);
    const issue  = issues.find(i => i.user?.login === BOT && !i.pull_request && MARKER.test(i.body ?? ''));

    const known = new Set((issue?.body.match(MARKER)[1] ?? '').split(','));
    const fresh = findings.filter(f => !known.has(keyOf(f)));
    const body  = issueBody(findings);

    if (!issue) {
        if (!findings.length) return 'nothing to report';
        await api('POST', '/issues', { title: TITLE, body });
        return 'opened';
    }

    const url = `/issues/${issue.number}`;
    if (!findings.length) {
        if (issue.body !== body || issue.state === 'open') await api('PATCH', url, { body, state: 'closed' });
        return 'closed';
    }
    if (fresh.length) {
        await api('PATCH', url, { body, state: 'open' });
        await api('POST', `${url}/comments`, { body: ['Nieuw gevonden:', '', ...fresh.map(line)].join('\n') });
        return 'new findings';
    }
    if (issue.body !== body) { await api('PATCH', url, { body }); return 'updated'; }
    return 'unchanged';
}

/* CLI */

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const { GITHUB_TOKEN, GITHUB_REPOSITORY, GITHUB_API_URL = 'https://api.github.com' } = process.env;
    const findings = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));

    console.log(await updateIssue(findings, async (method, path, body) => {
        const res = await fetch(`${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}${path}`, {
            method,
            headers: { Authorization: `Bearer ${GITHUB_TOKEN}`, Accept: 'application/vnd.github+json' },
            body: body && JSON.stringify(body),
            signal: AbortSignal.timeout(30_000),
        });
        if (!res.ok) throw new Error(`${method} ${path}: HTTP ${res.status}`);
        return res.json();
    }));
}
