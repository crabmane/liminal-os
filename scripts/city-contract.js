'use strict';
// Writes the generated files the Godot edition, the tests and the docs share with src/core/city:
//   editions/godot-3d/city_data.json        the tables (districts, zones, patterns, types, the kit)
//   test/fixtures/city/contract.json        the same tables plus hash vectors and sample blocks
//   docs/city/DISTRICTS.md                  the districts and their named buildings as a document
// `node scripts/city-contract.js` rewrites them; `--check` fails when any is out of date
// (npm test runs the same comparison).
const fs = require('node:fs');
const path = require('node:path');
const city = require('../src/core/city/index.mjs');

const ROOT = path.join(__dirname, '..');
const FILES = { data: 'editions/godot-3d/city_data.json', contract: 'test/fixtures/city/contract.json', districts: 'docs/city/DISTRICTS.md' };
const SEEDS = ['liminal-city', 'after-hours'];
// Buildings whose generated rooms the contract pins down, one of each kind of room.
const ROOMS_OF = ['central.admin-tower', 'central.city-hall', 'enterprise.treasury', 'technology.data-center', 'memory.infinite-library', 'commercial.plugin-marketplace', 'research.research-lab', 'transit.central-station', 'residential.home-office', 'entertainment.arcade', 'creative.design-studio', 'central.notification-center'];
const SAMPLE = [[0, 0], [0, -1], [-1, 0], [1, 0], [3, 0], [-4, -4], [7, 4], [5, 1], [-3, 2], [8, 0], [-5, -5], [20, -9], [-40, 33]];

function tables() {
  return {
    format: city.FORMAT, defaultSeed: city.DEFAULT_SEED,
    chunk: city.CHUNK, road: city.ROAD, walk: city.WALK, floor: city.FLOOR,
    districtChunks: city.DISTRICT_CHUNKS, grid: city.GRID, origin: city.ORIGIN, spawn: city.SPAWN,
    patterns: city.PATTERNS, zones: city.ZONES, zoneIds: city.ZONE_IDS,
    looks: city.LOOKS, palette: city.PALETTE, panels: city.PANELS, actions: city.ACTIONS,
    slotDefaults: city.SLOT_DEFAULTS, rooms: city.ROOMS, meshes: city.UNIT_MESHES,
    kit: city.KIT.map((p) => ({ id: p.id, category: p.category, name: p.name, size: p.size, solids: p.solids, collision: p.collision,
      round: p.round ?? 0, on: p.on ?? null, use: p.use ?? null, seat: p.seat ?? null })),
    types: Object.fromEntries(Object.entries(city.TYPES).map(([id, t]) => [id, {
      label: t.label, style: t.style, floors: t.floors, opens: t.opens, about: t.about,
      binds: t.binds ?? null, fiction: !!t.fiction, scenery: !!t.scenery, vacant: !!t.vacant }])),
    districts: city.DISTRICTS.map((d) => ({ id: d.id, n: d.n, name: d.name, grid: d.grid, colony: d.colony, zone: d.zone,
      color: d.color, ground: d.ground, blurb: d.blurb, plan: d.plan,
      landmarks: d.landmarks.map((m) => ({ slug: m.slug, type: m.type, at: m.at, name: m.name ?? null, style: m.style ?? null, floors: m.floors ?? null, opens: m.opens ?? null })) })),
  };
}
function vectors() {
  const words = ['', 'a', 'liminal-city', 'after-hours', 'Seed 42_x'];
  const r = city.rng(city.mix(city.hashText('liminal-city'), 3, -7));
  return {
    hashText: words.map((w) => [w, city.hashText(w)]),
    mix: [[0, [0]], [1, [2, 3]], [0x811c9dc5, [-1, -2, 77]], [0xffffffff, [2147483647, -2147483648]]].map(([h, v]) => [h, v, city.mix(h, ...v)]),
    rng: Array.from({ length: 8 }, () => r()),
  };
}
// docs/city/DISTRICTS.md: the district table as a document, so it cannot drift from the code.
function districtsDoc() {
  const named = city.directory(city.DEFAULT_SEED);
  const lines = ['# The Infinite City: districts', '',
    'Written by `node scripts/city-contract.js` from `src/core/city`; `npm test` fails if this file falls behind it.', '',
    `The city is a grid of ${city.CHUNK} m blocks. Each of the twelve districts is ${city.DISTRICT_CHUNKS} by ${city.DISTRICT_CHUNKS} blocks, laid out ${city.GRID[0]} districts wide and ${city.GRID[1]} deep, with the Central plaza at the origin. North is up.`, '',
    '| | West | | | East |', '| --- | --- | --- | --- | --- |'];
  for (let dz = 0; dz < city.GRID[1]; dz++) lines.push(`| ${['North', 'Middle', 'South'][dz]} | ` + Array.from({ length: city.GRID[0] }, (_, dx) => { const d = city.DISTRICTS.find((x) => x.grid[0] === dx && x.grid[1] === dz); return `${d.n} ${d.name.replace(/^The /, '').replace(/ District$/, '')}`; }).join(' | ') + ' |');
  lines.push('', 'Past these twelve the city goes on: every further district has a stable id (`outer_<dx>_<dz>`) and a zone drawn from the seed.', '',
    'A building either opens a real part of the app, or says why it does not. "Not built yet" means the screen belongs to work that has not landed in this version.', '');
  for (const d of city.DISTRICTS) {
    lines.push(`## ${d.n} ${d.name}`, '', `${d.blurb} Stable id \`${d.id}\`; zone \`${d.zone}\`; on the colony map it is the ${d.colony} district.`, '',
      '| Building | Id | Opens |', '| --- | --- | --- |');
    for (const b of named.filter((x) => x.districtId === d.id)) {
      const t = city.typeOf(b.type), opens = city.opensOf(b);
      const what = !opens ? (t.scenery ? 'Scenery' : 'Nothing assigned') : (opens.panel ? `${city.opensLabel(opens)} (\`${opens.panel}\`${opens.arg ? ', ' + opens.arg : ''})` : `${city.opensLabel(opens)}${opens.arg ? ' (' + opens.arg + ')' : ''}`);
      lines.push(`| ${b.name} | \`${b.id}\` | ${what}${t.fiction ? ' · fiction' : ''}${t.binds ? ` · one per ${t.binds}` : ''} |`);
    }
    lines.push('');
  }
  return lines.join('\n');
}
function build() {
  const data = tables();
  const named = city.directory(city.DEFAULT_SEED);
  const rooms = ROOMS_OF.map((id) => { const b = named.find((x) => x.id === id); if (!b) throw Error('No building ' + id); return { building: b, room: city.interior(b) }; });
  const contract = { data, vectors: vectors(), blocks: SEEDS.flatMap((seed) => SAMPLE.map(([cx, cz]) => ({ seed, block: city.chunk(seed, cx, cz) }))), rooms };
  return { data: JSON.stringify(data, null, 1) + '\n', contract: JSON.stringify(contract) + '\n', districts: districtsDoc() };
}
function stale(root = ROOT) {
  const made = build();
  return Object.keys(FILES).filter((k) => {
    const file = path.join(root, FILES[k]);
    return !fs.existsSync(file) || fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') !== made[k];
  }).map((k) => FILES[k]);
}
if (require.main === module) {
  if (process.argv.includes('--check')) {
    const old = stale();
    if (old.length) { console.error('Out of date: ' + old.join(', ') + '. Run node scripts/city-contract.js.'); process.exit(1); }
    console.log('City contract files are current.');
  } else {
    const made = build();
    for (const k of Object.keys(FILES)) { fs.mkdirSync(path.dirname(path.join(ROOT, FILES[k])), { recursive: true }); fs.writeFileSync(path.join(ROOT, FILES[k]), made[k]); }
    console.log('Wrote ' + Object.values(FILES).join(' and ') + '.');
  }
}
module.exports = { build, stale, FILES };
