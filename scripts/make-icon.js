#!/usr/bin/env node
'use strict';
// Draws the app's window icon: an original 32×32 pixel picture (a lit colony dome under a star, inside
// the teal diamond of the masthead) scaled 8× to 256×256, written as a PNG with no outside tools.
//   node scripts/make-icon.js           writes src/desktop/icon.png
//   node scripts/make-icon.js --check   exits 1 if the file differs from what this script draws
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const OUT = path.join(__dirname, '..', 'src', 'desktop', 'icon.png');
const N = 32, SCALE = 8;
const C = {
  navy: [14, 22, 48, 255], edge: [35, 54, 95, 255], teal: [63, 208, 201, 255], glow: [166, 255, 245, 255],
  dome: [107, 79, 160, 255], domeLit: [140, 110, 196, 255], base: [49, 71, 125, 255], gold: [255, 211, 110, 255],
  lamp: [255, 231, 168, 255], clear: [0, 0, 0, 0],
};

function pixel(x, y) {
  const cx = 15.5, cy = 15.5;
  // A rounded square, its corners cut on a radius of 4.
  const r = 4, qx = Math.max(r - 0.5 - x, 0, x - (N - r - 0.5)), qy = Math.max(r - 0.5 - y, 0, y - (N - r - 0.5));
  const corner = Math.hypot(qx, qy);
  if (corner > r) return C.clear;
  if (corner > r - 1 || x === 0 || y === 0 || x === N - 1 || y === N - 1) return C.edge;
  // The masthead diamond: a two-pixel ring, lit on its upper left.
  const d = Math.abs(x - cx) + Math.abs(y - cy);
  if (d >= 11 && d < 13) return (x + y < N - 1 && d < 12) ? C.glow : C.teal;
  if (d >= 11) return C.navy;
  // A small star above the dome, white-hot at its middle.
  const sd = Math.abs(x - cx) + Math.abs(y - 8.5);
  if (sd <= 1) return C.lamp;
  if (sd <= 3) return C.gold;
  // The dome, its base and three lit windows.
  const dy = y - 20.5, dx = x - cx;
  if (y >= 20 && y <= 21 && Math.abs(dx) < 7) return C.base;
  if (y < 20 && Math.hypot(dx, dy) < 7) {
    if ((y === 17 || y === 18) && (x === 12 || x === 15 || x === 16 || x === 19)) return C.lamp;
    return dx < -1 && dy < -3 ? C.domeLit : C.dome;
  }
  return C.navy;
}

function png() {
  const size = N * SCALE, row = 1 + size * 4, raw = Buffer.alloc(row * size);
  for (let y = 0; y < size; y++) {
    raw[y * row] = 0; // no filter
    for (let x = 0; x < size; x++) Buffer.from(pixel(Math.floor(x / SCALE), Math.floor(y / SCALE))).copy(raw, y * row + 1 + x * 4);
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4), crc = Buffer.alloc(4), body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    len.writeUInt32BE(data.length); crc.writeUInt32BE(zlib.crc32(body) >>> 0);
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0; // 8-bit RGBA
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

module.exports = { OUT, png, pixel, N, SCALE };

if (require.main === module) {
  const want = png();
  if (process.argv.includes('--check')) {
    const same = fs.existsSync(OUT) && fs.readFileSync(OUT).equals(want);
    console.log(same ? 'icon.png matches the drawing.' : 'icon.png differs from the drawing: run node scripts/make-icon.js');
    process.exit(same ? 0 : 1);
  }
  fs.writeFileSync(OUT, want);
  console.log('Wrote ' + path.relative(process.cwd(), OUT) + ' (' + want.length + ' bytes).');
}
