import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {tempDir} from './tempdir.js';
import core from '../src/core/shift.js';
import lib from '../src/core/workflow-graph.js';

const until=async(fn,msg)=>{for(let i=0;i<500;i++){if(fn())return;await new Promise(r=>setTimeout(r,5));}assert.fail(msg);};
function event(window,target,type,transfer){
 const e=new window.Event(type,{bubbles:true,cancelable:true});
 if(transfer)Object.defineProperty(e,'dataTransfer',{value:transfer});
 target.dispatchEvent(e);return e;
}
function transfer(){
 const values=new Map();return {get types(){return [...values.keys()];},clearData(){values.clear();},setData(k,v){values.set(k,v);},getData:k=>values.get(k)??''};
}
test('actual Station Workflow Graph opens without side effects, preserves local drag on passive refresh, and refuses stale world controls',async t=>{
 keepGlobals(t,'window','document');
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
 Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 const world=id=>{const mall=new core.Mall(tempDir('liminal-station-card-'+id+'-')),project=mall.claim('single');return {id,mall,project,graphs:new lib.WorkflowGraphs(mall)};};
 const first=world('one'),second=world('two');
 t.after(()=>{first.mall.close();second.mall.close();});
 let active=first,passive,held=null,entered=false,onlyProject=null;
 const graphCalls=[],routes={graphList:'list',graphSave:'save',graphPreview:'preview',graphStart:'start',graphDecide:'decide',graphReplay:'replay'};
 const call=async(name,...args)=>{
   if(name==='summary'){const summary=active.mall.summary();return {...summary,projects:onlyProject===null?summary.projects:summary.projects.filter(p=>p.id===onlyProject),worldId:active.id,worldLabel:active.id};}
   if(name==='displayGet')return {prefs:{},gpu:{drawing:true}};
   if(name==='harnessState'&&held){entered=true;await held;}
   if(Object.hasOwn(routes,name)){graphCalls.push([active.id,name,...args]);return active.graphs[routes[name]](...args);}
   throw Error('Unavailable fixture action');
 };
 window.mall={call,scopedCall:async(w,...args)=>{if(w!==active.id)throw Error('Foreign world');return call(...args);},onUpdate(fn){passive=fn;},onHarness(){}};
 await import('../src/ui/app.mjs?graph-card-station-actual');
 const panel=document.getElementById('panel'),button=label=>[...panel.querySelectorAll('button')].find(b=>b.textContent===label);
 const open=async()=>{
   document.getElementById('desktop-open').click();
   await until(()=>panel.querySelector('[data-launch-app="graphs"]'),'desktop Workflow Graph');
   panel.querySelector('[data-launch-app="graphs"]').click();
 };
 await open();
 const editor=()=>panel.querySelector('textarea[aria-label="Editable workflow definition"]');
 const card=id=>panel.querySelector('[aria-label="Step '+id+'"]');
 await until(()=>editor()&&button('Save new graph'),'actual graph editor');
 assert.deepEqual(graphCalls.map(x=>x[1]),['graphList']);
 const data=transfer(),source=card('review-scope').querySelector('.graph-drag-handle'),target=card('verify-patch');
 event(window,source,'dragstart',data);event(window,target,'dragover',data);event(window,target,'drop',data);
 assert.equal(JSON.parse(editor().value).steps[1].id,'review-scope');
 const sameEditor=editor(),sameText=editor().value;
 await passive();assert.equal(editor(),sameEditor);assert.equal(editor().value,sameText);
 assert.equal(first.graphs.list(first.project.id).versions.length,0);
 assert.equal(first.mall.summary().receipts.length,0);
 button('Save new graph').click();
 await until(()=>first.graphs.list(first.project.id).versions.length===1&&editor()!==sameEditor,'saved explicit');
 assert.equal(first.graphs.list(first.project.id).versions[0].definition.steps[1].id,'review-scope');
 const savedEditor=editor();button('Preview scope').click();
 await until(()=>button('Approve and run this graph')&&editor()!==savedEditor,'explicit preview');
 assert(!graphCalls.some(x=>x[1]==='graphStart'));assert.equal(first.mall.summary().receipts.length,0);
 // Same-world project replacement and ABA route invalidate old controls
 // even though graph versions intentionally belong to the world.
 const extra=first.mall.claim('single');await passive();
 const preProjectSave=button('Save new revision'),preProjectApprove=button('Approve and run this graph');
 const preProjectCard=card('review-scope'),preProjectEditor=editor();
 const choose=async(id)=>{
   const old=editor();onlyProject=id;await passive();
   await until(()=>editor()&&editor()!==old&&graphCalls.some(c=>c[1]==='graphList'&&c[2]===id),'changed rehearsal project');
 };
 await choose(extra.id);assert.equal(preProjectCard.isConnected,false);
 preProjectSave.click();preProjectApprove.click();assert.equal(first.graphs.list(first.project.id).versions.length,1);
 assert(!graphCalls.some(x=>x[1]==='graphStart'));
 const extraEditor=editor();await choose(first.project.id);await until(()=>editor()!==extraEditor,'ABA graph replacement');
 assert.equal(button('Approve and run this graph'),undefined);
 preProjectSave.click();preProjectApprove.click();assert.equal(first.graphs.list(first.project.id).versions.length,1);
 button('Preview scope').click();await until(()=>button('Approve and run this graph'),'fresh preview after ABA');
 const oldSave=button('Save new revision'),oldApprove=button('Approve and run this graph');
 const oldDrag=transfer(),oldHandle=card('review-scope').querySelector('.graph-drag-handle'),oldTarget=card('verify-patch');
 event(window,oldHandle,'dragstart',oldDrag);
 let release;held=new Promise(r=>release=r);active=second;onlyProject=null;
 const refresh=passive();await until(()=>entered,'accepted new world before later read');
 try{
   assert.equal(oldHandle.isConnected,false);assert.equal(editor(),null);
   const n=graphCalls.length;event(window,oldTarget,'drop',oldDrag);oldSave.click();oldApprove.click();
   assert.equal(graphCalls.length,n);
   assert.equal(second.graphs.list(second.project.id).versions.length,0);
 }finally{release();await refresh;held=null;}
 assert.equal(first.graphs.list(first.project.id).versions.length,1);
 assert.equal(first.graphs.list(first.project.id).runs.length,0);assert.equal(second.graphs.list(second.project.id).runs.length,0);
 await open();await until(()=>editor(),'second editor');
 assert.equal(JSON.parse(editor().value).steps[1].id,'verify-patch');
 assert.deepEqual(graphCalls.filter(x=>x[0]==='two').map(x=>x[1]),['graphList']);
 // Actual Station route remains mounted while an independent SQLite
 // handle changes its world's latest-20 list. The old approval must not
 // reach graphStart even if there has been no passive redraw.
 const initial=editor();button('Save new graph').click();
 await until(()=>editor()!==initial&&second.graphs.list(second.project.id).versions.length===1,'saved second world');
 button('Preview scope').click();await until(()=>button('Approve and run this graph'),'second preview');
 const before=editor(),oldVisibleApproval=button('Approve and run this graph'),oldVersion=second.graphs.list(second.project.id).versions[0];
 const externalMall=new core.Mall(second.mall.root);
 try{
  const external=new lib.WorkflowGraphs(externalMall);
  for(let i=0;i<20;i++){const definition=structuredClone(lib.DEMO);definition.name='External recipe '+i;external.save({definition});}
 }finally{externalMall.close();}
 assert.equal(editor(),before);assert.ok(oldVisibleApproval.isConnected);
 assert.ok(!second.graphs.list(second.project.id).versions.some(v=>v.id===oldVersion.id));
 const beforeCall=graphCalls.length;oldVisibleApproval.click();
 await until(()=>editor()!==before&&/outside the latest 20/.test(panel.textContent),'mounted latest-list refusal');
 assert.ok(graphCalls.slice(beforeCall).every(c=>c[0]==='two'&&c[1]==='graphList'));
 assert.equal(second.graphs.list(second.project.id).runs.length,0);
 assert.equal(second.mall.summary().receipts.length,0);
 assert.equal(button('Approve and run this graph'),undefined);
 assert.equal(button('Save new revision').disabled,true);
});
