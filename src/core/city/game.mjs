// Lamp Round: the Arcade's one game. A lamplighter walks a small grid of street corners; a lamp is
// lit by walking onto it and burns for a number of moves; the round is won when every lamp is lit
// at once. It is a game and nothing else: it reads nothing of the app, saves nothing, calls nothing,
// and its rounds are gone when it is closed. Pure and turn by turn: no clock, nothing that moves by itself.
import { hashText, mix, rng } from './rng.mjs';

export const LAMP_ROUNDS = 12; // rounds made from one seed; after the last, the first comes again
const DIRS = Object.freeze({ north: [0, -1], south: [0, 1], west: [-1, 0], east: [1, 0] });
export const LAMP_DIRS = Object.freeze(Object.keys(DIRS));
const key = (x, y) => x + ',' + y;

// Round n (from 0) of a seed: { round, size, burn, start: [x, y], lamps: [[x, y], ...], way: [dir, ...] }.
// way is one way to win, kept so that every round is known to be winnable; it is not shown to a player.
export function lampRound(seed, round = 0) {
  const n = ((Math.floor(round) % LAMP_ROUNDS) + LAMP_ROUNDS) % LAMP_ROUNDS, size = 4 + Math.floor(n / 3), want = 3 + Math.floor(n / 2), r = rng(mix(hashText(String(seed) + ':lamp-round'), n));
  // A walk that never crosses itself; the lamps stand on it, the first at its start and the last at its end.
  let path = [];
  for (let tries = 0; tries < 60 && path.length < want * 2 - 1; tries++) {
    const at = [r() % size, r() % size], seen = new Set([key(...at)]), walk = [[...at]], steps = [];
    while (walk.length < want * 2 + 1) {
      const open = LAMP_DIRS.filter((d) => { const x = at[0] + DIRS[d][0], y = at[1] + DIRS[d][1]; return x >= 0 && y >= 0 && x < size && y < size && !seen.has(key(x, y)); });
      if (!open.length) break;
      const d = open[r() % open.length];
      at[0] += DIRS[d][0]; at[1] += DIRS[d][1]; seen.add(key(...at)); walk.push([...at]); steps.push(d);
    }
    if (walk.length > path.length) path = walk.map((p, i) => ({ at: p, by: steps[i - 1] ?? null }));
  }
  const last = path.length - 1, count = Math.min(want, path.length), picks = new Set([0, last]);
  for (let i = 1; picks.size < count; i++) picks.add(Math.round(i * last / (count - 1)));
  const lamps = [...picks].sort((a, b) => a - b).map((i) => path[i].at);
  // The lamplighter starts on a corner off the walk where there is one, a few moves from its start.
  const onPath = new Set(path.map((p) => key(...p.at))), free = [];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!onPath.has(key(x, y))) free.push([x, y]);
  const start = free.length ? free[r() % free.length] : path[0].at;
  const reach = [], head = path[0].at;
  for (let x = start[0]; x !== head[0]; x += Math.sign(head[0] - x)) reach.push(head[0] > x ? 'east' : 'west');
  for (let y = start[1]; y !== head[1]; y += Math.sign(head[1] - y)) reach.push(head[1] > y ? 'south' : 'north');
  // Walking the walk from its start lights every lamp once, the first of them `last` moves before the
  // last. So a lamp that burns two moves longer than that leaves a little room for a way of one's own.
  // The way to the walk's start may cross lamps and light them early, so the round can be won before
  // the walk ends: the way kept is cut at the move that wins.
  const made = { round: n, size, burn: last + 3, start: [...start], lamps, way: [] };
  let game = lampStart(made);
  for (const d of [...reach, ...path.slice(1).map((p) => p.by)]) { if (game.won) break; game = lampMove(game, d); made.way.push(d); }
  return made;
}
// A fresh game of a round: where the lamplighter stands, what each lamp has left (0 is dark), the moves made.
export const lampStart = (round) => ({ round, at: [...round.start], left: round.lamps.map(() => 0), moves: 0, won: false });
// One move. Walking off the grid, or moving after the round is won, changes nothing. Lamps burn down
// one with every move made; the lamp walked onto is lit afresh.
export function lampMove(game, dir) {
  const d = DIRS[dir], { round } = game;
  if (!d || game.won) return game;
  const x = game.at[0] + d[0], y = game.at[1] + d[1];
  if (x < 0 || y < 0 || x >= round.size || y >= round.size) return game;
  const left = game.left.map((n) => Math.max(0, n - 1)), here = round.lamps.findIndex((l) => l[0] === x && l[1] === y);
  if (here >= 0) left[here] = round.burn;
  return { round, at: [x, y], left, moves: game.moves + 1, won: left.every((n) => n > 0) };
}
// The game in words, for the line under the grid and for a screen reader: where the lamplighter
// is, how many lamps are lit, which is about to go out, and where the nearest dark one is.
export function lampWords(game) {
  const { round, at, left } = game, lit = left.filter((n) => n > 0).length, total = round.lamps.length;
  if (game.won) return `Round ${round.round + 1} is won in ${game.moves} moves: all ${total} lamps are lit at once.`;
  const where = `You are at column ${at[0] + 1}, row ${at[1] + 1} of ${round.size}.`;
  const dark = round.lamps.map((l, i) => ({ l, i })).filter(({ i }) => !left[i]).map(({ l }) => ({ dx: l[0] - at[0], dy: l[1] - at[1] })).sort((a, b) => Math.abs(a.dx) + Math.abs(a.dy) - Math.abs(b.dx) - Math.abs(b.dy))[0];
  const toward = dark ? ' The nearest dark lamp is ' + ([dark.dx ? `${Math.abs(dark.dx)} ${dark.dx > 0 ? 'east' : 'west'}` : null, dark.dy ? `${Math.abs(dark.dy)} ${dark.dy > 0 ? 'south' : 'north'}` : null].filter(Boolean).join(' and ') || 'under you') + '.' : '';
  const low = Math.min(...left.filter((n) => n > 0)), fading = lit && low <= 2 ? ` A lamp goes out in ${low} ${low === 1 ? 'move' : 'moves'}.` : '';
  return `${where} ${lit} of ${total} lamps lit.${toward}${fading}`;
}
