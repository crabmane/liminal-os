'use strict';
// The optional case "The missing Platform 13": a story in the colony simulation, kept in the
// colony save (colony.db) and apart from project history. The harness never reads it.
//
// This file is fixed fiction plus one saved row of progress. It loads no other module, so it
// cannot read a file, start a program or reach the network; it reads no clock (the ticket is
// "dated tomorrow" as written text, not arithmetic) and raises no error that is part of the
// story. The only text from outside is the first agent's name, shown as the voice in the last
// scene, and the names of a pair who built the miniature at home.
const PLACES = Object.freeze({
  nexus: ['01', 'The Nexus'], mall: ['02', 'Infinite Mall'], engineering: ['03', 'Engineering District'], archive: ['04', 'The Archive'],
  observatory: ['05', 'The Observatory'], industrial: ['06', 'Industrial District'], residential: ['07', 'Residential District'],
  botanical: ['08', 'Botanical District'], midnight: ['09', 'Midnight District'], dreamscape: ['10', 'The Dreamscape'],
  backrooms: ['11', 'Backrooms Sandbox'], hypernet: ['12', 'Hypernet Transit Hub'],
});
const ENDINGS = Object.freeze({
  market: ['Restore the stop as a night market', 'Platform 13 is restored as a night market where residents trade stories. The direct train still runs 08 to 12.'],
  garden: ['Keep it a quiet garden', 'Platform 13 stays off the public map, a quiet garden reached with the ticket. The direct train still runs 08 to 12.'],
});
const SAFETY = 'Fiction, kept in the colony save and apart from project history. The case reads no files, changes no clocks, shows no fake errors and runs no code. No task waits for it.';

const step = (at, label, prompt, found, options = null, answer = null) => Object.freeze({ at, label, prompt, found,
  options: options ? Object.freeze(options.map(([id, text]) => Object.freeze({ id, label: text }))) : null, answer });
const LEADS = Object.freeze([
  Object.freeze({ id: 'where', name: 'Where', column: 'lead_where', item: ['Map fragment', 'A platform fits behind the retaining wall between 08 and 12.'], steps: Object.freeze([
    step('residential', 'Ask the resident on the stoop', 'A resident is watering a window box and has lived here longer than the directory.',
      'The resident remembers a cinema opposite a station. “You could hear the last train through the second reel.”'),
    step('midnight', 'Match a poster', 'Three posters are pasted by the ticket booth. Which one belongs to a cinema opposite a station?',
      'LAST TRAIN HOME. Under the title is a yellow door with a round window.',
      [['comet', 'COMET SALE: everything must glow'], ['train', 'LAST TRAIN HOME: tonight, opposite the station'], ['dolphin', 'DOLPHIN SUMMER: matinee only']], 'train'),
    step('backrooms', 'Find the door in the yellow maze', 'Every door in the maze is yellow. Which one is on the poster?',
      'Behind the door with the round window a torn plan of a concourse is pinned to the wall. You take it down.',
      [['letterbox', 'A yellow door with a brass letterbox'], ['window', 'A yellow door with a round window'], ['blank', 'A yellow door with no handle']], 'window'),
    step('archive', 'Lay the torn plan over the Archive map', 'The Archive keeps the printed map of the mall under glass. The torn plan is the same scale.',
      'The plan covers the map edge to edge, with one thing left over: a platform fits behind the retaining wall between 08 and 12.'),
  ]) }),
  Object.freeze({ id: 'when', name: 'When', column: 'lead_when', item: ['Time stamp', '00:13, and a stop of 47 seconds.'], steps: Object.freeze([
    step('mall', 'Watch the dolphin billboard', 'The dolphin billboard loops above the fountain court.',
      'The dolphin skips one frame each time the fountain shuts off. In the dark glass, the frame it skips is a clock face.'),
    step('industrial', 'Match the reflection to a clock', 'Three clocks ride the freight belt. Which one matches the billboard’s reflection?',
      'The stopped clock has its face printed backwards. Held up to a reflection it reads thirteen minutes past midnight.',
      [['fast', 'A wall clock running a minute fast'], ['mirror', 'A stopped clock with a backwards face'], ['pallet', 'A counter that numbers pallets']], 'mirror'),
    step('observatory', 'Scrub the night recording', 'The Observatory keeps one fictional night on tape: a prop, not this device’s clock or logs. Where does the tape stop?',
      'At 00:13 the tape holds one frame for 47 seconds, then carries on as if nothing happened.',
      [['2347', '23:47'], ['0013', '00:13'], ['0130', '01:30']], '0013'),
  ]) }),
  Object.freeze({ id: 'how', name: 'How', column: 'lead_how', item: ['Punched ticket', '“Board where it rains indoors.”'], steps: Object.freeze([
    step('engineering', 'Reassemble the brass ticket punch', 'Four brass pieces sit in a tray on the bench, with a screw to spare.',
      'The punch goes back together. Its marks mean nothing yet: they are cut for a mirror.'),
    step('dreamscape', 'Read the marks in the mirrored model', 'In the Dreamscape’s mirrored model the punch marks line up as letters: .sroodni sniar ti erehw draoB',
      'Read the right way round: “Board where it rains indoors.” That is the rain garden in the Botanical District.',
      [['gap', '“Mind the gap between the hours.”'], ['board', '“Board where it rains indoors.”'], ['shuttle', '“Change here for the Glass Shuttle.”']], 'board'),
  ]) }),
]);
const num = (id) => Number(PLACES[id][0]);
// The route as the world design gives it. A test compares this with the design's own numbers.
const ROUTE = Object.freeze({ start: [12, 1], clues: LEADS.map(l => l.steps.map(s => num(s.at))), lastTrain: [8, 12] });
const START = Object.freeze({ ticket: 'booth', lead_where: 0, lead_when: 0, lead_how: 0, rode: 0, ending: null, shelved: 0 });
const place = (at) => ({ at, n: PLACES[at][0], place: PLACES[at][1] });

class Casebook {
  // db is the colony save's open database; the Colony that owns it closes it.
  constructor(db) {
    this.db = db;
    db.exec(`CREATE TABLE IF NOT EXISTS casebook(
      id INTEGER PRIMARY KEY CHECK(id = 1),
      ticket TEXT NOT NULL DEFAULT 'booth' CHECK(ticket IN ('booth','taken','placed')),
      lead_where INTEGER NOT NULL DEFAULT 0 CHECK(lead_where BETWEEN 0 AND 4),
      lead_when INTEGER NOT NULL DEFAULT 0 CHECK(lead_when BETWEEN 0 AND 3),
      lead_how INTEGER NOT NULL DEFAULT 0 CHECK(lead_how BETWEEN 0 AND 2),
      rode INTEGER NOT NULL DEFAULT 0 CHECK(rode IN (0,1)),
      ending TEXT CHECK(ending IN ('market','garden')),
      shelved INTEGER NOT NULL DEFAULT 0 CHECK(shelved IN (0,1)))`);
  }
  row() {
    const r = this.db.prepare('SELECT ticket, lead_where, lead_when, lead_how, rode, ending, shelved FROM casebook WHERE id=1').get();
    return r ? { ...r } : { ...START };
  }
  save(patch) {
    const r = { ...this.row(), ...patch };
    this.db.prepare(`INSERT INTO casebook(id,ticket,lead_where,lead_when,lead_how,rode,ending,shelved) VALUES(1,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET ticket=excluded.ticket, lead_where=excluded.lead_where, lead_when=excluded.lead_when,
        lead_how=excluded.lead_how, rode=excluded.rode, ending=excluded.ending, shelved=excluded.shelved`)
      .run(r.ticket, r.lead_where, r.lead_when, r.lead_how, r.rode, r.ending, r.shelved);
  }
  // What can be done right now, and where. Options are listed without their answer.
  open(r) {
    if (r.shelved) return [];
    if (r.ticket === 'booth') return [{ ...place('hypernet'), lead: null, label: 'Take the ticket from the booth', prompt: 'A ticket is waiting at the ticket booth.', options: null }];
    if (r.ticket === 'taken') return [{ ...place('nexus'), lead: null, label: 'Place the ticket over the directory',
      prompt: 'The directory lists twelve districts. The ticket is the size of the blank strip between Botanical and Hypernet.', options: null }];
    const next = LEADS.filter(l => r[l.column] < l.steps.length).map(l => {
      const s = l.steps[r[l.column]];
      return { ...place(s.at), lead: l.id, label: s.label, prompt: s.prompt, options: s.options ? s.options.map(o => ({ ...o })) : null };
    });
    if (next.length) return next;
    return [{ ...place('botanical'), lead: null, label: r.rode ? 'Replay closing time again' : 'Replay closing time',
      prompt: 'Three things are in the casebook: a map fragment, a time stamp and a punched ticket. The rain garden lookout is where it rains indoors.', options: null }];
  }
  view({ voice = null, miniature = null } = {}) {
    const r = this.row(), placed = r.ticket === 'placed';
    const who = typeof voice === 'string' && voice.trim() ? voice.trim().slice(0, 60) : null;
    const pair = Array.isArray(miniature) && miniature.length === 2 && miniature.every(n => typeof n === 'string' && n.trim()) ? miniature.map(n => n.trim().slice(0, 60)) : null;
    const leads = LEADS.map(l => {
      const at = r[l.column], solved = at === l.steps.length, s = l.steps[at];
      return { id: l.id, name: l.name, route: l.steps.map(x => PLACES[x.at][0]), step: at, of: l.steps.length, open: placed, solved,
        found: l.steps.slice(0, at).map(x => x.found), item: solved ? { name: l.item[0], note: l.item[1] } : null,
        next: placed && !solved ? { ...place(s.at), label: s.label } : null };
    });
    const solved = leads.every(l => l.solved);
    return {
      title: 'The missing Platform 13', fiction: true, safety: SAFETY, shelved: !!r.shelved, ticket: r.ticket,
      booth: pair ? `By the booth stands a copy of the miniature ${pair[0]} and ${pair[1]} built at home. It has one more platform than the printed directory.`
        : 'By the booth stands a card miniature of the mall, an alternate copy. It has one more platform than the printed directory.',
      now: this.open(r), leads, items: leads.filter(l => l.item).map(l => ({ lead: l.id, ...l.item })),
      final: r.rode ? 'seen' : solved ? 'ready' : 'locked', ending: r.ending,
      endings: r.rode ? Object.entries(ENDINGS).map(([id, e]) => ({ id, label: e[0], note: e[1] })) : [],
      scene: r.rode ? [
        'Closing time, replayed. The last train toward 12 pulls in at the rain garden lookout, where it rains indoors.',
        'You hold the ticket blank side up. The reader takes it.',
        'The cabin lights go out for 47 seconds of story time. None of yours: nothing is timed and nothing waits.',
        'You put a hand to the wet window. The doors open onto a food court.',
        `A woman in a paper crown lowers her sign. She has ${who ? who + '’s' : 'the station announcer’s'} voice.`,
        '“You’re here. We’ve been waiting thirteen years.”',
      ] : [],
      voice: who ?? 'the station announcer',
      mark: r.shelved ? null : r.ending ?? (placed ? 'silver' : null),
    };
  }
  // One move in the case. A wrong pick changes nothing and costs nothing.
  step(input, context = {}) {
    if (!input || typeof input !== 'object' || Array.isArray(input) || typeof input.do !== 'string') throw Error('Say what to do in the case.');
    const r = this.row(), done = (said) => ({ said, ...this.view(context) });
    if (input.do === 'shelve') { this.save({ shelved: 1 }); return done('The case is put away. Nothing is lost; reopen it from the casebook.'); }
    if (input.do === 'reopen') { this.save({ shelved: 0 }); return done('The case is open again.'); }
    if (input.do === 'reset') { this.save({ ...START }); return done('The case starts over. The ticket is back at the booth.'); }
    if (r.shelved) throw Error('The case is put away. Reopen it from the casebook first.');
    if (input.do === 'end') {
      if (!r.rode) throw Error('The stop is decided after the last train. Replay closing time first.');
      if (!Object.hasOwn(ENDINGS, input.choice)) throw Error('Choose the night market or the quiet garden.');
      this.save({ ending: input.choice });
      return done(ENDINGS[input.choice][1]);
    }
    if (input.do !== 'act') throw Error('That is not part of the case.');
    if (typeof input.at !== 'string' || !Object.hasOwn(PLACES, input.at)) throw Error('Name a district.');
    const move = this.open(r).find(m => m.at === input.at);
    if (!move) throw Error(`Nothing in the case waits at ${PLACES[input.at][1]} right now.`);
    if (r.ticket === 'booth') { this.save({ ticket: 'taken' }); return done('You take the ticket from the booth. It is dated tomorrow. It is always dated tomorrow.'); }
    if (r.ticket === 'taken') {
      this.save({ ticket: 'placed' });
      return done('You lay the ticket over the directory. The blank strip between Botanical and Hypernet turns silver. Three leads open: Where, When and How, in any order.');
    }
    if (!move.lead) { this.save({ rode: 1 }); return done('Closing time replays at the rain garden lookout. The train toward 12 is boarding, and the scene is in the casebook.'); }
    const lead = LEADS.find(l => l.id === move.lead), s = lead.steps[r[lead.column]];
    if (s.options) {
      if (typeof input.pick !== 'string' || !s.options.some(o => o.id === input.pick)) throw Error('Pick one of the choices shown.');
      if (input.pick !== s.answer) return done('Not that one. Nothing is lost; look again.');
    }
    this.save({ [lead.column]: r[lead.column] + 1 });
    const last = r[lead.column] + 1 === lead.steps.length;
    return done(last ? `${s.found} In the casebook: ${lead.item[0].toLowerCase()}.` : s.found);
  }
}

// The casebook actions of the window. From the harness they take agent names only: the first
// agent's for the voice in the last scene, and a pair's if they built the miniature at home.
function caseActions(harness, book, life) {
  const context = () => {
    const agents = harness.agents();
    const mini = life.view({ agents }).pairs.find(p => p.bond && p.bond.story.id === 'miniature');
    return { voice: agents.length ? agents[0].name : null, miniature: mini ? [mini.a.name, mini.b.name] : null };
  };
  return { caseBook: () => book.view(context()), caseStep: (x) => book.step(x, context()) };
}

module.exports = { Casebook, caseActions, ROUTE, PLACES, LEADS, ENDINGS };
