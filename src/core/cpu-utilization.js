'use strict';
// Explicit aggregate local CPU utilization from two cumulative OS snapshots.
// No CPU model, speed, identity, per-thread data, filesystem or network.
const {performance}=require('node:perf_hooks');
const SAMPLE_MS=250,MIN_MS=200,MAX_MS=2000,MAX_CPUS=10000;
const FIELDS=Object.freeze(['user','nice','sys','idle','irq']);
const no=()=>({status:'unavailable'});
const counter=n=>Number.isSafeInteger(n)&&n>=0;
const clock=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=Number.MAX_SAFE_INTEGER;
const ref=x=>x!==null&&(typeof x==='object'||typeof x==='function');
const validScope=s=>s&&typeof s.organizationId==='string'&&s.organizationId.length>0&&typeof s.worldId==='string'&&s.worldId.length>0&&ref(s.owner)&&ref(s.instance);
const same=(a,b)=>validScope(a)&&validScope(b)&&a.organizationId===b.organizationId&&a.worldId===b.worldId&&a.owner===b.owner&&a.instance===b.instance;
function snapshot(os){
  const cpus=os.cpus();
  if(!Array.isArray(cpus)||cpus.length===0||cpus.length>MAX_CPUS)throw Error('CPU sample unavailable.');
  // Copy only the five cumulative time values. Models, speeds and other
  // fields are neither accessed nor retained, even in the privileged sample.
  return Array.from(cpus,cpu=>{
    const times=cpu?.times;
    if(!times||typeof times!=='object')throw Error('CPU sample unavailable.');
    return FIELDS.map(key=>{const v=times[key];if(!counter(v))throw Error('CPU sample unavailable.');return v;});
  });
}
function busyTenths(before,after){
  if(before.length!==after.length)return null;
  let total=0n,busy=0n;
  for(let i=0;i<before.length;i++)for(let j=0;j<FIELDS.length;j++){
    const delta=after[i][j]-before[i][j];
    if(!counter(delta))return null;
    total+=BigInt(delta);
    if(FIELDS[j]!=='idle')busy+=BigInt(delta);
  }
  if(total===0n)return null;
  return Number((busy*1000n+total/2n)/total);
}
// One process-owned sampler. The native caller supplies its own current scope
// resolver; IPC supplies no configuration, paths, clock, interval or counters.
function createHostCpuAction({os,current,mono=()=>performance.now(),wall=Date.now,schedule=setTimeout,unschedule=clearTimeout}){
  let slot=null;
  function settle(s,value=no()){
    if(slot!==s)return;
    slot=null;
    if(s.timer!==null){try{unschedule(s.timer);}catch{}s.timer=null;}
    s.scope=s.before=null;
    s.resolve(value);
  }
  function currentIs(s){return slot===s&&same(s.scope,current())&&slot===s;}
  function finish(s){
    if(slot!==s)return;
    try{
      if(!currentIs(s)){settle(s);return;}
      const ready=mono();
      if(!clock(ready)||ready-s.started<MIN_MS||ready-s.started>MAX_MS){settle(s);return;}
      const after=snapshot(os);
      const end=mono();
      if(!clock(end)||end<ready||end-s.started>MAX_MS||!currentIs(s)){settle(s);return;}
      const use=busyTenths(s.before,after), stamp=wall();
      if(use===null||!counter(stamp)||stamp>8640000000000000||!currentIs(s)){settle(s);return;}
      settle(s,{status:'measured',measuredAt:new Date(stamp).toISOString(),intervalMs:Math.round(end-s.started),busyTenths:use});
    }catch{settle(s);}
  }
  function read(...args){
    if(args.length!==0)throw Error('CPU measurement accepts no arguments.');
    if(slot)return Promise.resolve(no());
    return new Promise(resolve=>{
      const s={scope:null,before:null,started:null,timer:null,resolve};slot=s;
      try{
        const selected=current();
        if(slot!==s||!validScope(selected)){settle(s);return;}
        // Freeze the identity even if a caller-owned resolver reuses an object.
        s.scope={organizationId:selected.organizationId,worldId:selected.worldId,owner:selected.owner,instance:selected.instance};
        s.before=snapshot(os);
        s.started=mono();
        if(!clock(s.started)||!currentIs(s)){settle(s);return;}
        const timer=schedule(()=>finish(s),SAMPLE_MS);
        if(slot===s)s.timer=timer;else try{unschedule(timer);}catch{}
      }catch{settle(s);}
    });
  }
  return Object.freeze({read,clear:()=>{if(slot)settle(slot);}});
}
module.exports={createHostCpuAction,SAMPLE_MS,MIN_MS,MAX_MS};
