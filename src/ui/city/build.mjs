// City Hall's building tools: everything an owner can arrange, as ordinary forms. Each button is
// one allowlisted city operation checked by the city contract in the main process; nothing here
// writes a file or runs anything. No tool is locked: there is no currency in the city.
import { STYLES, PANELS, ROOMS, ROOM_KINDS, THEMES, THEME_IDS, KIT, PLACEABLE, BUILDING_TEMPLATES, templateOf, EXAMPLE_LAYOUTS, pluginTypes, district, typeOf, opensOf, interior,
  ZONE_IDS, districtAt, outerName, zoneOf } from '../../core/city/index.mjs';

const STEP = 2; // metres a placed building moves per press
// What each kind of zoning is called in the district tool.
export const ZONE_WORDS = Object.freeze({ civic: 'Civic buildings', office: 'Office towers', housing: 'Apartments', campus: 'Campus and laboratories', stacks: 'Archives', industry: 'Data centres and warehouses',
  studio: 'Studios', retail: 'Shops and malls', suburb: 'Houses', leisure: 'Venues', transit: 'Stations and garages', forgotten: 'Abandoned towers' });

export function cityBuild({ call, act, say, node, button, row, text, box, city }, { state, all, staff, models = [] }) {
  const out = node('div', null, { class: 'city-build' });
  const select = (label, options, value) => {
    const s = node('select', null, { 'aria-label': label });
    for (const [id, name] of options) { const o = node('option', name, { value: id }); if (id === value) o.setAttribute('selected', ''); s.append(o); }
    return s;
  };
  const input = (label, value = '', max = 60) => node('input', null, { type: 'text', 'aria-label': label, value, maxlength: String(max), autocomplete: 'off', spellcheck: 'false' });
  const chosen = (s) => s.value || s.querySelector('option[selected]')?.getAttribute('value') || s.querySelector('option')?.getAttribute('value') || '';
  // One change: run it, read the city again, say what happened. A refusal is shown as it is worded.
  const change = (does, done) => act(async () => { await does(); await city.refresh(); say(done); });
  const here = city.here?.() ?? { x: 36, z: 52, cx: 0, cz: 0, districtId: 'central', core: true, pattern: 'plaza', street: 'road', named: true, parts: [] };
  const grid = here.grid ?? districtAt(here.cx, here.cz).grid, generatedName = outerName(state.seed, grid[0], grid[1]);
  const placeName = (id) => district(id)?.name ?? state.edits.districts?.[id]?.name ?? generatedName;

  // ---- the look of the whole city -----------------------------------------------------------------
  const theme = select('City theme', THEME_IDS.map((id) => [id, THEMES[id].name + ' · ' + THEMES[id].about]), state.edits.theme ?? 'standard');
  out.append(box(node('h3', 'Theme'), text('One look for the whole city. It tints the walls, the lamps and the air; it changes no building and no app.', true),
    row(theme, button('Use this theme', () => change(() => call('cityTheme', chosen(theme)), 'City theme: ' + THEMES[chosen(theme)].name + '.')))));

  // ---- the block the walker stands on -------------------------------------------------------------
  const blockBox = box(node('h3', 'This block'), text(`You stand on block ${here.cx}, ${here.cz} in ${placeName(here.districtId)}` + (city.active?.() ? '.' : ' (the city view is closed, so this is where you last stood).') +
    (here.named ? ' It holds a named building, so its plan stays as it is.' : ' Its generated buildings can give way to a park or a plaza; named buildings and yours always stay.'), true));
  const blockActs = [];
  if (!here.named) {
    blockActs.push(button('Make it a park', () => change(() => call('cityBlock', here.cx, here.cz, { pattern: 'park' }), 'This block is a park now.')));
    blockActs.push(button('Make it a plaza', () => change(() => call('cityBlock', here.cx, here.cz, { pattern: 'plaza' }), 'This block is a plaza now.')));
  }
  blockActs.push(button(here.street === 'walk' ? 'Its streets are for people only' : 'Close its streets to traffic', () => change(() => call('cityBlock', here.cx, here.cz, { street: 'walk' }), 'The two streets of this block are for people only.')));
  if (state.edits.blocks?.[here.cx + ',' + here.cz]) blockActs.push(button('Give the block back to the seed', () => change(() => call('cityBlock', here.cx, here.cz, null), 'The block is as the seed made it.')));
  blockBox.append(row(...blockActs));
  if (!here.core) {
    // A district past the first twelve: its name and what is built there are the owner's to choose.
    const own = state.edits.districts?.[here.districtId], seeded = zoneOf(state.seed, here.cx, here.cz);
    const name = input('District name', own?.name ?? generatedName);
    const zoning = select('Zoning of this district', [['', `As the seed chose · ${ZONE_WORDS[seeded] ?? seeded}`], ...ZONE_IDS.map((z) => [z, ZONE_WORDS[z] ?? z])], own?.zone ?? '');
    const acts = [name, zoning, button('Save this district', () => change(() => call('cityDistrict', here.districtId, { name: name.value || generatedName, ...(own?.color ? { color: own.color } : {}), ...(chosen(zoning) ? { zone: chosen(zoning) } : {}) }),
      chosen(zoning) ? `District saved. Its blocks are built as ${(ZONE_WORDS[chosen(zoning)] ?? chosen(zoning)).toLowerCase()} now; what you placed stayed.` : 'District saved.'))];
    if (own) acts.push(button('Give the district back to the seed', () => change(() => call('cityDistrict', here.districtId, null), 'The district has its generated name and zoning again.')));
    blockBox.append(text('Districts past the first twelve are yours to name and to zone. Zoning grows other buildings on the district\'s nine blocks. What you placed stays where it is, and a change to a generated building stays as long as its lot does.', true), row(...acts));
  }
  out.append(blockBox);

  // ---- placing a building -------------------------------------------------------------------------
  const kinds = [...BUILDING_TEMPLATES.map((t) => [t.id, `${t.label} · ${t.w} by ${t.d} m, ${t.floors} floors`]), ...pluginTypes().map((t) => ['type:' + t.id, `${t.label} · from the plugin ${t.plugin}`])];
  const kind = select('Building to place', kinds, kinds[0][0]), newName = input('Name of the new building', '');
  out.append(box(node('h3', 'Place a building'), text('It is placed around the spot where you stand, inside one block and clear of the streets. Give it a name; assign it an app below.', true),
    row(kind, newName, button('Place it where I stand', () => {
      const id = chosen(kind), plug = id.startsWith('type:') ? typeOf(id.slice(5)) : null, t = plug ? { type: id.slice(5), style: plug.style, floors: plug.floors, w: 14, d: 12, label: plug.label } : templateOf(id);
      const at = city.here?.() ?? here;
      return change(() => call('cityPlace', { name: newName.value || t.label, type: t.type, style: t.style, floors: t.floors, w: t.w, d: t.d, x: Math.round(at.x - t.w / 2), z: Math.round(at.z - t.d / 2) }), 'Building placed.');
    }))));

  // ---- street parts -------------------------------------------------------------------------------
  const parts = KIT.filter((p) => PLACEABLE.includes(p.category)), partPick = select('Part to place', parts.map((p) => [p.id, p.name]), 'bench'), facing = select('Facing', [['0', 'South'], ['1', 'West'], ['2', 'North'], ['3', 'East']], '0');
  const partBox = box(node('h3', 'Street furniture, trees and vehicles'), text('Stand a part of the kit three metres in front of you: a bench, a tree, a parked car. It is scenery; a vehicle placed here does not drive.', true),
    row(partPick, facing, button('Place it in front of me', () => { const h = city.here?.() ?? here, at = h.ahead ?? h; return change(() => call('cityProp', { part: chosen(partPick), x: Math.round(at.x), z: Math.round(at.z), rot: Number(chosen(facing)) }), 'Part placed.'); })));
  if (here.parts.length) {
    const list = node('ul', null, { class: 'city-placed' });
    for (const p of here.parts) { const li = node('li'); li.dataset.part = p.id; li.append(node('span', `${KIT.find((k) => k.id === p.part)?.name ?? p.part} at ${p.x}, ${p.z} `), button('Remove', () => change(() => call('cityPropRemove', p.id), 'Part removed.'))); list.append(li); }
    partBox.append(text('Placed on this block:', true), list);
  }
  out.append(partBox);

  // ---- the owner's own 3D models -------------------------------------------------------------------
  const modelBox = box(node('h3', 'Your own 3D models'), text('Import a .glb file you made or have the right to use. It is checked before anything is kept: plain triangles only, at most 2 MB, 20,000 triangles and 60 m across; a file that points outside itself or needs an extension is refused. A model is scenery: it runs nothing.', true),
    row(button('Import a .glb file…', () => change(async () => { const r = await call('cityModelImport'); if (!r) throw Error('No file was chosen. Nothing was imported.'); }, 'Model imported. Stand it in the city below.'))));
  if (models.length) {
    const list = node('ul', null, { class: 'city-models' });
    for (const m of models) {
      const li = node('li'), scale = select('Size of ' + m.name, [['50', 'Half size'], ['100', 'As made'], ['200', 'Double size']], '100');
      li.dataset.model = m.id;
      li.append(node('strong', m.name), node('span', ` · ${m.size.join(' × ')} m, ${m.triangles} triangles, stands in the city ${m.placed === 1 ? 'once' : m.placed + ' times'} `), scale,
        button('Stand it in front of me', () => { const h = city.here?.() ?? here, at = h.ahead ?? h; return change(() => call('cityModelPlace', { asset: m.id, x: Math.round(at.x), z: Math.round(at.z), scale: Number(chosen(scale)) }), m.name + ' placed.'); }),
        button('Delete the model', () => change(() => call('cityModelRemove', m.id), m.name + ' deleted from this world.')));
      list.append(li);
    }
    modelBox.append(list);
  }
  if (here.models?.length) {
    const list = node('ul', null, { class: 'city-stood' });
    for (const p of here.models) { const li = node('li'); li.dataset.placed = p.id; li.append(node('span', `${models.find((m) => m.id === p.asset)?.name ?? 'A model this world does not have'} at ${p.x}, ${p.z} `), button('Take it away', () => change(() => call('cityModelUnplace', p.id), 'Model taken off the street.'))); list.append(li); }
    modelBox.append(text('Standing on this block:', true), list);
  }
  out.append(modelBox);

  // ---- changing a building ------------------------------------------------------------------------
  const pick = select('Building to change', all.map((b) => [b.id, b.name + (b.origin === 'user' ? ' · placed by you' : b.edited ? ' · changed by you' : '')]), all.find((b) => b.origin === 'user')?.id ?? all[0]?.id);
  const form = node('div', null, { class: 'city-change' }), changeBox = box(node('h3', 'Change a building'), text('Rename, restyle, give it a room and an app. A named building can be changed but not moved or removed: it is a door to an app.', true), row(pick), form);
  const fill = () => {
    const b = all.find((x) => x.id === chosen(pick));
    form.replaceChildren();
    if (!b) return;
    const name = input('Building name', b.name), style = select('Style', STYLES.map((s) => [s, s]), b.style), floors = input('Floors', String(b.floors), 2);
    const room = select('Room inside', [['', 'As its use suggests'], ...ROOM_KINDS.map((k) => [k, ROOMS[k].name])], b.room ?? '');
    const opens = opensOf(b), app = select('App behind the door', [['', 'Leave as it is'], ['none', 'Nothing'], ...Object.entries(PANELS).map(([id, label]) => [id, label.replace(/^the /, '')])], '');
    form.append(row(name, style, floors), row(room, app), text('Opens now: ' + (opens ? (opens.panel ? PANELS[opens.panel] ?? opens.panel : opens.action) : 'nothing') + (interior(b) ? '' : ' · a street kiosk has no inside'), true));
    const acts = [button('Save changes', () => {
      const next = {};
      if (name.value.trim() && name.value.trim() !== b.name) next.name = name.value;
      if (chosen(style) !== b.style) next.style = chosen(style);
      if (Number(floors.value) !== b.floors) next.floors = Number(floors.value);
      if (chosen(room) && chosen(room) !== b.room) next.room = chosen(room);
      if (chosen(app) === 'none') next.app = null; else if (chosen(app)) next.app = { panel: chosen(app) };
      if (!Object.keys(next).length) { say('Nothing was changed.'); return null; }
      return change(() => call('cityAlter', b.id, next), b.name + ' changed.');
    }, true)];
    if (b.origin === 'user') {
      for (const [label, dx, dz] of [['North', 0, -STEP], ['South', 0, STEP], ['West', -STEP, 0], ['East', STEP, 0]]) acts.push(button('Move ' + label.toLowerCase(), () => change(() => call('cityMove', b.id, { x: b.x + dx, z: b.z + dz }), `${b.name} moved ${STEP} m ${label.toLowerCase()}.`)));
      acts.push(button('Turn the door', () => change(() => call('cityMove', b.id, { rot: (b.rot + 1) % 4 }), 'Door turned.')));
      acts.push(button('Remove', () => change(() => call('cityRemove', b.id), b.name + ' removed. Undo brings it back.')));
    } else if (b.origin === 'generated') acts.push(button('Remove', () => change(() => call('cityRemove', b.id), b.name + ' removed. Undo brings it back.')));
    form.append(row(...acts));
  };
  pick.addEventListener('change', fill);
  fill();
  out.append(changeBox);

  // ---- where the agents work ----------------------------------------------------------------------
  if (staff.length) {
    const rooms = all.filter((b) => interior(b)), peopleBox = box(node('h3', 'Where the agents work'), text('Each agent has a workplace by its profession. You can give it another; that changes where its character stands and sits, and nothing about what the agent may do.', true));
    const list = node('ul', null, { class: 'city-posts' });
    for (const p of staff) {
      const li = node('li'), where = select('Workplace of ' + p.name, [['', 'By its profession'], ...rooms.map((b) => [b.id, b.name])], state.edits.posts?.[p.id] ?? '');
      li.dataset.agent = p.id;
      li.append(node('strong', p.name), node('span', ` · ${p.profession} · now at ${all.find((b) => b.id === p.workId)?.name ?? 'its workplace'} `), where,
        button('Move ' + p.name, () => change(() => call('cityAssign', p.id, chosen(where) || null), chosen(where) ? `${p.name} works at ${all.find((b) => b.id === chosen(where))?.name} now.` : `${p.name} works where its profession puts it.`)));
      list.append(li);
    }
    peopleBox.append(list);
    out.append(peopleBox);
  }

  // ---- the layout as a file -----------------------------------------------------------------------
  const seed = input('City seed', state.seed, 32), example = select('Example layout', EXAMPLE_LAYOUTS.map((e) => [e.id, e.layout.name + ' · ' + e.about]), EXAMPLE_LAYOUTS[0].id);
  out.append(box(node('h3', 'Layouts'), text('Your changes are one small document. Save it as a file, load one, or start from an example. Loading replaces your changes; Undo brings them back.', true),
    row(button('Save the layout as a file…', () => act(async () => { const r = await call('cityExport'); say(r ? 'Layout saved.' : 'Nothing was saved.'); })),
      button('Load a layout file…', () => change(async () => { const r = await call('cityImport'); if (!r) throw Error('No file was chosen. Nothing was changed.'); }, 'Layout loaded.'))),
    row(example, button('Load this example', () => change(() => call('cityExample', chosen(example)), 'Example loaded. Undo brings your own changes back.'))),
    row(seed, button('Grow the city from this seed', () => change(() => call('citySeed', seed.value), 'The streets were grown again from the new seed. Named buildings and your changes stayed.')),
      button('Clear every change', () => change(() => call('cityReset'), 'Every change was cleared. Undo brings them back.')))));
  return out;
}
