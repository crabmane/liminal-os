// The Cinematic look's rules, shapes and instance lists (src/ui/city/cine), as the original makes them.
// Numbers that went through a sine or a root are kept to seven decimals; a long list as its length and
// the start of the SHA-256 of its 32-bit numbers, in which anything under a millionth counts as nothing.
import { createHash } from 'node:crypto';
import * as C from '../../src/core/city/index.mjs';
import { LAYERS } from '../../src/ui/city/cine/bake.mjs';
import { FRONTS, FRONT_IDS, FRONT_TABLE, MATERIALS, MATERIAL_TABLE, windowsOf } from '../../src/ui/city/cine/materials.mjs';
import { MOON, lightAt, sunAt, throughAir } from '../../src/ui/city/cine/light.mjs';
import { lampTable } from '../../src/ui/city/cine/lamps.mjs';
import { beatOf, createDetail, drawsInSoftware, worthTrying } from '../../src/ui/city/cine/detail.mjs';
import { SHAPES, makeShapes } from '../../src/ui/city/cine/meshes.mjs';
import * as B from '../../src/ui/city/cine/build.mjs';
import { lookAt, mat4, multiply, perspective } from '../../src/ui/city/math.mjs';

const short = (v) => JSON.parse(JSON.stringify(v ?? null, (_, x) => (typeof x === 'number' ? Math.round(x * 1e7) / 1e7 + 0 : x)));
const digest = (l) => { const b = Buffer.alloc(l.length * 4); l.forEach((v, i) => b.writeFloatLE(Math.abs(v) < 1e-6 ? 0 : v, i * 4)); return l.length ? l.length + ':' + createHash('sha256').update(b).digest('hex').slice(0, 20) : '-'; };
const made = (out) => out.map(digest).join(' ') + ' lamps ' + digest((out.lights ?? []).flat());
const sky = (fall, clouds, mist, strength) => ({ fall, clouds, mist, strength, wind: 0 });
const view = (eye, at) => short([...multiply(mat4(), perspective(mat4(), 1.1, 1.6, 0.2, 700), lookAt(mat4(), eye, at))]);
// Lamps in a row of rings: more than the table can hold when n is large.
const ring = (n) => Array.from({ length: n }, (_, i) => [((i * 37) % 200) - 100, 3 + (i % 5), ((i * 53) % 260) - 130, 5 + (i % 13), i % 3 ? 9 : 0.4, 0.5, i % 7, 0.2, 0, -1, 0, i % 2, i % 4 ? 0 : 1]);
let shapes = null;
const look = { skin: [0.8, 0.6, 0.5], top: [0.2, 0.3, 0.5], bottom: [0.1, 0.1, 0.2], hair: [0.3, 0.2, 0.1] };
const CALLS = {
  tables: () => ({ layers: LAYERS.map((l) => [l.id, l.metres]), materials: MATERIALS.map((m) => m.id), table: short([...MATERIAL_TABLE()]), fronts: FRONT_IDS, front: short([...FRONT_TABLE()]) }),
  windows: (id, widths) => widths.map((w) => { const { n, w: each } = windowsOf(FRONTS[id], w); return [n, short(each)]; }),
  air: (d, mist) => short(throughAir(d, mist)), sun: (hours) => short(sunAt(hours)), moon: () => short(MOON), light: (hours, s) => short(lightAt(hours, s)),
  lamps: (n, viewProj, eye, focus, half, night) => { const t = lampTable(), count = t.sort(ring(n), [[eye[0], eye[1] - 1, eye[2] - 3, 9, 9, 9, 9, 0.1, 0, -1, 0, 1, 1]], { viewProj: Float32Array.from(viewProj), eye, focus, half, night }); return [count, digest(t.data.slice(0, count * 12)), createHash('sha256').update(Buffer.from(t.tiles.buffer)).digest('hex'), [...t.tiles].filter((v, i) => i % 32 === 0).join(' ')]; },
  detail: (how, runs) => { const d = createDetail(how); return runs.map(([dt, n]) => { let at = 0; for (let i = 0; i < n; i++) at = d.frame(dt); return [at, d.top, d.tooMuch]; }); },
  card: (name) => [drawsInSoftware(name), worthTrying(name)], beat: (times) => beatOf(times),
  shape: (i) => [SHAPES[i], digest((shapes ??= makeShapes())[i])],
  block: (seed, x, z, how) => made(B.fineBlock(C.blockOf(seed, x, z, null), { lod: how.lod, theme: C.THEMES[how.theme], season: how.season, turf: how.turf, lit: (m) => (m.floors % 2 ? null : m.floors / 50) })),
  room: (seed, to) => made(B.fineRoom(C.spaceAt(seed, null, to).space)),
  part: (id, q) => { const out = B.lists(); out.lights = []; B.finePart(out, out.lights, id, 7.3, 0.2, -4.1, q); return made(out); },
  figure: (hat, yaw, stride, s, act) => { const out = B.lists(), l = { ...look, hat, hatColor: hat === 'cap' ? [0.7, 0.1, 0.1] : null }; B.fineFigure(out, 3, 0.2, -5, yaw, l, stride, s, act); B.fineSeated(out, 1, 0.1, 2, yaw, l, s, act); return made(out); },
  bits: (yaw) => { const out = B.lists(); out.lights = []; B.fineBit(out, 'box', 1, 2, 3, yaw, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, [0.1, 0.2, 0.3], 'cloth'); B.fineBit(out, 'round', 1, 2, 3, yaw, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, [0.1, 0.2, 0.3], 'lit', 3); B.handLamp(out.lights, 1, 2, 3, yaw); B.carLamps(out.lights, { part: 'bus', x: 5, z: 6, rot: Math.round(yaw) }); B.fineBadge(out, 4, 5, 6, [1, 0, 0]); return made(out); },
  dress: (list) => short(B.dress(list)),
};
const SKIES = [null, sky('dry', 0.7, 0.08, 0), sky('rain', 0.85, 0.3, 0.8), sky('snow', 0.85, 0.2, 0.4), sky('dry', 0.6, 0.9, 0.7)];
const themes = ['standard', 'noir', 'dusk'].filter((t) => C.THEMES[t]), seasons = ['summer', 'autumn', 'winter', 'spring'];
const spots = [[0, 0], [8, 0], [-4, -4], [2, -1], [-6, -12], [1, 4], [-1, 2], [5, 5], [40, -40], [16, 3], [-9, 7], [3, -8], [-11, -11], [-7, -7], [-10, 5]];
export default {
  open: () => null,
  call: (_, op, args) => CALLS[op](...args),
  cases: [
    { name: 'what things are made of', steps: [['tables'], ...FRONT_IDS.map((id) => ['windows', [id, [0.5, 3, 7.9, 12, 20, 33]]])] },
    { name: 'the light of an hour', steps: [['moon'], ...[[0, 1, 0], [1, 0, 0], [0.8, 0.05, 0.6], [0.6, -0.06, 0.8], [0, -0.2, 1]].flatMap((d) => [['air', [d, 0]], ['air', [d, 0.7]]]), ...[0, 5.7, 6, 6.4, 9, 12, 15.5, 18, 18.2, 21, 23.9].flatMap((h, i) => [['sun', [h]], ['light', [h, null]], ['light', [h, SKIES[1 + (i % 4)]]]])] },
    { name: 'the lamps of a frame', steps: [[0, 1], [40, 1], [300, 0.4], [3000, 1], [3000, 0]].flatMap(([n, night]) => [['lamps', [n, view([4, 1.7, 60], [0, 2, 0]), [4, 1.7, 60], [0, 0], 0, night]], ['lamps', [n, view([90, 120, 90], [0, 0, 0]), [90, 120, 90], [0, 0], 60, night]]]) },
    { name: 'how much a machine is asked for', steps: [['detail', [{}, [[1 / 60, 700], [0.03, 60], [1 / 60, 700], [0.05, 60], [0.08, 200], [1 / 60, 2000], [0, 3]]]], ['detail', [{ screen: 1 / 30, start: 1 }, [[1 / 30, 900], [0.06, 300], [0.2, 40]]]], ['detail', [{ steps: 2, start: 0, screen: 0 }, [[0.016, 500], [0.031, 90], [0.016, 900], [0.031, 90], [0.016, 900]]]],
      ...['', 'llvmpipe (LLVM 17)', 'Google SwiftShader', 'NVIDIA GeForce RTX 4070', 'V3D 7.1', 'Mali-G78', 'Apple M2', 'Microsoft Basic Render Driver', 'SVGA3D', 'virgl'].map((n) => ['card', [n]]), ['beat', [[1, 2, 3]]], ['beat', [[9, 1, 8, 2, 7, 3, 6, 4, 5, 10, 11, 12, 13]]]] },
    { name: 'the shapes', steps: SHAPES.map((_, i) => ['shape', [i]]) },
    { name: 'every part of the kit', steps: C.KIT.map((p, i) => ['part', [p.id, i % 4]]) },
    { name: 'blocks near and far', steps: spots.flatMap(([x, z], i) => [0, 1].map((lod) => ['block', ['liminal-city', x, z, { lod, theme: themes[i % themes.length], season: seasons[i % 4], turf: [1, 0, 0.4][i % 3] }]])) },
    { name: 'blocks of another seed', steps: spots.map(([x, z]) => ['block', ['after-hours', x * 3 + 1, z * 2 - 5, { lod: 0, theme: 'standard', season: 'summer', turf: 0.3 }]]) },
    { name: 'rooms', steps: [{ room: 'central.admin-tower' }, { room: 'entertainment.arcade' }, { under: [0, 0] }, { platform: [1, 1] }, { corridor: 3 }, { mall: 6 }, { room: 'agent.team-hq' }].map((to) => ['room', ['liminal-city', to]]) },
    { name: 'people', steps: [[null, 0, 0, 1, null], ['cap', 0.7, 1.3, 0.96, null], ['beanie', -2, 4, 1.04, { kind: 'wave', t: 0.4 }], ['hard_hat', 3, 0, 1, { kind: 'clap', t: 0.7, head: 0.3 }], ['brim', 1, 2, 0.6, { kind: 'talk', t: 1.1 }], ['none', 1, 0, 1, { kind: 'startle', t: 0 }], [null, 1, 9, 1, { kind: 'play', t: 2 }], [null, 1, 9, 1, { kind: 'umbrella', t: 2, head: -0.2 }], [null, 1, 9, 1, { kind: null, t: 0, head: 0.5 }]].map((a) => ['figure', a]) },
    { name: 'what is carried and driven', steps: [[0], [1], [2.2], [-3]].map((a) => ['bits', a]).concat([['dress', [[0, 0, 0, 9, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 3, 0, 0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 7]]]]) },
  ],
};
