// The Cinematic look's renderer: the same city, instances and camera as gl.mjs, drawn the long way.
// A frame is: the sun's shadows, a map of the roofs, what every surface is made of (deferred), hollows,
// haze, the light, rain, the settled picture, glow and film. It lives in the renderer's own WebGL2
// context and is made the first time the look is chosen. Null when the device cannot keep light in
// floating-point pictures: the city then keeps the look it had.
import { quad, begin, finish, SOLID_VS, SOLID_FS, DEPTH_VS, DEPTH_FS } from './glsl.mjs';
import * as passes from './passes.mjs';
import { BAKE, surfaceMaker, LAYER } from './bake.mjs';
import { makeShapes, SHAPES, FINE, CORNER } from './meshes.mjs';
import { MATERIAL_TABLE, FRONT_TABLE } from './materials.mjs';
import { lightAt } from './light.mjs';
import { runsInView, outOfView } from '../cull.mjs';
import { mat4, ortho, lookAt, multiply, hexRgb } from '../math.mjs';

const STRIDE = 14, BYTES = STRIDE * 4, LAYERS = 4, DROPS = 3, TILES = [24, 14], PER_TILE = 32, MAX_LAMPS = 160;
const LEAFY = new Set([FINE.treeA, FINE.treeB, FINE.treeFar, FINE.bush, FINE.turf]);
// How much of everything a machine is asked for. The view goes down or up a step by how long frames
// take (createDetail in detail.mjs); every step draws the same city.
export const LEVELS = Object.freeze([
  { id: 'low', scale: 0.5, shadow: 1024, cascades: 2, taps: 4, hollow: 3, haze: 6, mirror: 0, contact: 0, bloom: 4, everyShadow: 3 },
  { id: 'medium', scale: 0.7, shadow: 1536, cascades: 3, taps: 7, hollow: 4, haze: 9, mirror: 14, contact: 0.35, bloom: 5, everyShadow: 2 },
  { id: 'high', scale: 0.85, shadow: 2048, cascades: 3, taps: 9, hollow: 5, haze: 14, mirror: 26, contact: 0.5, bloom: 6, everyShadow: 2 },
  { id: 'full', scale: 1, shadow: 2048, cascades: 3, taps: 12, hollow: 7, haze: 20, mirror: 40, contact: 0.6, bloom: 6, everyShadow: 1 },
].map(Object.freeze));

export function invert(out, m) {
  const [a, b, c, d, e, f, g, h, i, j, k, l, n, o, p, q] = m, A = a * f - b * e, B = a * g - c * e, C = a * h - d * e, D = b * g - c * f, E = b * h - d * f, F = c * h - d * g, G = i * o - j * n, H = i * p - k * n, I = i * q - l * n, J = j * p - k * o, K = j * q - l * o, L = k * q - l * p, det = A * L - B * K + C * J + D * I - E * H + F * G;
  if (!det) return null; const s = 1 / det;
  out[0] = (f * L - g * K + h * J) * s; out[1] = (c * K - b * L - d * J) * s; out[2] = (o * F - p * E + q * D) * s; out[3] = (k * E - j * F - l * D) * s; out[4] = (g * I - e * L - h * H) * s; out[5] = (a * L - c * I + d * H) * s; out[6] = (p * C - n * F - q * B) * s; out[7] = (i * F - k * C + l * B) * s;
  out[8] = (e * K - f * I + h * G) * s; out[9] = (b * I - a * K - d * G) * s; out[10] = (n * E - o * C + q * A) * s; out[11] = (j * C - i * E - l * A) * s; out[12] = (f * H - e * J - g * G) * s; out[13] = (a * J - b * H + c * G) * s; out[14] = (o * B - n * D - p * A) * s; out[15] = (i * D - j * B + k * A) * s; return out;
}
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
// A tile of three-dimensional noise for clouds and haze: soft lumps in one channel, cells in the other.
function noiseTile(n = 32) {
  const out = new Uint8Array(n * n * n * 2), hash = (x, y, z, s) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }, fade = (t) => t * t * (3 - 2 * t), mix = (a, b, t) => a + (b - a) * t;
  const value = (x, y, z, p, s) => { const i = [x, y, z].map(Math.floor), f = [x - i[0], y - i[1], z - i[2]].map(fade), g = (a, b, c) => hash((i[0] + a) % p, (i[1] + b) % p, (i[2] + c) % p, s); return mix(mix(mix(g(0, 0, 0), g(1, 0, 0), f[0]), mix(g(0, 1, 0), g(1, 1, 0), f[0]), f[1]), mix(mix(g(0, 0, 1), g(1, 0, 1), f[0]), mix(g(0, 1, 1), g(1, 1, 1), f[0]), f[1]), f[2]); };
  const cell = (x, y, z, p, s) => { const i = [x, y, z].map(Math.floor); let best = 9; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) { const q = [i[0] + a, i[1] + b, i[2] + c], w = q.map((v) => ((v % p) + p) % p), d = (q[0] + hash(...w, s) - x) ** 2 + (q[1] + hash(...w, s + 1) - y) ** 2 + (q[2] + hash(...w, s + 2) - z) ** 2; if (d < best) best = d; } return 1 - Math.min(1, Math.sqrt(best)); };
  for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = x / n, v = y / n, w = z / n, soft = value(u * 4, v * 4, w * 4, 4, 1) * 0.55 + value(u * 8, v * 8, w * 8, 8, 2) * 0.3 + value(u * 16, v * 16, w * 16, 16, 3) * 0.15, cells = cell(u * 4, v * 4, w * 4, 4, 11) * 0.65 + cell(u * 8, v * 8, w * 8, 8, 21) * 0.35, i = (z * n * n + y * n + x) * 2; out[i] = Math.round(255 * Math.min(1, Math.max(0, soft * 0.62 + cells * 0.5))); out[i + 1] = Math.round(255 * cells); }
  return out;
}

// tile is the side in pixels of the surfaces made on the device: small where the processor draws.
export function createCine(gl, { tile = 1024 } = {}) {
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) return null;
  const T2 = gl.TEXTURE_2D, TA = gl.TEXTURE_2D_ARRAY, programs = {}, place = new Map();
  const asked = {}, make = (name, vs, fs) => { asked[name] = begin(gl, vs, fs); };
  const at = (p, n) => { const m = place.get(p); if (!m.has(n)) m.set(n, gl.getUniformLocation(p, n)); return m.get(n); };
  let cur = null, unit = 0;
  const use = (name) => { cur = programs[name]; gl.useProgram(cur); unit = 0; };
  const f1 = (n, v) => gl.uniform1f(at(cur, n), v), i1 = (n, v) => gl.uniform1i(at(cur, n), v), f2 = (n, a, b) => gl.uniform2f(at(cur, n), a, b), f3 = (n, v) => gl.uniform3f(at(cur, n), v[0], v[1], v[2]), f4 = (n, a, b, c, d) => gl.uniform4f(at(cur, n), a, b, c, d), m4 = (n, v) => gl.uniformMatrix4fv(at(cur, n), false, v);
  const tex = (n, t, target = T2, sampler = null) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(target, t); gl.bindSampler(unit, sampler); gl.uniform1i(at(cur, n), unit); unit++; };
  make('bake', BAKE.vs, BAKE.fs); make('solid', SOLID_VS, SOLID_FS); make('depth', DEPTH_VS, DEPTH_FS); make('drops', passes.DROPS_VS, passes.DROPS_FS);
  for (const [n, fs] of [['air', passes.AIR_FS], ['panorama', passes.PANORAMA_FS], ['irradiance', passes.IRRADIANCE_FS], ['hollow', passes.HOLLOW_FS], ['smooth', passes.SMOOTH_FS], ['haze', passes.HAZE_FS], ['light', passes.LIGHT_FS], ['settle', passes.SETTLE_FS], ['down', passes.DOWN_FS], ['up', passes.UP_FS], ['meter', passes.METER_FS], ['film', passes.FILM_FS]]) make(n, quad.vs, fs);
  // The look is ready when every program is compiled and every surface is made. Asked once a frame;
  // each time it does a little, and the city keeps the look it had until then.
  const parallel = gl.getExtension('KHR_parallel_shader_compile'); let maker = null;
  function ready() {
    if (surfaces) return true;
    if (!maker) {
      if (parallel && Object.values(asked).some(({ p }) => !gl.getProgramParameter(p, parallel.COMPLETION_STATUS_KHR))) return false;
      for (const [name, a] of Object.entries(asked)) { programs[name] = finish(gl, a, name); place.set(programs[name], new Map()); }
      for (let i = 0; i < 16; i++) gl.bindSampler(i, null); maker = surfaceMaker(gl, programs.bake, tile); return false;
    }
    if (!maker.step()) return false;
    surfaces = { color: maker.color, detail: maker.detail }; gl.deleteProgram(programs.bake); return true;
  }
  const blank = gl.createVertexArray();
  const picture = (w, h, fmt, filter = gl.LINEAR, levels = 1, wrapX = gl.CLAMP_TO_EDGE) => { const t = gl.createTexture(); gl.bindTexture(T2, t); gl.texStorage2D(T2, levels, fmt, w, h); gl.texParameteri(T2, gl.TEXTURE_MIN_FILTER, levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : filter); gl.texParameteri(T2, gl.TEXTURE_MAG_FILTER, filter); gl.texParameteri(T2, gl.TEXTURE_WRAP_S, wrapX); gl.texParameteri(T2, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return { t, w, h, levels }; };
  const onto = (colors, depth = null) => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); colors.forEach((c, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, T2, c.t, 0)); if (depth) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, T2, depth.t, 0); gl.drawBuffers(colors.length ? colors.map((_, i) => gl.COLOR_ATTACHMENT0 + i) : [gl.NONE]);
    const how = gl.checkFramebufferStatus(gl.FRAMEBUFFER); if (how !== gl.FRAMEBUFFER_COMPLETE) throw Error('This device cannot draw into one of the look\'s pictures (' + how + ').'); return f; };
  const whole = (f, w, h) => { gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.viewport(0, 0, w, h); };
  const cover = () => { gl.bindVertexArray(blank); gl.drawArrays(gl.TRIANGLES, 0, 3); };

  // The shapes, and a buffer of instances for every shape in every layer.
  const shapes = makeShapes().map((data) => { const vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return { vbo, verts: data.length / CORNER }; });
  const attach = (ibo, first = 0) => { gl.bindBuffer(gl.ARRAY_BUFFER, ibo); for (const [loc, n, off] of [[1, 3, 0], [2, 3, 12], [3, 4, 24], [4, 4, 40]]) gl.vertexAttribPointer(loc, n, gl.FLOAT, false, BYTES, first * BYTES + off); };
  const holds = Array.from({ length: LAYERS }, () => SHAPES.map((_, k) => {
    const vao = gl.createVertexArray(), ibo = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, shapes[k].vbo);
    for (const [loc, n, off] of [[0, 3, 0], [5, 4, 3], [6, 3, 7]]) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, CORNER * 4, off * 4); }
    for (const loc of [1, 2, 3, 4]) { gl.enableVertexAttribArray(loc); gl.vertexAttribDivisor(loc, 1); } attach(ibo); return { vao, ibo, count: 0, room: 0 };
  }));
  gl.bindVertexArray(null);
  const models = new Map(); // an imported model: its own corners, in the same ten numbers
  const noise = gl.createTexture(); gl.bindTexture(gl.TEXTURE_3D, noise); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage3D(gl.TEXTURE_3D, 0, gl.RG8, 32, 32, 32, 0, gl.RG, gl.UNSIGNED_BYTE, noiseTile()); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, w, gl.REPEAT);
  const compare = gl.createSampler(); gl.samplerParameteri(compare, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.samplerParameteri(compare, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL); gl.samplerParameteri(compare, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.samplerParameteri(compare, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  const plainDepth = gl.createSampler(); gl.samplerParameteri(plainDepth, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.samplerParameteri(plainDepth, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  for (const s of [compare, plainDepth]) { gl.samplerParameteri(s, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.samplerParameteri(s, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); }
  const air = picture(192, 96, gl.RGBA16F, gl.LINEAR, 1, gl.REPEAT), pano = picture(512, 256, gl.RGBA16F, gl.LINEAR, 9, gl.REPEAT), irr = picture(32, 16, gl.RGBA16F, gl.LINEAR, 1, gl.REPEAT), airOn = onto([air]), panoOn = onto([pano]), irrOn = onto([irr]);
  const roofs = picture(512, 512, gl.DEPTH_COMPONENT24, gl.NEAREST), roofsOn = onto([], roofs), meters = [0, 1].map(() => { const t = picture(1, 1, gl.RGBA16F, gl.NEAREST); return { ...t, f: onto([t]) }; });
  const lampTex = picture(MAX_LAMPS * 3, 1, gl.RGBA32F, gl.NEAREST), tileTex = picture(TILES[0] * PER_TILE, TILES[1], gl.R8UI, gl.NEAREST), lampData = new Float32Array(MAX_LAMPS * 12), tileData = new Uint8Array(TILES[0] * PER_TILE * TILES[1]);
  const matTable = MATERIAL_TABLE(), frontTable = FRONT_TABLE();

  let level = -1, L = null, surfaces = null, shadowTex = null, shadowOn = [], targets = null, size = '', skyKey = '', cityLamps = [], cityChanged = true, spans = null, frameNo = 0, still = 0, hasLast = false, wasIndoor = null, lastNow = 0;
  const shadow = [0, 1, 2].map(() => ({ m: mat4(), texel: 1, range: 1, stamp: '' })), roofM = mat4(), roofAt = [0, 0, 1], ROOF_TOP = 130, inv = mat4(), last = mat4(), pv = mat4(), vm = mat4(), pm = mat4();
  const stats = { instances: 0, draws: 0, triangles: 0, lamps: 0, level: 'full' };
  function setLevel(n) {
    if (n === level) return; level = n; const was = L; L = LEVELS[n]; stats.level = L.id;
    if (!was || was.shadow !== L.shadow || was.cascades !== L.cascades) {
      if (shadowTex) { gl.deleteTexture(shadowTex); shadowOn.forEach((f) => gl.deleteFramebuffer(f)); }
      shadowTex = gl.createTexture(); gl.bindTexture(TA, shadowTex); gl.texStorage3D(TA, 1, gl.DEPTH_COMPONENT24, L.shadow, L.shadow, L.cascades);
      shadowOn = Array.from({ length: L.cascades }, (_, i) => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, shadowTex, 0, i); gl.drawBuffers([gl.NONE]); return f; });
      for (const s of shadow) s.stamp = '';
    }
    size = '';
  }
  function setSize(w, h) {
    const key = w + 'x' + h; if (key === size) return; size = key; hasLast = false;
    if (targets) { for (const t of targets.all) gl.deleteTexture(t.t); for (const f of targets.fbs) gl.deleteFramebuffer(f); }
    const all = [], fbs = [], p = (...a) => { const t = picture(...a); all.push(t); return t; }, on = (...a) => { const f = onto(...a); fbs.push(f); return f; }, hw = Math.max(8, w >> 1), hh = Math.max(8, h >> 1);
    const depth = p(w, h, gl.DEPTH_COMPONENT24, gl.NEAREST), color = p(w, h, gl.RGBA8, gl.NEAREST), normal = p(w, h, gl.RGBA16F, gl.NEAREST), glow = p(w, h, gl.RGBA16F, gl.NEAREST), hollow = p(hw, hh, gl.RGBA8), hollow2 = p(hw, hh, gl.RGBA8), haze = p(hw, hh, gl.RGBA16F), lit = p(w, h, gl.RGBA16F), past = [p(w, h, gl.RGBA16F), p(w, h, gl.RGBA16F)], down = [];
    for (let i = 0, a = hw, b = hh; i < L.bloom; i++, a = Math.max(2, a >> 1), b = Math.max(2, b >> 1)) { const t = p(a, b, gl.RGBA16F); down.push({ ...t, f: on([t]) }); }
    targets = { all, fbs, depth, color, normal, glow, hollow, hollow2, haze, lit, past, down, solid: on([color, normal, glow], depth), hollowOn: on([hollow]), hollow2On: on([hollow2]), hazeOn: on([haze]), litOn: on([lit]), litDepth: on([lit], depth), pastOn: past.map((t) => on([t])), w, h, hw, hh };
  }
  // Draws the solids of some layers with the program in use. view says which runs of layer 0 to draw.
  function solids(layers, view, count, except = null) {
    for (const layer of layers) { if (count) f1('uMoving', layer ? 1 : 0); holds[layer].forEach((b, k) => {
      if (!b.count || except?.has(k)) return; gl.bindVertexArray(b.vao); if (LEAFY.has(k)) gl.disable(gl.CULL_FACE); else gl.enable(gl.CULL_FACE); let moved = false;
      for (const [first, n] of layer === 0 && view ? view.runs[k] : [[0, b.count]]) { if (first || moved) { attach(b.ibo, first); moved = true; } gl.drawArraysInstanced(gl.TRIANGLES, 0, shapes[k].verts, n); if (count) { stats.instances += n; stats.draws++; stats.triangles += n * shapes[k].verts / 3; } }
      if (moved) attach(b.ibo);
    }); }
    if (count) f1('uMoving', 0); gl.disable(gl.CULL_FACE); for (const m of models.values()) if (m.count) { gl.bindVertexArray(m.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, m.verts, m.count); if (count) { stats.instances += m.count; stats.draws++; stats.triangles += m.count * m.verts / 3; } }
  }
  function depthPass(matrix, time) { use('depth'); m4('uViewProj', matrix); f1('uTime', time); tex('uColorMap', surfaces.color, TA); f1('uLeafLayer', LAYER.leaves); }
  // One square of the sun's shadow: a box of light about a point, held to whole texels so that its edge
  // does not crawl when the camera moves.
  function castShadow(i, dir, centre, r, deep, time, indoor) {
    const s = shadow[i], n = L.shadow, step = 2 * r / n, up = Math.abs(dir[1]) > 0.98 ? [0, 0, 1] : [0, 1, 0]; lookAt(vm, dir, [0, 0, 0], up);
    const c = [0, 1, 2].map((k) => vm[k] * centre[0] + vm[4 + k] * centre[1] + vm[8 + k] * centre[2]), cx = Math.round(c[0] / step) * step, cy = Math.round(c[1] / step) * step; vm[12] = -cx; vm[13] = -cy; vm[14] = -c[2] - deep; ortho(pm, r, r, 0, deep * 2); multiply(s.m, pm, vm); s.texel = step; s.range = deep * 2;
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowOn[i]); gl.viewport(0, 0, n, n); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.6, 3); depthPass(s.m, time);
    solids([0, 1, 2], spans ? runsInView(s.m, spans, SHAPES.length) : null, false, indoor ? new Set([FINE.box]) : i === 0 ? null : new Set([FINE.turf])); gl.disable(gl.POLYGON_OFFSET_FILL);
  }
  // The lamps nearest the eye that are in view, and for each tile of the picture the ones that reach it.
  function sortLamps(frame, night, indoor, eye) {
    const near = [], add = (l) => { const always = l[12] === 1, gain = always ? 1 : night; if (gain < 0.02) return; const d = Math.hypot(l[0] - eye[0], l[1] - eye[1], l[2] - eye[2]); if (d > (frame.half ? 900 : 210) + l[3]) return; if (outOfView(frame.viewProj, [l[0] - l[3], l[2] - l[3], l[0] + l[3], l[2] + l[3], l[1] + l[3], l[1] - l[3]])) return; near.push([d - l[3], l, gain]); };
    for (const l of cityLamps) add(l); for (const l of frame.lamps ?? []) add(l); near.sort((a, b) => a[0] - b[0]); near.length = Math.min(near.length, MAX_LAMPS); tileData.fill(0); const V = frame.viewProj;
    near.forEach(([, l, gain], i) => {
      lampData.set([l[0], l[1], l[2], l[3], l[4] * gain, l[5] * gain, l[6] * gain, l[7], l[8], l[9], l[10], l[11]], i * 12); let x0 = 1, y0 = 1, x1 = -1, y1 = -1;
      for (let k = 0; k < 8; k++) { const x = l[0] + (k & 1 ? l[3] : -l[3]), y = l[1] + (k & 2 ? l[3] : -l[3]), z = l[2] + (k & 4 ? l[3] : -l[3]), w = V[3] * x + V[7] * y + V[11] * z + V[15]; if (w < 0.05) { x0 = y0 = -1; x1 = y1 = 1; break; } const a = (V[0] * x + V[4] * y + V[8] * z + V[12]) / w, b = (V[1] * x + V[5] * y + V[9] * z + V[13]) / w; x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, b); y1 = Math.max(y1, b); }
      const c = (v, n) => Math.min(n - 1, Math.max(0, Math.floor((v * 0.5 + 0.5) * n))); for (let ty = c(y0, TILES[1]); ty <= c(y1, TILES[1]); ty++) for (let tx = c(x0, TILES[0]); tx <= c(x1, TILES[0]); tx++) { const o = ty * TILES[0] * PER_TILE + tx * PER_TILE, n = tileData[o]; if (n < PER_TILE - 1) { tileData[o + 1 + n] = i; tileData[o] = n + 1; } }
    });
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(T2, lampTex.t); gl.texSubImage2D(T2, 0, 0, 0, MAX_LAMPS * 3, 1, gl.RGBA, gl.FLOAT, lampData); gl.bindTexture(T2, tileTex.t); gl.texSubImage2D(T2, 0, 0, 0, TILES[0] * PER_TILE, TILES[1], gl.RED_INTEGER, gl.UNSIGNED_BYTE, tileData); stats.lamps = near.length; return near.length;
  }

  return {
    stats, ready, get level() { return level; },
    upload(mesh, data, count, layer = 0) { const b = holds[layer][mesh]; gl.bindBuffer(gl.ARRAY_BUFFER, b.ibo); if (layer === 0 || count > b.room) { gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, count * STRIDE), layer ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW); b.room = count; } else if (count) gl.bufferSubData(gl.ARRAY_BUFFER, 0, data.subarray(0, count * STRIDE)); b.count = count; if (layer === 0) cityChanged = true; },
    spans(list) { spans = list; cityChanged = true; },
    lamps(list) { cityLamps = list ?? []; },
    model(id, positions, colors) {
      const old = models.get(id); if (old) { gl.deleteVertexArray(old.vao); gl.deleteBuffer(old.vbo); gl.deleteBuffer(old.ibo); } const n = positions.length / 3, data = new Float32Array(n * CORNER);
      for (let i = 0; i < n; i += 3) { const p = (k) => [0, 1, 2].map((j) => positions[(i + k) * 3 + j]), [a, b, c] = [p(0), p(1), p(2)], u = b.map((v, j) => v - a[j]), v = c.map((w, j) => w - a[j]), g = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...g) || 1; for (let k = 0; k < 3; k++) data.set([...p(k), colors[(i + k) * 3], colors[(i + k) * 3 + 1], colors[(i + k) * 3 + 2], 0, g[0] / l, g[1] / l, g[2] / l], (i + k) * CORNER); }
      const vao = gl.createVertexArray(), vbo = gl.createBuffer(), ibo = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); for (const [loc, k, off] of [[0, 3, 0], [5, 4, 3], [6, 3, 7]]) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, k, gl.FLOAT, false, CORNER * 4, off * 4); } for (const loc of [1, 2, 3, 4]) { gl.enableVertexAttribArray(loc); gl.vertexAttribDivisor(loc, 1); } attach(ibo); gl.bindVertexArray(null); models.set(id, { vao, vbo, ibo, verts: n, count: 0 });
    },
    stand(id, data, count) { const m = models.get(id); if (!m) return; gl.bindBuffer(gl.ARRAY_BUFFER, m.ibo); gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, count * STRIDE), gl.STATIC_DRAW); m.count = count; },
    forget() { hasLast = false; },
    // Gives back what it draws into while another look is on: at a large window that is hundreds of
    // megabytes of the card's memory. Its programs and surfaces stay, so it is back at once.
    rest() {
      if (targets) { for (const t of targets.all) gl.deleteTexture(t.t); for (const f of targets.fbs) gl.deleteFramebuffer(f); targets = null; }
      if (shadowTex) { gl.deleteTexture(shadowTex); shadowOn.forEach((f) => gl.deleteFramebuffer(f)); shadowTex = null; shadowOn = []; }
      for (const b of holds.flat()) { b.count = 0; } size = ''; level = -1; L = null; hasLast = false;
    },
    // frame: gl.mjs's, and: hours, sky (atmosphere.mjs), theme, eye, forward, half (metres, for the two
    // cameras that look down), indoor ({ w, d, h, wall } or null), lamps (what moves and is lit), level.
    draw(frame, width, height) {
      setLevel(Math.min(LEVELS.length - 1, Math.max(0, frame.level ?? LEVELS.length - 1))); const w = Math.max(16, Math.round(width * L.scale)), h = Math.max(16, Math.round(height * L.scale)); setSize(w, h); const T = targets; frameNo++;
      const indoor = frame.indoor ?? null, eye = frame.eye, fwd = frame.forward, half = frame.half ?? 0, light = lightAt(frame.hours, frame.sky), night = indoor ? 0.55 : light.night, time = frame.time, dt = Math.min(0.5, Math.max(0, frame.now - lastNow)); lastNow = frame.now; if ((wasIndoor !== null) !== (indoor !== null)) hasLast = false; wasIndoor = indoor;
      stats.instances = 0; stats.draws = 0; stats.triangles = 0; gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.depthMask(true); gl.colorMask(true, true, true, true);
      const wall = indoor ? hexRgb(indoor.wall).map((v) => v ** 2.2) : [0, 0, 0], roomLight = [1.55, 1.48, 1.36], dir = indoor ? (() => { const v = [0.22, 0.95, 0.16], l = Math.hypot(...v); return v.map((x) => x / l); })() : light.from, sunNow = indoor ? roomLight.map((v) => v * 1.5) : light.light;
      const skyTop = light.night > 0.5 ? [0.012, 0.018, 0.034] : [0.55 * light.day, 0.75 * light.day, 1.15 * light.day].map((v) => v * (1 - 0.45 * light.clouds) + 0.012), below = [0.050, 0.034, 0.020].map((v) => v * light.night * (0.7 + light.clouds)), greyDay = (0.55 + 0.75 * Math.max(0, light.sun[1])) * light.day, hazeTone = light.sunLight.map((v, i) => (v * 0.045 + [0.30, 0.42, 0.60][i] * 1.1) * light.day * (1 - 0.35 * light.clouds) * (0.35 + 0.65 * Math.max(0, light.sun[1] * 1.4)) + below[i] * 0.9 + [0.006, 0.008, 0.014][i]), drift = [time * 0.004 + (frame.sky?.wind ?? 4) * 0.0004 * time, time * 0.0017];
      const skyUniforms = () => { tex('uAir', air.t); tex('uNoise', noise, gl.TEXTURE_3D); f3('uSun', light.sun); f3('uMoon', light.moon); f1('uNight', light.night); f1('uCloud', light.clouds); f2('uDrift', drift[0], drift[1]); f3('uSunLight', light.night > 0.5 ? [0.10, 0.125, 0.18] : light.sunLight); f3('uSkyTop', skyTop.map((v) => v * (1 - 0.25 * light.clouds) + greyDay * light.clouds * 0.5)); f3('uGlowBelow', below); f1('uMistSky', Math.min(1, light.mist * 1.6 + 0.28)); f3('uHaze', hazeTone); };
      // The sky, when the hour or the weather is not the one it was made for.
      const key = [frame.hours.toFixed(2), light.clouds.toFixed(2), light.mist.toFixed(2), Math.floor(time / 45)].join(); const ground = light.light.map((v, i) => (v * Math.max(0, light.from[1]) * 0.075 + skyTop[i] * 0.16) + below[i] * 1.4);
      if (key !== skyKey) { skyKey = key; gl.disable(gl.DEPTH_TEST); whole(airOn, air.w, air.h); use('air'); f3('uSun', light.sun); f3('uSunPower', light.sunPower); f1('uMist', light.mist); cover(); whole(panoOn, pano.w, pano.h); use('panorama'); skyUniforms(); f3('uGround', ground); cover(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(T2, pano.t); gl.generateMipmap(T2); whole(irrOn, irr.w, irr.h); use('irradiance'); tex('uPano', pano.t); cover(); }
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.cullFace(gl.BACK); gl.frontFace(gl.CCW);
      // Shadows: three squares of light, the nearest the sharpest. The far ones are drawn less often.
      const focus = half ? frame.focus : eye, lens = half ? half * Math.max(1, frame.aspect ?? 1.6) : 0, sizes = indoor ? [Math.max(indoor.w, indoor.d) * 0.62] : half ? [lens * 0.42, lens * 1.05, lens * 1.7] : [13, 48, 190], count = indoor ? 1 : L.cascades, all = cityChanged;
      for (let i = 0; i < count; i++) { const r = sizes[i], c = indoor ? [indoor.w / 2, 1.5, indoor.d / 2] : half ? [focus[0], 0, focus[1]] : [0, 1, 2].map((k) => eye[k] + fwd[k] * r * 0.72 * (k === 1 ? 0.3 : 1)), stamp = [dir.map((v) => v.toFixed(3)), r.toFixed(1), i === 0 || indoor ? frameNo : Math.floor(frameNo / (i * L.everyShadow)), c.map((v) => Math.round(v / (r * 0.02)))].join(); if (i === 0 || all || stamp !== shadow[i].stamp) { shadow[i].stamp = stamp; castShadow(i, dir, c, r, indoor ? 12 : Math.max(160, r * 1.5), time, !!indoor); } }
      if (cityChanged && !indoor) { let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const s of spans ?? []) { x0 = Math.min(x0, s.box[0]); z0 = Math.min(z0, s.box[1]); x1 = Math.max(x1, s.box[2]); z1 = Math.max(z1, s.box[3]); } if (x1 < x0) { x0 = eye[0] - 200; x1 = eye[0] + 200; z0 = eye[2] - 200; z1 = eye[2] + 200; } const s = Math.max(x1 - x0, z1 - z0); roofAt[0] = x0; roofAt[1] = z0; roofAt[2] = 1 / s; roofM.fill(0); roofM[0] = 2 / s; roofM[12] = -1 - 2 * x0 / s; roofM[9] = 2 / s; roofM[13] = -1 - 2 * z0 / s; roofM[6] = -2 / ROOF_TOP; roofM[14] = 1; roofM[15] = 1; whole(roofsOn, roofs.w, roofs.h); gl.clear(gl.DEPTH_BUFFER_BIT); gl.frontFace(gl.CW); depthPass(roofM, 0); solids([0], null, false, LEAFY); gl.frontFace(gl.CCW); }
      cityChanged = false; const lampCount = sortLamps(frame, light.night, indoor, eye);
      // What every pixel is.
      const jx = still ? 0 : (halton((frameNo % 16) + 1, 2) - 0.5), jy = still ? 0 : (halton((frameNo % 16) + 1, 3) - 0.5); whole(T.solid, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); use('solid'); m4('uViewProj', frame.viewProj); f2('uJitter', 2 * jx / w, 2 * jy / h); f3('uCam', eye); f1('uTime', time); f1('uNight', night); f1('uWet', indoor ? 0 : light.wet); f1('uSnow', indoor ? 0 : light.snow); f1('uIndoor', indoor ? 1 : 0); tex('uColorMap', surfaces.color, TA); tex('uDetailMap', surfaces.detail, TA); gl.uniform4fv(at(cur, 'uMat'), matTable); gl.uniform4fv(at(cur, 'uStyle'), frontTable);
      const view = spans && frame.cull !== false ? runsInView(frame.viewProj, spans, SHAPES.length) : null; stats.blocks = spans ? spans.length : 0; stats.blocksInView = view ? view.seen : stats.blocks; solids([0, 1, 2], view, true);
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); pv.set(frame.viewProj); for (let c = 0; c < 4; c++) { pv[c * 4] += 2 * jx / w * pv[c * 4 + 3]; pv[c * 4 + 1] += 2 * jy / h * pv[c * 4 + 3]; } invert(inv, pv);
      const scene = () => { tex('uDepth', T.depth.t); tex('uNormal', T.normal.t); m4('uInvViewProj', inv); m4('uViewProj', pv); f3('uEye', eye); f3('uForward', fwd); f2('uPixel', 1 / w, 1 / h); f1('uFrame', frameNo % 64); f1('uOrtho', half); }, shadows = () => { tex('uShadow', shadowTex, TA, compare); tex('uShadowRaw', shadowTex, TA, plainDepth); for (let i = 0; i < 3; i++) { const s = shadow[Math.min(i, count - 1)]; m4(`uShadowAt[${i}]`, s.m); f4(`uShadowSize[${i}]`, s.texel, s.range, 1 / L.shadow, 0); } i1('uCascades', count); f1('uSoft', indoor ? 0.55 : light.soft); };
      whole(T.hollowOn, T.hw, T.hh); use('hollow'); scene(); tex('uHeights', roofs.t); f4('uHeightAt', roofAt[0], roofAt[1], roofAt[2], roofAt[2]); f1('uHeightTop', ROOF_TOP); f1('uIndoor', indoor ? 1 : 0); f1('uScale', frame.zoomScale ?? 0.8); i1('uSteps', L.hollow); cover();
      for (const [from, on, sx, sy] of [[T.hollow, T.hollow2On, 1, 0], [T.hollow2, T.hollowOn, 0, 1]]) { whole(on, T.hw, T.hh); use('smooth'); tex('uFrom', from.t); f2('uStep', sx / T.hw, sy / T.hh); f1('uKeep', 260); cover(); }
      whole(T.hazeOn, T.hw, T.hh); use('haze'); scene(); shadows(); tex('uNoise', noise, gl.TEXTURE_3D); tex('uLamps', lampTex.t); i1('uNearLamps', Math.min(lampCount, light.night > 0.3 || indoor ? 8 : 0)); f3('uLightDir', dir); f3('uLight', sunNow.map((v) => v * (indoor ? 0.10 : 1))); f3('uSkyLight', indoor ? [0.03, 0.03, 0.028] : hazeTone.map((v) => v * 0.55)); f2('uHazeAmount', indoor ? 0.0035 : light.haze, indoor ? 0.02 : light.hazeFall); f1('uTime', time); i1('uSteps', L.haze); f1('uIndoor', indoor ? 1 : 0); cover();
      whole(T.litOn, w, h); use('light'); scene(); shadows(); skyUniforms(); tex('uColor', T.color.t); tex('uGlow', T.glow.t); tex('uHollow', T.hollow.t); tex('uHazeMap', T.haze.t); tex('uPano', pano.t); tex('uIrr', irr.t); const now = frameNo % 2, then = 1 - now; tex('uLast', T.past[then].t); tex('uLamps', lampTex.t); tex('uTiles', tileTex.t); gl.uniform2i(at(cur, 'uTileGrid'), TILES[0], TILES[1]); m4('uLastViewProj', last); f1('uHasLast', hasLast ? 1 : 0); f3('uLightDir', dir); f3('uLight', sunNow); f1('uIndoor', indoor ? 1 : 0); f3('uRoom', indoor ? [indoor.w, indoor.h, indoor.d] : [1, 1, 1]); f3('uRoomLight', roomLight); f3('uRoomWall', wall); f1('uTime', time); f1('uPanoMax', 6); i1('uTaps', L.taps); i1('uMirror', L.mirror); f1('uFogFar', light.seeFar); f3('uGroundGlow', ground); f1('uContact', half ? 0 : L.contact); cover();
      if (holds[DROPS].some((b) => b.count)) { gl.bindFramebuffer(gl.FRAMEBUFFER, T.litDepth); gl.enable(gl.DEPTH_TEST); gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); use('drops'); m4('uViewProj', pv); f3('uEye', eye); const snow = light.snow > 0; f3('uTint', hazeTone.map((v, i) => v * (snow ? 1.6 : 1.5) + sunNow[i] * 0.05 + 0.02)); f1('uSolid', snow ? 1 : 0); const b = holds[DROPS][FINE.box]; gl.bindVertexArray(b.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, shapes[FINE.box].verts, b.count); stats.instances += b.count; stats.draws++; gl.disable(gl.BLEND); gl.depthMask(true); gl.disable(gl.DEPTH_TEST); }
      whole(T.pastOn[now], w, h); use('settle'); tex('uNow', T.lit.t); tex('uPast', T.past[then].t); tex('uDepth', T.depth.t); tex('uGlow', T.glow.t); m4('uInvViewProj', inv); m4('uLastViewProj', last); f2('uPixel', 1 / w, 1 / h); f1('uHasLast', hasLast ? 1 : 0); f2('uJitterUv', -jx, -jy); f1('uBlend', 0.07); cover();
      let from = T.past[now]; T.down.forEach((d, i) => { whole(d.f, d.w, d.h); use('down'); tex('uFrom', from.t); f2('uPixel', 1 / from.w, 1 / from.h); f1('uFirst', i === 0 ? 1 : 0); cover(); from = d; });
      const meter = meters[now]; whole(meter.f, 1, 1); use('meter'); tex('uFrom', T.down[T.down.length - 1].t); tex('uPast', meters[then].t); f1('uRate', hasLast ? 1 - Math.exp(-dt * 1.8) : 1); f2('uRange', indoor ? 0.35 : 0.10, indoor ? 1.6 : 2.6); cover();
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); for (let i = T.down.length - 1; i > 0; i--) { const d = T.down[i - 1]; whole(d.f, d.w, d.h); use('up'); tex('uFrom', T.down[i].t); f2('uPixel', 1 / T.down[i].w, 1 / T.down[i].h); f1('uGain', 0.9); cover(); } gl.disable(gl.BLEND);
      whole(null, width, height); use('film'); tex('uFrom', T.past[now].t); tex('uBloom', T.down[0].t); tex('uMeter', meter.t); f2('uPixel', 1 / w, 1 / h); f1('uFrame', frameNo); const air2 = frame.theme?.air ?? [1, 1, 1]; f3('uGrade', air2.map((v) => v * (frame.theme?.glow ?? 1) * (indoor ? 1.12 : light.lift))); f1('uSharp', 0.55); f1('uNight', indoor ? 0.2 : light.night); f1('uAspect', width / height); f1('uStill', time ? 1 : 0); cover();
      for (let i = 0; i < 20; i++) gl.bindSampler(i, null); gl.bindVertexArray(null); gl.activeTexture(gl.TEXTURE0); last.set(frame.viewProj); hasLast = true; stats.width = w; stats.height = h; stats.picture = [width, height]; return true;
    },
    debug: () => targets,
  };
}
