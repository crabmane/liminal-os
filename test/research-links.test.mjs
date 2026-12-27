import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {randomUUID} from 'node:crypto';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {tempDir} from './tempdir.js';
import {HarnessHub} from '../src/harness/desktop.js';
import {GRAPH} from '../src/harness/research-collection.js';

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

const graph=(f,s,ids,extra={})=>f.api.harnessResearchLinks(s.worldId,s.scope,{projectId:s.projectId,ticket:s.ticket,memoryIds:ids,...extra});
test('actual selected retained records map exact recorded value equality, isolated nodes and no raw values or mutation',t=>{
 const f=fixture(t),{h}=f;
 const twin=f.make('Same reference','TWIN_PRIVATE_BODY','document',REF);
 const linked=f.make('Same attribution','LINKED_PRIVATE_BODY','agent','different',f.agent.id,f.task.id);
 const foreign=h.memory.create({scope:'project',ownerId:f.q.id,title:'Foreign twin',body:'foreign',sourceRef:REF,agentId:f.agent.id,taskId:f.task.id});
 h.run('UPDATE memories SET source_ref=CAST(? AS TEXT) WHERE id=?',Buffer.from([255]),f.unavailable.id);
 const unsafe=f.make('Unsafe duplicate','unsafe','import','safe');
 h.run('UPDATE memories SET source_ref=CAST(? AS TEXT) WHERE id=?',Buffer.from([255]),unsafe.id);
 const changes=h.get('SELECT total_changes() n').n,events=h.events.list({limit:1000}),s=f.page();
 const ids=[f.first.id,twin.id,f.second.id,linked.id,f.unavailable.id,unsafe.id],v=graph(f,s,ids);
 assert.deepEqual(v,{format:GRAPH,worldId:s.worldId,scope:s.scope,projectId:s.projectId,
  nodes:ids.map(memoryId=>{const e=s.entries.find(x=>x.memoryId===memoryId);return {memoryId,version:e.version,sha256:e.sha256};}),
  edges:[{from:f.first.id,to:twin.id,relation:'same-recorded-source-reference'},{from:f.second.id,to:linked.id,relation:'same-recorded-agent-identifier'},{from:f.second.id,to:linked.id,relation:'same-recorded-task-identifier'}]});
 assert.doesNotMatch(JSON.stringify(v),/PRIVATE_|metadataTag|sourceRef|agentLink|taskLink/);
 assert.ok(!JSON.stringify(v).includes(f.agent.id));assert.ok(!JSON.stringify(v).includes(f.task.id));assert.ok(!JSON.stringify(v).includes(foreign.id));
 assert.equal(h.get('SELECT total_changes() n').n,changes);assert.deepEqual(h.events.list({limit:1000}),events);
 assert.throws(()=>graph(f,s,ids));assert.throws(()=>f.assess(s,ids));assert.throws(()=>f.build(s,ids));
 const no=graph(f,f.page(),[f.first.id,f.missing.id]);assert.deepEqual(no.edges,[]);
 f.hub.close(f.a.id);f.hub.open(f.a.id,f.a.root,{paused:true});
 assert.deepEqual(graph(f,f.page(),ids).edges,v.edges);
});
test('research links rejects stale metadata, body, alias, scope drift, deadline, malformed and foreign selection',t=>{
 const f=fixture(t),{h}=f,ids=[f.first.id,f.second.id];
 for(const bad of [[ids[0]],[],[ids[0],ids[0]],[ids[0],f.foreign.id],[ids[0],f.colony.id],Array(7).fill(ids[0]),new Proxy(ids,{get(){assert.fail('proxy invoked');}})]){
  const s=f.page();assert.throws(()=>graph(f,s,bad));assert.throws(()=>graph(f,s,ids));
 }
 let s=f.page();assert.throws(()=>graph(f,s,ids,{extra:true}));assert.throws(()=>f.api.harnessResearchLinks(s.worldId,s.scope,{projectId:s.projectId,ticket:s.ticket,get memoryIds(){assert.fail('getter');}}));
 s=f.page();h.run('UPDATE memories SET source_ref=? WHERE id=?','changed',f.first.id);assert.throws(()=>graph(f,s,ids),/unavailable/);
 s=f.page();h.memory.update(f.first.id,{body:'changed body'});assert.throws(()=>graph(f,s,ids),/unavailable/);
 s=f.page();f.hub.open('alias',f.a.root,{paused:true});let queries=0;const get=h.get.bind(h);h.get=(...args)=>{queries++;return get(...args);};try{assert.throws(()=>graph(f,s,ids),/scope/);assert.equal(queries,0);}finally{h.get=get;f.hub.close('alias');}
 s=f.page();h.get=(...args)=>{const v=get(...args);if(String(args[0]).includes('sourceRef'))f.setResolver(()=>f.b);return v;};try{assert.throws(()=>graph(f,s,ids));}finally{h.get=get;f.setResolver(()=>f.a);}
 const real=process.hrtime.bigint;let tick=real();process.hrtime.bigint=()=>tick;try{s=f.page();tick+=60000000000n;assert.throws(()=>graph(f,s,ids));}finally{process.hrtime.bigint=real;}
 s=f.page();h.memory.remove(f.second.id);assert.throws(()=>graph(f,s,ids),/unavailable/);
});
test('actual Station Archive selected research links, separate operations, stale controls and native IPC guard',async t=>{
 keepGlobals(t,'window','document');const f=fixture(t);f.make('Shared evidence','PRIVATE_TWIN_BODY','document',REF);
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
 Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 let hold=false,release=null,forge=null,update,holdState=false,releaseState;const calls=[];
 const action='harnessResearchLinks';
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
 const choose=()=>btn('Choose research project',view),load=()=>btn('Load research records',view),assess=()=>btn('Map retained research links',view),pick=()=>view.querySelector('[aria-label="Project for offline research collection"]');
 const chosen=()=>view.querySelector('[aria-label="Include Document evidence · version 1"]'),build=()=>btn('Build private offline collection',view),approve=()=>view.querySelector('[aria-label="Approve exact private research collection"]');
 const report=()=>view.querySelector('[aria-label="Retained research links graph"]');
 const setProject=p=>{for(const o of pick().querySelectorAll('option'))o.selected=o.value===p;pick().dispatchEvent(new window.Event('change'));};
 const page=async()=>{load().click();await wait(assess,'page loaded');};
 const select=()=>{for(const title of ['Document evidence','Shared evidence']){const c=view.querySelector('[aria-label="Include '+title+' · version 1"]');c.checked=true;c.dispatchEvent(new window.Event('change'));}};
 choose().click();await wait(pick,'project picker');setProject(f.p.id);await page();
 assert.equal(assess().disabled,true);assert.equal(build().disabled,true);assess().click();assert.equal(calls.filter(n=>n===action).length,0);
 select();assert.equal(assess().disabled,false);assert.equal(build().disabled,true);assert.equal(approve().checked,false);
 assess().click();await wait(report,'real selected report');assert.match(report().textContent,/2 revisions · 1 recorded matches/);
 assert.match(report().textContent,/Same recorded source reference/);
 assert.match(report().textContent,/not that the actual source, agent or task is verified/);
 assert.doesNotMatch(report().textContent,/PRIVATE_|FOREIGN_|COLONY_/);
 assert.equal(report().querySelector('textarea'),null);assert.equal(assess().disabled,true);assert.equal(build().disabled,true);
 // Old page controls cannot dispatch; fresh explicit selection is required.
 const old=assess();await page();const count=calls.filter(n=>n===action).length;old.click();assert.equal(calls.filter(n=>n===action).length,count);
 select();view.parentElement.inert=true;assess().click();assert.equal(calls.filter(n=>n===action).length,count);view.parentElement.inert=false;
 // A private field or incorrect category supplied by a malformed response is refused.
 forge=r=>({...r,edges:r.edges.map(x=>({...x,sourceRef:REF}))});assess().click();
 await wait(()=>view.textContent.includes('Research links unavailable or changed'),'forged reply refused');assert.equal(report(),null);forge=null;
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
 release();await new Promise(r=>setTimeout(r,20));assert.equal(prior.isConnected,false);assert.equal(prior.querySelector('[aria-label="Retained research links graph"]'),null);
 hold=false;holdState=false;releaseState();view=await wait(()=>{const v=panel.querySelector('[aria-label="Offline research collection"]');return v&&v!==prior&&v;},'fresh Archive');
 choose().click();await wait(pick,'fresh picker');setProject(f.p.id);await page();select();
 hold=true;release=null;assess().click();await wait(()=>release,'held world');f.move(f.b);await update();release();await new Promise(r=>setTimeout(r,20));
 assert.equal(panel.querySelector('[aria-label="Retained research links graph"]'),null);assert.equal(view.isConnected,false);f.move(f.a);
 const main=fs.readFileSync(new URL('../src/desktop/main.js',import.meta.url),'utf8'),start=main.indexOf("  ipcMain.handle('liminal2d:call', async (event, name, args, scope) => {"),end=main.indexOf('\n  });',start);
 assert.ok(start>=0&&end>start);const win={webContents:{mainFrame:{}}},event={sender:win.webContents,senderFrame:win.webContents.mainFrame},worlds={activeId:f.a.id};let handler,bridge;
 vm.runInNewContext(main.slice(start,end+6),{api:f.api,win,worlds,ipcMain:{handle:(_ch,fn)=>{handler=fn;}}});
 vm.runInNewContext(fs.readFileSync(new URL('../src/desktop/preload.js',import.meta.url),'utf8'),{require:()=>({contextBridge:{exposeInMainWorld:(_n,v)=>{bridge=v;}},ipcRenderer:{invoke:(_ch,...args)=>handler(event,...args)}})});
 const s=f.page(),args=[s.worldId,s.scope,{projectId:s.projectId,ticket:s.ticket,memoryIds:[f.first.id,f.second.id]}];
 await assert.rejects(bridge.call(action,...args),/active world changed/);
 await assert.rejects(bridge.scopedCall('wrong',action,...args));await assert.rejects(bridge.scopedCall(f.a.id,action,...args,1));
 assert.equal((await handler({sender:win.webContents,senderFrame:{}},action,args,f.a.id)).error,'Invalid sender.');
 assert.deepEqual((await bridge.scopedCall(f.a.id,action,...args)).edges,[]);
});

test('Stop and Resume discard rendered research links immediately, even held or failed; accepted external pause clears before later refresh',async t=>{
 keepGlobals(t,'window','document');const f=fixture(t);f.make('Shared evidence','PRIVATE_TWIN_BODY','document',REF);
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
 await import('../src/ui/app.mjs?research-links-stop-resume');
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
  item.checked=true;item.dispatchEvent(new window.Event('change'));const other=root().querySelector('[aria-label="Include Shared evidence · version 1"]');other.checked=true;other.dispatchEvent(new window.Event('change'));
 };
 const assess=async()=>{await pick();btn('Map retained research links').click();await wait(()=>root()?.querySelector('[aria-label="Retained research links graph"]'),'assessment');};
 const press=async(ok)=>{
  const old=root(),ordinary=panel.querySelector('.memory-archive');
  const stale=btn('Map retained research links',old),count=calls.filter(n=>n==='harnessResearchLinks').length;
  pauseDone=null;stop.click();assert.equal(root(),null,'research subtree removed synchronously before IPC acknowledgement');
  assert.ok(ordinary?.isConnected,'general Archive is not removed');
  await wait(()=>pauseDone,'held pause');assert.equal(root(),null);assert.equal(old.isConnected,false);
  stale.click();assert.equal(calls.filter(n=>n==='harnessResearchLinks').length,count);
  pauseDone(ok);await new Promise(r=>setTimeout(r,30));
  if(ok)await wait(root,'new research view after confirmed pause state');else assert.equal(root(),null,'failed acknowledgement cannot restore private result');
  return old;
 };
 await assess();await press(false);assert.equal(paused,false);
 await reopen();await assess();await press(true);assert.equal(paused,true);
 await assess();await press(false);assert.equal(paused,true);
 await reopen();await assess();await press(true);assert.equal(paused,false);
 await assess();const old=root(),ordinary=panel.querySelector('.memory-archive');
 // Simulate an independently accepted pause state while the next crew/
 // harness read remains held. The old assessment cannot survive the await.
 paused=true;holdRefresh=true;refreshDone=null;const pending=update();
 await wait(()=>refreshDone,'held later refresh');assert.equal(root(),null);assert.equal(old.isConnected,false);assert.ok(ordinary.isConnected);
 holdRefresh=false;refreshDone();await pending;await wait(root,'new independent pause state');
 assert.equal(root().querySelector('[aria-label="Retained research links graph"]'),null);
});

test('maximum graph has 45 ordered unique pair relations and records unavailable or distinct bytes never match',t=>{
 const f=fixture(t),{h}=f,ids=[];
 for(let i=0;i<6;i++)ids.push(f.make('Record '+i,'body '+i,'document',REF,f.agent.id,f.task.id).id);
 let g=graph(f,f.page(),ids);assert.equal(g.nodes.length,6);assert.equal(g.edges.length,45);assert.equal(new Set(g.edges.map(e=>JSON.stringify(e))).size,45);
 h.run('UPDATE memories SET source_ref=? WHERE id=?',REF.toLowerCase(),ids[0]);
 h.run('UPDATE memories SET source_ref=? WHERE id=?','x'.repeat(1601),ids[1]);
 h.run('UPDATE memories SET source_ref=? WHERE id=?','x'.repeat(1601),ids[2]);
 for(const id of ids)h.run('UPDATE memories SET agent_id=NULL,task_id=NULL WHERE id=?',id);
 g=graph(f,f.page(),ids);assert.deepEqual(g.edges,[{from:ids[3],to:ids[4],relation:'same-recorded-source-reference'},{from:ids[3],to:ids[5],relation:'same-recorded-source-reference'},{from:ids[4],to:ids[5],relation:'same-recorded-source-reference'}]);
});
