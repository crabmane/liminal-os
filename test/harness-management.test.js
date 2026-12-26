'use strict';
// M5: departments, task priority (the queue order), the task board and resource use from the
// recorded tasks. Scripted runs here are test fixtures, labelled as such.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { Harness } = require('../src/harness');
const { Runner } = require('../src/harness/runner');
const { MIGRATIONS, migrate } = require('../src/harness/db');
const { routes } = require('../src/harness/api');
const { main } = require('../src/harness/cli');
const { removeLater } = require('./tempdir');

function tmp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-m5-'));
  removeLater(dir);
  return dir;
}
const scripted = (...script) => ({ kind: 'scripted', script });

test('a world made before departments and priority opens with both, its data kept', (t) => {
  const dir = tmp(t);
  // Build the actual schema 2 rather than dropping columns from today's database.
  // This remains an exact pre-departments fixture even when later migrations add data.
  const raw = new DatabaseSync(path.join(dir, 'harness.db'));
  migrate(raw, MIGRATIONS.slice(0, 2));
  raw.exec(`INSERT INTO agents VALUES('a1','Ada','Engineer','{"kind":"scripted","script":[{"say":"x"}]}','{}','idle',1,1);
    INSERT INTO projects VALUES('p1','Old','old',1);
    INSERT INTO tasks(id,project_id,agent_id,depth,title,goal,status,budget,usage,created_at,updated_at)
      VALUES('t1','p1','a1',0,'Old task','g','queued','{}','{}',1,1);`);
  raw.close();
  const h = new Harness(dir);
  t.after(() => h.close());
  assert.equal(h.get('PRAGMA user_version').user_version, MIGRATIONS.length);
  assert.equal(h.task('t1').priority, 'normal');
  assert.equal(h.get('SELECT department_id d FROM agents WHERE id=?', 'a1').d, null);
  assert.deepEqual(h.departments(), []);
  assert.equal(typeof migrate, 'function');
});

test('departments group agents: names unique in any case, at most 12, removal frees the agents', (t) => {
  const h = new Harness(tmp(t));
  t.after(() => h.close());
  const a = h.createAgent({ name: 'Vesper', profession: 'Architect', provider: scripted({ say: 'x' }) });
  const eng = h.createDepartment({ name: 'Engineering' });
  assert.throws(() => h.createDepartment({ name: 'engineering' }), /already exists/);
  assert.throws(() => h.createDepartment({ name: 'X', lead: 'y' }), /Invalid department/);
  assert.equal(h.assignDepartment(a.id, eng.id).departmentId, eng.id);
  assert.equal(h.assignDepartment(a.id, null).departmentId, null);
  assert.throws(() => h.assignDepartment(a.id, '00000000-0000-4000-8000-000000000000'), /No such department/);
  h.assignDepartment(a.id, eng.id);
  for (let i = 1; i < 12; i++) h.createDepartment({ name: 'Team ' + i });
  assert.throws(() => h.createDepartment({ name: 'One more' }), /at most 12 departments/);
  h.removeDepartment(eng.id);
  assert.equal(h.agent(a.id).departmentId, null);
  assert.equal(h.departments().length, 11);
  const kinds = h.events.list({ limit: 100 }).map(e => e.type);
  for (const k of ['department.created', 'agent.department', 'department.removed']) assert.ok(kinds.includes(k), k);
  assert.ok(h.state().departments.every(d => d.name.startsWith('Team ')));
});

test('the queue takes the highest priority first, then the oldest; only queued tasks move', async (t) => {
  const dir = tmp(t);
  // One clock reading for every task, so the order between equal priorities rests on creation order alone.
  const h = new Harness(dir, { now: () => 1_000 }), r = new Runner(h, { concurrency: 1 });
  t.after(() => { r.close(); h.close(); });
  const project = h.createProject({ name: 'Garden' });
  const agent = (name) => h.createAgent({ name, provider: scripted({ say: name + ' done' }) });
  const [a, b, c] = ['Ada', 'Bo', 'Cy'].map(agent);
  const task = (ag, title, priority) => h.createTask({ projectId: project.id, agentId: ag.id, title, goal: 'Say done.', ...(priority ? { priority } : {}) });
  const low = task(a, 'Low', 'low'), normal = task(b, 'Normal'), high = task(c, 'High', 'high');
  assert.deepEqual([low.priority, normal.priority, high.priority], ['low', 'normal', 'high']);
  assert.throws(() => task(a, 'Bad', 'urgent'), /low, normal or high/);
  assert.equal(h.setPriority(normal.id, 'high').priority, 'high');
  r.start();
  await r.idle();
  const order = h.events.list({ limit: 1000 }).filter(e => e.type === 'task.state' && e.data.status === 'running').map(e => h.task(e.taskId).title);
  assert.deepEqual(order, ['Normal', 'High', 'Low']);
  assert.throws(() => h.setPriority(normal.id, 'low'), /Only a queued task/);
  assert.ok(h.events.list({ taskId: normal.id, limit: 100 }).some(e => e.type === 'task.priority' && e.data.priority === 'high'));
});

test('a hand-off keeps its parent\'s priority', (t) => {
  const h = new Harness(tmp(t));
  t.after(() => h.close());
  const project = h.createProject({ name: 'Garden' });
  const ag = h.createAgent({ name: 'Ada', provider: scripted({ say: 'x' }) });
  const parent = h.createTask({ projectId: project.id, agentId: ag.id, title: 'Parent', goal: 'g', priority: 'high' });
  const child = h.createTask({ projectId: project.id, agentId: ag.id, title: 'Child', goal: 'g', parentId: parent.id, priority: 'low' });
  assert.equal(child.priority, 'high');
});

test('the board sorts tasks into columns by recorded state, filtered by project or department', async (t) => {
  const dir = tmp(t);
  const h = new Harness(dir), r = new Runner(h, { concurrency: 2 });
  t.after(() => { r.close(); h.close(); });
  const garden = h.createProject({ name: 'Garden' }), mill = h.createProject({ name: 'Mill' });
  const writer = h.createAgent({ name: 'Rivet', provider: scripted({ tool: { name: 'write_file', arguments: { path: 'a.txt', content: 'hi' } } }, { say: 'wrote it' }) });
  const talker = h.createAgent({ name: 'Lumen', provider: scripted({ say: 'answer' }) });
  const eng = h.createDepartment({ name: 'Engineering' });
  h.assignDepartment(writer.id, eng.id);
  const waits = h.createTask({ projectId: garden.id, agentId: writer.id, title: 'Write', goal: 'g' });
  const ends = h.createTask({ projectId: mill.id, agentId: talker.id, title: 'Answer', goal: 'g' });
  r.start();
  await r.idle();
  const late = h.createTask({ projectId: garden.id, agentId: talker.id, title: 'Later', goal: 'g', priority: 'low' });
  r.stopAll();
  const all = h.board();
  assert.deepEqual(Object.keys(all), ['queued', 'working', 'waiting', 'done', 'stopped']);
  assert.deepEqual(all.waiting.map(x => x.id), [waits.id]);
  assert.deepEqual(all.done.map(x => x.id), [ends.id]);
  assert.deepEqual(all.queued.map(x => x.id), [late.id]);
  assert.deepEqual(Object.values(h.board({ projectId: mill.id })).flat().map(x => x.id), [ends.id]);
  assert.deepEqual(Object.values(h.board({ departmentId: eng.id })).flat().map(x => x.id), [waits.id]);
  h.cancelTask(late.id);
  assert.deepEqual(h.board().stopped.map(x => x.id), [late.id]);
  // Resource use comes from what the tasks recorded.
  const u = h.usage();
  assert.equal(u.agents[talker.id].tasks, 2);
  assert.equal(u.agents[talker.id].done, 1);
  assert.equal(u.agents[talker.id].failed, 1);
  assert.equal(u.departments[eng.id].tasks, 1);
  assert.equal(u.departments[eng.id].open, 1);
  assert.equal(u.departments.none.tasks, 2);
  assert.equal(u.projects[garden.id].tasks, 2);
  const recorded = h.task(ends.id).usage;
  assert.equal(u.projects[mill.id].tokensIn, recorded.tokensIn);
  assert.equal(u.projects[mill.id].steps, recorded.steps);
});

test('the API and the CLI reach departments, priority, the board and usage', async (t) => {
  const dir = tmp(t);
  const h = new Harness(dir), r = new Runner(h);
  let open = true;
  t.after(() => { if (open) { r.close(); h.close(); } });
  const api = routes(h, r);
  const call = (method, p, body) => {
    const url = new URL('http://x/v1/' + p);
    const route = api.find(x => x.method === method && x.path.test(url.pathname));
    assert.ok(route, method + ' ' + p);
    return route.run(url.pathname.match(route.path), body, url);
  };
  const project = h.createProject({ name: 'Garden' });
  const ag = h.createAgent({ name: 'Ada', provider: scripted({ say: 'x' }) });
  const d = call('POST', 'departments', { name: 'Research' });
  assert.equal(call('POST', `agents/${ag.id}/department`, { departmentId: d.id }).departmentId, d.id);
  assert.deepEqual(call('GET', 'departments').map(x => x.name), ['Research']);
  const tk = h.createTask({ projectId: project.id, agentId: ag.id, title: 'Look', goal: 'g' });
  assert.equal(call('POST', `tasks/${tk.id}/priority`, { priority: 'low' }).priority, 'low');
  assert.deepEqual(call('GET', `board?department=${d.id}`).queued.map(x => x.id), [tk.id]);
  assert.equal(call('GET', 'usage').agents[ag.id].tasks, 1);
  call('POST', `departments/${d.id}/remove`);
  assert.deepEqual(call('GET', 'departments'), []);
  r.close(); h.close(); open = false;
  const lines = [];
  const out = (s) => lines.push(s);
  const run = (...args) => main([...args, '--dir', dir], out);
  assert.equal(await run('department', 'add', '--name', 'Ops'), 0);
  assert.equal(await run('assign', '--agent', 'Ada', '--department', 'Ops'), 0);
  assert.equal(await run('priority', tk.id, 'high'), 0);
  assert.equal(await run('board', '--department', 'Ops'), 0);
  assert.equal(await run('usage'), 0);
  const said = lines.join('\n');
  assert.match(said, /Added department Ops\./);
  assert.match(said, /Ada is in Ops\./);
  assert.match(said, /"Look" is now high priority\./);
  assert.match(said, /queued \(1\)\n  [0-9a-f]{8}  high   Look/);
  assert.match(said, /Agents\n  Ada +1 tasks \(0 done\)/);
});

test('project territories count the full ledger, isolate projects and survive reopening', t => {
  const dir = tmp(t);
  let h = new Harness(dir);
  t.after(() => h.close());
  const a = h.createAgent({name:'Driver',profession:'Engineer',provider:scripted({say:'scripted (not AI)'})});
  const p = h.createProject({name:'Loading bay'}), other = h.createProject({name:'Retail'});
  const queue = (id) => h.createTask({projectId:id,agentId:a.id,title:'Pending',goal:'Check'});
  queue(other.id);
  for (let i=0;i<53;i++) queue(p.id);
  assert.ok(!('assigned' in h.usage().projects[p.id]), 'ordinary API usage retains its existing contract');
  const before = h.usage({territories:true}).projects;
  assert.equal(h.state().tasks.length,50);
  assert.equal(before[p.id].queued,53);
  assert.deepEqual(before[p.id].assigned,[a.id]);
  assert.equal(before[other.id].queued,1);
  h.close();
  h = new Harness(dir);
  assert.deepEqual(h.usage({territories:true}).projects,before);
});
