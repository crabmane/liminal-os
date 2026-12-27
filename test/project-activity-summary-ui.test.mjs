import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {tempDir} from './tempdir.js';
import {HarnessHub} from '../src/harness/desktop.js';
const until=async(fn,label)=>{for(let i=0;i<600;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(label);};
test('mounted Automation Plant creates and arms daily recorded activity with no agent, displays real scheduled receipt, never automatically dispatches AI',async t=>{
 keepGlobals(t,'window','document');
 const a={id:'activity-summary-ui',root:tempDir('activity-summary-ui-'),paused:true},hub=new HarnessHub({chat:()=>assert.fail('No model')});t.after(()=>hub.closeAll());const h=hub.open(a.id,a.root,{paused:true}).harness,api=hub.actions(()=>a);
 let clock=Date.now();h.now=()=>clock;h.events.now=()=>clock;
 const project=h.createProject({name:'Owner local project'}),other=h.createProject({name:'Other local project'});
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 const calls=[];let refresh;
 const call=async(name,...args)=>{calls.push([name,...args]);if(name==='summary')return {worldId:a.id,worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused:a.paused};if(name==='displayGet')return {prefs:{},gpu:{drawing:true}};if(Object.hasOwn(api,name))return api[name](...args);throw Error('Unavailable fixture action');};
 window.mall={call,scopedCall:(w,...args)=>{assert.equal(w,a.id);return call(...args);},onUpdate(fn){refresh=fn;},onHarness(){}};
 await import('../src/ui/app.mjs?daily-recorded-activity-ui');
 const panel=document.getElementById('panel'),section=()=>panel.querySelector('[aria-label="Daily recorded activity setup"]'),btn=(label,scope=panel)=>[...scope.querySelectorAll('button')].find(b=>b.textContent===label);
 async function open(){document.getElementById('desktop-open').click();(await until(()=>panel.querySelector('[data-launch-app="automation"]'),'direct launcher')).click();return until(section,'agentless local summary setup');}
 let s=await open();assert.match(s.textContent,/No agent, screen capture/);assert.equal(h.automation.list().length,0);
 const retained=btn('Create daily activity summary',s),oldSelect=s.querySelector('[aria-label="Daily summary project"]'),oldName=s.querySelector('[aria-label="Daily summary name"]');s=await open();assert.equal(retained.isConnected,false);retained.click();assert.equal(h.automation.list().length,0);
 const currentSelect=s.querySelector('[aria-label="Daily summary project"]');
 for(const o of currentSelect.options)o.removeAttribute('selected');[...currentSelect.options].find(o=>o.value===project.id).selected=true;currentSelect.dispatchEvent(new window.Event('change'));
 for(const o of oldSelect.options)o.removeAttribute('selected');[...oldSelect.options].find(o=>o.value===other.id).selected=true;oldSelect.dispatchEvent(new window.Event('change'));
 oldName.value='STALE NAME';oldName.dispatchEvent(new window.Event('input'));
 assert.equal(currentSelect.value,project.id);assert.equal(s.querySelector('[aria-label="Daily summary name"]').value,'');

 const name=s.querySelector('[aria-label="Daily summary name"]');name.value='Owner daily receipt';name.dispatchEvent(new window.Event('input'));
 btn('Create daily activity summary',s).click();const wf=await until(()=>h.automation.list()[0],'created real workflow');assert.equal(wf.projectId,project.id);assert.equal(wf.enabled,false);
 await until(()=>panel.querySelector('[data-open-workflow="'+wf.id+'"]'),'actual workflow opened');
 assert.equal(h.agents().length,0);assert.equal(h.tasks().length,0);assert.equal(h.automation.runs({workflowId:wf.id}).length,0);
 assert.match(panel.textContent,/Recorded activity/);assert.equal(panel.querySelector('[data-machine="activity"]')!==null,true);
 // Retain old live mutation controls, then detach via ordinary navigation.
 const staleControls=['Turn on','Run now','Save schedule','Start when a project task finishes','Delete workflow'].map(x=>btn(x));assert(staleControls.every(Boolean));
 const count=calls.length;s=await open();assert(staleControls.every(x=>!x.isConnected));
 for(const b of staleControls)b.click();await new Promise(r=>setTimeout(r,30));
 assert.equal(h.automation.get(wf.id).enabled,false);assert.equal(h.automation.get(wf.id).trigger,null);assert.equal(h.automation.runs({workflowId:wf.id}).length,0);
 assert(!calls.slice(count).some(x=>['harnessWorkflowSave','harnessWorkflowRun','harnessWorkflowDelete'].includes(x[0])));
 // An actual editor from an earlier route cannot save or delete the station.
 await until(()=>panel.querySelector('[data-step="activity"]'),'current station');panel.querySelector('[data-step="activity"]').click();
 const edit=await until(()=>btn('Save station'),'actual editor'),remove=btn('Remove station');s=await open();
 assert(!edit.isConnected&&!remove.isConnected);edit.click();remove.click();await new Promise(r=>setTimeout(r,20));assert.equal(h.automation.get(wf.id).steps.length,1);assert.equal(h.automation.get(wf.id).version,1);
 const currentDelete=btn('Delete workflow');currentDelete.click();const confirm=await until(()=>btn('Delete for good'),'explicit delete confirmation');
 s=await open();assert(!confirm.isConnected);confirm.click();await new Promise(r=>setTimeout(r,20));assert(h.automation.get(wf.id));assert.equal(btn('Delete for good'),undefined);

 btn('Turn on').click();const armed=await until(()=>{const w=h.automation.get(wf.id);return w.enabled&&w;},'explicit arm');
 await until(()=>btn('Turn off'),'on state rendered');assert.equal(h.automation.runs({workflowId:wf.id}).length,0);
 clock=armed.nextRunAt;a.paused=false;hub.resume(a.id);
 const run=await until(()=>h.automation.runs({workflowId:wf.id})[0],'actual runner due schedule');assert.equal(run.status,'done');hub.stopAll();a.paused=true;
 await refresh();assert.equal(h.automation.get(wf.id).enabled,true);
 // Reopen retained workflow in ordinary list, not a fabricated dashboard.
 s=await open();const row=panel.querySelector('[data-workflow="'+wf.id+'"]');assert(row);const openBtn=btn('Open',row);if(openBtn)openBtn.click();
 await until(()=>btn('Details'),'retained run list');btn('Details').click();
 const detail=await until(()=>panel.querySelector('[data-open-run="'+run.id+'"]'),'actual persisted result');
 assert.match(detail.textContent,/Tasks created: 0\nRecorded terminal tasks finished: 0/);assert.match(detail.textContent,/not computer activity/);
 assert.equal(h.agents().length,0);assert.equal(h.tasks().length,0);assert.equal(h.get("SELECT COUNT(*) n FROM memories").n,0);
 assert.equal(calls.filter(c=>c[0]==='harnessWorkflowFromTemplate').length,1);
 assert(calls.every(c=>!['harnessTaskCreate','harnessAgentCreate','harnessWorkflowRun','harnessWorkflowDecide'].includes(c[0])));
});
