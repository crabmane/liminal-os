import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {execFileSync} from 'node:child_process';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {tempDir} from './tempdir.js';
import display from '../src/core/display.js';
import native from '../src/desktop/display-power-profile.js';
import {OrganizationRegistry} from '../src/core/organizations.js';
import {Multiverse} from '../src/core/multiverse.js';
import {applyDisplay,currentDisplay} from '../src/ui/comfort.mjs';
import {still} from '../src/ui/map.mjs';
import {idleCourt} from '../src/ui/idle-court.mjs';
const {createPowerProfileReview,TTL}=native;
const fields=['motion','effects','idleMinutes'],tuple=p=>Object.fromEntries(fields.map(k=>[k,p[k]]));
const preset={motion:'reduce',effects:'low',idleMinutes:0};
const original={motion:'full',effects:'balanced',idleMinutes:10};
const wait=async(fn,label)=>{for(let i=0;i<800;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(label);};
function fixture(t,{root=fs.realpathSync(tempDir('power-profile-')),initial,legacy=false}={}){
 if(initial!==undefined){
  if(legacy){const p=display.normalize(initial);delete p.powerProfile;fs.writeFileSync(path.join(root,display.FILE),JSON.stringify(p,null,2)+'\n');}
  else display.save(root,initial);
 }
 let shown=display.load(root),scope='organization/current-world',now=0n,writes=0;
 const view=()=>({prefs:shown,appearance:display.appearanceText(shown),gpu:{drawing:true,byEnv:false,restart:shown.gpu==='off'}});
 const make=()=>createPowerProfileReview({root,prefs:()=>shown,scope:()=>scope,now:()=>now,commit:next=>{shown=display.save(root,next);writes++;return view();}});
 let controller=make();
 const ordinary=change=>{controller.clear();shown=display.save(root,display.merge(shown,change));writes++;return view();};
 const reload=()=>{shown=display.load(root);controller=make();};
 return {root,file:path.join(root,display.FILE),view,ordinary,reload,controller:()=>controller,scope:v=>scope=v,clock:v=>now=v,writes:()=>writes};
}
test('actual first launch with no saved file, preview writes nothing, apply/restore exact original tuple and leaves unrelated controls unchanged',t=>{
 const f=fixture(t);assert.equal(fs.existsSync(f.file),false);const before=f.view().prefs,c=f.controller(),p=c.review('apply');
 assert.deepEqual(p.current,tuple(before));assert.deepEqual(p.target,preset);assert.equal(fs.existsSync(f.file),false);assert.equal(f.writes(),0);
 const applied=c.apply(p.ticket).prefs;assert.deepEqual(tuple(applied),preset);assert.deepEqual(applied.powerProfile,{version:1,previous:tuple(before)});assert.deepEqual(display.load(f.root),applied);
 assert.deepEqual({...applied,...tuple(before),powerProfile:null},before);assert.throws(()=>c.apply(p.ticket),/unavailable/);assert.throws(()=>c.review('apply'),/already active/);
 const r=c.review('restore');assert.deepEqual(r.current,preset);assert.deepEqual(r.target,tuple(before));assert.deepEqual(c.apply(r.ticket).prefs,before);assert.equal(f.writes(),2);
});
test('actual main startup initializes review only after real missing legacy profile is created by Multiverse',t=>{
 const base=path.join(fs.realpathSync(tempDir('power-first-launch-')),'fresh-profile'),organizations=new OrganizationRegistry(base),ACTIVE_ORGANIZATION=organizations.selectedId,PROFILE=organizations.profileFor(ACTIVE_ORGANIZATION);assert.equal(fs.existsSync(PROFILE),false);
 const source=fs.readFileSync(new URL('../src/desktop/main.js',import.meta.url),'utf8'),start=source.indexOf('  worlds = new Multiverse(PROFILE);'),end=source.indexOf('  if(firstOrgLaunch)',start);assert.ok(start>=0&&end>start&&source.indexOf('  powerProfileReview=createPowerProfileReview',start)<end);assert.ok(end<source.indexOf("ipcMain.handle('liminal2d:call'"));
 const context={lowPower:false,PROFILE,ACTIVE_ORGANIZATION,organizations,Multiverse,createPowerProfileReview,shown:display.load(PROFILE),worlds:null,win:{webContents:{id:1},isDestroyed:()=>false},organizationPickerOpen:false,dispatchEpoch:0,display,powerProfileReview:null,applyScale:()=>{},displayView:()=>({prefs:context.shown}),mall:()=>context.worlds.active};
 vm.runInNewContext(source.slice(start,end),context);t.after(()=>context.worlds?.close());assert.equal(fs.existsSync(PROFILE),true);assert.equal(fs.existsSync(path.join(PROFILE,display.FILE)),false);
 const plan=context.powerProfileReview.review('apply');assert.deepEqual(tuple(context.powerProfileReview.apply(plan.ticket).prefs),preset);assert.deepEqual(tuple(display.load(PROFILE)),preset);
});
test('legacy canonical profile, persisted original survives manual and ordinary appearance edits, exact restore after restart and explicit keep-current',t=>{
 const f=fixture(t,{legacy:true,initial:{...original,aesthetic:'rain-archive',districtAesthetics:{mall:'classic'},scale:125,gpu:'off',finderShortcut:'shifted',desktopPins:['hr'],sound:{on:true,volume:25,approval:false}}});
 const before=fs.readFileSync(f.file),old=f.view().prefs,c=f.controller(),p=c.review('apply');assert.deepEqual(fs.readFileSync(f.file),before);
 c.apply(p.ticket);assert.deepEqual(f.view().prefs.powerProfile.previous,original);
 f.ordinary({motion:'system',effects:'full',idleMinutes:30,lighting:'night',scale:150,sound:{done:false},powerProfile:null});
 f.ordinary({aesthetic:'frutiger-aero',powerProfile:{version:1,previous:preset}});
 const changed=f.view().prefs;assert.deepEqual(changed.powerProfile.previous,original);assert.deepEqual(tuple(changed),{motion:'system',effects:'full',idleMinutes:30});
 const stale=c.review('restore');f.reload();assert.throws(()=>f.controller().apply(stale.ticket),/unavailable/);const restore=f.controller().review('restore');
 assert.deepEqual(restore.current,tuple(changed));assert.deepEqual(restore.target,original);
 const restored=f.controller().apply(restore.ticket).prefs;assert.deepEqual(restored,{...changed,...original,powerProfile:null});assert.equal(restored.aesthetic,'frutiger-aero');assert.equal(restored.scale,150);assert.equal(restored.gpu,old.gpu);assert.deepEqual(restored.desktopPins,old.desktopPins);assert.deepEqual(restored.districtAesthetics,old.districtAesthetics);
 const second=f.controller().review('apply');f.controller().apply(second.ticket);f.ordinary({idleMinutes:3});const keep=f.controller().review('keep'),prior=f.view().prefs;
 assert.deepEqual(keep.target,tuple(prior));assert.deepEqual(f.controller().apply(keep.ticket).prefs,{...prior,powerProfile:null});
});
test('malformed snapshot and exact disk/identity/clock/ticket/scope changes refuse without guessing or overwriting',t=>{
 const f=fixture(t,{initial:original}),c=f.controller();const saved=fs.readFileSync(f.file);let p=c.review('apply');
 f.clock(TTL);assert.throws(()=>c.apply(p.ticket),/unavailable/);assert.deepEqual(fs.readFileSync(f.file),saved);
 f.clock(TTL+1n);p=c.review('apply');f.clock(TTL);assert.throws(()=>c.apply(p.ticket),/unavailable/);
 f.clock(TTL+2n);p=c.review('apply');f.scope('other-world');assert.throws(()=>c.apply(p.ticket),/unavailable/);f.scope('organization/current-world');assert.throws(()=>c.apply(p.ticket),/unavailable/);
 p=c.review('apply');assert.equal(c.cancel('bad'),false);assert.equal(c.cancel(p.ticket),true);assert.throws(()=>c.apply(p.ticket),/unavailable/);
 p=c.review('apply');const external=JSON.stringify({...JSON.parse(saved.toString('utf8')),externalUnknown:'PRIVATE_EXTERNAL'},null,2)+'\n';fs.writeFileSync(f.file,external);assert.throws(()=>c.apply(p.ticket),/unavailable/);assert.equal(fs.readFileSync(f.file,'utf8'),external);
 fs.writeFileSync(f.file,saved);p=c.review('apply');f.ordinary({lighting:'night'});assert.throws(()=>c.apply(p.ticket),/unavailable/);
 const malformed=JSON.stringify({...f.view().prefs,powerProfile:{version:1,previous:{motion:'system',effects:'low',idleMinutes:99}}},null,2)+'\n';fs.writeFileSync(f.file,malformed);f.reload();
 assert.equal(f.view().prefs.powerProfile,'unavailable');assert.throws(()=>f.controller().review('apply'),/unavailable/);assert.throws(()=>f.controller().review('restore'),/unavailable/);assert.deepEqual(fs.readFileSync(f.file,'utf8'),malformed);
 f.ordinary({lighting:'day',powerProfile:null});assert.equal(f.view().prefs.powerProfile,'unavailable');
 fs.writeFileSync(f.file,'{"motion":"full","motion":"reduce"}');f.reload();assert.throws(()=>f.controller().review('apply'),/unavailable/);assert.equal(fs.readFileSync(f.file,'utf8'),'{"motion":"full","motion":"reduce"}');
 fs.writeFileSync(f.file,'x'.repeat(native.MAX_BYTES+1));f.reload();assert.throws(()=>f.controller().review('apply'),/unavailable/);
});
test('actual profile parent alias is resolved, final directory aliases and replacement refused; predictable old temp links cannot affect synthetic targets',t=>{
 const parent=fs.realpathSync(tempDir('power-profile-parent-')),real=path.join(parent,'real'),alias=path.join(parent,'alias');fs.mkdirSync(real);const child=path.join(real,'profile');fs.mkdirSync(child);
 let aliases=true;try{fs.symlinkSync(real,alias,'junction');}catch(e){if(!['EPERM','EACCES','ENOTSUP','EINVAL'].includes(e.code))throw e;aliases=false;t.diagnostic('Directory symlink fixture not permitted on this host.');}
 const root=aliases?path.join(alias,'profile'):child,f=fixture(t,{root,initial:original}),c=f.controller();const p=c.review('apply');c.cancel(p.ticket);
 if(aliases){const finalAlias=path.join(parent,'profile-alias');fs.symlinkSync(child,finalAlias,'junction');assert.throws(()=>display.save(finalAlias,original),/unavailable/);const forbidden=fixture(t,{root:finalAlias});assert.throws(()=>forbidden.controller().review('apply'),/unavailable/);}
 const victim=path.join(child,'synthetic-victim'),oldTemp=path.join(child,display.FILE)+'.'+process.pid+'.tmp';fs.writeFileSync(victim,'UNCHANGED');
 if(aliases){fs.symlinkSync(victim,oldTemp);display.save(root,{...original,lighting:'night'});assert.equal(fs.readFileSync(victim,'utf8'),'UNCHANGED');assert.equal(fs.lstatSync(oldTemp).isSymbolicLink(),true);fs.unlinkSync(oldTemp);}
 try{fs.linkSync(victim,oldTemp);display.save(root,original);assert.equal(fs.readFileSync(victim,'utf8'),'UNCHANGED');assert.equal(fs.statSync(oldTemp).nlink,2);fs.unlinkSync(oldTemp);}catch(e){if(!['EPERM','EACCES','ENOTSUP'].includes(e.code))throw e;}
 const target=path.join(child,display.FILE);if(aliases){fs.unlinkSync(target);fs.symlinkSync(victim,target);assert.throws(()=>display.save(root,preset),/unavailable/);assert.equal(fs.readFileSync(victim,'utf8'),'UNCHANGED');fs.unlinkSync(target);display.save(root,original);}
 f.reload();const pending=f.controller().review('apply'),copy=fs.readFileSync(target);fs.renameSync(child,path.join(real,'old-profile'));fs.mkdirSync(child);fs.writeFileSync(target,copy);assert.throws(()=>f.controller().apply(pending.ticket),/unavailable/);assert.deepEqual(fs.readFileSync(target),copy);
});
test('exclusive temp collision, owned-only cleanup after fsync failure or substituted name, target drift leaves unrelated files alone',t=>{
 const dir=fs.realpathSync(tempDir('power-writer-'));display.save(dir,original);const file=path.join(dir,display.FILE),before=fs.readFileSync(file);
 const open=fs.openSync;let collided;
 fs.openSync=function(name,flags,...args){if(flags==='wx'&&String(name).startsWith(file+'.')){collided=name;fs.writeFileSync(name,'UNRELATED_COLLISION');}return open.call(this,name,flags,...args);};
 try{assert.throws(()=>display.save(dir,preset));assert.equal(fs.readFileSync(collided,'utf8'),'UNRELATED_COLLISION');assert.deepEqual(fs.readFileSync(file),before);}finally{fs.openSync=open;if(collided)fs.unlinkSync(collided);}
 const sync=fs.fsyncSync;fs.fsyncSync=function(){throw Error('synthetic fsync failure');};try{assert.throws(()=>display.save(dir,preset));assert.deepEqual(fs.readdirSync(dir),[display.FILE]);assert.deepEqual(fs.readFileSync(file),before);}finally{fs.fsyncSync=sync;}
 const changed='SYNTHETIC TARGET REPLACEMENT';fs.fsyncSync=function(fd){sync.call(this,fd);fs.writeFileSync(file,changed);};try{assert.throws(()=>display.save(dir,preset),/unavailable/);assert.equal(fs.readFileSync(file,'utf8'),changed);assert.deepEqual(fs.readdirSync(dir),[display.FILE]);}finally{fs.fsyncSync=sync;fs.writeFileSync(file,before);}
 if(process.platform!=='win32'){
  const write=fs.writeFileSync;let replaced,owned=path.join(dir,'moved-private-temp');
  fs.writeFileSync=function(fd,...args){const result=write.call(this,fd,...args);if(typeof fd==='number'){
    replaced=path.join(dir,fs.readdirSync(dir).find(n=>n.startsWith(display.FILE+'.')&&n.endsWith('.tmp')));fs.renameSync(replaced,owned);write.call(this,replaced,'UNRELATED_REPLACEMENT');
  }return result;};
  try{assert.throws(()=>display.save(dir,preset),/unavailable/);assert.equal(fs.readFileSync(replaced,'utf8'),'UNRELATED_REPLACEMENT');assert.deepEqual(fs.readFileSync(file),before);assert.ok(fs.existsSync(owned));}finally{fs.writeFileSync=write;}
 }
});
test('post-close write timestamp changes permitted only with exact owned bytes and pinned identity',t=>{
 const dir=fs.realpathSync(tempDir('power-writer-close-')),file=path.join(dir,display.FILE);display.save(dir,original);
 const close=fs.closeSync;let target=null,writer=null,corrupt=false,closed=0;
 const open=fs.openSync;fs.openSync=function(name,flags,...args){const fd=open.call(this,name,flags,...args);if(flags==='wx'){target=name;writer=fd;}return fd;};
 fs.closeSync=function(fd){const result=close.call(this,fd);if(fd===writer){writer=null;closed++;if(corrupt){const bytes=fs.readFileSync(target);bytes[10]^=1;fs.writeFileSync(target,bytes);}else fs.utimesSync(target,1000000000,1000000000);}return result;};
 try{assert.deepEqual(tuple(display.save(dir,preset)),preset);assert.equal(closed,1);assert.deepEqual(tuple(display.load(dir)),preset);const before=fs.readFileSync(file);corrupt=true;assert.throws(()=>display.save(dir,original),/unavailable/);assert.equal(closed,2);assert.deepEqual(fs.readFileSync(file),before);assert.deepEqual(fs.readdirSync(dir),[display.FILE]);}finally{fs.openSync=open;fs.closeSync=close;}
});
test('bounded read refuses actual FIFO substitution without opening a blocking reader',t=>{
 if(process.platform==='win32'||!fs.constants.O_NONBLOCK){t.diagnostic('FIFO substitution is a Unix fixture; not available on this host.');return;}
 const f=fixture(t,{initial:original}),originalBytes=fs.readFileSync(f.file),hidden=f.file+'.preserved',open=fs.openSync;
 let substituted=false,fixturePath=null,prior=null;
 const hasFifo=()=>{const dest=path.join(f.root,'fifo-probe');try{execFileSync('mkfifo',[dest]);fs.unlinkSync(dest);return true;}catch(e){if(e.code==='ENOENT'||e.code==='EACCES'){t.diagnostic('mkfifo unavailable on this host.');return false;}throw e;}};
 if(!hasFifo())return;
 fs.openSync=function(name,flags,...args){if(name===f.file&&typeof flags==='number'&&!substituted){assert.ok(flags&fs.constants.O_NONBLOCK);fs.renameSync(name,hidden);execFileSync('mkfifo',[name]);substituted=true;}return open.call(this,name,flags,...args);};
 try{assert.throws(()=>f.controller().review('apply'),/unavailable/);assert.ok(substituted);assert.ok(fs.lstatSync(f.file).isFIFO());assert.deepEqual(fs.readFileSync(hidden),originalBytes);}finally{fs.openSync=open;fs.unlinkSync(f.file);fs.renameSync(hidden,f.file);}
 fs.openSync=function(name,flags,...args){if(typeof flags==='number'&&String(name).endsWith('.tmp')&&!fixturePath){assert.ok(flags&fs.constants.O_NONBLOCK);fixturePath=name;prior=name+'.owned';fs.renameSync(name,prior);execFileSync('mkfifo',[name]);}return open.call(this,name,flags,...args);};
 try{assert.throws(()=>display.save(f.root,preset),/unavailable/);assert.ok(fixturePath&&fs.lstatSync(fixturePath).isFIFO());assert.equal(fs.lstatSync(prior).isFile(),true);assert.deepEqual(fs.readFileSync(f.file),originalBytes);}finally{fs.openSync=open;if(fixturePath){fs.unlinkSync(fixturePath);fs.unlinkSync(prior);}}
});
test('actual native action source and existing IPC/preload world and frame guards; ordinary saves invalidate exact review',async t=>{
 const f=fixture(t,{initial:original});const main=fs.readFileSync(new URL('../src/desktop/main.js',import.meta.url),'utf8'),start=main.indexOf('  displaySet: (...args)'),end=main.indexOf('  cinematicGet:',start);assert.ok(start>=0&&end>start);
 const context={lowPower:false,display,PROFILE:f.root,shown:f.view().prefs,appearanceReconcileReview:null,applyScale:()=>{},displayView:()=>({prefs:context.shown})};
 context.powerProfileReview=createPowerProfileReview({root:f.root,prefs:()=>context.shown,scope:()=> 'scope',commit:next=>{context.shown=display.save(f.root,next);return context.displayView();}});
 const api=vm.runInNewContext('({'+main.slice(start,end)+'})',context);
 const handlerStart=main.indexOf("  ipcMain.handle('liminal2d:call', async (event, name, args, scope) => {"),handlerEnd=main.indexOf('\n  });',handlerStart);const win={webContents:{mainFrame:{}}},event={sender:win.webContents,senderFrame:win.webContents.mainFrame},worlds={activeId:'default'};let handler,bridge;
 vm.runInNewContext(main.slice(handlerStart,handlerEnd+6),{api,win,worlds,ipcMain:{handle:(_ch,fn)=>handler=fn}});
 vm.runInNewContext(fs.readFileSync(new URL('../src/desktop/preload.js',import.meta.url),'utf8'),{require:()=>({contextBridge:{exposeInMainWorld:(_name,v)=>bridge=v},ipcRenderer:{invoke:(_ch,...args)=>handler(event,...args)}})});
 await assert.rejects(bridge.call('displayPowerProfilePreview','apply'),/active world changed/);await assert.rejects(bridge.scopedCall('other','displayPowerProfilePreview','apply'),/active world changed/);
 assert.equal((await handler({sender:win.webContents,senderFrame:{}},'displayPowerProfilePreview',['apply'],'default')).error,'Invalid sender.');
 let p=await bridge.scopedCall('default','displayPowerProfilePreview','apply');await bridge.call('displaySet',{lighting:'day'});await assert.rejects(bridge.scopedCall('default','displayPowerProfileApply',p.ticket),/unavailable/);
 p=await bridge.scopedCall('default','displayPowerProfilePreview','apply');assert.deepEqual(tuple((await bridge.scopedCall('default','displayPowerProfileApply',p.ticket)).prefs),preset);
 // Both mechanisms coexist: a temporary Pi launch cannot change or consume
 // the durable review state. The actual ordinary IPC keeps its saved tuple
 // even when a client echoes every effective launch setting back.
 const beforePi=fs.readFileSync(f.file),retained=context.shown;
 const pending=await bridge.scopedCall('default','displayPowerProfilePreview','restore');
 context.lowPower=true;
 await assert.rejects(bridge.scopedCall('default','displayPowerProfilePreview','restore'),/unavailable/);
 await assert.rejects(bridge.scopedCall('default','displayPowerProfileApply',pending.ticket),/unavailable/);
 await assert.rejects(bridge.scopedCall('default','displayPowerProfileCancel',pending.ticket),/unavailable/);
 assert.deepEqual(fs.readFileSync(f.file),beforePi);
 await bridge.call('displaySet',{...display.forSession(retained,true),scale:150});
 assert.deepEqual(display.load(f.root),{...retained,scale:150});
 assert.equal(display.load(f.root).lowPower,undefined);
 context.lowPower=false;
 await assert.rejects(bridge.scopedCall('default','displayPowerProfileApply',pending.ticket),/unavailable/);
 const afterPi=await bridge.scopedCall('default','displayPowerProfilePreview','restore');
 assert.deepEqual(tuple((await bridge.scopedCall('default','displayPowerProfileApply',afterPi.ticket)).prefs),original);

 assert.match(main,/pause: \(value\) => \{\s*powerProfileReview\?\.clear\(\)/);assert.match(main,/worldsSwitch:\(id\)=>\{powerProfileReview\?\.clear\(\)/);assert.match(main,/render-process-gone',\(\)=>\{powerProfileReview\?\.clear\(\)/);assert.match(main,/did-start-navigation',\(\)=>\{powerProfileReview\?\.clear\(\)/);
});
test('actual presentation functions suppress automatic idle and RAF under applied tuple, manual preview still draws one still; restore resumes original settings',t=>{
 keepGlobals(t,'document');const f=fixture(t,{initial:{motion:'full',effects:'full',idleMinutes:1}}),c=f.controller();
 let time=0,schedules=0,frames=0;const canvas={};
 const dialog=Object.assign(new EventTarget(),{open:false,showModal(){this.open=true;},close(){this.open=false;},querySelector:()=>canvas});
 const doc=Object.assign(new EventTarget(),{hidden:false,hasFocus:()=>true,getElementById:id=>id==='idle-court'?dialog:null,documentElement:{dataset:{}}});globalThis.document=doc;
 const win=Object.assign(new EventTarget(),{document:doc,performance:{now:()=>time},requestAnimationFrame(){schedules++;return schedules;},cancelAnimationFrame(){}});
 applyDisplay(f.view().prefs);const saver=idleCourt(win,()=>false,()=>({frame(){frames++;},resize(){}}));assert.equal(still(),false);
 time+=60000;saver.tick();assert.equal(dialog.open,true);assert.equal(schedules,1);assert.equal(frames,1);saver.wake();
 const p=c.review('apply');applyDisplay(c.apply(p.ticket).prefs);assert.equal(still(),true);assert.equal(doc.documentElement.dataset.motion,'reduce');assert.equal(doc.documentElement.dataset.effects,'low');assert.equal(currentDisplay().idleMinutes,0);
 time+=600000;saver.tick();assert.equal(dialog.open,false);assert.equal(schedules,1);assert.equal(frames,1);
 assert.equal(saver.preview(),true);assert.equal(dialog.open,true);assert.equal(schedules,1);assert.equal(frames,2);saver.wake();
 const r=c.review('restore');applyDisplay(c.apply(r.ticket).prefs);assert.equal(still(),false);time+=60000;saver.tick();assert.equal(schedules,2);assert.equal(frames,3);saver.wake();
 const css=fs.readFileSync(new URL('../src/ui/style.css',import.meta.url),'utf8');assert.match(css,/:root\[data-effects="low"\].*animation:none!important/);assert.match(css,/:root\[data-effects="low"\] \[data-scenery="night-light"\].*display:none/);
});
test('actual mounted Comfort profile with native review and disposable file applies/restores exactly, refuses malformed and stale controls',async t=>{
 keepGlobals(t,'window','document');const f=fixture(t,{initial:{...original,scale:125,lighting:'night'}});
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});let focused=null;window.Element.prototype.focus=function(){focused=this;};Object.defineProperty(window.document,'activeElement',{configurable:true,get:()=>focused});
 let paused=false,world='w1',update,holdPreview=false,releasePreview,holdDisplay=false,releaseDisplay,pauseDone,badPreview=false;
 const calls=[],call=async(name,...args)=>{
  calls.push(name);
  if(name==='summary')return {worldId:world,worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused};
  if(name==='displayGet'){if(holdDisplay)return new Promise(r=>releaseDisplay=()=>r(f.view()));return f.view();}
  if(name==='displaySet')return f.ordinary(args[0]);
  if(name==='presenceGet')return {prefs:{on:false,world:false},available:false,state:'off',code:0,preview:{plain:['a'],world:['b']}};
  if(name==='cinematicGet')return {opening:false};
  if(name==='displayPowerProfilePreview'){const v=f.controller().review(args[0]);if(holdPreview)return new Promise(r=>releasePreview=()=>r(v));return badPreview?{...v,target:{...v.target,idleMinutes:30}}:v;}
  if(name==='displayPowerProfileCancel')return f.controller().cancel(args[0]);
  if(name==='displayPowerProfileApply')return f.controller().apply(args[0]);
  if(name==='pause')return new Promise((resolve,reject)=>pauseDone=ok=>{if(!ok){reject(Error('Pause failed'));return;}f.controller().clear();paused=args[0];resolve({paused});});
  throw Error('Unavailable '+name);
 };
 window.mall={call,scopedCall:(id,name,...args)=>{assert.equal(id,world);return call(name,...args);},onUpdate(fn){update=fn;},onHarness(){}};
 await import('../src/ui/app.mjs?nf057-mounted');
 const panel=document.getElementById('panel'),section=()=>panel.querySelector('[aria-label="Low-power presentation profile"]'),btn=(s,r=panel)=>[...r.querySelectorAll('button')].find(b=>b.textContent===s);
 const preview=(r=section())=>btn('Preview low-power profile',r),confirm=(r=section())=>btn('Confirm reviewed presentation change',r),count=n=>calls.filter(x=>x===n).length;
 const reviewed=()=>section()?.textContent.includes('Review only. No display preferences changed.'),later=()=>new Promise(r=>setTimeout(r,25));
 const open=await wait(()=>btn('Comfort and display'),'station tools');open.click();await wait(section,'initial settings');
 const reopen=async()=>{open.click();await wait(()=>section()&&!preview().disabled,'fresh settings');};
 // Passive world redraw is discarded while a different setting is being typed;
 // the actual mounted profile is still available, without reconstructing the draft.
 const preserved=section(),draft=panel.querySelector('#appearance-import');draft.value='unsaved appearance draft';draft.focus();holdDisplay=true;releaseDisplay=null;const passive=update();await wait(()=>releaseDisplay,'held passive display');holdDisplay=false;releaseDisplay();await passive;await later();assert.equal(section(),preserved);assert.equal(draft.value,'unsaved appearance draft');assert.ok(!preview().disabled);focused=null;
 const before=fs.readFileSync(f.file);badPreview=true;preview().click();await wait(()=>section().textContent.includes('review unavailable'),'malformed plan rejected');assert.ok(confirm().disabled);confirm().click();assert.equal(count('displayPowerProfileApply'),0);assert.deepEqual(fs.readFileSync(f.file),before);badPreview=false;
 preview().click();await wait(reviewed,'first review');assert.match(section().textContent,/Motion: full · Effects: balanced · Automatic idle: 10 min/);assert.match(section().textContent,/Motion: reduce · Effects: low · Automatic idle: off/);assert.deepEqual(fs.readFileSync(f.file),before);confirm().click();await wait(()=>section().textContent.includes('change saved'),'apply');assert.deepEqual(tuple(display.load(f.root)),preset);assert.equal(document.documentElement.dataset.motion,'reduce');assert.equal(document.documentElement.dataset.effects,'low');assert.equal(f.writes(),1);
 const input=panel.querySelector('#display-lighting-day');input.checked=true;input.dispatchEvent(new window.Event('change'));await wait(()=>f.view().prefs.lighting==='day','ordinary edit');await wait(()=>!btn('Preview original presentation restore',section()).disabled,'restore enabled');
 btn('Preview original presentation restore',section()).click();await wait(reviewed,'restore review');confirm().click();await wait(()=>section().textContent.includes('change saved'),'restore saved');assert.deepEqual(tuple(display.load(f.root)),original);assert.equal(f.view().prefs.lighting,'day');assert.equal(f.view().prefs.scale,125);assert.equal(f.view().prefs.powerProfile,null);
 // Explicit same-route reopen while another displayGet held; stale callback cannot preview or apply.
 holdPreview=true;preview().click();await wait(()=>releasePreview,'held review');const old=section(),oldButton=preview(old),oldConfirm=confirm(old),pc=count('displayPowerProfilePreview'),ac=count('displayPowerProfileApply'),cancels=count('displayPowerProfileCancel');holdDisplay=true;open.click();await wait(()=>releaseDisplay,'held display');assert.ok(oldButton.disabled);assert.ok(oldConfirm.disabled);oldButton.click();oldConfirm.click();assert.equal(count('displayPowerProfilePreview'),pc);assert.equal(count('displayPowerProfileApply'),ac);releasePreview();holdPreview=false;await wait(()=>count('displayPowerProfileCancel')>cancels,'late ticket cancelled');assert.doesNotMatch(old.textContent,/Review only/);holdDisplay=false;releaseDisplay();await wait(()=>section()!==old&&!preview().disabled,'fresh settings rendered');
 const finder=document.getElementById('finder-dialog');finder.showModal=()=>{finder.open=true;};finder.close=()=>{finder.open=false;};
 preview().click();await wait(reviewed,'finder pre-review');document.getElementById('finder-open').click();assert.ok(confirm().disabled);const modalPc=count('displayPowerProfilePreview');preview().click();confirm().click();assert.equal(count('displayPowerProfilePreview'),modalPc);assert.equal(count('displayPowerProfileApply'),ac);document.getElementById('finder-close').click();
 // Held Pause/Resume acknowledgements and rejected operations keep old review inert.
 for(const ok of [true,false,true]){
  await reopen();preview().click();await wait(reviewed,'pre-pause review');const old=section(),p=preview(old),c=confirm(old),beforeP=count('displayPowerProfilePreview');pauseDone=null;document.getElementById('stop').click();await wait(()=>pauseDone,'held pause');assert.ok(c.disabled);p.click();c.click();assert.equal(count('displayPowerProfilePreview'),beforeP);assert.equal(count('displayPowerProfileApply'),ac);pauseDone(ok);await later();c.click();assert.equal(count('displayPowerProfileApply'),ac);assert.doesNotMatch(old.textContent,/Review only/);
 }
 await reopen();preview().click();await wait(reviewed,'world transition review');const stale=section(),staleConfirm=confirm(stale),writes=f.writes();world='w2';f.scope('organization/w2');f.controller().clear();await update();staleConfirm.click();assert.equal(f.writes(),writes);assert.equal(count('displayPowerProfileApply'),ac);assert.deepEqual(tuple(display.load(f.root)),original);
});
