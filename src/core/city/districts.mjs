// The twelve districts of the Infinite City and where their named buildings stand.
// The city is a grid of chunks, CHUNK metres square. A district is DISTRICT_CHUNKS x DISTRICT_CHUNKS
// chunks; the twelve core districts fill a 4 x 3 grid with the Central District's middle chunk at (0,0).
// Everything here is plain data with integer coordinates: the Godot edition reads the same table
// from test/fixtures/city/contract.json.
import { typeOf } from './types.mjs';
import { hashText, mix } from './rng.mjs';

export const CHUNK = 64;          // metres per chunk side
export const ROAD = 8;            // road strip along a chunk's west (min x) and north (min z) edge
export const WALK = 2;            // sidewalk ring inside the block
export const DISTRICT_CHUNKS = 3;
export const GRID = Object.freeze([4, 3]);
export const ORIGIN = Object.freeze([-4, -4]); // chunk of the grid's north-west corner
export const FLOOR = 4;           // metres per floor

// Lot patterns of a block. Coordinates are metres inside the chunk; a lot is [x, z, w, d].
export const PATTERNS = Object.freeze({
  single: Object.freeze([[10, 10, 52, 52]]),
  quad: Object.freeze([[10, 10, 24, 24], [38, 10, 24, 24], [10, 38, 24, 24], [38, 38, 24, 24]]),
  rows: Object.freeze([10, 28, 46].flatMap((z) => [10, 28, 46].map((x) => [x, z, 16, 16]))),
  plaza: Object.freeze([[12, 12, 8, 8], [44, 12, 8, 8], [12, 44, 8, 8], [44, 44, 8, 8]]),
  park: Object.freeze([]),
});

// Zoning: which filler buildings a district grows. floors is [min, max].
export const ZONES = Object.freeze({
  civic: { floors: [3, 9], styles: ['brutalist', 'glass', 'hall'], patterns: ['quad', 'single', 'quad'] },
  office: { floors: [5, 16], styles: ['brutalist', 'tower', 'glass'], patterns: ['quad', 'single', 'quad'] },
  housing: { floors: [2, 5], styles: ['apartment', 'apartment', 'house'], patterns: ['rows', 'quad', 'rows'] },
  campus: { floors: [2, 6], styles: ['lab', 'glass'], patterns: ['quad', 'quad', 'park'] },
  stacks: { floors: [3, 8], styles: ['archive', 'brutalist'], patterns: ['single', 'quad', 'quad'] },
  industry: { floors: [1, 4], styles: ['datacenter', 'warehouse'], patterns: ['single', 'quad', 'quad'] },
  studio: { floors: [2, 5], styles: ['studio', 'brutalist'], patterns: ['quad', 'rows', 'quad'] },
  retail: { floors: [1, 3], styles: ['mall', 'shop'], patterns: ['single', 'quad', 'rows'] },
  suburb: { floors: [1, 2], styles: ['house'], patterns: ['rows', 'rows', 'park'] },
  leisure: { floors: [1, 3], styles: ['venue', 'shop'], patterns: ['quad', 'park', 'single'] },
  transit: { floors: [1, 3], styles: ['station', 'garage'], patterns: ['single', 'quad', 'plaza'] },
  forgotten: { floors: [4, 14], styles: ['abandoned', 'hotel'], patterns: ['single', 'quad', 'quad'] },
});
export const ZONE_IDS = Object.freeze(Object.keys(ZONES));

const L = (slug, type, at, extra = {}) => Object.freeze({ slug, type, at: Object.freeze(at), ...extra });
const D = (id, n, name, grid, colony, zone, color, ground, blurb, plan, landmarks) => Object.freeze({
  id, n, name, grid: Object.freeze(grid), colony, zone, color, ground, blurb,
  plan: Object.freeze(plan.map((row) => Object.freeze(row))), landmarks: Object.freeze(landmarks),
});

export const DISTRICTS = Object.freeze([
  D('central', '01', 'Central District', [1, 1], 'nexus', 'civic', '#7fe9ff', '#3a3f55',
    'The city hub: administration, the dashboard, city hall, notifications, search, settings and the map.',
    [['quad', 'single', 'quad'], ['single', 'plaza', 'single'], ['quad', 'quad', 'quad']], [
      L('admin-tower', 'admin_tower', [1, 0, 0]),
      L('city-hall', 'city_hall', [0, 1, 0]),
      L('system-dashboard', 'system_dashboard', [2, 1, 0]),
      L('notification-center', 'notification_center', [0, 0, 3]),
      L('user-settings', 'user_settings', [2, 0, 2]),
      L('search-terminal', 'search_terminal', [1, 1, 0]),
      L('city-map', 'city_map', [1, 1, 1]),
    ]),
  D('enterprise', '02', 'Enterprise District', [2, 1], 'industrial', 'office', '#ff9c5a', '#44403f',
    'Headquarters, departments, HR, operations, planning rooms and the offices the business runs from.',
    [['quad', 'single', 'quad'], ['quad', 'quad', 'quad'], ['quad', 'single', 'quad']], [
      L('headquarters', 'org_hq', [1, 2, 0]),
      L('operations-center', 'operations_center', [1, 0, 0]),
      L('hr-department', 'hr_department', [0, 1, 0]),
      L('workflow-hall', 'workflow_hall', [0, 1, 1]),
      L('planning-rooms', 'planning_rooms', [0, 1, 2]),
      L('ledger-office', 'ledger_office', [0, 1, 3]),
      L('treasury', 'treasury', [1, 1, 0]),
      L('marketing-agency', 'marketing_agency', [1, 1, 1]),
      L('customer-service', 'customer_service', [1, 1, 2]),
      L('executive-suite', 'executive_suite', [1, 1, 3]),
      L('web-studio', 'web_studio', [2, 1, 0]),
    ]),
  D('agent', '03', 'Agent District', [0, 1], 'residential', 'housing', '#ffd27a', '#46524c',
    'Where AI agents live and work: apartments, offices, recruitment, training and team rooms.',
    [['rows', 'quad', 'rows'], ['quad', 'single', 'quad'], ['rows', 'quad', 'rows']], [
      L('staff-tower', 'staff_tower', [1, 1, 0]),
      L('recruitment-center', 'recruitment_center', [1, 0, 0]),
      L('training-academy', 'training_academy', [1, 0, 1]),
      L('customization-shop', 'customization_shop', [1, 2, 0]),
      L('team-hq', 'team_hq', [1, 2, 1]),
      L('activity-board', 'activity_board', [2, 1, 0], { style: 'brutalist', floors: 2 }),
      L('employee-offices', 'agent_office', [2, 1, 1], { name: 'Employee Offices' }),
      L('after-hours-gate', 'expansion_gate', [0, 1, 0], { name: 'After Hours Gate', opens: { panel: 'expansion', arg: 'W' } }),
    ]),
  D('research', '04', 'Research District', [2, 0], 'observatory', 'campus', '#bcd0ff', '#3b4458',
    'Laboratories, research terminals, document analysis and project offices.',
    [['quad', 'park', 'quad'], ['quad', 'single', 'quad'], ['quad', 'quad', 'park']], [
      L('research-lab', 'research_lab', [1, 1, 0]),
      L('research-terminals', 'research_terminals', [0, 1, 1]),
      L('document-analysis', 'document_analysis', [2, 1, 0]),
      L('model-testing', 'model_testing', [0, 1, 3]),
    ]),
  D('memory', '05', 'Memory District', [1, 0], 'archive', 'stacks', '#c7a6ff', '#443f5c',
    'Persistent memory made physical: the library, storage banks, vaults and archives.',
    [['single', 'quad', 'single'], ['quad', 'single', 'quad'], ['quad', 'quad', 'quad']], [
      L('infinite-library', 'infinite_library', [1, 1, 0]),
      L('memory-bank', 'memory_bank', [0, 0, 0]),
      L('archive-warehouse', 'archive_warehouse', [2, 0, 0]),
      L('conversation-archive', 'conversation_archive', [0, 1, 1]),
      L('knowledge-graph-room', 'knowledge_graph_room', [2, 1, 0]),
      L('document-vault', 'document_vault', [1, 0, 2]),
      L('skylight-gate', 'expansion_gate', [1, 0, 0], { name: 'Skylight Galleries Gate', opens: { panel: 'expansion', arg: 'N' } }),
    ]),
  D('technology', '06', 'Technology District', [3, 0], 'engineering', 'industry', '#6fb0ff', '#363c4c',
    'Data centers, the network operations center, inference, security and development studios.',
    [['single', 'quad', 'single'], ['quad', 'single', 'quad'], ['quad', 'quad', 'quad']], [
      L('data-center', 'data_center', [0, 0, 0]),
      L('inference-facility', 'inference_facility', [2, 0, 0]),
      L('network-operations', 'network_operations', [1, 1, 0], { opens: { panel: 'updates' } }),
      L('gpu-room', 'gpu_room', [1, 0, 0]),
      L('diagnostics-lab', 'diagnostics_lab', [1, 0, 3]),
      L('cybersecurity-hq', 'cybersecurity_hq', [0, 1, 1]),
      L('dev-studio', 'dev_studio', [2, 1, 0]),
      L('communications-center', 'communications_center', [2, 1, 1]),
    ]),
  D('creative', '07', 'Creative District', [3, 1], 'dreamscape', 'studio', '#ffa6e8', '#4a3f52',
    'Studios, workshops, the asset library and publishing.',
    [['quad', 'rows', 'quad'], ['quad', 'single', 'quad'], ['rows', 'quad', 'park']], [
      L('design-studio', 'design_studio', [1, 1, 0]),
      L('asset-library', 'asset_library', [0, 1, 1]),
      L('media-studio', 'media_studio', [2, 1, 0]),
      L('publishing-office', 'publishing_office', [0, 0, 3]),
      L('freight-gate', 'expansion_gate', [2, 1, 1], { name: 'Freight Annex Gate', opens: { panel: 'expansion', arg: 'E' } }),
    ]),
  D('commercial', '08', 'Commercial District', [2, 2], 'mall', 'retail', '#ffb86b', '#4c463e',
    'The mall, plugin marketplace and storefronts. Installing a plugin opens a storefront here.',
    [['quad', 'single', 'quad'], ['single', 'quad', 'rows'], ['rows', 'quad', 'rows']], [
      L('plugin-marketplace', 'plugin_marketplace', [1, 0, 0]),
      L('ecosystem-wing', 'ecosystem_wing', [0, 1, 0]),
      L('customization-store', 'customization_store', [1, 1, 0]),
    ]),
  D('residential', '09', 'Residential District', [0, 2], 'residential', 'suburb', '#8ff0b0', '#3e5346',
    'Your own spaces: a home office, a private library, a garage and a garden.',
    [['rows', 'rows', 'park'], ['rows', 'quad', 'rows'], ['rows', 'rows', 'rows']], [
      L('home-office', 'user_home', [1, 1, 0]),
      L('private-library', 'private_library', [1, 1, 1]),
      L('garage', 'scenery', [1, 1, 2], { name: 'Garage', style: 'garage', floors: 1 }),
    ]),
  D('entertainment', '10', 'Entertainment District', [3, 2], 'midnight', 'leisure', '#ff6fd8', '#3a3046',
    'Optional and apart from work: the arcade, the colony commons, a cinema and venues.',
    [['quad', 'single', 'park'], ['quad', 'quad', 'quad'], ['park', 'quad', 'quad']], [
      L('arcade', 'arcade', [0, 0, 0]),
      L('cinema', 'cinema', [0, 0, 1]),
      L('colony-commons', 'colony_commons', [1, 0, 0]),
      L('bowling-alley', 'scenery', [0, 1, 0], { name: 'Bowling Alley', style: 'venue', floors: 1 }),
      L('music-venue', 'scenery', [1, 1, 0], { name: 'Music Venue', style: 'venue', floors: 2 }),
      L('rooftop-lounge', 'scenery', [1, 1, 1], { name: 'Rooftop Lounge', style: 'hotel', floors: 6 }),
    ]),
  D('transit', '11', 'Transit District', [1, 2], 'hypernet', 'transit', '#8fb8ff', '#353d52',
    'Stations, terminals, garages and the links to every district and world.',
    [['quad', 'single', 'quad'], ['quad', 'plaza', 'quad'], ['single', 'quad', 'single']], [
      L('central-station', 'central_station', [1, 0, 0]),
      L('world-terminal', 'world_terminal', [0, 0, 1]),
      L('relay-tower', 'relay_tower', [2, 0, 0]),
      L('travel-terminal', 'travel_terminal', [1, 1, 0]),
      L('parking-garage', 'scenery', [0, 2, 0], { name: 'Parking Garage', style: 'garage', floors: 4 }),
      L('bus-depot', 'scenery', [2, 2, 0], { name: 'Bus Depot', style: 'garage', floors: 1 }),
      L('concourse-gate', 'expansion_gate', [1, 2, 0], { name: 'Lower Concourse Gate', opens: { panel: 'expansion', arg: 'S' } }),
    ]),
  D('forgotten', '12', 'The Forgotten District', [0, 0], 'backrooms', 'forgotten', '#f2d36b', '#2b2a33',
    'Optional and fictional: abandoned towers, an empty ballroom and a platform that is not on the map.',
    [['single', 'quad', 'single'], ['quad', 'quad', 'quad'], ['single', 'quad', 'park']], [
      L('midnight-bureau', 'midnight_bureau', [1, 1, 0]),
      L('passage-gate', 'passage_gate', [1, 1, 1]),
      L('abandoned-tower', 'scenery', [0, 0, 0], { name: 'Abandoned Corporate Tower', style: 'abandoned', floors: 20 }),
      L('empty-ballroom', 'scenery', [2, 0, 0], { name: 'Hotel Ballroom', style: 'hotel', floors: 7 }),
      L('forgotten-platform', 'scenery', [0, 2, 0], { name: 'Forgotten Platform', style: 'station', floors: 1 }),
    ]),
]);

const BY_ID = new Map(DISTRICTS.map((d) => [d.id, d]));
const BY_GRID = new Map(DISTRICTS.map((d) => [d.grid.join(','), d]));
export const district = (id) => BY_ID.get(id) ?? null;
const floorDiv = (a, b) => Math.floor(a / b);

// Which district a chunk belongs to. Past the twelve, the city goes on: an outer district has a
// stable id from its grid position and a zone picked by the generator from the seed.
export function districtAt(cx, cz) {
  const dx = floorDiv(cx - ORIGIN[0], DISTRICT_CHUNKS), dz = floorDiv(cz - ORIGIN[1], DISTRICT_CHUNKS);
  const core = BY_GRID.get(dx + ',' + dz) ?? null;
  const i = cx - ORIGIN[0] - dx * DISTRICT_CHUNKS, j = cz - ORIGIN[1] - dz * DISTRICT_CHUNKS;
  return { id: core ? core.id : `outer_${dx}_${dz}`, core, grid: [dx, dz], i, j };
}
// The name a district past the first twelve has until its owner gives it one: two words picked by
// its place and the seed, so it is the same in every edition and after every restart.
const NAME_A = Object.freeze(['Lower', 'Upper', 'Old', 'New', 'North', 'South', 'East', 'West', 'Far', 'Inner', 'Outer', 'Long', 'High', 'Low', 'Grey', 'Quiet']);
const NAME_B = Object.freeze(['Annex', 'Reach', 'Terrace', 'Quarter', 'Sidings', 'Arcade', 'Commons', 'Yards', 'Heights', 'Wharf', 'Causeway', 'Parade', 'Hollow', 'Crossing', 'Exchange', 'Meadow']);
export const OUTER_NAMES = Object.freeze({ a: NAME_A, b: NAME_B });
export function outerName(seed, dx, dz) {
  const h = mix(hashText(seed + ':district'), dx, dz);
  return NAME_A[h % NAME_A.length] + ' ' + NAME_B[(h >>> 8) % NAME_B.length];
}
// The chunk at the north-west corner of a district, and its bounds in metres.
export function districtChunks(grid) {
  const cx0 = ORIGIN[0] + grid[0] * DISTRICT_CHUNKS, cz0 = ORIGIN[1] + grid[1] * DISTRICT_CHUNKS;
  return { cx0, cz0, cx1: cx0 + DISTRICT_CHUNKS - 1, cz1: cz0 + DISTRICT_CHUNKS - 1 };
}
export function districtBounds(grid) {
  const c = districtChunks(grid);
  return { x0: c.cx0 * CHUNK, z0: c.cz0 * CHUNK, x1: (c.cx1 + 1) * CHUNK, z1: (c.cz1 + 1) * CHUNK };
}
export function landmarkId(districtId, slug) { return districtId + '.' + slug; }

// Checked once when the module loads, so a typo in the table fails every test instead of drawing a hole.
for (const d of DISTRICTS) {
  for (const m of d.landmarks) {
    const [i, j, lot] = m.at, pattern = d.plan[j]?.[i];
    if (!typeOf(m.type)) throw Error(`District ${d.id}: unknown type ${m.type}.`);
    if (!pattern || lot >= PATTERNS[pattern].length) throw Error(`District ${d.id}: ${m.slug} has no lot ${m.at}.`);
  }
  const taken = d.landmarks.map((m) => m.at.join(','));
  if (new Set(taken).size !== taken.length) throw Error(`District ${d.id}: two landmarks share a lot.`);
}
