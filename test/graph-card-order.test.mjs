import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {parseHTML} from 'linkedom';
import {graphPanel} from '../src/ui/graph-panel.mjs';
import {moveStepOrder,reorderableSteps} from '../src/ui/graph-editor.mjs';
import core from '../src/core/shift.js';
import lib from '../src/core/workflow-graph.js';
const definition=()=>JSON.parse(JSON.stringify(lib.DEMO));
const edges=d=>Object.fromEntries(d.steps.map(s=>[s.id,{kind:s.kind,after:s.after}]).sort((a,b)=>a[0].localeCompare(b[0])));
const ids=d=>d.steps.map(s=>s.id);
const custom='application/x-liminal-recipe-card';

function transfer(seed={}){
 let values=new Map(Object.entries(seed));
 return {effectAllowed:'',dropEffect:'',get types(){return [...values.keys()];},
  clearData(){values.clear();},setData(name,value){values.set(name,value);},getData(name){return values.get(name)??'';}};
}
function fire(document,target,type,dataTransfer){
 const e=new document.defaultView.Event(type,{bubbles:true,cancelable:true});
 if(dataTransfer)Object.defineProperty(e,'dataTransfer',{value:dataTransfer});
 target.dispatchEvent(e);return e;
}

function setup(t){
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-card-order-'));
 let mall=new core.Mall(temp),graphs=new lib.WorkflowGraphs(mall);
 const project=mall.claim('single');
 const {document}=parseHTML('<html><body><div id="host"></div></body></html>');
 const host=document.getElementById('host'),calls=[],errors=[];
 let work=Promise.resolve(),live=true,world='graph-world-one',route=1,hold=null,dispose=null,overrideList=null,operation=0;
 t.after(()=>{mall.close();fs.rmSync(temp,{recursive:true,force:true});});
 const names={graphList:'list',graphSave:'save',graphPreview:'preview',graphStart:'start',graphDecide:'decide',graphReplay:'replay'};
 const node=(tag,value,attrs={})=>{const e=document.createElement(tag);if(value!=null)e.textContent=value;
   for(const [k,v] of Object.entries(attrs))if(v!=null&&v!==false)e.setAttribute(k,v===true?'':String(v));return e;};
 const group=(tag,...children)=>{const e=node(tag);e.append(...children);return e;};
 const ctx={projectId:project.id,get worldId(){return world;},get graphRoute(){return route;},
  isCurrent:()=>live,registerCleanup:fn=>{dispose=fn;},node,text:v=>node('p',v),say:()=>{},
  call:async(name,...args)=>{calls.push(name);let result=graphs[names[name]](...args);
   if(name==='graphList'&&overrideList){const fn=overrideList;overrideList=null;result=fn(result);}
   if(hold?.name===name&&!hold.release)return new Promise(resolve=>hold.release=()=>resolve(result));return result;},
  act:fn=>{const epoch=operation;work=Promise.resolve().then(()=>fn(()=>epoch===operation)).then(()=>render()).catch(err=>errors.push(err.message));return work;},
  button:(label,fn,primary=false,disabled=false)=>{const e=node('button',label,{disabled});e.addEventListener('click',fn);return e;},
  row:(...x)=>group('div',...x),box:(...x)=>group('section',...x)};
 async function render(){host.replaceChildren(await graphPanel(ctx));}
 const byText=label=>[...host.querySelectorAll('button')].find(b=>b.textContent===label);
 const card=id=>host.querySelector('[aria-label="Step '+id+'"]');
 const move=(id,direction)=>host.querySelector('[aria-label="Move '+id+' '+direction+'"]');
 const editor=()=>host.querySelector('textarea[aria-label="Editable workflow definition"]');
 const read=()=>JSON.parse(editor().value);
 return {document,host,calls,errors,project,render,card,move,editor,read,byText,
  work:()=>work,setCurrent:v=>{live=v;},world:(v)=>{world=v;route++;},dispose:()=>dispose?.(),bumpOperation:()=>{operation++;},
  hold:name=>hold={name},release:()=>{const h=hold;hold=null;h.release();},overrideList:fn=>overrideList=fn,
  externalVersions(count){const other=new core.Mall(temp);try{const external=new lib.WorkflowGraphs(other);
    for(let i=0;i<count;i++){const d=definition();d.name='External version '+i;external.save({definition:d});}}finally{other.close();}},
  graphs:()=>graphs,mall:()=>mall,reopen:()=>{mall.close();mall=new core.Mall(temp);graphs=new lib.WorkflowGraphs(mall);},
  async click(label){const b=typeof label==='string'?byText(label):label;assert.ok(b,label);b.click();await work;},
  mouse(from,to,x=transfer()){fire(document,card(from).querySelector('.graph-drag-handle'),'dragstart',x);fire(document,card(to),'dragover',x);fire(document,card(to),'drop',x);return x;}
 };
}

test('bounded candidate moves preserve exact semantic graph; native normalizer retains valid independent order',()=>{
 const d=definition();
 assert.equal(reorderableSteps(d),true);
 const reordered=moveStepOrder(d,'review-scope','verify-patch');
 assert.deepEqual(reordered.map(s=>s.id),['check-links','review-scope','verify-patch','owner-review','handoff-draft','outbox']);
 assert.deepEqual(edges({...d,steps:reordered}),edges(d));assert.deepEqual(lib.normalize({...d,steps:reordered}).steps,reordered);
 for(const [source,target] of [['check-links','verify-patch'],['owner-review','verify-patch'],['handoff-draft','outbox'],['missing','verify-patch'],['verify-patch','verify-patch']])
   assert.equal(moveStepOrder(d,source,target),null);
 assert.deepEqual(d,definition());
 for(const mutate of [
   x=>{x.steps.reverse();},x=>{x.steps[1].after=['owner-review'];},
   x=>{x.steps[1].after=['missing'];},x=>{x.steps[1].after=['check-links','check-links'];},
   x=>{x.steps[1].kind='shell';},x=>{x.steps[1].capability='network';},
   x=>{x.steps[4].after=['review-scope'];x.steps[5].after=['handoff-draft','owner-review'];},
   x=>{x.steps[3].after=['review-scope'];x.steps[5].after.push('verify-patch');},
   x=>{x.steps[1].id='check-links';},x=>{x.name='';}
 ]){
   const invalid=definition();mutate(invalid);
   assert.equal(reorderableSteps(invalid),false);assert.equal(moveStepOrder(invalid,'review-scope','verify-patch'),null);
 }
});

test('actual card drag and accessible move edit only local draft; explicit immutable save/preview and SQLite reopen preserve order',async t=>{
 const x=setup(t);await x.render();
 const original=definition(),before=edges(original);
 assert(x.move('review-scope','earlier'));assert.equal(x.move('review-scope','earlier').disabled,false);
 assert.equal(x.move('check-links','later').disabled,true);
 assert.equal(x.card('review-scope').querySelector('.graph-drag-handle').getAttribute('draggable'),'true');
 x.move('review-scope','earlier').click();
 assert.equal(ids(x.read())[1],'review-scope');assert.deepEqual(edges(x.read()),before);
 assert.equal(x.move('review-scope','earlier').disabled,true);assert.equal(x.move('review-scope','later').disabled,false);
 assert.deepEqual(x.calls,['graphList']);
 // Move back with mouse, then again to retain the desired revision order.
 let d=x.mouse('review-scope','verify-patch');assert.equal(d.dropEffect,'move');assert.deepEqual(ids(x.read()),ids(original));
 d=x.mouse('verify-patch','review-scope');assert.equal(d.dropEffect,'move');assert.equal(ids(x.read())[1],'review-scope');
 assert.deepEqual(edges(x.read()),before);assert.deepEqual(x.calls,['graphList']);
 assert.match(x.host.querySelector('[role=status]').textContent,/Moved verify-patch locally.*Dependencies unchanged/);
 const invalid=x.mouse('review-scope','owner-review');assert.equal(invalid.dropEffect,'none');
 assert.equal(ids(x.read())[1],'review-scope');assert.match(x.host.querySelector('[role=status]').textContent,/Card order unchanged/);
 assert.equal(x.graphs().list(x.project.id).versions.length,0);assert.equal(x.mall().summary().receipts.length,0);
 await x.click('Save new graph');
 const first=x.graphs().list(x.project.id).versions[0];assert.equal(ids(first.definition)[1],'review-scope');assert.deepEqual(edges(first.definition),before);
 await x.click('Preview scope');assert(x.byText('Approve and run this graph'));
 const oldApproval=x.byText('Approve and run this graph');
 // Local move invalidates old preview immediately, stale approval cannot run.
 x.move('review-scope','later').click();assert.equal(x.byText('Approve and run this graph'),undefined);
 oldApproval.click();await x.work();
 assert(!x.calls.includes('graphStart'));assert(x.errors.some(e=>/Preview this exact revision/.test(e)));
 const previews=x.calls.filter(n=>n==='graphPreview').length;
 await x.click('Preview scope');assert.equal(x.calls.filter(n=>n==='graphPreview').length,previews);assert(x.errors.some(e=>/Save this recipe/.test(e)));
 await x.click('Save new revision');
 const latest=x.graphs().list(x.project.id).versions[0];
 assert.deepEqual(ids(latest.definition),ids(original));assert.deepEqual(edges(latest.definition),before);
 assert.notEqual(latest.sha,first.sha);assert.equal(latest.parent,first.id);assert.equal(latest.revision,2);
 await x.click('Preview scope');assert(x.byText('Approve and run this graph'));
 assert.equal(x.graphs().list(x.project.id).runs.length,0);assert.equal(x.mall().summary().receipts.length,0);
 x.reopen();
 assert.deepEqual(x.graphs().version(first.id).definition,first.definition);
 assert.deepEqual(x.graphs().version(latest.id).definition,latest.definition);
 assert.equal(x.graphs().list(x.project.id).runs.length,0);
});

test('stale, external, malformed and detached drag/keyboard controls never overwrite the current draft or issue IPC',async t=>{
 const x=setup(t);await x.render();const before=x.editor().value;
 const external=transfer({'text/plain':'verify-patch','text/uri-list':'file:///private'});
 const rejected=fire(x.document,x.card('review-scope'),'drop',external);assert.equal(rejected.defaultPrevented,true);
 assert.equal(x.editor().value,before);
 const source=x.card('verify-patch').querySelector('.graph-drag-handle'),target=x.card('review-scope'),oldButton=x.move('review-scope','earlier');
 const drag=transfer();fire(x.document,source,'dragstart',drag);
 const forged=transfer({[custom]:'forged'});fire(x.document,target,'drop',forged);assert.equal(x.editor().value,before);
 // Starting from an old card, then editing Advanced JSON with a valid but
 // different name, invalidates the generation and the in-flight drag.
 const stale=transfer();fire(x.document,source,'dragstart',stale);
 const changed=x.read();changed.name='New selected draft';x.editor().value=JSON.stringify(changed,null,2);
 fire(x.document,x.editor(),'input');
 const newText=x.editor().value;
 fire(x.document,target,'drop',stale);oldButton.click();assert.equal(x.editor().value,newText);
 // Malformed advanced JSON stays untouched by stale controls or drag.
 const malformed=x.read();malformed.steps[1].after=['owner-review'];x.editor().value=JSON.stringify(malformed);
 fire(x.document,x.editor(),'input');const malformedText=x.editor().value;
 assert.equal(x.card('review-scope').querySelector('.graph-drag-handle').getAttribute('draggable'),'false');
 x.move('review-scope','earlier').click();assert.equal(x.editor().value,malformedText);
 x.editor().value=newText;fire(x.document,x.editor(),'input');
 const validDrag=transfer(),held=x.card('verify-patch').querySelector('.graph-drag-handle'),dest=x.card('review-scope');
 fire(x.document,held,'dragstart',validDrag);
 const save=x.byText('Save new graph');
 x.setCurrent(false);fire(x.document,dest,'drop',validDrag);x.move('review-scope','earlier').click();save.click();await x.work();
 assert.deepEqual(x.calls,['graphList']);
 // A private selection change while the old DOM was still attached must not
 // adopt its unsaved input in a newly opened world's cache.
 x.setCurrent(true);x.world('graph-world-two');await x.render();
 assert.equal(x.read().name,'Documentation handoff');
 held.click?.();save.click();await x.work();assert.deepEqual(x.calls,['graphList','graphList']);
});

test('an older successful save/preview reply cannot clobber a newer local order or revive approval',async t=>{
 const x=setup(t);await x.render();await x.click('Save new graph');
 const hold=x.hold('graphPreview'),preview=x.byText('Preview scope');
 preview.click();for(let i=0;i<50&&!hold.release;i++)await new Promise(r=>setTimeout(r,1));
 assert(hold.release);x.move('review-scope','earlier').click();const edited=x.editor().value;
 x.release();await x.work();
 assert.equal(x.editor().value,edited);assert.equal(x.byText('Approve and run this graph'),undefined);
 const prior=x.graphs().list(x.project.id).versions[0],saving=x.hold('graphSave');
 x.byText('Save new revision').click();for(let i=0;i<50&&!saving.release;i++)await new Promise(r=>setTimeout(r,1));
 assert(saving.release);
 x.move('review-scope','later').click();const latest=x.editor().value;
 x.release();await x.work();
 assert.equal(x.editor().value,latest);
 assert.equal(x.graphs().list(x.project.id).versions.length,2);
 assert.notEqual(x.graphs().list(x.project.id).versions[0].sha,prior.sha);
 assert.equal(x.graphs().list(x.project.id).runs.length,0);assert(!x.calls.includes('graphStart'));
});

test('latest-20 eviction of cached saved selection discards former preview; New recipe fallback cannot start old SHA',async t=>{
 const x=setup(t);await x.render();await x.click('Save new graph');await x.click('Preview scope');
 const prior=x.graphs().list(x.project.id).versions[0],oldApproval=x.byText('Approve and run this graph');
 assert(oldApproval);
 for(let i=0;i<20;i++){
   const d=definition();d.name='Later recipe '+i;x.graphs().save({definition:d});
 }
 assert(!x.graphs().list(x.project.id).versions.some(v=>v.id===prior.id));
 assert.equal(x.graphs().version(prior.id).sha,prior.sha); // immutable, not deleted
 await x.render();
 assert.match(x.host.textContent,/previously selected saved revision is outside the latest 20/);
 assert.equal(x.byText('Approve and run this graph'),undefined);
 assert.equal(x.byText('Save new revision').disabled,true);
 assert.equal(x.host.querySelector('[aria-label="Graph version"]').value,'');
 oldApproval.click();await x.work();assert(!x.calls.includes('graphStart'));
 const previews=x.calls.filter(n=>n==='graphPreview').length;
 await x.click('Preview scope');assert.equal(x.calls.filter(n=>n==='graphPreview').length,previews);
 assert.equal(x.graphs().list(x.project.id).runs.length,0);
 // Explicitly save a new graph then preview that exact new immutable version.
 await x.click('Save new graph');await x.click('Preview scope');
 const newVersion=x.graphs().list(x.project.id).versions[0];
 assert.notEqual(newVersion.id,prior.id);assert(x.byText('Approve and run this graph'));
 assert.equal(x.graphs().list(x.project.id).runs.length,0);
});

test('evicted selected revision retains an unsaved draft without inheriting any approval or parent',async t=>{
 const x=setup(t);await x.render();await x.click('Save new graph');await x.click('Preview scope');
 const prior=x.graphs().list(x.project.id).versions[0];
 x.move('review-scope','earlier').click();const unsaved=x.editor().value;
 for(let i=0;i<20;i++){const d=definition();d.name='Independent recipe '+i;x.graphs().save({definition:d});}
 await x.render();
 assert.equal(x.editor().value,unsaved);assert.equal(x.byText('Approve and run this graph'),undefined);
 assert.equal(x.byText('Save new revision').disabled,true);
 assert.equal(x.host.querySelector('[aria-label="Graph version"]').value,'');
 await x.click('Save new graph');
 const latest=x.graphs().list(x.project.id).versions[0];
 assert.equal(latest.parent,null);assert.equal(latest.revision,1);
 assert.equal(latest.definition.steps[1].id,'review-scope');
 assert.notEqual(latest.id,prior.id);
 assert.equal(x.graphs().list(x.project.id).runs.length,0);
});

test('actual second SQLite writer evicts the still-mounted selection; each saved action rechecks before dispatch',async t=>{
 for(const action of ['Preview scope','Approve and run this graph','Save new revision']){
  const x=setup(t);await x.render();await x.click('Save new graph');await x.click('Preview scope');
  const prior=x.graphs().list(x.project.id).versions[0],oldApproval=x.byText('Approve and run this graph'),oldEditor=x.editor();
  if(action==='Save new revision')x.move('review-scope','earlier').click();
  const draft=x.editor().value;
  x.externalVersions(20);
  assert.equal(x.editor(),oldEditor);
  assert(!x.graphs().list(x.project.id).versions.some(v=>v.id===prior.id));
  assert.equal(x.graphs().version(prior.id).sha,prior.sha);
  const n=x.calls.length;
  await x.click(action);
  assert.deepEqual(x.calls.slice(n),['graphList','graphList']);
  assert.equal(x.graphs().list(x.project.id).runs.length,0);
  assert.equal(x.mall().summary().receipts.length,0);
  assert.equal(x.graphs().list(x.project.id).versions.length,20);
  assert.equal(x.editor().value,draft);
  assert.equal(x.byText('Approve and run this graph'),undefined);
  assert.equal(x.byText('Save new revision').disabled,true);
  assert.equal(x.host.querySelector('[aria-label="Graph version"]').value,'');
  assert.match(x.host.textContent,/previously selected saved revision is outside the latest 20/);
  const after=x.calls.length;oldApproval.click();await x.work();assert.equal(x.calls.length,after);
  // Explicit selection restores only the currently listed definition;
  // there is no inherited preview or approval.
  const latest=x.graphs().list(x.project.id).versions[0];
  const select=x.host.querySelector('[aria-label="Graph version"]');
  for(const option of select.querySelectorAll('option')){
   if(option.getAttribute('value')===String(latest.id))option.setAttribute('selected','');else option.removeAttribute('selected');
  }
  assert.equal(select.value,String(latest.id));fire(x.document,select,'change');
  assert.equal(x.byText('Approve and run this graph'),undefined);
  assert.equal(x.read().name,latest.definition.name);
  await x.click('Preview scope');
  assert.ok(x.byText('Approve and run this graph'));
  assert.equal(x.graphs().list(x.project.id).runs.length,0);
 }
});

test('the actual 20th retained immutable version still previews and runs only on explicit matching approval',async t=>{
 const x=setup(t);await x.render();await x.click('Save new graph');
 const prior=x.graphs().list(x.project.id).versions[0];
 x.externalVersions(19);
 assert.equal(x.graphs().list(x.project.id).versions.at(-1).id,prior.id);
 const n=x.calls.length;await x.click('Preview scope');
 assert.deepEqual(x.calls.slice(n),['graphList','graphPreview','graphList']);
 assert.equal(x.graphs().list(x.project.id).runs.length,0);
 const m=x.calls.length;await x.click('Approve and run this graph');
 assert.deepEqual(x.calls.slice(m),['graphList','graphStart','graphList']);
 const run=x.graphs().list(x.project.id).runs[0];
 assert.equal(run.graph,prior.id);assert.equal(run.status,'waiting');
 assert.equal(x.mall().summary().receipts.length,1);
});

test('fresh list failure, duplicate/bad shape, fingerprint or definition mismatch cannot reuse cached approval',async t=>{
 for(const corrupt of [
  ()=>{throw Error('unavailable');},()=>null,
  d=>({...d,versions:null}),d=>({...d,versions:[...d.versions,d.versions[0]]}),
  d=>({...d,versions:d.versions.map(v=>({...v,sha:'0'.repeat(64)}))}),
  d=>({...d,versions:d.versions.map(v=>({...v,definition:{...v.definition,name:'Other definition'}}))}),
  d=>({...d,versions:d.versions.map(v=>({...v,id:0}))}),
  d=>({...d,versions:d.versions.map(v=>({...v,sha:v.sha+'\n'}))}),
  d=>({...d,versions:[{...d.versions[0],revision:0},...d.versions.slice(1)]}),
  d=>({...d,versions:[{...d.versions[0],parent:'x'},...d.versions.slice(1)]}),
  d=>({...d,versions:[{...d.versions[0],definition:{...d.versions[0].definition,steps:[{id:'forged',kind:'shell',after:[]}]}},...d.versions.slice(1)]}),
  d=>({...d,versions:[{...d.versions[0],definition:{...d.versions[0].definition,steps:d.versions[0].definition.steps.map((s,i)=>i===1?{...s,after:['owner-review']}:s)}},...d.versions.slice(1)]}),
  d=>({...d,template:{name:'invalid',steps:[]}}),
  d=>({...d,runs:[{id:1,graph:1,project:'foreign',receipt:null,status:'waiting',created:0}]})
 ]){
  const x=setup(t);await x.render();await x.click('Save new graph');await x.click('Preview scope');
  const prior=x.graphs().list(x.project.id).versions[0];x.externalVersions(1);
  assert.equal(x.graphs().list(x.project.id).versions[1].id,prior.id);
  const draft=x.editor().value,old=x.byText('Approve and run this graph'),n=x.calls.length;
  x.overrideList(corrupt);await x.click(old);
  assert.deepEqual(x.calls.slice(n),['graphList','graphList']);
  assert.equal(x.graphs().list(x.project.id).runs.length,0);assert.equal(x.mall().summary().receipts.length,0);
  assert.equal(x.editor().value,draft);assert.equal(x.byText('Approve and run this graph'),undefined);
  assert.equal(x.byText('Save new revision').disabled,true);
  assert.match(x.host.textContent,/selected saved revision could not be confirmed/);
 }
});

test('held fresh confirmation becomes inert on edit ABA, selection ABA, and route/world replacement',async t=>{
 for(const [action,change] of [
  ['Preview scope','edit'],['Approve and run this graph','edit'],['Save new revision','edit'],
  ['Approve and run this graph','selection'],['Approve and run this graph','world'],['Approve and run this graph','operation']
 ]){
  const x=setup(t);await x.render();await x.click('Save new graph');await x.click('Preview scope');
  const old=x.byText(action),draft=x.editor().value,n=x.calls.length;
  const pending=x.hold('graphList');old.click();for(let i=0;i<100&&!pending.release;i++)await new Promise(r=>setTimeout(r,1));
  assert(pending.release);
  if(change==='edit'){
   x.editor().value=draft+' ';fire(x.document,x.editor(),'input');
   x.editor().value=draft;fire(x.document,x.editor(),'input');
  }else if(change==='selection'){
   const select=x.host.querySelector('[aria-label="Graph version"]'),options=[...select.querySelectorAll('option')];
   for(const index of [0,1]){options.forEach((v,i)=>{if(i===index)v.setAttribute('selected','');else v.removeAttribute('selected');});assert.equal(select.value,options[index].getAttribute('value'));fire(x.document,select,'change');}
   assert.equal(x.editor().value,draft);
  }else if(change==='world'){
   x.world('replacement-world');await x.render();
  }else{x.bumpOperation();x.bumpOperation();}
  x.release();await x.work();
  assert.ok(x.calls.slice(n).every(name=>name==='graphList'));
  assert.equal(x.graphs().list(x.project.id).versions.length,1);
  assert.equal(x.graphs().list(x.project.id).runs.length,0);assert.equal(x.mall().summary().receipts.length,0);
  assert.equal(x.byText('Approve and run this graph'),undefined);
 }
});
