'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {tempDir}=require('./tempdir');
const {Harness}=require('../src/harness');
const {HarnessHub}=require('../src/harness/desktop');
const {workforceRoster,workforceView}=require('../src/harness/workforce');
const provider={kind:'scripted',script:[{say:'Not executed synthetic fixture'}]};
const query=(projectId=null,department='all',employeeId=null)=>({projectId,department,employeeId});
const row=(view,id)=>view.entries.find(a=>a.id===id);

test('actual scoped SQLite workload counts survive transfer, cancellation and restart without execution or private task data',()=>{
  const root=tempDir('liminal-workforce-');
  let h=new Harness(root);
  const a=h.createAgent({name:'Engineer',profession:'Engineer',provider});
  const b=h.createAgent({name:'Researcher',profession:'Archivist',provider});
  const c=h.createAgent({name:'No tasks',profession:'Sentinel',provider});
  const d=h.hr.hire({leadId:a.id,name:'Former assistant',profession:'Archivist'},p=>p);
  const e=h.createAgent({name:'Offline',profession:'Engineer',provider});
  const f=h.createAgent({name:'Other project',profession:'Engineer',provider});
  const unknown=h.createAgent({name:'Uncertain worker',profession:'Engineer',provider});
  const dep=h.createDepartment({name:'Engineering'}),other=h.createDepartment({name:'Research'});
  h.assignDepartment(a.id,dep.id);h.assignDepartment(b.id,dep.id);h.assignDepartment(d.id,dep.id);
  h.assignDepartment(f.id,other.id);
  const p=h.createProject({name:'Owner project'}),p2=h.createProject({name:'Other project'});
  const make=(agent,project,status)=>{
    const t=h.createTask({agentId:agent.id,projectId:project.id,title:'PRIVATE TITLE '+status,goal:'PRIVATE GOAL not to be returned'});
    if(status==='running'||status==='approval'||status==='waiting')h.setStatus(t.id,status);
    if(status==='done'||status==='failed')h.finish(t.id,status,{result:status==='done'?'PRIVATE RESULT':null,error:status==='failed'?'PRIVATE ERROR':null});
    if(status==='cancelled')h.cancelTask(t.id);
    return t;
  };
  const running=make(a,p,'running');make(a,p,'queued');make(a,p,'done');make(a,p,'failed');
  make(a,p2,'running');const blocked=make(b,p,'approval');make(b,p,'waiting');
  make(d,p,'queued');h.hr.fire(h.hr.review(d.id));
  make(e,p,'queued');h.agentState(e.id,'offline');
  make(f,p2,'running');h.agentState(f.id,'working');h.agentState(unknown.id,'working');
  const before=h.get('SELECT COUNT(*) n FROM events').n;
  const scopes=workforceRoster(h);assert.deepEqual(scopes.projects.map(v=>v.id).sort(),[p.id,p2.id].sort());
  const whole=workforceView(h,query());
  assert.equal(row(whole,a.id).category,'active');
  assert.deepEqual(row(whole,a.id).counts,{queued:1,running:2,approval:0,waiting:0,done:1,failed:1,cancelled:0});
  assert.equal(row(whole,b.id).category,'blocked');
  assert.equal(row(whole,c.id).category,'idle');
  assert.equal(row(whole,d.id).category,'unavailable');assert.equal(row(whole,d.id).counts.cancelled,1);
  assert.equal(row(whole,e.id).category,'unavailable');assert.equal(row(whole,e.id).counts.queued,1);
  assert.equal(row(whole,unknown.id).category,'unknown');
  assert.equal(whole.schedule,null);
  const scoped=workforceView(h,query(p.id,dep.id));
  assert.deepEqual(scoped.entries.map(x=>x.id).sort(),[a.id,b.id,d.id].sort());
  assert.equal(row(scoped,a.id).counts.running,1);
  assert.equal(row(scoped,a.id).state,null);
  const scopedAll=workforceView(h,query(p.id));
  assert.equal(row(scopedAll,f.id).category,'no-scoped-work');assert.equal(row(scopedAll,f.id).counts.running,0);
  assert.equal(row(scopedAll,f.id).state,null);
  assert.equal(row(scopedAll,c.id).category,'no-scoped-work');
  assert.equal(h.get('SELECT COUNT(*) n FROM events').n,before,'reads never emitted events');
  const payload=JSON.stringify([scopes,whole,scoped]);
  assert.doesNotMatch(payload,/PRIVATE TITLE|PRIVATE GOAL|PRIVATE RESULT|PRIVATE ERROR|provider|workspaces|scripted/);
  h.assignDepartment(a.id,other.id);
  assert.equal(row(workforceView(h,query(p.id,dep.id)),a.id),undefined);
  assert.equal(row(workforceView(h,query(p.id,other.id)),a.id).counts.running,1);
  assert.deepEqual(workforceView(h,query(p.id,'all',a.id)).entries.map(x=>x.id),[a.id]);
  h.assignDepartment(a.id,null);
  assert.equal(row(workforceView(h,query(p.id,'unassigned')),a.id).counts.running,1);
  h.cancelTask(running.id);h.cancelTask(blocked.id);
  assert.equal(row(workforceView(h,query(p.id)),a.id).counts.running,0);
  assert.equal(row(workforceView(h,query(p.id)),a.id).category,'queued');
  assert.equal(row(workforceView(h,query(p.id)),b.id).counts.approval,0);
  assert.equal(row(workforceView(h,query(p.id)),b.id).counts.waiting,1);
  h.close();h=new Harness(root);
  // Harness recovery actually returns interrupted 'running' tasks to queued.
  const reopened=workforceView(h,query(p2.id));
  assert.equal(row(reopened,f.id).counts.running,0);
  assert.equal(row(reopened,f.id).counts.queued,1);
  assert.equal(row(reopened,f.id).category,'queued');
  assert.equal(row(workforceView(h,query(p.id)),a.id).counts.cancelled,1);
  for(const bad of [null,{},query('foreign'),query(null,'foreign'),query(null,'all','foreign'),{...query(),root:'/outside'}])assert.throws(()=>workforceView(h,bad));
  h.run("UPDATE tasks SET status='bad' WHERE id=?",running.id);
  assert.throws(()=>workforceView(h,query(p.id)),/status is unknown/);
  h.run("UPDATE tasks SET status='cancelled' WHERE id=?",running.id);
  // SQLite permits NULL for the historical TEXT PRIMARY KEY. Actual matched
  // malformed rows must refuse instead of vanishing from COUNT(nullable id).
  for(const badId of [null,Buffer.alloc(36,97),'bad-task-id','12345678-1234-1234-1234-1234567890AB']){
    for(const status of ['queued','unknown']){
      h.run(`INSERT INTO tasks(id,project_id,agent_id,title,goal,status,budget,usage,created_at,updated_at)
        SELECT ?,project_id,agent_id,title,goal,?,budget,usage,created_at,updated_at FROM tasks WHERE id=?`,badId,status,running.id);
      assert.throws(()=>workforceView(h,query(p.id,'all',a.id)),/task references are invalid/);
      assert.doesNotThrow(()=>workforceView(h,query(p2.id)));
      if(badId===null)h.run('DELETE FROM tasks WHERE id IS NULL');
      else h.run('DELETE FROM tasks WHERE id=?',badId);
    }
  }
  h.run('UPDATE tasks SET status=? WHERE id=?',Buffer.from('queued'),running.id);
  assert.throws(()=>workforceView(h,query(p.id)),/status is unknown/);
  h.run("UPDATE tasks SET status='cancelled' WHERE id=?",running.id);

  // Synthetic corrupted historical database: matched foreign references
  // invalidate the review, never silently drop an assigned row.
  h.db.exec('PRAGMA foreign_keys=OFF');
  for(const column of ['agent_id','project_id','parent_id']){
    const original=h.get('SELECT '+column+' value FROM tasks WHERE id=?',running.id).value;
    for(const malformed of ['12345678-1234-1234-1234-1234567890ab',Buffer.alloc(36,97)]){
      h.run('UPDATE tasks SET '+column+'=? WHERE id=?',malformed,running.id);
      assert.throws(()=>workforceView(h,query()),/task references are invalid/);
      h.run('UPDATE tasks SET '+column+'=? WHERE id=?',original,running.id);
    }
  }
  h.db.exec('PRAGMA foreign_keys=ON');
  h.run("UPDATE agents SET name=? WHERE id=?",Buffer.alloc(1024,88),a.id);
  assert.throws(()=>workforceView(h,query(p.id)),/roster is invalid/);
  h.run("UPDATE agents SET name=? WHERE id=?",a.name,a.id);
  // Existing task-card board caps at 500. Actual complete scoped counts
  // include 505 synthetic queued rows without reading their private prose.
  for(let i=0;i<505;i++)make(c,p,'queued');
  const bulk=workforceView(h,query(p.id,'all',c.id));
  assert.equal(bulk.entries[0].counts.queued,505);
  assert.equal(bulk.totals.queued,505);
  assert.equal(h.board({projectId:p.id}).queued.length<=500,true);
  h.close();
});

test('desktop workload reads require existing exact selected world instance and never open a runner',()=>{
  const hub=new HarnessHub();
  const a={id:'A',root:tempDir('liminal-workforce-a-'),paused:true},b={id:'B',root:tempDir('liminal-workforce-b-'),paused:true};
  let selected=a;const api=hub.actions(()=>selected);
  assert.match(api.harnessWorkforceRoster().reason,/no open harness/);assert.equal(hub.worlds.size,0);
  assert.throws(()=>api.harnessWorkforceRoster('/foreign'));
  assert.throws(()=>api.harnessWorkforceView('A','foreign',query(),'/foreign'));
  hub.open(a.id,a.root,{paused:true});
  const r=api.harnessWorkforceRoster();assert.equal(r.worldId,'A');
  assert.equal(api.harnessWorkforceView(r.worldId,r.scope,query()).entries.length,0);
  selected=b;
  assert.throws(()=>api.harnessWorkforceView(r.worldId,r.scope,query()),/scope changed/);
  assert.equal(hub.worlds.has('B'),false);
  hub.open(b.id,b.root,{paused:true});
  const next=api.harnessWorkforceRoster();assert.equal(next.worldId,'B');assert.notEqual(next.scope,r.scope);
  assert.throws(()=>api.harnessWorkforceView(next.worldId,r.scope,query()),/scope changed/);
  selected=a;hub.close(a.id);hub.open(a.id,a.root,{paused:true});
  assert.throws(()=>api.harnessWorkforceView(r.worldId,r.scope,query()),/scope changed/);
  hub.closeAll();
});
