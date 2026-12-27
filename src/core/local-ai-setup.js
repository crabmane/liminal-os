'use strict';
// Conservative, local-only advisory estimates. Disk bytes are not measured
// runtime memory. No adapter or GPU acceleration is inferred from its name.
const MiB=1024*1024;
const TASKS=Object.freeze(['conversation','coding','summary','agents']);
const PREFERENCES=Object.freeze(['responsive','balanced','quality']);
const PROBES=Object.freeze({
  conversation:Object.freeze({prompt:'Reply with exactly the single word READY.',expected:'READY'}),
  coding:Object.freeze({prompt:'For a zero-based array of length n, which comparison keeps i in bounds: i < n or i <= n? Reply with exactly < or <=.',expected:'<'}),
  summary:Object.freeze({prompt:'Fictional example: a team agreed to meet on Tuesday. On which day? Reply with exactly the day name.',expected:'Tuesday'}),
});
const OPTIONS=Object.freeze({temperature:0,num_ctx:2048,num_predict:32});
const SYSTEM='This is a synthetic local setup test. Do not use tools. Return only the requested short answer.';
function choices(input){
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==3||
    !Object.hasOwn(input,'task')||!Object.hasOwn(input,'preference')||!Object.hasOwn(input,'gaming')||
    !TASKS.includes(input.task)||!PREFERENCES.includes(input.preference)||typeof input.gaming!=='boolean')throw Error('Choose a supported setup job and resource preference.');
  return {task:input.task,preference:input.preference,gaming:input.gaming};
}
const positiveInt=n=>Number.isSafeInteger(n)&&n>0?n:null;
const nonnegative=n=>Number.isSafeInteger(n)&&n>=0;
const bytesToMB=n=>nonnegative(n)?Math.floor(n/MiB):null;
function hardware(os){
  const platform=os.platform(),arch=os.arch();
  const totalMB=positiveInt(bytesToMB(os.totalmem())), freeMB=bytesToMB(os.freemem());
  return {platform:['win32','darwin','linux','freebsd','openbsd','aix','sunos'].includes(platform)?platform:'unknown',
    arch:['x64','arm64','arm','ia32','riscv64','ppc','ppc64','s390x','loong64','mips','mipsel'].includes(arch)?arch:'unknown',
    cpus:positiveInt(os.availableParallelism?.()),totalMB,freeMB:totalMB!==null&&freeMB!==null&&freeMB<=totalMB?freeMB:null,
    gpu:'unknown',acceleration:'unverified',vramMB:null,freeStorageMB:null};
}
function memoryBudget(machine,gaming){
  if(!machine||!positiveInt(machine.totalMB)||!nonnegative(machine.freeMB)||machine.freeMB>machine.totalMB)return null;
  // Use one host-memory budget even on unified-memory systems. Dedicated GPU
  // memory/placement is not verified, so never add any to this estimate.
  const reserveMB=Math.max(gaming?2048:1024,Math.ceil(machine.totalMB*(gaming?0.40:0.25)));
  return {reserveMB,budgetMB:Math.max(0,machine.freeMB-reserveMB)};
}
function estimate(sizeBytes){
  if(!positiveInt(sizeBytes))return null;
  const weightsMB=Math.ceil(sizeBytes/MiB);
  // Deliberately cautious heuristic for a single request at 2K context.
  // No architecture-specific KV size or runtime measurements are asserted.
  return {weightsMB,lowerMB:Math.ceil(weightsMB*1.2)+512,upperMB:Math.ceil(weightsMB*1.5)+1024};
}
function recommend(machine,models,settings){
  const input=choices(settings), budget=memoryBudget(machine,input.gaming);
  const candidates=models.map(m=>{
    const memory=estimate(m.sizeBytes);
    const fit=!memory||!budget?'unknown':memory.upperMB<=budget.budgetMB?'estimated-fit':'over-budget';
    return {...m,memory,fit};
  }).sort((a,b)=>(a.memory?.upperMB??Infinity)-(b.memory?.upperMB??Infinity)||
    (a.name<b.name?-1:a.name>b.name?1:0));
  const eligible=input.task==='agents'?[]:candidates.filter(m=>m.fit==='estimated-fit');
  // Without measured latency or task-quality evidence, all preferences use
  // the same stable, smallest-estimated-footprint ordering. No claims about
  // model quality from size, tag or GPU name.
  return {...input,budget,candidates,recommended:eligible[0]?.name??null,
    alternative:eligible[1]?.name??null,context:OPTIONS.num_ctx,concurrency:1};
}
module.exports={TASKS,PREFERENCES,PROBES,OPTIONS,SYSTEM,choices,hardware,memoryBudget,estimate,recommend};
