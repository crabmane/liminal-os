'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createHash}=require('node:crypto');
const {DatabaseSync}=require('node:sqlite');
const {Harness}=require('../src/harness'),{HarnessHub}=require('../src/harness/desktop');
const {Multiverse}=require('../src/core/multiverse'),{exportBackup,restoreBackup}=require('../src/core/backup');
const {roster,preview,save}=require('../src/harness/campaign-review');
const KEY='enterprise.campaign-review.v1';
const home=t=>{const d=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'campaign-review-')));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return d;};
const SHA=b=>createHash('sha256').update(b).digest('hex');
test('real bounded draft bytes, exact decision and stale file/revision rejection survive restart; no task/agent state',t=>{
 const dir=home(t);let h=new Harness(dir);t.after(()=>h.close());
 const p=h.createProject({name:'Launch'}),file=path.join(p.workspace,'campaign.md'),bytes=Buffer.from('# Campaign\r\n<em>Literal</em> é\n');
 fs.writeFileSync(file,bytes);const events=h.events.list({limit:1000}),input={projectId:p.id,file:'campaign.md'};
 assert.deepEqual(roster(h).projects,[{id:p.id,name:p.name}]);
 const snap=preview(h,input);assert.equal(snap.sha256,SHA(bytes));assert.equal(snap.bytes,bytes.length);assert.equal(snap.text,bytes.toString());assert.equal(snap.previous,null);
 assert.throws(()=>save(h,snap,'publish'));
 const receipt=save(h,snap,'accepted-for-draft');assert.deepEqual(receipt,{projectId:p.id,file:'campaign.md',sha256:SHA(bytes),bytes:bytes.length,decision:'accepted-for-draft'});
 assert.throws(()=>save(h,snap,'revisions-requested'),/changed/);
 const current=preview(h,input);assert.equal(current.previous.current,true);
 fs.writeFileSync(file,'changed');assert.throws(()=>save(h,current,'revisions-requested'),/bytes changed/);
 const changed=preview(h,input);assert.equal(changed.previous.current,false);
 save(h,changed,'revisions-requested');assert.equal(preview(h,input).previous.current,true);
 assert.deepEqual(h.events.list({limit:1000}),events);assert.equal(h.tasks().length,0);assert.equal(h.approvals().length,0);
 assert.doesNotMatch(h.get('SELECT value FROM settings WHERE key=?',KEY).value,/<em>|Literal|# Campaign/);
 assert.doesNotMatch(JSON.stringify(h.state()),/accepted-for-draft|revisions-requested/);
 h.close();h=new Harness(dir);assert.equal(preview(h,input).previous.decision,'revisions-requested');
});
test('refuses nonexistent, wrong path, forged fields, bad UTF8, controls, secrets, empty, oversized and linked files',t=>{
 const dir=home(t),h=new Harness(path.join(dir,'harness'));t.after(()=>h.close());
 const p=h.createProject({name:'Launch'}),file=path.join(p.workspace,'campaign.md'),input={projectId:p.id,file:'campaign.md'};
 for(const bad of [input,{...input,file:'../campaign.md'},{...input,file:'index.html'},{...input,projectId:'foreign'},{...input,body:'forged'}])assert.throws(()=>preview(h,bad));
 for(const bytes of [Buffer.from([0xff]),Buffer.from('A\0B'),Buffer.from('sk-abcdefghijklmnopqrstuvwxyz0123456789'),Buffer.alloc(0),Buffer.alloc(65537,65)]){
   fs.writeFileSync(file,bytes);assert.throws(()=>preview(h,input),/Draft unavailable/);
 }
 fs.unlinkSync(file);fs.mkdirSync(file);assert.throws(()=>preview(h,input));fs.rmdirSync(file);
 const outside=path.join(dir,'outside');fs.writeFileSync(outside,'outside secret marker');
 fs.linkSync(outside,file);assert.throws(()=>preview(h,input));fs.unlinkSync(file);
 if(process.platform!=='win32'){
   fs.symlinkSync(outside,file);assert.throws(()=>preview(h,input));fs.unlinkSync(file);
   const shadow=path.join(dir,'shadow');fs.mkdirSync(shadow);fs.writeFileSync(path.join(shadow,'campaign.md'),'outside marker');
   fs.rmdirSync(p.workspace);fs.symlinkSync(shadow,p.workspace);assert.throws(()=>preview(h,input));
 }
 assert.equal(h.get('SELECT value FROM settings WHERE key=?',KEY),undefined);
});
test('IPC open-scope ticket one-use and foreign roots rejected; preexisting queued world never opens',async t=>{
 const dir=home(t),one=path.join(dir,'one'),two=path.join(dir,'two'),seed=new Harness(path.join(one,'harness'));
 const p=seed.createProject({name:'Pending'}),a=seed.createAgent({name:'Agent',provider:{kind:'scripted',script:[{say:'must not run'}]}});
 const task=seed.createTask({projectId:p.id,agentId:a.id,title:'Pending',goal:'No dispatch'});seed.close();fs.mkdirSync(two);
 let root=one,paused=false,calls=0;
 const hub=new HarnessHub({chat:async()=>{calls++;throw Error('no inference');}}),api=hub.actions(()=>({id:'world',root,paused}));t.after(()=>hub.closeAll());
 assert.match(api.harnessCampaignList().reason,/No runtime/);
 assert.throws(()=>api.harnessCampaignPreview('world','bad',{projectId:p.id,file:'campaign.md'}));
 assert.throws(()=>api.harnessCampaignReview('world','bad',{ticket:'bad',decision:'accepted-for-draft'}));
 await new Promise(r=>setTimeout(r,30));assert.equal(hub.worlds.size,0);assert.equal(calls,0);
 const db=new DatabaseSync(path.join(one,'harness','harness.db'),{readOnly:true});assert.equal(db.prepare('SELECT status FROM tasks WHERE id=?').get(task.id).status,'queued');db.close();
 root=two;paused=true;assert.match(api.harnessCampaignList().reason,/No runtime/);assert.equal(fs.existsSync(path.join(two,'harness')),false);
 const project=api.harnessProjectCreate({name:'Launch'});const h=hub.worlds.get('world').harness;
 fs.writeFileSync(path.join(h.project(project.id).workspace,'campaign.md'),'draft');
 const list=api.harnessCampaignList(),input={projectId:project.id,file:'campaign.md'};
 const snap=api.harnessCampaignPreview('world',list.scope,input);
 root=one;assert.throws(()=>api.harnessCampaignReview('world',list.scope,{ticket:snap.ticket,decision:'accepted-for-draft'}));root=two;
 assert.throws(()=>api.harnessCampaignReview('world',list.scope,{ticket:snap.ticket,decision:'accepted-for-draft'}));
 const snap2=api.harnessCampaignPreview('world',list.scope,input);
 assert.throws(()=>api.harnessCampaignReview('world',list.scope,{ticket:snap2.ticket,decision:'accepted-for-draft',projectId:'forged'}));
 const snap3=api.harnessCampaignPreview('world',list.scope,input);
 assert.equal(api.harnessCampaignReview('world',list.scope,{ticket:snap3.ticket,decision:'accepted-for-draft'}).sha256,SHA('draft'));
 assert.throws(()=>api.harnessCampaignReview('world',list.scope,{ticket:snap3.ticket,decision:'revisions-requested'}));
 const snap4=api.harnessCampaignPreview('world',list.scope,input);hub.close('world');api.harnessProjectCreate({name:'New project'});
 assert.throws(()=>api.harnessCampaignReview('world',list.scope,{ticket:snap4.ticket,decision:'revisions-requested'}));
});
test('backup excludes file and clears draft review receipt; malformed data never overwritten',t=>{
 const dir=home(t),worlds=new Multiverse(path.join(dir,'source')),h=new Harness(path.join(worlds.active.root,'harness'));t.after(()=>{h.close();worlds.close();});
 const p=h.createProject({name:'Launch'}),file=path.join(p.workspace,'campaign.md');fs.writeFileSync(file,'fixture draft');
 const input={projectId:p.id,file:'campaign.md'};
 save(h,preview(h,input),'accepted-for-draft');
 const backup=exportBackup(worlds.active,dir),restored=new Harness(path.join(restoreBackup(backup.folder,path.join(dir,'restored')),'harness'));t.after(()=>restored.close());
 assert.equal(restored.get('SELECT value FROM settings WHERE key=?',KEY),undefined);
 assert.equal(fs.existsSync(path.join(restored.project(p.id).workspace,'campaign.md')),false);
 assert.throws(()=>preview(restored,input),/Draft unavailable/);
 h.run('UPDATE settings SET value=? WHERE key=?','{"malformed":true}',KEY);
 assert.throws(()=>preview(h,input),/invalid/);
 assert.equal(h.get('SELECT value FROM settings WHERE key=?',KEY).value,'{"malformed":true}');
});
test('file descriptor substitution before open and mutation during read both fail closed',t=>{
 const h=new Harness(home(t));t.after(()=>h.close());
 const p=h.createProject({name:'Launch'}),file=path.join(p.workspace,'campaign.md'),input={projectId:p.id,file:'campaign.md'};
 fs.writeFileSync(file,'old bytes');
 const open=fs.openSync;
 let substituted=false;
 fs.openSync=function(target,...args){
   if(!substituted&&path.basename(target)==='campaign.md'){
     substituted=true;fs.renameSync(file,file+'.old');fs.writeFileSync(file,'new bytes');
   }
   return open.call(this,target,...args);
 };
 try{assert.throws(()=>preview(h,input),/Draft unavailable/);assert.equal(substituted,true);}finally{fs.openSync=open;}
 const read=fs.readSync;
 let mutated=false;
 fs.readSync=function(...args){
   const n=read.apply(this,args);
   if(!mutated){mutated=true;fs.appendFileSync(file,'changed');}
   return n;
 };
 try{assert.throws(()=>preview(h,input),/Draft unavailable/);assert.equal(mutated,true);}finally{fs.readSync=read;}
 assert.equal(h.get('SELECT value FROM settings WHERE key=?',KEY),undefined);
});
