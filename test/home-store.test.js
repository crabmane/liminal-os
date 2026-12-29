'use strict';
// The owner's room as it is saved: undo and redo, pictures, notes, the PC's settings, the chat's
// memory of its tasks, a damaged row, and that a world backup carries all of it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { LayoutStore } = require('../src/core/layout');
const { HomeStore, STEPS } = require('../src/core/home-store');
const { CATALOG } = require('../src/core/home/catalog.mjs');

const ID = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const temp = (t) => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'home-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); return dir; };
function open(t, dir = temp(t)) { const layout = new LayoutStore(dir); t.after(() => { try { layout.close(); } catch {} }); return { dir, layout, home: new HomeStore(layout) }; }
const lamp = (x) => ({ do: 'add', part: 'lamp_floor', x, z: 3 });

test('a new world has a furnished room with a PC, and it is still there after a restart', (t) => {
  const { dir, layout, home } = open(t), first = home.state();
  assert.ok(first.room.things.some((x) => CATALOG.find((p) => p.id === x.part).use === 'pc')); assert.equal(first.canUndo, false);
  home.change(lamp(2)); const n = home.state().room.things.length; layout.close();
  const again = open(t, dir).home.state(); assert.equal(again.room.things.length, n); assert.equal(again.canUndo, true);
});
test('changes are undone and redone one at a time, a list together, a switch not at all', (t) => {
  const { home } = open(t), n = home.state().room.things.length;
  home.change([lamp(2), lamp(3)]); assert.equal(home.state().room.things.length, n + 2);
  const id = home.state().room.things.at(-1).id; home.change({ do: 'change', id, on: false });
  assert.equal(home.undo().room.things.length, n); assert.throws(() => home.undo(), /nothing to undo/);
  const back = home.redo(); assert.equal(back.room.things.length, n + 2); assert.equal(back.room.things.at(-1).on, false, 'the switch is kept'); assert.throws(() => home.redo(), /nothing to redo/);
  // A lamp switched between an undo and a redo stays switched, and the redo is still there.
  home.undo(); const first = home.change(lamp(5)).room.things.at(-1).id; home.change(lamp(6)); home.undo(); home.change({ do: 'change', id: first, on: false });
  assert.equal(home.state().canRedo, true); assert.equal(home.redo().room.things.find((x) => x.id === first).on, false);
  // And an undo of something else does not switch it back on.
  home.change({ do: 'change', id: first, on: true }); assert.notEqual(home.undo().room.things.find((x) => x.id === first).on, false); home.undo();
  home.change(lamp(4)); assert.equal(home.state().canRedo, false);
  for (let i = 0; i < STEPS + 10; i++) home.change({ do: 'setting', name: 'Room ' + i });
  let steps = 0; while (home.state().canUndo) { home.undo(); steps++; } assert.equal(steps, STEPS - 1);
});
test('a refused change in a list leaves the room as it was', (t) => {
  const { home } = open(t), before = JSON.stringify(home.state());
  assert.throws(() => home.change([lamp(2), { do: 'add', part: 'throne', x: 1, z: 1 }]), /no such thing/); assert.throws(() => home.change([]), /1 to 60/); assert.throws(() => home.change({ do: 'add', part: CATALOG.find((p) => p.picture).id, x: 1, z: 1, pic: 'p7' }), /album/);
  assert.equal(JSON.stringify(home.state()), before);
});
test('an idea and a new start take the room\'s place and can be undone', (t) => {
  const { home } = open(t); home.change({ do: 'setting', name: 'Mine', me: { hat: 'cap' } });
  const made = home.idea('empty'); assert.equal(made.room.things.length, 0); assert.equal(made.room.name, 'Mine'); assert.equal(made.room.me.hat, 'cap'); assert.throws(() => home.idea('palace'), /listed room idea/);
  assert.ok(home.undo().room.things.length > 0); assert.equal(home.startOver().room.things.length, 0); assert.ok(home.undo().room.things.length > 0);
});
test('pictures and notes are kept, changed, limited and removed; a removed picture leaves the desktop', (t) => {
  const { home } = open(t), dots = '1'.repeat(256);
  const { id } = home.savePicture({ name: 'One', side: 16, dots }); home.setDesk({ picture: id }); home.savePicture({ id, name: 'Two', side: 16, dots });
  assert.deepEqual(home.pictures().map((p) => p.name), ['Two']); assert.throws(() => home.savePicture({ id: 'p99', name: 'x', side: 16, dots }), /not here any more/); assert.throws(() => home.setDesk({ picture: 'p99' }), /album/);
  // A frame of a picture that is gone stays empty in every step, whatever later picture gets its number.
  const frame = CATALOG.find((p) => p.picture && p.sits === 'wall').id; home.change({ do: 'add', part: frame, x: 2, z: 0, pic: id }); home.change(lamp(5));
  home.removePicture(id); const next = home.savePicture({ name: 'Another', side: 16, dots }); for (const r of [home.state().room, home.undo().room]) assert.equal(r.things.at(r === home.state().room ? -2 : -1).pic, undefined, next.id); home.removePicture(next.id);
  assert.equal(home.state().desk.picture, null);
  // Hanging a picture that is gone since is no step any more: each undo shows something.
  const other = home.savePicture({ name: 'Third', side: 16, dots }).id, hung = home.state().room.things.at(-1).id; home.change({ do: 'change', id: hung, pic: other }); home.change(lamp(6)); home.removePicture(other);
  let was = JSON.stringify(home.state().room); while (home.state().canUndo) { const now = JSON.stringify(home.undo().room); assert.notEqual(now, was); was = now; } while (home.state().canRedo) home.redo(); assert.throws(() => home.removePicture(id), /not here/);
  const note = home.saveNote({ title: 'A', text: 'b' }); home.saveNote({ id: note.id, title: 'A', text: 'c' }); assert.equal(home.notes()[0].text, 'c'); home.removeNote(note.id); assert.deepEqual(home.notes(), []); assert.throws(() => home.removeNote('n1; DROP'), /not here/);
  for (let i = 0; i < 60; i++) home.saveNote({ title: 'n' + i, text: '' }); assert.throws(() => home.saveNote({ title: 'more', text: '' }), /60 notes/);
});
test('the chat remembers the owner\'s words by their task, for one agent at a time', (t) => {
  let at = 0; const { layout } = open(t), home = new HomeStore(layout, { now: () => new Date(1e12 + at++ * 1000).toISOString() });
  home.keepTalk(ID(1), ID(9), 'Hello'); home.keepTalk(ID(2), ID(9), 'Again'); home.keepTalk(ID(3), ID(8), 'You there?');
  assert.deepEqual(home.talks(ID(9)).map((x) => [x.taskId, x.message]), [[ID(1), 'Hello'], [ID(2), 'Again']]);
  assert.throws(() => home.keepTalk('x', ID(9), 'Hello'), /not a task/); assert.throws(() => home.keepTalk(ID(4), ID(9), ' '), /1 to 2000/); assert.throws(() => home.talks('all'), /one of your agents/);
  home.forgetTalks(ID(9)); assert.deepEqual(home.talks(ID(9)), []); assert.equal(home.talks(ID(8)).length, 1);
});
test('a room that cannot be read is refused, left as it is, and can be started over', (t) => {
  const { dir, layout, home } = open(t); layout.close();
  const db = new DatabaseSync(path.join(dir, 'housing.db')); db.prepare('UPDATE home_steps SET room=?').run('{"name":'); db.close();
  const again = open(t, dir).home; assert.throws(() => again.state(), /could not be read.*Start over/s); assert.throws(() => again.change(lamp(2)), /could not be read/);
  assert.equal(again.db.prepare('SELECT room FROM home_steps WHERE id=1').get().room, '{"name":');
  assert.equal(again.startOver().room.things.length, 0); again.change(lamp(2)); assert.equal(again.state().room.things.length, 1);
  // The damaged room is passed by, never shown and never the end of undo.
  again.undo(); assert.throws(() => again.undo(), /No earlier room can be read/); assert.equal(again.redo().room.things.length, 1);
  assert.ok(home);
});
