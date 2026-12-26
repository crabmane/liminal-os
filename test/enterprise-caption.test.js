'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createHash}=require('node:crypto'),{DatabaseSync}=require('node:sqlite');
const {Harness}=require('../src/harness'),{HarnessHub}=require('../src/harness/desktop');
const {preview,save}=require('../src/harness/caption-export');
const home=t=>{const d=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'captions-')));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return d;};
const sha=x=>createHash('sha256').update(x).digest('hex');
const cues=[{start:0,end:1234,text:'Hello é 👋'},{start:1234,end:3723456,text:'Second cue'}];
const exact='1\n00:00:00,000 --> 00:00:01,234\nHello é 👋\n\n2\n00:00:01,234 --> 01:02:03,456\nSecond cue\n\n';
test('exact deterministic SRT bytes, verified exclusive creation, no state or task side effects',t=>{
 const h=new Harness(home(t));t.after(()=>h.close());
 const p=h.createProject({name:'Production'}),input={projectId:p.id,cues},file=path.join(p.workspace,'captions.srt');
 const before=h.events.list({limit:1000}),draft=preview(h,input);
 assert.equal(draft.text,exact);assert.equal(draft.bytes,Buffer.byteLength(exact));assert.equal(draft.sha256,sha(exact));assert.equal(fs.existsSync(file),false);
 const receipt=save(h,draft);
 assert.deepEqual(receipt,{projectId:p.id,file:'captions.srt',bytes:Buffer.byteLength(exact),sha256:sha(exact),cues:2});
 assert.equal(fs.readFileSync(file,'utf8'),exact);assert.throws(()=>save(h,draft),/Cannot create/);assert.equal(fs.readFileSync(file,'utf8'),exact);
 assert.deepEqual(h.events.list({limit:1000}),before);assert.equal(h.tasks().length,0);assert.equal(h.approvals().length,0);assert.equal(h.get('SELECT COUNT(*) n FROM settings').n,0);
});
test('rejects malformed cue values, overlap, control and credential content, arbitrary fields, oversized data',t=>{
 const h=new Harness(home(t));t.after(()=>h.close());
 const p=h.createProject({name:'Production'}),input={projectId:p.id,cues};
 for(const bad of [{...input,projectId:'foreign'},{...input,path:'../escape.srt'},{...input,cues:[]},{...input,cues:Array(101).fill(cues[0])},
  ...[{start:-1,end:1,text:'x'},{start:0,end:0,text:'x'},{start:0.1,end:1,text:'x'},{start:0,end:86400001,text:'x'},{start:0,end:1,text:'x\r\n'},{start:0,end:1,text:'a\nb'},{start:0,end:1,text:'x\u202e'},{start:0,end:1,text:'a\u2028b'},{start:0,end:1,text:'a\u2029b'},{start:0,end:1,text:'\ud800'},{start:0,end:1,text:' '},{start:0,end:1,text:'<em>x</em>'},{start:0,end:1,text:'a --> b'},{start:0,end:1,text:'sk-abcdefghijklmnopqrstuvwxyz0123456789'},{start:0,end:1,text:'x'.repeat(401)},{start:0,end:1,text:'x',file:'x'}].map(c=>({...input,cues:[c]})),
  {...input,cues:[cues[0],{...cues[1],start:100}]},{...input,cues:[cues[1],cues[0]]}])assert.throws(()=>preview(h,bad));
 assert.equal(fs.existsSync(path.join(p.workspace,'captions.srt')),false);
});
test('native callback confirmation is one-shot, cancel and stale scope/project do not write',async t=>{
 const d=home(t),one=path.join(d,'one'),two=path.join(d,'two');fs.mkdirSync(one);fs.mkdirSync(two);
 let id='one',root=one,confirm=async()=>false,received;
 const hub=new HarnessHub({confirmCaptionExport:async x=>{received=x;return confirm();}}),api=hub.actions(()=>({id,root,paused:true}));t.after(()=>hub.closeAll());
 const p=api.harnessProjectCreate({name:'Production'}),list=api.harnessCaptionList(),input={projectId:p.id,cues};
 const file=path.join(p.workspace,'captions.srt'),make=()=>api.harnessCaptionPreview('one',list.scope,input);
 const first=make();assert.equal(await api.harnessCaptionSave('one',list.scope,first.ticket),null);assert.equal(fs.existsSync(file),false);
 assert.deepEqual(received,{projectName:p.name,file:'captions.srt',cues:2,bytes:Buffer.byteLength(exact),sha256:sha(exact)});
 await assert.rejects(api.harnessCaptionSave('one',list.scope,first.ticket));
 let release;confirm=()=>new Promise(r=>release=r);
 let draft=make();let pending=api.harnessCaptionSave('one',list.scope,draft.ticket);
 assert.throws(()=>api.harnessCaptionPreview('one',list.scope,input),/already open/);
 await assert.rejects(api.harnessCaptionSave('one',list.scope,draft.ticket));
 id='two';root=two;release(true);await assert.rejects(pending,/changed/);assert.equal(fs.existsSync(file),false);assert.equal(fs.existsSync(path.join(two,'harness')),false);
 id='one';root=one;
 draft=make();pending=api.harnessCaptionSave('one',list.scope,draft.ticket);
 const h=hub.worlds.get('one').harness;h.run('UPDATE projects SET name=? WHERE id=?','Renamed',p.id);
 release(true);await assert.rejects(pending,/project changed/i);assert.equal(fs.existsSync(file),false);
 draft=make();pending=api.harnessCaptionSave('one',list.scope,draft.ticket);
 fs.renameSync(p.workspace,p.workspace+'-old');fs.mkdirSync(p.workspace);
 release(true);await assert.rejects(pending,/project changed/i);assert.equal(fs.existsSync(file),false);
 draft=make();confirm=async()=>true;
 const r=await api.harnessCaptionSave('one',list.scope,draft.ticket);assert.equal(r.sha256,sha(exact));assert.equal(fs.readFileSync(file,'utf8'),exact);
 await assert.rejects(api.harnessCaptionSave('one',list.scope,draft.ticket));
});
test('unopened queued world cannot start runner; same-ID other root cannot use ticket',async t=>{
 const d=home(t),one=path.join(d,'one'),two=path.join(d,'two'),h=new Harness(path.join(one,'harness'));
 const p=h.createProject({name:'Pending'}),a=h.createAgent({name:'Fixture',provider:{kind:'scripted',script:[{say:'must not run'}]}});
 const task=h.createTask({projectId:p.id,agentId:a.id,title:'Pending',goal:'No dispatch'});h.close();fs.mkdirSync(two);
 let root=one,paused=false,calls=0,confirms=0;
 const hub=new HarnessHub({chat:async()=>{calls++;throw Error('No inference');},confirmCaptionExport:async()=>{confirms++;return true;}}),api=hub.actions(()=>({id:'world',root,paused}));t.after(()=>hub.closeAll());
 assert.match(api.harnessCaptionList().reason,/No runtime/);assert.throws(()=>api.harnessCaptionPreview('world','fake',{projectId:p.id,cues}));
 await assert.rejects(api.harnessCaptionSave('world','fake','fake'));
 await new Promise(r=>setTimeout(r,30));assert.equal(hub.worlds.size,0);assert.equal(calls,0);assert.equal(confirms,0);
 const db=new DatabaseSync(path.join(one,'harness','harness.db'),{readOnly:true});assert.equal(db.prepare('SELECT status FROM tasks WHERE id=?').get(task.id).status,'queued');db.close();
 root=two;paused=true;assert.match(api.harnessCaptionList().reason,/No runtime/);
 const q=api.harnessProjectCreate({name:'Second'}),list=api.harnessCaptionList(),draft=api.harnessCaptionPreview('world',list.scope,{projectId:q.id,cues});
 root=one;await assert.rejects(api.harnessCaptionSave('world',list.scope,draft.ticket));assert.equal(confirms,0);assert.equal(fs.existsSync(path.join(q.workspace,'captions.srt')),false);
});
test('refuses links and all existing names, refuses observable directory substitution and failed readback',t=>{
 const d=home(t),h=new Harness(path.join(d,'harness'));t.after(()=>h.close());
 const p=h.createProject({name:'Production'}),file=path.join(p.workspace,'captions.srt');let draft=preview(h,{projectId:p.id,cues});
 const marker=path.join(d,'outside');fs.writeFileSync(marker,'untouched');
 fs.linkSync(marker,file);assert.throws(()=>save(h,draft));assert.equal(fs.readFileSync(marker,'utf8'),'untouched');fs.unlinkSync(file);
 if(process.platform!=='win32'){
   fs.symlinkSync(marker,file);assert.throws(()=>save(h,draft));assert.equal(fs.readFileSync(marker,'utf8'),'untouched');fs.unlinkSync(file);
   fs.symlinkSync(path.join(d,'missing'),file);assert.throws(()=>save(h,draft));assert.equal(fs.existsSync(path.join(d,'missing')),false);fs.unlinkSync(file);
   const shadow=path.join(d,'shadow');fs.mkdirSync(shadow);fs.rmdirSync(p.workspace);fs.symlinkSync(shadow,p.workspace);
   assert.throws(()=>save(h,draft));assert.equal(fs.existsSync(path.join(shadow,'captions.srt')),false);fs.unlinkSync(p.workspace);fs.mkdirSync(p.workspace);
 }
 draft=preview(h,{projectId:p.id,cues});fs.mkdirSync(file);assert.throws(()=>save(h,draft));fs.rmdirSync(file);
 const write=fs.writeSync;let tried=false;
 fs.writeSync=function(...args){if(!tried){tried=true;return 0;}return write.apply(this,args);};
 try{assert.throws(()=>save(h,draft),/could not be verified/);}finally{fs.writeSync=write;}
 assert.equal(tried,true);assert.equal(fs.existsSync(file),true);assert.equal(fs.statSync(file).size,0);
});
