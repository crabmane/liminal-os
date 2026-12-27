'use strict';
// M12: a world backup carries the AI harness (harness.db). A backup is untrusted input, so a
// changed schema or a project folder that is a path is refused, and a restored harness starts
// with nothing armed. Scripted agents here are test fixtures, labelled as such.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { Multiverse } = require('../src/core/multiverse');
const { exportBackup, inspectBackup, restoreBackup } = require('../src/core/backup');
const { Harness } = require('../src/harness');
const { Runner } = require('../src/harness/runner');
const { assignOffice, officeView } = require('../src/harness/office');
const { desktopProvider } = require('../src/harness/desktop');

const scripted = (...script) => ({ kind: 'scripted', script });
const REMOTE = { kind: 'openai-compatible', model: 'm', endpoint: 'https://openrouter.ai/api/v1', remote: true, keyEnv: 'OPENROUTER_API_KEY' };

function setup(t) {
  const parent = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-harness-backup-')));
  const worlds = new Multiverse(path.join(parent, 'source'));
  const closers = [];
  t.after(() => { try { for (const c of closers.reverse()) c(); } finally { worlds.close(); fs.rmSync(parent, { recursive: true, force: true }); } });
  return { parent, mall: worlds.active, closers };
}
async function until(fn, ms = 5000) {
  const end = Date.now() + ms;
  for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) throw Error('timed out'); await new Promise(r => setTimeout(r, 20)); }
}
// A harness with everything armed: a write waiting for approval, a queued remote task, a check,
// a plugin, a scheduled workflow, an active worker and a remembered worker link.
async function armed(t, mall, closers) {
  const h = new Harness(path.join(mall.root, 'harness'));
  closers.push(() => h.close());
  const project = h.createProject({ name: 'Garden' });
  fs.writeFileSync(path.join(project.workspace, 'notes.txt'), 'workspace files are not in a backup');
  const writer = h.createAgent({ name: 'Writer', provider: scripted({ tool: { name: 'write_file', arguments: { path: 'a.txt', content: 'hi' } } }) });
  const remote = h.createAgent({ name: 'Remote', provider: REMOTE });
  const r = new Runner(h);
  r.start();
  const waiting = h.createTask({ projectId: project.id, agentId: writer.id, title: 'Write', goal: 'Write a.txt' });
  await until(() => h.approvals().length === 1);
  r.close();
  const queued = h.createTask({ projectId: project.id, agentId: remote.id, title: 'Remote', goal: 'Say hello' });
  h.dev.saveCheck(null, { projectId: project.id, name: 'test', program: 'node', args: ['-e', '1'] });
  const tally = h.plugins.catalog().find(c => c.catalogId === 'text-tally');
  h.plugins.install(h.plugins.catalogPackage('text-tally'), { digest: tally.digest, source: 'catalog' });
  const wf = h.automation.fromTemplate({ templateId: 'daily-digest', projectId: project.id, agentId: writer.id });
  h.run('UPDATE workflows SET enabled=1, next_run_at=? WHERE id=?', Date.now() + 60000, wf.id);
  h.run("INSERT INTO workers(id,name,status,platform,capabilities,enrolled_at) VALUES('6f1c8f5e-1d2a-4b3c-9d8e-7f6a5b4c3d2e','pi','active','linux-arm64','[]',?)", Date.now());
  h.run("INSERT INTO settings VALUES('workers.listen','{\"host\":\"0.0.0.0\",\"port\":47820}')");
  return { h, project, writer, remote, waiting, queued, wf };
}
function rewrite(folder, edit) {
  const file = path.join(folder, 'harness', 'harness.db');
  const db = new DatabaseSync(file);
  try { edit(db); } finally { db.close(); }
  const bytes = fs.readFileSync(file), manifest = path.join(folder, 'manifest.json');
  const m = JSON.parse(fs.readFileSync(manifest, 'utf8'));
  Object.assign(m.entries.find(e => e.file === 'harness/harness.db'), { bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') });
  fs.writeFileSync(manifest, JSON.stringify(m));
}

test('a world backup carries the harness, and the restored harness starts with nothing armed', async (t) => {
  const { parent, mall, closers } = setup(t);
  const a = await armed(t, mall, closers);
  const events = a.h.events.list({ limit: 1000 }).length;
  const archive = exportBackup(mall, parent);
  assert.ok(inspectBackup(archive.folder).data.has('harness/harness.db'));
  assert.equal(fs.existsSync(path.join(archive.folder, 'harness', 'workspaces')), false, 'workspace files are not copied');

  const out = path.join(parent, 'restored');
  restoreBackup(archive.folder, out);
  const h = new Harness(path.join(out, 'harness'));
  closers.push(() => h.close());
  // History survives.
  assert.deepEqual(h.agents().map(x => x.name).sort(), ['Remote', 'Writer']);
  assert.ok(h.events.list({ limit: 1000 }).length > events);
  // Work in flight is cancelled, and no approval can be used.
  for (const id of [a.waiting.id, a.queued.id]) {
    const task = h.task(id);
    assert.equal(task.status, 'cancelled');
    assert.match(task.error, /Restored from a backup/);
  }
  assert.equal(h.approvals().length, 0);
  assert.equal(h.approvals({ status: 'void' }).length, 1);
  assert.equal(h.get("SELECT COUNT(*) n FROM tool_calls WHERE state NOT IN ('done','error')").n, 0);
  // Checks, plugins and settings are gone, schedules are off, workers are revoked.
  assert.equal(h.dev.checks().length, 0);
  assert.equal(h.plugins.list().length, 0);
  assert.equal(h.get('SELECT COUNT(*) n FROM settings').n, 0);
  assert.deepEqual(h.automation.list().map(w => [w.id, w.enabled]), [[a.wf.id, false]]);
  assert.equal(h.get('SELECT next_run_at FROM workflows WHERE id=?', a.wf.id).next_run_at, null);
  assert.equal(h.get('SELECT status FROM workers').status, 'revoked');
  // The project has an empty workspace of its own.
  const ws = h.project(a.project.id).workspace;
  assert.deepEqual(fs.readdirSync(ws), []);
  if (process.platform !== 'win32') assert.equal(fs.statSync(ws).mode & 0o777, 0o700); // Windows has no POSIX modes
  // A remote endpoint has to be switched on again: the restored agent is refused before any call.
  assert.equal(h.agent(a.remote.id).provider.remote, false);
  const calls = [];
  const r = new Runner(h, { chat: async (config) => { calls.push(config); return { text: 'never' }; } });
  closers.unshift(() => r.close());
  r.start();
  const again = h.createTask({ projectId: a.project.id, agentId: a.remote.id, title: 'Again', goal: 'Say hello' });
  await until(() => h.task(again.id).status === 'failed');
  assert.match(h.task(again.id).error, /allow remote/);
  assert.equal(calls.length, 0);
  const restored = h.events.list({ limit: 1000 }).find(e => e.type === 'harness.restored');
  assert.deepEqual(restored.data, { tasks: 2, approvals: 1, checks: 1, workflows: 1, plugins: 1, workers: 1, agents: 1 });
});

test('a backup whose harness.db was changed is refused, and nothing is restored', async (t) => {
  const { parent, mall, closers } = setup(t);
  const h = new Harness(path.join(mall.root, 'harness'));
  closers.push(() => h.close());
  h.createProject({ name: 'Garden' });
  h.close(); closers.pop();
  const hostile = [
    ['a trigger', /changed schema/, db => db.exec("CREATE TRIGGER evil AFTER UPDATE ON tasks BEGIN DELETE FROM events; END;")],
    ['a view', /changed schema/, db => db.exec('CREATE VIEW peek AS SELECT * FROM agents')],
    ['a table', /changed schema/, db => db.exec('CREATE TABLE extra(x)')],
    ['a changed table', /changed schema/, db => db.exec('ALTER TABLE agents ADD COLUMN extra TEXT')],
    ['a newer schema', /unsupported schema/, db => db.exec('PRAGMA user_version=99')],
    ['no schema', /unsupported schema/, db => db.exec('PRAGMA user_version=0')],
    ['a folder that climbs out', /not a plain name/, db => db.exec("UPDATE projects SET folder='../../escape'")],
    ['an absolute folder', /not a plain name/, db => db.exec("UPDATE projects SET folder='/etc'")],
    ['a dotted folder', /not a plain name/, db => db.exec("UPDATE projects SET folder='..'")],
  ];
  for (const [label, why, edit] of hostile) {
    const archive = exportBackup(mall, parent);
    rewrite(archive.folder, edit);
    assert.throws(() => inspectBackup(archive.folder), why, label);
    const out = path.join(parent, 'out-' + label.replace(/\W+/g, '-'));
    assert.throws(() => restoreBackup(archive.folder, out), why, label);
    assert.equal(fs.existsSync(out), false, label);
  }
  // The same file, untouched, is accepted.
  const clean = exportBackup(mall, parent);
  rewrite(clean.folder, () => {});
  assert.ok(inspectBackup(clean.folder).data.has('harness/harness.db'));
});

test('a stored project folder or provider the app would refuse is refused at use, not only at save', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-harness-guard-'));
  const h = new Harness(dir);
  const calls = [];
  const r = new Runner(h, { chat: async (config) => { calls.push(config); return { text: 'never' }; } });
  t.after(() => { r.close(); h.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const project = h.createProject({ name: 'Garden' });
  const agent = h.createAgent({ name: 'Local', provider: { kind: 'ollama', model: 'qwen3:8b' } });
  h.run('UPDATE agents SET provider=? WHERE id=?', JSON.stringify({ kind: 'ollama', model: 'qwen3:8b', endpoint: 'http://10.0.0.5:11434' }), agent.id);
  r.start();
  const task = h.createTask({ projectId: project.id, agentId: agent.id, title: 'Hello', goal: 'Say hello' });
  await until(() => h.task(task.id).status === 'failed');
  assert.match(h.task(task.id).error, /only allowed for this computer/);
  assert.equal(calls.length, 0, 'the edited endpoint is never called');
  h.run("UPDATE projects SET folder='../outside' WHERE id=?", project.id);
  assert.throws(() => h.project(project.id), /folder name that is not allowed/);
  assert.throws(() => h.createTask({ projectId: project.id, agentId: agent.id, title: 'Again', goal: 'Say hello' }), /folder name that is not allowed/);
});

const OFFICE_KEY='living-hypernet.office.v1';
const occupy=(h,id)=>{
  const v=officeView(h);
  return assignOffice(h,{agentId:id,expectedAgentId:v.employee?.id??null,expectedRevision:v.revision});
};
test('restoring an occupied employee office retains only its canonical data record, not any armed state',async t=>{
  const {parent,mall,closers}=setup(t);
  const a=await armed(t,mall,closers);
  const first=occupy(a.h,a.writer.id);
  // Deliberately place settings that must never be restored. This includes a similarly
  // named key: the code must not broaden the narrowly validated office exception.
  for(const [key,value] of [['theme','night-shift'],['permissions','{"shell":true}'],
    ['living-hypernet.office.v2',JSON.stringify(first)],['living-hypernet.office.v1.permissions','{"approved":true}']])
    a.h.run('INSERT INTO settings(key,value) VALUES(?,?)',key,value);
  const sourceSettings=a.h.all('SELECT key,value FROM settings ORDER BY key');
  const archive=exportBackup(mall,parent);
  const file=path.join(archive.folder,'harness','harness.db'), original=fs.readFileSync(file);
  const restored=restoreBackup(archive.folder,path.join(parent,'office-disarmed'));
  assert.deepEqual(fs.readFileSync(file),original,'archive bytes untouched by restore');
  const h=new Harness(path.join(restored,'harness'));closers.push(()=>h.close());
  const view=officeView(h);
  assert.equal(view.employee.id,a.writer.id);
  assert.equal(view.employee.former,false);
  assert.equal(view.employee.state,'idle');
  assert.equal(view.assignment.assignedAt,first.assignedAt);
  assert.notEqual(view.revision,first.revision,'a restored desk has a fresh revision');
  assert.deepEqual(h.all('SELECT key,value FROM settings').map(x=>x.key),[OFFICE_KEY]);
  assert.deepEqual(JSON.parse(h.get('SELECT value FROM settings WHERE key=?',OFFICE_KEY).value),
    {version:1,agentId:a.writer.id,assignedAt:first.assignedAt,revision:view.revision});
  assert.throws(()=>assignOffice(h,{agentId:a.remote.id,expectedAgentId:a.writer.id,expectedRevision:first.revision}),/office has changed/i);
  assert.deepEqual(h.task(a.waiting.id).status,'cancelled');
  assert.deepEqual(h.task(a.queued.id).status,'cancelled');
  assert.equal(h.approvals().length,0);
  assert.equal(h.approvals({status:'void'}).length,1);
  assert.equal(h.dev.checks().length,0);
  assert.equal(h.plugins.list().length,0);
  assert.equal(h.automation.list().every(w=>!w.enabled),true);
  assert.equal(h.get('SELECT status FROM workers').status,'revoked');
  assert.equal(h.agent(a.remote.id).provider.remote,false);
  assert.equal(h.workers.status().listening,false);
  assert.deepEqual(fs.readdirSync(h.project(a.project.id).workspace),[]);
  // The source world was not disarmed by copying it.
  assert.deepEqual(a.h.all('SELECT key,value FROM settings ORDER BY key'),sourceSettings);
  assert.equal(a.h.task(a.waiting.id).status,'approval');
  assert.equal(a.h.task(a.queued.id).status,'queued');
  assert.equal(a.h.get('SELECT status FROM workers').status,'active');
});

test('an actual completed employee task and its attributed report survive active and former office backup restores',async t=>{
  const {parent,mall,closers}=setup(t);
  const h=new Harness(path.join(mall.root,'harness'));closers.push(()=>h.close());
  const lead=h.createAgent({name:'Lead',profession:'Engineer',provider:desktopProvider({kind:'scripted'})});
  const employee=h.hr.hire({leadId:lead.id,name:'Archivist',profession:'Archivist'},desktopProvider);
  const project=h.createProject({name:'Verified reports'});
  const first=occupy(h,employee.id);
  const r=new Runner(h);closers.push(()=>r.close());r.start();
  const task=h.createTask({agentId:employee.id,projectId:project.id,title:'Office work',goal:'Write the colony log.'});
  const approval=await until(()=>h.approvals().find(a=>a.taskId===task.id));
  const file=path.join(project.workspace,'colony-log.md');
  assert.equal(fs.existsSync(file),false);
  h.decide(approval.id,'approved');
  await until(()=>h.task(task.id).status==='done');
  assert.match(fs.readFileSync(file,'utf8'),/scripted demo \(not AI\)/);
  r.close();
  const history=officeView(h);
  assert.equal(history.ledger.done,1);
  assert.equal(history.ledger.scriptedSteps,3);
  assert.equal(history.memories[0].taskId,task.id);
  const memoryId=history.memories[0].id;
  for(const former of [false,true]){
    if(former)h.hr.fire(h.hr.review(employee.id));
    const archive=exportBackup(mall,parent);
    const restored=restoreBackup(archive.folder,path.join(parent,former?'former-office':'active-office'));
    const next=new Harness(path.join(restored,'harness'));closers.push(()=>next.close());
    const view=officeView(next);
    assert.equal(view.employee.id,employee.id);
    assert.equal(view.employee.former,former);
    assert.equal(view.employee.state,former?'offline':'idle');
    assert.equal(view.assignment.assignedAt,first.assignedAt);
    assert.notEqual(view.revision,first.revision);
    assert.deepEqual(view.ledger,history.ledger);
    assert.deepEqual(view.tasks,history.tasks);
    assert.deepEqual(view.memories,history.memories);
    assert.equal(next.memory.get(memoryId).taskId,task.id);
    assert.equal(next.task(task.id).status,'done');
    assert.equal(fs.existsSync(path.join(next.project(project.id).workspace,'colony-log.md')),false,'workspace files are not restored');
    if(former){
      assert.throws(()=>next.createTask({agentId:employee.id,projectId:project.id,title:'No',goal:'No'}),/no longer on staff/);
      assert.throws(()=>occupy(next,employee.id),/no longer on staff/);
      const rehire=next.hr.rehire(employee.id,next.agent(employee.id).employmentVersion);
      assert.equal(rehire.id,employee.id);
      assert.equal(officeView(next).employee.former,false);
      assert.equal(officeView(next).memories[0].id,memoryId);
      assert.equal(next.tasks().length,1,'rehire does not run anything');
    }
  }
});

test('malformed, newer, orphaned, overlong and vacant office settings in checksummed backups are omitted safely',t=>{
  const {parent,mall,closers}=setup(t);
  const h=new Harness(path.join(mall.root,'harness'));closers.push(()=>h.close());
  const employee=h.createAgent({name:'Archivist',profession:'Archivist',provider:desktopProvider({kind:'scripted'})});
  const first=occupy(h,employee.id);
  h.run('INSERT INTO settings VALUES(?,?)','workers.listen','{"host":"0.0.0.0","port":47820}');
  const values=[
    ['malformed','{'],
    ['non-object','[]'],
    ['newer',JSON.stringify({...first,version:2})],
    ['negative-time',JSON.stringify({...first,assignedAt:-1})],
    ['missing-revision',JSON.stringify({...first,revision:undefined})],
    ['bad-revision',JSON.stringify({...first,revision:'not-a-uuid'})],
    ['extra-permission',JSON.stringify({...first,permissions:['shell']})],
    ['extra-prototype',JSON.stringify({...first,['__proto__']:{approved:true}})],
    ['unknown-employee',JSON.stringify({...first,agentId:'00000000-0000-0000-0000-000000000000'})],
    ['vacant',JSON.stringify({...first,agentId:null})],
    ['oversize',JSON.stringify(first)+' '.repeat(512)],
    ['blob',Buffer.from(JSON.stringify(first))],
  ];
  for(const [label,value] of values){
    const archive=exportBackup(mall,parent);
    rewrite(archive.folder,db=>db.prepare('UPDATE settings SET value=? WHERE key=?').run(value,OFFICE_KEY));
    const file=path.join(archive.folder,'harness','harness.db'), original=fs.readFileSync(file);
    assert.ok(inspectBackup(archive.folder).data.has('harness/harness.db'),label);
    const restored=restoreBackup(archive.folder,path.join(parent,'omitted-'+label));
    const next=new Harness(path.join(restored,'harness'));
    try{
      const view=officeView(next);
      assert.equal(view.assignment,null,label);
      assert.equal(view.revision,null,label);
      assert.equal(next.get('SELECT COUNT(*) n FROM settings').n,0,label);
      assert.equal(next.agent(employee.id).id,employee.id,label);
      assert.equal(next.tasks().length,0,label);
    }finally{next.close();}
    assert.deepEqual(fs.readFileSync(file),original,label+' archive unchanged');
    assert.deepEqual(officeView(h).assignment,first,label+' source office unchanged');
  }
});

const {readCalendar,changeCalendar}=require('../src/harness/calendar');
const CALENDAR_KEY='living-hypernet.calendar.v1';
const start=Date.UTC(2026,11,24,12),end=start+60000;
const calendarAdd=(h,title,expectedRevision=null)=>changeCalendar(h,{op:'create',expectedRevision,title,start,end});

test('checksummed backup restores canonical calendar appointments with a fresh revision and leaves nothing armed',async t=>{
  const {parent,mall,closers}=setup(t);
  const a=await armed(t,mall,closers);
  const first=calendarAdd(a.h,'Review meeting');
  const second=calendarAdd(a.h,'Local planning',first.revision);
  const office=occupy(a.h,a.writer.id);
  for(const key of ['living-hypernet.calendar.v2','living-hypernet.calendar.v1.permissions','calendar.scheduler','credentials'])
    a.h.run('INSERT INTO settings VALUES(?,?)',key,JSON.stringify({enabled:true}));
  const before=a.h.all('SELECT key,value FROM settings ORDER BY key');
  const backup=exportBackup(mall,parent);
  const file=path.join(backup.folder,'harness','harness.db'),bytes=fs.readFileSync(file);
  assert.ok(inspectBackup(backup.folder).data.has('harness/harness.db'));
  const out=restoreBackup(backup.folder,path.join(parent,'calendar-restored'));
  const h=new Harness(path.join(out,'harness'));closers.push(()=>h.close());
  const restored=readCalendar(h);
  assert.deepEqual(restored.events,second.events);
  assert.notEqual(restored.revision,second.revision);
  assert.deepEqual(h.all('SELECT key FROM settings ORDER BY key').map(r=>r.key),[CALENDAR_KEY,OFFICE_KEY]);
  assert.notEqual(officeView(h).revision,office.revision);
  assert.throws(()=>calendarAdd(h,'Stale',second.revision),/calendar changed/i);
  assert.deepEqual(readCalendar(h),restored);
  assert.equal(h.task(a.waiting.id).status,'cancelled');
  assert.equal(h.task(a.queued.id).status,'cancelled');
  assert.equal(h.tasks().length,2);
  assert.equal(h.approvals().length,0);
  assert.equal(h.automation.list().every(w=>!w.enabled),true);
  assert.equal(h.get('SELECT next_run_at FROM workflows WHERE id=?',a.wf.id).next_run_at,null);
  assert.equal(h.plugins.list().length,0);
  assert.equal(h.dev.checks().length,0);
  assert.equal(h.workers.status().listening,false);
  assert.equal(h.get('SELECT status FROM workers').status,'revoked');
  assert.equal(h.agent(a.remote.id).provider.remote,false);
  assert.deepEqual(a.h.all('SELECT key,value FROM settings ORDER BY key'),before);
  assert.deepEqual(fs.readFileSync(file),bytes);
  // Editable new state; a second ordinary reopen keeps the fresh revision.
  const next=calendarAdd(h,'New after restore',restored.revision);
  h.close();closers.pop();
  const reopened=new Harness(path.join(out,'harness'));closers.push(()=>reopened.close());
  assert.deepEqual(readCalendar(reopened),next);
});

test('hostile calendar values are omitted atomically without preserving unrelated settings',t=>{
  const {parent,mall,closers}=setup(t);
  const h=new Harness(path.join(mall.root,'harness'));closers.push(()=>h.close());
  const valid=calendarAdd(h,'Meeting');
  const event=valid.events[0];
  h.run('INSERT INTO settings VALUES(?,?)','living-hypernet.calendar.v1.extra','{"enabled":true}');
  const state=events=>JSON.stringify({...valid,events});
  const bad=[
    ['malformed','{'],['array','[]'],['null','null'],['blob',Buffer.from(JSON.stringify(valid))],
    ['oversize',JSON.stringify(valid)+' '.repeat(100000)],
    ['version',JSON.stringify({...valid,version:2})],
    ['wrong-revision',JSON.stringify({...valid,revision:'none'})],
    ['missing-revision',JSON.stringify({...valid,revision:undefined})],
    ['extra-key',JSON.stringify({...valid,permissions:['shell']})],
    ['prototype-key',JSON.stringify({...valid,['__proto__']:{enabled:true}})],
    ['not-events',JSON.stringify({...valid,events:null})],
    ['bad-event',state([event,null])],
    ['event-extra',state([{...event,command:'anything'}])],
    ['event-missing',state([{...event,end:undefined}])],
    ['duplicate-id',state([event,event])],
    ['many-events',state(Array.from({length:101},()=>event))],
    ['bad-id',state([{...event,id:event.id+'\n'}])],
    ['secret-like',state([{...event,title:'sk-'+'x'.repeat(25)}])],
    ['control',state([{...event,title:'line\nline'}])],
    ['long-title',state([{...event,title:'x'.repeat(121)}])],
    ['timestamp-string',state([{...event,start:String(start)}])],
    ['fractional-time',state([{...event,start:start+1}])],
    ['range',state([{...event,start:Date.UTC(1999,0,1)}])],
    ['inverted',state([{...event,end:start}])],
  ];
  for(const [label,value] of bad){
    const backup=exportBackup(mall,parent);
    rewrite(backup.folder,db=>db.prepare('UPDATE settings SET value=? WHERE key=?').run(value,CALENDAR_KEY));
    const file=path.join(backup.folder,'harness','harness.db'),bytes=fs.readFileSync(file);
    assert.ok(inspectBackup(backup.folder).data.has('harness/harness.db'),label);
    const out=restoreBackup(backup.folder,path.join(parent,'calendar-omitted-'+label));
    const restored=new Harness(path.join(out,'harness'));
    try{
      assert.deepEqual(readCalendar(restored),{version:1,revision:null,events:[]},label);
      assert.equal(restored.get('SELECT COUNT(*) n FROM settings').n,0,label);
      assert.equal(restored.tasks().length,0,label);
    }finally{restored.close();}
    assert.deepEqual(fs.readFileSync(file),bytes,label);
    assert.deepEqual(readCalendar(h),valid,label);
  }
});

test('an explicitly emptied calendar restores an empty versioned record, not an unversioned state',t=>{
  const {parent,mall,closers}=setup(t);
  const h=new Harness(path.join(mall.root,'harness'));closers.push(()=>h.close());
  const first=calendarAdd(h,'Temporary');
  const empty=changeCalendar(h,{op:'remove',expectedRevision:first.revision,id:first.events[0].id});
  const backup=exportBackup(mall,parent);
  const restored=new Harness(path.join(restoreBackup(backup.folder,path.join(parent,'calendar-empty')),'harness'));closers.push(()=>restored.close());
  const view=readCalendar(restored);
  assert.deepEqual(view.events,[]);
  assert.notEqual(view.revision,empty.revision);
  assert.throws(()=>calendarAdd(restored,'Stale',null),/calendar changed/i);
  assert.throws(()=>calendarAdd(restored,'Stale',empty.revision),/calendar changed/i);
});

const {conferenceView,changeConference}=require('../src/harness/conference');
const CONF_PREFIX='living-hypernet.conference.v1.';
const confKey=({projectId,departmentId})=>CONF_PREFIX+projectId+'.'+(departmentId??'all');
const confAdd=(h,scope,text,expectedRevision=null,taskId=null)=>changeConference(h,{op:'create',...scope,expectedRevision,kind:'action',text,taskId,done:true});

test('checksummed fresh restore preserves only canonical scoped conference plans and rotates each revision',async t=>{
  const {parent,mall,closers}=setup(t);
  const a=await armed(t,mall,closers),h=a.h;
  const d=h.createDepartment({name:'Review'}),e=h.createDepartment({name:'Transfer'});h.assignDepartment(a.writer.id,d.id);
  const scope={projectId:a.project.id,departmentId:d.id},all={...scope,departmentId:null},stale={...scope,departmentId:e.id};
  const first=confAdd(h,scope,'Review the pending check',null,a.waiting.id);
  const second=confAdd(h,scope,'Owner annotation',first.revision);
  const init=confAdd(h,all,'Temporary');
  const empty=changeConference(h,{op:'remove',...all,id:init.items[0].id,expectedRevision:init.revision});
  // Valid stored plan which became out of scope after a department transfer.
  h.assignDepartment(a.remote.id,e.id);const transferred=confAdd(h,stale,'Former link',null,a.queued.id);
  h.assignDepartment(a.remote.id,d.id);
  const office=occupy(h,a.writer.id),calendar=calendarAdd(h,'Review meeting');
  h.run('INSERT INTO settings VALUES(?,?)','conference.scheduler','{"enabled":true}');
  const before=h.all('SELECT key,value FROM settings ORDER BY key');
  const backup=exportBackup(mall,parent),file=path.join(backup.folder,'harness','harness.db'),bytes=fs.readFileSync(file);
  const out=restoreBackup(backup.folder,path.join(parent,'conference-restored'));
  const r=new Harness(path.join(out,'harness'));closers.push(()=>r.close());
  const plan=conferenceView(r,scope).plan,blank=conferenceView(r,all).plan;
  assert.deepEqual(plan.items,second.items);
  assert.notEqual(plan.revision,second.revision);
  assert.deepEqual(blank.items,[]);assert.notEqual(blank.revision,empty.revision);
  assert.deepEqual(conferenceView(r,stale).plan.items,[]);
  assert.equal(conferenceView(r,stale).plan.revision,null);
  assert.notEqual(transferred.revision,null);
  assert.throws(()=>confAdd(r,scope,'Stale',second.revision),/conference plan changed/);
  assert.throws(()=>confAdd(r,all,'Stale',null),/conference plan changed/);
  assert.throws(()=>confAdd(r,all,'Stale',empty.revision),/conference plan changed/);
  assert.deepEqual(r.all('SELECT key FROM settings ORDER BY key').map(x=>x.key),[CALENDAR_KEY,confKey(scope),confKey(all),OFFICE_KEY].sort());
  assert.notEqual(officeView(r).revision,office.revision);assert.notEqual(readCalendar(r).revision,calendar.revision);
  assert.equal(r.task(a.waiting.id).status,'cancelled');assert.equal(r.task(a.queued.id).status,'cancelled');
  assert.equal(r.tasks().length,2);assert.equal(r.approvals().length,0);assert.equal(r.approvals({status:'void'}).length,1);
  assert.equal(r.automation.list().every(w=>!w.enabled),true);
  assert.equal(r.get('SELECT next_run_at FROM workflows WHERE id=?',a.wf.id).next_run_at,null);
  assert.equal(r.plugins.list().length,0);assert.equal(r.dev.checks().length,0);
  assert.equal(r.workers.status().listening,false);assert.equal(r.get('SELECT status FROM workers').status,'revoked');
  assert.equal(r.agent(a.remote.id).provider.remote,false);
  assert.deepEqual(h.all('SELECT key,value FROM settings ORDER BY key'),before);assert.deepEqual(fs.readFileSync(file),bytes);
  const next=confAdd(r,scope,'Restored annotation',plan.revision,a.waiting.id);
  r.close();closers.pop();
  const reopened=new Harness(path.join(out,'harness'));closers.push(()=>reopened.close());
  assert.deepEqual(conferenceView(reopened,scope).plan,next);
  assert.equal(reopened.tasks().length,2);assert.equal(reopened.task(a.waiting.id).status,'cancelled');
});

test('hostile conference plans are omitted atomically without preserving extra settings or altering valid unrelated plans',t=>{
  const {parent,mall,closers}=setup(t);
  const h=new Harness(path.join(mall.root,'harness'));closers.push(()=>h.close());
  const p=h.createProject({name:'Conference'}),q=h.createProject({name:'Other'});
  const d=h.createDepartment({name:'One'}),e=h.createDepartment({name:'Two'});
  const a=h.createAgent({name:'Writer',provider:scripted({say:'Unused'})}),b=h.createAgent({name:'Other',provider:scripted({say:'Unused'})});
  h.assignDepartment(a.id,d.id);h.assignDepartment(b.id,e.id);
  const task=h.createTask({projectId:p.id,agentId:a.id,title:'Review',goal:'Wait'}),foreign=h.createTask({projectId:q.id,agentId:a.id,title:'Foreign',goal:'Wait'}),different=h.createTask({projectId:p.id,agentId:b.id,title:'Different',goal:'Wait'});
  const scope={projectId:p.id,departmentId:d.id},other={projectId:q.id,departmentId:null},key=confKey(scope);
  confAdd(h,scope,'Review',null,task.id);
  const valid=JSON.parse(h.get('SELECT value FROM settings WHERE key=?',key).value),item=valid.items[0];
  const keep=confAdd(h,other,'Unrelated valid plan');
  h.run('INSERT INTO settings VALUES(?,?)','conference.privilege','{"enabled":true}');
  const unknown='00000000-0000-0000-0000-000000000000', state=items=>JSON.stringify({...valid,items});
  const bad=[
    ['malformed','{'],['array','[]'],['null','null'],['blob',Buffer.from(JSON.stringify(valid))],['oversize',JSON.stringify(valid)+' '.repeat(100000)],
    ['version',JSON.stringify({...valid,version:2})],['project-mismatch',JSON.stringify({...valid,projectId:q.id})],
    ['department-mismatch',JSON.stringify({...valid,departmentId:e.id})],['wrong-revision',JSON.stringify({...valid,revision:'none'})],
    ['extra-key',JSON.stringify({...valid,permissions:['shell']})],['prototype-key',JSON.stringify({...valid,['__proto__']:{enabled:true}})],
    ['bad-items',state(null)],['bad-item',state([item,null])],['item-extra',state([{...item,execute:true}])],
    ['item-missing',state([{...item,done:undefined}])],['duplicate-id',state([item,item])],['many-items',state(Array.from({length:41},()=>item))],
    ['bad-id',state([{...item,id:item.id+'\n'}])],['secret',state([{...item,text:'sk-'+'x'.repeat(25)}])],['control',state([{...item,text:'line\nline'}])],
    ['long-text',state([{...item,text:'x'.repeat(501)}])],['invalid-kind',state([{...item,kind:'execute'}])],
    ['done-on-agenda',state([{...item,kind:'agenda'}])],['done-string',state([{...item,done:'true'}])],
    ['missing-task',state([{...item,taskId:unknown}])],['wrong-project-task',state([{...item,taskId:foreign.id}])],
    ['wrong-dept-task',state([{...item,taskId:different.id}])],
    ['missing-project',JSON.stringify({...valid,projectId:unknown}),CONF_PREFIX+unknown+'.'+d.id],
    ['missing-department',JSON.stringify({...valid,departmentId:unknown}),CONF_PREFIX+p.id+'.'+unknown],
    ['invalid-key',JSON.stringify(valid),key+'.extra'],['oversize-key',JSON.stringify(valid),key+'x'.repeat(101)],
  ];
  for(const [label,value,badKey=key] of bad){
    const backup=exportBackup(mall,parent);
    rewrite(backup.folder,db=>{db.prepare('DELETE FROM settings WHERE key=?').run(key);db.prepare('INSERT INTO settings VALUES(?,?)').run(badKey,value);});
    const file=path.join(backup.folder,'harness','harness.db'),bytes=fs.readFileSync(file);
    const restored=new Harness(path.join(restoreBackup(backup.folder,path.join(parent,'conference-omitted-'+label)),'harness'));
    try{
      assert.equal(conferenceView(restored,scope).plan.revision,null,label);
      assert.deepEqual(restored.all('SELECT key FROM settings').map(x=>x.key),[confKey(other)],label);
      assert.deepEqual(conferenceView(restored,other).plan.items,keep.items,label);
      assert.equal(restored.tasks().length,3,label);
      assert.equal(restored.task(task.id).status,'cancelled',label);
    }finally{restored.close();}
    assert.deepEqual(fs.readFileSync(file),bytes,label);
    assert.deepEqual(JSON.parse(h.get('SELECT value FROM settings WHERE key=?',key).value),valid,label);
  }
  const backup=exportBackup(mall,parent);
  rewrite(backup.folder,db=>{const insert=db.prepare('INSERT INTO settings VALUES(?,?)');for(let i=0;i<100;i++)insert.run(CONF_PREFIX+'bad-'+i,'{}');});
  const restored=new Harness(path.join(restoreBackup(backup.folder,path.join(parent,'conference-over-cap')),'harness'));
  closers.push(()=>restored.close());assert.equal(restored.get('SELECT COUNT(*) n FROM settings').n,0,'over 100 candidate scopes drops all conference plans');
});
