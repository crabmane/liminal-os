import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {randomUUID,createHash} from 'node:crypto';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {tempDir} from './tempdir.js';
import {HarnessHub} from '../src/harness/desktop.js';
import {LIST,FORMAT,PAGE,MAX_ITEMS,MAX_BYTES} from '../src/harness/research-collection.js';
const hash=x=>createHash('sha256').update(JSON.stringify(x),'utf8').digest('hex');
const wait=async(f,m)=>{for(let i=0;i<500;i++){const r=f();if(r)return r;await new Promise(r=>setTimeout(r,5));}assert.fail(m);};
function fixture(t){
 const a={id:'world-A',root:tempDir('collection-A-'),paused:true},b={id:'world-B',root:tempDir('collection-B-'),paused:true};let world=a;
 const hub=new HarnessHub({chat:()=>assert.fail('no model')});t.after(()=>hub.closeAll());const api=hub.actions(()=>world),open=()=>hub.open(world.id,world.root,{paused:true}).harness,h=open();
 const p=h.createProject({name:'Selected Research'}),q=h.createProject({name:'Other Research'}),save=(title,body,project=p)=>h.memory.create({scope:'project',ownerId:project.id,title,body});
 const first=save('First source','Stored fact Ω, <img src=x> remains quoted data.'),second=save('Second source','Independent saved note.'),foreign=save('Other project','FOREIGN_SENTINEL',q),colony=h.memory.create({scope:'colony',title:'Colony',body:'COLONY_SENTINEL'});
 const page=(projectId=p.id,offset=0)=>{const s=api.harnessArchivistMemoryScopes();return api.harnessResearchCollectionPage(s.worldId,s.scope,{projectId,offset});};
 const build=(s,memoryIds=[first.id],more={})=>api.harnessResearchCollectionBuild(s.worldId,s.scope,{projectId:s.projectId,ticket:s.ticket,memoryIds,approved:true,...more});
 return {a,b,hub,api,h,open,p,q,first,second,foreign,colony,save,page,build,world:()=>world,move:v=>{hub.clearAdvisory();world=v;}};
}
test('actual retained SQLite versions, explicit project records and portable hash packet survive reopen of source; one-use, read-only',t=>{
 const f=fixture(t),before=f.h.get('SELECT total_changes() n').n,s=f.page();assert.equal(s.format,LIST);assert.equal(s.entries.length,2);assert.ok(!JSON.stringify(s).includes('Stored fact'));assert.equal(s.more,false);
 const packet=f.build(s,[f.first.id,f.second.id]).packet;assert.equal(packet.format,FORMAT);assert.equal(packet.records.length,2);assert.equal(packet.projectId,f.p.id);assert.equal(packet.records[0].body,f.first.body);assert.equal(packet.records[0].sha256,hash([f.first.id,1,f.first.title,f.first.body]));
 const {sha256,...data}=packet;assert.equal(sha256,hash(data));assert.deepEqual(JSON.parse(JSON.stringify(packet)),packet);assert.doesNotMatch(JSON.stringify(packet),/FOREIGN_SENTINEL|COLONY_SENTINEL|sourceRef|agentId|taskId|world-A/);assert.throws(()=>f.build(s),/exact reviewed/);assert.equal(f.h.get('SELECT total_changes() n').n,before);
 for(const id of [f.foreign.id,f.colony.id,randomUUID()]){const p=f.page();assert.throws(()=>f.build(p,[id]),/exact reviewed/);assert.throws(()=>f.build(p),/exact reviewed/);}
 const approved=f.page();assert.throws(()=>f.build(approved,[f.first.id],{approved:false}),/exact reviewed/);assert.throws(()=>f.build(approved),/exact reviewed/);
 const stale=f.page();f.h.memory.update(f.first.id,{body:'Revised now.'});assert.throws(()=>f.build(stale),/unavailable/);
 const reopenedPacket=f.build(f.page()).packet;assert.equal(reopenedPacket.records[0].version,2);assert.equal(reopenedPacket.records[0].body,'Revised now.');
 f.hub.close(f.a.id);assert.throws(()=>f.build(stale));assert.equal(f.hub.worlds.has(f.a.id),false);const h=f.open();assert.deepEqual(f.build(f.page()).packet,reopenedPacket);assert.equal(h.memory.get(f.first.id).body,'Revised now.');
 const beforeRemove=f.page();h.memory.remove(f.first.id);assert.throws(()=>f.build(beforeRemove),/unavailable/);
});

test('bounded paging, strict selection/clock/scope, malformed SQLite and exact same-version tamper refused',t=>{
 const f=fixture(t),h=f.h;for(let i=0;i<13;i++)f.save('Source '+i,'Research '+i);let page=f.page();assert.equal(page.entries.length,PAGE);assert.equal(page.more,true);const next=f.page(f.p.id,PAGE);assert.equal(next.entries.length,3);assert.equal(next.more,false);assert.throws(()=>f.build(page,[page.entries[0].memoryId]),/exact reviewed/);assert.equal(f.build(next,[next.entries[0].memoryId]).packet.records.length,1);
 const s=f.api.harnessArchivistMemoryScopes();const request={projectId:f.p.id,offset:0};for(const v of [null,[],{...request,offset:-1},{...request,offset:10001},{...request,extra:true},{...request,projectId:'../'},{...request,projectId:randomUUID()},new Proxy(request,{ownKeys(){assert.fail('proxy trap');}}),Object.defineProperty({...request},'offset',{get(){assert.fail('getter');}})])assert.throws(()=>f.api.harnessResearchCollectionPage(s.worldId,s.scope,v));
 page=f.page();let first=page.entries[0].memoryId;for(const ids of [[],[first,first],Array(MAX_ITEMS+1).fill(first),new Array(1),Object.assign([first],{extra:true}),new Proxy([first],{get(){assert.fail('proxy trap');}}),Object.defineProperty([first],0,{get(){assert.fail('getter');}})]){const x=f.page();assert.throws(()=>f.build(x,ids));assert.throws(()=>f.build(x,[first]));}
 page=f.page();h.run('UPDATE memories SET body=? WHERE id=?','Different same version',first);assert.throws(()=>f.build(page,[first]),/unavailable/);
 for(const [col,value] of [['body',Buffer.alloc(32001,65)],['body',Buffer.from([0xff])],['body','sk-'+'A'.repeat(32)],['title','x'.repeat(481)],['version','x'.repeat(2000000)],['updated_at','x'.repeat(2000000)],['source',Buffer.alloc(1000,65)]]){
  const old=h.get(`SELECT ${col} AS value FROM memories WHERE id=?`,first).value;
  if(col==='source'){assert.throws(()=>h.run('UPDATE memories SET source=? WHERE id=?',value,first));continue;}
  h.run(`UPDATE memories SET ${col}=? WHERE id=?`,value,first);assert.throws(()=>f.page(),/unavailable/);h.run(`UPDATE memories SET ${col}=? WHERE id=?`,old,first);
 }
 const oldBody=h.get('SELECT body FROM memories WHERE id=?',first).body;h.run('UPDATE memories SET body=CAST(? AS TEXT) WHERE id=?',Buffer.from([255]),first);assert.throws(()=>f.page(),/unavailable/);h.run('UPDATE memories SET body=? WHERE id=?',oldBody,first);
 const old=f.page();f.move(f.b);assert.throws(()=>f.build(old,[first]));assert.equal(f.hub.worlds.has(f.b.id),false);f.move(f.a);assert.throws(()=>f.build(old,[first]));
 const real=process.hrtime.bigint;let tick=real();process.hrtime.bigint=()=>tick;try{let x=f.page();tick+=60000000000n;assert.throws(()=>f.build(x,[first]));x=f.page();tick-=1n;assert.throws(()=>f.build(x,[first]));}finally{process.hrtime.bigint=real;}
 const long=[];for(let i=0;i<MAX_ITEMS;i++)long.push(f.save('Long '+i,'😀'.repeat(3999)));page=f.page();const max=f.build(page,long.map(m=>m.id)).packet;assert.ok(Buffer.byteLength(JSON.stringify(max,null,2))<MAX_BYTES);
 const oversized=[];for(let i=0;i<MAX_ITEMS;i++)oversized.push(f.save('Wide '+i,'界'.repeat(8000)));page=f.page();assert.throws(()=>f.build(page,oversized.map(m=>m.id)),/collection limit/);assert.equal(f.build(f.page(),[oversized[0].id]).packet.records[0].body.length,8000);
});

test('actual Station Archive selects reviewed versions only, manual portable output, stale/forged controls and native scope',async t=>{
 keepGlobals(t,'window','document');const f=fixture(t);const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 let hold=null,release,forge=null,update,holdState=false,releaseState;const calls=[];
 const call=async(name,...args)=>{calls.push(name);if(name==='summary')return {worldId:f.world().id,worldLabel:'Archive',projects:[],receipts:[],jobs:[],events:[],paused:true};if(!f.api[name])throw Error('Unavailable');const r=f.api[name](...args);if(name==='harnessState'&&holdState)return new Promise(resolve=>releaseState=()=>resolve(r));if(name==='harnessResearchCollectionBuild'&&forge)return forge(r);if(name===hold)return new Promise(resolve=>release=()=>resolve(r));return r;};
 window.mall={call,scopedCall:(_w,...args)=>call(...args),onUpdate(fn){update=fn;},onHarness(){}};
 await import('../src/ui/app.mjs?offline-research-collection');const panel=document.getElementById('panel'),btn=(n,root=panel)=>[...root.querySelectorAll('button')].find(x=>x.textContent===n);
 await wait(()=>document.querySelector('#district-strip [data-district="archive"]'),'Archive');document.querySelector('#district-strip [data-district="archive"]').click();btn('Memory Archive').click();let view=await wait(()=>panel.querySelector('[aria-label="Offline research collection"]'),'research panel');
 assert.equal(calls.filter(s=>s.startsWith('harnessResearchCollection')).length,0);
 const choose=()=>btn('Choose research project',view),load=()=>btn('Load research records',view),build=()=>btn('Build private offline collection',view),pick=()=>view.querySelector('[aria-label="Project for offline research collection"]'),approve=()=>view.querySelector('[aria-label="Approve exact private research collection"]');
 const setProject=p=>{for(const o of pick().querySelectorAll('option'))o.selected=o.value===p;pick().dispatchEvent(new window.Event('change'));};
 const select=()=>{const x=view.querySelector('[aria-label="Include First source · version 1"]');x.checked=true;x.dispatchEvent(new window.Event('change'));approve().checked=true;approve().dispatchEvent(new window.Event('change'));};
 const page=async()=>{load().click();await wait(()=>build(),'page');};
 choose().click();await wait(pick,'picker');setProject(f.p.id);await page();assert.equal(build().disabled,true);build().click();assert.equal(calls.filter(n=>n==='harnessResearchCollectionBuild').length,0);select();assert.equal(build().disabled,false);build().click();const output=await wait(()=>view.querySelector('[aria-label="Private offline research collection JSON"]'),'actual packet');assert.equal(JSON.parse(output.value).records[0].body,f.first.body);assert.equal(view.querySelector('img'),null);assert.doesNotMatch(output.value,/FOREIGN_SENTINEL|COLONY_SENTINEL/);
 const stale=build(),staleApprove=approve();await page();const count=calls.filter(n=>n==='harnessResearchCollectionBuild').length;staleApprove.checked=true;staleApprove.dispatchEvent(new window.Event('change'));stale.click();assert.equal(calls.filter(n=>n==='harnessResearchCollectionBuild').length,count);
 forge=r=>({...r,packet:{...r.packet,records:r.packet.records.map(x=>({...x,body:'FORGED_SENTINEL'}))}});select();build().click();await wait(()=>view.textContent.includes('Collection unavailable or changed'),'forged result');assert.equal(view.querySelector('[aria-label="Private offline research collection JSON"]'),null);forge=null;
 await page();select();hold='harnessResearchCollectionBuild';release=null;build().click();await wait(()=>release,'held selection');const check=view.querySelector('[aria-label="Include First source · version 1"]');check.checked=false;check.dispatchEvent(new window.Event('change'));check.checked=true;check.dispatchEvent(new window.Event('change'));approve().checked=true;approve().dispatchEvent(new window.Event('change'));release();await new Promise(r=>setTimeout(r,30));assert.equal(view.querySelector('[aria-label="Private offline research collection JSON"]'),null);hold=null;
 await page();select();hold='harnessResearchCollectionBuild';release=null;build().click();await wait(()=>release,'held body');setProject(f.q.id);release();await new Promise(r=>setTimeout(r,30));assert.equal(view.querySelector('[aria-label="Private offline research collection JSON"]'),null);hold=null;
 // Finder can reopen the exact same panel before its new harness snapshot resolves.
 // The prior general Archive holder deliberately remains connected while loading.
 const finderDialog=document.getElementById('finder-dialog'),finderInput=document.getElementById('finder-query');finderDialog.showModal=()=>{finderDialog.open=true;};finderDialog.close=()=>{finderDialog.open=false;};
 const finderReopen=()=>{document.getElementById('finder-open').click();finderInput.value='>MEM';finderInput.dispatchEvent(new window.Event('input'));finderInput.dispatchEvent(Object.assign(new window.Event('keydown',{bubbles:true,cancelable:true}),{key:'Enter'}));};
 const fresh=async prior=>{holdState=false;releaseState();view=await wait(()=>{const next=panel.querySelector('[aria-label="Offline research collection"]');return next&&next!==prior&&next;},'fresh Finder Archive');choose().click();await wait(pick,'fresh project picker');setProject(f.p.id);await page();select();};
 setProject(f.p.id);await page();select();let prior=view,retained=build();holdState=true;releaseState=null;finderReopen();await wait(()=>releaseState,'held replacement harness state');const beforeClick=calls.filter(n=>n==='harnessResearchCollectionBuild').length;retained.click();assert.equal(calls.filter(n=>n==='harnessResearchCollectionBuild').length,beforeClick);assert.equal(prior.isConnected,false);await fresh(prior);
 prior=view;hold='harnessResearchCollectionBuild';release=null;build().click();await wait(()=>release,'held prior Build before same-route reopen');holdState=true;releaseState=null;finderReopen();await wait(()=>releaseState,'held Finder reload');release();await new Promise(r=>setTimeout(r,30));assert.equal(panel.querySelector('[aria-label="Private offline research collection JSON"]'),null);assert.equal(prior.querySelector('[aria-label="Private offline research collection JSON"]'),null);hold=null;await fresh(prior);
 // A pending project roster may not repopulate an old same-route selection.
 prior=view;hold='harnessArchivistMemoryScopes';release=null;choose().click();await wait(()=>release,'held old roster');holdState=true;releaseState=null;finderReopen();await wait(()=>releaseState,'held replacement for roster');release();await new Promise(r=>setTimeout(r,20));assert.equal(prior.querySelector('[aria-label="Project for offline research collection"]'),null);hold=null;await fresh(prior);
 hold='harnessResearchCollectionBuild';release=null;build().click();await wait(()=>release,'held world');f.move(f.b);await update();release();await new Promise(r=>setTimeout(r,30));assert.equal(panel.querySelector('[aria-label="Private offline research collection JSON"]'),null);assert.equal(view.isConnected,false);f.move(f.a);
 const main=fs.readFileSync(new URL('../src/desktop/main.js',import.meta.url),'utf8'),start=main.indexOf("  ipcMain.handle('liminal2d:call', async (event, name, args, scope) => {"),end=main.indexOf('\n  });',start);assert.ok(start>=0&&end>start);const win={webContents:{mainFrame:{}}},event={sender:win.webContents,senderFrame:win.webContents.mainFrame},worlds={activeId:f.a.id};let handler,bridge;
 vm.runInNewContext(main.slice(start,end+6),{api:f.api,win,worlds,ipcMain:{handle:(_ch,fn)=>{handler=fn;}}});vm.runInNewContext(fs.readFileSync(new URL('../src/desktop/preload.js',import.meta.url),'utf8'),{require:()=>({contextBridge:{exposeInMainWorld:(_n,v)=>{bridge=v;}},ipcRenderer:{invoke:(_ch,...args)=>handler(event,...args)}})});
 const s=f.api.harnessArchivistMemoryScopes(),req={projectId:f.p.id,offset:0};await assert.rejects(bridge.call('harnessResearchCollectionPage',s.worldId,s.scope,req),/active world changed/);const p=await bridge.scopedCall(f.a.id,'harnessResearchCollectionPage',s.worldId,s.scope,req);const args=[p.worldId,p.scope,{projectId:p.projectId,ticket:p.ticket,memoryIds:[f.first.id],approved:true}];await assert.rejects(bridge.scopedCall('wrong','harnessResearchCollectionBuild',...args));await assert.rejects(bridge.scopedCall(f.a.id,'harnessResearchCollectionBuild',...args,1));assert.equal((await handler({sender:win.webContents,senderFrame:{}},'harnessResearchCollectionBuild',args,f.a.id)).error,'Invalid sender.');assert.equal((await bridge.scopedCall(f.a.id,'harnessResearchCollectionBuild',...args)).packet.records[0].body,f.first.body);
});
