// The city view: the Infinite City drawn in the map area of the window, walked with the keyboard
// and mouse. It reads the saved city through the app's one IPC entry (ctx.call) and opens the same
// panels every other part of the app opens (ctx.open). It has no file, network or shell access.
import { createRenderer, MESH, STRIDE } from './gl.mjs';
import { project, clamp } from './math.mjs';
import { createWorld } from './world.mjs';
import { PRESETS, DEFAULT_PRESET, envAt } from './scene.mjs';
import { drawMap } from './map2d.mjs';
import { cameraFor, ZOOM } from './camera.mjs';
import { figure, WALKER } from './figure.mjs';
import { MODES, MODE_IDS, DEFAULT_KEYS, stepWalker, stepFree, settle } from './walk.mjs';
import { SPAWN, district, typeOf, opensOf, validEdits } from '../../core/city/index.mjs';

export const FLAT = 'flat'; // the 2D city, for a device without WebGL2 or by choice
const HELP = 'W A S D walk · arrow keys turn · Shift sprints · E opens the nearest door · V changes the camera · M shows the map';

// Why a building opens nothing, in words. Used by the view and by the directory panel.
export function closedReason(building, hasPanel) {
  const opens = opensOf(building), type = typeOf(building.type);
  if (!opens) return type?.scenery ? 'Scenery. Nothing runs here.' : 'No app is assigned to this building.';
  if (opens.panel && !hasPanel(opens.panel)) return 'Not built yet: this version has no “' + opens.panel + '” screen.';
  return null;
}

export function cityView(ctx) {
  const layer = ctx.layer, doc = layer.ownerDocument, win = doc.defaultView ?? globalThis;
  const el = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const canvas = el('canvas', 'city-canvas'), flatCanvas = el('canvas', 'city-flat'), labels = el('div', 'city-labels');
  const hud = el('div', 'city-hud'), place = el('p', 'city-place'), prompt = el('button', 'city-use'), minimap = el('canvas', 'city-minimap');
  const bar = el('div', 'city-bar'), stats = el('p', 'city-stats'), trouble = el('p', 'city-trouble');
  for (const c of [canvas, flatCanvas]) { c.tabIndex = 0; c.setAttribute('aria-label', 'The Infinite City. ' + HELP + '.'); }
  flatCanvas.hidden = true; prompt.hidden = true; prompt.type = 'button'; trouble.hidden = true;
  labels.setAttribute('aria-hidden', 'true'); minimap.setAttribute('aria-hidden', 'true'); stats.setAttribute('aria-hidden', 'true');
  minimap.width = 168; minimap.height = 168;
  place.setAttribute('role', 'status'); place.setAttribute('aria-live', 'polite');
  bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', 'City view');
  const camButton = el('button', null, ''), mapButton = el('button', null, 'Map'), dirButton = el('button', null, 'Directory'), closeButton = el('button', null, 'Close city');
  const graphics = el('select'); graphics.setAttribute('aria-label', 'City graphics');
  for (const p of [...Object.values(PRESETS), { id: FLAT, label: '2D map (lightest)' }]) { const o = el('option', null, p.label); o.value = p.id; graphics.append(o); }
  for (const b of [camButton, mapButton, dirButton, closeButton]) b.type = 'button';
  bar.append(camButton, mapButton, graphics, dirButton, closeButton);
  const help = el('p', 'city-help', HELP);
  help.setAttribute('aria-hidden', 'true');
  hud.append(place, prompt, minimap, bar, help, stats, trouble);
  layer.replaceChildren(canvas, flatCanvas, labels, hud);

  const world = createWorld();
  const player = { x: SPAWN.x, z: SPAWN.z, yaw: SPAWN.yaw, pitch: 0 }, free = { x: SPAWN.x, y: 70, z: SPAWN.z + 90, yaw: 0, pitch: -0.55 };
  const view = { mode: 'first', preset: DEFAULT_PRESET, fov: 70, zoom: ZOOM.start, back: 6 };
  const input = {}, keys = DEFAULT_KEYS, dynamic = [];
  let active = false, renderer = null, tried = false, raf = 0, last = 0, stride = 0, near = null, env = envAt(12), envDue = 0;
  let hudDue = 0, labelDue = 0, shownPreset = null, mapDue = 0, frames = 0, fpsAt = 0, fps = 0, revision = -1, drag = null, labelPool = [];
  const reduced = () => doc.documentElement.dataset.motion === 'reduce';
  const isFlat = () => view.preset === FLAT || !renderer;
  const preset = () => PRESETS[view.preset] ?? PRESETS[DEFAULT_PRESET];
  const surface = () => (isFlat() ? flatCanvas : canvas);

  function apply() {
    canvas.hidden = isFlat(); flatCanvas.hidden = !isFlat();
    labels.hidden = isFlat();
    camButton.textContent = 'Camera: ' + (isFlat() ? 'Top-down' : MODES.find((m) => m[0] === view.mode)[1]);
    camButton.disabled = isFlat();
    const chosen = renderer ? view.preset : FLAT;
    for (const o of graphics.querySelectorAll('option')) { o.disabled = !renderer && o.value !== FLAT; o.toggleAttribute('selected', o.value === chosen); }
    try { graphics.value = chosen; } catch { /* a document without live form controls keeps the attribute */ }
    layer.dataset.mode = isFlat() ? 'top' : view.mode; layer.dataset.preset = isFlat() ? FLAT : view.preset;
    if (shownPreset !== preset()) { shownPreset = preset(); world.set({ preset: shownPreset }); }
  }
  function setMode(mode) {
    if (!MODE_IDS.includes(mode)) return;
    view.mode = mode;
    if (mode === 'free') Object.assign(free, { x: player.x, y: 60, z: player.z + 70, yaw: 0, pitch: -0.6 });
    apply(); ctx.say('Camera: ' + MODES.find((m) => m[0] === mode)[1] + '.');
  }
  function setPreset(id) {
    if (id !== FLAT && !Object.hasOwn(PRESETS, id)) return;
    view.preset = id; apply();
    ctx.say(id === FLAT ? 'City drawn as a 2D map.' : 'City graphics: ' + PRESETS[id].label + '.');
  }
  async function load() {
    try {
      const s = await ctx.call('cityState');
      if (s.revision === revision && world.ready) return;
      revision = s.revision;
      world.set({ seed: s.seed, edits: validEdits(s.edits), preset: preset() });
      [player.x, player.z] = settle(world, player.x, player.z);
      trouble.hidden = true;
    } catch (e) { trouble.textContent = e.message; trouble.hidden = false; }
  }
  function useNear() {
    if (near) openBuilding(near.building);
  }
  function openBuilding(b) {
    const why = closedReason(b, ctx.hasPanel), opens = opensOf(b);
    if (why) { ctx.say(b.name + ': ' + why); return false; }
    if (opens.panel) ctx.open(opens.panel, opens.arg ?? null);
    else if (opens.action === 'finder') ctx.finder();
    else if (opens.action === 'map') { setMode('top'); view.zoom = 260; }
    else if (opens.action === 'travel') ctx.open('city');
    else if (opens.action === 'room') ctx.room(opens.arg);
    return true;
  }
  // Move the walker to a building's door (fast travel) and face the building.
  function goTo(b) {
    [player.x, player.z] = settle(world, b.door[0], b.door[1]);
    player.yaw = Math.atan2(b.x + b.w / 2 - player.x, -(b.z + b.d / 2 - player.z)); player.pitch = 0;
    if (view.mode === 'free') setMode('first');
    surface().focus?.();
    ctx.say('You are at ' + b.name + '.');
  }
  function actionOf(key) {
    const k = key.length === 1 ? key.toLowerCase() : key;
    for (const [action, list] of Object.entries(keys)) if (list.includes(k)) return action;
    return null;
  }
  function onKey(e, down) {
    if (!active || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.target !== canvas && e.target !== flatCanvas) return;
    const action = actionOf(e.key);
    if (!action) return;
    e.preventDefault(); e.stopPropagation();
    if (!down) { input[action] = false; return; }
    if (e.repeat && !['zoomIn', 'zoomOut'].includes(action)) return;
    input[action] = true;
    if (action === 'use') useNear();
    else if (action === 'camera' && !isFlat()) setMode(MODE_IDS[(MODE_IDS.indexOf(view.mode) + 1) % MODE_IDS.length]);
    else if (action === 'map') setMode(view.mode === 'top' ? 'first' : 'top');
    else if (action === 'zoomIn' || action === 'zoomOut') view.zoom = clamp(view.zoom * (action === 'zoomIn' ? 1 / 1.2 : 1.2), ZOOM.min, ZOOM.max);
    else if (action === 'home') { [player.x, player.z] = settle(world, SPAWN.x, SPAWN.z); player.yaw = SPAWN.yaw; ctx.say('Back on the Central plaza.'); }
  }
  layer.addEventListener('keydown', (e) => onKey(e, true));
  layer.addEventListener('keyup', (e) => onKey(e, false));
  for (const c of [canvas, flatCanvas]) {
    c.addEventListener('blur', () => { for (const k of Object.keys(input)) input[k] = false; });
    c.addEventListener('pointerdown', (e) => { c.focus?.(); drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; c.setPointerCapture?.(e.pointerId); });
    c.addEventListener('pointermove', (e) => {
      if (!drag || drag.id !== e.pointerId) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
      const who = view.mode === 'free' ? free : player;
      if (view.mode === 'top' || view.mode === 'iso' || isFlat()) return;
      who.yaw += dx * 0.005; who.pitch = clamp((who.pitch ?? 0) - dy * 0.004, -1.2, 1.2);
    });
    const up = (e) => { if (drag?.id === e.pointerId) drag = null; };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', (e) => {
      e.preventDefault?.();
      const f = e.deltaY < 0 ? 1 / 1.15 : 1.15;
      if (view.mode === 'third' && !isFlat()) view.back = clamp(view.back * f, 3, 16);
      else view.zoom = clamp(view.zoom * f, ZOOM.min, ZOOM.max);
    }, { passive: false });
  }
  camButton.addEventListener('click', () => { setMode(MODE_IDS[(MODE_IDS.indexOf(view.mode) + 1) % MODE_IDS.length]); surface().focus?.(); });
  mapButton.addEventListener('click', () => { if (!isFlat()) setMode(view.mode === 'top' ? 'first' : 'top'); view.zoom = 260; surface().focus?.(); });
  graphics.addEventListener('change', () => setPreset(graphics.value));
  dirButton.addEventListener('click', () => ctx.open('city'));
  closeButton.addEventListener('click', () => api.close());
  prompt.addEventListener('click', useNear);

  function label(i) {
    while (labelPool.length <= i) { const n = el('span', 'city-label'); labels.append(n); labelPool.push(n); }
    return labelPool[i];
  }
  function drawLabels(cam, w, h) {
    const signs = world.signs(cam.focus[0], cam.focus[1], 150).slice(0, preset().labels ?? 8);
    let used = 0;
    for (const s of signs) {
      const b = s.building, p = project(cam.viewProj, b.x + b.w / 2, Math.min(b.h, 30) + 3, b.z + b.d / 2);
      if (!p || Math.abs(p[0]) > 1 || Math.abs(p[1]) > 1) continue;
      const n = label(used++);
      n.textContent = b.name; n.hidden = false;
      n.style.transform = `translate(${Math.round((p[0] * 0.5 + 0.5) * w)}px, ${Math.round((1 - (p[1] * 0.5 + 0.5)) * h)}px) translate(-50%, -100%)`;
      n.dataset.opens = opensOf(b) ? 'yes' : 'no';
    }
    for (let i = used; i < labelPool.length; i++) labelPool[i].hidden = true;
  }
  function refreshHud(now) {
    const d = district(world.block(Math.floor(player.x / 64), Math.floor(player.z / 64)).districtId);
    const where = d ? d.n + ' ' + d.name : 'Outer city';
    if (place.textContent !== where) place.textContent = where;
    layer.dataset.district = d ? d.id : 'outer';
    near = world.door(player.x, player.z);
    if (near) {
      const why = closedReason(near.building, ctx.hasPanel), text = why ? near.building.name + ' · ' + why : 'E · Enter ' + near.building.name;
      if (prompt.textContent !== text) prompt.textContent = text;
      prompt.disabled = !!why; prompt.hidden = false; layer.dataset.near = near.building.id;
    } else if (!prompt.hidden) { prompt.hidden = true; delete layer.dataset.near; }
    layer.dataset.x = player.x.toFixed(1); layer.dataset.z = player.z.toFixed(1);
    if (now >= mapDue) {
      mapDue = now + 250;
      const g = minimap.getContext?.('2d');
      if (g) drawMap(g, minimap.width, minimap.height, world, { x: player.x, z: player.z, scale: 0.42 }, { player });
    }
  }
  function frame(now) {
    if (!active) return;
    raf = win.requestAnimationFrame?.(frame) ?? 0;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
    if (!world.ready) return;
    if (now >= envDue) { envDue = now + 20000; const t = new Date(); env = envAt(t.getHours() + t.getMinutes() / 60); layer.dataset.night = env.night.toFixed(2); }
    const mode = isFlat() ? 'top' : view.mode;
    if (mode === 'free') stepFree(free, input, dt);
    else { const moved = stepWalker(player, input, dt, world, mode); stride = moved ? stride + moved * 2.4 : 0; }
    const w = layer.clientWidth || 720, h = layer.clientHeight || 460;
    if (now >= hudDue) { hudDue = now + 100; refreshHud(now); }
    if (isFlat()) {
      const g = flatCanvas.getContext?.('2d');
      if (flatCanvas.width !== w || flatCanvas.height !== h) { flatCanvas.width = w; flatCanvas.height = h; }
      if (g) drawMap(g, w, h, world, { x: player.x, z: player.z, scale: clamp(h / (2 * view.zoom), 0.3, 6) }, { player, labels: true, selected: near?.building.id });
    } else {
      const cam = cameraFor({ ...view, mode, player, free }, w / h, preset().radius);
      const around = world.around(cam.focus[0], cam.focus[1], cam.radius);
      if (around.changed) around.meshes.forEach((m, i) => renderer.upload(i, m.data, m.count, 0));
      dynamic.length = 0;
      if (mode !== 'first') figure(dynamic, player.x, 0.2, player.z, player.yaw, WALKER, stride);
      renderer.upload(MESH.box, new Float32Array(dynamic), dynamic.length / STRIDE, 1);
      renderer.draw({ viewProj: cam.viewProj, cam: cam.fogFrom, fogScale: cam.fogScale, pitch: cam.pitch, env, preset: preset(), time: reduced() ? 0 : now / 1000, cssWidth: w, cssHeight: h, dpr: win.devicePixelRatio || 1 });
      if (now >= labelDue) { labelDue = now + 90; drawLabels(cam, w, h); }
    }
    frames++;
    if (now - fpsAt >= 1000) {
      fps = Math.round(frames * 1000 / (now - fpsAt)); frames = 0; fpsAt = now;
      const s = renderer?.stats;
      stats.textContent = isFlat() ? fps + ' fps · 2D map' : `${fps} fps · ${s.instances} solids · ${s.width}×${s.height} · ${world.loaded} blocks`;
      layer.dataset.fps = String(fps);
    }
  }
  const api = {
    active: () => active,
    // The walker's place and the view's state, for the panel and for tests.
    where: () => ({ x: player.x, z: player.z, yaw: player.yaw, mode: isFlat() ? 'top' : view.mode, preset: isFlat() ? FLAT : view.preset, webgl: !!renderer }),
    async open() {
      if (active) { surface().focus?.(); return; }
      if (!tried) {
        tried = true;
        try { renderer = createRenderer(canvas); } catch (e) { renderer = null; trouble.textContent = e.message; trouble.hidden = false; }
        if (!renderer) view.preset = FLAT;
        else if (doc.documentElement.dataset.effects === 'low') view.preset = 'lite';
      }
      active = true; layer.hidden = false; apply();
      await load();
      last = win.performance?.now?.() ?? 0; fpsAt = last; frames = 0;
      raf = win.requestAnimationFrame?.(frame) ?? 0;
      surface().focus?.();
      ctx.say(renderer ? 'City view open.' : 'City view open as a 2D map: this device has no WebGL2.');
    },
    close() {
      if (!active) return;
      active = false; layer.hidden = true;
      win.cancelAnimationFrame?.(raf);
      for (const k of Object.keys(input)) input[k] = false;
      ctx.closed?.();
    },
    toggle() { return active ? api.close() : api.open(); },
    // The saved city changed (an edit, an import, another world): read it again.
    async refresh() { if (active) await load(); else revision = -1; },
    goTo, openBuilding, setMode, setPreset,
    // One frame at a given time in milliseconds. The window's own clock calls this; tests call it too.
    frame,
  };
  return api;
}
