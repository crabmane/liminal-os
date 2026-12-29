// City Hall's building tools: everything an owner can arrange, as ordinary forms. Each button is
// one allowlisted city operation checked by the city contract in the main process; nothing here
// writes a file or runs anything. No tool is locked: there is no currency in the city.
import { WEAR, STYLES, PANELS, ROOMS, ROOM_KINDS, THEMES, THEME_IDS, KIT, PLACEABLE, ROOM_PARTS, BUILDING_TEMPLATES, templateOf, EXAMPLE_LAYOUTS, pluginTypes, district, typeOf, opensOf, interior,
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
  const change = (does, done) => act(async () => { await does(); await city.refresh(); say(typeof done === 'function' ? done() : done); });
  const here = city.here?.() ?? { x: 36, z: 52, cx: 0, cz: 0, districtId: 'central', core: true, pattern: 'plaza', street: 'road', named: true, parts: [] };
  const grid = here.grid ?? districtAt(here.cx, here.cz).grid, generatedName = outerName(state.seed, grid[0], grid[1]);
  const placeName = (id) => district(id)?.name ?? state.edits.districts?.[id]?.name ?? generatedName;

  // ---- the room the walker stands in ---------------------------------------------------------------
  // Furniture is arranged from where you stand, like street parts: no dragging, every piece a row with its own buttons.
  if (here.room) {
    const r = here.room, named = (b, label) => { b.setAttribute('aria-label', label); return b; };
    const spot = () => (city.here?.()?.room ?? r).ahead, snap = (v) => Math.round(v * 2) / 2;
    const piece = select('Furniture to place', ROOM_PARTS.map((id) => [id, KIT.find((k) => k.id === id)?.name ?? id]), 'sofa'), face = select('Facing of the furniture', [['0', 'South'], ['1', 'West'], ['2', 'North'], ['3', 'East']], '0');
    const roomBox = box(node('h3', 'This room'), text(`You stand in ${r.name}: ${r.kind}, ${r.w} by ${r.d} m. Stand furniture a step and a half in front of you, move a piece there, turn it or take it out. Doors and agents' seats stay, and a piece that would block a door, the terminal or a seat is refused. Furniture is scenery: it changes nothing an agent does.`, true),
      row(piece, face, button('Place it in front of me', () => { const at = spot(); return change(() => call('cityRoomAdd', r.id, { part: chosen(piece), x: at.x, z: at.z, rot: Number(chosen(face)) }), 'Furniture placed.'); })));
    const free = r.pieces.filter((p) => !p.fixed), list = node('ul', null, { class: 'city-room-pieces' });
    for (const p of free) {
      const li = node('li'), what = `${p.name} at ${p.x}, ${p.z}`, acts = [];
      li.dataset.piece = p.ref;
      if (!p.raised && ROOM_PARTS.includes(p.part)) {
        acts.push(named(button('Move it in front of me', () => { const at = spot(); return change(() => call('cityRoomMove', r.id, p.ref, { x: at.x, z: at.z }), p.name + ' moved.'); }), `Move the ${what} in front of me`));
        acts.push(named(button('Turn', () => change(() => call('cityRoomMove', r.id, p.ref, p.own ? { rot: (p.rot + 1) % 4 } : { x: snap(p.x), z: snap(p.z), rot: (p.rot + 1) % 4 }), p.name + ' turned.')), `Turn the ${what}`));
      }
      acts.push(named(button('Take it out', () => change(() => call('cityRoomRemove', r.id, p.ref), p.name + ' taken out. Undo brings it back.')), `Take out the ${what}`));
      li.append(node('span', what + (p.own ? ' · placed by you ' : ' ')), ...acts);
      list.append(li);
    }
    const stay = r.pieces.length - free.length;
    roomBox.append(text(`In this room${stay ? ` (${stay} ${stay === 1 ? 'door or seat stays and is' : 'doors and seats stay and are'} not listed)` : ''}:`, true), list);
    if (state.edits.rooms?.[r.id]) roomBox.append(row(button('Give the room back as it was generated', () => change(() => call('cityRoomClear', r.id), 'The room is as it was generated. Undo brings your furniture back.'))));
    out.append(roomBox);
  }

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
    })),
    text('A building you saved as a template file ("Change a building" below) is placed the same way, with its room as it was furnished. A template is checked before anything is placed and carries no app.', true),
    row(button('Place a building from a template file…', () => change(async () => { const at = city.here?.() ?? here, r = await call('cityBuildingImport', { x: Math.round(at.x), z: Math.round(at.z) }); if (!r) throw Error('No file was chosen. Nothing was placed.'); }, 'Building placed from the template, with its room.')))));

  // ---- street parts -------------------------------------------------------------------------------
  const parts = KIT.filter((p) => PLACEABLE.includes(p.category)), partPick = select('Part to place', parts.map((p) => [p.id, p.name]), 'bench'), facing = select('Facing', [['0', 'South'], ['1', 'West'], ['2', 'North'], ['3', 'East']], '0');
  // Road and sidewalk pieces are four metres square and go down on a four-metre grid, so pieces laid one after another join up.
  const GROUND = ['road_piece', 'walk_piece'], spotFor = (id, at) => (GROUND.includes(id) ? { x: Math.round(at.x / 4) * 4, z: Math.round(at.z / 4) * 4 } : { x: Math.round(at.x), z: Math.round(at.z) });
  const partBox = box(node('h3', 'Street furniture, trees, vehicles, road and sidewalk'), text('Stand a part of the kit three metres in front of you: a bench, a tree, a parked car. It is scenery; a vehicle placed here does not drive. A road piece or a sidewalk piece is four metres square and snaps to a four-metre grid: walk on and lay the next to draw a lane or a path across a block. Traffic keeps to the streets the city grew.', true),
    row(partPick, facing, button('Place it in front of me', () => { const h = city.here?.() ?? here, at = h.ahead ?? h, id = chosen(partPick); return change(() => call('cityProp', { part: id, ...spotFor(id, at), rot: Number(chosen(facing)) }), GROUND.includes(id) ? 'Piece laid.' : 'Part placed.'); })));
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
    if (interior(b)) acts.push(button('Save as a template file…', () => act(async () => { const r = await call('cityBuildingExport', b.id); say(r ? 'Template saved: the building and its room, without its place or its app.' : 'Nothing was saved.'); })));
    form.append(row(...acts));
  };
  pick.addEventListener('change', fill);
  fill();
  out.append(changeBox);

  // ---- where the agents work ----------------------------------------------------------------------
  if (staff.length) {
    const rooms = all.filter((b) => interior(b)), peopleBox = box(node('h3', 'Where the agents work and live, and what they wear'), text('Each agent has a workplace by its profession, a home where the city houses its staff, and the clothes of its HR avatar. You can give it another workplace, a home of its own, and a top, trousers and a hat. That changes where its character stands and how it looks, and nothing about what the agent is or may do.', true));
    const list = node('ul', null, { class: 'city-posts' });
    for (const p of staff) {
      const li = node('li'), where = select('Workplace of ' + p.name, [['', 'By its profession'], ...rooms.map((b) => [b.id, b.name])], state.edits.posts?.[p.id] ?? '');
      li.dataset.agent = p.id;
      li.append(node('strong', p.name), node('span', ` · ${p.profession} · now at ${all.find((b) => b.id === p.workId)?.name ?? 'its workplace'} `), where,
        button('Move ' + p.name, () => change(() => call('cityAssign', p.id, chosen(where) || null), chosen(where) ? `${p.name} works at ${all.find((b) => b.id === chosen(where))?.name} now.` : `${p.name} works where its profession puts it.`)));
      // A home of its own: any building. Its character stands by that door when it is off duty.
      const home = select('Home of ' + p.name, [['', 'Where the city houses its staff'], ...all.map((b) => [b.id, b.name])], state.edits.homes?.[p.id] ?? '');
      li.append(row(node('span', 'Lives at '), home, button('Set the home of ' + p.name, () => change(() => call('cityHome', p.id, chosen(home) || null), chosen(home) ? `${p.name} lives at ${all.find((b) => b.id === chosen(home))?.name} now.` : `${p.name} lives where the city houses its staff.`))));
      // Clothing: each of the three is a choice or stays as the HR avatar has it.
      const worn = state.edits.wear?.[p.id] ?? {}, asIs = ['', 'As its avatar'];
      const top = select('Top of ' + p.name, [asIs, ...WEAR.tops.map(([name], i) => [String(i), name])], worn.top === undefined ? '' : String(worn.top));
      const bottom = select('Trousers of ' + p.name, [asIs, ...WEAR.bottoms.map(([name], i) => [String(i), name])], worn.bottom === undefined ? '' : String(worn.bottom));
      const hat = select('Hat of ' + p.name, [asIs, ...WEAR.hats.map(([id, name]) => [id, name])], worn.hat ?? '');
      li.append(row(node('span', 'Wears '), top, bottom, hat, button('Dress ' + p.name, () => {
        const wear = {};
        if (chosen(top) !== '') wear.top = Number(chosen(top));
        if (chosen(bottom) !== '') wear.bottom = Number(chosen(bottom));
        if (chosen(hat) !== '') wear.hat = chosen(hat);
        const any = Object.keys(wear).length > 0;
        return change(() => call('cityWear', p.id, any ? wear : null), any ? `${p.name} is dressed as you chose.` : `${p.name} is dressed as its HR avatar again.`);
      })));
      list.append(li);
    }
    peopleBox.append(list);
    out.append(peopleBox);
  }

  // ---- the layout as a file -----------------------------------------------------------------------
  const seed = input('City seed', state.seed, 32), example = select('Example layout', EXAMPLE_LAYOUTS.map((e) => [e.id, e.layout.name + ' · ' + e.about]), EXAMPLE_LAYOUTS[0].id);
  out.append(box(node('h3', 'Layouts'), text('Your changes are one small document. Save it as a file, load one, or start from an example. Loading replaces your changes; Undo brings them back.', true),
    row(button('Save the layout as a file…', () => act(async () => { const r = await call('cityExport'); say(r ? 'Layout saved.' : 'Nothing was saved.'); })),
      button('Load a layout file…', () => { let left = 0; return change(async () => { const r = await call('cityImport'); if (!r) throw Error('No file was chosen. Nothing was changed.'); left = r.roomsDropped ?? 0; },
        () => 'Layout loaded.' + (left ? ` ${left} furnished ${left === 1 ? 'room' : 'rooms'} did not fit this city and ${left === 1 ? 'was' : 'were'} left as generated.` : '')); })),
    row(example, button('Load this example', () => change(() => call('cityExample', chosen(example)), 'Example loaded. Undo brings your own changes back.'))),
    row(seed, button('Grow the city from this seed', () => change(() => call('citySeed', seed.value), 'The streets were grown again from the new seed. Named buildings and your changes stayed.')),
      button('Clear every change', () => change(() => call('cityReset'), 'Every change was cleared. Undo brings them back.')))));
  return out;
}
