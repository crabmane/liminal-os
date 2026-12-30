import { createRequire } from 'node:module';
const { createPatrol } = createRequire(import.meta.url)('../../src/core/anomaly-patrol.js');
const base = { port: 8080, theme: 'dark', jobs: { a: [1, 2], b: null }, on: true };
const one = [{ key: 'port', expected: 1, actual: 2, kind: 'changed', more: 'left out' }], go = (anomalies, playerCall) => ['round', [{ anomalies, playerCall }]];
export default {
  open: () => ({ patrol: createPatrol() }),
  call(at, op, a) {
    if (op === 'create') { at.patrol = createPatrol(...a); return at.patrol.requiredStreak; }
    if (['observe', 'round', 'state', 'history', 'reset'].includes(op)) return at.patrol[op](...a);
    throw Error('No such call ' + op);
  },
  cases: [
    { name: 'patrols', steps: [{}, { requiredStreak: 1 }, { requiredStreak: 3, more: 1 }, { requiredStreak: 0 }, { requiredStreak: -1 }, { requiredStreak: 1.5 }, { requiredStreak: '3' }, { requiredStreak: null }, null, [], 5].map((x) => ['create', [x]]) },
    { name: 'what is different', steps: [[base, base], [{ ...base, on: true, jobs: { b: null, a: [1, 2] } }, base], [{ ...base, port: 8081 }, base], [{ theme: 'dark' }, base], [{ ...base, extra: null }, base], [{}, {}], [{ b: 1, a: 1, B: 1, é: 1, '🌃': 1, '\uffff': 1 }, {}], [{ jobs: { a: [2, 1], b: null } }, { jobs: base.jobs }], [{ jobs: { a: [1], b: null } }, { jobs: base.jobs }], [{ x: [] }, { x: {} }], [{ x: { length: 0 } }, { x: [] }], [{ x: 0 }, { x: false }], [{ x: '1' }, { x: 1 }], [{ x: null }, { x: {} }], [{ x: { a: 1, b: 2 } }, { x: { a: 1, c: 2 } }], [null, base], [base, null], [[], base], [base, 'x']].map((x) => ['observe', x]) },
    { name: 'rounds to the way out', steps: [['create', [{ requiredStreak: 3 }]], ['state'], go([], 'proceed'), go(one, 'turn-back'), go(one, 'proceed'), go([], 'turn-back'), go([], 'proceed'), go([], 'proceed'), go([{ key: 'a' }, { key: 'b', actual: null, kind: 'appeared' }], 'turn-back'), go(one, 'proceed'), ['state'], ['history'], ['reset'], ['history'], go([], 'proceed')] },
    { name: 'rounds that are refused', steps: [null, [], 5, {}, { anomalies: {} }, { anomalies: 'x', playerCall: 'proceed' }, { anomalies: [null], playerCall: 'proceed' }, { anomalies: [[]], playerCall: 'proceed' }, { anomalies: [{}], playerCall: 'proceed' }, { anomalies: [{ key: '' }], playerCall: 'proceed' }, { anomalies: [{ key: 5 }], playerCall: 'proceed' }, { anomalies: [] }, { anomalies: [], playerCall: 'run' }, { anomalies: [], playerCall: null }, { anomalies: [], playerCall: ['proceed', 1.0] }].map((x) => ['round', [x]]).concat([['state'], ['history']]) },
  ],
};
