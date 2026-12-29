// Rooms an owner furnishes, and one building as a file (M14). Furniture is part of the checked city
// document: pieces of the kit stood in a room and generated pieces taken out. Two things hold
// whatever is asked: doors and agents' seats stay, and a furnished room can still be used (the way
// in, every door, the terminal and every seat are reached on foot). A building template is a file
// from outside, read like one.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { parseHTML } from 'linkedom';
import * as city from '../src/core/city/index.mjs';
import { cityBuild } from '../src/ui/city/build.mjs';
import { cityView } from '../src/ui/city/view.mjs';

const require = createRequire(import.meta.url);
const { CityStore } = require('../src/core/city-store.js');
const { DatabaseSync } = require('node:sqlite');
const { removeLater } = require('./tempdir.js');
const SEED = city.DEFAULT_SEED, OFFICE = 'central.user-settings';
function open(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-cityrooms-')); removeLater(dir);
  const db = new DatabaseSync(path.join(dir, 'housing.db'));
  t.after(() => db.close());
  return new CityStore({ db });
}
const roomIn = (s, id = OFFICE) => city.roomOf(s.seed, s.edits, city.buildingById(s.seed, s.edits, id));
const plain = (id = OFFICE) => city.roomOf(SEED, null, city.buildingById(SEED, null, id));
const refs = (room) => city.roomPieces(room).map((p) => p.ref);

test('the saved city knows furnished rooms, checks every field of them, and a city saved before them reads as one with none', () => {
  assert.deepEqual(city.validEdits({ buildings: [], overrides: {}, removed: [] }).rooms, {});
  const base = city.emptyEdits(), ok = { [OFFICE]: { added: [{ id: 'f_0000000a', part: 'sofa', x: 4, z: 15, rot: 1 }], removed: ['desk@6,6'] } };
  assert.deepEqual(city.validEdits({ ...base, rooms: ok }).rooms, ok);
  assert.deepEqual(city.validEdits({ ...base, rooms: { [OFFICE]: { added: [{ id: 'f_0000000a', part: 'sofa', x: 4.5, z: 15 }] } } }).rooms[OFFICE], { added: [{ id: 'f_0000000a', part: 'sofa', x: 4.5, z: 15, rot: 0 }], removed: [] });
  const bad = (room, why) => assert.throws(() => city.validEdits({ ...base, rooms: { [OFFICE]: room } }), why);
  bad({ added: [{ id: 'f_0000000a', part: 'bench', x: 4, z: 15 }] }, /cannot|not a part that can be stood in a room/);
  bad({ added: [{ id: 'f_0000000a', part: 'wall_monitor', x: 4, z: 15 }] }, /stood in a room/);
  bad({ added: [{ id: 'f_0000000a', part: 'sofa', x: 4.3, z: 15 }] }, /half-metre grid/);
  bad({ added: [{ id: 'f_0000000a', part: 'sofa', x: 0, z: 15 }] }, /half-metre grid/);
  bad({ added: [{ id: 'f_0000000a', part: 'sofa', x: 1e9, z: 15 }] }, /half-metre grid/);
  bad({ added: [{ id: 'f_0000000a', part: 'sofa', x: '4', z: 15 }] }, /half-metre grid/);
  bad({ added: [{ id: 'f_0000000a', part: 'sofa', x: 4, z: 15, rot: 7 }] }, /faces/);
  bad({ added: [{ id: '../x', part: 'sofa', x: 4, z: 15 }] }, /not a piece of furniture/);
  bad({ added: [{ id: 'f_0000000a', part: 'sofa', x: 4, z: 15, run: 'x' }] }, /unknown field "run"/);
  bad({ added: [{ id: 'f_0000000a', part: 'sofa', x: 4, z: 15 }, { id: 'f_0000000a', part: 'desk', x: 8, z: 15 }] }, /share an id/);
  bad({ added: Array.from({ length: city.LIMITS.furniture + 1 }, (_, i) => ({ id: 'f_' + String(i).padStart(8, '0'), part: 'plant_pot', x: 1, z: 1 })) }, /at most 40/);
  bad({ removed: ['desk'] }, /not a piece of this room/);
  bad({ removed: ['desk@../6,6'] }, /not a piece of this room/);
  bad({ removed: Array.from({ length: city.LIMITS.cleared + 1 }, (_, i) => `desk@${i % 20},${i % 7}`) }, /Too many pieces/);
  bad({ added: [], removed: [] }, /must change something/);
  bad({ script: 'x' }, /unknown field "script"/);
  assert.throws(() => city.validEdits({ ...base, rooms: { '../x': { removed: ['desk@6,6'] } } }), /./);
  assert.throws(() => city.validEdits({ ...base, rooms: [] }), /Too many furnished rooms/);
  assert.throws(() => city.validEdits({ ...base, rooms: Object.fromEntries(Array.from({ length: city.LIMITS.rooms + 1 }, (_, i) => ['g_1_1_' + i, { removed: ['desk@6,6'] }])) }), /./);
  // What can be stood in a room: furniture and the two floor-standing machines, nothing from the street.
  for (const id of city.ROOM_PARTS) { const k = city.KIT.find((p) => p.id === id); assert.ok(k.category === 'furniture' || ['server_rack', 'console_desk'].includes(id), id); }
  assert.ok(city.ROOM_PARTS.includes('sofa') && !city.ROOM_PARTS.includes('bench') && !city.ROOM_PARTS.includes('terminal') && !city.ROOM_PARTS.includes('door_frame'));
});

test('furnishing is laid over the generated room: pieces go and come, doors and seats stay, and the doors never move', () => {
  const b = city.buildingById(SEED, null, OFFICE), room = plain(), edits = (rooms) => ({ ...city.emptyEdits(), rooms: { [OFFICE]: rooms } });
  assert.equal(room.kind, 'office'); assert.ok(room.seats.length >= 8);
  assert.equal(city.furnish(room, undefined), room, 'no changes: the very same room');
  // A desk taken out takes the terminal on it along; the chair is a seat and stays.
  const less = city.roomOf(SEED, edits({ added: [], removed: ['desk@6,6'] }), b);
  assert.ok(refs(room).includes('desk@6,6') && refs(room).includes('terminal@6,5.95'));
  assert.ok(!refs(less).includes('desk@6,6') && !refs(less).includes('terminal@6,5.95') && refs(less).includes('office_chair@6,6.75'));
  assert.equal(less.parts.length, room.parts.length - 2);
  // A door or a seat named in the list is simply still there: the saved city cannot take one out.
  const stubborn = city.roomOf(SEED, edits({ added: [], removed: ['door_frame@9,17.8', 'office_chair@6,6.75', 'nothing@1,1'] }), b);
  assert.deepEqual(refs(stubborn), refs(room));
  // Added pieces come last, carry their id, and stand on the floor.
  const more = city.roomOf(SEED, edits({ added: [{ id: 'f_0000000a', part: 'sofa', x: 4, z: 15, rot: 1 }], removed: [] }), b);
  assert.deepEqual(more.parts.at(-1), { part: 'sofa', x: 4, z: 15, rot: 1, y: 0, own: 'f_0000000a' });
  assert.deepEqual(more.points, room.points, 'the doors and the terminal are where they were');
  assert.deepEqual(more.seats, room.seats); assert.deepEqual(more.spawn, room.spawn);
  assert.deepEqual(city.roomOf(SEED, edits({ added: [{ id: 'f_0000000a', part: 'sofa', x: 4, z: 15, rot: 1 }], removed: [] }), b), more, 'pure');
  // The list an owner acts on: one ref per piece, the fixed ones marked.
  const pieces = city.roomPieces(more);
  assert.equal(new Set(pieces.map((p) => p.ref)).size, pieces.length);
  assert.deepEqual(pieces.at(-1), { ref: 'f_0000000a', part: 'sofa', name: 'Sofa', x: 4, z: 15, rot: 1, own: true, raised: false, fixed: null });
  assert.equal(pieces.filter((p) => p.fixed === 'seat').length, room.seats.length, 'one fixed piece per seat');
  assert.ok(pieces.filter((p) => p.fixed === 'door').length >= 1);
  assert.ok(pieces.find((p) => p.ref === 'terminal@6,5.95').raised);
  // The walker cannot walk through the new piece.
  assert.equal(city.roomSolid(room, 4, 15), false); assert.equal(city.roomSolid(more, 4, 15), true);
});

test('every generated room can be used as it is, so the check only ever refuses what an owner did', () => {
  let rooms = 0;
  const check = (b) => { const r = city.roomOf(SEED, null, b); if (!r) return; rooms++; const reach = city.roomReach(r); assert.ok(reach.entry && reach.points.size === r.points.length && reach.seats.size === r.seats.length, `${b.id} (${r.kind}): ${[...reach.points]} of ${r.points.map((p) => p.id)}, ${reach.seats.size} of ${r.seats.length} seats`); assert.doesNotThrow(() => city.checkFurnished(r, r)); };
  for (const b of city.directory(SEED, null)) check(b);
  for (let cx = -3; cx < 7; cx++) for (let cz = -5; cz < 3; cz++) for (const b of city.blockOf(SEED, cx, cz, null).buildings) check(b);
  assert.ok(rooms > 200, rooms + ' rooms');
});

test('the store furnishes a room one checked change at a time, with undo, and refuses what would not fit or would block', (t) => {
  const store = open(t);
  let s = store.furnish(OFFICE, { part: 'sofa', x: 4, z: 15, rot: 0 });
  const sofa = s.edits.rooms[OFFICE].added[0];
  assert.match(sofa.id, /^f_[a-f0-9]{8}$/); assert.deepEqual({ ...sofa, id: 0 }, { id: 0, part: 'sofa', x: 4, z: 15, rot: 0 });
  assert.equal(s.revision, 1); assert.equal(s.canUndo, true);
  assert.deepEqual(roomIn(s).parts.at(-1), { part: 'sofa', x: 4, z: 15, rot: 0, y: 0, own: sofa.id });
  // Moved and turned in place.
  s = store.refurnish(OFFICE, sofa.id, { x: 3.5, z: 14.5, rot: 3 });
  assert.deepEqual(s.edits.rooms[OFFICE].added, [{ id: sofa.id, part: 'sofa', x: 3.5, z: 14.5, rot: 3 }]);
  s = store.refurnish(OFFICE, sofa.id, { rot: 2 });
  assert.deepEqual(s.edits.rooms[OFFICE].added[0], { id: sofa.id, part: 'sofa', x: 3.5, z: 14.5, rot: 2 });
  // A generated piece moved: it is taken out and one of its kind stands where the owner said.
  s = store.refurnish(OFFICE, 'filing_cabinet@17.5,2', { x: 1, z: 8, rot: 3 });
  assert.deepEqual(s.edits.rooms[OFFICE].removed, ['filing_cabinet@17.5,2']);
  assert.deepEqual({ ...s.edits.rooms[OFFICE].added[1], id: 0 }, { id: 0, part: 'filing_cabinet', x: 1, z: 8, rot: 3 });
  assert.ok(!refs(roomIn(s)).includes('filing_cabinet@17.5,2'));
  // Taken out: a generated desk (its terminal goes too), then the owner's own sofa.
  s = store.unfurnish(OFFICE, 'desk@6,6');
  assert.ok(!refs(roomIn(s)).includes('terminal@6,5.95'));
  s = store.unfurnish(OFFICE, sofa.id);
  assert.equal(s.edits.rooms[OFFICE].added.length, 1);
  // Refused, each in words, and nothing changes.
  const before = JSON.stringify(store.state().edits), no = (fn, why) => { assert.throws(fn, why); assert.equal(JSON.stringify(store.state().edits), before); };
  no(() => store.furnish(OFFICE, { part: 'sofa', x: 9, z: 15.5 }), /stand in the doorway/);
  no(() => store.furnish(OFFICE, { part: 'bookshelf', x: 9, z: 17 }), /block the way to “Back to the street”/);
  no(() => store.furnish(OFFICE, { part: 'plant_pot', x: 11.5, z: 17 }), /block the way to “Lift to the roof”/);
  no(() => store.furnish(OFFICE, { part: 'sofa', x: 0.5, z: 0.5 }), /stand in a wall/);
  no(() => store.furnish(OFFICE, { part: 'plant_pot', x: 1, z: 8 }), /Filing cabinet already stands there/);
  no(() => store.furnish(OFFICE, { part: 'bench', x: 4, z: 15 }), /stood in a room/);
  no(() => store.furnish(OFFICE, { part: 'sofa', x: 4.25, z: 15 }), /half-metre grid/);
  no(() => store.furnish(OFFICE, { part: 'sofa', x: 4, z: 15, id: 'f_deadbeef', own: true }), /unknown field "own"/);
  no(() => store.unfurnish(OFFICE, 'office_chair@6,6.75'), /An agent's seat is here/);
  no(() => store.unfurnish(OFFICE, 'door_frame@9,17.8'), /A door stays/);
  no(() => store.unfurnish(OFFICE, 'desk@1,1'), /No such piece in this room/);
  no(() => store.unfurnish(OFFICE, 'f_00000000'), /No such piece in this room/);
  no(() => store.unfurnish(OFFICE, '../../x'), /not a piece of this room/);
  no(() => store.refurnish(OFFICE, 'terminal@12,5.95', { x: 4, z: 15 }), /taken out, but not moved/);
  no(() => store.refurnish(OFFICE, 'office_chair@12,6.75', { x: 4, z: 15 }), /An agent's seat is here/);
  no(() => store.refurnish(OFFICE, sofa.id, { x: 4, z: 15 }), /No such piece/);
  no(() => store.refurnish(OFFICE, 'desk@12,6', null), /Say where the piece goes/);
  no(() => store.furnish('central.city-map', { part: 'sofa', x: 3, z: 3 }), /no inside to furnish/);
  no(() => store.furnish('g_999_999_9', { part: 'sofa', x: 3, z: 3 }), /No such building/);
  no(() => store.furnish('../x', { part: 'sofa', x: 3, z: 3 }), /./);
  // A room walled off from its seats is refused: a row of shelves across the whole room.
  const wall = open(t);
  let across = null;
  for (let x = 1; x <= 17 && !across; x += 2) { try { wall.furnish(OFFICE, { part: 'bookshelf', x, z: 14.5, rot: 0 }); } catch (e) { across = e.message; } }
  assert.match(across, /block the way to (a seat|“)/, 'the piece that would close the row is refused');
  // Undo walks back one change at a time; giving the room back clears all of it in one.
  const two = store.state().edits.rooms[OFFICE];
  assert.equal(store.undo().edits.rooms[OFFICE].added.length, 2, 'the sofa is back');
  store.undo(); // the desk is back
  s = store.clearRoom(OFFICE);
  assert.equal(s.edits.rooms[OFFICE], undefined); assert.deepEqual(refs(roomIn(s)), refs(plain()));
  assert.ok(store.undo().edits.rooms[OFFICE]);
  assert.ok(two.added.length === 1 && two.removed.length === 2);
  // The log says what was done, never more than the op and the piece.
  assert.ok(store.log(50).some((l) => l.op === 'furnish' && l.target === OFFICE && l.detail.part === 'sofa'));
  // At most forty pieces of the owner's in one room.
  const full = open(t);
  let placed = 0, said = null;
  for (let z = 1; z <= 17 && !said; z += 0.5) for (let x = 1; x <= 17 && !said; x += 0.5) { try { full.furnish(OFFICE, { part: 'plant_pot', x, z }); placed++; } catch (e) { if (/at most 40/.test(e.message)) said = e.message; } }
  assert.equal(placed, city.LIMITS.furniture); assert.match(said, /at most 40 pieces/);
});

test('furniture follows its building: gone with a removed building, checked when the room changes, dropped when the seed grows another city', (t) => {
  const store = open(t);
  // A placed building, furnished, then removed: its room goes with it.
  let s = store.place({ name: 'Den', type: 'vacant', style: 'house', floors: 2, x: 3 * 64 + 20, z: -4 * 64 + 20, w: 12, d: 12 });
  const den = s.edits.buildings[0].id;
  s = store.alter(den, { room: 'home' });
  s = store.furnish(den, { part: 'sofa', x: 5, z: 6 });
  assert.ok(s.edits.rooms[den]);
  s = store.remove(den);
  assert.equal(s.edits.rooms[den], undefined);
  // Restoring a named building to its original form gives its room back too.
  store.furnish(OFFICE, { part: 'sofa', x: 4, z: 15 });
  assert.equal(store.restore(OFFICE).edits.rooms[OFFICE], undefined);
  // Another kind of room has other furniture: the owner's pieces must still fit, or the change is refused.
  s = store.furnish(OFFICE, { part: 'plant_pot', x: 4.5, z: 8 }); // free floor in an office; a vault or a server hall stands something there
  const kinds = city.ROOM_KINDS.filter((k) => k !== 'office');
  let refused = 0, kept = 0;
  for (const kind of kinds) {
    const before = JSON.stringify(store.state().edits);
    try { store.alter(OFFICE, { room: kind }); kept++; store.undo(); }
    catch (e) { refused++; assert.match(e.message, /This building's room has furniture of yours in it/); assert.equal(JSON.stringify(store.state().edits), before); }
  }
  assert.ok(refused >= 1 && kept >= 1, `${refused} refused, ${kept} kept of ${kinds.length}`);
  // A rename has nothing to do with the room and goes through.
  assert.equal(store.alter(OFFICE, { name: 'Settings' }).edits.overrides[OFFICE].name, 'Settings');
  // A generated building's room: growing the city from another seed makes another building under that id.
  let g = null;
  for (let cx = 8; cx < 14 && !g; cx++) for (let cz = -4; cz < 5 && !g; cz++) g = city.blockOf(SEED, cx, cz, null).buildings.find((b) => b.id.startsWith('g_') && city.roomOf(SEED, null, b)) ?? null;
  assert.ok(g, 'a generated building with a room');
  s = store.furnish(g.id, { part: 'sofa', x: roomIn(store.state(), g.id).w - 2, z: 3 });
  assert.ok(s.edits.rooms[g.id]);
  s = store.setSeed('another-seed');
  for (const id of Object.keys(s.edits.rooms)) assert.doesNotThrow(() => store.roomHolds(s.seed, s.edits, id), 'what is kept still holds');
});

test('a layout file that furnishes a room it should not is read, and that room is left as generated', (t) => {
  const store = open(t);
  store.furnish(OFFICE, { part: 'sofa', x: 4, z: 15 });
  const good = store.export('Mine');
  assert.match(good, /"rooms"/);
  assert.equal(JSON.parse(open(t).export()).edits.rooms, undefined, 'a city that furnished nothing exports no rooms, so an earlier version reads the file');
  // The same file loads as it is.
  const other = open(t), loaded = other.import(good);
  assert.equal(loaded.roomsDropped, undefined); assert.equal(loaded.edits.rooms[OFFICE].added[0].part, 'sofa');
  // Edited by hand: a shelf in the doorway, furniture in a kiosk, a room of a building that is not there.
  const hostile = JSON.parse(good);
  hostile.edits.rooms = { ...hostile.edits.rooms, 'central.city-hall': { added: [{ id: 'f_0000000a', part: 'bookshelf', x: 12, z: 19, rot: 0 }] }, 'central.city-map': { added: [{ id: 'f_0000000b', part: 'sofa', x: 3, z: 3 }] },
    'g_900_900_1': { removed: ['desk@6,6'] }, 'central.relay-tower': { added: [{ id: 'f_0000000c', part: 'plant_pot', x: 23.5, z: 23.5 }] } };
  const third = open(t), out = third.import(JSON.stringify(hostile));
  assert.equal(out.roomsDropped, 4, 'a shelf in a doorway, a kiosk, a building that is not there, a pot in a wall');
  assert.deepEqual(Object.keys(out.edits.rooms), [OFFICE], 'the one room that holds is kept');
  for (const id of Object.keys(out.edits.rooms)) assert.doesNotThrow(() => third.roomHolds(out.seed, out.edits, id));
  assert.ok(third.log(5).some((l) => l.op === 'import' && l.detail.roomsDropped === out.roomsDropped));
});

test('a furnished building cannot be moved to where its furniture would block a door the new place adds', (t) => {
  const store = open(t);
  // One floor, on a block without a station: its room has the way out and nothing else.
  let s = store.place({ name: 'Shed', type: 'vacant', style: 'brutalist', floors: 1, x: 216, z: -232, w: 20, d: 20 });
  const id = s.edits.buildings.at(-1).id;
  assert.deepEqual(roomIn(s, id).points.map((p) => p.id), ['exit']);
  s = store.furnish(id, { part: 'bookshelf', x: 5.5, z: 17 });
  // Over Central station the same building gets stairs down, right where the bookshelf stands.
  const before = JSON.stringify(store.state().edits);
  assert.throws(() => store.move(id, { x: 26, z: 42 }), /block the way to “Stairs down to the service level”.*furniture of yours.*leave the building where it is/s);
  assert.equal(JSON.stringify(store.state().edits), before, 'nothing moved and nothing was lost');
  // Turned on the spot, or moved within a block like its own, it goes; and with the room given back it goes anywhere.
  s = store.move(id, { rot: 1 });
  assert.equal(s.edits.buildings.at(-1).rot, 1);
  store.clearRoom(id);
  s = store.move(id, { x: 26, z: 42 });
  assert.deepEqual(roomIn(s, id).points.map((p) => p.id).sort(), ['down', 'exit']);
  assert.doesNotThrow(() => store.roomHolds(s.seed, s.edits, id));
});

test('a template keeps the room its building shows, even where that room came from the app left behind', (t) => {
  const store = open(t);
  // A vacant unit is an empty room until an app is assigned to it; then it is an office.
  let s = store.place({ name: 'Unit', type: 'vacant', style: 'brutalist', floors: 2, x: 3 * 64 + 10, z: -4 * 64 + 24, w: 20, d: 20 });
  const id = s.edits.buildings.at(-1).id;
  assert.equal(roomIn(s, id).kind, 'empty');
  s = store.alter(id, { app: { panel: 'hq' } });
  const office = roomIn(s, id);
  assert.equal(office.kind, 'office'); assert.ok(office.parts.length > 20);
  store.furnish(id, { part: 'sofa', x: 4, z: 15, rot: 1 });
  const text = store.exportBuilding(id), file = JSON.parse(text);
  assert.equal(file.building.room, 'office', 'the file names the room, since the app that gave it stays behind');
  assert.doesNotMatch(text, /"app"|hq/);
  s = store.placeTemplate(text, { x: 3 * 64 + 46, z: -4 * 64 + 34 });
  const copy = s.edits.buildings.at(-1), there = roomIn(s, copy.id), here = roomIn(s, id);
  assert.equal(copy.app, undefined); assert.equal(copy.room, 'office');
  assert.equal(there.kind, 'office');
  assert.deepEqual(there.parts.map((p) => ({ ...p, own: !!p.own, id: p.own ? 0 : p.id })), here.parts.map((p) => ({ ...p, own: !!p.own, id: p.own ? 0 : p.id })), 'the same room, piece for piece');
  // A building whose type gives its room needs no such line: its file is as before.
  assert.equal(JSON.parse(store.exportBuilding(OFFICE)).building.room, undefined);
  // An owner's own choice of room is kept as it was.
  s = store.alter(id, { room: 'lobby' });
  assert.equal(JSON.parse(store.exportBuilding(id)).building.room, 'lobby');
});

test('one building is saved as a template file and placed from it, with its room; the file carries no id, place or app', (t) => {
  const store = open(t);
  store.furnish(OFFICE, { part: 'sofa', x: 4, z: 15, rot: 1 });
  store.unfurnish(OFFICE, 'desk@6,6');
  store.alter(OFFICE, { app: { panel: 'hq' }, name: 'Front Office' });
  const text = store.exportBuilding(OFFICE), file = JSON.parse(text);
  assert.deepEqual(Object.keys(file), ['format', 'building', 'room']); assert.equal(file.format, 'liminal-city-building/1');
  assert.deepEqual(file.building, { name: 'Front Office', type: 'user_settings', style: 'brutalist', tint: 0, floors: 4, w: 20, d: 20, roomKey: city.roomKeyOf({ id: OFFICE }) });
  assert.match(file.building.roomKey, /^[a-f0-9]{8}$/);
  assert.doesNotMatch(text, /central\.|"x":\s*\d{3}|"app"|hq|u_[a-f0-9]{8}/, 'nothing of this world but the building and its furniture');
  assert.deepEqual(file.room.removed, ['desk@6,6']);
  // A building nobody furnished is a template without a room.
  assert.deepEqual(Object.keys(JSON.parse(store.exportBuilding('central.city-hall'))), ['format', 'building']);
  assert.throws(() => store.exportBuilding('g_900_900_1'), /No such building/);
  // Placed around a spot on free ground: a new id, the same look, the same room, fresh furniture ids.
  const spot = { x: 3 * 64 + 34, z: -4 * 64 + 34 }, s = store.placeTemplate(text, spot), placed = s.edits.buildings.at(-1);
  assert.match(placed.id, /^u_/);
  assert.deepEqual({ ...placed, id: 0 }, { id: 0, name: 'Front Office', type: 'user_settings', style: 'brutalist', tint: 0, floors: 4, x: spot.x - 10, z: spot.z - 10, w: 20, d: 20, rot: 0, roomKey: file.building.roomKey });
  const copy = s.edits.rooms[placed.id], orig = s.edits.rooms[OFFICE];
  assert.deepEqual(copy.removed, orig.removed); assert.deepEqual(copy.added.map((f) => ({ ...f, id: 0 })), orig.added.map((f) => ({ ...f, id: 0 })));
  assert.notEqual(copy.added[0].id, orig.added[0].id);
  // The room is the template's room piece for piece, down to the second plant a room has or has not.
  assert.deepEqual(refs(roomIn(s, placed.id)).filter((r) => !r.startsWith('f_')), refs(roomIn(s)).filter((r) => !r.startsWith('f_')));
  assert.deepEqual(roomIn(s, placed.id).parts.map((p) => ({ ...p, own: !!p.own })), roomIn(s).parts.map((p) => ({ ...p, own: !!p.own })));
  // A template saved from the copy is the same template: the key travels on.
  assert.deepEqual(JSON.parse(store.exportBuilding(placed.id)).building, file.building);
  assert.equal(store.undo().edits.buildings.length, 0, 'one undo takes the building and its room away together');
  // Refused, in words, with nothing placed.
  const before = JSON.stringify(store.state().edits), no = (fn, why) => { assert.throws(fn, why); assert.equal(JSON.stringify(store.state().edits), before); };
  const swap = (change) => { const v = JSON.parse(text); change(v); return JSON.stringify(v); };
  no(() => store.placeTemplate('{"format":', spot), /not valid JSON/);
  no(() => store.placeTemplate(swap((v) => { v.format = 'liminal-city/1'; }), spot), /not a liminal-city-building\/1 file/);
  no(() => store.placeTemplate(swap((v) => { v.run = 'x'; }), spot), /unknown field "run"/);
  no(() => store.placeTemplate(swap((v) => { v.building.id = 'central.city-hall'; }), spot), /unknown field "id"/);
  no(() => store.placeTemplate(swap((v) => { v.building.x = 5; }), spot), /unknown field "x"/);
  no(() => store.placeTemplate(swap((v) => { v.building.app = { panel: 'settings' }; }), spot), /unknown field "app"/);
  no(() => store.placeTemplate(swap((v) => { v.building.w = 900; }), spot), /4 to 52 metres/);
  no(() => store.placeTemplate(swap((v) => { v.building.style = 'castle'; }), spot), /Unknown building style/);
  no(() => store.placeTemplate(swap((v) => { v.building.roomKey = '../../key'; }), spot), /not a room key/);
  no(() => store.placeTemplate(swap((v) => { v.building.name = 'A\u202eB'; }), spot), /./);
  no(() => store.placeTemplate(swap((v) => { v.building.w = 8; v.building.d = 8; }), spot), /does not fit its room here.*Nothing was placed/);
  no(() => store.placeTemplate(swap((v) => { v.room.added[0].part = 'bench'; }), spot), /stood in a room/);
  no(() => store.placeTemplate(text, { x: 2, z: 2 }), /clear of the roads/);
  no(() => store.placeTemplate(text, { x: 20, z: -40 }), /already stands there|clear of the roads/);
  no(() => store.placeTemplate(text, null), /Say where/);
  no(() => store.placeTemplate(text, { x: 'a', z: 1 }), /outside the city/);
  no(() => store.placeTemplate(' '.repeat(city.LIMITS.templateBytes + 1), spot), /at most 64 KB/);
  no(() => store.placeTemplate(42, spot), /at most 64 KB/);
});

test('a damaged or hostile template is refused with a short plain message, whatever is done to it', (t) => {
  const store = open(t);
  store.furnish(OFFICE, { part: 'sofa', x: 4, z: 15, rot: 1 });
  const text = store.exportBuilding(OFFICE), spot = { x: 3 * 64 + 34, z: -4 * 64 + 34 };
  let seed = 7;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  const junk = ['\u0000', '\u202e', '"', '{', '}', '[', ']', ':', ',', '9'.repeat(40), '-1', 'null', 'true', '../', '__proto__', 'constructor', '\\u0007'];
  let refused = 0, placed = 0;
  for (let i = 0; i < 1500; i++) {
    let s = text;
    for (let k = 1 + rnd(3); k > 0; k--) { const at = rnd(s.length), j = junk[rnd(junk.length)]; s = rnd(3) === 0 ? s.slice(0, at) + s.slice(at + 1 + rnd(8)) : s.slice(0, at) + j + s.slice(at + rnd(2)); }
    try { const out = store.placeTemplate(s, spot); placed++; const b = out.edits.buildings.at(-1); city.validBuilding(b); if (out.edits.rooms[b.id]) store.roomHolds(out.seed, out.edits, b.id); store.undo(); }
    catch (e) { refused++; assert.ok(e instanceof Error && typeof e.message === 'string' && e.message.length < 400, 'a refusal in words: ' + String(e?.message).slice(0, 80)); assert.doesNotMatch(e.message, /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/, 'no control or direction character is quoted back'); assert.doesNotMatch(e.message, /Cannot read|undefined|is not a function|is not iterable/, 'a refusal, not a program error: ' + e.message); }
  }
  assert.ok(refused > 1000 && refused + placed === 1500, `${refused} refused, ${placed} still valid`);
  assert.equal(store.state().edits.buildings.length, 0);
  // A prototype key in the file changes no object's prototype.
  assert.throws(() => store.placeTemplate('{"format":"liminal-city-building/1","building":{"__proto__":{"polluted":1},"name":"A","type":"vacant","style":"house","floors":1,"w":8,"d":8}}', spot), /./);
  assert.equal({}.polluted, undefined);
});

// ---- City Hall's tools ---------------------------------------------------------------------------
function tools(extra = {}) {
  const { document } = parseHTML('<!doctype html><html><body></body></html>');
  const node = (tag, text, attrs = {}) => { const n = document.createElement(tag); if (text != null) n.textContent = text; for (const [k, v] of Object.entries(attrs ?? {})) if (v != null) n.setAttribute(k, v); return n; };
  let last = null;
  const button = (label, run) => { const b = node('button', label); b.addEventListener('click', () => { last = run(); }); return b; };
  const calls = [], said = [], refreshed = [];
  const edits = { ...city.emptyEdits(), ...(extra.edits ?? {}) }, state = { format: city.FORMAT, seed: SEED, edits, revision: 3 };
  const here = { x: 20, z: -40, ahead: { x: 20, z: -43 }, cx: 0, cz: -1, districtId: 'central', core: true, pattern: 'quad', street: 'road', named: true, parts: [], ...(extra.here ?? {}) };
  const box = (...kids) => { const d = node('section'); d.append(...kids); return d; };
  const el = cityBuild({ call: async (name, ...args) => { calls.push([name, ...args]); if (extra.fail) throw Error(extra.fail); return 'answer' in extra ? extra.answer : {}; }, act: async (f) => { try { await f(); } catch (e) { said.push('ERR ' + e.message); } }, say: (m) => said.push(m), node, button,
    row: (...kids) => { const d = node('div'); d.append(...kids); return d; }, text: (t) => node('p', t), box, city: { here: () => here, active: () => true, refresh: async () => { refreshed.push(1); } } }, { state, all: city.directory(SEED, edits), staff: [], models: [] });
  const click = async (b) => { assert.ok(b, 'a button'); b.click(); await last; await new Promise((r) => setTimeout(r, 0)); };
  const press = (label) => click([...el.querySelectorAll('button')].find((x) => x.textContent === label));
  const pick = (label, value) => { const s = el.querySelector(`select[aria-label="${label}"]`); assert.ok(s, 'a list “' + label + '”'); for (const o of s.querySelectorAll('option')) o.toggleAttribute('selected', o.getAttribute('value') === value); };
  return { el, calls, said, refreshed, press, click, pick };
}

test('City Hall has a "This room" box only inside a room: every free piece a row with its own named buttons, each one checked operation', async () => {
  assert.equal(tools().el.textContent.includes('This room'), false, 'on the street there is no room to furnish');
  const edits = { rooms: { [OFFICE]: { added: [{ id: 'f_0000000a', part: 'sofa', x: 4, z: 15, rot: 1 }], removed: [] } } };
  const room = city.roomOf(SEED, { ...city.emptyEdits(), ...edits }, city.buildingById(SEED, null, OFFICE));
  const inRoom = { room: { id: OFFICE, name: 'User Settings', kind: room.name, w: room.w, d: room.d, x: 9, z: 12, ahead: { x: 9, z: 10.5 }, pieces: city.roomPieces(room) } };
  const ui = tools({ edits, here: inRoom });
  const box = [...ui.el.querySelectorAll('section')].find((s) => s.querySelector('h3')?.textContent === 'This room');
  assert.ok(box); assert.match(box.textContent, /You stand in User Settings: .+, 18 by 18 m/); assert.match(box.textContent, /Doors and agents' seats stay/);
  const rows = [...box.querySelectorAll('.city-room-pieces li')], free = city.roomPieces(room).filter((p) => !p.fixed);
  assert.deepEqual(rows.map((li) => li.dataset.piece), free.map((p) => p.ref));
  assert.ok(!rows.some((li) => /door_frame|office_chair/.test(li.dataset.piece)), 'doors and seats are not offered');
  assert.match(box.textContent, /\(\d+ doors and seats stay and are not listed\)/);
  // Every button in the box has a name of its own for a screen reader.
  const names = [...box.querySelectorAll('button')].map((b) => b.getAttribute('aria-label') ?? b.textContent);
  assert.equal(new Set(names).size, names.length, 'no two buttons read the same');
  // Place: the chosen piece and facing, at the half-metre spot ahead.
  ui.pick('Furniture to place', 'bookshelf'); ui.pick('Facing of the furniture', '3');
  await ui.press('Place it in front of me');
  assert.deepEqual(ui.calls.at(-1), ['cityRoomAdd', OFFICE, { part: 'bookshelf', x: 9, z: 10.5, rot: 3 }]); assert.equal(ui.said.at(-1), 'Furniture placed.'); assert.equal(ui.refreshed.length, 1);
  // The owner's sofa: moved to the spot ahead, turned, taken out.
  const sofa = rows.find((li) => li.dataset.piece === 'f_0000000a'), by = (li, label) => [...li.querySelectorAll('button')].find((b) => b.textContent === label);
  assert.match(sofa.textContent, /Sofa at 4, 15 · placed by you/);
  assert.equal(by(sofa, 'Take it out').getAttribute('aria-label'), 'Take out the Sofa at 4, 15');
  await ui.click(by(sofa, 'Move it in front of me')); assert.deepEqual(ui.calls.at(-1), ['cityRoomMove', OFFICE, 'f_0000000a', { x: 9, z: 10.5 }]);
  await ui.click(by(sofa, 'Turn')); assert.deepEqual(ui.calls.at(-1), ['cityRoomMove', OFFICE, 'f_0000000a', { rot: 2 }]);
  await ui.click(by(sofa, 'Take it out')); assert.deepEqual(ui.calls.at(-1), ['cityRoomRemove', OFFICE, 'f_0000000a']); assert.match(ui.said.at(-1), /Undo brings it back/);
  // A generated cabinet turns where it stands, on the grid; a terminal on a desk can only be taken out.
  const cabinet = rows.find((li) => li.dataset.piece === 'filing_cabinet@17.5,2'), terminal = rows.find((li) => li.dataset.piece === 'terminal@12,5.95');
  await ui.click(by(cabinet, 'Turn')); assert.deepEqual(ui.calls.at(-1), ['cityRoomMove', OFFICE, 'filing_cabinet@17.5,2', { x: 17.5, z: 2, rot: 2 }]);
  assert.deepEqual([...terminal.querySelectorAll('button')].map((b) => b.textContent), ['Take it out']);
  await ui.press('Give the room back as it was generated'); assert.deepEqual(ui.calls.at(-1), ['cityRoomClear', OFFICE]);
  // A refusal from the store is shown as it is worded.
  const refusing = tools({ edits, here: inRoom, fail: 'That would stand in the doorway. The way in stays clear.' });
  await refusing.press('Place it in front of me');
  assert.equal(refusing.said.at(-1), 'ERR That would stand in the doorway. The way in stays clear.'); assert.equal(refusing.refreshed.length, 0);
  // A room nobody furnished has no "give back" button.
  assert.ok(![...tools({ here: inRoom }).el.querySelectorAll('button')].some((b) => /Give the room back/.test(b.textContent)));
});

test('City Hall saves a building as a template file and places one from a file, each one operation', async () => {
  const ui = tools();
  await ui.press('Save as a template file…');
  assert.equal(ui.calls.at(-1)[0], 'cityBuildingExport'); assert.match(ui.calls.at(-1)[1], /^[a-z]+\.[a-z0-9-]+$/); assert.match(ui.said.at(-1), /Template saved: the building and its room, without its place or its app/);
  await ui.press('Place a building from a template file…');
  assert.deepEqual(ui.calls.at(-1), ['cityBuildingImport', { x: 20, z: -40 }]); assert.match(ui.said.at(-1), /Building placed from the template, with its room/);
  // No file chosen: said, and nothing is claimed.
  const none = tools({ answer: null });
  await none.press('Place a building from a template file…');
  assert.equal(none.said.at(-1), 'ERR No file was chosen. Nothing was placed.');
  await none.press('Save as a template file…');
  assert.equal(none.said.at(-1), 'Nothing was saved.');
  // A layout that lost furnished rooms on the way in says how many.
  const lossy = tools({ answer: { roomsDropped: 2 } });
  await lossy.press('Load a layout file…');
  assert.equal(lossy.said.at(-1), 'Layout loaded. 2 furnished rooms did not fit this city and were left as generated.');
});

// ---- in the window --------------------------------------------------------------------------------
function open3d() {
  const { document } = parseHTML('<!doctype html><html><body><section id="city-layer" hidden></section></body></html>');
  const said = [], rooms = [];
  let state = { format: city.FORMAT, seed: SEED, edits: city.emptyEdits(), revision: 1, found: [], canUndo: false, counts: { placed: 0, changed: 0, removed: 0 } };
  const layer = document.getElementById('city-layer');
  // The stand-in renderer counts what the room layer was given, each time a room is built.
  const renderer = () => ({ stats: { instances: 0, width: 1, height: 1 }, draw: () => true, upload: (mesh, data, n, index) => { if (index === 0 && mesh === 0) rooms.push(n); } });
  const view = cityView({ layer, renderer, call: async (name) => (name.startsWith('cityPrefs') ? city.normalizePrefs() : state), say: (m) => said.push(m), hasPanel: () => true, open: () => {}, finder: () => {}, room: () => {} });
  let clock = 0;
  const tick = (n = 1) => { for (let i = 0; i < n; i++) view.frame(clock += 100); };
  const change = async (rooms) => { state = { ...state, edits: { ...city.emptyEdits(), rooms }, revision: state.revision + 1 }; await view.refresh(); tick(2); };
  return { layer, view, said, rooms, tick, change };
}

test('in the window a change to the room leaves the walker in it, the new piece is drawn and is in the way', async () => {
  const ui = open3d(), tower = city.buildingById(SEED, null, OFFICE);
  await ui.view.open(); ui.view.enter(tower); ui.tick(2);
  assert.equal(ui.view.stand(9, 12), true); ui.tick(2);
  // What City Hall is told about where you stand.
  const here = ui.view.here().room;
  assert.equal(here.id, OFFICE); assert.equal(here.name, 'User Settings'); assert.deepEqual([here.w, here.d], [18, 18]);
  assert.deepEqual(here.ahead, { x: 9, z: 10.5 }, 'a step and a half ahead, on the half-metre grid');
  assert.deepEqual(here.pieces.map((p) => p.ref), refs(plain()));
  assert.equal(ui.view.here().room.pieces.some((p) => p.own), false);
  const drawn = ui.rooms.at(-1);
  // A sofa is stood in the room: still inside, standing where the walker stood, and the room is drawn again with it.
  await ui.change({ [OFFICE]: { added: [{ id: 'f_0000000a', part: 'sofa', x: 4, z: 15, rot: 0 }], removed: [] } });
  assert.deepEqual([ui.view.where().space, ui.view.where().inside], ['room', OFFICE]);
  assert.deepEqual([ui.view.where().x, ui.view.where().z], [9, 12]);
  assert.ok(ui.rooms.at(-1) > drawn, `the room was built again with more in it: ${drawn} then ${ui.rooms.at(-1)}`);
  assert.equal(ui.view.here().room.pieces.at(-1).ref, 'f_0000000a');
  assert.equal(ui.view.stand(4, 15), false, 'the sofa is in the way');
  // A piece stood where the walker is: the walker is put by the door, not left inside it.
  await ui.change({ [OFFICE]: { added: [{ id: 'f_0000000b', part: 'sofa', x: 9, z: 12, rot: 0 }], removed: [] } });
  const at = ui.view.where(), room = plain();
  assert.deepEqual([at.space, at.x, at.z], ['room', room.spawn.x, room.spawn.z]);
  // On the street a change to the city leaves the walker on the street, as before.
  ui.view.leave(); ui.tick(2);
  await ui.change({});
  assert.equal(ui.view.where().space, null); assert.equal(ui.view.here().room, null);
});

test('an agent walking to its seat goes round furniture the owner stood in the room', () => {
  const b = city.buildingById(SEED, null, OFFICE), room = plain(), seat = room.seats[0];
  const next = { space: 'room', buildingId: OFFICE, x: seat.x, z: seat.z }, door = city.doorStep(b), prev = { space: 'street', buildingId: OFFICE, x: door[0], z: door[1] };
  const walk = (r) => city.walkBetween(prev, next, { building: () => b, streetSolid: () => false, room: () => r });
  const bare = walk(room).find((l) => l.space === 'room');
  // A shelf across the straight line from the door to that seat.
  const mid = bare.points[Math.floor(bare.points.length / 2)], snap = (v) => Math.round(v * 2) / 2;
  const shelf = { id: 'f_0000000a', part: 'bookshelf', x: snap(mid[0]), z: snap(mid[1]), rot: 0 }, furnished = city.furnish(room, { added: [shelf], removed: [] });
  assert.doesNotThrow(() => city.checkFurnished(room, furnished));
  const round = walk(furnished).find((l) => l.space === 'room');
  for (let m = 0; m <= city.walkLength([round]); m += 0.25) { const at = city.walkAt([round], m); assert.equal(city.hits('bookshelf', shelf.x, shelf.z, 0, at.x, at.z, 0.2), false, `through the shelf at ${at.x}, ${at.z}`); }
  assert.ok(round.metres >= bare.metres, 'the way round is no shorter');
});
