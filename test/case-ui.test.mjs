import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';

const require = createRequire(import.meta.url);
const { tempDir } = require('./tempdir.js');
const { HarnessHub } = require('../src/harness/desktop.js');
const { Colony } = require('../src/core/colony.js');
const { CrewLife } = require('../src/core/crew-life.js');
const { Casebook, caseActions, PLACES } = require('../src/core/casebook.js');

// R5 from the window. This file holds one window test on purpose: an app instance outlives its
// test, so a second window test in the same process could be redrawn by this one.
//
// The optional case is played start to finish from the colony map: a district shows a case step
// only when one waits there, a wrong pick costs nothing, the scene can be stepped, skipped and
// read again, either ending draws its own mark on the map and leaves the route plan alone, and
// the case can be put away, reopened and started over. Real work is counted before and after.
test('The missing Platform 13: played from the map, both endings, put away, reopened and started over', async (t) => {
  keepGlobals(t, 'window', 'document');
  const root = tempDir('liminal-case-ui-');
  const { window } = parseHTML(fs.readFileSync(new URL('../src/ui/index.html', import.meta.url), 'utf8'));
  Object.assign(globalThis, { window, document: window.document });
  window.Element.prototype.focus = function () {};
  const hub = new HarnessHub({ send: () => {} });
  const colony = new Colony(root);
  t.after(() => { hub.closeAll(); colony.close(); });
  const actions = hub.actions(() => ({ id: 'w1', root, paused: false }));
  const harness = hub.open('w1', root, { paused: false }).harness;
  const desk = caseActions(harness, new Casebook(colony.db), new CrewLife(colony.db));
  const calls = [];
  window.mall = {
    call: async (name, ...args) => {
      if (name === 'summary') return { worldId: 'w1', worldLabel: 'W', projects: [], receipts: [], jobs: [], paused: false, events: [] };
      if (Object.hasOwn(desk, name)) { calls.push(name); return desk[name](...args); }
      if (Object.hasOwn(actions, name)) return actions[name](...args);
      throw Error('unexpected ' + name);
    },
    onUpdate: () => {},
    onHarness: () => {},
  };
  const [june] = actions.harnessStarter({ kind: 'scripted' });
  assert.equal(june.name, 'June');
  const work = () => JSON.stringify([harness.agents().map((a) => [a.id, a.state]), harness.tasks().map((x) => [x.id, x.status])]);
  const before = work();

  const { DISTRICTS, ROUTES, planRide, CASE_AT } = await import('../src/ui/colony-map.mjs');
  for (const d of DISTRICTS) assert.deepEqual(PLACES[d.id], [d.n, d.name], 'the case names ' + d.id + ' as the map does');
  const routes = JSON.stringify(ROUTES);

  await import('../src/ui/app.mjs?case');
  const $ = (id) => document.getElementById(id);
  const panel = $('panel'), map = $('mall-map'), notes = $('notice');
  const until = async (ok, label) => { for (let i = 0; i < 400; i++) { if (ok()) return; await new Promise((r) => setTimeout(r, 5)); } assert.fail(label); };
  const btn = (text) => [...panel.querySelectorAll('button')].find((b) => b.textContent === text);
  const acted = async (fn, label) => { const h = panel.querySelector('h2'); fn(); await until(() => panel.querySelector('h2') !== h, label); };
  const strip = (id) => $('district-strip').querySelector('[data-district="' + id + '"]');
  const heading = () => panel.querySelector('h2')?.textContent;
  const mark = () => map.querySelector('[data-colony="case"]');
  const card = () => $('case-card');
  const book = () => panel.querySelector('[data-casebook]');
  // Go to a district on the map and take the case step that waits there.
  const at = (id) => { strip(id).click(); assert.equal(heading(), PLACES[id].join(' ')); };
  const stepAt = async (id, pick = null) => {
    at(id);
    const b = pick ? panel.querySelector('[data-case-pick="' + pick + '"]') : $('case-act');
    assert.ok(b, 'a case step waits at ' + id);
    await acted(() => b.click(), 'step at ' + id);
  };
  const openBook = async () => {
    at('hypernet');
    await acted(() => btn('Casebook').click(), 'casebook opens');
    await until(() => book(), 'casebook page');
    assert.equal(heading(), 'Casebook · the missing Platform 13 (fiction)');
  };

  // Before anything is touched: no mark, and only the booth's district shows a step.
  await until(() => strip('hypernet') && mark(), 'colony map drawn');
  await until(() => calls.includes('caseBook'), 'the casebook is read');
  assert.equal(mark().getAttribute('data-case-mark'), null);
  assert.equal(mark().childNodes.length, 0);
  for (const d of DISTRICTS) { at(d.id); assert.equal(!!card(), d.id === 'hypernet', 'only the booth shows a step: ' + d.id); }
  at('hypernet');
  assert.match(card().textContent, /The missing Platform 13 · fiction/);
  assert.match(card().textContent, /A ticket is waiting at the ticket booth\./);
  assert.match(card().textContent, /an alternate copy\. It has one more platform than the printed directory\./);
  assert.match(panel.textContent, /Optional\. A step changes only the casebook: no task waits for it/);
  assert.equal($('case-act').textContent, 'Take the ticket from the booth');

  // The ticket: taken at 12, placed at 01. The blank strip turns silver.
  await stepAt('hypernet');
  assert.equal(card(), null, 'the booth has nothing more');
  await stepAt('nexus');
  assert.equal(mark().getAttribute('data-case-mark'), 'silver');
  assert.equal(mark().getAttribute('data-system-layer'), null, 'the silver strip belongs to no layer');
  assert.ok(mark().childNodes.length > 0);

  // Three leads open at once, each at its first stop only.
  const waiting = () => DISTRICTS.filter((d) => { at(d.id); return !!card(); }).map((d) => d.id).sort();
  assert.deepEqual(waiting(), ['engineering', 'mall', 'residential']);

  // Where: 07, 09, 11, 04. A wrong poster costs nothing.
  await stepAt('residential');
  assert.match(notes.textContent, /a cinema opposite a station/);
  at('midnight');
  assert.deepEqual([...panel.querySelectorAll('[data-case-pick]')].map((b) => b.getAttribute('data-case-pick')), ['comet', 'train', 'dolphin']);
  assert.equal($('case-act'), null, 'a choice replaces the single step');
  await stepAt('midnight', 'comet');
  assert.equal(notes.textContent, 'Not that one. Nothing is lost; look again.');
  assert.ok(card(), 'the posters are still there');
  await stepAt('midnight', 'train');
  await stepAt('backrooms', 'window');
  await stepAt('archive');
  assert.match(notes.textContent, /a platform fits behind the retaining wall between 08 and 12/);
  // When: 02, 06, 05. How: 03, 10.
  await stepAt('mall');
  await stepAt('industrial', 'mirror');
  await stepAt('observatory', '0013');
  await stepAt('engineering');
  await stepAt('dreamscape', 'board');
  assert.match(notes.textContent, /Board where it rains indoors/);
  assert.deepEqual(waiting(), ['botanical'], 'only the last train is left');

  // The casebook: three leads solved, three things kept, and the way to 08.
  await openBook();
  assert.deepEqual([...book().querySelectorAll('[data-lead]')].map((li) => li.getAttribute('data-lead') + ':' + li.getAttribute('data-solved')), ['where:yes', 'when:yes', 'how:yes']);
  assert.match(book().querySelector('[data-lead="where"]').textContent, /Where · 07 → 09 → 11 → 04 · solved/);
  assert.deepEqual([...book().querySelectorAll('[data-item]')].map((li) => li.textContent.split(':')[0]), ['Map fragment', 'Time stamp', 'Punched ticket']);
  assert.match(book().textContent, /The case reads no files, changes no clocks, shows no fake errors and runs no code\. No task waits for it\./);
  assert.equal(book().querySelector('[data-case-scene]'), null, 'no scene before the ride');
  const to08 = book().querySelector('button[aria-label="Go to 08 Botanical District"]');
  assert.ok(to08);
  to08.click();
  assert.equal(heading(), '08 Botanical District');
  assert.equal($('case-act').textContent, 'Replay closing time');

  // Closing time: the ordinary ride to 12 is boarded and the scene opens in the casebook.
  await acted(() => $('case-act').click(), 'closing time replays');
  await until(() => book()?.querySelector('[data-case-scene]'), 'the scene is in the casebook');
  assert.match(notes.textContent, /The train toward 12 is boarding, and the scene is in the casebook\./);
  const train = map.querySelector('[data-colony="train"]');
  assert.deepEqual([train.getAttribute('data-from'), train.getAttribute('data-to'), train.getAttribute('display')], ['botanical', 'hypernet', null], 'the car on the map is the normal 08 to 12 ride');
  const scene = () => book().querySelector('[data-case-scene]');
  const lines = () => [...scene().querySelectorAll('[data-scene-line]')].map((p) => p.textContent);
  const press = (name) => scene().querySelector('[data-scene="' + name + '"]');
  assert.equal(lines().length, 1, 'the scene starts at its first line');
  if (press('play').textContent === 'Pause') press('play').click();
  assert.match(scene().textContent, /Line 1 of 6 · paused/);
  press('next').click();
  assert.equal(lines().length, 2);
  press('skip').click();
  assert.equal(lines().length, 6);
  assert.match(scene().textContent, /End of the scene\./);
  assert.match(lines()[4], /She has June’s voice\./, 'the first agent’s name is the voice');
  assert.ok(lines().some((l) => /47 seconds/.test(l)));
  assert.ok(press('next').hasAttribute('disabled') && press('skip').hasAttribute('disabled'));
  press('again').click();
  assert.equal(lines().length, 1);
  press('skip').click();
  // Step off the ride: it ends at 12 like any other.
  await acted(() => btn('Back to colony map').click(), 'back to the map');
  assert.ok($('ride-arrive'), 'the ride is still the ordinary one');
  $('ride-arrive').click();
  assert.equal(heading(), '12 Hypernet Transit Hub');
  assert.equal(mark().getAttribute('data-case-mark'), 'silver', 'no ending yet');

  // Either ending draws its own mark, on its own layer, and leaves the route plan alone.
  await openBook();
  assert.equal(lines().length, 6, 'a seen scene is shown whole');
  const ending = (id) => book().querySelector('[data-ending="' + id + '"] button');
  assert.deepEqual(['market', 'garden'].map((id) => ending(id).getAttribute('aria-pressed')), ['false', 'false']);
  await acted(() => ending('market').click(), 'night market');
  await until(() => book(), 'casebook again');
  assert.match(notes.textContent, /night market where residents trade stories\. The direct train still runs 08 to 12/);
  assert.deepEqual([mark().getAttribute('data-case-mark'), mark().getAttribute('data-system-layer')], ['market', 'transit']);
  assert.match(mark().textContent, /13 · NIGHT MARKET/);
  assert.equal(ending('market').getAttribute('aria-pressed'), 'true');
  await acted(() => ending('garden').click(), 'quiet garden');
  await until(() => book(), 'casebook again');
  assert.deepEqual([mark().getAttribute('data-case-mark'), mark().getAttribute('data-system-layer')], ['garden', 'hidden']);
  assert.match(mark().textContent, /PLATFORM 13 · GARDEN/);
  assert.equal(JSON.stringify(ROUTES), routes);
  const plan = planRide('botanical', 'hypernet');
  assert.deepEqual([plan.from, plan.to, plan.stops, plan.legs.length], ['botanical', 'hypernet', 1, 1], 'the direct train still runs 08 to 12');
  assert.equal(DISTRICTS.length, 12, 'Platform 13 is not a district');
  assert.ok(Array.isArray(CASE_AT) && CASE_AT.length === 2);
  // And from the window: board at 08, arrive at 12.
  await acted(() => btn('Back to colony map').click(), 'back to the map');
  at('botanical');
  assert.equal($('case-act').textContent, 'Replay closing time again');
  const to = $('ride-to');
  for (const o of to.querySelectorAll('option')) { if (o.getAttribute('value') === 'hypernet') o.setAttribute('selected', ''); else o.removeAttribute('selected'); }
  to.dispatchEvent(new window.Event('change', { bubbles: true }));
  $('ride-board').click();
  assert.equal(train.getAttribute('data-to'), 'hypernet');
  $('ride-arrive').click();
  assert.equal(heading(), '12 Hypernet Transit Hub');

  // Put away: no step anywhere and no mark. Reopened: everything is as it was.
  await openBook();
  await acted(() => btn('Put the case away').click(), 'put away');
  await until(() => book(), 'casebook again');
  assert.match(book().textContent, /The case is put away\./);
  assert.equal(mark().getAttribute('data-case-mark'), null);
  await acted(() => btn('Back to colony map').click(), 'back to the map');
  assert.deepEqual(waiting(), []);
  await openBook();
  await acted(() => btn('Reopen the case').click(), 'reopened');
  await until(() => book()?.querySelector('[data-ending]'), 'casebook again');
  assert.equal(mark().getAttribute('data-case-mark'), 'garden');
  assert.equal(ending('garden').getAttribute('aria-pressed'), 'true');

  // Starting over asks twice, and erases only the case.
  btn('Start the case over').click();
  assert.match(notes.textContent, /erases only the case/);
  assert.ok(!btn('Keep my progress').hasAttribute('hidden'));
  btn('Keep my progress').click();
  assert.ok(btn('Start the case over'), 'disarmed');
  assert.equal(mark().getAttribute('data-case-mark'), 'garden');
  btn('Start the case over').click();
  await acted(() => btn('Erase the case’s progress').click(), 'started over');
  await until(() => book(), 'casebook again');
  assert.equal(book().querySelector('[data-ticket]').getAttribute('data-ticket'), 'booth');
  assert.deepEqual([...book().querySelectorAll('[data-lead]')].map((li) => li.getAttribute('data-solved')), ['no', 'no', 'no']);
  assert.equal(mark().getAttribute('data-case-mark'), null);
  await acted(() => btn('Back to colony map').click(), 'back to the map');
  assert.deepEqual(waiting(), ['hypernet']);

  assert.equal(work(), before, 'no agent and no task was touched by the case');

  // A separate optional folio is reached from the actual Midnight district. It is off
  // at first, shows no lore and cannot manufacture a completion. Enable explicitly.
  at('midnight');
  await acted(() => btn('Midnight Bureau · fiction').click(), 'Midnight Bureau opens from the district');
  await until(() => book()?.querySelector('[data-midnight-bureau]'), 'folio is shown');
  const folio=()=>book().querySelector('[data-midnight-bureau]');
  assert.match(folio().textContent,/The folio is off/);
  assert.equal(folio().querySelector('[data-bureau-fiction]'),null);
  await acted(()=>btn('Enable fictional folio').click(),'enable folio');
  await until(()=>btn('File latest recorded completion'),'empty filing action');
  btn('File latest recorded completion').click();
  await until(()=>/No recorded completed task/.test(notes.textContent),'no fictitious receipt');
  assert.equal(folio().querySelector('[data-bureau-evidence]'),null);
  assert.equal(work(),before);
  // Now the real offline Harness completes a new scripted (not AI) task.
  const project=harness.createProject({name:'Folio evidence'}),clerk=harness.createAgent({
    name:'Clerk',profession:'Archivist',provider:{kind:'scripted',script:[{say:'Private folio result'}]}});
  const task=harness.createTask({agentId:clerk.id,projectId:project.id,title:'Private title',goal:'Private goal'});
  await until(()=>harness.task(task.id).status==='done','actual local task completes');
  const source=harness.events.list({taskId:task.id}).find(e=>e.type==='task.state'&&e.data.status==='done');
  const authority=()=>JSON.stringify([work(),harness.all('SELECT * FROM events'),harness.all('SELECT * FROM approvals'),harness.all('SELECT * FROM memories')]);
  const saved=authority();
  await acted(()=>btn('File latest recorded completion').click(),'folio filed');
  await until(()=>folio().querySelector('[data-bureau-fiction]'),'fictional account presented');
  const actual=folio().querySelector('[data-bureau-evidence]'),fiction=folio().querySelector('[data-bureau-fiction]');
  assert.match(actual.textContent,new RegExp('Completion event #'+source.id+' · task '+task.id+' · done'));
  assert.match(fiction.textContent,/Fiction ·/);
  assert.doesNotMatch(folio().textContent,/Private title|Private goal|Private folio result/);
  await acted(()=>btn('Examine fictional clue').click(),'clue examined');
  await until(()=>btn('Archive fictional account'),'branch choice');
  await acted(()=>btn('Archive fictional account').click(),'account archived');
  await until(()=>/Bureau files the imagined account/.test(folio().textContent),'resolved fiction');
  const resolved=folio().querySelector('[data-bureau-fiction]').textContent;
  await acted(()=>btn('Put fictional folio away').click(),'folio disabled');
  await until(()=>btn('Enable fictional folio'),'folio is off');
  assert.equal(folio().querySelector('[data-bureau-evidence]'),null);
  assert.equal(folio().querySelector('[data-bureau-fiction]'),null);
  await acted(()=>btn('Enable fictional folio').click(),'resume folio');
  await until(()=>folio().querySelector('[data-bureau-fiction]'),'same fiction visible');
  assert.equal(folio().querySelector('[data-bureau-fiction]').textContent,resolved);
  assert.equal(authority(),saved,'fiction never wrote an event, approval, memory or task');

});
