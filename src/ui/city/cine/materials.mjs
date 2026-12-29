// What the city is made of in the Cinematic look. A material is a baked surface (bake.mjs) at a size,
// how rough it is, and its class: 0 ordinary, 1 metal, 2 leaf, 3 skin, 4 lacquer, 5 glass and water.
// A surface of null has no pattern, only its own roughness.
import { LAYER, LAYERS } from './bake.mjs';
const M = (id, layer, rough = 1, cls = 0, metres = null) => ({ id, layer, rough, cls, metres });
export const MATERIALS = Object.freeze([
  M('plain', null, 0.58), M('concrete', 'concrete'), M('brick', 'brick'), M('stone', 'ashlar'), M('render', 'stucco'), M('panel', 'panel', 1.05), M('iron', null, 0.44), M('wood', 'wood'), M('leaves', 'leaves', 1, 2), M('lawn', 'lawn'),
  M('sidewalk', 'paving', 1, 0, 2), M('asphalt', 'asphalt'), M('glass', null, 0.05, 5), M('paint', null, 0.30, 4), M('rubber', null, 0.82), M('cloth', 'fabric'), M('skin', null, 0.50, 3), M('hair', null, 0.46), M('water', null, 0.04, 5), M('lit', null, 0.25),
  M('chrome', null, 0.17, 1), M('bark', 'bark'), M('gravel', 'gravel'), M('shingle', 'shingle'), M('carpet', 'fabric', 1, 0, 1.3), M('tile', 'tile'), M('ceiling', 'ceiling'), M('screen', null, 0.08), M('leather', null, 0.40), M('sheet', 'corrugated'),
  M('paving', 'paving', 0.9, 0, 2.4), M('marking', null, 0.6), M('soil', 'gravel', 1, 0, 1.1),
].map(Object.freeze));
export const MAT = Object.freeze(Object.fromEntries(MATERIALS.map((m, i) => [m.id, i])));
// [layer, metres a tile covers, roughness, class] for each, as the shader reads them.
export const MATERIAL_TABLE = () => { const out = new Float32Array(40 * 4); MATERIALS.forEach((m, i) => out.set(m.layer ? [LAYER[m.layer], m.metres ?? LAYERS[LAYER[m.layer]].metres, m.rough, m.cls] : [-1, 1, m.rough, m.cls], i * 4)); return out; };

// How each building style (looks.mjs, in its order) wears its front: a window every `cell` metres,
// `open` of it glass, from `sill` to `head` of a floor, set `deep` metres back, in a wall of
// `wall`; bars 0 none, 1 one mullion, 2 a grid; shop: a glazed ground floor.
const F = (cell, open, sill, head, deep, wall, bars = 1, shop = 0) => Object.freeze({ cell, open, sill, head, deep, wall, bars, shop });
export const FRONTS = Object.freeze({
  tower: F(3, 0.84, 0.14, 0.90, 0.22, 'stone', 1, 1), brutalist: F(3, 0.70, 0.24, 0.82, 0.55, 'concrete', 1), glass: F(1.6, 0.955, 0.03, 0.975, 0.07, 'panel', 0, 1), hall: F(4, 0.46, 0.16, 0.86, 0.42, 'stone', 2), archive: F(2, 0.38, 0.12, 0.88, 0.46, 'stone', 0),
  datacenter: F(3, 0, 0, 0, 0, 'panel'), lab: F(3, 0.97, 0.34, 0.82, 0.18, 'render', 1), studio: F(4, 0.80, 0.18, 0.86, 0.30, 'brick', 2, 1), mall: F(4, 0.82, 0.20, 0.84, 0.24, 'stone', 1, 1), shop: F(3.2, 0.52, 0.22, 0.80, 0.24, 'brick', 1, 1),
  apartment: F(3, 0.46, 0.22, 0.78, 0.22, 'brick', 1), house: F(3.4, 0.40, 0.26, 0.76, 0.16, 'render', 1), station: F(4, 0.72, 0.12, 0.88, 0.36, 'stone', 2, 1), garage: F(3, 0, 0, 0, 0, 'concrete'), venue: F(4, 0.36, 0.24, 0.80, 0.30, 'brick', 1, 1), hotel: F(3, 0.44, 0.18, 0.82, 0.28, 'brick', 1, 1),
  abandoned: F(3, 0.54, 0.22, 0.80, 0.34, 'concrete', 2), warehouse: F(4, 0, 0, 0, 0, 'sheet'), kiosk: F(2, 0, 0, 0, 0, 'panel'),
});
export const FRONT_IDS = Object.freeze(Object.keys(FRONTS));
export const FRONT_TABLE = () => { const out = new Float32Array(40 * 4); FRONT_IDS.forEach((id, i) => { const f = FRONTS[id]; out.set([f.cell, f.open, f.sill, f.head, f.deep, MAT[f.wall], f.bars, f.shop], i * 8); }); return out; };
// How many windows a front `width` metres wide has, and how wide each is: the shader's own rule.
export const windowsOf = (front, width) => { const n = Math.max(1, Math.floor(width / front.cell + 0.5)); return { n, w: width / n }; };
