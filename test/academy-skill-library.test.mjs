import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createHash,randomUUID} from 'node:crypto';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {tempDir} from './tempdir.js';
import {Ecosystem} from '../src/core/ecosystem.js';
import {Mall} from '../src/core/shift.js';
import {createAcademySkillLibrary,PAGE_FORMAT,REPORT_FORMAT,PAGE} from '../src/core/academy-skill-library.js';
const sha=x=>createHash('sha256').update(x,'utf8').digest('hex');
const wait=async(f,m)=>{for(let i=0;i<500;i++){const r=f();if(r)return r;await new Promise(r=>setTimeout(r,5));}assert.fail(m);};
const procedure1='Read the saved receipt.\nReview the evidence.';
const procedure2='Read the saved receipt.\nAsk for review.\nKeep publication manual.';
function fixture(t){
 const root=tempDir('academy-skills-'),mall=new Mall(root);let eco=new Ecosystem(root,{receiptFor:i=>mall.receipt(i),projectFor:i=>mall.project(i)});const owner={},scope={worldId:'world-A',organizationId:'local-owner',instance:mall,owner};let active=scope;
 t.after(()=>{if(eco.db.isOpen)eco.close();mall.close();});const session=createAcademySkillLibrary({current:()=>active?{...active,eco:active.eco??eco}:null});
 const install=(version,body,id='review-reference',assets=[{path:'review.txt',text:body}])=>{const m={schema:1,id,version,name:'Reference',description:'A local written procedure note.',permissions:['notes:read'],assets};const p=eco.preview(m);return eco.install(m,p.digest,m.permissions);};
 install('1.0.0',procedure1);install('1.1.0',procedure2);install('2.0.0','Review only.\napi_key = "sk-'+'A'.repeat(28)+'"\nVisit https://private-example.invalid/path?token=DO_NOT_ECHO');
 const inspect=(p,more={})=>session.inspect({ticket:p.ticket,packId:'review-reference',version:'1.0.0',asset:'review.txt',compareVersion:null,approved:true,...more});
 return {root,mall,scope,session,install,inspect,get eco(){return eco;},move:v=>{session.clear();active=v;},replace:v=>{active=v;},active:()=>active,reopen:()=>{session.clear();eco.close();eco=new Ecosystem(root,{receiptFor:i=>mall.receipt(i),projectFor:i=>mall.project(i)});}};
}
test('actual installed immutable Exchange versions serve real registry scan and pinned diff without writes or authority, reopen persists source',t=>{
 const f=fixture(t),before=f.eco.db.prepare('SELECT total_changes() n').get().n,beforeMall=f.mall.db.prepare('SELECT total_changes() n').get().n,p=f.session.list(0);
 assert.equal(p.format,PAGE_FORMAT);assert.equal(p.entries.length,3);assert.doesNotMatch(JSON.stringify(p),/Read the saved receipt|DO_NOT_ECHO|private-example/);assert.equal(p.more,false);
 const r=f.inspect(p,{compareVersion:'1.1.0'});assert.equal(r.format,REPORT_FORMAT);assert.deepEqual(r.records.map(v=>v.text),[procedure1,procedure2]);assert.deepEqual(r.records.map(v=>v.procedureSha256),[sha(procedure1),sha(procedure2)]);assert.deepEqual(r.diff,{addedCount:2,removedCount:1,added:['Ask for review.','Keep publication manual.'],removed:['Review the evidence.']});assert.ok(r.records.every(x=>x.status==='no-findings'));
 assert.throws(()=>f.inspect(p),/exact current/);const flagged=f.inspect(f.session.list(0),{compareVersion:'2.0.0'});assert.equal(flagged.records[1].status,'withheld');assert.equal(flagged.records[1].text,null);assert.equal(flagged.records[1].procedureSha256,null);assert.equal(flagged.diff,null);assert.ok(flagged.records[1].findings.some(x=>x.kind==='hardcoded-secret'));assert.ok(flagged.records[1].findings.some(x=>x.pattern==='url-not-allowlisted'));assert.doesNotMatch(JSON.stringify(flagged),/private-example|DO_NOT_ECHO|sk-AAAA|approvedBy|stampedAt/);
 assert.equal(f.eco.db.prepare('SELECT total_changes() n').get().n,before);assert.equal(f.mall.db.prepare('SELECT total_changes() n').get().n,beforeMall);assert.equal(f.eco.summary().studios.length,0);
 f.reopen();assert.deepEqual(f.inspect(f.session.list(0),{compareVersion:'1.1.0'}),r);assert.equal(f.eco.summary().packs.length,3);
});

test('bounded page and exact scope/selection refusal, malformed saved manifests and secret-only/host-only text never escape',t=>{
 const f=fixture(t);for(let i=0;i<13;i++)f.install('1.0.0','A plain local note.','z-reference-'+i);
 let p=f.session.list(0);assert.equal(p.entries.length,PAGE);assert.equal(p.more,true);const next=f.session.list(PAGE);assert.equal(next.entries.length,4);assert.equal(next.more,false);assert.throws(()=>f.inspect(p));
 for(const offset of [-1,1.1,129,null,'0',{},NaN])assert.throws(()=>f.session.list(offset),/exact current/);
 for(const fields of [{approved:false},{asset:'../review.txt'},{version:'2.1.0'},{compareVersion:'1.0.0'},{packId:'other'},{ticket:randomUUID()},{extra:true}]){const page=f.session.list(0);assert.throws(()=>f.inspect(page,fields));}
 const page=f.session.list(0);assert.throws(()=>f.session.inspect(new Proxy({}, {ownKeys(){assert.fail('proxy trap');}})));assert.throws(()=>f.session.inspect(Object.defineProperty({ticket:page.ticket,packId:'review-reference',version:'1.0.0',compareVersion:null,asset:'review.txt',approved:true},'asset',{get(){assert.fail('getter');}})));
 p=f.session.list(0);f.move({...f.scope,worldId:'world-B'});f.move(f.scope);assert.throws(()=>f.inspect(p));
 for(const scope of [{...f.scope,owner:{}},{...f.scope,organizationId:'other'},{...f.scope,instance:{}},{...f.scope,worldId:'foreign'},{...f.scope,eco:{db:{isOpen:true}}}]){p=f.session.list(0);f.replace(scope);assert.throws(()=>f.inspect(p));f.replace(f.scope);}
 const real=process.hrtime.bigint;let now=real();process.hrtime.bigint=()=>now;try{p=f.session.list(0);now+=60000000000n;assert.throws(()=>f.inspect(p));p=f.session.list(0);now-=1n;assert.throws(()=>f.inspect(p));}finally{process.hrtime.bigint=real;}
 f.install('3.0.0','Visit https://private-host.invalid/secret-path');let r=f.inspect(f.session.list(0),{version:'3.0.0'});assert.equal(r.records[0].status,'withheld');assert.doesNotMatch(JSON.stringify(r),/private-host|secret-path/);
 f.install('4.0.0','Reference only.\n<\u202ehidden>');r=f.inspect(f.session.list(0),{version:'4.0.0'});assert.equal(r.records[0].status,'withheld');assert.equal(r.records[0].safetyRefusal,true);assert.doesNotMatch(JSON.stringify(r),/hidden/);
 // Disposable DB corruption exercises projection limits and strict parser before materialization.
 const db=f.eco.db;db.exec('DROP TRIGGER prevent_UPDATE_pack_versions');const get=()=>db.prepare("SELECT manifest,digest FROM pack_versions WHERE pack='review-reference' AND version='1.0.0'").get(),old=get(),update=(m,d=old.digest)=>db.prepare("UPDATE pack_versions SET manifest=?,digest=? WHERE pack='review-reference' AND version='1.0.0'").run(m,d);
 for(const malformed of ['x'.repeat(32769),Buffer.alloc(32769,65),old.manifest.replace('"schema":1','"schema":1,"schema":1'),old.manifest.replace('"schema":1','"schema":1,"\\u0073chema":1'),old.manifest+'\n']){update(malformed);assert.throws(()=>f.session.list(0),/unavailable/);update(old.manifest);}
 db.prepare("UPDATE pack_versions SET manifest=CAST(? AS TEXT) WHERE pack='review-reference' AND version='1.0.0'").run(Buffer.from([0xff]));assert.throws(()=>f.session.list(0),/unavailable/);update(old.manifest);
 p=f.session.list(0);const changed=JSON.parse(old.manifest);changed.assets[0].text='changed stored text';const preview=f.eco.preview(changed);update(JSON.stringify(preview.manifest),preview.digest);assert.throws(()=>f.inspect(p),/unavailable/);update(old.manifest);
 assert.equal(f.inspect(f.session.list(0)).records[0].text,procedure1);
});

test('actual Station Academy user entry, explicit pinned review, stale same-route/held selection, flagged data and native IPC scope',async t=>{
 keepGlobals(t,'window','document');const f=fixture(t);const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 let hold=null,release,summaryHold=false,summaryRelease,forge=null,update;const calls=[];
 const api={'ecosystem.summary':()=>f.eco.summary(),'ecosystem.academySkillPage':f.session.list,'ecosystem.academySkillInspect':f.session.inspect};
 const call=async(name,...args)=>{calls.push(name);if(name==='summary')return {...f.mall.summary(),worldId:f.active().worldId,worldLabel:'Mall'};if(name==='harnessState')return {agents:[],formerAgents:[],projects:[],tasks:[],approvals:[],departments:[],plugins:{}};if(!api[name])throw Error('Unavailable');const r=api[name](...args);if(name==='ecosystem.summary'&&summaryHold)return new Promise(resolve=>summaryRelease=()=>resolve(r));if(name==='ecosystem.academySkillInspect'&&forge)return forge(r);if(name===hold)return new Promise(resolve=>release=()=>resolve(r));return r;};
 window.mall={call,scopedCall:(_w,...args)=>call(...args),onUpdate(fn){update=fn;},onHarness(){}};
 await import('../src/ui/app.mjs?academy-skill-library');const panel=document.getElementById('panel'),section=()=>panel.querySelector('[aria-label="Academy skill reference library"]'),btn=(s,where=panel)=>[...where.querySelectorAll('button')].find(b=>b.textContent===s);
 await wait(()=>document.querySelector('#district-strip [data-district="mall"]'),'Mall');document.querySelector('#district-strip [data-district="mall"]').click();btn('Ecosystem Wing').click();let view=await wait(section,'Skill Library');assert.equal(calls.filter(s=>s.startsWith('ecosystem.academySkill')).length,0);
 const load=()=>btn('Load saved skill references',view),review=()=>btn('Review saved skill reference',view),pick=label=>view.querySelector(`[aria-label="${label}"]`),approval=()=>pick('Approve exact read-only skill reference review');
 const choose=(label,value)=>{const el=pick(label);for(const o of el.querySelectorAll('option'))o.selected=false;const chosen=[...el.querySelectorAll('option')].find(o=>o.value===value);assert.ok(chosen,label+' '+value);chosen.selected=true;el.dispatchEvent(new window.Event('change'));};
 async function page(){load().click();await wait(review,'loaded page');}
 function select(compare=''){choose('Saved skill pack version','review-reference@1.0.0');choose('Saved procedure asset','review.txt');choose('Optional comparison version',compare);}
 function approve(){approval().checked=true;approval().dispatchEvent(new window.Event('change'));}
 await page();select('1.1.0');assert.equal(review().disabled,true);review().click();assert.equal(calls.filter(n=>n==='ecosystem.academySkillInspect').length,0);approve();assert.equal(review().disabled,false);review().click();const body=await wait(()=>pick('Saved procedure text 1.0.0'),'real pinned procedure');assert.equal(body.value,procedure1);assert.equal(pick('Added procedure lines').value,'Ask for review.\nKeep publication manual.');
 await page();select('2.0.0');approve();review().click();await wait(()=>view.textContent.includes('Text withheld'),'flagged');assert.equal(pick('Saved procedure text 2.0.0'),null);assert.equal(pick('Added procedure lines'),null);assert.doesNotMatch(view.textContent,/private-example|DO_NOT_ECHO|sk-AAAA/);
 await page();select();approve();forge=r=>({...r,records:r.records.map(x=>({...x,text:'FORGED'}))});review().click();await wait(()=>view.textContent.includes('review unavailable or changed'),'forged response refused');assert.equal(pick('Saved procedure text 1.0.0'),null);forge=null;
 await page();select();approve();hold='ecosystem.academySkillInspect';release=null;review().click();await wait(()=>release,'held selection');choose('Optional comparison version','1.1.0');choose('Optional comparison version','');approve();release();await new Promise(r=>setTimeout(r,20));assert.equal(pick('Saved procedure text 1.0.0'),null);hold=null;
 // Same-route Finder reopens while the replacement ecosystem.summary is held.
 const d=document.getElementById('finder-dialog'),input=document.getElementById('finder-query');d.showModal=()=>{d.open=true;};d.close=()=>{d.open=false;};const reopen=()=>{document.getElementById('finder-open').click();input.value='>ECO';input.dispatchEvent(new window.Event('input'));input.dispatchEvent(Object.assign(new window.Event('keydown',{bubbles:true,cancelable:true}),{key:'Enter'}));};
 const fresh=async prior=>{summaryHold=false;summaryRelease();view=await wait(()=>{const v=section();return v&&v!==prior&&v;},'new Academy route');await page();select();approve();};
 await page();select();approve();let prior=view,old=review();summaryHold=true;summaryRelease=null;reopen();await wait(()=>summaryRelease,'held replacement Academy');const count=calls.filter(n=>n==='ecosystem.academySkillInspect').length;old.click();assert.equal(calls.filter(n=>n==='ecosystem.academySkillInspect').length,count);assert.equal(prior.isConnected,false);await fresh(prior);
 prior=view;hold='ecosystem.academySkillInspect';release=null;review().click();await wait(()=>release,'held old review');summaryHold=true;summaryRelease=null;reopen();await wait(()=>summaryRelease,'held second Academy');release();await new Promise(r=>setTimeout(r,20));assert.equal(panel.querySelector('[aria-label="Saved procedure text 1.0.0"]'),null);assert.equal(prior.querySelector('[aria-label="Saved procedure text 1.0.0"]'),null);hold=null;await fresh(prior);
 hold='ecosystem.academySkillInspect';release=null;review().click();await wait(()=>release,'held world');f.move({...f.scope,worldId:'world-B'});await update();release();await new Promise(r=>setTimeout(r,20));assert.equal(panel.querySelector('[aria-label="Saved procedure text 1.0.0"]'),null);f.move(f.scope);hold=null;
 const main=fs.readFileSync(new URL('../src/desktop/main.js',import.meta.url),'utf8'),start=main.indexOf("  ipcMain.handle('liminal2d:call', async (event, name, args, scope) => {"),end=main.indexOf('\n  });',start);assert.ok(start>=0&&end>start);
 const win={webContents:{mainFrame:{}}},event={sender:win.webContents,senderFrame:win.webContents.mainFrame},worlds={activeId:f.scope.worldId};let handler,bridge;
 vm.runInNewContext(main.slice(start,end+6),{api,win,worlds,ipcMain:{handle:(_ch,fn)=>{handler=fn;}}});vm.runInNewContext(fs.readFileSync(new URL('../src/desktop/preload.js',import.meta.url),'utf8'),{require:()=>({contextBridge:{exposeInMainWorld:(_n,v)=>{bridge=v;}},ipcRenderer:{invoke:(_ch,...args)=>handler(event,...args)}})});
 await assert.rejects(bridge.call('ecosystem.academySkillPage',0),/active world changed/);const p=await bridge.scopedCall(f.scope.worldId,'ecosystem.academySkillPage',0),args={ticket:p.ticket,packId:'review-reference',version:'1.0.0',asset:'review.txt',compareVersion:null,approved:true};await assert.rejects(bridge.scopedCall('wrong','ecosystem.academySkillInspect',args));assert.equal((await handler({sender:win.webContents,senderFrame:{}},'ecosystem.academySkillInspect',[args],f.scope.worldId)).error,'Invalid sender.');assert.equal((await bridge.scopedCall(f.scope.worldId,'ecosystem.academySkillInspect',args)).records[0].text,procedure1);
});
