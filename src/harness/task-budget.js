'use strict';
// A per-task, durable limit on coordinator dispatch attempts. Reserve a slot before an
// adapter is invoked. A failed, stopped, interrupted or never-returned adapter call does
// not refund its slot: the harness cannot know whether a provider used resources. This is
// not a provider call bound (workers/providers can retry internally), token cap or dollar cap.
const { randomUUID } = require('node:crypto');
const BUDGET = Object.freeze({
  maxSteps: [12, 1, 100], maxTokens: [60000, 1000, 2000000], maxMs: [600000, 10000, 6 * 3600000], callTimeoutMs: [180000, 5000, 900000],
});
const KINDS = ['scripted','ollama','openai-compatible','magnitude','claude-code','worker'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MAX_HISTORY = 512;
const count = n => Number.isSafeInteger(n) && n >= 0;
const own = (x,k) => Object.hasOwn(x,k);
function validUsage(u) {
  return u && ['steps','tokensIn','tokensOut','ms'].every(k=>count(u[k])) && typeof u.estimated==='boolean'
    && count(u.tokensIn+u.tokensOut);
}
function validBudget(b) {
  return b && Object.keys(BUDGET).every(k=>count(b[k]) && b[k]>=BUDGET[k][1] && b[k]<=BUDGET[k][2]);
}
const unavailable = reason => ({ version: 1, available: false, reason, apiCost: null });

function inspectDispatch(h, task) {
  if(!validBudget(task.budget)||!validUsage(task.usage)) return unavailable('Task budget or recorded usage is invalid.');
  const rows=h.all(`SELECT type,data,agent_id FROM events WHERE task_id=? AND type IN ('step.dispatch','step.model')
    ORDER BY id LIMIT ?`,task.id,MAX_HISTORY+1);
  if(rows.length>MAX_HISTORY)return unavailable('Task dispatch history is too large to verify.');
  const reservations=new Set(), settled=new Set();
  let legacy=0, ordinal=0;
  for(const row of rows){
    let data;try{data=JSON.parse(row.data);}catch{return unavailable('Task dispatch history is invalid.');}
    if(!data||typeof data!=='object'||Array.isArray(data)||row.agent_id!==task.agentId)return unavailable('Task dispatch history is invalid.');
    if(row.type==='step.dispatch'){
      if(data.version!==1||typeof data.attemptId!=='string'||!UUID.test(data.attemptId)||reservations.has(data.attemptId)
          ||!count(data.ordinal)||data.ordinal<=ordinal||data.ordinal>task.budget.maxSteps
          ||!KINDS.includes(data.provider)||!count(data.timeoutMs)||data.timeoutMs<1||data.timeoutMs>task.budget.callTimeoutMs)
        return unavailable('Task dispatch history is invalid.');
      reservations.add(data.attemptId);ordinal=data.ordinal;
    }else{
      if(!own(data,'attemptId'))legacy++;
      else if(!reservations.has(data.attemptId)||settled.has(data.attemptId))return unavailable('Task dispatch result has no unique reservation.');
      else settled.add(data.attemptId);
    }
  }
  if(task.usage.steps<legacy+settled.size)return unavailable('Recorded step counts disagree with task dispatch history.');
  // Old versions have no dispatch reservations. Count their confirmed steps without inventing
  // old failed calls. Some old records have only an aggregate. A retained ordinal also provides
  // a floor if legacy history was incomplete. Never refund an unreturned new reservation.
  const legacySteps=Math.max(legacy,task.usage.steps-settled.size);
  const used=Math.max(ordinal,reservations.size+legacySteps);
  if(!count(used))return unavailable('Task dispatch history exceeds the exact integer range.');
  const nextTimeoutMs=used<task.budget.maxSteps && task.usage.tokensIn+task.usage.tokensOut<task.budget.maxTokens
    ? Math.max(0,Math.min(task.budget.callTimeoutMs,task.budget.maxMs-task.usage.ms)) : 0;
  const next={version:1,available:true,attemptLimit:task.budget.maxSteps,attemptsUsed:used,
    attemptsRemaining:Math.max(0,task.budget.maxSteps-used),recordedReplies:task.usage.steps,
    legacyRecordedSteps:legacySteps,unreturnedReservations:reservations.size-settled.size,nextTimeoutMs,apiCost:null};
  return { ...next, unresolved:new Set([...reservations].filter(id=>!settled.has(id))) };
}
function dispatchBudget(h,task){
  const {unresolved,...view}=inspectDispatch(h,task);
  return view;
}
function blocked(task,view){
  const b=task.budget,u=task.usage,tokens=u.tokensIn+u.tokensOut;
  if(view.attemptsUsed>=b.maxSteps)return {message:`Stopped at the step limit (${b.maxSteps} dispatch attempts; ${view.recordedReplies} recorded replies).`,event:{limit:'dispatch_attempts',used:view.attemptsUsed,max:b.maxSteps}};
  if(tokens>=b.maxTokens)return {message:`Stopped at the token budget (${tokens} of ${b.maxTokens}${u.estimated?', partly estimated':''}).`,event:{limit:'tokens',used:tokens,max:b.maxTokens}};
  if(u.ms>=b.maxMs)return {message:`Stopped at the time limit (${Math.round(b.maxMs/1000)} s of work).`,event:{limit:'time',used:u.ms,max:b.maxMs}};
  return null;
}
// Recheck under the same write lock as the reservation. The caller alone owns the runner's
// execution lock. A reserved slot might never reach an adapter if cancelled at this boundary;
// counting it conservatively is safer than asserting that no resources were used.
function reserveDispatch(h,taskId,provider){
  return h.events.transaction(()=>{
    const task=h.task(taskId);
    if(task.status!=='running')return {stale:true};
    if(!KINDS.includes(provider))return {reason:'Unknown provider; dispatch refused.'};
    const view=dispatchBudget(h,task);
    if(!view.available)return {reason:view.reason};
    const stop=blocked(task,view);if(stop)return {blocked:stop};
    const attemptId=randomUUID();
    h.events.append('step.dispatch',{version:1,attemptId,ordinal:view.attemptsUsed+1,provider,timeoutMs:view.nextTimeoutMs},{agentId:task.agentId,taskId});
    return {attemptId,timeoutMs:view.nextTimeoutMs};
  });
}
function assertReservation(h,task,attemptId){
  const state=inspectDispatch(h,task);
  if(task.status!=='running'||!state.available||!state.unresolved.has(attemptId))throw Error('Model reply has no open dispatch reservation.');
}
module.exports = { BUDGET, validUsage, dispatchBudget, reserveDispatch, assertReservation };
