import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {tempDir} from './tempdir.js';
import {Multiverse} from '../src/core/multiverse.js';
import {LayoutStore} from '../src/core/layout.js';
import {createLayoutProfileSession,layoutProfileScope,FORMAT} from '../src/core/layout-profile-session.js';
const until=async(fn,label)=>{for(let i=0;i<600;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(label);};
const canon=s=>JSON.stringify(s.current()),count=s=>s.db.prepare('SELECT COUNT(*) n FROM history').get().n;
function fixture(t){
 const worlds=new Multiverse(tempDir('apartment-swap-')),otherWorld=worlds.create('Other world'),modules=new Map(),owner={};
 const open=id=>{const layout=new LayoutStore(worlds.get(id).root);modules.set(id,{layout});return layout;};
 const a=open('default'),b=open(otherWorld.id);let enabled=true;
 const session=createLayoutProfileSession({current:()=>enabled?layoutProfileScope(modules,{worldId:worlds.activeId,organizationId:'owner-org',instance:worlds.active,owner,paused:worlds.active.isPaused()}):null});
 const switchTo=id=>{session.clear();worlds.switch(id);};
 t.after(()=>{for(const x of modules.values())x.layout.close();worlds.close();});
 const request=(layout=a)=>({first:'a',second:'b',expected:canon(layout)});
 const prepare=(q=request(),worldId=worlds.activeId)=>{const v=session.swapPreview(worldId,q);return {...q,ticket:v.ticket};};
 return {worlds,otherWorld,modules,a,b,session,open,switchTo,request,prepare,enable:v=>{enabled=v;}};
}
test('reviewed apartment exchange is one atomic existing-layout history change, independent worlds, reopen and undo',t=>{
 const f=fixture(t),{a,b}=f,prior=canon(a),other=canon(b),n=count(a);
 a.wingSet(a.current().seed,[3,3],'plant');
 const request=f.prepare();assert.equal(canon(a),prior);assert.equal(count(a),n);
 const r=f.session.swap('default',request);
 assert.deepEqual(r,{format:FORMAT,worldId:'default',layout:{version:1,seed:'after-hours',rooms:{a:'sofa',b:'lamp',c:'plant',d:'terminal'},canUndo:true}});
 assert.equal(count(a),n+1);assert.equal(canon(b),other);assert.equal(a.wingState(a.current().seed,[3,3]),'plant');
 assert.throws(()=>f.session.swap('default',request));assert.equal(count(a),n+1);
 a.close();const reopened=f.open('default');assert.deepEqual(reopened.current().rooms,r.layout.rooms);
 assert.equal(reopened.undo().canUndo,false);assert.equal(canon(reopened),prior);assert.equal(canon(b),other);assert.equal(count(reopened),n);
});
test('invalid/canonical/stale/same apartment exchanges, wrong pair, replay, revoked/aliased scope and deadlines refuse atomically',t=>{
 const f=fixture(t),{a,b}=f,prior=canon(a),request=f.request();
 const baseline=()=>JSON.stringify(a.retainedProfiles());const start=baseline();
 const invalid=[null,[],{...request,extra:'path'}, {...request,first:'__proto__'},{...request,second:'a'},{...request,expected:' '+prior},{...request,expected:prior.replace('"version":1','"version":1,"version":1')},{...request,expected:'x'.repeat(2049)},{...request,expected:JSON.parse(prior)},new Proxy(request,{ownKeys(){assert.fail('proxy trap');}}),Object.defineProperty({...request},'first',{get(){assert.fail('getter trap');}})];
 for(const x of invalid)assert.throws(()=>f.session.swapPreview('default',x));
 assert.throws(()=>f.session.swap('default',request));assert.equal(baseline(),start);
 let p=f.prepare();assert.throws(()=>f.session.swap('default',{...p,second:'c'}));assert.throws(()=>f.session.swap('default',p));
 p=f.prepare();const newer=f.prepare();assert.throws(()=>f.session.swap('default',p));assert.equal(f.session.swap('default',newer).layout.rooms.a,'sofa');a.undo();assert.equal(baseline(),start);
 p=f.prepare();const secondWriter=new LayoutStore(a.folder);try{secondWriter.set('c','empty');assert.throws(()=>f.session.swap('default',p));assert.equal(a.current().rooms.c,'empty');assert.equal(count(a),1);secondWriter.undo();}finally{secondWriter.close();}
 a.set('b','lamp');assert.throws(()=>f.session.swapPreview('default',f.request()));assert.equal(count(a),1);a.undo();assert.equal(baseline(),start);
 p=f.prepare();f.switchTo(f.otherWorld.id);assert.throws(()=>f.session.swap('default',p));assert.equal(canon(b),prior);f.switchTo('default');assert.throws(()=>f.session.swap('default',p));
 p=f.prepare();f.worlds.active.pause(true);f.session.clear();f.worlds.active.pause(false);f.session.clear();assert.throws(()=>f.session.swap('default',p));
 p=f.prepare();f.enable(false);assert.throws(()=>f.session.swap('default',p));f.enable(true);
 p=f.prepare();const replace=a.replace;a.replace=function(...args){replace.apply(this,args);f.enable(false);};try{assert.throws(()=>f.session.swap('default',p));}finally{a.replace=replace;f.enable(true);}
 assert.equal(baseline(),start);
 p=f.prepare();const alias=new LayoutStore(a.folder);f.modules.set('alias',{layout:alias});try{assert.throws(()=>f.session.swap('default',p));assert.throws(()=>f.session.swapPreview('default',request));}finally{alias.close();f.modules.delete('alias');}
 const original=a.db.prepare('SELECT body FROM layout').get().body;
 a.db.prepare('UPDATE layout SET body=?').run(' '+original);assert.throws(()=>f.session.swapPreview('default',request));assert.equal(a.db.prepare('SELECT body FROM layout').get().body,' '+original);assert.equal(count(a),0);a.db.prepare('UPDATE layout SET body=?').run(original);
 const real=process.hrtime.bigint;let clock=real();process.hrtime.bigint=()=>clock;
 try{
  p=f.prepare();clock+=60_000_000_000n;assert.throws(()=>f.session.swap('default',p));assert.equal(baseline(),start);
  p=f.prepare();clock-=1n;assert.throws(()=>f.session.swap('default',p));assert.equal(baseline(),start);
  p=f.prepare();clock+=59_999_999_999n;a.replace=function(...args){replace.apply(this,args);clock+=1n;};try{assert.throws(()=>f.session.swap('default',p));}finally{a.replace=replace;}assert.equal(baseline(),start);
 }finally{process.hrtime.bigint=real;}
 assert.equal(baseline(),start);
});
test('actual ignored SQLite layout/history writes roll back both parts; bounded history trim remains exact',t=>{
 const f=fixture(t),{a}=f,baseline=()=>JSON.stringify(a.retainedProfiles()),start=baseline();
 for(const sql of ['CREATE TRIGGER swap_ignore BEFORE UPDATE ON layout BEGIN SELECT RAISE(IGNORE); END','CREATE TRIGGER swap_ignore BEFORE INSERT ON history BEGIN SELECT RAISE(IGNORE); END']){
  const p=f.prepare();a.db.exec(sql);
  try{assert.throws(()=>f.session.swap('default',p));assert.equal(baseline(),start);assert.equal(canon(a),p.expected);assert.equal(a.state().canUndo,false);assert.throws(()=>f.session.swap('default',p));}
  finally{a.db.exec('DROP TRIGGER swap_ignore');}
 }
 // A full history must append one exact prior layout and trim only the oldest.
 for(let i=0;i<12;i++)a.seed('Apartment '+i);
 a.set('a','lamp');a.set('b','sofa');const prior=a.retainedProfiles();assert.equal(prior.rows.length,12);
 const p=f.prepare(),result=f.session.swap('default',p),post=a.retainedProfiles();
 assert.equal(result.layout.rooms.a,'sofa');assert.equal(post.rows.length,12);
 assert.deepEqual(post.rows,[{id:prior.rows[0].id+1,layout:prior.current},...prior.rows.slice(0,11)]);
 assert.deepEqual(a.undo().rooms,prior.current.rooms);
});
test('native existing main/preload boundary uses active world and exact frame for preview and apply',async t=>{
 const f=fixture(t),q=f.request(),start=canon(f.a),main=fs.readFileSync(new URL('../src/desktop/main.js',import.meta.url),'utf8'),startAt=main.indexOf("  ipcMain.handle('liminal2d:call', async (event, name, args, scope) => {"),end=main.indexOf('\n  });',startAt),win={webContents:{mainFrame:{}}},event={sender:win.webContents,senderFrame:win.webContents.mainFrame};let handler,bridge;
 vm.runInNewContext(main.slice(startAt,end+6),{api:{layoutSwapPreview:f.session.swapPreview,layoutSwapFurnishings:f.session.swap},win,worlds:f.worlds,ipcMain:{handle:(_ch,fn)=>handler=fn}});
 vm.runInNewContext(fs.readFileSync(new URL('../src/desktop/preload.js',import.meta.url),'utf8'),{require:()=>({contextBridge:{exposeInMainWorld:(_n,v)=>bridge=v},ipcRenderer:{invoke:(_ch,...args)=>handler(event,...args)}})});
 await assert.rejects(bridge.call('layoutSwapPreview','default',q),/active world changed/);await assert.rejects(bridge.scopedCall(f.otherWorld.id,'layoutSwapPreview','default',q));
 const p=await bridge.scopedCall('default','layoutSwapPreview','default',q),input={...q,ticket:p.ticket};
 await assert.rejects(bridge.call('layoutSwapFurnishings','default',input),/active world changed/);
 assert.equal((await handler({sender:win.webContents,senderFrame:{}},'layoutSwapFurnishings',['default',input],'default')).error,'Invalid sender.');
 assert.equal(canon(f.a),start);assert.equal((await bridge.scopedCall('default','layoutSwapFurnishings','default',input)).layout.rooms.a,'sofa');
});
test('mounted desktop and physical Residences use same real housing map; stale/cancel/Stop, pending review and foreign world refuse',async t=>{
 keepGlobals(t,'window','document');const f=fixture(t),{a,b}=f,prior=canon(a);b.set('a','empty');const other=canon(b);
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 let update,hold=false,release,forged=false;const calls=[];
 const call=async(name,...args)=>{
  calls.push([name,...args]);const layout=f.modules.get(f.worlds.activeId).layout;
  if(name==='summary')return {worldId:f.worlds.activeId,worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused:f.worlds.active.isPaused(),layout:layout.state()};
  if(name==='displayGet')return {prefs:{},gpu:{drawing:true}};if(name==='cinematicGet')return {opening:false};
  if(name==='layoutState')return layout.state();
  if(name==='pause'){f.session.clear();return f.worlds.active.pause(args[0]);}
  if(name==='layoutSwapPreview'){const v=f.session.swapPreview(...args);if(hold)return new Promise(resolve=>release=()=>resolve(v));return forged?{...v,worldId:'wrong'}:v;}
  if(name==='layoutSwapFurnishings')return f.session.swap(...args);
  if(name==='layoutUndo'){f.session.clear();return layout.undo();}
  throw Error('Unavailable fixture action: '+name);
 };
 window.mall={call,scopedCall:(id,...args)=>{assert.equal(id,f.worlds.activeId);return call(...args);},onUpdate:fn=>update=fn,onHarness(){}};
 await import('../src/ui/app.mjs?apartment-swap');
 const panel=document.getElementById('panel'),host=()=>panel.querySelector('[aria-label="Personal apartment floorplan"]'),button=(label,where=host())=>where&&[...where.querySelectorAll('button')].find(x=>x.textContent===label),swapCalls=()=>calls.filter(x=>x[0]==='layoutSwapFurnishings').length;
 const launch=async()=>{document.getElementById('desktop-open').click();(await until(()=>panel.querySelector('[data-launch-app="layout"]'),'launcher')).click();return until(host,'apartment floorplan');};
 const review=async view=>{button('Review furniture swap',view).click();return until(()=>button('Apply reviewed furniture swap',view),'review');};
 let view=await launch();assert.match(view.textContent,/Entry alcove A.*Reading lamp.*Lounge alcove B.*Settee/);
 let apply=await review(view);assert.equal(canon(a),prior);view.setAttribute('inert','');apply.click();view.removeAttribute('inert');assert.equal(swapCalls(),0);button('Cancel furniture swap',view).click();apply.click();assert.equal(swapCalls(),0);
 apply=await review(view);view=await launch();assert(!apply.isConnected);apply.click();assert.equal(swapCalls(),0);
 apply=await review(view);const sel=view.querySelector('[aria-label="Second apartment alcove"]');
 for(const o of sel.options)o.removeAttribute('selected');sel.options[2].selected=true;sel.dispatchEvent(new window.Event('change'));apply.click();assert.equal(swapCalls(),0);
 hold=true;release=null;button('Review furniture swap',view).click();await until(()=>release,'pending review');const oldRelease=release;hold=false;const previous=view;view=await launch();oldRelease();await new Promise(r=>setTimeout(r,20));assert(!previous.isConnected);assert.equal(button('Apply reviewed furniture swap',view),undefined);
 forged=true;button('Review furniture swap',view).click();await until(()=>view.textContent.includes('could not be reviewed'),'wrong-world response refusal');forged=false;assert.equal(button('Apply reviewed furniture swap',view),undefined);
 // A separate local writer changes the exact displayed snapshot.
 view=await launch();apply=await review(view);a.set('c','empty');apply.click();await until(()=>view.textContent.includes('could not be changed')||host()!==view,'stale refusal');assert.equal(a.current().rooms.a,'lamp');assert.equal(a.current().rooms.c,'empty');assert.equal(count(a),1);a.undo();
 view=await launch();apply=await review(view);document.getElementById('stop').click();apply.click();await new Promise(r=>setTimeout(r,40));assert.equal(swapCalls(),1);assert.equal(canon(a),prior);
 view=await launch();apply=await review(view);f.switchTo(f.otherWorld.id);await update();apply.click();await new Promise(r=>setTimeout(r,20));assert.equal(swapCalls(),1);assert.equal(canon(b),other);f.switchTo('default');await update();
 // A pending reviewed ticket from another world is not adopted after A→B→A.
 view=await launch();hold=true;release=null;button('Review furniture swap',view).click();await until(()=>release,'held world review');const oldWorldRelease=release;hold=false;f.switchTo(f.otherWorld.id);await update();f.switchTo('default');await update();oldWorldRelease();await new Promise(r=>setTimeout(r,20));assert.equal(swapCalls(),1);assert(!button('Apply reviewed furniture swap',host()));
 const toggle=document.getElementById('map-toggle');if(toggle.textContent==='Local view')toggle.click();
 const residence=[...document.querySelectorAll('#directory button')].find(x=>x.textContent.includes('Residences'));assert(residence);residence.click();
 (await until(()=>[...panel.querySelectorAll('button')].find(x=>x.textContent==='Open this room’s layout editor'),'physical room editor')).click();
 view=await until(host,'physical apartment floorplan');const canvas=document.getElementById('mall-map');
 assert.equal(canvas.querySelector('[data-slot="a"]').getAttribute('data-furnishing'),'lamp');assert.equal(canvas.querySelector('[data-slot="b"]').getAttribute('data-furnishing'),'sofa');
 apply=await review(view);apply.click();await until(()=>a.current().rooms.a==='sofa','actual swap');await until(()=>canvas.querySelector('[data-slot="a"]')?.getAttribute('data-furnishing')==='sofa','actual saved map change');
 assert.equal(canvas.querySelector('[data-slot="b"]').getAttribute('data-furnishing'),'lamp');assert.equal(count(a),1);assert.equal(canon(b),other);assert.equal(swapCalls(),2);
 (await until(()=>button('Undo layout change',panel),'existing undo')).click();await until(()=>canon(a)===prior,'one real undo');await until(()=>canvas.querySelector('[data-slot="a"]')?.getAttribute('data-furnishing')==='lamp','map undo');assert.equal(count(a),0);
});
