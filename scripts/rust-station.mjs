// Writes what the original map answers, so the Rust station can be held to it: the seeded wings, where
// one can walk, routes, the camera, where the crew stand, and the pixels of the sprites.
//   node scripts/rust-station.mjs          writes editions/rust/cases/station.json
//   node scripts/rust-station.mjs --check  fails when that file is out of date
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { accessible, crewSpots, describeTile, mix, stationWorld } from '../src/ui/map.mjs';
import { createChunk } from '../src/ui/expedition.mjs';
import { clampFocus, frameOf, locate, tileAt, wingsInView } from '../src/ui/world.mjs';
import { SPRITES, avatarSprite, stamp } from '../src/ui/sprites.mjs';

const FILE = new URL('../editions/rust/cases/station.json', import.meta.url);
const SEEDS = ['after-hours', 'glass-atrium', 'Ночь', '😀 mall', ''];
const wings = [];
for (const [s, seed] of SEEDS.entries()) for (const [cx, cy] of [[0, 0], [1, 0], [0, 1], [3, -2], [-3, 4], [7, 3], [-9, 11], [40, -40], [4096, 4096], [-4096, 1]]) {
  const world = s % 2 ? 'local' : '06cc575e-c0e2-4b6d-b1c2-d417433e39dd', c = createChunk(seed, cx, cy, world);
  wings.push({ seed, world, at: [cx, cy], theme: c.theme.name, grid: c.grid.map((r) => r.map((v) => (v ? '1' : '0')).join('')).join('') });
}
const world = stationWorld('glass-atrium', 'local', (cx, cy) => cx === 1 && cy === 1);
const square = (x0, y0, n) => Array.from({ length: n * n }, (_, i) => [x0 + i % n, y0 + Math.floor(i / n)]);
const walk = square(-8, -8, 48).map(([x, y]) => (world.walkable(x, y) ? '1' : '0')).join('');
const paths = [[[5, 8], [3, 4]], [[5, 8], [11, 8]], [[11, 8], [15, 8]], [[8, 11], [8, 13]], [[5, 8], [0, 0]], [[1, 11], [1, 12]], [[5, 8], [30, 20]], [[5, 8], [5, 6]], [[14, 8], [36, 22]], [[5, 8], [400, 400]]]
  .map(([from, to]) => ({ from, to, trail: world.path(from, to) }));
const places = [[-1, -1], [12, 4], [12, 5], [11, 12], [-2, 12], [-3, 12], [0, 26], [25, 9], [60, -90]].map(([x, y]) => ({ at: [x, y], place: locate(x, y) ?? null }));
const views = [[[39 / 7, 39 / 7], 1, [0, 0]], [[14.5, 8.5], 1, [80, 0]], [[3, 19], 0.6, [120, 60]], [[60, -30], 2.25, [0, 90]], [[-40, 50], 9, [0, 0]]].map(([focus, zoom, pad]) => {
  const f = frameOf(focus, zoom, pad);
  return { focus, zoom, pad, frame: [f.left, f.top, f.width, f.height], near: wingsInView(f, 48), far: wingsInView(f, 150), tiles: [[0, 0], [360, 230], [719, 459], [91, 300]].map((p) => [p, tileAt(focus, zoom, ...p)]) };
});
const ROLES = ['Coordinator', 'Builder', 'Reviewer', 'Researcher'], STATES = ['idle', 'active', 'review', 'queued', 'blocked'];
const person = (i, more) => ({ id: 'c' + i, label: 'Crew ' + i, role: ROLES[i % 4], status: STATES[i % 5], ...more });
const crews = [
  Array.from({ length: 20 }, (_, i) => person(i)),
  Array.from({ length: 60 }, (_, i) => person(i, { status: 'idle', duty: ['rest', 'socialize', 'wander', 'job', undefined][i % 5], job: ['auto', 'workshop', 'generator', 'overflow', undefined][i % 5] })),
  Array.from({ length: 30 }, (_, i) => person(i, { status: 'active' })),
].map((crew) => ({ crew, spots: crewSpots(crew).map(([m, at]) => [m.id, at]) }));
const digest = (list) => createHash('sha256').update(JSON.stringify(list)).digest('hex');
const avatars = [
  { body: 'person', skin: '#c98e62', hair: 'short', hairColor: '#2b2118', outfit: '#1fa39a', accessory: 'headband' },
  { body: 'robot', skin: '#e8b98f', hair: 'none', hairColor: '#6a5acd', outfit: '#7d4cc9', accessory: 'antenna' },
  ...['long', 'bun', 'spiky', 'swept'].flatMap((hair) => ['glasses', 'visor', 'hat', 'sparkle', 'none'].map((accessory) => ({ body: 'person', skin: '#f6d7b8', hair, hairColor: '#6b3e1f', outfit: '#b08d57', accessory }))),
].map((avatar) => ({ avatar, stamp: digest(stamp(avatarSprite(avatar), 13, 7)) }));
const sprites = Object.keys(SPRITES).map((name) => ({ name, stamp: digest(stamp(SPRITES[name], 100, 41)), flipped: digest(stamp(SPRITES[name], 3.3, -7, { flip: true })) }));
const colours = [['#ad849a', '#0c1226', 0.3], ['#593e67', '#2f4a44', 0.5], ['#ffffff', '#000000', 0.45]].map(([a, b, t]) => [a, b, t, mix(a, b, t)]);
const facts = square(-4, -2, 34).map(([x, y]) => { const d = describeTile({}, x, y); return [d.title, d.place, d.walkable, d.room ?? null, d.lines]; });
const body = JSON.stringify({ wings, walk, paths, places, views, crews, avatars, sprites, colours, focus: [[1e9, -1e9], [4, 5]].map((p) => [p, clampFocus(p)]), atrium: square(-1, -1, 14).map(([x, y]) => (accessible(x, y) ? '1' : '0')).join(''), facts }) + '\n';
if (process.argv.includes('--check')) {
  if (fs.readFileSync(FILE, 'utf8') !== body) { console.error('editions/rust/cases/station.json is out of date: run node scripts/rust-station.mjs'); process.exit(1); }
  console.log('station.json is current');
} else { fs.writeFileSync(FILE, body); console.log(body.length + ' bytes'); }
