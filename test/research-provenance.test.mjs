import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {randomUUID} from 'node:crypto';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {tempDir} from './tempdir.js';
import {HarnessHub} from '../src/harness/desktop.js';
import {PROVENANCE} from '../src/harness/research-collection.js';

const wait=async(fn,why)=>{for(let i=0;i<500;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(why);};
const REF='PRIVATE_REFERENCE_SENTINEL',BODY='PRIVATE_BODY_SENTINEL',BODY2='EDITED_BODY_SENTINEL';
function fixture(t){
 const a={id:'research-A',root:tempDir('provenance-a-'),paused:true},b={id:'research-B',root:tempDir('provenance-b-'),paused:true};
 let active=a,resolve=()=>active;
 const hub=new HarnessHub({chat:()=>assert.fail('no model')});t.after(()=>hub.closeAll());
 const api=hub.actions(()=>resolve()),h=hub.open(a.id,a.root,{paused:true}).harness;
 const p=h.createProject({name:'Selected research'}),q=h.createProject({name:'Foreign research'});
 const agent=h.createAgent({name:'PRIVATE_AGENT_NAME',profession:'Researcher',provider:{kind:'scripted',script:[{say:'never invoked'}]}});
 const task=h.createTask({projectId:p.id,agentId:agent.id,title:'PRIVATE_TASK_TITLE',goal:'never runs'});
 const make=(title,body,source='user',sourceRef=null,agentId=null,taskId=null)=>h.memory.create({scope:'project',ownerId:p.id,title,body,source,sourceRef,agentId,taskId});
 const first=make('Document evidence',BODY,'document',REF),second=make('Agent evidence',BODY2,'agent',null,agent.id,task.id);
 h.memory.update(second.id,{body:'REVISED_PRIVATE_BODY'});
 const missing=make('User note','USER_PRIVATE_BODY');
 const unavailable=make('Imported note','IMPORT_PRIVATE_BODY','import','bad');
 const foreign=h.memory.create({scope:'project',ownerId:q.id,title:'FOREIGN_TITLE',body:'FOREIGN_BODY'});
 const colony=h.memory.create({scope:'colony',title:'COLONY_TITLE',body:'COLONY_BODY'});
 const page=(projectId=p.id,offset=0)=>{const s=api.harnessArchivistMemoryScopes();return api.harnessResearchCollectionPage(s.worldId,s.scope,{projectId,offset});};
 const assess=(s,ids=[first.id],extra={})=>api.harnessResearchProvenanceAssess(s.worldId,s.scope,{projectId:s.projectId,ticket:s.ticket,memoryIds:ids,...extra});
 const build=(s,ids=[first.id])=>api.harnessResearchCollectionBuild(s.worldId,s.scope,{projectId:s.projectId,ticket:s.ticket,memoryIds:ids,approved:true});
 return {a,b,hub,api,h,p,q,agent,task,first,second,missing,unavailable,foreign,colony,make,page,assess,build,
  active:()=>active,move:v=>{hub.clearAdvisory();active=v;},setResolver:v=>resolve=v};
}
test('actual retained source provenance identifies current fingerprint coverage, metadata status, revised origin; not credibility or raw private data',t=>{
 const f=fixture(t),{h}=f;
 // A malformed or oversized metadata value is unavailable, not recorded or verified.
 h.run('UPDATE memories SET source_ref=CAST(? AS TEXT) WHERE id=?',Buffer.from([255]),f.unavailable.id);
 const changes=h.get('SELECT total_changes() n').n,events=h.events.list({limit:1000}),s=f.page();
 assert.equal(s.entries.length,4);
 assert.doesNotMatch(JSON.stringify(s),/metadataTag|PRIVATE_REFERENCE|PRIVATE_BODY|PRIVATE_AGENT|PRIVATE_TASK/);
 const ids=[f.first.id,f.second.id,f.missing.id,f.unavailable.id],r=f.assess(s,ids);
 const expected=(mem,origin,revision,sourceReference,agentLink,taskLink)=>({memoryId:mem.id,version:s.entries.find(e=>e.memoryId===mem.id).version,
  origin,sha256:s.entries.find(e=>e.memoryId===mem.id).sha256,retained:'match-current',revision,sourceReference,agentLink,taskLink,externalAuthor:'not-verified',credibility:'not-assessed'});
 assert.deepEqual(r,{format:PROVENANCE,worldId:s.worldId,scope:s.scope,projectId:s.projectId,records:[
  expected(f.first,'document','initial','recorded','not-recorded','not-recorded'),
  expected(f.second,'agent','revised','not-recorded','recorded','recorded'),
  expected(f.missing,'user','initial','not-recorded','not-recorded','not-recorded'),
  expected(f.unavailable,'import','initial','unavailable','not-recorded','not-recorded')]});
 const json=JSON.stringify(r);assert.doesNotMatch(json,/PRIVATE_|FOREIGN_|COLONY_|title|body|metadataTag|sourceRef":|agentId|taskId/);
 assert.equal(json.includes(f.agent.id),false);assert.equal(json.includes(f.task.id),false);
 assert.equal(h.get('SELECT total_changes() n').n,changes);assert.deepEqual(h.events.list({limit:1000}),events);
 assert.throws(()=>f.assess(s));assert.throws(()=>f.build(s));
 const b=f.page();assert.equal(f.build(b).packet.records[0].body,BODY);assert.throws(()=>f.assess(b));
 f.hub.close(f.a.id);assert.throws(()=>f.assess(s));assert.equal(f.hub.worlds.has(f.a.id),false);
 f.hub.open(f.a.id,f.a.root,{paused:true});
 const reopened=f.assess(f.page(),ids);assert.deepEqual(reopened.records,r.records);
});
test('strict reviewed page, metadata tamper, foreign IDs/world, ambiguity, malformed values, clock and physical scope refusal',t=>{
 const f=fixture(t),{h,hub,a,b}=f;
 for(const make of [v=>new Proxy(v,{ownKeys(){assert.fail('proxy trap');}}),v=>Object.defineProperty(v,'memoryIds',{get(){assert.fail('getter');}}),
  v=>Object.defineProperty(v,'projectId',{enumerable:false}),v=>({...v,extra:1})]){
  const s=f.page(),req={projectId:s.projectId,ticket:s.ticket,memoryIds:[f.first.id]};
  assert.throws(()=>f.api.harnessResearchProvenanceAssess(s.worldId,s.scope,make(req)));
 }
 for(const ids of [[f.foreign.id],[f.colony.id],[randomUUID()],[],[f.first.id,f.first.id],Array(7).fill(f.first.id),new Array(1),
  new Proxy([f.first.id],{get(){assert.fail('proxy trap');}}),Object.defineProperty([f.first.id],0,{get(){assert.fail('getter');}})]){
  const s=f.page();assert.throws(()=>f.assess(s,ids));assert.throws(()=>f.assess(s));
 }
 for(const [field,value] of [['source_ref','Different reference'],['body','Different retained body'],['agent_id',f.agent.id],['task_id',f.task.id]]){
  const old=h.get(`SELECT ${field} val FROM memories WHERE id=?`,f.first.id).val,s=f.page();
  h.run(`UPDATE memories SET ${field}=? WHERE id=?`,value,f.first.id);assert.throws(()=>f.assess(s),/unavailable/);assert.throws(()=>f.build(s));
  h.run(`UPDATE memories SET ${field}=? WHERE id=?`,old,f.first.id);
 }
 for(const bad of [Buffer.alloc(1700,65),Buffer.from([255]),'\u202eunsafe','sk-'+'A'.repeat(40),'x'.repeat(401),'']){
  h.run('UPDATE memories SET source_ref=? WHERE id=?',bad,f.first.id);
  const r=f.assess(f.page()).records[0];assert.equal(r.sourceReference,'unavailable');
  assert.doesNotMatch(JSON.stringify(r),/PRIVATE_|sk-A+/);
 }
 h.run('UPDATE memories SET source_ref=? WHERE id=?',REF,f.first.id);
 let s=f.page();h.memory.update(f.first.id,{body:'New version'});assert.throws(()=>f.assess(s),/unavailable/);
 s=f.page();f.move(b);assert.throws(()=>f.assess(s));assert.equal(hub.worlds.has(b.id),false);f.move(a);assert.throws(()=>f.assess(s));
 s=f.page();hub.open('alias',a.root,{paused:true});let queries=0;
 const get=h.get.bind(h),all=h.all.bind(h);h.get=(...args)=>{queries++;return get(...args);};h.all=(...args)=>{queries++;return all(...args);};
 try{assert.throws(()=>f.assess(s),/scope/);assert.throws(()=>f.api.harnessResearchCollectionPage(s.worldId,s.scope,{projectId:f.p.id,offset:0}),/scope/);assert.equal(queries,0);}finally{h.get=get;h.all=all;hub.close('alias');}
 const foreign=hub.open(b.id,b.root,{paused:true}).harness;
 s=f.page();let turn=0;f.setResolver(()=>turn++===0?a:b);
 assert.throws(()=>f.assess(s),/scope/);assert.equal(foreign.memory.count(),0);f.setResolver(()=>a);
 // Active selection changes inside a real query; no private reply returned.
 s=f.page();h.get=(...args)=>{const v=get(...args);if(String(args[0]).includes('sourceRef'))f.setResolver(()=>b);return v;};
 try{assert.throws(()=>f.assess(s));}finally{h.get=get;f.setResolver(()=>a);}
 const real=process.hrtime.bigint;let tick=real();process.hrtime.bigint=()=>tick;
 try{s=f.page();tick+=60000000000n;assert.throws(()=>f.assess(s));s=f.page();tick-=1n;assert.throws(()=>f.assess(s));}finally{process.hrtime.bigint=real;}
 s=f.page();h.memory.remove(f.first.id);assert.throws(()=>f.assess(s),/unavailable/);
});

test('actual Station Archive metadata-only assessment, separate copy approval, stale controls and native IPC guard',async t=>{
 keepGlobals(t,'window','document');const f=fixture(t);
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
 Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 let hold=false,release=null,forge=null,update,holdState=false,releaseState;const calls=[];
 const action='harnessResearchProvenanceAssess';
 const call=async(name,...args)=>{
  calls.push(name);
  if(name==='summary')return {worldId:f.active().id,worldLabel:'Archive',projects:[],receipts:[],jobs:[],events:[],paused:true};
  if(!f.api[name])throw Error('Unavailable');const r=f.api[name](...args);
  if(name==='harnessState'&&holdState)return new Promise(resolve=>releaseState=()=>resolve(r));
  if(name===action&&forge)return forge(r);
  if(name===action&&hold)return new Promise(resolve=>release=()=>resolve(r));return r;
 };
 window.mall={call,scopedCall:(_w,...args)=>call(...args),onUpdate(fn){update=fn;},onHarness(){}};
 await import('../src/ui/app.mjs?research-provenance');
 const panel=document.getElementById('panel'),btn=(name,root=panel)=>[...root.querySelectorAll('button')].find(b=>b.textContent===name);
 await wait(()=>document.querySelector('#district-strip [data-district="archive"]'),'Archive route');
 document.querySelector('#district-strip [data-district="archive"]').click();btn('Memory Archive').click();
 let view=await wait(()=>panel.querySelector('[aria-label="Offline research collection"]'),'Research Institute panel');
 assert.equal(calls.filter(n=>n===action).length,0);
 const choose=()=>btn('Choose research project',view),load=()=>btn('Load research records',view),assess=()=>btn('Assess source provenance',view),pick=()=>view.querySelector('[aria-label="Project for offline research collection"]');
 const chosen=()=>view.querySelector('[aria-label="Include Document evidence · version 1"]'),build=()=>btn('Build private offline collection',view),approve=()=>view.querySelector('[aria-label="Approve exact private research collection"]');
 const report=()=>view.querySelector('[aria-label="Retained source provenance assessment"]');
 const setProject=p=>{for(const o of pick().querySelectorAll('option'))o.selected=o.value===p;pick().dispatchEvent(new window.Event('change'));};
 const page=async()=>{load().click();await wait(assess,'page loaded');};
 const select=()=>{chosen().checked=true;chosen().dispatchEvent(new window.Event('change'));};
 choose().click();await wait(pick,'project picker');setProject(f.p.id);await page();
 assert.equal(assess().disabled,true);assert.equal(build().disabled,true);assess().click();assert.equal(calls.filter(n=>n===action).length,0);
 select();assert.equal(assess().disabled,false);assert.equal(build().disabled,true);assert.equal(approve().checked,false);
 assess().click();await wait(report,'real selected report');assert.match(report().textContent,/All 1 exact saved fingerprints match/);
 assert.match(report().textContent,/Source reference: 1 recorded · 0 not recorded · 0 unavailable/);
 assert.match(report().textContent,/External author\/source truth: not verified. Factual credibility: not assessed/);
 assert.doesNotMatch(report().textContent,/PRIVATE_|FOREIGN_|COLONY_/);
 assert.equal(report().querySelector('textarea'),null);assert.equal(assess().disabled,true);assert.equal(build().disabled,true);
 // Old page controls cannot dispatch; fresh explicit selection is required.
 const old=assess();await page();const count=calls.filter(n=>n===action).length;old.click();assert.equal(calls.filter(n=>n===action).length,count);
 select();view.parentElement.inert=true;assess().click();assert.equal(calls.filter(n=>n===action).length,count);view.parentElement.inert=false;
 // A private field or incorrect category supplied by a malformed response is refused.
 forge=r=>({...r,records:r.records.map(x=>({...x,sourceRef:REF}))});assess().click();
 await wait(()=>view.textContent.includes('Source provenance unavailable or changed'),'forged reply refused');assert.equal(report(),null);forge=null;
 await page();select();hold=true;release=null;assess().click();await wait(()=>release,'held response');
 chosen().checked=false;chosen().dispatchEvent(new window.Event('change'));chosen().checked=true;chosen().dispatchEvent(new window.Event('change'));
 release();await new Promise(r=>setTimeout(r,20));assert.equal(report(),null);hold=false;
 await page();select();hold=true;release=null;assess().click();await wait(()=>release,'held project');
 setProject(f.q.id);release();await new Promise(r=>setTimeout(r,20));assert.equal(report(),null);hold=false;
 // Same-route Finder reopen must detach old report/controls before the
 // replacement harness state completes, including a held assessment.
 setProject(f.p.id);await page();select();const prior=view,retained=assess();
 hold=true;release=null;retained.click();await wait(()=>release,'held before Finder');
 const finder=document.getElementById('finder-dialog'),query=document.getElementById('finder-query');
 finder.showModal=()=>{finder.open=true;};finder.close=()=>{finder.open=false;};
 holdState=true;releaseState=null;document.getElementById('finder-open').click();query.value='>MEM';query.dispatchEvent(new window.Event('input'));
 query.dispatchEvent(Object.assign(new window.Event('keydown',{bubbles:true,cancelable:true}),{key:'Enter'}));
 await wait(()=>releaseState,'held new scope');const callsBefore=calls.filter(n=>n===action).length;retained.click();assert.equal(calls.filter(n=>n===action).length,callsBefore);
 release();await new Promise(r=>setTimeout(r,20));assert.equal(prior.isConnected,false);assert.equal(prior.querySelector('[aria-label="Retained source provenance assessment"]'),null);
 hold=false;holdState=false;releaseState();view=await wait(()=>{const v=panel.querySelector('[aria-label="Offline research collection"]');return v&&v!==prior&&v;},'fresh Archive');
 choose().click();await wait(pick,'fresh picker');setProject(f.p.id);await page();select();
 hold=true;release=null;assess().click();await wait(()=>release,'held world');f.move(f.b);await update();release();await new Promise(r=>setTimeout(r,20));
 assert.equal(panel.querySelector('[aria-label="Retained source provenance assessment"]'),null);assert.equal(view.isConnected,false);f.move(f.a);
 const main=fs.readFileSync(new URL('../src/desktop/main.js',import.meta.url),'utf8'),start=main.indexOf("  ipcMain.handle('liminal2d:call', async (event, name, args, scope) => {"),end=main.indexOf('\n  });',start);
 assert.ok(start>=0&&end>start);const win={webContents:{mainFrame:{}}},event={sender:win.webContents,senderFrame:win.webContents.mainFrame},worlds={activeId:f.a.id};let handler,bridge;
 vm.runInNewContext(main.slice(start,end+6),{api:f.api,win,worlds,ipcMain:{handle:(_ch,fn)=>{handler=fn;}}});
 vm.runInNewContext(fs.readFileSync(new URL('../src/desktop/preload.js',import.meta.url),'utf8'),{require:()=>({contextBridge:{exposeInMainWorld:(_n,v)=>{bridge=v;}},ipcRenderer:{invoke:(_ch,...args)=>handler(event,...args)}})});
 const s=f.page(),args=[s.worldId,s.scope,{projectId:s.projectId,ticket:s.ticket,memoryIds:[f.first.id]}];
 await assert.rejects(bridge.call(action,...args),/active world changed/);
 await assert.rejects(bridge.scopedCall('wrong',action,...args));await assert.rejects(bridge.scopedCall(f.a.id,action,...args,1));
 assert.equal((await handler({sender:win.webContents,senderFrame:{}},action,args,f.a.id)).error,'Invalid sender.');
 assert.equal((await bridge.scopedCall(f.a.id,action,...args)).records[0].sourceReference,'recorded');
});

test('Stop and Resume discard rendered provenance and private packets immediately, even held or failed; accepted external pause clears before later refresh',async t=>{
 keepGlobals(t,'window','document');const f=fixture(t);
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
 Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 let paused=false,pauseDone,holdRefresh=false,refreshDone,update;const calls=[];
 const call=async(name,...args)=>{
  calls.push(name);
  if(name==='summary')return {worldId:f.active().id,worldLabel:'Archive',projects:[],receipts:[],jobs:[],events:[],paused};
  if(name==='pause')return new Promise((resolve,reject)=>{pauseDone=ok=>{if(!ok){reject(Error('Pause request failed'));return;}paused=args[0];f.hub.clearAdvisory();resolve({paused});};});
  if(name==='harnessState'&&holdRefresh)return new Promise(resolve=>refreshDone=()=>resolve(f.api[name](...args)));
  if(!f.api[name])throw Error('Unavailable');return f.api[name](...args);
 };
 window.mall={call,scopedCall:(_w,...args)=>call(...args),onUpdate(fn){update=fn;},onHarness(){}};
 await import('../src/ui/app.mjs?research-provenance-stop-resume');
 const panel=document.getElementById('panel'),stop=document.getElementById('stop'),root=()=>panel.querySelector('[aria-label="Offline research collection"]');
 const btn=(name,r=root())=>[...r.querySelectorAll('button')].find(b=>b.textContent===name);
 const finder=document.getElementById('finder-dialog'),query=document.getElementById('finder-query');
 finder.showModal=()=>{finder.open=true;};finder.close=()=>{finder.open=false;};
 await wait(()=>document.querySelector('#district-strip [data-district="archive"]'),'Archive');
 document.querySelector('#district-strip [data-district="archive"]').click();btn('Memory Archive',panel).click();await wait(root,'open Archive');
 const reopen=async()=>{
  const old=root();document.getElementById('finder-open').click();query.value='>MEM';query.dispatchEvent(new window.Event('input'));
  query.dispatchEvent(Object.assign(new window.Event('keydown',{bubbles:true,cancelable:true}),{key:'Enter'}));
  await wait(()=>root()&&root()!==old,'reopened Research Institute');
 };
 const pick=async()=>{
  btn('Choose research project').click();
  const select=await wait(()=>root()?.querySelector('[aria-label="Project for offline research collection"]'),'project picker');
  for(const o of select.querySelectorAll('option'))o.selected=o.value===f.p.id;select.dispatchEvent(new window.Event('change'));
  btn('Load research records').click();
  const item=await wait(()=>root()?.querySelector('[aria-label="Include Document evidence · version 1"]'),'source');
  item.checked=true;item.dispatchEvent(new window.Event('change'));
 };
 const assess=async()=>{await pick();btn('Assess source provenance').click();await wait(()=>root()?.querySelector('[aria-label="Retained source provenance assessment"]'),'assessment');};
 const build=async()=>{await pick();const approval=root().querySelector('[aria-label="Approve exact private research collection"]');approval.checked=true;approval.dispatchEvent(new window.Event('change'));btn('Build private offline collection').click();const out=await wait(()=>root()?.querySelector('[aria-label="Private offline research collection JSON"]'),'private collection');assert.equal(JSON.parse(out.value).records[0].body,BODY);};
 const press=async(ok)=>{
  const old=root(),ordinary=panel.querySelector('.memory-archive');
  const stale=btn('Assess source provenance',old),count=calls.filter(n=>n==='harnessResearchProvenanceAssess').length;
  pauseDone=null;stop.click();assert.equal(root(),null,'research subtree removed synchronously before IPC acknowledgement');
  assert.ok(ordinary?.isConnected,'general Archive is not removed');
  await wait(()=>pauseDone,'held pause');assert.equal(root(),null);assert.equal(old.isConnected,false);
  stale.click();assert.equal(calls.filter(n=>n==='harnessResearchProvenanceAssess').length,count);
  pauseDone(ok);await new Promise(r=>setTimeout(r,30));
  if(ok)await wait(root,'new research view after confirmed pause state');else assert.equal(root(),null,'failed acknowledgement cannot restore private result');
  return old;
 };
 await assess();await press(false);assert.equal(paused,false);
 await reopen();await assess();await press(true);assert.equal(paused,true);
 await build();await press(false);assert.equal(paused,true);
 await reopen();await build();await press(true);assert.equal(paused,false);
 await assess();const old=root(),ordinary=panel.querySelector('.memory-archive');
 // Simulate an independently accepted pause state while the next crew/
 // harness read remains held. The old assessment cannot survive the await.
 paused=true;holdRefresh=true;refreshDone=null;const pending=update();
 await wait(()=>refreshDone,'held later refresh');assert.equal(root(),null);assert.equal(old.isConnected,false);assert.ok(ordinary.isConnected);
 holdRefresh=false;refreshDone();await pending;await wait(root,'new independent pause state');
 assert.equal(root().querySelector('[aria-label="Retained source provenance assessment"]'),null);
});
