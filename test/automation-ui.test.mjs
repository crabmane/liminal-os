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

// The Automation Plant from the window, against a real harness and runner. The agent is a
// scripted test fixture (labelled); the workflow engine, approvals and archive are real.
test('the Automation Plant makes a workflow, edits a station, runs it, approves, cancels and deletes', async (t) => {
  keepGlobals(t, 'window', 'document');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-auto-'));
  const { window } = parseHTML(fs.readFileSync(new URL('../src/ui/index.html', import.meta.url), 'utf8'));
  Object.assign(globalThis, { window, document: window.document });
  let listener = () => {};
  const hub = new HarnessHub({ send: (worldId, event) => listener({ worldId, event }) });
  t.after(() => { hub.closeAll(); fs.rmSync(root, { recursive: true, force: true }); });
  const actions = hub.actions(() => ({ id: 'w4', root, paused: false }));
  window.mall = {
    call: async (name, ...args) => {
      if (name === 'summary') return { worldId: 'w4', worldLabel: 'W', projects: [], receipts: [], jobs: [], paused: false, events: [] };
      if (Object.hasOwn(actions, name)) return actions[name](...args);
      throw Error('unexpected ' + name);
    },
    onUpdate: () => {},
    onHarness: (fn) => { listener = fn; },
  };
  const project = actions.harnessProjectCreate({ name: 'Moon garden' });
  const { harness } = hub.open('w4', root, { paused: false });
  harness.createAgent({ name: 'Rivet', profession: 'Engineer', provider: { kind: 'scripted', script: [{ say: 'PASS: checked (scripted test fixture)' }] } });
  await import('../src/ui/app.mjs?automation');
  const until = async (ok, label) => { for (let i = 0; i < 400; i++) { if (ok()) return; await new Promise((r) => setTimeout(r, 5)); } assert.fail(label); };
  const panel = document.getElementById('panel');
  const notice = document.getElementById('notice');
  const btn = (text, scope = panel) => [...scope.querySelectorAll('button')].find((b) => b.textContent === text);
  const field = (label, value) => { const el = panel.querySelector(`[aria-label="${label}"]`); el.value = value; el.dispatchEvent(new window.Event('input')); };
  const acted = async (fn, label) => { const h = panel.querySelector('h2'); fn(); await until(() => panel.querySelector('h2') !== h, label); };
  const choose = (label, value) => {
    const sel = panel.querySelector(`[aria-label="${label}"]`);
    sel.querySelector('option[selected]')?.removeAttribute('selected');
    sel.querySelector(`option[value="${value}"]`).selected = true;
    sel.dispatchEvent(new window.Event('change'));
  };
  const flow = () => harness.automation.list()[0];

  document.getElementById('command-open').click();
  await until(() => btn('Open the Automation Plant (0)'), 'Automation Plant button in Command Mode');
  btn('Open the Automation Plant (0)').click();
  await until(() => panel.querySelector('.automation-new'), 'new workflow form');
  assert.equal(panel.querySelector('h2').textContent, 'Automation Plant · agent workflows');
  assert.match(panel.textContent, /No workflows yet/);

  // The picker is the harness's own list, not a copy of it kept in the window.
  const offered = () => [...panel.querySelectorAll('[aria-label="Template"] option')].map((o) => o.value);
  assert.deepEqual(offered(), actions.harnessWorkflowTemplates().map((x) => x.id));
  assert.ok(offered().includes('research-reviewed-intake-v1'));
  choose('Template', 'research-reviewed-intake-v1');
  assert.ok(panel.querySelector('.automation-new').textContent.includes('no external action is part of the recipe'));
  choose('Template', 'release-train');
  field('Workflow name', 'Ship it');
  await acted(() => btn('Create workflow').click(), 'created');
  await until(() => panel.querySelector('[data-open-workflow]'), 'workflow opened');
  assert.equal(flow().name, 'Ship it');
  assert.equal(flow().enabled, true, 'a hand-started template starts switched on');
  assert.equal(panel.querySelectorAll('.wf-station').length, 9);
  assert.equal(panel.querySelectorAll('.automation-col').length, 7, 'test and security share a column');
  assert.match(panel.querySelector('[data-step="approve"]').textContent, /only if “passed” is yes/);

  // A station is edited in place; a goal that quotes a step it does not wait for is refused.
  await acted(() => panel.querySelector('[data-step="plan"]').click(), 'station chosen');
  assert.ok(panel.querySelector('[data-edit-step="plan"]'));
  field('Station goal', 'Plan it.{{steps.archive}}');
  btn('Save station').click();
  await until(() => /is not known here/.test(notice.textContent), 'bad placeholder refused');
  assert.equal(flow().version, 1);
  field('Station goal', 'Write a three-line plan.\n{{input}}');
  await acted(() => btn('Save station').click(), 'station saved');
  assert.equal(flow().steps[1].goal, 'Write a three-line plan.\n{{input}}');
  assert.equal(flow().version, 2);

  // Running it: every agent station becomes a real task; the approval waits for the user.
  field('Run input', 'Ship the greenhouse');
  await acted(() => btn('Run now').click(), 'run started');
  await until(() => harness.automation.waiting().length === 1, 'run reaches the approval');
  await until(() => panel.querySelector('[data-gate]') && panel.querySelector('[data-step="approve"][data-status="waiting"]'), 'gate shown live');
  assert.match(panel.querySelector('[data-gate]').textContent, /Ship it · Your approval/);
  assert.equal(panel.querySelector('[data-step="fixes"]').dataset.status, 'skipped');
  assert.equal(harness.tasks().filter((x) => x.title.startsWith('Ship it · ')).length, 5);
  await acted(() => btn('Approve', panel.querySelector('[data-gate]')).click(), 'approved');
  await until(() => harness.automation.runs()[0].status === 'done', 'run done');
  const archived = harness.memory.list({ scope: 'project', ownerId: project.id, q: '', limit: 10, offset: 0 }).memories;
  assert.ok(archived.some((m) => /Ship it/.test(m.title)), 'the run is archived in project memory');
  // Starting a run opens its details; they follow the run live.
  await until(() => /Research · done/.test(panel.querySelector('[data-run-step="research"]')?.textContent ?? ''), 'run detail');
  assert.ok(btn('Hide', panel.querySelector('.automation-runs')));
  assert.match(panel.querySelector('[data-run-step="research"]').textContent, /Research · done/);
  assert.match(panel.querySelector('[data-open-run]').textContent, /Input: Ship the greenhouse/);

  const floor=panel.querySelector('.production-floor');
  assert.equal(floor.querySelectorAll('[data-machine]').length,9);
  assert.equal(floor.querySelectorAll('[data-from="build"]').length,2);
  assert.equal(floor.querySelectorAll('[data-to="archive"]').length,2);
  assert.equal(floor.querySelectorAll('.moving').length,0);
  assert.match(floor.textContent,/Direct task attempts 5/);
  floor.querySelector('[data-machine="plan"]').dispatchEvent(new window.Event('click'));
  assert.match(floor.querySelector('.plant-inspector').textContent,/scripted \(not AI\)/);
  assert.match(floor.querySelector('.plant-inspector').textContent,/PASS: checked/);

  // When it runs: a schedule, switched off.
  choose('Schedule', 'every');
  field('Minutes between runs', '30');
  await acted(() => btn('Save schedule').click(), 'schedule saved');
  assert.deepEqual(flow().schedule, { every: 30 });
  // A cron expression is saved as written; a bad one is refused with the reason shown, and the saved one stays.
  choose('Schedule', 'cron');
  field('Cron expression', '0 7 * * 1-5');
  await acted(() => btn('Save schedule').click(), 'cron schedule saved');
  assert.deepEqual(flow().schedule, { cron: '0 7 * * 1-5' });
  assert.match(panel.textContent, /on the cron schedule “0 7 \* \* 1-5” \(this computer’s local time\)/);
  choose('Schedule', 'cron');
  field('Cron expression', '61 * * * *');
  btn('Save schedule').click();
  await until(() => /minute field of a cron schedule goes from 0 to 59/.test(notice.textContent), 'the bad cron expression is refused');
  assert.deepEqual(flow().schedule, { cron: '0 7 * * 1-5' });
  await acted(() => btn('Turn off').click(), 'turned off');
  assert.equal(flow().enabled, false);
  assert.ok(btn('Turn on'));

  // Adding and removing a station.
  choose('New station kind', 'approval');
  await acted(() => btn('Add station').click(), 'station added');
  assert.equal(flow().steps.length, 10);
  assert.ok(panel.querySelector('[data-edit-step="approve-2"]'));
  assert.equal(panel.querySelectorAll('[data-machine]').length,9,'old run keeps the original graph');
  assert.equal(panel.querySelector('[data-step="plan"]').dataset.status,'idle','edited workflow has no historic status');
  assert.match(panel.querySelector('.production-floor').textContent,/Saved run layout/);
  const comparison=panel.querySelector('.blueprint-review');
  assert.match(comparison.textContent,/Added · Your approval \(approve-2\)/);
  assert.ok(btn('Save disabled copy',comparison).disabled);
  const count=harness.tasks().length;
  field('Recovered workflow name','Workshop copy');
  await acted(()=>btn('Save disabled copy',comparison).click(),'saved a disabled copy');
  await until(()=>panel.querySelectorAll('[data-workflow]').length===2,'copy appeared');
  const copy=harness.automation.list().find(w=>w.name==='Workshop copy');
  assert.equal(copy.steps.length,9);
  assert.equal(copy.enabled,false);
  assert.equal(copy.lastRun,null);
  assert.equal(harness.tasks().length,count);
  assert.equal(panel.querySelector('[data-open-workflow]').dataset.openWorkflow,flow().id);
  // Links are edited on the station: what it waits for and which branch it belongs to. A circle is refused.
  const tick = (title, on) => { const el = panel.querySelector(`[aria-label="Waits for ${title}"]`); assert.ok(el, title); el.checked = on; el.dispatchEvent(new window.Event('change')); };
  const linked = () => flow().steps.find((s) => s.id === 'approve-2');
  const [planTitle, researchTitle] = ['plan', 'research'].map((id) => flow().steps.find((s) => s.id === id).title);
  tick(planTitle, true); tick(researchTitle, true);
  await acted(() => btn('Save station').click(), 'links saved');
  assert.ok(['plan', 'research'].every((id) => linked().after.includes(id)));
  tick(researchTitle, false);
  await acted(() => btn('Save station').click(), 'link removed');
  assert.equal(linked().after.includes('research'), false);
  const test = flow().steps.find((s) => s.kind === 'condition');
  choose('Runs only if', test.id + ':no');
  await acted(() => btn('Save station').click(), 'branch saved');
  assert.deepEqual(linked().when, { step: test.id, is: 'no' });
  await acted(() => panel.querySelector('[data-step="plan"]').click(), 'first station chosen');
  const version = flow().version;
  tick(linked().title + ' (' + linked().id + ')', true); // two approval stations share this title here
  btn('Save station').click();
  await until(() => /circle|cycle|loop/i.test(notice.textContent), 'a circle is refused: ' + notice.textContent);
  assert.equal(flow().version, version);
  await acted(() => panel.querySelector('[data-step="approve-2"]').click(), 'added station chosen again');
  await acted(() => btn('Remove station').click(), 'station removed');
  assert.equal(flow().steps.length, 9);

  // A second run, cancelled from its details with its open work.
  await acted(() => btn('Run now').click(), 'second run');
  await until(() => harness.automation.waiting().length === 1, 'second run waits');
  const second = harness.automation.runs()[0];
  await until(() => panel.querySelector(`[data-open-run="${second.id}"]`) && btn('Cancel this run'), 'cancel offered');
  await acted(() => btn('Cancel this run').click(), 'cancelled');
  assert.equal(harness.automation.run(second.id).status, 'cancelled');
  assert.equal(harness.automation.waiting().length, 0);

  // A past run is opened from the list by its own button, and shows that run's record.
  const first = harness.automation.runs().find((r) => r.status === 'done');
  const past = () => [...panel.querySelectorAll('.automation-runs button')].filter((b) => b.textContent === 'Details');
  assert.equal(panel.querySelector(`[data-open-run="${first.id}"]`), null, 'not open yet');
  await acted(() => past().at(-1).click(), 'details pressed');
  await until(() => panel.querySelector(`[data-open-run="${first.id}"] [data-run-step="research"]`), 'past run opened');
  assert.match(panel.querySelector(`[data-open-run="${first.id}"]`).textContent, /Input: Ship the greenhouse/);
  assert.match(panel.querySelector('[data-run-step="research"]').textContent, /Research · done/);

  // Deleting takes two steps.
  await acted(() => btn('Delete workflow').click(), 'delete asked');
  assert.match(panel.textContent, /Deleting removes this workflow and its run history/);
  await acted(() => btn('Delete for good').click(), 'deleted');
  assert.deepEqual(harness.automation.list().map(w=>w.id),[copy.id]);
  await acted(()=>btn('Open',panel.querySelector('[data-workflow]')).click(),'opened the copy');
  await acted(()=>btn('Delete workflow').click(),'delete copy asked');
  await acted(()=>btn('Delete for good').click(),'deleted copy');
  assert.equal(harness.automation.list().length,0);
  assert.match(panel.textContent, /No workflows yet/);
});

test('production metrics preserve missing durations and distinguish queued work from running', async () => {
  const { stationState, lineStats } = await import('../src/ui/production-floor.mjs');
  assert.equal(lineStats([]).averageMs, null);
  assert.deepEqual(lineStats([{status:'failed'},{status:'cancelled'},{status:'running'},
    {status:'done',startedAt:10,finishedAt:80},{status:'done',startedAt:50,finishedAt:40}]),
    {total:5,done:2,failed:1,cancelled:1,averageMs:70});
  assert.equal(stationState({status:'pending',retryAt:0}), 'retry');
  assert.equal(stationState({kind:'agent',status:'running',taskId:'t',attempts:[{id:'t',status:'queued'}]}), 'queued');
});

test('station comparison ignores run data and describes changes without exposing goals',async()=>{
  const {compareStations}=await import('../src/ui/automation-panel.mjs');
  const step={id:'route',kind:'agent',title:'Dispatch',after:['gate'],goal:'private prompt',agentId:'one'};
  assert.deepEqual(compareStations([{...step,taskId:'t',output:'private report',status:'done'}],[step]),[]);
  const changes=compareStations([step,{id:'old',kind:'archive',title:'Vault',after:['route']}],
    [{...step,agentId:'two',goal:'new private prompt',after:[]},{id:'hold',kind:'approval',title:'Release',after:['route']}]);
  assert.deepEqual(changes,['Changed · Dispatch (route) · connections, agent, goal','Removed · Vault (old)','Added · Release (hold)']);
});
