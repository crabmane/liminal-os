// Night Floor: a light-switch puzzle on five floors of five windows. Pressing a window switches it and
// the windows beside it; the shift is over when all are dark.
const N = 5, CELLS = N * N;
export const SIZES = Object.freeze({ short: Object.freeze({ name: 'Short shift', min: 3, max: 4 }), normal: Object.freeze({ name: 'Normal shift', min: 6, max: 8 }), long: Object.freeze({ name: 'Long shift', min: 10, max: 13 }) });

const reach = (i) => {
  const x = i % N, y = Math.floor(i / N);
  return [i, x > 0 && i - 1, x < N - 1 && i + 1, y > 0 && i - N, y < N - 1 && i + N].filter((n) => n !== false);
};
export function press(board, i) {
  const out = [...board];
  for (const n of reach(i)) out[n] = !out[n];
  return out;
}
// The fewest presses that darken every window, or null when none can. Once the top row's presses are
// chosen, each later row is forced (press under every lit window), so trying all 32 top rows tries
// every answer there is. Order never matters and no window needs a second press.
export function solve(board) {
  let best = null;
  for (let top = 0; top < 1 << N; top++) {
    let now = board;
    const way = [];
    for (let i = 0; i < CELLS; i++) if (i < N ? (top >> i) & 1 : now[i - N]) { way.push(i); now = press(now, i); }
    if (!now.some(Boolean) && (!best || way.length < best.length)) best = way;
  }
  return best;
}
// Made by pressing from dark, so it can always be put out. Tries again until the shortest way back
// fits the length asked for.
export function make(length, rand = Math.random) {
  const { min, max } = SIZES[length];
  for (;;) {
    const want = min + Math.floor(rand() * (max - min + 1)), free = Array.from({ length: CELLS }, (_, i) => i);
    let board = Array(CELLS).fill(false);
    for (let k = 0; k < want; k++) board = press(board, free.splice(Math.floor(rand() * free.length), 1)[0]);
    const fewest = solve(board).length;
    if (fewest >= min && fewest <= max) return board;
  }
}

const ICON = [
  '0000000000000000', '0111111111111110', '01ee1111111ee110', '01ee1111111ee110', '0111111111111110', '01111ee111111110', '01111ee111111110', '0111111111111110',
  '01ee111ee1111110', '01ee111ee1111110', '0111111111111110', '01111111111ee110', '01111111111ee110', '0111113333111110', '0111113333111110', '2222222222222222'].join('');
const moved = (n) => `${n} ${n === 1 ? 'move' : 'moves'}`;

function start(win) {
  const { el, button } = win;
  let length = 'normal', first, board, moves, fewest, at = 0;

  const root = el('div', null, { class: 'pc-floor' });
  const top = el('div', null, { class: 'floor-sizes', role: 'group', 'aria-label': 'Length of the shift' });
  const sizeButtons = Object.entries(SIZES).map(([id, s]) => top.appendChild(button(s.name, () => { length = id; fresh(); }, { 'data-size': id })));
  const tally = el('p', '', { class: 'floor-tally' });
  const stage = el('div', null, { class: 'floor-stage' });
  const grid = stage.appendChild(el('div', null, { class: 'floor-grid', role: 'group', 'aria-label': 'Office windows. Arrow keys move, Enter or Space presses.' }));
  const windows = Array.from({ length: CELLS }, (_, i) => grid.appendChild(button('', () => hit(i), { class: 'floor-window' })));
  const win_line = el('p', '', { class: 'floor-win' });
  const acts = el('div', null, { class: 'floor-acts' });
  acts.append(button('New floor', () => fresh(), { class: 'primary' }), button('Start this floor again', () => again()));
  root.append(el('p', 'A window switches itself and its neighbours. Put every light out.', { class: 'floor-how' }), top, tally, stage, win_line, acts);
  win.body.appendChild(root);

  const done = () => !board.some(Boolean);
  function draw() {
    windows.forEach((b, i) => {
      b.setAttribute('aria-label', `Window row ${Math.floor(i / N) + 1}, column ${(i % N) + 1}, ${board[i] ? 'lit' : 'dark'}`);
      b.setAttribute('data-lit', String(board[i]));
      b.setAttribute('tabindex', i === at ? '0' : '-1');
    });
    for (const b of sizeButtons) b.setAttribute('aria-pressed', String(b.getAttribute('data-size') === length));
    tally.textContent = `Moves: ${moves}  ·  Can be done in ${fewest}`;
    win_line.textContent = done() ? `Every window is dark. Shift over in ${moved(moves)}${moves === fewest ? ', the fewest there is' : ''}.` : '';
    grid.setAttribute('data-done', String(done()));
  }
  function hit(i) {
    at = i;
    if (!done()) {
      board = press(board, i);
      moves++;
      draw();
      if (done()) win.say(win_line.textContent);
    } else draw();
  }
  function again() { board = first; moves = 0; draw(); }
  function fresh() {
    first = make(length);
    fewest = solve(first).length;
    at = 0;
    again();
  }
  grid.addEventListener('keydown', (e) => {
    const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!move) return;
    e.preventDefault(); e.stopPropagation();
    const clamp = (v) => Math.max(0, Math.min(N - 1, v));
    at = clamp(Math.floor(at / N) + move[1]) * N + clamp((at % N) + move[0]);
    draw();
    windows[at].focus?.();
  });

  fresh();
  return {};
}

export const app = Object.freeze({ id: 'floor', name: 'Night Floor', about: 'A small puzzle: put out every light in the office.', size: [440, 520], icon: ICON, start });
