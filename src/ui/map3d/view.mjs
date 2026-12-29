// The colony map in 3D: the same twelve districts as the flat map (colony-map.mjs), standing in a
// space the owner can turn, tilt and zoom. It is a second way to look at one map: every name,
// number, crew member and ride is handed in by the caller, and a press on it calls the caller's own
// selection. The scenery is scene.mjs; the drawing is the city's renderer (../city/gl.mjs).
// It is off unless the owner turns it on, and it steps aside for the flat map when it cannot draw.
import { createRenderer, STRIDE } from '../city/gl.mjs';
import { mat4, perspective, lookAt, multiply, project, clamp } from '../city/math.mjs';
import { DISTRICTS, GATES, HIDDEN_DOORS } from '../colony-map.mjs';
import { PAWN_MAX, buildMap, buildLive, doorSpot, gateSpot, skyFor, spot } from './scene.mjs';

const FOV = 26 * Math.PI / 180; // a long lens: the colony keeps the proportions of the flat map
// The flat map is drawn as if seen from 30 degrees up; from about there the 3D one lies the same way.
export const HOME = Object.freeze({ yaw: 0, tilt: 0.5, zoom: 1, x: 0, z: 0 });
export const LIMITS = Object.freeze({ tilt: [0.2, 1.35], zoom: [0.6, 6], pan: 150 });
const TALL = 15;     // how high a landmark stands over its island, for fitting and for pressing on it
// How well this computer keeps up decides how the map is drawn: `sharp` is the drawn size against the
// page's (more than 1 smooths the edges), `moving` the same while the camera moves. The last level is
// for a computer too slow for a moving picture: a good still one, and a rough one while it is turned.
const LEVELS = Object.freeze([{ sharp: 2, moving: 2 }, { sharp: 1.5, moving: 1.5 }, { sharp: 1, moving: 1 }, { sharp: 1.5, moving: 0.66, still: true }]);
const EVERY_MS = 33;                 // the lights and the cube move about 30 times a second
const SLOW_MS = 55, SLOW_FRAMES = 6; // this many pictures in a row that took so long go one level down
const RETRY_MS = 30000, RETRY_MAX = 960000; // so long after a step down one level up is tried again, twice as long after each try that failed
const GLIDE_MS = 90;                 // how fast the camera closes in on where it was sent
const SETTLE_MS = 260;               // the camera has come to rest when it was not moved for this long
const CLOSE = 1.25;                  // from this near on, a district that is selected is brought to the middle
const NEAR = 1.7;                    // and from this near on, a gate's sign has room for its name

// The camera for a state { yaw, tilt, zoom, x, z }: where it stands, and the matrix that takes a
// place of the colony to the picture. `centre` moves the middle of the picture (-1 to 1 each way)
// into the part no window covers.
export function cameraOf(state, { aspect, distance, centre = [0, 0] }) {
  const d = distance / state.zoom, up = Math.sin(state.tilt), out = Math.cos(state.tilt);
  const target = [state.x, 0, state.z];
  const eye = [target[0] + Math.sin(state.yaw) * out * d, up * d, target[2] + Math.cos(state.yaw) * out * d];
  const proj = perspective(mat4(), FOV, aspect, Math.max(1, d * 0.05), d * 4 + 600), view = lookAt(mat4(), eye, target);
  proj[8] = -centre[0]; proj[9] = -centre[1];
  // The renderer's sky goes from the haze to the top colour over the picture's height. Its `pitch` is
  // set so that the haze begins where the cloud sea ends, however the camera is tilted.
  const horizon = Math.tan(state.tilt) / Math.tan(FOV / 2) + centre[1];
  return { eye, target, viewProj: multiply(mat4(), proj, view), horizon, pitch: (0.2 - 0.7 * (1 + horizon)) / 0.6 };
}
// The corners an island and its landmark take up, for fitting and for pressing on it.
export function corners(at) {
  const out = [];
  for (const [dx, dz] of [[at.r, 0], [-at.r, 0], [0, at.r], [0, -at.r]]) out.push([at.x + dx, at.y - 3, at.z + dz], [at.x + dx * 0.55, at.y + TALL, at.z + dz * 0.55]);
  return out;
}
// How far the camera has to stand for the whole colony to lie inside the free part of the picture.
// free: { x0, x1, y0, y1 } in -1..1, y upwards. The home view decides it, so turning the colony
// never makes it jump nearer or farther.
export function fitDistance({ aspect, free }) {
  const centre = [(free.x0 + free.x1) / 2, (free.y0 + free.y1) / 2], w = (free.x1 - free.x0) / 2, h = (free.y1 - free.y0) / 2;
  const points = DISTRICTS.flatMap((d) => corners(spot(d.id)));
  let near = 60, far = 1600;
  for (let i = 0; i < 24; i++) {
    const mid = (near + far) / 2, cam = cameraOf(HOME, { aspect, distance: mid, centre });
    const all = points.every((p) => { const s = project(cam.viewProj, ...p); return s && Math.abs(s[0] - centre[0]) <= w && Math.abs(s[1] - centre[1]) <= h; });
    if (all) far = mid; else near = mid;
  }
  return { distance: far, centre };
}
// Whether a point lies inside the outline of a set of points of the picture (their convex hull).
export function inside(points, x, y) {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const half = (list) => { const out = []; for (const q of list) { while (out.length > 1 && turn(out.at(-2), out.at(-1), q) <= 0) out.pop(); out.push(q); } return out.slice(0, -1); };
  const hull = [...half(p), ...half([...p].reverse())];
  return hull.length > 2 && hull.every((a, i) => turn(a, hull[(i + 1) % hull.length], [x, y]) >= 0);
}

// layer: the element the picture and its labels are put in. on: { district(id), enter(id), crew(id),
// lost(reason, focused) }; focused says whether the picture had the keyboard. display() gives the comfort choices, still() whether anything may move,
// wanted() whether the map is on screen now, area() the part no window covers in the layer's own
// pixels ({ x0, x1, y0, y1 }, or null for all of it). make is the renderer, handed in by tests.
export function createMap3d({ layer, on, display, still, wanted, area, make = createRenderer }) {
  const doc = layer.ownerDocument, win = doc.defaultView ?? globalThis;
  let canvas = null, labels = null, renderer = null, chips = new Map();
  // `goal` is where the camera was sent, `cam` where it is on its way there.
  let cam = { ...HOME }, goal = { ...HOME }, state = {}, phase = null, effects = null, layers = null, fit = null, size = { w: 0, h: 0 };
  let frame = 0, dirty = true, last = 0, tickAt = 0, drew = false, slow = 0, level = 0, movedAt = -Infinity, rough = false, pawns = [], shot = null, drag = null, signs = [];
  let changedAt = 0, retry = RETRY_MS, climbed = false; // when the level last changed, and how long until the next try upwards
  let pressed = null; // the district a press on the picture asked for: it is under the pointer, so the camera stays

  const phaseNow = () => doc.documentElement?.dataset?.lighting || 'night';
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  function chip(d) {
    // The same words as the flat map's label. The district list under the map is the keyboard's and
    // the screen reader's way to a district, so these are pictures of names, not more controls.
    const c = el('div', 'map3d-label'), num = el('span', 'map3d-num', d.n), name = el('span'), more = el('span', 'map3d-more'), status = el('span', 'map3d-status');
    num.style.background = d.color; c.style.setProperty('--district', d.color); c.dataset.district = d.id;
    name.append(el('strong', null, d.short), more);
    c.append(num, name, status);
    c.addEventListener('click', () => press(d.id));
    c.addEventListener('dblclick', () => on.enter(d.id));
    return { root: c, status, more };
  }
  // Starts drawing. Returns null when the map is up, or a sentence on why it cannot be.
  function show() {
    if (canvas) return null;
    canvas = el('canvas', 'map3d-canvas');
    canvas.tabIndex = 0;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'The Dream Colony in 3D: twelve districts on floating islands around the Nexus, joined by bridges and two rail lines. The four gates lead to plots where nothing is built yet. The district list below the map names them all.');
    let fault = null;
    try { renderer = make(canvas); } catch (e) { renderer = null; fault = e; }
    if (!renderer) {
      canvas = null;
      if (!fault) return 'This computer cannot draw the 3D map (no WebGL2), so the flat map stays.';
      console.error('The 3D map could not start:', fault);
      return 'The 3D map could not start on this computer, so the flat map stays.';
    }
    labels = el('div', 'map3d-labels');
    labels.setAttribute('aria-hidden', 'true');
    chips = new Map(DISTRICTS.map((d) => [d.id, chip(d)]));
    signs = GATES.map((g) => { const e = el('div', 'map3d-gate', g.side + ' gate'); e.append(el('span', null, ' · ' + g.name)); e.dataset.gate = g.side; return { e, at: gateSpot(g.side) }; });
    signs.push(...HIDDEN_DOORS.map((d) => { const e = el('div', 'map3d-gate map3d-door', d.name); e.dataset.door = d.id; return { e, at: doorSpot(d.id), layer: 'hidden' }; }));
    labels.append(...signs.map((g) => g.e), ...[...chips.values()].map((c) => c.root));
    // Right over the flat map, and under whatever else is laid over it (the city, the colonist bar).
    const flat = layer.querySelector('svg');
    if (flat) flat.after(canvas, labels); else layer.append(canvas, labels);
    phase = null; dirty = true; tickAt = 0; drew = false; slow = 0; level = 0; changedAt = 0; retry = RETRY_MS; climbed = false; pressed = null; fit = null; cam = { ...goal };
    listen();
    frame = win.requestAnimationFrame(tick);
    return null;
  }
  function hide() {
    if (!canvas) return;
    win.cancelAnimationFrame?.(frame);
    renderer.dispose?.();
    canvas.remove(); labels.remove();
    canvas = labels = renderer = null; chips = new Map(); signs = []; drag = null; shot = null;
  }
  // The caller's state: { selected, status: { [id]: { short, alert } }, crew: [{ id, title, district, color, status }], picked, ride, caseMark,
  // layers: the ids of the system layers (LAYERS of colony-map.mjs) that are switched on }.
  function set(next) {
    if (next.selected !== state.selected) {
      if (next.selected !== pressed) centre(next.selected);
      pressed = null;
    }
    state = next;
    const here = new Map();
    for (const c of next.crew ?? []) here.set(c.district, (here.get(c.district) ?? 0) + 1);
    for (const [id, c] of chips) {
      const s = next.status?.[id] ?? {}, words = String(s.short ?? '').toUpperCase().slice(0, 26);
      if (c.status.textContent !== words) c.status.textContent = words;
      const rest = (here.get(id) ?? 0) - PAWN_MAX, more = rest > 0 ? '+' + rest + ' crew' : '';
      if (c.more.textContent !== more) c.more.textContent = more;
      c.root.classList.toggle('current', next.selected === id);
      c.root.classList.toggle('alert', !!s.alert);
    }
    dirty = true;
  }
  const refit = () => { fit = null; dirty = true; };

  function place() {
    const r = canvas.getBoundingClientRect?.() ?? { width: 0, height: 0 }, w = r.width, h = r.height;
    if (!(w > 0 && h > 0)) return false;
    if (!fit || size.w !== w || size.h !== h) {
      size = { w, h };
      const a = area?.() ?? { x0: 0, x1: w, y0: 0, y1: h };
      // Labels hang under the front edge of an island, so the bottom keeps room for one.
      const free = { x0: a.x0 / w * 2 - 1, x1: a.x1 / w * 2 - 1, y0: 1 - (a.y1 - 34) / h * 2, y1: 1 - a.y0 / h * 2 };
      fit = fitDistance({ aspect: w / h, free: free.x1 - free.x0 > 0.2 && free.y1 - free.y0 > 0.2 ? free : { x0: -1, x1: 1, y0: -1, y1: 1 } });
    }
    return true;
  }
  const toPage = (p) => { const s = shot && project(shot.viewProj, ...p); return s ? [(s[0] + 1) / 2 * size.w, (1 - s[1]) / 2 * size.h, s[2]] : null; };

  function putLabels() {
    const put = [];
    for (const d of DISTRICTS) {
      const c = chips.get(d.id).root, at = spot(d.id);
      // Under the edge that faces the camera, wherever the colony was turned to.
      const p = toPage([at.x + Math.sin(cam.yaw) * at.r * 0.98, at.y - 1.5, at.z + Math.cos(cam.yaw) * at.r * 0.98]);
      if (!p) { c.hidden = true; continue; }
      c.hidden = false;
      c.style.transform = `translate(-50%,0) translate(${p[0].toFixed(1)}px,${p[1].toFixed(1)}px)`;
      c.style.zIndex = String(Math.max(1, 2000 - Math.round(p[2])));
      put.push({ c, x: p[0], y: p[1], far: p[2], w: c.offsetWidth || 120, h: c.offsetHeight || 29 });
    }
    // Where names would lie over each other, the nearer one is read and the farther one steps back.
    put.sort((a, b) => a.far - b.far);
    put.forEach((a, i) => a.c.classList.toggle('behind', put.slice(0, i).some((b) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2)));
    for (const g of signs) {
      const p = g.at && (!g.layer || !state.layers || state.layers.includes(g.layer)) && toPage([g.at.x, g.at.y + (g.layer ? 6 : 9), g.at.z]);
      g.e.hidden = !p;
      if (p) g.e.style.transform = `translate(-50%,0) translate(${p[0].toFixed(1)}px,${(p[1] - 18).toFixed(1)}px)`;
    }
    labels.classList.toggle('near', cam.zoom >= NEAR);
  }
  const upload = (lists, layerIndex) => lists.forEach((list, mesh) => renderer.upload(mesh, Float32Array.from(list), list.length / STRIDE, layerIndex));

  function draw(time) {
    if (!place()) return;
    const ph = phaseNow(), fx = display().effects, on = (state.layers ?? []).join(' ');
    if (ph !== phase || fx !== effects || on !== layers) { phase = ph; effects = fx; layers = on; upload(buildMap({ phase, effects, ...(state.layers ? { layers: state.layers } : {}) }).lists, 0); }
    const calm = quiet();
    const live = buildLive({ crew: state.crew ?? [], picked: state.picked ?? null, selected: state.selected ?? null, ride: !state.layers || state.layers.includes('transit') ? state.ride ?? null : null, // no car without its track
      caseMark: state.caseMark ?? null,
      alerts: new Set(DISTRICTS.filter((d) => state.status?.[d.id]?.alert).map((d) => d.id)), time: calm ? 0 : time / 1000, still: calm });
    pawns = live.pawns;
    upload(live.lists, 1);
    shot = cameraOf(cam, { aspect: size.w / size.h, distance: fit.distance, centre: fit.centre });
    const low = fx === 'low';
    renderer.draw({ viewProj: shot.viewProj, cam: shot.eye, pitch: shot.pitch, env: skyFor(phase), preset: { id: 'map', height: 0, dpr: 2, windows: !low, snap: false, dither: false },
      time: calm ? 0 : time / 1000, cssWidth: size.w, cssHeight: size.h, dpr: Math.min(low ? 1 : 2, rough ? LEVELS[level].moving : LEVELS[level].sharp) });
    putLabels();
  }
  function tick(now) {
    if (!canvas) return;
    frame = win.requestAnimationFrame(tick);
    if (renderer.lost) { const held = doc.activeElement === canvas; hide(); on.lost('The graphics card dropped the 3D map, so the flat map is back.', held); return; }
    const step = tickAt ? now - tickAt : 0;
    tickAt = now;
    if (!wanted()) { drew = false; return; }
    if (phase !== null && (phaseNow() !== phase || display().effects !== effects)) dirty = true;
    // A picture that kept the next moment waiting was a slow one. A computer that cannot keep up
    // gets a smaller picture before it gets a slow one.
    if (drew) { slow = step > SLOW_MS ? slow + 1 : 0; if (slow >= SLOW_FRAMES && level < LEVELS.length - 1) { level++; slow = 0; dirty = true; changedAt = now; if (climbed) retry = Math.min(RETRY_MAX, retry * 2); climbed = false; } }
    // It may only have been busy for a moment, so the better picture is tried again after a while. A
    // try that lasted worked, and the next stall is a first one again.
    if (climbed && now - changedAt > RETRY_MS) { climbed = false; retry = RETRY_MS; }
    if (level && now - changedAt > retry) { level--; slow = 0; dirty = true; changedAt = now; climbed = true; }
    drew = false;
    const calm = quiet();
    glide(still() ? Infinity : step, now);
    const rest = now - movedAt > SETTLE_MS && !(LEVELS[level].still && state.ride);
    if (rough && rest) dirty = true; // it came to rest: once more, sharp
    if (!dirty && (calm || now - last < EVERY_MS - 4)) return;
    rough = !rest; dirty = false; last = now; drew = true;
    draw(now);
  }
  // Whether only a change is drawn: with less motion asked for, or on a computer too slow for more.
  const quiet = () => still() || !!LEVELS[level].still;
  // The camera's way to where it was sent: quick at first, then slower. With less motion it is there at once.
  function glide(ms, now) {
    let far = 0; const k = ms === Infinity ? 1 : 1 - Math.exp(-ms / GLIDE_MS), next = { ...cam };
    for (const key of ['yaw', 'tilt', 'zoom', 'x', 'z']) {
      let gap = goal[key] - cam[key];
      if (key === 'yaw') gap = Math.atan2(Math.sin(gap), Math.cos(gap)); // the short way round
      const small = key === 'x' || key === 'z' ? 0.05 : 0.002;
      if (Math.abs(gap) <= small) { next[key] = goal[key]; if (gap) far = Math.max(far, 1); } else { next[key] = k === 1 ? goal[key] : cam[key] + gap * k; far = 1; }
    }
    if (far) { cam = next; dirty = true; movedAt = now; }
  }

  // What lies under a point of the picture: a crew member first, then the nearest island.
  function under(x, y) {
    let best = null;
    for (const p of pawns) { const s = toPage([p.x, p.y + 1.6, p.z]); if (!s) continue; const d = Math.hypot(s[0] - x, s[1] - y); if (d < 13 && (!best || d < best.d)) best = { d, crew: p.id }; }
    if (best) return { crew: best.crew };
    const isles = DISTRICTS.map((d) => { const points = corners(spot(d.id)).map(toPage); return points.every(Boolean) ? { id: d.id, far: Math.min(...points.map((q) => q[2])), points } : null; }).filter(Boolean).sort((a, b) => a.far - b.far);
    const hit = isles.find((i) => inside(i.points, x, y));
    return hit ? { district: hit.id } : null;
  }
  const at = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const press = (id) => { pressed = id; on.district(id); };
  // The labels lie over the picture, and a wheel or a drag that begins on one is meant for the map too.
  // A label keeps its own click and double click: the picture takes the pointer only once it is dragged.
  function listen() {
    const both = (type, fn, how) => { for (const part of [canvas, labels]) part.addEventListener(type, fn, how); };
    both('contextmenu', (e) => e.preventDefault());
    both('pointerdown', (e) => {
      drag = { label: !!e.target.closest?.('.map3d-label'), id: e.pointerId, x: e.clientX, y: e.clientY, cam: { ...(goal = { ...cam }) }, move: e.button === 2 || e.button === 1 || e.shiftKey, moved: false };
      if (!drag.label) canvas.setPointerCapture?.(e.pointerId);
    });
    both('pointermove', (e) => {
      if (e.buttons === 0) drag = null; // let go where the map could not see it: a hand that holds nothing moves nothing
      if (!drag || e.pointerId !== drag.id) { if (e.target !== canvas) return; const hit = under(...at(e)); canvas.style.cursor = hit ? 'pointer' : 'grab'; canvas.title = hit?.crew ? (state.crew ?? []).find((c) => c.id === hit.crew)?.title ?? '' : ''; return; }
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 5) return; // a press that hardly moves is still a press
      if (!drag.moved) canvas.setPointerCapture?.(e.pointerId);
      drag.moved = true; canvas.style.cursor = 'grabbing';
      if (drag.move) { goal = { ...drag.cam }; slide(-dx, -dy); } else turnTo(drag.cam.yaw - dx * 0.006, drag.cam.tilt + dy * 0.005);
      cam = { ...goal }; // a hand on the map holds it: nothing lags behind
    });
    const end = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const was = drag; drag = null; canvas.style.cursor = 'grab';
      if (was.label) canvas.focus?.({ preventScroll: true }); // a label takes no focus, and the map's keys are for whoever has it in hand
      if (was.moved || e.type === 'pointercancel' || was.move || was.label) return;
      const hit = under(...at(e));
      if (hit?.crew) on.crew(hit.crew); else if (hit) press(hit.district);
    };
    both('pointerup', end); both('pointercancel', end);
    canvas.addEventListener('dblclick', (e) => { const hit = under(...at(e)); if (hit?.district) on.enter(hit.district); });
    both('wheel', (e) => { e.preventDefault(); zoom(e.deltaY < 0 ? 1.18 : 1 / 1.18, ...at(e)); }, { passive: false });
  }
  const send = (to) => { goal = { ...goal, ...to }; movedAt = tickAt; dirty = true; };
  function turnTo(yaw, tilt = goal.tilt) { send({ yaw: Math.atan2(Math.sin(yaw), Math.cos(yaw)), tilt: clamp(tilt, ...LIMITS.tilt) }); }
  // Moves the colony by a distance of the page, whichever way the camera looks.
  function slide(dx, dy) {
    const k = fit ? 2 * Math.tan(FOV / 2) * fit.distance / goal.zoom / Math.max(1, size.h) : 0.3, s = Math.sin(goal.yaw), c = Math.cos(goal.yaw), up = dy * k / Math.sin(goal.tilt);
    send({ x: clamp(goal.x + dx * k * c + up * s, -LIMITS.pan, LIMITS.pan), z: clamp(goal.z - dx * k * s + up * c, -LIMITS.pan, LIMITS.pan) });
  }
  // Nearer or farther. With a point of the picture, what lies there stays there, as on the flat map.
  function zoom(f, x = null, y = null) {
    const to = clamp(goal.zoom * f, ...LIMITS.zoom), r = to / goal.zoom;
    if (x !== null && fit && r !== 1) slide((x - (fit.centre[0] + 1) / 2 * size.w) * (1 - 1 / r), (y - (1 - fit.centre[1]) / 2 * size.h) * (1 - 1 / r));
    send({ zoom: to });
  }

  // Brings a district to the middle for someone who asked for it by name, when the camera is near enough for that to matter.
  function centre(id) { const s = goal.zoom > CLOSE && spot(id); if (s) send({ x: s.x, z: s.z }); }

  // Which way on the flat map an arrow key points, seen from where the camera stands now.
  function way(dx, dy) {
    const s = Math.sin(goal.yaw), c = Math.cos(goal.yaw), x = (dx * c + dy * s) * 2, y = dy * c - dx * s, n = Math.hypot(x, y) || 1;
    return [x / n, y / n];
  }

  return { show, hide, set, refit, zoom, slide, centre, under, way,
    turn: (by) => turnTo(goal.yaw + by), tilt: (by) => turnTo(goal.yaw, goal.tilt + by),
    reset: () => send({ ...HOME }),
    active: () => !!canvas, canvas: () => canvas, camera: () => ({ ...goal }),
    stats: () => (renderer ? { ...renderer.stats, level, rough } : null) };
}
