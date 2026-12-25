'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),os=require('node:os');
const {machineTelemetry,readAppMetrics}=require('../src/core/telemetry');
const broken=()=>{throw Error('not reported');};
test('actual local OS counters are measured, no process metrics inferred from missing Electron sample',()=>{
  const v=machineTelemetry({os});
  assert.equal(v.system.platform,os.platform());
  assert.equal(v.system.arch,os.arch());
  assert.equal(v.system.cpus,os.cpus().length);
  assert.equal(v.system.totalMB,Math.round(os.totalmem()/1048576));
  assert.ok(v.system.freeMB>=0 && v.system.freeMB<=v.system.totalMB);
  assert.ok(v.system.uptimeHours>=0);
  if(os.platform()!=='win32')assert.equal(v.system.load.length,3);
  assert.deepEqual(v.app,{processes:null,memoryMB:null});
});
test('reported zeros, partial process readings and complete total are distinct',()=>{
  const read=metrics=>machineTelemetry({os,metrics}).app;
  assert.deepEqual(read([]),{processes:[],memoryMB:0});
  assert.deepEqual(read([{type:'Browser',cpu:{percentCPUUsage:0},memory:{workingSetSize:0}}]),{
    processes:[{type:'Browser',cpu:0,memoryMB:0}],memoryMB:0});
  assert.deepEqual(read([{type:'Browser',cpu:{percentCPUUsage:150.34},memory:{workingSetSize:2048}},{type:'GPU'}]),{
    processes:[{type:'Browser',cpu:150.3,memoryMB:2},{type:'GPU',cpu:null,memoryMB:null}],memoryMB:null});
  for(const bad of [undefined,null,-1,NaN,Infinity,Number.MAX_SAFE_INTEGER+1,'0',{}]){
    const v=read([{type:'bad',cpu:{percentCPUUsage:bad},memory:{workingSetSize:bad}}]);
    assert.deepEqual(v,{processes:[{type:'bad',cpu:null,memoryMB:null}],memoryMB:null});
  }
  assert.equal(read([{cpu:{percentCPUUsage:1000001}}]).processes[0].cpu,null);
  assert.deepEqual(read([null]),{processes:[{type:'?',cpu:null,memoryMB:null}],memoryMB:null});
  assert.deepEqual(read(new Array(10001)),{processes:null,memoryMB:null});
  const huge=Array.from({length:2048},()=>({memory:{workingSetSize:Number.MAX_SAFE_INTEGER}}));
  assert.equal(read(huge).memoryMB,null,'unsafe aggregate cannot appear as measured');
});
test('malformed and unavailable OS counters do not become zero, NaN or an inferred reading',()=>{
  const v=machineTelemetry({os:{platform:()=>null,arch:broken,cpus:()=>[],totalmem:()=>100,freemem:()=>101,loadavg:()=>[0,NaN,0],uptime:()=>Infinity},metrics:{},now:NaN});
  assert.deepEqual(v.system,{platform:null,arch:null,cpus:null,totalMB:0,freeMB:null,load:null,uptimeHours:null});
  assert.equal(v.measuredAt,null);
  assert.deepEqual(v.app,{processes:null,memoryMB:null});
  const empty=machineTelemetry({os:{platform:broken,arch:broken,cpus:broken,totalmem:broken,freemem:broken,loadavg:broken,uptime:broken}});
  assert.deepEqual(empty.system,{platform:null,arch:null,cpus:null,totalMB:null,freeMB:null,load:null,uptimeHours:null});
  const valid=machineTelemetry({os:{platform:()=> 'linux',arch:()=> 'x64',cpus:()=>[{}],totalmem:()=>1048576,freemem:()=>0,loadavg:()=>[0,0,0],uptime:()=>0}});
  assert.deepEqual(valid.system,{platform:'linux',arch:'x64',cpus:1,totalMB:1,freeMB:0,load:[0,0,0],uptimeHours:0});
});

test('a thrown native Electron producer leaves independent actual OS counters available',()=>{
  let attempts=0;
  const app={getAppMetrics(){attempts++; assert.equal(this,app);throw Error('unavailable');}};
  const v=machineTelemetry({os,metrics:readAppMetrics(app)});
  assert.equal(attempts,1);
  assert.equal(v.system.totalMB,Math.round(os.totalmem()/1048576));
  assert.deepEqual(v.app,{processes:null,memoryMB:null});
  const observed=[{type:'Browser',cpu:{percentCPUUsage:0},memory:{workingSetSize:0}}];
  const ok={getAppMetrics(){assert.equal(this,ok);return observed;}};
  assert.equal(readAppMetrics(ok),observed);
  assert.equal(machineTelemetry({os,metrics:readAppMetrics(ok)}).app.memoryMB,0);
});
