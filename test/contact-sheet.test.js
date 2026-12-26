'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createHash}=require('node:crypto'),{parseHTML}=require('linkedom');
const {Harness}=require('../src/harness'),{HarnessHub}=require('../src/harness/desktop');
const storyboard=require('../src/harness/storyboard-export'),sheet=require('../src/harness/storyboard-contact-sheet');
const home=t=>{const d=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'contact-sheet-')));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return d;};
const scenes=[{durationMs:1234,shot:'Wide & "glass"',action:"An empty métro 👋",sound:'Rain'},{durationMs:3000,shot:'Close',action:"Lights out & don't look",sound:''}];
const seed=(h,p)=>{const draft=storyboard.preview(h,{projectId:p.id,title:'Night & line',scenes});storyboard.save(h,draft);return draft;};
const sha=x=>createHash('sha256').update(x).digest('hex');
const source=p=>path.join(p.workspace,'storyboard.json'),output=p=>path.join(p.workspace,'storyboard-contact-sheet.html');
test('real source-derived deterministic printable HTML, literal escaped text, no active markup or network, actual exclusive file and restart',t=>{
 const d=home(t),h=new Harness(d),p=h.createProject({name:'Production'}),src=seed(h,p),events=h.events.list({limit:1000});
 const a=sheet.preview(h,{projectId:p.id}),b=sheet.preview(h,{projectId:p.id});
 assert.equal(a.sourceSha256,src.sha256);assert.equal(a.sha256,sha(a.text));assert.equal(a.text,b.text);assert.equal(a.bytes,Buffer.byteLength(a.text));assert.equal(fs.existsSync(output(p)),false);
 const {document}=parseHTML(a.text);assert.equal(document.querySelector('h1').textContent,'Night & line');
 assert.equal(document.querySelectorAll('article').length,2);assert.equal(document.querySelector('article h2').textContent,scenes[0].shot);
 assert.match(document.querySelectorAll('article')[1].textContent,/1234–4234 ms/);assert.ok(document.querySelectorAll('article')[1].textContent.includes(scenes[1].action));
 assert.match(a.text,/&amp;/);assert.match(a.text,/@media print/);assert.match(document.querySelector('meta[http-equiv="Content-Security-Policy"]').getAttribute('content'),/default-src 'none'/);
 assert.equal(document.querySelector('script,img,iframe,form,a,link,[href],[src],[onload]'),null);
 const receipt=sheet.save(h,a);assert.equal(receipt.sha256,a.sha256);assert.equal(receipt.sourceSha256,src.sha256);assert.equal(fs.readFileSync(output(p),'utf8'),a.text);assert.equal(fs.readFileSync(source(p),'utf8'),src.text);
 assert.throws(()=>sheet.save(h,a),/Cannot create/);assert.deepEqual(h.events.list({limit:1000}),events);assert.equal(h.tasks().length,0);assert.equal(h.approvals().length,0);h.close();
 const r=new Harness(d);t.after(()=>r.close());assert.equal(fs.readFileSync(output(r.project(p.id)),'utf8'),a.text);
});
test('reject source malformed noncanonical UTF-8 or JSON, timing changed, duplicate/unknown fields, credential/markup, oversized or linked input and foreign/extra path',t=>{
 const d=home(t),h=new Harness(d);t.after(()=>h.close());const p=h.createProject({name:'Production'}),original=seed(h,p).text,input={projectId:p.id};
 const object=()=>JSON.parse(original),encode=x=>JSON.stringify(x,null,2)+'\n';
 const alter=f=>{const x=object();f(x);return encode(x);};
 for(const invalid of [Buffer.from([0xff]),'\ufeff'+original,original+' ',original.replace('"title":','"title":"x","title":'),alter(x=>x.schema='other'),alter(x=>x.durationMs++),alter(x=>x.scenes[1].startMs++),alter(x=>x.scenes[0].number=2),alter(x=>x.scenes[0].durationMs=0),alter(x=>x.scenes[0].path='../other'),alter(x=>x.scenes[0].shot='<script>'),alter(x=>x.scenes[0].shot='sk-abcdefghijklmnopqrstuvwxyz0123456789'),alter(x=>x.scenes[0].sound='x\u202e'),alter(x=>x.scenes=Array(51).fill(x.scenes[0])),Buffer.alloc(131073,0x61)]){
   fs.writeFileSync(source(p),invalid);assert.throws(()=>sheet.preview(h,input));assert.equal(fs.existsSync(output(p)),false);
 }
 assert.throws(()=>sheet.preview(h,{...input,file:'../outside'}));assert.throws(()=>sheet.preview(h,{projectId:'foreign'}));
 fs.unlinkSync(source(p));const other=path.join(d,'outside');fs.writeFileSync(other,original);fs.linkSync(other,source(p));assert.throws(()=>sheet.preview(h,input));fs.unlinkSync(source(p));
 if(process.platform!=='win32'){fs.symlinkSync(other,source(p));assert.throws(()=>sheet.preview(h,input));fs.unlinkSync(source(p));}
 assert.throws(()=>sheet.preview(h,input));assert.equal(fs.readFileSync(other,'utf8'),original);
});
test('native scoped confirm binds both hashes, cancellation, stale changed/deleted/replaced source including same-byte replacement, wrong world and shared modal refusal',async t=>{
 const d=home(t),one=path.join(d,'one'),two=path.join(d,'two');fs.mkdirSync(one);fs.mkdirSync(two);
 let id='one',root=one,confirm=async()=>false,release,received;
 const hub=new HarnessHub({confirmContactSheetExport:async x=>{received=x;return confirm();},confirmCaptionExport:async()=>true,confirmWebsiteExport:async()=>true,confirmStoryboardExport:async()=>true}),api=hub.actions(()=>({id,root,paused:true}));t.after(()=>hub.closeAll());
 const p=api.harnessProjectCreate({name:'Production'}),h=hub.worlds.get('one').harness,src=seed(h,p),list=api.harnessContactSheetList(),make=()=>api.harnessContactSheetPreview('one',list.scope,{projectId:p.id});
 let draft=make();assert.equal(await api.harnessContactSheetSave('one',list.scope,draft.ticket),null);assert.equal(received.sourceSha256,src.sha256);assert.equal(received.sha256,draft.sha256);assert.equal(fs.existsSync(output(p)),false);await assert.rejects(api.harnessContactSheetSave('one',list.scope,draft.ticket));
 confirm=()=>new Promise(r=>release=r);
 for(const change of [()=>fs.writeFileSync(source(p),src.text+' '),()=>fs.unlinkSync(source(p)),()=>{fs.renameSync(source(p),source(p)+'.old');fs.writeFileSync(source(p),src.text);}]){
   draft=make();const pending=api.harnessContactSheetSave('one',list.scope,draft.ticket);
   assert.throws(()=>make(),/already open/);
   for(const action of ['harnessCaptionSave','harnessWebsiteSave','harnessStoryboardSave'])await assert.rejects(api[action]('one',list.scope,'fake'),/already open/);
   change();release(true);await assert.rejects(pending,/source changed/i);assert.equal(fs.existsSync(output(p)),false);fs.writeFileSync(source(p),src.text);
 }
 draft=make();const pending=api.harnessContactSheetSave('one',list.scope,draft.ticket);id='two';root=two;release(true);await assert.rejects(pending,/world changed/i);
 assert.equal(fs.existsSync(path.join(two,'harness')),false);const q=api.harnessProjectCreate({name:'Foreign'}),other=api.harnessContactSheetList();assert.throws(()=>api.harnessContactSheetPreview('two',other.scope,{projectId:p.id}));assert.equal(fs.existsSync(output(q)),false);
 id='one';root=one;confirm=async()=>true;draft=make();assert.equal((await api.harnessContactSheetSave('one',list.scope,draft.ticket)).sha256,draft.sha256);assert.equal(fs.readFileSync(output(p),'utf8'),draft.text);
});
test('shared writer refuses existing or linked contact destination; unchanged source remains',t=>{
 const d=home(t),h=new Harness(d);t.after(()=>h.close());const p=h.createProject({name:'Production'}),src=seed(h,p),draft=sheet.preview(h,{projectId:p.id});
 const marker=path.join(d,'outside');fs.writeFileSync(marker,'untouched');fs.linkSync(marker,output(p));assert.throws(()=>sheet.save(h,draft));fs.unlinkSync(output(p));
 if(process.platform!=='win32'){fs.symlinkSync(marker,output(p));assert.throws(()=>sheet.save(h,draft));fs.unlinkSync(output(p));}
 fs.mkdirSync(output(p));assert.throws(()=>sheet.save(h,draft));assert.equal(fs.readFileSync(marker,'utf8'),'untouched');assert.equal(fs.readFileSync(source(p),'utf8'),src.text);
});
test('all previous export prompts block contact sheet save; unopened world remains unopened and closed/reopened ticket expires',async t=>{
 const d=home(t);let release,calls=0,confirms=0;
 const hold=()=>new Promise(r=>release=r),hub=new HarnessHub({confirmContactSheetExport:async()=>{confirms++;return true;},confirmCaptionExport:hold,confirmWebsiteExport:hold,confirmStoryboardExport:hold,chat:async()=>{calls++;throw Error('No inference');}});
 t.after(()=>hub.closeAll());const api=hub.actions(()=>({id:'one',root:d,paused:true}));
 assert.match(api.harnessContactSheetList().reason,/No runtime/);assert.throws(()=>api.harnessContactSheetPreview('one','fake',{projectId:'fake'}));await assert.rejects(api.harnessContactSheetSave('one','fake','fake'));assert.equal(hub.worlds.size,0);
 const p=api.harnessProjectCreate({name:'Production'}),h=hub.worlds.get('one').harness;seed(h,p);
 const list=api.harnessContactSheetList(),make=()=>api.harnessContactSheetPreview('one',list.scope,{projectId:p.id});
 const inputs={Caption:{projectId:p.id,cues:[{start:0,end:1000,text:'Cue'}]},Website:{projectId:p.id,businessName:'Local business',headline:'Local draft',description:'Owner content',services:['One service'],cta:'Contact us',theme:'sea-glass'},Storyboard:{projectId:p.id,title:'Other draft',scenes}};
 for(const [kind,input] of Object.entries(inputs)){
   const prior=api['harness'+kind+'List'](),draft=api['harness'+kind+'Preview']('one',prior.scope,input),pending=api['harness'+kind+'Save']('one',prior.scope,draft.ticket);
   await assert.rejects(api.harnessContactSheetSave('one',list.scope,make().ticket),/already open/);release(false);assert.equal(await pending,null);
 }
 const stale=make();hub.close('one');api.harnessState();assert.notEqual(api.harnessContactSheetList().scope,list.scope);await assert.rejects(api.harnessContactSheetSave('one',list.scope,stale.ticket));
 assert.equal(confirms,0);assert.equal(calls,0);assert.equal(fs.existsSync(output(p)),false);
});
test('canonical source can fit its own byte cap yet exceed output cap through escaping; refuse rather than truncate',t=>{
 const h=new Harness(home(t));t.after(()=>h.close());const p=h.createProject({name:'Production'});
 storyboard.save(h,storyboard.preview(h,{projectId:p.id,title:'&'.repeat(120),scenes:Array(50).fill({durationMs:10,shot:'&'.repeat(120),action:'&'.repeat(600),sound:'&'.repeat(240)})}));
 assert.throws(()=>sheet.preview(h,{projectId:p.id}),/contact sheet exceeds 128 KiB/);assert.equal(fs.existsSync(output(p)),false);
});
