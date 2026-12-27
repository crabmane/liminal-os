import test from 'node:test';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import fs from 'node:fs';import vm from 'node:vm';
import {HarnessHub} from '../src/harness/desktop.js';import webpage from '../src/harness/webpage-memory.js';import workspace from '../src/harness/workspace-memory.js';import {verifyCitation} from '../src/harness/memory-citation.js';import curtain from '../src/harness/curtain-retrieval.js';import {confirmWebpageArchive} from '../src/desktop/webpage-archive-confirm.js';import {tempDir} from './tempdir.js';
const SOURCE_URL='https://example.invalid/retained-page',BODY='Snapshot “é” Ω.\nArchiveUniqueword <img src="https://external.invalid/x">\n<script>literal data, never run</script>',TITLE='Owner webpage note',sha=s=>createHash('sha256').update(s,'utf8').digest('hex');
function fixture(t){
 const a={id:'web-A',root:tempDir('web-a-'),paused:true},b={id:'web-B',root:tempDir('web-b-'),paused:true};let active=a,resolve=()=>active,confirm=async()=>false,received,confirms=0;
 const hub=new HarnessHub({chat:()=>assert.fail('no provider'),confirmWebpageArchive:async v=>{received=v;confirms++;return confirm();}});t.after(()=>hub.closeAll());
 const api=hub.actions(()=>resolve()),h=hub.open(a.id,a.root,{paused:true}).harness,p=h.createProject({name:'Selected project'}),q=h.createProject({name:'Other project'}),agent=h.createAgent({name:'Reader',provider:{kind:'scripted',script:[{say:'never'}]}});
 const input={projectId:p.id,title:TITLE,url:SOURCE_URL,body:BODY},list=()=>api.harnessWebpageArchiveProjects(a.id),preview=(v=list(),draft=input)=>api.harnessWebpageArchivePreview(a.id,v.scope,draft),save=p=>api.harnessWebpageArchiveSave(a.id,p.scope,p.ticket);
 return {a,b,hub,api,h,p,q,agent,input,list,preview,save,received:()=>received,confirms:()=>confirms,setConfirm:v=>confirm=v,move:v=>{hub.clearAdvisory();active=v;},setResolver:v=>resolve=v,active:()=>active};
}
const reference=(m,c)=>c.format+' · '+m.id+' · version '+c.version+' · SHA-256 '+c.sha256;
test('exact user-approved pasted UTF-8 persists and searches in existing Archive only, original revision cited after edit/reopen, import quarantine',async t=>{
 const f=fixture(t),{h,p,q,agent}=f,events=h.events.list({limit:1000}),changes=h.get('SELECT total_changes() n').n;
 const preview=f.preview();assert.equal(preview.body,BODY);assert.equal(preview.url,SOURCE_URL);assert.equal(preview.bodySha256,sha(BODY));assert.equal(preview.bytes,Buffer.byteLength(BODY));assert.equal(h.memory.count(),0);
 assert.equal(await f.save(preview),null);assert.equal(h.memory.count(),0);assert.deepEqual(h.events.list({limit:1000}),events);assert.equal(h.get('SELECT total_changes() n').n,changes);
 assert.deepEqual(f.received(),{projectName:p.name,projectId:p.id,title:TITLE,url:SOURCE_URL,bytes:preview.bytes,bodySha256:preview.bodySha256});
 await assert.rejects(f.save(preview));f.setConfirm(async()=>true);const a=f.preview(),saved=await f.save(a),m=h.memory.get(saved.memoryId);
 assert.equal(m.body,BODY);assert.equal(m.title,TITLE);assert.equal(m.scope,'project');assert.equal(m.ownerId,p.id);assert.equal(m.source,'document');assert.equal(m.version,1);assert.equal(m.agentId,null);assert.equal(m.taskId,null);
 assert.deepEqual(webpage.parseRef(m.sourceRef),{projectId:p.id,bodySha256:sha(BODY),url:SOURCE_URL});assert.equal(workspace.reserved(m.sourceRef),true);
 assert.match(m.attribution,/recorded URL “https:\/\/example.invalid\/retained-page”/);assert.match(m.attribution,/not live capture or verified website identity/);
 assert.deepEqual(h.memory.list({scope:'project',ownerId:p.id,q:'ArchiveUniqueword'}).memories.map(x=>x.id),[m.id]);
 assert.equal(h.memory.list({scope:'project',ownerId:q.id,q:'ArchiveUniqueword'}).memories.length,0);
 assert.equal(h.memory.recall(agent.id,p.id,'ArchiveUniqueword').length,0);assert.equal(h.memory.enterpriseRecall(agent.id,p.id,'ArchiveUniqueword',{privateReview:true}).length,0);assert.equal(curtain.search(h,{projectId:p.id,query:'ArchiveUniqueword'}).records.length,0);
 const original=h.memory.history(m.id)[0];assert.equal(original.citation.status,'webpage-original-text-match');assert.equal(original.body,BODY);
 assert.deepEqual(verifyCitation(h,{projectId:p.id,memoryId:m.id,version:1,reference:reference(m,original.citation)}),{format:'liminal-memory-citation-check/1',status:'match-current',workspaceEvidence:'webpage-original-text-match'});
 const duplicate=await f.save(f.preview());assert.notEqual(duplicate.memoryId,m.id);h.memory.consolidate();assert.equal(h.memory.count(),2);
 h.memory.update(m.id,{body:'Owner edited note; not source text'});
 const history=h.memory.history(m.id);assert.equal(history[0].citation.status,'webpage-edited');assert.equal(history[1].body,BODY);assert.equal(history[1].citation.status,'webpage-original-text-match');
 assert.equal(verifyCitation(h,{projectId:p.id,memoryId:m.id,version:1,reference:reference(m,original.citation)}).status,'match-historical');
 assert.equal(verifyCitation(h,{projectId:q.id,memoryId:m.id,version:1,reference:reference(m,original.citation)}).status,'unavailable');
 const exported=h.memory.export();assert.equal(exported.memories.find(x=>x.id===m.id).sourceRef,m.sourceRef);
 const other=f.hub.open(f.b.id,f.b.root,{paused:true}).harness,otherProject=other.createProject({name:p.name}),otherAgent=other.createAgent({name:'Other reader',provider:{kind:'scripted',script:[{say:'never'}]}});
 assert.equal(other.memory.import(exported).added,2);const imported=other.memory.get(m.id);assert.equal(imported.source,'import');assert.equal(imported.sourceRef,'workspace-reviewed/imported');assert.equal(webpage.parseRef(imported.sourceRef),null);assert.equal(other.memory.recall(otherAgent.id,otherProject.id,'ArchiveUniqueword').length,0);
 f.hub.close(f.a.id);const reopened=f.hub.open(f.a.id,f.a.root,{paused:true}).harness;assert.equal(reopened.memory.history(m.id)[1].body,BODY);assert.equal(reopened.memory.history(m.id)[1].citation.sha256,original.citation.sha256);assert.equal(reopened.tasks().length,0);assert.equal(reopened.approvals().length,0);
});
test('strict URL/body/passive input, scope/alias/expiry and forged provenance refusal',async t=>{
 const f=fixture(t),{input,h}=f;const v=f.list(),run=x=>f.preview(v,x);let getters=0;const getter={...input};Object.defineProperty(getter,'body',{enumerable:true,get(){getters++;return BODY;}});
 for(const url of ['https://u:p@example.invalid/','https://example.invalid/a?x=1','https://example.invalid/a#x','https://example.invalid/a%2F','https://example.invalid/a/../b','https://EXAMPLE.invalid/','javascript:alert(1)','file:///tmp/x','https://example.invalid/session/abc','https://example.invalid/eyJabcdefgh.abcdefgh.abcdefgh','https://example.invalid/cookie/xyz','https://example.invalid','https://example.invalid/'+('a'.repeat(221))])assert.throws(()=>run({...input,url}));
 for(const body of [' '+BODY,BODY+'\n','x\r\ny','x\u202ey','x\u0000y','x'.repeat(8001),'api_key: abc123','eyJabcdefgh.abcdefgh.abcdefgh'])assert.throws(()=>run({...input,body}));
 for(const bad of [null,getter,new Proxy(input,{get(){getters++;return null;}}),{...input,projectId:'foreign'},{...input,title:' a '},{...input,sourceRef:'forge'}])assert.throws(()=>run(bad));assert.equal(getters,0);
 const crafted=webpage.prepare(input);assert.throws(()=>h.memory.create({scope:'project',ownerId:f.p.id,title:TITLE,body:BODY,source:'document',sourceRef:crafted.sourceRef}));assert.throws(()=>h.memory.create({scope:'project',ownerId:f.q.id,title:TITLE,body:BODY,source:'document',sourceRef:crafted.sourceRef},{ownerWebpageApproved:true}));assert.equal(h.memory.count(),0);
 f.hub.open('alias',f.a.root,{paused:true});assert.throws(()=>f.list());f.hub.close('alias');assert.throws(()=>f.api.harnessWebpageArchiveProjects('wrong'));
 const clock=process.hrtime.bigint;let now=clock();process.hrtime.bigint=()=>now;try{const p=f.preview();now+=60000000000n;await assert.rejects(f.save(p));assert.equal(f.confirms(),0);}finally{process.hrtime.bigint=clock;}
});
test('held native approval cancellation, source selection/project/world/pause drift and post-insert scope rollback',async t=>{
 const f=fixture(t),{api,h}=f;let release;
 const begin=()=>{f.setConfirm(()=>new Promise(r=>release=r));const p=f.preview();return {p,pending:f.save(p)};};
 let {p,pending}=begin();assert.ok(release);assert.equal(api.harnessWebpageArchiveCancel(f.a.id,p.scope,'wrong'),false);assert.equal(api.harnessWebpageArchiveCancel(f.a.id,p.scope,p.ticket),true);release(true);await assert.rejects(pending);assert.equal(h.memory.count(),0);
 ({p,pending}=begin());h.run('UPDATE projects SET name=? WHERE id=?','Renamed',f.p.id);release(true);await assert.rejects(pending);assert.equal(h.memory.count(),0);
 ({p,pending}=begin());f.move(f.b);release(true);await assert.rejects(pending);assert.equal(h.memory.count(),0);assert.equal(f.hub.worlds.has(f.b.id),false);f.move(f.a);
 ({p,pending}=begin());f.hub.resume(f.a.id);release(true);await assert.rejects(pending);assert.equal(h.memory.count(),0);
 const old=f.preview(),next=f.preview();await assert.rejects(f.save(old));f.setConfirm(async()=>true);assert.equal((await f.save(next)).version,1);const count=h.memory.count(),events=h.events.list({limit:1000});
 f.hub.open(f.b.id,f.b.root,{paused:true});const another=f.preview(),run=h.run.bind(h);let injected=false;
 h.run=(sql,...args)=>{const r=run(sql,...args);if(String(sql).includes('INSERT INTO memories')){injected=true;f.setResolver(()=>f.b);}return r;};
 try{await assert.rejects(f.save(another));}finally{h.run=run;f.setResolver(()=>f.a);}
 assert.equal(injected,true);assert.equal(h.memory.count(),count);assert.deepEqual(h.events.list({limit:1000}),events);
});
test('actual confirmation helper and native IPC enforce same live window, Cancel-default and current sender scope',async t=>{
 let destroyed=false,owner={isDestroyed:()=>destroyed},current=owner,release,options;
 const dialog={showMessageBox(w,v){assert.equal(w,owner);options=v;return new Promise(r=>release=r);}};
 const draft={projectName:'Selected',projectId:'id',title:TITLE,url:SOURCE_URL,bytes:Buffer.byteLength(BODY),bodySha256:sha(BODY)};
 const run=()=>confirmWebpageArchive({getOwner:()=>current,dialog},draft);
 let pending=run();assert.equal(options.defaultId,0);assert.equal(options.cancelId,0);assert.match(options.detail,/Recorded source URL \(not verified\)/);assert.match(options.detail,new RegExp(sha(BODY)));release({response:1});assert.equal(await pending,true);
 pending=run();current={isDestroyed:()=>false};release({response:1});assert.equal(await pending,false);
 current=owner;pending=run();destroyed=true;release({response:1});assert.equal(await pending,false);
 const f=fixture(t),main=fs.readFileSync(new URL('../src/desktop/main.js',import.meta.url),'utf8'),start=main.indexOf("  ipcMain.handle('liminal2d:call', async (event, name, args, scope) => {"),end=main.indexOf('\n  });',start);
 assert.ok(start>=0&&end>start);const win={webContents:{mainFrame:{}}},event={sender:win.webContents,senderFrame:win.webContents.mainFrame},worlds={activeId:f.a.id};let handler,bridge;
 vm.runInNewContext(main.slice(start,end+6),{api:f.api,win,worlds,ipcMain:{handle:(_ch,fn)=>{handler=fn;}}});
 vm.runInNewContext(fs.readFileSync(new URL('../src/desktop/preload.js',import.meta.url),'utf8'),{require:()=>({contextBridge:{exposeInMainWorld:(_n,v)=>{bridge=v;}},ipcRenderer:{invoke:(_ch,...args)=>handler(event,...args)}})});
 const action='harnessWebpageArchivePreview',list=f.list(),args=[f.a.id,list.scope,f.input];
 await assert.rejects(bridge.call(action,...args));await assert.rejects(bridge.scopedCall('wrong',action,...args));assert.equal((await handler({sender:win.webContents,senderFrame:{}},action,args,f.a.id)).error,'Invalid sender.');
 assert.equal((await bridge.scopedCall(f.a.id,action,...args)).body,BODY);assert.equal(f.h.memory.count(),0);
});

test('actual mounted Archive explicit plain-text source, held preview/native approval, stale route, pause, world, and literal saved retrieval',async t=>{
 const {parseHTML}=await import('linkedom'),{keepGlobals}=await import('./dom.mjs');keepGlobals(t,'window','document','fetch');globalThis.fetch=()=>assert.fail('no network');
 const f=fixture(t),{h,p,q}=f;const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 let paused=true,holdPreview=false,previewDone,holdState=false,stateDone,pauseDone,confirmDone,forge=false,update;const calls=[];
 f.setConfirm(()=>new Promise(r=>confirmDone=r));
 const call=async(name,...args)=>{
  calls.push(name);
  if(name==='summary')return {worldId:f.active().id,worldLabel:'Archive',projects:[],receipts:[],jobs:[],events:[],paused};
  if(name==='pause')return new Promise((r,j)=>pauseDone=ok=>{if(!ok){j(Error('Pause failed'));return;}paused=args[0];if(paused)f.hub.stopAll();else f.hub.resume(f.active().id);r({paused});});
  if(name==='harnessState'&&holdState)return new Promise(r=>stateDone=()=>r(f.api[name](...args)));
  if(!f.api[name])throw Error('Unavailable');
  const response=f.api[name](...args);
  if(name==='harnessWebpageArchivePreview'){if(holdPreview)return new Promise(r=>previewDone=()=>r(response));if(forge)return {...response,body:response.body+' altered'};}
  return response;
 };
 window.mall={call,scopedCall:(world,...args)=>world===f.active().id?call(...args):Promise.reject(Error('Old world scope')),onUpdate(fn){update=fn;},onHarness(){}};
 await import('../src/ui/app.mjs?webpage-archive-real');
 const panel=document.getElementById('panel'),root=()=>panel.querySelector('[aria-label="Offline webpage text archive"]'),btn=(s,r=root())=>r&&[...r.querySelectorAll('button')].find(b=>b.textContent===s),field=s=>root()?.querySelector('[aria-label="'+s+'"]')??null;
 const input=()=>field('Pasted webpage plain text'),preview=()=>field('Exact webpage archive text preview'),pick=()=>field('Webpage archive project'),savedCount=()=>h.memory.count(),count=n=>calls.filter(x=>x===n).length;
 const wait=async(fn,why)=>{for(let i=0;i<500;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(why||panel.textContent.slice(0,500));};
 const finder=document.getElementById('finder-dialog'),query=document.getElementById('finder-query');finder.showModal=()=>{finder.open=true;};finder.close=()=>{finder.open=false;};
 const reopen=async()=>{const old=root();document.getElementById('finder-open').click();query.value='>MEM';query.dispatchEvent(new window.Event('input'));query.dispatchEvent(Object.assign(new window.Event('keydown',{bubbles:true,cancelable:true}),{key:'Enter'}));await wait(()=>root()&&root()!==old,'new Archive');};
 const open=async()=>{(await wait(()=>btn('Open Webpage Archive Desk'))).click();await wait(pick,'project picker');};
 const choose=id=>{for(const o of pick().querySelectorAll('option'))o.removeAttribute('selected');[...pick().querySelectorAll('option')].find(o=>o.value===id).selected=true;pick().dispatchEvent(new window.Event('change'));};
 const write=(label,value)=>{const e=field(label);e.value=value;e.dispatchEvent(new window.Event('input'));};
 const fill=(id=p.id)=>{choose(id);write('Webpage snapshot title',TITLE);write('Recorded webpage source URL',SOURCE_URL);write('Pasted webpage plain text',BODY);};
 const read=async()=>{await open();fill();btn('Preview exact webpage text').click();await wait(preview,'exact preview');};
 const beginSave=async()=>{confirmDone=null;btn('Save exact webpage snapshot…').click();await wait(()=>confirmDone,'held native approval');};
 await wait(()=>document.querySelector('#district-strip [data-district="archive"]'),'Archive district');document.querySelector('#district-strip [data-district="archive"]').click();btn('Memory Archive',panel).click();await wait(root,'Archive');await open();
 assert.ok(btn('Preview exact webpage text').disabled);assert.ok(btn('Save exact webpage snapshot…').disabled);assert.equal(count('harnessWebpageArchiveSave'),0);
 fill();holdPreview=true;previewDone=null;btn('Preview exact webpage text').click();await wait(()=>previewDone,'held preview');choose(q.id);previewDone();holdPreview=false;await new Promise(r=>setTimeout(r,20));assert.equal(preview(),null);assert.ok(btn('Save exact webpage snapshot…').disabled);assert.ok(count('harnessWebpageArchiveCancel')>=1);
 fill();forge=true;btn('Preview exact webpage text').click();await wait(()=>root().textContent.includes('Snapshot refused'),'forged preview refusal');assert.equal(preview(),null);forge=false;
 fill();btn('Preview exact webpage text').click();await wait(preview);assert.equal(preview().value,BODY);assert.equal(preview().querySelectorAll('script,img,a').length,0);assert.equal(root().querySelectorAll('script,img,a').length,0);assert.match(root().textContent,new RegExp(sha(BODY)));assert.equal(savedCount(),0);
 // A retained field changing while native approval is held cancels the exact prior ticket.
 await beginSave();write('Pasted webpage plain text','Changed unsaved text');assert.equal(preview(),null);confirmDone(true);await new Promise(r=>setTimeout(r,20));assert.equal(savedCount(),0);
 fill();btn('Preview exact webpage text').click();await wait(preview);
 // Finder modal clears both original pasted form and exact preview, revokes ticket.
 let oldInput=input(),oldPreview=preview(),oldSave=btn('Save exact webpage snapshot…'),prior=count('harnessWebpageArchiveSave');
 document.getElementById('finder-open').click();assert.equal(oldInput.value,'');assert.equal(oldPreview.value,'');assert.equal(preview(),null);oldSave.click();assert.equal(count('harnessWebpageArchiveSave'),prior);document.getElementById('finder-close').click();
 // Same-route explicit Finder reopen while native confirmation is held.
 await read();await beginSave();oldInput=input();oldPreview=preview();oldSave=btn('Save exact webpage snapshot…');prior=count('harnessWebpageArchiveSave');await reopen();
 assert.equal(oldInput.value,'');assert.equal(oldPreview.value,'');oldSave.click();assert.equal(count('harnessWebpageArchiveSave'),prior);confirmDone(true);await new Promise(r=>setTimeout(r,20));assert.equal(savedCount(),0);
 // Map-only district click retains general Archive but must clear and cancel held native approval.
 await read();await beginSave();oldInput=input();oldPreview=preview();oldSave=btn('Save exact webpage snapshot…');prior=count('harnessWebpageArchiveSave');const ordinary=panel.querySelector('.memory-archive');
 (await wait(()=>document.querySelector('#mall-map [data-district="nexus"]'))).dispatchEvent(new window.Event('click',{bubbles:true}));
 assert.equal(oldInput.value,'');assert.equal(oldPreview.value,'');assert.ok(ordinary?.isConnected);oldSave.click();assert.equal(count('harnessWebpageArchiveSave'),prior);confirmDone(true);await new Promise(r=>setTimeout(r,20));assert.equal(savedCount(),0);
 // Mode toggle synchronously clears a visible private draft and prevents its held approval.
 await reopen();await read();await beginSave();oldInput=input();oldPreview=preview();oldSave=btn('Save exact webpage snapshot…');prior=count('harnessWebpageArchiveSave');document.getElementById('map-toggle').click();
 assert.equal(oldInput.value,'');assert.equal(oldPreview.value,'');oldSave.click();assert.equal(count('harnessWebpageArchiveSave'),prior);confirmDone(true);await new Promise(r=>setTimeout(r,20));assert.equal(savedCount(),0);
 // Both failed and successful pause transition cancel held approval before ack.
 for(const ok of [false,true]){
  await reopen();await read();await beginSave();oldInput=input();oldPreview=preview();oldSave=btn('Save exact webpage snapshot…');prior=count('harnessWebpageArchiveSave');pauseDone=null;document.getElementById('stop').click();
  assert.equal(oldInput.value,'');assert.equal(oldPreview.value,'');await wait(()=>pauseDone,'held pause');oldSave.click();assert.equal(count('harnessWebpageArchiveSave'),prior);confirmDone(true);await new Promise(r=>setTimeout(r,20));assert.equal(savedCount(),0);
  await reopen();assert.ok(btn('Open Webpage Archive Desk').disabled,'fresh view blocked during pending pause');pauseDone(ok);await new Promise(r=>setTimeout(r,30));
 }
 // Fresh exact save.
 await reopen();await read();await beginSave();confirmDone(true);await wait(()=>root().textContent.includes('Saved exact local webpage text'),'native approved save');assert.equal(savedCount(),1);
 const saved=h.memory.list({scope:'project',ownerId:p.id,q:'ArchiveUniqueword'}).memories[0];assert.equal(saved.body,BODY);assert.equal(saved.sourceRef,webpage.prepare(f.input).sourceRef);
 // Open ordinary Archive search and view real saved literal content and original citation.
 await reopen();const search=await wait(()=>panel.querySelector('[aria-label="Search memories"]'));search.value='ArchiveUniqueword';search.dispatchEvent(new window.Event('input'));const beforeList=panel.querySelector('.memory-list');btn('Search',panel).click();await wait(()=>panel.querySelector('.memory-list')&&panel.querySelector('.memory-list')!==beforeList,'fresh search results');
 const item=await wait(()=>panel.querySelector('[data-memory="'+saved.id+'"]'),'actual saved owner search');btn('View',item).click();
 const detail=await wait(()=>panel.querySelector('[data-open-memory="'+saved.id+'"]'),'saved memory detail');assert.equal(detail.querySelector('.memory-body').textContent,BODY);assert.equal(detail.querySelectorAll('script,img,a').length,0);assert.match(detail.textContent,/No website was fetched or authenticated/);assert.match(detail.textContent,new RegExp(sha(BODY)));
 // Held native approval to a different selected project cannot write after accepted world drift.
 await reopen();await open();fill(q.id);btn('Preview exact webpage text').click();await wait(preview);await beginSave();oldInput=input();oldPreview=preview();oldSave=btn('Save exact webpage snapshot…');prior=count('harnessWebpageArchiveSave');f.hub.open(f.b.id,f.b.root,{paused:true});holdState=true;stateDone=null;f.move(f.b);const pending=update();await wait(()=>stateDone,'held new world state');
 assert.equal(oldInput.value,'');assert.equal(oldPreview.value,'');oldSave.click();assert.equal(count('harnessWebpageArchiveSave'),prior);confirmDone(true);await new Promise(r=>setTimeout(r,20));assert.equal(savedCount(),1);holdState=false;stateDone();await pending;assert.equal(h.memory.list({scope:'project',ownerId:q.id,q:'ArchiveUniqueword'}).memories.length,0);
});
