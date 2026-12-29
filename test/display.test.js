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
  assert.equal(display.normalize().map, 'flat', 'the 3D colony map is a choice, never the start');
  const odd = display.normalize({ motion: 'spin', effects: 'ultra', lighting: 'noon', scale: 175, gpu: true, theme: 'x', map: '4d',
    sound: { on: 'yes', volume: 101, approval: 0, extra: 1 } });
  assert.deepEqual(odd, display.normalize());
  const good = display.normalize({ motion: 'reduce', effects: 'low', lighting: 'day', scale: 150, gpu: 'off', map: '3d',
    sound: { on: true, volume: 35, approval: false, done: true, failed: false } });
  assert.deepEqual(good, { oledMinutes: 0, idleMinutes: 5, motion: 'reduce', effects: 'low', lighting: 'day', scale: 150, gpu: 'off', map: '3d',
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

test('idle delay survives restart and ignores unsupported values', t => {
  const dir = tmp(t);
  for (const idleMinutes of [0,1,3,5,10,15,30]) {
    display.save(dir, { idleMinutes });
    const prefs = display.load(dir);
    assert.equal(prefs.idleMinutes, idleMinutes);
    for (const invalid of [-1, 2, '10', null, Infinity]) {
      assert.equal(display.merge(prefs, { idleMinutes: invalid }).idleMinutes, idleMinutes);
    }
  }
});

test('OLED mode is optional, validated and independent of the saved Palm Court delay', t => {
  const dir = tmp(t);
  fs.writeFileSync(path.join(dir, display.FILE), '{"idleMinutes":10}');
  const old = display.load(dir);
  assert.equal(old.oledMinutes, 0);
  for (const oledMinutes of [1, 3, 5, 0]) {
    display.save(dir, display.merge(old, { oledMinutes }));
    const prefs = display.load(dir);
    assert.equal(prefs.oledMinutes, oledMinutes);
    assert.equal(prefs.idleMinutes, 10);
    for (const value of [-1, true, '1', null, 10, NaN]) {
      assert.equal(display.merge(prefs, { oledMinutes: value }).oledMinutes, oledMinutes);
    }
  }
});

test('OLED delay and 3D map coexist across restart and low-power override', t => {
  const dir = tmp(t);
  const prefs = display.normalize({ map: '3d', oledMinutes: 3, idleMinutes: 10 });
  display.save(dir, prefs);
  const saved = display.load(dir);
  assert.deepEqual({ map:saved.map, oled:saved.oledMinutes, idle:saved.idleMinutes }, { map:'3d', oled:3, idle:10 });
  const low = display.forSession(saved, true);
  assert.equal(low.map, 'flat');
  assert.equal(low.oledMinutes, 3);
  const changed = display.merge(saved, {...low, oledMinutes:5}, true);
  assert.equal(changed.map, '3d');
  assert.equal(changed.oledMinutes, 5);
  assert.equal(changed.idleMinutes, 10);
  display.save(dir, changed);
  assert.equal(display.load(dir).map, '3d');
  assert.equal(display.load(dir).oledMinutes, 5);
});
