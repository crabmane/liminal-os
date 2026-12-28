// A blocky low-poly person made of six boxes. Used for the walker and, later, for every agent.
import { KIND } from './gl.mjs';

const part = (list, x, y, z, yaw, ox, oy, oz, sx, sy, sz, c, kind = KIND.plain) => {
  const cs = Math.cos(yaw), sn = Math.sin(yaw);
  list.push(x + ox * cs + oz * sn, y + oy, z + ox * sn - oz * cs, sx, sy, sz, c[0], c[1], c[2], -yaw, kind, 0, 0, 0);
};
// look: { skin, top, bottom, hair } as [r,g,b]. stride is 0 when standing, and grows with each step.
export function figure(list, x, y, z, yaw, look, stride = 0, scale = 1) {
  const s = scale, swing = Math.sin(stride) * 0.22 * s;
  part(list, x, y, z, yaw, -0.14 * s, 0, swing, 0.2 * s, 0.8 * s, 0.22 * s, look.bottom);
  part(list, x, y, z, yaw, 0.14 * s, 0, -swing, 0.2 * s, 0.8 * s, 0.22 * s, look.bottom);
  part(list, x, y, z, yaw, 0, 0.8 * s, 0, 0.52 * s, 0.62 * s, 0.28 * s, look.top);
  part(list, x, y, z, yaw, -0.34 * s, 0.82 * s, -swing, 0.14 * s, 0.58 * s, 0.16 * s, look.top);
  part(list, x, y, z, yaw, 0.34 * s, 0.82 * s, swing, 0.14 * s, 0.58 * s, 0.16 * s, look.top);
  part(list, x, y, z, yaw, 0, 1.44 * s, 0, 0.3 * s, 0.3 * s, 0.3 * s, look.skin);
  part(list, x, y, z, yaw, 0, 1.74 * s, 0, 0.32 * s, 0.08 * s, 0.32 * s, look.hair);
}
// Seated at a desk: thighs forward, shins down, torso lower. No part of it moves.
export function seated(list, x, y, z, yaw, look, scale = 1) {
  const s = scale;
  part(list, x, y, z, yaw, -0.14 * s, 0.42 * s, 0.2 * s, 0.2 * s, 0.2 * s, 0.5 * s, look.bottom);
  part(list, x, y, z, yaw, 0.14 * s, 0.42 * s, 0.2 * s, 0.2 * s, 0.2 * s, 0.5 * s, look.bottom);
  part(list, x, y, z, yaw, -0.14 * s, 0, 0.4 * s, 0.18 * s, 0.44 * s, 0.2 * s, look.bottom);
  part(list, x, y, z, yaw, 0.14 * s, 0, 0.4 * s, 0.18 * s, 0.44 * s, 0.2 * s, look.bottom);
  part(list, x, y, z, yaw, 0, 0.5 * s, 0, 0.52 * s, 0.62 * s, 0.28 * s, look.top);
  part(list, x, y, z, yaw, -0.3 * s, 0.86 * s, 0.22 * s, 0.14 * s, 0.14 * s, 0.5 * s, look.top);
  part(list, x, y, z, yaw, 0.3 * s, 0.86 * s, 0.22 * s, 0.14 * s, 0.14 * s, 0.5 * s, look.top);
  part(list, x, y, z, yaw, 0, 1.14 * s, 0, 0.3 * s, 0.3 * s, 0.3 * s, look.skin);
  part(list, x, y, z, yaw, 0, 1.44 * s, 0, 0.32 * s, 0.08 * s, 0.32 * s, look.hair);
}
// A status light over a character's head: lit only for a state the app recorded.
export function badge(list, x, y, z, color) { list.push(x, y, z, 0.16, 0.16, 0.16, color[0], color[1], color[2], 0, KIND.glow, 0, 0, 0); }
export const WALKER = Object.freeze({ skin: [0.86, 0.72, 0.6], top: [0.92, 0.82, 0.5], bottom: [0.2, 0.22, 0.3], hair: [0.16, 0.13, 0.12] });
