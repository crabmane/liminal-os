import test from 'node:test';
import assert from 'node:assert/strict';
import { fill } from '../src/ui/mount.mjs';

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
