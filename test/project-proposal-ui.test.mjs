import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {tempDir} from './tempdir.js';
import {HarnessHub} from '../src/harness/desktop.js';
import {PROPOSAL_REVIEW} from '../src/core/project-proposal.mjs';
const DAY=86400000,START=Date.parse('2026-12-26T00:00:00Z'),RUN=START+DAY+10*3600000;
const until=async(fn,label)=>{for(let i=0;i<600;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(label);};
test('actual agentless proposal template, real due receipt and owner review; detached, pending and foreign controls refuse',async t=>{
 keepGlobals(t,'window','document');
 const a={id:'proposal-ui-a',root:tempDir('proposal-ui-a-'),paused:true},b={id:'proposal-ui-b',root:tempDir('proposal-ui-b-'),paused:true};
 let active=a,clock=START-DAY,transport=0,refresh,hold=false,holdAction=null,release;
 const hub=new HarnessHub({chat:()=>{transport++;assert.fail('No model');}});t.after(()=>hub.closeAll());
 const h=hub.open(a.id,a.root,{paused:true}).harness,api=hub.actions(()=>active);
 h.now=()=>clock;h.events.now=()=>clock;
 const p=h.createProject({name:'Selected local project'}),other=h.createProject({name:'Other project'});
 // Retained historical-task fixture with no active employee. These are
 // synthetic stored statuses, never live agent executions or HR automation.
 const employee=h.createAgent({name:'Historical employee',provider:{kind:'scripted',script:[{say:'never run'}]}});
 for(let i=0;i<2;i++){clock=START+i*5;const task=h.createTask({projectId:p.id,agentId:employee.id,title:'PRIVATE_BODY',goal:'PRIVATE_GOAL'});clock++;h.finish(task.id,'failed',{error:'PRIVATE_ERROR'});}
 h.run('UPDATE agents SET fired_at=?,state=? WHERE id=?',clock,'offline',employee.id);assert.equal(h.agents().length,0);
 clock=START;
 const snapshot=()=>JSON.stringify(['projects','agents','tasks','messages','tool_calls','approvals','memories','workflow_tasks'].map(table=>h.all('SELECT * FROM '+table+' ORDER BY rowid'))),original=snapshot();
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
 Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 const calls=[];
 const call=async(name,...args)=>{
  calls.push([name,...args]);
  if(name==='summary')return {worldId:active.id,worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused:active.paused};
  if(name==='buildings')return [];
  if(name==='displayGet')return {prefs:{},gpu:{drawing:true}};
  if(!Object.hasOwn(api,name))throw Error('Unavailable fixture action');
  const result=api[name](...args);
  if(name==='harnessWorkflowFromTemplate'&&hold||name===holdAction){hold=false;holdAction=null;return new Promise(resolve=>release=()=>resolve(result));}
  return result;
 };
 window.mall={call,scopedCall:(w,...args)=>{assert.equal(w,active.id);return call(...args);},onUpdate(fn){refresh=fn;},onHarness(){}};
 await import('../src/ui/app.mjs?local-project-proposal-ui');
 const panel=document.getElementById('panel'),section=()=>panel.querySelector('[aria-label="Daily project proposal setup"]'),btn=(label,scope=panel)=>[...scope.querySelectorAll('button')].find(v=>v.textContent===label);
 const open=async()=>{document.getElementById('desktop-open').click();(await until(()=>panel.querySelector('[data-launch-app="automation"]'),'launcher')).click();return until(section,'agentless proposal form');};
 const choose=(el,value)=>{for(const o of el.options)o.removeAttribute('selected');[...el.options].find(o=>o.value===value).selected=true;el.dispatchEvent(new window.Event('change'));};
 const select=scope=>choose(scope.querySelector('[aria-label="Proposal source project"]'),p.id);
 let s=await open();assert.match(s.textContent,/not AI/);assert.equal(h.automation.list().length,0);
 const stale=btn('Create daily project proposal',s),staleProject=s.querySelector('[aria-label="Proposal source project"]'),staleName=s.querySelector('[aria-label="Proposal workflow name"]');
 s=await open();stale.click();select(s);choose(staleProject,other.id);staleName.value='STALE';staleName.dispatchEvent(new window.Event('input'));assert.equal(h.automation.list().length,0);
 assert.equal(s.querySelector('[aria-label="Proposal source project"]').value,p.id);assert.equal(s.querySelector('[aria-label="Proposal workflow name"]').value,'');
 const name=s.querySelector('[aria-label="Proposal workflow name"]');name.value='Owner proposal';name.dispatchEvent(new window.Event('input'));
 // The explicit creation is authorized once, but a held response may not
 // select a workflow after leaving the mounted form.
 hold=true;btn('Create daily project proposal',s).click();await until(()=>release,'held creation');const wf=h.automation.list()[0];assert.equal(wf.projectId,p.id);assert.equal(wf.enabled,false);
 document.getElementById('desktop-open').click();release();await until(()=>!s.isConnected,'detached pending creation');assert.equal(h.automation.list().length,1);
 s=await open();const item=await until(()=>panel.querySelector('[data-workflow="'+wf.id+'"]'),'actual created workflow');btn('Open',item).click();
 const d=await until(()=>panel.querySelector('[data-open-workflow="'+wf.id+'"]'),'fixed graph detail');
 assert.match(d.textContent,/review-only and cannot create projects or tasks/);assert(d.querySelector('[data-machine="proposal"]'));
 assert.equal(btn('Add station',d),undefined);assert.equal(d.querySelector('[aria-label="Run input"]'),null);assert.equal(btn('Start when a project task finishes',d),undefined);
 const retainedArm=btn('Turn on',d),retainedRun=btn('Run now',d),retainedSchedule=btn('Save schedule',d);
 s=await open();assert(!retainedArm.isConnected);retainedArm.click();retainedRun.click();retainedSchedule.click();assert.equal(h.automation.get(wf.id).enabled,false);assert.equal(h.automation.runs({workflowId:wf.id}).length,0);
 await until(()=>btn('Turn on'),'attached arm');
 const daily=panel.querySelector('[aria-label="Daily time"]');daily.value='08:00';daily.dispatchEvent(new window.Event('input'));
 release=null;holdAction='harnessWorkflowSave';btn('Save schedule').click();await until(()=>release,'held schedule save');
 assert.deepEqual(h.automation.get(wf.id).schedule,{daily:'08:00'});assert.equal(h.automation.get(wf.id).enabled,false);
 s=await open();const scheduleNotice=document.getElementById('notice').textContent;release();await new Promise(r=>setTimeout(r,30));assert.equal(document.getElementById('notice').textContent,scheduleNotice);
 await refresh();await until(()=>btn('Turn on'),'current arm after saved schedule');
 release=null;holdAction='harnessWorkflowSave';btn('Turn on').click();await until(()=>release,'held actual arm');assert.equal(h.automation.get(wf.id).enabled,true);
 s=await open();const armNotice=document.getElementById('notice').textContent;release();await new Promise(r=>setTimeout(r,30));assert.equal(document.getElementById('notice').textContent,armNotice);
 await refresh();await until(()=>btn('Turn off'),'arm UI');
 clock=RUN;a.paused=false;hub.resume(a.id);const run=await until(()=>h.automation.runs({workflowId:wf.id})[0],'real due schedule');assert.equal(run.status,'waiting');hub.stopAll();a.paused=true;
 await refresh();const gate=await until(()=>panel.querySelector('[data-gate="'+run.id+':'+PROPOSAL_REVIEW+'"]'),'retained actual gate');
 btn('Inspect run',gate).click();let detail=await until(()=>panel.querySelector('[data-open-run="'+run.id+'"]'),'real proposal receipt');assert.match(detail.textContent,/Recorded failed terminal tasks: 2/);assert.match(detail.textContent,/Draft title: Reliability follow-up review/);assert.doesNotMatch(detail.textContent,/PRIVATE_/);
 const oldApprove=btn('Approve',detail);assert(oldApprove);const before=calls.filter(c=>c[0]==='harnessWorkflowDecide').length;
 s=await open();assert(!oldApprove.isConnected);oldApprove.click();assert.equal(h.automation.run(run.id).status,'waiting');assert.equal(calls.filter(c=>c[0]==='harnessWorkflowDecide').length,before);
 const oldGate=await until(()=>panel.querySelector('[data-gate="'+run.id+':'+PROPOSAL_REVIEW+'"]'),'current gate'),oldDeny=btn('Deny',oldGate);
 active=b;await refresh();document.getElementById('desktop-open').click();oldDeny.click();assert.equal(h.automation.run(run.id).status,'waiting');
 active=a;await refresh();document.getElementById('command-open').click();await until(()=>panel.querySelector('.command-mode'),'fresh world Command desk');await open();const currentGate=await until(()=>panel.querySelector('[data-gate="'+run.id+':'+PROPOSAL_REVIEW+'"]'),'original gate after world ABA');
 oldDeny.click();assert.equal(h.automation.run(run.id).status,'waiting');
 const priorDetail=panel.querySelector('[data-open-run="'+run.id+'"]');btn('Inspect run',currentGate).click();detail=await until(()=>{const x=panel.querySelector('[data-open-run="'+run.id+'"]');return x&&x!==priorDetail&&x;},'current proposal review');
 btn('Approve',detail).click();await until(()=>h.automation.run(run.id).status==='done','actual approval');assert.equal(h.automation.run(run.id).steps[2].output,'approved');
 // A real authorized manual run may finish before its IPC reply. A route
 // ABA must not auto-select that obsolete result or announce it in the new view.
 await until(()=>!panel.querySelector('[data-gate="'+run.id+':'+PROPOSAL_REVIEW+'"]'),'approved refresh');
 const notice=()=>document.getElementById('notice').textContent;
 const startCount=calls.filter(c=>c[0]==='harnessWorkflowRun').length;
 release=null;holdAction='harnessWorkflowRun';btn('Run now').click();await until(()=>release,'held authorized manual run');
 const manual=h.automation.runs({workflowId:wf.id})[0];assert.notEqual(manual.id,run.id);assert.equal(manual.status,'waiting');
 await open();const prior=notice();assert(!panel.querySelector('[data-open-run="'+manual.id+'"]'));
 release();await new Promise(r=>setTimeout(r,30));assert.equal(notice(),prior);await refresh();
 await until(()=>panel.querySelector('[data-gate="'+manual.id+':'+PROPOSAL_REVIEW+'"]'),'manual gate after stale reply');
 assert(!panel.querySelector('[data-open-run="'+manual.id+'"]'));assert.equal(calls.filter(c=>c[0]==='harnessWorkflowRun').length,startCount+1);
 // The selected current run may be explicitly reviewed; its already-applied
 // decision must not report into a replacement route when the reply is late.
 const manualGate=panel.querySelector('[data-gate="'+manual.id+':'+PROPOSAL_REVIEW+'"]');
 btn('Inspect run',manualGate).click();const manualDetail=await until(()=>panel.querySelector('[data-open-run="'+manual.id+'"]'),'explicit manual review');
 release=null;holdAction='harnessWorkflowDecide';btn('Approve',manualDetail).click();await until(()=>release,'held applied approval');
 assert.equal(h.automation.run(manual.id).status,'done');document.getElementById('desktop-open').click();const nextNotice=notice();
 release();await new Promise(r=>setTimeout(r,30));assert.equal(notice(),nextNotice);
 assert.equal(snapshot(),original);assert.equal(transport,0);assert.equal(h.automation.waiting().length,0);
 assert.equal(calls.filter(c=>c[0]==='harnessWorkflowFromTemplate').length,1);assert.equal(calls.filter(c=>c[0]==='harnessWorkflowDecide').length,before+2);
});
