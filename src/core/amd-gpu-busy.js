'use strict';
// Linux kernel AMDGPU sysfs busy/VRAM and procfs network counters only. No identity, device
// commands, arbitrary caller paths, telemetry daemon or background poll.
const fs=require('node:fs');
const path=require('node:path').posix;
const {performance}=require('node:perf_hooks');
const {readNetworkCounters}=require('./network-counters');
const SYS='/sys',DRM='/sys/class/drm',DEVICES='/sys/devices/',AMD='/sys/bus/pci/drivers/amdgpu';
const SYSFS_MAGIC=0x62656572n,MAX_ENTRIES=64,MAX_CARDS=8,MAX_PATH=2048,DEADLINE_MS=1500;
const fail=()=>Error('Local AMDGPU measurement unavailable.');
const MAX_BYTES=(1n<<64n)-1n;
const unavailable=()=>({status:'unavailable'});
const cardName=/^card(?:0|[1-9][0-9]{0,2})$/;
const linkText=/^[A-Za-z0-9_./:-]+$/;
const canonical=p=>typeof p==='string'&&p.length<=MAX_PATH&&p.startsWith('/sys/')&&linkText.test(p)&&path.normalize(p)===p;
const sameStat=(a,b)=>!!a&&!!b&&typeof a.dev==='bigint'&&typeof a.ino==='bigint'&&a.dev===b.dev&&a.ino===b.ino&&a.mode===b.mode&&a.nlink===b.nlink;
const absent=e=>e?.code==='ENOENT'||e?.code==='ENODEV';
const ref=x=>!!x&&(typeof x==='object'||typeof x==='function');
const validScope=s=>s&&typeof s.organizationId==='string'&&s.organizationId.length>0&&typeof s.worldId==='string'&&s.worldId.length>0&&ref(s.owner)&&ref(s.instance);
const sameScope=(a,b)=>validScope(a)&&validScope(b)&&a.organizationId===b.organizationId&&a.worldId===b.worldId&&a.owner===b.owner&&a.instance===b.instance;
const clock=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=Number.MAX_SAFE_INTEGER;

async function readMetric({io,check,cleanupFailure,kind}){
  // Every new operation is gated before AND after the await. Acquisition
  // assigns the handle before the post-await check, so cancellation cannot
  // strand it. Only required close calls remain allowed after cancellation.
  const step=async fn=>{check();const result=await fn();check();return result;};
  const lstat=p=>step(()=>io.lstat(p,{bigint:true}));
  const real=p=>step(()=>io.realpath(p));
  const magic=async p=>{const s=await step(()=>io.statfs(p,{bigint:true}));if(s?.type!==SYSFS_MAGIC)throw fail();};
  const root=await lstat(SYS);
  if(!root.isDirectory()||root.isSymbolicLink()||typeof root.dev!=='bigint'||await real(SYS)!==SYS)throw fail();
  await magic(SYS);
  const onRoot=s=>s&&s.dev===root.dev&&typeof s.ino==='bigint';
  const directory=async p=>{
    if(!canonical(p)||await real(p)!==p)throw fail();
    const s=await lstat(p);
    if(!onRoot(s)||!s.isDirectory()||s.isSymbolicLink())throw fail();
    await magic(p);
    return s;
  };
  const close=async h=>{try{await h.close();}catch{cleanupFailure();throw fail();}};
  const drm=await directory(DRM);
  const listCards=async()=>{
    let dir=null;const cards=[];
    try{
      check();dir=await io.opendir(DRM,{bufferSize:1});check();
      let entries=0;
      for(;;){
        const d=await step(()=>dir.read());
        if(d===null)break;
        if(++entries>MAX_ENTRIES||typeof d?.name!=='string')throw fail();
        if(!/^card[0-9]+$/.test(d.name))continue;
        if(!cardName.test(d.name)||cards.includes(d.name)||cards.length>=MAX_CARDS)throw fail();
        cards.push(d.name);
      }
    }finally{if(dir!==null)await close(dir);}
    if(!sameStat(drm,await directory(DRM)))throw fail();
    return cards.sort((a,b)=>Number(a.slice(4))-Number(b.slice(4)));
  };
  const cards=await listCards();
  const readings=[],devices=new Set();
  // Resolve metadata-only links through a syntactically checked target
  // before any reads, and confirm that the fixed link still resolves there.
  const link=async(p,allowed,optional=false)=>{
    let initial;
    try{initial=await lstat(p);}catch(e){if(optional&&absent(e))return null;throw e;}
    if(!onRoot(initial)||!initial.isSymbolicLink())throw fail();
    const raw=await step(()=>io.readlink(p));
    if(typeof raw!=='string'||!raw.length||raw.length>MAX_PATH||!linkText.test(raw))throw fail();
    const target=path.resolve(path.dirname(p),raw);
    if(!canonical(target)||!allowed(target)||await real(target)!==target||await real(p)!==target)throw fail();
    if(!sameStat(initial,await lstat(p)))throw fail();
    await directory(target);
    return target;
  };
  const readable=s=>onRoot(s)&&s.isFile()&&!s.isSymbolicLink()&&s.nlink===1n&&typeof s.mode==='bigint'&&(s.mode&0o222n)===0n;
  const flags=fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK;
  if(typeof fs.constants.O_NOFOLLOW!=='number'||typeof fs.constants.O_NONBLOCK!=='number')throw fail();
  for(const card of cards){
    const cardPath=DRM+'/'+card;
    const cardReal=await link(cardPath,p=>p.startsWith(DEVICES)&&p.endsWith('/drm/'+card));
    const device=path.dirname(path.dirname(cardReal));
    if(!device.startsWith(DEVICES))throw fail();
    const deviceLink=cardReal+'/device';
    if(await link(deviceLink,p=>p===device,true)===null)continue;
    const driverLink=device+'/driver';
    const driver=await link(driverLink,p=>/^\/sys\/bus\/[A-Za-z0-9_.:-]+\/drivers\/[A-Za-z0-9_.:-]+$/.test(p),true);
    if(driver!==AMD)continue;
    if(devices.has(device))throw fail();
    devices.add(device);
    const deviceIdentity=await directory(device),cardIdentity=await directory(cardReal);
    const sameDevice=async()=>{
      if(!sameStat(deviceIdentity,await directory(device))||!sameStat(cardIdentity,await directory(cardReal)))throw fail();
      if(await link(cardPath,p=>p===cardReal)!==cardReal||await link(deviceLink,p=>p===device)!==device||await link(driverLink,p=>p===AMD)!==AMD)throw fail();
    };
    // Only these fixed internal fields may reach the shared reader. The
    // renderer selects a distinct zero-argument action, never a path.
    const readAttribute=async(name)=>{
      const busy=name==='gpu_busy_percent';
      if(!busy&&name!=='mem_info_vram_total'&&name!=='mem_info_vram_used')throw fail();
      const attribute=device+'/'+name;
      let initial;
      try{initial=await lstat(attribute);}catch(e){if(absent(e))return null;throw e;}
      if(!readable(initial)||await real(attribute)!==attribute)throw fail();
      await magic(attribute);
      let handle=null;
      try{
        check();handle=await io.open(attribute,flags);check();
        const verified=await step(()=>handle.stat({bigint:true}));
        if(!readable(verified)||!sameStat(initial,verified)||!sameStat(verified,await lstat(attribute))||await real(attribute)!==attribute)throw fail();
        await magic(attribute);
        // Recheck the exact device/driver association before the read.
        await sameDevice();
        const buffer=Buffer.alloc(busy?5:22);
        const r=await step(()=>handle.read(buffer,0,buffer.length,0));
        if(!Number.isInteger(r?.bytesRead)||r.bytesRead<2||r.bytesRead>(busy?4:21))throw fail();
        const b=buffer.subarray(0,r.bytesRead);
        const body=b.toString('ascii');
        const format=busy?/^(?:0|[1-9][0-9]?|100)\n$/:/^(?:0|[1-9][0-9]{0,19})\n$/;
        if(!b.every(v=>v===10||v>=48&&v<=57)||body.indexOf('\n')!==body.length-1||!format.test(body))throw fail();
        const value=body.slice(0,-1);
        if(!busy&&BigInt(value)>MAX_BYTES)throw fail();
        const eof=await step(()=>handle.read(Buffer.alloc(1),0,1,r.bytesRead));
        if(eof?.bytesRead!==0||!sameStat(verified,await step(()=>handle.stat({bigint:true})))||!sameStat(verified,await lstat(attribute))||await real(attribute)!==attribute)throw fail();
        await magic(attribute);
        await sameDevice();
        return value;
      }finally{if(handle!==null)await close(handle);}
    };
    if(kind==='busy'){
      const value=await readAttribute('gpu_busy_percent');
      if(value!==null)readings.push(Number(value));
    }else if(kind==='vram'){
      const totalBytes=await readAttribute('mem_info_vram_total');
      const usedBytes=await readAttribute('mem_info_vram_used');
      if(totalBytes===null&&usedBytes===null)continue;
      if(totalBytes===null||usedBytes===null||BigInt(totalBytes)===0n||BigInt(usedBytes)>BigInt(totalBytes))throw fail();
      readings.push({totalBytes,usedBytes});
    }else throw fail();
  }
  if(JSON.stringify(await listCards())!==JSON.stringify(cards)||!sameStat(drm,await directory(DRM))||!sameStat(root,await lstat(SYS)))throw fail();
  await magic(SYS);
  if(!readings.length)throw fail();
  return readings;
}

// Process-owned one-shot lease shared by GPU, VRAM and network reads. Deadline/cancel resolves the user response,
// but does not discard an already-issued non-abortable kernel call. No new
// read until actual close/settlement; clean quit can observe pending cleanup.
function createAmdGpuBusyAction({current,platform=process.platform,io=fs.promises,mono=()=>performance.now(),wall=Date.now,schedule=setTimeout,unschedule=clearTimeout}){
  let slot=null,sticky=false;
  function deliver(s,value){
    if(s.delivered)return;
    s.delivered=true;
    if(s.timer!==null){try{unschedule(s.timer);}catch{sticky=true;}s.timer=null;}
    s.resolve(value);
  }
  function cancel(s=slot){
    if(!s||slot!==s)return;
    s.cancelled=true;deliver(s,unavailable());
  }
  function checkTime(s){
    if(slot!==s||s.cancelled||sticky)throw fail();
    const time=mono();
    if(!clock(time)||time<s.last||time-s.started>=DEADLINE_MS||slot!==s||s.cancelled||sticky)throw fail();
    s.last=time;
  }
  function check(s){
    checkTime(s);
    const selected=current();
    if(slot!==s||s.cancelled||!sameScope(s.scope,selected))throw fail();
    checkTime(s);
  }
  async function run(s){
    let result=unavailable();
    try{
      check(s);
      const context={io,check:()=>check(s),cleanupFailure:()=>{sticky=true;}};
      const values=s.kind==='network'?await readNetworkCounters(context):
        {readings:await readMetric({...context,kind:s.kind})};
      check(s);
      const stamp=wall();
      if(!Number.isSafeInteger(stamp)||stamp<0||stamp>8640000000000000)throw fail();
      check(s);
      result={status:'measured',measuredAt:new Date(stamp).toISOString(),...values};
    }catch{}
    finally{
      if(slot===s){
        if(!s.cancelled&&!sticky)deliver(s,result);else deliver(s,unavailable());
        s.scope=null;slot=null;
      }
    }
  }
  function measure(kind,args){
    if(args.length!==0)throw Error('Local device measurement accepts no arguments.');
    if(platform!=='linux'||slot||sticky)return Promise.resolve(unavailable());
    return new Promise(resolve=>{
      const s={scope:null,started:null,last:null,timer:null,resolve,delivered:false,cancelled:false,kind};slot=s;
      try{
        // Include initial native scope resolution in the response deadline.
        // A synchronously blocked event loop cannot deliver a timer, but
        // once it resumes, expired admission must not start filesystem I/O.
        const start=mono();
        if(slot!==s||s.cancelled||!clock(start))throw fail();
        s.started=s.last=start;
        const selected=current();
        if(slot!==s||s.cancelled||!validScope(selected))throw fail();
        s.scope={organizationId:selected.organizationId,worldId:selected.worldId,owner:selected.owner,instance:selected.instance};
        checkTime(s);
        const timer=schedule(()=>cancel(s),DEADLINE_MS-(s.last-s.started));
        if(!s.delivered)s.timer=timer;else unschedule(timer);
        void run(s);
      }catch{cancel(s);if(slot===s)slot=null;}
    });
  }
  return Object.freeze({read:(...args)=>measure('busy',args),readVram:(...args)=>measure('vram',args),
    readNetwork:(...args)=>measure('network',args),clear:()=>cancel(),observeCleanup:()=>({active:!!slot&&!slot.cancelled,pending:!!slot&&slot.cancelled,failed:sticky})});
}
module.exports={createAmdGpuBusyAction,SYSFS_MAGIC,DEADLINE_MS};
