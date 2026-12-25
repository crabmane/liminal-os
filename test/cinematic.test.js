import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const cinematic = require('../src/core/cinematic');

test('cinematic preferences default to safe, non-blocking values', () => {
  const value = cinematic.normalize({ opening: 'yes', musicVolume: 999, tutorialChapter: 999 });
  assert.equal(value.opening, true);
  assert.equal(value.closing, true);
  assert.equal(value.musicVolume, 50);
  assert.equal(value.tutorialChapter, 0);
});

test('completed orientation always records the final chapter', () => {
  const value = cinematic.normalize({ tutorialCompleted: true, tutorialChapter: 2 });
  assert.equal(value.tutorialCompleted, true);
  assert.equal(value.tutorialChapter, cinematic.CHAPTERS);
});

test('cinematic state saves atomically and reloads', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-cinematic-'));
  try {
    const saved = cinematic.save(dir, { openingSeen: true, shortened: true, tutorialChapter: 3 });
    assert.deepEqual(cinematic.load(dir), saved);
    assert.equal(fs.existsSync(path.join(dir, cinematic.FILE)), true);
    assert.equal(fs.readdirSync(dir).some((name) => name.endsWith('.tmp')), false);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
