import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const CODE   = fs.readFileSync(new URL('../scripts/snel-vernieuwen.gs', import.meta.url), 'utf8');
const MINUTE = 60 * 1000;

/** The script with imitations of the Google services it uses; clock.now is the time. */
function start(properties = { GITHUB_SLEUTEL: 'test' }) {
    const clock = { now: 1e12, status: 204, during: null }, calls = [], triggers = [];
    const store = { getProperty: key => properties[key] ?? null, setProperty: (key, value) => { properties[key] = value; }, setProperties: all => Object.assign(properties, all) };
    const trigger = name => { const t = { forSpreadsheet: () => t, onEdit: () => t, timeBased: () => t, everyMinutes: () => t, create: () => triggers.push(name) }; return t; };
    const script = vm.createContext({
        Date: { now: () => clock.now },
        PropertiesService: { getScriptProperties: () => store },
        ScriptApp: { getProjectTriggers: () => [...triggers], deleteTrigger: t => triggers.splice(triggers.indexOf(t), 1), newTrigger: trigger },
        UrlFetchApp: { fetch: (url, options) => { calls.push({ url, options }); clock.during?.(); return { getResponseCode: () => clock.status }; } }
    });
    vm.runInContext(CODE, script);
    const wait = minutes => { for (let i = 0; i < minutes; i += 5) { clock.now += 5 * MINUTE; script.kijkNa(); } };
    return { script, clock, calls, triggers, properties, wait };
}

test('a change starts two snapshots, and then it is quiet', () => {
    const { script, calls, wait } = start();
    wait(60);
    assert.equal(calls.length, 0);
    script.bijWijziging();
    wait(5);
    assert.equal(calls.length, 0);   // Google has not published it yet
    wait(5);
    assert.equal(calls.length, 1);
    wait(10);
    assert.equal(calls.length, 2);
    wait(120);
    assert.equal(calls.length, 2);
    assert.match(calls[0].url, /snapshot\.yml\/dispatches$/);
    assert.deepEqual(JSON.parse(calls[0].options.payload), { ref: 'master' });
});

test('it waits while someone is still filling in', () => {
    const { script, clock, calls, wait } = start();
    for (let i = 0; i < 6; i++) { script.bijWijziging(); wait(5); }
    assert.equal(calls.length, 0);
    wait(5);
    assert.equal(calls.length, 1);

    clock.during = () => { clock.during = null; script.bijWijziging(); };   // a change during the second one
    wait(10);
    assert.equal(calls.length, 2);
    wait(60);
    assert.equal(calls.length, 4);
});

test('a refused key gives a clear message, at most once an hour, and works again afterwards', () => {
    const { script, clock, calls, wait } = start();
    script.bijWijziging();
    wait(5);
    clock.status = 401;
    assert.throws(() => wait(5), /verlopen/);
    wait(55);
    assert.equal(calls.length, 1);
    clock.status = 204;
    wait(10);
    assert.equal(calls.length, 3);
});

test('installing tries the key first and never doubles the triggers', () => {
    const { script, calls, triggers } = start();
    script.installeer();
    script.installeer();
    assert.deepEqual(triggers, ['bijWijziging', 'kijkNa']);
    assert.equal(calls.length, 2);

    const without = start({});
    assert.throws(() => without.script.installeer(), /GITHUB_SLEUTEL/);
    assert.equal(without.triggers.length, 0);
});
