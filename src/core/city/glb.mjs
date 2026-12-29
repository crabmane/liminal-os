// Binary glTF (GLB) for the city: writing a kit part as a self-contained asset, and reading one
// back with every bound checked. The reader is also the gate for assets a person imports: it takes
// only what it understands (static triangle meshes with positions and optional colours), follows
// no link out of the file, and refuses anything oversized, sparse, compressed or malformed.
import { UNIT_MESHES } from './meshes.mjs';
import { part, place, SLOT_DEFAULTS } from './kit.mjs';
import { PALETTE } from './looks.mjs';

const MAGIC = 0x46546c67, JSON_CHUNK = 0x4e4f534a, BIN_CHUNK = 0x004e4942;
export const GLB_LIMITS = Object.freeze({ bytes: 8 * 1024 * 1024, triangles: 100000, nodes: 2000, depth: 32, extent: 10000 });
const hexLinear = (hex) => [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const r6 = (n) => Math.round(n * 1e6) / 1e6;

// One solid as triangles in the part's space: [positions, normals], nine numbers per triangle each.
function solidTriangles([mesh, x, y, z, sx, sy, sz, , , turn]) {
  const unit = UNIT_MESHES[mesh], pos = [], nor = [], swap = turn % 2 === 1;
  for (let i = 0; i < unit.length; i += 3) {
    const ux = unit[i] * sx, uz = unit[i + 2] * sz;
    pos.push(x + (swap ? -uz : ux), y + unit[i + 1] * sy, z + (swap ? ux : uz));
  }
  for (let i = 0; i < pos.length; i += 9) {
    const ax = pos[i + 3] - pos[i], ay = pos[i + 4] - pos[i + 1], az = pos[i + 5] - pos[i + 2], bx = pos[i + 6] - pos[i], by = pos[i + 7] - pos[i + 1], bz = pos[i + 8] - pos[i + 2];
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    for (let k = 0; k < 3; k++) nor.push(nx, ny, nz);
  }
  return [pos, nor];
}
function bounds(pos) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], pos[i + k]); max[k] = Math.max(max[k], pos[i + k]); }
  return { min: min.map(r6), max: max.map(r6) };
}

// A kit part as a GLB file. The same bytes every time for the same part and colours.
// Layout: one root node named after the part with its mesh (a painted primitive with vertex
// colours, and one primitive per lit colour), and a child "<id>-colonly" with the collision boxes.
export function partToGlb(id, { slots = {}, palette = PALETTE } = {}) {
  const p = part(id);
  if (!p) throw Error('Unknown kit part: ' + id);
  const solids = place(id, 0, 0, 0, 0, { ...SLOT_DEFAULTS, ...slots }, palette);
  const groups = new Map(); // key -> { pos, nor, col, emissive }
  for (const s of solids) {
    const glow = s[8] === 'glow', key = glow ? 'glow ' + s[7] : 'paint';
    if (!groups.has(key)) groups.set(key, { pos: [], nor: [], col: [], emissive: glow ? hexLinear(s[7]) : null });
    const g = groups.get(key), [pos, nor] = solidTriangles(s), c = hexLinear(s[7]);
    g.pos.push(...pos); g.nor.push(...nor);
    for (let i = 0; i < pos.length; i += 3) g.col.push(...c);
  }
  const col = { pos: [], nor: [] };
  for (const [ox, oy, oz, sx, sy, sz] of p.collision) { const [pos, nor] = solidTriangles(['box', ox, oy, oz, sx, sy, sz, null, null, 0]); col.pos.push(...pos); col.nor.push(...nor); }

  const views = [], accessors = [], chunks = []; let offset = 0;
  const add = (data, type, withBounds) => {
    const bytes = new Uint8Array(new Float32Array(data).buffer);
    views.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, target: 34962 });
    accessors.push({ bufferView: views.length - 1, componentType: 5126, count: data.length / 3, type, ...(withBounds ? bounds(data) : {}) });
    chunks.push(bytes); offset += bytes.length;
    return accessors.length - 1;
  };
  const materials = [{ name: 'city_paint', pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1 } }], primitives = [];
  for (const [key, g] of groups) {
    const attributes = { POSITION: add(g.pos, 'VEC3', true), NORMAL: add(g.nor, 'VEC3') };
    if (g.emissive) {
      materials.push({ name: 'city_' + key.replace(' #', '_'), pbrMetallicRoughness: { baseColorFactor: [...g.emissive.map(r6), 1], metallicFactor: 0, roughnessFactor: 1 }, emissiveFactor: g.emissive.map(r6) });
      primitives.push({ attributes, material: materials.length - 1, mode: 4 });
    } else { attributes.COLOR_0 = add(g.col, 'VEC3'); primitives.push({ attributes, material: 0, mode: 4 }); }
  }
  const meshes = [{ name: id, primitives }], nodes = [{ name: id, mesh: 0, extras: { liminalCityKit: 1, category: p.category, title: p.name, size: p.size } }];
  if (col.pos.length) {
    meshes.push({ name: id + '-col', primitives: [{ attributes: { POSITION: add(col.pos, 'VEC3', true), NORMAL: add(col.nor, 'VEC3') }, mode: 4 }] });
    nodes.push({ name: id + '-colonly', mesh: 1 }); nodes[0].children = [1];
  }
  const json = { asset: { version: '2.0', generator: 'LIMINAL OS city kit' }, scene: 0, scenes: [{ name: id, nodes: [0] }], nodes, meshes, materials,
    accessors, bufferViews: views, buffers: [{ byteLength: offset }] };
  let text = JSON.stringify(json); while (text.length % 4) text += ' ';
  const head = new TextEncoder().encode(text), total = 12 + 8 + head.length + 8 + offset, out = new Uint8Array(total), dv = new DataView(out.buffer);
  dv.setUint32(0, MAGIC, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
  dv.setUint32(12, head.length, true); dv.setUint32(16, JSON_CHUNK, true); out.set(head, 20);
  dv.setUint32(20 + head.length, offset, true); dv.setUint32(24 + head.length, BIN_CHUNK, true);
  let at = 28 + head.length; for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}

const SIZES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const COMPONENT = { 5120: [1, 'getInt8'], 5121: [1, 'getUint8'], 5122: [2, 'getInt16'], 5123: [2, 'getUint16'], 5125: [4, 'getUint32'], 5126: [4, 'getFloat32'] };
const REFUSED = 'This 3D file cannot be used: ';
const fail = (why) => { throw Error(REFUSED + why); };
const list = (v) => (v === undefined ? [] : Array.isArray(v) ? v : fail('it is damaged.'));
const mul = (a, b) => { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; };
function local(node) {
  if (node.matrix !== undefined) { if (!Array.isArray(node.matrix) || node.matrix.length !== 16 || !node.matrix.every(Number.isFinite)) fail('a node has a bad matrix.'); return node.matrix; }
  const t = node.translation ?? [0, 0, 0], q = node.rotation ?? [0, 0, 0, 1], s = node.scale ?? [1, 1, 1];
  if (![t, q, s].every((v) => Array.isArray(v) && v.every(Number.isFinite)) || t.length !== 3 || q.length !== 4 || s.length !== 3) fail('a node has a bad transform.');
  const [x, y, z, w] = q;
  return [(1 - 2 * (y * y + z * z)) * s[0], 2 * (x * y + z * w) * s[0], 2 * (x * z - y * w) * s[0], 0,
    2 * (x * y - z * w) * s[1], (1 - 2 * (x * x + z * z)) * s[1], 2 * (y * z + x * w) * s[1], 0,
    2 * (x * z + y * w) * s[2], 2 * (y * z - x * w) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0, t[0], t[1], t[2], 1];
}

// Reads a GLB and returns its triangles in one space: { positions, colors, triangles, min, max,
// nodes: [names], collision: [names of "-colonly" nodes] }. positions and colors hold nine numbers
// per triangle. Collision nodes are listed, not drawn. Throws with a plain reason on anything else.
export function readGlb(input, limits = GLB_LIMITS) {
  // A file can be wrong in more ways than the checks below name. Whatever else goes wrong while
  // reading it is the file's fault too, and is answered the same plain way.
  try { return readChecked(input, limits); } catch (e) { if (e?.constructor === Error && e.message.startsWith(REFUSED)) throw e; fail('it is damaged.'); }
}
function readChecked(input, limits) {
  if (!(input instanceof Uint8Array) && !(input instanceof ArrayBuffer)) fail('it is not a file\'s bytes.');
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.length < 28 || bytes.length > limits.bytes) fail(`it must be a GLB of at most ${Math.round(limits.bytes / 1048576)} MB.`);
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (dv.getUint32(0, true) !== MAGIC || dv.getUint32(4, true) !== 2) fail('it is not binary glTF 2.0.');
  if (dv.getUint32(8, true) !== bytes.length) fail('its stated length is wrong.');
  const jsonLength = dv.getUint32(12, true);
  if (dv.getUint32(16, true) !== JSON_CHUNK || 20 + jsonLength > bytes.length) fail('its first chunk is not JSON.');
  let gltf;
  try { gltf = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(20, 20 + jsonLength))); } catch { fail('its JSON cannot be read.'); }
  if (gltf === null || typeof gltf !== 'object' || gltf.asset?.version !== '2.0') fail('it is not glTF 2.0.');
  if (Array.isArray(gltf.extensionsRequired) && gltf.extensionsRequired.length) fail('it needs an extension (' + String(gltf.extensionsRequired[0]).slice(0, 40).replace(/[^\x20-\x7e]/g, '?') + ').');
  const buffers = list(gltf.buffers);
  if (buffers.length > 1 || buffers.some((b) => b?.uri !== undefined)) fail('it refers to data outside the file.');
  if (list(gltf.images).some((i) => i?.uri !== undefined)) fail('it refers to an image outside the file.');
  let bin = new Uint8Array(0);
  const at = 20 + jsonLength;
  if (at + 8 <= bytes.length) {
    const len = dv.getUint32(at, true);
    if (dv.getUint32(at + 4, true) !== BIN_CHUNK || at + 8 + len > bytes.length) fail('its data chunk is damaged.');
    bin = bytes.subarray(at + 8, at + 8 + len);
  }
  const views = list(gltf.bufferViews), accessors = list(gltf.accessors), meshes = list(gltf.meshes), nodes = list(gltf.nodes);
  // Every number read from the file counts against one budget, so a file cannot make the reader work
  // without end by naming the same small mesh a great many times.
  let work = 0;
  const budget = limits.triangles * 3 * 16;
  if (nodes.length > limits.nodes) fail('it has too many nodes.');
  const binView = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  const read = (index, wantType, floatOnly) => {
    const a = accessors[index];
    if (!a || a.sparse !== undefined) fail('it uses data this app does not read.');
    const comp = COMPONENT[a.componentType], n = SIZES[a.type], v = views[a.bufferView];
    if (!comp || !n || !v || a.type !== wantType && !(wantType === 'VEC3' && a.type === 'VEC4')) fail('a mesh attribute has an unexpected type.');
    if (floatOnly && a.componentType !== 5126) fail('positions must be floating point.');
    if (!Number.isInteger(a.count) || a.count < 0 || a.count > limits.triangles * 3 || (work += a.count + 1) > budget) fail('it is too large.');
    const stride = v.byteStride ?? comp[0] * n, start = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    if (!Number.isInteger(start) || start < 0 || stride < comp[0] * n || (v.byteOffset ?? 0) + (v.byteLength ?? 0) > bin.length || (a.count && start + (a.count - 1) * stride + comp[0] * n > (v.byteOffset ?? 0) + v.byteLength)) fail('a mesh reads past the end of its data.');
    const scale = a.normalized ? (a.componentType === 5121 ? 255 : a.componentType === 5123 ? 65535 : 1) : 1, out = new Float32Array(a.count * 3), take = Math.min(n, 3);
    for (let i = 0; i < a.count; i++) for (let k = 0; k < take; k++) out[i * 3 + k] = binView[comp[1]](start + i * stride + k * comp[0], true) / scale;
    return out;
  };
  const positions = [], colors = [], names = [], collision = [];
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  const visit = (index, parent, depth, seen) => {
    const node = nodes[index];
    if (!node || depth > limits.depth || seen.has(index)) fail('its node tree is damaged.');
    seen.add(index);
    const world = mul(parent, local(node)), name = typeof node.name === 'string' ? node.name.slice(0, 80) : '';
    if (name) names.push(name);
    const isCollision = /-col(only)?$/.test(name) || /^UCX_/.test(name);
    if (isCollision) collision.push(name);
    else if (node.mesh !== undefined) {
      const mesh = meshes[node.mesh];
      if (!mesh || !Array.isArray(mesh.primitives)) fail('a node names a mesh that is not there.');
      for (const prim of mesh.primitives) {
        if ((prim.mode ?? 4) !== 4) fail('only triangle meshes are read.');
        if (prim.attributes?.POSITION === undefined) fail('a mesh has no positions.');
        const pos = read(prim.attributes.POSITION, 'VEC3', true);
        const col = prim.attributes.COLOR_0 !== undefined ? read(prim.attributes.COLOR_0, 'VEC3') : null;
        const base = gltf.materials?.[prim.material]?.pbrMetallicRoughness?.baseColorFactor, tint = Array.isArray(base) && base.slice(0, 3).every(Number.isFinite) ? base : [1, 1, 1];
        let order = null;
        if (prim.indices !== undefined) { const ia = accessors[prim.indices]; if (!ia || ia.type !== 'SCALAR' || ![5121, 5123, 5125].includes(ia.componentType)) fail('a mesh has bad indices.'); order = read(prim.indices, 'SCALAR'); }
        const count = order ? order.length / 3 : pos.length / 3;
        if (count % 3) fail('a mesh is not made of whole triangles.');
        if ((positions.length / 9) + count / 3 > limits.triangles) fail(`it has more than ${limits.triangles} triangles.`);
        for (let i = 0; i < count; i++) {
          const v = order ? order[i * 3] : i;
          if (!(v >= 0 && v < pos.length / 3)) fail('a mesh index is out of range.');
          const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
          const p = [world[0] * x + world[4] * y + world[8] * z + world[12], world[1] * x + world[5] * y + world[9] * z + world[13], world[2] * x + world[6] * y + world[10] * z + world[14]];
          for (let k = 0; k < 3; k++) {
            if (!Number.isFinite(p[k]) || Math.abs(p[k]) > limits.extent) fail('a point lies outside any sensible size.');
            min[k] = Math.min(min[k], p[k]); max[k] = Math.max(max[k], p[k]);
          }
          positions.push(...p);
          for (let k = 0; k < 3; k++) { const c = (col ? col[v * 3 + k] : 1) * tint[k]; colors.push(Number.isFinite(c) ? Math.min(1, Math.max(0, c)) : 1); }
        }
      }
    }
    for (const child of node.children ?? []) visit(child, world, depth + 1, seen);
  };
  // A node has one parent, so a tree has fewer links than nodes. Counting them once also finds the
  // roots without comparing every node with every other node's list.
  const linked = new Set();
  let links = 0;
  for (const n of nodes) for (const c of list(n?.children)) { if (++links > nodes.length) fail('its node tree is damaged.'); linked.add(c); }
  const roots = gltf.scenes?.[gltf.scene ?? 0]?.nodes ?? nodes.map((_, i) => i).filter((i) => !linked.has(i));
  const seen = new Set(), identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  for (const r of roots) visit(r, identity, 0, seen);
  if (!positions.length) fail('it holds no triangles.');
  return { positions: new Float32Array(positions), colors: new Float32Array(colors), triangles: positions.length / 9, min, max, nodes: names, collision, extras: nodes[roots[0]]?.extras ?? null };
}

// An imported model as the city keeps it: checked by readGlb, then stood on the ground with the
// middle of its base at the origin. Returns { positions, colors, triangles, size: [w, h, d] }.
// limits adds what an imported model may be on top of the reader's own bounds.
export function modelFromGlb(bytes, { maxBytes, maxTriangles, maxSide }) {
  const read = readGlb(bytes, { ...GLB_LIMITS, bytes: maxBytes, triangles: maxTriangles, nodes: 500, depth: 16, extent: 1000 });
  const size = [0, 1, 2].map((i) => read.max[i] - read.min[i]);
  if (Math.max(...size) > maxSide) fail(`it is ${Math.ceil(Math.max(...size))} m across; a model in the city is at most ${maxSide} m. Scale it down in the program that made it.`);
  if (Math.max(...size) < 0.05) fail('it is smaller than 5 cm.');
  const dx = (read.min[0] + read.max[0]) / 2, dy = read.min[1], dz = (read.min[2] + read.max[2]) / 2, positions = new Float32Array(read.positions.length);
  for (let i = 0; i < positions.length; i += 3) { positions[i] = read.positions[i] - dx; positions[i + 1] = read.positions[i + 1] - dy; positions[i + 2] = read.positions[i + 2] - dz; }
  // A glTF file keeps its colours in linear light; the city draws in display values (as its own palette is
  // written), so each is turned back here. Without this an imported model comes out far too dark.
  const colors = Float32Array.from(read.colors, (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055));
  return { positions, colors, triangles: read.triangles, size: size.map((v) => Math.round(v * 100) / 100) };
}
