'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createHash}=require('node:crypto'),{DatabaseSync}=require('node:sqlite');
const {Harness}=require('../src/harness'),{HarnessHub}=require('../src/harness/desktop');
const {preview,save}=require('../src/harness/storyboard-export');
const home=t=>{const d=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'storyboard-')));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return d;};
const sha=x=>createHash('sha256').update(x).digest('hex');
const title='Platform: zéro',scenes=[{durationMs:1234,shot:'Wide shot',action:'An empty métro 👋',sound:'Rain'},{durationMs:3000,shot:'Close shot',action:'The light goes out.',sound:''}];
const exact=JSON.stringify({schema:'liminal-storyboard/1',kind:'owner-authored-planning-draft',title,durationMs:4234,scenes:[{number:1,startMs:0,endMs:1234,...scenes[0]},{number:2,startMs:1234,endMs:4234,...scenes[1]}]},null,2)+'\n';
test('exact calculated scene timings and exclusive new JSON persist across restart; no tasks, state or approvals',t=>{
 const dir=home(t),h=new Harness(dir),p=h.createProject({name:'Production'}),input={projectId:p.id,title,scenes},file=path.join(p.workspace,'storyboard.json');
 const before=h.events.list({limit:1000}),draft=preview(h,input);
 assert.equal(draft.text,exact);assert.equal(draft.bytes,Buffer.byteLength(exact));assert.equal(draft.sha256,sha(exact));assert.equal(fs.existsSync(file),false);
 assert.deepEqual(save(h,draft),{projectId:p.id,file:'storyboard.json',bytes:Buffer.byteLength(exact),sha256:sha(exact),scenes:2,durationMs:4234});
 assert.equal(fs.readFileSync(file,'utf8'),exact);assert.throws(()=>save(h,draft),/Cannot create/);assert.equal(fs.readFileSync(file,'utf8'),exact);
 assert.deepEqual(h.events.list({limit:1000}),before);assert.equal(h.tasks().length,0);assert.equal(h.approvals().length,0);h.close();
 const reopened=new Harness(dir);t.after(()=>reopened.close());assert.equal(fs.readFileSync(path.join(reopened.project(p.id).workspace,'storyboard.json'),'utf8'),exact);
});
test('strict input bounds reject fields, foreign IDs, control characters, detected credentials and invalid timing',t=>{
 const h=new Harness(home(t));t.after(()=>h.close());const p=h.createProject({name:'Production'}),input={projectId:p.id,title,scenes};
 const bad=[{...input,file:'x'},{...input,projectId:'foreign'},{...input,title:'<script>'},{...input,title:'sk-abcdefghijklmnopqrstuvwxyz0123456789'},{...input,scenes:[]},{...input,scenes:Array(51).fill(scenes[0])},
 {...input,scenes:[{...scenes[0],durationMs:86400000},scenes[1]]},
 ...[{durationMs:0},{durationMs:-1},{durationMs:1.2},{durationMs:'1234'},{durationMs:86400001},{shot:''},{shot:'a'.repeat(121)},{action:'x\n'},{action:'x\u202e'},{action:'a\u2028b'},{action:'\ud800'},{action:'<script>'},{sound:'sk-abcdefghijklmnopqrstuvwxyz0123456789'},{sound:' '.repeat(1)},{sound:'x'.repeat(241)},{file:'escape'}].map(x=>({...input,scenes:[{...scenes[0],...x}]})),
 {...input,scenes:Array(50).fill({...scenes[0],action:'界'.repeat(600),shot:'界'.repeat(120),sound:'界'.repeat(240)})},
 ];
 for(const b of bad)assert.throws(()=>preview(h,b));assert.equal(fs.existsSync(path.join(p.workspace,'storyboard.json')),false);
});
test('real scoped native-confirm callback: cancellation, stale tickets, foreign project, workspace replacement and cross-export modal gates',async t=>{
 const d=home(t),one=path.join(d,'one'),two=path.join(d,'two');fs.mkdirSync(one);fs.mkdirSync(two);
 let id='one',root=one,confirm=async()=>false,received,release,others=0;
 const hub=new HarnessHub({confirmStoryboardExport:async x=>{received=x;return confirm();},confirmCaptionExport:async()=>{others++;return true;},confirmWebsiteExport:async()=>{others++;return true;}}),api=hub.actions(()=>({id,root,paused:true}));t.after(()=>hub.closeAll());
 const p=api.harnessProjectCreate({name:'Production'}),list=api.harnessStoryboardList(),input={projectId:p.id,title,scenes};
 const file=path.join(p.workspace,'storyboard.json'),make=()=>api.harnessStoryboardPreview('one',list.scope,input);
 assert.equal(await api.harnessStoryboardSave('one',list.scope,make().ticket),null);assert.equal(fs.existsSync(file),false);
 assert.deepEqual(received,{projectName:p.name,file:'storyboard.json',scenes:2,durationMs:4234,bytes:Buffer.byteLength(exact),sha256:sha(exact)});
 const obsolete=make(),newer=make();await assert.rejects(api.harnessStoryboardSave('one',list.scope,obsolete.ticket));await assert.rejects(api.harnessStoryboardSave('one',list.scope,newer.ticket));
 confirm=()=>new Promise(r=>release=r);
 let pending=api.harnessStoryboardSave('one',list.scope,make().ticket);
 assert.throws(()=>make(),/already open/);
 await assert.rejects(api.harnessCaptionSave('one',list.scope,'fake'),/already open/);await assert.rejects(api.harnessWebsiteSave('one',list.scope,'fake'),/already open/);assert.equal(others,0);
 id='two';root=two;release(true);await assert.rejects(pending,/changed/);assert.equal(fs.existsSync(file),false);assert.equal(fs.existsSync(path.join(two,'harness')),false);
 const q=api.harnessProjectCreate({name:'Other'}),other=api.harnessStoryboardList();
 assert.throws(()=>api.harnessStoryboardPreview('two',other.scope,input));assert.throws(()=>api.harnessStoryboardPreview('two',list.scope,{...input,projectId:q.id}));
 id='one';root=one;pending=api.harnessStoryboardSave('one',list.scope,make().ticket);
 const h=hub.worlds.get('one').harness;h.run('UPDATE projects SET name=? WHERE id=?','Renamed',p.id);
 release(true);await assert.rejects(pending,/project changed/i);assert.equal(fs.existsSync(file),false);
 pending=api.harnessStoryboardSave('one',list.scope,make().ticket);
 fs.renameSync(p.workspace,p.workspace+'-old');fs.mkdirSync(p.workspace);release(true);await assert.rejects(pending,/project changed/i);
 confirm=async()=>true;assert.equal((await api.harnessStoryboardSave('one',list.scope,make().ticket)).sha256,sha(exact));assert.equal(fs.readFileSync(file,'utf8'),exact);
 assert.equal(fs.existsSync(path.join(q.workspace,'storyboard.json')),false);
});
test('existing link, directory and workspace substitution refused; readback failure never recorded as success',t=>{
 const d=home(t),h=new Harness(path.join(d,'harness'));t.after(()=>h.close());const p=h.createProject({name:'Production'}),file=path.join(p.workspace,'storyboard.json');
 let draft=preview(h,{projectId:p.id,title,scenes});const marker=path.join(d,'outside');fs.writeFileSync(marker,'untouched');
 fs.linkSync(marker,file);assert.throws(()=>save(h,draft));assert.equal(fs.readFileSync(marker,'utf8'),'untouched');fs.unlinkSync(file);
 if(process.platform!=='win32'){
   fs.symlinkSync(marker,file);assert.throws(()=>save(h,draft));assert.equal(fs.readFileSync(marker,'utf8'),'untouched');fs.unlinkSync(file);
   fs.symlinkSync(path.join(d,'missing'),file);assert.throws(()=>save(h,draft));assert.equal(fs.existsSync(path.join(d,'missing')),false);fs.unlinkSync(file);
   const shadow=path.join(d,'shadow');fs.mkdirSync(shadow);fs.rmdirSync(p.workspace);fs.symlinkSync(shadow,p.workspace);
   assert.throws(()=>save(h,draft));assert.equal(fs.existsSync(path.join(shadow,'storyboard.json')),false);fs.unlinkSync(p.workspace);fs.mkdirSync(p.workspace);
 }
 draft=preview(h,{projectId:p.id,title,scenes});fs.mkdirSync(file);assert.throws(()=>save(h,draft));fs.rmdirSync(file);
 const write=fs.writeSync;let tried=false;fs.writeSync=function(...args){if(!tried){tried=true;return 0;}return write.apply(this,args);};
 try{assert.throws(()=>save(h,draft),/could not be verified/);}finally{fs.writeSync=write;}
 assert.equal(tried,true);assert.equal(fs.statSync(file).size,0);
});
test('unopened queued world cannot start a runtime or produce a storyboard',async t=>{
 const d=home(t),h=new Harness(path.join(d,'harness')),p=h.createProject({name:'Pending'}),a=h.createAgent({name:'Fixture',provider:{kind:'scripted',script:[{say:'must not run'}]}});
 const task=h.createTask({projectId:p.id,agentId:a.id,title:'Pending',goal:'No dispatch'});h.close();
 let calls=0,confirms=0;const hub=new HarnessHub({chat:async()=>{calls++;throw Error('No inference');},confirmStoryboardExport:async()=>{confirms++;return true;}}),api=hub.actions(()=>({id:'world',root:d,paused:false}));t.after(()=>hub.closeAll());
 assert.match(api.harnessStoryboardList().reason,/No runtime/);assert.throws(()=>api.harnessStoryboardPreview('world','fake',{projectId:p.id,title,scenes}));await assert.rejects(api.harnessStoryboardSave('world','fake','fake'));
 await new Promise(r=>setTimeout(r,30));assert.equal(hub.worlds.size,0);assert.equal(calls,0);assert.equal(confirms,0);
 const db=new DatabaseSync(path.join(d,'harness','harness.db'),{readOnly:true});assert.equal(db.prepare('SELECT status FROM tasks WHERE id=?').get(task.id).status,'queued');db.close();
});
test('caption and website modal both block storyboard save; closed/reopened same-profile ticket expires',async t=>{
 const d=home(t);let release,confirms=0;
 const hold=()=>new Promise(r=>release=r),hub=new HarnessHub({confirmStoryboardExport:async()=>{confirms++;return true;},confirmCaptionExport:hold,confirmWebsiteExport:hold});
 t.after(()=>hub.closeAll());const api=hub.actions(()=>({id:'one',root:d,paused:true}));
 const p=api.harnessProjectCreate({name:'Production'}),list=api.harnessStoryboardList(),input={projectId:p.id,title,scenes};
 const make=()=>api.harnessStoryboardPreview('one',list.scope,input),caption=api.harnessCaptionList();
 const cp=api.harnessCaptionPreview('one',caption.scope,{projectId:p.id,cues:[{start:0,end:1000,text:'Cue'}]});
 let pending=api.harnessCaptionSave('one',caption.scope,cp.ticket);
 await assert.rejects(api.harnessStoryboardSave('one',list.scope,make().ticket),/already open/);release(false);assert.equal(await pending,null);
 const website=api.harnessWebsiteList(),wp=api.harnessWebsitePreview('one',website.scope,{projectId:p.id,businessName:'Local business',headline:'Local draft',description:'Owner content',services:['One service'],cta:'Contact us',theme:'sea-glass'});
 pending=api.harnessWebsiteSave('one',website.scope,wp.ticket);
 await assert.rejects(api.harnessStoryboardSave('one',list.scope,make().ticket),/already open/);release(false);assert.equal(await pending,null);
 const stale=make();hub.close('one');api.harnessState();const fresh=api.harnessStoryboardList();
 assert.notEqual(fresh.scope,list.scope);await assert.rejects(api.harnessStoryboardSave('one',list.scope,stale.ticket));
 assert.equal(confirms,0);assert.equal(fs.existsSync(path.join(p.workspace,'storyboard.json')),false);
});
