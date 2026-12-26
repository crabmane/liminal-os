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

// This test has a file of its own on purpose. The app keeps redrawing from harness events for a
// short while after a test ends and finds its elements through the global document, so a second
// window test in the same process can have its crew roster redrawn by the first test's app, with
// buttons that answer to the wrong window. One window per test file keeps them apart.

// M5 management from the window: departments, a priority on each task, the task board with its
// filters and the usage table, all read from the harness. Dispatch is stopped so tasks stay queued.
test('Command Mode manages departments, task priority, the task board and usage', async (t) => {
  keepGlobals(t, 'window', 'document');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-board-'));
  const { window } = parseHTML(fs.readFileSync(new URL('../src/ui/index.html', import.meta.url), 'utf8'));
  Object.assign(globalThis, { window, document: window.document });
  const hub = new HarnessHub({ send: () => {} });
  t.after(() => { hub.closeAll(); fs.rmSync(root, { recursive: true, force: true }); });
  const actions = hub.actions(() => ({ id: 'w2', root, paused: true }));
  window.mall = {
    call: async (name, ...args) => {
      if (name === 'summary') return { worldId: 'w2', worldLabel: 'W', projects: [], receipts: [], jobs: [], paused: true, events: [] };
      if (Object.hasOwn(actions, name)) return actions[name](...args);
      throw Error('unexpected ' + name);
    },
    onUpdate: () => {},
    onHarness: () => {},
  };
  await import('../src/ui/app.mjs?board');
  const until = async (ok, label) => { for (let i = 0; i < 300; i++) { if (ok()) return; await new Promise((r) => setTimeout(r, 5)); } assert.fail(label); };
  const panel = document.getElementById('panel');
  const btn = (text, scope = panel) => [...scope.querySelectorAll('button')].find((b) => b.textContent === text);
  const field = (label, value) => { const el = panel.querySelector(`[aria-label="${label}"]`); el.value = value; el.dispatchEvent(new window.Event('input')); };
  const acted = async (fn, label) => { const h = panel.querySelector('h2'); fn(); await until(() => panel.querySelector('h2') !== h, label); };
  const choose = (label, value) => {
    const sel = panel.querySelector(`[aria-label="${label}"]`);
    sel.querySelector('option[selected]')?.removeAttribute('selected');
    sel.querySelector(`option[value="${value}"]`).selected = true;
    sel.dispatchEvent(new window.Event('change'));
  };
  const queued = () => [...panel.querySelectorAll('[data-column="queued"] [data-task]')].map((li) => li.textContent.split(' · ')[0]);

  actions.harnessStarter({ kind: 'scripted' });
  const id = (name) => actions.harnessState().agents.find((a) => a.name === name).id;
  document.getElementById('command-open').click();
  await until(() => /No departments yet/.test(panel.textContent), 'departments section');
  field('New department name', 'Builders');
  await acted(() => btn('Create department').click(), 'department created');
  await until(() => panel.querySelector('[data-department]'), 'department listed');
  await acted(() => document.querySelector('[aria-label="Open Command Mode for Kit"]').click(), 'Kit selected');
  await until(() => panel.querySelector('[aria-label="Kit department"]'), 'department picker');
  const builders = actions.harnessState().departments[0].id;
  await acted(() => choose('Kit department', builders), 'Kit assigned');
  assert.equal(actions.harnessState().agents.find((a) => a.name === 'Kit').departmentId, builders);
  await until(() => /Builders · Kit/.test(panel.textContent), 'members shown');

  field('New project name', 'Moon garden');
  await acted(() => btn('Create project').click(), 'project created');
  await until(() => panel.querySelector('[aria-label="Task goal"]'), 'task form');
  const queue = async (agent, title, priority) => {
    choose('Task agent', id(agent));
    if (priority) choose('Task priority', priority);
    field('Task title', title);
    field('Task goal', 'Write the colony log.');
    await acted(() => btn('Queue task').click(), title + ' queued');
  };
  await queue('Kit', 'Fence repair', 'low');
  await queue('June', 'Storm shelter', 'high');
  await queue('Moss', 'Star chart');
  await until(() => panel.querySelector('[data-column="queued"]'), 'board');
  assert.match(panel.textContent, /Dispatch is stopped/);
  assert.deepEqual(queued(), ['Storm shelter', 'Star chart', 'Fence repair'], 'highest priority first');
  assert.match(panel.querySelector('[data-column="queued"] h4').textContent, /Queued \(3\)/);

  await acted(() => choose('Priority for Fence repair', 'high'), 'priority raised');
  assert.equal(actions.harnessState().tasks.find((x) => x.title === 'Fence repair').priority, 'high');
  await until(() => queued()[2] !== 'Fence repair', 'board reordered');
  assert.deepEqual(queued().slice(0, 2).sort(), ['Fence repair', 'Storm shelter']);

  await acted(() => choose('Board department', builders), 'board filtered');
  assert.deepEqual(queued(), ['Fence repair'], 'only the Builders department');
  const rows = [...panel.querySelectorAll('table.usage tr')].map((tr) => [...tr.children].map((c) => c.textContent));
  assert.deepEqual(rows.find((r) => r[0] === 'Kit').slice(1, 5), ['1', '0', '0', '1']);
  assert.deepEqual(rows.find((r) => r[0] === 'Department Builders').slice(1, 2), ['1']);
  assert.deepEqual(rows.find((r) => r[0] === 'No department').slice(1, 2), ['2']);

  await acted(() => btn('Remove', panel.querySelector('[data-department]')).click(), 'department removed');
  assert.equal(actions.harnessState().departments.length, 0);
  assert.equal(actions.harnessState().agents.find((a) => a.name === 'Kit').departmentId, null);
  await until(() => queued().length === 3, 'filter dropped with the department');
  const garden=actions.harnessState().projects[0];
  const hotel=actions.harnessProjectCreate({name:'Hotel'});
  const make=(projectId,name)=>actions.harnessWorkflowFromTemplate({projectId,name,agentId:id('Kit'),templateId:'brief-foundry'});
  const one=make(garden.id,'Garden plan'),two=make(hotel.id,'Hotel plan');
  field('Task goal','Keep this draft');
  await acted(()=>panel.querySelector('[data-territory]').click(),'show territory');
  await until(()=>panel.querySelector('[data-project-report]'),'territory detail');
  assert.equal(panel.querySelectorAll('[data-territory]').length,2);
  assert.match(panel.querySelector('[data-project-report]').textContent,/3 queued/);
  assert.equal(panel.querySelector('[aria-label="Task goal"]').value,'Keep this draft');
  await acted(()=>panel.querySelector('[data-territory="'+hotel.id+'"]').click(),'filter to empty territory');
  assert.deepEqual(queued(),[]);
  assert.match(panel.querySelector('[data-project-report]').textContent,/No task history/);
  assert.equal(panel.querySelector('[aria-label="Task project"]').value,garden.id);
  // accept-ui reads the first "#<number>" on the page as a receipt id; the board and usage add none.
  assert.doesNotMatch(panel.querySelector('.task-board').textContent + panel.querySelector('table.usage').textContent, /#\d/);
  btn('View production lines').click();
  await until(()=>panel.querySelector('[data-workflow]'),'filtered plant');
  assert.equal(panel.querySelector('[data-workflow]').dataset.workflow,two.id);
  assert.equal(panel.querySelectorAll('[data-workflow]').length,1);
  await acted(()=>btn('Show all production lines').click(),'all lines');
  await until(()=>panel.querySelector('[data-workflow="'+one.id+'"]'),'restored list');
  assert.equal(actions.harnessState().tasks.length,3);
  assert.equal(actions.harnessWorkflowRuns(null).length,0);
});
