#!/usr/bin/env node
'use strict';
// Deterministic simulation benchmark. No agent/model calls, no actual work records, no
// native render measurements. 24 profiles is the current StaffDesk project limit;
// larger counts are synthetic stress only, not supported product capacities.
//   node scripts/bench-colony.js [--quick]
const { Colony,step,rng,hash,TICK_MS,CATCH_UP }=require('../src/core/colony');
const {createHash}=require('node:crypto');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {performance}=require('node:perf_hooks');
const SUPPORTED=24,SIZES=[SUPPORTED,128,512],FACTIONS=['a','b','c','d','e','f'];
const JOBS=['archive','hydroponics','generator','workshop','auto'];
const ROLES=['Coordinator','Builder','Reviewer','Researcher'];
function makeState(count,seed=17){
  const random=rng(seed),crew=Array.from({length:count},(_,i)=>({
    id:'c'+i,label:'Synthetic '+i,faction:i%13===0?null:FACTIONS[i%FACTIONS.length],working:i%17===0,
    role:ROLES[i%ROLES.length],job:JOBS[i%JOBS.length],
    energy:Math.floor(random()*90)+10,mood:i%11===0?14.8:random()*100,social:Math.floor(random()*100),
    duty:i%7===0?'rest':'job',
  }));
  const factions=Object.fromEntries(FACTIONS.map(x=>[x,'Fixture faction '+x])),relations={};
  for(let i=0;i<FACTIONS.length;i++)for(let j=i+1;j<FACTIONS.length;j++)
    relations[FACTIONS[i]+'|'+FACTIONS[j]]=Math.floor(random()*201)-100+0.125;
  return {tick:0,res:{rations:40,power:40,parts:6},crew,relations,factions};
}
function digest(value){return createHash('sha256').update(JSON.stringify(value)).digest('hex');}
function runSteps(s,ticks=CATCH_UP){
  const events=[];
  for(let i=0;i<ticks;i++)events.push(...step(s,rng(hash('fixture:'+s.tick))));
  return {s,events};
}
const round=x=>Math.round(x*1000)/1000;
const stats=values=>{const s=[...values].sort((a,b)=>a-b);return {median:round(s[Math.floor(s.length/2)]),min:round(s[0]),max:round(s[s.length-1])};};
function measure(n,prepare,run){
  // setup excluded; actual deterministic result is checked between measured samples.
  const warm=prepare();run(warm);
  const wall=[],cpu=[];let sha=null;
  for(let i=0;i<n;i++){
    const fixture=prepare(),c=process.cpuUsage(),t=performance.now(),result=run(fixture);
    wall.push(performance.now()-t);const used=process.cpuUsage(c);cpu.push((used.user+used.system)/1000);
    const check=digest(result);if(sha!==null&&check!==sha)throw Error('Nondeterministic benchmark result.');sha=check;
  }
  return {samples:n,wallMs:stats(wall),cpuMs:stats(cpu),sha256:sha};
}
function settleBenchmark(n){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-sim-bench-')),roster={profiles:Array.from({length:SUPPORTED},(_,i)=>({
    id:'fixture-'+i,label:'Synthetic '+i,role:ROLES[i%ROLES.length]})),sessions:[],receipts:[]};
  const wall=[],cpu=[];let sha=null;
  try{
    for(let i=-1;i<n;i++){
      let now=1e12;
      const col=new Colony(path.join(root,'fixture-'+i),{now:()=>now});
      try{
        col.sync('fixture-project',roster);
        // Includes actual SQLite reads and writes; exercises the production catch-up cap.
        now+=TICK_MS*5000;
        const c=process.cpuUsage(),t=performance.now(),v=col.sync('fixture-project',roster),elapsed=performance.now()-t,used=process.cpuUsage(c);
        if(v.tick!==CATCH_UP||col.sync('fixture-project',roster).tick!==CATCH_UP)throw Error('Catch-up cap changed.');
        const check=digest(v);
        if(sha!==null&&check!==sha)throw Error('Nondeterministic persisted simulation.');
        sha=check;if(i>=0){wall.push(elapsed);cpu.push((used.user+used.system)/1000);}
      }finally{col.close();}
    }
    return {profiles:SUPPORTED,ticks:CATCH_UP,elapsedTicks:5000,samples:n,wallMs:stats(wall),cpuMs:stats(cpu),sha256:sha};
  }finally{fs.rmSync(root,{recursive:true,force:true});}
}
function main(){
  if(process.argv.slice(2).some(x=>x!=='--quick'))throw Error('Usage: node scripts/bench-colony.js [--quick]');
  const quick=process.argv.includes('--quick'),n=quick?3:7,cpus=os.cpus(),result={
    measurement:'SYNTHETIC SIMULATION, NO MODELS, NO NATIVE RENDERING',
    machine:{cpu:cpus[0]?.model??'unknown',visibleLogicalCpus:os.availableParallelism(),reportedMemoryGiB:round(os.totalmem()/2**30),node:process.version,platform:process.platform+'-'+process.arch},
    limits:{profilesPerStaffProject:SUPPORTED,maxFactions:FACTIONS.length,catchUpTicks:CATCH_UP,tickMs:TICK_MS,syntheticStressProfiles:SIZES.filter(x=>x>SUPPORTED)},
    pureStep:SIZES.map(profiles=>({profiles,ticks:CATCH_UP,supportedRosterSize:profiles<=SUPPORTED,...measure(n,()=>makeState(profiles),s=>runSteps(s))})),
    settle:settleBenchmark(n),
  };
  result.processRssMiB=round(process.memoryUsage().rss/2**20);
  console.log(JSON.stringify(result,null,2));
}
if(require.main===module)main();
module.exports={makeState,runSteps,digest};
