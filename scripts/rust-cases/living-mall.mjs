// What moves the mall: the off-duty routine of an idle agent, what a weather reading is drawn as, and the
// state a machine of the plant shows. Pure functions of what they are given.
import { routineFor } from '../../src/ui/crew-routines.mjs';
import { atmosphere, condition, phase } from '../../src/ui/weather.mjs';
import { stationState } from '../../src/ui/production-floor.mjs';
const round = (n, k) => Math.round(n * k) / k || 0;
const sky = (more) => ({ time: 0, code: 0, day: true, celsius: 12, clouds: 20, wind: 10, direction: 90, mm: 0, solar: [], ...more });
const people = [['June', 'Archivist'], ['kit ', 'Engineer'], ['MOSS', 'Sentinel'], ['Ada', 'Architect'], ['Bo', 'Engineer'], ['Cy', 'Oracle'], ['Di', 'Sentinel'], ['Ed', 'Archivist'], ['Flo', 'Caretaker'], ['Gus', 'Cartographer'], ['Hal', '']];
const M = 60000, day = [[100 * M, 700 * M], [1540 * M, 2140 * M]];
export default {
  open: () => ({}),
  call(_, op, a) {
    if (op === 'routine') { const { district, doing } = routineFor({ name: a[0], profession: a[2] }, a[1]); return { district, doing }; }
    if (op === 'condition') return condition(a[0]);
    if (op === 'phase') return phase(a[0], a[1]);
    if (op === 'air') { const x = atmosphere(a[0]); return { label: x.label, fall: x.fall, drift: round(x.drift, 1000), mist: round(x.mist, 1e6), strength: round(x.strength, 1e6), clouds: x.clouds }; }
    if (op === 'station') return stationState(a[0]);
    throw Error('No such call ' + op);
  },
  cases: [
    { name: 'where an idle agent is at each part of the day', steps: people.flatMap(([n, p]) => [0, 5, 6, 11, 12, 17, 18, 21, 22, 23].map((h) => ['routine', [n, h, p]])) },
    { name: 'the words for a reading', steps: [0, 1, 2, 3, 45, 48, 51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 71, 73, 75, 77, 80, 81, 82, 85, 86, 95, 96, 99].flatMap((code) => [0, .4].map((mm) => ['condition', [sky({ code, mm })]])) },
    { name: 'the light at a place', steps: [0, 69, 71, 100, 129, 131, 400, 669, 671, 729, 731, 1000, 1511, 1540, 2000, 2200].map((m) => ['phase', [sky({ solar: day }), m * M]]).concat([true, false].map((d) => ['phase', [sky({ day: d }), 5]])) },
    { name: 'what of a reading is drawn', steps: [{}, { code: 3, clouds: 100 }, { code: 45 }, { code: 61, mm: 1.2, wind: 30, direction: 200 }, { code: 65, mm: 9, wind: 90, direction: 300 }, { code: 75, mm: 2, direction: 0 }, { mm: .2 }].map((x) => ['air', [sky(x)]]) },
    { name: 'the state a machine shows', steps: [{}, { status: 'pending', retryAt: 5 }, { status: 'pending', retryAt: null }, { status: 'running', kind: 'agent' }, { status: 'running', kind: 'agent', taskId: 't', attempts: [{ id: 's', status: 'failed' }, { id: 't', status: 'queued' }] }, { status: 'running', kind: 'check' }, { status: 'waiting', kind: 'approval' }, { status: 'done' }].map((x) => ['station', [x]]) },
  ],
};
