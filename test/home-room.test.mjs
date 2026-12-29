// The owner's room: what a saved room may hold, where things rest, what stops a walk, how a change is
// made, and that both views draw what is there.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../src/core/home/room.mjs';
import { part, CATALOG, MOODS } from '../src/core/home/catalog.mjs';
import { goalOf, titleOf, GOAL_MAX } from '../src/core/home/talk.mjs';
import { letterRects } from '../src/core/home/letters.mjs';
import { drawPlan, drawPiece, readPlan, turnPoint, turnBack, solidsOf, lampsOf, MARK } from '../src/ui/home/plan.mjs';
import * as S from '../src/ui/home/scene.mjs';

const make = (...ops) => ops.reduce((r, op) => R.change(r, op), R.emptyRoom());
const add = (id, x, z, more = {}) => ({ do: 'add', part: id, x, z, ...more });
const FRAME = CATALOG.find((p) => p.picture && p.sits === 'wall').id, SIGN = CATALOG.find((p) => p.text && p.switch).id;

test('a thing is kept inside the walls, a wall thing flat on its wall, and nothing refuses to overlap', () => {
  const room = make(add('desk_night', -5, 99), add('desk_night', 3, 3), add('desk_night', 3, 3), add(FRAME, 2, 3, { rot: 1, y: 9 }));
  const [a, b, c, f] = room.things, w = part(FRAME).size;
  assert.deepEqual([a.x, a.z], [part('desk_night').size[0] / 2, room.size.d - part('desk_night').size[2] / 2]);
  assert.deepEqual([b.x, b.z], [c.x, c.z]);
  assert.equal(f.x, room.size.w - w[2] / 2); assert.equal(f.y, Math.round((room.size.h - w[1]) * 100) / 100);
  for (const size of [{ w: '5', d: 4 }, { w: 5, d: '4' }, { w: NaN, d: 4 }]) assert.throws(() => R.change(room, { do: 'setting', size }), /metres/);
  const small = R.change(room, { do: 'setting', size: { w: 4, d: 4 } });
  for (const t of small.things) { const [x0, z0, x1, z1] = R.footprint(t); assert.ok(x0 > -0.01 && z0 > -0.01 && x1 < 4.01 && z1 < 4.01, t.id); }
});

test('small things rest on what is under them and go along when it is moved and turned', () => {
  let room = make(add('desk_night', 3, 3), add('pc_tower', 3.4, 3), add('pc_tower', 6, 5));
  const top = part('desk_night').tops[0][4];
  assert.equal(R.levels(room).get('t2').y, top); assert.equal(R.levels(room).get('t2').under, 't1'); assert.equal(R.levels(room).get('t3').y, 0);
  room = R.change(room, { do: 'move', id: 't1', x: 2, z: 2, rot: 1 });
  const [desk, pc, floor] = room.things;
  assert.equal(desk.rot, 1); assert.equal(pc.rot, 1); assert.deepEqual([pc.x, pc.z], [2, 2.4]); assert.equal(R.levels(room).get('t2').under, 't1'); assert.deepEqual([floor.x, floor.z], [6, 5]);
  // Taking the desk away leaves the computer on the floor.
  room = R.change(room, { do: 'remove', id: 't1' }); assert.equal(R.levels(room).get('t2').y, 0);
});

test('a walk is stopped by the wall and by big things, not by rugs, small things or what hangs', () => {
  const rug = CATALOG.find((p) => p.sits === 'rug').id, room = make(add(rug, 3, 3), add('desk_night', 5, 5), add(FRAME, 3, 0));
  assert.equal(R.blocked(room, 3, 3), null); assert.equal(R.blocked(room, 5, 5), 't2'); assert.equal(R.blocked(room, 0.1, 3), 'wall'); assert.equal(R.blocked(room, 3, 0.4), null);
});

test('changes are checked and refused in plain words', () => {
  const room = make(add('desk_night', 3, 3), add('lamp_floor', 5, 5), add(SIGN, 3, 0));
  for (const [op, why] of [[null, /no such change/], [{ do: 'toString' }, /no such change/], [{ do: 'add', part: 'throne', x: 1, z: 1 }, /no such thing/], [{ do: 'move', id: 't9', x: 1, z: 1 }, /not in your room/], [{ do: 'move', id: 't1', x: NaN, z: 1 }, /number of metres/],
    [{ do: 'move', id: 't1', x: 1, z: 1, y: 2 }, /height of its own/], [{ do: 'move', id: 't1', rot: 0.5 }, /quarter turns/], [{ do: 'change', id: 't1', on: true }, /has no switch/], [{ do: 'change', id: 't1', c: { $a: 'red' } }, /# and six digits/], [{ do: 'change', id: 't1', c: { $z: '#ffffff' } }, /has no "\$z"/],
    [{ do: 'change', id: 't1', text: 'hello' }, /nowhere to write/], [{ do: 'change', id: 't3', text: 'a\u202eb' }, /plain text/], [{ do: 'change', id: 't3', text: 'x'.repeat(61) }, /at most 60/], [{ do: 'change', id: 't1', pic: 'p1' }, /holds no picture/],
    [{ do: 'finish', wall: { id: 'gold', a: '#ffffff', b: '#ffffff' } }, /listed wall/], [{ do: 'setting', size: { w: 40 } }, /metres wide/], [{ do: 'setting', mood: 'disco' }, /listed light/], [{ do: 'setting', me: { hat: 'crown' } }, /listed hat/], [{ do: 'remove', id: 't1', x: 1 }, /has no "x"/]]) assert.throws(() => R.change(room, op), why, JSON.stringify(op));
  const full = { ...room, things: Array.from({ length: R.LIMITS.things }, (_, i) => ({ id: 't' + (i + 1), part: 'desk_night', x: 3, z: 3, rot: 0 })) };
  assert.throws(() => R.change(full, add('desk_night', 1, 1)), /holds 240 things/);
  assert.throws(() => R.validRoom({ ...room, things: [room.things[0], room.things[0]] }), /same number/);
  assert.throws(() => R.validRoom({ ...room, extra: 1 }), /no "extra"/);
});

test('colours, words and switches are kept only when they differ from the catalogue', () => {
  let room = make(add('lamp_floor', 3, 3, { on: true, c: { $a: part('lamp_floor').colors.$a } }));
  assert.deepEqual(Object.keys(room.things[0]).sort(), ['id', 'part', 'rot', 'x', 'z']);
  room = R.change(room, { do: 'change', id: 't1', on: false, c: { $a: '#112233' } });
  assert.equal(room.things[0].on, false); assert.deepEqual(room.things[0].c, { $a: '#112233' });
  assert.equal(R.isQuiet({ do: 'change', id: 't1', on: true }), true); assert.equal(R.isQuiet({ do: 'change', id: 't1', on: true, text: '' }), false);
  const copy = R.change(room, { do: 'copy', id: 't1' }).things[1]; assert.equal(copy.id, 't2'); assert.deepEqual(copy.c, { $a: '#112233' }); assert.notEqual(copy.x, room.things[0].x);
});

test('the PC\'s settings, pictures and notes are checked', () => {
  assert.deepEqual(R.validDesk(R.DEFAULT_DESK), { ...R.DEFAULT_DESK, icons: {} });
  for (const bad of [{ paper: 'x' }, { accent: 'x' }, { scan: 1 }, { picture: '../a' }, { icons: { chat: [1.5, 0] } }, { icons: { ['__proto__x']: [1, 1] } }, { name: '' }, { look: '4d' }, { light: 'x' }]) assert.throws(() => R.validDesk({ ...R.DEFAULT_DESK, ...bad }), Error, JSON.stringify(bad));
  assert.equal(R.validPicture({ name: ' A  moon ', side: 16, dots: '.'.repeat(256) }).name, 'A moon');
  for (const bad of [{ side: 17 }, { dots: 'z'.repeat(256) }, { dots: '' }, { name: '' }]) assert.throws(() => R.validPicture({ name: 'A', side: 16, dots: '.'.repeat(256), ...bad }));
  assert.equal(R.validNote({ title: 'A', text: 'a\r\nb' }).text, 'a\nb'); assert.throws(() => R.validNote({ title: 'A', text: 'a\u0000' })); assert.throws(() => R.validNote({ title: 'A', text: 'x'.repeat(R.LIMITS.noteText + 1) }));
});

test('a message becomes a goal that fits, quotes the last turns and ends with the owner\'s words', () => {
  const earlier = Array.from({ length: 9 }, (_, i) => ({ message: 'question ' + i, reply: i === 8 ? null : 'answer ' + i + ' ' + 'x'.repeat(700) })), goal = goalOf('  What now?  ', earlier);
  assert.ok(goal.length <= GOAL_MAX && goal.endsWith('The owner now writes:\nWhat now?')); assert.match(goal, /answer 7/); assert.doesNotMatch(goal, /answer 3|question 8/);
  const long = goalOf('y'.repeat(R.LIMITS.message), earlier); assert.ok(long.length <= GOAL_MAX && long.endsWith('y'.repeat(100)));
  assert.equal(titleOf('Hello\nthere'), 'Room chat: Hello there'); assert.ok(titleOf('z'.repeat(300)).length <= 80);
});

test('letters stay on their board', () => {
  for (const text of ['Open late', 'é ñ ?', 'a'.repeat(60), '電気', '✨']) { const r = letterRects(text, 2, 0.5); assert.ok(r.length); for (const [x, y, w, h] of r) assert.ok(x >= -1.001 && x + w <= 1.001 && y >= -0.001 && y + h <= 0.501, text); }
  assert.deepEqual(letterRects('  ', 1, 1), []);
});

test('the 2D view draws the room from each side and finds the thing under a press', () => {
  const room = make(add('desk_night', 2, 2), add('pc_tower', 2, 2), add('lamp_floor', 5, 4), add(SIGN, 3, 0, { y: 1.6, text: 'Hi' }));
  for (let turn = 0; turn < 4; turn++) {
    const [x, z] = turnPoint(room.size, turn, 1.3, 2.2); assert.deepEqual(turnBack(room.size, turn, x, z).map((v) => Math.round(v * 100) / 100), [1.3, 2.2]);
    const plan = drawPlan(room, { scale: 20, turn, owner: { x: 3.5, z: 4.5, rot: 0, pose: 'stand', stride: 0 } }), seen = new Set(plan.ids);
    for (const i of [0, 1, 2]) assert.ok(seen.has(i), `turn ${turn}, thing ${i}`); assert.ok(seen.has(MARK.OWNER));
    const [lx, lz] = turnPoint(room.size, turn, 5, 4), hit = readPlan(room, plan, plan.ox + lx * plan.scale, plan.oy + lz * plan.scale); assert.equal(hit.id, 't3');
    const [fx, fz] = turnPoint(room.size, turn, 6.5, 5.5), floor = readPlan(room, plan, plan.ox + fx * plan.scale, plan.oy + fz * plan.scale); assert.equal(floor.id, null); assert.ok(Math.abs(floor.x - 6.5) < 0.1 && Math.abs(floor.z - 5.5) < 0.1);
  }
});
test('a lamp lights what is near it, and only while it is on', () => {
  const at = (room, x, z) => { const p = drawPlan(room, { scale: 20 }), i = (Math.round(p.oy + z * 20) * p.w + Math.round(p.ox + x * 20)) * 4; return p.rgba[i] + p.rgba[i + 1] + p.rgba[i + 2]; };
  const lit = R.change(make(add('lamp_floor', 2, 3)), { do: 'setting', mood: 'night' }), dark = R.change(lit, { do: 'change', id: 't1', on: false });
  assert.ok(at(lit, 2.6, 3.3) > at(dark, 2.6, 3.3) * 1.3); assert.equal(at(lit, 6.9, 5.9), at(dark, 6.9, 5.9));
  assert.equal(lampsOf(lit).length, 1); assert.equal(lampsOf(dark).length, 0);
});
test('a picture of the owner\'s is drawn in its frame, and every piece has a picture for the catalogue', () => {
  const room = make(add(FRAME, 3, 0, { pic: 'p1' })), pic = { id: 'p1', side: 16, dots: '8'.repeat(256) }, n = (pictures) => solidsOf(room.things[0], 1, { pictures }).length;
  assert.equal(n(new Map([['p1', pic]])) - n(new Map()), 16);
  for (const p of CATALOG) { const d = drawPiece(p.id, { side: 40 }); assert.equal(d.w, 40); assert.ok(d.rgba.some((v) => v > 40), p.id); }
});

test('the 3D view leaves out the walls in the way and points at the thing and the place under a press', () => {
  const room = make(add('desk_night', 2, 2), add('pc_tower', 2, 2), add('lamp_floor', 5, 4), add(FRAME, 3, 0, { y: 1.4 })), cam = S.cameraOf({ ...S.HOME_CAM, yaw: 0.4 }, 1.6, room.size), hidden = S.hiddenWalls(room.size, cam.eye);
  assert.deepEqual([...hidden].sort(), [1, 2]);
  const to = (x, y, z) => { const m = cam.viewProj, w = m[3] * x + m[7] * y + m[11] * z + m[15]; return [(m[0] * x + m[4] * y + m[8] * z + m[12]) / w, (m[1] * x + m[5] * y + m[9] * z + m[13]) / w]; };
  assert.equal(S.pickThing(room, S.rayAt(cam, ...to(5, 1.5, 4)), { hidden }).id, 't3');
  const floor = S.placeAt(room, { sits: 'floor' }, S.rayAt(cam, ...to(4, 0, 5)), { hidden }); assert.ok(Math.abs(floor.x - 4) < 0.01 && Math.abs(floor.z - 5) < 0.01);
  const h = part('desk_night').tops[0][4], top = S.placeAt(room, { sits: 'top' }, S.rayAt(cam, ...to(1.6, h, 2.1)), { hidden }); assert.ok(Math.abs(top.x - 1.6) < 0.01 && Math.abs(top.z - 2.1) < 0.01);
  const wall = S.placeAt(room, part(FRAME), S.rayAt(cam, ...to(4, 1.5, 0)), { hidden }); assert.equal(wall.rot, 0); assert.ok(Math.abs(wall.x - 4) < 0.01);
  for (const fine of [false, true]) { const made = S.buildScene(room, { fine, hidden, chosen: 't1' }); assert.equal(made.lists.length, S.lists(fine).length); for (const l of made.lists) { assert.equal(l.length % 14, 0); assert.ok(l.every(Number.isFinite)); } assert.equal(made.lamps.length > 0, fine); assert.ok(made.lamps.every((l) => l.length === 13)); }
  const n = (o) => S.buildScene(room, o).lists.reduce((a, l) => a + l.length, 0); assert.ok(n({ hidden: new Set([0]) }) < n({ hidden: new Set() }), 'what hangs on a wall goes with it');
});
test('every light is one the 2D and the 3D view know', () => { for (const m of MOODS) { const room = R.change(make(add('desk_night', 2, 2)), { do: 'setting', mood: m.id }); assert.ok(drawPlan(room, { scale: 12 }).rgba.some((v) => v > 60)); } });

test('a small thing that is moved onto a newer one rests on it, and takes along what it carries', () => {
  const top = CATALOG.find((p) => p.sits === 'top' && p.tops.length && p.size[0] >= 0.2).id;
  let r = make(add('desk_night', 3, 3), add(top, 2.6, 3), add(top, 3.4, 3)); const [d, a, b] = r.things.map((t) => t.id), up = (room, id) => R.levels(room).get(id);
  r = R.change(r, { do: 'move', id: a, x: 3.4, z: 3 }); assert.equal(up(r, a).under, b); assert.ok(up(r, a).y > up(r, b).y); assert.equal(up(r, b).under, d);
  const same = R.change(r, { do: 'move', id: a, x: 3.4, z: 3 }); assert.deepEqual(same.things.map((t) => t.id), r.things.map((t) => t.id), 'a move to the same place changes nothing');
  const wall = R.change(r, { do: 'move', id: b, x: 0, z: 3 }), again = R.change(wall, { do: 'move', id: b, x: -2, z: 3 }); assert.deepEqual(again, wall, 'pushed on against the wall it is where it was');
  // What it carries goes along and stays on it.
  r = R.change(r, { do: 'move', id: b, x: 2.6, z: 3 }); assert.equal(up(r, a).under, b); assert.equal(up(r, b).under, d);
});
test('a stray control character in an answer never stops the next message', () => {
  const goal = goalOf('And\u0007 now?', [{ message: 'Colours?', reply: 'hi \u001b[31mred' }]); assert.doesNotMatch(goal, /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/); assert.match(goal, /hi \[31mred/); assert.match(goal, /And now\?$/); assert.equal(titleOf('a\u0000b'), 'Room chat: ab');
});
