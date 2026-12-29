// Agents as individuals (M17). An owner gives an agent's character a home and clothing; both are
// saved with the city and change how it looks and where it stands, never what the agent is or may
// do. The character's card shows the agent's record: department, lead, title and rank, class,
// what it may do, what it has done, what it used and what limits it. Every line comes from an
// answer the app's own screens are drawn from, and a part that could not be read says so.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { parseHTML } from 'linkedom';
import * as city from '../src/core/city/index.mjs';
import { STRIDE } from '../src/ui/city/gl.mjs';
import { cityView } from '../src/ui/city/view.mjs';
import { cityBuild } from '../src/ui/city/build.mjs';
import { cityPanel } from '../src/ui/city/panel.mjs';
import { figure, seated, hatBoxes } from '../src/ui/city/figure.mjs';

const require = createRequire(import.meta.url);
const { CityStore } = require('../src/core/city-store.js');
const { DatabaseSync } = require('node:sqlite');
const { removeLater } = require('./tempdir.js');
const SEED = city.DEFAULT_SEED, named = city.directory(SEED), at = (id) => named.find((b) => b.id === id);
const AVATAR = { body: 'person', skin: '#c98e62', hair: 'short', hairColor: '#2b2118', outfit: '#1fa39a' };
const ROSTER = Object.freeze([
  { id: 'a1', name: 'Mara', profession: 'Engineer', state: 'working', avatar: AVATAR, departmentId: 'd1', leadId: null, providerLabel: 'Ollama · llama3' },
  { id: 'a2', name: 'Ivo', profession: 'Oracle', state: 'idle', scripted: true, avatar: AVATAR, departmentId: null, leadId: 'a1' },
  { id: 'a5', name: 'Rin', profession: 'Engineer', state: 'working', suspended: true, avatar: AVATAR, departmentId: 'dx', leadId: 'old' },
  { id: 'a6', name: 'Uma', profession: 'Engineer', state: 'idle', avatar: AVATAR, departmentId: 'd1', leadId: 'nobody' },
]);
const STATE = Object.freeze({ agents: ROSTER, formerAgents: [{ id: 'old', name: 'Sol' }], departments: [{ id: 'd1', name: 'Platform' }], professions: { Engineer: 'Builds and repairs.' },
  tasks: [{ agentId: 'a1', status: 'running', title: 'Build the\ngate' }, { agentId: 'a1', status: 'queued', title: 'Paint it' }, { agentId: 'a1', status: 'done', title: 'Old' }], approvals: [], projects: [], memories: 0 });
const FILE = (over = {}) => ({ title: '', rank: { index: 0, name: 'Trainee' }, next: null, xp: { total: 0, count: { tasks: 0, subtasks: 0, approvedWrites: 0, passedChecks: 0, commendations: 0 }, scriptedTasks: 0 }, autonomy: { level: 0, name: 'Read-only', allows: 'Reads the workspace. Changes nothing.', suspended: false }, ...over });
const PERSONNEL = Object.freeze({ files: {
  a1: FILE({ title: 'Lead builder', rank: { index: 1, name: 'Associate' }, next: { name: 'Senior', needs: 100, short: 40 }, xp: { total: 60, count: { tasks: 4, subtasks: 1, approvedWrites: 2, passedChecks: 3, commendations: 0 }, scriptedTasks: 2 },
    autonomy: { level: 3, name: 'Approved, bounded execution', allows: 'Also commits and runs the checks you defined, each under its own approval rule.', suspended: false } }),
  a2: FILE(), a5: FILE({ autonomy: { level: 1, name: 'Research and recommendations', allows: 'Also saves notes to memory, each with your approval.', suspended: true } }), a6: FILE(),
} });
const CLASSES = Object.freeze({ catalog: [{ id: 'software-engineer', name: 'Software Engineer', title: 'Review a software change', goal: 'x' }], members: [{ agentId: 'a1', classId: 'software-engineer' }, { agentId: 'a2', classId: null }] });
const TREASURY = Object.freeze({ report: { agents: [{ id: 'a1', name: 'Mara', day: { tokens: 1200, estimated: false }, month: { tokens: 8000, estimated: true }, total: { tokens: 20000, estimated: true } }, { id: 'a2', name: 'Ivo', day: { tokens: 0 }, month: { tokens: 0 }, total: { tokens: 0 } }] },
  limits: [{ scope: 'agent', ownerId: 'a1', period: 'day', tokens: 5000, used: 1200, left: 3800, reached: false }, { scope: 'department', ownerId: 'd1', period: 'month', tokens: 10000, used: 10000, left: 0, reached: true },
    { scope: 'organization', ownerId: null, period: 'total', tokens: 100000, used: 20000, left: 80000, reached: false, estimated: true }, { scope: 'agent', ownerId: 'a2', period: 'day', tokens: 1, used: 0, left: 1, reached: false }, { scope: 'agent', ownerId: 'a1', period: 'fortnight', tokens: 9, used: 0, left: 9 }] });
const lineOf = (r, key) => r.lines.find((l) => l.key === key)?.text;

// ---- the contract -------------------------------------------------------------------------------------
test('clothing is a choice from fixed lists and a home is a building id: both are checked like every other field of the saved city', () => {
  assert.deepEqual([city.WEAR.tops.length, city.WEAR.bottoms.length, city.HAT_IDS], [8, 6, ['none', 'cap', 'beanie', 'hard_hat', 'brim']]);
  for (const [, hex] of [...city.WEAR.tops, ...city.WEAR.bottoms]) assert.match(hex, /^#[0-9a-f]{6}$/);
  assert.deepEqual(city.validWear({ top: 0 }), { top: 0 }); assert.deepEqual(city.validWear({ hat: 'none' }), { hat: 'none' }); assert.deepEqual(city.validWear({ top: 7, bottom: 5, hat: 'brim' }), { top: 7, bottom: 5, hat: 'brim' });
  for (const bad of [{}, { top: 8 }, { top: -1 }, { top: 1.5 }, { top: '1' }, { bottom: 6 }, { bottom: '#ff0000' }, { hat: 'crown' }, { hat: 1 }, { top: 1, script: 'x' }, null, [], 'cap'])
    assert.throws(() => city.validWear(bad), /Clothing|not one of the/, JSON.stringify(bad));
  // The document: both tables are there from the start, and a city saved before them reads as one that uses neither.
  const blank = city.emptyEdits();
  assert.deepEqual([blank.homes, blank.wear], [{}, {}]);
  const { homes: _h, wear: _w, ...older } = blank;
  assert.deepEqual([city.validEdits(older).homes, city.validEdits(older).wear], [{}, {}]);
  const edits = city.validEdits({ ...blank, homes: { a1: 'central.user-settings' }, wear: { a1: { top: 2, hat: 'cap' } } });
  assert.deepEqual([edits.homes, edits.wear], [{ a1: 'central.user-settings' }, { a1: { top: 2, hat: 'cap' } }]);
  for (const bad of [{ homes: { 'a b': 'central.city-hall' } }, { homes: { a1: '../x' } }, { homes: [] }, { wear: { a1: {} } }, { wear: { 'a/1': { top: 1 } } }, { wear: { a1: { top: 99 } } }, { wear: 'x' },
    { homes: Object.fromEntries(Array.from({ length: city.LIMITS.homes + 1 }, (_, i) => ['a' + i, 'central.city-hall'])) }, { wear: Object.fromEntries(Array.from({ length: city.LIMITS.wear + 1 }, (_, i) => ['a' + i, { top: 1 }])) }])
    assert.throws(() => city.validEdits({ ...blank, ...bad }), Error, Object.keys(bad)[0]);
  // A layout file carries them, and comes back the same.
  const back = city.parseLayout(JSON.stringify({ format: city.FORMAT, seed: SEED, name: 'Dressed', edits })).edits;
  assert.deepEqual([back.homes, back.wear], [edits.homes, edits.wear]);
});

test('a chosen home is where an agent stands off duty, and chosen clothing is what its character wears; without a choice nothing changed', () => {
  const plain = city.peopleOf(STATE, named), rin = plain.find((p) => p.id === 'a5'), mara = plain.find((p) => p.id === 'a1');
  assert.deepEqual([rin.pose, rin.place.space, rin.place.buildingId, rin.homeId, rin.housed], ['off_duty', 'street', 'agent.staff-tower', 'agent.staff-tower', false]);
  assert.deepEqual(mara.look, { skin: '#c98e62', top: '#1fa39a', bottom: null, hair: '#2b2118', hat: 'none', robot: false, chosen: false }, 'as the HR avatar has it');
  const chosen = city.peopleOf(STATE, named, {}, { homes: { a5: 'central.user-settings', a1: 'no.such-place', a2: 7 }, wear: { a1: { top: 1, bottom: 4, hat: 'hard_hat' }, a2: { hat: 'cap' }, a5: { top: 99, hat: 'crown' } } });
  const by = (id) => chosen.find((p) => p.id === id);
  assert.deepEqual([by('a5').place.buildingId, by('a5').homeId, by('a5').housed], ['central.user-settings', 'central.user-settings', true], 'off duty, at the home the owner chose');
  const door = at('central.user-settings').door; assert.ok(Math.hypot(by('a5').place.x - door[0], by('a5').place.z - door[1]) < 3, 'by that door');
  assert.deepEqual([by('a1').homeId, by('a1').housed, by('a2').housed], ['agent.staff-tower', false, false], 'a home that is not there, or not an id, is no choice');
  assert.deepEqual([by('a1').workId, by('a1').place, by('a1').seat], [mara.workId, mara.place, mara.seat], 'a home moves nobody who is at work');
  assert.deepEqual(by('a1').look, { skin: '#c98e62', top: city.WEAR.tops[1][1], bottom: city.WEAR.bottoms[4][1], hair: '#2b2118', hat: 'hard_hat', robot: false, chosen: true });
  assert.deepEqual([by('a2').look.top, by('a2').look.bottom, by('a2').look.hat], ['#1fa39a', null, 'cap'], 'what was not chosen stays the avatar\'s');
  assert.deepEqual([by('a5').look.top, by('a5').look.hat], ['#1fa39a', 'none'], 'a choice outside the lists draws nothing new');
  // A choice changes the look and the home, and nothing of what is recorded about the agent.
  for (const p of chosen) { const was = plain.find((x) => x.id === p.id); assert.deepEqual([p.pose, p.line, p.job, p.scripted, p.workId, p.seat], [was.pose, was.line, was.job, was.scripted, was.workId, was.seat]); }
  assert.equal(city.staffing(ROSTER, named, {}, { a5: 'central.user-settings' }).get('a5').homeId, 'central.user-settings');
  // A home in the Residential District.
  const flat = at('residential.home-office'), housed = city.peopleOf(STATE, named, {}, { homes: { a5: flat.id } }).find((p) => p.id === 'a5');
  assert.equal(flat.districtId, 'residential');
  assert.deepEqual([housed.homeId, housed.place.buildingId, housed.housed], [flat.id, flat.id, true]);
});

test('a hat is one or two more boxes on a standing or a seated figure, at the height of its head', () => {
  const look = { skin: [1, 1, 1], top: [0.2, 0.4, 0.6], bottom: [0, 0, 0], hair: [0, 0, 0] }, boxes = (fn, extra) => { const list = []; fn(list, 0, 0, 0, 0, { ...look, ...extra }); return list; };
  assert.deepEqual(city.HAT_IDS.map(hatBoxes), [0, 2, 1, 2, 2]);
  for (const [fn, plainCount, top] of [[figure, 7, 1.8], [seated, 9, 1.5]]) {
    assert.equal(boxes(fn, {}).length, plainCount * STRIDE); assert.equal(boxes(fn, { hat: 'none' }).length, plainCount * STRIDE);
    for (const id of city.HAT_IDS.slice(1)) {
      const list = boxes(fn, { hat: id, hatColor: [0.1, 0.2, 0.3] }), added = list.slice(plainCount * STRIDE);
      assert.equal(added.length, hatBoxes(id) * STRIDE, id);
      assert.ok(Math.abs(added[1] - top) < 0.05, `${id} sits on the head (${added[1]})`);
      assert.deepEqual(added.slice(6, 9), id === 'hard_hat' ? [0.95, 0.76, 0.1] : [0.1, 0.2, 0.3], 'a hard hat is safety yellow whatever the top');
    }
  }
});

// ---- the record ---------------------------------------------------------------------------------------
test('the record of an agent is read line by line from the app\'s own answers, and says what it could not read', () => {
  const r = city.recordOf('a1', { state: STATE, personnel: PERSONNEL, classes: CLASSES, treasury: TREASURY });
  assert.deepEqual([r.id, r.name, r.unread], ['a1', 'Mara', []]);
  assert.deepEqual(r.lines.map((l) => l.key), ['state', 'department', 'lead', 'leads', 'title', 'class', 'may', 'done', 'open', 'used', 'limits']);
  assert.ok(r.lines.every((l) => city.RECORD_KEYS.includes(l.key) && l.label && l.text));
  assert.equal(lineOf(r, 'state'), 'Engineer (Builds and repairs). Runs on Ollama · llama3.');
  assert.equal(lineOf(r, 'department'), 'Platform');
  assert.equal(lineOf(r, 'lead'), 'No lead on record: it answers to you.');
  assert.equal(lineOf(r, 'leads'), 'Ivo.');
  assert.equal(lineOf(r, 'title'), 'Lead builder · Associate. 40 points short of Senior.');
  assert.equal(lineOf(r, 'class'), 'Software Engineer. Set up for: Review a software change.');
  assert.equal(lineOf(r, 'may'), 'Level 3, Approved, bounded execution. Also commits and runs the checks you defined, each under its own approval rule.');
  assert.equal(lineOf(r, 'done'), '4 tasks, 1 subtask, 2 approved writes, 3 passed checks. 2 scripted tasks beside these, not counted as work.');
  assert.equal(lineOf(r, 'open'), '2 tasks among the latest listed: “Build the gate”, “Paint it”.');
  assert.equal(lineOf(r, 'used'), '1,200 today (UTC), 8,000 this month (UTC), 20,000 in all. Part of this is the app\'s estimate. No price is known to the app, so no money is shown.');
  assert.equal(lineOf(r, 'limits'), 'Its own: 5,000 tokens a day, 1,200 used, 3,800 left. Its department\'s: 10,000 tokens a month, 10,000 used, 0 left. Reached: work under it waits. The organization\'s: 100,000 tokens in all, 20,000 used, 80,000 left (part estimated).');
  // Ivo: scripted, in no department, led by Mara, no class, nothing used, its own limit and the organization's.
  const ivo = city.recordOf('a2', { state: STATE, personnel: PERSONNEL, classes: CLASSES, treasury: TREASURY });
  assert.equal(lineOf(ivo, 'state'), 'Oracle. Scripted: its steps are written out, no model is asked.');
  assert.deepEqual([lineOf(ivo, 'department'), lineOf(ivo, 'lead'), lineOf(ivo, 'leads'), lineOf(ivo, 'class')], ['In no department.', 'Mara', undefined, 'No class chosen.']);
  assert.equal(lineOf(ivo, 'title'), 'No title · Trainee.'); assert.equal(lineOf(ivo, 'open'), 'No open task among the latest listed.');
  assert.match(lineOf(ivo, 'used'), /^0 today \(UTC\), 0 this month \(UTC\), 0 in all\. No price/);
  assert.equal(lineOf(ivo, 'limits'), 'The organization\'s: 100,000 tokens in all, 20,000 used, 80,000 left (part estimated). Its own: 1 tokens a day, 0 used, 1 left.');
  // A lead who left, a lead and a department that are not listed, and a suspended agent.
  const rin = city.recordOf('a5', { state: STATE, personnel: PERSONNEL, classes: CLASSES, treasury: TREASURY });
  assert.deepEqual([lineOf(rin, 'lead'), lineOf(rin, 'department')], ['Sol (no longer on staff)', 'A department that is no longer listed.']);
  assert.match(lineOf(rin, 'may'), /^Level 1, Research and recommendations\. .* Suspended in HR: it is given no work\.$/);
  assert.equal(lineOf(rin, 'used'), 'Nothing on record.'); assert.equal(lineOf(rin, 'limits'), 'The organization\'s: 100,000 tokens in all, 20,000 used, 80,000 left (part estimated).');
  assert.equal(lineOf(city.recordOf('a6', { state: STATE, personnel: PERSONNEL, classes: CLASSES, treasury: TREASURY }), 'lead'), 'A lead that is no longer listed.');
  assert.match(lineOf(city.recordOf('a6', { state: STATE, personnel: PERSONNEL, classes: CLASSES, treasury: TREASURY }), 'limits'), /^Its department's: .* The organization's: /);
  // Parts that were not read are named, and their lines say so instead of saying "none".
  const bare = city.recordOf('a1', { state: STATE });
  assert.deepEqual(bare.unread, ['the HR file', 'the class list', 'the Treasury']);
  for (const key of ['title', 'class', 'may', 'done', 'used', 'limits']) assert.match(lineOf(bare, key), /^Not read: /, key);
  assert.equal(lineOf(bare, 'department'), 'Platform', 'what the state holds is still said');
  const partly = city.recordOf('a1', { state: STATE, personnel: PERSONNEL, classes: CLASSES, treasury: null });
  assert.deepEqual(partly.unread, ['the Treasury']); assert.equal(lineOf(partly, 'title'), lineOf(r, 'title'));
  // Read, with nothing in it for this agent: "nothing on record", never a made-up number.
  const empty = city.recordOf('a1', { state: STATE, personnel: { files: {} }, classes: { catalog: [], members: [] }, treasury: { report: { agents: [] }, limits: [] } });
  assert.deepEqual([empty.unread, lineOf(empty, 'title'), lineOf(empty, 'class'), lineOf(empty, 'may'), lineOf(empty, 'done'), lineOf(empty, 'used'), lineOf(empty, 'limits')],
    [[], 'No HR file for this agent.', 'No class chosen.', 'Nothing on record.', 'Nothing on record.', 'Nothing on record.', 'No limit covers this agent.']);
  // Nobody of that id, or no state at all: no record.
  assert.equal(city.recordOf('zz', { state: STATE, personnel: PERSONNEL }), null); assert.equal(city.recordOf('a1', {}), null); assert.equal(city.recordOf('a1'), null);
});

test('names and titles on the card are cleaned, and no answer of any shape makes the record throw', () => {
  const nasty = 'A\u0007\u202eB\n<img src=x onerror=1>' + 'x'.repeat(300);
  const state = { agents: [{ id: 'a1', name: nasty, profession: nasty, departmentId: 'd', leadId: 'a2', providerLabel: nasty }, { id: 'a2', name: nasty, leadId: 'a1' }], departments: [{ id: 'd', name: nasty }], professions: { [nasty]: nasty }, tasks: [{ agentId: 'a1', status: 'running', title: nasty }] };
  const r = city.recordOf('a1', { state, personnel: { files: { a1: FILE({ title: nasty, rank: { name: nasty }, next: { name: nasty, short: 5 }, autonomy: { level: 2, name: nasty, allows: nasty } }) } }, classes: { catalog: [{ id: 'c', name: nasty, title: nasty }], members: [{ agentId: 'a1', classId: 'c' }] }, treasury: TREASURY });
  for (const l of r.lines) { assert.doesNotMatch(l.text, /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/, l.key); assert.ok(l.text.length < 700, l.key + ' is cut to length'); }
  assert.ok(r.name.length <= 40);
  const junk = [null, undefined, 0, 'x', [], {}, { files: 'x' }, { files: { a1: 7 } }, { files: { a1: { xp: 'x', autonomy: 4, rank: [], next: { short: 'many' } } } }, { catalog: 'x', members: 'y' }, { members: [null, 5, { agentId: 'a1', classId: 7 }] },
    { report: 'x', limits: 'y' }, { report: { agents: [null, { id: 'a1', day: 'x', month: null }] }, limits: [null, 7, { scope: 'agent', ownerId: 'a1' }, { scope: 'agent', ownerId: 'a1', period: 'day', tokens: 'lots', used: NaN, left: -4 }] }];
  let made = 0;
  for (const personnel of junk) for (const classes of junk) for (const treasury of junk) {
    const out = city.recordOf('a1', { state: { agents: [{ id: 'a1', name: 'Mara', leadId: 3, departmentId: {} }], departments: 'x', tasks: [null, 4], formerAgents: 7, professions: 3 }, personnel, classes, treasury });
    assert.ok(out.lines.length >= 9 && out.lines.every((l) => typeof l.text === 'string' && l.text.length > 0 && !/undefined|NaN|\[object/.test(l.text)), JSON.stringify([personnel, classes, treasury]) + ' -> ' + out.lines.map((l) => l.text).join(' | '));
    made++;
  }
  assert.equal(made, junk.length ** 3);
  for (const state of junk) assert.equal(city.recordOf('a1', { state }), null);
});

test('the Treasury\'s line says what is left under the organization\'s limits, or nothing when it has none', () => {
  assert.equal(city.budgetLine(TREASURY), '20,000 of 100,000 tokens in all used, 80,000 left.');
  assert.equal(city.budgetLine({ limits: [{ scope: 'organization', period: 'day', tokens: 100, used: 100, left: 0, reached: true }, { scope: 'organization', period: 'month', tokens: 1000, used: 100, left: 900 }] }), '100 of 100 tokens a day used, 0 left (reached); 100 of 1,000 tokens a month used, 900 left.');
  for (const none of [null, {}, { limits: [] }, { limits: 'x' }, { limits: [{ scope: 'agent', ownerId: 'a1', period: 'day', tokens: 5 }] }]) assert.equal(city.budgetLine(none), null);
});

// ---- the store ----------------------------------------------------------------------------------------
function open(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-citypersons-')); removeLater(dir);
  const db = new DatabaseSync(path.join(dir, 'housing.db'));
  t.after(() => db.close());
  return new CityStore({ db });
}
test('the owner gives an agent a home and clothing: saved with the city, logged, undone, carried by a layout file, and refused when it is not a choice', (t) => {
  const store = open(t);
  let s = store.house('a1', 'central.user-settings');
  assert.deepEqual(s.edits.homes, { a1: 'central.user-settings' });
  s = store.dress('a1', { top: 2, hat: 'cap' });
  assert.deepEqual(s.edits.wear, { a1: { top: 2, hat: 'cap' } });
  s = store.dress('a1', { bottom: 3 });
  assert.deepEqual(s.edits.wear, { a1: { bottom: 3 } }, 'dressing again replaces the choice');
  const revision = s.revision;
  // The same choice again is no change.
  assert.equal(store.dress('a1', { bottom: 3 }).revision, revision); assert.equal(store.house('a1', 'central.user-settings').revision, revision);
  // Refused, with the saved city as it was.
  for (const bad of [() => store.dress('a1', {}), () => store.dress('a1', { top: 9 }), () => store.dress('a1', { hat: 'crown' }), () => store.dress('a1', { top: 1, colour: '#fff' }), () => store.dress('a 1', { top: 1 }), () => store.dress('a1', 'cap'),
    () => store.house('a1', 'no.such-building'), () => store.house('a1', '../x'), () => store.house('../a', 'central.city-hall'), () => store.house('a1', 7)]) assert.throws(bad, Error);
  assert.equal(store.state().revision, revision);
  // The city's log names what was done and to whom.
  assert.deepEqual(store.log(3).map((l) => [l.op, l.target]), [['dress', 'a1'], ['dress', 'a1'], ['house', 'a1']], 'newest first: what was done, and to whom');
  // A layout file carries both, another city takes them from it, and an empty city's file carries neither.
  const layout = JSON.parse(store.export());
  assert.deepEqual([layout.edits.homes, layout.edits.wear], [{ a1: 'central.user-settings' }, { a1: { bottom: 3 } }]);
  const other = open(t), took = other.import(store.export());
  assert.deepEqual([took.edits.homes, took.edits.wear], [{ a1: 'central.user-settings' }, { a1: { bottom: 3 } }]);
  assert.throws(() => other.import(JSON.stringify({ ...layout, edits: { ...layout.edits, wear: { a1: { top: 99 } } } })), /not one of the tops/);
  assert.deepEqual(other.state().edits.wear, { a1: { bottom: 3 } }, 'a refused file changes nothing');
  // Back to the avatar's clothes and the city's housing: the tables are empty again, and undo brings the choice back.
  s = store.dress('a1', null); s = store.house('a1', null);
  assert.deepEqual([s.edits.wear, s.edits.homes], [{}, {}]);
  const bare = JSON.parse(store.export());
  assert.deepEqual([bare.edits.homes, bare.edits.wear], [undefined, undefined], 'a file names only what was changed');
  s = store.undo();
  assert.deepEqual(s.edits.homes, { a1: 'central.user-settings' });
  // A home in a building that is later removed is not an error: the agent lives where the city houses its staff again.
  const placed = store.place({ name: 'A house', type: 'agent_apartment', style: 'brutalist', floors: 2, x: 26, z: 42, w: 20, d: 20 }), mine = placed.edits.buildings.at(-1).id;
  store.house('a2', mine); s = store.remove(mine);
  const people = city.peopleOf(STATE, city.directory(s.seed, s.edits), s.edits.posts, { homes: s.edits.homes, wear: s.edits.wear });
  assert.equal(people.find((p) => p.id === 'a2').homeId, 'agent.staff-tower');
});

// ---- in the window ------------------------------------------------------------------------------------
function open3d({ edits = city.emptyEdits(), state = STATE, fail = [] } = {}) {
  const { document } = parseHTML('<!doctype html><html><body><section id="city-layer" hidden></section><div id="panel"></div></body></html>');
  const said = [], asked = [], moving = [], opened = [];
  const saved = { format: city.FORMAT, seed: SEED, edits, revision: 1, canUndo: false, pluginTypes: [], found: [], counts: { placed: 0, changed: 0, removed: 0 } };
  const layer = document.getElementById('city-layer');
  let prefs = city.normalizePrefs({ passersBy: false, traffic: false });
  const answers = { harnessPersonnel: PERSONNEL, harnessClasses: CLASSES, harnessTreasury: TREASURY };
  const call = async (name, arg) => {
    asked.push(name);
    if (fail.includes(name)) throw Error('closed');
    if (name === 'cityPrefsGet') return prefs;
    if (name === 'cityPrefsSet') { prefs = city.mergePrefs(prefs, arg); return prefs; }
    if (name === 'harnessState') return state;
    if (name === 'serverRoom') return null;
    if (answers[name]) return answers[name];
    return saved;
  };
  const renderer = () => ({ stats: { instances: 0, width: 1, height: 1 }, upload: (mesh, data, n, l) => { if (l === 1 && mesh === 0) moving.push(n); }, draw: () => true });
  const view = cityView({ layer, renderer, call, say: (m) => said.push(m), hasPanel: (id) => id !== 'nope', open: (id) => opened.push(id), finder: () => {}, room: () => {} });
  const key = (k, target = layer.querySelector('.city-canvas')) => { const e = new document.defaultView.Event('keydown', { bubbles: true, cancelable: true }); e.key = k; target.dispatchEvent(e); };
  let clock = 0; const tick = (n = 2) => { for (let i = 0; i < n; i++) view.frame(clock += 100); };
  const prompt = () => { const p = layer.querySelector('.city-use'); return p.hidden ? '' : p.textContent; };
  const card = () => layer.querySelector('.city-person');
  const dd = (k) => card().querySelector(`dd[data-key="${k}"]`)?.textContent;
  return { document, layer, view, said, asked, moving, opened, key, tick, prompt, card, dd };
}
const READS = ['cityPrefsGet', 'cityState', 'harnessState', 'modelFit', 'serverRoom'], RECORD_READS = ['harnessClasses', 'harnessPersonnel', 'harnessTreasury'];

test('in the window an agent in reach is asked about with the use key, and its card shows its record, read then and there', async () => {
  const ui = open3d();
  await ui.view.open(); ui.tick(); await ui.view.readLive();
  // By the door the prompt is the door's; next to Ivo, who stands beside it, it is Ivo's.
  ui.view.goToPerson('a2'); ui.tick();
  assert.match(ui.prompt(), /Enter AI Research Laboratory$/); assert.equal(ui.layer.dataset.near, 'research.research-lab');
  const ivo = ui.view.people().find((p) => p.id === 'a2');
  assert.equal(ui.view.stand(ivo.place.x, ivo.place.z + 0.9), true); ui.tick();
  assert.equal(ui.prompt(), 'E · About Ivo'); assert.equal(ui.layer.dataset.near, 'agent:a2');
  assert.deepEqual([...new Set(ui.asked)].sort(), READS, 'nothing of the record is read until the card is asked for');
  ui.key('e');
  assert.equal(ui.card().hidden, false); assert.equal(ui.card().getAttribute('role'), 'dialog'); assert.equal(ui.layer.dataset.person, 'a2');
  assert.equal(ui.card().querySelector('h3').textContent, 'Ivo · Oracle');
  assert.equal(ui.card().querySelector('.city-person-now').textContent, 'Now: Ivo, Oracle: idle (scripted, not AI).');
  assert.equal(ui.card().querySelectorAll('.city-person-where')[0].textContent, 'Works at AI Research Laboratory. Lives at Staff Residential Tower.'.replace('Staff Residential Tower', at('agent.staff-tower').name));
  assert.equal(ui.card().querySelectorAll('.city-person-where')[1].textContent, 'Dressed as its HR avatar has it.');
  assert.equal(ui.card().querySelector('.city-person-status').textContent, 'Reading the records…'); assert.equal(ui.card().dataset.read, 'reading');
  await new Promise((r) => setTimeout(r, 0)); await new Promise((r) => setTimeout(r, 0));
  assert.equal(ui.card().dataset.read, 'read'); assert.equal(ui.card().querySelector('.city-person-status').textContent, 'From the app\'s records, read just now.');
  assert.deepEqual([ui.dd('department'), ui.dd('lead'), ui.dd('class')], ['In no department.', 'Mara', 'No class chosen.']);
  assert.equal(ui.card().querySelectorAll('dt').length, ui.card().querySelectorAll('dd').length);
  assert.deepEqual(ui.asked.filter((n) => !READS.includes(n)).sort(), RECORD_READS, 'three reads, once each: the HR file, the class list, the Treasury');
  // Escape closes it and the keyboard is the city's again; "HR file" opens the app's own HR screen.
  ui.key('Escape', ui.card());
  assert.equal(ui.card().hidden, true); assert.equal(ui.layer.dataset.person, undefined);
  assert.equal(await ui.view.aboutPerson('a1'), true);
  assert.equal(ui.dd('title'), 'Lead builder · Associate. 40 points short of Senior.');
  assert.match(ui.dd('limits'), /^Its own: 5,000 tokens a day, 1,200 used, 3,800 left\./);
  [...ui.card().querySelectorAll('button')].find((b) => b.textContent === 'HR file').click();
  assert.deepEqual(ui.opened, ['hr']); assert.equal(ui.card().hidden, true);
  // Somebody who is not on staff has no card.
  assert.equal(await ui.view.aboutPerson('zz'), false); assert.equal(ui.card().hidden, true);
  // Inside, a seated agent is asked about the same way where no door or terminal is in reach.
  ui.view.enter(at('technology.dev-studio')); ui.tick();
  const mara = ui.view.people().find((p) => p.id === 'a1');
  assert.equal(mara.place.space, 'room');
  const studio = city.roomOf(SEED, null, at('technology.dev-studio'));
  const spot = [[0, 1], [1, 0], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]].map(([dx, dz]) => [mara.place.x + dx, mara.place.z + dz]).find(([x, z]) => !city.roomSolid(studio, x, z) && !city.roomPoint(studio, x, z));
  assert.ok(spot, 'there is free floor next to Mara with no door or terminal in reach');
  assert.equal(ui.view.stand(...spot), true); ui.tick();
  assert.equal(ui.prompt(), 'E · About Mara'); assert.equal(ui.layer.dataset.near, 'agent:a1');
  ui.key('e'); assert.equal(ui.layer.dataset.person, 'a1');
  // At the room's terminal the prompt stays the terminal's, whoever sits near it.
  const terminal = studio.points.find((p) => p.kind === 'app');
  if (ui.view.stand(terminal.x, terminal.z + 0.8) || ui.view.stand(terminal.x + 0.8, terminal.z) || ui.view.stand(terminal.x - 0.8, terminal.z)) { ui.view.person.close(); ui.tick(); assert.doesNotMatch(ui.prompt(), /About/); }
  // Whatever was opened, the city wrote nothing.
  for (const name of ui.asked) assert.ok([...READS, ...RECORD_READS].includes(name), name + ' was called');
});

test('a read that fails is named on the card, the rest is still shown, and nothing is made up for the gap', async () => {
  const ui = open3d({ fail: ['harnessTreasury', 'harnessClasses'] });
  await ui.view.open(); ui.tick(); await ui.view.readLive();
  await ui.view.aboutPerson('a1');
  assert.equal(ui.card().dataset.read, 'partly');
  assert.equal(ui.card().querySelector('.city-person-status').textContent, 'From the app\'s records. Not read: the class list, the Treasury.');
  assert.equal(ui.dd('title'), 'Lead builder · Associate. 40 points short of Senior.');
  for (const k of ['class', 'used', 'limits']) assert.match(ui.dd(k), /^Not read: /);
  // The agent leaves the staff while its card is open: the card closes with the next reading.
  const roster = { ...STATE, agents: [...ROSTER] }, gone = open3d({ state: roster });
  await gone.view.open(); gone.tick(); await gone.view.readLive();
  await gone.view.aboutPerson('a2'); assert.equal(gone.card().hidden, false);
  roster.agents = ROSTER.filter((a) => a.id !== 'a2');
  await gone.view.readLive();
  assert.equal(gone.card().hidden, true); assert.equal(gone.layer.dataset.person, undefined);
});

test('chosen clothing is drawn and said on the card, a chosen home is where the off-duty agent stands, and the Treasury\'s card says what is left', async () => {
  const edits = city.validEdits({ ...city.emptyEdits(), homes: { a5: 'central.user-settings' }, wear: { a2: { top: 1, bottom: 4, hat: 'cap' } } });
  const plain = open3d(), ui = open3d({ edits });
  for (const u of [plain, ui]) { await u.view.open(); u.tick(); await u.view.readLive(); u.view.goToPerson('a2'); u.tick(3); }
  assert.equal(ui.moving.at(-1), plain.moving.at(-1) + hatBoxes('cap'), 'the cap is two more boxes on Ivo');
  await ui.view.aboutPerson('a2');
  assert.equal(ui.card().querySelectorAll('.city-person-where')[1].textContent, 'Wears, by your choice: brick top, denim trousers, cap.');
  // Rin is off duty and lives at User Settings by the owner's choice: that is the door it stands by, and its card says so.
  assert.equal(ui.view.goToPerson('a5'), true); ui.tick();
  assert.match(ui.said.at(-1), /^Rin, Engineer: off duty\. By the door of User Settings\.$/);
  await ui.view.aboutPerson('a5');
  assert.match(ui.card().querySelectorAll('.city-person-where')[0].textContent, /Lives at User Settings \(your choice\)\.$/);
  assert.match(plain.said.at(-1), /Ivo/); assert.equal(plain.view.goToPerson('a5'), true); assert.match(plain.said.at(-1), new RegExp('By the door of ' + at('agent.staff-tower').name));
  // The Treasury's building card: the limits line arrives after the card opens, from the Treasury's own answer.
  const treasury = at('enterprise.treasury');
  ui.view.showCard(treasury);
  await new Promise((r) => setTimeout(r, 0));
  assert.match(ui.layer.querySelector('.city-card-work').textContent, /Limits: 20,000 of 100,000 tokens in all used, 80,000 left\.$/);
  ui.view.showCard(at('central.city-hall')); await new Promise((r) => setTimeout(r, 0));
  assert.doesNotMatch(ui.layer.querySelector('.city-card-work').textContent, /Limits:/);
  for (const name of ui.asked) assert.ok([...READS, ...RECORD_READS].includes(name), name + ' was called');
});

// ---- City Hall ------------------------------------------------------------------------------------------
test('City Hall dresses an agent and gives it a home through two operations, and its list of people opens the card', async () => {
  const { document } = parseHTML('<!doctype html><html><body></body></html>');
  const node = (tag, text, attrs = {}) => { const n = document.createElement(tag); if (text != null) n.textContent = text; for (const [k, v] of Object.entries(attrs ?? {})) if (v != null) n.setAttribute(k, v); return n; };
  let last = null; const calls = [], said = [];
  const staff = city.peopleOf(STATE, named), edits = city.validEdits({ ...city.emptyEdits(), wear: { a2: { hat: 'beanie' } }, homes: { a2: 'central.user-settings' } });
  const helpers = { call: async (name, ...args) => { calls.push([name, ...args]); return {}; }, act: async (f) => { await f(); }, say: (m) => said.push(m), node, button: (label, run) => { const b = node('button', label); b.addEventListener('click', () => { last = run(); }); return b; },
    row: (...kids) => { const d = node('div'); d.append(...kids); return d; }, text: (t) => node('p', t), box: (...kids) => { const d = node('section'); d.append(...kids); return d; }, city: { here: () => ({ x: 36, z: 52, ahead: { x: 36, z: 49 }, cx: 0, cz: 0, districtId: 'central', core: true, pattern: 'plaza', street: 'road', named: true, parts: [] }), active: () => true, refresh: async () => {} } };
  const el = cityBuild(helpers, { state: { format: city.FORMAT, seed: SEED, edits, revision: 1 }, all: named, staff, models: [] });
  const set = (label, value) => { const s = el.querySelector(`select[aria-label="${label}"]`); assert.ok(s, label); for (const o of s.querySelectorAll('option')) o.toggleAttribute('selected', o.getAttribute('value') === value); };
  const press = async (label) => { const b = [...el.querySelectorAll('button')].find((x) => x.textContent === label); assert.ok(b, label); b.click(); await last; };
  // What is saved is what the lists show.
  assert.equal(el.querySelector('select[aria-label="Hat of Ivo"] option[selected]').getAttribute('value'), 'beanie');
  assert.equal(el.querySelector('select[aria-label="Home of Ivo"] option[selected]').getAttribute('value'), 'central.user-settings');
  assert.equal(el.querySelectorAll('select[aria-label="Top of Mara"] option').length, city.WEAR.tops.length + 1);
  set('Top of Mara', '1'); set('Hat of Mara', 'hard_hat'); await press('Dress Mara');
  assert.deepEqual(calls.at(-1), ['cityWear', 'a1', { top: 1, hat: 'hard_hat' }]); assert.equal(said.at(-1), 'Mara is dressed as you chose.');
  set('Hat of Ivo', ''); await press('Dress Ivo');
  assert.deepEqual(calls.at(-1), ['cityWear', 'a2', null], 'all three "as its avatar" gives the choice back'); assert.equal(said.at(-1), 'Ivo is dressed as its HR avatar again.');
  set('Home of Mara', 'central.city-hall'); await press('Set the home of Mara');
  assert.deepEqual(calls.at(-1), ['cityHome', 'a1', 'central.city-hall']); assert.equal(said.at(-1), `Mara lives at ${at('central.city-hall').name} now.`);
  set('Home of Ivo', ''); await press('Set the home of Ivo');
  assert.deepEqual(calls.at(-1), ['cityHome', 'a2', null]);
  assert.match(el.textContent, /nothing about what the agent is or may do/);
  // The panel's list of people: "About" opens the city and the agent's card.
  const ui = open3d(), did = [];
  await ui.view.open(); ui.tick(); await ui.view.readLive();
  const pnode = (tag, text, attrs = {}) => { const n = ui.document.createElement(tag); if (text != null) n.textContent = text; for (const [k, v] of Object.entries(attrs ?? {})) if (v != null) n.setAttribute(k, v); return n; };
  const pbutton = (label, run) => { const b = pnode('button', label); b.addEventListener('click', () => run()); return b; }, prow = (...kids) => { const d = pnode('div'); d.append(...kids); return d; }, pbox = (...kids) => { const d = pnode('section'); d.append(...kids); return d; };
  const hall = await cityPanel({ call: async (name) => (name === 'cityModels' ? [] : name === 'cityPrefsGet' ? city.normalizePrefs({}) : name === 'harnessState' ? STATE : name === 'serverRoom' ? null : { format: city.FORMAT, seed: SEED, edits: city.emptyEdits(), revision: 1, canUndo: false, pluginTypes: [], found: [], counts: { placed: 0, changed: 0, removed: 0 } }),
    act: (f) => f(), say: () => {}, node: pnode, button: pbutton, row: prow, text: (t) => pnode('p', t), box: pbox, openApp: () => {}, hasPanel: () => true, finder: () => {}, goRoom: () => {},
    city: new Proxy(ui.view, { get: (v, k) => (k === 'aboutPerson' ? (id) => { did.push('about ' + id); return v.aboutPerson(id); } : k === 'open' ? async () => { did.push('open'); } : v[k]) }) });
  const aboutMara = [...hall.querySelectorAll('.city-staff li')].find((li) => li.dataset.agent === 'a1')?.querySelector('button[aria-label="About Mara: its record"]');
  assert.ok(aboutMara, 'City Hall has an About button for every agent');
  aboutMara.click(); await new Promise((r) => setTimeout(r, 0)); await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(did, ['open', 'about a1']); assert.equal(ui.layer.dataset.person, 'a1');
});
