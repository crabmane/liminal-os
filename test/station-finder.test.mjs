import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';
import { directory, matches } from '../src/ui/station-finder.mjs';
import { PANELS } from '../src/ui/panels.mjs';
import { DISTRICTS } from '../src/ui/colony-map.mjs';

test('Station Finder searches live catalogs, prioritizes exact codes and never interprets a query as a command', () => {
  const entries = directory({ from: 'nexus', pins: ['memory'], crew: [
    { id: 'cmd', label: 'José', role: 'Reviewer', status: 'idle' },
  ] });
  const find = q => matches(entries, q, ['District:archive']);
  assert.deepEqual(find('>').map(e => e.id).sort(), PANELS.map(p => p.id).sort());
  assert.equal(find('#').length, DISTRICTS.length);
  assert.equal(find('')[0].id, 'memory');
  assert.equal(find('')[1].key, 'District:archive');
  assert.equal(find('>CMD')[0].id, 'command');
  assert.equal(find('>display comfort')[0].id, 'settings');
  assert.equal(find('#04')[0].id, 'archive');
  assert.equal(find('#luminous book')[0].id, 'archive');
  assert.equal(find('@jose reviewer')[0].key, 'Crew:cmd');
  assert.equal(find('file:///tmp/hello').length, 0);
  assert.equal(find('@memory').length, 0);
  assert.equal(find('>__proto__').length, 0);
});

test('route previews use real rail legs, handle multiple entrances, and stay off mid-ride', () => {
  for (const d of DISTRICTS) {
    const entries = directory({ from: d.id });
    for (const e of entries.filter(e => e.stop)) {
      if (e.stop.id === d.id) assert.equal(e.plan, null);
      else {
        assert.equal(e.plan.from, d.id);
        assert.equal(e.plan.to, e.stop.id);
        assert.ok(e.plan.stops > 0);
      }
    }
    if (['midnight', 'hypernet'].includes(d.id)) assert.equal(matches(entries, '>case')[0].stop.id, d.id);
  }
  assert.ok(directory({ from: 'archive', riding: true }).every(e => !e.plan));
});

test('real app opens panels, inspects crew, prepares trips and clears local history across worlds', async t => {
  keepGlobals(t, 'window', 'document');
  const { window } = parseHTML(fs.readFileSync(new URL('../src/ui/index.html', import.meta.url), 'utf8'));
  Object.assign(globalThis, { window, document: window.document });
  const $ = id => document.getElementById(id);
  const dialog = $('finder-dialog'), input = $('finder-query'), list = $('finder-results');
  dialog.showModal = () => { dialog.open = true; };
  dialog.close = () => { dialog.open = false; };
  let world = 'one', update;
  const calls = [];
  window.mall = {
    onUpdate: fn => { update = fn; },
    call: async name => {
      calls.push(name);
      if (name === 'summary') return { worldId: world, projects: [{ id: 'p', label: 'Shop' }], receipts: [], jobs: [], events: [] };
      if (name === 'displayGet') return { prefs: { desktopPins: ['memory'] } };
      if (name === 'cinematicGet') return { opening: false };
      if (name === 'staffSummary') return { profiles: world === 'one' ?
        [{ id: 'kit', label: 'Kit <img>', role: 'Builder' }] : [], sessions: [] };
      throw Error(name);
    },
  };
  await import('../src/ui/app.mjs?finder');
  const key = (target, key, extra = {}) => target.dispatchEvent(Object.assign(
    new window.Event('keydown', { bubbles: true, cancelable: true }), { key, ...extra }));
  const type = value => { input.value = value; input.dispatchEvent(new window.Event('input')); };
  const open = () => $('finder-open').click();
  const first = () => list.firstElementChild.textContent;
  calls.length = 0;
  key(window, 'k', { ctrlKey: true });
  assert.match(first(), /Memory Archive.*Pinned/);
  type('#');
  key(input, 'ArrowUp');
  assert.equal(input.getAttribute('aria-activedescendant'), 'finder-option-11');
  assert.match($('panel').textContent, /^01 The Nexus/);
  type('#11');
  assert.match($('finder-preview').textContent, /Backrooms Sandbox/);
  $('finder-route').click();
  assert.equal(dialog.open, false);
  assert.equal($('ride-to').value, 'backrooms');
  assert.equal($('ride-arrive'), null);
  open();
  type('@kit');
  assert.equal(list.querySelector('img'), null);
  assert.equal($('finder-action').textContent, 'Inspect Kit <img>');
  assert.equal($('finder-action').querySelector('img'), null);
  $('finder-action').click();
  assert.match($('inspect').textContent, /Kit <img>/);
  open();
  type('no such station');
  key(input, 'Enter');
  assert.ok(dialog.open);
  assert.equal(list.children.length, 0);
  type('#08');
  list.firstElementChild.click();
  assert.match($('panel').textContent, /^08 Botanical District/);
  open();
  assert.match(list.textContent, /Recent/);
  $('finder-clear').click();
  assert.doesNotMatch(list.textContent, /Recent/);
  assert.deepEqual(calls, [], 'map, preview and inspect use existing data only');
  type('>MEM');
  assert.equal($('finder-action').textContent, 'Open Memory Archive');
  $('finder-action').click();
  assert.match($('panel').textContent, /^Memory Archive/);
  open();
  type('open memory archive');
  assert.match($('finder-preview').textContent, /Open Memory Archive/);
  key(input, 'Enter');
  assert.equal(dialog.open, true, 'command preview does not open on Enter in the search box');
  assert.equal($('finder-route').textContent, 'Confirm open panel');
  assert.equal($('finder-action').hidden, true);
  $('finder-route').click();
  assert.equal(dialog.open, false);
  assert.match($('panel').textContent, /^Memory Archive/);
  open();
  type('@kit');
  world = 'two';
  await update();
  assert.equal(dialog.open, false);
  assert.equal(list.textContent, '');
  open();
  assert.equal(input.value, '');
  assert.doesNotMatch(list.textContent, /Recent|Kit <img>/);
  dialog.dispatchEvent(new window.Event('cancel', { cancelable: true }));
  assert.equal(dialog.open, false);
  assert.ok(!calls.some(name => /Set$|^run|Approve|Assign|Create/.test(name)));
});
