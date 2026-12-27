import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import core from '../src/core/amd-gpu-busy.js';
import fixtureMod from './amd-gpu-fixture.js';
const {createAmdGpuBusyAction}=core;
const {fixture}=fixtureMod;
const stamp='2026-12-25T07:00:00.000Z';
function createFixture(){
 const f=fixture(),card=f.card(0,'25\n');
 for(const [name,value] of [['mem_info_vram_total','8589934592\n'],['mem_info_vram_used','2147483648\n']]){
    const p=path.join(card.device,name);fs.writeFileSync(p,value);fs.chmodSync(p,0o444);
 }
 return f;
}
test('actual preload and registered IPC handler enforce current world, trusted frame, zero arguments and exact VRAM action',{skip:process.platform!=='linux'},async()=>{
 const f=createFixture(),win={webContents:{mainFrame:{}}},worlds={activeId:'a'};
 let selected={organizationId:'o',worldId:'a',owner:win,instance:{}},event={sender:win.webContents,senderFrame:win.webContents.mainFrame},handler,bridge;
 const hostGpu=createAmdGpuBusyAction({current:()=>selected,io:f.io,platform:'linux',wall:()=>Date.parse(stamp)});
 const main=fs.readFileSync(new URL('../src/desktop/main.js',import.meta.url),'utf8');
 const head="  ipcMain.handle('liminal2d:call', async (event, name, args, scope) => {";
 const begin=main.indexOf(head),end=main.indexOf('\n  });',begin);assert.ok(begin>=0&&end>begin);
 const row=main.match(/^  serverRoomVram:(.*),$/m);assert.ok(row);
 const api=Function('hostGpu','return ({serverRoomVram:'+row[1]+'});')(hostGpu);
 vm.runInNewContext(main.slice(begin,end+6),{api,win,worlds,ipcMain:{handle:(channel,fn)=>{assert.equal(channel,'liminal2d:call');handler=fn;}}});
 vm.runInNewContext(fs.readFileSync(new URL('../src/desktop/preload.js',import.meta.url),'utf8'),{require:n=>{assert.equal(n,'electron');return {contextBridge:{exposeInMainWorld:(name,value)=>{assert.equal(name,'mall');bridge=value;}},ipcRenderer:{invoke:(channel,...args)=>{assert.equal(channel,'liminal2d:call');return handler(event,...args);}}};}});
 await assert.rejects(bridge.call('serverRoomVram'),/active world changed/);
 await assert.rejects(bridge.scopedCall('old','serverRoomVram'),/active world changed/);
 await assert.rejects(bridge.scopedCall('a','serverRoomVram','path'),/no arguments/);
 const trusted=event;event={...event,senderFrame:{}};
 await assert.rejects(bridge.scopedCall('a','serverRoomVram'));
 event=trusted;assert.equal(f.probes.length,0);
 assert.deepEqual(await bridge.scopedCall('a','serverRoomVram'),{status:'measured',measuredAt:stamp,readings:[{totalBytes:'8589934592',usedBytes:'2147483648'}]});
 selected=null;assert.deepEqual(await bridge.scopedCall('a','serverRoomVram'),{status:'unavailable'});
 assert.equal(f.opens.length,2);
});

test('actual Station explicit VRAM control, stale scope, malformed response, Stop All and unavailable platform',{skip:process.platform!=='linux'},async t=>{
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
   if(name==='serverRoomVram'){
     assert.equal(args.length,0);calls.push(scope.worldId);
     if(spoof)return {status:'measured',measuredAt:stamp,readings:[spoof]};
     const r=await gpu.readVram(...args);if(late)return new Promise(resolve=>late.release=()=>resolve(r));return r;
   }
   if(name==='pause'){paused=args[0];if(paused)gpu.clear();return null;}
   if(name==='displayGet')return {prefs:{},gpu:{}};
   throw Error('Unavailable');
 };
 window.mall={call,scopedCall:async(w,...args)=>{if(w!==scope.worldId)throw Error('Wrong scope');return call(...args);},onUpdate(fn){update=fn;},onHarness(){}};
 await import('../src/ui/app.mjs?amd-gpu-vram-actual');
 const panel=document.getElementById('panel'),btn=x=>[...panel.querySelectorAll('button')].find(b=>b.textContent===x);
 const until=async fn=>{for(let i=0;i<500;i++){if(fn())return;await new Promise(r=>setTimeout(r,5));}assert.fail(panel.textContent);};
 const open=async()=>{document.getElementById('desktop-open').click();await until(()=>panel.querySelector('[data-launch-app="server"]'));panel.querySelector('[data-launch-app="server"]').click();await until(()=>btn('Measure AMDGPU VRAM'));};
 const measure=()=>btn('Measure AMDGPU VRAM');
 await open();assert.equal(f.probes.length,0);assert.equal(calls.length,0);
 assert(btn('Measure AMDGPU utilization'));assert(btn('Measure local CPU utilization'));assert(btn('Measure profile storage'));
 measure().click();measure().click();await until(()=>panel.textContent.includes('Supported VRAM reading 1: 2.0 GiB'));
 assert.match(panel.textContent,/used of 8\.0 GiB/);assert.doesNotMatch(panel.textContent,/card0|mem_info|\/sys\/devices/);
 assert.deepEqual(calls,['one']);assert.equal(f.opens.length,2);
 await update();assert.equal(calls.length,1);
 for(const bad of [{totalBytes:'0',usedBytes:'0'},{totalBytes:'5',usedBytes:'6'},{totalBytes:'5\n',usedBytes:'1'},{totalBytes:'6',usedBytes:'01'},{totalBytes:'18446744073709551616',usedBytes:'1'},{totalBytes:'5',usedBytes:'1',path:'/private'},{totalBytes:5,usedBytes:'0'}]){
    spoof=bad;measure().click();await until(()=>!measure().disabled);
    assert.match(panel.textContent,/AMDGPU VRAM unavailable/);assert.doesNotMatch(panel.textContent,/Supported VRAM reading 1:/);
 }
 spoof=null;late={};measure().click();await until(()=>late.release);
 const old=measure(),finishLate=late.release;late=null;
 scope={...scope,worldId:'two',instance:{}};gpu.clear();holdHarness={};
 const refresh=update();await until(()=>holdHarness.release);
 assert(!old.isConnected);assert.equal(measure(),undefined);
 finishLate();assert.doesNotMatch(panel.textContent,/Supported VRAM reading 1:/);
 const previous=calls.length;old.click();assert.equal(calls.length,previous);
 const done=holdHarness.release;holdHarness=null;done({agents:[],tasks:[],plugins:{}});await refresh;
 await open();let releaseRead;f.overrides.beforeRead=()=>new Promise(r=>releaseRead=r);
 measure().click();await until(()=>releaseRead);const n=f.reads.length;
 document.getElementById('stop').click();await until(()=>paused&&measure()?.disabled);
 assert.match(panel.textContent,/VRAM sampling is paused/);assert.equal(gpu.observeCleanup().pending,true);
 releaseRead();await until(()=>!gpu.observeCleanup().pending);assert.equal(f.reads.length,n);
 f.overrides.beforeRead=null;document.getElementById('stop').click();await until(()=>!paused&&measure()&&!measure().disabled);
 platform='darwin';btn('Measure again').click();await until(()=>measure()?.disabled&&panel.textContent.includes('AMDGPU VRAM unavailable on this platform'));
 const before=f.probes.length;measure().click();assert.equal(f.probes.length,before);
});
