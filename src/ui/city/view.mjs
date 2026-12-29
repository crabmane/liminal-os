// The city view: the Infinite City drawn in the map area of the window, walked with the keyboard,
// the mouse or a controller. It reads the saved city through the app's one IPC entry (ctx.call) and
// opens the same panels every other part of the app opens (ctx.open). It has no file, network or
// shell access.
import { createRenderer, MESH, STRIDE } from './gl.mjs';
import { project, clamp } from './math.mjs';
import { createWorld, chunkOf } from './world.mjs';
import { PRESETS, DEFAULT_PRESET, AUTO, AUTO_LABEL, envAt, buildRoom, INDOOR, themedEnv, putPart, putDrops, SLOT_RGB } from './scene.mjs';
import { fineRoom, fineFigure, fineSeated, fineBadge, finePart, dress, carLamps } from './cine/build.mjs';
import { SHAPES } from './cine/meshes.mjs';
import { createDetail, worthTrying, beatOf } from './cine/detail.mjs';
import { createAmbience } from './ambience.mjs';
import { drawMap } from './map2d.mjs';
import { cameraFor, groundAt, ZOOM } from './camera.mjs';
import { figure, seated, badge, WALKER } from './figure.mjs';
import { hexRgb } from './math.mjs';
import { drawFolk } from './folk.mjs';
import { MODES, stepWalker, stepFree, settle } from './walk.mjs';
import { padThroughCover } from './pad.mjs';
import { travelMenu, buildingCard, personCard } from './hud.mjs';
import { lampGame } from './game.mjs';
import { SPAWN, MODE_IDS, district, opensOf, validEdits, directory, normalizePrefs, actionFor, interior, roomSolid, roomPoint, keyLabel, DEFAULT_KEYS,
  accessOf, registration, cityIndex, documentEntry, pulseOf, pulseKey, liveOf, setPluginTypes,
  peopleOf, employeesOf, passersBy, passerAt, THEMES, districtAt, outerName,
  roomOf, spaceAt, arrival, roofSolid, spacePoint, foundEntries, outerEntries, buildingById, roomPieces,
  stationNear, stationsFor, stationEntries, trip, tripWords, routeTo, busStop, busLine, busLineName, traffic,
  MONORAIL, monorailStop, monorailNear, monorailStops, monorailWords, monorailEntries, monorailCars, monorailRide,
  hoursOf, seasonOf, skyOf, weathered, precipitation, strangeAt,
  scenesOf, scenesAt, overlayOf, OVERLAYS, OVERLAY_WORDS,
  recordOf, budgetLine, WEAR,
  createCrowd, folkOf, partOfDay, wayWords, FOLK_ROLES, createBrakes,
  walkBetween, walkAt, walkLength, samePlace, WALK_PACE, busRide, liftRide, trainRide, tunnelLamps, tunnelParts, ridersPlatform, STREET_LIFE } from '../../core/city/index.mjs';

export const FLAT = 'flat'; // the 2D city, for a device without WebGL2 or by choice
// The way a camera looks, as a line one unit long.
const aheadOf = (cam) => { const v = [0, 1, 2].map((i) => cam.target[i] - cam.eye[i]), n = Math.hypot(...v) || 1; return v.map((x) => x / n); };
// Whether a building's name label anchored at (x, y) in a picture w by h stays clear of the corner that holds
// the place name, the minimap and the figures, and of the row of buttons along the bottom. A label
// is centred on its anchor and may be 200 px wide, so the corner counts 100 px wider than it is.
export const labelClear = (x, y, w, h, minimap = true, legend = false) => !(x < 290 && y < (minimap ? 312 : 72) + (legend ? 130 : 0)) && y < h - 64 && y > 20;
export const SLOW_FPS = 20, SLOW_SECONDS = 5; // below this for this long, the owner is told about the lighter presets
export const QUIET_MS = 4000; // the hint waits until the app's notice line has been still this long
// The first key set for an action, as it is written on screen.
const keyFor = (keys, action) => keyLabel((keys?.[action]?.length ? keys[action] : DEFAULT_KEYS[action])[0]);
// The line of help under the picture, written from the keys as they are set now, so a changed key is
// never taught wrongly.
export function helpLine(keys = DEFAULT_KEYS) {
  const k = (a) => keyFor(keys, a), arrows = k('turnLeft') === 'Arrow Left' && k('turnRight') === 'Arrow Right';
  return `${k('forward')} ${k('left')} ${k('back')} ${k('right')} walk · ${arrows ? 'arrow keys turn' : k('turnLeft') + ' and ' + k('turnRight') + ' turn'} · ${k('sprint')} sprints · ${k('use')} opens the nearest door · ${k('enter')} goes inside · ${k('camera')} camera · ${k('map')} map · ${k('travel')} fast travel`;
}
const HELP = helpLine();
const MAP_ZOOM = 260;
// What a character's status light says. Only recorded states have one; idle and off duty have none.
const BADGE = Object.freeze({ working: [0.45, 0.95, 0.6], waiting: [1, 0.82, 0.35], held: [1, 0.35, 0.3] });
const POSE_WORD = Object.freeze({ working: 'working', waiting: 'waiting for you', held: 'held', idle: 'idle', off_duty: 'off duty' });
const SCENERY_LOOKS = Object.freeze([[0.42, 0.43, 0.46], [0.36, 0.38, 0.42], [0.48, 0.46, 0.44], [0.33, 0.35, 0.38]].map((c) => Object.freeze({ skin: c, top: c, bottom: c.map((v) => v * 0.7), hair: c.map((v) => v * 0.6) })));
const SEE_PEOPLE = 140; // metres
const MAX_FRAME = 0.25, MAX_STEP = 0.05; // seconds: the longest frame that counts in full, and the longest single walking step

// Why a building opens nothing, in words. Used by the view and by the directory panel.
export const closedReason = (building, hasPanel) => accessOf(building, hasPanel).reason;

export function cityView(ctx) {
  const layer = ctx.layer, doc = layer.ownerDocument, win = doc.defaultView ?? globalThis;
  const el = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const canvas = el('canvas', 'city-canvas'), flatCanvas = el('canvas', 'city-flat'), labels = el('div', 'city-labels');
  const hud = el('div', 'city-hud'), place = el('p', 'city-place'), skyLine = el('p', 'city-sky'), prompt = el('button', 'city-use'), minimap = el('canvas', 'city-minimap');
  const bar = el('div', 'city-bar'), stats = el('p', 'city-stats'), trouble = el('p', 'city-trouble'), help = el('p', 'city-help', HELP);
  for (const c of [canvas, flatCanvas]) { c.tabIndex = 0; c.setAttribute('aria-label', 'The Infinite City. ' + HELP + '.'); }
  flatCanvas.hidden = true; prompt.hidden = true; prompt.type = 'button'; trouble.hidden = true;
  trouble.setAttribute('role', 'alert'); // what went wrong is read out at once, not found by looking
  for (const n of [labels, stats, help]) n.setAttribute('aria-hidden', 'true');
  minimap.width = 168; minimap.height = 168; minimap.setAttribute('role', 'button'); minimap.setAttribute('aria-label', 'Minimap. Opens the map from above.'); minimap.tabIndex = 0;
  place.setAttribute('role', 'status'); place.setAttribute('aria-live', 'polite');
  // What is within reach, for a screen reader: the prompt's own words, said when they change. The
  // prompt is a button that comes and goes, which a screen reader would not announce by itself.
  const spoken = el('p', 'sr-only city-near'); spoken.setAttribute('role', 'status'); spoken.setAttribute('aria-live', 'polite');
  const speak = () => { const t = prompt.hidden ? '' : prompt.textContent; if (spoken.textContent !== t) spoken.textContent = t; };
  bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', 'City view');
  const camButton = el('button', null, ''), mapButton = el('button', null, 'Map'), travelButton = el('button', null, 'Travel'), dirButton = el('button', null, 'Directory'), closeButton = el('button', null, 'Close city');
  const graphics = el('select'); graphics.setAttribute('aria-label', 'City graphics');
  for (const p of [{ id: AUTO, label: AUTO_LABEL }, ...Object.values(PRESETS), { id: FLAT, label: '2D map (lightest)' }]) { const o = el('option', null, p.label); o.value = p.id; graphics.append(o); }
  for (const b of [camButton, mapButton, travelButton, dirButton, closeButton]) b.type = 'button';
  // The question the map answers in colour, with its legend in words beside the picture.
  const overlayPick = el('select'); overlayPick.setAttribute('aria-label', 'Map overlay');
  for (const id of OVERLAYS) { const o = el('option', null, id === 'none' ? 'Overlay: none' : 'Overlay: ' + OVERLAY_WORDS[id].toLowerCase()); o.value = id; overlayPick.append(o); }
  const legend = el('div', 'city-legend'); legend.hidden = true; legend.setAttribute('role', 'region'); legend.setAttribute('aria-label', 'Map overlay');
  // The list and its legend sit together by the minimap, clear of the app's panel on the right.
  const overlayBox = el('div', 'city-overlay'); overlayBox.append(overlayPick, legend);
  // What the room's building shows of the app's work, in words, while the walker is inside it.
  const workLine = el('p', 'city-board'); workLine.hidden = true; workLine.setAttribute('role', 'status');
  bar.append(camButton, mapButton, travelButton, graphics, dirButton, closeButton);

  const world = createWorld();
  const player = { x: SPAWN.x, z: SPAWN.z, yaw: SPAWN.yaw, pitch: 0 }, free = { x: SPAWN.x, y: 70, z: SPAWN.z + 90, yaw: 0, pitch: -0.55 };
  const view = { zoom: ZOOM.start, back: 6, pan: [0, 0] };
  const input = {}, padMemory = {}, padLatch = {}, crowd = SHAPES.map(() => []), dynamic = crowd[MESH.box]; // people and what is lit by the hour: plain boxes, or the finer shapes of the Cinematic look
  let prefs = normalizePrefs(), saved = { seed: null, edits: null };
  let active = false, renderer = null, tried = false, raf = 0, last = 0, stride = 0, near = null, env = envAt(12), envDue = 0, sprinting = false;
  const fleet = SHAPES.map(() => []), TRAFFIC_REACH = 150, paints = new Map(); // traffic instances for each mesh, rebuilt every frame
  const paintRgb = (hex) => { if (!paints.has(hex)) paints.set(hex, hexRgb(hex)); return paints.get(hex); };
  let shownTraffic = 0, hadTraffic = false;
  // The air: the sky over the city now, its season, what falls from it, and the ambient sound.
  let sky = null, season = 'summer', shownSeason = null, hours = 12, shownDrops = 0, hadDrops = false, strange = [];
  const drops = [[], [], [], []], ambience = createAmbience(win);
  const SHADE = { skin: [0.05, 0.05, 0.06], top: [0.04, 0.04, 0.05], bottom: [0.03, 0.03, 0.04], hair: [0.03, 0.03, 0.03] };
  let who = null;    // the agent within reach whose card the use key opens: { person, distance }
  let spot = null;   // the stairs of a subway station or a bus stop within reach on the street: { kind, id, label, distance, ... }
  let inside = null; // { building, room, kind, back, shown } while the walker is in a room, on a service level or in a passage
  let above = null;  // { building, roof } while the walker stands on a building's roof, out in the city
  let models = new Map(); // imported models in use: id -> { size } once its triangles are with the renderer
  let people = []; // every agent as a character, from the last recorded state (src/core/city/people.mjs)
  let live = { state: null, pulse: null, key: '' }, liveDue = 0; // the app's recorded state, as the city last read it
  let hudDue = 0, labelDue = 0, shownPreset = null, mapDue = 0, frames = 0, fpsAt = 0, fps = 0, revision = -1, drag = null, labelPool = [], speechPool = [], lastCam = null;
  let loadedFor = null; // the world whose city is loaded
  // Characters on their way from their last recorded place to the present one (src/core/city/walks.mjs).
  // A walk is scenery between two recorded states; the label keeps saying the recorded state.
  const walks = new Map();
  let lastPlace = new Map();
  let padSprint = false; // a controller's sprint button, held this frame
  // The city at work (src/core/city/scenes.mjs): what the record says, the scenes each building
  // shows for it, and the overlay chosen for the map. All of it is read from the last recorded state.
  let scenes = null, overlay = null, shownOverlay = null, nearSigns = [], signsDue = 0;
  const sceneCache = new Map();
  const scenesFor = (b) => { if (!sceneCache.has(b.id)) sceneCache.set(b.id, scenesAt(b, scenes, people)); return sceneCache.get(b.id); };
  const SCENE_RGB = { meeting: hexRgb('#ffe7a8'), office: hexRgb('#9bf6a5'), alert: hexRgb('#ff6b6b'), archive: hexRgb('#8fb8ff'), budget: hexRgb('#ffd95a') };
  // The monorail on the flat map: where the line runs and the stops near the walker.
  const monoMap = () => (saved.seed ? { z: MONORAIL.z, stops: monorailStops(saved.seed, saved.edits, districtAt(chunkOf(player.x), MONORAIL.cz).grid[0], 4).map((s) => s.x) } : null);
  function refreshOverlay(pulse = live.pulse) {
    overlay = overlayOf(prefs.overlay, { scenes, pulse, people, buildings: named() });
    layer.dataset.overlay = prefs.overlay; mapDue = 0;
    legend.hidden = !overlay;
    if (!overlay) { legend.replaceChildren(); return; }
    const list = el('ul');
    for (const e of overlay.legend) { const li = el('li'); if (e.color) { const sw = el('span', 'city-swatch'); sw.style.background = e.color; li.append(sw); } li.append(el('span', null, e.label)); list.append(li); }
    legend.replaceChildren(el('h4', null, overlay.title), list);
  }
  // A ride being watched: { plan, t, y, leg, words, finish, onLeg }. The rider's eye follows the plan
  // (src/core/city/rides.mjs) until it ends or the use key skips it; finish puts the walker where
  // the ride leads. With motion reduced, and on the 2D map, there is no ride to watch: only finish.
  let ride = null;
  // The folk of the streets and the traffic that gives way (src/core/city/folk.mjs, brakes.mjs): scenery
  // that takes notice of the walker, the weather, the hour, one another and of work the record says was
  // finished. felt is how the walker moves, as others see it; news is what was finished lately; honks
  // are the horns that sound now; met is the passer-by the use key would say hello to.
  const crowdOf = createCrowd(), brakes = createBrakes(), felt = { x: SPAWN.x, z: SPAWN.z, vx: 0, vz: 0, still: 0 }, turns = new Map();
  let news = [], honks = [], met = null, folkKey = '', shownFolk = 0, unfinished = null, hadCones = false, flown = 0, readAt = 0, closings = 0, moments = 0; // moments: seconds this view has been moving
  const lively = () => prefs.passersBy && prefs.reactions && preset().props !== false && !!saved.seed && !isFlat();
  const forgetFolk = () => { crowdOf.clear(); folkKey = ''; met = null; }, forgetTraffic = () => { brakes.clear(); honks = []; };
  function feel(dt) {
    const dx = player.x - felt.x, dz = player.z - felt.z, far = Math.hypot(dx, dz) > 3; // put somewhere else, not walked there
    felt.x = player.x; felt.z = player.z;
    moments += dt;
    if (dt <= 0) return;
    felt.vx = far ? 0 : dx / dt; felt.vz = far ? 0 : dz / dt;
    felt.still = far ? 0 : Math.hypot(felt.vx, felt.vz) < 0.2 ? felt.still + dt : 0;
  }
  // Facts a passer-by may mention: all of them true of this city as it stands.
  function folkFacts() {
    const st = stationNear(saved.seed, saved.edits, player.x, player.z), asks = people.find((p) => p.pose === 'waiting'), busy = asks ? named().find((b) => b.id === asks.workId) : null, cx = chunkOf(player.x), cz = chunkOf(player.z), d = district(world.block(cx, cz).districtId), at = districtAt(cx, cz);
    return { hours, fall: sky?.fall, kind: sky?.kind, station: st?.name, way: st ? wayWords(stationDoor(st).x - player.x, stationDoor(st).z - player.z) : null, waiting: busy?.name ?? null, place: d?.name ?? saved.edits?.districts?.[at.id]?.name ?? outerName(saved.seed, at.grid[0], at.grid[1]) };
  }
  function sayHello() {
    const a = met?.who, text = a ? crowdOf.talk(a.id, folkFacts()) : null;
    if (!text) return false;
    const role = FOLK_ROLES[a.p.role];
    ctx.say(role[0].toUpperCase() + role.slice(1) + ' says: “' + text + '” (scenery)');
    labelDue = 0;
    return true;
  }
  const MONO_RGB = { beam: hexRgb('#8f97a3'), pillar: hexRgb('#6b6b70'), platform: hexRgb('#55565a'), lift: hexRgb('#3f6f7a'), sign: hexRgb('#c9a7ff'), car: hexRgb('#c9c4b5') };
  const TUNNEL_RGB = [[0.13, 0.13, 0.15], [0.3, 0.31, 0.34], [0.52, 0.52, 0.55], [0.22, 0.18, 0.15]]; // shell, rib, rail, sleeper
  let slowFor = 0, slowTold = false; // seconds in a row under SLOW_FPS, and whether the owner was told (once per session)
  const reduced = () => doc.documentElement.dataset.motion === 'reduce';
  // Low effects also holds everything that would loop for ever: traffic, passers-by, rain and water.
  const loopsHeld = () => reduced() || doc.documentElement.dataset.effects === 'low';
  // Whether this device was tried and gave no WebGL2. Before the city is first opened nothing has been
  // tried, so the owner's choices are kept as they are and not taken for a device that cannot draw.
  const unsupported = () => tried && !renderer;
  const isFlat = () => prefs.preset === FLAT || unsupported();
  // The look in use. "Automatic" is Cinematic where a graphics card draws and Enhanced PS2 where the
  // processor does. The Cinematic look takes a moment to be made, and a device may not be able to draw
  // it at all: until it is ready, or for good, the city is drawn in the look that stands in for it.
  let fineNow = false, fineNo = false, detail = null, movedLamps = [], beats = [], waited = 0, toldWait = false, eased = false; // beats: frame times while a lighter look is drawn; eased: this session asked for low effects, so the look is not the saved one
  const cannot = () => { if (prefs.preset !== AUTO) ctx.say('The Cinematic look cannot be drawn on this device, so the city is drawn as ' + PRESETS[look()].label + '.'); };
  const wanted = () => (prefs.preset === AUTO ? (worthTrying(renderer?.name) && !fineNo ? 'cine' : DEFAULT_PRESET) : prefs.preset);
  const look = () => { const id = wanted(); return id === 'cine' && !fineNow ? (prefs.preset === AUTO ? DEFAULT_PRESET : 'modern') : id; };
  const preset = () => PRESETS[look()] ?? PRESETS[DEFAULT_PRESET];
  function readyLook(dt) {
    const broke = fineNow && !fineNo && !!renderer.whyNotFine; if (broke) fineNo = true; // it was given up in the middle of a frame
    const want = wanted() === 'cine' && !isFlat() && !fineNo;
    if (want === fineNow) return;
    if (!want) { renderer.fine?.(false); fineNow = false; beats = []; if (broke) cannot(); }
    else {
      const got = renderer.fine ? renderer.fine(true) : false;
      if (got === 'wait') {
        layer.dataset.look = 'making'; waited += dt;
        // A few seconds as a rule; a slow processor or a slow shader compiler takes longer. Whoever waits is told, once.
        if (waited > 5 && !toldWait) { toldWait = true; ctx.say('Cinematic is being made ready for this device. This can take a minute; the city stays as it is until then.'); }
        return;
      }
      if (!got) { fineNo = true; delete layer.dataset.look; cannot(); apply(); return; }
      if (renderer.took) layer.dataset.made = JSON.stringify(renderer.took);
      fineNow = true; detail = createDetail({ start: worthTrying(renderer.name) ? 2 : 0, screen: beatOf(beats) ?? undefined });
    }
    layer.dataset.look = fineNow ? 'fine' : 'plain'; hadTraffic = hadDrops = hadCones = true; apply(); void standModels(); // apply() sees the look change and has the city or the room built again
  }
  const mode = () => (isFlat() ? 'top' : inside ? 'first' : prefs.mode);
  // What stops the walker: the room's walls and furniture inside, the city's buildings and props outside.
  // An imported model stops the walker like a box of its own size.
  function modelAt(x, z, r) {
    for (const m of saved.edits?.models ?? []) {
      const size = models.get(m.asset)?.size;
      if (!size) continue;
      const k = m.scale / 100, w = (m.rot % 2 ? size[2] : size[0]) * k / 2, d = (m.rot % 2 ? size[0] : size[2]) * k / 2;
      if (x + r > m.x - w && x - r < m.x + w && z + r > m.z - d && z - r < m.z + d) return m;
    }
    return null;
  }
  const ground = { solid: (x, z, r) => (inside ? (roomSolid(inside.room, x, z, r) ? inside.room : null) : above ? (roofSolid(above.roof, x, z, r) ? above.roof : null) : world.solid(x, z, r) ?? modelAt(x, z, r)) };
  // Fetch the triangles of the models that stand in the city and tell the renderer where each stands.
  // The window never reads a file: the main process read and checked each model when it was imported.
  async function standModels() {
    const placed = saved.edits?.models ?? [];
    for (const id of new Set(placed.map((m) => m.asset))) {
      if (models.has(id)) continue;
      try { const mesh = await ctx.call('cityModelMesh', id); models.set(id, { size: mesh.size }); renderer?.model?.(id, new Float32Array(mesh.positions), new Float32Array(mesh.colors)); }
      catch { models.set(id, { size: null }); /* a layout that names a model this world does not have: nothing is drawn for it */ }
    }
    for (const id of models.keys()) {
      const mine = placed.filter((m) => m.asset === id), data = new Float32Array(mine.length * STRIDE);
      mine.forEach((m, i) => data.set([m.x, 0.2, m.z, m.scale / 100, m.scale / 100, m.scale / 100, 1, 1, 1, -m.rot * Math.PI / 2, 0, 0, 0, 0], i * STRIDE));
      renderer?.stand?.(id, data, mine.length);
    }
    layer.dataset.models = String(placed.filter((m) => models.get(m.asset)?.size).length);
  }
  const mapMode = () => mode() === 'top' || mode() === 'iso';
  const surface = () => (isFlat() ? flatCanvas : canvas);
  const focusView = () => surface().focus?.();

  const named = () => (saved.seed ? directory(saved.seed, saved.edits) : []);
  // Documents are looked up in the Memory Archive's own index when three or more letters are typed.
  const findDocuments = async (q) => { try { const r = await ctx.call('harnessMemories', { q, limit: 6 }); return (r?.memories ?? []).map((m) => documentEntry(named(), m)).filter(Boolean); } catch { return []; } };
  const travel = travelMenu(doc, { entries: () => [...cityIndex(named(), live.state), ...outerEntries(saved.seed, saved.edits), ...stationEntries(saved.seed, saved.edits), ...monorailEntries(saved.seed, saved.edits), ...foundEntries(saved.seed, saved.edits, saved.found ?? [])], find: findDocuments, closed: focusView,
    pick: (b, e) => { if (e?.kind === 'station') goToStation(e.station); else if (e?.kind === 'monorail') goToMonorail(e.stop); else if (e?.kind !== 'agent' || !goToPerson(e.entity)) goTo(b); } });
  // The rides menu: the stations a train goes to from this platform, or the stops of the bus line at this stop.
  let rideList = [];
  const rides = travelMenu(doc, { entries: () => rideList, pick: (b, e) => e.go(), closed: focusView, heading: 'Where to?', hint: 'Station or stop…', what: 'stop', name: 'city-rides' });
  const standing = () => { const off = inside ? inside.back : above ? doorBack(above.building) : null; return off ?? { x: player.x, z: player.z }; };
  const card = buildingCard(doc, { enter: (b) => openBuilding(b), inside: (b) => enter(b), go: (b) => goTo(b), live: (b) => liveOf(b, live.pulse), staff: (b) => people.filter((p) => p.workId === b.id),
    route: (b) => { try { return routeTo(saved.seed, saved.edits, standing(), b).words; } catch { return ''; } }, closedReason: (b) => closedReason(b, ctx.hasPanel), closed: focusView,
    work: (b) => [...scenesFor(b).map((s) => s.line), ...(overlay?.entries.has(b.id) ? [`${OVERLAY_WORDS[prefs.overlay]} overlay: ${overlay.entries.get(b.id).line}`] : [])] });
  // An agent's card: what is recorded of it, read from the app's own records when the card opens.
  const person = personCard(doc, { go: (p) => goToPerson(p.id), file: () => ctx.open('hr'), closed: () => { delete layer.dataset.person; focusView(); } });
  let personAsked = 0;
  const readOr = async (name) => { try { return await ctx.call(name); } catch { return null; } };
  const wornWords = (p) => {
    const w = saved.edits?.wear?.[p.id];
    if (!w) return 'Dressed as its HR avatar has it.';
    return 'Wears, by your choice: ' + [w.top !== undefined ? WEAR.tops[w.top][0].toLowerCase() + ' top' : null, w.bottom !== undefined ? WEAR.bottoms[w.bottom][0].toLowerCase() + ' trousers' : null, w.hat && w.hat !== 'none' ? WEAR.hats.find(([id]) => id === w.hat)[1].toLowerCase() : null].filter(Boolean).join(', ') + '.';
  };
  // Open the card of one agent. The three reads are the HR screen's, the class list's and the
  // Treasury's own; a read that fails is named on the card and nothing is made up for it.
  async function about(id) {
    const p = people.find((x) => x.id === id);
    if (!p) return false;
    const all = named(), work = all.find((b) => b.id === p.workId), home = all.find((b) => b.id === p.homeId), mine = ++personAsked;
    travel.close(); rides.close(); card.close(); game.close();
    person.show(p, { work: `Works at ${work?.name ?? 'its workplace'}${saved.edits?.posts?.[p.id] ? ' (your choice)' : ''}.`, home: `Lives at ${home?.name ?? 'its workplace'}${p.housed ? ' (your choice)' : ''}.`, wears: wornWords(p), canFile: ctx.hasPanel?.('hr') === true });
    layer.dataset.person = p.id;
    const [personnel, classes, treasury] = await Promise.all([readOr('harnessPersonnel'), readOr('harnessClasses'), readOr('harnessTreasury')]);
    if (mine !== personAsked || person.person !== p) return true;
    person.fill(p, recordOf(p.id, { state: live.state, personnel, classes, treasury }));
    return true;
  }
  // The Arcade's game (game.mjs): a dialog of its own that asks the app for nothing.
  const game = lampGame(doc, { seed: () => saved.seed ?? 'liminal-city', closed: focusView });
  hud.append(place, skyLine, workLine, prompt, spoken, minimap, overlayBox, bar, help, stats, trouble, travel.element, rides.element, card.element, person.element, game.element);
  layer.replaceChildren(canvas, flatCanvas, labels, hud);

  function apply() {
    canvas.hidden = isFlat(); flatCanvas.hidden = !isFlat();
    const line = helpLine(prefs.keys);
    if (help.textContent !== line) { help.textContent = line; for (const c of [canvas, flatCanvas]) c.setAttribute('aria-label', 'The Infinite City. ' + line + '.'); }
    labels.hidden = isFlat(); // what somebody says is shown whether or not names are
    minimap.hidden = !prefs.minimap || !!inside;
    camButton.textContent = 'Camera: ' + MODES.find((m) => m[0] === mode())[1];
    camButton.disabled = isFlat() || !!inside;
    const chosen = unsupported() ? FLAT : prefs.preset;
    for (const o of graphics.querySelectorAll('option')) { o.disabled = unsupported() && o.value !== FLAT; o.toggleAttribute('selected', o.value === chosen); }
    try { graphics.value = chosen; } catch { /* a document without live form controls keeps the attribute */ }
    for (const o of overlayPick.querySelectorAll('option')) o.toggleAttribute('selected', o.value === prefs.overlay);
    try { overlayPick.value = prefs.overlay; } catch { /* as above */ }
    if (shownOverlay !== prefs.overlay) { shownOverlay = prefs.overlay; refreshOverlay(); }
    layer.dataset.mode = mode(); layer.dataset.preset = isFlat() ? FLAT : look();
    if (shownPreset !== preset()) { shownPreset = preset(); world.set({ preset: shownPreset }); if (inside) inside.shown = false; }
    if (inside?.building) layer.dataset.inside = inside.building.id; else delete layer.dataset.inside;
    const space = inside ? inside.kind : above ? 'roof' : null;
    if (space) layer.dataset.space = space; else delete layer.dataset.space;
  }
  // The saved choices, read once. City Hall can change one before the city was ever opened, and what is
  // assumed until then must neither be shown there nor be saved over the owner's own keys.
  // One reading for all who wait, so a second change made meanwhile does not undo the first.
  let known = false, learning = null;
  const learn = () => (known ? null : learning ??= ctx.call('cityPrefsGet')
    .then((p) => { prefs = normalizePrefs(p); known = true; }, () => { /* the defaults stand, and are read again next time */ }).finally(() => { learning = null; }));
  // Change one or more choices, show them at once and save them in the profile.
  async function setPrefs(change, { save = true, saved } = {}) {
    if (!known) await learn();
    if (Object.hasOwn(change, 'preset')) eased = false;
    const before = prefs.preset;
    prefs = normalizePrefs({ ...prefs, ...change }, prefs);
    if (['passersBy', 'reactions', 'streetLife', 'clock'].some((k) => Object.hasOwn(change, k))) forgetFolk();
    if (Object.hasOwn(change, 'streetLife')) forgetTraffic(); // other vehicles, so nobody is held any more
    apply(); envDue = 0;
    if (!save) return prefs;
    try { prefs = normalizePrefs(await ctx.call('cityPrefsSet', change), prefs); if (eased) prefs = normalizePrefs({ ...prefs, preset: 'lite' }); apply(); saved?.(); }
    catch (e) {
      // A graphics choice the app refused is not left on screen as if it had been made.
      if (Object.hasOwn(change, 'preset')) { prefs = normalizePrefs({ ...prefs, preset: before }, prefs); apply(); }
      ctx.say(e.message);
    }
    return prefs;
  }
  function setMode(next) {
    if (!MODE_IDS.includes(next) || isFlat()) return;
    if (inside) { ctx.say('Inside a building the camera stays in first person.'); return; }
    if (next === 'free') Object.assign(free, { x: player.x, y: 60, z: player.z + 70, yaw: 0, pitch: -0.6 });
    view.pan = [0, 0];
    void setPrefs({ mode: next });
    ctx.say('Camera: ' + MODES.find((m) => m[0] === next)[1] + '.');
  }
  function setPreset(id) {
    if (id !== FLAT && id !== AUTO && !Object.hasOwn(PRESETS, id)) return Promise.resolve(prefs);
    if (id !== FLAT && unsupported()) { ctx.say('This device has no WebGL2, so the city stays a 2D map.'); apply(); return Promise.resolve(prefs); }
    // The flat map has no inside and no rides: a ride under way is finished where it was going
    // (never left running to arrive later, in a room the map cannot show), and then the walker is
    // put on the street.
    if (id === FLAT) { endRide(); leave(true); }
    if (id === 'cine' || id === AUTO) fineNo = false; // asked for: tried again
    // Said only once it is saved: a refused choice must not be announced as made.
    return setPrefs({ preset: id }, { saved: () => ctx.say(id === FLAT ? 'City drawn as a 2D map.' : 'City graphics: ' + (id === AUTO ? AUTO_LABEL : PRESETS[id].label) + '.') });
  }
  async function load() {
    try {
      const s = await ctx.call('cityState');
      // Two worlds can both be at revision 1 with different cities, so the world is part of what was loaded.
      const of = ctx.world?.() ?? null;
      if (s.revision === revision && of === loadedFor && world.ready) return;
      if (of !== loadedFor || s.seed !== saved.seed) { unfinished = null; news = []; forgetFolk(); forgetTraffic(); } else folkKey = ''; // another world has other streets, and its work is no news here; after a change to this one the streets are looked at again
      revision = s.revision; loadedFor = of;
      setPluginTypes(s.pluginTypes ?? []);
      saved = { seed: s.seed, edits: validEdits(s.edits), found: Array.isArray(s.found) ? s.found : [] };
      // In a building's room, a change to the city (a piece of furniture, say) leaves the walker in that room.
      const was = inside?.kind === 'room' && inside.building ? { id: inside.building.id, x: player.x, z: player.z, yaw: player.yaw } : null;
      leave(true);
      world.set({ ...saved, preset: preset(), theme: THEMES[saved.edits.theme] ?? THEMES.standard });
      layer.dataset.theme = saved.edits.theme;
      await standModels();
      [player.x, player.z] = settle(ground, player.x, player.z);
      const b = was ? buildingById(saved.seed, saved.edits, was.id) : null, room = b && !isFlat() ? roomOf(saved.seed, saved.edits, b) : null;
      if (room) {
        inside = { building: b, room, kind: 'room', shown: false, back: doorBack(b) };
        // Where the walker stood, unless something stands there now: then by the door.
        Object.assign(player, roomSolid(room, was.x, was.z) ? { x: room.spawn.x, z: room.spawn.z, yaw: room.spawn.yaw } : { x: was.x, z: was.z, yaw: was.yaw }, { pitch: 0 });
        apply(); hudNow();
      }
      trouble.hidden = true;
    } catch (e) { trouble.textContent = e.message; trouble.hidden = false; }
  }
  // Reading the graphics cards can start a program (nvidia-smi), so an open city does it once a
  // minute at most. A closed city starts none and drops a reading that has grown old.
  let cards = null, cardsAt = -Infinity;
  async function readCards() {
    const now = (ctx.now ?? Date.now)();
    if (now - cardsAt < 60000) return;
    if (!active) { cards = null; return; }
    cardsAt = now;
    try { cards = await ctx.call('modelFit', 'cards'); } catch { cards = null; }
    if (active) await readLive();
  }
  // Read the app's recorded state and light the windows from it. A building with no live source
  // keeps its scenery windows; a failed read leaves the last reading and never invents one.
  let reads = 0, drawnRead = 0;
  async function readLive() {
    const turn = ++reads, sitting = closings;
    let state = null, machine = null;
    try { state = await ctx.call('harnessState'); } catch { /* no harness in this world, or it is closed */ }
    try { machine = await ctx.call('serverRoom'); } catch { /* no reading */ }
    // The cards are not waited for: a driver may take seconds, and people and windows need not.
    void readCards();
    if (turn < drawnRead) return live.pulse; // a newer look has been drawn already
    drawnRead = turn;
    const pulse = pulseOf(state, machine, cards), key = pulseKey(pulse);
    const changed = key !== live.key;
    live = { state: pulse ? state : null, pulse, key };
    people = pulse ? peopleOf(state, named(), saved.edits?.posts ?? {}, { homes: saved.edits?.homes ?? {}, wear: saved.edits?.wear ?? {} }).map((p) => ({ ...p,
      rgb: { skin: hexRgb(p.look.skin), top: hexRgb(p.look.top), bottom: p.look.bottom ? hexRgb(p.look.bottom) : hexRgb(p.look.top).map((v) => v * 0.45), hair: hexRgb(p.look.hair), hat: p.look.hat, hatColor: hexRgb(p.look.top).map((v) => v * 0.7) } })) : [];
    if (person.person) { const again = people.find((p) => p.id === person.person.id); if (!again) person.close(); }
    // Whoever's recorded place changed since the last look walks there, if the way is short enough
    // to watch. Seen for the first time, too far, or with motion reduced, a character is simply there.
    const places = new Map(), all = named();
    for (const p of people) {
      const was = lastPlace.get(p.id);
      if (was && !samePlace(was, p.place)) {
        const legs = active && world.ready && !reduced() ? walkBetween(was, p.place, { building: (id) => all.find((b) => b.id === id) ?? null, streetSolid: (x, z) => !!world.solid(x, z, 0.3), room: (b) => roomOf(saved.seed, saved.edits, b) }) : null;
        if (legs) walks.set(p.id, { legs, metres: walkLength(legs), gone: 0 }); else walks.delete(p.id);
      }
      places.set(p.id, p.place);
    }
    lastPlace = places;
    for (const id of walks.keys()) if (!places.has(id)) walks.delete(id);
    layer.dataset.walking = String(walks.size);
    layer.dataset.people = String(people.length);
    // A task that was open at the last reading and is done at this one: the street hears of it, by the door of whoever did it.
    // Only work seen to end is news: not what ended while nobody looked (the city closed, the window asleep).
    const seen = Date.now(), fresh = seen - readAt < 60000; readAt = seen;
    const tasks = Array.isArray(state?.tasks) ? state.tasks : [], ended = unfinished && fresh ? tasks.filter((t) => t?.status === 'done' && unfinished.has(t.id)) : [];
    for (const t of ended) { const b = all.find((x) => x.id === people.find((p) => p.id === t.agentId)?.workId); if (b) news.push({ id: String(t.id), x: b.door[0], z: b.door[1], name: b.name, until: moments + 14 }); }
    // A reading asked for before the city was closed is no baseline either, however late it comes in.
    unfinished = pulse && sitting === closings ? new Set(tasks.filter((t) => t && t.status !== 'done').map((t) => t.id)) : null;
    // The scenes and the overlay are read from the same state, each time it is read.
    scenes = scenesOf(state, Date.now()); sceneCache.clear();
    layer.dataset.scenes = String(all.reduce((n, b) => n + scenesFor(b).filter((s) => s.on).length, 0));
    refreshOverlay(pulse);
    if (changed) { world.relight((b) => liveOf(b, pulse)?.share ?? null); layer.dataset.live = pulse ? 'on' : 'off'; }
    return pulse;
  }
  function openBuilding(b) {
    const why = closedReason(b, ctx.hasPanel), opens = opensOf(b);
    if (why) { ctx.say(b.name + ': ' + why); return false; }
    if (opens.panel) ctx.open(opens.panel, opens.arg ?? null);
    else if (opens.action === 'finder') ctx.finder();
    else if (opens.action === 'map') { setMode('top'); view.zoom = MAP_ZOOM; }
    else if (opens.action === 'travel') travel.show();
    else if (opens.action === 'room') ctx.room(opens.arg);
    return true;
  }
  // Walk into a building: its generated room takes the street's place until the way out is used.
  // The room only shows the building; what the building opens is still opened by openBuilding.
  function enter(b) {
    if (isFlat()) { ctx.say('The 2D map has no interiors. Open ' + b.name + ' from its card instead.'); return false; }
    const room = roomOf(saved.seed, saved.edits, b);
    if (!room) { ctx.say(b.name + ' is a street terminal. It has no inside.'); return false; }
    leave(true);
    inside = { building: b, room, kind: 'room', shown: false, back: doorBack(b) };
    Object.assign(player, { x: room.spawn.x, z: room.spawn.z, yaw: room.spawn.yaw, pitch: 0 });
    view.pan = [0, 0]; card.close(); apply(); hudNow(); focusView();
    ctx.say('Inside ' + b.name + ': ' + room.name + '.');
    return true;
  }
  function startRide(plan, words, finish, { before = null, onLeg = null } = {}) {
    rides.close(); travel.close(); card.close(); view.pan = [0, 0];
    before?.();
    if (reduced() || isFlat()) { finish(); return false; }
    const at = plan.at(0);
    ride = { plan, t: 0, y: at.y, leg: at.leg ?? null, words, finish, onLeg };
    Object.assign(player, { x: at.x, z: at.z, yaw: at.yaw, pitch: at.pitch });
    layer.dataset.ride = plan.kind; hudNow(); focusView();
    ctx.say(words + '. ' + keyFor(prefs.keys, 'use') + ' skips the ride.');
    return true;
  }
  // After a change of place the words on screen (where the walker is, what is in reach) are written
  // in the same step as the view's state, not a frame later: whoever reads one (a screen reader, a
  // check of the window) never finds the other still saying where the walker was.
  function hudNow() {
    hudDue = 0;
    if (active && world.ready && last >= 0) { hudDue = last + 100; refreshHud(last); }
  }
  // The ride is over (or skipped): the walker is where it leads.
  function endRide() {
    if (!ride) return;
    const r = ride; ride = null; delete layer.dataset.ride; delete layer.dataset.y;
    r.finish(); hudNow();
  }
  // A ride given up for a cut to somewhere else (fast travel).
  function dropRide() { ride = null; delete layer.dataset.ride; delete layer.dataset.y; }
  // Where the walker stands after leaving a building: on the street by its door, facing away from it.
  function doorBack(b) {
    const [bx, bz] = settle(world, b.door[0], b.door[1]);
    return { x: bx, z: bz, yaw: Math.atan2(b.x + b.w / 2 - bx, -(b.z + b.d / 2 - bz)) + Math.PI };
  }
  // Back out to the street, by the door of the building the walker is in, under or on top of.
  function leave(quiet = false) {
    if (!inside && !above) return false;
    const building = (inside ?? above).building, back = inside ? inside.back : doorBack(building);
    inside = null; above = null; rides.close(); game.close();
    Object.assign(player, { x: back.x, z: back.z, yaw: back.yaw, pitch: 0 });
    world.touch(); apply(); hudNow(); void standModels();
    if (!quiet) ctx.say(building ? 'Back on the street by ' + building.name + '.' : 'Back on the street.');
    return true;
  }
  // Inside, the use key works on the nearest point of the room: the way out, or the terminal.
  // A link (a lift, stairs, a tunnel, an unmarked door) moves the walker and does nothing else.
  function usePoint() {
    const p = above ? spacePoint(above.roof, player.x, player.z) : roomPoint(inside.room, player.x, player.z);
    if (!p) return;
    if (p.kind === 'exit') leave();
    else if (p.kind === 'app') openBuilding(inside.building);
    else if (p.kind === 'link') follow(p);
    else if (p.kind === 'board') board(inside.room.station);
    else if (p.kind === 'game') { game.show(); ctx.say('Lamp Round: a game. It changes nothing in this app.'); }
  }
  // On the street, the use key also works on the two things that are not doors: the stairs of a
  // subway station and a bus stop.
  function useSpot() {
    if (!spot) return;
    if (spot.kind === 'stairs' && isFlat()) {
      // The 2D map has no platforms to walk on: the stairs offer the stations straight away, and a
      // ride ends at the other station's stairs or at a building over it.
      const from = spot.station;
      rideList = stationsFor(saved.seed, saved.edits, from.grid).filter((st) => st.id !== from.id).map((st) => ({ st, ride: trip(from.grid, st.grid) })).sort((a, b) => a.ride.stops - b.ride.stops || (a.st.name < b.st.name ? -1 : 1))
        .map(({ st, ride }) => ({ kind: 'station', label: `${st.name} · ${tripWords(ride)}`, hay: st.name + ' station ' + st.lines.join(' '), go: () => { if (goToStation(st)) ctx.say(`${tripWords(ride)}: ${st.name} station. A ride is a change of place; no time passed.`); } }));
      rides.show();
    } else if (spot.kind === 'stairs') {
      const st = spot.station, platform = spaceAt(saved.seed, saved.edits, { platform: st.grid }), at = arrival(platform.space, { street: [st.entrance.x, st.entrance.z + 5.4] });
      inside = { building: null, room: platform.space, kind: 'platform', shown: false, back: { x: player.x, z: player.z, yaw: Math.PI } };
      Object.assign(player, { x: at.x, z: at.z, yaw: at.yaw ?? 0, pitch: 0 });
      view.pan = [0, 0]; card.close(); apply(); hudNow(); focusView();
      ctx.say('Down the stairs to ' + platform.space.name + '.');
    } else if (spot.kind === 'bus') {
      const here = spot.stop, line = busLine(saved.seed, saved.edits, here.block[0], here.block[1]).filter((s) => s.id !== here.id);
      if (!line.length) { ctx.say(busLineName(here.line) + ' has no other stop near here.'); return; }
      rideList = line.map((s) => { const n = s.block[1] - here.block[1], words = `${Math.abs(n)} ${Math.abs(n) === 1 ? 'block' : 'blocks'} ${n < 0 ? 'north' : 'south'}`;
        return { kind: 'bus', label: `${s.name} · ${words}`, hay: s.name + ' bus stop', go: () => startRide(busRide([here.x, here.z], [s.x, s.z]), `${busLineName(here.line)} to ${s.name}`, () => { [player.x, player.z] = settle(ground, s.x, s.z + 3); player.yaw = 0; player.pitch = 0; view.pan = [0, 0]; hudNow(); ctx.say(`You rode ${busLineName(here.line)} ${words}. This is a ride as scenery: a change of place.`); }) }; });
      rides.show();
    } else if (spot.kind === 'monorail') {
      // The lift goes up to the stop; the car rides its beam over the street to the stop that was chosen.
      const here = spot.stop;
      rideList = monorailStops(saved.seed, saved.edits, here.grid).filter((s) => s.id !== here.id).sort((a, b) => Math.abs(a.grid - here.grid) - Math.abs(b.grid - here.grid) || a.grid - b.grid).map((s) => { const words = monorailWords(here, s);
        return { kind: 'monorail', label: `${s.name} · ${words}`, hay: s.name + ' monorail stop', go: () => startRide(monorailRide(here.x, s.x, MONORAIL.z + (s.x >= here.x ? MONORAIL.side : -MONORAIL.side), MONORAIL.top + 0.8), `Monorail to ${s.name}`,
          () => { [player.x, player.z] = settle(ground, s.door.x, s.door.z + 1.5); player.yaw = 0; player.pitch = 0; view.pan = [0, 0]; hudNow(); ctx.say(`You rode the monorail ${words} to ${s.name}. A ride is a change of place; no time passed.`); }) }; });
      rides.show();
    }
  }
  // Fast travel to a monorail stop: in front of its lift, on the walk under the line.
  function goToMonorail(stop) {
    dropRide(); leave(true);
    [player.x, player.z] = settle(world, stop.door.x, stop.door.z + 1.5);
    player.yaw = 0; player.pitch = 0; view.pan = [0, 0];
    if (mode() === 'free') setMode('first');
    hudNow(); focusView();
    ctx.say('You are at the lift of the ' + stop.name + ' monorail stop.');
    return true;
  }
  // Boarding: choose a station; the ride is a change of place, told in lines and stops.
  function board(from) {
    rideList = stationsFor(saved.seed, saved.edits, from.grid).filter((st) => st.id !== from.id).map((st) => ({ st, ride: trip(from.grid, st.grid) })).sort((a, b) => a.ride.stops - b.ride.stops || (a.st.name < b.st.name ? -1 : 1))
      .map(({ st, ride: way }) => ({ kind: 'station', label: `${st.name} · ${tripWords(way)}`, hay: st.name + ' station ' + st.lines.join(' '), go: () => {
        const platform = spaceAt(saved.seed, saved.edits, { platform: st.grid }), b = stationDoor(st), here = inside.room, back = inside.back;
        const stand = (room) => { inside = { building: null, room, kind: 'platform', shown: false, back: b }; };
        // The carriage on the west track is the train: it leaves this platform with the rider and stands at the next.
        startRide(trainRide(platform.space, way.stops), `Train to ${st.name}`, () => {
          stand(platform.space);
          Object.assign(player, { x: platform.space.spawn.x, z: platform.space.spawn.z, yaw: platform.space.spawn.yaw, pitch: 0 });
          apply(); hudNow();
          ctx.say(`${tripWords(way)}: ${st.name} station, about ${Math.max(1, Math.round(way.minutes))} min. A ride is a change of place; no time passed.`);
        }, { before: () => { if (!reduced() && !isFlat()) inside = { building: null, room: ridersPlatform(here), kind: 'platform', shown: false, back }; },
          onLeg: (leg) => { if (leg === 'arrive') stand(ridersPlatform(platform.space)); } });
      } }));
    rides.show();
  }
  // Where "back on the street" is for a station entered from below: its stairs, or the middle of its block's west walk.
  const stationDoor = (st) => { const [x, z] = st.entrance ? [st.entrance.x, st.entrance.z + 5.4] : settle(world, st.block[0] * 64 + 9, st.block[1] * 64 + 30); return { x, z, yaw: Math.PI }; };
  const WORDS_OF_ARRIVAL = { under: (place) => 'On the ' + place.space.name.replace(/^S/, 's') + '.', passage: () => 'An unmarked passage. It is not on the map.', platform: (place) => 'On the platforms of ' + place.space.name + '.',
    room: (place) => 'Inside ' + place.building.name + ': ' + place.space.name + '.', roof: (place) => `On the roof of ${place.building.name}, ${place.building.floors} floors up.`,
    // The Forgotten District's depths are fiction, and every arrival there says so.
    corridor: (place) => `${place.space.name}. It goes on. Fiction: nothing here is real, and nothing is saved.`, mall: (place) => `${place.space.name}. Nobody is here. Fiction: nothing here is real, and nothing is saved.` };
  function follow(p) {
    const from = above ? { roof: above.building.id } : inside.kind === 'under' ? { under: inside.room.block } : inside.kind === 'platform' ? { platform: inside.room.station.grid }
      : inside.kind === 'corridor' || inside.kind === 'mall' ? { [inside.kind]: inside.room.n } : { [inside.kind]: inside.building.id };
    // Up the stairs of a station, out onto the street in front of them.
    if (p.to.street) { const [x, z] = settle(world, p.to.street[0], p.to.street[1]); inside = null; above = null; Object.assign(player, { x, z, yaw: Math.PI, pitch: 0 }); world.touch(); void standModels(); view.pan = [0, 0]; apply(); hudNow(); focusView(); ctx.say('Up the stairs, back on the street.'); return true; }
    const place = spaceAt(saved.seed, saved.edits, p.to);
    if (!place) { ctx.say('That way is closed: what it led to is not there any more.'); return false; }
    // An unmarked door, used: the one thing a passage writes is that its owner has found it.
    if (p.hidden && inside?.kind === 'room' && !(saved.found ?? []).includes(inside.building.id)) {
      const id = inside.building.id;
      void Promise.resolve(ctx.call('cityFound', id)).then((s) => { if (Array.isArray(s?.found)) saved = { ...saved, found: s.found }; ctx.say('You found an unmarked passage. Fast travel lists it from now on.'); }).catch(() => {});
    }
    const at = arrival(place.space, from), keep = inside ?? above;
    const onRoof = () => { inside = null; above = { building: place.building, roof: place.space }; world.touch(); void standModels(); };
    const arrive = () => {
      if (place.kind === 'roof') onRoof();
      else { inside = { building: place.building ?? keep.building, room: place.space, kind: place.kind, shown: false, back: place.building ? doorBack(place.building) : place.kind === 'platform' ? stationDoor(place.space.station) : keep.back ?? doorBack(keep.building) }; above = null; }
      Object.assign(player, { x: at.x, z: at.z, yaw: at.yaw ?? 0, pitch: 0 });
      view.pan = [0, 0]; apply(); hudNow(); focusView();
      ctx.say(WORDS_OF_ARRIVAL[place.kind](place));
    };
    // The lift runs on the face of the building, out in the city: up to the roof, or down from it.
    const lifted = place.kind === 'roof' ? place.building : above && place.kind === 'room' ? above.building : null;
    if (lifted) {
      const door = doorBack(lifted), up = place.kind === 'roof', height = up ? place.space.y : above.roof.y;
      startRide(liftRide([door.x, door.z], [Math.sin(door.yaw), -Math.cos(door.yaw)], height, up), up ? 'The lift up the face of ' + lifted.name : 'The lift down the face of ' + lifted.name, arrive, { before: up ? () => { onRoof(); apply(); } : null });
    } else arrive();
    return true;
  }
  // Fast travel: put the walker at a building's door, facing the building. A cut, never a glide.
  function goTo(b) {
    dropRide(); leave(true);
    [player.x, player.z] = settle(world, b.door[0], b.door[1]);
    player.yaw = Math.atan2(b.x + b.w / 2 - player.x, -(b.z + b.d / 2 - player.z)); player.pitch = 0;
    view.pan = [0, 0];
    if (mode() === 'free') setMode('first');
    focusView();
    ctx.say('You are at ' + b.name + '.');
  }
  // Go to a subway station: in front of its stairs where it has them on the street, else to the
  // door of a building over it, whose stairs lead down.
  function goToStation(st) {
    if (!st.entrance) {
      const over = world.block(st.block[0], st.block[1]).buildings.find((b) => roomOf(saved.seed, saved.edits, b)?.points.some((p) => p.id === 'down'));
      if (!over) { ctx.say(st.name + ' station has no way down from the street here. Take a train to it.'); return false; }
      goTo(over); ctx.say(`${st.name} station is under ${over.name}. Go inside and take the stairs down.`); return true;
    }
    dropRide(); leave(true);
    [player.x, player.z] = settle(world, st.entrance.x, st.entrance.z + 5.4);
    player.yaw = 0; player.pitch = 0; view.pan = [0, 0];
    if (mode() === 'free') setMode('first');
    hudNow(); focusView();
    ctx.say('You are at the stairs of ' + st.name + ' station.');
    return true;
  }
  // Go to an agent: to the door of the building it is at, turned to face it when it stands outside.
  function goToPerson(id) {
    const who = people.find((p) => p.id === id), b = who ? named().find((x) => x.id === who.place.buildingId) : null;
    if (!b) return false;
    goTo(b);
    if (who.place.space === 'street') player.yaw = Math.atan2(who.place.x - player.x, -(who.place.z - player.z));
    ctx.say(who.line + (who.place.space === 'room' ? ' Inside ' + b.name + '.' : ' By the door of ' + b.name + '.'));
    return true;
  }
  // The actions that happen once per press, from the keyboard, a controller or a button.
  function trigger(action) {
    // A ride takes one action: the use key (or the way out) skips to where it leads.
    if (ride) { if (action === 'use' || action === 'enter') endRide(); return; }
    if (action === 'use') { if (who) void about(who.person.id); else if (inside || above) usePoint(); else if (spot && (!near || spot.distance < near.distance)) useSpot(); else if (near) openBuilding(near.building); else if (met) sayHello(); }
    else if (action === 'enter') {
      if (inside && inside.kind !== 'room') ctx.say('There is no street door here. Use a door of this place.');
      else if (inside || above) leave(); else if (near) enter(near.building);
    }
    else if (action === 'camera') setMode(MODE_IDS[(MODE_IDS.indexOf(prefs.mode) + 1) % MODE_IDS.length]);
    else if (action === 'map') {
      if (inside) { ctx.say('The map is outside. Use the way out first.'); return; }
      if (isFlat()) { view.zoom = view.zoom === MAP_ZOOM ? ZOOM.start : MAP_ZOOM; return; }
      const to = prefs.mode === 'top' ? 'first' : 'top';
      setMode(to); if (to === 'top') view.zoom = MAP_ZOOM;
    } else if (action === 'travel') travel.show();
    else if (action === 'zoomIn' || action === 'zoomOut') view.zoom = clamp(view.zoom * (action === 'zoomIn' ? 1 / 1.2 : 1.2), ZOOM.min, ZOOM.max);
    else if (action === 'home') { leave(true); [player.x, player.z] = settle(world, SPAWN.x, SPAWN.z); player.yaw = SPAWN.yaw; view.pan = [0, 0]; ctx.say('Back on the Central plaza.'); }
    else if (action === 'sprint' && prefs.toggleSprint) sprinting = !sprinting;
  }
  function onKey(e, down) {
    if (!active || ctx.covered?.() || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.target !== canvas && e.target !== flatCanvas) return;
    const action = actionFor(prefs.keys, e.key);
    if (!action) return;
    e.preventDefault(); e.stopPropagation();
    if (!down) { input[action] = false; return; }
    if (e.repeat && !['zoomIn', 'zoomOut'].includes(action)) return;
    input[action] = true;
    trigger(action);
  }
  layer.addEventListener('keydown', (e) => onKey(e, true));
  layer.addEventListener('keyup', (e) => onKey(e, false));

  // A point of the view as a place on the ground, in the cameras that look down.
  const flatScale = (h) => clamp(h / (2 * view.zoom), 0.3, 6);
  function groundUnder(c, e) {
    const r = c.getBoundingClientRect?.();
    if (!r?.width || !r?.height) return null;
    const nx = (e.clientX - r.left) / r.width * 2 - 1, ny = 1 - (e.clientY - r.top) / r.height * 2;
    if (isFlat()) { const s = flatScale(r.height); return [player.x + view.pan[0] + nx * r.width / 2 / s, player.z + view.pan[1] - ny * r.height / 2 / s]; }
    return lastCam ? groundAt(lastCam, nx, ny) : null;
  }
  // The building at a place on the ground, or the nearest one within a few metres.
  function pick(at) {
    if (!at) return;
    let best = null, bestD = 6;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) for (const b of world.block(chunkOf(at[0]) + i, chunkOf(at[1]) + j).buildings) {
      const dx = Math.max(b.x - at[0], 0, at[0] - (b.x + b.w)), dz = Math.max(b.z - at[1], 0, at[1] - (b.z + b.d)), d = Math.hypot(dx, dz);
      if (d < bestD) { best = b; bestD = d; }
    }
    if (best) showCard(best); else card.close();
  }
  // The Treasury's card also says what is left under the organization's limits, read when it opens.
  function showCard(b) {
    person.close(); card.show(b);
    if (b.type === 'treasury') void readOr('harnessTreasury').then((t) => { if (t) card.note(b, 'Limits: ' + (budgetLine(t) ?? 'no spending limit is set for the organization.')); });
  }
  for (const c of [canvas, flatCanvas]) {
    c.addEventListener('blur', () => { for (const k of Object.keys(input)) input[k] = false; });
    c.addEventListener('pointerdown', (e) => { c.focus?.(); drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0, ground: mapMode() ? groundUnder(c, e) : null }; c.setPointerCapture?.(e.pointerId); });
    c.addEventListener('pointermove', (e) => {
      if (!drag || drag.id !== e.pointerId) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
      if (mapMode()) {
        // Dragging the map keeps the ground under the pointer.
        const now = groundUnder(c, e);
        if (now && drag.ground) { view.pan[0] += drag.ground[0] - now[0]; view.pan[1] += drag.ground[1] - now[1]; }
        return;
      }
      const who = mode() === 'free' ? free : player, k = prefs.sensitivity / 5;
      who.yaw += dx * 0.005 * k; who.pitch = clamp((who.pitch ?? 0) - dy * 0.004 * k * (prefs.invertY ? -1 : 1), -1.2, 1.2);
    });
    c.addEventListener('pointerup', (e) => {
      if (drag?.id !== e.pointerId) return;
      const click = drag.moved < 5; drag = null;
      if (click && mapMode()) pick(groundUnder(c, e));
    });
    c.addEventListener('pointercancel', () => { drag = null; });
    c.addEventListener('wheel', (e) => {
      e.preventDefault?.();
      const f = e.deltaY < 0 ? 1 / 1.15 : 1.15;
      if (mode() === 'third') view.back = clamp(view.back * f, 3, 16);
      else view.zoom = clamp(view.zoom * f, ZOOM.min, ZOOM.max);
    }, { passive: false });
  }
  camButton.addEventListener('click', () => { trigger('camera'); focusView(); });
  mapButton.addEventListener('click', () => { trigger('map'); focusView(); });
  travelButton.addEventListener('click', () => travel.show());
  graphics.addEventListener('change', () => setPreset(graphics.value));
  overlayPick.addEventListener('change', () => { void setPrefs({ overlay: overlayPick.value }); });
  dirButton.addEventListener('click', () => ctx.open('city'));
  closeButton.addEventListener('click', () => api.close());
  prompt.addEventListener('click', () => trigger('use'));
  minimap.addEventListener('click', () => { trigger('map'); focusView(); });
  minimap.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); trigger('map'); focusView(); } });

  function label(i) {
    while (labelPool.length <= i) { const n = el('span', 'city-label'); labels.append(n); labelPool.push(n); }
    return labelPool[i];
  }
  // The characters in view. Agents stand or sit where their recorded state puts them; passers-by
  // are scenery from the seed, grey and unnamed. shown is kept for the labels.
  let shown = [];
  // A character and the light over its head, in the shapes of the look in use.
  const putPerson = (x, y, z, yaw, rgb, step = 0, sits = false, act = null) => (fineNow ? (sits ? fineSeated(crowd, x, y, z, yaw, rgb) : fineFigure(crowd, x, y, z, yaw, rgb, step, 1, act)) : sits ? seated(dynamic, x, y, z, yaw, rgb) : figure(dynamic, x, y, z, yaw, rgb, step, 1, act));
  const putLight = (x, y, z, c) => (fineNow ? fineBadge(crowd, x, y, z, c) : badge(dynamic, x, y, z, c));
  // Where a character is drawn now: on its way if it is walking, else at its recorded place.
  const whereIs = (p) => { const w = walks.get(p.id), at = w ? walkAt(w.legs, w.gone) : null; return at ? { ...at, seated: false, stride: w.gone * 2.4 } : p.place; };
  // An agent on its feet who is not at work turns to a walker who comes near, and one that is waiting
  // for the owner waves from further off. Manners, not a state: the label and the light say the state.
  function manners(p, at, dt) {
    const d = Math.hypot(player.x - at.x, player.z - at.z), idle = p.pose === 'idle' || p.pose === 'waiting' || p.pose === 'held';
    if (!prefs.reactions || reduced() || at.seated || at.stride !== undefined || !idle || above || ride) { turns.delete(p.id); return { yaw: at.yaw, act: null }; }
    const calls = p.pose === 'waiting' && d > 1.8 && d < 14, was = turns.get(p.id) ?? at.yaw, to = d < 4.5 || calls ? Math.atan2(player.x - at.x, -(player.z - at.z)) : at.yaw;
    let turn = (to - was) % (2 * Math.PI); if (turn > Math.PI) turn -= 2 * Math.PI; if (turn < -Math.PI) turn += 2 * Math.PI;
    const yaw = was + turn * Math.min(1, dt * 6), t = moments % 5;
    turns.set(p.id, yaw);
    return { yaw, act: calls && t < 1.8 ? { head: 0, kind: 'wave', t, far: true } : null }; // far: an agent's face stays as it is in the plain looks
  }
  function drawPeople(cam, now, dt) {
    shown = []; shownFolk = 0;
    if (inside) {
      for (const p of people) {
        const at = whereIs(p);
        if (inside.kind !== 'room' || at.space !== 'room' || at.buildingId !== inside.building?.id) continue;
        const { yaw, act } = manners(p, at, dt);
        putPerson(at.x, 0, at.z, yaw, p.rgb, at.stride ?? 0, at.seated, act);
        if (BADGE[p.pose]) putLight(at.x, at.seated ? 1.72 : 2.02, at.z, BADGE[p.pose]);
        shown.push({ x: at.x, y: at.seated ? 1.9 : 2.2, z: at.z, text: p.name + ' · ' + POSE_WORD[p.pose], kind: 'agent' });
      }
      return;
    }
    const fx = cam.focus[0], fz = cam.focus[1];
    for (const p of people) {
      const at = whereIs(p);
      if (at.space !== 'street' || Math.abs(at.x - fx) > SEE_PEOPLE || Math.abs(at.z - fz) > SEE_PEOPLE) continue;
      const { yaw, act } = manners(p, at, dt);
      putPerson(at.x, 0.2, at.z, yaw, p.rgb, at.stride ?? 0, false, act);
      if (BADGE[p.pose]) putLight(at.x, 2.22, at.z, BADGE[p.pose]);
      shown.push({ x: at.x, y: 2.4, z: at.z, text: p.name + ' · ' + POSE_WORD[p.pose], kind: 'agent' });
    }
    if (!prefs.passersBy || preset().props === false || !saved.seed) return;
    const cx = chunkOf(fx), cz = chunkOf(fz), seconds = loopsHeld() ? 0 : now / 1000;
    if (lively()) {
      if (folkKey !== cx + ',' + cz) { folkKey = cx + ',' + cz; const near = []; for (let j = cz - 1; j <= cz + 1; j++) for (let i = cx - 1; i <= cx + 1; i++) near.push(world.block(i, j)); crowdOf.visit(near, (b) => folkOf(saved.seed, b, { density: STREET_LIFE[prefs.streetLife], hours }), seconds, sky?.fall === 'rain', String(partOfDay(hours)), revision); }
      news = news.filter((n) => n.until > moments);
      crowdOf.step(dt, { px: player.x, pz: player.z, pyaw: player.yaw, vx: felt.vx, vz: felt.vz, there: !above && !ride, still: felt.still, fall: sky?.fall, kind: sky?.kind, hours, news, calm: loopsHeld(), solid: (x, z, r) => !!(world.solid(x, z, r) ?? modelAt(x, z, r)), paved: (x, z) => world.block(chunkOf(x), chunkOf(z)).street === 'walk' });
      const ups = [...crowdOf.flocks.values()].reduce((n, f) => n + (f.ups ?? 0), 0); if (ups > flown) ambience.cue?.('wings'); flown = ups;
      shownFolk = drawFolk(crowdOf, { out: crowd, fine: fineNow, focus: [fx, fz], see: SEE_PEOPLE, night: env.night, lamps: movedLamps });
      return;
    }
    for (let j = cz - 1; j <= cz + 1; j++) for (let i = cx - 1; i <= cx + 1; i++) for (const walker of passersBy(saved.seed, i, j, STREET_LIFE[prefs.streetLife])) {
      const at = passerAt(walker, seconds);
      putPerson(at.x, 0.2, at.z, at.yaw, SCENERY_LOOKS[walker.tone], loopsHeld() ? 0 : at.stride);
    }
  }
  function drawLabels(cam, w, h) {
    const signs = inside ? [] : world.signs(cam.focus[0], cam.focus[1], cam.half ? Math.min(400, cam.half * 2) : 150).slice(0, preset().labels ?? 8);
    let used = 0;
    for (const s of prefs.labels ? shown.slice(0, 12) : []) {
      const p = project(cam.viewProj, s.x, s.y, s.z);
      if (!p || Math.abs(p[0]) > 1 || Math.abs(p[1]) > 1) continue; // a person's label is never dropped: it is the only place their state is written
      const n = label(used++);
      n.textContent = s.text; n.hidden = false; n.dataset.state = 'agent'; n.dataset.opens = 'no';
      n.style.transform = `translate(${Math.round((p[0] * 0.5 + 0.5) * w)}px, ${Math.round((1 - (p[1] * 0.5 + 0.5)) * h)}px) translate(-50%, -100%)`;
    }
    for (const s of prefs.labels ? signs : []) {
      const b = s.building, p = project(cam.viewProj, b.x + b.w / 2, Math.min(b.h, 30) + 3, b.z + b.d / 2);
      if (!p || Math.abs(p[0]) > 1 || Math.abs(p[1]) > 1 || !labelClear((p[0] * 0.5 + 0.5) * w, (1 - (p[1] * 0.5 + 0.5)) * h, w, h, prefs.minimap, !!overlay)) continue;
      const n = label(used++);
      const now = liveOf(b, live.pulse);
      // A scene that is on is written on the sign: what the record says is happening here.
      const scene = scenesFor(b).find((x) => x.on && x.short);
      n.textContent = b.name + (now?.state === 'attention' ? ' · needs you' : '') + (scene ? ' · ' + scene.short : ''); n.hidden = false; n.dataset.state = now?.state ?? 'scenery';
      if (scene) n.dataset.scene = scene.kind; else delete n.dataset.scene;
      n.style.transform = `translate(${Math.round((p[0] * 0.5 + 0.5) * w)}px, ${Math.round((1 - (p[1] * 0.5 + 0.5)) * h)}px) translate(-50%, -100%)`;
      n.dataset.opens = opensOf(b) ? 'yes' : 'no';
    }
    for (let i = used; i < labelPool.length; i++) labelPool[i].hidden = true;
    // What passers-by say, over their heads: the three nearest, and a horn. All of it is scenery.
    let said = 0;
    const words = inside ? [] : [...(lively() ? crowdOf.talkers(3).map((a) => [a.x, a.p.sits ? 1.95 : 2.35, a.z, a.say, a.away < 4]) : []), ...honks.map((k) => [k.x, k.y, k.z, 'Beep!', false])];
    for (const [x, y, z, text, close] of words) {
      const p = project(cam.viewProj, x, y, z);
      if (!p) continue;
      // Somebody spoken to at arm's length has a head above the picture's edge: their words stay in the
      // open part of it, clear of the corner with the minimap and the overlay and of the app's panel on
      // the right. Only for who stands in the walker's view: elsewhere a voice without a face is no help.
      let sx = (p[0] * 0.5 + 0.5) * w, sy = (1 - (p[1] * 0.5 + 0.5)) * h;
      if (close && (mode() === 'first' || mode() === 'third') && Math.abs(p[0]) <= 1) { const lo = Math.max(!prefs.minimap ? (overlay ? 384 : 0) : 292, Math.min(330, w * 0.36)); sx = clamp(sx, lo, Math.max(lo, w - Math.min(370, w * 0.42) - 115)); sy = clamp(sy, 64, overlay && prefs.minimap ? Math.min(236, h * 0.6) : h * 0.6); }
      else if (Math.abs(p[0]) > 0.98 || Math.abs(p[1]) > 0.98 || !labelClear(sx, sy, w, h, prefs.minimap, !!overlay)) continue;
      if (speechPool.length <= said) { const n = el('span', 'city-speech'); labels.append(n); speechPool.push(n); }
      const n = speechPool[said++];
      if (n.textContent !== text) n.textContent = text;
      n.hidden = false;
      n.style.transform = `translate(${Math.round(sx)}px, ${Math.round(sy)}px) translate(-50%, -100%)`;
    }
    for (let i = said; i < speechPool.length; i++) speechPool[i].hidden = true;
  }
  // The agent within reach of the walker, if any: on the street, or in the room the walker is in.
  const PERSON_REACH = 1.7;
  function personNear() {
    if (above || (inside && inside.kind !== 'room')) return null;
    let best = null;
    for (const p of people) {
      const at = whereIs(p);
      if (inside ? at.space !== 'room' || at.buildingId !== inside.building?.id : at.space !== 'street') continue;
      const d = Math.hypot(at.x - player.x, at.z - player.z);
      if (d <= PERSON_REACH && (!best || d < best.distance)) best = { person: p, distance: d };
    }
    return best;
  }
  // The transit thing within reach on the street, if any: a station's stairs (in front of them) or a bus stop.
  function spotNear() {
    const cx = chunkOf(player.x), cz = chunkOf(player.z), block = world.block(cx, cz);
    if (block.entrance) {
      const d = Math.hypot(block.entrance.x - player.x, block.entrance.z + 5 - player.z);
      if (d <= 4) { const st = stationNear(saved.seed, saved.edits, player.x, player.z); return { kind: 'stairs', id: st.id, station: st, distance: d, label: `Stairs down to ${st.name} station` }; }
    }
    const stop = block.props.some((p) => p.part === 'bus_stop' && !p.owner && Math.hypot(p.x - player.x, p.z - player.z) <= 3.5) ? busStop(saved.seed, saved.edits, cx, cz) : null;
    if (stop && !stop.closed) return { kind: 'bus', id: stop.id, stop, distance: Math.hypot(stop.x - player.x, stop.z - player.z), label: `Take ${busLineName(stop.line)} from this stop` };
    const mono = monorailNear(saved.seed, saved.edits, player.x, player.z);
    if (mono) return { kind: 'monorail', id: mono.id, stop: mono, distance: Math.hypot(mono.door.x - player.x, mono.door.z - player.z), label: `Take the monorail from ${mono.name}` };
    return null;
  }
  function refreshHud(now) {
    // Ambient sound follows where the walker is and what the sky does; it needs sound switched on in Comfort and display.
    const sound = ctx.display?.()?.sound ?? null;
    layer.dataset.ambience = ambience.update({ on: active && prefs.ambience && !!sound?.on, volume: sound?.volume ?? 0, where: inside ? (inside.kind === 'corridor' || inside.kind === 'mall' ? 'passage' : inside.kind) : above ? 'roof' : 'street', sky, night: env.night });
    // Who is about and what they are up to, for tests: people drawn, people who took notice, and the birds' whereabouts.
    const folkOn = !inside && lively(), all = folkOn ? [...crowdOf.people.values()] : [];
    Object.assign(layer.dataset, { folk: String(shownFolk), heeding: String(all.filter((a) => ['heed', 'glare', 'cheer'].includes(a.mode) || a.act === 'wave').length), birds: folkOn ? [...crowdOf.flocks.values()].map((f) => f.state).join(' ') : '', umbrellas: String(all.filter((a) => a.umbrella > 0.5).length) });
    layer.dataset.x = player.x.toFixed(1); layer.dataset.z = player.z.toFixed(1); layer.dataset.yaw = player.yaw.toFixed(3);
    if (ride) {
      const text = keyFor(prefs.keys, 'use') + ' · Skip the ride';
      if (place.textContent !== ride.words) place.textContent = ride.words;
      if (prompt.textContent !== text) prompt.textContent = text;
      prompt.disabled = false; prompt.hidden = false; layer.dataset.near = 'ride'; layer.dataset.y = ride.y.toFixed(1);
      near = null; spot = null; who = null; met = null;
      speak();
      return;
    }
    if (inside || above) {
      met = null;
      const where = above ? above.roof.name : inside.kind === 'room' ? inside.building.name + ' · ' + inside.room.name : inside.room.name;
      const work = inside?.kind === 'room' && inside.building ? scenesFor(inside.building).map((s) => s.line).join(' ') : '';
      if (workLine.textContent !== work) workLine.textContent = work;
      workLine.hidden = !work; overlayBox.hidden = true; // the overlay is about the map: indoors it is put away
      const p = above ? spacePoint(above.roof, player.x, player.z) : roomPoint(inside.room, player.x, player.z);
      if (place.textContent !== where) place.textContent = where;
      near = null; spot = null;
      if (p) {
        const why = p.kind === 'app' ? closedReason(inside.building, ctx.hasPanel) : null, text = why ?? keyFor(prefs.keys, 'use') + ' · ' + p.label;
        if (prompt.textContent !== text) prompt.textContent = text;
        prompt.disabled = !!why; prompt.hidden = false; layer.dataset.near = p.id;
        who = null;
      } else if ((who = inside?.kind === 'room' ? personNear() : null)) {
        const text = keyFor(prefs.keys, 'use') + ' · About ' + who.person.name;
        if (prompt.textContent !== text) prompt.textContent = text;
        prompt.disabled = false; prompt.hidden = false; layer.dataset.near = 'agent:' + who.person.id;
      } else if (!prompt.hidden) { prompt.hidden = true; delete layer.dataset.near; }
      speak();
      return;
    }
    workLine.hidden = true; overlayBox.hidden = false;
    const d = district(world.block(chunkOf(player.x), chunkOf(player.z)).districtId);
    const outer = d ? null : world.block(chunkOf(player.x), chunkOf(player.z)).districtId;
    const grid = d ? null : districtAt(chunkOf(player.x), chunkOf(player.z)).grid;
    const where = d ? d.n + ' ' + d.name : saved.edits?.districts?.[outer]?.name ?? outerName(saved.seed, grid[0], grid[1]);
    const shownWhere = strange.length ? where + ' · strange hours (fiction)' : where;
    if (place.textContent !== shownWhere) place.textContent = shownWhere;
    layer.dataset.district = d ? d.id : 'outer';
    near = world.door(player.x, player.z);
    spot = spotNear();
    // An agent in reach, when it is nearer than any door or stop: the use key opens its card.
    met = lively() && !near && !spot ? crowdOf.near(player.x, player.z) : null;
    who = personNear();
    if (who && ((near && near.distance <= who.distance) || (spot && spot.distance <= who.distance))) who = null;
    if (who) {
      const text = keyFor(prefs.keys, 'use') + ' · About ' + who.person.name;
      if (prompt.textContent !== text) prompt.textContent = text;
      prompt.disabled = false; prompt.hidden = false; layer.dataset.near = 'agent:' + who.person.id;
    } else if (spot && (!near || spot.distance < near.distance)) {
      const text = keyFor(prefs.keys, 'use') + ' · ' + spot.label;
      if (prompt.textContent !== text) prompt.textContent = text;
      prompt.disabled = false; prompt.hidden = false; layer.dataset.near = spot.id;
    } else if (near) {
      const why = closedReason(near.building, ctx.hasPanel), text = why ? near.building.name + ' · ' + why : keyFor(prefs.keys, 'use') + ' · Enter ' + near.building.name;
      if (prompt.textContent !== text) prompt.textContent = text;
      prompt.disabled = !!why; prompt.hidden = false; layer.dataset.near = near.building.id;
    } else if (met) {
      // A passer-by who stands within reach, when no door, stop or agent is: a door is never in anybody's way.
      const text = keyFor(prefs.keys, 'use') + ' · Say hello to ' + FOLK_ROLES[met.who.p.role];
      if (prompt.textContent !== text) prompt.textContent = text;
      prompt.disabled = false; prompt.hidden = false; layer.dataset.near = 'folk:' + met.who.id;
    } else if (!prompt.hidden) { prompt.hidden = true; delete layer.dataset.near; }
    speak();
    if (prefs.minimap && now >= mapDue) {
      mapDue = now + 250;
      const g = minimap.getContext?.('2d');
      if (g) drawMap(g, minimap.width, minimap.height, world, { x: player.x, z: player.z, scale: 0.42 }, { player, overlay, monorail: monoMap() });
    }
  }
  // A connected controller adds to what the keyboard holds, for this frame only.
  function withPad(dt) {
    padSprint = false;
    if (!prefs.gamepad) return input;
    let pads = [];
    try { pads = (ctx.gamepads ? ctx.gamepads() : win.navigator?.getGamepads?.()) ?? []; } catch { return input; } // ctx.gamepads: a stand-in for tests
    const pad = [...pads].find((p) => p && p.connected !== false);
    if (!pad) return input;
    const read = padThroughCover(pad, padMemory, padLatch, ctx.controllerActivity, !!ctx.covered?.());
    if (!read) return {};
    const who = mode() === 'free' ? free : player, k = prefs.sensitivity / 5;
    if (!mapMode()) { who.yaw += read.look[0] * 2.4 * dt * k; who.pitch = clamp((who.pitch ?? 0) - read.look[1] * 1.6 * dt * k * (prefs.invertY ? -1 : 1), -1.2, 1.2); }
    for (const action of read.pressed) trigger(action);
    padSprint = !!read.held.sprint;
    return { ...input, ...read.held };
  }
  function frame(now) {
    if (!active) return;
    raf = win.requestAnimationFrame?.(frame) ?? 0;
    // A covered city neither advances movement nor contributes performance samples.
    if (ctx.covered?.()) {
      for (const k of Object.keys(input)) input[k] = false;
      sprinting = false; drag = null;
      last = -1; fpsAt = now; frames = 0; slowFor = 0;
      if (world.ready) withPad(0);
      return;
    }
    // A slow frame still covers its real time (up to a quarter second), so a weak device walks
    // at the same speed as a fast one. The walker takes that time in steps short enough for walls.
    if (last < 0) { last = now; fpsAt = now; }
    const real = Math.min(2, Math.max(0, (now - last) / 1000)), dt = Math.min(MAX_FRAME, real); last = now; // real: for traffic
    if (!world.ready) return;
    if (walks.size) { for (const [id, w] of walks) { w.gone += dt * WALK_PACE; if (w.gone >= w.metres) walks.delete(id); } layer.dataset.walking = String(walks.size); }
    if (!fineNow && dt > 0) { beats.push(dt); if (beats.length > 48) beats.shift(); }
    if (renderer) readyLook(dt);
    if (ride) {
      ride.t += dt;
      if (ride.t >= ride.plan.seconds) endRide();
      else {
        const at = ride.plan.at(ride.t);
        if (at.leg && at.leg !== ride.leg) { ride.leg = at.leg; ride.onLeg?.(at.leg); }
        player.x = at.x; player.z = at.z; ride.y = at.y; // the rider may look about; the ride only carries
      }
    }
    if (now >= liveDue) { liveDue = now + 15000; void readLive(); }
    if (now >= envDue) {
      // The hour, the season and the sky, read again every twenty seconds and after a change in City controls.
      envDue = now + 20000;
      const date = new Date();
      hours = hoursOf(prefs.clock, date); season = seasonOf(prefs.season, date);
      folkKey = ''; // whoever is out may change with the hour
      sky = skyOf({ seed: saved.seed, date, choice: prefs.weather, season, live: ctx.sky?.() ?? null });
      env = weathered(envAt(hours), sky);
      if (season !== shownSeason) { shownSeason = season; world.set({ season }); if (inside) inside.shown = false; }
      // Strange hours: at most one thing per block near the walker, only where the owner switched them on.
      strange = [];
      if (prefs.strange && !inside) { const cx = chunkOf(player.x), cz = chunkOf(player.z), day = date.getFullYear() * 372 + date.getMonth() * 31 + date.getDate(); for (let j = cz - 1; j <= cz + 1; j++) for (let i = cx - 1; i <= cx + 1; i++) { const e = strangeAt(saved.seed, world.block(i, j), hours, day); if (e) strange.push(e); } }
      Object.assign(layer.dataset, { night: env.night.toFixed(2), weather: sky.kind, season, sky: sky.source, strange: String(strange.length) });
      if (skyLine.textContent !== sky.words) skyLine.textContent = sky.words;
    }
    const m = ride ? 'first' : mode(), held = withPad(dt);
    // "Sprint is a switch" is about the keyboard's key. A controller's button is held to sprint either way.
    const moving = { ...held, sprint: prefs.toggleSprint ? sprinting || padSprint : held.sprint };
    if (m === 'free') stepFree(free, moving, dt);
    else if (!travel.open && !rides.open && !ride && !game.open) {
      let moved = 0;
      for (let left = dt; left > 1e-6; left -= MAX_STEP) moved += stepWalker(player, moving, Math.min(MAX_STEP, left), ground, m);
      stride = moved ? stride + moved * 2.4 : 0;
      if (moved) view.pan = [0, 0];
      else if (prefs.toggleSprint) sprinting = sprinting && (held.forward || held.back || held.left || held.right || input.sprint);
    }
    feel(dt);
    const w = layer.clientWidth || 720, h = layer.clientHeight || 460;
    if (now >= hudDue) { hudDue = now + 100; refreshHud(now); }
    if (isFlat()) {
      const g = flatCanvas.getContext?.('2d');
      if (flatCanvas.width !== w || flatCanvas.height !== h) { flatCanvas.width = w; flatCanvas.height = h; }
      if (g) drawMap(g, w, h, world, { x: player.x + view.pan[0], z: player.z + view.pan[1], scale: flatScale(h) }, { player, labels: true, selected: card.building?.id ?? near?.building.id, overlay, monorail: monoMap() });
    } else {
      const cam = cameraFor({ mode: m, player, free, zoom: view.zoom, back: view.back, pan: view.pan, fov: prefs.fov, base: ride ? ride.y : above ? above.roof.y : 0 }, w / h, inside ? 0 : preset().radius);
      lastCam = cam;
      if (inside) {
        if (!inside.shown) { renderer.spans?.(null); const made = (fineNow ? fineRoom : buildRoom)(inside.room); made.forEach((data, i) => renderer.upload(i, data, data.length / STRIDE, 0)); renderer.lamps?.(made.lights ?? []); for (const id of models.keys()) renderer.stand?.(id, new Float32Array(0), 0); inside.shown = true; }
      } else {
        const around = world.around(cam.focus[0], cam.focus[1], cam.radius);
        if (around.changed) { around.meshes.forEach((mesh, i) => renderer.upload(i, mesh.data, mesh.count, 0)); renderer.spans?.(around.spans); renderer.lamps?.(around.lamps); }
      }
      for (const list of crowd) list.length = 0;
      movedLamps.length = 0;
      if (honks.length) honks = honks.filter((k) => k.until > now);
      // Layer 1 is people; layer 2 is what stands or drives in the street and is not part of a block: traffic, the monorail, lit signs.
      for (const list of fleet) list.length = 0;
      const street = fleet[MESH.box];
      if (m !== 'first') putPerson(player.x, above ? above.roof.y : 0.2, player.z, player.yaw, WALKER, stride);
      drawPeople(cam, now, dt);
      // A train's tunnel: its lamps, fixed to the walls, pass the rider by.
      if (ride?.plan.kind === 'train' && inside) {
        for (const [bx, by, bz, sx, sy, sz, tone] of tunnelParts(inside.room, player.z)) { const c = TUNNEL_RGB[tone]; dynamic.push(bx, by, bz, sx, sy, sz, c[0], c[1], c[2], 0, 0, 0, 0, 0); }
        for (const [lx, ly, lz] of tunnelLamps(inside.room, player.z)) dynamic.push(lx, ly, lz, 0.25, 0.25, 0.7, 0.98, 0.9, 0.66, 0, 3, 0, 0, 0);
      }
      // The city at work: a lit sign over the door of a building whose scene is on and, with an
      // overlay chosen, that building's colour laid on its roof. Steady lights: nothing blinks to look busy.
      let beacons = 0;
      if (!inside && (scenes || overlay)) {
        if (now >= signsDue) { signsDue = now + 500; nearSigns = world.signs(cam.focus[0], cam.focus[1], cam.half ? Math.min(400, cam.half * 2) : 150).map((s) => s.building); }
        for (const b of nearSigns) {
          const on = scenes ? scenesFor(b).find((x) => x.on && SCENE_RGB[x.kind]) : null;
          if (on) { const c = SCENE_RGB[on.kind]; street.push(b.door[0], 3.3, b.door[1], 2.4, 0.5, 0.5, c[0], c[1], c[2], 0, 3, 0, 0, 0); beacons++; }
          const tint = overlay?.entries.get(b.id);
          if (tint) { const c = paintRgb(tint.color); street.push(b.x + b.w / 2, b.h + 0.2, b.z + b.d / 2, b.w * 0.86, 0.5, b.d * 0.86, c[0], c[1], c[2], 0, 3, 0, 0, 0); }
        }
      }
      layer.dataset.beacons = String(beacons);
      // Strange hours (fiction): a far figure that is gone when the walker comes near, a light that flickers on a tower.
      if (!inside) for (const e of strange) {
        if (e.kind === 'figure' && Math.hypot(e.x - player.x, e.z - player.z) > e.gone) putPerson(e.x, 0.2, e.z, Math.atan2(player.x - e.x, -(player.z - e.z)), SHADE);
        else if (e.kind === 'flicker') { const b = world.block(chunkOf(player.x), chunkOf(player.z)).buildings.find((x) => x.id === e.building) ?? null; if (b && (loopsHeld() || Math.sin(now / 1000 * e.rate * 3) > 0.2)) dynamic.push(b.door[0], Math.min(b.h, 14), b.door[1], 1.4, 1.6, 1.4, 0.9, 0.86, 0.6, 0, 3, 0, 0, 0); }
      }
      // The monorail: two beams on pillars over one street, a platform and a lift at each stop. Drawn
      // from the line's own numbers (transit.mjs) wherever the camera is near it; it stops nobody.
      let beams = 0;
      if (!inside && saved.seed && Math.abs(cam.focus[1] - MONORAIL.z) < 320) {
        const reach = Math.min(8, Math.max(2, Math.ceil((cam.half ?? 150) / 64) + 1)), c0 = chunkOf(cam.focus[0]);
        for (let cx = c0 - reach; cx <= c0 + reach; cx++) {
          const x0 = cx * 64;
          for (const side of [-MONORAIL.side, MONORAIL.side]) street.push(x0 + 32, MONORAIL.beam, MONORAIL.z + side, 64, MONORAIL.top - MONORAIL.beam, 0.6, ...MONO_RGB.beam, 0, 0, 0, 0, 0);
          for (const px of [x0 + 4, x0 + 36]) { street.push(px, 0, MONORAIL.z, 0.6, MONORAIL.beam, 0.6, ...MONO_RGB.pillar, 0, 0, 0, 0, 0); street.push(px, MONORAIL.beam - 0.3, MONORAIL.z, 0.8, 0.3, 2 * MONORAIL.side + 0.8, ...MONO_RGB.pillar, 0, 0, 0, 0, 0); }
          beams += 2;
          const stop = monorailNear(saved.seed, saved.edits, x0 + 36, MONORAIL.doorZ, 1);
          if (stop) {
            street.push(stop.x, MONORAIL.beam - 0.6, MONORAIL.z, 18, 0.3, 2 * MONORAIL.side + 3.4, ...MONO_RGB.platform, 0, 0, 0, 0, 0);
            street.push(stop.door.x, 0, stop.door.z - 0.4, 1.1, MONORAIL.beam - 0.6, 1.1, ...MONO_RGB.lift, 0, 0, 0, 0, 0);
            street.push(stop.door.x, 2.2, stop.door.z + 0.16, 1, 0.45, 0.06, ...MONO_RGB.sign, 0, 3, 0, 0, 0);
          }
        }
      }
      layer.dataset.monorail = String(beams);
      // Traffic: vehicles on the streets around the camera, from the seed and the clock. Scenery:
      // they carry nobody and stop for nothing. Left out indoors, in the lightest preset and when
      // switched off; under reduced motion they stand where they were when the city opened.
      shownTraffic = 0;
      if (!inside && prefs.traffic && preset().props !== false && saved.seed) {
        const closedTo = (cx, cz) => world.block(cx, cz).street === 'walk';
        const busOn = (cx) => { const cz = chunkOf(cam.focus[1]); for (let j = cz - 4; j <= cz + 4; j++) if (world.block(cx, j).props.some((p) => p.part === 'bus_stop' && !p.owner)) return true; return false; };
        const yields = prefs.reactions && !loopsHeld(); if (!yields && brakes.size) brakes.clear();
        const vehicles = traffic(saved.seed, cam.focus[0], cam.focus[1], TRAFFIC_REACH, loopsHeld() ? 0 : now / 1000, closedTo, busOn, STREET_LIFE[prefs.streetLife], yields ? brakes : null);
        if (yields) {
          // Vehicles stop for the walker and for an agent on its way across, and the ones behind them queue.
          const onFoot = above || ride ? [] : [[player.x, player.z]];
          for (const p of people) if (walks.has(p.id)) { const at = whereIs(p); if (at.space === 'street') onFoot.push([at.x, at.z]); }
          for (const v of brakes.step(real, vehicles, onFoot)) { honks.push({ x: v.x, y: v.part === 'bus' ? 3.7 : 2.3, z: v.z, until: now + 1100 }); ambience.cue?.('horn'); }
        }
        for (const v of vehicles) {
          if (fineNow) { finePart(fleet, null, v.part, v.x, 0.06, v.z, v.rot, { ...SLOT_RGB, $wall: paintRgb(v.paint) }); if (env.night > 0.2 && Math.hypot(v.x - cam.focus[0], v.z - cam.focus[1]) < 90) carLamps(movedLamps, v); }
          else putPart(fleet, v.part, v.x, 0.06, v.z, v.rot, { ...SLOT_RGB, $wall: paintRgb(v.paint) });
          shownTraffic++;
        }
        // The monorail's cars ride over the traffic, one stream each way. The car a rider is in is not drawn: the rider looks out of it.
        if (beams && ride?.plan.kind !== 'monorail') for (const c of monorailCars(saved.seed, cam.focus[0], TRAFFIC_REACH + 100, loopsHeld() ? 0 : now / 1000)) (fineNow ? (...a) => finePart(fleet, null, ...a) : (...a) => putPart(fleet, ...a))('monorail_car', c.x, c.y, c.z, c.rot, { ...SLOT_RGB, $wall: MONO_RGB.car });
      }
      layer.dataset.traffic = String(shownTraffic); layer.dataset.braking = String(brakes.size);
      // The four plain solids in every look but the Cinematic one, which has all its shapes.
      const kinds = fineNow ? SHAPES.length : MESH.cone + 1;
      if (fineNow) { dress(dynamic); dress(street); }
      const cones = crowd[MESH.cone].length > 0; // the plain looks draw people as boxes, and an umbrella as a cone
      for (let mesh = 0; mesh < kinds; mesh++) if (fineNow || mesh === MESH.box || (mesh === MESH.cone && (cones || hadCones))) renderer.upload(mesh, new Float32Array(crowd[mesh]), crowd[mesh].length / STRIDE, 1);
      hadCones = cones;
      const inStreet = fleet.some((list) => list.length > 0);
      if (inStreet || hadTraffic) for (let mesh = 0; mesh < kinds; mesh++) renderer.upload(mesh, new Float32Array(fleet[mesh]), fleet[mesh].length / STRIDE, 2);
      hadTraffic = inStreet;
      // Rain and snow fall around the camera out of doors. None in the lightest preset; under reduced motion they hang still.
      for (const list of drops) list.length = 0;
      const falling = inside || preset().props === false ? [] : precipitation(sky, cam.eye[0], cam.eye[1], cam.eye[2], loopsHeld() ? 0 : now / 1000, preset().drops ?? 260);
      if (falling.length) putDrops(drops[MESH.box], falling, sky.fall === 'snow', fineNow ? 0.5 : 1);
      shownDrops = falling.length;
      if (shownDrops || hadDrops) renderer.upload(MESH.box, new Float32Array(drops[MESH.box]), drops[MESH.box].length / STRIDE, 3);
      hadDrops = shownDrops > 0;
      layer.dataset.drops = String(shownDrops);
      // The map from above is for reading, whatever the hour: it never gets darker than an overcast day.
      const air = themedEnv(env, THEMES[saved.edits?.theme]);
      const light = inside ? INDOOR : m === 'top' ? { ...air, ambient: air.ambient.map((v) => Math.max(v, 0.62)) } : air;
      renderer.draw({ viewProj: cam.viewProj, cam: cam.fogFrom, fogScale: cam.fogScale, pitch: cam.pitch, env: light, preset: preset(), time: loopsHeld() ? 0 : now / 1000, cssWidth: w, cssHeight: h, dpr: win.devicePixelRatio || 1, cull: layer.dataset.cull !== 'off',
        ...(fineNow ? { now: now / 1000, hours: m === 'top' ? Math.min(16, Math.max(9, hours)) : hours, sky: m === 'top' ? null : sky, theme: THEMES[saved.edits?.theme], eye: cam.eye, forward: aheadOf(cam), half: cam.half, focus: cam.focus, aspect: w / h, zoomScale: 0.5 / Math.tan(prefs.fov * Math.PI / 360), indoor: inside ? { w: inside.room.w, d: inside.room.d, h: inside.room.h, wall: inside.room.wall } : null, lamps: movedLamps, level: detail.frame(dt) } : {}) });
      // Left to choose for itself, the city goes back to the lighter look on a card that cannot keep up.
      if (fineNow && !fineNo && prefs.preset === AUTO && detail.tooMuch) { fineNo = true; slowFor = 0; slowTold = false; ctx.say('Cinematic was too slow on this device, so the city is drawn as ' + PRESETS[DEFAULT_PRESET].label + ' again.'); }
      if (fineNow) layer.dataset.detail = renderer.stats?.level ?? '';
      if (now >= labelDue) { labelDue = now + 90; drawLabels(cam, w, h); }
    }
    frames++;
    if (now - fpsAt >= 1000) {
      fps = Math.round(frames * 1000 / (now - fpsAt)); frames = 0; fpsAt = now;
      const s = renderer?.stats;
      stats.textContent = isFlat() ? fps + ' fps · 2D map' : `${fps} fps · ${s.instances} solids · ${s.width}×${s.height} · ${world.loaded} blocks`;
      layer.dataset.fps = String(fps);
      // How many of the loaded blocks the last frame drew, and how many it had (bench-city reads these).
      if (s) { layer.dataset.blocks = s.blocksInView + '/' + s.blocks; layer.dataset.solids = String(s.instances); }
      // A machine that stays slow is told once where the lighter choices are. Nothing is switched
      // for the owner. A hidden window draws slowly on purpose, so it does not count. The hint is
      // nobody's answer, so it waits for a quiet moment: it never replaces what an action just said.
      if (!isFlat() && look() !== 'lite' && !doc.hidden && fps > 0 && fps < SLOW_FPS) {
        if (++slowFor >= (fineNow && prefs.preset === AUTO ? 3 * SLOW_SECONDS : SLOW_SECONDS) && !slowTold && (ctx.saidAgo?.() ?? Infinity) >= QUIET_MS) { slowTold = true; ctx.say(`The city is drawing ${fps} frames a second on this device. "${PRESETS[fineNow ? DEFAULT_PRESET : 'lite'].label}" and "${fineNow ? PRESETS.lite.label : '2D map (lightest)'}" in its graphics list are lighter.`); }
      } else slowFor = 0;
    }
  }
  const api = {
    active: () => active,
    // The walker's place and the view's state, for the panel and for tests.
    where: () => ({ x: player.x, z: player.z, yaw: player.yaw, pitch: player.pitch, mode: mode(), preset: isFlat() ? FLAT : look(), webgl: !!renderer, zoom: view.zoom, pan: [...view.pan], inside: inside?.building ? inside.building.id : null, room: inside ? inside.room.kind : null, space: inside ? inside.kind : above ? 'roof' : null, on: above ? above.building.id : null, height: above ? above.roof.y : 0 }),
    prefs: () => prefs,
    // Another part of the window saved new city choices (a performance profile): read them again.
    async reloadPrefs() {
      if (!known) return;
      let next;
      try { next = normalizePrefs(await ctx.call('cityPrefsGet')); } catch { return; }
      // As in setPreset: the flat map has no inside and no rides.
      if (next.preset === FLAT) { endRide(); leave(true); }
      prefs = next; eased = false; fineNo = false;
      if (active) { apply(); envDue = 0; }
    },
    async open() {
      if (active) { focusView(); return; }
      if (!tried) {
        tried = true;
        await learn();
        try { renderer = (ctx.renderer ?? createRenderer)(canvas); } catch (e) { renderer = null; trouble.textContent = e.message; trouble.hidden = false; }
        if (renderer && doc.documentElement.dataset.effects === 'low' && prefs.preset !== FLAT) { prefs = normalizePrefs({ ...prefs, preset: 'lite' }); eased = true; }
      }
      active = true; layer.hidden = false; apply();
      await load();
      last = -1; frames = 0; // the first frame sets the clock: frames are timed against each other, never against another clock
      raf = win.requestAnimationFrame?.(frame) ?? 0;
      focusView();
      ctx.say(renderer ? 'City view open.' : 'City view open as a 2D map: this device has no WebGL2.');
    },
    close() {
      if (!active) return;
      endRide(); leave(true);
      // The look rests while the city is closed: its pictures are given back to the card, and the next opening looks afresh at how much detail this machine can carry.
      if (fineNow) { renderer.fine?.(false); fineNow = false; detail = null; beats = []; layer.dataset.look = 'plain'; apply(); }
      closings++; unfinished = null; news = []; honks = []; // what ends while the city is closed is no news when it opens
      active = false; layer.hidden = true; travel.close(); rides.close(); card.close(); person.close(); game.close(); ambience.stop(); layer.dataset.ambience = ambience.state;
      win.cancelAnimationFrame?.(raf);
      for (const k of Object.keys(input)) input[k] = false;
      ctx.closed?.();
    },
    toggle() { return active ? api.close() : api.open(); },
    // The saved city changed (an edit, an import, another world): read it again.
    async refresh() { if (active) { await load(); await readLive(); } else revision = -1; },
    // The registration record of a building (docs/city/BUILDING_API.md), with what is live right now.
    record: (building) => registration(building, { pulse: live.pulse, hasPanel: ctx.hasPanel, employees: employeesOf(people, building.id) }),
    people: () => people,
    // The folk of the streets as they are now, for tests: scenery, and never part of a record.
    folk: () => crowdOf, brakes: () => brakes,
    // What the record says is happening, building by building, for City Hall's list; and the overlay with its legend.
    atWork: () => named().map((b) => ({ id: b.id, name: b.name, lines: scenesFor(b).filter((s) => s.on).map((s) => s.line) })).filter((x) => x.lines.length),
    overlay: () => overlay, scenes: () => scenes,
    // The Arcade's game, for City Hall's button: opened over the city wherever the walker is. It is a game and touches nothing.
    playGame: () => { travel.close(); rides.close(); card.close(); person.close(); return game.show(); }, game,
    // An agent's card, for City Hall's list and for a test: opened over the city wherever the walker is.
    aboutPerson: (id) => about(id), person, showCard,
    // The block the walker stands on, for the building tools: its place, plan and whether it can be changed.
    here: () => {
      // Inside, underground or on a roof, "where you stand" is the street by that building's door.
      const off = inside ? inside.back : above ? doorBack(above.building) : null, x = off ? off.x : player.x, z = off ? off.z : player.z;
      const cx = chunkOf(x), cz = chunkOf(z), block = world.ready ? world.block(cx, cz) : null, at = districtAt(cx, cz);
      // Three metres ahead of the walker: where a part or a model is stood, so it does not land on the walker.
      const ahead = off ? { x, z } : { x: player.x + Math.sin(player.yaw) * 3, z: player.z - Math.cos(player.yaw) * 3 };
      return { x, z, ahead, cx, cz, districtId: at.id, core: !!at.core, grid: at.grid, zone: block?.zone ?? null, pattern: block?.pattern ?? null, street: block?.street ?? 'road',
        named: !!block?.buildings.some((b) => b.origin === 'landmark'), parts: (block?.props ?? []).filter((p) => p.owner),
        models: (saved.edits?.models ?? []).filter((m) => chunkOf(m.x) === cx && chunkOf(m.z) === cz),
        // The room the walker stands in, for the furnishing tools: its pieces, and the half-metre spot a step and a half ahead.
        room: inside?.kind === 'room' && inside.building ? { id: inside.building.id, name: inside.building.name, kind: inside.room.name, w: inside.room.w, d: inside.room.d, x: player.x, z: player.z,
          ahead: { x: Math.round((player.x + Math.sin(player.yaw) * 1.5) * 2) / 2, z: Math.round((player.z - Math.cos(player.yaw) * 1.5) * 2) / 2 }, pieces: roomPieces(inside.room) } : null };
    },
    // Put the walker at a point of the place it is in, unless something stands there. Used by tests.
    stand: (x, z) => { if (ground.solid(x, z, 0.45)) return false; player.x = x; player.z = z; hudNow(); return true; },
    readLive, live: () => live.pulse,
    goTo, goToPerson, openBuilding, enter, leave, setMode, setPreset, setPrefs, trigger,
    // The building at a place on the ground, as a click on the map finds it.
    select: (x, z) => pick([x, z]),
    card, travel,
    // One frame at a given time in milliseconds. The window's own clock calls this; tests call it too.
    frame,
  };
  return api;
}
