// The owner's room on the screen: looking at it in 2D or 3D, walking about in it, and arranging it.
// What is saved, and what may be, is decided by src/core/home/room.mjs; this file only asks for changes
// (homeChange) and draws what comes back. The PC in the room is pc.mjs.
import { part, CATALOG, GROUPS, WALLS, FLOORS, VIEWS, MOODS } from '../../core/home/catalog.mjs';
import * as R from '../../core/home/room.mjs';
import { IDEAS } from '../../core/home/ideas.mjs';
import { createRenderer } from '../city/gl.mjs';
import { createDetail, worthTrying, drawsInSoftware } from '../city/cine/detail.mjs';
import { drawPlan, drawPiece, readPlan, turnRoom, turnBack, RISE, MARK } from './plan.mjs';
import * as S from './scene.mjs';
import { createPc, appWide } from './pc.mjs';

const WALK = 2.6, SPIN = 2.4, STEP = 0.1, NEAR = 1.5, REACH = 2.6; // metres a second, turns, the grid of the hand, how near something is used, and how far in first person
const el = (doc, tag, text, attrs = {}) => { const e = doc.createElement(tag); if (text != null) e.textContent = text; for (const [k, v] of Object.entries(attrs)) if (v != null && v !== false) e.setAttribute(k, v === true ? '' : String(v)); return e; };
const snap = (v, s) => Math.round(v / s) * s;
const yawOf = (rot) => ((rot + 2) % 4) * Math.PI / 2, rotOf = (yaw) => ((Math.round(yaw / (Math.PI / 2)) + 2) % 4 + 4) % 4;
// What the room says when something is used that only does something small.
const LINES = { cat: 'The station cat opens one eye and goes back to sleep.', shelf: 'You read the spines for a while. Your own notes are on the PC.', fish: 'The fish swim over to look at you.' };

// ctx: { layer, call, say, data(), open(panelId), hasPanel(id), still(), closed() }. make and pc are handed in by tests.
export function homeView({ layer, call, say, data, open, hasPanel, still, closed, covered = () => false, make = createRenderer, pc: makePc = createPc }) {
  const doc = layer.ownerDocument, win = doc.defaultView ?? globalThis;
  const node = (tag, text, attrs) => el(doc, tag, text, attrs);
  const button = (label, press, attrs = {}) => { const b = node('button', label, { type: 'button', ...attrs }); b.addEventListener('click', press); return b; };
  let on = false, state = null, room = null, pictures = new Map(), lv = new Map(), world = null, look = '3d', built = false, returnTo = null, busy = Promise.resolve(), waiting = 0;
  let decorating = false, tab = 'things', group = GROUPS[0].id, search = '', chosen = null, hand = null, drag = null, keys = new Set(), drawnAt = 0, frame = 0, dirty = true, stale = true;
  let renderer = null, no3d = null, cam = { ...S.HOME_CAM }, shot = null, turn = 0, plan = null, planAt = null, inside = false, fine = false, noFine = false, detail = null, hidden = new Set(), glide = null, slow = 0;
  const me = { x: 0, z: 0, y: 0, yaw: 0, pitch: 0, pose: 'stand', stride: 0, path: [], then: null, on: null };
  const ui = {};

  // ---- the page ------------------------------------------------------------------------------------------
  function build() {
    built = true;
    layer.replaceChildren();
    ui.flat = node('canvas', null, { class: 'home-canvas home-flat', 'aria-hidden': 'true' });
    ui.deep = node('canvas', null, { class: 'home-canvas home-deep', 'aria-hidden': 'true' });
    ui.stage = node('div', null, { class: 'home-stage', tabindex: '0', role: 'application', 'aria-roledescription': 'room', 'aria-describedby': 'home-help' });
    ui.stage.append(ui.deep, ui.flat);
    ui.name = node('strong', '', { class: 'home-name' });
    ui.two = button('2D', () => setLook('2d')); ui.three = button('3D', () => setLook('3d')); ui.first = button('First person', () => { if (inside) grab(); else setFirst(true); });
    ui.left = button('⟲', () => spin(-1), { 'aria-label': 'Turn the room left' }); ui.right = button('⟳', () => spin(1), { 'aria-label': 'Turn the room right' });
    ui.decorate = button('Decorate', () => setDecorating(!decorating), { 'aria-pressed': 'false', class: 'home-main' });
    ui.undo = button('Undo', () => act(() => call('homeUndo'))); ui.redo = button('Redo', () => act(() => call('homeRedo')));
    ui.pc = button('Use the PC', () => sitAtPc()); ui.leave = button('Leave the room', () => close(), { class: 'home-leave' });
    ui.bar = node('div', null, { class: 'home-bar', role: 'toolbar', 'aria-label': 'Your room' });
    const views = node('span', null, { class: 'home-set', role: 'group', 'aria-label': 'View' }), turns = node('span', null, { class: 'home-set', role: 'group', 'aria-label': 'Turn' }), steps = node('span', null, { class: 'home-set', role: 'group', 'aria-label': 'Changes' });
    views.append(ui.two, ui.three, ui.first); turns.append(ui.left, ui.right); steps.append(ui.undo, ui.redo);
    ui.bar.append(ui.name, views, turns, ui.decorate, steps, ui.pc, ui.leave);
    ui.tools = node('aside', null, { class: 'home-tools', 'aria-label': 'Decorate', hidden: true });
    ui.card = node('section', null, { class: 'home-card', 'aria-label': 'Chosen thing', hidden: true });
    ui.use = button('', () => useNearest(), { class: 'home-use', hidden: true });
    ui.say = node('p', '', { class: 'home-say', role: 'status', 'aria-live': 'polite' });
    ui.help = node('p', '', { class: 'home-help', id: 'home-help' });
    ui.pcRoot = node('div', null, { class: 'home-pc', hidden: true, tabindex: '-1' });
    ui.all = node('div', null, { class: 'home-ui', tabindex: '-1' }); // a press beside a button stays in the room
    ui.dot = node('i', null, { class: 'home-dot', 'aria-hidden': 'true' });
    ui.all.append(ui.stage, ui.dot, ui.bar, ui.tools, ui.card, ui.use, ui.say, ui.help);
    layer.append(ui.all, ui.pcRoot);
    ui.stage.addEventListener('pointerdown', down); ui.stage.addEventListener('pointermove', move); ui.stage.addEventListener('pointerup', up); ui.stage.addEventListener('pointercancel', up);
    ui.stage.addEventListener('pointerleave', () => { if (hand && !drag) { hand.at = null; dirty = stale = true; } });
    ui.stage.addEventListener('wheel', (e) => { e.preventDefault(); if (look === '3d' && !inside) { cam.zoom = Math.min(S.ZOOM[1], Math.max(S.ZOOM[0], cam.zoom * Math.exp(-e.deltaY * 0.0012))); dirty = true; } }, { passive: false });
    ui.stage.addEventListener('contextmenu', (e) => e.preventDefault());
    layer.addEventListener('keydown', keyDown); layer.addEventListener('keyup', (e) => { keys.delete(keyOf(e)); });
    ui.stage.addEventListener('blur', () => { keys.clear(); free(); }); // the Finder, the mast: they need the pointer
    doc.addEventListener('pointerlockchange', lockChanged);
    doc.addEventListener('pointerlockerror', () => { if (everLocked || !on) return; noLock = true; tell('The mouse cannot be held on this computer. Drag to look round.'); });
    pc = makePc({ doc, root: ui.pcRoot, call, say: tell, data, still, hasPanel, state: () => state,
      open: (id) => { close(); open(id); }, closed: () => standUp(),
      changed: (p) => { state = { ...state, ...p }; if (p.pictures) readPictures(); if (p.room) adopt(p.room); if (p.desk) applyDesk(); pc.refresh?.(); touch(); },
      hang: (id) => { leavePc(); setDecorating(true); tab = 'things'; group = 'walls'; const frame = CATALOG.find((p) => p.picture && p.sits === 'wall'); take(frame.id, { pic: id }); tell('Your picture is in your hand. Press a wall to hang it.'); } });
  }
  let pc = null;
  const tell = (text) => { if (ui.say) ui.say.textContent = text; if (text) say(text); };
  const touch = () => { dirty = stale = true; };

  // ---- saving ----------------------------------------------------------------------------------------------
  // Changes go one after another, so two quick presses never meet. A refusal is shown as it is worded.
  function act(does, done) {
    waiting++;
    const mine = world;
    busy = busy.then(async () => { try { if ((data().worldId ?? null) !== mine) return; const got = await does(); if (on && mine === world) { take2(got); if (done) tell(done); } } catch (e) { if (on && mine === world) { tell(e.message); touch(); } } finally { waiting--; } });
    return busy;
  }
  const ask = (ops, done) => act(() => call('homeChange', ops), done);
  function take2(got) {
    if (!got || typeof got !== 'object') return;
    if (got.room) state = { ...state, ...got };
    if (got.pictures) readPictures();
    adopt(state.room);
  }
  function readPictures() { pictures = new Map(state.pictures.map((p) => [p.id, p])); }
  function adopt(next) {
    room = next; lv = R.levels(room);
    if (chosen && !room.things.some((t) => t.id === chosen)) chosen = null;
    if (me.on && !room.things.some((t) => t.id === me.on)) standUp(false);
    me.x = Math.min(room.size.w - R.WALKER, Math.max(R.WALKER, me.x)); me.z = Math.min(room.size.d - R.WALKER, Math.max(R.WALKER, me.z));
    touch(); draw();
  }
  function applyDesk() { const want = state.desk.look; if (want !== (inside ? 'first' : look) && !(want !== '2d' && no3d)) setLook(want, false); }

  // ---- opening and leaving ---------------------------------------------------------------------------------
  async function show({ atPc = false } = {}) {
    if (on) { if (atPc) sitAtPc(); return true; }
    if (!built) build();
    returnTo = doc.activeElement; on = true; world = data().worldId ?? null;
    layer.hidden = false; layer.dataset.ready = '';
    tell('');
    if (!(await load())) return false;
    ui.stage.focus?.({ preventScroll: true });
    loop();
    if (atPc) sitAtPc();
    return true;
  }
  async function load() {
    decorating = false; hand = drag = chosen = seat = null; ui.tools.hidden = ui.card.hidden = true;
    try { state = await call('homeState'); }
    catch (e) {
      if (!on) return false;
      state = null; room = null;
      const again = button('Start over', async () => { try { state = await call('homeStartOver'); damaged?.remove(); damaged = null; begin(); loop(); } catch (x) { tell(x.message); } });
      damaged?.remove(); damaged = node('div', null, { class: 'home-damaged', role: 'alert' }); damaged.append(node('p', e.message), again, button('Leave the room', () => close())); ui.all.append(damaged);
      return false;
    }
    if (!on) return false;
    begin();
    return true;
  }
  let damaged = null;
  function begin() {
    readPictures(); look = state.desk.look; chosen = hand = null; me.path = []; me.on = null; me.pose = 'stand';
    room = state.room; lv = R.levels(room);
    const at = freeNear(room.size.w / 2, room.size.d * 0.72); me.x = at[0]; me.z = at[1]; me.y = 0; me.yaw = 0; me.pitch = 0;
    cam = { ...S.HOME_CAM }; turn = 0;
    inside = look === 'first'; if (look !== '2d') look = start3d() ? '3d' : '2d'; inside = inside && look === '3d';
    void Promise.resolve().then(() => call('cityPrefsGet')).then(keepEyes, () => {});
    adopt(room); layer.dataset.ready = 'yes';
  }
  function close() {
    if (!on) return;
    on = false; keys.clear(); free(); leavePc(); win.cancelAnimationFrame?.(frame); frame = 0;
    stop3d(); hand = drag = null; decorating = false; damaged?.remove(); damaged = null;
    layer.hidden = true; delete layer.dataset.ready;
    closed(); // first: what lies under the room takes no focus until it is free again
    (returnTo?.isConnected && returnTo !== doc.body ? returnTo : doc.getElementById('home-open'))?.focus?.();
  }
  // The app read its records again: another world means another room.
  async function refresh() { if (!on) return; if ((data().worldId ?? null) !== world) { world = data().worldId ?? null; leavePc(); tell(''); await load(); return; } pc?.refresh?.(); }

  // ---- the two views -----------------------------------------------------------------------------------------
  function start3d() {
    if (renderer) return true;
    if (no3d) return false;
    try { renderer = make(ui.deep); if (!renderer) no3d = 'This computer cannot draw the room in 3D, so it is shown in 2D.'; } catch (e) { console.error('The room in 3D could not start:', e); renderer = null; no3d = 'The 3D room could not start on this computer, so it is shown in 2D.'; }
    if (no3d) { tell(no3d); return false; }
    fine = noFine = false; detail = null; slow = 0;
    return true;
  }
  function stop3d() { if (!renderer) return; renderer.dispose?.(); renderer = null; const c = node('canvas', null, { class: 'home-canvas home-deep', 'aria-hidden': 'true' }); ui.deep.replaceWith(c); ui.deep = c; }
  // Three ways to see it: '3d' from outside, '2d', and 'first', which is the 3D view through the owner's own eyes.
  function setLook(next, save = true) {
    const first = next === 'first';
    if (next !== '2d' && !start3d()) next = '2d';
    if (next === '2d') stop3d();
    if (inside && !(first && renderer)) free();
    inside = first && !!renderer; look = next === '2d' ? '2d' : '3d'; glide = null;
    if (inside) { me.pitch = -0.08; if (me.pose === 'stand') me.yaw = snap(me.yaw, Math.PI / 2); }
    if (save) void call('homeDesk', { look: inside ? 'first' : look }).then((desk) => { if (state) state.desk = desk; }, () => {});
    nearest(); touch(); draw();
  }
  function setFirst(next) { setLook(next ? 'first' : '3d'); ui.stage.focus?.({ preventScroll: true }); if (inside) grab(); }

  // ---- first person: the mouse turns the head ------------------------------------------------------------------
  // While the mouse is held there is no pointer: a dot in the middle of the picture says what is looked at, a press uses
  // it, and Escape lets the mouse go (the system does that by itself). Where the mouse cannot be held one drags to look.
  let locked = false, freedAt = -Infinity, everLocked = false, noLock = false, eyes = { sensitivity: 5, invertY: false, fov: 68 };
  function grab() {
    if (covered() || locked || noLock || !inside || decorating || seat || pc?.active?.() || !ui.stage.requestPointerLock) return false;
    ui.stage.focus?.({ preventScroll: true }); // whatever takes the keyboard from it later gets the mouse too
    try { Promise.resolve(ui.stage.requestPointerLock()).catch(() => {}); } catch { return false; }
    return true;
  }
  function free() { if (locked) doc.exitPointerLock?.(); }
  function lockChanged() {
    const now = !!ui.stage && doc.pointerLockElement === ui.stage; if (now === locked) return;
    locked = now; drag = null; if (now) everLocked = true; else freedAt = Date.now();
    layer.dataset.mouse = now ? 'held' : 'free'; if (on) draw();
  }
  // How far the mouse turns the head is the owner's own choice, the same one as in the city.
  function turnHead(dx, dy) {
    const lim = (v) => Math.min(250, Math.max(-250, v || 0)), k = eyes.sensitivity / 5; // a held mouse sometimes jumps
    me.yaw += lim(dx) * 0.0025 * k; me.pitch = Math.min(1.2, Math.max(-1.2, me.pitch - lim(dy) * 0.0022 * k * (eyes.invertY ? -1 : 1))); dirty = true;
  }
  const keepEyes = (p) => { if (p && typeof p === 'object') eyes = { sensitivity: Number(p.sensitivity) || 5, invertY: !!p.invertY, fov: Number(p.fov) || 68 }; touch(); };
  function spin(by) {
    if (look === '2d') turn = (turn + by + 4) % 4;
    else if (inside) me.yaw += by * Math.PI / 4;
    else glide = { from: cam.yaw, to: snap(cam.yaw + by * Math.PI / 4, Math.PI / 8), at: 0 };
    if (still() && glide) { cam.yaw = glide.to; glide = null; }
    touch();
  }
  // Whether the fine look should be drawn: asked for, or left to choose and there is a graphics card for it.
  function wantFine() { const l = state?.desk.light; return !noFine && (l === 'fine' || (l === 'auto' && worthTrying(renderer?.name))); }

  // ---- drawing -------------------------------------------------------------------------------------------------
  function loop() { if (!frame && on) { drawnAt = 0; frame = win.requestAnimationFrame(tick); } }
  function tick(now) {
    frame = 0;
    if (!on) return;
    frame = win.requestAnimationFrame(tick);
    if (covered()) {
      keys.clear(); drag = null; free();
      drawnAt = 0;
      return;
    }
    const dt = drawnAt ? Math.min(0.1, (now - drawnAt) / 1000) : 0.016, whole = drawnAt ? (now - drawnAt) / 1000 : 0; drawnAt = now;
    if (!room || doc.hidden || pc?.active?.()) return;
    walk(dt);
    if (glide) { glide.at = Math.min(1, glide.at + dt * 3.4); const k = glide.at * glide.at * (3 - 2 * glide.at); cam.yaw = glide.from + (glide.to - glide.from) * k; if (glide.at >= 1) glide = null; dirty = true; }
    if (seat) { seat.at = Math.min(1, seat.at + dt * 1.9); dirty = true; if (seat.at >= 1) { const s = seat; seat = null; s.done(); return; } }
    if (look === '3d' && renderer?.lost) { no3d = 'The graphics card dropped the 3D room, so it is shown in 2D.'; setLook('2d', false); tell(no3d); }
    if (look === '3d') paint3d(now, whole); else if (dirty) paint2d();
    ui.stage.dataset.drawn = String((Number(ui.stage.dataset.drawn) || 0) + 1);
  }
  const shownOwner = () => (inside ? null : me);
  const ghostOf = () => { if (!hand?.at) return null; const p = part(hand.part); return R.settle(room.size, { id: 'ghost', part: p.id, rot: 0, ...hand.at, ...(hand.more ?? {}), ...(p.sits === 'wall' && hand.at.y === undefined ? { y: p.y ?? 1.2 } : {}) }); };
  // What the PC's screen looks like from across the room: the colour of its wallpaper.
  const PAPER_GLOW = { skyline: '#6f94f0', dunes: '#f0935a', grid: '#d880e0', rain: '#58c8d4', static: '#a9b8c8' };
  const screenHex = () => PAPER_GLOW[state?.desk.paper] ?? (R.ACCENTS.find((a) => a.id === state?.desk.accent) ?? R.ACCENTS[0]).hex;
  function box() { const r = ui.stage.getBoundingClientRect?.() ?? {}; return { w: r.width || 0, h: r.height || 0, x: r.left || 0, y: r.top || 0 }; }
  // The part of the stage no tool covers, for the 2D picture.
  function clearSpace(b) { const side = decorating ? Math.min(330, b.w * 0.42) : 0; return { x: side, y: 54, w: Math.max(120, b.w - side), h: Math.max(100, b.h - 54 - 54) }; }
  function paint2d() {
    const b = box(); if (!(b.w > 0) || !(b.h > 0)) return;
    dirty = stale = false;
    const f = clearSpace(b), size = turnRoom(room.size, turn), wide = size.w + 0.34, tall = size.d + 0.34 + size.h * RISE;
    // Dots a metre: as many as fit when each dot is a whole number of page pixels, at least two.
    const fit = Math.min(f.w / wide, f.h / tall), dot = Math.max(2, Math.round(fit / 34)), scale = Math.max(10, Math.floor(fit / dot));
    const look2 = drag?.room ?? room;
    plan = drawPlan(look2, { scale, turn, pictures, screen: screenHex(), owner: { x: me.x, z: me.z, y: me.y, rot: rotOf(me.yaw), pose: me.pose, stride: me.stride }, ghost: ghostOf(), chosen });
    const c = ui.flat; if (c.width !== plan.w || c.height !== plan.h) { c.width = plan.w; c.height = plan.h; }
    planAt = { x: f.x + (f.w - plan.w * dot) / 2, y: f.y + (f.h - plan.h * dot) / 2, dot };
    c.style.width = plan.w * dot + 'px'; c.style.height = plan.h * dot + 'px'; c.style.left = planAt.x + 'px'; c.style.top = planAt.y + 'px';
    const g = c.getContext?.('2d'); if (g && win.ImageData) g.putImageData(new win.ImageData(plan.rgba, plan.w, plan.h), 0, 0);
  }
  function lookFine(dt) {
    const want = wantFine();
    if (want === fine) return;
    if (!want) { renderer.fine?.(false); fine = false; stale = true; return; }
    const got = renderer.fine?.(true) ?? false;
    if (got === 'wait') { layer.dataset.light = 'making'; return; }
    if (!got) { noFine = true; layer.dataset.light = 'simple'; if (state.desk.light === 'fine') tell('This computer cannot draw the rich light, so the simple one is used.'); return; }
    fine = true; stale = true; detail = createDetail({ start: worthTrying(renderer.name) ? 2 : 0 }); layer.dataset.light = 'fine';
  }
  function paint3d(now, dt) {
    const b = box(); if (!renderer || !(b.w > 0) || !(b.h > 0)) return;
    if (fine && renderer.whyNotFine) { noFine = true; fine = false; stale = true; }
    lookFine(dt);
    // A computer that draws with its processor gets a quick picture while something moves and a sharp one when it rests.
    if (!fine && !dirty && !stale) { if (!rough || now - movedAt < 160) return; rough = false; } else if (!fine) { rough = drawsInSoftware(renderer.name) !== false; movedAt = now; }
    const aspect = b.w / b.h, moving = still() ? 0 : now / 1000;
    let c = inside ? S.insideOf(me, aspect, room.size, me.pose === 'sit' ? -0.75 : me.pose === 'lie' ? -1.25 : me.pose === 'walk' && !still() ? Math.sin(me.stride) * 0.02 : 0, eyes.fov * Math.PI / 180) : S.cameraOf(cam, aspect, room.size, clearSpace(b).x / b.w);
    if (seat) c = S.between(seat.from ?? (seat.from = shot ?? c), S.facing(seat.thing, lv.get(seat.thing.id)?.y ?? 0, aspect), seat.at);
    shot = c; if (inside && !decorating && !seat) nearest();
    const now2 = S.hiddenWalls(room.size, c.eye), same = now2.size === hidden.size && [...now2].every((i) => hidden.has(i));
    if (!same) { hidden = now2; stale = true; }
    if (stale) { const made = S.buildScene(drag?.room ?? room, { fine, hidden, pictures, screen: screenHex(), roof: inside, ghost: ghostOf(), chosen }); renderer.spans?.(null); S.upload(renderer, made, 0); if (fine) renderer.lamps?.(made.lamps); }
    S.upload(renderer, S.buildOwner(room, shownOwner(), { fine, screen: screenHex() }), 1);
    dirty = stale = false;
    const env = S.PLAIN_ENV;
    renderer.draw({ viewProj: c.viewProj, cam: c.eye, pitch: 0, env, preset: fine ? { id: 'cine', fine: true, height: 0, lines: 1440, dpr: 2 } : { id: 'room', height: 0, dpr: 2, windows: false, snap: false, dither: false, fog: 0 }, time: moving, cssWidth: b.w, cssHeight: b.h, dpr: fine ? win.devicePixelRatio || 1 : rough ? 1 : 2, cull: false,
      ...(fine ? { now: now / 1000, hours: 22, sky: null, theme: null, eye: c.eye, forward: c.forward, half: 0, focus: [c.target[0], c.target[2]], aspect, zoomScale: 0.5 / Math.tan(c.fov / 2), indoor: { w: room.size.w, d: room.size.d, h: room.size.h, wall: room.finish.wall.a }, lamps: [], level: detail.frame(dt) } : {}) });
    if (fine && state.desk.light === 'auto' && detail.tooMuch) { noFine = true; tell('The rich light was too slow on this computer, so the simple one is used.'); }
  }

  // ---- walking ---------------------------------------------------------------------------------------------------
  // Things the owner already stands in do not hold them: a sofa put down on top of you is walked out of.
  const stuckIn = () => { const ids = new Set(); let r = room; for (let i = 0; i < 12; i++) { const hit = R.blocked(r, me.x, me.z); if (!hit || hit === 'wall') break; ids.add(hit); r = { ...r, things: r.things.filter((t) => t.id !== hit) }; } return ids; };
  function freeAt(x, z, past = null, r = R.WALKER) { const view = past?.size ? { ...room, things: room.things.filter((t) => !past.has(t.id)) } : room; return R.blocked(view, x, z, r) === null; }
  function freeNear(x, z) { for (let r = 0; r <= 6; r += 0.25) for (let a = 0; a < (r ? 16 : 1); a++) { const px = x + Math.cos(a / 8 * Math.PI) * r, pz = z + Math.sin(a / 8 * Math.PI) * r; if (freeAt(px, pz)) return [px, pz]; } return [x, z]; }
  // The way over the floor to a place, or to the nearest one that can be reached: steps of a quarter metre.
  function route(x, z) {
    const g = 0.25, past = stuckIn(), W = Math.round(room.size.w / g), key = (i, j) => j * 1000 + i, from = [Math.round(me.x / g), Math.round(me.z / g)], came = new Map([[key(...from), null]]), line = [from];
    let best = from, near = Infinity;
    for (let n = 0; n < line.length && n < 4000; n++) {
      const [i, j] = line[n], far = Math.hypot(i * g - x, j * g - z); if (far < near) { near = far; best = line[n]; if (far < g * 0.75) break; }
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const p = i + a, q = j + b, k = key(p, q); if (p < 0 || q < 0 || p > W || came.has(k) || !freeAt(p * g, q * g, past) || (a && b && (!freeAt(p * g, j * g, past) || !freeAt(i * g, q * g, past)))) continue; came.set(k, line[n]); line.push([p, q]); }
    }
    const out = []; for (let at = best; at && came.get(key(...at)); at = came.get(key(...at))) out.unshift([at[0] * g, at[1] * g]);
    if (near < g && out.length && freeAt(x, z, past)) out[out.length - 1] = [x, z];
    return out;
  }
  function goTo(x, z, then = null) { getUp(); me.path = route(x, z); me.then = then; if (!me.path.length && then) { me.then = null; then(); } dirty = true; }
  function getUp() { if (me.pose !== 'sit' && me.pose !== 'lie') return; const [x, z] = me.back ?? freeNear(me.x, me.z); me.x = x; me.z = z; me.y = 0; me.pose = 'stand'; me.on = null; touch(); draw(); }
  function walk(dt) {
    let dx = 0, dz = 0;
    const f = (keys.has('w') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('s') || keys.has('ArrowDown') ? 1 : 0);
    let s = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0); const t = (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0);
    if (inside) { if (t) { me.yaw += t * SPIN * dt; dirty = true; } } else s = s || t;
    if (f || s) {
      getUp(); me.path = []; me.then = null;
      if (inside) { dx = Math.sin(me.yaw) * f + Math.cos(me.yaw) * s; dz = -Math.cos(me.yaw) * f + Math.sin(me.yaw) * s; }
      else if (look === '2d') { const [ax, az] = turnBack({ w: 0, d: 0 }, turn, s, -f); dx = ax; dz = az; }
      else { const c = Math.cos(cam.yaw), n = Math.sin(cam.yaw); dx = c * s - n * f; dz = -n * s - c * f; }
    } else if (me.path.length) {
      const [x, z] = me.path[0], far = Math.hypot(x - me.x, z - me.z);
      if (far < 0.06) { me.path.shift(); if (!me.path.length && me.then) { const go = me.then; me.then = null; me.pose = 'stand'; dirty = true; go(); return; } }
      else if (still()) { [me.x, me.z] = me.path.at(-1); me.path = []; dirty = true; const go = me.then; me.then = null; go?.(); return; }
      if (far) { dx = (x - me.x) / far; dz = (z - me.z) / far; dt = Math.min(dt, far / WALK); }
    }
    const n = Math.hypot(dx, dz);
    if (!n) { if (me.pose === 'walk') { me.pose = 'stand'; dirty = true; } if (!inside) nearest(); return; }
    const step = WALK * dt * (keys.has('Shift') ? 1.7 : 1), past = stuckIn(), x = me.x + dx / n * step, z = me.z + dz / n * step;
    if (freeAt(x, me.z, past)) me.x = x; if (freeAt(me.x, z, past)) me.z = z;
    if (!inside) me.yaw = Math.atan2(dx, -dz);
    me.pose = 'walk'; me.stride += dt * 9; dirty = true; if (!inside) nearest();
  }

  // ---- using things -------------------------------------------------------------------------------------------------
  const called = (t) => part(t.part).name;
  const what = (t) => { const p = part(t.part), lit = t.on ?? p.on; return p.use === 'pc' ? 'Use the PC' : p.use === 'sit' ? 'Sit down' : p.use === 'lie' ? 'Lie down' : p.use === 'arcade' ? 'Play Night Floor' : p.use === 'cat' ? 'Say hello' : p.use === 'shelf' ? 'Look at the books' : p.switch ? (lit ? 'Switch off' : 'Switch on') : null; };
  let nearId = null;
  // In first person: what the dot is on, or else what is closest to it, no farther than an arm and a step.
  function aimed() {
    if (!shot) return null;
    const ray = S.rayAt(shot, 0, 0), hit = S.pickThing(room, ray, { hidden, lv, but: me.on }), t = hit && hit.far <= REACH && room.things.find((o) => o.id === hit.id);
    if (t && what(t)) return t;
    let best = null, near = 0.965;
    for (const o of room.things) {
      if (!what(o) || o.id === me.on) continue;
      const v = [o.x - ray.from[0], lv.get(o.id).y + part(o.part).size[1] / 2 - ray.from[1], o.z - ray.from[2]], far = Math.hypot(...v), k = v.reduce((n, c, i) => n + c * ray.dir[i], 0) / (far || 1);
      if (far > REACH || k <= near) continue;
      // Not through a wall or a wardrobe: the first thing on the way there is it, what it stands on, or what stands on it.
      const way = S.pickThing(room, { from: ray.from, dir: v.map((c) => c / (far || 1)) }, { hidden, lv, but: me.on });
      if (!way || way.id === o.id || way.far >= far || lv.get(o.id).under === way.id || lv.get(way.id).under === o.id) { best = o; near = k; }
    }
    return best;
  }
  function nearest() {
    let best = null, far = NEAR;
    if (inside) best = decorating ? null : aimed();
    else if (!decorating) for (const t of room.things) { if (!what(t) || t.id === me.on) continue; const [x0, z0, x1, z1] = R.footprint(t), d = Math.hypot(Math.max(x0 - me.x, 0, me.x - x1), Math.max(z0 - me.z, 0, me.z - z1)); if (d < far - (part(t.part).use === 'pc' ? 0 : 0.25)) { best = t; far = d; } }
    const id = best?.id ?? null, words = best ? `E · ${what(best)}: ${called(best)}` : me.on ? 'E · Get up' : '';
    if (ui.use.textContent !== words) { ui.use.textContent = words; ui.use.hidden = !words; }
    nearId = id; layer.dataset.aim = inside && id ? 'yes' : 'no';
  }
  function useNearest() { const t = room.things.find((o) => o.id === nearId); if (t) use(t, inside); else if (me.on) getUp(); }
  // Where to stand to use a thing: before it, else beside it.
  function before(t) {
    const p = part(t.part), hz = p.size[2] / 2 + 0.38, hx = p.size[0] / 2 + 0.38, under = lv.get(t.id)?.under, host = under && room.things.find((o) => o.id === under), out = [];
    if (host) { const q = part(host.part); for (const [a, b] of [[0, q.size[2] / 2 + 0.38], [0, -q.size[2] / 2 - 0.38], [q.size[0] / 2 + 0.38, 0], [-q.size[0] / 2 - 0.38, 0]]) out.push(R.spot(host, a, b)); }
    for (const [a, b] of [[0, hz], [hx, 0], [-hx, 0], [0, -hz]]) out.push(R.spot(t, a, b));
    return out.find(([x, z]) => freeAt(x, z)) ?? out[0];
  }
  function use(t, here = false) { // here: what one looks at in first person is used from where one stands
    const p = part(t.part), [x, z] = before(t), near = Math.hypot(...(([x0, z0, x1, z1]) => [Math.max(x0 - me.x, 0, me.x - x1), Math.max(z0 - me.z, 0, me.z - z1)])(R.footprint(t))) < 1.1;
    const doIt = () => {
      const now = room.things.find((o) => o.id === t.id); if (!now) return;
      if (p.use === 'pc') return sitAtPc(now.id);
      if (p.use === 'arcade') return sitAtPc(now.id, 'floor');
      if (p.use === 'sit' || p.use === 'lie') return settleOn(now);
      if (LINES[p.use]) { tell(p.use === 'cat' && p.switch ? 'The little robot blinks twice.' : LINES[p.use]); if (p.use !== 'fish') return; }
      if (p.switch) void ask({ do: 'change', id: now.id, on: !(now.on ?? p.on) }, LINES[p.use] ?? (p.use === 'radio' && !(now.on ?? p.on) ? 'The radio glows. Dream Radio, with your own music, is in Comfort and display.' : `${p.name} ${(now.on ?? p.on) ? 'off' : 'on'}.`));
    };
    if (here || near || p.sits === 'wall' || p.sits === 'ceiling') doIt(); else goTo(x, z, doIt);
  }
  function settleOn(t) {
    const p = part(t.part), [ox, oy, oz] = p.seat ?? [0, p.size[1], 0], [x, z] = R.spot(t, ox, oz), under = lv.get(t.id)?.y ?? 0;
    me.back = freeAt(me.x, me.z) ? [me.x, me.z] : freeNear(...before(t));
    me.x = x; me.z = z; me.y = under + oy; me.yaw = yawOf(t.rot); me.pose = p.use === 'lie' ? 'lie' : 'sit'; me.on = t.id; me.path = []; touch(); draw();
  }
  // To the PC: the chair before it if there is one, then into its screen.
  let seat = null, rough = false, movedAt = 0;
  function sitAtPc(id = null, app = null) {
    const t = room?.things.find((o) => (id ? o.id === id : part(o.part).use === 'pc'));
    if (!t) { tell('There is no PC in your room. Put one on a desk: Decorate, Screens and sound.'); return; }
    if (hand || decorating) setDecorating(false);
    free();
    if (part(t.part).switch && (t.on ?? part(t.part).on) === false) void ask({ do: 'change', id: t.id, on: true });
    const [fx, fz] = R.spot(t, 0, 0.75), chair = room.things.filter((o) => part(o.part).use === 'sit').map((o) => [Math.hypot(o.x - fx, o.z - fz), o]).sort((a, b) => a[0] - b[0])[0];
    if (chair && chair[0] < 0.9) settleOn(chair[1]); else { const [x, z] = before(t); if (freeAt(x, z)) { getUp(); me.x = x; me.z = z; me.yaw = Math.atan2(t.x - x, -(t.z - z)); } }
    const enter = () => { keys.clear(); ui.pcRoot.hidden = false; ui.all.setAttribute('inert', ''); layer.dataset.pc = 'on'; pc.show(app ?? undefined); };
    if (look === '3d' && renderer && !still()) { seat = { thing: t, at: 0, from: null, done: enter }; dirty = true; } else enter();
  }
  function leavePc() { seat = null; if (!layer.dataset.pc) return; delete layer.dataset.pc; pc.hide(); ui.pcRoot.hidden = true; ui.all.removeAttribute('inert'); touch(); }
  function standUp(back = true) { leavePc(); getUp(); if (back && on) ui.stage.focus?.({ preventScroll: true }); touch(); if (room) draw(); }

  // ---- arranging -------------------------------------------------------------------------------------------------------
  function setDecorating(next) { decorating = next; hand = drag = null; if (!next) chosen = null; else { free(); getUp(); me.path = []; } nearest(); touch(); draw(); }
  // A thing from the catalogue in the hand: it follows the pointer until it is put down.
  function take(id, more = null) { hand = { part: id, at: null, rot: 0, more }; chosen = null; tell(`${part(id).name} is in your hand. Press where it goes. R turns it, Esc puts it back.`); touch(); draw(); ui.stage.focus?.({ preventScroll: true }); }
  function choose(id) { chosen = id; hand = null; touch(); draw(); }
  const thing = () => room.things.find((t) => t.id === chosen) ?? null;
  // Where the pointer means, for a piece: from the 3D line of sight or from the 2D picture. grip is where in the thing it is held.
  function pointAt(e, p, but = null, free = false) {
    const b = box(), px = e.clientX - b.x, py = e.clientY - b.y, g = free ? 0.01 : STEP; let at = null;
    if (look === '3d') at = shot && S.placeAt(room, p, S.rayAt(shot, px / b.w * 2 - 1, 1 - py / b.h * 2), { hidden, lv, but });
    else if (plan) {
      const q = readPlan(room, plan, (px - planAt.x) / planAt.dot, (py - planAt.y) / planAt.dot), size = turnRoom(room.size, turn), fz = (((py - planAt.y) / planAt.dot) - plan.oy) / plan.scale;
      if (p.sits === 'wall') {
        // Near a side wall it hangs there; else on the wall one looks at, or the near one from the floor in front of it.
        const side = q.across < 0.45 ? 3 : q.across > size.w - 0.45 ? 1 : fz > size.d - 0.45 ? 2 : 0, rot = (side - turn + 4) % 4, up = side === 0 && fz < 0 ? -fz / RISE - p.size[1] / 2 : p.y ?? 1.2;
        const flat = side === 0 ? [q.across, 0] : side === 2 ? [q.across, size.d] : [side === 3 ? 0 : size.w, Math.min(size.d, Math.max(0, fz + (p.y ?? 1.2) * RISE))], [x, z] = turnBack(room.size, turn, ...flat);
        at = { x, z, y: p.y === 0 ? 0 : Math.max(0, up), rot };
      } else {
        at = { x: q.x, z: q.z };
        if (p.sits === 'ceiling') { const [x, z] = turnBack(room.size, turn, q.across, fz + room.size.h * RISE); at = { x, z }; }
        if (p.sits === 'top') { let top = 0; for (const t of room.things) { if (t.id === but || lv.get(t.id)?.under === but && but) continue; const o = part(t.part); for (const [ox, oz, tw, td, th] of o.tops) { const h = lv.get(t.id).y + th; if (h <= top) continue; const [x, z] = turnBack(room.size, turn, q.across, fz + h * RISE), [cx, cz] = R.spot(t, ox, oz), [hx, hz] = t.rot % 2 ? [td / 2, tw / 2] : [tw / 2, td / 2]; if (Math.abs(x - cx) <= hx && Math.abs(z - cz) <= hz) { top = h; at = { x, z }; } } } }
      }
    }
    if (!at) return null;
    return { ...at, x: snap(at.x, g), z: snap(at.z, g), ...(at.y !== undefined ? { y: snap(at.y, g) } : {}) };
  }
  function under(e) {
    const b = box(), px = e.clientX - b.x, py = e.clientY - b.y;
    if (look === '3d') { if (!shot) return null; return S.pickThing(room, S.rayAt(shot, px / b.w * 2 - 1, 1 - py / b.h * 2), { hidden, lv })?.id ?? null; }
    return plan ? readPlan(room, plan, (px - planAt.x) / planAt.dot, (py - planAt.y) / planAt.dot).id : null;
  }
  function floorUnder(e) {
    const b = box(), px = e.clientX - b.x, py = e.clientY - b.y;
    if (look === '3d') return shot && S.placeAt(room, { sits: 'floor' }, S.rayAt(shot, px / b.w * 2 - 1, 1 - py / b.h * 2));
    const q = plan && readPlan(room, plan, (px - planAt.x) / planAt.dot, (py - planAt.y) / planAt.dot); return q && q.mark !== MARK.NONE ? { x: q.x, z: q.z } : null;
  }
  function down(e) {
    if (covered() || !room || pc?.active?.() || seat) return;
    if (locked) { if (e.button === 0) useNearest(); return; }
    ui.stage.focus?.({ preventScroll: true });
    const id = e.button === 0 ? under(e) : null, t = id && room.things.find((o) => o.id === id);
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, thing: decorating && !hand && t ? t : null, hit: t ?? null, moved: false, room: null, yaw: cam.yaw, tilt: cam.tilt, look: [me.yaw, me.pitch], pan: e.button === 1 || e.button === 2 || e.shiftKey, cam: [cam.x, cam.z] };
    if (drag.thing) { const at = pointAt(e, part(t.part), t.id, true); drag.grip = at ? [t.x - at.x, t.z - at.z, (t.y ?? 0) - (at.y ?? 0)] : [0, 0, 0]; }
    try { ui.stage.setPointerCapture?.(e.pointerId); } catch { /* a pointer that is already gone */ }
  }
  function move(e) {
    if (covered() || !room || pc?.active?.()) return;
    if (locked) { turnHead(e.movementX, e.movementY); return; }
    if (hand) { const at = pointAt(e, part(hand.part), null, e.altKey); if (at) { hand.at = { ...at, rot: at.rot ?? hand.rot }; touch(); } }
    if (!drag || drag.id !== e.pointerId) { if (!hand && !drag) ui.stage.style.cursor = under(e) ? 'pointer' : ''; return; }
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    drag.moved = true;
    if (hand) return;
    if (drag.thing) {
      const t = drag.thing, at = pointAt(e, part(t.part), t.id, true); if (!at) return;
      const g = e.altKey ? 0.01 : STEP, to = { do: 'move', id: t.id, x: snap(at.x + (at.rot !== undefined && at.rot !== t.rot ? 0 : drag.grip[0]), g), z: snap(at.z + (at.rot !== undefined && at.rot !== t.rot ? 0 : drag.grip[1]), g) };
      if (at.rot !== undefined) { to.rot = at.rot; to.y = Math.max(0, snap(at.y + drag.grip[2], g)); }
      try { drag.room = R.change(room, to); drag.op = to; chosen = t.id; touch(); } catch { /* it stays where it was */ }
      return;
    }
    if (look !== '3d') return;
    const b = box();
    if (inside) { me.yaw = drag.look[0] - dx / b.w * 2.4; me.pitch = Math.min(1.1, Math.max(-1.1, drag.look[1] + dy / b.h * 1.8)); }
    else if (drag.pan) { const k = 9 / b.h / cam.zoom, c = Math.cos(cam.yaw), n = Math.sin(cam.yaw), lim = (v, m) => Math.min(m, Math.max(-m, v)); cam.x = lim(drag.cam[0] - (dx * c + dy * n) * k, room.size.w / 2); cam.z = lim(drag.cam[1] - (-dx * n + dy * c) * k, room.size.d / 2); }
    else { glide = null; cam.yaw = drag.yaw - dx / b.w * 4; cam.tilt = Math.min(S.TILT[1], Math.max(S.TILT[0], drag.tilt + dy / b.h * 2.4)); }
    dirty = true;
  }
  function up(e) {
    if (covered()) { drag = null; return; }
    if (!drag || drag.id !== e.pointerId) return;
    const d = drag; drag = null;
    if (!room) return;
    if (e.type === 'pointercancel') { touch(); return; }
    if (d.thing && d.moved) { if (d.op) { room = d.room; lv = R.levels(room); void ask(d.op); } touch(); draw(); return; }
    if (d.moved || e.button !== 0) { if (e.button === 2 && hand && !d.moved) { hand = null; touch(); draw(); } return; }
    if (hand) { const at = pointAt(e, part(hand.part), null, e.altKey) ?? hand.at; if (at) putDown({ ...at, rot: at.rot ?? hand.rot }, e.shiftKey || e.ctrlKey); return; }
    if (decorating) { choose(d.hit?.id ?? null); return; }
    if (grab()) return;
    if (d.hit && what(d.hit)) { use(d.hit); return; }
    const at = floorUnder(e); if (at && !inside) goTo(Math.min(room.size.w - 0.3, Math.max(0.3, at.x)), Math.min(room.size.d - 0.3, Math.max(0.3, at.z)));
    else if (d.hit) tell(called(d.hit) + (d.hit.text ? ': “' + d.hit.text + '”' : '') + '.');
  }
  function putDown(at, again = false) {
    const p = part(hand.part), op = { do: 'add', part: p.id, x: at.x, z: at.z, rot: at.rot ?? hand.rot, ...(hand.more ?? {}), ...(p.sits === 'wall' ? { y: at.y ?? p.y ?? 1.2 } : {}) }, last = room.things.length;
    if (!again) { hand = null; tell(''); }
    void ask(op).then(() => { if (room && room.things.length > last && !again) { chosen = room.things.at(-1).id; touch(); draw(); } });
  }
  function turnIt(by = 1) {
    if (hand) { hand.rot = ((hand.at?.rot ?? hand.rot) + by + 4) % 4; if (hand.at) hand.at.rot = hand.rot; touch(); return; }
    const t = thing(); if (!t) return;
    // A thing on a wall turns to the next wall, keeping its place along it.
    const rot = (t.rot + by + 4) % 4, { w, d } = room.size;
    void ask({ do: 'move', id: t.id, rot, ...(part(t.part).sits !== 'wall' ? {} : rot % 2 ? { z: t.x / w * d } : { x: t.z / d * w }) });
  }
  // Which way the picture faces, in quarter turns: what is right and up on the screen.
  const facingTurn = () => (look === '2d' ? turn : ((Math.round((inside ? -me.yaw : cam.yaw) / (Math.PI / 2)) % 4) + 4) % 4);
  // One step in the directions of the screen: right, down.
  function nudge(dx, dy, g = STEP) {
    const t = thing(); if (!t) return;
    const p = part(t.part), q = facingTurn(), [x, z] = turnBack({ w: 0, d: 0 }, q, dx * g, dy * g);
    if (p.sits === 'wall') { const flat = t.rot % 2 ? { z: t.z + (dx ? (z || dx * g) : 0) } : { x: t.x + (dx ? (x || dx * g) : 0) }; void ask({ do: 'move', id: t.id, ...flat, ...(dy ? { y: Math.max(0, t.y - dy * g) } : {}) }); return; }
    void ask({ do: 'move', id: t.id, x: t.x + x, z: t.z + z });
  }
  function away() { const t = thing(); if (!t) return; chosen = null; void ask({ do: 'remove', id: t.id }, `${called(t)} put away. Undo brings it back.`); }

  // ---- keys ---------------------------------------------------------------------------------------------------------------
  const keyOf = (e) => (e.key?.length === 1 ? e.key.toLowerCase() : e.key);
  const writing = (t) => !!t?.closest?.('textarea, select, input:not([type="checkbox"]):not([type="range"]):not([type="button"])');
  function keyDown(e) {
    if (covered()) return;
    if (pc?.active?.()) { if (!appWide(e)) e.stopPropagation(); return; }
    if (e.ctrlKey || e.metaKey) { const k = keyOf(e); if ((k === 'z' || k === 'y') && !writing(e.target) && room) { e.preventDefault(); e.stopPropagation(); const redo = k === 'y' || e.shiftKey; if (redo ? state.canRedo : state.canUndo) void act(() => call(redo ? 'homeRedo' : 'homeUndo')); } return; }
    if (e.key === 'F6') return;
    e.stopPropagation();
    const k = keyOf(e);
    if (k === 'Escape') { e.preventDefault(); if (e.repeat) return; if (locked) { free(); return; } if (Date.now() - freedAt < 300) return; /* the press that let the mouse go */ if (seat) { seat = null; touch(); } else if (hand) { hand = null; touch(); draw(); } else if (chosen) choose(null); else if (decorating) setDecorating(false); else if (me.on) getUp(); else close(); return; }
    // A field keeps its keys, and a button its press; every other key is the room's wherever the focus is in it.
    if (!room || e.target?.closest?.('input, select, textarea') || (e.target !== ui.stage && (k === 'Enter' || k === ' ') && e.target?.closest?.('button'))) return;
    const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (decorating && (hand || chosen)) {
      if (k === 'r') { e.preventDefault(); turnIt(e.shiftKey ? -1 : 1); return; }
      if (arrows[k]) {
        e.preventDefault(); const g = e.altKey ? 0.01 : e.shiftKey ? 0.5 : STEP;
        if (hand) { const a = hand.at ?? { x: room.size.w / 2, z: room.size.d / 2, rot: hand.rot }, q = facingTurn(), [x, z] = turnBack({ w: 0, d: 0 }, q, arrows[k][0] * g, arrows[k][1] * g); const p = part(hand.part), [, ay] = arrows[k];
          // On a wall, left and right go along it and up and down are its height.
          if (p.sits === 'wall') { const rot = a.rot ?? hand.rot; hand.at = { ...a, rot, ...(rot % 2 ? { z: a.z + (z || x) } : { x: a.x + (x || z) }), y: Math.max(0, (a.y ?? p.y ?? 1.2) - ay * g) }; if (ay) hand.at = { ...hand.at, x: a.x, z: a.z }; }
          else hand.at = { ...a, x: a.x + x, z: a.z + z };
          const s = ghostOf(); hand.at = { ...hand.at, x: s.x, z: s.z, ...(p.sits === 'wall' ? { y: s.y } : {}) }; // it never goes on beyond the wall unseen
          touch();
        }
        else nudge(...arrows[k], g);
        return;
      }
      if ((k === 'Enter' || k === ' ') && hand) { e.preventDefault(); putDown(hand.at ?? { x: room.size.w / 2, z: room.size.d / 2 }, e.shiftKey); return; }
      if ((k === 'Delete' || k === 'Backspace') && chosen) { e.preventDefault(); away(); return; }
    }
    if (k === 'q' || (k === 'e' && decorating)) { e.preventDefault(); spin(k === 'q' ? -1 : 1); return; }
    if (k === 'e' || ((k === 'Enter' || k === ' ') && !decorating)) { e.preventDefault(); useNearest(); return; }
    if (k === 'b') { e.preventDefault(); setDecorating(!decorating); return; }
    if (k === 'v') { e.preventDefault(); setLook(look === '3d' ? '2d' : '3d'); return; }
    if (k === 'f') { e.preventDefault(); setFirst(!inside); return; }
    if (inside && (k === 'PageUp' || k === 'PageDown')) { e.preventDefault(); me.pitch = Math.min(1.2, Math.max(-1.2, me.pitch + (k === 'PageUp' ? 0.15 : -0.15))); dirty = true; return; }
    if (k === '+' || k === '=' || k === '-') { e.preventDefault(); cam.zoom = Math.min(S.ZOOM[1], Math.max(S.ZOOM[0], cam.zoom * (k === '-' ? 0.87 : 1.15))); dirty = true; return; }
    if (['w', 'a', 's', 'd', 'Shift'].includes(k) || arrows[k]) { if (k !== 'Shift') e.preventDefault(); keys.add(k); }
  }

  // ---- the tools -------------------------------------------------------------------------------------------------------------
  const TABS = [['things', 'Things'], ['walls', 'Walls and floor'], ['room', 'Room and light'], ['you', 'You'], ['ideas', 'Ideas']];
  const HELP = { live: 'Click the floor to walk, or a thing to use it · WASD walk · E use · Q turn · V 2D or 3D · F first person · B decorate · Esc leave', inside: 'Click to look with the mouse · WASD walk · arrows turn · E use · F see it from outside · B decorate · Esc leave', held: 'The mouse looks round · WASD walk, Shift hurries · click or E uses what you look at · Esc lets the mouse go', insideDecorate: 'Click a thing to choose it, drag it to move it · drag beside it to look round · WASD walk · R turn · Delete put away · Esc done', decorate: 'Click a thing to choose it, drag it to move it · R turn · arrow keys nudge · Delete put away · Esc done', hand: 'Click where it goes · R turn · Shift keeps another in your hand · Esc puts it back' };
  let drawnTools = '', held = null;
  function draw() {
    if (!room || !built) return;
    const had = ui.all.contains(doc.activeElement) ? doc.activeElement : null;
    layer.dataset.look = look; layer.dataset.mode = decorating ? 'decorate' : 'live'; layer.dataset.inside = inside ? 'yes' : 'no';
    ui.name.textContent = room.name; layer.setAttribute('aria-label', room.name);
    ui.two.setAttribute('aria-pressed', String(look === '2d')); ui.three.setAttribute('aria-pressed', String(look === '3d' && !inside)); ui.first.setAttribute('aria-pressed', String(inside)); ui.first.disabled = !!no3d; ui.first.title = no3d ?? 'See the room through your own eyes'; ui.three.disabled = !!no3d; ui.three.title = no3d ?? '';
    ui.decorate.setAttribute('aria-pressed', String(decorating)); ui.decorate.textContent = decorating ? 'Done decorating' : 'Decorate';
    ui.undo.disabled = !state.canUndo; ui.redo.disabled = !state.canRedo;
    ui.help.textContent = HELP[hand ? 'hand' : decorating ? (inside ? 'insideDecorate' : 'decorate') : locked ? 'held' : inside ? 'inside' : 'live'];
    ui.stage.setAttribute('aria-label', `${room.name}, ${room.things.length} thing${room.things.length === 1 ? '' : 's'}`);
    ui.tools.hidden = !decorating;
    // The bar takes a second line in a narrow window; what stands under it starts below that.
    ui.all.style.setProperty?.('--home-under', Math.max(52, ui.bar.offsetHeight || 0) + 'px');
    if (decorating) drawTools();
    drawCard();
    // Whoever was on a control that is gone or switched off is back on the room itself, never on the page behind it.
    if (had && had !== ui.stage && (!had.isConnected || had.disabled || had.closest('[hidden]')) && !(ui.all.contains(doc.activeElement) && doc.activeElement !== had)) ui.stage.focus?.({ preventScroll: true });
  }
  const row = (...items) => { const r = node('div', null, { class: 'home-row' }); r.append(...items); return r; };
  const field = (label, control) => { const l = node('label', null, { class: 'home-field' }); l.append(node('span', label), control); return l; };
  function colour(label, value, change) { const i = node('input', null, { type: 'color', value, 'aria-label': label, 'data-key': label }); i.addEventListener('change', () => change(i.value)); return i; }
  function pick(label, options, value, change) { const s = node('select', null, { 'aria-label': label, 'data-key': label }); for (const [id, name] of options) s.append(node('option', name, { value: id, selected: String(id) === String(value) })); s.addEventListener('change', () => change(s.value)); return s; }
  function text(label, value, max, change) { const i = node('input', null, { type: 'text', 'aria-label': label, 'data-key': label, value, maxlength: String(max), autocomplete: 'off', spellcheck: 'false' }); i.addEventListener('change', () => change(i.value)); return i; }
  // A small picture of a piece, drawn once for each of its colours.
  const thumbs = new Map();
  function thumb(id, c = null) {
    const k = node('canvas', null, { class: 'home-thumb', width: '56', height: '56', 'aria-hidden': 'true' }), g = k.getContext?.('2d');
    if (g && win.ImageData) { const key = id + JSON.stringify(c); let img = thumbs.get(key); if (!img) { const d = drawPiece(id, { c, side: 56, scale: 44 }); img = new win.ImageData(d.rgba, d.w, d.h); if (thumbs.size > 400) thumbs.clear(); thumbs.set(key, img); } g.putImageData(img, 0, 0); }
    return k;
  }
  function drawTools() {
    // Drawn again only when what it shows changed, and never while the owner is typing in it.
    const key = JSON.stringify([tab, group, search, hand?.part, tab === 'things' ? [room.things.map((t) => t.id + t.part), chosen] : [room.finish, room.mood, room.view, room.size, room.name, room.me, state.desk.light, eyes]]);
    if (key === drawnTools && ui.tools.firstChild) return;
    const was = doc.activeElement; held = ui.tools.contains(was) ? was.getAttribute('data-key') : null;
    if (held === 'search' && key !== drawnTools && ui.list) { drawnTools = key; fillThings(); return; }
    const top = ui.tools.scrollTop; drawnTools = key;
    const tabs = node('div', null, { class: 'home-tabs', role: 'tablist', 'aria-label': 'Decorate' });
    for (const [id, name] of TABS) tabs.append(button(name, () => { tab = id; draw(); }, { role: 'tab', 'aria-selected': String(tab === id), 'data-key': 'tab-' + id }));
    const body = node('div', null, { class: 'home-tab', role: 'tabpanel' });
    ui.list = null;
    ({ things: tabThings, walls: tabWalls, room: tabRoom, you: tabYou, ideas: tabIdeas })[tab](body);
    ui.tools.replaceChildren(tabs, body); ui.tools.scrollTop = top;
    if (held) ui.tools.querySelector(`[data-key="${held}"]`)?.focus?.();
  }
  function tabThings(body) {
    const find = node('input', null, { type: 'search', placeholder: 'Find a thing', 'aria-label': 'Find a thing', value: search, 'data-key': 'search', autocomplete: 'off', spellcheck: 'false' });
    find.addEventListener('input', () => { search = find.value; draw(); });
    const groups = node('div', null, { class: 'home-groups', role: 'group', 'aria-label': 'Kinds of things' });
    for (const g of GROUPS) groups.append(button(g.name, () => { group = g.id; search = ''; draw(); }, { 'aria-pressed': String(!search && group === g.id), 'data-key': 'group-' + g.id }));
    ui.list = node('div', null, { class: 'home-list' }); ui.groups = groups;
    body.append(find, groups, ui.list, node('h3', 'In your room'));
    ui.here = node('ul', null, { class: 'home-here' }); body.append(ui.here);
    fillThings();
  }
  function fillThings() {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean), list = CATALOG.filter((p) => (words.length ? words.every((w) => (p.name + ' ' + p.find + ' ' + GROUPS.find((g) => g.id === p.group).name).toLowerCase().includes(w)) : p.group === group));
    ui.list.replaceChildren(...list.map((p) => { const b = button(null, () => take(p.id), { class: 'home-piece', 'data-part': p.id, 'data-key': 'part-' + p.id, 'aria-pressed': String(hand?.part === p.id) }); b.append(thumb(p.id), node('span', p.name)); return b; }));
    if (!list.length) ui.list.append(node('p', 'Nothing by that name. Try another word.'));
    for (const b of ui.groups.children) b.setAttribute('aria-pressed', String(!words.length && b.getAttribute('data-key') === 'group-' + group));
    const seen = new Map();
    ui.here.replaceChildren(...room.things.map((t) => { const n = (seen.get(t.part) ?? 0) + 1; seen.set(t.part, n); const li = node('li'); li.append(button(called(t) + (n > 1 ? ' ' + n : ''), () => { choose(t.id); ui.card.querySelector('button')?.focus?.(); }, { 'data-thing': t.id, 'data-key': 'here-' + t.id, 'aria-pressed': String(t.id === chosen) })); return li; }));
    if (!room.things.length) ui.here.append(node('li', 'Nothing yet.'));
  }
  function finishOf(body, title, list, which) {
    const now = room.finish[which], grid = node('div', null, { class: 'home-swatches', role: 'group', 'aria-label': title });
    for (const f of list) { const b = button(null, () => ask({ do: 'finish', [which]: { id: f.id, a: f.a, b: f.b } }), { 'aria-pressed': String(now.id === f.id), 'data-key': which + '-' + f.id, class: 'home-swatch' }), chip = node('i', null, { 'aria-hidden': 'true' }); chip.style.background = `linear-gradient(135deg, ${f.a} 50%, ${f.b} 50%)`; b.append(chip, node('span', f.name)); grid.append(b); }
    body.append(node('h3', title), grid, row(field('First colour', colour(title + ', first colour', now.a, (a) => ask({ do: 'finish', [which]: { ...now, a } }))), field('Second colour', colour(title + ', second colour', now.b, (b) => ask({ do: 'finish', [which]: { ...now, b } })))));
  }
  function tabWalls(body) {
    finishOf(body, 'Walls', WALLS, 'wall'); finishOf(body, 'Floor', FLOORS, 'floor');
    body.append(node('h3', 'Edges'), row(field('Skirting', colour('Skirting colour', room.finish.trim, (trim) => ask({ do: 'finish', trim }))), field('Ceiling', colour('Ceiling colour', room.finish.ceiling, (ceiling) => ask({ do: 'finish', ceiling })))));
  }
  const halfs = ([a, b]) => Array.from({ length: (b - a) * 2 + 1 }, (_, i) => [a + i / 2, (a + i / 2) + ' m']);
  function tabRoom(body) {
    const size = (s) => ask({ do: 'setting', size: s });
    body.append(field('Name', text('Room name', room.name, R.LIMITS.name, (name) => ask({ do: 'setting', name }))), node('h3', 'Size'),
      row(field('Wide', pick('Room width', halfs(R.LIMITS.w), room.size.w, (v) => size({ w: Number(v) }))), field('Deep', pick('Room depth', halfs(R.LIMITS.d), room.size.d, (v) => size({ d: Number(v) }))), field('High', pick('Ceiling height', R.LIMITS.heights.map((h) => [h, h + ' m']), room.size.h, (v) => size({ h: Number(v) })))),
      node('p', 'A smaller room moves things in from the walls. Undo brings them back.', { class: 'home-small' }), node('h3', 'Light'));
    const moods = node('div', null, { class: 'home-swatches', role: 'group', 'aria-label': 'Light' });
    for (const m of MOODS) moods.append(button(m.name, () => ask({ do: 'setting', mood: m.id }), { 'aria-pressed': String(room.mood === m.id), 'data-key': 'mood-' + m.id }));
    body.append(moods, field('Out of the windows', pick('Out of the windows', VIEWS.map((v) => [v.id, v.name]), room.view, (view) => ask({ do: 'setting', view }))),
      field('3D light', pick('3D light', [['auto', 'Automatic'], ['fine', 'Rich (needs a graphics card)'], ['simple', 'Simple']], state.desk.light, (light) => { noFine = false; void act(async () => { state = { ...state, desk: await call('homeDesk', { light }) }; return null; }); touch(); })));
    // The owner's own choices for looking round, kept with those of the city (City Hall shows them too).
    const set = (change) => void act(async () => { keepEyes(await call('cityPrefsSet', change)); return null; }), from = (list, now) => [...new Set([...list, now])].sort((a, b) => a - b);
    body.append(node('h3', 'First person'), row(field('Look speed', pick('Look speed', from([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], eyes.sensitivity).map((v) => [v, v]), eyes.sensitivity, (v) => set({ sensitivity: Number(v) }))),
      field('Field of view', pick('Field of view', from([50, 60, 70, 80, 90, 100], eyes.fov).map((v) => [v, v + '°']), eyes.fov, (v) => set({ fov: Number(v) }))),
      field('Mouse up', pick('Mouse up', [['no', 'Looks up'], ['yes', 'Looks down']], eyes.invertY ? 'yes' : 'no', (v) => set({ invertY: v === 'yes' })))), node('p', 'The same as in the city.', { class: 'home-small' }));
  }
  function tabYou(body) {
    const set = (k) => (v) => ask({ do: 'setting', me: { [k]: v } });
    body.append(node('p', 'How you look in your room.', { class: 'home-small' }), row(...[['skin', 'Skin'], ['hair', 'Hair'], ['top', 'Top'], ['bottom', 'Trousers'], ['hatColor', 'Hat colour']].map(([k, name]) => field(name, colour(name, room.me[k], set(k))))),
      field('Hat', pick('Hat', [['none', 'No hat'], ['cap', 'Cap'], ['beanie', 'Beanie'], ['brim', 'Brimmed hat']], room.me.hat, set('hat'))));
  }
  function tabIdeas(body) {
    body.append(node('p', 'A furnished room to start from. It takes the place of yours; Undo brings yours back.', { class: 'home-small' }));
    for (const i of IDEAS) { const b = button(null, () => act(() => call('homeIdea', i.id), `${i.name}. Undo brings your room back.`), { class: 'home-idea', 'data-key': 'idea-' + i.id }); b.append(node('strong', i.name), node('span', i.about)); body.append(b); }
  }
  let drawnCard = '';
  function drawCard() {
    const t = decorating && !hand ? thing() : null;
    ui.card.hidden = !t;
    if (!t) { drawnCard = ''; ui.card.replaceChildren(); return; }
    const p = part(t.part), key = JSON.stringify([t, [...pictures.values()].map((x) => [x.id, x.name])]); if (key === drawnCard) return;
    const was = doc.activeElement, kept = ui.card.contains(was) ? was.getAttribute('data-key') : null; drawnCard = key;
    const change = (c, done) => ask({ do: 'change', id: t.id, ...c }, done), b = (label, press, k, attrs = {}) => button(label, press, { 'data-key': k, ...attrs });
    const head = node('h3', p.name), body = [head, row(b('Turn', () => turnIt(1), 'turn'), b('Copy', () => ask({ do: 'copy', id: t.id }).then(() => { if (room) choose(room.things.at(-1).id); }), 'copy'), b('Put away', away, 'away'), ...(p.switch ? [b((t.on ?? p.on) ? 'Switch off' : 'Switch on', () => change({ on: !(t.on ?? p.on) }), 'switch')] : []))];
    body.push(row(...[['←', 'Move left', -1, 0], ['→', 'Move right', 1, 0], ['↑', p.sits === 'wall' ? 'Move up' : 'Move away', 0, -1], ['↓', p.sits === 'wall' ? 'Move down' : 'Move nearer', 0, 1]].map(([s, name, x, y]) => b(s, () => nudge(x, y), 'move' + s, { 'aria-label': name, class: 'home-nudge' }))));
    const slots = Object.keys(p.colors).filter((s) => s !== '$screen' || p.use !== 'pc'), NAMES = { $a: 'Main', $b: 'Second', $c: 'Third', $screen: 'Screen' };
    if (slots.length) body.push(row(...slots.map((s) => field(NAMES[s] ?? 'Colour', colour(NAMES[s] ?? 'Colour', t.c?.[s] ?? p.colors[s], (v) => change({ c: { [s]: v } })))), ...(t.c ? [b('First colours', () => change({ c: Object.fromEntries(Object.keys(t.c).map((s) => [s, p.colors[s]])) }), 'plain')] : [])));
    if (p.text) body.push(field('What it says', text('What it says', t.text ?? '', R.LIMITS.text, (v) => change({ text: v }))));
    if (p.picture) body.push(field('Picture', pick('Picture', [['', 'No picture'], ...[...pictures.values()].map((x) => [x.id, x.name])], t.pic ?? '', (v) => change({ pic: v || null }))), b('Draw a picture on the PC', () => sitAtPc(null, 'pad'), 'draw'));
    ui.card.replaceChildren(...body, b('Close', () => choose(null), 'close', { class: 'home-x', 'aria-label': 'Close this card' }));
    if (kept) ui.card.querySelector(`[data-key="${kept}"]`)?.focus?.();
  }

  win.addEventListener?.('resize', () => { if (on) { dirty = true; draw(); } });
  return { show, close, refresh, active: () => on, toggle: () => (on ? close() : show()), heard: (m) => { if (on) pc?.heard?.(m); }, settled: () => busy, get waiting() { return waiting; },
    // For the checks: what is on the screen now, and where a thing is in the picture.
    // A key that was pressed while nothing in the room had the focus.
    key: (e) => { if (!on || covered() || layer.contains(e.target)) return; if (pc?.active?.()) { if (pc.key(e)) e.preventDefault(); return; } ui.stage?.focus?.({ preventScroll: true }); keyDown(e); },
    look: () => ({ look, inside, decorating, chosen, hand: hand?.part ?? null, room, me: { ...me }, fine, turn, plan, planAt, shot, lv }) };
}
