// The Crew Neighborhood: a hand-built district on the four wing slots south of the atrium.
// Crew with no open session walk here to go home, sit in the café, stroll the park or do
// their simulated colony job; real work always sends them back to their posts in the atrium.
// Pure data: no DOM.
import { SIZE } from './expedition.mjs';

// World tiles x -2..11, y 12..25: wings (-2,1), (-1,1), (-2,2) and (-1,2).
export const HOOD = Object.freeze({ x: -2, y: 12, w: 2 * SIZE, h: 2 * SIZE });
export const inHood = (cx, cy) => (cx === -2 || cx === -1) && (cy === 1 || cy === 2);
export const hoodTile = (x, y) => x >= HOOD.x && y >= HOOD.y && x < HOOD.x + HOOD.w && y < HOOD.y + HOOD.h;

// One row per tile row, west to east. Streets run along every wing's centre row and column,
// so the four wing gates on the outer edge and both atrium doorways (x 1 and 8) meet a street.
// The first row stays low (hedges and flowers) so nothing hides the atrium's front tiles,
// and the café, greenhouse beds and work yard sit in the corner the atrium view can see.
//   = street  . paving  , grass  p porch       (walkable)
//   h home  T tree  l lamp  C café  t table  b bench  F fountain  g greenhouse bed
//   e hedge  f flowers  L library  W workshop  P power shed   (blocked)
const PLAN = Object.freeze([
  'efe=efeefe=efe',
  'hTh=CCC,gg=LWP',
  'p,p=.t.,..=...',
  '==============',
  'T,,=T,g,gT=T,T',
  'hp,=,b..b,=..,',
  'T,l=..FF..=,,,',
  'T,,=..FF..=,ph',
  'hp,=,b..b,=,,,',
  'T,,=T,..,T=lph',
  '==============',
  ',,,=......=,,,',
  'p,p=T,pp,T=p,p',
  'hTh=,ThhT,=hTh',
]);
const OPEN = new Set(['=', '.', ',', 'p']);
export const hoodKind = (x, y) => hoodTile(x, y) ? PLAN[y - HOOD.y][x - HOOD.x] : null;
export const hoodOpen = (x, y) => OPEN.has(hoodKind(x, y));

// The slice of the plan that wing (cx, cy) covers, in the shape createChunk returns.
export const HOOD_THEME = Object.freeze({ name: 'Crew Neighborhood', a: '#7d8f86', b: '#687a76', wall: '#4a4f6b', lamp: '#ffe0a8' });
const chunks = new Map();
export function hoodChunk(cx, cy) {
  const id = cx + ':' + cy;
  if (!chunks.has(id)) {
    const x0 = HOOD.x + (cx + 2) * SIZE, y0 = HOOD.y + (cy - 1) * SIZE;
    const grid = Object.freeze(Array.from({ length: SIZE }, (_, y) => Object.freeze(Array.from({ length: SIZE }, (_, x) => hoodOpen(x0 + x, y0 + y)))));
    chunks.set(id, Object.freeze({ cx, cy, grid, theme: HOOD_THEME, hub: false, hood: true }));
  }
  return chunks.get(id);
}

const at = (i, j) => Object.freeze([HOOD.x + i, HOOD.y + j]);
// Homes in the order crew move in: each is [house tile, porch tile]. A porch faces a street.
export const HOMES = Object.freeze([
  [at(0, 1), at(0, 2)], [at(2, 1), at(2, 2)], [at(13, 7), at(12, 7)], [at(13, 9), at(12, 9)],
  [at(0, 5), at(1, 5)], [at(0, 8), at(1, 8)], [at(6, 13), at(6, 12)], [at(7, 13), at(7, 12)],
  [at(0, 13), at(0, 12)], [at(2, 13), at(2, 12)], [at(11, 13), at(11, 12)], [at(13, 13), at(13, 12)],
].map(Object.freeze));
// Where each simulated duty is spent. The job sites face the corner the atrium view can see;
// street tiles in front of them take the overflow.
export const HANGOUTS = Object.freeze({
  socialize: [at(4, 2), at(6, 2), at(7, 1), at(7, 2), at(4, 3), at(5, 3), at(6, 3)],
  wander: [at(6, 5), at(7, 5), at(5, 6), at(8, 6), at(5, 7), at(8, 7), at(6, 8), at(7, 8), at(5, 9)],
  archive: [at(11, 2), at(11, 3), at(10, 2)],
  workshop: [at(12, 2), at(12, 3)],
  generator: [at(13, 2), at(13, 3)],
  hydroponics: [at(8, 2), at(9, 2), at(8, 3), at(9, 3)],
  overflow: [at(4, 11), at(5, 11), at(6, 11), at(7, 11), at(8, 11), at(9, 11)],
});
// The colony's role defaults (src/core/colony.js ROLE_JOB), for crew whose job is 'auto'.
export const ROLE_JOB = Object.freeze({ Coordinator: 'archive', Builder: 'workshop', Reviewer: 'generator', Researcher: 'hydroponics' });
// Signs hang over a building tile; the banner sits over the first crossing south of the doorways.
export const SIGNS = Object.freeze([
  ['NIGHT OWL CAFÉ', at(5, 1), '#ffd49d'], ['GARDEN PLOTS', at(8.5, 1), '#baf4d1'], ['WORK YARD', at(12, 1), '#d8b4ff'],
  ['PARK', at(6.5, 6.5), '#baf4d1'],
]);
export const BANNER = Object.freeze(['CREW NEIGHBORHOOD', at(10, 3), '#ffe0a8']);
// Hover names for the buildings, by plan letter.
export const NAMES = Object.freeze({ C: 'Night Owl Café', g: 'Garden plot (hydroponics job)', L: 'Library (archive job)',
  W: 'Workshop (workshop job)', P: 'Power shed (generator job)', F: 'Fountain' });
