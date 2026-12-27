'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),os=require('node:os');
const {machineTelemetry,readAppMetrics}=require('../src/core/telemetry');
const broken=()=>{throw Error('not reported');};
test('actual local OS counters are measured, no process metrics inferred from missing Electron sample',()=>{
  const v=machineTelemetry({os});
  assert.equal(v.system.platform,os.platform());
  assert.equal(v.system.arch,os.arch());
  assert.equal(v.system.cpus,os.cpus().length);
  assert.equal(v.system.availableParallelism,os.availableParallelism());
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
  const v=machineTelemetry({os:{platform:()=>null,arch:broken,cpus:()=>[],totalmem:()=>100,freemem:()=>101,loadavg:()=>[0,NaN,0],uptime:()=>Infinity},metrics:{},now:NaN,runtime:null});
  assert.deepEqual(v.system,{platform:null,arch:null,cpus:null,availableParallelism:null,totalMB:0,freeMB:null,runtimeAvailableBytes:null,load:null,uptimeHours:null});
  assert.equal(v.measuredAt,null);
  assert.deepEqual(v.app,{processes:null,memoryMB:null});
  const empty=machineTelemetry({os:{platform:broken,arch:broken,cpus:broken,totalmem:broken,freemem:broken,loadavg:broken,uptime:broken},runtime:null});
  assert.deepEqual(empty.system,{platform:null,arch:null,cpus:null,availableParallelism:null,totalMB:null,freeMB:null,runtimeAvailableBytes:null,load:null,uptimeHours:null});
  const valid=machineTelemetry({os:{platform:()=> 'linux',arch:()=> 'x64',cpus:()=>[{}],totalmem:()=>1048576,freemem:()=>0,loadavg:()=>[0,0,0],uptime:()=>0},runtime:null});
  assert.deepEqual(valid.system,{platform:'linux',arch:'x64',cpus:1,availableParallelism:null,totalMB:1,freeMB:0,runtimeAvailableBytes:null,load:[0,0,0],uptimeHours:0});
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

test('available parallelism is one independent bounded OS estimate, not inferred from CPU rows',()=>{
  const base={ platform:()=> 'linux',arch:()=> 'x64',cpus:()=>Array(12).fill({}),totalmem:()=>1048576,freemem:()=>0,loadavg:()=>[0,0,0],uptime:()=>0 };
  let reads=0;
  for(const [value,expected] of [[1,1],[4,4],[20,20],[Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER],
    [undefined,null],[null,null],[0,null],[-1,null],[1.5,null],[NaN,null],[Infinity,null],
    [Number.MAX_SAFE_INTEGER+1,null],['4',null],[true,null],[{},null]]){
    const v=machineTelemetry({os:{...base,availableParallelism(){reads++;return value;}}});
    assert.equal(v.system.cpus,12);
    assert.equal(v.system.availableParallelism,expected);
  }
  assert.equal(reads,15);
  assert.equal(machineTelemetry({os:{...base,availableParallelism:broken}}).system.availableParallelism,null);
  assert.equal(machineTelemetry({os:base}).system.availableParallelism,null);
  const independent=machineTelemetry({os:{...base,cpus:broken,availableParallelism:()=>3}});
  assert.equal(independent.system.cpus,null);
  assert.equal(independent.system.availableParallelism,3);
  assert.equal(independent.system.totalMB,1);
  assert.equal(independent.system.freeMB,0);
});

test('actual runtime available memory is projected from the exact one sample without racing another read',()=>{
  let observed, calls=0;
  const runtime={availableMemory(){assert.equal(this,runtime);calls++;observed=process.availableMemory();return observed;}};
  const v=machineTelemetry({os,runtime});
  assert.equal(calls,1);
  assert.equal(v.system.runtimeAvailableBytes,Number.isSafeInteger(observed)&&observed>0?observed:null);
  assert.equal(v.system.totalMB,Math.round(os.totalmem()/1048576));
  const nativeDefault=machineTelemetry({os}).system.runtimeAvailableBytes;
  assert.ok(nativeDefault===null||Number.isSafeInteger(nativeDefault)&&nativeDefault>0);
});
test('runtime estimate has independent bound and no coercion or fallback to host memory',()=>{
  const base={platform:()=> 'linux',arch:()=> 'x64',cpus:()=>[{}],totalmem:()=>1048576,freemem:()=>0,loadavg:()=>[0,0,0],uptime:()=>0};
  let calls=0,traps=0;
  const hostile={valueOf(){traps++;throw Error('coerce');},toString(){traps++;throw Error('coerce');}};
  for(const [value,expected] of [[1,1],[1073741825,1073741825],[Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER],
    [undefined,null],[null,null],[0,null],[-0,null],[-1,null],[1.5,null],[NaN,null],[Infinity,null],
    [Number.MAX_SAFE_INTEGER+1,null],['4',null],[true,null],[4n,null],[hostile,null]]){
    const runtime={availableMemory(){assert.equal(this,runtime);calls++;return value;}};
    const v=machineTelemetry({os:base,runtime});
    assert.equal(v.system.runtimeAvailableBytes,expected);
    assert.equal(v.system.totalMB,1);
    assert.equal(v.system.freeMB,0);
  }
  assert.equal(calls,16);assert.equal(traps,0);
  for(const runtime of [null,{}, {availableMemory:1},{availableMemory:broken},{get availableMemory(){throw Error('unavailable');}}]){
    assert.equal(machineTelemetry({os:base,runtime}).system.runtimeAvailableBytes,null);
  }
  const independent=machineTelemetry({os:{...base,totalmem:broken,freemem:broken},runtime:{availableMemory:()=>1048576}});
  assert.equal(independent.system.totalMB,null);
  assert.equal(independent.system.freeMB,null);
  assert.equal(independent.system.runtimeAvailableBytes,1048576);
});
