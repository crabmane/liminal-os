'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { OUT, png, pixel, N } = require('../scripts/make-icon');

test('the window icon is the drawing make-icon.js makes, and the window uses it', () => {
  const file = fs.readFileSync(OUT);
  assert.ok(file.equals(png()), 'src/desktop/icon.png matches scripts/make-icon.js (run it after changing the drawing)');
  assert.deepEqual([...file.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], 'a PNG');
  assert.equal(file.toString('ascii', 12, 16), 'IHDR');
  assert.equal(file.readUInt32BE(16), 256);
  assert.equal(file.readUInt32BE(20), 256);
  assert.equal(file[25], 6, 'RGBA, so the rounded corners are clear');
  assert.equal(pixel(0, 0)[3], 0, 'corner is clear');
  assert.equal(pixel(N >> 1, N >> 1)[3], 255);
  const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'desktop', 'main.js'), 'utf8');
  assert.match(main, /icon: path\.join\(__dirname, 'icon\.png'\)/);
});
