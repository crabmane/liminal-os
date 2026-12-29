'use strict';
// Enterprise District, phase 2a: personnel files. Experience is counted from what the harness
// recorded and nothing else; a rank is a name that grants nothing. The model here is a stand-in
// function handed to the real runner (a test fixture, not inference); scripted runs are labelled.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const providers = require('../src/harness/providers');
const { Multiverse } = require('../src/core/multiverse');
const { exportBackup, restoreBackup } = require('../src/core/backup');
const { Harness } = require('../src/harness');
const { Runner } = require('../src/harness/runner');
const { RANKS, POINTS, STALE } = require('../src/harness/personnel');
const { main } = require('../src/harness/cli');
const { removeLater } = require('./tempdir');

const reply = (over = {}) => ({ text: 'ok', toolCalls: [], model: 'm', usage: { input: 10, output: 5, estimated: false }, ...over });
const write = (file) => reply({ text: '', toolCalls: [{ id: 'c-' + file, name: 'write_file', arguments: { path: file, content: 'hi' } }] });
const until = async (fn, ms = 5000) => { const end = Date.now() + ms; for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) throw Error('timed out'); await new Promise((r) => setTimeout(r, 10)); } };

// A world whose model replies come, in order, from `queue`.
function world(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-personnel-'));
  removeLater(dir);
  const queue = [];
  const h = new Harness(dir);
  // The scripted provider runs as itself; only a model provider is stood in for.
  const r = new Runner(h, { chat: async (config, request) => { if (config.kind === 'scripted') return providers.chat(config, request); if (!queue.length) throw Error('no reply queued'); return queue.shift(); } });
  t.after(() => { try { r.close(); } catch {} try { h.close(); } catch {} });
  const project = h.createProject({ name: 'Garden' });
  const gil = h.createAgent({ name: 'Gil', provider: providers.validate({ kind: 'ollama', model: 'qwen3:8b' }) });
  r.start();
  const task = (agent, title) => h.createTask({ projectId: project.id, agentId: agent.id, title, goal: title });
  return { dir, h, r, queue, project, gil, task };
}

test('experience is counted from finished, approved and checked work; tokens, failures, refusals and scripted runs count for nothing', async (t) => {
  const { h, r, queue, project, gil, task } = world(t);
  assert.deepEqual([h.personnel.file(gil.id).xp.total, h.personnel.file(gil.id).rank.name, h.personnel.file(gil.id).eligible.name], [0, 'Intern', 'Intern']);

  // A finished task.
  queue.push(reply({ usage: { input: 900000, output: 90000, estimated: false } }));
  const first = task(gil, 'Say hello');
  await r.idle();
  assert.equal(h.task(first.id).status, 'done');
  assert.equal(h.personnel.file(gil.id).xp.total, POINTS.task, 'a finished task counts once, however many tokens it used');

  // A write the owner approved, which then succeeded, and the task it belonged to.
  queue.push(write('a.txt'), reply());
  const second = task(gil, 'Write a.txt');
  await until(() => h.approvals().length === 1);
  assert.equal(h.personnel.file(gil.id).xp.total, POINTS.task, 'a write that is only waiting counts for nothing');
  h.decide(h.approvals()[0].id, 'approved');
  await until(() => h.task(second.id).status === 'done');
  assert.deepEqual(h.personnel.file(gil.id).xp.count, { tasks: 2, subtasks: 0, approvedWrites: 1, passedChecks: 0, commendations: 0 });

  // A write the owner denied: no experience for it.
  queue.push(write('b.txt'), reply());
  const third = task(gil, 'Write b.txt');
  await until(() => h.approvals().length === 1);
  h.decide(h.approvals()[0].id, 'denied');
  await until(() => h.task(third.id).status === 'done');
  assert.equal(h.personnel.file(gil.id).xp.count.approvedWrites, 1);

  // A task that fails counts for nothing.
  queue.push(reply({ protocolError: 'broken reply' }));
  const failed = task(gil, 'Break');
  await until(() => ['failed', 'done', 'cancelled'].includes(h.task(failed.id).status));
  const doneSoFar = h.all("SELECT COUNT(*) AS n FROM tasks WHERE agent_id=? AND status='done'", gil.id)[0].n;
  assert.equal(h.personnel.file(gil.id).xp.count.tasks, doneSoFar, 'only tasks the harness recorded as done are counted');

  // A check run for one of the agent's tasks that passed, through the real check runner.
  const check = h.dev.saveCheck(null, { projectId: project.id, name: 'ok', program: 'node', args: ['-e', '0'] });
  const bad = h.dev.saveCheck(null, { projectId: project.id, name: 'bad', program: 'node', args: ['-e', 'process.exit(3)'] });
  await h.dev.startCheck(check.id, { by: 'agent', taskId: second.id }).done;
  await h.dev.startCheck(bad.id, { by: 'agent', taskId: second.id }).done;
  await h.dev.startCheck(check.id, { by: 'user' }).done;
  assert.equal(h.personnel.file(gil.id).xp.count.passedChecks, 1, "a failed check and the owner's own run count for nothing");
  await h.dev.startCheck(check.id, { by: 'agent', taskId: second.id }).done;
  await h.dev.startCheck(check.id, { by: 'agent', taskId: second.id }).done;
  assert.equal(h.personnel.file(gil.id).xp.count.passedChecks, 1, 'running the same passing check again in the same task earns nothing more');

  // A check the owner approved and that passed is a passed check. It is not also an approved write.
  queue.push(reply({ text: '', toolCalls: [{ id: 'rc', name: 'run_check', arguments: { name: 'ok' } }] }), reply());
  const checked = task(gil, 'Run the check');
  await until(() => h.approvals().length === 1);
  h.decide(h.approvals()[0].id, 'approved');
  await until(() => h.task(checked.id).status === 'done');
  assert.deepEqual([h.personnel.file(gil.id).xp.count.approvedWrites, h.personnel.file(gil.id).xp.count.passedChecks], [1, 2]);

  // The scripted provider is not AI: its finished work earns nothing, and the file says so.
  const kit = h.createAgent({ name: 'Kit', provider: { kind: 'scripted', script: [{ say: 'Scripted demo finished.' }] } });
  const demo = task(kit, 'Demo');
  await until(() => h.task(demo.id).status === 'done');
  const kitFile = h.personnel.file(kit.id);
  assert.deepEqual([kitFile.xp.total, kitFile.xp.scriptedTasks, kitFile.scripted], [0, 1, true]);

  const f = h.personnel.file(gil.id);
  assert.deepEqual([f.xp.count.approvedWrites, f.xp.count.passedChecks, f.xp.count.subtasks, f.xp.count.commendations], [1, 2, 0, 0]);
  assert.equal(f.xp.total, f.xp.count.tasks * POINTS.task + 1 * POINTS.approvedWrite + 2 * POINTS.passedCheck);
  assert.deepEqual(Object.keys(h.get('SELECT * FROM agents WHERE id=?', gil.id)).filter((k) => /xp|experience|points/i.test(k)), [], 'experience is not a stored column anyone could edit');
});

test('the owner reviews, titles and promotes; a rank is refused beyond what the work supports, and a stale click is refused', async (t) => {
  const { h, gil } = world(t);
  const p = h.personnel;
  assert.equal(p.setTitle(gil.id, '  Chart Engineer ', 0).title, 'Chart Engineer');
  assert.throws(() => p.setTitle(gil.id, 'Late', 0), new RegExp(STALE));
  assert.throws(() => p.setTitle(gil.id, 'Two\nlines', 1), /job title/);
  assert.throws(() => p.setTitle(gil.id, 'x'.repeat(61), 1), /job title/);
  assert.throws(() => p.setRank(gil.id, 1, 1), /Gil has 0 experience from verified work; Junior Associate needs 50/);

  for (const note of ['Clear notes.', 'Caught a wrong tide table.', 'Asked before overwriting.', 'Tidy commit.']) p.review(gil.id, { rating: 'commended', note });
  p.review(gil.id, { rating: 'corrected', note: 'Dates go first.' });
  p.review(gil.id, { rating: 'noted' });
  let f = p.file(gil.id);
  assert.deepEqual([f.xp.total, f.eligible.name, f.rank.name, f.next.name, f.next.short, f.reviews.length], [4 * POINTS.commendation, 'Junior Associate', 'Intern', 'Associate', 150 - 60, 6]);
  for (const [input, why] of [[{ rating: 'excellent' }, /one of: commended, noted, corrected/], [{ rating: 'commended', xp: 9999 }, /A review has/],
    [{ rating: 'commended', note: 'x'.repeat(1001) }, /review note/], [{ rating: 'commended', taskId: 'nope' }, /not one of this agent/]]) {
    assert.throws(() => p.review(gil.id, input), why, JSON.stringify(input));
  }

  assert.throws(() => p.setRank(gil.id, 2, f.revision), /Associate needs 150/);
  assert.throws(() => p.setRank(gil.id, 10, f.revision), /Choose a rank/);
  assert.throws(() => p.setRank(gil.id, 1.5, f.revision), /Choose a rank/);
  f = p.setRank(gil.id, 1, f.revision);
  assert.equal(f.rank.name, 'Junior Associate');
  assert.throws(() => p.setRank(gil.id, 0, f.revision - 1), new RegExp(STALE));
  assert.equal(p.setRank(gil.id, 0, f.revision).rank.name, 'Intern', 'the owner can move a rank down at any time');

  const log = h.events.list({ limit: 1000 }).filter((e) => e.type.startsWith('hr.'));
  assert.deepEqual(log.map((e) => e.type), ['hr.title', ...Array(6).fill('hr.reviewed'), 'hr.rank', 'hr.rank']);
  assert.deepEqual(log.at(-2).data, { name: 'Gil', from: 0, to: 1, xp: 60 });
  assert.ok(log.every((e) => e.agentId === gil.id));
  assert.deepEqual(RANKS.map((r) => r.name), ['Intern', 'Junior Associate', 'Associate', 'Specialist', 'Senior Specialist', 'Team Lead', 'Department Manager', 'Director', 'Executive', 'Chief Operator']);
});

test('a title, a review and a rank change nothing an agent may do: the next write still waits for the owner', async (t) => {
  const { h, queue, gil, task } = world(t);
  const p = h.personnel;
  const dept = h.createDepartment({ name: 'Charts' });
  h.assignDepartment(gil.id, dept.id);
  const snap = () => JSON.stringify([
    h.all('SELECT id,name,profession,provider,state,department_id,lead_id,fired_at,employment_version,class_id FROM agents ORDER BY id'),
    h.all('SELECT * FROM settings ORDER BY key'), h.all('SELECT * FROM approvals ORDER BY id'), h.all('SELECT * FROM departments ORDER BY id'),
    h.all('SELECT id,budget,status FROM tasks ORDER BY id'), h.all('SELECT * FROM workflows ORDER BY id'), h.all('SELECT * FROM plugins ORDER BY id'),
  ]);
  const before = snap();
  for (let i = 0; i < 4; i++) p.review(gil.id, { rating: 'commended', note: 'Good ' + i });
  p.setTitle(gil.id, 'Chief Everything Officer', p.file(gil.id).revision);
  p.setRank(gil.id, 1, p.file(gil.id).revision);
  assert.equal(snap(), before, 'provider, department, class, settings, approvals, budgets, workflows and plugins are untouched');

  queue.push(write('after-promotion.txt'), reply());
  const job = task(gil, 'Write after promotion');
  await until(() => h.approvals().length === 1);
  assert.equal(h.task(job.id).status, 'approval', 'a promoted agent still cannot write without the owner');
  assert.equal(fs.existsSync(path.join(h.project(h.task(job.id).projectId).workspace, 'after-promotion.txt')), false);
  h.decide(h.approvals()[0].id, 'denied');
  await until(() => h.task(job.id).status === 'done');
});

test('a file survives a restart and dismissal; a former employee is not reviewed or promoted', async (t) => {
  const { dir, h, r } = world(t);
  const lead = h.createAgent({ name: 'Ada', provider: { kind: 'scripted', script: [{ say: 'ok' }] } });
  const ren = h.hr.hire({ leadId: lead.id, name: 'Ren', profession: 'Engineer' }, (x) => x);
  for (let i = 0; i < 4; i++) h.personnel.review(ren.id, { rating: 'commended', note: 'n' + i });
  h.personnel.setTitle(ren.id, 'Field Engineer', h.personnel.file(ren.id).revision);
  const kept = h.personnel.setRank(ren.id, 1, h.personnel.file(ren.id).revision);
  h.hr.fire(h.hr.review(ren.id));
  assert.throws(() => h.personnel.review(ren.id, { rating: 'commended' }), /no longer on staff/);
  assert.throws(() => h.personnel.setRank(ren.id, 0, kept.revision), /no longer on staff/);
  r.close(); h.close();

  const again = new Harness(dir);
  t.after(() => { try { again.close(); } catch {} });
  const f = again.personnel.file(ren.id);
  assert.deepEqual([f.onStaff, f.title, f.rank.name, f.xp.total, f.reviews.length, f.revision], [false, 'Field Engineer', 'Junior Associate', 60, 4, kept.revision]);
  assert.ok(Object.hasOwn(again.personnel.files(), ren.id), 'former staff stay on file');
});

test('a world backup carries personnel files, and values this build would not have written are reset or dropped', (t) => {
  const parent = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'personnel-backup-')));
  const worlds = new Multiverse(path.join(parent, 'source'));
  const open = [];
  t.after(() => { try { for (const x of open) { try { x.close(); } catch {} } worlds.close(); } finally { fs.rmSync(parent, { recursive: true, force: true }); } });
  const mall = worlds.active, h = new Harness(path.join(mall.root, 'harness'));
  open.push(h);
  const ada = h.createAgent({ name: 'Ada', provider: { kind: 'scripted', script: [{ say: 'ok' }] } });
  for (let i = 0; i < 4; i++) h.personnel.review(ada.id, { rating: 'commended', note: 'n' + i });
  h.personnel.setTitle(ada.id, 'Archivist in Chief', h.personnel.file(ada.id).revision);
  h.personnel.setRank(ada.id, 1, h.personnel.file(ada.id).revision);
  h.close();

  const good = exportBackup(mall, parent), out = path.join(parent, 'restored');
  restoreBackup(good.folder, out);
  const a = new Harness(path.join(out, 'harness'));
  open.push(a);
  const f = a.personnel.file(ada.id);
  assert.deepEqual([f.title, f.rank.name, f.xp.total, f.reviews.length], ['Archivist in Chief', 'Junior Associate', 60, 4]);

  const second = exportBackup(mall, fs.mkdtempSync(path.join(parent, 'again-')));
  const file = path.join(second.folder, 'harness', 'harness.db'), db = new DatabaseSync(file);
  try {
    db.prepare('UPDATE agents SET rank=99, title=?, file_revision=-4 WHERE id=?').run('Root\nAdmin', ada.id);
    db.prepare('UPDATE agent_reviews SET note=? WHERE rowid=(SELECT MIN(rowid) FROM agent_reviews)').run('bell\x07');
    db.exec('PRAGMA foreign_keys=OFF');
    db.prepare("INSERT INTO agent_reviews(id,agent_id,rating,note,created_at) VALUES('not-a-uuid',?,1,'',1)").run(ada.id);
    db.prepare("INSERT INTO agent_reviews(id,agent_id,rating,note,created_at) VALUES('44444444-4444-4444-8444-444444444444','55555555-5555-4555-8555-555555555555',1,'',1)").run();
  } finally { db.close(); }
  const data = fs.readFileSync(file), manifest = path.join(second.folder, 'manifest.json'), m = JSON.parse(fs.readFileSync(manifest, 'utf8'));
  Object.assign(m.entries.find((e) => e.file === 'harness/harness.db'), { bytes: data.length, sha256: createHash('sha256').update(data).digest('hex') });
  fs.writeFileSync(manifest, JSON.stringify(m));
  const out2 = path.join(parent, 'restored-2');
  restoreBackup(second.folder, out2);
  const b = new Harness(path.join(out2, 'harness'));
  open.push(b);
  const g = b.personnel.file(ada.id);
  assert.deepEqual([g.title, g.rank.index, g.revision, g.reviews.length, g.xp.total], ['', 0, 0, 3, 45], 'an impossible rank and title are reset; changed and smuggled reviews are gone');
});

test('the command line shows the ladder and a file, and records a title, a review and a rank', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-personnel-cli-'));
  removeLater(dir);
  const run = async (...argv) => { const lines = []; await main(['--dir', dir, ...argv], (x) => lines.push(String(x))); return lines.join('\n'); };
  const script = path.join(dir, 'ada.json');
  fs.writeFileSync(script, JSON.stringify([{ say: 'ok' }]));
  await run('agent', 'add', '--name', 'Ada', '--profession', 'Engineer', '--provider', 'scripted', '--script', script);
  assert.match(await run('hr', 'ranks'), /^0  Intern +0$/m);
  assert.match(await run('hr', 'title', 'ada', '--title', 'Chart Engineer'), /^Ada · Chart Engineer · Intern$/m);
  for (let i = 0; i < 4; i++) await run('hr', 'review', 'ada', 'commended', '--message', 'Good ' + i);
  await assert.rejects(run('hr', 'rank', 'ada', '2'), /Associate needs 150/);
  await assert.rejects(run('hr', 'rank', 'ada', 'boss'), /Choose a rank/);
  const text = await run('hr', 'rank', 'ada', '1');
  assert.match(text, /^Ada · Chart Engineer · Junior Associate$/m);
  assert.match(text, /Experience 60 from verified work: .*commendations 4/);
  assert.match(text, /They change no tool, approval, budget or permission\./);
  assert.equal(JSON.parse(await run('hr', 'file', 'ada', '--json')).rank.index, 1);
  await assert.rejects(run('hr', 'nonsense'), /Use: hr file/);
});

test('review choices are bounded per employee and old linked feedback survives reopen without task contents', t => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-review-history-'));
  removeLater(dir);
  let h=new Harness(dir);
  t.after(()=>h.close());
  const project=h.createProject({name:'Task feedback'});
  const a=h.createAgent({name:'Reviewer A',provider:{kind:'scripted',script:[{say:'ok'}]}});
  const b=h.createAgent({name:'Reviewer B',provider:{kind:'scripted',script:[{say:'ok'}]}});
  const create=(who,title)=>h.createTask({projectId:project.id,agentId:who.id,title,goal:'Private task body'});
  const old=create(a,'Old task');
  h.cancelTask(old.id);
  h.personnel.review(a.id,{rating:'corrected', note:'Check the dates',taskId:old.id});
  for(let i=0;i<55;i++){
    const task=create(a,'New '+i);
    h.cancelTask(task.id);
  }
  const queued=create(a,'Not finished');
  const foreign=create(b,'Other employee');
  h.cancelTask(foreign.id);
  const read=()=>h.personnel.file(a.id);
  assert.equal(read().reviewTasks.length,50);
  assert.ok(read().reviewTasks.every(task=>![old.id,queued.id,foreign.id].includes(task.id)));
  assert.ok(read().reviewTasks.every(task=>Object.keys(task).sort().join(',')==='finishedAt,id,status,title'));
  assert.equal(read().reviews[0].task.title,'Old task');
  assert.equal(read().reviews[0].taskId,old.id);
  assert.throws(()=>h.personnel.review(a.id,{rating:'noted',taskId:foreign.id}),/not one of this agent/);
  const expected=read();
  h.close();h=new Harness(dir);
  assert.deepEqual(read(),expected);
});
