import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';

const require = createRequire(import.meta.url);
const { HarnessHub } = require('../src/harness/desktop.js');
const { Colony } = require('../src/core/colony.js');
const { CrewLife, crewActions } = require('../src/core/crew-life.js');

// R4 from the window: the starter crew of three (scripted here, labelled not AI) is drawn where
// its off-duty routine has it, a card shows the real job record or an explicit idle state, work
// starts wherever the avatar is drawn, and Crew Quarters keeps a saved pairing (a harness record)
// apart from the friendship story (a simulation in the colony save).
test('June, Kit and Moss: routines on the map, the job record on the card, a pairing saved after a completed review, the scene at home', async (t) => {
  keepGlobals(t, 'window', 'document');
  // Off duty reads the device clock: hold it still.
  const getHours = Date.prototype.getHours;
  let hour = 14;
  Date.prototype.getHours = () => hour;
  t.after(() => { Date.prototype.getHours = getHours; });

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-crew-'));
  const { window } = parseHTML(fs.readFileSync(new URL('../src/ui/index.html', import.meta.url), 'utf8'));
  Object.assign(globalThis, { window, document: window.document });
  window.Element.prototype.focus = function () {};
  let listener = () => {};
  const hub = new HarnessHub({ send: (worldId, event) => listener({ worldId, event }) });
  const colony = new Colony(root);
  t.after(() => { hub.closeAll(); colony.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const actions = hub.actions(() => ({ id: 'w1', root, paused: false }));
  const harness = hub.open('w1', root, { paused: false }).harness;
  const crew = crewActions(harness, new CrewLife(colony.db));
  window.mall = {
    call: async (name, ...args) => {
      if (name === 'summary') return { worldId: 'w1', worldLabel: 'W', projects: [], receipts: [], jobs: [], paused: false, events: [] };
      if (Object.hasOwn(crew, name)) return crew[name](...args);
      if (Object.hasOwn(actions, name)) return actions[name](...args);
      throw Error('unexpected ' + name);
    },
    onUpdate: () => {},
    onHarness: (fn) => { listener = fn; },
  };

  const [june, kit, moss] = actions.harnessStarter({ kind: 'scripted' });
  assert.deepEqual([june, kit, moss].map((a) => a.name + ' the ' + a.profession), ['June the Archivist', 'Kit the Engineer', 'Moss the Sentinel']);
  const project = actions.harnessProjectCreate({ name: 'Garden' });

  await import('../src/ui/app.mjs?crew');
  const $ = (id) => document.getElementById(id);
  const panel = $('panel'), map = $('mall-map');
  const until = async (ok, label) => { for (let i = 0; i < 400; i++) { if (ok()) return; await new Promise((r) => setTimeout(r, 5)); } assert.fail(label); };
  const btn = (text) => [...panel.querySelectorAll('button')].find((b) => b.textContent === text);
  const named = (label) => panel.querySelector('button[aria-label="' + label + '"]');
  const acted = async (fn, label) => { const h = panel.querySelector('h2'); fn(); await until(() => panel.querySelector('h2') !== h, label); };
  const strip = (id) => $('district-strip').querySelector('[data-district="' + id + '"]');
  const pawn = (a) => map.querySelector('[data-colony-crew="h:' + a.id + '"]');
  const where = () => [june, kit, moss].map((a) => pawn(a)?.getAttribute('data-in') ?? 'nowhere').join(' ');
  const card = () => $('inspect');
  const fact = (sel) => card().querySelector(sel)?.textContent ?? null;

  // 14:00. June files directories in the Archive, Kit builds a tiny station in Engineering, Moss is home.
  await until(() => pawn(june) && pawn(kit) && pawn(moss), 'three pawns on the colony map');
  assert.equal(where(), 'archive engineering residential');
  assert.match($('crew-roster').textContent, /June.*Archivist · AI agent · idle · scripted, not AI/);
  strip('residential').click();
  assert.match(panel.textContent, /3 crew members · 3 with nothing open · 1 drawn at home/);
  assert.match(panel.textContent, /Crew with nothing open are drawn here unless an off-duty routine has them elsewhere\./);
  assert.ok(btn('Crew Quarters'), 'Residential opens Crew Quarters');

  // Click an avatar: an explicit idle state, and the routine labelled as a simulation.
  $('crew-roster').querySelector('[aria-label="Inspect June"]').click();
  await until(() => card().dataset.kind === 'crew' && fact('[data-job]'), 'the card for June');
  assert.equal(card().querySelector('[data-job]').dataset.job, 'idle');
  assert.equal(fact('[data-job]'), 'Idle: no open task.');
  assert.equal(card().querySelector('[data-off-duty]').dataset.offDuty, 'archive');
  assert.equal(fact('[data-off-duty]'), 'Off duty (simulation): Filing the day’s directories in the Archive.');

  // 23:00, and a review workflow is waiting for finished work. June gets a task while drawn at home:
  // it starts at once, the card shows the real job record, and the routine is gone from it.
  hour = 23;
  const flow = actions.harnessWorkflowFromTemplate({ templateId: 'review-on-done', projectId: project.id, agentId: moss.id });
  actions.harnessWorkflowSave(flow.id, { enabled: true, reviewToken:flow.reviewToken });
  const task = actions.harnessTaskCreate({ agentId: june.id, projectId: project.id, title: 'File the directories', goal: 'File the old shop directories.' });
  await until(() => actions.harnessState().approvals.length === 1, 'June asks to write');
  assert.equal(actions.harnessTask(task.id).task.status, 'approval');
  await until(() => fact('[data-job]') === 'Job: “File the directories” · waiting for your approval', 'the job record on the card');
  assert.equal(card().querySelector('[data-job]').dataset.job, 'open');
  assert.equal(card().querySelector('[data-off-duty]'), null, 'no off-duty line while a job is open');
  await until(() => where() === 'nexus residential botanical', 'June waits for the founder at the Nexus; Moss tends the night flowers; Kit sleeps');

  // Approve June's write; the workflow hands the finished work to Moss; approve the reviewer's write too.
  const approveNext = async (who) => {
    await until(() => actions.harnessState().approvals.some((a) => a.agentId === who.id), who.name + ' asks to write');
    actions.harnessDecide(actions.harnessState().approvals.find((a) => a.agentId === who.id).id, 'approved');
  };
  await approveNext(june);
  await approveNext(moss);
  await until(() => actions.harnessCrew().reviews.length === 1, 'the completed review is on record');
  await until(() => actions.harnessState().tasks.every((x) => x.status === 'done'), 'both tasks done');
  await until(() => fact('[data-job]') === 'Idle: no open task.', 'June is idle again');
  assert.equal(fact('[data-off-duty]'), 'Off duty (simulation): Asleep at home.');

  // Crew Quarters: the real record first, then the pair with its completed review.
  strip('residential').click();
  btn('Crew Quarters').click();
  await until(() => panel.querySelector('[data-pair]'), 'Crew Quarters shows the pair');
  assert.equal(panel.querySelector('h2').textContent, 'Crew Quarters · pairings and off-duty life');
  assert.match(panel.textContent, /Two records, kept apart\. A saved pairing is a real record: a suggestion for future reviews, shown in Command Mode\. It assigns nothing\./);
  const members = [...panel.querySelectorAll('[data-crew-member]')].map((li) => li.textContent);
  assert.equal(members.length, 3);
  assert.match(members.find((m) => /^June/.test(m)), /^June · Archivist · AI agent · scripted, not AIIdle: no open task\. Last: “File the directories” · done\.Off duty \(simulation\): Asleep at home\.$/);
  assert.match(members.find((m) => /^Moss/.test(m)), /Idle: no open task\. Last: “.+” · done\.Off duty \(simulation\): Tending the night-blooming flowers\.$/);
  assert.match(members.find((m) => /^Kit/.test(m)), /Idle: no open task\.Off duty \(simulation\): Asleep at home\.$/, 'Kit has no task on record');
  const pair = () => panel.querySelector('[data-pair]');
  assert.equal(panel.querySelectorAll('[data-pair]').length, 1, 'only the pair with a completed review');
  assert.equal(pair().dataset.saved, 'no');
  assert.match(pair().textContent, /Completed review: Moss reviewed June’s finished work \(“File the directories”\) through /);
  assert.equal(pair().querySelector('[data-bond]'), null, 'no story before the founder pairs them');
  const before = JSON.stringify(actions.harnessState().tasks);
  // The two names are listed in the order of the pair's key, whichever agent was made first.
  const both = pair().querySelector('strong').textContent;
  assert.match(both, /^(June and Moss|Moss and June)$/);

  // Save the pairing: a harness record and an event; a scene at home comes on offer.
  await acted(() => named('Save the pairing of ' + both + ' for future reviews').click(), 'pairing saved');
  assert.equal(pair().dataset.saved, 'yes');
  assert.deepEqual(actions.harnessState().pairings.map((p) => p.names.join(' and ')), [both]);
  assert.match(pair().querySelector('[data-bond]').textContent, /^Simulation · at home · Night flowers on the sill/);
  assert.match(pair().textContent, /A shared scene is on offer\. It is cosmetic and can be skipped\./);
  await acted(() => named('Watch the scene of ' + both).click(), 'scene watched');
  assert.ok(pair().querySelectorAll('[data-scene-line]').length >= 2, 'the scene is told in lines');
  await acted(() => named('Place the decoration of ' + both + ' at home').click(), 'decoration placed');
  assert.match(pair().querySelector('[data-decoration="placed"]').textContent, /^At home: A pot of night-blooming flowers\. /);
  await acted(() => named('Hold the debrief of ' + both).click(), 'debrief held');
  assert.match(pair().querySelector('[data-bench="held"]').textContent, /^Botanical District: A bench by the rain garden\. It faces the station lookout\./);

  // Either record changes without the other.
  await acted(() => named('Remove the pairing of ' + both).click(), 'pairing removed');
  assert.equal(pair().dataset.saved, 'no');
  assert.deepEqual(actions.harnessState().pairings, []);
  assert.ok(pair().querySelector('[data-decoration="placed"]'), 'the friendship stays when the pairing goes');
  await acted(() => named('Save the pairing of ' + both + ' for future reviews').click(), 'pairing saved again');
  assert.ok(pair().querySelector('[data-bench="held"]'), 'saving again keeps the story as it was');
  await acted(() => named('Forget the friendship of ' + both).click(), 'friendship forgotten');
  assert.equal(pair().dataset.saved, 'yes', 'the pairing stays when the friendship goes');
  assert.equal(pair().querySelector('[data-bond]'), null);
  await acted(() => named('Offer a shared scene to ' + both).click(), 'scene offered again');
  assert.match(pair().textContent, /A shared scene is on offer/);
  assert.equal(JSON.stringify(actions.harnessState().tasks), before, 'nothing on this page started, changed or delayed a task');

  // Command Mode shows the saved pairing as a suggestion, and the record of it.
  $('command-open').click();
  await until(() => /Saved pairings, a suggestion for reviews/.test(panel.textContent), 'the pairing hint in Command Mode');
  assert.ok(panel.textContent.includes('Saved pairings, a suggestion for reviews: ' + both + '. Nothing is assigned for you. Change them in Crew Quarters.'));
  assert.ok(panel.textContent.includes('Pairing of ' + both + ' saved (a suggestion for future reviews)'));
  assert.ok(panel.textContent.includes('Pairing of ' + both + ' removed (a suggestion for future reviews)'));
  const types = harness.all('SELECT DISTINCT type FROM events').map((e) => e.type);
  assert.ok(types.includes('crew.pairing'));
  assert.deepEqual(types.filter((x) => /bond|scene|decoration|bench|friend|routine/.test(x)), [], 'the story writes no harness events');
  assert.doesNotMatch(document.body.textContent, /#\d/);
});
