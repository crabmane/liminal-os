import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {HarnessHub} from '../src/harness/desktop.js';
import {tempDir} from './tempdir.js';

test('actual Station HR and Employee Office show explicit scoped real workload and drop stale detached results',async t=>{
  keepGlobals(t,'window','document');
  const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
  Object.assign(globalThis,{window,document:window.document});
  window.Element.prototype.focus=function(){};
  const root=tempDir('liminal-workforce-ui-');
  const world={id:'A',root,paused:true};
  const hub=new HarnessHub();const api=hub.actions(()=>world);
  t.after(()=>hub.closeAll());
  const a=api.harnessAgentCreate({name:'Lead actual',profession:'Engineer',provider:{kind:'scripted'}});
  const b=api.harnessHire({name:'Roster actual',leadId:a.id,profession:'Archivist'});
  const outside=api.harnessAgentCreate({name:'Other actual',profession:'Sentinel',provider:{kind:'scripted'}});
  const dep=api.harnessDepartmentCreate({name:'Team actual'});api.harnessAssign(b.id,dep.id);
  const p=api.harnessProjectCreate({name:'Selected actual'}),q=api.harnessProjectCreate({name:'Other private project'});
  const inside=api.harnessTaskCreate({agentId:b.id,projectId:p.id,title:'PRIVATE INSIDE TITLE',goal:'PRIVATE GOAL'});
  api.harnessTaskCreate({agentId:b.id,projectId:q.id,title:'PRIVATE OUTSIDE TITLE',goal:'PRIVATE OUTSIDE GOAL'});
  api.harnessTaskCreate({agentId:outside.id,projectId:q.id,title:'Other private task',goal:'Do not execute'});
  // Persisted status fixture for a waiting task; paused world never dispatches.
  const h=hub.worlds.get(world.id).harness;
  h.setStatus(inside.id,'approval');
  let reads=0,held=null,forged=null,update,holdRefresh=false,finishRefresh;
  window.mall={
    call:async(key,...args)=>{
      if(key==='summary')return {worldId:world.id,worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused:world.paused};
      if(key==='harnessState'&&holdRefresh)return new Promise(resolve=>{finishRefresh=resolve;});
      if(key==='harnessWorkforceRoster'||key==='harnessWorkforceView')reads++;
      if(key==='harnessWorkforceView'&&forged!==null){
        const answer=api[key](...args);return {...answer,...forged};
      }
      if(key==='harnessWorkforceView'&&held!==null){
        const response=api[key](...args);
        return new Promise(resolve=>{held=()=>resolve(response);});
      }
      return api[key](...args);
    },
    onUpdate(fn){update=fn;},onHarness(){}
  };
  await import('../src/ui/app.mjs?workforce-actual');
  const panel=document.getElementById('panel');
  const btn=(name,where=panel)=>[...where.querySelectorAll('button')].find(b=>b.textContent===name);
  const until=async(fn,label)=>{for(let i=0;i<400;i++){if(fn())return;await new Promise(r=>setTimeout(r,5));}assert.fail(label+' '+panel.textContent);};
  const scope=()=>panel.querySelector('[aria-label="Workforce workload"]');
  function choose(label,value,where=scope()){
    const el=where.querySelector('[aria-label="'+label+'"]');
    el.querySelector('option[selected]')?.removeAttribute('selected');
    el.querySelector('option[value="'+value+'"]').selected=true;
    el.dispatchEvent(new window.Event('change'));
  }
  await until(()=>document.querySelector('[data-district="residential"]'),'district');
  document.querySelector('#district-strip [data-district="residential"]').click();
  btn('HR Department').click();
  await until(()=>scope()&&btn('Review workforce workload',scope()),'HR workforce access');
  assert.equal(reads,0,'no automatic read');
  btn('Review workforce workload',scope()).click();
  await until(()=>btn('Read workload snapshot',scope()),'explicit scope choices');
  choose('Workforce project',p.id);choose('Workforce department',dep.id);
  btn('Read workload snapshot',scope()).click();
  await until(()=>scope().textContent.includes('Snapshot as read'),'actual scoped report');
  assert.match(scope().textContent,/1 roster entries · 0 queued · 0 running · 1 approval · 0 waiting/);
  assert.match(scope().textContent,/Roster actual/);
  assert.match(scope().textContent,/Awaiting approval\/dependency/);
  assert.doesNotMatch(scope().textContent,/PRIVATE INSIDE TITLE|PRIVATE OUTSIDE TITLE|PRIVATE GOAL|Other actual/);
  assert.match(scope().textContent,/Schedule and actual available hours: unknown/);
  assert.equal(scope().querySelector('textarea[aria-label="Portable workforce counts JSON"]'),null);
  const beforeExport=reads;
  btn('Prepare portable counts',scope()).click();
  const exported=scope().querySelector('textarea[aria-label="Portable workforce counts JSON"]');
  assert.ok(exported.hasAttribute('readonly'));assert.equal(reads,beforeExport);
  const report=JSON.parse(exported.value);
  assert.deepEqual(report,{format:'liminal-workforce-counts/1',edition:'electron',scope:'selected-world-filtered',
    filters:{projectFiltered:1,departmentFiltered:1,unassignedOnly:0,employeeFiltered:0},
    roster:1,categories:{unavailable:0,active:0,blocked:1,queued:0,idle:0,'no-scoped-work':0,unknown:0},
    tasks:{total:1,queued:0,running:0,approval:1,waiting:0,done:0,failed:0,cancelled:0}});
  for(const hidden of [b.id,dep.id,p.id,q.id,'Roster actual','Team actual','Selected actual','PRIVATE'])assert.ok(!exported.value.includes(hidden));
  // Changing the project immediately invalidates old scoped output.
  choose('Workforce project',q.id);
  assert.doesNotMatch(scope().textContent,/Snapshot as read|1 roster entries/);
  assert.equal(exported.isConnected,false);
  for(const injected of [{project:{id:p.id,name:'Different project'}},{department:'all'},{employeeId:b.id}]){
    forged=injected;btn('Read workload snapshot',scope()).click();
    await until(()=>scope().textContent.includes('Scope changed or records are unavailable'),'mismatched reply refused');
    assert.doesNotMatch(scope().textContent,/Snapshot as read|Different project/);
    assert.equal(btn('Prepare portable counts',scope()),undefined);
  }
  forged=null;
  btn('Read workload snapshot',scope()).click();
  await until(()=>scope().textContent.includes('1 roster entries · 1 queued'),'other explicit scope');
  assert.doesNotMatch(scope().textContent,/PRIVATE OUTSIDE TITLE/);
  // Actual cancellation makes refreshed counts change, not merely cosmetic rows.
  api.harnessCancel(inside.id);
  choose('Workforce project',p.id);
  btn('Read workload snapshot',scope()).click();
  await until(()=>scope().textContent.includes('1 cancelled'),'refreshed cancelled row');
  assert.match(scope().textContent,/No open work in this project; availability unknown/);
  // A changed in-flight project selection drops the old result even
  // without leaving HR. Read again only after the owner chooses a scope.
  held=()=>{};
  btn('Read workload snapshot',scope()).click();
  await until(()=>scope().textContent.includes('Reading recorded assignments'),'held filter read');
  choose('Workforce project',q.id);
  const prior=held;held=null;prior();
  await until(()=>!btn('Read workload snapshot',scope()).disabled,'stale filter response retired');
  assert.match(scope().textContent,/Scope changed/);
  assert.doesNotMatch(scope().textContent,/Snapshot as read/);
  // Review in flight then navigate to another visible panel, so late output
  // cannot leak into a detached panel or replace the newly opened view.
  held=()=>{};
  btn('Read workload snapshot',scope()).click();
  await until(()=>scope().textContent.includes('Reading recorded assignments'),'held read');
  const oldSection=scope();
  document.querySelector('#district-strip [data-district="engineering"]').click();
  btn('Employee Office').click();
  await until(()=>panel.querySelector('.employee-office'),'office entry');
  const release=held;held=null;release();
  await new Promise(r=>setTimeout(r,30));
  assert.equal(oldSection.isConnected,false);
  assert.doesNotMatch(panel.textContent,/Snapshot as read/);
  choose('Office employee',b.id,panel);
  btn('Assign employee to office').click();
  await until(()=>scope()&&btn('Review workforce workload',scope()),'assigned office workforce');
  btn('Review workforce workload',scope()).click();
  await until(()=>btn('Read workload snapshot',scope()),'office scope choices');
  btn('Read workload snapshot',scope()).click();
  await until(()=>scope().textContent.includes('Snapshot as read'),'office exact selected employee');
  assert.match(scope().textContent,/1 roster entries/);assert.match(scope().textContent,/Roster actual/);
  assert.doesNotMatch(scope().textContent,/Other actual|PRIVATE OUTSIDE TITLE/);
  // Accepted pause change must synchronously detach an already measured Office
  // before a later crew/Harness refresh resolves.
  const officeMeasured=scope();
  world.paused=false;holdRefresh=true;
  const pauseRefresh=update();
  await until(()=>finishRefresh,'held pause-state refresh');
  assert.equal(officeMeasured.isConnected,false);
  assert.doesNotMatch(panel.textContent,/Snapshot as read|Roster actual/);
  holdRefresh=false;finishRefresh(api.harnessState());finishRefresh=null;await pauseRefresh;
  // A genuine measured HR report must not remain during a new world refresh.
  document.querySelector('#district-strip [data-district="residential"]').click();
  btn('HR Department').click();
  await until(()=>scope()&&btn('Review workforce workload',scope()),'HR reopened');
  btn('Review workforce workload',scope()).click();
  await until(()=>btn('Read workload snapshot',scope()),'HR scope choices again');
  choose('Workforce project',p.id);choose('Workforce department',dep.id);
  btn('Read workload snapshot',scope()).click();
  await until(()=>scope().textContent.includes('Snapshot as read'),'HR measured again');
  const measured=scope();
  world.id='B';world.root=tempDir('liminal-workforce-world-b-');world.paused=true;holdRefresh=true;
  const changed=update();
  await until(()=>finishRefresh,'held new-world refresh');
  assert.equal(measured.isConnected,false);
  assert.doesNotMatch(panel.textContent,/Snapshot as read|Roster actual|Team actual|Selected actual/);
  holdRefresh=false;finishRefresh({agents:[],tasks:[],plugins:{}});finishRefresh=null;await changed;
  // Restore the fixture's original selection; a pending read from it must
  // also be discarded before refresh completes and cannot reattach afterward.
  world.id='A';world.root=root;world.paused=true;await update();
  document.querySelector('#district-strip [data-district="residential"]').click();btn('HR Department').click();
  await until(()=>scope()&&btn('Review workforce workload',scope()),'HR scope for pending read');
  btn('Review workforce workload',scope()).click();
  await until(()=>btn('Read workload snapshot',scope()),'pending scope choices');
  held=()=>{};btn('Read workload snapshot',scope()).click();
  await until(()=>scope().textContent.includes('Reading recorded assignments'),'held changed-world read');
  const pending=scope();const late=held;
  world.id='B';world.root=tempDir('liminal-workforce-world-b2-');holdRefresh=true;
  const changedAgain=update();await until(()=>finishRefresh,'held second new-world refresh');
  assert.equal(pending.isConnected,false);
  held=null;late();await new Promise(r=>setTimeout(r,10));
  assert.doesNotMatch(panel.textContent,/Snapshot as read|Roster actual|Team actual|Selected actual/);
  holdRefresh=false;finishRefresh({agents:[],tasks:[],plugins:{}});finishRefresh=null;await changedAgain;
  assert.doesNotMatch(panel.textContent,/Snapshot as read|Roster actual/);
});
