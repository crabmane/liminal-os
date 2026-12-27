import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {randomUUID,createHash} from 'node:crypto';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {tempDir} from './tempdir.js';
import {HarnessHub} from '../src/harness/desktop.js';
import {supported} from '../src/harness/workspace-inventory.js';
import {verifyCitation,CHECK_FORMAT} from '../src/harness/memory-citation.js';
const reference=c=>`liminal-memory-citation/1 · ${c.memoryId} · version ${c.version} · SHA-256 ${c.sha256}`;
const hash=(id,v,title,body)=>createHash('sha256').update(JSON.stringify([id,v,title,body]),'utf8').digest('hex');
const query=(m,c)=>({projectId:m.ownerId,memoryId:m.id,version:c.version,reference:reference(c)});
const selection=q=>({projectId:q.projectId,memoryId:q.memoryId,version:q.version});
const unavailable={format:CHECK_FORMAT,status:'unavailable',workspaceEvidence:null};
const wait=async(fn,label)=>{for(let i=0;i<500;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(label);};
function fixture(t){
 const a={id:'owner-world',root:tempDir('citation-owner-'),paused:true},b={id:'foreign-world',root:tempDir('citation-foreign-'),paused:true};let selected=a;
 const hub=new HarnessHub({chat:async()=>assert.fail('No model calls')});t.after(()=>hub.closeAll());const api=hub.actions(()=>selected);
 const open=()=>hub.open(selected.id,selected.root,{paused:true}).harness;
 const h=open(),p=h.createProject({name:'PRIVATE_PROJECT'}),q=h.createProject({name:'PRIVATE_OTHER_PROJECT'});
 const m=h.memory.create({scope:'project',ownerId:p.id,title:'PRIVATE TITLE',body:'PRIVATE body Ω'});
 const other=h.memory.create({scope:'project',ownerId:q.id,title:'PRIVATE OTHER TITLE',body:'PRIVATE OTHER BODY'});
 const colony=h.memory.create({scope:'colony',title:'PRIVATE colony',body:'PRIVATE colony body'});
 const current=(input={projectId:m.ownerId,memoryId:m.id,version:1})=>api.harnessMemoryCitationScope(selection(input));const check=input=>{const s=current(input);return api.harnessVerifyMemoryCitation(s.worldId,s.scope,{...input,ticket:s.ticket});};
 return {a,b,hub,api,h,p,q,m,other,colony,open,current,check,move:v=>{selected=v;hub.clearAdvisory();},selected:()=>selected};
}
test('actual SQLite compares exactly one retained scoped revision and refuses malformed raw bytes, cross-scope, unavailable and unsafe stored data',t=>{
 const f=fixture(t),h=f.h;
 const first=h.memory.history(f.m.id)[0].citation;
 assert.equal(first.sha256,hash(f.m.id,1,f.m.title,f.m.body));
 const original=query(f.m,first),s=f.current(),before=h.get('SELECT total_changes() n').n;
 let r=f.check(original);assert.deepEqual(r,{worldId:s.worldId,scope:s.scope,format:CHECK_FORMAT,status:'match-current',workspaceEvidence:'not-workspace-proof'});
 assert.throws(()=>f.api.harnessVerifyMemoryCitation(s.worldId,s.scope,{...original,ticket:s.ticket}),/scope changed/,'replaced ticket refused');
 const useOnce=f.current(original);assert.equal(f.api.harnessVerifyMemoryCitation(useOnce.worldId,useOnce.scope,{...original,ticket:useOnce.ticket}).status,'match-current');assert.throws(()=>f.api.harnessVerifyMemoryCitation(useOnce.worldId,useOnce.scope,{...original,ticket:useOnce.ticket}),/scope changed/,'one use');
 assert.equal(h.get('SELECT total_changes() n').n,before);assert.doesNotMatch(JSON.stringify(r),/PRIVATE|memoryId|projectId|sha256|body|sourceRef/);
 for(const hidden of [f.m.id,f.other.id,f.p.id,f.q.id,first.sha256])assert.ok(!JSON.stringify(r).includes(hidden));
 h.memory.update(f.m.id,{body:'PRIVATE revised'});const latest=h.memory.history(f.m.id)[0].citation;
 assert.equal(f.check(original).status,'match-historical');assert.equal(f.check(query(f.m,latest)).status,'match-current');
 const wrongDigest={...original,reference:reference({...first,sha256:'0'.repeat(64)})};assert.deepEqual(verifyCitation(h,wrongDigest),{format:CHECK_FORMAT,status:'mismatch',workspaceEvidence:null});
 assert.deepEqual(verifyCitation(h,{...original,projectId:f.q.id}),unavailable);
 const other=h.memory.history(f.other.id)[0].citation;assert.deepEqual(verifyCitation(h,{...query(f.other,other),projectId:f.p.id}),unavailable);
 const retarget=f.current(original);assert.throws(()=>f.api.harnessVerifyMemoryCitation(retarget.worldId,retarget.scope,{...query(f.other,other),ticket:retarget.ticket}),/scope changed/);assert.throws(()=>f.api.harnessVerifyMemoryCitation(retarget.worldId,retarget.scope,{...original,ticket:retarget.ticket}),/scope changed/);
 const colony=h.memory.history(f.colony.id)[0].citation;assert.deepEqual(verifyCitation(h,{...query(f.colony,colony),projectId:f.p.id}),unavailable);
 const missing={...original,memoryId:randomUUID()};missing.reference=reference({...first,memoryId:missing.memoryId});assert.deepEqual(verifyCitation(h,missing),unavailable);
 const future={...original,version:3,reference:reference({...first,version:3})};assert.deepEqual(verifyCitation(h,future),unavailable);
 const getter=Object.defineProperty({...original},'reference',{get(){assert.fail('No getters');}}),proxy=new Proxy(original,{ownKeys(){assert.fail('No proxy');}});
 const invalid=[null,[],Object.create(original),getter,proxy,{...original,extra:'private'},{...original,[Symbol()]:true},
  {...original,reference:original.reference+'\n'},{...original,reference:' '+original.reference},{...original,reference:'x'.repeat(4096)},
  {...original,reference:original.reference.replace('version 1','version 01')},{...original,reference:reference(other)},
  {...original,reference:reference({...first,sha256:first.sha256.toUpperCase()})},{...original,version:0},{...original,version:1.1},{...original,projectId:'bad'}];
 for(const bad of invalid)assert.throws(()=>verifyCitation(h,bad),/exact stored project citation|exact reference/);
 // Avoid laundering invalid UTF-8 into a valid-looking replacement-character hash.
 const originalRow=h.get('SELECT title,body FROM memory_versions WHERE memory_id=? AND version=1',f.m.id);
 h.run('UPDATE memory_versions SET body=CAST(? AS TEXT) WHERE memory_id=? AND version=1',Buffer.from([0xff]),f.m.id);
 const replacement={...first,sha256:hash(f.m.id,1,originalRow.title,'\uFFFD')};assert.deepEqual(verifyCitation(h,query(f.m,replacement)),unavailable);
 h.run('UPDATE memory_versions SET body=? WHERE memory_id=? AND version=1','\uFFFD',f.m.id);assert.equal(verifyCitation(h,query(f.m,replacement)).status,'match-historical');
 h.run('UPDATE memory_versions SET body=? WHERE memory_id=? AND version=1',Buffer.alloc(32001,65),f.m.id);assert.deepEqual(verifyCitation(h,original),unavailable);
 h.run('UPDATE memory_versions SET body=? WHERE memory_id=? AND version=1','x'.repeat(8001),f.m.id);assert.deepEqual(verifyCitation(h,original),unavailable);
 const syntheticSecret='sk-'+'A'.repeat(32);h.run('UPDATE memory_versions SET body=? WHERE memory_id=? AND version=1',syntheticSecret,f.m.id);assert.deepEqual(verifyCitation(h,query(f.m,{...first,sha256:hash(f.m.id,1,originalRow.title,syntheticSecret)})),unavailable);
 h.run('UPDATE memory_versions SET body=? WHERE memory_id=? AND version=1',originalRow.body,f.m.id);assert.equal(f.check(original).status,'match-historical');
 // No full history query, current file, task report, or write side effects.
 const n=h.get('SELECT total_changes() n').n;const oldHistory=h.memory.history;h.memory.history=()=>assert.fail('Do not enumerate complete history');
 try{assert.equal(f.check(original).status,'match-historical');assert.equal(h.get('SELECT total_changes() n').n,n);}finally{h.memory.history=oldHistory;}
 f.hub.close(f.a.id);assert.throws(()=>f.api.harnessVerifyMemoryCitation(s.worldId,s.scope,{...original,ticket:s.ticket}),/scope changed/);assert.match(f.current().reason,/No runtime was started/);const reopened=f.open();assert.equal(f.check(original).status,'match-historical');assert.notEqual(f.current().scope,s.scope);
 const next=f.current();f.move(f.b);assert.throws(()=>f.api.harnessVerifyMemoryCitation(next.worldId,next.scope,{...original,ticket:next.ticket}),/scope changed/);assert.match(f.current().reason,/No runtime was started/);assert.equal(f.hub.worlds.has(f.b.id),false);
 f.move({...f.a,root:f.b.root});assert.throws(()=>f.api.harnessVerifyMemoryCitation(next.worldId,next.scope,{...original,ticket:next.ticket}),/scope changed/);assert.match(f.current().reason,/No runtime was started/);f.move(f.a);
 const aba=f.current(original);f.move(f.b);f.move(f.a);assert.throws(()=>f.api.harnessVerifyMemoryCitation(aba.worldId,aba.scope,{...original,ticket:aba.ticket}),/scope changed/);
 const clock=process.hrtime.bigint;let stamp=clock();process.hrtime.bigint=()=>stamp;try{const expired=f.current(original);stamp+=60000000000n;assert.throws(()=>f.api.harnessVerifyMemoryCitation(expired.worldId,expired.scope,{...original,ticket:expired.ticket}),/scope changed/);const backward=f.current(original);stamp-=1n;assert.throws(()=>f.api.harnessVerifyMemoryCitation(backward.worldId,backward.scope,{...original,ticket:backward.ticket}),/scope changed/);}finally{process.hrtime.bigint=clock;}
 reopened.memory.remove(f.m.id);assert.equal(f.check(original).status,'unavailable');assert.equal(f.check(query(f.m,latest)).status,'unavailable');
});

test('actual reviewed workspace document capture: stored body fingerprint only; missing/changed source file does not imply mismatch',{skip:!supported()},t=>{
 const f=fixture(t),file=path.join(f.p.workspace,'README.md'),source='  PRIVATE source text.\r\nSecond line.\r\n';fs.writeFileSync(file,source);
 const s=f.api.harnessEngineeringEvidenceList(),inventory=f.api.harnessWorkspaceInventory(s.worldId,s.scope,f.p.id),preview=f.api.harnessWorkspacePreview(s.worldId,s.scope,{ticket:inventory.previewTicket,index:inventory.entries.findIndex(e=>e.path==='README.md')}),review=f.api.harnessWorkspaceMemoryReview(s.worldId,s.scope,preview.saveTicket),saved=f.api.harnessWorkspaceMemorySave(s.worldId,s.scope,{saveTicket:review.saveTicket,receipt:review.receipt});
 const m=f.h.memory.get(saved.memoryId),c=f.h.memory.history(m.id)[0].citation,request=query(m,c);assert.equal(c.status,'workspace-original-body-match');
 fs.writeFileSync(file,'different source now');assert.equal(f.check(request).workspaceEvidence,'workspace-original-body-match');fs.unlinkSync(file);assert.equal(f.check(request).workspaceEvidence,'workspace-original-body-match');
 f.h.memory.update(m.id,{body:'edited after capture'});const current=f.h.memory.history(m.id)[0].citation;
 assert.deepEqual({status:f.check(request).status,evidence:f.check(request).workspaceEvidence},{status:'match-historical',evidence:'workspace-original-body-match'});assert.equal(f.check(query(m,current)).workspaceEvidence,'workspace-edited');
 const before=f.h.get('SELECT total_changes() n').n;assert.doesNotMatch(JSON.stringify(f.check(request)),/README|PRIVATE|sha256|bodySha256|sourceSha256/);assert.equal(f.h.get('SELECT total_changes() n').n,before);
 // Match pasted citation against the exact changed retained bytes, but refuse
 // to claim a matching original workspace body fingerprint.
 f.h.run('UPDATE memory_versions SET body=? WHERE memory_id=? AND version=1','changed retained original',m.id);
 const mismatch={...c,sha256:hash(m.id,1,m.title,'changed retained original')};assert.equal(f.check(query(m,mismatch)).workspaceEvidence,'workspace-mismatch');assert.equal(f.check(request).workspaceEvidence,null);
 f.h.run('UPDATE memories SET source_ref=? WHERE id=?',m.sourceRef.replace(review.sourceSha256,review.sourceSha256+'\n'),m.id);assert.equal(f.check(query(m,mismatch)).workspaceEvidence,'workspace-unavailable');
 f.h.run('UPDATE memories SET source_ref=? WHERE id=?','workspace-reviewed/forged',m.id);assert.equal(f.check(query(m,mismatch)).workspaceEvidence,'workspace-unavailable');
 f.h.run('UPDATE memories SET source_ref=? WHERE id=?',Buffer.alloc(401,65),m.id);assert.equal(f.check(query(m,mismatch)).workspaceEvidence,'workspace-unavailable');
});

test('actual Archive citation card is explicit and mounted, rejects stale callbacks and forged responses, native IPC remains exact',async t=>{
 keepGlobals(t,'window','document');const f=fixture(t);const original=f.h.memory.history(f.m.id)[0].citation;f.h.memory.update(f.m.id,{body:'PRIVATE latest'});const latest=f.h.memory.history(f.m.id)[0].citation;
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 let holdName=null,release,forge=null,update,refreshHold=null,releaseRefresh;const calls=[];
 const call=async(name,...args)=>{calls.push(name);if(name==='summary')return {worldId:f.selected().id,worldLabel:'Library',projects:[],receipts:[],jobs:[],events:[],paused:true};
  if(name==='harnessState'&&refreshHold){return new Promise(r=>releaseRefresh=r);}
  const r=f.api[name](...args);if(name==='harnessVerifyMemoryCitation'&&forge)return {...r,...forge};if(name===holdName)return new Promise(resolve=>release=()=>resolve(r));return r;};
 window.mall={call,scopedCall:(_w,...args)=>call(...args),onUpdate(fn){update=fn;},onHarness(){}};
 await import('../src/ui/app.mjs?memory-citation-check');const panel=document.getElementById('panel'),btn=(x,where=panel)=>[...where.querySelectorAll('button')].find(v=>v.textContent===x),detail=()=>panel.querySelector('[data-open-memory="'+f.m.id+'"]'),card=(v)=>detail()?.querySelector('[data-citation-version="'+v+'"] [aria-label="Verify stored project citation"]');
 await wait(()=>document.querySelector('#district-strip [data-district="archive"]'),'Archive district');document.querySelector('#district-strip [data-district="archive"]').click();btn('Memory Archive').click();const listRow=await wait(()=>panel.querySelector('[data-memory="'+f.m.id+'"]'),'row');btn('View',listRow).click();const current=await wait(()=>card(2),'current citation card');
 const paste=(section,value)=>{const field=section.querySelector('textarea');field.value=value;field.dispatchEvent(new window.Event('input'));};
 assert.equal(calls.filter(x=>x==='harnessMemoryCitationScope'||x==='harnessVerifyMemoryCitation').length,0);paste(current,reference(latest));assert.equal(calls.filter(x=>x==='harnessVerifyMemoryCitation').length,0);
 btn('Check pasted citation',current).click();await wait(()=>current.textContent.includes('Reference matches the current stored revision.'),'current match');assert.doesNotMatch(current.textContent,/PRIVATE latest|PRIVATE TITLE/);
 // A foreign reference or malformed/extra response cannot paint a success.
 paste(current,reference(original));btn('Check pasted citation',current).click();await wait(()=>current.textContent.includes('Citation check unavailable'),'wrong card version refused');
 for(const faked of [{scope:randomUUID()},{workspaceEvidence:'unknown'},{body:'PRIVATE RESPONSE'}]){forge=faked;paste(current,reference(latest));btn('Check pasted citation',current).click();await wait(()=>current.textContent.includes('Citation check unavailable'),'forged response refused');assert.doesNotMatch(current.textContent,/Reference matches|PRIVATE RESPONSE/);}forge=null;
 // Input change while the scope read is pending must prevent the actual verify.
 holdName='harnessMemoryCitationScope';release=null;paste(current,reference(latest));btn('Check pasted citation',current).click();await wait(()=>release,'held scope');const verifyCount=calls.filter(x=>x==='harnessVerifyMemoryCitation').length;paste(current,reference(original));release();await wait(()=>!btn('Check pasted citation',current).disabled,'scope settled');assert.equal(calls.filter(x=>x==='harnessVerifyMemoryCitation').length,verifyCount);holdName=null;
 // Open older version, verify, replace its reading card, then poke retained controls.
 btn('Read version 1',detail()).click();let past=await wait(()=>card(1),'historical citation card');paste(past,reference(original));btn('Check pasted citation',past).click();await wait(()=>past.textContent.includes('Reference matches a retained historical revision.'),'historical match');
 const oldButton=btn('Check pasted citation',past);btn('Close earlier version',detail()).click();assert.equal(oldButton.isConnected,false);btn('Read version 1',detail()).click();const fresh=await wait(()=>{const v=card(1);return v&&v!==past&&v;},'new historical card');paste(fresh,reference(original));btn('Check pasted citation',fresh).click();await wait(()=>fresh.textContent.includes('Reference matches a retained historical revision.'),'fresh historical match');const before=calls.length;oldButton.click();paste(past,reference(latest));await new Promise(r=>setTimeout(r,20));assert.equal(calls.length,before);assert.match(fresh.textContent,/Reference matches a retained historical revision/);
 // Changing input during the actual verify discards the late result.
 holdName='harnessVerifyMemoryCitation';release=null;btn('Check pasted citation',fresh).click();await wait(()=>release,'held verification');paste(fresh,reference(latest));release();await wait(()=>!btn('Check pasted citation',fresh).disabled,'read settled');assert.doesNotMatch(fresh.textContent,/Reference matches/);
 // Changing worlds while the old panel refresh is held cannot cause old
 // scope callbacks to issue a new verify even if the card still exists.
 holdName='harnessMemoryCitationScope';release=null;paste(fresh,reference(original));btn('Check pasted citation',fresh).click();await wait(()=>release,'held scope before world change');
 f.move(f.b);refreshHold=true;const changing=update();await wait(()=>releaseRefresh,'new world refresh');const beforeLate=calls.filter(x=>x==='harnessVerifyMemoryCitation').length;release();await new Promise(r=>setTimeout(r,20));assert.equal(calls.filter(x=>x==='harnessVerifyMemoryCitation').length,beforeLate);assert.doesNotMatch(fresh.textContent,/Reference matches/);refreshHold=null;releaseRefresh({agents:[],tasks:[],projects:[]});await changing;f.move(f.a);holdName=null;
 // Actual registered main handler + preload, lexical dependencies only.
 const main=fs.readFileSync(new URL('../src/desktop/main.js',import.meta.url),'utf8'),start=main.indexOf("  ipcMain.handle('liminal2d:call', async (event, name, args, scope) => {"),end=main.indexOf('\n  });',start);assert.ok(start>=0&&end>start);
 const win={webContents:{mainFrame:{}}},event={sender:win.webContents,senderFrame:win.webContents.mainFrame},worlds={activeId:f.a.id};let handler,bridge;
 vm.runInNewContext(main.slice(start,end+6),{api:f.api,win,worlds,ipcMain:{handle:(ch,fn)=>{assert.equal(ch,'liminal2d:call');handler=fn;}}});
 vm.runInNewContext(fs.readFileSync(new URL('../src/desktop/preload.js',import.meta.url),'utf8'),{require:m=>{assert.equal(m,'electron');return {contextBridge:{exposeInMainWorld:(name,value)=>{assert.equal(name,'mall');bridge=value;}},ipcRenderer:{invoke:(ch,...args)=>handler(event,...args)}};}});
 const req=query(f.m,original),scope=await bridge.scopedCall(f.a.id,'harnessMemoryCitationScope',selection(req)),args=[scope.worldId,scope.scope,{...req,ticket:scope.ticket}];assert.equal((await bridge.scopedCall(f.a.id,'harnessVerifyMemoryCitation',...args)).status,'match-historical');await assert.rejects(bridge.scopedCall(f.a.id,'harnessVerifyMemoryCitation',...args),/scope changed/);
 await assert.rejects(bridge.call('harnessVerifyMemoryCitation',...args),/active world changed/);await assert.rejects(bridge.scopedCall('wrong','harnessVerifyMemoryCitation',...args),/active world changed/);await assert.rejects(bridge.scopedCall(f.a.id,'harnessVerifyMemoryCitation',...args,1),/Unknown operation/);
 assert.equal((await handler({sender:win.webContents,senderFrame:{}},'harnessVerifyMemoryCitation',args,f.a.id)).error,'Invalid sender.');
});
