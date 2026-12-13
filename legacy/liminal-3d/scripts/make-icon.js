// Draws the app icon (a pixel-art night storefront) and writes build/icon.png, 256×256.
// No dependencies: a minimal PNG encoder using node:zlib.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const S = 256, P = 16; // 16×16 art grid, each cell 16 px
const C = { '.': [5, 6, 8], 'r': [140, 47, 39], 'c': [239, 226, 189], 'w': [138, 106, 58], 'd': [59, 44, 24], 'g': [70, 66, 58], 's': [255, 211, 154], 'k': [28, 29, 31] };
const ART = [
  '................',
  '................',
  '..............s.',
  '..............k.',
  '.rrrrrrrrrrrr.k.',
  '.rccrcrcrccrr.k.',
  '.rrrrrrrrrrrr.k.',
  '.gggggggggggg.k.',
  '.gwwwwgdgwwwg.k.',
  '.gwwwwgdgwwwg.k.',
  '.gwwwwgdgwwwg.k.',
  '.gggggg.ggggg.k.',
  'kkkkkkkkkkkkkkkk',
  '................',
  '................',
  '................',
];

const raw = Buffer.alloc(S * (S * 4 + 1));
for (let y = 0; y < S; y++) {
  raw[y * (S * 4 + 1)] = 0; // filter: none
  for (let x = 0; x < S; x++) {
    const [r, g, b] = C[ART[Math.floor(y / P)][Math.floor(x / P)]];
    raw.set([r, g, b, 255], y * (S * 4 + 1) + 1 + x * 4);
  }
}

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (const byte of buf) {
    c = (crc ^ byte) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(S, 0); ihdr.writeUInt32BE(S, 4);
ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
]);
const out = path.join(__dirname, '..', 'build', 'icon.png');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, png);
console.log(`wrote ${out}`);
