// The five cameras of the city view. Each returns the matrices the renderer needs and how far
// around the focus the city has to be loaded.
import { mat4, perspective, ortho, lookAt, multiply, clamp } from './math.mjs';
import { forwardOf } from './walk.mjs';
import { CHUNK } from '../../core/city/index.mjs';

const view = mat4(), proj = mat4(), both = mat4();
export const ZOOM = Object.freeze({ min: 18, max: 420, start: 70 }); // half the screen height in metres (iso, top)
export const FOV = Object.freeze({ min: 50, max: 100, start: 70 });

// state: { mode, player:{x,z,yaw,pitch}, free:{x,y,z,yaw,pitch}, zoom, fov, back }
export function cameraFor(state, aspect, radius) {
  const { mode, player } = state, far = (radius + 1.5) * CHUNK;
  let eye, target, focus = [player.x, player.z], half = null, need = radius;
  if (mode === 'top' || mode === 'iso') {
    half = clamp(state.zoom, ZOOM.min, ZOOM.max);
    const d = 700;
    eye = mode === 'top' ? [player.x, d, player.z + 0.01] : [player.x + d * 0.577, d * 0.577, player.z + d * 0.577];
    target = [player.x, 0, player.z];
    ortho(proj, half * aspect, half, 1, 2 * d);
    lookAt(view, eye, target, mode === 'top' ? [0, 0, -1] : [0, 1, 0]);
    need = Math.min(7, Math.ceil(half * Math.max(1, aspect) * (mode === 'iso' ? 1.5 : 1) / CHUNK) + 1);
  } else {
    const src = mode === 'free' ? state.free : player, pitch = clamp(src.pitch ?? 0, -1.45, 1.45);
    const [fx, fz] = forwardOf(src.yaw), cp = Math.cos(pitch), dir = [fx * cp, Math.sin(pitch), fz * cp];
    if (mode === 'free') { eye = [src.x, src.y, src.z]; focus = [src.x, src.z]; }
    else if (mode === 'third') { const back = state.back ?? 6; eye = [player.x - dir[0] * back, 1.6 + 1.4 - dir[1] * back * 0.6 + 0.6, player.z - dir[2] * back]; eye[1] = Math.max(0.6, eye[1]); }
    else eye = [player.x, 1.7, player.z];
    target = mode === 'third' ? [player.x, 1.5, player.z] : [eye[0] + dir[0], eye[1] + dir[1], eye[2] + dir[2]];
    perspective(proj, clamp(state.fov, FOV.min, FOV.max) * Math.PI / 180, aspect, 0.25, far);
    lookAt(view, eye, target);
  }
  multiply(both, proj, view);
  // Fog is measured from the eye when walking and from the ground under the camera when looking
  // down from far above, where it would otherwise hide the whole city.
  return { viewProj: both, eye, focus, half, radius: need, fogFrom: half ? target : eye, fogScale: half ? 0.3 : 1, pitch: mode === 'top' || mode === 'iso' ? 0 : (mode === 'free' ? state.free.pitch : player.pitch) ?? 0 };
}
