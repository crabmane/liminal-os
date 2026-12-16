'use strict';
// Crew life: the story around the agents. Relationships, shared scenes at home, room decorations
// and the bench in the Botanical District are a simulation kept in the colony save (colony.db),
// and every view that shows them says so.
// The harness never reads this file's records. No scene, friendship or decoration can start,
// delay, change or approve a run, and nothing here grants a permission. Scene text is fixed
// fiction: it carries agent names and nothing from a task, a file or a log.
const SCENE = Object.freeze(['offered', 'watched', 'skipped']);
const DECOR = Object.freeze(['offered', 'placed', 'stored']);
const BENCH = Object.freeze(['offered', 'held', 'skipped']);
const PARTS = Object.freeze({ scene: SCENE, decoration: DECOR, bench: BENCH });
const MAX_BONDS = 60;
const OPEN = (status) => !['done', 'failed', 'cancelled'].includes(status);
const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);

function hash(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}
const SHARED = Object.freeze([
  { title: 'Supper in the shared kitchen', lines: ['{a} and {b} cook a late supper in the shared kitchen at shift change.', 'They go back over the review until it is funny, then wash up in the wrong order.'],
    decoration: ['Two mugs on the kitchen shelf', 'One each. Nobody else uses them.'] },
  { title: 'The pool courtyard at shift change', lines: ['{a} and {b} sit by the western pool courtyard while the lights change over.', 'They trade the day’s small disasters and agree which ones were worth it.'],
    decoration: ['A paper lantern from the courtyard', 'Hung in the hall between the two apartments.'] },
  { title: 'A shelf between two doors', lines: ['{a} and {b} put up a shelf in the corridor between their apartments.', 'It is for things worth lending. It fills up in a day.'],
    decoration: ['A lending shelf', 'In the corridor, a little crooked.'] },
]);
// The fiction for a pair. June and Kit build the miniature from the world design; a pair with
// Moss shares the night flowers; any other pair gets one of the shared scenes, always the same one.
function scene(first, second) {
  const [x, y] = first.id < second.id ? [first, second] : [second, first];
  const named = (n) => [x, y].find(m => m.name.trim().toLowerCase() === n);
  const bench = ['A bench by the rain garden', 'It faces the station lookout. ' + x.name + ' and ' + y.name + ' can come back to it.'];
  const june = named('june'), kit = named('kit'), moss = named('moss');
  if (june && kit) return { id: 'miniature', title: 'A miniature of the mall',
    lines: [june.name + ' lays the old shop directories out on the kitchen table and ' + kit.name + ' cuts card to match.',
      'By the end of the evening the two have built a miniature of the mall, concourse by concourse.',
      'It has one more platform than the printed directory.'],
    decoration: ['Miniature mall', 'A card model on the shelf at home. It has one more platform than the printed directory.'], bench };
  if (moss) {
    const other = moss === x ? y : x;
    return { id: 'flowers', title: 'Night flowers on the sill',
      lines: [moss.name + ' brings a cutting from the conservatory and ' + other.name + ' finds it a pot.', 'They wait up to see whether it opens. It does, a little after midnight.'],
      decoration: ['A pot of night-blooming flowers', 'On the windowsill. It opens after dark.'], bench };
  }
  const s = SHARED[hash(pairKey(x.id, y.id)) % SHARED.length], fill = (t) => t.replace('{a}', x.name).replace('{b}', y.name);
  return { id: 'shared-' + SHARED.indexOf(s), title: s.title, lines: s.lines.map(fill), decoration: [...s.decoration], bench };
}

class CrewLife {
  // db is the colony save's open database; the Colony that owns it closes it.
  constructor(db, { now = Date.now } = {}) {
    this.db = db; this.now = now;
    db.exec(`CREATE TABLE IF NOT EXISTS crew_bonds(
      a TEXT NOT NULL, b TEXT NOT NULL, made_at INTEGER NOT NULL,
      scene TEXT NOT NULL DEFAULT 'offered' CHECK(scene IN ('offered','watched','skipped')),
      decoration TEXT NOT NULL DEFAULT 'offered' CHECK(decoration IN ('offered','placed','stored')),
      bench TEXT NOT NULL DEFAULT 'offered' CHECK(bench IN ('offered','held','skipped')),
      PRIMARY KEY(a, b), CHECK(a < b))`);
  }
  pair(x) {
    if (!x || typeof x !== 'object' || Array.isArray(x) || typeof x.a !== 'string' || typeof x.b !== 'string' || !x.a || !x.b
      || x.a.length > 80 || x.b.length > 80 || x.a === x.b) throw Error('Name the two crew members.');
    return x.a < x.b ? [x.a, x.b] : [x.b, x.a];
  }
  bonds() { return this.db.prepare('SELECT a, b, made_at AS madeAt, scene, decoration, bench FROM crew_bonds ORDER BY made_at, a, b').all().map(r => ({ ...r })); }
  bond(a, b) { const r = this.db.prepare('SELECT a, b, made_at AS madeAt, scene, decoration, bench FROM crew_bonds WHERE a=? AND b=?').get(a, b); return r ? { ...r } : null; }
  // Offers the shared scene and the decoration for a pair. Offering twice changes nothing.
  offer(x) {
    const [a, b] = this.pair(x);
    if (!this.bond(a, b)) {
      if (this.db.prepare('SELECT COUNT(*) n FROM crew_bonds').get().n >= MAX_BONDS) throw Error(`Up to ${MAX_BONDS} friendships are kept. Forget one first.`);
      this.db.prepare('INSERT INTO crew_bonds(a,b,made_at) VALUES(?,?,?)').run(a, b, this.now());
    }
    return this.bond(a, b);
  }
  // The founder's choice for one part of the story: watch or skip the scene, place or store the
  // decoration, hold or skip the debrief. Any choice can be changed later.
  choose(x) {
    if (!x || typeof x !== 'object' || Object.keys(x).some(k => !['a', 'b', 'part', 'to'].includes(k))) throw Error('Invalid crew story choice.');
    const [a, b] = this.pair(x), allowed = PARTS[x.part];
    if (!Object.hasOwn(PARTS, x.part) || !allowed.includes(x.to) || x.to === 'offered') throw Error('Invalid crew story choice.');
    if (!this.bond(a, b)) throw Error('Nothing has been offered to that pair.');
    this.db.prepare(`UPDATE crew_bonds SET ${x.part}=? WHERE a=? AND b=?`).run(x.to, a, b);
    return this.bond(a, b);
  }
  forget(x) {
    const [a, b] = this.pair(x);
    return this.db.prepare('DELETE FROM crew_bonds WHERE a=? AND b=?').run(a, b).changes > 0;
  }

  // Crew Quarters: real records beside the story, each marked as what it is. agents, tasks,
  // reviews and pairings come from the harness and are only read.
  view({ agents = [], tasks = [], reviews = [], pairings = [] } = {}) {
    const by = new Map(agents.map(a => [a.id, a]));
    const crew = agents.map(a => {
      const mine = tasks.filter(t => t.agentId === a.id), job = mine.find(t => OPEN(t.status)), last = mine.find(t => !OPEN(t.status));
      return { id: a.id, name: a.name, profession: a.profession, state: a.state, scripted: !!a.scripted,
        job: job ? { title: job.title, status: job.status } : null, last: last ? { title: last.title, status: last.status } : null };
    });
    const pairs = new Map();
    const at = (a, b) => {
      const key = pairKey(a, b);
      if (!by.has(a) || !by.has(b)) return null;
      if (!pairs.has(key)) { const [x, y] = key.split('|'); pairs.set(key, { key, a: { id: x, name: by.get(x).name }, b: { id: y, name: by.get(y).name }, review: null, saved: false, bond: null }); }
      return pairs.get(key);
    };
    for (const r of reviews) { const p = at(r.a, r.b); if (p) p.review = { author: r.author.name, reviewer: r.reviewer.name, title: r.work.title, via: r.via, count: r.count }; }
    for (const s of pairings) { const p = at(s.a, s.b); if (p) p.saved = true; }
    for (const bond of this.bonds()) {
      const p = at(bond.a, bond.b);
      if (p) p.bond = { scene: bond.scene, decoration: bond.decoration, bench: bond.bench, story: scene(by.get(bond.a), by.get(bond.b)) };
    }
    return { crew, pairs: [...pairs.values()] };
  }
}

// The Crew Quarters actions of the window, over one world's harness and its colony save.
// The pairing (a real record: a suggestion for future reviews) and the friendship (the story)
// are written by separate calls, so the founder can change either without the other.
function crewActions(harness, life) {
  const view = () => life.view({ agents: harness.agents(), tasks: harness.tasks({ limit: 200 }), reviews: harness.crew.reviews(), pairings: harness.crew.pairings() });
  const saved = (x) => { const [a, b] = life.pair(x); return harness.crew.pairings().some(p => p.key === pairKey(a, b)); };
  return {
    crewQuarters: () => view(),
    // The record is saved first. If the harness refuses it, nothing is offered.
    crewPair: (x) => { harness.crew.savePairing(x); life.offer(x); return view(); },
    crewUnpair: (x) => { harness.crew.removePairing(x); return view(); },
    crewOffer: (x) => {
      if (!saved(x)) throw Error('A shared scene is offered to a saved pairing. Save the pairing first.');
      life.offer(x); return view();
    },
    crewStory: (x) => { life.choose(x); return view(); },
    crewForget: (x) => { if (!life.forget(x)) throw Error('Nothing has been offered to that pair.'); return view(); },
  };
}

module.exports = { CrewLife, crewActions, scene, pairKey, PARTS, MAX_BONDS };
