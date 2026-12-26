'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {fixture}=require('./amd-gpu-fixture');
const {createAmdGpuBusyAction,DEADLINE_MS}=require('../src/core/amd-gpu-busy');
const {createBroadcastShutdown,observeBroadcastCleanup}=require('../src/desktop/broadcast-shutdown');
const stamp='2026-12-25T07:00:00.000Z';
const owner=()=>({organizationId:'PRIVATE-org',worldId:'PRIVATE-world',owner:{},instance:{}});
const delay=()=>new Promise(r=>setTimeout(r,2));
const until=async fn=>{for(let i=0;i<1000;i++){if(fn())return;await delay();}assert.fail('Fixture operation did not settle');};
function action(f,{current=null,platform='linux',...extra}={}){
  const s=owner();
  return createAmdGpuBusyAction({platform,io:f.io,current:current??(()=>s),wall:()=>Date.parse(stamp),...extra});
}
const linuxOnly={skip:process.platform!=='linux'};
test('unsupported platform refuses before reading any filesystem',async()=>{
 const a=createAmdGpuBusyAction({platform:'win32',current:()=>{throw Error('must not resolve scope');},io:new Proxy({}, {get(){throw Error('must not access filesystem');}})});
 assert.deepEqual(await a.read(),{status:'unavailable'});assert.deepEqual(a.observeCleanup(),{active:false,pending:false,failed:false});
});
test('actual disposable sysfs-shaped links and files; only supported AMDGPU percentages and no identity, no host /sys',linuxOnly,async()=>{
  const f=fixture();
  const unsupported=f.card(1,'PRIVATE TEXT',{driver:'i915'});
  const max=f.card(5,'100\n'),zero=f.card(0,'0\n');f.card(7,null);
  const a=action(f);
  assert.equal(f.probes.length,0);
  assert.throws(()=>a.read('/sys/devices/arbitrary'),/no arguments/);
  assert.deepEqual(await a.read(),{status:'measured',measuredAt:stamp,readings:[0,100]});
  assert.deepEqual(f.opens,[zero.virtualAttr,max.virtualAttr]);
  assert.deepEqual(f.reads.map(x=>[x.path,x.length,x.position]),[[zero.virtualAttr,5,0],[zero.virtualAttr,1,2],[max.virtualAttr,5,0],[max.virtualAttr,1,4]]);
  assert.deepEqual(f.closes,f.opens);assert.equal(f.dirs.length,2);
  assert(!f.opens.includes(unsupported.virtualAttr));
  assert.deepEqual(a.observeCleanup(),{active:false,pending:false,failed:false});
  assert.deepEqual(await action(f,{platform:'win32'}).read(),{status:'unavailable'});
  assert.equal(f.opens.length,2,'unsupported platform did not touch fake sysfs');
});
test('unsafe symlinks, hardlinks, writable files, wrong driver/path/fstype and permission errors never open the attribute',linuxOnly,async()=>{
  for(const edit of [
    (f,c)=>{fs.unlinkSync(c.classCard);fs.symlinkSync(path.join(f.root,'outside'),c.classCard);},
    (f,c)=>{fs.unlinkSync(path.join(c.realCard,'device'));fs.symlinkSync(path.join(f.sys,'devices'),path.join(c.realCard,'device'));},
    (f,c)=>{fs.unlinkSync(c.driverLink);fs.symlinkSync(path.join(f.root,'outside'),c.driverLink);},
    (f,c)=>{fs.unlinkSync(c.attr);const outside=path.join(f.root,'outside');fs.writeFileSync(outside,'44\n');fs.symlinkSync(outside,c.attr);},
    (f,c)=>{fs.linkSync(c.attr,path.join(f.root,'alias'));},
    (_f,c)=>{fs.chmodSync(c.attr,0o644);},
    (f)=>{f.overrides.magic=0x1234n;},
    (f,c)=>{f.overrides.lstat=p=>{if(p===c.virtualAttr)throw Object.assign(Error('PRIVATE PATH'),{code:'EACCES'});};},
    (f,c)=>{const alias=path.join(f.sys,'devices','alias');fs.symlinkSync(c.device,alias);fs.unlinkSync(c.classCard);fs.symlinkSync(path.join(alias,'drm','card0'),c.classCard);}
  ]){
    const f=fixture(),c=f.card(0);edit(f,c);
    assert.deepEqual(await action(f).read(),{status:'unavailable'});
    assert.equal(f.opens.length,0);assert.equal(f.reads.length,0);
  }
});
test('bounded enumeration, malformed samples, no supported device, duplicate device and mid-read changes refuse whole result',linuxOnly,async()=>{
  for(const body of ['00\n','101\n','1','1\n\n','-1\n',' 1\n','100\nx','99\r\n',Buffer.from([0xb1,0x0a]),'x'.repeat(1000)]){
    const f=fixture();f.card(0,'20\n');f.card(1,body);
    assert.deepEqual(await action(f).read(),{status:'unavailable'});
    assert(f.reads.every(x=>x.length<=5));assert.equal(f.opens.length,f.closes.length);
  }
  for(const setup of [
    f=>{for(let i=0;i<65;i++)fs.writeFileSync(path.join(f.sys,'class/drm','connector-'+i),'');},
    f=>{for(let i=0;i<9;i++)f.card(i);},
    f=>{f.card(1000);},
    f=>{f.card(0,null);},
    f=>{f.card(0,'20\n',{driver:'i915'});},
    f=>{const c=f.card(0);f.card(1,'30\n',{devicePath:c.device});},
    f=>{f.card(0);f.overrides.afterRead=()=>{f.card(1);f.overrides.afterRead=null;};}
  ]){
    const f=fixture();setup(f);
    assert.deepEqual(await action(f).read(),{status:'unavailable'});
    assert.equal(f.opens.length,f.closes.length);
  }
  // Swap regular file inode between lstat and open. It must not be read.
  const f=fixture(),c=f.card(0);f.overrides.beforeOpen=()=>{
    fs.renameSync(c.attr,c.attr+'.old');fs.writeFileSync(c.attr,'99\n');fs.chmodSync(c.attr,0o444);
  };
  assert.deepEqual(await action(f).read(),{status:'unavailable'});assert.equal(f.opens.length,1);assert.equal(f.reads.length,0);assert.equal(f.closes.length,1);
});
test('actual deadline/pause/scope cancellation retains the one lease until handle closes and prevents further reads',linuxOnly,async()=>{
  for(const mode of ['deadline','scope','clear']){
    const f=fixture();f.card(0);
    let release,selected=owner(),timer,clock=100;
    f.overrides.beforeRead=()=>new Promise(r=>release=r);
    const a=action(f,{current:()=>selected,mono:()=>clock,schedule:(fn,ms)=>{assert.equal(ms,DEADLINE_MS);timer=fn;return 1;},unschedule:()=>{}});
    const p=a.read();await until(()=>release);
    assert.deepEqual(a.observeCleanup(),{active:true,pending:false,failed:false});
    if(mode==='deadline'){clock+=DEADLINE_MS;timer();}
    if(mode==='clear')a.clear();
    if(mode==='scope'){selected={...selected,instance:{}};release();await p;}
    else {
      assert.deepEqual(await p,{status:'unavailable'});
      assert.deepEqual(a.observeCleanup(),{active:false,pending:true,failed:false});
      assert.deepEqual(await a.read(),{status:'unavailable'});
      release();
    }
    await until(()=>!a.observeCleanup().pending&&!a.observeCleanup().active);
    assert.deepEqual(await p,{status:'unavailable'});
    assert.equal(f.reads.length,1);assert.equal(f.closes.length,1);
  }
});
test('each native scope identity change during metadata preflight refuses before attribute open',linuxOnly,async()=>{
  for(const [field,value] of [['organizationId','other'],['worldId','other'],['owner',{}],['instance',{}]]){
    const f=fixture();f.card(0);let selected=owner();
    const a=action(f,{current:()=>selected});
    f.overrides.lstat=p=>{if(p==='/sys')selected={...selected,[field]:value};};
    assert.deepEqual(await a.read(),{status:'unavailable'});
    assert.equal(f.opens.length,0);assert.equal(f.reads.length,0);
  }
});
test('normal quit never acknowledges a pending GPU descriptor and still clears other services',linuxOnly,async()=>{
  const f=fixture();f.card(0);let release,quits=0,clears=0,warnings=0;
  f.overrides.beforeRead=()=>new Promise(r=>release=r);
  const a=action(f);const read=a.read();await until(()=>release);
  const other={observeCleanup:()=>({active:false,pending:false,failed:false})};
  const shutdown=createBroadcastShutdown({clear:()=>{a.clear();clears++;},observe:()=>observeBroadcastCleanup(a,other),warn:async()=>{warnings++;return false;},quit:()=>quits++,
    sleep:()=>new Promise(r=>setTimeout(r,5))});
  const event={preventDefault(){}};assert.equal(shutdown.beforeQuit(event),false);assert.equal(clears,1);
  assert.deepEqual(await read,{status:'unavailable'});
  assert.deepEqual(observeBroadcastCleanup(a,other),{active:false,pending:true,failed:false});
  assert.equal(quits,0);release();await until(()=>quits===1);assert.equal(warnings,0);assert.equal(f.closes.length,1);
  // A close failure cannot become a verified clean measurement or new lease.
  const broken=fixture();broken.card(0);broken.overrides.closeFailure=true;const b=action(broken);
  assert.deepEqual(await b.read(),{status:'unavailable'});assert.deepEqual(b.observeCleanup(),{active:false,pending:false,failed:true});assert.deepEqual(await b.read(),{status:'unavailable'});
});

test('actual monotonic timer returns unavailable at the response deadline while retaining blocked fixture read',linuxOnly,async()=>{
 const f=fixture();f.card(0);let release;
 f.overrides.beforeRead=()=>new Promise(r=>release=r);
 const a=action(f),start=performance.now(),p=a.read();
 await until(()=>release);
 assert.deepEqual(await p,{status:'unavailable'});
 const elapsed=performance.now()-start;
 assert(elapsed>=DEADLINE_MS-50&&elapsed<DEADLINE_MS+1500);
 assert.deepEqual(a.observeCleanup(),{active:false,pending:true,failed:false});
 assert.deepEqual(await a.read(),{status:'unavailable'});
 release();await until(()=>!a.observeCleanup().pending);
 assert.equal(f.reads.length,1);assert.equal(f.closes.length,1);
});

test('actual blocked initial scope is included in deadline and never starts filesystem work',linuxOnly,async()=>{
 const f=fixture();f.card(0);const selected=owner();
 let scopes=0,timers=0;
 const a=action(f,{current:()=>{
   if(++scopes===1)Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,DEADLINE_MS+100);
   return selected;
 },schedule:(fn,ms)=>{timers++;return setTimeout(fn,ms);}});
 const start=performance.now();
 assert.deepEqual(await a.read(),{status:'unavailable'});
 assert(performance.now()-start>=DEADLINE_MS);
 assert.equal(scopes,1);assert.equal(timers,0);
 assert.deepEqual(f.probes,[]);assert.deepEqual(f.opens,[]);assert.deepEqual(f.reads,[]);
 assert.deepEqual(a.observeCleanup(),{active:false,pending:false,failed:false});
});
test('initial scope consumes timer budget; expired subsequent scope and cancellation cannot start I/O',linuxOnly,async()=>{
 for(const mode of ['after-admission','cancel','rollback']){
   const f=fixture();f.card(0);const selected=owner();
   let now=100,scopes=0,timers=0,a;
   a=action(f,{mono:()=>now,current:()=>{
     if(++scopes===1){
       if(mode==='cancel')a.clear();
       else now+=mode==='rollback'?-1:400;
     }else if(mode==='after-admission')now+=1100;
     return selected;
   },schedule:(_fn,ms)=>{timers++;assert.equal(ms,1100);return 1;},unschedule:()=>{}});
   assert.deepEqual(await a.read(),{status:'unavailable'});
   assert.equal(timers,mode==='after-admission'?1:0);
   assert.deepEqual(f.probes,[]);assert.deepEqual(f.opens,[]);assert.deepEqual(f.reads,[]);
   assert.deepEqual(a.observeCleanup(),{active:false,pending:false,failed:false});
 }
});
