import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { Colony } = require('../../src/core/colony.js');
const { CrewLife, crewActions, pairKey } = require('../../src/core/crew-life.js');
const T = 1_767_000_000_000, AB = { a: 'a1', b: 'a2' }, AC = { a: 'a3', b: 'a1' };
const agent = (id, name) => ({ id, name, profession: 'Engineer', state: 'idle', scripted: true });
// The harness as far as Crew Quarters asks it: one reviewed pair (a1 and a2), whose pairing it will save.
function records() {
  const kept = [], same = (x) => (p) => p.key === pairKey(x.a, x.b);
  return { agents: () => [agent('a1', 'June'), agent('a2', 'Moss'), agent('a3', 'Kit')], tasks: ({ limit }) => [{ agentId: 'a1', status: 'done', title: 'up to ' + limit }],
    crew: { reviews: () => [{ a: 'a1', b: 'a2', author: { name: 'June' }, reviewer: { name: 'Moss' }, work: { title: 'Shelve' }, via: 'a hand-off', count: 1 }], pairings: () => kept,
      savePairing(x) { if (pairKey(x.a, x.b) !== 'a1|a2') throw Error('The harness refuses this pairing.'); if (!kept.some(same(x))) kept.push({ key: 'a1|a2', a: 'a1', b: 'a2' }); },
      removePairing(x) { const at = kept.findIndex(same(x)); if (at < 0) throw Error('That pairing is not saved.'); kept.splice(at, 1); } } };
}
export default {
  open(dir, now) { const colony = new Colony(dir, { now }); return { desk: crewActions(records(), new CrewLife(colony.db, { now })), close: () => colony.close() }; },
  call({ desk }, op, a) { if (Object.hasOwn(desk, op)) return desk[op](...a); throw Error('No such call ' + op); },
  cases: [
    { name: 'a pairing and its story change apart', now: T, steps: [['crewQuarters'], ['crewPair', [AC]], ['crewOffer', [AC]], ['crewOffer', [AB]], ['crewStory', [{ ...AB, part: 'scene', to: 'watched' }]], ['crewForget', [AB]], ['crewQuarters'], ['crewPair', [AB]], ['crewStory', [{ ...AB, part: 'scene', to: 'watched' }]], ['crewStory', [{ ...AB, part: 'scene', to: 'offered' }]], ['crewPair', [{ a: 'a2', b: 'a1' }]], ['crewUnpair', [AB]], ['crewUnpair', [AB]], ['crewOffer', [AB]], ['crewForget', [AB]], ['crewForget', [AB]], ['crewPair', [AB]], ['crewForget', [AB]], ['crewOffer', [AB]]] },
    { name: 'pairs that are no pair', now: T, steps: [null, {}, { a: 'a1', b: 'a1' }].flatMap((x) => [['crewOffer', [x]], ['crewForget', [x]], ['crewStory', [x]]]) },
  ],
};
