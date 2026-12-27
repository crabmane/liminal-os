'use strict';
// Owner-visible, read-only review. No model is queried, started, changed or selected for execution.
const providers=require('./providers'),{modelUsage}=require('./model-usage'),{providerDigest}=require('./knowledge'),{redact}=require('./tools');
const {plannedCost}=require('../core/model-cost.mjs');
const {types:{isProxy}}=require('node:util');
const {routingPolicy,modelReviewOrder,assessRouting}=require('../core/model-routing.mjs');
const MAX_AGENTS=100,MAX_COMPARE=8,MAX_TOKENS=10000000;
const keys=(o,k)=>o&&typeof o==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(o))&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const safeModel=s=>typeof s==='string'&&s.length<=120&&/^[a-zA-Z0-9][a-zA-Z0-9._:/-]*(?![\s\S])/.test(s)&&redact(s)===s&&!s.includes(':/')&&!s.split('/').includes('..')?s:null;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
function describe(h,id){
  if(typeof id!=='string'||!UUID.test(id))throw Error('Choose an active employee in this world.');
  const agent=h.activeAgent(id);
  let c;try{c=providers.validate(agent.provider);}catch{throw Error('Employee model configuration is invalid. Review it in Command Mode.');}
  const base=providers.base(c),scripted=base.kind==='scripted';
  const route=scripted?(c.kind==='worker'?'scripted-worker':'scripted'):c.kind==='worker'?'worker':base.kind==='claude-code'?'claude':base.kind==='openai-compatible'&&base.remote?'remote-http':'loopback';
  // No endpoint, worker identity, key environment variable, script, or raw label.
  return {id:agent.id,name:redact(agent.name),provider:base.kind,model:scripted?null:safeModel(base.model),route,scripted,
    configRevision:providerDigest(c),capability:'unknown',availability:'unknown'};
}
function modelLabRoster(h){
  const ids=h.all('SELECT id FROM agents WHERE fired_at IS NULL ORDER BY created_at,id LIMIT ?',MAX_AGENTS+1);
  const candidates=[];let invalid=0;
  for(const r of ids.slice(0,MAX_AGENTS)){try{candidates.push(describe(h,r.id));}catch{invalid++;}}
  const usage=modelUsage(h);
  return {candidates,omitted:ids.length>MAX_AGENTS,invalid,usage};
}
// Contextual requests are data-only. Never trigger accessors or Proxy traps,
// and take a single bounded immutable copy before any scope or database callback.
const invalidRouting=()=>Error('Invalid contextual routing request.');
const routingSnapshots=new WeakSet();
function isRoutingRequest(input){
  if(isProxy(input))throw invalidRouting();
  return !!input&&['object','function'].includes(typeof input)&&Object.hasOwn(input,'policy');
}
function ownRoutingData(value,names){
  if(!value||typeof value!=='object'||isProxy(value)||![Object.prototype,null].includes(Object.getPrototypeOf(value))||
     Reflect.ownKeys(value).length!==names.length)throw invalidRouting();
  const values={};
  for(const name of names){
    const d=Object.getOwnPropertyDescriptor(value,name);
    if(!d||!d.enumerable||!Object.hasOwn(d,'value'))throw invalidRouting();
    values[name]=d.value;
  }
  return values;
}
function routingRows(value){
  if(isProxy(value)||!Array.isArray(value)||Object.getPrototypeOf(value)!==Array.prototype)throw invalidRouting();
  const length=Object.getOwnPropertyDescriptor(value,'length')?.value;
  if(!Number.isSafeInteger(length)||length<1||length>MAX_COMPARE||Reflect.ownKeys(value).length!==length+1)throw invalidRouting();
  const rows=[],seen=new Set();
  for(let i=0;i<length;i++){
    const d=Object.getOwnPropertyDescriptor(value,String(i));
    if(!d||!d.enumerable||!Object.hasOwn(d,'value'))throw invalidRouting();
    const row=ownRoutingData(d.value,['agentId','configRevision','inputRate','outputRate']);
    if(typeof row.agentId!=='string'||!UUID.test(row.agentId)||seen.has(row.agentId)||
       typeof row.configRevision!=='string'||!(/^[a-f0-9]{64}$/).test(row.configRevision)||
       ![row.inputRate,row.outputRate].every(s=>typeof s==='string'&&s.length<=13))throw invalidRouting();
    seen.add(row.agentId);
    rows.push(Object.freeze(row));
  }
  return Object.freeze(rows);
}
function snapshotRoutingInput(input){
  const q=ownRoutingData(input,['inputTokens','outputTokens','candidates','policy']);
  if(![q.inputTokens,q.outputTokens].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=MAX_TOKENS)||
     q.inputTokens+q.outputTokens===0||isProxy(q.policy))throw invalidRouting();
  const policy=routingPolicy(q.policy);
  if(!policy)throw invalidRouting();
  const candidates=routingRows(q.candidates);
  if(candidates.some(r=>(r.inputRate!==''||r.outputRate!=='')&&!plannedCost(q.inputTokens,q.outputTokens,r.inputRate,r.outputRate)))throw invalidRouting();
  const snapshot=Object.freeze({inputTokens:q.inputTokens,outputTokens:q.outputTokens,candidates,policy:Object.freeze(policy)});
  routingSnapshots.add(snapshot);
  return snapshot;
}
function compareModels(h,input){
  if(!isRoutingRequest(input)){
    // Preserve the legacy three-field comparison contract and response.
    if(!keys(input,['inputTokens','outputTokens','candidates'])||![input.inputTokens,input.outputTokens].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=MAX_TOKENS)||
       input.inputTokens+input.outputTokens===0||!Array.isArray(input.candidates)||!input.candidates.length||input.candidates.length>MAX_COMPARE)
      throw Error('Choose 1–8 employees and nonnegative whole token counts up to ten million; total must exceed zero.');
    return reviewComparison(h,input,null);
  }
  const q=routingSnapshots.has(input)?input:snapshotRoutingInput(input);
  if(!h?.db?.isOpen||h.db.isTransaction)throw Error('Model routing review unavailable. Reopen Model Research Laboratory.');
  h.db.exec('BEGIN');
  try{const result=reviewComparison(h,q,q.policy);h.db.exec('COMMIT');return result;}
  catch(error){try{h.db.exec('ROLLBACK');}catch{}throw error;}
}
function reviewComparison(h,input,policy){
  const seen=new Set(),review=[];
  for(const row of input.candidates){
    if(!keys(row,['agentId','configRevision','inputRate','outputRate'])||seen.has(row.agentId)||typeof row.inputRate!=='string'||typeof row.outputRate!=='string')throw Error('Invalid or repeated model candidate.');
    seen.add(row.agentId);
    const c=describe(h,row.agentId);
    if(row.configRevision!==c.configRevision)throw Error('Employee model changed. Reload Model Research Laboratory.');
    const supplied=row.inputRate!==''||row.outputRate!=='';
    const cost=supplied?plannedCost(input.inputTokens,input.outputTokens,row.inputRate,row.outputRate):null;
    if(supplied&&!cost)throw Error('Both rates must be blank or valid nonnegative decimal USD per million tokens (0–100000, six decimal places).');
    if(c.scripted&&supplied)throw Error('Scripted work is not AI inference; leave rates blank.');
    if(c.model===null&&supplied)throw Error('No safe exact model label is available; leave rates blank.');
    review.push({...c,estimate:!c.scripted&&cost?cost.usd:null,units:cost?.units??null});
  }
  // Loopback candidates first for review, NOT a claim of local processing/privacy.
  // Other routes are not ranked against each other by a made-up privacy metric.
  // Known estimated cost orders only candidates with the same route; otherwise
  // preserve a fixed route grouping solely for presentation.
  review.sort(modelReviewOrder);
  const result={inputTokens:input.inputTokens,outputTokens:input.outputTokens,candidates:review.map(({units,...c})=>c),actualCost:null,availabilityVerified:false};
  return policy?{...result,routing:assessRouting(review,policy)}:result;
}
module.exports={modelLabRoster,compareModels,isRoutingRequest,snapshotRoutingInput,MAX_AGENTS,MAX_COMPARE,MAX_TOKENS};
