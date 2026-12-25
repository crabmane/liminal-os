import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {EventEmitter} from 'node:events';
import {parseHTML} from 'linkedom';import {createRequire} from 'node:module';import {keepGlobals} from './dom.mjs';import {HarnessHub} from '../src/harness/desktop.js';
const require=createRequire(import.meta.url),{createArchivistNativeConsent}=require('../src/desktop/archivist-native-consent'),{createBroadcastConsentGuard}=require('../src/desktop/broadcast-consent-guard');
const model='embeddinggemma:latest',digest='a'.repeat(64),tags={models:[{name:model,model,digest,details:{format:'gguf'}}]},reply={model,embeddings:[[1,0],[0.8,0.6],[0,1]],prompt_eval_count:8};
const tick=()=>new Promise(r=>setImmediate(r));
function fixture(t,override){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'semantic-native-'));let identity={organizationId:'org',worldId:'mall',instance:{},owner:{}},approve=true,hold=null,ignore=false,open=null;
 const calls=[],dialogs=[],guard=createBroadcastConsentGuard({scope:()=>identity,blocked:()=>false});
 const dialog={showMessageBox(_o,opts){dialogs.push(opts);return hold?new Promise(r=>hold.resolve=r):Promise.resolve({response:approve?1:0});}};
 const requestImpl=(o,callback)=>{
   assert.equal(o.hostname,'127.0.0.1');assert.equal(o.port,11434);assert.equal(o.agent,false);
   const req=new EventEmitter(),socket=new EventEmitter();req.socket=socket;req.destroy=()=>{};
   req.end=body=>{calls.push({o,body});queueMicrotask(()=>{
     req.emit('socket',socket);const res=new EventEmitter();res.socket=socket;res.statusCode=200;res.headers={'content-type':'application/json'};res.destroy=()=>{};
     callback(res);const close=()=>{res.emit('close');req.emit('close');socket.emit('close');};
     if(ignore){open={req,res,socket,close};return;}
     res.emit('data',Buffer.from(JSON.stringify(o.path==='/api/tags'?tags:reply)));res.emit('end');close();
   });};
   return req;
 };
 const hub=new HarnessHub({advisoryScope:()=>({...identity,allowRun:true}),confirmSemanticReview:createArchivistNativeConsent({guard,dialog}),semanticRequestImpl:override??requestImpl});
 const api=hub.actions(()=>({id:'mall',root,paused:false})),h=hub.open('mall',root).harness,p=h.createProject({name:'Private project'});
 const x=h.memory.create({scope:'project',ownerId:p.id,title:'First memory',body:'literal first text'}),y=h.memory.create({scope:'project',ownerId:p.id,title:'Second memory',body:'literal second text'});
 const a=h.createAgent({name:'Script A',provider:{kind:'scripted',script:[{say:'fixture'}]}}),b=h.createAgent({name:'Script B',provider:{kind:'scripted',script:[{say:'fixture'}]}});
 const make=()=>{const l=api.harnessArchivistMemoryScopes(),r=api.harnessArchivistMemorySearch(l.worldId,l.scope,{projectId:p.id,query:'literal'}),input={projectId:p.id,literalQuery:'literal',query:'meaning query',selected:r.records.map(m=>({id:m.id,version:m.version,sha256:m.citation.sha256})),model,digest,dimensions:2};return {l,r,input,v:api.harnessArchivistSemanticPrepare(l.worldId,l.scope,input)};};
 t.after(()=>{hub.closeAll();fs.rmSync(root,{recursive:true,force:true});});
 return {hub,api,h,p,x,y,a,b,calls,dialogs,make,approve:x=>approve=x,hold:()=>{hold={};return hold;},release:()=>hold=null,ignore:x=>ignore=x,open:()=>open,move:()=>identity={...identity,instance:{}}};
}
test('actual Station literal selection then native exact approved embedding review with bounded ranking and no raw snippets',async t=>{
 keepGlobals(t,'window','document');const f=fixture(t),before=f.h.get('SELECT total_changes() n').n;
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 let detaching=false,lost=0,delayed=null,rejectOld=null;const call=async(name,...args)=>{if(name===delayed)return new Promise((_,reject)=>rejectOld=reject);if(detaching&&name==='harnessArchivistSemanticCancel'){lost++;throw Error('IPC dropped');}if(name==='summary')return {worldId:'mall',worldLabel:'Mall',projects:[],jobs:[],receipts:[],events:[],paused:false};if(f.api[name])return f.api[name](...args);throw Error('Unavailable');};
 window.mall={call,scopedCall:async(_w,...args)=>call(...args),onUpdate(){},onHarness(){}};
 await import('../src/ui/app.mjs?semantic-native');
 const panel=document.getElementById('panel'),btn=x=>[...panel.querySelectorAll('button')].find(b=>b.textContent===x),field=x=>panel.querySelector('[aria-label="'+x+'"]');
 const until=async fn=>{for(let i=0;i<400;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(panel.textContent);};
 (await until(()=>btn('Curtain Archive'))).click();await until(()=>btn('Choose memory scope'));btn('Choose memory scope').click();await until(()=>field('Archivist memory scope'));
 const sel=field('Archivist memory scope');for(const o of sel.options)o.removeAttribute('selected');[...sel.options].find(o=>o.value===f.p.id).selected=true;sel.dispatchEvent(new window.Event('change'));
 field('Literal memory search').value='literal';btn('Search selected memory').click();await until(()=>btn('Prepare semantic review'));
 field('Select memory First memory').checked=true;field('Select memory Second memory').checked=true;field('Installed embedding model').value=model;field('Installed model SHA-256').value=digest;field('Embedding dimensions').value='2';field('Semantic query').value='meaning query';
 btn('Prepare semantic review').click();await until(()=>panel.textContent.includes('Prepared without dispatch'));assert.equal(f.calls.length,0);assert.equal(f.dialogs.length,0);
 btn('Review exact semantic input').click();await until(()=>panel.textContent.includes('Approved. Click Dispatch'));assert.equal(f.calls.length,0);btn('Dispatch approved semantic review').click();await until(()=>panel.textContent.includes('Semantic estimates received'));
 assert.equal(f.dialogs[0].defaultId,0);assert.ok(f.dialogs[0].detail.includes('meaning query'));assert.ok(f.dialogs[0].detail.includes('literal first text'));assert.ok(f.dialogs[0].detail.includes('literal second text'));
 assert.deepEqual(f.calls.map(c=>c.o.path),['/api/tags','/api/embed','/api/tags']);
 assert.deepEqual(new Set(JSON.parse(f.calls[1].body).input),new Set(['meaning query','literal first text','literal second text']));
 assert.ok(!panel.textContent.includes('literal first text'));assert.ok(panel.textContent.includes('cosine'));assert.equal(f.h.get('SELECT total_changes() n').n,before);
 // A new preparation immediately retires the previous result, even before
 // any changed input or native consent. Every editable input also clears it.
 const prepare=async()=>{btn('Prepare semantic review').click();await until(()=>panel.textContent.includes('Prepared without dispatch'));assert.ok(!panel.textContent.includes('cosine 0.'));};
 const complete=async()=>{btn('Review exact semantic input').click();await until(()=>panel.textContent.includes('Approved. Click Dispatch'));btn('Dispatch approved semantic review').click();await until(()=>panel.textContent.includes('Semantic estimates received'));assert.ok(panel.textContent.includes('cosine 0.'));};
 await prepare();await complete();
 for(const [label,value,event] of [['Semantic query','different query','input'],['Installed embedding model','another:latest','input'],['Select memory First memory',false,'change']]){
   const x=field(label),old=typeof value==='boolean'?x.checked:x.value;
   if(typeof value==='boolean')x.checked=value;else x.value=value;x.dispatchEvent(new window.Event(event));
   assert.ok(!panel.textContent.includes('cosine 0.'));assert.ok(panel.textContent.includes('no ranking is current'));
   if(typeof old==='boolean')x.checked=old;else x.value=old;x.dispatchEvent(new window.Event(event));
   if(label!=='Select memory First memory'){await prepare();await complete();}
 }

 for(const phase of ['harnessArchivistSemanticConsent','harnessArchivistSemanticDispatch']){
   btn('Prepare semantic review').click();await until(()=>panel.textContent.includes('Prepared without dispatch'));
   delayed=phase;rejectOld=null;btn('Review exact semantic input').click();
   if(phase==='harnessArchivistSemanticDispatch'){await until(()=>panel.textContent.includes('Approved. Click Dispatch'));btn('Dispatch approved semantic review').click();}
   await until(()=>rejectOld);btn('Cancel semantic review').click();delayed=null;
   btn('Prepare semantic review').click();await until(()=>panel.textContent.includes('Prepared without dispatch'));
   rejectOld(Error('late old IPC rejection'));for(let i=0;i<5;i++)await tick();
   assert.ok(panel.textContent.includes('Prepared without dispatch'));assert.equal(btn('Review exact semantic input').disabled,false);assert.equal(btn('Cancel semantic review').disabled,false);
   btn('Cancel semantic review').click();
 }
 btn('Prepare semantic review').click();await until(()=>panel.textContent.includes('Prepared without dispatch'));
 const hold=f.hold();btn('Review exact semantic input').click();await until(()=>hold.resolve);detaching=true;btn('Open Dream Council').click();await until(()=>!panel.querySelector('[aria-label="Optional local semantic review"]'));hold.resolve({response:1});
 for(let i=0;i<10;i++)await tick();assert.equal(f.calls.length,12);assert.equal(lost>=2,true);

});
test('native receipt denial, late scope and ignored actual socket close keep shared Council lease occupied until closure',async t=>{
 const f=fixture(t);let {l,v}=f.make();await assert.rejects(f.api.harnessArchivistSemanticDispatch(l.worldId,l.scope,v.ticket));f.approve(false);
 assert.equal((await f.api.harnessArchivistSemanticConsent(l.worldId,l.scope,v.ticket)).status,'cancelled');assert.equal(f.calls.length,0);
 f.approve(true);({l,v}=f.make());const hold=f.hold(),pending=f.api.harnessArchivistSemanticConsent(l.worldId,l.scope,v.ticket);await tick();f.move();hold.resolve({response:1});assert.equal((await pending).status,'stopped');f.release();assert.equal(f.calls.length,0);
 ({l,v}=f.make());await f.api.harnessArchivistSemanticConsent(l.worldId,l.scope,v.ticket);f.ignore(true);const run=f.api.harnessArchivistSemanticDispatch(l.worldId,l.scope,v.ticket);
 for(let i=0;i<30&&!f.open();i++)await tick();assert.ok(f.open());assert.equal(f.api.harnessArchivistSemanticCancel(l.worldId,l.scope,v.ticket).cancelled,true);assert.equal((await run).status,'stopped');
 const roster=f.api.harnessAdvisoryList(),input={projectId:f.p.id,agents:roster.agents.map(a=>({agentId:a.agentId,configRevision:a.configRevision})),agenda:'Other review.'};
 assert.throws(()=>f.api.harnessAdvisoryPreview(roster.worldId,roster.scope,input));
 f.open().req.emit('close');f.open().res.emit('close');await tick();assert.throws(()=>f.api.harnessAdvisoryPreview(roster.worldId,roster.scope,input));
 f.open().socket.emit('close');await tick();assert.doesNotThrow(()=>f.api.harnessAdvisoryPreview(roster.worldId,roster.scope,input));assert.equal(f.calls.length,1);
});
test('actual Node IPv4 socket close and request/response completion at synthetic daemon',async t=>{
 const http=await import('node:http');const calls=[];
 const server=http.createServer((req,res)=>{let body='';req.on('data',c=>body+=c);req.on('end',()=>{
   calls.push(req.url);res.setHeader('content-type','application/json');res.end(JSON.stringify(req.url==='/api/tags'?tags:reply));
 });});
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});t.after(()=>new Promise(r=>server.close(r)));
 const f=fixture(t,(options,callback)=>{
   assert.equal(options.hostname,'127.0.0.1');assert.equal(options.port,11434);return http.request({...options,port:server.address().port},callback);
 });
 const {l,v}=f.make();assert.equal((await f.api.harnessArchivistSemanticConsent(l.worldId,l.scope,v.ticket)).status,'approved-awaiting-lease');
 const out=await f.api.harnessArchivistSemanticDispatch(l.worldId,l.scope,v.ticket);assert.equal(out.status,'complete');assert.deepEqual(calls,['/api/tags','/api/embed','/api/tags']);
 assert.equal(out.result.ranking.length,2);
});
test('foreign or stale literal read cannot cancel newer semantic ticket, including valid same-world read',async t=>{
 const f=fixture(t),{l,input,v}=f.make();
 assert.throws(()=>f.api.harnessArchivistMemorySearch('foreign',l.scope,{projectId:input.projectId,query:'literal'}));
 assert.throws(()=>f.api.harnessArchivistMemorySearch(l.worldId,'foreign-scope',{projectId:input.projectId,query:'literal'}));
 assert.throws(()=>f.api.harnessArchivistMemorySearch(l.worldId,l.scope,{projectId:input.projectId,query:''}));
 // Another holder may still make a valid same-world literal read; it has no
 // authority to revoke the exact semantic ticket owned by this review.
 assert.ok(f.api.harnessArchivistMemorySearch(l.worldId,l.scope,{projectId:input.projectId,query:'literal'}).records.length);
 assert.equal((await f.api.harnessArchivistSemanticConsent(l.worldId,l.scope,v.ticket)).status,'approved-awaiting-lease');
 const out=await f.api.harnessArchivistSemanticDispatch(l.worldId,l.scope,v.ticket);assert.equal(out.status,'complete');assert.equal(f.calls.length,3);
});
