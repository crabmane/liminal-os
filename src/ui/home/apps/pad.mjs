// Pixel Pad: the drawing program of NIGHTDESK. A picture is the room's own kind (room.mjs): a square of
// dots, one character each, so what is drawn here is what hangs on the wall.
import { INKS, DOTS, LIMITS } from '../../../core/home/room.mjs';

// ---- drawing, as plain functions of the dots ------------------------------------------------------
export const blank = (side) => '.'.repeat(side * side);
function points([x0, y0], [x1, y1]) {
  const out = [], dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  for (let x = x0, y = y0, err = dx + dy; ;) {
    out.push([x, y]);
    if (x === x1 && y === y1) return out;
    const e = 2 * err;
    if (e >= dy) { err += dy; x += sx; }
    if (e <= dx) { err += dx; y += sy; }
  }
}
function boxPoints([x0, y0], [x1, y1], solid) {
  const out = [], [a, b] = [Math.min(x0, x1), Math.max(x0, x1)], [c, d] = [Math.min(y0, y1), Math.max(y0, y1)];
  for (let y = c; y <= d; y++) for (let x = a; x <= b; x++) if (solid || x === a || x === b || y === c || y === d) out.push([x, y]);
  return out;
}
function flood(cells, side, x, y, ink) {
  const was = cells[y * side + x], todo = [[x, y]];
  if (was === ink) return;
  while (todo.length) {
    const [a, b] = todo.pop();
    if (a < 0 || b < 0 || a >= side || b >= side || cells[b * side + a] !== was) continue;
    cells[b * side + a] = ink;
    todo.push([a + 1, b], [a - 1, b], [a, b + 1], [a, b - 1]);
  }
}
// One stroke of a tool from one dot to another. The mirror does the same on the other half.
export function paint(dots, side, tool, from, to, ink, mirror = false) {
  const cells = [...dots], mark = tool === 'eraser' ? '.' : ink;
  if (tool === 'fill') {
    flood(cells, side, to[0], to[1], mark);
    if (mirror) flood(cells, side, side - 1 - to[0], to[1], mark);
  } else {
    const hit = tool === 'box' || tool === 'solid' ? boxPoints(from, to, tool === 'solid') : points(from, to);
    for (const [x, y] of hit) {
      cells[y * side + x] = mark;
      if (mirror) cells[y * side + side - 1 - x] = mark;
    }
  }
  return cells.join('');
}
// A new size keeps the drawing in the middle. A smaller one cuts the edges.
export function resize(dots, side, next) {
  const shift = (next - side) / 2;
  return Array.from({ length: next * next }, (_, i) => {
    const x = (i % next) - shift, y = Math.floor(i / next) - shift;
    return x >= 0 && y >= 0 && x < side && y < side ? dots[y * side + x] : '.';
  }).join('');
}
// Undo and redo over whole values.
export function steps(start, cap = 100) {
  let past = [], now = start, ahead = [];
  return {
    get now() { return now; },
    push(v) { past.push(now); if (past.length > cap) past.shift(); now = v; ahead = []; },
    undo() { if (past.length) { ahead.push(now); now = past.pop(); } return now; },
    redo() { if (ahead.length) { past.push(now); now = ahead.pop(); } return now; },
    canUndo: () => past.length > 0,
    canRedo: () => ahead.length > 0,
  };
}

// ---- pictures to begin from -----------------------------------------------------------------------
const starter = (name, ...rows) => Object.freeze({ name, side: 16, dots: rows.join('') });
export const STARTERS = Object.freeze([
  starter('Moon over a hill',
    'oooooooooooooooo', 'oooooooooffooooo', 'oo5ooooffooooooo', 'oooooooffoooooo5', 'ooooooofffoooooo', 'oooooooffffooffo', 'ooooooooffffffoo', 'ooooooooooffoooo',
    'o5oooooooooooooo', 'ooooohhhhooooooo', 'ooohhhhhhhhooooo', 'ohhhhhhhhhhhhooo', 'hhhhhhhhhhhhhhhh', 'gggghhhhhhhhhhhh', 'gggggggghhhhhhgg', 'gggggggggggggggg'),
  starter('Cat',
    '................', '..2..........2..', '..22........22..', '..2922....2292..', '..222222222222..', '.22222222222222.', '.22ee222222ee22.', '.22e0222222e022.',
    '.22222222222222.', '.22222299222222.', '555222255222255.', '.22222222222222.', '..222222222222..', '...2222222222...', '.....222222.....', '................'),
  starter('Mug',
    '................', '.....4....4.....', '......4....4....', '.....4....4.....', '................', '..777777777.....', '..788888887777..', '..788888887..7..',
    '..788ee88877.7..', '..78eeee8877.7..', '..788ee888877...', '..788888887.....', '..788888887.....', '...7777777......', '.cccccccccccc...', '................'),
  starter('Ringed planet',
    'o.ooooo5oooooooo', 'oooooooooooooooo', 'ooooooddddoooooo', 'oooooddddddooooo', 'ooooddccddddoooo', 'ooooddddddddooff', 'oooocccccccccffo', 'oooodddddddffdoo',
    'oooodddddffddooo', 'ooocccffffccoooo', 'oofffffddddooooo', 'offooddddddooooo', 'ooooooddddoooooo', 'oooooooooooooooo', 'ooo5oooooooooooo', 'oooooooooooo5ooo'),
  starter('Pot plant',
    '................', '.......ii.......', '...ii..ij..ii...', '..ijji.ij.ijji..', '..hiji.ij.ijih..', '...hijjijijjh...', '....hijjjjjh....', '.ii...hjjh...ii.',
    '.ijji..hh..ijji.', '..hijjihhijjih..', '.......hh.......', '...cccccccccc...', '...bccccccccb...', '....bccccccb....', '....bccccccb....', '.....bbbbbb.....'),
  starter('Neon heart',
    '0000000000000000', '0000000000000000', '0007770000777000', '007vvv7007vvv700', '07v000v77v000v70', '07v0000vv0000v70', '07v0000000000v70', '07v0000000000v70',
    '007v00000000v700', '0007v000000v7000', '00007v0000v70000', '000007v00v700000', '0000007vv7000000', '0000000770000000', '0000000000000000', '0000000000000000'),
]);

const ICON = [
  '................', '............77..', '...........7887.', '..........44887.', '.........eee47..', '........eeede...', '.......eeede....', '......eeede.....',
  '.....eeede......', '....aeede.......', '....aaae........', '...0aa..........', '...00...........', '................', '.qq.vv.ee.jj.mm.', '.qq.vv.ee.jj.mm.'].join('');

// The drawing lasts as long as the app runs, one for each world, so closing the window loses nothing.
const kept = new Map();
const TOOLS = [['pen', 'Pen'], ['line', 'Line'], ['box', 'Box'], ['solid', 'Full box'], ['fill', 'Fill'], ['eraser', 'Eraser'], ['pick', 'Pick']];

function fresh(picture) {
  const side = picture?.side ?? 16, dots = picture?.dots ?? blank(side);
  // A sheet is one drawing: which saved picture it is, its name, and what was saved of it.
  const sheet = { id: picture?.id ?? null, name: picture?.name ?? '', saved: picture?.id ? { side, dots, name: picture.name } : null };
  return { sheet, side, dots };
}

function start(win, arg) {
  const { host, el, button } = win;
  const { world } = win;
  const pictures = () => host.state()?.pictures ?? [];
  let state = kept.get(world);
  if (!state) kept.set(world, state = { history: steps(fresh()), tool: 'pen', ink: '5', mirror: false, grid: true, cursor: null });
  const now = () => state.history.now;
  let preview = null, anchor = null, stroke = null, busy = false, armed = null, watch = null;

  const root = el('div', null, { class: 'pc-pad' });
  const canvas = el('canvas', null, { class: 'pad-canvas', tabindex: '0', role: 'application' });
  const toolbar = el('div', null, { class: 'pad-tools', role: 'group', 'aria-label': 'Tools' });
  const toolButtons = TOOLS.map(([id, label]) => toolbar.appendChild(button(label, () => { state.tool = id === 'pick' && state.tool !== 'pick' ? (state.before = state.tool, id) : id; anchor = preview = null; draw(); }, { 'data-tool': id, ...(id === 'pick' ? { 'aria-label': 'Pick a colour' } : {}) })));
  const mirrorButton = toolbar.appendChild(button('Mirror', () => { state.mirror = !state.mirror; draw(); }, { class: 'pad-switch' }));
  const gridButton = toolbar.appendChild(button('Grid', () => { state.grid = !state.grid; draw(); }, { class: 'pad-switch' }));
  const undoButton = toolbar.appendChild(button('Undo', () => travel('undo')));
  const redoButton = toolbar.appendChild(button('Redo', () => travel('redo')));
  toolbar.appendChild(button('Clear', () => commit(blank(now().side))));

  const inks = el('div', null, { class: 'pad-inks', role: 'group', 'aria-label': 'Colours' });
  const swatches = [...DOTS, '.'].map((ink, n) => {
    const b = button('', () => { state.ink = ink; if (state.tool === 'pick' || state.tool === 'eraser') state.tool = 'pen'; draw(); },
      { 'data-ink': ink, 'aria-label': ink === '.' ? 'No colour' : `Colour ${n + 1}`, title: ink === '.' ? 'No colour' : INKS[n] });
    if (ink !== '.') b.style.background = INKS[n];
    return inks.appendChild(b);
  });

  const stage = el('div', null, { class: 'pad-stage' });
  stage.appendChild(canvas);

  const side = el('div', null, { class: 'pad-side' });
  const nameField = el('label', 'Name', { class: 'pad-name' });
  const name = nameField.appendChild(el('input', null, { type: 'text', maxlength: LIMITS.pictureName, 'aria-label': 'Picture name', placeholder: 'My picture' }));
  name.addEventListener('input', () => { now().sheet.name = name.value; status(); });
  const sizes = el('div', null, { class: 'pad-sizes', role: 'group', 'aria-label': 'Size' });
  const sizeButtons = LIMITS.sides.map((n) => sizes.appendChild(button(String(n), () => {
    const s = now();
    if (s.side === n) return;
    state.cursor = null;
    commit(resize(s.dots, s.side, n), n);
  }, { 'aria-label': `${n} dots` })));
  const note = el('p', '', { class: 'pad-note' });
  const acts = el('div', null, { class: 'pad-acts' });
  const act = (label, go, cls) => acts.appendChild(button(label, go, cls ? { class: cls } : {}));
  const saveButton = act('Save', () => run(() => save()), 'primary');
  const copyButton = act('Save a copy', () => run(() => save(true)));
  const hangButton = act('Hang it in my room', () => run(async () => { host.hang(await ensure()); }));
  const paperButton = act('Use as wallpaper', () => run(async () => {
    const desk = await host.call('homeDesk', { picture: await ensure() });
    host.changed({ desk });
    win.say('Your picture is the wallpaper now.');
  }));
  const removeButton = act('Remove', () => remove(), 'pad-remove');
  const thumb = (picture, label, go) => {
    const b = button('', go, { 'aria-label': label, title: picture.name, class: 'pad-thumb' });
    const c = b.appendChild(el('canvas', null, { width: picture.side, height: picture.side, 'aria-hidden': 'true' }));
    const g = c.getContext?.('2d');
    if (g) [...picture.dots].forEach((d, i) => { if (d === '.') return; g.fillStyle = INKS[DOTS.indexOf(d)]; g.fillRect(i % picture.side, Math.floor(i / picture.side), 1, 1); });
    return b;
  };
  const starters = el('div', null, { class: 'pad-shelf', role: 'group', 'aria-label': 'Start from' });
  for (const s of STARTERS) starters.appendChild(thumb(s, `Start from ${s.name}`, () => load({ ...fresh(), dots: s.dots, side: s.side, sheet: { id: null, name: s.name, saved: null } })));
  const shelf = el('div', null, { class: 'pad-shelf', role: 'group', 'aria-label': 'Your pictures' });
  side.append(nameField, sizes, note, acts, el('h3', 'Start from'), starters, el('h3', 'Your pictures'), shelf);

  const main = el('div', null, { class: 'pad-main' });
  main.append(inks, stage, side);
  root.append(toolbar, main);
  win.body.appendChild(root);

  // ---- what is on the screen ----------------------------------------------------------------------
  function draw() {
    const s = now(), dots = preview ?? s.dots;
    canvas.setAttribute('aria-label', `Drawing, ${s.side} by ${s.side} dots. Arrow keys move, Space or Enter draws.`);
    for (const b of toolButtons) b.setAttribute('aria-pressed', String(b.getAttribute('data-tool') === state.tool));
    for (const b of swatches) b.setAttribute('aria-pressed', String(b.getAttribute('data-ink') === state.ink));
    mirrorButton.setAttribute('aria-pressed', String(state.mirror));
    gridButton.setAttribute('aria-pressed', String(state.grid));
    sizeButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(LIMITS.sides[i] === s.side)));
    undoButton.toggleAttribute('disabled', !state.history.canUndo());
    redoButton.toggleAttribute('disabled', !state.history.canRedo());
    status();
    const g = canvas.getContext?.('2d');
    if (!g) return;
    const px = Math.round((canvas.clientWidth || 480) * (win.doc.defaultView?.devicePixelRatio || 1));
    if (canvas.width !== px) canvas.width = canvas.height = px;
    const edge = (i) => Math.round((i * px) / s.side);
    const cell = (x, y, w = 1, h = 1) => [edge(x), edge(y), edge(x + w) - edge(x), edge(y + h) - edge(y)];
    for (let y = 0; y < s.side; y++) for (let x = 0; x < s.side; x++) {
      const d = dots[y * s.side + x];
      g.fillStyle = d === '.' ? ((x + y) % 2 ? '#1a1724' : '#221e2e') : INKS[DOTS.indexOf(d)];
      g.fillRect(...cell(x, y));
    }
    if (state.grid) {
      g.fillStyle = 'rgba(243,234,214,.16)';
      for (let i = 1; i < s.side; i++) { g.fillRect(edge(i), 0, 1, px); g.fillRect(0, edge(i), px, 1); }
    }
    if (state.mirror) { g.fillStyle = '#e08ae6'; g.fillRect(edge(s.side / 2) - 1, 0, 2, px); }
    if (state.cursor && win.doc.activeElement === canvas) {
      const [x, y, w, h] = cell(...state.cursor), t = Math.max(2, Math.round(w / 8));
      g.lineWidth = t; g.strokeStyle = '#000'; g.strokeRect(x + t * 1.5, y + t * 1.5, w - t * 3, h - t * 3);
      g.strokeStyle = '#fff'; g.strokeRect(x + t / 2, y + t / 2, w - t, h - t);
    }
  }
  const unsaved = ({ sheet, side: n, dots } = now()) => (sheet.saved ? sheet.saved.dots !== dots || sheet.saved.side !== n || sheet.saved.name !== titled(sheet) : dots !== blank(n));
  const titled = (sheet) => sheet.name.replace(/\s+/g, ' ').trim() || 'My picture';
  function status() {
    const { sheet } = now();
    note.textContent = unsaved() ? 'Not saved yet' : sheet.id ? 'Saved' : 'Draw something.';
    note.setAttribute('data-unsaved', String(unsaved()));
    removeButton.toggleAttribute('disabled', !sheet.id);
    if (armed && armed.id !== sheet.id) disarm();
    for (const b of [saveButton, copyButton, hangButton, paperButton]) b.toggleAttribute('disabled', busy);
    win.title(sheet.name.trim());
  }
  // The name box and the shelf, which change only when a drawing or the album does.
  function sync() {
    const { sheet } = now();
    if (name.value !== sheet.name) name.value = sheet.name;
    const held = shelf.contains(win.doc.activeElement) ? win.doc.activeElement.getAttribute('data-picture') : null;
    shelf.textContent = '';
    for (const p of pictures()) { const b = shelf.appendChild(thumb(p, `Open ${p.name}`, () => open(p.id))); b.setAttribute('data-picture', p.id); if (p.id === held) b.focus?.({ preventScroll: true }); }
    if (held && !shelf.contains(win.doc.activeElement)) canvas.focus?.({ preventScroll: true });
    if (!shelf.firstChild) shelf.appendChild(el('p', 'Nothing saved yet.'));
    draw();
  }

  // ---- changing the drawing -----------------------------------------------------------------------
  function commit(dots, n = now().side) {
    const s = now();
    preview = anchor = null;
    if (dots !== s.dots || n !== s.side) state.history.push({ sheet: s.sheet, side: n, dots });
    draw();
  }
  function travel(way) { preview = anchor = null; state.cursor = null; state.history[way](); sync(); }
  // Opening another drawing is a step like any other, so Undo brings this one back.
  function load(next) {
    const lost = unsaved();
    preview = anchor = null; state.cursor = null;
    state.history.push(next);
    sync();
    if (lost) win.say('Undo brings your last drawing back.');
  }
  function open(id) {
    if (now().sheet.id === id) return;
    const p = pictures().find((x) => x.id === id);
    if (p) load(fresh(p)); else win.say('That picture is not here any more.', true);
  }
  // A finished stroke with the current tool. The picker only reads.
  function use(from, to) {
    const s = now();
    if (state.tool === 'pick') {
      state.ink = s.dots[to[1] * s.side + to[0]];
      state.tool = state.before ?? 'pen';
      return draw();
    }
    commit(paint(s.dots, s.side, state.tool, from, to, state.ink, state.mirror));
  }
  const shaped = () => ['line', 'box', 'solid'].includes(state.tool);
  const show = (from, to) => { const s = now(); preview = paint(s.dots, s.side, state.tool, from, to, state.ink, state.mirror); draw(); };

  const dotAt = (e) => {
    const r = canvas.getBoundingClientRect?.(), n = now().side;
    if (!r?.width) return null;
    const at = (v) => Math.max(0, Math.min(n - 1, Math.floor(v * n)));
    return [at((e.clientX - r.left) / r.width), at((e.clientY - r.top) / r.height)];
  };
  canvas.addEventListener('pointerdown', (e) => {
    const p = e.button ? null : dotAt(e);
    if (!p) return;
    e.preventDefault?.();
    try { canvas.setPointerCapture(e.pointerId); } catch { /* a pointer that has already gone */ }
    canvas.focus?.({ preventScroll: true });
    state.cursor = null; anchor = null;
    stroke = { from: p, last: p, dots: now().dots };
    if (shaped()) show(p, p);
    else if (state.tool === 'pen' || state.tool === 'eraser') { preview = paint(stroke.dots, now().side, state.tool, p, p, state.ink, state.mirror); draw(); }
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = stroke && dotAt(e);
    if (!p || (p[0] === stroke.last[0] && p[1] === stroke.last[1])) return;
    if (shaped()) show(stroke.from, p);
    else if (state.tool === 'pen' || state.tool === 'eraser') { preview = paint(preview, now().side, state.tool, stroke.last, p, state.ink, state.mirror); draw(); }
    stroke.last = p;
  });
  // A whole stroke is one step to undo.
  const finish = () => {
    if (!stroke) return;
    const s = stroke; stroke = null;
    if (state.tool === 'pen' || state.tool === 'eraser') commit(preview); else use(s.from, s.last);
  };
  canvas.addEventListener('pointerup', finish);
  canvas.addEventListener('pointercancel', finish);
  canvas.addEventListener('keydown', (e) => {
    const n = now().side, move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    const c = state.cursor ?? [n / 2, n / 2];
    if (move) {
      state.cursor = [Math.max(0, Math.min(n - 1, c[0] + move[0])), Math.max(0, Math.min(n - 1, c[1] + move[1]))];
      if (anchor) show(anchor, state.cursor); else draw();
    } else if (e.key === ' ' || e.key === 'Enter') {
      state.cursor = c;
      // A line or a box takes two presses: one for each end.
      if (!shaped()) use(c, c);
      else if (!anchor) { anchor = c; show(c, c); win.say('Move to the other end and press again.'); }
      else use(anchor, c);
    } else if (e.key === 'Escape' && anchor) { anchor = preview = null; draw(); }
    else return;
    e.preventDefault(); e.stopPropagation();
  });
  canvas.addEventListener('focus', () => draw());
  canvas.addEventListener('blur', () => draw());
  root.addEventListener('keydown', (e) => {
    const key = String(e.key).toLowerCase();
    if (!(e.ctrlKey || e.metaKey) || e.target === name || (key !== 'z' && key !== 'y')) return;
    e.preventDefault(); e.stopPropagation();
    travel(key === 'y' || e.shiftKey ? 'redo' : 'undo');
  });

  // ---- saving -------------------------------------------------------------------------------------
  // One saving action at a time. A refusal is said and the drawing stays as it is.
  async function run(job) {
    if (busy) return;
    busy = true; status();
    try { await job(); } catch (e) { win.say(e.message, true); }
    busy = false; status();
  }
  async function save(copy = false) {
    const { sheet, side: n, dots } = now();
    const title = copy ? `${titled(sheet).slice(0, LIMITS.pictureName - 5)} copy` : titled(sheet);
    const out = await host.call('homePictureSave', { ...(sheet.id && !copy ? { id: sheet.id } : {}), name: title, side: n, dots });
    Object.assign(sheet, { id: out.id, name: title, saved: { side: n, dots, name: title } });
    host.changed({ pictures: out.pictures });
    sync();
    win.say(copy ? 'Saved as a copy.' : 'Saved.');
    return out.id;
  }
  const ensure = async () => { const { sheet } = now(); return sheet.id && !unsaved() ? sheet.id : save(); };
  function disarm() {
    clearTimeout(armed?.timer);
    armed = null;
    removeButton.textContent = 'Remove';
  }
  function remove() {
    const { sheet } = now();
    if (!sheet.id || busy) return;
    if (!armed) {
      armed = { id: sheet.id, timer: setTimeout(disarm, 4000) };
      armed.timer?.unref?.();
      removeButton.textContent = 'Press again to remove';
      return;
    }
    disarm();
    run(async () => {
      const all = await host.call('homePictureRemove', sheet.id);
      // The drawing stays on the pad, as one that was never saved.
      Object.assign(sheet, { id: null, saved: null });
      host.changed({ pictures: all.pictures, desk: all.desk, room: all.room });
      sync();
      win.say('Removed from your album. It is still on the pad.');
    });
  }
  function refresh() {
    const { sheet } = now();
    if (sheet.id && !pictures().some((p) => p.id === sheet.id)) Object.assign(sheet, { id: null, saved: null });
    sync();
  }

  refresh();
  if (arg) open(arg);
  // The canvas is drawn at the size it has on the screen, so the grid stays even.
  const Watch = win.doc.defaultView?.ResizeObserver;
  if (Watch) { watch = new Watch(() => draw()); watch.observe(canvas); }
  return {
    show(id) { if (id) open(id); },
    refresh,
    close() { disarm(); watch?.disconnect(); stroke = null; },
  };
}

export const app = Object.freeze({ id: 'pad', name: 'Pixel Pad', about: 'Draw small pictures and hang them on your wall.', size: [700, 500], icon: ICON, start });
