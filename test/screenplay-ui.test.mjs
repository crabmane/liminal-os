import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {createHash} from 'node:crypto';
import {parseHTML} from 'linkedom';import {keepGlobals} from './dom.mjs';import {HarnessHub} from '../src/harness/desktop.js';import {OrganizationRegistry} from '../src/core/organizations.js';import {Multiverse} from '../src/core/multiverse.js';import storyboard from '../src/harness/storyboard-export.js';import display from '../src/core/display.js';

test('actual mounted HQ explicit source, exact preview/confirmed output, selection/route/Stop/Resume/world stale approvals',async t=>{
 keepGlobals(t,'window','document');
 const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'liminal-screenplay-ui-'))),registry=new OrganizationRegistry(root),activeId=registry.selectedId,profile=registry.profileFor(activeId),worlds=new Multiverse(profile),first={id:worlds.activeId,root:worlds.active.root},otherRoot=path.join(root,'other-world');fs.mkdirSync(otherRoot);
 let selected=first,paused=true,holdPreview=false,previewDone,holdState=false,stateDone,pauseDone,update,confirmDone,confirms=0,forge=false;
 const hub=new HarnessHub({chat:()=>assert.fail('No inference'),confirmScreenplayExport:()=>new Promise(r=>{confirms++;confirmDone=r;})}),api=hub.actions(()=>({...selected,paused}));
 t.after(()=>{hub.closeAll();worlds.close();fs.rmSync(root,{recursive:true,force:true});});
 const p=api.harnessProjectCreate({name:'A owner episode'}),q=api.harnessProjectCreate({name:'B other episode'}),h=hub.worlds.get(first.id).harness;
 const source=storyboard.preview(h,{projectId:p.id,title:'Original episode',scenes:[{durationMs:1000,shot:'Wide',action:'An empty hotel. “Wait.”',sound:'Rain'}]});
 const other=storyboard.preview(h,{projectId:q.id,title:'Different episode',scenes:[{durationMs:2000,shot:'Close',action:'Other project private',sound:''}]});storyboard.save(h,source);storyboard.save(h,other);
 const file=path.join(p.workspace,'screenplay-draft.txt'),otherFile=path.join(q.workspace,'screenplay-draft.txt'),sourceFile=path.join(p.workspace,'storyboard.json');hub.open('other',otherRoot,{paused:true});
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 const calls=[],count=n=>calls.filter(x=>x===n).length;
 const call=async(name,...args)=>{
  calls.push(name);
  if(name==='summary')return {worldId:selected.id,worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused};
  if(name==='displayGet')return {prefs:display.load(profile),gpu:{drawing:true}};
  if(name==='cinematicGet')return {opening:false};
  if(name==='organizationsList')return {...registry.list(),activeId};
  if(name==='pause')return new Promise((resolve,reject)=>pauseDone=ok=>{if(!ok){reject(Error('Pause failed'));return;}paused=args[0];if(paused)hub.stopAll();else hub.resume(selected.id);resolve({paused});});
  if(name==='harnessState'&&holdState)return new Promise(r=>stateDone=()=>r(api[name](...args)));
  if(name==='harnessScreenplayPreview'){const v=api[name](...args);if(holdPreview)return new Promise(r=>previewDone=()=>r(v));return forge?{...v,text:v.text+'not approved'}:v;}
  if(api[name])return api[name](...args);throw Error('Unavailable fixture action');
 };
 window.mall={call,scopedCall:(world,name,...args)=>world===selected.id?call(name,...args):Promise.reject(Error('Old world scope')),onUpdate(fn){update=fn;},onHarness(){}};
 await import('../src/ui/app.mjs?screenplay-ui');
 const panel=document.getElementById('panel'),btn=(s,r=panel)=>[...r.querySelectorAll('button')].find(b=>b.textContent===s),field=s=>panel.querySelector('[aria-label="'+s+'"]'),section=()=>field('Local screenplay treatment'),preview=()=>field('Exact screenplay treatment preview'),chooser=()=>field('Screenplay source project');
 const wait=async(fn,why)=>{for(let i=0;i<400;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(why||panel.textContent.slice(0,1000));};
 const open=async()=>{(await wait(()=>btn('Open Screenplay Desk'))).click();await wait(chooser,'actual project chooser');};
 const choose=id=>{for(const o of chooser().querySelectorAll('option'))o.removeAttribute('selected');[...chooser().querySelectorAll('option')].find(o=>o.value===id).selected=true;chooser().dispatchEvent(new window.Event('change'));};
 const read=async()=>{choose(p.id);btn('Preview screenplay treatment').click();await wait(preview,'exact source preview');};
 const beginSave=async()=>{confirmDone=null;btn('Create new screenplay treatment…').click();await wait(()=>confirmDone,'held native approval');};
 const originalHQ=await wait(()=>btn('Executive Headquarters'));originalHQ.click();await open();
 assert.ok(btn('Preview screenplay treatment').disabled);assert.equal(count('harnessScreenplayPreview'),0);
 // A stale selected project after native preview allocation cannot render or export.
 choose(p.id);holdPreview=true;previewDone=null;btn('Preview screenplay treatment').click();await wait(()=>previewDone,'held preview '+calls.slice(-8).join(','));choose(q.id);previewDone();holdPreview=false;await new Promise(r=>setTimeout(r,25));assert.equal(preview(),null);assert.ok(btn('Create new screenplay treatment…').disabled);assert.equal(confirms,0);assert.ok(count('harnessScreenplayCancel')>=1);
 forge=true;choose(p.id);btn('Preview screenplay treatment').click();await wait(()=>section().textContent.includes('preview unavailable'));assert.equal(preview(),null);assert.ok(btn('Create new screenplay treatment…').disabled);forge=false;
 await read();const exact=preview().textContent;assert.match(exact,/An empty hotel\. “Wait\.”/);assert.doesNotMatch(exact,/Other project private/);assert.equal(fs.existsSync(file),false);assert.equal(preview().querySelectorAll('a,img,script').length,0);
 // Finder modal clears literal preview, cancels ticket and blocks retained controls.
 const finder=document.getElementById('finder-dialog');finder.showModal=()=>{finder.open=true;};finder.close=()=>{finder.open=false;};
 const oldSave=btn('Create new screenplay treatment…'),oldCount=count('harnessScreenplaySave');document.getElementById('finder-open').click();assert.equal(preview(),null);oldSave.click();assert.equal(count('harnessScreenplaySave'),oldCount);document.getElementById('finder-close').click();await open();await read();
 // Retained real same-route HQ callback invalidates pending native approval.
 await beginSave();const oldOpen=btn('Open Screenplay Desk'),routeSave=btn('Create new screenplay treatment…'),prior=count('harnessScreenplaySave');originalHQ.click();assert.equal(preview(),null);assert.ok(oldOpen.disabled);routeSave.click();oldOpen.click();assert.equal(count('harnessScreenplaySave'),prior);confirmDone(true);await new Promise(r=>setTimeout(r,30));assert.equal(fs.existsSync(file),false);
 const reopen=async()=>{const back=btn('Back to Atrium')||btn('Back to the wing')||btn('Back to colony map');assert.ok(back);back.click();(await wait(()=>btn('Executive Headquarters'))).click();await open();await read();};
 // Hold and fail a pause acknowledgement while a prior export approval is pending.
 await reopen();await beginSave();let stale=btn('Create new screenplay treatment…'),old=count('harnessScreenplaySave');document.getElementById('stop').click();assert.equal(preview(),null);await wait(()=>pauseDone);stale.click();assert.equal(count('harnessScreenplaySave'),old);confirmDone(true);await new Promise(r=>setTimeout(r,25));assert.equal(fs.existsSync(file),false);pauseDone(false);await new Promise(r=>setTimeout(r,30));assert.equal(preview(),null);
 // Successful Resume still requires a fresh view; old pending native approval refused before ack.
 await reopen();await beginSave();pauseDone=null;document.getElementById('stop').click();await wait(()=>pauseDone);confirmDone(true);await new Promise(r=>setTimeout(r,25));assert.equal(fs.existsSync(file),false);pauseDone(true);await new Promise(r=>setTimeout(r,35));assert.equal(paused,false);assert.equal(preview(),null);
 // Fresh reviewed preview and exact accepted output.
 await reopen();await beginSave();confirmDone(true);await wait(()=>section().textContent.includes('Saved verified screenplay-draft.txt'));assert.equal(fs.readFileSync(file,'utf8'),exact);assert.equal(fs.existsSync(otherFile),false);assert.equal(fs.readFileSync(sourceFile,'utf8'),source.text);assert.match(section().textContent,new RegExp(createHash('sha256').update(exact).digest('hex')));
 // Another project remains unwritten when an accepted world change intervenes.
 await open();choose(q.id);btn('Preview screenplay treatment').click();await wait(preview);await beginSave();stale=btn('Create new screenplay treatment…');old=count('harnessScreenplaySave');holdState=true;stateDone=null;selected={id:'other',root:otherRoot};const pending=update();await wait(()=>stateDone);assert.equal(preview(),null);stale.click();assert.equal(count('harnessScreenplaySave'),old);confirmDone(true);await new Promise(r=>setTimeout(r,25));assert.equal(fs.existsSync(otherFile),false);holdState=false;stateDone();await pending;
 assert.equal(fs.readFileSync(file,'utf8'),exact);assert.equal(h.tasks().length,0);assert.equal(h.approvals().length,0);assert.equal(confirms,5);
});
