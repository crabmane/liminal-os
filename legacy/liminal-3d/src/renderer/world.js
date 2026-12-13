// LIMINAL OS — milestone 1: a walkable low-poly night store, aisle and back room,
// plus a row of storefronts, one per real project folder.
import * as THREE from '../../node_modules/three/build/three.module.js';
import { GLTFLoader } from './vendor/three/loaders/GLTFLoader.js';
import { resolveCircle, zoneAt } from './collision.js';
import { initConsole } from './console.js';
import { stageFor, siteGoal } from './construction.js';
import { createAmbience } from './audio.js';
import { worldWeather, DEFAULT_LOOK } from './weatherfx.js';
import { screenFor, DESKS, cartonLayout } from './districts.js';
import { ORIGIN, HALL, ROOMS, EXIT, roomAt, roomContents, atDoor, atExit, doorOf } from './interior.js';

const LOW_RES = 3; // render at 1/3 resolution, scaled up with hard pixels
const EYE = 1.6;
const RADIUS = 0.3;

// ---------- renderer, scene, camera ----------
const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
renderer.setPixelRatio(1);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x040507);
scene.fog = new THREE.Fog(0x040507, 10, 58);
const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 200);
camera.rotation.order = 'YXZ';

function resize() {
  renderer.setSize(Math.ceil(innerWidth / LOW_RES), Math.ceil(innerHeight / LOW_RES), false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

// ---------- helpers ----------
function rng(seed) { // mulberry32: same world every launch
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = rng(1404);

// PSX-style vertex snapping: positions wobble onto a coarse screen grid.
function psx(mat) {
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace(
      '#include <project_vertex>',
      '#include <project_vertex>\ngl_Position.xy = floor(gl_Position.xy / gl_Position.w * 140.0) / 140.0 * gl_Position.w;',
    );
  };
  return mat;
}
const lam = (color, extra = {}) => psx(new THREE.MeshLambertMaterial({ color, ...extra }));
const glow = (color) => new THREE.MeshBasicMaterial({ color, fog: true });

function canvasTex(w, h, draw, rx = 1, ry = 1) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.magFilter = t.minFilter = THREE.NearestFilter;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function speckle(base, spots, n) {
  return (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < n; i++) {
      g.fillStyle = spots[Math.floor(rand() * spots.length)];
      g.fillRect(Math.floor(rand() * w), Math.floor(rand() * h), 1 + Math.floor(rand() * 2), 1);
    }
  };
}
function signTex(text, sub, bg, fg, w = 384, h = 64) {
  return canvasTex(w, h, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `bold ${Math.round(h * (sub ? 0.42 : 0.55))}px monospace`;
    g.fillText(text, w / 2, sub ? h * 0.38 : h / 2, w - 12);
    if (sub) { g.font = `${Math.round(h * 0.2)}px monospace`; g.globalAlpha = 0.75; g.fillText(sub, w / 2, h * 0.78, w - 12); }
  });
}

const colliders = [];
// Box sitting on y (its bottom), centred on x/z.
function box(w, h, d, x, y, z, mat, solid = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y + h / 2, z);
  scene.add(m);
  if (solid) colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
  return m;
}
// Wall from (a) to (b) along X at fixed z, or along Z at fixed x. gaps: [[from, to, sill, head]]
// A gap with sill 0 is a doorway; a gap with sill > 0 is a window (glass added, still solid).
function wall(axis, fixed, a, b, h, t, mat, gaps = []) {
  const seg = (s, e, y0, y1, solid) => {
    if (e - s < 1e-3 || y1 - y0 < 1e-3) return;
    const len = e - s, mid = (s + e) / 2;
    if (axis === 'x') box(len, y1 - y0, t, mid, y0, fixed, mat, solid);
    else box(t, y1 - y0, len, fixed, y0, mid, mat, solid);
  };
  let cur = a;
  for (const [s, e, sill, head] of [...gaps].sort((p, q) => p[0] - q[0])) {
    seg(cur, s, 0, h, true);
    seg(s, e, 0, sill, sill > 0);
    seg(s, e, head, h, false);
    if (sill > 0) {
      const glass = new THREE.Mesh(
        new THREE.PlaneGeometry(e - s, head - sill),
        new THREE.MeshBasicMaterial({ color: 0x9fb3b0, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false }),
      );
      if (axis === 'x') glass.position.set((s + e) / 2, (sill + head) / 2, fixed);
      else { glass.position.set(fixed, (sill + head) / 2, (s + e) / 2); glass.rotation.y = Math.PI / 2; }
      scene.add(glass);
      if (axis === 'x') colliders.push({ minX: s, maxX: e, minZ: fixed - t / 2, maxZ: fixed + t / 2 });
      else colliders.push({ minX: fixed - t / 2, maxX: fixed + t / 2, minZ: s, maxZ: e });
    }
    cur = e;
  }
  seg(cur, b, 0, h, true);
}
function plane(w, d, x, y, z, mat) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, y, z);
  scene.add(m);
  return m;
}

// ---------- palette ----------
const C = {
  asphalt: '#1c1d1f', concrete: '#55534e', cream: '#c9b98f', beige: '#a89c80',
  red: '#7a2a24', redFaded: '#94443a', wood: '#5a3d27', woodDark: '#3b281a',
  green: '#4f5e45', fluoro: '#eef0e6', amber: '#ffb35c',
};
const PRODUCT_COLORS = ['#8a3b33', '#c9b98f', '#5d6b4a', '#a8823c', '#6c7a86', '#b5523f', '#d8d2bf', '#4e5a62', '#9a8f6a', '#7d4a5b', '#c4a35a', '#3f5560'];

const skyLight = new THREE.HemisphereLight(0x3a4458, 0x14110e, 1.1);
scene.add(skyLight);

// ---------- exterior: forecourt, road, streetlight, car ----------
plane(240, 240, 0, 0, 0, lam(0xffffff, { map: canvasTex(64, 64, speckle(C.asphalt, ['#232427', '#18191a', '#2b2b2c'], 500), 60, 60) }));
box(26, 0.12, 3, 0, 0, -8.5, lam(0xffffff, { map: canvasTex(32, 32, speckle(C.concrete, ['#5d5b55', '#4b4944'], 120), 12, 2) }), false); // sidewalk
for (let x = -9; x <= 9; x += 3) plane(0.1, 4.5, x, 0.01, -4, glow(0x6d6a60)); // parking bays
plane(240, 7, 0, 0.005, 8, lam(0x141516)); // road
for (let x = -110; x < 110; x += 4) plane(1.8, 0.12, x, 0.012, 8, glow(0x5c5233)); // dashed centre line
box(240, 0.15, 0.3, 0, 0, 4.4, lam(C.concrete), false); // curbs
box(240, 0.15, 0.3, 0, 0, 11.6, lam(C.concrete), false);

// Static furniture built from boxes until props.glb loads; then each entry's prop replaces its stand-ins.
// [prop name, stand-in meshes, x, y, z, turn about y, scale (number or [x, y, z])]
const swaps = [];

// Streetlight with a warm pool of light on the forecourt; the lit lens stays a glowing box.
const pole = lam(0x2e3033);
swaps.push(['streetlight', [box(0.18, 6, 0.18, 9.5, 0, -5, pole), box(2.2, 0.12, 0.14, 8.5, 5.9, -5, pole, false)], 9.5, 0, -5, 0, 1]);
box(0.62, 0.08, 0.3, 7.5, 5.83, -5, glow(0xffd39a), false);
const street = new THREE.SpotLight(C.amber, 140, 22, 0.8, 0.7, 1.5);
street.position.set(7.5, 5.7, -5);
street.target.position.set(6.5, 0, -4.5);
scene.add(street, street.target);

// A parked car: simple boxes, no brand.
const carMat = lam(0x4a5560);
const stand_ins = { car: [], dumpster: [] };
stand_ins.car.push(box(1.9, 0.7, 4.3, -6, 0.3, -4, carMat));
stand_ins.car.push(box(1.7, 0.55, 2.3, -6, 1.0, -4.3, lam(0x151a1e), false));
for (const [dx, dz] of [[-0.95, -1.4], [0.95, -1.4], [-0.95, 1.4], [0.95, 1.4]]) {
  const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.25, 8), lam(0x0e0e0f));
  wheel.rotation.z = Math.PI / 2;
  wheel.position.set(-6 + dx, 0.33, -4 + dz);
  scene.add(wheel);
  stand_ins.car.push(wheel);
}
stand_ins.car.push(box(1.6, 0.12, 0.05, -6, 0.75, -6.16, glow(0x5a1a14), false)); // dim tail lights

// Shrubs and a dumpster for silhouette.
const shrub = lam(0x23301f, { flatShading: true });
for (const [x, z, s] of [[-11.5, -9, 0.9], [-12.8, -12, 1.1], [11.6, -9, 0.8], [12.6, -13, 1.2], [-12.5, -22, 1], [12.8, -26, 0.9]]) {
  const m = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), shrub);
  m.position.set(x, s * 0.7, z);
  scene.add(m);
  swaps.push(['shrub', [m], x, 0, z, x * 1.7, s * 1.2]);
  colliders.push({ minX: x - s * 0.7, maxX: x + s * 0.7, minZ: z - s * 0.7, maxZ: z + s * 0.7 });
}
stand_ins.dumpster.push(box(1.6, 1.3, 2.6, 13, 0, -19, lam(0x2f4034)));
swaps.push(['car', stand_ins.car, -6, 0, -4, 0, 1], ['dumpster', stand_ins.dumpster, 13, 0, -19, 0, 1]);

// ---------- modelled props (scripts/blender/props.py -> models/props.glb) ----------
// Until the file loads, or if it fails, the box stand-ins above and in buildDistricts are used.
const props = {};
function prop(name, x, y, z, ry = 0) {
  const t = props[name];
  if (!t) return null;
  const o = t.clone();
  o.position.set(x, y, z);
  o.rotation.y = ry;
  o.traverse((m) => { m.userData.shared = true; }); // geometry and materials belong to the template
  return o;
}
new GLTFLoader().load(new URL('./models/props.glb', import.meta.url).href, (gltf) => {
  const mats = new Map();
  gltf.scene.traverse((m) => {
    if (!m.isMesh) return;
    if (!mats.has(m.material.uuid)) { const l = lam(0xffffff, { flatShading: true }); l.color.copy(m.material.color); mats.set(m.material.uuid, l); }
    m.material = mats.get(m.material.uuid);
  });
  for (const o of gltf.scene.children) props[o.name] = o;
  for (const [name, standIns, x, y, z, ry, scale] of swaps) {
    const o = prop(name, x, y, z, ry);
    if (!o) continue;
    if (Array.isArray(scale)) o.scale.set(...scale); else o.scale.setScalar(scale);
    scene.add(o);
    for (const b of standIns) b.visible = false; // colliders stay: the props keep the same footprint
  }
  if (api) refreshWorld(); // rebuild the office with the modelled desks
}, undefined, (e) => console.warn('props.glb not loaded; using stand-ins', e?.message ?? e));

// ---------- the store: x -10..10, z -30..-10 ----------
const SH = 4.5;
const wallMat = lam(0xffffff, { map: canvasTex(32, 32, speckle('#8f8775', ['#958d7b', '#857d6c'], 90), 8, 2) });
// Front: windows either side of the door.
wall('x', -10, -10, 10, SH, 0.3, wallMat, [[-8.5, -2.4, 0.8, 3.0], [-1.2, 1.2, 0, 2.4], [2.4, 8.5, 0.8, 3.0]]);
wall('z', -10, -30, -10, SH, 0.3, wallMat);
wall('z', 10, -30, -10, SH, 0.3, wallMat);
wall('x', -30, -10, 10, SH, 0.3, wallMat, [[-1, 1, 0, 2.3]]); // back wall, door to back room
box(20.8, 0.4, 20.8, 0, SH, -20, lam(0x2a2a2c), false); // roof
// Faded red facade band with original signage.
box(20.6, 1.4, 0.4, 0, 3.2, -9.7, lam(C.red), false);
const sign = new THREE.Mesh(new THREE.PlaneGeometry(9, 1.1), new THREE.MeshBasicMaterial({ map: signTex('NITE·MART', 'GROCERY · OPEN LATE', '#8c2f27', '#efe2bd') }));
sign.position.set(0, 3.9, -9.48);
scene.add(sign);
box(3.2, 0.06, 1.4, 0, 2.6, -9.3, lam(0x3a1714), false); // door awning
// Floor and ceiling inside.
plane(19.6, 19.6, 0, 0.012, -20, lam(0xffffff, { map: canvasTex(16, 16, (g) => {
  g.fillStyle = '#c8c2ae'; g.fillRect(0, 0, 16, 16);
  g.fillStyle = '#b3ad9a'; g.fillRect(0, 0, 8, 8); g.fillRect(8, 8, 8, 8);
}, 20, 20) }));
const ceiling = plane(19.6, 19.6, 0, SH - 0.01, -20, lam(0xffffff, { map: canvasTex(16, 16, speckle('#bdb8a8', ['#a8a393', '#c6c1b1'], 40), 16, 16) }));
ceiling.rotation.x = Math.PI / 2;

// Fluorescent fixtures: emissive panels, with a few real lights doing the work.
const fixtures = [];
for (const x of [-4.75, 0, 4.75]) for (const z of [-27, -22, -17, -12.5]) {
  fixtures.push(box(0.6, 0.06, 2.4, x, SH - 0.08, z, glow(C.fluoro), false));
}
const storeLights = [];
for (const [x, z] of [[-4.75, -25], [4.75, -25], [0, -20], [-4.75, -14.5], [4.75, -14.5]]) {
  const l = new THREE.PointLight(0xf1f3ea, 14, 13, 1.4);
  l.position.set(x, SH - 0.4, z);
  scene.add(l);
  storeLights.push(l);
}

// Shelving with stocked generic products (one instanced mesh for all items).
const shelfMat = lam(0x9a968c);
const items = [];
const LEVELS = [0.12, 0.55, 0.98, 1.41];
for (const sx of [-6.5, -3, 3, 6.5]) {
  const z0 = -27, z1 = -15, len = z1 - z0, zc = (z0 + z1) / 2;
  const run = [box(1.1, 0.12, len, sx, 0, zc, lam(0x55524b)), box(0.08, 1.9, len, sx, 0, zc, shelfMat, false), ...LEVELS.map((y) => box(1.0, 0.04, len, sx, y, zc, shelfMat, false))];
  for (let b = 0; b < 4; b++) swaps.push(['shelf', b ? [] : run, sx, 0, z0 + 1.5 + b * 3, 0, 1]); // four 3 m bays per run
  for (const side of [-1, 1]) {
    for (const y of LEVELS) {
      let z = z0 + 0.1;
      while (z < z1 - 0.3) {
        const w = 0.18 + rand() * 0.22, h = 0.16 + rand() * 0.22, d = 0.28 + rand() * 0.12;
        if (rand() > 0.08) items.push({ x: sx + side * (0.06 + d / 2), y: y + 0.04 + h / 2, z: z + w / 2, w, h, d, c: PRODUCT_COLORS[Math.floor(rand() * PRODUCT_COLORS.length)] });
        z += w + 0.03;
      }
    }
  }
}
const products = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), lam(0xffffff), items.length);
const mtx = new THREE.Matrix4(), col = new THREE.Color();
items.forEach((it, i) => {
  mtx.compose(new THREE.Vector3(it.x, it.y, it.z), new THREE.Quaternion(), new THREE.Vector3(it.d, it.h, it.w));
  products.setMatrixAt(i, mtx);
  products.setColorAt(i, col.set(it.c));
});
scene.add(products);

// Checkout counter by the windows.
swaps.push(['checkout', [box(4, 1, 0.9, -6, 0, -12.6, lam(C.beige)), box(0.5, 0.35, 0.4, -7, 1, -12.6, lam(0x303235), false)], -6, 0, -12.6, 0, 1]);
box(0.3, 0.2, 0.05, -7, 1.3, -12.78, glow(0x3c6b62), false); // register screen, system-teal accent

// ---------- back room: x -5..5, z -38..-30 ----------
const RH = 3;
const roomWall = lam(0xffffff, { map: canvasTex(32, 32, speckle('#6f6450', ['#75694f', '#655b48'], 80), 6, 2) });
wall('z', -5, -38, -30, RH, 0.3, roomWall);
wall('z', 5, -38, -30, RH, 0.3, roomWall, [[-35.4, -33.4, 0, 2.3]]); // doorway to the service corridor
wall('x', -38, -5, 5, RH, 0.3, roomWall);
plane(9.8, 7.8, 0, 0.012, -34, lam(0xffffff, { map: canvasTex(32, 32, (g) => {
  for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#4a3220' : '#563a25'; g.fillRect(0, i * 4, 32, 4); }
  g.fillStyle = '#2e1f14'; for (let i = 0; i < 8; i++) g.fillRect(((i * 13) % 32), i * 4, 1, 4);
}, 4, 4) }));
const roomCeil = plane(9.8, 7.8, 0, RH - 0.01, -34, lam(0x4a4438));
roomCeil.rotation.x = Math.PI / 2;
box(10.6, 0.3, 8.6, 0, RH, -34, lam(0x2a2a2c), false);

// Table with a red plaid cloth.
const plaid = canvasTex(32, 32, (g) => {
  g.fillStyle = '#8e2a22'; g.fillRect(0, 0, 32, 32);
  g.globalAlpha = 0.45; g.fillStyle = '#3b0f0c';
  for (let i = 0; i < 32; i += 8) { g.fillRect(i, 0, 3, 32); g.fillRect(0, i, 32, 3); }
  g.globalAlpha = 0.35; g.fillStyle = '#e8d9b5';
  for (let i = 4; i < 32; i += 8) { g.fillRect(i, 0, 1, 32); g.fillRect(0, i, 32, 1); }
}, 3, 2);
const woodMat = lam(C.wood);
for (const [dx, dz] of [[-0.75, -0.45], [0.75, -0.45], [-0.75, 0.45], [0.75, 0.45]]) box(0.08, 0.74, 0.08, dx, 0, -34 + dz, woodMat, false);
box(1.8, 0.04, 1.1, 0, 0.74, -34, lam(0xffffff, { map: plaid }));
colliders.push({ minX: -0.95, maxX: 0.95, minZ: -34.6, maxZ: -33.4 });
for (const side of [-1, 1]) box(1.8, 0.35, 0.02, 0, 0.42, -34 + side * 0.56, lam(0xffffff, { map: plaid }), false); // drape
for (const side of [-1, 1]) box(0.02, 0.35, 1.1, side * 0.91, 0.42, -34, lam(0xffffff, { map: plaid }), false);
// Two plain chairs.
for (const side of [-1, 1]) {
  const cz = -34 + side * 1.0;
  box(0.45, 0.04, 0.45, 0, 0.45, cz, woodMat);
  for (const [dx, dz] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) box(0.04, 0.45, 0.04, dx, 0, cz + dz, woodMat, false);
  box(0.45, 0.5, 0.04, 0, 0.49, cz + side * 0.21, woodMat, false);
}
// Packaged groceries on the table.
for (const [x, z, w, h, d, c] of [[-0.5, -34.2, 0.22, 0.3, 0.08, '#c9b98f'], [-0.2, -34.25, 0.18, 0.24, 0.07, '#5d6b4a'], [0.35, -33.9, 0.3, 0.12, 0.2, '#a8823c']]) {
  box(w, h, d, x, 0.78, z, lam(c), false);
}
for (const [x, z, c] of [[0.1, -34.2, '#8a3b33'], [0.22, -34.3, '#6c7a86'], [0.55, -34.25, '#8a3b33']]) {
  const can = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.12, 8), lam(c));
  can.position.set(x, 0.84, z);
  scene.add(can);
}
// Cabinet against the back wall, with boxes.
swaps.push(['cabinet', [box(2.6, 1.6, 0.5, -2.8, 0, -37.6, lam(C.woodDark))], -2.8, 0, -37.6, 0, 1]);
for (let i = 0; i < 6; i++) box(0.3, 0.25, 0.3, -3.8 + i * 0.38, 1.6, -37.6, lam(PRODUCT_COLORS[(i * 5) % PRODUCT_COLORS.length]), false);
// Hanging green-shaded lamp: the only warm light in the room.
box(0.02, 0.95, 0.02, 0, RH - 0.95, -34, lam(0x111111), false);
const shade = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.26, 10, 1, true), lam(0x3f5a3a, { side: THREE.DoubleSide }));
shade.position.set(0, RH - 1.05, -34);
scene.add(shade);
const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 4), glow(0xffe0a8));
bulb.position.set(0, RH - 1.16, -34);
scene.add(bulb);
const lampLight = new THREE.PointLight(0xffc27a, 6, 8, 1.6);
lampLight.position.set(0, RH - 1.25, -34);
scene.add(lampLight);

// ---------- service districts (spec §4): corridor x 5..18, office x 18..28, warehouse x 28..44 ----------
function wallSign(text, sub, x, y, z, ry, w = 1.8, h = 0.32) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: signTex(text, sub, '#1c1d1a', '#d9cfae', 384, 68), fog: true }));
  m.position.set(x, y, z);
  m.rotation.y = ry;
  scene.add(m);
}
function lid(w, d, x, y, z, mat) { const m = plane(w, d, x, y, z, mat); m.rotation.x = Math.PI / 2; }
const DOOR = [[-35.4, -33.4, 0, 2.3]]; // every district door sits on the corridor's line
const tile = (a, b, n) => lam(0xffffff, { map: canvasTex(16, 16, (g) => {
  g.fillStyle = a; g.fillRect(0, 0, 16, 16); g.fillStyle = b; g.fillRect(0, 0, 8, 8); g.fillRect(8, 8, 8, 8);
}, n[0], n[1]) });
wallSign('SERVICE CORRIDOR', 'STAFF ONLY', 4.83, 2.6, -34.4, -Math.PI / 2);

// Corridor: narrow, low, one tired tube.
const CH = 2.8;
const corrWall = lam(0xffffff, { map: canvasTex(32, 32, speckle('#7c7666', ['#837d6c', '#716b5c'], 70), 8, 2) });
wall('x', -35.6, 5, 18, CH, 0.2, corrWall);
wall('x', -33.2, 5, 18, CH, 0.2, corrWall);
plane(13, 2.4, 11.5, 0.012, -34.4, tile('#9b9684', '#8a8574', [13, 2]));
lid(13, 2.4, 11.5, CH - 0.01, -34.4, lam(0x5a574e));
box(13.4, 0.3, 2.8, 11.5, CH, -34.4, lam(0x2a2a2c), false);
for (const x of [8, 15]) box(1.6, 0.05, 0.3, x, CH - 0.06, -34.4, glow(C.fluoro), false);
const corrLight = new THREE.PointLight(0xe8ecdf, 4, 9, 1.5);
corrLight.position.set(11.5, CH - 0.3, -34.4);
scene.add(corrLight);
box(0.5, 1.2, 0.3, 12, 0, -35.35, lam(0x6a3b30)); // fire-hose cabinet
box(0.36, 0.2, 0.02, 12, 1.25, -35.19, glow(0x8a2a22), false);

// Office: x 18..28, z -40..-29. Desks are rebuilt from the agents (see buildDistricts).
const OH = 3;
const officeWall = lam(0xffffff, { map: canvasTex(32, 32, speckle('#8a8a7c', ['#909083', '#808072'], 70), 6, 2) });
wall('z', 18, -40, -29, OH, 0.3, officeWall, DOOR);
wall('z', 28, -40, -29, OH, 0.3, officeWall, DOOR);
wall('x', -40, 18, 28, OH, 0.3, officeWall);
wall('x', -29, 18, 28, OH, 0.3, officeWall);
plane(9.8, 10.8, 23, 0.012, -34.5, tile('#4a5257', '#424a4f', [8, 8])); // carpet tiles
lid(9.8, 10.8, 23, OH - 0.01, -34.5, lam(0xffffff, { map: canvasTex(16, 16, speckle('#bdb8a8', ['#a8a393', '#c6c1b1'], 40), 8, 8) }));
box(10.6, 0.3, 11.6, 23, OH, -34.5, lam(0x2a2a2c), false);
for (const x of [20.5, 25.5]) box(0.6, 0.06, 2.4, x, OH - 0.08, -34.4, glow(C.fluoro), false);
const officeLight = new THREE.PointLight(0xeef0e6, 7, 12, 1.4);
officeLight.position.set(23, OH - 0.4, -34.4);
scene.add(officeLight);
box(0.5, 1.3, 0.6, 27.4, 0, -39.4, lam(0x4d5157)); // filing cabinet
box(0.45, 1.1, 0.45, 18.5, 0, -29.5, lam(0x2f4034)); // potted plant stand-in
wallSign('OFFICE', 'AGENTS AT WORK', 17.83, 2.55, -34.4, -Math.PI / 2);

// Warehouse: x 28..44, z -46..-24, high and cold. Cartons on the pallets are the real backups.
const WH = 5.5;
const whWall = lam(0xffffff, { map: canvasTex(32, 32, speckle('#5f6266', ['#666a6e', '#585b5f'], 90), 8, 3) });
wall('z', 44, -46, -24, WH, 0.3, whWall);
wall('x', -46, 28, 44, WH, 0.3, whWall);
wall('x', -24, 28, 44, WH, 0.3, whWall);
wall('z', 28, -46, -40, WH, 0.3, whWall); // the office wall covers x=28 from -40 to -29
wall('z', 28, -29, -24, WH, 0.3, whWall);
box(0.3, WH - OH, 11, 28, OH, -34.5, whWall, false); // above the office roof
plane(15.8, 21.8, 36, 0.012, -35, lam(0xffffff, { map: canvasTex(32, 32, speckle('#6a6862', ['#5f5d58', '#74726b'], 120), 6, 8) }));
lid(15.8, 21.8, 36, WH - 0.01, -35, lam(0x3a3c3f));
box(16.6, 0.3, 22.6, 36, WH, -35, lam(0x2a2a2c), false);
for (const z of [-41, -29]) box(15, 0.04, 0.12, 36, 0.013, z + (z < -35 ? 2 : -2), glow(0x8a7a2a), false); // aisle lines
for (const [x, z] of [[32, -35], [40, -35]]) {
  box(0.02, 1.2, 0.02, x, WH - 1.2, z, lam(0x111111), false);
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.3, 10, 1, true), lam(0x3a3d40, { side: THREE.DoubleSide }));
  cone.position.set(x, WH - 1.3, z);
  scene.add(cone);
  const l = new THREE.PointLight(0xffd9a0, 12, 16, 1.5);
  l.position.set(x, WH - 1.5, z);
  scene.add(l);
}
const PALLETS = [[31, -43.5], [34.5, -43.5], [38, -43.5], [41.5, -43.5], [31, -26.5], [34.5, -26.5], [38, -26.5], [41.5, -26.5]];
for (const [x, z] of PALLETS) swaps.push(['pallet', [box(1.35, 0.15, 1.35, x, 0, z, lam(C.wood))], x, 0, z, 0, [1.125, 1.2, 1.35]]);
box(2.6, 2.2, 0.15, 43.85, 0, -35, lam(0x4a4d52), false); // roll-up door, shut
wallSign('WAREHOUSE', 'DATABASE BACKUPS', 27.83, 2.55, -34.4, -Math.PI / 2);

// ---------- project interiors (spec §22, interior.js): one building, off the map, furnished per project ----------
const OX = ORIGIN.x, OZ = ORIGIN.z, IH = 3;
const iwall = (axis, fixed, a, b, gaps = []) => wall(axis, axis === 'x' ? OZ + fixed : OX + fixed, (axis === 'x' ? OX : OZ) + a, (axis === 'x' ? OX : OZ) + b, IH, 0.2,
  interiorWall, gaps.map(([s0, e0, sill, head]) => [(axis === 'x' ? OX : OZ) + s0, (axis === 'x' ? OX : OZ) + e0, sill, head]));
const interiorWall = lam(0xffffff, { map: canvasTex(32, 32, speckle('#8c8878', ['#928e7e', '#848070'], 70), 6, 2) });
{
  const lobby = ROOMS[0], north = ROOMS.filter((r) => r.side > 0), south = ROOMS.filter((r) => r.side < 0);
  const door = (r) => { const c = (r.x0 + r.x1) / 2; return [c - 0.8, c + 0.8, 0, 2.3]; };
  iwall('z', lobby.x0, lobby.z0, lobby.z1); // exit door is drawn on it; walking into it leaves
  iwall('x', lobby.z1, lobby.x0, lobby.x1);
  iwall('x', lobby.z0, lobby.x0, lobby.x1);
  iwall('x', HALL.z1, HALL.x0, HALL.x1, north.map(door));
  iwall('x', HALL.z0, HALL.x0, HALL.x1, south.map(door));
  iwall('z', HALL.x1, HALL.z0, HALL.z1);
  for (const r of north) { iwall('z', r.x0, r.z0, r.z1); iwall('x', r.z1, r.x0, r.x1); }
  iwall('z', north.at(-1).x1, north.at(-1).z0, north.at(-1).z1);
  for (const r of south) { iwall('z', r.x0, r.z0, r.z1); iwall('x', r.z0, r.x0, r.x1); }
  iwall('z', south.at(-1).x1, south.at(-1).z0, south.at(-1).z1);
  // the lobby joins the hall between the first rooms' side walls (x = 0), which close its east side
  plane(30, 14, OX + 8, 0.012, OZ, lam(0xffffff, { map: canvasTex(16, 16, (g) => {
    g.fillStyle = '#7d7a6e'; g.fillRect(0, 0, 16, 16); g.fillStyle = '#737064'; g.fillRect(0, 0, 8, 8); g.fillRect(8, 8, 8, 8);
  }, 24, 12) }));
  lid(30, 14, OX + 8, IH - 0.01, OZ, lam(0xffffff, { map: canvasTex(16, 16, speckle('#b8b3a3', ['#a6a191', '#c2bdad'], 40), 16, 8) }));
  for (const r of ROOMS) box(0.5, 0.05, 1.6, OX + (r.x0 + r.x1) / 2, IH - 0.07, OZ + (r.z0 + r.z1) / 2, glow(C.fluoro), false);
  for (const x of [5.5, 11, 16.5]) box(1.6, 0.05, 0.4, OX + x, IH - 0.07, OZ, glow(C.fluoro), false);
  for (const [x, z] of [[-3, 0], [5.5, 0], [16.5, 0]]) {
    const l = new THREE.PointLight(0xeef0e6, 8, 11, 1.3);
    l.position.set(OX + x, IH - 0.4, OZ + z);
    scene.add(l);
  }
  box(0.08, 2.2, 1.2, OX + EXIT.x + 0.12, 0, OZ + EXIT.z, lam(0x3b281a), false); // the way out
  box(0.02, 0.18, 0.5, OX + EXIT.x + 0.17, 2.35, OZ + EXIT.z, glow(0x6fa860), false); // EXIT light
  wallSign('EXIT', 'BACK TO PROJECT ROW', OX + EXIT.x + 0.2, 2.6, OZ + EXIT.z, Math.PI / 2, 1.4, 0.26);
  for (const r of ROOMS.slice(1)) wallSign(r.name, null, OX + (r.x0 + r.x1) / 2, 2.55, OZ + (r.side > 0 ? HALL.z1 - 0.12 : HALL.z0 + 0.12), r.side > 0 ? Math.PI : 0, 1.9, 0.26);
}

// A notice board: title and lines (with an optional coloured dot each), or an honest empty state.
function boardTex(title, lines, empty) {
  // Large type: the world renders at a third of screen resolution, so small text turns to mush.
  return canvasTex(768, 512, (g, w, h) => {
    g.fillStyle = '#1b1c1a'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#4a4636'; g.lineWidth = 8; g.strokeRect(4, 4, w - 8, h - 8);
    g.fillStyle = '#e8dcb4'; g.font = 'bold 46px monospace'; g.textBaseline = 'top'; g.fillText(title, 26, 20, w - 52);
    g.font = '34px monospace';
    if (!lines.length) { g.fillStyle = '#8a8470'; g.fillText(empty ?? '—', 26, 96, w - 52); return; }
    lines.slice(0, 9).forEach((l, i) => {
      const y = 90 + i * 44, item = typeof l === 'string' ? { text: l } : l;
      if (item.color != null) { g.fillStyle = '#' + item.color.toString(16).padStart(6, '0'); g.fillRect(26, y + 6, 22, 22); }
      g.fillStyle = '#d8ceac'; g.fillText(item.text, item.color != null ? 62 : 26, y, w - (item.color != null ? 88 : 52));
    });
  });
}
const interiorGroup = new THREE.Group();
scene.add(interiorGroup);
let interiorColliders = [];
let debugAgents = null; // smoke runs only, set through __liminalDebug.agents
let interiorFigures = []; // agents standing inside, animated while they work
function iBox(w, h, d, lx, y, lz, mat, solid = false) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(OX + lx, y + h / 2, OZ + lz);
  interiorGroup.add(m);
  if (solid) interiorColliders.push({ minX: OX + lx - w / 2, maxX: OX + lx + w / 2, minZ: OZ + lz - d / 2, maxZ: OZ + lz + d / 2 });
  return m;
}
function iBoard(r, title, lines, empty, at = null) {
  const back = r.side > 0 ? r.z1 - 0.12 : r.side < 0 ? r.z0 + 0.12 : r.z1 - 0.12;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2.85, 1.9), new THREE.MeshBasicMaterial({ map: boardTex(title, lines, empty), fog: true }));
  m.position.set(OX + (at ?? (r.x0 + r.x1) / 2), 1.65, OZ + back);
  m.rotation.y = r.side < 0 ? 0 : Math.PI; // faces back toward the hall (lobby: faces south)
  interiorGroup.add(m);
}
function iProp(name, lx, lz, ry, y = 0) { const o = prop(name, OX + lx, y, OZ + lz, ry); if (o) interiorGroup.add(o); return o; }
let interiorProject = null;
function buildInterior(w) {
  clearGroup(interiorGroup);
  interiorColliders = [];
  interiorProject = w.project;
  const c = roomContents(w), R = Object.fromEntries(ROOMS.map((r) => [r.key, r]));
  const mid = (r) => [(r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2];

  iBoard(R.lobby, c.lobby.title, c.lobby.lines);
  iBox(2.4, 1.0, 0.7, -3, 0, -1.6, lam(C.beige), true); // reception desk

  const [dx, dz] = mid(R.dev), [ax, az] = mid(R.arch), [rx, rz] = mid(R.research), [lx, lz] = mid(R.lab);
  const [mx, mz] = mid(R.meeting), [sx, sz] = mid(R.release);
  iBoard(R.dev, 'TASKS', c.dev.tasks, c.dev.empty);
  const atDesk = c.dev.agents.filter((a) => a.room === 'dev');
  if (!atDesk.length) { // an empty desk: nobody is working here now
    if (!iProp('desk', dx, dz - 0.6, Math.PI)) iBox(1.4, 0.76, 0.7, dx, 0, dz - 0.6, lam(0x6b5a45));
    interiorColliders.push({ minX: OX + dx - 0.7, maxX: OX + dx + 0.7, minZ: OZ + dz - 0.95, maxZ: OZ + dz - 0.25 });
  }
  atDesk.slice(0, 2).forEach((a, i) => {
    const x = dx + (i ? 1.3 : -1.3), z = dz - 0.6;
    if (!iProp('desk', x, z, Math.PI)) iBox(1.4, 0.06, 0.7, x, 0.72, z, lam(0x6b5a45));
    iProp('monitor', x, z + 0.18, Math.PI, 0.76); // on the desk top, not under it
    iBox(0.54, 0.34, 0.01, x, 1.07, z + 0.18 - 0.036, glow(0x5fb3a6));
    interiorColliders.push({ minX: OX + x - 0.7, maxX: OX + x + 0.7, minZ: OZ + z - 0.35, maxZ: OZ + z + 0.35 });
  });
  // Where each room's worker stands (local x, z, facing): at the desk, bench, table or shelves.
  const spots = { dev: [[dx - 1.3, dz + 0.05, Math.PI], [dx + 1.3, dz + 0.05, Math.PI]], lab: [[lx, lz - 0.2, Math.PI]], research: [[rx, rz + 0.25, Math.PI]],
    arch: [[ax, az, Math.PI / 2]], release: [[sx - 0.4, sz + 0.8, -Math.PI / 2]], meeting: [[mx - 0.6, mz - 0.5, 0], [mx + 0.6, mz - 0.5, 0]] };
  const used = {};
  interiorFigures = [];
  for (const a of c.dev.agents) {
    const list = spots[a.room] ?? spots.dev, n = used[a.room] = (used[a.room] ?? 0) + 1;
    const [x, z, ry] = list[(n - 1) % list.length];
    const fig = makeFigure(SHIRTS[(a.name.length * 5) % SHIRTS.length]);
    fig.position.set(OX + x + (n > list.length ? 0.5 : 0), 0, OZ + z); fig.rotation.y = ry;
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: signTex(`${a.name.toUpperCase()} · ${a.doing}`, null, '#14161a', a.status === 'waiting_approval' ? '#f0dca8' : '#8fd1c4', 384, 64), fog: true }));
    label.scale.set(1.8, 0.3, 1); label.position.y = 2.05; fig.add(label);
    interiorGroup.add(fig);
    interiorFigures.push({ fig, working: a.status !== 'waiting_approval' });
  }

  iBoard(R.arch, 'PROJECT FOLDER', c.arch.entries.slice(0, 11).map((e) => (e.type === 'dir' ? `${e.name}/` : e.name)).concat(c.arch.more ? [`+ ${c.arch.more} more`] : []), c.arch.empty);
  for (const side of [-1, 1]) iBox(0.5, 1.8, 3.4, ax + side * 2.2, 0, az, lam(0x9a968c), true); // shelving
  c.arch.entries.forEach((e, i) => {
    const side = i % 2 ? 1 : -1, k = Math.floor(i / 2), level = k % 4, slot = Math.floor(k / 4);
    const big = e.type === 'dir', s = big ? 0.36 : 0.24;
    iBox(s, s, s, ax + side * 2.2, 0.15 + level * 0.42, az - 1.4 + slot * 0.5, lam(big ? '#a8823c' : PRODUCT_COLORS[(e.name.length * 7) % PRODUCT_COLORS.length]));
  });

  iBoard(R.research, 'READ AND SEARCHED', c.research.lines, c.research.empty);
  iBox(1.6, 0.74, 0.9, rx, 0, rz - 0.5, lam(C.wood), true);
  iBox(0.06, 0.4, 0.06, rx + 0.5, 0.74, rz - 0.5, lam(0x111111));
  iBox(0.3, 0.12, 0.3, rx + 0.5, 1.12, rz - 0.5, lam(0x3f5a3a));

  iBoard(R.lab, 'LAST TEST RUN', [c.lab.line], null, lx - 0.9);
  iBox(0.7, 0.7, 0.15, lx + 1.6, 1.3, R.lab.z1 - 0.2, lam(0x2a2b2e)); // signal housing
  iBox(0.5, 0.5, 0.05, lx + 1.6, 1.4, R.lab.z1 - 0.3, glow(c.lab.color));
  iBox(3.4, 0.9, 0.8, lx, 0, lz - 0.9, lam(0xb8b4a8), true); // bench

  iBoard(R.meeting, 'GOALS', c.meeting.goals, c.meeting.empty);
  iBox(2.2, 0.74, 1.1, mx, 0, mz + 0.4, lam(C.woodDark), true);

  const [ox, oz] = mid(R.docs);
  iBoard(R.docs, 'DOCUMENTATION', c.docs.lines, c.docs.empty);
  iBox(0.6, 1.3, 0.6, ox + 2.2, 0, oz + 1.2, lam(0x4d5157), true); // filing cabinet

  const rel = c.release;
  iBoard(R.release, 'RELEASE', rel.isRepo ? [`branch ${rel.branch}`, `${rel.changed} uncommitted change${rel.changed === 1 ? '' : 's'}`, ...rel.commits] : [], rel.empty);
  iBox(1.2, 0.9, 0.8, sx - 1.6, 0, sz + 0.8, lam(0x4a4d52), true); // shipping crate
}

let interiorBusy = false, interiorAgain = false, inside = null;
async function refreshInterior() {
  if (!inside || !api) return;
  if (interiorBusy) { interiorAgain = true; return; }
  interiorBusy = true;
  try { const w = await api.call('projectWorkspace', inside.projectId); if (debugAgents) w.agents = debugAgents; if (inside) buildInterior(w); } catch (e) { linkEl.textContent = `Project data error: ${e.message}`; }
  interiorBusy = false;
  if (interiorAgain) { interiorAgain = false; setTimeout(refreshInterior, 1500); } // reading git on every event would be wasteful
}
function enterProject(front) {
  inside = { front, projectId: front.project.id };
  player.x = OX + EXIT.x + 1.2; player.z = OZ + EXIT.z; player.yaw = -Math.PI / 2; // facing into the building
  refreshInterior();
}
function leaveProject() {
  const d = doorOf(inside.front);
  inside = null; interiorProject = null;
  clearGroup(interiorGroup); interiorColliders = []; interiorFigures = [];
  player.x = d.x; player.z = d.z - 1.3; player.yaw = 0; // on the pavement, back to the door
}

// Data-driven pieces of the districts, rebuilt like the project row.
const districtGroup = new THREE.Group();
scene.add(districtGroup);
let districtColliders = [];
function clearGroup(g) {
  const free = (m) => {
    if (m.userData.shared) return; // a prop clone: its template keeps the GPU resources
    if (m.geometry) { m.geometry.dispose(); m.material.map?.dispose(); m.material.dispose(); }
    m.children.forEach(free); // a figure is a group of meshes
  };
  g.children.forEach(free);
  g.clear();
}
function dBox(w, h, d, x, y, z, mat, solid = false) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y + h / 2, z);
  districtGroup.add(m);
  if (solid) districtColliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
  return m;
}
const CARTON = ['#a8823c', '#9a7a48', '#b58f52', '#8f6f3c'];
function buildDistricts(agents, tasks, backups) {
  clearGroup(districtGroup);
  districtColliders = [];
  agents.slice(0, DESKS.length).forEach((a, i) => {
    const [x, z] = DESKS[i], face = z < -34.4 ? 1 : -1; // desks face the walkway
    const scr = screenFor(a, tasks);
    const ry = face > 0 ? 0 : Math.PI, mz = z - face * 0.18;
    const desk = prop('desk', x, 0, z, ry), monitor = prop('monitor', x, 0.76, mz, ry), chair = prop('chair', x, 0, z + face * 0.75, ry);
    if (desk && monitor && chair) {
      districtGroup.add(desk, monitor, chair);
      districtColliders.push({ minX: x - 0.7, maxX: x + 0.7, minZ: z - 0.35, maxZ: z + 0.35 });
      dBox(0.54, 0.34, 0.01, x, 1.07, mz + face * 0.036, glow(scr.color)); // the live screen
    } else {
      dBox(1.4, 0.06, 0.7, x, 0.72, z, lam(0x6b5a45), true);
      for (const dx of [-0.62, 0.62]) dBox(0.06, 0.72, 0.6, x + dx, 0, z, lam(0x3a3c3f));
      dBox(0.62, 0.42, 0.06, x, 0.98, mz, lam(0x1c1d1f)); // monitor
      dBox(0.08, 0.2, 0.08, x, 0.78, mz, lam(0x1c1d1f));
      dBox(0.54, 0.34, 0.01, x, 1.02, mz + face * 0.035, glow(scr.color));
      dBox(0.5, 0.45, 0.5, x, 0, z + face * 0.75, lam(0x2b2d30)); // chair
    }
    const label = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.24), new THREE.MeshBasicMaterial({
      map: signTex(`${a.name.toUpperCase()} · ${scr.label}`, null, '#14161a', scr.state === 'idle' ? '#a8a08a' : '#8fd1c4', 384, 64), fog: true }));
    label.position.set(x, 1.65, mz);
    if (face < 0) label.rotation.y = Math.PI;
    districtGroup.add(label);
  });
  const { cartons, overflow } = cartonLayout(backups.length, { pallets: PALLETS });
  for (const c of cartons) dBox(0.6, 0.6, 0.6, c.x, c.y, c.z, lam(CARTON[c.i % CARTON.length]));
  const count = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.4), new THREE.MeshBasicMaterial({
    map: signTex(`${backups.length} BACKUP${backups.length === 1 ? '' : 'S'}`, overflow ? `${overflow} NOT SHOWN` : (backups[0] ? `NEWEST ${new Date(backups[0].createdAt).toLocaleDateString()}` : 'NONE YET'), '#1c1d1a', '#d9cfae', 384, 68), fog: true }));
  count.position.set(43.83, 3, -35);
  count.rotation.y = -Math.PI / 2;
  districtGroup.add(count);
}

// ---------- project row: one storefront per registered project ----------
// Rebuilt from kernel state whenever a project or task changes.
let storefronts = [];
const rowGroup = new THREE.Group();
scene.add(rowGroup);
let rowColliders = [];
const FRONT_COLORS = ['#8f8775', '#5c5f5a', '#94443a', '#4f5e45', '#a89c80', '#5a4a40'];
const BUSY = new Set(['queued', 'running', 'verifying']);

function rowBox(w, h, d, x, y, z, mat, solid = false) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y + h / 2, z);
  rowGroup.add(m);
  if (solid) rowColliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
}

// A construction site in front of each storefront that has a goal (spec §14). Pieces are added
// cumulatively by stage; a blocked goal keeps its real stage and gets barriers and a red light.
const SITE = { slab: lam(0x6d6a64), post: lam(0x8a7a5a), steel: lam(0x4d5560), wall: lam(0x9a9284), roof: lam(0x2a2b2e),
  fence: lam(0xb89a4a), barrier: lam(0xa8392e), pallet: lam(0x7a5f3c) };
function buildSite(x, goal) {
  const st = stageFor(goal);
  if (!st) return;
  const order = ['planning', 'foundation', 'frame', 'walls', 'inspection', 'finished'];
  const at = (stage) => order.indexOf(st.stage) >= order.indexOf(stage);
  const cx = x - 1.15, cz = 12.4, w = 4.3, d = 3.4, z0 = cz - d / 2, z1 = cz + d / 2, x0 = cx - w / 2, x1 = cx + w / 2;
  if (st.stage !== 'finished') {
    const rail = st.maintenance ? SITE.barrier : SITE.fence;
    rowBox(w, 0.6, 0.06, cx, 0, z0, rail, true); // front
    rowBox(0.06, 0.6, d, x0, 0, cz, rail, true); // left
    rowBox(0.06, 0.6, d, x1, 0, cz, rail, true); // right
  }
  for (const [px, pz] of [[x0 + 0.2, z0 + 0.2], [x1 - 0.2, z0 + 0.2], [x0 + 0.2, z1 - 0.2], [x1 - 0.2, z1 - 0.2]]) {
    if (!at('frame')) rowBox(0.08, 0.5, 0.08, px, 0, pz, SITE.post); // survey stakes
  }
  if (st.stage === 'planning') rowBox(1.2, 0.8, 0.06, cx, 0.6, cz, SITE.slab); // planning board
  if (at('foundation')) {
    rowBox(w - 0.5, 0.15, d - 0.5, cx, 0, cz, SITE.slab);
    if (!at('finished')) rowBox(0.9, 0.35, 0.7, x1 - 0.75, 0.15, z1 - 0.6, SITE.pallet); // material stack
  }
  const top = 2.6, ix0 = x0 + 0.4, ix1 = x1 - 0.4, iz0 = z0 + 0.4, iz1 = z1 - 0.4;
  if (at('frame')) {
    for (const [px, pz] of [[ix0, iz0], [ix1, iz0], [ix0, iz1], [ix1, iz1]]) rowBox(0.14, top, 0.14, px, 0.15, pz, SITE.steel, true);
    rowBox(ix1 - ix0, 0.12, 0.14, cx, top, iz0, SITE.steel);
    rowBox(ix1 - ix0, 0.12, 0.14, cx, top, iz1, SITE.steel);
  }
  if (at('walls')) {
    rowBox(ix1 - ix0, top - 0.15, 0.1, cx, 0.15, iz1, SITE.wall); // back
    rowBox(0.1, top - 0.15, iz1 - iz0, ix0, 0.15, cz, SITE.wall); // left
    if (!at('inspection')) for (const px of [ix0 - 0.25, cx, ix1 + 0.25]) rowBox(0.05, top + 0.4, 0.05, px, 0, iz0 - 0.25, SITE.post); // scaffold
  }
  if (at('inspection')) {
    rowBox(0.1, top - 0.15, iz1 - iz0, ix1, 0.15, cz, SITE.wall);
    rowBox(ix1 - ix0 + 0.3, 0.15, iz1 - iz0 + 0.3, cx, top, cz, SITE.roof);
    rowBox((ix1 - ix0) * 0.35, top - 0.15, 0.1, ix0 + (ix1 - ix0) * 0.175, 0.15, iz0, SITE.wall);
    rowBox((ix1 - ix0) * 0.35, top - 0.15, 0.1, ix1 - (ix1 - ix0) * 0.175, 0.15, iz0, SITE.wall);
    rowBox(0.8, 0.5, 0.05, cx, 1.1, iz0 - 0.06, glow(st.stage === 'finished' ? 0x8a6a3a : 0x2a2c2e)); // window over the doorway
  }
  // Work light: amber while building, red for maintenance, none once finished.
  if (st.stage !== 'finished') rowBox(0.25, 0.12, 0.12, x1 - 0.2, 0.9, z0, glow(st.maintenance ? 0xe05040 : 0xffc870));
  const title = goal.title.length > 22 ? goal.title.slice(0, 21) + '…' : goal.title;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.45),
    new THREE.MeshBasicMaterial({ map: signTex(title.toUpperCase(), st.sub || st.stage.toUpperCase(), st.maintenance ? '#3a1a16' : '#22231f', st.maintenance ? '#f0b0a0' : '#efe2bd'), fog: true }));
  sign.position.set(cx - 0.6, 1.25, z0 - 0.05);
  sign.rotation.y = Math.PI;
  rowGroup.add(sign);
}

function buildProjectRow(projects, goals = []) {
  for (const m of rowGroup.children) {
    m.geometry.dispose();
    m.material.map?.dispose();
    m.material.dispose();
  }
  rowGroup.clear();
  rowColliders = [];
  storefronts = [];
  const n = projects.length, spacing = 8.5;
  projects.forEach((p, i) => {
    const x = -((n - 1) * spacing) / 2 + i * spacing, zFront = 16, depth = 6, w = 7, h = 4;
    rowBox(w, h, depth, x, 0, zFront + depth / 2, lam(FRONT_COLORS[i % FRONT_COLORS.length]), true);
    rowBox(w + 0.3, 0.3, depth + 0.3, x, h, zFront + depth / 2, lam(0x222224));
    // Window: lit amber when the folder changed in the last week, dark otherwise.
    const lit = p.active;
    const task = p.lastTask?.status;
    rowBox(4, 1.8, 0.05, x - 0.9, 0.8, zFront - 0.03, glow(lit ? 0x8a6a3a : 0x101214));
    rowBox(1.1, 2.2, 0.05, x + 2.3, 0, zFront - 0.03, glow(lit ? 0x3a2c18 : 0x0b0c0d));
    // Door lamp: teal while an agent works here, amber when the folder is active.
    if (BUSY.has(task) || task === 'waiting_approval') rowBox(0.3, 0.08, 0.12, x + 2.3, 2.35, zFront - 0.1, glow(0x5fb3a6));
    else if (lit) rowBox(0.3, 0.08, 0.12, x + 2.3, 2.35, zFront - 0.1, glow(0xffd39a));
    const sub = p.missing ? 'FOLDER MISSING'
      : BUSY.has(task) ? 'AGENT WORKING'
        : task === 'waiting_approval' ? 'WAITING FOR APPROVAL'
          : lit ? 'ACTIVE THIS WEEK' : 'QUIET';
    const label = p.name.length > 18 ? p.name.slice(0, 17) + '…' : p.name;
    const s = new THREE.Mesh(
      new THREE.PlaneGeometry(5.5, 0.9),
      new THREE.MeshBasicMaterial({ map: signTex(label.toUpperCase(), sub, lit ? '#2b2a26' : '#17181a', lit ? '#efe2bd' : '#6b675c'), fog: true }),
    );
    s.position.set(x, 3.3, zFront - 0.04);
    s.rotation.y = Math.PI;
    rowGroup.add(s);
    storefronts.push({ x, z: zFront, project: p });
    buildSite(x, siteGoal(goals, p.id));
  });
}

// ---------- the Inspector agent, placed by its real state ----------
// Idle: sitting out of the way in the back room. Working: at the door of the project it inspects.
// One figure per agent: the Inspector (teal shirt), Claude (rust) and, once a swarm has run, its roles.
const SHIRTS = [0x3f5c5a, 0x8a4a32, 0x4a4f7a, 0x6a5a2e, 0x5a3f5c, 0x3f5a3a];
const IDLE_SPOTS = [[1.4, -35.2, -0.6], [-1.4, -35.0, 0.6], [0, -36.5, 0], [3.2, -34.6, -1.3], [-3.3, -35.6, 1.3], [3.6, -36.6, -0.8]];
const figures = new Map();
function makeFigure(shirt) {
  const fig = new THREE.Group();
  const mats = { legs: lam(0x2b2d30), shirt: lam(shirt), skin: lam(0xc9a782) };
  for (const [w, h, d, x, y, mat] of [[0.16, 0.8, 0.18, -0.11, 0, mats.legs], [0.16, 0.8, 0.18, 0.11, 0, mats.legs],
    [0.5, 0.6, 0.26, 0, 0.8, mats.shirt], [0.14, 0.56, 0.16, -0.33, 0.84, mats.shirt], [0.14, 0.56, 0.16, 0.33, 0.84, mats.shirt],
    [0.32, 0.32, 0.3, 0, 1.42, mats.skin]]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y + h / 2, 0);
    fig.add(m);
  }
  return fig;
}
function figureFor(agent, i) {
  if (figures.has(agent.id)) return figures.get(agent.id);
  const fig = makeFigure(SHIRTS[i % SHIRTS.length]);
  const label = new THREE.Sprite(new THREE.SpriteMaterial({ fog: true }));
  label.scale.set(1.8, 0.3, 1);
  label.position.y = 2.05;
  fig.add(label);
  scene.add(fig);
  const entry = { fig, label, labelKey: '', working: false, slot: i };
  figures.set(agent.id, entry);
  return entry;
}

function placeAgents(agents, tasks) {
  agents.forEach((a, i) => placeAgent(a, tasks, figureFor(a, i)));
}

function placeAgent(agent, tasks, entry) {
  const { fig: agentFig, label: agentLabel } = entry;
  agentFig.visible = true;
  const current = tasks.find((t) => t.agent_id === agent.id && (t.status === 'running' || t.status === 'verifying'))
    ?? tasks.find((t) => t.agent_id === agent.id && t.status === 'waiting_approval');
  const front = current && storefronts.find((s) => s.project.id === current.project_id);
  let text;
  if (current && front) {
    agentFig.position.set(front.x + 2.3 + ((entry.slot % 3) - 1) * 0.7, 0, front.z - 1.3 - Math.floor(entry.slot / 3) * 0.8); // a swarm queues at the door in two rows
    agentFig.rotation.y = Math.PI; // facing the door
    text = current.status === 'waiting_approval' ? `${agent.name.toUpperCase()} · WAITING FOR YOU` : `${agent.name.toUpperCase()} · ${agent.name === 'Inspector' ? 'INSPECTING' : 'WORKING'}`;
  } else {
    const [ix, iz, ry] = IDLE_SPOTS[entry.slot % IDLE_SPOTS.length];
    agentFig.position.set(ix, 0, iz);
    agentFig.rotation.y = ry;
    text = `${agent.name.toUpperCase()} · ${agent.status.toUpperCase()}`;
  }
  entry.working = !!(current && current.status !== 'waiting_approval');
  if (text !== entry.labelKey) {
    entry.labelKey = text;
    agentLabel.material.map?.dispose();
    agentLabel.material.map = signTex(text, null, '#14161a', current ? '#8fd1c4' : '#a8a08a', 384, 64);
    agentLabel.material.needsUpdate = true;
  }
}

// World bounds, hidden by fog.
for (const b of [
  { minX: -60, maxX: 60, minZ: -62, maxZ: -60 }, { minX: -60, maxX: 60, minZ: 40, maxZ: 42 },
  { minX: -62, maxX: -60, minZ: -62, maxZ: 42 }, { minX: 60, maxX: 62, minZ: -62, maxZ: 42 },
]) colliders.push(b);

// ---------- HUD, console and system link ----------
const $ = (id) => document.getElementById(id);
const linkEl = $('link'), zoneEl = $('zone'), promptEl = $('prompt'), panel = $('panel'), startEl = $('start');
const api = window.liminal;

let refreshing = null, refreshAgain = false;
async function refreshWorld() {
  if (refreshing) { refreshAgain = true; return; }
  refreshing = (async () => {
    try {
      const [projects, agents, tasks, s, goals, settings, backups] = await Promise.all([api.call('listProjects'), api.call('listAgents'), api.call('listTasks'), api.call('status'), api.call('listGoals'), api.call('getSettings'), api.call('listBackups')]);
      ambience.setSettings({ enabled: settings.audioEnabled, volume: settings.audioVolume });
      setWeather(worldWeather(settings));
      buildProjectRow(projects, goals);
      placeAgents(agents, tasks);
      buildDistricts(agents, tasks, backups);
      refreshInterior();
      linkEl.textContent = `Kernel: ${s.projects} projects · ${s.tasksRunning} running · ${s.tasksQueued} queued · ${s.approvalsPending} awaiting approval · autonomy ${s.autonomyLevel}. Tab: console`;
      if (!panel.classList.contains('hidden') && panelProject) {
        const p = projects.find((x) => x.id === panelProject.id);
        if (p) showPanel(p);
      }
    } catch (e) {
      linkEl.textContent = `Kernel error: ${e.message}`;
    }
  })();
  await refreshing;
  refreshing = null;
  if (refreshAgain) { refreshAgain = false; refreshWorld(); }
}

let con = null;
if (!api) {
  linkEl.textContent = 'Kernel: offline (no desktop shell). No project data shown.';
} else {
  con = initConsole({ onOpen: () => { document.exitPointerLock(); updateStart(); }, onClose: () => updateStart() });
  api.onEvent(() => refreshWorld());
  refreshWorld();
}

let panelProject = null;
function showPanel(p) {
  panelProject = p;
  $('panel-title').textContent = p.name;
  const busy = BUSY.has(p.lastTask?.status);
  const rows = [
    ['Path', p.path],
    ['Last modified', p.modifiedAt ? new Date(p.modifiedAt).toLocaleString() : 'folder missing'],
    ['State', p.active ? 'Active (changed in the last 7 days)' : 'Quiet (no change in 7 days)'],
    ['Last inspected', p.last_inspected_at ? new Date(p.last_inspected_at).toLocaleString() : 'never'],
    ['Last task', p.lastTask ? `#${p.lastTask.id} ${p.lastTask.status.replace('_', ' ')}` : 'none'],
  ];
  const dl = $('panel-body');
  dl.replaceChildren(...rows.flatMap(([k, v]) => {
    const dt = document.createElement('dt'); dt.textContent = k;
    const dd = document.createElement('dd'); dd.textContent = v;
    return [dt, dd];
  }));
  const actions = $('panel-actions');
  const btn = (text, fn, disabled = false) => {
    const b = document.createElement('button');
    b.textContent = text;
    b.disabled = disabled;
    b.addEventListener('click', fn);
    return b;
  };
  const run = (save) => async () => {
    try { await api.call('createTask', p.id, save); } catch (e) { $('panel-msg').textContent = e.message; }
  };
  actions.replaceChildren(
    btn('Inspect', run(false), busy || p.missing),
    btn('Inspect + save report', run(true), busy || p.missing),
    btn('Go inside', () => { const s = storefronts.find((f) => f.project.id === p.id); closePanel(); if (s) enterProject(s); enter(); }, p.missing),
    btn('Open workspace', () => { closePanel(); con.openProject(p.id); }),
    btn('Open console', () => { closePanel(); con.open('Tasks'); }),
  );
  $('panel-msg').textContent = busy ? 'The Inspector is working on this project now.' : '';
  panel.classList.remove('hidden');
  document.exitPointerLock();
  updateStart();
}
function closePanel() { panel.classList.add('hidden'); panelProject = null; updateStart(); }

// ---------- ambient sound (audio.js): starts on the first click, settings from the kernel ----------
const ambience = createAmbience({ storeAt: [0, RH - 0.3, -20], lampAt: [0, RH - 1.2, -34] });
function startAudio() { ambience.start(); }

// ---------- first-person controls ----------
const player = { x: 0, z: 6, yaw: 0, pitch: 0 };
// ?view=x,z,yawDegrees places the camera, for screenshots and checks.
const view = new URLSearchParams(location.search).get('view');
if (view) [player.x, player.z, player.yaw] = view.split(',').map(Number).map((v, i) => (i === 2 ? (v * Math.PI) / 180 : v));
if (view) window.__liminalDebug = { // smoke runs only (?view=…): step inside a project and look around
  enter: (i = 0) => storefronts[i] && enterProject(storefronts[i]),
  agents: (list) => { debugAgents = list; refreshInterior(); }, // stand-in agents, to see placement without running one
  place: (lx, lz, yawDeg) => { player.x = OX + lx; player.z = OZ + lz; player.yaw = (yawDeg * Math.PI) / 180; },
};
const keys = new Set();
const locked = () => document.pointerLockElement === canvas;
const overlayOpen = () => !panel.classList.contains('hidden') || !!con?.isOpen();
function updateStart() { startEl.classList.toggle('hidden', locked() || overlayOpen()); }

function enter() { startAudio(); canvas.requestPointerLock(); }
startEl.addEventListener('click', enter);
startEl.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') enter(); });
canvas.addEventListener('click', () => { if (!locked() && !overlayOpen()) enter(); });
document.addEventListener('pointerlockchange', updateStart);
addEventListener('mousemove', (e) => {
  if (!locked()) return;
  player.yaw -= e.movementX * 0.0022;
  player.pitch = Math.max(-1.45, Math.min(1.45, player.pitch - e.movementY * 0.0022));
});
addEventListener('keydown', (e) => {
  if (e.code === 'Tab' && con) { e.preventDefault(); closePanel(); con.toggle(); return; }
  if (con?.isOpen()) { if (e.code === 'Escape') con.close(); return; }
  if (!panel.classList.contains('hidden')) {
    if (e.code === 'KeyE' || e.code === 'Escape') { closePanel(); if (e.code === 'KeyE') enter(); }
    return;
  }
  if (e.code === 'KeyE') { if (nearby) showPanel(nearby.project); return; }
  keys.add(e.code);
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());

let nearby = null;
function nearestStorefront() {
  let best = null, bestD = 4.5;
  for (const s of storefronts) {
    const d = Math.hypot(player.x - s.x, player.z - s.z);
    if (d < bestD && player.z < s.z) { best = s; bestD = d; }
  }
  return best;
}

// ---------- live weather (the place chosen in Settings) ----------
// Rain and snow fall in a box that follows you outdoors; a drop that would land under a roof is parked out of sight.
const FX_HALF = 22, FX_TOP = 12, RAIN_MAX = 2600, SNOW_MAX = 1400;
const outdoor = (x, z) => { const zn = zoneAt(x, z); return zn === 'FORECOURT' || zn === 'PROJECT ROW'; };
const rainPos = new Float32Array(RAIN_MAX * 6);
const rainGeo = new THREE.BufferGeometry();
rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
const rainMesh = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: 0x8fa3b8, transparent: true, opacity: 0.45, fog: true }));
const snowPos = new Float32Array(SNOW_MAX * 3);
const snowGeo = new THREE.BufferGeometry();
snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
const snowMesh = new THREE.Points(snowGeo, new THREE.PointsMaterial({ color: 0xdfe6ee, size: 0.07, transparent: true, opacity: 0.85, fog: true }));
for (const m of [rainMesh, snowMesh]) { m.frustumCulled = false; m.visible = false; scene.add(m); }
let look = DEFAULT_LOOK, flash = 0, nextBolt = 8;
function drop(arr, i, stride, randomHeight) {
  const x = player.x + (Math.random() * 2 - 1) * FX_HALF, z = player.z + (Math.random() * 2 - 1) * FX_HALF;
  const y = outdoor(x, z) ? (randomHeight ? Math.random() * FX_TOP : FX_TOP) : -100;
  arr[i * stride] = x; arr[i * stride + 1] = y; arr[i * stride + 2] = z;
}
function setWeather(next) {
  look = next;
  scene.fog.near = look.fogNear; scene.fog.far = look.fogFar;
  scene.fog.color.setHex(look.sky); scene.background.setHex(look.sky);
  rainGeo.setDrawRange(0, Math.round(RAIN_MAX * look.rain) * 2);
  snowGeo.setDrawRange(0, Math.round(SNOW_MAX * look.snow));
  for (let i = 0; i < RAIN_MAX; i++) drop(rainPos, i, 6, true);
  for (let i = 0; i < SNOW_MAX; i++) drop(snowPos, i, 3, true);
  ambience.setRain(look.rainSound);
}
function weatherFrame(dt, outside) {
  rainMesh.visible = outside && look.rain > 0;
  snowMesh.visible = outside && look.snow > 0;
  const lean = look.wind * 0.35; // metres of sideways travel per metre of fall
  if (rainMesh.visible) {
    const n = Math.round(RAIN_MAX * look.rain), fall = 16 * dt;
    for (let i = 0; i < n; i++) {
      const o = i * 6;
      if (rainPos[o + 1] < -50) { if (Math.random() < 0.02) drop(rainPos, i, 6, false); else continue; } // parked under a roof
      rainPos[o + 1] -= fall; rainPos[o] += fall * lean;
      if (rainPos[o + 1] < 0 || Math.abs(rainPos[o] - player.x) > FX_HALF || Math.abs(rainPos[o + 2] - player.z) > FX_HALF) drop(rainPos, i, 6, false);
      rainPos[o + 3] = rainPos[o] - 0.35 * lean; rainPos[o + 4] = rainPos[o + 1] + 0.35; rainPos[o + 5] = rainPos[o + 2]; // the streak
    }
    rainGeo.attributes.position.needsUpdate = true;
  }
  if (snowMesh.visible) {
    const n = Math.round(SNOW_MAX * look.snow), t = clock.elapsedTime;
    for (let i = 0; i < n; i++) {
      const o = i * 3;
      if (snowPos[o + 1] < -50) { if (Math.random() < 0.02) drop(snowPos, i, 3, false); else continue; }
      snowPos[o + 1] -= 1.1 * dt;
      snowPos[o] += (Math.sin(t + i) * 0.3 + look.wind * 2.5) * dt;
      if (snowPos[o + 1] < 0 || Math.abs(snowPos[o] - player.x) > FX_HALF || Math.abs(snowPos[o + 2] - player.z) > FX_HALF) drop(snowPos, i, 3, false);
    }
    snowGeo.attributes.position.needsUpdate = true;
  }
  // Lightning: a sky flash every 6 to 20 s in a thunderstorm, thunder a moment later. Indoors you only hear it.
  if (look.lightning) {
    nextBolt -= dt;
    if (nextBolt < 0) { nextBolt = 6 + Math.random() * 14; flash = 0.25; ambience.thunder(0.6 + Math.random() * 1.8); }
  }
  flash = Math.max(0, flash - dt);
  const lit = outside && flash > 0 && (flash > 0.17 || flash < 0.08); // a double flicker
  skyLight.intensity = lit ? 5 : 1.1;
  scene.background.setHex(lit ? 0x2a3142 : look.sky);
}

// ---------- loop ----------
const clock = new THREE.Clock();
let bob = 0, flickerT = 0;
function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  for (const f of interiorFigures) if (f.working) f.fig.children[4].rotation.x = Math.sin(clock.elapsedTime * 6) * 0.5;
  for (const f of figures.values()) if (f.working) f.fig.children[4].rotation.x = Math.sin(clock.elapsedTime * 6) * 0.5; // working: arm moves
  if (locked()) {
    const speed = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 4.6 : 2.6;
    const f = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    const r = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    if (f || r) {
      const len = Math.hypot(f, r), s = Math.sin(player.yaw), c = Math.cos(player.yaw);
      player.x += ((-s * f + c * r) / len) * speed * dt;
      player.z += ((-c * f - s * r) / len) * speed * dt;
      const before = Math.sin(bob);
      bob += dt * speed * 3.2;
      if (before > 0 && Math.sin(bob) <= 0) ambience.footstep(); // one step per bob cycle
    }
    resolveCircle(player, RADIUS, colliders.concat(rowColliders, districtColliders, interiorColliders));
    if (!inside) { const s = storefronts.find((f) => !f.project.missing && atDoor(player, f)); if (s) enterProject(s); }
    else if (atExit(player.x - OX, player.z - OZ)) leaveProject();
  }
  camera.position.set(player.x, EYE + Math.sin(bob) * 0.03, player.z);
  camera.rotation.set(player.pitch, player.yaw, 0);

  // One tube near the back of the store stutters now and then.
  flickerT -= dt;
  if (flickerT < 0) flickerT = 3 + Math.random() * 6;
  const off = flickerT < 0.18 && Math.random() > 0.4;
  storeLights[0].intensity = off ? 2 : 14;
  fixtures[0].material.color.set(off ? 0x5a5c56 : C.fluoro);

  const zone = inside ? 'PROJECT INTERIOR' : zoneAt(player.x, player.z);
  zoneEl.textContent = (inside ? `${(interiorProject?.name ?? inside.front.project.name).toUpperCase()} — ${roomAt(player.x - OX, player.z - OZ)?.name ?? 'BUILDING'}` : zone) + (look.label ? ` · ${look.label}` : '');
  weatherFrame(dt, !inside && (zone === 'FORECOURT' || zone === 'PROJECT ROW'));
  ambience.update(player.x, EYE, player.z, player.yaw, zone);

  nearby = nearestStorefront();
  promptEl.classList.toggle('hidden', !nearby || overlayOpen());
  if (nearby) promptEl.textContent = nearby.project.missing ? `E — inspect ${nearby.project.name}` : `E — inspect ${nearby.project.name} · walk into the door to go inside`;

  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
frame();
