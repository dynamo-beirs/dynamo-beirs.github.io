import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT  = path.resolve(import.meta.dirname, '..');
const PAGES = ['index.html', '404.html', ...fs.readdirSync(path.join(ROOT, 'html')).filter(f => f.endsWith('.html')).map(f => `html/${f}`)];

test('every icon exists, and no page points Google to the iPhone icon', () => {
    assert.ok(fs.existsSync(path.join(ROOT, 'apple-touch-icon.png')), 'an iPhone looks for this file at the root');

    PAGES.forEach(page => {
        const html = fs.readFileSync(path.join(ROOT, page), 'utf8');
        assert.doesNotMatch(html, /rel="apple-touch-icon/, page);

        const icons = [...html.matchAll(/<link rel="(?:shortcut )?icon"[^>]*href="([^"]+)"/g), ...html.matchAll(/<link rel="icon" type="[^"]+" href="([^"]+)"/g)];
        assert.ok(icons.length > 1, page);
        icons.forEach(([, href]) => assert.ok(fs.existsSync(path.join(ROOT, href)), `${page}: ${href}`));
    });
});
