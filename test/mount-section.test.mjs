import test from 'node:test';
import assert from 'node:assert/strict';
import { fill, readingIn, typingIn } from '../src/ui/mount.mjs';

// A stand-in for a part of the page: it remembers what it shows and every time that changed.
const holder = (...shown) => ({ isConnected: true, shown, changes: [], inert: false,
  replaceChildren(...nodes) { this.shown = nodes; this.changes.push(nodes); } });
// A section that is made when the test says so.
const later = () => { let done, fail; const made = new Promise((a, b) => { done = a; fail = b; }); return { made, done, fail }; };
const message = (err) => 'Could not be drawn: ' + err.message;

test('a holder keeps what it shows until the new section is ready, and cannot be used meanwhile', async () => {
  const h = holder('old'), next = later();
  const filled = fill(h, () => next.made, message);
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(h.shown, ['old'], 'the old section is still on screen while the new one is made');
  assert.equal(h.changes.length, 0);
  assert.equal(h.inert, true, 'a section about to be replaced takes no clicks');
  next.done('new');
  assert.equal(await filled, true);
  assert.deepEqual(h.changes, [['new']], 'the holder changed once, straight from old to new');
  assert.equal(h.inert, false);
});

test('a slower earlier fill never replaces a later one', async () => {
  const h = holder('old'), first = later(), second = later();
  const a = fill(h, () => first.made, message), b = fill(h, () => second.made, message);
  second.done('second');
  await b;
  assert.equal(h.inert, false);
  first.done('first');
  await a;
  assert.deepEqual(h.changes, [['second']]);
  assert.equal(h.inert, false);
});

test('an earlier fill that ends first leaves the holder waiting for the later one', async () => {
  const h = holder('old'), first = later(), second = later();
  const a = fill(h, () => first.made, message), b = fill(h, () => second.made, message);
  first.done('first');
  await a;
  assert.deepEqual(h.shown, ['old']);
  assert.equal(h.inert, true, 'the later fill is still being made');
  second.done('second');
  await b;
  assert.deepEqual(h.changes, [['second']]);
  assert.equal(h.inert, false);
});

test('a holder that has left the page is not filled', async () => {
  const h = holder('old'), next = later();
  const filled = fill(h, () => next.made, message);
  h.isConnected = false;
  next.done('new');
  assert.equal(await filled, true);
  assert.equal(h.changes.length, 0);
});

test('a section that could not be made shows why, unless a later fill has started', async () => {
  const h = holder('old'), broken = later();
  const filled = fill(h, () => broken.made, message);
  broken.fail(Error('no harness'));
  assert.equal(await filled, false);
  assert.deepEqual(h.changes, [['Could not be drawn: no harness']]);
  assert.equal(h.inert, false);

  const g = holder('old'), first = later(), second = later();
  const a = fill(g, () => first.made, message), b = fill(g, () => second.made, message);
  first.fail(Error('late'));
  assert.equal(await a, false);
  assert.equal(g.changes.length, 0);
  second.done('second');
  await b;
  assert.deepEqual(g.changes, [['second']]);

  const thrown = holder('old');
  assert.equal(await fill(thrown, () => { throw Error('at once'); }, message), false);
  assert.deepEqual(thrown.changes, [['Could not be drawn: at once']]);
});

test('a fill that makes nothing leaves the holder as it was and usable again', async () => {
  const h = holder('old');
  assert.equal(await fill(h, () => null, message), true);
  assert.equal(h.changes.length, 0);
  assert.equal(h.inert, false);
});

// A redraw nobody asked for (a live event) says whether the section is in use when the new one arrives.
test('a live redraw leaves the old section usable while the new one is made', async () => {
  const h = holder('old'), next = later();
  const filled = fill(h, () => next.made, message, () => false);
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(h.shown, ['old']);
  assert.equal(h.inert, false, 'a field in it still takes a click and typing: an inert one drops both without a word');
  next.done('new');
  assert.equal(await filled, true);
  assert.deepEqual(h.changes, [['new']]);
  assert.equal(h.inert, false);
});

test('a live redraw is set aside when someone is typing in the section as it arrives', async () => {
  const h = holder('old'), next = later();
  let typing = false;
  const filled = fill(h, () => next.made, message, () => typing);
  typing = true; // the field took the keyboard after the redraw had started
  next.done('new');
  assert.equal(await filled, true);
  assert.equal(h.changes.length, 0, 'the section being typed in is not replaced');
  assert.equal(h.inert, false);

  const g = holder('old'), broken = later();
  const failed = fill(g, () => broken.made, message, () => true);
  broken.fail(Error('no harness'));
  assert.equal(await failed, false);
  assert.equal(g.changes.length, 0, 'nor is it replaced by a message');
});

test('a live redraw that overtakes the redraw after an action still frees the holder', async () => {
  const h = holder('old'), action = later(), live = later();
  const a = fill(h, () => action.made, message), b = fill(h, () => live.made, message, () => true);
  assert.equal(h.inert, true, 'the action froze the old section and the live redraw leaves it frozen');
  action.done('after the action');
  await a;
  assert.equal(h.changes.length, 0);
  assert.equal(h.inert, true);
  live.done('live');
  await b;
  assert.deepEqual(h.changes, [['live']], 'nobody can be typing in a frozen section, so the newest one shows');
  assert.equal(h.inert, false);
});

test('the redraw after an action freezes the section and replaces it, whatever a live redraw was doing', async () => {
  const h = holder('old'), live = later(), action = later();
  const a = fill(h, () => live.made, message, () => true), b = fill(h, () => action.made, message);
  assert.equal(h.inert, true);
  live.done('live');
  await a;
  assert.equal(h.changes.length, 0);
  action.done('after the action');
  await b;
  assert.deepEqual(h.changes, [['after the action']]);
  assert.equal(h.inert, false);
});

test('typing means the keyboard is in a field inside the section', () => {
  const inside = { tagName: 'INPUT' }, outside = { tagName: 'TEXTAREA' }, button = { tagName: 'BUTTON' };
  const section = { contains: (el) => el === inside || el === button };
  assert.equal(typingIn(section, { activeElement: inside }), true);
  assert.equal(typingIn(section, { activeElement: { tagName: 'SELECT' } }), false, 'a field elsewhere on the page');
  assert.equal(typingIn(section, { activeElement: outside }), false);
  assert.equal(typingIn(section, { activeElement: button }), false, 'a button holds the keyboard but nobody is typing');
  assert.equal(typingIn(section, { activeElement: null }), false);
  assert.equal(typingIn(section, undefined), false, 'no page at all');
});

test('a section with text selected in it is being read; a selection elsewhere, an empty one or none at all is not', () => {
  const inside = {}, section = { contains: (x) => x === inside }, doc = (anchorNode, isCollapsed = false) => ({ getSelection: () => ({ anchorNode, isCollapsed }) });
  assert.equal(readingIn(section, doc(inside)), true);
  assert.deepEqual([doc({}), doc(inside, true), doc(null), { getSelection: () => null }, {}, undefined].map((d) => readingIn(section, d)), [false, false, false, false, false, false]);
});
