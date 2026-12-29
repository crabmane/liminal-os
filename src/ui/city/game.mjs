// Lamp Round in the window: a dialog over the city. The rules are in src/core/city/game.mjs; this
// file only shows a game and takes moves. It reads nothing of the app, calls nothing and keeps
// nothing: a round is gone when the dialog closes. It is played with buttons, the arrow keys or
// W A S D, one move at a time, and every move is also said in words for a screen reader.
import { lampRound, lampStart, lampMove, lampWords, LAMP_DIRS, LAMP_ROUNDS } from '../../core/city/index.mjs';

const KEYS = Object.freeze({ arrowup: 'north', arrowdown: 'south', arrowleft: 'west', arrowright: 'east', w: 'north', s: 'south', a: 'west', d: 'east' });
// The buttons say "Step": the app has controls of its own called North, East, South and West, and a
// name has to mean one thing on a page (for a voice command, and for a search by name).
const WORD = Object.freeze({ north: 'Step north', south: 'Step south', west: 'Step west', east: 'Step east' });

// seed() gives the words the rounds are made from (the city's seed), so one city has the same twelve rounds every time.
export function lampGame(doc, { seed = () => 'liminal-city', closed = null } = {}) {
  const el = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const box = el('div', 'city-game'); box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Lamp Round, a game'); box.hidden = true;
  const title = el('h3', null, 'Lamp Round'), about = el('p', 'city-game-about', 'A game. Walk onto a lamp to light it; a lit lamp burns for a number of moves. Light them all at once. It reads and changes nothing in this app, and nothing is kept when you close it.');
  const grid = el('div', 'city-game-grid'); grid.setAttribute('role', 'img');
  const status = el('p', 'city-game-status'); status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
  const moves = el('div', 'city-card-row'), row = el('div', 'city-card-row');
  const again = el('button', null, 'Start this round again'), next = el('button', null, 'Another round'), close = el('button', null, 'Close');
  const move = Object.fromEntries(LAMP_DIRS.map((d) => { const b = el('button', null, WORD[d]); b.type = 'button'; b.addEventListener('click', () => step(d)); return [d, b]; }));
  for (const b of [again, next, close]) b.type = 'button';
  moves.append(move.north, move.west, move.south, move.east); row.append(again, next, close);
  box.append(title, about, grid, status, moves, row);
  let game = null, number = 0;
  function draw() {
    const { round, at, left } = game, cells = [];
    for (let y = 0; y < round.size; y++) {
      const line = el('div', 'city-game-row');
      for (let x = 0; x < round.size; x++) {
        const lamp = round.lamps.findIndex((l) => l[0] === x && l[1] === y), here = at[0] === x && at[1] === y, lit = lamp >= 0 && left[lamp] > 0;
        const cell = el('span', 'city-game-cell', here ? '@' : lamp < 0 ? '·' : lit ? String(Math.min(9, left[lamp])) : 'o');
        cell.dataset.kind = here ? 'you' : lamp < 0 ? 'street' : lit ? 'lit' : 'dark';
        if (here && lamp >= 0) cell.dataset.lamp = lit ? 'lit' : 'dark';
        line.append(cell);
      }
      cells.push(line);
    }
    grid.replaceChildren(...cells);
    const words = lampWords(game);
    grid.setAttribute('aria-label', words);
    status.textContent = words;
    title.textContent = `Lamp Round · round ${round.round + 1} of ${LAMP_ROUNDS} · ${game.moves} ${game.moves === 1 ? 'move' : 'moves'}`;
    for (const d of LAMP_DIRS) move[d].disabled = game.won;
    box.dataset.won = String(game.won); box.dataset.round = String(round.round); box.dataset.moves = String(game.moves);
  }
  function start(n) { number = ((n % LAMP_ROUNDS) + LAMP_ROUNDS) % LAMP_ROUNDS; game = lampStart(lampRound(seed(), number)); draw(); }
  function step(dir) { if (!game) return; game = lampMove(game, dir); draw(); if (game.won) next.focus?.(); }
  again.addEventListener('click', () => start(number));
  next.addEventListener('click', () => start(number + 1));
  close.addEventListener('click', () => api.close());
  // Keys pressed in the game stay in the game: the city under it does not walk.
  box.addEventListener('keydown', (e) => {
    e.stopPropagation();
    const dir = KEYS[String(e.key).toLowerCase()];
    if (e.key === 'Escape') { e.preventDefault(); api.close(); } else if (dir) { e.preventDefault(); step(dir); }
  });
  box.addEventListener('keyup', (e) => e.stopPropagation());
  const api = {
    element: box,
    get open() { return !box.hidden; },
    get state() { return game; },
    show() { if (!game) start(0); box.hidden = false; move.north.focus?.(); return true; },
    // Closing forgets the round: the next opening starts the first round again.
    close() { if (box.hidden) return; box.hidden = true; game = null; number = 0; closed?.(); },
    step,
  };
  return api;
}
