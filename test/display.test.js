'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const display = require('../src/core/display');
const { removeLater } = require('./tempdir');

const tmp = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-display-')); removeLater(d); return d; };

test('display choices: defaults, every field checked, unknown keys dropped', () => {
  assert.deepEqual(display.normalize(), { ...display.DEFAULTS, sound: { ...display.DEFAULTS.sound } });
  assert.deepEqual(display.normalize(null), display.normalize());
  assert.equal(display.normalize().lighting, 'local');
  const odd = display.normalize({ motion: 'spin', effects: 'ultra', lighting: 'noon', scale: 175, gpu: true, theme: 'x',
    sound: { on: 'yes', volume: 101, approval: 0, extra: 1 } });
  assert.deepEqual(odd, display.normalize());
  const good = display.normalize({ motion: 'reduce', effects: 'low', lighting: 'day', scale: 150, gpu: 'off',
    sound: { on: true, volume: 35, approval: false, done: true, failed: false } });
  assert.deepEqual(good, { motion: 'reduce', effects: 'low', lighting: 'day', scale: 150, gpu: 'off', aesthetic: 'classic',
    sound: { on: true, volume: 35, approval: false, done: true, failed: false }, desktopPins: [] });
  assert.equal(display.normalize({ scale: '125' }).scale, 100, 'a number as text is not a size');
  assert.equal(display.normalize({ sound: { volume: 12.5 } }).sound.volume, 50);
});

test('display choices: a change keeps the rest, and a bad value keeps what was there', () => {
  const now = display.normalize({ motion: 'reduce', lighting: 'dusk', sound: { on: true, volume: 30 } });
  const next = display.merge(now, { effects: 'balanced', sound: { done: false } });
  assert.equal(next.motion, 'reduce');
  assert.equal(next.lighting, 'dusk');
  assert.equal(next.effects, 'balanced');
  assert.deepEqual(next.sound, { on: true, volume: 30, approval: true, done: false, failed: true });
  const bad = display.merge(now, { motion: 'wobble', sound: { volume: -4 } });
  assert.equal(bad.motion, 'reduce', 'a bad motion keeps the current one');
  assert.equal(bad.sound.volume, 30, 'a bad volume keeps the current one');
  assert.deepEqual(display.merge(now, 'nonsense'), now);
});

test('display choices are saved whole beside the worlds and read back', (t) => {
  const dir = tmp(t);
  assert.deepEqual(display.load(dir), display.normalize(), 'no file: defaults');
  const saved = display.save(dir, { effects: 'low', scale: 125, sound: { on: true }, junk: 1 });
  assert.equal(saved.effects, 'low');
  assert.equal('junk' in saved, false);
  const file = path.join(dir, display.FILE);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), saved);
  assert.deepEqual(display.load(dir), saved);
  display.save(dir, { lighting: 'night' });
  assert.equal(display.load(dir).lighting, 'night', 'an existing fixed preference stays fixed');
  display.save(dir, { lighting: 'local' });
  assert.equal(display.load(dir).lighting, 'local');
  assert.deepEqual(fs.readdirSync(dir), [display.FILE], 'no temporary file left behind');
  if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  fs.writeFileSync(file, '{ not json');
  assert.deepEqual(display.load(dir), display.normalize(), 'a broken file: defaults');
});

test('built-in aesthetics persist, reject arbitrary values and restore Classic', async (t) => {
  const dir = tmp(t);
  const document = { documentElement: { dataset: {} } };
  const old = globalThis.document;
  globalThis.document = document;
  try {
    const { applyDisplay } = await import('../src/ui/comfort.mjs');
    const prefs = display.load(dir);
    assert.equal(prefs.aesthetic, 'classic');
    for (const aesthetic of ['rain-archive', 'midnight-ballroom', 'classic']) {
      const selected = display.merge({ ...prefs, motion: 'reduce', effects: 'low' }, { aesthetic });
      display.save(dir, selected);
      assert.deepEqual(display.load(dir), selected);
      applyDisplay(display.load(dir));
      assert.equal(document.documentElement.dataset.aesthetic, aesthetic);
      assert.equal(document.documentElement.dataset.motion, 'reduce');
      assert.equal(document.documentElement.dataset.effects, 'low');
      assert.equal(display.merge(selected, { aesthetic: 'url(https://invalid)' }).aesthetic, aesthetic);
      assert.equal(selected.sound.on, false);
    }
  } finally { if (old === undefined) delete globalThis.document; else globalThis.document = old; }
});
