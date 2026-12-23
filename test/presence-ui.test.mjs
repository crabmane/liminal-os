import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';
import { settingsPanel } from '../src/ui/settings-panel.mjs';

const require = createRequire(import.meta.url);
const display = require('../src/core/display.js');

// The Discord part of the settings panel on its own, over a pretend main process.
async function open(t, first, answer) {
  keepGlobals(t, 'window', 'document');
  const { window } = parseHTML('<!doctype html><html><body></body></html>');
  Object.assign(globalThis, { window, document: window.document });
  const node = (tag, value, attrs = {}) => {
    const e = document.createElement(tag);
    if (value !== null && value !== undefined) e.textContent = value;
    for (const [k, v] of Object.entries(attrs)) if (typeof v === 'boolean') e[k] = v; else if (v !== null) e.setAttribute(k, v);
    return e;
  };
  const sets = [], said = [];
  let now = { prefs: { on: false, world: false }, available: true, state: 'off', code: 0, preview: { plain: ['Playing X', 'plain line'], world: ['Playing X', 'plain line', 'world line'] }, ...first };
  const call = async (name, change) => {
    if (name === 'displayGet') return { prefs: display.normalize({}), gpu: { drawing: true } };
    if (name === 'presenceGet') return now;
    assert.equal(name, 'presenceSet');
    sets.push(change);
    return (now = { ...now, prefs: { ...now.prefs, ...change }, ...await answer?.(change) });
  };
  const panel = await settingsPanel({ call, say: (m) => said.push(m), node, button: (l) => node('button', l), row: (...i) => { const r = node('div'); r.append(...i); return r; }, text: (v) => node('p', v) });
  document.body.append(panel);
  const part = panel.querySelector('[data-setting="discord"]'), $ = (id) => part.querySelector('#discord-' + id);
  const flip = async (id, on) => { $(id).checked = on; $(id).dispatchEvent(new window.Event('change')); await new Promise((r) => setTimeout(r, 5)); };
  return { part, $, flip, sets, said };
}

test('both exact texts and who can see them stand above the switches, which are off', async (t) => {
  const { part, $, sets } = await open(t);
  assert.deepEqual([...$('preview-plain').querySelectorAll('div')].map((d) => d.textContent), ['Playing X', 'plain line']);
  assert.deepEqual([...$('preview-world').querySelectorAll('div')].map((d) => d.textContent), ['Playing X', 'plain line', 'world line']);
  const html = part.innerHTML, first = html.indexOf('id="discord-on"');
  assert.ok(first > 0);
  for (const said of ['Off unless you turn it on.', 'id="discord-preview-plain"', 'id="discord-preview-world"', 'your friends and people in servers you share', 'process number', 'Never shared: a world you named, projects, folders, prompts, agents, tasks, notes, model providers or keys.']) assert.ok(html.indexOf(said) > 0 && html.indexOf(said) < first, said);
  assert.deepEqual([$('on').checked, $('on').disabled, $('world').checked, $('world').disabled], [false, false, false, true]);
  assert.equal($('state').textContent, 'Off. Nothing is sent to Discord.');
  assert.deepEqual(sets, [], 'opening the panel changes nothing');
});

test('each switch sends only itself, and the world switch waits for the first', async (t) => {
  const { $, flip, sets } = await open(t, {}, (c) => ({ state: c.on === false ? 'off' : 'shown' }));
  await flip('on', true);
  assert.equal($('world').disabled, false); assert.equal($('state').textContent, 'Discord took the status and can show it now.');
  await flip('world', true); await flip('on', false);
  assert.deepEqual(sets, [{ on: true }, { world: true }, { on: false }]);
  assert.equal($('world').disabled, true); assert.equal($('state').textContent, 'Off. Nothing is sent to Discord.');
});

test('without an application ID both switches are shut and the panel says why', async (t) => {
  const { $ } = await open(t, { available: false, prefs: { on: true, world: true } });
  assert.deepEqual([$('on').disabled, $('world').disabled], [true, true]);
  assert.match($('state').textContent, /no Discord application ID yet, so nothing can be shown/);
});

test('waiting, connecting and a refusal are told, and a failed change goes back', async (t) => {
  let next = { state: 'waiting' };
  const { $, flip, said } = await open(t, {}, () => { if (next instanceof Error) throw next; return next; });
  await flip('on', true); assert.match($('state').textContent, /Discord was not found on this computer/);
  next = { state: 'connecting' }; await flip('world', true); assert.equal($('state').textContent, 'Asking Discord…');
  next = { state: 'refused', code: 4000 }; await flip('world', false); assert.equal($('state').textContent, 'Discord did not take the status (code 4000). Turn the switch off and on to try again.');
  next = { state: 'refused', code: 0 }; await flip('world', true); assert.equal($('state').textContent, 'Discord did not take the status. Turn the switch off and on to try again.');
  next = Error('Choose on or off.'); await flip('on', false);
  assert.deepEqual(said, ['Choose on or off.']); assert.equal($('on').checked, true, 'the box shows what is saved');
});
