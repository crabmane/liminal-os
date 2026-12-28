// Walking, without a window: where the walker goes for a set of pressed controls. Kept apart from
// the view so the rules (speed, sliding along walls, never ending inside a building) are tested.
import { clamp } from './math.mjs';

export const MODES = Object.freeze([['first', 'First person'], ['third', 'Third person'], ['iso', 'Isometric'], ['top', 'Top-down'], ['free', 'Free camera']]);
export const MODE_IDS = Object.freeze(MODES.map((m) => m[0]));
export const SPEED = Object.freeze({ walk: 4.5, sprint: 9, turn: 2.2, fly: 24 });
export const RADIUS = 0.45;
// Actions and the keys that trigger them. The owner can remap every one (M2).
export const DEFAULT_KEYS = Object.freeze({
  forward: ['w', 'ArrowUp'], back: ['s', 'ArrowDown'], left: ['a'], right: ['d'], turnLeft: ['ArrowLeft'], turnRight: ['ArrowRight'],
  sprint: ['Shift'], use: ['e', 'Enter'], camera: ['v'], map: ['m'], zoomIn: ['+', '='], zoomOut: ['-', '_'], home: ['Home'], rise: [' '], sink: ['x'],
});
const SQ = Math.SQRT1_2;

// Yaw 0 faces north (-z); a positive turn is clockwise seen from above.
export const forwardOf = (yaw) => [Math.sin(yaw), -Math.cos(yaw)];

// One step for the walker. input holds booleans for the actions above. Returns metres moved.
export function stepWalker(player, input, dt, world, mode = 'first') {
  const speed = input.sprint ? SPEED.sprint : SPEED.walk;
  let dx = 0, dz = 0;
  if (mode === 'top' || mode === 'iso') {
    // Screen-relative: up the screen is north in the top view, north-west in the isometric one.
    const ax = (input.right ? 1 : 0) - (input.left || input.turnLeft ? 1 : 0) + (input.turnRight ? 1 : 0), ay = (input.forward ? 1 : 0) - (input.back ? 1 : 0);
    if (mode === 'top') { dx = ax; dz = -ay; }
    else { dx = (ax - ay) * SQ; dz = (-ax - ay) * SQ; }
    if (dx || dz) player.yaw = Math.atan2(dx, -dz);
  } else {
    player.yaw += ((input.turnRight ? 1 : 0) - (input.turnLeft ? 1 : 0)) * SPEED.turn * dt;
    const [fx, fz] = forwardOf(player.yaw), f = (input.forward ? 1 : 0) - (input.back ? 1 : 0), s = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    dx = fx * f - fz * s; dz = fz * f + fx * s;
  }
  const len = Math.hypot(dx, dz);
  if (!len) return 0;
  const stepX = dx / len * speed * dt, stepZ = dz / len * speed * dt, x0 = player.x, z0 = player.z;
  // Each axis is tried on its own, so the walker slides along a wall instead of sticking to it.
  if (!world.solid(player.x + stepX, player.z, RADIUS)) player.x += stepX;
  if (!world.solid(player.x, player.z + stepZ, RADIUS)) player.z += stepZ;
  return Math.hypot(player.x - x0, player.z - z0);
}
// The free camera flies; it has no body and passes through walls.
export function stepFree(cam, input, dt) {
  cam.yaw += ((input.turnRight ? 1 : 0) - (input.turnLeft ? 1 : 0)) * SPEED.turn * dt;
  const [fx, fz] = forwardOf(cam.yaw), f = (input.forward ? 1 : 0) - (input.back ? 1 : 0), s = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  const v = SPEED.fly * (input.sprint ? 3 : 1) * dt;
  cam.x += (fx * f - fz * s) * v; cam.z += (fz * f + fx * s) * v;
  cam.y = clamp(cam.y + ((input.rise ? 1 : 0) - (input.sink ? 1 : 0)) * v, 2, 600);
}
// Put the walker on open ground near a point: the point itself, or the nearest free spot around it.
export function settle(world, x, z) {
  if (!world.solid(x, z, RADIUS)) return [x, z];
  for (let r = 1; r <= 40; r++) for (let a = 0; a < 16; a++) {
    const px = x + Math.cos(a / 16 * Math.PI * 2) * r, pz = z + Math.sin(a / 16 * Math.PI * 2) * r;
    if (!world.solid(px, pz, RADIUS)) return [px, pz];
  }
  return [x, z];
}
