import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import core from '../src/core/amd-gpu-busy.js';
import fixtureMod from './network-counters-fixture.js';
const {createAmdGpuBusyAction}=core;
const {fixture}=fixtureMod;
const stamp='2026-12-25T07:00:00.000Z';
const createFixture=fixture;
test('actual preload and registered IPC handler enforce current world, trusted frame, zero arguments and exact network action',{skip:process.platform!=='linux'},async()=>{
 const f=createFixture(),win={webContents:{mainFrame:{}}},worlds={activeId:'a'};
 let selected={organizationId:'o',worldId:'a',owner:win,instance:{}},event={sender:win.webContents,senderFrame:win.webContents.mainFrame},handler,bridge;
 const hostGpu=createAmdGpuBusyAction({current:()=>selected,io:f.io,platform:'linux',wall:()=>Date.parse(stamp)});
 const main=fs.readFileSync(new URL('../src/desktop/main.js',import.meta.url),'utf8');
 const head="  ipcMain.handle('liminal2d:call', async (event, name, args, scope) => {";
 const begin=main.indexOf(head),end=main.indexOf('\n  });',begin);assert.ok(begin>=0&&end>begin);
 const row=main.match(/^  serverRoomNetwork:(.*),$/m);assert.ok(row);
 const api=Function('hostGpu','return ({serverRoomNetwork:'+row[1]+'});')(hostGpu);
 vm.runInNewContext(main.slice(begin,end+6),{api,win,worlds,ipcMain:{handle:(channel,fn)=>{assert.equal(channel,'liminal2d:call');handler=fn;}}});
 vm.runInNewContext(fs.readFileSync(new URL('../src/desktop/preload.js',import.meta.url),'utf8'),{require:n=>{assert.equal(n,'electron');return {contextBridge:{exposeInMainWorld:(name,value)=>{assert.equal(name,'mall');bridge=value;}},ipcRenderer:{invoke:(channel,...args)=>{assert.equal(channel,'liminal2d:call');return handler(event,...args);}}};}});
 await assert.rejects(bridge.call('serverRoomNetwork'),/active world changed/);
 await assert.rejects(bridge.scopedCall('old','serverRoomNetwork'),/active world changed/);
 await assert.rejects(bridge.scopedCall('a','serverRoomNetwork','path'),/no arguments/);
 const trusted=event;event={...event,senderFrame:{}};
 await assert.rejects(bridge.scopedCall('a','serverRoomNetwork'));
 event=trusted;assert.equal(f.probes.length,0);
 assert.deepEqual(await bridge.scopedCall('a','serverRoomNetwork'),{status:'measured',measuredAt:stamp,receivedBytes:'2147483648',transmittedBytes:'8589934592'});
 selected=null;assert.deepEqual(await bridge.scopedCall('a','serverRoomNetwork'),{status:'unavailable'});
 assert.equal(f.opens.length,1);
});

test('actual Station explicit network control, stale scope, malformed response, Stop All and unavailable platform',{skip:process.platform!=='linux'},async t=>{
 keepGlobals(t,'window','document');
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
 Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 const f=createFixture();
 let scope={organizationId:'org',worldId:'one',owner:{},instance:{}},paused=false,platform='linux',update,late=null,holdHarness=null,spoof=null;
 const gpu=createAmdGpuBusyAction({platform:'linux',io:f.io,current:()=>paused?null:scope,wall:()=>Date.parse(stamp)});
 const calls=[];
 const call=async(name,...args)=>{
   if(name==='summary')return {worldId:scope.worldId,worldLabel:'Mall',projects:[],jobs:[],receipts:[],events:[],paused};
   if(name==='serverRoom')return {measuredAt:stamp,system:{platform,arch:'x64',cpus:8,totalMB:4096,freeMB:2048,load:[0,1,2],uptimeHours:3},app:{processes:[],memoryMB:0},harness:null};
   if(name==='harnessState'&&holdHarness)return new Promise(r=>holdHarness.release=r);
   if(name==='serverRoomNetwork'){
     assert.equal(args.length,0);calls.push(scope.worldId);
     if(spoof)return {status:'measured',measuredAt:stamp,...spoof};
     const r=await gpu.readNetwork(...args);if(late)return new Promise(resolve=>late.release=()=>resolve(r));return r;
   }
   if(name==='pause'){paused=args[0];if(paused)gpu.clear();return null;}
   if(name==='displayGet')return {prefs:{},gpu:{}};
   throw Error('Unavailable');
 };
 window.mall={call,scopedCall:async(w,...args)=>{if(w!==scope.worldId)throw Error('Wrong scope');return call(...args);},onUpdate(fn){update=fn;},onHarness(){}};
 await import('../src/ui/app.mjs?local-network-actual');
 const panel=document.getElementById('panel'),btn=x=>[...panel.querySelectorAll('button')].find(b=>b.textContent===x);
 const until=async fn=>{for(let i=0;i<500;i++){if(fn())return;await new Promise(r=>setTimeout(r,5));}assert.fail(panel.textContent);};
 const open=async()=>{document.getElementById('desktop-open').click();await until(()=>panel.querySelector('[data-launch-app="server"]'));panel.querySelector('[data-launch-app="server"]').click();await until(()=>btn('Measure local network counters'));};
 const measure=()=>btn('Measure local network counters');
 await open();assert.equal(f.probes.length,0);assert.equal(calls.length,0);
 assert(btn('Measure AMDGPU utilization'));assert(btn('Measure AMDGPU VRAM'));assert(btn('Measure local CPU utilization'));assert(btn('Measure profile storage'));
 measure().click();measure().click();await until(()=>panel.textContent.includes('Received: 2.0 GiB'));
 assert.match(panel.textContent,/Transmitted: 8\.0 GiB/);assert.doesNotMatch(panel.textContent,/local-private|\/proc\/|network interface name/);
 assert.deepEqual(calls,['one']);assert.equal(f.opens.length,1);
 await update();assert.equal(calls.length,1);
 for(const bad of [
   {receivedBytes:'01',transmittedBytes:'0'}, {receivedBytes:'1\n',transmittedBytes:'0'},
   {receivedBytes:'-1',transmittedBytes:'0'}, {receivedBytes:'2361183241434822606721',transmittedBytes:'0'},
   {receivedBytes:'1',transmittedBytes:'2',path:'/private'}, {receivedBytes:1,transmittedBytes:'0'},
   {receivedBytes:'0'}, {receivedBytes:'9',transmittedBytes:'0',measuredAt:'invalid'}
 ]){
    spoof=bad;measure().click();await until(()=>!measure().disabled);
    assert.match(panel.textContent,/Local network counters unavailable/);assert.doesNotMatch(panel.textContent,/Received:/);
 }
 spoof={receivedBytes:'18446744073709551617',transmittedBytes:'0'};
 measure().click();await until(()=>panel.textContent.includes('Transmitted: 0.0 GiB'));
 assert(panel.textContent.includes((18446744073709551617n).toLocaleString()));
 spoof=null;late={};measure().click();await until(()=>late.release);
 const old=measure(),finishLate=late.release;late=null;
 scope={...scope,worldId:'two',instance:{}};gpu.clear();holdHarness={};
 const refresh=update();await until(()=>holdHarness.release);
 assert(!old.isConnected);assert.equal(measure(),undefined);
 finishLate();assert.doesNotMatch(panel.textContent,/Received:/);
 const previous=calls.length;old.click();assert.equal(calls.length,previous);
 const done=holdHarness.release;holdHarness=null;done({agents:[],tasks:[],plugins:{}});await refresh;
 await open();let releaseRead;f.overrides.beforeRead=()=>new Promise(r=>releaseRead=r);
 measure().click();await until(()=>releaseRead);const n=f.reads.length;
 document.getElementById('stop').click();await until(()=>paused&&measure()?.disabled);
 assert.match(panel.textContent,/Network sampling is paused/);assert.equal(gpu.observeCleanup().pending,true);
 releaseRead();await until(()=>!gpu.observeCleanup().pending);assert.equal(f.reads.length,n);
 f.overrides.beforeRead=null;document.getElementById('stop').click();await until(()=>!paused&&measure()&&!measure().disabled);
 platform='darwin';btn('Measure again').click();await until(()=>measure()?.disabled&&panel.textContent.includes('Local network counters unavailable on this platform'));
 const before=f.probes.length;measure().click();assert.equal(f.probes.length,before);
});
