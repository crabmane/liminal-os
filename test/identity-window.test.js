'use strict';
// A traveler made in the Godot edition, taken into an Electron world from the window. The window
// is unprivileged: it never names a path, never sees file text, and never supplies an ID or a
// name of its own. These tests drive the hub's actions the way the window's bridge does, with a
// stand-in for the system's file dialog.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { IDENTITY_FORMAT } = require('../src/harness');
const { HarnessHub } = require('../src/harness/desktop');
const { removeLater } = require('./tempdir');

const ID = '0123abcd-4567-89ab-cdef-0123456789ab', OTHER = 'fedcba98-7654-3210-fedc-ba9876543210';
const AT = '2026-12-22T14:00:00.000Z';
const card = (identities = [{ id: ID, name: 'Wren' }, { id: OTHER, name: 'Ash' }], more = {}) =>
  ({ format: IDENTITY_FORMAT, edition: 'godot', exportedAt: AT, identities, ...more });
const take = { profession: 'Engineer', provider: { kind: 'scripted' } };
const NOT_HELD = /^Error: That crew file is no longer held\. Choose it again\.$/;

function tmp(prefix) { const d = fs.mkdtempSync(path.join(os.tmpdir(), prefix)); removeLater(d); return d; }
function world(t, pick) {
  const root = tmp('liminal-window-'), files = tmp('liminal-crewfile-');
  const picked = [];
  const w = { root, files, picked, next: null, active: { id: 'a', root, paused: true } };
  const hub = new HarnessHub(pick === false ? {} : { pickCrewFile: pick || (async (...args) => { picked.push(args); return w.next; }) });
  t.after(() => hub.closeAll());
  w.hub = hub;
  w.api = hub.actions(() => w.active);
  w.h = hub.open('a', root, { paused: true }).harness;
  w.write = (name, value) => { const f = path.join(files, name); fs.writeFileSync(f, typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value)); return f; };
  w.staff = () => w.api.harnessState().agents.map(a => a.name);
  return w;
}

test('a chosen crew file is reviewed and a traveler is taken in under the same ID, with the file read once', async (t) => {
  const w = world(t);
  const file = w.write('crew.json', card());
  const before = fs.readFileSync(file);
  w.next = file;
  const r = await w.api.harnessIdentityOpen('/somewhere/else.json', { path: '/etc/hostname' });
  assert.deepEqual(w.picked, [[]], 'the dialog is asked with nothing the window sent');
  assert.deepEqual(Object.keys(r).sort(), ['exportedAt', 'file', 'ticket', 'travelers']);
  assert.match(r.ticket, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(r.file, 'crew.json');
  assert.equal(r.exportedAt, AT);
  assert.deepEqual(r.travelers, [{ id: ID, name: 'Wren', refusal: null }, { id: OTHER, name: 'Ash', refusal: null }]);
  assert.equal(JSON.stringify(r).includes(w.files), false, 'the review names the file, not where it is');
  assert.deepEqual(w.staff(), [], 'choosing a file adds no one');

  fs.rmSync(file);   // nothing below reads the file again
  const a = w.api.harnessIdentityImport(r.ticket, ID, take);
  assert.deepEqual([a.id, a.name, a.profession, a.scripted], [ID, 'Wren', 'Engineer', true]);
  const made = w.h.events.list({ limit: 100 }).filter(e => e.type === 'agent.created');
  assert.deepEqual(made.map(e => [e.agentId, e.data.name, e.data.origin]), [[ID, 'Wren', 'godot']]);
  assert.deepEqual(before, Buffer.from(JSON.stringify(card())), 'the fixture was what was written');

  const again = w.api.harnessIdentityHeld(r.ticket);
  assert.equal(again.ticket, r.ticket);
  assert.deepEqual(again.travelers, [
    { id: ID, name: 'Wren', refusal: 'This traveler is already on staff here as Wren.' },
    { id: OTHER, name: 'Ash', refusal: null }]);
  assert.throws(() => w.api.harnessIdentityImport(r.ticket, ID, take), /^Error: This traveler is already on staff here as Wren\.$/);
  const b = w.api.harnessIdentityImport(r.ticket, OTHER, { profession: 'Archivist', provider: { kind: 'scripted' } });
  assert.deepEqual([b.id, b.name, b.profession], [OTHER, 'Ash', 'Archivist']);
  assert.deepEqual(w.staff().sort(), ['Ash', 'Wren']);
});

test('the window can name only a traveler in the held file, and only with the ticket it was given', async (t) => {
  const w = world(t);
  w.next = w.write('crew.json', card());
  const r = await w.api.harnessIdentityOpen();
  const stranger = '11111111-2222-4333-8444-555555555555';
  const NOT_IN = /^Error: That traveler is not in the chosen crew file\.$/;
  assert.throws(() => w.api.harnessIdentityImport(r.ticket, stranger, take), NOT_IN);
  assert.throws(() => w.api.harnessIdentityImport(r.ticket, { id: ID, name: 'Mallory' }, take), NOT_IN);
  assert.throws(() => w.api.harnessIdentityImport(r.ticket, undefined, take), NOT_IN);
  for (const bad of [randomUUID(), '', undefined, null, 42, { ticket: r.ticket }, [r.ticket]]) {
    assert.throws(() => w.api.harnessIdentityImport(bad, ID, take), NOT_HELD);
    assert.equal(w.api.harnessIdentityHeld(bad), null);
    assert.equal(w.api.harnessIdentityClose(bad), false);
  }
  assert.throws(() => w.api.harnessIdentityImport(r.ticket, ID, null), /^Error: Invalid agent\.$/);
  assert.throws(() => w.api.harnessIdentityImport(r.ticket, ID, 'Engineer'), /^Error: Invalid agent\.$/);
  assert.throws(() => w.api.harnessIdentityImport(r.ticket, ID, { profession: 'Engineer' }), /^Error: Choose a provider\.$/);
  // An ID, a name or an origin sent beside the choice changes nothing about who is taken in.
  const a = w.api.harnessIdentityImport(r.ticket, ID, { ...take, id: stranger, name: 'Mallory', origin: 'electron' });
  assert.deepEqual([a.id, a.name], [ID, 'Wren']);
  assert.deepEqual(w.staff(), ['Wren']);
  assert.equal(w.h.events.list({ limit: 100 }).filter(e => e.type === 'agent.created')[0].data.origin, 'godot');
});

test('cancelling the dialog holds nothing new, a second file replaces the first, and putting a file away drops it', async (t) => {
  const w = world(t);
  assert.equal(await w.api.harnessIdentityOpen(), null, 'a cancelled dialog is not an error');
  w.next = w.write('first.json', card([{ id: ID, name: 'Wren' }]));
  const first = await w.api.harnessIdentityOpen();
  w.next = null;
  assert.equal(await w.api.harnessIdentityOpen(), null);
  assert.equal(w.api.harnessIdentityHeld(first.ticket).file, 'first.json', 'cancelling keeps the file already held');

  w.next = w.write('second.json', card([{ id: OTHER, name: 'Ash' }]));
  const second = await w.api.harnessIdentityOpen();
  assert.notEqual(second.ticket, first.ticket);
  assert.equal(w.api.harnessIdentityHeld(first.ticket), null);
  assert.throws(() => w.api.harnessIdentityImport(first.ticket, ID, take), NOT_HELD);
  assert.throws(() => w.api.harnessIdentityImport(second.ticket, ID, take), /^Error: That traveler is not in the chosen crew file\.$/);

  assert.equal(w.api.harnessIdentityClose(second.ticket), true);
  assert.equal(w.api.harnessIdentityClose(second.ticket), false);
  assert.equal(w.api.harnessIdentityHeld(second.ticket), null);
  assert.throws(() => w.api.harnessIdentityImport(second.ticket, OTHER, take), NOT_HELD);
  assert.deepEqual(w.staff(), []);
});

test('a file that is not a readable Godot crew file is refused by its name alone and nothing is held', async (t) => {
  const w = world(t);
  w.next = w.write('kept.json', card());
  const kept = await w.api.harnessIdentityOpen();
  const refused = async (file, message) => {
    w.next = file;
    await assert.rejects(w.api.harnessIdentityOpen(), (e) => {
      assert.equal(e.message, message);
      assert.equal(e.message.includes(w.files), false, 'no folder path in what the window is told');
      assert.equal(e.code, undefined, 'the window is given the sentence, not a system error code');
      return true;
    });
    assert.equal(w.api.harnessIdentityHeld(kept.ticket).file, 'kept.json', 'a refused file leaves the held one alone');
  };
  const NOT = 'Not a supported Godot crew file.';
  await refused(path.join(w.files, 'gone.json'), 'gone.json was not found.');
  await refused(w.files, path.basename(w.files) + ' is not a regular file, so it was not read.');
  const link = path.join(w.files, 'link.json');
  fs.symlinkSync(path.join(w.files, 'kept.json'), link);
  await refused(link, 'link.json is not a regular file, so it was not read.');
  await refused(w.write('big.json', Buffer.alloc(64 * 1024 + 1, 0x20)), 'big.json is larger than the 64 KiB a crew file can be.');
  await refused(w.write('notes.json', 'hello'), NOT);
  await refused(w.write('bytes.json', Buffer.from([0x7b, 0xff, 0xfe, 0x7d])), NOT);
  await refused(w.write('extra.json', card(undefined, { permissions: ['write'] })), NOT);
  await refused(w.write('twins.json', card([{ id: ID, name: 'Wren' }, { id: ID, name: 'Ash' }])), NOT);
  await refused(w.write('electron.json', card(undefined, { edition: 'electron' })),
    'This crew file was written by the Electron edition. Only a traveler made in the Godot edition can be taken in this way.');
  for (const odd of ['crew.json', './crew.json', 42, {}, ['x'], true]) await refused(odd, 'Choose a crew file.');
  assert.deepEqual(w.staff(), []);

  const exact = w.write('exact.json', Buffer.concat([Buffer.from(JSON.stringify(card())), Buffer.alloc(64 * 1024 - JSON.stringify(card()).length, 0x20)]));
  assert.equal(fs.statSync(exact).size, 64 * 1024);
  w.next = exact;
  assert.equal((await w.api.harnessIdentityOpen()).file, 'exact.json', 'a file of exactly 64 KiB is read');
});

test('the review says why this world would not take a traveler in, before anyone presses a button', async (t) => {
  const w = world(t);
  const atlas = w.api.harnessAgentCreate({ name: 'wren', profession: 'Engineer', provider: { kind: 'scripted' } });
  const ren = w.api.harnessHire({ leadId: atlas.id, name: 'Ren', profession: 'Oracle' });
  w.api.harnessFire(w.api.harnessReviewFiring(ren.id));
  const long = 'x'.repeat(41);
  w.next = w.write('crew.json', card([{ id: ID, name: 'Wren' }, { id: ren.id, name: 'Ren Again' }, { id: OTHER, name: long }, { id: atlas.id, name: 'Atlas' },
    { id: '99999999-8888-4777-8666-555555555555', name: 'Sable' }]));
  const r = await w.api.harnessIdentityOpen();
  assert.deepEqual(r.travelers.map(x => x.refusal), [
    'An agent with that name already exists.',
    'Ren was let go from this world under this ID. Rehire them in HR instead.',
    `"${long}" is longer than the 40 characters an agent name can have here. Rename the traveler in the Godot edition and export again.`,
    'This traveler is already on staff here as wren.',
    null]);
  const was = w.staff();
  for (const x of r.travelers.filter(x => x.refusal))
    assert.throws(() => w.api.harnessIdentityImport(r.ticket, x.id, take), (e) => e.message === x.refusal, 'the button would be told the same sentence');
  assert.deepEqual(w.staff(), was);
});

test('a held file belongs to the world it was chosen for', async (t) => {
  const w = world(t);
  const other = { id: 'b', root: tmp('liminal-window-b-'), paused: true };
  const file = w.write('crew.json', card());

  // The active world changes while the dialog is open: nothing is read into either world.
  w.next = file;
  const slow = new HarnessHub({ pickCrewFile: async () => { active = other; return file; } });
  t.after(() => slow.closeAll());
  let active = w.active;
  const api = slow.actions(() => active);
  await assert.rejects(api.harnessIdentityOpen(), /^Error: The active world changed\. Choose the crew file again\.$/);
  assert.equal(slow.held, null);

  const r = await w.api.harnessIdentityOpen();
  w.active = other;
  assert.equal(w.api.harnessIdentityHeld(r.ticket), null);
  assert.throws(() => w.api.harnessIdentityImport(r.ticket, ID, take), NOT_HELD);
  assert.deepEqual(w.staff(), [], 'the other world gained no one');
  w.active = { id: 'a', root: w.root, paused: true };
  assert.equal(w.api.harnessIdentityHeld(r.ticket), null, 'and the file is not held again on the way back');
  assert.deepEqual(w.staff(), []);

  w.next = file;
  const s = await w.api.harnessIdentityOpen();
  w.hub.close('a');
  assert.equal(w.hub.held, null, 'closing the world puts its file away');
  assert.throws(() => w.api.harnessIdentityImport(s.ticket, ID, take), NOT_HELD);
});

test('without a way to choose a file there is nothing for the window to open', async (t) => {
  const w = world(t, false);
  await assert.rejects(w.api.harnessIdentityOpen(), /^Error: Choosing a crew file is not available here\.$/);
  await assert.rejects(w.api.harnessIdentityOpen(path.join(w.files, 'crew.json')), /^Error: Choosing a crew file is not available here\.$/);
  assert.equal(w.api.harnessIdentityHeld('x'), null);
});
