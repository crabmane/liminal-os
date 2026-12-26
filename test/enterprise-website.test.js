'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createHash}=require('node:crypto'),{DatabaseSync}=require('node:sqlite');
const {Harness}=require('../src/harness'),{HarnessHub}=require('../src/harness/desktop');
const {preview,save}=require('../src/harness/website-draft');
const {parseHTML}=require('linkedom');
const home=t=>{const d=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'website-draft-')));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return d;};
const sha=x=>createHash('sha256').update(x).digest('hex');
const fields={businessName:'Local & Co. "Name"',headline:'Explore <script>alert(1)</script>',description:'Owner description <img src=x onerror=alert(1)>',services:['First & second','<a href="https://invalid.test">Literal</a>'],cta:'<form action="https://invalid.test">Owner text</form>',theme:'sea-glass'};
test('real deterministic static HTML escapes every owner field, fixed CSP/theme and verified new file bytes',t=>{
 const h=new Harness(home(t));t.after(()=>h.close());
 const p=h.createProject({name:'Website'}),input={projectId:p.id,...fields},file=path.join(p.workspace,'website-draft.html');
 const events=h.events.list({limit:1000}),draft=preview(h,input),again=preview(h,input);
 assert.equal(draft.text,again.text);assert.equal(draft.sha256,sha(draft.text));assert.equal(draft.bytes,Buffer.byteLength(draft.text));assert.equal(fs.existsSync(file),false);
 const {document}=parseHTML(draft.text);
 assert.equal(document.querySelector('title').textContent,fields.businessName);assert.equal(document.querySelector('h1').textContent,fields.headline);
 assert.equal(document.querySelector('main section p').textContent,fields.description);
 assert.deepEqual([...document.querySelectorAll('li')].map(x=>x.textContent),fields.services);
 assert.equal(document.querySelector('.next p').textContent,fields.cta);
 assert.equal(document.querySelector('script,img,a,form,iframe,link,[src],[href],[onerror]'),null);
 assert.match(document.querySelector('meta[http-equiv="Content-Security-Policy"]').getAttribute('content'),/default-src 'none'/);
 assert.match(draft.text,/&lt;script&gt;/);assert.match(draft.text,/&quot;Name&quot;/);
 assert.notEqual(preview(h,{...input,theme:'warm-concrete'}).sha256,draft.sha256);
 const receipt=save(h,draft);assert.deepEqual(receipt,{projectId:p.id,file:'website-draft.html',bytes:draft.bytes,sha256:draft.sha256});
 assert.equal(fs.readFileSync(file,'utf8'),draft.text);assert.throws(()=>save(h,draft),/Cannot create/);assert.equal(fs.readFileSync(file,'utf8'),draft.text);
 assert.deepEqual(h.events.list({limit:1000}),events);assert.equal(h.tasks().length,0);assert.equal(h.approvals().length,0);assert.equal(h.get('SELECT COUNT(*) n FROM settings').n,0);
});
test('rejects invalid fields, unsafe controls, credential patterns, arbitrary themes/paths and bounds',t=>{
 const h=new Harness(home(t));t.after(()=>h.close());
 const p=h.createProject({name:'Website'}),input={projectId:p.id,...fields};
 for(const bad of [{...input,projectId:'foreign'},{...input,path:'../escape.html'},{...input,theme:'constructor'},{...input,theme:'url(https://bad.test)'},{...input,businessName:''},{...input,headline:'x'.repeat(141)},{...input,description:'x'.repeat(501)},{...input,cta:'x'.repeat(161)},{...input,services:[]},{...input,services:Array(6).fill('x')},{...input,services:[' x']},{...input,services:['x'.repeat(121)]},{...input,services:[{text:'x'}]},{...input,description:'x\u2028y'},{...input,description:'x\u2029y'},{...input,description:'x\u202ey'},{...input,cta:'sk-abcdefghijklmnopqrstuvwxyz0123456789'},{...input,headline:'\ud800'},{...input,headline:'line\nline'}])assert.throws(()=>preview(h,bad));
 assert.equal(fs.existsSync(path.join(p.workspace,'website-draft.html')),false);
});
test('native one-shot cancellation and stale root/project/directory confirmation never writes',async t=>{
 const d=home(t),one=path.join(d,'one'),two=path.join(d,'two');fs.mkdirSync(one);fs.mkdirSync(two);
 let id='one',root=one,confirm=async()=>false,seen;
 const hub=new HarnessHub({confirmWebsiteExport:async v=>{seen=v;return confirm();}}),api=hub.actions(()=>({id,root,paused:true}));t.after(()=>hub.closeAll());
 const p=api.harnessProjectCreate({name:'Website'}),list=api.harnessWebsiteList(),input={projectId:p.id,...fields};
 const file=path.join(p.workspace,'website-draft.html'),make=()=>api.harnessWebsitePreview('one',list.scope,input);
 const first=make();assert.equal(await api.harnessWebsiteSave('one',list.scope,first.ticket),null);assert.equal(fs.existsSync(file),false);
 assert.deepEqual(seen,{projectName:p.name,file:'website-draft.html',bytes:first.bytes,sha256:first.sha256});
 await assert.rejects(api.harnessWebsiteSave('one',list.scope,first.ticket));
 let release;confirm=()=>new Promise(r=>release=r);
 let draft=make(),pending=api.harnessWebsiteSave('one',list.scope,draft.ticket);
 assert.throws(()=>api.harnessWebsitePreview('one',list.scope,input),/already open/);
 id='two';root=two;release(true);await assert.rejects(pending,/changed/);assert.equal(fs.existsSync(file),false);assert.equal(fs.existsSync(path.join(two,'harness')),false);
 id='one';root=one;
 draft=make();pending=api.harnessWebsiteSave('one',list.scope,draft.ticket);
 const h=hub.worlds.get('one').harness;h.run('UPDATE projects SET name=? WHERE id=?','Renamed',p.id);
 release(true);await assert.rejects(pending,/project changed/i);assert.equal(fs.existsSync(file),false);
 draft=make();pending=api.harnessWebsiteSave('one',list.scope,draft.ticket);
 fs.renameSync(p.workspace,p.workspace+'-old');fs.mkdirSync(p.workspace);
 release(true);await assert.rejects(pending,/project changed/i);assert.equal(fs.existsSync(file),false);
 draft=make();confirm=async()=>true;
 const r=await api.harnessWebsiteSave('one',list.scope,draft.ticket);assert.equal(r.sha256,draft.sha256);assert.equal(fs.readFileSync(file,'utf8'),draft.text);
 await assert.rejects(api.harnessWebsiteSave('one',list.scope,draft.ticket));
});
test('unopened queued runtime remains unopened and wrong root rejected',async t=>{
 const d=home(t),one=path.join(d,'one'),two=path.join(d,'two'),h=new Harness(path.join(one,'harness'));
 const p=h.createProject({name:'Pending'}),a=h.createAgent({name:'Fixture',provider:{kind:'scripted',script:[{say:'must not run'}]}});
 const task=h.createTask({projectId:p.id,agentId:a.id,title:'Pending',goal:'No dispatch'});h.close();fs.mkdirSync(two);
 let root=one,paused=false,confirms=0,calls=0;
 const hub=new HarnessHub({chat:async()=>{calls++;throw Error('No inference');},confirmWebsiteExport:async()=>{confirms++;return true;}}),api=hub.actions(()=>({id:'world',root,paused}));t.after(()=>hub.closeAll());
 assert.match(api.harnessWebsiteList().reason,/No runtime/);assert.throws(()=>api.harnessWebsitePreview('world','fake',{projectId:p.id,...fields}));
 await assert.rejects(api.harnessWebsiteSave('world','fake','fake'));await new Promise(r=>setTimeout(r,30));
 assert.equal(hub.worlds.size,0);assert.equal(calls,0);assert.equal(confirms,0);
 const db=new DatabaseSync(path.join(one,'harness','harness.db'),{readOnly:true});assert.equal(db.prepare('SELECT status FROM tasks WHERE id=?').get(task.id).status,'queued');db.close();
 root=two;paused=true;assert.match(api.harnessWebsiteList().reason,/No runtime/);
 const q=api.harnessProjectCreate({name:'Second'}),list=api.harnessWebsiteList(),draft=api.harnessWebsitePreview('world',list.scope,{projectId:q.id,...fields});
 root=one;await assert.rejects(api.harnessWebsiteSave('world',list.scope,draft.ticket));assert.equal(confirms,0);assert.equal(fs.existsSync(path.join(q.workspace,'website-draft.html')),false);
});
test('exclusive shared writer refuses all links/existing destinations and incomplete write',t=>{
 const d=home(t),h=new Harness(path.join(d,'harness'));t.after(()=>h.close());
 const p=h.createProject({name:'Website'}),file=path.join(p.workspace,'website-draft.html');let draft=preview(h,{projectId:p.id,...fields});
 const marker=path.join(d,'outside');fs.writeFileSync(marker,'untouched');
 fs.linkSync(marker,file);assert.throws(()=>save(h,draft));assert.equal(fs.readFileSync(marker,'utf8'),'untouched');fs.unlinkSync(file);
 if(process.platform!=='win32'){
   fs.symlinkSync(marker,file);assert.throws(()=>save(h,draft));assert.equal(fs.readFileSync(marker,'utf8'),'untouched');fs.unlinkSync(file);
   fs.symlinkSync(path.join(d,'missing'),file);assert.throws(()=>save(h,draft));assert.equal(fs.existsSync(path.join(d,'missing')),false);fs.unlinkSync(file);
   const shadow=path.join(d,'shadow');fs.mkdirSync(shadow);fs.rmdirSync(p.workspace);fs.symlinkSync(shadow,p.workspace);
   assert.throws(()=>save(h,draft));assert.equal(fs.existsSync(path.join(shadow,'website-draft.html')),false);fs.unlinkSync(p.workspace);fs.mkdirSync(p.workspace);
 }
 draft=preview(h,{projectId:p.id,...fields});fs.mkdirSync(file);assert.throws(()=>save(h,draft));fs.rmdirSync(file);
 const write=fs.writeSync;let tried=false;fs.writeSync=function(...args){if(!tried){tried=true;return 0;}return write.apply(this,args);};
 try{assert.throws(()=>save(h,draft),/could not be verified/);}finally{fs.writeSync=write;}
 assert.equal(tried,true);assert.equal(fs.existsSync(file),true);assert.equal(fs.statSync(file).size,0);
});
