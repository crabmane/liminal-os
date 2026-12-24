import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';

const require = createRequire(import.meta.url);
const { HarnessHub } = require('../src/harness/desktop.js');
const { tempDir } = require('./tempdir.js');
const { LayoutStore } = require('../src/core/layout.js');
const { ConstructionStore } = require('../src/core/construction.js');
const until = async (ok, label) => {
  for(let i=0;i<400;i++){const v=ok();if(v)return v;await new Promise(r=>setTimeout(r,5));}
  assert.fail(label);
};

test('physical Engineering office selects one existing employee, a real approved file task reports into memory and ledger, all persist after restart', async (t)=>{
  keepGlobals(t,'window','document');
  const root=tempDir('liminal-hypernet-');
  const { window }=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
  Object.assign(globalThis,{window,document:window.document});
  window.Element.prototype.focus=function(){};
  let listener=()=>{};
  let hub=new HarnessHub({send:(worldId,event)=>listener({worldId,event})});
  const world={id:'living-office',root,paused:false};
  const layout=new LayoutStore(root), construction=new ConstructionStore(layout);
  construction.build('after-hours',[0,1],{kind:'command_office'});
  let actions=hub.actions(()=>world);
  t.after(()=>{hub.closeAll();layout.close();});
  const lead=actions.harnessAgentCreate({name:'Director',profession:'Engineer',provider:{kind:'scripted'}});
  const employee=actions.harnessHire({leadId:lead.id,name:'Rae',profession:'Archivist'});
  const department=actions.harnessDepartmentCreate({name:'Archive Authority'});
  actions.harnessAssign(employee.id,department.id);
  const project=actions.harnessProjectCreate({name:'Office project'});
  const outside=actions.harnessProjectCreate({name:'Other project'});
  const unrelated=actions.harnessTaskCreate({agentId:lead.id,projectId:outside.id,title:'Private other task',goal:'Create the other file.'});
  await until(()=>actions.harnessState().approvals.find(a=>a.taskId===unrelated.id),'other task approval');
  actions.harnessDecide(actions.harnessState().approvals.find(a=>a.taskId===unrelated.id).id,'approved');
  await until(()=>actions.harnessTask(unrelated.id).task.status==='done','other task done');
  window.mall={
    call:async(name,...args)=>{
      if(name==='summary')return {worldId:world.id,worldLabel:'W',projects:[],receipts:[],jobs:[],paused:false,events:[]};
      if(name==='buildings')return construction.list(...args);
      if(Object.hasOwn(actions,name))return actions[name](...args);
      throw Error('unexpected '+name);
    },
    onUpdate:()=>{},onHarness:fn=>{listener=fn;},
  };
  await import('../src/ui/app.mjs?employee-office');
  const panel=document.getElementById('panel');
  const btn=label=>[...panel.querySelectorAll('button')].find(b=>b.textContent===label);
  const choose=(label,value)=>{
    const el=panel.querySelector('[aria-label="'+label+'"]');
    el.querySelector('option[selected]')?.removeAttribute('selected');
    el.querySelector('option[value="'+value+'"]').selected=true;
    el.dispatchEvent(new window.Event('change'));
  };
  const field=(label,value)=>{const el=panel.querySelector('[aria-label="'+label+'"]');el.value=value;el.dispatchEvent(new window.Event('input'));};
  const enterOffice=async()=>{
    document.getElementById('district-strip').querySelector('[data-district="engineering"]').click();
    btn('Employee Office').click();
    await until(()=>panel.querySelector('.employee-office'),'office terminal from Engineering District');
  };
  await until(()=>document.querySelector('[data-district="engineering"]'),'district rendered');
  await enterOffice();
  assert.match(panel.textContent,/desk is vacant/);
  assert.equal(actions.harnessOffice().employee,null);
  choose('Office employee',employee.id);
  btn('Assign employee to office').click();
  await until(()=>panel.textContent.includes('Rae · Archivist')&&panel.textContent.includes('Archive Authority'),'assigned office');
  assert.equal(actions.harnessOffice().ledger.tasks,0,'assigning a desk never queues work');
  assert.doesNotMatch(panel.textContent,/Private other task/);
  assert.throws(()=>actions.harnessOfficeAssign({agentId:lead.id,expectedAgentId:null,expectedRevision:null}),/office has changed/i);
  assert.throws(()=>actions.harnessOfficeAssign({agentId:employee.id,expectedAgentId:employee.id,expectedRevision:actions.harnessOffice().revision,permissions:['shell']}),/current office roster/);
  assert.throws(()=>actions.harnessOfficeAssign({agentId:'00000000-0000-0000-0000-000000000000',expectedAgentId:employee.id,expectedRevision:actions.harnessOffice().revision}),/No such agent/);
  assert.equal(actions.harnessOffice().employee.id,employee.id);
  btn('Open assigned employee in Command Mode').click();
  await until(()=>panel.querySelector('[aria-label="Task goal"]'),'Command Mode task form');
  assert.equal(panel.querySelector('[aria-label="Task agent"]').value,employee.id,'the correct employee preselected');
  choose('Task project',project.id);
  field('Task title','Verified office report');
  field('Task goal','Write the colony log.');
  btn('Queue task').click();
  await until(()=>btn('Approve this write'),'real exact write approval');
  const output=path.join(root,'harness','workspaces',project.folder,'colony-log.md');
  assert.equal(fs.existsSync(output),false,'no file before approving');
  assert.match(panel.textContent,/Rae wants to write file/);
  btn('Approve this write').click();
  await until(()=>actions.harnessState().tasks.find(x=>x.title==='Verified office report')?.status==='done','actual task finished');
  assert.match(fs.readFileSync(output,'utf8'),/scripted demo \(not AI\)/);
  // Return via the physical district. Wait for the command action to finish its redraw.
  await until(()=>btn('Employee Office')&&!document.querySelector('section[inert]'),'command terminal stable');
  await enterOffice();
  await until(()=>panel.textContent.includes('Verified office report'),'actual task visible in office');
  assert.match(panel.textContent,/scripted, not AI/i);
  assert.match(panel.textContent,/3 recorded scripted steps/);
  assert.match(panel.textContent,/Total API cost is unknown/);
  assert.match(panel.textContent,/Token limit: 60000 · Used: 0/);
  assert.match(panel.textContent,/report of “Verified office report” by Rae \(scripted, not AI\)/);
  assert.doesNotMatch(panel.textContent,/Private other task/);
  const snapshot=actions.harnessOffice();
  assert.deepEqual([snapshot.ledger.tasks,snapshot.ledger.done,snapshot.ledger.tokensIn,snapshot.ledger.tokensOut,snapshot.ledger.scriptedSteps,snapshot.ledger.apiCost],[1,1,0,0,3,null]);
  assert.equal(snapshot.memories.length,1);
  assert.equal(snapshot.memories[0].taskId,snapshot.tasks[0].id);
  assert.match(snapshot.memories[0].excerpt,/No model was used/);
  const oldId=snapshot.memories[0].id;
  btn('Read full memory: Verified office report').click();
  await until(()=>panel.textContent.includes('No model was used'),'physical office opens actual archive record');
  // End and reopen the runner and database, not just the panel. Identity and records are retained.
  hub.closeAll();
  hub=new HarnessHub({send:(worldId,event)=>listener({worldId,event})});
  actions=hub.actions(()=>world);
  const reopened=actions.harnessOffice();
  assert.equal(reopened.assignment.agentId,employee.id);
  assert.equal(reopened.assignment.assignedAt,snapshot.assignment.assignedAt);
  assert.deepEqual(reopened.ledger,snapshot.ledger);
  assert.equal(reopened.memories[0].id,oldId);
  assert.equal(actions.harnessMemory(oldId).taskId,snapshot.tasks[0].id);
  assert.equal(fs.readFileSync(output,'utf8').includes('scripted demo (not AI)'),true);
  // HR archival retains the office evidence, but a former employee cannot receive new work
  // or be newly assigned until rehired. No stale assignment is a permission.
  actions.harnessFire(actions.harnessReviewFiring(employee.id));
  const former=actions.harnessOffice();
  assert.equal(former.employee.former,true);
  assert.equal(former.employee.state,'offline');
  assert.deepEqual(former.ledger,snapshot.ledger);
  assert.equal(former.memories[0].id,oldId);
  assert.throws(()=>actions.harnessOfficeAssign({agentId:employee.id,expectedAgentId:employee.id,expectedRevision:actions.harnessOffice().revision}),/no longer on staff/);
  assert.throws(()=>actions.harnessTaskCreate({agentId:employee.id,projectId:project.id,title:'Forbidden',goal:'No work.'}),/no longer on staff/);
  await enterOffice();
  assert.match(panel.textContent,/Former employee/);
  assert.equal(btn('Open assigned employee in Command Mode').disabled,true);
  const version=actions.harnessState().formerAgents.find(a=>a.id===employee.id).employmentVersion;
  actions.harnessRehire(employee.id,version);
  assert.equal(actions.harnessOffice().employee.former,false);
  assert.equal(actions.harnessOffice().memories[0].id,oldId);
  actions.harnessOfficeAssign({agentId:null,expectedAgentId:employee.id,expectedRevision:actions.harnessOffice().revision});
  assert.equal(actions.harnessOffice().employee,null);
  assert.equal(actions.harnessMemory(oldId).taskId,snapshot.tasks[0].id);
  const other=hub.actions(()=>({id:'other-world',root:tempDir('other-office-'),paused:false}));
  assert.equal(other.harnessOffice().assignment,null,'a different world never shares this office setting');
  // The existing buildable Command Office is still a walkable world's physical building.
  // Click its original map art, follow the new desk link, and see the same persisted office.
  document.getElementById('district-strip').querySelector('[data-district="backrooms"]').click();
  btn('Enter Passage Gate').click();
  const built=await until(()=>document.querySelector('[data-building="command_office"]'),'saved physical command office');
  built.dispatchEvent(new window.Event('click'));
  await until(()=>btn('Employee Office'),'existing Command Office still opens Command Mode');
  btn('Employee Office').click();
  await until(()=>panel.textContent.includes('desk is vacant'),'physical Command Office opens same desk after vacancy');
});

test('office revision rejects stale clicks, invalid records are refused unchanged, and assignment cannot change employee configuration', (t)=>{
  const root=tempDir('office-revision-');
  const hub=new HarnessHub(), world={id:'revision',root,paused:true};
  t.after(()=>hub.closeAll());
  const api=hub.actions(()=>world), h=hub.open(world.id,root,{paused:true}).harness;
  const a=api.harnessAgentCreate({name:'A',profession:'Engineer',provider:{kind:'scripted'}});
  const b=api.harnessAgentCreate({name:'B',profession:'Archivist',provider:{kind:'scripted'}});
  const first=api.harnessOffice();
  const assign=(next,view)=>api.harnessOfficeAssign({agentId:next,expectedAgentId:view.employee?.id??null,expectedRevision:view.revision});
  assign(a.id,first);
  const older=api.harnessOffice();
  assign(b.id,older);
  assign(a.id,api.harnessOffice());
  const current=api.harnessOffice();
  assert.notEqual(current.revision,older.revision);
  assert.throws(()=>assign(b.id,older),/office has changed/i);
  assign(null,current);
  assert.throws(()=>assign(b.id,first),/office has changed/i,'stale vacancy no longer matches');
  assert.deepEqual(h.agent(a.id),a);
  assert.deepEqual(h.agent(b.id),b);
  assert.equal(h.tasks().length,0);
  const key='living-hypernet.office.v1', prior=h.get('SELECT value FROM settings WHERE key=?',key).value;
  for(const bad of ['{','[]',JSON.stringify({version:2,agentId:null,assignedAt:1,revision:current.revision}),
    JSON.stringify({version:1,agentId:null,assignedAt:-1,revision:current.revision}),
    JSON.stringify({version:1,agentId:'unknown',assignedAt:1,revision:current.revision}),
    JSON.stringify({version:1,agentId:'00000000-0000-0000-0000-000000000000',assignedAt:1,revision:current.revision})]) {
    h.run('UPDATE settings SET value=? WHERE key=?',bad,key);
    assert.throws(()=>api.harnessOffice(),/office record is invalid/i);
    assert.throws(()=>assign(b.id,current),/office record is invalid/i);
    assert.equal(h.get('SELECT value FROM settings WHERE key=?',key).value,bad);
  }
  h.run('UPDATE settings SET value=? WHERE key=?',prior,key);
  assert.equal(api.harnessOffice().employee,null);
});
