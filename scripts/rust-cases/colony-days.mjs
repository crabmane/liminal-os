// The colony's own days: long runs of the seeded game, from many starting points.
import { createRequire } from 'node:module';
import colony, { DB, P, T, after, job, none, people, relations, team } from './colony.mjs';
const { TICK_MS } = createRequire(import.meta.url)('../../src/core/colony.js');
const many = [...people, { id: 'B9', label: 'Dot', role: 'Coordinator' }, { id: 'd4', label: 'Eli', role: 'Builder' }, { id: 'e5', label: 'Fay 🌃', role: 'Reviewer' }];
export default {
  ...colony,
  cases: [
    { name: 'ticks are owed by elapsed time and capped', now: T, steps: [['sync', [P, team([], many)]], ['@clock', [T + TICK_MS - 1]], ['sync', [P, team([], many)]], ['@clock', [T + 7 * TICK_MS + 5]], ['sync', [P, team([], many)]], after(8), ['sync', [P, team([], many)]], after(5000), ['sync', [P, team([], many)]], ['sync', [P, team([], many)]], ['@clock', [T]], ['sync', [P, team([], many)]], ['@db', [DB]]] },
    ...[['cold', -20], ['warm', 45], ['at their best', 100], ['at their worst', -100], ['even', 0]].map(([how, value], i) => { const w = 'w' + i, busy = [job('active'), job('active', 's2', { staff: 'e5' })]; return { name: 'long days while relations are ' + how, now: T, steps: [
      ['sync', [w, team([], many)]], relations(value), after(120), ['sync', [w, team([], many)]], relations(value), after(240), ['sync', [w, team(busy, many)]], relations(value), after(360), ['sync', [w, team(busy, many)]]] }; }),
    { name: 'every job, and a crew that is worn out', now: T, steps: [['sync', [P, none]], ['assignJob', [P, none, { staff: 'a1', job: 'hydroponics' }]], ['assignJob', [P, none, { staff: 'b2', job: 'archive' }]], ['assignJob', [P, none, { staff: 'c3', job: 'generator' }]], after(3), ['sync', [P, none]], ['assignJob', [P, none, { staff: 'c3', job: 'auto' }]],
      ['@sql', [DB, "UPDATE crew_needs SET energy=10,mood=2,social=2; UPDATE colony_state SET rations=0,power=0,parts=0"]], after(4), ['sync', [P, none]], after(20), ['sync', [P, none]], ['@sql', [DB, "UPDATE crew_needs SET energy=95.25,mood=99.5,social=20,duty='rest'; UPDATE colony_state SET rations=998.5,power=998,parts=999"]], after(21), ['sync', [P, none]], after(22), ['sync', [P, none]], ['@db', [DB]]] },
  ],
};
