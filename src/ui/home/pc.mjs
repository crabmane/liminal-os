// NIGHTDESK: the simulated desktop of the PC in the owner's room. It has no shell, reads no file of
// the computer and reaches no network; everything it does goes through `host` (docs/home/YOUR_ROOM.md).
// This file is the shell only: start screen, wallpaper, icons, windows and taskbar. The programs are
// in apps/. Words from agents, notes and pictures are only ever set as text.
import { nameAll, heardAs } from '../names.mjs';
import { INKS, DOTS, ACCENTS, DEFAULT_DESK } from '../../core/home/room.mjs';
import { APPS } from './apps/index.mjs';

const CELL = [92, 88], PAD = 8, MIN_WIN = [260, 180], BOOT_MS = 1400;
const NOTE_ICON = [
  '................', '...0000000000...', '...0ffffffff0...', '...0f222222f0...', '...0ffffffff0...', '...0f222222f0...', '...0ffffffff0...', '...0f2222fff0...',
  '...0ffffffff0...', '...0f222222f0...', '...0ffffffff0...', '...0f222ff000...', '...0ffffff0e0...', '...0ffffff00....', '...00000000.....', '................',
].join('');

const LEAVE_ICON = [
  '................', '..000000000.....', '..0ccccccc0.....', '..0cbbbbbc0.....', '..0cbbbbbc0.....', '..0cbbbbbc0..0..', '..0cbbbbbc0..00.', '..0cbbbebc0000e0',
  '..0cbbbbbc0eeee0', '..0cbbbbbc0000e0', '..0cbbbbbc0..00.', '..0cbbbbbc0..0..', '..0cbbbbbc0.....', '..0ccccccc0.....', '.00000000000....', '................',
].join('');

// A square of dots as a canvas of the same size; CSS scales it up by whole steps.
export function dotCanvas(doc, side, dots, cls) {
  const c = doc.createElement('canvas');
  c.width = c.height = side; c.setAttribute('class', cls); c.setAttribute('aria-hidden', 'true');
  const ctx = c.getContext?.('2d');
  if (ctx) for (let i = 0; i < dots.length; i++) {
    const ink = INKS[DOTS.indexOf(dots[i])];
    if (ink) { ctx.fillStyle = ink; ctx.fillRect(i % side, Math.floor(i / side), 1, 1); }
  }
  return c;
}

// ---- wallpapers ------------------------------------------------------------------------------------
// Painted small and scaled up hard-edged. A seeded generator keeps a picture the same from frame to
// frame, so only what should move (a few windows, the rain, the static) moves.
const rng = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const bands = (g, W, y0, y1, colors) => {
  const h = (y1 - y0) / colors.length;
  colors.forEach((c, i) => {
    const top = Math.round(y0 + i * h);
    g.fillStyle = c; g.fillRect(0, top, W, Math.ceil(h) + 1);
    if (i) for (let x = 0; x < W; x += 2) { g.fillRect(x, top - 1, 1, 1); g.fillRect(x + 1, top - 2, 1, 1); }
  });
};
const disc = (g, cx, cy, r, color, gap) => {
  g.fillStyle = color;
  for (let y = -r; y <= r; y++) { if (gap?.(y)) continue; const w = Math.floor(Math.sqrt(r * r - y * y)); g.fillRect(cx - w, cy + y, w * 2 + 1, 1); }
};
const PAINT = {
  skyline(g, W, H, t) {
    const r = rng(7);
    bands(g, W, 0, H, ['#0b0a1c', '#100e29', '#171238', '#221746', '#341d52', '#4d2557']);
    for (let i = 0; i < W * H / 260; i++) { const x = Math.floor(r() * W), y = Math.floor(r() * H * 0.55); g.fillStyle = (i + t) % 41 ? '#8b86b8' : '#f6f0e2'; g.fillRect(x, y, 1, 1); }
    disc(g, Math.round(W * 0.8), Math.round(H * 0.18), Math.max(5, Math.round(H * 0.07)), '#f6e9c8');
    for (const [dx, dy, size] of [[-4, -2, 0.018], [3, 4, 0.012], [2, -5, 0.008]]) disc(g, Math.round(W * 0.8) + dx, Math.round(H * 0.18) + dy, Math.max(1, Math.round(H * size)), '#dcc595');
    for (const [base, tall, body, lit, share] of [[0.78, 0.34, '#261b48', '#9a78ad', 0.14], [1, 0.42, '#0a0816', '#f2c14e', 0.2]]) {
      for (let x = -3; x < W;) {
        const w = 8 + Math.floor(r() * 14), h = Math.floor(H * (0.1 + r() * tall)), top = Math.floor(H * base) - h;
        g.fillStyle = body; g.fillRect(x, top, w, H - top);
        if (r() < 0.3) g.fillRect(x + (w >> 1), top - 4, 1, 4);
        for (let wy = top + 2; wy < H - 2; wy += 4) for (let wx = x + 2; wx < x + w - 2; wx += 3) {
          const on = r() < share, blink = r() < 0.02 && (t >> 3) % 2;
          if (on !== !!blink) { g.fillStyle = lit; g.fillRect(wx, wy, 1, 2); }
        }
        x += w + 1;
      }
    }
  },
  dunes(g, W, H) {
    bands(g, W, 0, H * 0.7, ['#1c0e24', '#32132e', '#551b33', '#7d2a34', '#a84333', '#cf6b37']);
    disc(g, Math.round(W * 0.62), Math.round(H * 0.5), Math.round(H * 0.17), '#f7b554');
    const r = rng(3);
    for (let i = 0; i < W / 8; i++) { g.fillStyle = '#f9c5a0'; g.fillRect(Math.floor(r() * W), Math.floor(r() * H * 0.25), 1, 1); }
    for (const [base, amp, freq, shift, light, dark] of [[0.62, 0.06, 2.1, 1, '#8c3b33', '#732e30'], [0.72, 0.09, 1.3, 4, '#5c2230', '#4a1a2b'], [0.86, 0.08, 1.7, 2, '#2c1022', '#200b1a']]) {
      for (let x = 0; x < W; x++) {
        const a = (x / W) * Math.PI * 2 * freq + shift, y = Math.round(H * (base + amp * Math.sin(a) + amp * 0.3 * Math.sin(a * 2.7)));
        g.fillStyle = Math.cos(a) > 0 ? light : dark; g.fillRect(x, y, 1, H - y);
      }
    }
  },
  grid(g, W, H, t) {
    const hz = Math.round(H * 0.58);
    bands(g, W, 0, hz, ['#0a0820', '#140d31', '#241143', '#3d1650', '#661c58']);
    const r = rng(11);
    for (let i = 0; i < W * H / 500; i++) { g.fillStyle = '#a8c6f5'; g.fillRect(Math.floor(r() * W), Math.floor(r() * hz * 0.6), 1, 1); }
    const sr = Math.round(H * 0.22);
    disc(g, W >> 1, hz - 1, sr, '#f48b6a', (y) => y > 0 || (y > -sr * 0.6 && (y + 200) % 4 === 0));
    disc(g, W >> 1, hz - 1, Math.round(sr * 0.62), '#f2c14e', (y) => y > -sr * 0.2 || (y + 200) % 4 === 0);
    g.fillStyle = '#0c0819'; g.fillRect(0, hz, W, H - hz);
    g.fillStyle = '#7a3fa0'; g.fillRect(0, hz, W, 1);
    for (let i = -14; i <= 14; i++) for (let y = hz + 1; y < H; y++) g.fillRect(Math.round(W / 2 + i * (y - hz + 3) * W / 260), y, 1, 1);
    for (let i = 0; i < 9; i++) { const d = (i + (t % 6) / 6) / 9, y = hz + Math.round(d * d * (H - hz)); g.fillRect(0, y, W, 1); }
  },
  rain(g, W, H, t) {
    bands(g, W, 0, H, ['#0a1020', '#0e172c', '#121f38', '#16263f', '#1a2b42']);
    const r = rng(5);
    for (let i = 0; i < 46; i++) {
      const x = Math.floor(r() * W), y = Math.floor(H * (0.5 + r() * 0.45)), s = 2 + Math.floor(r() * 4), c = ['#5a4a2c', '#24505a', '#4c2a4e', '#2c3f6b'][i % 4];
      g.fillStyle = c; g.fillRect(x, y + 1, s + 2, s); g.fillRect(x + 1, y, s, s + 2);
    }
    for (let i = 0; i < W * H / 190; i++) {
      const x = Math.floor(r() * W), v = 2 + Math.floor(r() * 3), y = (Math.floor(r() * H) + t * v) % H, len = 2 + v;
      g.fillStyle = v > 3 ? '#4f6d93' : '#2f4668'; g.fillRect(x, y, 1, len);
    }
    g.fillStyle = '#05070f';
    for (const x of [Math.round(W * 0.33), Math.round(W * 0.67)]) g.fillRect(x, 0, 2, H);
    g.fillRect(0, Math.round(H * 0.3), W, 2);
  },
  static(g, W, H, t) {
    g.fillStyle = '#121019'; g.fillRect(0, 0, W, H);
    const r = rng(100 + (t % 8)), shades = ['#221e2e', '#2f2a3e', '#433c58', '#0a0810'];
    for (let i = 0; i < W * H / 6; i++) { g.fillStyle = shades[i % 4]; g.fillRect(Math.floor(r() * W), Math.floor(r() * H), 1, 1); }
    g.fillStyle = '#ffffff0a';
    for (let k = 0; k < 3; k++) g.fillRect(0, (k * Math.round(H / 3) + t * 2) % H, W, 5);
  },
  plain(g, W, H) {
    g.fillStyle = '#17141f'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#1d1927';
    for (let y = 0; y < H; y += 4) for (let x = (y >> 2) % 2 * 2; x < W; x += 4) g.fillRect(x, y, 1, 1);
  },
};
const MOVES = new Set(['skyline', 'grid', 'rain', 'static']);

// Keys that are the whole app's wherever one is: the Finder, and F6 for the next part of the window.
export const appWide = (e) => e.key === 'F6' || ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && String(e.key).toLowerCase() === 'k');
export function createPc(host) {
  const { doc, root } = host;
  const view = doc.defaultView ?? globalThis.window;
  const places = new Map(), open = new Map(); // places outlive the windows: kept while the app runs
  let order = [], on = false, ui = null, selected = null, booting = null, pending = null, observer = null;
  const timers = new Set();

  const after = (ms, fn) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); t?.unref?.(); timers.add(t); return t; };
  const every = (ms, fn) => { const t = setInterval(fn, ms); t?.unref?.(); timers.add(t); return t; };
  const stop = (t) => { clearTimeout(t); clearInterval(t); timers.delete(t); };

  const el = (tag, text, attrs = {}) => {
    const n = doc.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== false && v !== undefined) n.setAttribute(k, v === true ? '' : String(v));
    if (text !== null && text !== undefined) n.textContent = String(text);
    return n;
  };
  const button = (label, press, attrs = {}) => { const b = el('button', label, { type: 'button', ...attrs }); if (press) b.addEventListener('click', press); return b; };
  const focus = (n) => { try { n?.focus?.({ preventScroll: true }); } catch {} };

  const state = () => host.state() ?? {};
  const desk = () => ({ ...DEFAULT_DESK, ...state().desk });
  const size = () => ({ w: ui?.desk.clientWidth || 1000, h: ui?.desk.clientHeight || 640 });
  // The page may be zoomed by CSS: pointer distances are then not layout distances.
  const zoom = () => { const r = ui?.desk.getBoundingClientRect?.(); return r && ui.desk.offsetWidth ? r.width / ui.desk.offsetWidth : 1; };
  const refused = (e) => String(e?.message ?? e);

  // A press that may turn into a drag, for icons, title bars and the resize corner.
  const draggable = (node, start, move, end) => {
    let from = null;
    node.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
      const data = start(e);
      if (data === null) return;
      // Held from the start: a quick drag leaves a small handle before its first move is heard.
      node.setPointerCapture?.(e.pointerId);
      from = { x: e.clientX, y: e.clientY, z: zoom(), data, moved: false };
    });
    node.addEventListener('pointermove', (e) => {
      if (!from) return;
      if (!(e.buttons & 1)) { from = null; return; }
      const dx = (e.clientX - from.x) / from.z, dy = (e.clientY - from.y) / from.z;
      if (!from.moved && Math.hypot(dx, dy) < 5) return;
      from.moved = true; move(from.data, dx, dy);
    });
    const done = () => { if (from?.moved) end?.(from.data); from = null; };
    node.addEventListener('pointerup', done);
    node.addEventListener('pointercancel', done);
  };

  // ---- the look ------------------------------------------------------------------------------------
  let tick = 0, anim = null, drawn = '';
  function paint() {
    if (!on || !ui) return;
    const d = desk(), { w, h } = size(), c = ui.paper;
    const W = Math.max(80, Math.ceil(w / 4)), H = Math.max(60, Math.ceil(h / 4));
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    const g = c.getContext?.('2d');
    const pic = d.picture ? (state().pictures ?? []).find((p) => p.id === d.picture) : null;
    if (g) (PAINT[pic ? 'plain' : d.paper] ?? PAINT.plain)(g, W, H, tick);
    const key = pic ? pic.id + pic.dots : '';
    if (key !== drawn) {
      drawn = key; ui.hung.replaceChildren();
      if (pic) ui.hung.append(dotCanvas(doc, pic.side, pic.dots, 'pc-picture'));
    }
    if (pic && ui.hung.firstChild?.style) {
      const k = Math.max(1, Math.floor(Math.min(w, h) * 0.75 / pic.side));
      ui.hung.firstChild.style.width = ui.hung.firstChild.style.height = pic.side * k + 'px';
    }
    const moves = !pic && MOVES.has(d.paper) && !host.still() && doc.documentElement?.dataset?.effects !== 'balanced'; // "Balanced" holds the scenery still
    if (moves && !anim) anim = every(170, () => { if (!doc.hidden) { tick++; paint(); } });
    else if (!moves && anim) { stop(anim); anim = null; }
  }
  function dress() {
    const d = desk(), accent = ACCENTS.find((a) => a.id === d.accent) ?? ACCENTS[0];
    root.style?.setProperty?.('--pc-accent', accent.hex);
    ui.screen.classList.toggle('pc-scanned', !!d.scan);
    ui.screen.setAttribute('aria-label', d.name + ', a simulated desktop');
    paint();
  }

  // ---- icons ---------------------------------------------------------------------------------------
  const entries = () => [
    ...APPS.map((a) => ({ id: a.id, name: a.name, app: a.id, art: [16, a.icon] })),
    ...(state().notes ?? []).map((n) => ({ id: 'note:' + n.id, name: n.title, app: 'notes', arg: n.id, art: [16, NOTE_ICON] })),
    ...(APPS.some((a) => a.id === 'pad') ? (state().pictures ?? []).map((p) => ({ id: 'picture:' + p.id, name: p.name, app: 'pad', arg: p.id, art: [p.side, p.dots] })) : []),
  ];
  let icons = new Map(), grid = { cols: 1, rows: 1 }, iconsKey = '';
  function layout() {
    const { w, h } = size(), saved = desk().icons ?? {}, list = entries();
    const cols = Math.max(1, Math.floor((w - PAD) / CELL[0]));
    const rows = Math.max(1, Math.floor((h - PAD) / CELL[1]), Math.ceil(list.length / cols));
    grid = { cols, rows };
    const taken = new Set(), at = new Map();
    for (const e of list) {
      const p = saved[e.id];
      if (p && p[0] < cols && p[1] < rows && !taken.has(p.join())) { at.set(e.id, p); taken.add(p.join()); }
    }
    let n = 0;
    for (const e of list) {
      if (at.has(e.id)) continue;
      // Down the first column, then the next, as desktops do.
      while (taken.has([Math.floor(n / rows), n % rows].join())) n++;
      const p = [Math.floor(n / rows), n % rows]; at.set(e.id, p); taken.add(p.join());
    }
    return { list, at };
  }
  const put = (node, [c, r]) => { if (node.style) { node.style.left = PAD + c * CELL[0] + 'px'; node.style.top = PAD + r * CELL[1] + 'px'; } };
  function select(id, andFocus) {
    selected = id;
    for (const [k, i] of icons) {
      i.node.setAttribute('tabindex', k === id ? '0' : '-1');
      i.node.setAttribute('aria-pressed', String(k === id));
    }
    if (andFocus) focus(icons.get(id)?.node);
  }
  function drawIcons() {
    const { list, at } = layout();
    const key = JSON.stringify([list.map((e) => [e.id, e.name, e.art[1]]), [...at]]);
    if (key === iconsKey) return;
    iconsKey = key;
    const had = [...icons].find(([, i]) => i.node === doc.activeElement)?.[0];
    icons = new Map(); ui.icons.replaceChildren();
    // Notes and pictures may share a name, with each other or with a program, which keeps its own.
    const names = nameAll(list.filter((e) => e.arg !== undefined), { label: (e) => e.name, mark: (e) => e.arg, reserved: list.filter((e) => e.arg === undefined).map((e) => e.name) });
    for (const e of list) {
      const node = button(null, () => select(e.id), { class: 'pc-icon', 'data-icon': e.id, title: e.name });
      if ((names.get(e.id) ?? e.name) !== e.name) heardAs(node, names.get(e.id));
      node.append(dotCanvas(doc, e.art[0], e.art[1], 'pc-art'), el('span', e.name, { class: 'pc-icon-name' }));
      node.addEventListener('dblclick', () => openApp(e.app, e.arg));
      draggable(node, () => { select(e.id); return { x: PAD + icons.get(e.id).at[0] * CELL[0], y: PAD + icons.get(e.id).at[1] * CELL[1], to: null }; },
        (d, dx, dy) => {
          d.to = [Math.max(0, Math.min(grid.cols - 1, Math.round((d.x + dx - PAD) / CELL[0]))), Math.max(0, Math.min(grid.rows - 1, Math.round((d.y + dy - PAD) / CELL[1])))];
          if (node.style) { node.style.left = d.x + dx + 'px'; node.style.top = d.y + dy + 'px'; }
        },
        (d) => moveIcon(e.id, d.to));
      put(node, at.get(e.id));
      icons.set(e.id, { node, at: at.get(e.id), entry: e });
      ui.icons.append(node);
    }
    select(icons.has(selected) ? selected : list[0]?.id);
    if (had) focus(icons.get(had)?.node);
  }
  // Every icon's place is saved with the moved one, so the others do not shuffle up behind it.
  async function moveIcon(id, to) {
    const me = icons.get(id);
    if (!me || !to) return;
    const there = [...icons.values()].find((i) => i !== me && i.at.join() === to.join());
    if (there) { there.at = me.at; put(there.node, there.at); }
    me.at = to; put(me.node, to);
    const all = Object.fromEntries([...icons].slice(0, 120).map(([k, i]) => [k, i.at]));
    try { const saved = await host.call('homeDesk', { icons: all }); wrapped.changed({ desk: saved }); }
    catch (e) { host.say(refused(e)); if (on) { iconsKey = ''; drawIcons(); } }
  }
  function iconKeys(e) {
    const id = e.target?.closest?.('.pc-icon')?.getAttribute('data-icon'), me = icons.get(id);
    if (!me) return false;
    if (e.key === 'Enter') { openApp(me.entry.app, me.entry.arg); return true; }
    const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!way) return false;
    let best = null, score = Infinity;
    for (const [k, i] of icons) {
      const dc = i.at[0] - me.at[0], dr = i.at[1] - me.at[1], ahead = dc * way[0] + dr * way[1];
      const s = ahead + Math.abs(dc * way[1] + dr * way[0]) * 3;
      if (ahead > 0 && s < score) { best = k; score = s; }
    }
    if (best) select(best, true);
    return true;
  }

  // ---- windows -------------------------------------------------------------------------------------
  const front = () => [...order].reverse().find((id) => !places.get(id).min) ?? null;
  const fit = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  function shown(id) {
    const p = places.get(id), { w, h } = size();
    if (p.max) return { x: 0, y: 0, w, h };
    const ww = fit(p.w, Math.min(MIN_WIN[0], w), w), hh = fit(p.h, Math.min(MIN_WIN[1], h), h);
    return { x: fit(p.x, 0, w - ww), y: fit(p.y, 0, h - hh), w: ww, h: hh };
  }
  function place(id) {
    const win = open.get(id), p = places.get(id), r = shown(id);
    win.node.hidden = p.min;
    if (win.node.style) Object.assign(win.node.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' });
    win.node.classList.toggle('pc-max', p.max);
    win.max.setAttribute('aria-pressed', String(p.max));
  }
  function stack() {
    const top = front();
    order.forEach((id, z) => {
      const win = open.get(id);
      if (win.node.style) win.node.style.zIndex = String(z + 1);
      win.node.classList.toggle('pc-front', id === top);
      win.task.setAttribute('aria-pressed', String(id === top));
      win.task.classList.toggle('pc-min', places.get(id).min);
      if (id === top) win.task.classList.remove('pc-alert');
    });
  }
  function raise(id) {
    order = [...order.filter((x) => x !== id), id];
    places.get(id).min = false;
    place(id); stack();
  }
  const firstIn = (win) => win.body.querySelector('[data-first]') ?? win.body.querySelector('textarea, input, select, button') ?? win.bar;
  function minimise(id) { places.get(id).min = true; place(id); stack(); focus(open.get(id).task); }
  function maximise(id) { const p = places.get(id); p.max = !p.max; raise(id); }
  // Moves or sizes from what is on the screen now, so a window that was squeezed does not jump.
  function reshape(id, from, dx, dy, sizing) {
    const p = places.get(id);
    if (p.max) return;
    if (sizing) Object.assign(p, { x: from.x, y: from.y, w: from.w + dx, h: from.h + dy });
    else Object.assign(p, { w: from.w, h: from.h, x: from.x + dx, y: from.y + dy });
    Object.assign(p, shown(id)); place(id);
  }
  function closeWindow(id, quiet) {
    const win = open.get(id);
    if (!win) return;
    try { win.program.close?.(); } catch (e) { host.say(refused(e)); }
    open.delete(id); order = order.filter((x) => x !== id);
    win.node.remove(); win.task.remove();
    if (quiet) return;
    stack(); focus(icons.get(id)?.node ?? ui.start);
  }
  function makeWindow(app, arg) {
    const id = app.id;
    if (!places.has(id)) {
      const n = places.size, { w, h } = size();
      places.set(id, { x: Math.max(0, Math.min(108 + n * 28, w - app.size[0])), y: Math.max(0, Math.min(20 + n * 26, h - app.size[1])), w: app.size[0], h: app.size[1], min: false, max: false });
    }
    const node = el('div', null, { class: 'pc-win', role: 'dialog', 'aria-modal': 'false', 'aria-label': app.name, 'data-app': id });
    const bar = el('div', null, { class: 'pc-title', tabindex: '0', 'aria-label': app.name + ' title bar. Arrow keys move the window.' });
    const name = el('span', app.name, { class: 'pc-title-text' });
    const min = button('_', () => minimise(id), { class: 'pc-wbtn', 'aria-label': 'Minimise ' + app.name });
    const max = button('□', () => maximise(id), { class: 'pc-wbtn', 'aria-label': 'Maximise ' + app.name });
    const shut = button('×', () => closeWindow(id), { class: 'pc-wbtn', 'aria-label': 'Close ' + app.name });
    bar.append(name, min, max, shut);
    const body = el('div', null, { class: 'pc-body' });
    const status = el('div', '', { class: 'pc-status', role: 'status' });
    const corner = button(null, null, { class: 'pc-corner', 'aria-label': 'Resize ' + app.name + ' with the arrow keys' });
    node.append(bar, body, status, corner);
    const task = button(app.name, () => {
      if (front() === id) minimise(id);
      else { raise(id); focus(firstIn(open.get(id))); }
    }, { class: 'pc-task', 'data-task': id });
    const entry = { node, task, bar, body, max, corner, program: {} };
    const lift = () => { if (open.has(id) && front() !== id) raise(id); };
    node.addEventListener('pointerdown', lift);
    node.addEventListener('focusin', lift);
    bar.addEventListener('dblclick', (e) => { if (!e.target.closest?.('button')) maximise(id); });
    draggable(bar, (e) => (e.target.closest?.('button') ? null : shown(id)), (from, dx, dy) => reshape(id, from, dx, dy, false));
    draggable(corner, () => shown(id), (from, dx, dy) => reshape(id, from, dx, dy, true));
    open.set(id, entry); order.push(id);
    ui.windows.append(node); ui.tasks.append(task);
    // A program belongs to the world it was opened in: what it asks for after the world changed is
    // refused here, so a late save never lands in another world's room.
    const now = () => host.data?.()?.worldId ?? null, born = now(), mine = Object.create(wrapped);
    mine.call = async (name, ...args) => { if (now() !== born) throw Error('You are in another world now, so nothing was saved or sent. What you made is kept until the app closes.'); return host.call(name, ...args); };
    const api = {
      doc, body, host: mine, el, button, world: String(born ?? host.data?.()?.worldLabel ?? ''),
      title: (text) => { name.textContent = text ? app.name + ' - ' + text : app.name; },
      // A refusal is also said aloud by the room, wherever the owner is looking.
      say: (text, bad) => { status.textContent = text ?? ''; status.classList.toggle('pc-bad', !!bad); if (bad && text) host.say(text); },
      alert: () => { if (open.get(id) === entry && front() !== id) task.classList.add('pc-alert'); },
      front: () => open.get(id) === entry && front() === id,
      close: () => { if (open.get(id) === entry) closeWindow(id); },
    };
    raise(id);
    try { entry.program = app.start(api, arg) ?? {}; } catch (e) { api.say(refused(e), true); }
  }
  function openApp(appId, arg) {
    if (!on) return;
    const app = APPS.find((a) => a.id === appId);
    if (!app) return;
    closeMenu();
    const had = open.get(appId);
    if (had) { raise(appId); had.program.show?.(arg); } else makeWindow(app, arg);
    const win = open.get(appId);
    if (win) focus(firstIn(win));
  }

  // ---- taskbar and start menu ----------------------------------------------------------------------
  function closeMenu(back) {
    if (!ui || ui.menu.hidden) return false;
    ui.menu.hidden = true; ui.start.setAttribute('aria-expanded', 'false');
    if (back) focus(ui.start);
    return true;
  }
  function toggleMenu() {
    if (closeMenu(true)) return;
    ui.menu.hidden = false; ui.start.setAttribute('aria-expanded', 'true');
    focus(ui.menu.querySelector('button'));
  }
  function menuKeys(e) {
    if (!ui.menu.contains(e.target) || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return false;
    const all = [...ui.menu.querySelectorAll('button')], at = all.indexOf(e.target);
    focus(all[(at + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length]);
    return true;
  }
  const clock = () => { if (ui) ui.clock.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); };
  let lampTimer = null;
  function lamp() {
    if (lampTimer || !on) return;
    lampTimer = after(800, () => { lampTimer = null; void readLamp(); });
  }
  async function readLamp() {
    let busy = false;
    try { busy = ((await host.call('harnessState'))?.agents ?? []).some((a) => a.state === 'working'); } catch {}
    if (!on) return;
    ui.lamp.classList.toggle('pc-lit', busy);
    ui.lamp.setAttribute('aria-label', busy ? 'An agent is working' : 'No agent is working');
    ui.lamp.setAttribute('title', busy ? 'An agent is working' : 'No agent is working');
  }

  function build() {
    const screen = el('div', null, { class: 'pc-screen', role: 'region' });
    const area = el('div', null, { class: 'pc-desk' });
    const paper = el('canvas', null, { class: 'pc-paper', 'aria-hidden': 'true' });
    const hung = el('div', null, { class: 'pc-hung', 'aria-hidden': 'true' });
    const iconLayer = el('div', null, { class: 'pc-icons', role: 'group', 'aria-label': 'Desktop icons' });
    const windows = el('div', null, { class: 'pc-windows' });
    area.append(paper, hung, iconLayer, windows);
    const menu = el('nav', null, { class: 'pc-menu', 'aria-label': 'Programs' });
    menu.hidden = true;
    for (const a of APPS) {
      const item = button(null, () => openApp(a.id), { class: 'pc-item', 'data-start': a.id });
      item.append(dotCanvas(doc, 16, a.icon, 'pc-art'), el('strong', a.name), el('span', a.about));
      menu.append(item);
    }
    const leave = button(null, standUp, { class: 'pc-item', 'data-start': 'leave' });
    leave.append(dotCanvas(doc, 16, LEAVE_ICON, 'pc-art'), el('strong', 'Stand up'), el('span', 'Leave the PC and go back to your room.'));
    menu.append(leave);
    const taskbar = el('div', null, { class: 'pc-taskbar' });
    const start = button('Start', toggleMenu, { class: 'pc-start', 'aria-expanded': 'false' });
    const tasks = el('div', null, { class: 'pc-tasks' });
    const light = el('span', null, { class: 'pc-lamp', role: 'img', 'aria-label': 'No agent is working' });
    const time = el('span', '', { class: 'pc-clock' });
    taskbar.append(start, tasks, light, time, button('Stand up', standUp, { class: 'pc-stand' }));
    screen.append(area, menu, taskbar);
    screen.addEventListener('pointerdown', (e) => { if (!menu.contains(e.target) && !start.contains(e.target)) closeMenu(); });
    return { screen, desk: area, paper, hung, icons: iconLayer, windows, menu, start, tasks, lamp: light, clock: time };
  }

  // ---- start screen --------------------------------------------------------------------------------
  function boot() {
    const layer = el('div', null, { class: 'pc-boot' });
    const lines = [desk().name, 'simulated desktop: no shell, no network', 'memory: 000 K'];
    const nodes = lines.map(() => el('p', ''));
    layer.append(...nodes, el('p', 'Press any key to skip.', { class: 'pc-skip' }));
    layer.addEventListener('pointerdown', (e) => { e.preventDefault?.(); endBoot(); });
    layer.setAttribute('tabindex', '-1');
    ui.screen.append(layer);
    const total = lines.join('').length, began = Date.now();
    const typing = every(40, () => {
      const part = Math.min(1, (Date.now() - began) / (BOOT_MS * 0.75));
      let left = Math.floor(total * part);
      lines.forEach((l, i) => { const text = i === 2 ? 'memory: ' + String(Math.floor(640 * part)).padStart(3, '0') + ' K' : l; nodes[i].textContent = text.slice(0, Math.max(0, left)); left -= l.length; });
    });
    booting = { layer, typing, end: after(BOOT_MS, endBoot) };
    focus(layer);
  }
  function endBoot() {
    if (!booting) return;
    stop(booting.typing); stop(booting.end); booting.layer.remove(); booting = null;
    const next = pending; pending = null;
    if (next?.[0]) openApp(...next);
    else focus(icons.get(selected)?.node);
  }

  // ---- keys ----------------------------------------------------------------------------------------
  function handle(e) {
    if (!on) return false;
    if (booting) { if (e.key !== 'Tab') endBoot(); return true; }
    const top = front(), win = top && open.get(top);
    if (win && win.node.contains(e.target) && win.program.key?.(e)) return true;
    if (e.key === 'Escape') {
      if (!closeMenu(true)) { if (top) closeWindow(top); else standUp(); }
      return true;
    }
    if (menuKeys(e)) return true;
    const inside = [...open].find(([, w]) => e.target === w.bar || e.target === w.corner);
    const way = { ArrowLeft: [-16, 0], ArrowRight: [16, 0], ArrowUp: [0, -16], ArrowDown: [0, 16] }[e.key];
    if (inside && way) { reshape(inside[0], shown(inside[0]), ...way, e.target === inside[1].corner); return true; }
    return iconKeys(e);
  }
  // Keys pressed at the PC never walk the owner about the room behind it.
  root.addEventListener('keydown', (e) => {
    if (!on || appWide(e)) return;
    e.stopPropagation();
    if (handle(e)) e.preventDefault();
  });

  const resized = () => {
    if (!on) return;
    for (const id of open.keys()) place(id);
    drawIcons(); paint();
  };

  function show(app, arg) {
    if (on) { if (booting) pending = [app, arg]; else if (app) openApp(app, arg); return; }
    on = true; root.hidden = false;
    ui = build(); iconsKey = ''; drawn = '';
    root.replaceChildren(ui.screen);
    dress(); drawIcons(); clock(); every(5000, clock);
    void readLamp();
    if (view?.ResizeObserver) { observer = new view.ResizeObserver(resized); observer.observe(ui.desk); }
    else view?.addEventListener?.('resize', resized);
    if (host.still()) { if (app) openApp(app, arg); else focus(icons.get(selected)?.node); }
    else { pending = [app, arg]; boot(); }
  }
  function hide() {
    if (!on) return;
    for (const id of [...open.keys()]) closeWindow(id, true);
    on = false; booting = null; pending = null; anim = null; lampTimer = null;
    for (const t of [...timers]) stop(t);
    observer?.disconnect(); observer = null;
    view?.removeEventListener?.('resize', resized);
    root.hidden = true; root.replaceChildren(); ui = null; icons = new Map(); order = [];
  }
  function standUp() { hide(); host.closed(); }
  function refresh() {
    if (!on) return;
    dress(); drawIcons();
    for (const win of open.values()) win.program.refresh?.();
    lamp();
  }
  function heard(message) {
    if (!on) return;
    for (const win of open.values()) win.program.heard?.(message);
    lamp();
  }

  // The programs get the host with two doors watched: a save redraws the desktop at once, and leaving
  // for a panel of the app switches the PC off first.
  const wrapped = Object.create(host);
  Object.assign(wrapped, {
    changed: (part) => { host.changed(part); queueMicrotask(refresh); },
    open: (panel) => { hide(); host.open(panel); },
  });

  root.hidden = true;
  return { show, hide, active: () => on, refresh, heard, key: handle };
}
