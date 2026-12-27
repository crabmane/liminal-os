import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {createHash} from 'node:crypto';
import {HarnessHub} from '../src/harness/desktop.js';import storyboard from '../src/harness/storyboard-export.js';import {confirmScreenplayExport} from '../src/desktop/screenplay-confirm.js';
const sha=x=>createHash('sha256').update(x).digest('hex'),scene=[{durationMs:1250,shot:'Wide – métro',action:'The lamp fades. “Wait.”',sound:'Rain'},{durationMs:750,shot:'Close',action:'The empty clock stops.',sound:''}];
function fixture(t){
 const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'liminal-screenplay-'))),other=path.join(root,'other');fs.mkdirSync(other);
 let selected={id:'one',root,paused:true},confirm=async()=>false,receipt,approvals=0,otherApprovals=0;
 const hub=new HarnessHub({chat:()=>assert.fail('No inference'),confirmScreenplayExport:async v=>{receipt=v;approvals++;return confirm();},confirmStoryboardExport:async()=>{otherApprovals++;return true;},confirmContactSheetExport:async()=>{otherApprovals++;return true;}}),api=hub.actions(()=>selected);
 t.after(()=>{hub.closeAll();fs.rmSync(root,{recursive:true,force:true});});
 const p=api.harnessProjectCreate({name:'Owner episode'}),h=hub.worlds.get('one').harness,src=storyboard.preview(h,{projectId:p.id,title:'The platform',scenes:scene});storyboard.save(h,src);
 const list=()=>api.harnessScreenplayList('one'),make=(v=list(),id=p.id)=>api.harnessScreenplayPreview('one',v.scope,{projectId:id}),save=p=>api.harnessScreenplaySave('one',p.scope,p.ticket);
 return {root,other,hub,api,h,p,src,list,make,save,file:path.join(p.workspace,'screenplay-draft.txt'),source:path.join(p.workspace,'storyboard.json'),setConfirm(fn){confirm=fn;},switchWorld(v){selected=v;},receipt:()=>receipt,approvals:()=>approvals,otherApprovals:()=>otherApprovals};
}
test('exact deterministic owner text, native cancellation, confirmed exclusive bytes persist; no source or execution changes',async t=>{
 const f=fixture(t),{h,src,source,file}=f,before=h.events.list({limit:1000}),changes=h.get('SELECT total_changes() n').n,p=f.make();
 const expected=['LIMINAL OS / OWNER-AUTHORED SCREENPLAY TREATMENT','TITLE: The platform','SOURCE: storyboard.json SHA-256 '+src.sha256,'DRAFT / NOT APPROVED CANON / NO FOOTAGE OR NEW DIALOGUE','TIMING: 2000 ms across 2 scenes','','SCENE 01 / 0–1250 ms (1250 ms)','SHOT: Wide – métro','ACTION / DIALOGUE (AS AUTHORED): The lamp fades. “Wait.”','SOUND NOTE (AS AUTHORED): Rain','','SCENE 02 / 1250–2000 ms (750 ms)','SHOT: Close','ACTION / DIALOGUE (AS AUTHORED): The empty clock stops.','SOUND NOTE (AS AUTHORED): (not specified)',''].join('\n');
 assert.equal(p.text,expected);assert.equal(p.sha256,sha(expected));assert.equal(p.bytes,Buffer.byteLength(expected));assert.equal(p.sourceSha256,src.sha256);assert.equal(fs.existsSync(file),false);
 assert.equal(await f.save(p),null);assert.equal(fs.existsSync(file),false);
 assert.deepEqual(f.receipt(),{projectName:'Owner episode',file:'screenplay-draft.txt',sourceSha256:src.sha256,sourceBytes:src.bytes,scenes:2,durationMs:2000,bytes:p.bytes,sha256:p.sha256});
 await assert.rejects(f.save(p));f.setConfirm(async()=>true);const next=f.make(),r=await f.save(next);
 assert.deepEqual(r,{worldId:'one',scope:next.scope,projectId:f.p.id,file:'screenplay-draft.txt',bytes:p.bytes,sha256:p.sha256,sourceSha256:src.sha256,sourceBytes:src.bytes,scenes:2,durationMs:2000});
 assert.equal(fs.readFileSync(file,'utf8'),expected);assert.equal(fs.readFileSync(source,'utf8'),src.text);
 assert.equal(h.get('SELECT total_changes() n').n,changes);assert.deepEqual(h.events.list({limit:1000}),before);assert.equal(h.tasks().length,0);assert.equal(h.approvals().length,0);
 await assert.rejects(f.save(f.make()),/Cannot create/);assert.equal(fs.readFileSync(file,'utf8'),expected);
 f.hub.close('one');f.hub.open('one',f.root,{paused:true});assert.equal(fs.readFileSync(file,'utf8'),expected);await assert.rejects(f.save(next));assert.equal(f.make().sha256,p.sha256);
});
test('held confirmation cancellation, source bytes/identity drift, world/epoch drift, new preview and competing exports never write',async t=>{
 const f=fixture(t),{api,source,file,src}=f;let release;
 const begin=()=>{f.setConfirm(()=>new Promise(r=>release=r));const p=f.make();return {p,wait:f.save(p)};};
 let {p,wait}=begin();assert.ok(release);assert.throws(()=>f.make());assert.equal(api.harnessScreenplayCancel('one',p.scope,'wrong'),false);
 assert.equal(api.harnessScreenplayCancel('one',p.scope,p.ticket),true);release(true);await assert.rejects(wait);assert.equal(fs.existsSync(file),false);
 ({p,wait}=begin());fs.writeFileSync(source,src.text.replace('The platform','New platform'));release(true);await assert.rejects(wait);assert.equal(fs.existsSync(file),false);fs.writeFileSync(source,src.text);
 ({p,wait}=begin());fs.renameSync(source,source+'.old');fs.writeFileSync(source,src.text);release(true);await assert.rejects(wait);assert.equal(fs.existsSync(file),false);
 ({p,wait}=begin());f.switchWorld({id:'other',root:f.other,paused:true});release(true);await assert.rejects(wait);assert.equal(fs.existsSync(file),false);assert.equal(fs.existsSync(path.join(f.other,'harness')),false);f.switchWorld({id:'one',root:f.root,paused:true});
 ({p,wait}=begin());f.hub.stopAll();f.hub.resume('one');release(true);await assert.rejects(wait);assert.equal(fs.existsSync(file),false);
 const old=f.make(),newer=f.make();await assert.rejects(f.save(old));await assert.rejects(f.save(newer));assert.equal(fs.existsSync(file),false);
 const sb=api.harnessStoryboardList(),draft=api.harnessStoryboardPreview('one',sb.scope,{projectId:f.p.id,title:'Else',scenes:scene}),cs=api.harnessContactSheetList(),sheet=api.harnessContactSheetPreview('one',cs.scope,{projectId:f.p.id});
 ({p,wait}=begin());await assert.rejects(api.harnessStoryboardSave('one',sb.scope,draft.ticket),/already open/);await assert.rejects(api.harnessContactSheetSave('one',cs.scope,sheet.ticket),/already open/);assert.equal(f.otherApprovals(),0);release(false);assert.equal(await wait,null);assert.equal(fs.existsSync(file),false);
});
test('strict passive input/scope, alias/noncanonical source, existing link destinations, ticket expiry fail closed',async t=>{
 const f=fixture(t),{api,h,file,source,src}=f,v=f.list();let getters=0;const getter={};Object.defineProperty(getter,'projectId',{enumerable:true,get(){getters++;return f.p.id;}});
 for(const bad of [null,{},getter,new Proxy({projectId:f.p.id},{get(){getters++;return 'bad';}}),{projectId:f.p.id,file:'other.txt'},{projectId:'foreign'}])assert.throws(()=>api.harnessScreenplayPreview('one',v.scope,bad));
 assert.equal(getters,0);
 const empty=api.harnessProjectCreate({name:'No source'});assert.throws(()=>f.make(v,empty.id));assert.throws(()=>api.harnessScreenplayList('wrong'));assert.throws(()=>api.harnessScreenplayPreview('one','wrong',{projectId:f.p.id}));
 f.hub.open('alias',f.root,{paused:true});assert.throws(()=>f.list());f.hub.close('alias');
 fs.writeFileSync(source,src.text.replace('"number": 1','"number": 99'));assert.throws(()=>f.make());fs.writeFileSync(source,src.text);
 const clock=process.hrtime.bigint;let now=1000000000n;process.hrtime.bigint=()=>now;
 try{const p=f.make();now+=120000000000n;await assert.rejects(f.save(p));assert.equal(f.approvals(),0);}finally{process.hrtime.bigint=clock;}
 const p=f.make();f.setConfirm(async()=>true);const target=path.join(f.root,'private-target');fs.writeFileSync(target,'unchanged');
 fs.linkSync(target,file);await assert.rejects(f.save(p));assert.equal(fs.readFileSync(target,'utf8'),'unchanged');fs.unlinkSync(file);
 if(process.platform!=='win32'){fs.symlinkSync(target,file);await assert.rejects(f.save(f.make()));assert.equal(fs.readFileSync(target,'utf8'),'unchanged');fs.unlinkSync(file);}
 assert.equal(fs.existsSync(file),false);assert.equal(h.tasks().length,0);
});
test('actual native confirmation helper only accepts same live owner after awaited response',async()=>{
 let destroyed=false,owner={isDestroyed:()=>destroyed},current=owner,release,options;
 const dialog={showMessageBox(w,v){assert.equal(w,owner);options=v;return new Promise(r=>release=r);}};
 const preview={projectName:'Project',file:'screenplay-draft.txt',sourceSha256:'a'.repeat(64),sourceBytes:20,scenes:2,durationMs:100,bytes:40,sha256:'b'.repeat(64)};
 const run=()=>confirmScreenplayExport({getOwner:()=>current,dialog},preview);
 let pending=run();assert.equal(options.defaultId,0);assert.equal(options.cancelId,0);assert.match(options.detail,/Source storyboard.json: 20 bytes/);assert.match(options.detail,/b{64}/);release({response:1});assert.equal(await pending,true);
 pending=run();current={isDestroyed:()=>false};release({response:1});assert.equal(await pending,false);
 current=owner;pending=run();destroyed=true;release({response:1});assert.equal(await pending,false);
 destroyed=false;pending=run();release({response:0});assert.equal(await pending,false);
 current=null;assert.equal(await run(),false);
});
test('post-exclusive-open drift refuses before output bytes; mid-write drift refuses success without deleting unknown names',async t=>{
 const f=fixture(t),{source,file,src}=f;f.setConfirm(async()=>true);
 const open=fs.openSync,write=fs.writeSync;let injected=false,outputFd,outputWrites=0;
 const p=f.make();
 fs.openSync=function(name,flags,...args){const fd=open.call(this,name,flags,...args);if(!injected&&typeof name==='string'&&name.endsWith('/screenplay-draft.txt')&&typeof flags==='number'&&(flags&fs.constants.O_EXCL)){outputFd=fd;injected=true;fs.writeFileSync(source,src.text.replace('The platform','Changed platform'));}return fd;};
 fs.writeSync=function(fd,...args){if(fd===outputFd)outputWrites++;return write.call(this,fd,...args);};
 try{await assert.rejects(f.save(p),/could not be verified/);}finally{fs.openSync=open;fs.writeSync=write;}
 assert.equal(injected,true);assert.equal(fs.statSync(file).size,0);assert.equal(outputWrites,0);
 assert.equal(fs.readFileSync(source,'utf8'),src.text.replace('The platform','Changed platform'));fs.unlinkSync(file);fs.writeFileSync(source,src.text);
 const next=f.make();injected=false;outputFd=undefined;
 fs.openSync=function(name,flags,...args){const fd=open.call(this,name,flags,...args);if(typeof name==='string'&&name.endsWith('/screenplay-draft.txt')&&typeof flags==='number'&&(flags&fs.constants.O_EXCL))outputFd=fd;return fd;};
 fs.writeSync=function(fd,...args){const n=write.call(this,fd,...args);if(!injected&&fd===outputFd){injected=true;fs.writeFileSync(source,src.text.replace('The platform','Changed platform'));}return n;};
 try{await assert.rejects(f.save(next),/could not be verified/);}finally{fs.openSync=open;fs.writeSync=write;}
 assert.equal(injected,true);assert.equal(fs.readFileSync(file,'utf8'),next.text,'approved output may remain but no success receipt');assert.equal(fs.readFileSync(source,'utf8'),src.text.replace('The platform','Changed platform'));
});
