// How the city looks, as plain data both editions read: four wall tints per building style, the
// roof, whether it has windows, and the share of windows lit when nothing real is known about it.
// Also the names of the app's panels, so a door can say what it opens.
const S = (wall, roof, o = {}) => Object.freeze({ wall: Object.freeze(wall), roof, windows: true, lit: 0.12, crown: false, canopy: false, vents: false, balcony: false, ...o });
export const LOOKS = Object.freeze({
  tower: S(['#6b7486', '#5d6677', '#77808f', '#565e70'], 'flat', { crown: true }),
  brutalist: S(['#8a8782', '#7b7873', '#96928b', '#6f6c68'], 'flat'),
  glass: S(['#5f8ea0', '#55808f', '#6c9aab', '#4d7483'], 'flat'),
  hall: S(['#b3a58a', '#a4977e', '#c0b297', '#958a73'], 'gable'),
  archive: S(['#7a6a8c', '#6d5e7d', '#877799', '#61546f'], 'flat'),
  datacenter: S(['#4f5a66', '#46505b', '#586472', '#3e4852'], 'flat', { windows: false, vents: true }),
  lab: S(['#9fb3b8', '#90a3a8', '#adc0c5', '#84969b'], 'flat'),
  studio: S(['#b08a9a', '#a07c8c', '#bd97a7', '#92707f'], 'saw'),
  mall: S(['#c9b28f', '#b9a383', '#d5be9b', '#a99577'], 'flat', { canopy: true }),
  shop: S(['#b59a7a', '#a68c6e', '#c2a786', '#987f63'], 'flat', { canopy: true }),
  apartment: S(['#a89a86', '#9a8d7a', '#b5a792', '#8d8170'], 'flat', { balcony: true }),
  house: S(['#c4b59c', '#b5a68e', '#d0c1a8', '#a69882'], 'gable'),
  station: S(['#6d7f9a', '#62738c', '#7a8ca8', '#58687f'], 'gable', { canopy: true }),
  garage: S(['#77777a', '#6c6c6f', '#838386', '#626264'], 'flat', { windows: false }),
  venue: S(['#8c5f8a', '#7e557c', '#996a97', '#714c6f'], 'flat', { canopy: true }),
  hotel: S(['#a3886f', '#947b64', '#b0957b', '#866f5a'], 'flat', { crown: true }),
  abandoned: S(['#55524f', '#4b4846', '#5f5c59', '#434140'], 'flat', { lit: 0.015 }),
  warehouse: S(['#7d7468', '#70685d', '#8a8073', '#655d53'], 'gable', { windows: false }),
  kiosk: S(['#3f6f7a', '#3f6f7a', '#3f6f7a', '#3f6f7a'], 'flat', { windows: false }),
});
export const PALETTE = Object.freeze({
  asphalt: '#292b30', concrete: '#6b6b70', paving: '#807d78', grass: '#335438', trunk: '#4d3829', leaf: '#2b5c3d',
  pole: '#33363d', lamp: '#ffdb99', water: '#336b80', door: '#17171c', outerGround: '#3d4045', outerAccent: '#999ea8', fiction: '#d966bf',
  glass: '#1c2733', marking: '#bdb38f', paper: '#d9d4c4', kiosk: '#3f6f7a', beacon: '#ff4033', floor: '#5a5b60', wall: '#8f8d86', ceiling: '#c9c7c0',
});
// What each panel is called on a sign. The first block exists today; the second is the Enterprise
// District's, shown as "not built yet" until its screen is in the app.
export const PANELS = Object.freeze({
  home: 'your own room',
  command: 'Command Mode', desktop: 'the Station desktop', city: 'City Hall', settings: 'Comfort and display', hr: 'the HR Department',
  automation: 'the Automation Plant', workflows: 'the Workflow Stockroom', graphs: 'the Workflow Graph', staff: 'the Staff Tower',
  office: 'the Employee Office', crew: 'Crew Quarters', research: 'the Research Lab', scout: 'Scout tools', memory: 'the Memory Archive',
  lab: 'the Engineering Lab', maintenance: 'Maintenance', updates: 'the System Update Center', timemachine: 'the Time Machine', security: 'the Security Center', chat: 'Crew chat', server: 'the Server Room', relay: 'the Relay Tower',
  layout: 'the Layout Studio', ecosystem: 'the Ecosystem Wing', market: 'the Plugin Store', colony: 'the colony simulation',
  case: 'the Casebook (fiction)', worlds: 'the World Directory', expansion: 'an expansion wing', station: 'the Station Board',
  hq: 'the Executive Headquarters', treasury: 'the Treasury', marketing: 'Marketing', crm: 'the Sales Floor', approvals: 'the Approval Office',
  academy: 'the Training Academy', library: 'the Knowledge Library', studio: 'the Media Studio',
  planning: 'the Planning Room', models: 'the Model Lab', ledger: 'the Ledger', campaigns: 'the Campaign Desk', web: 'the Web Studio', comms: 'the Communications Center',
});
// City-wide looks the owner can choose. Each is a few multipliers over the same city: wall colour,
// the light and fog of the hour, and the colour of the lamps. Nothing else changes.
const TH = (name, about, wall, air, glow, lamp) => Object.freeze({ name, about, wall: Object.freeze(wall), air: Object.freeze(air), glow, lamp });
export const THEMES = Object.freeze({
  standard: TH('Standard', 'Overcast concrete, as generated.', [1, 1, 1], [1, 1, 1], 1, '#ffdb99'),
  noir: TH('Corporate noir', 'Cold stone, blue shadows, white lamps.', [0.8, 0.84, 0.92], [0.82, 0.9, 1.06], 0.86, '#cfe0ff'),
  aero: TH('Frutiger Aero', 'Clean glass and a bright, cool sky.', [1.04, 1.1, 1.14], [0.94, 1.08, 1.14], 1.12, '#dff6ff'),
  mall: TH('Empty mall', 'Warm tile and cream light, after closing.', [1.1, 1.03, 0.92], [1.08, 1.0, 0.9], 1.0, '#ffe9c4'),
  dusk: TH('Long dusk', 'Brick warmed by a low sun that never sets.', [1.04, 0.92, 0.86], [1.16, 0.92, 0.84], 0.92, '#ffc890'),
});
export const THEME_IDS = Object.freeze(Object.keys(THEMES));
export const ACTIONS = Object.freeze({ finder: 'the Station Finder', map: 'the city map', travel: 'fast travel', room: 'a room of the local view' });
// "Command Mode", "the Station Finder": what a building opens, in words. null when it opens nothing.
export function opensLabel(opens) {
  if (!opens) return null;
  return opens.panel ? PANELS[opens.panel] ?? opens.panel : ACTIONS[opens.action] ?? opens.action;
}
