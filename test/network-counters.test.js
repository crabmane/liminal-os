'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {header,row,fixture}=require('./network-counters-fixture');
const {parseNetworkCounters,MAX_ROWS,MAX_BYTES,MAX_READS}=require('../src/core/network-counters');
const {createAmdGpuBusyAction,DEADLINE_MS}=require('../src/core/amd-gpu-busy');
const stamp='2026-12-26T07:00:00.000Z',none={status:'unavailable'};
const scope=()=>({organizationId:'private-org',worldId:'private-world',owner:{},instance:{}});
const linuxOnly={skip:process.platform!=='linux'};
function action(f,extra={}){const s=scope();return createAmdGpuBusyAction({platform:'linux',io:f.io,current:()=>s,wall:()=>Date.parse(stamp),...extra});}
const parse=s=>parseNetworkCounters(Buffer.from(s));
const until=async fn=>{for(let i=0;i<500;i++){if(fn())return;await new Promise(r=>setTimeout(r,2));}assert.fail('operation unsettled');};

test('strict parser sums exact cumulative u64 bytes across visible rows without identity or invented rate',()=>{
 const max=18446744073709551615n;
 assert.deepEqual(parse(header+row('lo')+row('private0',max.toString(),'9007199254740993')+row('virtual.1','3','7')),
  {receivedBytes:(max+3n).toString(),transmittedBytes:'9007199254741000'});
 assert.deepEqual(parse(header+row('lo')),{receivedBytes:'0',transmittedBytes:'0'});
 const rows=Array.from({length:MAX_ROWS},(_,i)=>row('v'+i,max.toString(),max.toString())).join('');
 assert.deepEqual(parse(header+rows),{receivedBytes:(max*BigInt(MAX_ROWS)).toString(),transmittedBytes:(max*BigInt(MAX_ROWS)).toString()});
});

test('strict parser refuses partial/malformed/oversize/duplicate counters and headers even in unused fields',()=>{
 const valid=header+row('lo','1','2');
 for(const bad of [
   '',header,valid.slice(0,-1),valid+'\n',header+row('a')+row('a'),
   header+row('with space'),header+row('x'.repeat(16)),header+row('x:alias'),
   header+row('x','-1'),header+row('x','01'),header+row('x','1e9'),
   header+row('x','18446744073709551616'),
   valid.replace('errs','errors'),valid.replace('Receive','ReceiveX'),valid.replace('compressed multicast','multicast compressed'),
   valid.replace('0 0 0 0 0 0 0 2','0 0 nope 0 0 0 0 2'),
   valid.replace('1 0 0 0 0 0 0 0 2','1 0 0 18446744073709551616 0 0 0 0 2'),
   valid.replace('1 0 0 0','1 0 0'),valid.replace('1 0 0 0','1 0 0 0 0'),
   header+Array.from({length:MAX_ROWS+1},(_,i)=>row('x'+i)).join(''),
   Buffer.concat([Buffer.from(valid.slice(0,-1)),Buffer.from([0xff,10])]),valid+'x'.repeat(MAX_BYTES),
   valid.replace('lo:', 'lo:\r'),
 ]) assert.throws(()=>parse(bad),/unavailable/);
});

test('distinct zero-argument network action refuses unsupported platform, inactive scope, renderer path',async()=>{
 const io=new Proxy({},{get(){assert.fail('unexpected I/O');}});
 const a=createAmdGpuBusyAction({platform:'win32',current:()=>assert.fail('scope'),io});
 assert.throws(()=>a.readNetwork('/proc/net/dev'),/no arguments/);
 assert.deepEqual(await a.readNetwork(),none);
 const b=createAmdGpuBusyAction({platform:'linux',current:()=>null,io});
 assert.deepEqual(await b.readNetwork(),none);
});

test('actual descriptor fixture reads one exact proc path in bounded partial chunks, returns only aggregate and closes',linuxOnly,async()=>{
 const f=fixture();f.overrides.chunk=37;
 const a=action(f);
 assert.equal(f.probes.length,0);
 assert.deepEqual(await a.readNetwork(),{status:'measured',measuredAt:stamp,receivedBytes:'2147483648',transmittedBytes:'8589934592'});
 assert.deepEqual(f.opens,[{path:f.virtualDev,flags:fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK}]);
 assert.deepEqual(f.closes,[f.virtualDev]);assert(f.reads.length>2);
 assert(f.reads.every(r=>r.path===f.virtualDev&&r.length<=8192&&r.position===null));
 assert.deepEqual(a.observeCleanup(),{active:false,pending:false,failed:false});
 assert.equal(f.probes.some(([,p])=>p.startsWith('/sys')),false);
});

test('unsafe symlink/hardlink/writable/wrong filesystem or denied paths refuse before read',linuxOnly,async()=>{
 for(const change of [
    f=>{fs.unlinkSync(f.dev);const outside=path.join(f.root,'outside');fs.writeFileSync(outside,header+row('private'));fs.symlinkSync(outside,f.dev);},
    f=>{fs.linkSync(f.dev,path.join(f.root,'alias'));},
    f=>{fs.chmodSync(f.dev,0o644);},
    f=>{f.overrides.magic=0x1234n;},
    f=>{fs.renameSync(f.net,f.net+'-old');fs.symlinkSync(f.net+'-old',f.net);},
    f=>{f.overrides.lstat=p=>{if(p===f.virtualDev)throw Object.assign(Error('PRIVATE PATH'),{code:'EACCES'});};}
 ]){
   const f=fixture();change(f);assert.deepEqual(await action(f).readNetwork(),none);
   assert.equal(f.opens.length,0);assert.equal(f.reads.length,0);
 }
 const f=fixture();f.overrides.beforeOpen=()=>{fs.renameSync(f.dev,f.dev+'-old');fs.writeFileSync(f.dev,header+row('new'));fs.chmodSync(f.dev,0o444);};
 assert.deepEqual(await action(f).readNetwork(),none);assert.equal(f.opens.length,1);assert.equal(f.reads.length,0);assert.equal(f.closes.length,1);
});

test('mid-read path replacement and payload caps refuse the entire reading and close actual descriptor',linuxOnly,async()=>{
 const f=fixture();f.overrides.afterRead=()=>{fs.renameSync(f.dev,f.dev+'-old');fs.writeFileSync(f.dev,header+row('new'));fs.chmodSync(f.dev,0o444);f.overrides.afterRead=null;};
 assert.deepEqual(await action(f).readNetwork(),none);assert.equal(f.closes.length,1);
 for(const [content,chunk] of [[header+row('lo')+'x'.repeat(MAX_BYTES),8192],[header+row('lo'),1],[header+row('lo','-1'),8192]]){
   const x=fixture(content);x.overrides.chunk=chunk;
   assert.deepEqual(await action(x).readNetwork(),none);assert.equal(x.closes.length,1);assert(x.reads.length<=MAX_READS);
   assert(x.reads.every(r=>r.offset+r.length<=MAX_BYTES+1));
 }
});

test('deadline, Stop All and native scope changes retain the shared GPU/VRAM lease through actual read/close',linuxOnly,async()=>{
 for(const mode of ['deadline','clear','organizationId','worldId','owner','instance']){
   const f=fixture();let release,timer,now=100,selected=scope();
   f.overrides.beforeRead=()=>new Promise(r=>release=r);
   const a=action(f,{current:()=>selected,mono:()=>now,schedule:(fn,ms)=>{assert.equal(ms,DEADLINE_MS);timer=fn;return 1;},unschedule:()=>{}});
   const pending=a.readNetwork();await until(()=>release);
   assert.deepEqual(await a.readNetwork(),none);assert.deepEqual(await a.read(),none);assert.deepEqual(await a.readVram(),none);
   if(mode==='deadline'){now+=DEADLINE_MS;timer();}
   else if(mode==='clear')a.clear();
   else{selected={...selected,[mode]:typeof selected[mode]==='string'?'changed':{}};release();await pending;}
   if(mode==='deadline'||mode==='clear'){
      assert.deepEqual(await pending,none);assert.equal(a.observeCleanup().pending,true);
      assert.deepEqual(await a.read(),none);release();
   }
   await until(()=>!a.observeCleanup().active&&!a.observeCleanup().pending);
   assert.deepEqual(await pending,none);assert.equal(f.reads.length,1);assert.equal(f.closes.length,1);
 }
});

test('cancel during open acquisition and failed close both prevent new device authority',linuxOnly,async()=>{
 const f=fixture();let release;f.overrides.beforeOpen=()=>new Promise(r=>release=r);
 const a=action(f),pending=a.readNetwork();await until(()=>release);
 a.clear();assert.deepEqual(await pending,none);assert.equal(a.observeCleanup().pending,true);
 assert.deepEqual(await a.read(),none);release();await until(()=>!a.observeCleanup().pending);
 assert.equal(f.reads.length,0);assert.equal(f.closes.length,1);
 const broken=fixture();broken.overrides.closeFailure=true;
 const b=action(broken);assert.deepEqual(await b.readNetwork(),none);
 assert.deepEqual(b.observeCleanup(),{active:false,pending:false,failed:true});assert.deepEqual(await b.readVram(),none);
});
