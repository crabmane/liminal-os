import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {parseHTML} from 'linkedom';import {keepGlobals} from './dom.mjs';
import {HarnessHub} from '../src/harness/desktop.js';import {OrganizationRegistry} from '../src/core/organizations.js';import {Multiverse} from '../src/core/multiverse.js';
import storyboard from '../src/harness/storyboard-export.js';import display from '../src/core/display.js';

test('actual mounted HQ comparison, same-route old editor, held Stop/Resume and world transition fail closed',async t=>{
 keepGlobals(t,'window','document');const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'liminal-creative-ui-'))),registry=new OrganizationRegistry(root);
 const activeId=registry.selectedId,profile=registry.profileFor(activeId),worlds=new Multiverse(profile),first={id:worlds.activeId,root:worlds.active.root},otherRoot=path.join(root,'other-world');fs.mkdirSync(otherRoot);
 let selected=first,paused=true,confirmed=0,hold=false,release,holdState=false,stateDone,pauseDone,update,forged=false;
 const hub=new HarnessHub({chat:()=>assert.fail('No inference'),confirmStoryboardExport:async()=>{confirmed++;return true;}}),api=hub.actions(()=>({...selected,paused}));
 t.after(()=>{hub.closeAll();worlds.close();fs.rmSync(root,{recursive:true,force:true});});
 const p=api.harnessProjectCreate({name:'Creative project'}),h=hub.worlds.get(first.id).harness,source=storyboard.preview(h,{projectId:p.id,title:'Old',scenes:[{durationMs:1000,shot:'Wide',action:'PRIVATE_SAVED_ACTION',sound:'Rain'}]});storyboard.save(h,source);
 const file=path.join(p.workspace,'storyboard.json'),events=h.events.list({limit:1000}),changes=h.get('SELECT total_changes() n').n;
 hub.open('other',otherRoot,{paused:true});
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 const calls=[],action='harnessStoryboardCompare';
 const call=async(name,...args)=>{
  calls.push(name);
  if(name==='summary')return {worldId:selected.id,worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused};
  if(name==='displayGet')return {prefs:display.load(profile),gpu:{drawing:true}};
  if(name==='cinematicGet')return {opening:false};
  if(name==='organizationsList')return {...registry.list(),activeId};
  if(name==='pause')return new Promise((resolve,reject)=>pauseDone=ok=>{if(!ok){reject(Error('Pause failed'));return;}paused=args[0];if(paused)hub.stopAll();else hub.resume(selected.id);resolve({paused});});
  if(name==='harnessState'&&holdState)return new Promise(r=>stateDone=()=>r(api[name](...args)));
  if(name===action){const before=h.get('SELECT total_changes() n').n,log=h.events.list({limit:1000});const v=api[name](...args);assert.equal(h.get('SELECT total_changes() n').n,before);assert.deepEqual(h.events.list({limit:1000}),log);if(hold)return new Promise(r=>release=()=>r(v));return forged?{...v,raw:'private'}:v;}
  if(api[name])return api[name](...args);throw Error('Unavailable fixture action');
 };
 window.mall={call,scopedCall:(world,name,...args)=>{assert.equal(world,selected.id);return call(name,...args);},onUpdate(fn){update=fn;},onHarness(){}};
 await import('../src/ui/app.mjs?storyboard-comparison-ui');
 const panel=document.getElementById('panel'),btn=(s,r=panel)=>[...r.querySelectorAll('button')].find(b=>b.textContent===s),field=s=>panel.querySelector('[aria-label="'+s+'"]'),section=()=>field('Saved storyboard draft comparison'),report=()=>section()?.querySelector('[aria-label="Scene positions compared"]')??null,count=()=>calls.filter(n=>n===action).length;
 const wait=async(fn,why)=>{for(let i=0;i<400;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(why||panel.textContent.slice(0,500));};
 const write=(label,value)=>{const f=field(label);f.value=value;f.dispatchEvent(new window.Event('input'));};
 const editor=async()=>{(await wait(()=>btn('Open Storyboard Studio'))).click();await wait(section);write('Episode title','New');write('Scene 1 duration ms','1500');write('Scene 1 shot','Medium');write('Scene 1 action','New line');write('Scene 1 sound note','Rain');};
 const originalHQ=await wait(()=>btn('Executive Headquarters'));originalHQ.click();await editor();
 const compare=()=>btn('Compare with saved storyboard',section());
 compare().click();await wait(report);assert.match(report().textContent,/changed duration, shot label, action \/ dialogue/);assert.match(section().textContent,/saved 1000 ms · draft 1500 ms/);assert.doesNotMatch(section().textContent,/PRIVATE_SAVED_ACTION/);assert.equal(fs.readFileSync(file,'utf8'),source.text);
 forged=true;compare().click();await wait(()=>section().textContent.includes('comparison unavailable'));assert.equal(report(),null);forged=false;
 compare().click();await wait(report);write('Scene 1 sound note','New sound');assert.equal(report(),null);
 // Finder modal clears the prior result, cannot call through, fresh compare works after dismissal.
 const finder=document.getElementById('finder-dialog');finder.showModal=()=>{finder.open=true;};finder.close=()=>{finder.open=false;};
 compare().click();await wait(report);document.getElementById('finder-open').click();assert.equal(report(),null);const modalCount=count();compare().click();assert.equal(count(),modalCount);document.getElementById('finder-close').click();compare().click();await wait(report);
 // Same-route explicit callback retained from the real Atrium opens HQ again.
 // A held comparison and still-mounted old button never run a new call.
 hold=true;release=null;compare().click();await wait(()=>release);const old=section(),oldBtn=compare(),oldCount=count(),draftInput=field('Scene 1 action');
 originalHQ.click();assert.ok(old.isConnected,'same-route kept ordinary editor');assert.ok(oldBtn.disabled);assert.equal(report(),null);assert.equal(draftInput.value,'New line');
 draftInput.dispatchEvent(new window.Event('input'));oldBtn.click();assert.equal(count(),oldCount);release();hold=false;await new Promise(r=>setTimeout(r,20));assert.equal(report(),null);assert.ok(oldBtn.disabled);
 await editor();const staleRemount=compare();assert.ok(staleRemount.disabled);staleRemount.click();assert.equal(count(),oldCount);
 const reopen=async()=>{const back=btn('Back to Atrium')||btn('Back to the wing')||btn('Back to colony map');assert.ok(back);back.click();(await wait(()=>btn('Executive Headquarters'))).click();await editor();};
 await reopen();compare().click();await wait(report);assert.equal(h.get('SELECT total_changes() n').n,changes);assert.deepEqual(h.events.list({limit:1000}),events);
 const stop=document.getElementById('stop');
 for(const ok of [false,true,false,true]){
  const old=section(),oldButton=compare(),before=count(),raw=field('Scene 1 action');pauseDone=null;stop.click();assert.ok(oldButton.disabled);assert.equal(report(),null);assert.ok(raw.isConnected);assert.equal(raw.value,'New line');
  await wait(()=>pauseDone);raw.dispatchEvent(new window.Event('input'));oldButton.click();assert.equal(count(),before);pauseDone(ok);await new Promise(r=>setTimeout(r,40));assert.equal(report(),null);assert.ok(oldButton.disabled);
  await reopen();compare().click();await wait(report);
 }
 // Accepted world change before held next-state refresh.
 const worldOld=section(),oldButton=compare(),before=count();holdState=true;stateDone=null;selected={id:'other',root:otherRoot};const updating=update();
 await wait(()=>stateDone,'held subsequent world read');assert.ok(oldButton.disabled);assert.equal(report(),null);oldButton.click();assert.equal(count(),before);holdState=false;stateDone();await updating;assert.equal(report(),null);
 assert.equal(confirmed,0);assert.equal(fs.readFileSync(file,'utf8'),source.text);assert.equal(h.tasks().length,0);assert.equal(h.approvals().length,0);
});
