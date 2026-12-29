// A blocky low-poly person made of six boxes. Used for the walker and, later, for every agent.
import { KIND } from './gl.mjs';

const part = (list, x, y, z, yaw, ox, oy, oz, sx, sy, sz, c, kind = KIND.plain) => {
  const cs = Math.cos(yaw), sn = Math.sin(yaw);
  list.push(x + ox * cs + oz * sn, y + oy, z + ox * sn - oz * cs, sx, sy, sz, c[0], c[1], c[2], -yaw, kind, 0, 0, 0);
};
// A hat, on a head whose top is at y + top: two boxes at most. look.hat is one of the contract's hats;
// look.hatColor is its colour (a hard hat is always safety yellow).
const HARD = [0.95, 0.76, 0.1];
function hat(list, x, y, z, yaw, look, top, s) {
  const c = look.hat === 'hard_hat' ? HARD : look.hatColor ?? look.top;
  if (look.hat === 'cap') { part(list, x, y, z, yaw, 0, top, 0, 0.34 * s, 0.1 * s, 0.34 * s, c); part(list, x, y, z, yaw, 0, top, -0.22 * s, 0.3 * s, 0.03 * s, 0.14 * s, c); }
  else if (look.hat === 'beanie') part(list, x, y, z, yaw, 0, top, 0, 0.35 * s, 0.17 * s, 0.35 * s, c);
  else if (look.hat === 'hard_hat') { part(list, x, y, z, yaw, 0, top, 0, 0.36 * s, 0.14 * s, 0.36 * s, c); part(list, x, y, z, yaw, 0, top, 0, 0.44 * s, 0.03 * s, 0.44 * s, c); }
  else if (look.hat === 'brim') { part(list, x, y, z, yaw, 0, top, 0, 0.54 * s, 0.03 * s, 0.54 * s, c); part(list, x, y, z, yaw, 0, top + 0.03 * s, 0, 0.3 * s, 0.13 * s, 0.3 * s, c); }
}
// How many boxes a hat adds to a figure.
export const hatBoxes = (id) => (id === 'beanie' ? 1 : ['cap', 'hard_hat', 'brim'].includes(id) ? 2 : 0);
// Eyes, on a head that turns: two dark dots, so it shows whom somebody is looking at.
const EYE = [0.07, 0.07, 0.09];
function eyes(list, x, y, z, yaw, up, s) { for (const side of [-0.075, 0.075]) part(list, x, y, z, yaw, side * s, up, 0.155 * s, 0.05 * s, 0.06 * s, 0.02 * s, EYE); }
// The arms of somebody who does something with them: act.kind is one of ACTS and act.t the seconds since it began.
export const ACTS = Object.freeze(['wave', 'clap', 'talk', 'startle', 'play']);
function busyArms(list, x, y, z, yaw, look, s, act) {
  const arm = (ox, oy, oz, sx, sy, sz) => part(list, x, y, z, yaw, ox * s, oy * s, oz * s, sx * s, sy * s, sz * s, look.top), rest = (side) => arm(side * 0.34, 0.82, 0, 0.14, 0.58, 0.16), beat = Math.sin(act.t * 11);
  if (act.kind === 'startle') { arm(-0.36, 1.3, 0.06, 0.14, 0.52, 0.16); arm(0.36, 1.3, 0.06, 0.14, 0.52, 0.16); }
  else if (act.kind === 'clap') { arm(-0.17 - 0.07 * beat, 1.08, 0.3, 0.13, 0.13, 0.46); arm(0.17 + 0.07 * beat, 1.08, 0.3, 0.13, 0.13, 0.46); }
  else if (act.kind === 'play') { arm(-0.3, 1.02, 0.24, 0.13, 0.13, 0.44); arm(0.24, 0.94 + 0.05 * beat, 0.26, 0.13, 0.13, 0.4); }
  else if (act.kind === 'wave') { rest(-1); arm(0.38 + 0.07 * beat, 1.32, 0, 0.14, 0.58, 0.16); }
  else if (act.kind === 'talk') { rest(-1); arm(0.33, 1.02 + 0.06 * Math.sin(act.t * 5), 0.22, 0.13, 0.13, 0.44); }
  else { rest(-1); arm(0.33, 1.1, 0.16, 0.13, 0.34, 0.3); } // something held up
}
// look: { skin, top, bottom, hair, hat?, hatColor? } as [r,g,b]. stride is 0 when standing, and grows with each step.
// act, for the folk of the streets: { head, kind, t }, the turn of the head and what the arms do ('' swings them).
export function figure(list, x, y, z, yaw, look, stride = 0, scale = 1, act = null) {
  const s = scale, swing = Math.sin(stride) * 0.22 * s, turned = yaw + (act?.head ?? 0);
  part(list, x, y, z, yaw, -0.14 * s, 0, swing, 0.2 * s, 0.8 * s, 0.22 * s, look.bottom);
  part(list, x, y, z, yaw, 0.14 * s, 0, -swing, 0.2 * s, 0.8 * s, 0.22 * s, look.bottom);
  part(list, x, y, z, yaw, 0, 0.8 * s, 0, 0.52 * s, 0.62 * s, 0.28 * s, look.top);
  if (act?.kind) busyArms(list, x, y, z, yaw, look, s, act);
  else {
    part(list, x, y, z, yaw, -0.34 * s, 0.82 * s, -swing, 0.14 * s, 0.58 * s, 0.16 * s, look.top);
    part(list, x, y, z, yaw, 0.34 * s, 0.82 * s, swing, 0.14 * s, 0.58 * s, 0.16 * s, look.top);
  }
  part(list, x, y, z, turned, 0, 1.44 * s, 0, 0.3 * s, 0.3 * s, 0.3 * s, look.skin);
  part(list, x, y, z, turned, 0, 1.74 * s, 0, 0.32 * s, 0.08 * s, 0.32 * s, look.hair);
  if (act && !act.far) eyes(list, x, y, z, turned, 1.58 * s, s);
  if (look.hat && look.hat !== 'none') hat(list, x, y, z, turned, look, 1.8 * s, s);
}
// Seated at a desk or on a bench: thighs forward, shins down, torso lower. Without an act no part of it moves.
export function seated(list, x, y, z, yaw, look, scale = 1, act = null) {
  const s = scale, turned = yaw + (act?.head ?? 0);
  part(list, x, y, z, yaw, -0.14 * s, 0.42 * s, 0.2 * s, 0.2 * s, 0.2 * s, 0.5 * s, look.bottom);
  part(list, x, y, z, yaw, 0.14 * s, 0.42 * s, 0.2 * s, 0.2 * s, 0.2 * s, 0.5 * s, look.bottom);
  part(list, x, y, z, yaw, -0.14 * s, 0, 0.4 * s, 0.18 * s, 0.44 * s, 0.2 * s, look.bottom);
  part(list, x, y, z, yaw, 0.14 * s, 0, 0.4 * s, 0.18 * s, 0.44 * s, 0.2 * s, look.bottom);
  part(list, x, y, z, yaw, 0, 0.5 * s, 0, 0.52 * s, 0.62 * s, 0.28 * s, look.top);
  const up = act?.kind === 'wave' ? 1 : act?.kind === 'clap' ? 2 : 0, beat = up ? Math.sin(act.t * 11) : 0;
  part(list, x, y, z, yaw, (-0.3 + (up === 2 ? 0.13 - 0.07 * beat : 0)) * s, (up === 2 ? 0.96 : 0.86) * s, 0.22 * s, 0.14 * s, 0.14 * s, 0.5 * s, look.top);
  if (up === 1) part(list, x, y, z, yaw, (0.36 + 0.07 * beat) * s, 1.02 * s, 0.04 * s, 0.14 * s, 0.56 * s, 0.16 * s, look.top);
  else part(list, x, y, z, yaw, (0.3 - (up === 2 ? 0.13 - 0.07 * beat : 0)) * s, (up === 2 ? 0.96 : 0.86) * s, 0.22 * s, 0.14 * s, 0.14 * s, 0.5 * s, look.top);
  part(list, x, y, z, turned, 0, 1.14 * s, 0, 0.3 * s, 0.3 * s, 0.3 * s, look.skin);
  part(list, x, y, z, turned, 0, 1.44 * s, 0, 0.32 * s, 0.08 * s, 0.32 * s, look.hair);
  if (act && !act.far) eyes(list, x, y, z, turned, 1.28 * s, s);
  if (look.hat && look.hat !== 'none') hat(list, x, y, z, turned, look, 1.5 * s, s);
}
// A status light over a character's head: lit only for a state the app recorded.
export function badge(list, x, y, z, color) { list.push(x, y, z, 0.16, 0.16, 0.16, color[0], color[1], color[2], 0, KIND.glow, 0, 0, 0); }
export const WALKER = Object.freeze({ skin: [0.86, 0.72, 0.6], top: [0.92, 0.82, 0.5], bottom: [0.2, 0.22, 0.3], hair: [0.16, 0.13, 0.12] });
