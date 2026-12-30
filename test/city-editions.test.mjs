// What the Godot 3D edition takes from the city contract to show the same season, weather, stations
// and rooms (M18). The Godot side is checked by editions/godot-3d/smoke_city.gd against the shared
// fixture; these tests hold the shared side: the tables are in the data file, the fixture covers
// what it claims to, and the port names everything the contract has, so a kind of room or a kind
// of weather added here cannot be forgotten there without a test failing on any machine.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as city from '../src/core/city/index.mjs';

const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const data = JSON.parse(read('editions/godot-3d/city_data.json')), fixture = JSON.parse(read('test/fixtures/city/contract.json'));
const gen = read('editions/godot-3d/city_gen.gd'), scene = read('editions/godot-3d/city.gd'), smoke = read('editions/godot-3d/smoke_city.gd');

test('a room is one number that changes when anything in it moves, and is the same for the same room', () => {
  const tower = city.buildingById(city.DEFAULT_SEED, null, 'central.admin-tower'), room = city.interior(tower), n = city.roomDigest(room);
  assert.equal(city.roomDigest(city.interior(tower)), n);
  assert.ok(Number.isSafeInteger(n) && n > 0 && n < 2147483647);
  const moved = (change) => { const r = structuredClone(room); change(r); return city.roomDigest(r); };
  assert.notEqual(moved((r) => { r.parts[3].x += 0.01; }), n, 'a part one centimetre east');
  assert.notEqual(moved((r) => { r.parts[3].z += 0.01; }), n); assert.notEqual(moved((r) => { r.parts[3].rot = (r.parts[3].rot + 1) % 4; }), n);
  assert.notEqual(moved((r) => { r.parts[1].y += 0.01; }), n, 'a terminal one centimetre higher');
  assert.notEqual(moved((r) => { r.parts[0].part = 'counter'; }), n, 'another part in the same place');
  assert.notEqual(moved((r) => { r.parts.reverse(); }), n, 'the same parts in another order');
  assert.notEqual(moved((r) => { r.points[0].z -= 0.01; }), n); assert.notEqual(moved((r) => { r.points.pop(); }), n);
  const office = city.interior(city.buildingById(city.DEFAULT_SEED, null, 'central.user-settings'));
  const sat = structuredClone(office); sat.seats[0].rot = 1;
  assert.notEqual(city.roomDigest(sat), city.roomDigest(office), 'a seat turned');
  // Different buildings, different rooms; a template's copy with the same room key, the same room.
  const all = city.directory(city.DEFAULT_SEED).map((b) => city.interior(b)).filter(Boolean);
  // Many buildings have the same room (one kind, one size, one coin): the same number then means the same room, and never anything else.
  const byNumber = new Map();
  for (const r of all) { const body = JSON.stringify([r.parts, r.points.map((p) => [p.id, p.x, p.z]), r.seats]), k = city.roomDigest(r); if (byNumber.has(k)) assert.equal(byNumber.get(k), body, 'two different rooms share a number'); else byNumber.set(k, body); }
  assert.ok(byNumber.size >= 20 && new Set(byNumber.values()).size === byNumber.size, `${byNumber.size} different rooms, each with its own number`);
  const twin = { ...tower, id: 'u_00000000-0000-4000-8000-000000000001', roomKey: city.roomKeyOf(tower) };
  assert.equal(city.roomDigest(city.interior(twin)), n);
});

test('the tables the other edition needs are in the shared data file, as the contract has them', () => {
  assert.deepEqual(data.air, JSON.parse(JSON.stringify(city.AIR)));
  assert.deepEqual(Object.keys(data.air.odds), city.SEASONS);
  for (const odds of Object.values(data.air.odds)) { assert.equal(odds.length, data.air.kinds.length); assert.equal(odds.reduce((a, b) => a + b, 0), 100, 'the chances of a slot add up'); }
  assert.deepEqual(data.outerNames, JSON.parse(JSON.stringify(city.OUTER_NAMES)));
  assert.deepEqual(data.roomByStyle, city.ROOM_BY_STYLE); assert.deepEqual(data.roomByType, city.ROOM_BY_TYPE); assert.equal(data.roomReach, city.REACH);
  for (const kind of [...Object.values(data.roomByStyle), ...Object.values(data.roomByType)]) assert.ok(city.ROOM_KINDS.includes(kind), kind);
  for (const style of Object.keys(data.roomByStyle)) assert.ok(city.STYLES.includes(style) || style === 'kiosk', style);
  for (const type of Object.keys(data.roomByType)) assert.ok(city.typeOf(type), type);
});

test('the fixture holds the sky, the stations and every room the other edition is compared with', () => {
  // The sky: every season, every kind of weather that the odds allow, both halves of the world, and each entry is what the contract says now.
  assert.equal(fixture.air.length, 192);
  assert.deepEqual([...new Set(fixture.air.map((v) => v.season))].sort(), [...city.SEASONS].sort());
  assert.deepEqual([...new Set(fixture.air.map((v) => v.sky.kind))].sort(), [...city.AIR.kinds].sort(), 'clear, overcast, rain, fog and snow all occur');
  assert.ok(fixture.air.some((v) => v.south) && fixture.air.some((v) => !v.south) && fixture.air.some((v) => /^Light /.test(v.sky.words)));
  for (const v of fixture.air.slice(0, 40)) {
    const date = new Date(v.at[0], v.at[1], v.at[2], v.at[3], 30), season = city.seasonOf(v.south ? 'auto-south' : 'auto', date), sky = city.skyOf({ seed: v.seed, date, choice: 'auto', season });
    assert.deepEqual([season, sky.kind, sky.words, sky.wind], [v.season, v.sky.kind, v.sky.words, v.sky.wind]);
    assert.match(sky.words, /generated weather, not a forecast$/);
  }
  // The stations: the twelve for two seeds, and thirteen under the layout, which names a district past the first plan.
  assert.deepEqual(fixture.stations.generated.map((g) => g.stations.length), [12, 12]); assert.equal(fixture.stations.laid.length, 13);
  assert.ok(fixture.stations.generated[0].stations.some((s) => s.entrance) && fixture.stations.generated[0].stations.some((s) => !s.entrance), 'stations with stairs on the street and without');
  assert.ok(fixture.stations.trips.some((t) => t.stops === 0) && fixture.stations.trips.some((t) => / then /.test(t.words)) && fixture.stations.trips.some((t) => /Line [NR]-?\d/.test(t.words)), 'no ride, a change of lines, and a line past the first plan');
  // The rooms: every kind, buildings with no inside, and rooms an owner chose or that a template's key fixes.
  const rows = [...fixture.roomDigests.generated, ...fixture.roomDigests.laid].flatMap((b) => b.rooms);
  assert.ok(rows.length > 430);
  assert.deepEqual([...new Set(rows.map((r) => r[1]).filter(Boolean))].sort(), [...city.ROOM_KINDS].sort(), 'every kind of room is compared');
  assert.ok(rows.some((r) => r[1] === null), 'and a building with no inside');
  const laid = fixture.layouts.blocks.flatMap((b) => b.block.buildings);
  assert.ok(laid.some((b) => b.roomKey) && laid.some((b) => b.origin === 'user'), 'the layout has a building placed from a template');
  assert.deepEqual(fixture.rooms.map((r) => r.room.kind).sort(), city.ROOM_KINDS.filter((k) => k !== 'empty').sort(), 'twelve rooms are compared whole');
});

test('the port names every kind of room and of weather the contract has, and its smoke test checks each part', () => {
  for (const kind of city.ROOM_KINDS.filter((k) => k !== 'empty')) assert.match(gen, new RegExp(`\\n\\t\\t"${kind}":\\n`), `city_gen.gd lays out a ${kind}`);
  for (const part of new Set(city.directory(city.DEFAULT_SEED).flatMap((b) => city.interior(b)?.parts.map((p) => p.part) ?? []))) assert.ok(gen.includes(`"${part}"`), `city_gen.gd places a ${part}`);
  for (const name of ['season_of', 'generated_weather', 'sky_of', 'outer_name', 'station_name', 'line_name', 'stations_for', 'trip_words', 'room_kind', 'interior', 'room_solid', 'room_point', 'room_digest']) assert.match(gen, new RegExp(`func ${name}\\(`), name);
  // It reads the tables instead of carrying its own copy of them.
  for (const table of ['data.air.odds', 'data.air.kinds', 'data.air.words', 'data.outerNames', 'data.roomByType', 'data.roomByStyle', 'data.roomReach']) assert.ok(gen.includes(table), table);
  assert.doesNotMatch(gen, /\[35, 30, 25, 10, 0\]/, 'the odds are not copied into the port');
  // The scene says the weather is generated, shows no platform it does not have, and runs nothing from a room.
  assert.match(scene, /this edition has no platforms/); assert.match(scene, /runs nothing here/); assert.match(scene, /Furniture from the loaded layout/);
  assert.doesNotMatch(scene, /HTTPRequest|OS\.execute|OS\.shell_open|FileAccess\.open\([^)]*WRITE/, 'the city scene fetches, runs and writes nothing');
  for (const line of ['CITY AIR OK', 'CITY STATIONS OK', 'CITY ROOMS OK', 'CITY FURNITURE OK', 'CITY INSIDE OK']) { assert.ok(smoke.includes(line), line); assert.ok(read('editions/godot-3d/smoke-linux.sh').includes(line), 'the Linux smoke requires ' + line); }
});

test('Godot imports the same room edits the Electron floor and route checks accept', () => {
  const { id, cases } = JSON.parse(read('test/fixtures/city/furniture.json'));
  const { seed, edits } = fixture.layouts.layout;
  assert.deepEqual(cases[0].edit, edits.rooms[id]);
  const plain = city.interior(city.buildingById(seed, edits, id));
  const seen = new Set();
  for (const example of cases) {
    const edit = city.validRoomEdit(example.edit);
    const room = city.furnish(plain, edit);
    const validate = () => {
      for (const p of room.parts) if (p.own) city.checkPiece(room, p, room.parts.filter(other => p !== other));
      city.checkFurnished(plain, room);
    };
    if (example.refusal) {
      assert.throws(validate, { message: example.refusal }, example.name);
    } else {
      validate();
      assert.equal(city.roomDigest(room), example.digest, example.name);
      for (const p of edit.added) seen.add(p.part);
    }
  }
  assert.deepEqual(seen, new Set(city.ROOM_PARTS));
});
