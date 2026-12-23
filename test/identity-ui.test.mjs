import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';

const require = createRequire(import.meta.url);
const { HarnessHub } = require('../src/harness/desktop.js');
const { IDENTITY_FORMAT } = require('../src/harness');

const ID = '0123abcd-4567-89ab-cdef-0123456789ab', OTHER = 'fedcba98-7654-3210-fedc-ba9876543210', LONG = '99999999-8888-4777-8666-555555555555';
const AT = '2026-12-22T14:00:00.000Z';

// The screen a person uses: Command Mode's "Take in a traveler from the Godot edition". The file
// dialog is the one thing stood in for here; the panel, the bridge calls and the harness are real.
test('Command Mode takes a Godot traveler in from a chosen crew file and says what came with them', async (t) => {
  keepGlobals(t, 'window', 'document');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-takein-'));
  const files = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-takein-files-'));
  const file = path.join(files, 'crew.json');
  const long = 'x'.repeat(41);
  const written = JSON.stringify({ format: IDENTITY_FORMAT, edition: 'godot', exportedAt: AT,
    identities: [{ id: ID, name: 'Wren' }, { id: OTHER, name: 'Ash' }, { id: LONG, name: long }] });
  fs.writeFileSync(file, written);
  const { window } = parseHTML(fs.readFileSync(new URL('../src/ui/index.html', import.meta.url), 'utf8'));
  Object.assign(globalThis, { window, document: window.document });
  let listener = () => {}, next = null;
  const hub = new HarnessHub({ send: (worldId, event) => listener({ worldId, event }), pickCrewFile: async () => next });
  t.after(() => { hub.closeAll(); fs.rmSync(root, { recursive: true, force: true }); fs.rmSync(files, { recursive: true, force: true }); });
  const actions = hub.actions(() => ({ id: 'w1', root, paused: false }));
  const calls = [];
  window.mall = {
    call: async (name, ...args) => {
      if (name.startsWith('harnessIdentity')) calls.push([name, ...args]);
      if (name === 'summary') return { worldId: 'w1', worldLabel: 'W', projects: [], receipts: [], jobs: [], paused: false, events: [] };
      if (Object.hasOwn(actions, name)) return actions[name](...args);
      throw Error('unexpected ' + name);
    },
    onUpdate: () => {},
    onHarness: (fn) => { listener = fn; },
  };
  await import('../src/ui/app.mjs?identity');
  const until = async (ok, label) => { for (let i = 0; i < 300; i++) { if (ok()) return; await new Promise((r) => setTimeout(r, 5)); } assert.fail(label); };
  const panel = document.getElementById('panel');
  const notes = () => document.getElementById('notice').textContent;
  const block = () => panel.querySelector('details.take-in');
  const btn = (text) => [...block().querySelectorAll('button')].find((b) => b.textContent === text);
  const labels = () => [...block().querySelectorAll('button')].map((b) => b.textContent);
  // A redraw replaces the heading first and the section a moment later, so a press is over only once
  // both are new: a check made in between would still be looking at the section from before.
  const acted = async (fn, label) => {
    const h = panel.querySelector('h2'), b = block();
    fn();
    await until(() => panel.querySelector('h2') !== h && block() && block() !== b, label);
  };
  const select = (label) => block().querySelector(`[aria-label="${label}"]`);
  const choose = (label, value) => {
    const sel = select(label);
    sel.querySelector('option[selected]')?.removeAttribute('selected');
    sel.querySelector(`option[value="${value}"]`).selected = true;
    sel.dispatchEvent(new window.Event('change'));
  };
  const rows = () => [...block().querySelectorAll('ul.travelers li')].map((li) => li.textContent);

  document.getElementById('command-open').click();
  await until(() => /No agents yet/.test(panel.textContent), 'Command Mode never opened');
  assert.equal(block().querySelector('summary').textContent, 'Take in a traveler from the Godot edition');
  assert.match(block().textContent, /Only each traveler's ID and name are read\. No permissions, memory or history come with them, and the file is not changed\./);
  assert.deepEqual(labels(), ['Choose a Godot crew file…'], 'with no file chosen there is nothing to take in');

  // A person opens the section; the redraw after a cancelled choice leaves it as they left it.
  assert.equal(!!block().open, false, 'the section starts closed');
  block().open = true;
  block().dispatchEvent(new window.Event('toggle'));
  await acted(() => btn('Choose a Godot crew file…').click(), 'the cancelled choice never settled');
  assert.equal(notes(), 'No crew file was chosen.');
  assert.deepEqual(labels(), ['Choose a Godot crew file…']);
  assert.equal(block().open, true, 'a redraw closed the section the person had opened');

  next = file;
  await acted(() => btn('Choose a Godot crew file…').click(), 'the chosen file was never shown');
  assert.equal(notes(), 'crew.json holds 3 travelers. 2 of them can be taken in.');
  assert.match(block().textContent, /Holding crew\.json, exported 2026-12-22T14:00:00\.000Z\./);
  assert.equal(block().textContent.includes(files), false, 'the screen names the file, not its folder');
  assert.deepEqual(rows(), [
    `Wren · ID ${ID} · Can be taken in.`,
    `Ash · ID ${OTHER} · Can be taken in.`,
    `${long} · ID ${LONG} · "${long}" is longer than the 40 characters an agent name can have here. Rename the traveler in the Godot edition and export again.`]);
  assert.deepEqual([...select('Traveler to take in').querySelectorAll('option')].map((o) => [o.value, o.textContent]), [[ID, 'Wren'], [OTHER, 'Ash']],
    'a traveler this world would refuse is not offered');
  assert.deepEqual(labels().filter((x) => /^(Take in|Put|Choose)/.test(x)), ['Take in Wren', 'Put the crew file away']);
  assert.equal(block().open, true, 'a held file keeps its section open');

  await acted(() => choose('Traveler provider', 'scripted'), 'the provider choice never settled');
  await acted(() => choose('Traveler to take in', OTHER), 'the traveler choice never settled');
  assert.ok(btn('Take in Ash'), 'the button names who it takes in');
  choose('Traveler profession', 'Archivist');
  await acted(() => btn('Take in Ash').click(), 'Ash was never taken in');
  await until(() => document.querySelector('[aria-label="Open Command Mode for Ash"]'), 'Ash never reached the roster');
  const ash = actions.harnessState().agents.find((a) => a.id === OTHER);
  assert.deepEqual([ash.name, ash.profession, ash.scripted], ['Ash', 'Archivist', true]);
  assert.equal(notes(), `Took in Ash from the Godot edition as Archivist, using ${ash.providerLabel}. Same ID: ${OTHER}. Identity only: no permissions, memory or history came with them.`);
  assert.deepEqual(rows().slice(0, 2), [`Wren · ID ${ID} · Can be taken in.`, `Ash · ID ${OTHER} · This traveler is already on staff here as Ash.`]);
  assert.deepEqual([...select('Traveler to take in').querySelectorAll('option')].map((o) => o.value), [ID]);
  assert.deepEqual(actions.harnessState().agents.map((a) => a.name), ['Ash'], 'one press took in one traveler');

  // The person closes the section while the file is still held. A redraw leaves it closed, and the
  // file is still held when they open it again.
  block().open = false;
  block().dispatchEvent(new window.Event('toggle'));
  await acted(() => document.querySelector('[aria-label="Open Command Mode for Ash"]').click(), 'the roster press never redrew the panel');
  assert.equal(!!block().open, false, 'a redraw reopened the section the person had closed');
  block().open = true;
  block().dispatchEvent(new window.Event('toggle'));
  await acted(() => document.querySelector('[aria-label="Open Command Mode for Ash"]').click(), 'the second roster press never redrew the panel');
  assert.equal(block().open, true, 'a redraw closed the section the person had opened again');
  assert.equal(rows().length, 3, 'the file was no longer held after the section was closed and opened');

  await acted(() => btn('Put the crew file away').click(), 'the file was never put away');
  assert.equal(notes(), 'The crew file was put away. Nothing in it was changed.');
  assert.deepEqual(labels(), ['Choose a Godot crew file…']);
  assert.equal(fs.readFileSync(file, 'utf8'), written, 'the crew file is as it was written');

  // What crossed the bridge: no path, no file text, no name; the ticket and an ID from the file.
  const ticket = calls.find((c) => c[0] === 'harnessIdentityImport')[1];
  assert.deepEqual(calls.filter((c) => c[0] === 'harnessIdentityOpen'), [['harnessIdentityOpen'], ['harnessIdentityOpen']]);
  assert.deepEqual(calls.filter((c) => c[0] === 'harnessIdentityImport'), [['harnessIdentityImport', ticket, OTHER, { profession: 'Archivist', provider: { kind: 'scripted' } }]]);
  // Putting the file away closes its ticket once, and the hub then holds nothing under it. A redraw
  // still on its way may ask after the ticket once more; nothing else follows the close.
  assert.deepEqual(calls.filter((c) => c[0] === 'harnessIdentityClose'), [['harnessIdentityClose', ticket]]);
  const afterClose = calls.slice(calls.findIndex((c) => c[0] === 'harnessIdentityClose') + 1);
  assert.deepEqual(afterClose.filter((c) => c[0] !== 'harnessIdentityHeld'), [], 'something other than a look at the ticket followed the close');
  assert.equal(await actions.harnessIdentityHeld(ticket), null, 'the hub still held the file after it was put away');
  assert.equal(JSON.stringify(calls).includes(files), false);
});
