// Draws the folk of the streets (src/core/city/folk.mjs) in the look in use: people with a head that
// turns and arms that do something, their umbrellas, a guitar, a lamp in the hand after dark, dogs
// and pigeons. It only draws; who is where and why is decided in the core.
import { KIND, MESH } from './gl.mjs';
import { hexRgb } from './math.mjs';
import { figure, seated } from './figure.mjs';
import { fineFigure, fineSeated, fineBit, handLamp } from './cine/build.mjs';

const looks = new WeakMap(), hues = new Map();
const rgb = (hex) => { let c = hues.get(hex); if (!c) { c = hexRgb(hex); hues.set(hex, c); } return c; };
const lookOf = (p) => { let l = looks.get(p); if (!l) { const k = p.look; l = { top: rgb(k.top), bottom: rgb(k.bottom), skin: rgb(k.skin), hair: rgb(k.hair), hat: k.hat, hatColor: rgb(k.bottom) }; looks.set(p, l); } return l; };
// One piece in the plain looks: a box, or one of the other three solids.
const plainBit = (out, mesh, x, y, z, yaw, ox, oy, oz, sx, sy, sz, c, mat, kind = KIND.plain) => { const cs = Math.cos(yaw), sn = Math.sin(yaw); out[MESH[mesh]].push(x + ox * cs + oz * sn, y + oy, z + ox * sn - oz * cs, sx, sy, sz, c[0], c[1], c[2], -yaw, kind, 0, 0, 0); };
const CANOPIES = ['#8a3b35', '#2f3a55', '#3f5e5a', '#b08a4a', '#2a2a2e'].map(hexRgb), STICK = hexRgb('#2a2a2e'), WOOD = hexRgb('#a5672f'), DARK = hexRgb('#1f1a17'), GLOW = [1, 0.88, 0.62];
const FEATHERS = ['#8b929c', '#6f7682', '#a59d94', '#5c626d'].map(hexRgb), BEAK = hexRgb('#c98a4a');

// What is held stands where the hand is, which is not the same place in the plain and in the fine figures.
export function umbrella(bit, out, x, y, z, yaw, open, tone, seat, fine, s = 1) {
  const up = (seat ? 1.62 : 1.98) * s, wide = 0.25 + 1.05 * open, ox = (fine ? 0.22 : 0.32) * s, oz = (fine ? 0.36 : 0.26) * s;
  bit(out, 'box', x, y, z, yaw, ox, up - 0.86, oz, 0.035, 0.98, 0.035, STICK, 'iron');
  bit(out, 'cone', x, y, z, yaw, ox, up, oz, wide, 0.7 - 0.38 * open, wide, CANOPIES[tone % CANOPIES.length], 'cloth');
}
export function guitar(bit, out, x, y, z, yaw, fine, s = 1) {
  const oz = (fine ? 0.27 : 0.24) * s;
  bit(out, 'box', x, y, z, yaw, 0.1 * s, 0.84 * s, oz, 0.42, 0.32, 0.11, WOOD, 'wood');
  bit(out, 'box', x, y, z, yaw, -0.32 * s, 1.0 * s, oz, 0.5, 0.07, 0.05, DARK, 'wood');
}
export function dog(bit, out, g, coat, t) {
  const { x, z, yaw } = g, y = 0.2, step = g.sits ? 0 : Math.sin(g.stride) * 0.09, wag = Math.sin(t * (g.glad ? 16 : 5)) * (g.glad ? 0.1 : 0.04), low = g.sits ? 0.1 : 0;
  bit(out, 'box', x, y, z, yaw, 0, 0.26 - low, -0.02, 0.2, 0.2, g.sits ? 0.36 : 0.52, coat, 'hair');
  if (g.sits) for (const s of [-0.09, 0.09]) bit(out, 'box', x, y, z, yaw, s, 0, -0.1, 0.09, 0.2, 0.24, coat, 'hair'); // its haunches, on the ground
  if (g.sits) bit(out, 'box', x, y, z, yaw, 0, 0.26, 0.12, 0.19, 0.26, 0.18, coat, 'hair');
  const up = g.sits ? 0.5 : 0.42, ahead = g.sits ? 0.18 : 0.3;
  bit(out, 'box', x, y, z, yaw, 0, up, ahead, 0.2, 0.19, 0.2, coat, 'hair');
  bit(out, 'box', x, y, z, yaw, 0, up + 0.02, ahead + 0.14, 0.09, 0.09, 0.12, DARK, 'hair');
  for (const s of [-0.09, 0.09]) bit(out, 'box', x, y, z, yaw, s, up + 0.16, ahead - 0.02, 0.05, 0.09, 0.06, DARK, 'hair');
  bit(out, 'box', x, y, z, yaw, wag, 0.4 - low, g.sits ? -0.24 : -0.32, 0.05, 0.05, 0.2, coat, 'hair');
  for (const [sx, sz, k] of [[-0.07, 0.17, 1], [0.07, 0.17, -1], [-0.07, -0.2, -1], [0.07, -0.2, 1]]) if (!g.sits || sz > 0) bit(out, 'box', x, y, z, yaw, sx, 0, sz + step * k, 0.06, 0.28, 0.07, coat, 'hair');
}
export function pigeon(bit, out, b, i) {
  const c = FEATHERS[i % FEATHERS.length], fly = b.wings !== null;
  bit(out, 'box', b.x, b.y, b.z, b.yaw, 0, fly ? 0 : 0.07, 0, 0.12, 0.12, 0.25, c, 'hair');
  bit(out, 'box', b.x, b.y, b.z, b.yaw, 0, fly ? 0.04 : b.peck ? 0.03 : 0.17, b.peck ? 0.17 : 0.12, 0.075, 0.08, 0.08, FEATHERS[(i + 1) % FEATHERS.length], 'hair');
  if (fly) for (const s of [-1, 1]) bit(out, 'box', b.x, b.y, b.z, b.yaw, s * 0.2, 0.07 + b.wings * 0.07, 0, 0.3, 0.025, 0.15, c, 'hair');
  else bit(out, 'box', b.x, b.y, b.z, b.yaw, 0, 0, 0.01, 0.06, 0.08, 0.04, BEAK, 'hair');
}
// Everybody within `see` metres of the focus. out is one list per mesh; lamps takes the light of what
// they carry, where the look has light. Returns how many people were drawn.
export function drawFolk(crowd, { out, fine, focus, see, night = 0, lamps = null }) {
  const bit = fine ? fineBit : plainBit, t = crowd.moved; // stands still under reduced motion
  let n = 0;
  for (const a of crowd.people.values()) {
    if (Math.abs(a.x - focus[0]) > see || Math.abs(a.z - focus[1]) > see) continue;
    n++;
    const p = a.p, look = lookOf(p), busker = p.role === 'busker', kind = a.act || (busker ? 'play' : a.umbrella > 0.05 ? 'hold' : ''), act = { head: a.head, kind, t: a.act ? crowd.clock - a.actAt : t + p.turn, far: Math.hypot(a.x - focus[0], a.z - focus[1]) > 30 };
    if (p.sits) (fine ? fineSeated(out, a.x, 0.2, a.z, a.yaw, look, p.height, { ...act, kind: a.act === 'talk' ? '' : kind === 'hold' ? '' : kind }) : seated(out[MESH.box], a.x, 0.2, a.z, a.yaw, look, p.height, act));
    else (fine ? fineFigure(out, a.x, 0.2, a.z, a.yaw, look, a.stride, p.height, act) : figure(out[MESH.box], a.x, 0.2, a.z, a.yaw, look, a.stride, p.height, act));
    if (busker) guitar(bit, out, a.x, 0.2, a.z, a.yaw, fine, p.height);
    if (a.umbrella > 0.05) umbrella(bit, out, a.x, 0.2, a.z, a.yaw, a.umbrella, p.turn, p.sits, fine, p.height);
    if (night > 0.5 && p.torch && !p.sits && !busker && a.umbrella < 0.05 && !a.act) { const s = p.height; bit(out, 'box', a.x, 0.2, a.z, a.yaw, -(fine ? 0.218 : 0.34) * s, 0.7 * s, (a.stride ? -Math.sin(a.stride) * 0.22 : 0) * s, 0.09, 0.13, 0.09, GLOW, 'lit', KIND.glow); // in the left hand, and swings with it
      if (fine && lamps && Math.hypot(a.x - focus[0], a.z - focus[1]) < 45) handLamp(lamps, a.x, 0.95, a.z, a.yaw); }
    if (a.dog) dog(bit, out, a.dog, rgb(p.coat), t + p.turn);
  }
  crowd.birds().forEach((b, i) => { if (Math.abs(b.x - focus[0]) < 70 && Math.abs(b.z - focus[1]) < 70) pigeon(bit, out, b, i); });
  return n;
}
