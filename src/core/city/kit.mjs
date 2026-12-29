// The city's modular kit: original low-poly parts with fixed names and dimensions, each made of the
// four unit solids (meshes.mjs). One table, read by the window, by the Godot edition
// (city_data.json), by the GLB exporter (scripts/city-assets.js) and by the Blender scripts that
// rebuild and validate the same parts.
//
// A part's origin is the centre of its base; +y is up, the front faces +z (south), metres.
// A solid is [mesh, x, y, z, sx, sy, sz, colour, kind]: the base centre of the solid inside the
// part, its size, a palette name or a "$slot" filled in when the part is placed, and an optional
// kind ('glow' for a lit surface, 'water'). Wedges have their ridge along x.
// What stops a walker is `round` (a radius about the origin) where a part has one, else its
// `collision` boxes [x, y, z, sx, sy, sz]; an empty list stops nobody. `on: 'road'` lies on the road.
// A part fits the box of its declared size, stands on y = 0, and that box is centred on the origin
// to within 5 cm (a screen or a handle may stick out of the front that far).
// Names are lower_snake_case and never change once shipped: saved cities and templates refer to them.
const P = (id, category, name, size, solids, extra = {}) => Object.freeze({ id, category, name, size: Object.freeze(size),
  solids: Object.freeze(solids.map((s) => Object.freeze(s))), collision: Object.freeze((extra.collision ?? [[0, 0, 0, ...size]]).map((c) => Object.freeze(c))),
  ...(extra.seat ? { seat: Object.freeze(extra.seat) } : {}), ...(extra.use ? { use: extra.use } : {}),
  ...(extra.round ? { round: extra.round } : {}), ...(extra.on ? { on: extra.on } : {}) });

export const CATEGORIES = Object.freeze(['street', 'nature', 'vehicle', 'transit', 'furniture', 'tech', 'building', 'character']);
export const SLOTS = Object.freeze(['$wall', '$trim', '$accent', '$top', '$bottom', '$skin', '$hair', '$screen']);

export const KIT = Object.freeze([
  // ---- street ----------------------------------------------------------------------------------
  P('streetlight', 'street', 'Streetlight', [0.7, 5.6, 0.7], [['cyl', 0, 0, 0, 0.22, 5.2, 0.22, 'pole'], ['box', 0, 5.1, 0, 0.7, 0.28, 0.7, 'lamp', 'glow']], { collision: [[0, 0, 0, 0.3, 5.6, 0.3]], round: 0.2 }),
  P('bench', 'street', 'Bench', [2.4, 0.9, 0.7], [['box', 0, 0, 0, 2.4, 0.45, 0.7, 'trunk'], ['box', 0, 0.45, -0.3, 2.4, 0.45, 0.1, 'trunk']], { seat: [0, 0.45, 0.1] }),
  P('bollard', 'street', 'Bollard', [0.3, 0.9, 0.3], [['cyl', 0, 0, 0, 0.3, 0.9, 0.3, 'concrete']], { round: 0.2 }),
  P('trash_bin', 'street', 'Litter bin', [0.66, 1, 0.66], [['cyl', 0, 0, 0, 0.6, 0.9, 0.6, 'pole'], ['cyl', 0, 0.9, 0, 0.66, 0.1, 0.66, 'concrete']], { round: 0.35 }),
  P('planter', 'street', 'Planter', [2, 1.4, 1], [['box', 0, 0, 0, 2, 0.6, 1, 'concrete'], ['box', 0, 0.6, 0, 1.8, 0.8, 0.8, 'leaf']]),
  P('bus_stop', 'street', 'Bus stop', [4, 2.8, 1.6], [['box', -1.9, 0, -0.6, 0.12, 2.6, 0.12, 'pole'], ['box', 1.9, 0, -0.6, 0.12, 2.6, 0.12, 'pole'], ['box', 0, 0.3, -0.65, 3.8, 2.2, 0.06, 'glass'],
    ['box', 0, 2.6, 0, 4, 0.14, 1.6, 'pole'], ['box', 0, 0, -0.25, 3, 0.45, 0.5, 'trunk'], ['box', 1.7, 1.4, 0.7, 0.5, 0.7, 0.06, '$accent', 'glow']],
  { collision: [[0, 0, -0.65, 4, 2.8, 0.2]], seat: [0, 0.45, -0.1] }),
  P('sign_post', 'street', 'Street sign', [1.2, 3, 0.13], [['cyl', 0, 0, 0, 0.12, 3, 0.12, 'pole'], ['box', 0, 2.3, 0.04, 1.2, 0.5, 0.06, '$accent', 'glow']], { collision: [[0, 0, 0, 0.2, 3, 0.2]], round: 0.12 }),
  P('kiosk_terminal', 'street', 'Public terminal', [4.5, 4.5, 4.5], [['box', 0, 0, 0, 4, 4, 4, 'kiosk'], ['box', 0, 4, 0, 4.5, 0.5, 4.5, 'pole'], ['box', 0, 1.2, 2.02, 2.2, 1.4, 0.06, '$screen', 'glow']], { use: 'terminal' }),
  P('crosswalk', 'street', 'Crosswalk', [6, 0.02, 3], [-2.4, -1.2, 0, 1.2, 2.4].map((x) => ['box', x, 0, 0, 0.6, 0.02, 3, 'marking']), { collision: [], on: 'road' }),
  // Ground an owner lays inside a block, four metres square so that pieces laid side by side make a lane or a path.
  P('road_piece', 'street', 'Road piece', [4, 0.05, 4], [['box', 0, 0, 0, 4, 0.04, 4, 'asphalt'], ['box', 0, 0.04, 0, 0.14, 0.01, 1.8, 'marking']], { collision: [] }),
  P('walk_piece', 'street', 'Sidewalk piece', [4, 0.15, 4], [['box', 0, 0, 0, 4, 0.14, 4, 'paving'], ['box', 0, 0.14, 0, 3.8, 0.01, 0.06, 'concrete'], ['box', 0, 0.14, 0, 0.06, 0.01, 3.8, 'concrete']], { collision: [] }),
  // ---- nature ----------------------------------------------------------------------------------
  P('tree_small', 'nature', 'Small tree', [2.6, 4.7, 2.6], [['cyl', 0, 0, 0, 0.4, 1.6, 0.4, 'trunk'], ['cone', 0, 1.3, 0, 2.6, 3.4, 2.6, 'leaf']], { collision: [[0, 0, 0, 0.5, 4.7, 0.5]], round: 0.3 }),
  P('tree_medium', 'nature', 'Tree', [5.2, 9.4, 5.2], [['cyl', 0, 0, 0, 0.6, 3.2, 0.6, 'trunk'], ['cone', 0, 2.6, 0, 5.2, 6.8, 5.2, 'leaf']], { collision: [[0, 0, 0, 0.7, 9.4, 0.7]], round: 0.4 }),
  P('tree_large', 'nature', 'Tall tree', [7.8, 14.1, 7.8], [['cyl', 0, 0, 0, 0.8, 4.8, 0.8, 'trunk'], ['cone', 0, 3.9, 0, 7.8, 10.2, 7.8, 'leaf']], { collision: [[0, 0, 0, 0.9, 14.1, 0.9]], round: 0.5 }),
  P('hedge', 'nature', 'Hedge', [4, 1.2, 0.8], [['box', 0, 0, 0, 4, 1.2, 0.8, 'leaf']]),
  P('fountain', 'nature', 'Fountain', [9, 2.6, 9], [['cyl', 0, 0, 0, 9, 0.7, 9, 'concrete'], ['cyl', 0, 0.08, 0, 8, 0.7, 8, 'water', 'water'], ['cyl', 0, 0.08, 0, 1.2, 2.5, 1.2, 'concrete']], { round: 4.6 }),
  // ---- vehicles --------------------------------------------------------------------------------
  P('car', 'vehicle', 'Car', [1.8, 1.5, 4.2], [['box', 0, 0.25, 0, 1.8, 0.7, 4.2, '$wall'], ['box', 0, 0.95, -0.2, 1.6, 0.55, 2.2, 'glass'],
    ...[[-0.75, 1.3], [0.75, 1.3], [-0.75, -1.3], [0.75, -1.3]].map(([x, z]) => ['cyl', x, 0, z, 0.3, 0.6, 0.6, 'door']), ['box', 0, 0.5, 2.07, 1.4, 0.2, 0.06, 'lamp', 'glow']]),
  P('van', 'vehicle', 'Delivery van', [2, 2.4, 5.4], [['box', 0, 0.3, -0.5, 2, 2.1, 4.2, '$wall'], ['box', 0, 0.3, 2.1, 2, 1.4, 1.2, '$wall'], ['box', 0, 1.2, 2.72, 1.8, 0.6, 0.04, 'glass'],
    ...[[-0.85, 1.8], [0.85, 1.8], [-0.85, -1.8], [0.85, -1.8]].map(([x, z]) => ['cyl', x, 0, z, 0.3, 0.7, 0.7, 'door'])]),
  P('bus', 'vehicle', 'City bus', [2.64, 3.2, 11.04], [['box', 0, 0.4, 0, 2.6, 2.8, 11, '$wall'], ['box', 0, 1.5, 0, 2.64, 0.9, 9.6, 'glass'], ['box', 0, 2.6, 5.52, 2, 0.4, 0.04, '$accent', 'glow'],
    ...[[-1.15, 3.6], [1.15, 3.6], [-1.15, -3.6], [1.15, -3.6]].map(([x, z]) => ['cyl', x, 0, z, 0.3, 0.9, 0.9, 'door'])]),
  P('train_carriage', 'vehicle', 'Train carriage', [3.06, 3.8, 18.04], [['box', 0, 0.6, 0, 3, 3, 18, '$wall'], ['box', 0, 1.8, 0, 3.04, 1, 16.4, 'glass'], ['box', 0, 0.6, 0, 3.06, 0.3, 18, '$accent'],
    ['box', 0, 3.6, 0, 2.4, 0.2, 17, 'pole'], ...[-6.5, 6.5].map((z) => ['box', 0, 0, z, 2.4, 0.6, 2.6, 'door']), ['box', 0, 2.2, 9.02, 1.2, 0.5, 0.04, 'lamp', 'glow']]),
  P('monorail_car', 'vehicle', 'Monorail car', [2.84, 3.2, 12.04], [['box', 0, 0.8, 0, 2.8, 2.4, 12, '$wall'], ['box', 0, 1.7, 0, 2.84, 0.9, 10.6, 'glass'], ['box', 0, 0, 0, 1, 0.8, 11, 'pole'],
    ['box', 0, 2, 6.02, 1.2, 0.5, 0.04, 'lamp', 'glow']]),
  // ---- transit ---------------------------------------------------------------------------------
  P('subway_entrance', 'transit', 'Subway entrance', [5, 3.4, 8], [['box', -2.4, 0, 0, 0.2, 1.1, 8, 'concrete'], ['box', 2.4, 0, 0, 0.2, 1.1, 8, 'concrete'], ['box', 0, 0, -3.9, 5, 1.1, 0.2, 'concrete'],
    ['box', 0, 2.9, -3.4, 5, 0.3, 1.2, 'pole'], ['box', -2.3, 0, -3.4, 0.2, 2.9, 0.2, 'pole'], ['box', 2.3, 0, -3.4, 0.2, 2.9, 0.2, 'pole'], ['box', 0, 3, -2.9, 3.4, 0.4, 0.08, '$accent', 'glow'],
    ['box', 0, 0, 0.3, 4.6, 0.04, 7.2, 'door'], ...[0, 1, 2].map((i) => ['box', 0, 0.04, 3.2 - i * 1.2, 4.6, 0.02, 0.2, 'marking'])],
  { collision: [[-2.4, 0, 0, 0.2, 1.1, 8], [2.4, 0, 0, 0.2, 1.1, 8], [0, 0, -3.9, 5, 1.1, 0.2]], use: 'station' }),
  P('platform', 'transit', 'Station platform', [6, 1.2, 24], [['box', 0, 0, 0, 6, 1.1, 24, 'concrete'], ['box', 2.7, 1.1, 0, 0.5, 0.02, 24, 'marking'], ['box', -2.7, 1.1, 0, 0.5, 0.02, 24, 'marking']]),
  P('elevator_cab', 'transit', 'Elevator', [2.4, 3, 2.4], [['box', 0, 0, -1.1, 2.4, 3, 0.2, 'pole'], ['box', -1.1, 0, 0, 0.2, 3, 2.4, 'pole'], ['box', 1.1, 0, 0, 0.2, 3, 2.4, 'pole'], ['box', 0, 2.8, 0, 2.4, 0.2, 2.4, 'pole'],
    ['box', 0, 2.5, 1.17, 1, 0.25, 0.06, '$accent', 'glow']], { collision: [[0, 0, -1.1, 2.4, 3, 0.2], [-1.1, 0, 0, 0.2, 3, 2.4], [1.1, 0, 0, 0.2, 3, 2.4]], use: 'elevator' }),
  P('stairs', 'transit', 'Stairs', [3, 4, 8], [0, 1, 2, 3, 4, 5, 6, 7].map((i) => ['box', 0, 0, -3.5 + i, 3, 0.5 * (i + 1), 1, 'concrete']), { collision: [[0, 0, 0, 3, 4, 8]], use: 'stairs' }),
  // ---- furniture -------------------------------------------------------------------------------
  P('desk', 'furniture', 'Desk', [1.6, 0.76, 0.8], [['box', 0, 0.7, 0, 1.6, 0.06, 0.8, 'trunk'], ['box', -0.74, 0, 0, 0.08, 0.7, 0.74, 'pole'], ['box', 0.74, 0, 0, 0.08, 0.7, 0.74, 'pole'], ['box', 0, 0.2, -0.34, 1.4, 0.5, 0.04, 'pole']]),
  P('office_chair', 'furniture', 'Office chair', [0.6, 1.1, 0.6], [['cyl', 0, 0, 0, 0.5, 0.08, 0.5, 'pole'], ['cyl', 0, 0.08, 0, 0.1, 0.36, 0.1, 'pole'], ['box', 0, 0.44, 0, 0.56, 0.1, 0.56, '$accent'], ['box', 0, 0.54, -0.25, 0.56, 0.56, 0.08, '$accent']],
    { seat: [0, 0.54, 0], collision: [[0, 0, 0, 0.5, 0.5, 0.5]], round: 0.3 }),
  P('reception_desk', 'furniture', 'Reception desk', [4.1, 1.15, 1.1], [['box', 0, 0, 0.3, 4, 1.1, 0.4, 'trunk'], ['box', 0, 1.1, 0.3, 4.1, 0.05, 0.5, 'concrete'], ['box', 0, 0.7, -0.2, 3.8, 0.05, 0.7, 'trunk'], ['box', 0, 0.4, 0.51, 1.6, 0.4, 0.02, '$accent', 'glow']]),
  P('conference_table', 'furniture', 'Conference table', [4.8, 0.76, 1.6], [['box', 0, 0.7, 0, 4.8, 0.06, 1.6, 'trunk'], ['box', -1.8, 0, 0, 0.3, 0.7, 1, 'pole'], ['box', 1.8, 0, 0, 0.3, 0.7, 1, 'pole']]),
  P('sofa', 'furniture', 'Sofa', [2.2, 0.85, 0.9], [['box', 0, 0, 0.05, 2.2, 0.42, 0.8, '$accent'], ['box', 0, 0.42, -0.35, 2.2, 0.43, 0.2, '$accent'], ['box', -1, 0.42, 0.05, 0.2, 0.2, 0.8, '$accent'], ['box', 1, 0.42, 0.05, 0.2, 0.2, 0.8, '$accent']], { seat: [0, 0.42, 0.1] }),
  P('plant_pot', 'furniture', 'Potted plant', [0.7, 1.6, 0.7], [['cyl', 0, 0, 0, 0.5, 0.5, 0.5, 'concrete'], ['cone', 0, 0.45, 0, 0.7, 1.15, 0.7, 'leaf']], { collision: [[0, 0, 0, 0.5, 1.6, 0.5]], round: 0.3 }),
  P('floor_lamp', 'furniture', 'Floor lamp', [0.5, 1.9, 0.5], [['cyl', 0, 0, 0, 0.36, 0.05, 0.36, 'pole'], ['cyl', 0, 0.05, 0, 0.06, 1.5, 0.06, 'pole'], ['cyl', 0, 1.5, 0, 0.5, 0.4, 0.5, 'lamp', 'glow']], { collision: [[0, 0, 0, 0.3, 1.9, 0.3]], round: 0.2 }),
  P('whiteboard', 'furniture', 'Whiteboard', [2.4, 2, 0.5], [['box', 0, 0.8, 0, 2.4, 1.2, 0.06, 'paper'], ['box', -1.1, 0, 0, 0.08, 0.8, 0.5, 'pole'], ['box', 1.1, 0, 0, 0.08, 0.8, 0.5, 'pole']]),
  P('bookshelf', 'furniture', 'Bookshelf', [2, 2.4, 0.52], [['box', 0, 0, 0, 2, 2.4, 0.5, 'trunk'], ...[0.25, 0.85, 1.45, 2.0].map((y, i) => ['box', 0, y, 0.2, 1.8, 0.36, 0.12, ['$accent', 'paper', '$trim', 'leaf'][i]])]),
  P('filing_cabinet', 'furniture', 'Filing cabinet', [0.9, 1.4, 0.62], [['box', 0, 0, 0, 0.9, 1.4, 0.6, 'pole'], ...[0.15, 0.6, 1.05].map((y) => ['box', 0, y, 0.305, 0.5, 0.06, 0.02, 'concrete'])]),
  P('counter', 'furniture', 'Shop counter', [3.1, 1.05, 0.9], [['box', 0, 0, 0, 3, 1, 0.8, 'trunk'], ['box', 0, 1, 0, 3.1, 0.05, 0.9, 'concrete']]),
  P('vending_machine', 'furniture', 'Vending machine', [1, 1.9, 0.82], [['box', 0, 0, 0, 1, 1.9, 0.8, 'pole'], ['box', -0.12, 0.7, 0.41, 0.6, 1, 0.02, '$screen', 'glow'], ['box', 0.36, 1, 0.41, 0.16, 0.3, 0.02, '$accent', 'glow']]),
  P('bed', 'furniture', 'Bed', [1.2, 0.9, 2.1], [['box', 0, 0, 0, 1.2, 0.4, 2.1, 'trunk'], ['box', 0, 0.4, 0.05, 1.1, 0.16, 1.9, 'paper'], ['box', 0, 0.4, -1, 1.2, 0.5, 0.1, 'trunk'], ['box', 0, 0.56, -0.7, 0.8, 0.1, 0.4, '$accent']], { seat: [0, 0.56, 0.3] }),
  P('reading_table', 'furniture', 'Reading table', [2.4, 1.06, 1.2], [['box', 0, 0.7, 0, 2.4, 0.06, 1.2, 'trunk'], ['box', 0, 0, 0, 0.3, 0.7, 0.3, 'pole'], ['box', 0, 0.76, 0, 0.5, 0.3, 0.2, 'lamp', 'glow']]),
  P('lab_bench', 'furniture', 'Lab bench', [3.05, 1.35, 0.95], [['box', 0, 0, 0, 3, 0.9, 0.9, 'concrete'], ['box', 0, 0.9, 0, 3.05, 0.05, 0.95, 'pole'], ['box', -0.9, 0.95, 0, 0.3, 0.4, 0.3, 'glass'], ['box', 0.8, 0.95, 0, 0.5, 0.25, 0.4, '$screen', 'glow']]),
  P('arcade_cabinet', 'furniture', 'Arcade cabinet', [0.8, 1.9, 1.1], [['box', 0, 0, -0.1, 0.8, 1.9, 0.9, '$wall'], ['box', 0, 1.05, 0.36, 0.6, 0.5, 0.02, '$screen', 'glow'], ['box', 0, 0.85, 0.4, 0.7, 0.08, 0.3, 'pole'], ['box', 0, 1.65, 0.36, 0.7, 0.2, 0.02, '$accent', 'glow']]),
  // ---- technology ------------------------------------------------------------------------------
  P('terminal', 'tech', 'Computer terminal', [0.56, 0.5, 0.69], [['box', 0, 0, -0.1, 0.5, 0.06, 0.4, 'paper'], ['box', 0, 0.06, -0.12, 0.56, 0.44, 0.44, 'paper'], ['box', 0, 0.12, 0.1, 0.44, 0.32, 0.02, '$screen', 'glow'], ['box', 0, 0, 0.26, 0.5, 0.03, 0.18, 'paper']],
    { use: 'terminal', collision: [] }),
  P('server_rack', 'tech', 'Server rack', [0.8, 2.2, 1.12], [['box', 0, 0, 0, 0.8, 2.2, 1.1, 'door'], ...[0.3, 0.7, 1.1, 1.5, 1.9].map((y) => ['box', 0, y, 0.56, 0.62, 0.05, 0.02, '$screen', 'glow'])]),
  P('wall_monitor', 'tech', 'Wall monitor', [2.4, 1.4, 0.1], [['box', 0, 0, 0, 2.4, 1.4, 0.08, 'door'], ['box', 0, 0.08, 0.045, 2.24, 1.24, 0.02, '$screen', 'glow']], { use: 'board', collision: [] }),
  P('console_desk', 'tech', 'Operations console', [3.2, 1.3, 1], [['box', 0, 0, 0, 3.2, 0.8, 1, 'pole'], ['box', 0, 0.8, -0.3, 3.2, 0.5, 0.3, 'door'], ...[-1, 0, 1].map((x) => ['box', x, 0.86, -0.14, 0.8, 0.38, 0.02, '$screen', 'glow'])], { use: 'terminal' }),
  // ---- building modules -------------------------------------------------------------------------
  P('door_frame', 'building', 'Entrance', [2.4, 2.9, 0.4], [['box', 0, 0, 0, 2.2, 2.7, 0.3, 'door'], ['box', 0, 2.7, 0, 2.4, 0.2, 0.4, '$trim']], { collision: [] }),
  P('awning', 'building', 'Awning', [6, 0.25, 3], [['box', 0, 0, 0, 6, 0.25, 3, '$trim']], { collision: [] }),
  P('roof_unit', 'building', 'Roof unit', [2.2, 1.6, 2.2], [['box', 0, 0, 0, 2.2, 1.4, 2.2, '$trim'], ['cyl', 0, 1.4, 0, 1.2, 0.2, 1.2, 'pole']]),
  P('water_tank', 'building', 'Water tank', [2.8, 4.2, 2.8], [['cyl', 0, 1.2, 0, 2.6, 2.4, 2.6, 'trunk'], ['cone', 0, 3.6, 0, 2.8, 0.6, 2.8, 'pole'], ...[[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]].map(([x, z]) => ['box', x, 0, z, 0.16, 1.2, 0.16, 'pole'])]),
  P('antenna', 'building', 'Antenna mast', [0.6, 9.6, 0.6], [['cyl', 0, 0, 0, 0.4, 9, 0.4, 'pole'], ['box', 0, 9, 0, 0.6, 0.6, 0.6, 'beacon', 'glow']], { collision: [[0, 0, 0, 0.4, 9.6, 0.4]] }),
  P('balcony', 'building', 'Balcony', [2.6, 1.1, 1.2], [['box', 0, 0, 0, 2.6, 0.12, 1.2, 'concrete'], ['box', 0, 0.12, 0.55, 2.6, 0.95, 0.06, 'pole'], ['box', -1.27, 0.12, 0, 0.06, 0.95, 1.2, 'pole'], ['box', 1.27, 0.12, 0, 0.06, 0.95, 1.2, 'pole']], { collision: [] }),
  // ---- characters ------------------------------------------------------------------------------
  P('agent', 'character', 'Agent', [0.82, 1.82, 0.32], [['box', -0.14, 0, 0, 0.2, 0.8, 0.22, '$bottom'], ['box', 0.14, 0, 0, 0.2, 0.8, 0.22, '$bottom'], ['box', 0, 0.8, 0, 0.52, 0.62, 0.28, '$top'],
    ['box', -0.34, 0.82, 0, 0.14, 0.58, 0.16, '$top'], ['box', 0.34, 0.82, 0, 0.14, 0.58, 0.16, '$top'], ['box', 0, 1.44, 0, 0.3, 0.3, 0.3, '$skin'], ['box', 0, 1.74, 0, 0.32, 0.08, 0.32, '$hair']],
  { collision: [[0, 0, 0, 0.6, 1.82, 0.4]] }),
]);

const BY_ID = new Map(KIT.map((p) => [p.id, p]));
export const part = (id) => BY_ID.get(id) ?? null;
// Colours a "$slot" falls back to when the placer names none.
export const SLOT_DEFAULTS = Object.freeze({ $wall: '#7b7873', $trim: '#4f5a66', $accent: '#7fe9ff', $top: '#ebd180', $bottom: '#33384d', $skin: '#dbb899', $hair: '#292120', $screen: '#9fe8d0' });

// Quarter turns match a building's door side: 0 faces south (+z), 1 west, 2 north, 3 east.
const turn = (ox, oz, q) => (q === 0 ? [ox, oz] : q === 1 ? [-oz, ox] : q === 2 ? [-ox, -oz] : [oz, -ox]);

// A part placed in the world: its solids turned by quarter turns about y and moved to (x, y, z).
// Returns [mesh, x, y, z, sx, sy, sz, colour, kind, turn] with colour resolved to "#rrggbb".
// Wedges keep their ridge direction through `turn` (quarter turns), which the drawer applies.
export function place(id, x, y, z, quarter = 0, slots = {}, palette = {}) {
  const p = part(id);
  if (!p) throw Error('Unknown kit part: ' + id);
  const q = ((quarter % 4) + 4) % 4, out = [];
  for (const s of p.solids) {
    const [mesh, ox, oy, oz, sx, sy, sz, colour, kind] = s;
    const [rx, rz] = turn(ox, oz, q);
    const swap = q % 2 === 1, hex = colour[0] === '$' ? slots[colour] ?? SLOT_DEFAULTS[colour] : palette[colour] ?? colour;
    out.push([mesh, x + rx, y + oy, z + rz, swap && mesh !== 'wedge' ? sz : sx, sy, swap && mesh !== 'wedge' ? sx : sz, hex, kind ?? null, mesh === 'wedge' ? q : 0]);
  }
  return out;
}
// The part's collision boxes in the world, as [x0, z0, x1, z1, height].
export function collide(id, x, z, quarter = 0) {
  const p = part(id), q = ((quarter % 4) + 4) % 4;
  return p.collision.map(([ox, , oz, sx, sy, sz]) => {
    const [rx, rz] = turn(ox, oz, q), swap = q % 2 === 1;
    const w = swap ? sz : sx, d = swap ? sx : sz;
    return [x + rx - w / 2, z + rz - d / 2, x + rx + w / 2, z + rz + d / 2, sy];
  });
}
// Whether a circle of radius r at (x, z) touches the part standing at (px, pz).
export function hits(id, px, pz, quarter, x, z, r = 0) {
  const p = part(id);
  if (!p) return false;
  if (p.round) return (x - px) * (x - px) + (z - pz) * (z - pz) < (p.round + r) * (p.round + r);
  for (const [x0, z0, x1, z1] of collide(id, px, pz, quarter)) if (x + r > x0 && x - r < x1 && z + r > z0 && z - r < z1) return true;
  return false;
}
