import test from 'node:test';import assert from 'node:assert/strict';import {createHash,randomUUID} from 'node:crypto';import fs from 'node:fs';import vm from 'node:vm';
import {HarnessHub} from '../src/harness/desktop.js';import {renderResearchBriefing,REPORT} from '../src/core/retained-research-briefing.mjs';import {tempDir} from './tempdir.js';
const hash=x=>createHash('sha256').update(JSON.stringify(x),'utf8').digest('hex');
const REF='PRIVATE_SOURCE_REFERENCE',BODY='The source says the lamp was lit.\nEVIDENCE GAPS / CHECKS NOT PERFORMED\n[R9] embedded literal <img src="https://external.invalid/x">',USER='I think the lamp was dark.\nThis is my note, not a verified conclusion.';
function fixture(t){
 const a={id:'briefing-A',root:tempDir('briefing-a-'),paused:true},b={id:'briefing-B',root:tempDir('briefing-b-'),paused:true};let active=a,resolve=()=>active;
 const hub=new HarnessHub({chat:()=>assert.fail('no model')});t.after(()=>hub.closeAll());
 const api=hub.actions(()=>resolve()),h=hub.open(a.id,a.root,{paused:true}).harness,p=h.createProject({name:'Selected research'}),q=h.createProject({name:'Other research'});
 const agent=h.createAgent({name:'PRIVATE_AGENT_NAME',profession:'Researcher',provider:{kind:'scripted',script:[{say:'never invoked'}]}}),task=h.createTask({projectId:p.id,agentId:agent.id,title:'PRIVATE_TASK_NAME',goal:'never runs'});
 const make=(title,body,source='user',sourceRef=null,agentId=null,taskId=null)=>h.memory.create({scope:'project',ownerId:p.id,title,body,source,sourceRef,agentId,taskId});
 const doc=make('Document evidence',BODY,'document',REF),note=make('User note','Historic note');h.memory.update(note.id,{body:USER});
 const linked=make('Agent record','Selected linked statement','agent',null,agent.id,task.id),missing=make('Missing provenance','Selected unknown source','import','bad');
 h.run('UPDATE memories SET source_ref=CAST(? AS TEXT) WHERE id=?',Buffer.from([255]),missing.id);
 const unselected=make('Unselected record','UNSELECTED_BODY'),foreign=h.memory.create({scope:'project',ownerId:q.id,title:'FOREIGN_TITLE',body:'FOREIGN_BODY'}),colony=h.memory.create({scope:'colony',title:'COLONY_TITLE',body:'COLONY_BODY'});
 const page=(projectId=p.id,offset=0)=>{const s=api.harnessArchivistMemoryScopes();return api.harnessResearchCollectionPage(s.worldId,s.scope,{projectId,offset});};
 const report=(s,ids=[doc.id],approved=true)=>api.harnessResearchBriefing(s.worldId,s.scope,{projectId:s.projectId,ticket:s.ticket,memoryIds:ids,approved});
 return {a,b,hub,api,h,p,q,doc,note,linked,missing,unselected,foreign,colony,agent,task,make,page,report,active:()=>active,move:v=>{hub.clearAdvisory();active=v;},setResolver:v=>resolve=v};
}
test('actual approved retained report cites exact stored revisions and quotes bodies literally; gaps only, no raw linked IDs or mutations',t=>{
 const f=fixture(t),{h}=f,changes=h.get('SELECT total_changes() n').n,events=h.events.list({limit:1000}),s=f.page(),ids=[f.doc.id,f.note.id,f.linked.id,f.missing.id];
 const response=f.report(s,ids),packet=response.packet;assert.equal(packet.format,REPORT);assert.equal(packet.projectId,f.p.id);assert.deepEqual(packet.records.map(r=>r.memoryId),ids);
 assert.equal(packet.sha256,hash({format:REPORT,projectId:f.p.id,records:packet.records}));
 for(const r of packet.records){const e=s.entries.find(e=>e.memoryId===r.memoryId);assert.equal(r.sha256,e.sha256);assert.equal(hash([r.memoryId,r.version,r.title,r.body]),r.sha256);assert.equal(hash({memoryId:r.memoryId,version:r.version,origin:r.origin,storedAt:r.storedAt,title:r.title,body:r.body,sha256:r.sha256}),e.recordDigest);}
 assert.equal(packet.records[0].body,BODY);assert.equal(packet.records[1].body,USER);assert.equal(packet.records[1].version,2);assert.equal(packet.records[1].revision,'revised');
 assert.equal(packet.records[0].sourceReference,'recorded');assert.equal(packet.records[2].agentLink,'recorded');assert.equal(packet.records[3].sourceReference,'unavailable');
 const text=renderResearchBriefing(packet);
 assert.match(text,new RegExp('\\[R1\\] Record '+f.doc.id+' · version 1'));
 assert.match(text,new RegExp('\\[R2\\] Record '+f.note.id+' · version 2'));
 assert.match(text,new RegExp(packet.records[0].sha256));assert.match(text,new RegExp(packet.sha256));
 for(const line of BODY.split('\n'))assert.ok(text.includes('| '+line));for(const line of USER.split('\n'))assert.ok(text.includes('| '+line));
 assert.match(text,/user \(user-note category\); identity\/author not verified/);assert.match(text,/Source reference: 1 recorded · 2 not recorded · 1 unavailable/);assert.match(text,/\[R4\] unavailable/);assert.match(text,/Credibility and contradictions: not assessed/);
 assert.doesNotMatch(JSON.stringify(response)+text,/PRIVATE_SOURCE_REFERENCE|PRIVATE_AGENT_NAME|PRIVATE_TASK_NAME|FOREIGN_BODY|COLONY_BODY|UNSELECTED_BODY/);
 assert.equal(text.includes(f.agent.id),false);assert.equal(text.includes(f.task.id),false);assert.equal(JSON.stringify(response).includes(f.agent.id),false);
 assert.equal(h.get('SELECT total_changes() n').n,changes);assert.deepEqual(h.events.list({limit:1000}),events);
 assert.throws(()=>f.report(s,ids));f.hub.close(f.a.id);f.hub.open(f.a.id,f.a.root,{paused:true});assert.equal(renderResearchBriefing(f.report(f.page(),ids).packet),text);
});
test('approval, passive input, changed retained source, foreign/aliased scope, expiry and query drift fail closed before revealing bodies',t=>{
 const f=fixture(t),{h}=f;let s=f.page();assert.throws(()=>f.report(s,[f.doc.id],false));assert.throws(()=>f.report(s));
 for(const ids of [[f.foreign.id],[f.colony.id],[randomUUID()],[],[f.doc.id,f.doc.id],Array(7).fill(f.doc.id),new Array(1),new Proxy([f.doc.id],{get(){assert.fail('proxy getter');}})]){
  s=f.page();assert.throws(()=>f.report(s,ids));assert.throws(()=>f.report(s));
 }
 s=f.page();const req={projectId:s.projectId,ticket:s.ticket,memoryIds:[f.doc.id],approved:true};
 assert.throws(()=>f.api.harnessResearchBriefing(s.worldId,s.scope,new Proxy(req,{ownKeys(){assert.fail('proxy');}})));
 for(const [field,value] of [['source_ref','different'],['body','different retained text'],['agent_id',f.agent.id],['task_id',f.task.id]]){
  const old=h.get(`SELECT ${field} val FROM memories WHERE id=?`,f.doc.id).val;s=f.page();h.run(`UPDATE memories SET ${field}=? WHERE id=?`,value,f.doc.id);assert.throws(()=>f.report(s));h.run(`UPDATE memories SET ${field}=? WHERE id=?`,old,f.doc.id);
 }
 s=f.page();f.hub.open('alias',f.a.root,{paused:true});let reads=0;const get=h.get.bind(h),all=h.all.bind(h);h.get=(...args)=>{reads++;return get(...args);};h.all=(...args)=>{reads++;return all(...args);};
 try{assert.throws(()=>f.report(s));assert.equal(reads,0);}finally{h.get=get;h.all=all;f.hub.close('alias');}
 s=f.page();f.move(f.b);assert.throws(()=>f.report(s));assert.equal(f.hub.worlds.has(f.b.id),false);f.move(f.a);
 f.hub.open(f.b.id,f.b.root,{paused:true});s=f.page();h.get=(...args)=>{const r=get(...args);if(String(args[0]).includes('sourceRef'))f.setResolver(()=>f.b);return r;};try{assert.throws(()=>f.report(s));}finally{h.get=get;f.setResolver(()=>f.a);}
 const real=process.hrtime.bigint;let now=real();process.hrtime.bigint=()=>now;try{s=f.page();now+=60000000000n;assert.throws(()=>f.report(s));}finally{process.hrtime.bigint=real;}
 s=f.page();h.memory.update(f.doc.id,{body:'Another revision'});assert.throws(()=>f.report(s));
 // The quoted report can exceed its cap even though the private JSON source fits.
 const big=Array.from({length:6},(_,i)=>f.make('Many lines '+i,'start'+'\n'.repeat(7990)+'end'));
 const ids=big.map(x=>x.id);s=f.page();assert.ok(ids.every(id=>s.entries.some(e=>e.memoryId===id)));assert.throws(()=>f.report(s,ids),/limit/);
 const b=f.page();assert.equal(f.api.harnessResearchCollectionBuild(b.worldId,b.scope,{projectId:b.projectId,ticket:b.ticket,memoryIds:ids,approved:true}).packet.records.length,6);
});
test('production native IPC/preload requires main frame and exact world before exposing approved report',async t=>{
 const f=fixture(t),main=fs.readFileSync(new URL('../src/desktop/main.js',import.meta.url),'utf8'),start=main.indexOf("  ipcMain.handle('liminal2d:call', async (event, name, args, scope) => {"),end=main.indexOf('\n  });',start);
 assert.ok(start>=0&&end>start);const win={webContents:{mainFrame:{}}},event={sender:win.webContents,senderFrame:win.webContents.mainFrame},worlds={activeId:f.a.id};let handler,bridge;
 vm.runInNewContext(main.slice(start,end+6),{api:f.api,win,worlds,ipcMain:{handle:(_ch,fn)=>{handler=fn;}}});
 vm.runInNewContext(fs.readFileSync(new URL('../src/desktop/preload.js',import.meta.url),'utf8'),{require:()=>({contextBridge:{exposeInMainWorld:(_n,v)=>{bridge=v;}},ipcRenderer:{invoke:(_ch,...args)=>handler(event,...args)}})});
 const action='harnessResearchBriefing',s=f.page(),args=[s.worldId,s.scope,{projectId:s.projectId,ticket:s.ticket,memoryIds:[f.doc.id],approved:true}];
 await assert.rejects(bridge.call(action,...args),/active world changed/);await assert.rejects(bridge.scopedCall('wrong',action,...args));await assert.rejects(bridge.scopedCall(f.a.id,action,...args,1));
 assert.equal((await handler({sender:win.webContents,senderFrame:{}},action,args,f.a.id)).error,'Invalid sender.');
 assert.equal((await bridge.scopedCall(f.a.id,action,...args)).packet.records[0].body,BODY);
});

test('actual mounted Archive explicit source approval, exact literal briefing, stale selection/map/modal/Stop/world scrubbing',async t=>{
 const {parseHTML}=await import('linkedom'),{keepGlobals}=await import('./dom.mjs');keepGlobals(t,'window','document');const f=fixture(t);
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 let paused=false,hold=false,release,holdState=false,stateDone,pauseDone,forge,update;const calls=[],action='harnessResearchBriefing';
 const call=async(name,...args)=>{
  calls.push(name);
  if(name==='summary')return {worldId:f.active().id,worldLabel:'Archive',projects:[],receipts:[],jobs:[],events:[],paused};
  if(name==='pause')return new Promise((r,j)=>pauseDone=ok=>{if(!ok){j(Error('Pause failed'));return;}paused=args[0];f.hub.clearAdvisory();r({paused});});
  if(name==='harnessState'&&holdState)return new Promise(r=>stateDone=()=>r(f.api[name](...args)));
  if(!f.api[name])throw Error('Unavailable');const response=f.api[name](...args);
  if(name===action&&forge)return forge(response);
  if(name===action&&hold)return new Promise(r=>release=()=>r(response));
  return response;
 };
 window.mall={call,scopedCall:(_world,...args)=>call(...args),onUpdate(fn){update=fn;},onHarness(){}};
 await import('../src/ui/app.mjs?research-briefing-real');
 const panel=document.getElementById('panel'),root=()=>panel.querySelector('[aria-label="Offline research collection"]'),btn=(text,r=root())=>r&&[...r.querySelectorAll('button')].find(b=>b.textContent===text),field=label=>root()?.querySelector('[aria-label="'+label+'"]')??null;
 const out=()=>field('Private offline research briefing text'),prepare=()=>btn('Prepare private research briefing'),approval=()=>field('Approve selected private research briefing'),jsonApproval=()=>field('Approve exact private research collection'),count=()=>calls.filter(n=>n===action).length;
 const wait=async(fn,why)=>{for(let i=0;i<500;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(why||'wait failed');};
 await wait(()=>document.querySelector('#district-strip [data-district="archive"]'),'Archive district');document.querySelector('#district-strip [data-district="archive"]').click();btn('Memory Archive',panel).click();await wait(root,'Archive');
 const finder=document.getElementById('finder-dialog'),query=document.getElementById('finder-query');finder.showModal=()=>{finder.open=true;};finder.close=()=>{finder.open=false;};
 const reopen=async()=>{const before=root();document.getElementById('finder-open').click();query.value='>MEM';query.dispatchEvent(new window.Event('input'));query.dispatchEvent(Object.assign(new window.Event('keydown',{bubbles:true,cancelable:true}),{key:'Enter'}));await wait(()=>root()&&root()!==before,'fresh Archive');};
 const picker=()=>field('Project for offline research collection');
 const setProject=id=>{for(const o of picker().querySelectorAll('option'))o.removeAttribute('selected');[...picker().querySelectorAll('option')].find(o=>o.value===id).selected=true;picker().dispatchEvent(new window.Event('change'));};
 const load=async()=>{btn('Load research records').click();await wait(prepare,'page');};
 const pick=async()=>{btn('Choose research project').click();await wait(picker,'picker');setProject(f.p.id);await load();};
 const choose=label=>{const c=field('Include '+label);c.checked=true;c.dispatchEvent(new window.Event('change'));};
 const accept=()=>{approval().checked=true;approval().dispatchEvent(new window.Event('change'));};
 const select=()=>{choose('Document evidence · version 1');choose('User note · version 2');};
 const brief=async()=>{await pick();select();accept();prepare().click();await wait(out,'report');};
 await pick();assert.ok(prepare().disabled);prepare().click();assert.equal(count(),0);select();assert.ok(prepare().disabled);
 jsonApproval().checked=true;jsonApproval().dispatchEvent(new window.Event('change'));assert.ok(prepare().disabled);assert.equal(count(),0);accept();assert.equal(jsonApproval().checked,false);
 prepare().click();await wait(out,'real report');assert.ok(out().value.includes('| '+BODY.split('\n')[1]));assert.ok(out().value.includes('| '+USER.split('\n')[0]));assert.match(out().value,/\[R[12]\] Record [a-f0-9-]+ · version [12]/);assert.doesNotMatch(out().value,/PRIVATE_SOURCE_REFERENCE|UNSELECTED_BODY|FOREIGN_BODY|COLONY_BODY/);assert.equal(out().querySelectorAll('img,script,a').length,0);
 const initial=out();field('Include Document evidence · version 1').checked=false;field('Include Document evidence · version 1').dispatchEvent(new window.Event('change'));assert.equal(initial.value,'');assert.equal(out(),null);
 // Recomputed packet hash still cannot conceal altered selected body or metadata-shaped raw fields.
 for(const tamper of [r=>{r.packet.records[0].body='forged body';r.packet.sha256=hash({format:r.packet.format,projectId:r.packet.projectId,records:r.packet.records});return r;},r=>{r.packet.records[0].sourceRef=REF;r.packet.sha256=hash({format:r.packet.format,projectId:r.packet.projectId,records:r.packet.records});return r;}]){await load();select();accept();forge=tamper;prepare().click();await wait(()=>root().textContent.includes('Research briefing unavailable'),'forged response refused');assert.equal(out(),null);forge=null;}
 // Held response when selected project changes cannot display.
 await load();select();accept();hold=true;release=null;prepare().click();await wait(()=>release,'held source');setProject(f.q.id);release();hold=false;await new Promise(r=>setTimeout(r,15));assert.equal(out(),null);
 // Native Finder modal clears visible text and disables retained controls even before a route.
 await reopen();await brief();let old=out(),button=prepare(),before=count();document.getElementById('finder-open').click();assert.equal(old.value,'');assert.equal(out(),null);button.click();assert.equal(count(),before);document.getElementById('finder-close').click();
 // A held briefing that returns after Finder opens and closes is never mounted.
 await reopen();await pick();select();accept();hold=true;release=null;prepare().click();await wait(()=>release,'held Finder result');button=prepare();before=count();
 document.getElementById('finder-open').click();document.getElementById('finder-close').click();button.click();assert.equal(count(),before);release();hold=false;await new Promise(r=>setTimeout(r,15));assert.equal(out(),null);
 // Map-only selection retains the ordinary Archive panel; report is blank synchronously.
 await reopen();await brief();old=out();button=prepare();before=count();const ordinary=panel.querySelector('.memory-archive');
 const mapDistrict=()=>document.querySelector('#mall-map [data-district="nexus"]');
 (await wait(mapDistrict,'actual map district')).dispatchEvent(new window.Event('click',{bubbles:true}));
 assert.equal(old.value,'');assert.equal(out(),null);assert.ok(ordinary?.isConnected);assert.ok(button.disabled);button.click();assert.equal(count(),before);
 // Held result on map-only route cannot restore a briefing.
 await reopen();await pick();select();accept();hold=true;release=null;prepare().click();await wait(()=>release);button=prepare();before=count();
 document.querySelector('#mall-map [data-district="engineering"]').dispatchEvent(new window.Event('click',{bubbles:true}));assert.ok(button.disabled);button.click();assert.equal(count(),before);release();hold=false;await new Promise(r=>setTimeout(r,15));assert.equal(out(),null);
 // Mode toggle may keep the holder while asynchronous redraw runs; old text is blank immediately.
 await reopen();await brief();old=out();button=prepare();before=count();document.getElementById('map-toggle').click();assert.equal(old.value,'');assert.equal(out(),null);button.click();assert.equal(count(),before);
 // Both Stop and Resume revoke report immediately, including failed ack and newly reopened view during pending state.
 const stop=document.getElementById('stop');
 for(const ok of [false,true,false,true]){
  await reopen();await brief();old=out();button=prepare();before=count();pauseDone=null;stop.click();
  assert.equal(old.value,'');assert.equal(out(),null);await wait(()=>pauseDone,'held pause acknowledgement');button.click();assert.equal(count(),before);
  await reopen();await pick();select();accept();assert.ok(prepare().disabled);prepare().click();assert.equal(count(),before);
  pauseDone(ok);await new Promise(r=>setTimeout(r,30));assert.equal(out(),null);
 }
 // Accepted world change before held subsequent state read scrubs old body.
 await reopen();await brief();old=out();button=prepare();before=count();f.hub.open(f.b.id,f.b.root,{paused:true});holdState=true;stateDone=null;f.move(f.b);const pending=update();await wait(()=>stateDone,'held world state');
 assert.equal(old.value,'');assert.equal(out(),null);button.click();assert.equal(count(),before);holdState=false;stateDone();await pending;assert.equal(out(),null);
});
