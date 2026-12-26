import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {EventEmitter} from 'node:events';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import core from '../src/core/graphics-capabilities.js';
const {createGraphicsCapabilityAction,FIELDS,STATES}=core;
const stamp='2026-12-26T07:00:00.000Z';
const no={status:'unavailable'};
const fixture=()=>{
 let selected={organizationId:'org',worldId:'a',owner:{},instance:{}},now=Date.parse(stamp),reads=0,raw={webgl:'enabled',webgl2:'disabled_software'},during=null;
 const app={getGPUFeatureStatus(){assert.equal(this,app);reads++;during?.();return raw;},getGPUInfo(){assert.fail('identity API must not run');}};
 const action=createGraphicsCapabilityAction({app,current:()=>selected,wall:()=>now});
 return {action,reads:()=>reads,scope:()=>selected,change:s=>selected=s,clock:n=>now=n,raw:r=>raw=r,during:f=>during=f};
};
test('no status query until native readiness; each explicit read projects only fixed supported statuses, no identity data',()=>{
 const f=fixture(),a=f.action;
 assert.deepEqual(a.read(),no);assert.equal(f.reads(),0);
 assert.throws(()=>a.read('gpu id'),/no arguments/);assert.equal(f.reads(),0);
 a.readyEvent();assert.equal(f.reads(),0,'event does not poll');
 let accessed=0;
 const raw={webgl:'enabled',webgl2:'disabled_software',video_encode:'unavailable_off',video_decode:'enabled_on',vendorId:'PRIVATE_VENDOR',deviceId:'PRIVATE_ID'};
 Object.defineProperty(raw,'gpu_compositing',{get(){accessed++;throw Error('PRIVATE_VALUE');}});
 Object.defineProperty(raw,'driver',{get(){accessed++;throw Error('PRIVATE_DRIVER');}});
 f.raw(raw);const r=a.read();assert.deepEqual(r,{status:'reported',reportedAt:stamp,features:{
   '2d_canvas':null,gpu_compositing:null,rasterization:null,webgl:'enabled',webgl2:'disabled_software',video_decode:'enabled_on',video_encode:'unavailable_off'
 }});assert.equal(accessed,0);assert.equal(f.reads(),1);assert.doesNotMatch(JSON.stringify(r),/PRIVATE_/);
 for(const state of STATES){f.raw({webgl:state});assert.equal(a.read().features.webgl,state);}
 a.readyEvent();assert.equal(f.reads(),1+STATES.length);
 f.raw({webgl:'enabled_readback'});assert.equal(a.read().features.webgl,'enabled_readback');
 a.lostEvent();const n=f.reads();assert.deepEqual(a.read(),no);assert.equal(f.reads(),n);a.readyEvent();assert.equal(a.read().status,'reported');
});
test('missing/unknown statuses, producer failure, invalid clock, denied and changed scope are unavailable',()=>{
 const f=fixture(),a=f.action;a.readyEvent();
 let trap=0;const proxy=new Proxy({webgl:'enabled'},{getOwnPropertyDescriptor(){trap++;throw Error();}});
 for(const raw of [null,[],true,{},proxy,Object.create({webgl:'enabled'}),{webgl:'enabled\n'},{webgl:'x'.repeat(50000)},{webgl:[]},{webgl:5}]){f.raw(raw);assert.deepEqual(a.read(),no);}
 assert.equal(trap,0);
 f.raw({webgl:'enabled'});for(const clock of [-1,NaN,Infinity,8640000000000001]){f.clock(clock);assert.deepEqual(a.read(),no);}
 f.clock(Date.parse(stamp));const selected=f.scope();
 for(const bad of [null,{...selected,owner:null},{...selected,worldId:''}]){f.change(bad);const n=f.reads();assert.deepEqual(a.read(),no);assert.equal(f.reads(),n);}
 f.change(selected);
 for(const field of ['organizationId','worldId','owner','instance']){
   f.during(()=>f.change({...selected,[field]:typeof selected[field]==='string'?'different':{}}));assert.deepEqual(a.read(),no);f.change(selected);
 }
 f.during(()=>{assert.deepEqual(a.read(),no);a.clear();});assert.deepEqual(a.read(),no);
 f.during(()=>a.readyEvent());assert.deepEqual(a.read(),no);
 f.during(()=>a.lostEvent());assert.deepEqual(a.read(),no);const n=f.reads();assert.deepEqual(a.read(),no);assert.equal(f.reads(),n);
 a.readyEvent();f.during(()=>{throw Error('SECRET_ERROR');});assert.deepEqual(a.read(),no);
 f.during(null);assert.equal(a.read().status,'reported');
});
test('actual native startup registration, main IPC and preload check readiness, owner scope and current exact action',async()=>{
 const main=fs.readFileSync(new URL('../src/desktop/main.js',import.meta.url),'utf8');
 const begin=main.indexOf('const hostGraphics=createGraphicsCapabilityAction('),end=main.indexOf('const ollamaVersion=',begin);
 assert(begin>=0&&end>begin&&begin<main.indexOf('app.whenReady()'));
 const mapped=main.match(/^  serverRoomGraphicsCapabilities:(.*),$/m);assert.ok(mapped);
 const app=new EventEmitter();let reads=0;
 app.getGPUFeatureStatus=()=>{reads++;return {'2d_canvas':'enabled',webgl2:'disabled_software'};};
 const win={webContents:{mainFrame:{}}},worlds={activeId:'a'},organizations={selectedId:'org'},scope={organizationId:'org',worldId:'a',owner:win,instance:{}};
 let paused=false,allowed=true,current=scope;
 const native={createGraphicsCapabilityAction,app,broadcastScope:()=>current,organizations,ACTIVE_ORGANIZATION:'org',broadcastShutdown:{canBegin:()=>allowed},mall:()=>({isPaused:()=>paused})};
 vm.runInNewContext(main.slice(begin,end)+'\nthis.action=hostGraphics;',native);
 const api=Function('hostGraphics','return ({serverRoomGraphicsCapabilities:'+mapped[1]+'});')(native.action);
 const head="  ipcMain.handle('liminal2d:call', async (event, name, args, scope) => {",start=main.indexOf(head),stop=main.indexOf('\n  });',start);assert(start>=0&&stop>start);
 let handler,bridge,event={sender:win.webContents,senderFrame:win.webContents.mainFrame};
 vm.runInNewContext(main.slice(start,stop+6),{api,win,worlds,ipcMain:{handle:(channel,fn)=>{assert.equal(channel,'liminal2d:call');handler=fn;}}});
 vm.runInNewContext(fs.readFileSync(new URL('../src/desktop/preload.js',import.meta.url),'utf8'),{require:n=>{assert.equal(n,'electron');return {contextBridge:{exposeInMainWorld:(name,value)=>{assert.equal(name,'mall');bridge=value;}},ipcRenderer:{invoke:(ch,...args)=>handler(event,...args)}};}});
 const read=()=>bridge.scopedCall('a','serverRoomGraphicsCapabilities');
 assert.deepEqual(await read(),no);assert.equal(reads,0);
 app.emit('gpu-info-update');assert.equal(reads,0);
 await assert.rejects(bridge.call('serverRoomGraphicsCapabilities'),/active world changed/);
 await assert.rejects(bridge.scopedCall('other','serverRoomGraphicsCapabilities'),/active world changed/);
 await assert.rejects(bridge.scopedCall('a','serverRoomGraphicsCapabilities','path'),/no arguments/);
 const saved=event;event={...event,senderFrame:{}};await assert.rejects(read(),/Invalid sender/);event=saved;assert.equal(reads,0);
 assert.equal((await read()).features.webgl2,'disabled_software');assert.equal(reads,1);
 app.emit('child-process-gone',{}, {type:'Utility'});assert.equal((await read()).status,'reported');
 app.emit('child-process-gone',{}, {type:'GPU'});assert.deepEqual(await read(),no);assert.equal(reads,2);
 app.emit('gpu-info-update');paused=true;assert.deepEqual(await read(),no);paused=false;
 organizations.selectedId='other';assert.deepEqual(await read(),no);organizations.selectedId='org';
 allowed=false;assert.deepEqual(await read(),no);allowed=true;
 current=null;assert.deepEqual(await read(),no);current=scope;assert.equal(reads,2);
 assert.equal((await read()).status,'reported');assert.equal(reads,3);
});
test('mounted actual Server Room explicitly queries status, refuses arbitrary output and stale reports; Stop All remains effective',async t=>{
 keepGlobals(t,'window','document');
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
 Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 const f=fixture(),a=f.action;let paused=false,update,late=null,holdHarness=null,forged=null,platform='linux';
 const calls=[];
 const call=async(name,...args)=>{
   if(name==='summary')return {worldId:f.scope().worldId,worldLabel:'Mall',projects:[],jobs:[],receipts:[],events:[],paused};
   if(name==='serverRoom')return {measuredAt:stamp,system:{platform,arch:'x64',cpus:8,totalMB:4096,freeMB:2048,load:[0,1,2],uptimeHours:3},app:{processes:[],memoryMB:0},harness:null};
   if(name==='harnessState'&&holdHarness)return new Promise(r=>holdHarness.release=r);
   if(name==='serverRoomGraphicsCapabilities'){
     assert.equal(args.length,0);calls.push(f.scope().worldId);
     const r=forged||a.read(...args);if(late)return new Promise(resolve=>late.release=()=>resolve(r));return r;
   }
   if(name==='pause'){paused=args[0];if(paused)a.clear();return null;}
   if(name==='displayGet')return {prefs:{},gpu:{}};
   throw Error('Unavailable');
 };
 window.mall={call,scopedCall:(w,...args)=>{assert.equal(w,f.scope().worldId);return call(...args);},onUpdate(fn){update=fn;},onHarness(){}};
 await import('../src/ui/app.mjs?graphics-capability-actual');
 const panel=document.getElementById('panel'),btn=x=>[...panel.querySelectorAll('button')].find(b=>b.textContent===x),read=()=>btn('Read graphics capabilities');
 const until=async fn=>{for(let i=0;i<500;i++){if(fn())return;await new Promise(r=>setTimeout(r,5));}assert.fail(panel.textContent);};
 const open=async()=>{document.getElementById('desktop-open').click();await until(()=>panel.querySelector('[data-launch-app="server"]'));panel.querySelector('[data-launch-app="server"]').click();await until(read);};
 await open();assert.equal(calls.length,0);assert.equal(f.reads(),0);
 assert(btn('Measure AMDGPU utilization')&&btn('Measure AMDGPU VRAM')&&btn('Measure profile storage')&&btn('Measure local CPU utilization'));
 read().click();await until(()=>panel.textContent.includes('Graphics capability report unavailable'));assert.equal(f.reads(),0);
 a.readyEvent();f.raw({webgl:'enabled_readback',webgl2:'disabled_software',video_encode:'enabled_on',driver:'PRIVATE_DRIVER'});
 read().click();read().click();await until(()=>panel.textContent.includes('WebGL: Reported hardware acceleration (reduced performance)'));
 assert.match(panel.textContent,/WebGL 2: Software only \(acceleration disabled\)/);assert.match(panel.textContent,/Video encoding: Enabled \(acceleration unspecified\)/);
 assert.match(panel.textContent,/2D canvas: Not reported/);assert.doesNotMatch(panel.textContent,/PRIVATE_DRIVER/);
 assert.equal(f.reads(),1);await update();assert.equal(f.reads(),1);
 const legit=a.read();
 for(const bad of [{...legit,driver:'PRIVATE_DRIVER'},{...legit,reportedAt:'invalid'},{...legit,features:{...legit.features,webgl:'PRIVATE_DRIVER'}},{...legit,features:{webgl:'enabled'}},{...legit,features:Object.fromEntries(FIELDS.map(k=>[k,null]))}]){
   forged=bad;read().click();await until(()=>!read().disabled);assert.match(panel.textContent,/Graphics capability report unavailable/);assert.doesNotMatch(panel.textContent,/PRIVATE_DRIVER|WebGL:/);
 }
 forged=null;late={};read().click();await until(()=>late.release);
 const stale=read(),release=late.release;late=null;
 f.change({...f.scope(),worldId:'b',instance:{}});a.clear();holdHarness={};
 const refresh=update();await until(()=>holdHarness.release);
 assert.equal(stale.isConnected,false);release();stale.click();assert.doesNotMatch(panel.textContent,/WebGL:/);
 const done=holdHarness.release;holdHarness=null;done({agents:[],tasks:[],plugins:{}});await refresh;await open();
 const n=f.reads();document.getElementById('stop').click();await until(()=>paused&&read()?.disabled);assert.match(panel.textContent,/Graphics capability reading is paused/);read().click();assert.equal(f.reads(),n);
 document.getElementById('stop').click();await until(()=>!paused&&read()&&!read().disabled);
 // The Chromium feature interface is not Linux-only. This is a synthetic
 // platform input, not a native macOS capability result.
 platform='darwin';btn('Measure again').click();await until(()=>read()&&!read().disabled&&panel.textContent.includes('darwin · x64'));read().click();await until(()=>panel.textContent.includes('WebGL: Reported hardware acceleration'));
});
