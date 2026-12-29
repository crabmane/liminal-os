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
    looks: city.LOOKS, palette: city.PALETTE, themes: city.THEMES, panels: city.PANELS, actions: city.ACTIONS, roomParts: city.ROOM_PARTS,
    wear: { tops: city.WEAR.tops.length, bottoms: city.WEAR.bottoms.length, hats: city.HAT_IDS },
    air: city.AIR, outerNames: city.OUTER_NAMES, roomByStyle: city.ROOM_BY_STYLE, roomByType: city.ROOM_BY_TYPE, roomReach: city.REACH,
    slotDefaults: city.SLOT_DEFAULTS, rooms: city.ROOMS, meshes: city.UNIT_MESHES,
    kit: city.KIT.map((p) => ({ id: p.id, category: p.category, name: p.name, size: p.size, solids: p.solids, collision: p.collision,
      round: p.round ?? 0, on: p.on ?? null, use: p.use ?? null, seat: p.seat ?? null })),
    types: Object.fromEntries(Object.entries(city.TYPES).map(([id, t]) => [id, {
      label: t.label, style: t.style, floors: t.floors, opens: t.opens, about: t.about,
      binds: t.binds ?? null, live: t.live ?? null, fiction: !!t.fiction, scenery: !!t.scenery, vacant: !!t.vacant }])),
    districts: city.DISTRICTS.map((d) => ({ id: d.id, n: d.n, name: d.name, grid: d.grid, colony: d.colony, zone: d.zone,
      color: d.color, ground: d.ground, blurb: d.blurb, plan: d.plan,
      landmarks: d.landmarks.map((m) => ({ slug: m.slug, type: m.type, at: m.at, name: m.name ?? null, style: m.style ?? null, floors: m.floors ?? null, opens: m.opens ?? null })) })),
  };
}
// A layout as the Electron edition exports it, using every kind of edit another edition can draw,
// and the blocks it has to produce. The Godot edition reads the same file and must make the same
// blocks (editions/godot-3d/smoke_city.gd). Also files it must refuse, each with the reason.
const OUTER_BLOCK = [8, -4];
function layouts() {
  const seed = city.DEFAULT_SEED, [ocx, ocz] = OUTER_BLOCK, generated = city.chunk(seed, ocx + 2, ocz, 'office').buildings;
  const edits = { ...city.emptyEdits(),
    buildings: [{ id: 'u_00000000-0000-4000-8000-0000000000a1', name: 'Annex', type: 'vacant', style: 'house', floors: 2, x: 212, z: -236, w: 8, d: 8, rot: 1, tint: 2 },
      { id: 'u_00000000-0000-4000-8000-0000000000a2', name: 'Works', type: 'vacant', style: 'warehouse', floors: 2, x: ocx * 64 + 22, z: ocz * 64 + 22, w: 20, d: 20, rot: 0, roomKey: '0a1b2c3d' }],
    overrides: { 'central.city-hall': { name: 'Town Hall', floors: 7 }, [generated[generated.length - 1].id]: { name: 'Kept name', style: 'glass', tint: 3 } },
    removed: ['central.notification-center'],
    districts: { outer_4_0: { name: 'Harbour', color: '#7fb8d9', zone: 'office' } },
    blocks: { '9,-4': { pattern: 'park', street: 'walk' }, '8,-3': { pattern: 'plaza' }, '9,-3': { pattern: 'park' }, '1,0': { street: 'walk' } },
    props: [{ id: 'k_0000000a', part: 'bench', x: 40, z: 60, rot: 1 }, { id: 'k_0000000b', part: 'van', x: 9 * 64 + 30, z: -4 * 64 + 30, rot: 0 }],
    models: [{ id: 'q_0000000a', asset: 'm_0123456789ab', x: 30, z: 40, rot: 0, scale: 100 }], posts: { a1: 'central.city-hall' }, homes: { a1: 'central.user-settings' }, wear: { a1: { top: 2, hat: 'cap' }, 'agent-2': { bottom: 0 } }, theme: 'dusk',
    rooms: { 'central.user-settings': { added: [{ id: 'f_0000000a', part: 'sofa', x: 4, z: 15, rot: 0 }, { id: 'f_0000000b', part: 'plant_pot', x: 8.5, z: 14.5, rot: 2 }], removed: ['desk@6,6', 'filing_cabinet@17.5,2'] } } };
  const layout = city.validLayout({ format: city.FORMAT, seed, name: 'Contract layout', edits });
  const at = [[0, 0], [0, -1], [-1, -1], [3, -4], [8, -4], [9, -4], [8, -3], [9, -3], [1, 0], [10, -4], [0, 3], [5, 1]];
  const text = JSON.stringify(layout), swap = (change) => { const v = JSON.parse(text); change(v); return JSON.stringify(v); };
  const refused = [
    ['not JSON', '{"format":'], ['another format', swap((v) => { v.format = 'liminal-city/2'; })], ['an unknown field', swap((v) => { v.run = 'rm -rf'; })],
    ['an unknown field in the edits', swap((v) => { v.edits.script = 'x'; })], ['a seed with a path in it', swap((v) => { v.seed = '../seed'; })],
    ['a building off the map', swap((v) => { v.edits.buildings[0].x = 1e9; })], ['a building with a style nobody knows', swap((v) => { v.edits.buildings[0].style = 'castle'; })],
    ['a building id that is not one', swap((v) => { v.edits.buildings[0].id = '../../x'; })], ['a name with a control character', swap((v) => { v.edits.buildings[0].name = 'A\u0007B'; })],
    ['a block pattern nobody knows', swap((v) => { v.edits.blocks['9,-4'].pattern = 'lake'; })], ['a street part that is not one', swap((v) => { v.edits.props[0].part = 'server_rack'; })],
    ['a theme nobody knows', swap((v) => { v.edits.theme = 'neon'; })], ['zoning nobody knows', swap((v) => { v.edits.districts.outer_4_0.zone = 'casino'; })],
    ['a named district renamed', swap((v) => { v.edits.districts.central = { name: 'Mine' }; })],
    ['a room key that is not one', swap((v) => { v.edits.buildings[1].roomKey = '../key'; })],
    ['a workplace for an agent id that is not one', swap((v) => { v.edits.posts['a b'] = 'central.city-hall'; })], ['a workplace that is not a building id', swap((v) => { v.edits.posts.a1 = '../x'; })],
    ['a home for an agent id that is not one', swap((v) => { v.edits.homes['../x'] = 'central.city-hall'; })], ['a home that is not a building id', swap((v) => { v.edits.homes.a1 = 'C:\\x'; })],
    ['clothing with a top that is not one', swap((v) => { v.edits.wear.a1.top = 99; })], ['clothing with a hat nobody knows', swap((v) => { v.edits.wear.a1.hat = 'crown'; })],
    ['clothing with a field nobody knows', swap((v) => { v.edits.wear.a1.script = 'x'; })], ['clothing that chooses nothing', swap((v) => { v.edits.wear.a1 = {}; })],
    ['clothing for an agent id that is not one', swap((v) => { v.edits.wear['a/1'] = { top: 1 }; })], ['trousers as a colour of its own', swap((v) => { v.edits.wear.a1.bottom = '#ff0000'; })],
    ['a street part stood in a room', swap((v) => { v.edits.rooms['central.user-settings'].added[0].part = 'bench'; })], ['furniture off the half-metre grid', swap((v) => { v.edits.rooms['central.user-settings'].added[0].x = 4.3; })],
    ['furniture with a field nobody knows', swap((v) => { v.edits.rooms['central.user-settings'].added[0].script = 'x'; })], ['furniture with an id that is not one', swap((v) => { v.edits.rooms['central.user-settings'].added[0].id = 'f_../x'; })],
    ['two pieces of furniture with one id', swap((v) => { v.edits.rooms['central.user-settings'].added[1].id = 'f_0000000a'; })], ['a furnished room that changes nothing', swap((v) => { v.edits.rooms['central.user-settings'] = { added: [], removed: [] }; })],
    ['a piece taken out under a name that is not one', swap((v) => { v.edits.rooms['central.user-settings'].removed = ['desk@../6']; })], ['a furnished room of a building id that is not one', swap((v) => { v.edits.rooms['../x'] = { removed: ['desk@6,6'] }; })], ['too many removed buildings', swap((v) => { v.edits.removed = Array.from({ length: 2049 }, (_, i) => 'g_1_1_' + (i % 9)); })],
  ];
  for (const [why, bad] of refused) { let ok = false; try { city.parseLayout(bad); ok = true; } catch { /* refused, as it should be */ } if (ok) throw Error('The contract lists a layout as refused that this edition accepts: ' + why); }
  return { layout, text, blocks: at.map(([cx, cz]) => ({ cx, cz, block: city.blockOf(seed, cx, cz, layout.edits) })), refused: refused.map(([why, bad]) => ({ why, text: bad })) };
}
// The sky on a spread of days and hours, as the Electron edition works it out from the seed and the
// calendar. No clock is read here: each date is given, so the fixture is the same on every machine.
function air() {
  const out = [];
  for (const seed of SEEDS) for (const [y, m, d] of [[2026, 0, 3], [2026, 2, 21], [2026, 5, 30], [2026, 8, 9], [2026, 11, 29], [2027, 1, 14], [2027, 6, 1], [2028, 1, 29]]) for (const h of [0, 5, 9, 14, 17, 23]) for (const south of [false, true]) {
    const date = new Date(y, m, d, h, 30), season = city.seasonOf(south ? 'auto-south' : 'auto', date), sky = city.skyOf({ seed, date, choice: 'auto', season });
    out.push({ seed, at: [y, m, d, h], south, season, sky: { kind: sky.kind, fall: sky.fall, strength: sky.strength, mist: sky.mist, clouds: sky.clouds, wind: sky.wind, words: sky.words } });
  }
  return out;
}
// The stations a rider is offered and a few rides between them, in the generated city and under the fixture's layout.
function stations(layout) {
  const of = (seed, edits) => city.stationsFor(seed, edits, [0, 0], 0).map((s) => ({ id: s.id, grid: s.grid, name: s.name, block: s.block, x: s.x, z: s.z, entrance: s.entrance, lines: s.lines }));
  const pairs = [[[1, 1], [3, 0]], [[0, 0], [0, 2]], [[2, 1], [0, 1]], [[1, 1], [1, 1]], [[3, 2], [-2, 5]], [[0, 0], [30, -4]]];
  return { generated: SEEDS.map((seed) => ({ seed, stations: of(seed, null) })), laid: of(layout.layout.seed, layout.layout.edits),
    trips: pairs.map(([from, to]) => { const t = city.trip(from, to); return { from, to, stops: t.stops, minutes: t.minutes, words: city.tripWords(t) }; }) };
}
// Every room of the first twelve districts, of a few blocks far out and of the fixture's layout, each as
// its kind, its size, its counts and one number (roomDigest). An edition that makes the same numbers makes the same rooms.
function roomDigests(layout) {
  const row = (b) => { const r = city.interior(b); return r ? [b.id, r.kind, r.w, r.d, r.parts.length, r.points.length, r.seats.length, city.roomDigest(r)] : [b.id, null]; };
  const blocks = [];
  for (let cz = -4; cz <= 4; cz++) for (let cx = -4; cx <= 7; cx++) blocks.push([city.DEFAULT_SEED, cx, cz]);
  for (const [cx, cz] of SAMPLE) blocks.push(['after-hours', cx, cz]);
  return { generated: blocks.map(([seed, cx, cz]) => ({ seed, cx, cz, rooms: city.chunk(seed, cx, cz).buildings.map(row) })).filter((x) => x.rooms.length),
    laid: layout.blocks.map(({ cx, cz, block }) => ({ cx, cz, rooms: block.buildings.map(row) })) };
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
  const laid = layouts();
  const contract = { data, vectors: vectors(), blocks: SEEDS.flatMap((seed) => SAMPLE.map(([cx, cz]) => ({ seed, block: city.chunk(seed, cx, cz) }))), rooms, layouts: laid,
    air: air(), stations: stations(laid), roomDigests: roomDigests(laid) };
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
