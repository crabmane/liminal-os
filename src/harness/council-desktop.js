'use strict';
// Owner-only bridge for the already-open Harness. Native consent and
// dispatch are separate exact-ticket operations: a detached renderer
// cannot auto-dispatch a late affirmative native dialog result.
const {randomUUID}=require('node:crypto');
const {performance}=require('node:perf_hooks');
const {createCouncilAdvisory,advisoryRoster,isAdvisoryScope}=require('./curtain-advisory');
const fail=()=>Error('Local advisory review changed or unavailable. Load a fresh roster.');
const equal=(a,b)=>!!a&&!!b&&['organizationId','worldId','owner','instance','harness','allowRun'].every(k=>a[k]===b[k]);
const id=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(x)&&x.length===36;
const DISPATCH_MS=5000,TERMINAL_CAP=32;
function createCouncilDesktop({scope,confirm,confirmExternal,confirmSynthesis,readEnv}={}){
  if(typeof scope!=='function')throw fail();
  const actual=()=>{try{const s=scope();return isAdvisoryScope(s)?{...s}:null;}catch{return null;}};
  const core=createCouncilAdvisory({scope:actual,...(readEnv?{readEnv}:{})});
  let panel=null,held=null,pending=null;
  function clearTimer(slot){if(slot?.timer!==undefined){clearTimeout(slot.timer);slot.timer=undefined;}}
  function clear(){clearTimer(pending);panel=held=pending=null;core.clear();}
  function remember(p,t,status){
    if(panel!==p)return;
    if(p.terminal.size>=TERMINAL_CAP&&!p.terminal.has(t))p.terminal.delete(p.terminal.keys().next().value);
    p.terminal.set(t,status);
  }
  function exactPanel(worldId,token){
    const s=actual();
    if(panel&&!equal(s,panel.scope))clear();
    if(!panel||worldId!==panel.scope.worldId||token!==panel.token)throw fail();
    return panel;
  }
  const envelope=(p,t,result)=>({worldId:p.scope.worldId,scope:p.token,ticket:t,...result});
  const refused=()=>({status:'stopped',responses:[],attempted:0});
  function list(){
    const s=actual();
    if(!s){clear();return {reason:'Open this world’s Harness and resume dispatch before reviewing a local advisory. No runtime was started.'};}
    if(panel&&!equal(s,panel.scope))clear();
    if(pending)throw fail();
    clear();panel={scope:s,token:randomUUID(),terminal:new Map()};
    return {worldId:s.worldId,scope:panel.token,...advisoryRoster(s.harness)};
  }
  function preview(worldId,token,input){
    const p=exactPanel(worldId,token);if(pending)throw fail();
    if(held?.panel===p)remember(p,held.ticket,'not-active');
    held=null;p.sourceRunId=null;
    const v=core.preview(p.scope,input);held={panel:p,ticket:v.ticket,view:v};
    return {worldId,scope:token,...structuredClone(v)};
  }
  function synthesisPreview(worldId,token,input){
    const p=exactPanel(worldId,token);if(pending||!p.sourceRunId||input?.sourceRunId!==p.sourceRunId)throw fail();
    if(held?.panel===p)remember(p,held.ticket,'not-active');
    held=null;const v=core.synthesisPreview(p.scope,input);
    held={panel:p,ticket:v.ticket,view:v,synthesis:true};return {worldId,scope:token,...structuredClone(v)};
  }
  function retire(slot,status='not-active'){
    if(pending!==slot)return;
    clearTimer(slot);pending=null;remember(slot.panel,slot.ticket,status);
  }
  async function run(worldId,token,ticket){
    const p=exactPanel(worldId,token),h=held;
    if(pending||!h||h.panel!==p||!id(ticket)||ticket!==h.ticket)throw fail();
    held=null;const slot={panel:p,ticket,phase:'confirming',synthesis:h.synthesis===true};pending=slot;
    try{
      const approve=slot.synthesis?confirmSynthesis:confirm;
      const approved=typeof approve==='function'&&await approve(structuredClone({...h.view,organizationId:p.scope.organizationId,worldId:p.scope.worldId}));
      if(pending!==slot||panel!==p)return envelope(p,ticket,refused());
      if(!equal(p.scope,actual())){clear();return envelope(p,ticket,refused());}
      if(approved!==true){core.clear();return envelope(p,ticket,{status:'cancelled',responses:[],attempted:0});}
      // No provider call here. The still-mounted exact panel must receive
      // this one-use consent receipt and request dispatch separately.
      if(slot.synthesis)core.synthesisRevalidate(p.scope,ticket);else core.revalidate(p.scope,ticket);
      if(!slot.synthesis&&h.view.requiresExternalApproval){
        const external=typeof confirmExternal==='function'&&await confirmExternal(structuredClone({...h.view,organizationId:p.scope.organizationId,worldId:p.scope.worldId}));
        if(pending!==slot||panel!==p)return envelope(p,ticket,refused());
        if(!equal(p.scope,actual())){clear();return envelope(p,ticket,refused());}
        if(external!==true){core.clear();return envelope(p,ticket,{status:'cancelled',responses:[],attempted:0});}
        core.revalidate(p.scope,ticket);slot.approvedExternal=true;
      }
      slot.wall=Date.now();slot.elapsed=performance.now();slot.hr=process.hrtime.bigint();
      if(!Number.isSafeInteger(slot.wall)||slot.wall<0||!Number.isFinite(slot.elapsed)||slot.elapsed<0||typeof slot.hr!=='bigint'||slot.hr<0n)throw fail();
      slot.phase='approved';
      slot.timer=setTimeout(()=>{
        if(pending===slot&&slot.phase==='approved'){core.clear();retire(slot);}
      },DISPATCH_MS);slot.timer?.unref?.();
      return envelope(p,ticket,{status:'approved-awaiting-dispatch',responses:[],attempted:0});
    }catch{
      if(pending===slot){core.clear();retire(slot);}return envelope(p,ticket,refused());
    }finally{if(pending===slot&&slot.phase==='confirming')retire(slot);}
  }
  async function dispatch(worldId,token,ticket){
    const p=exactPanel(worldId,token),slot=pending;
    if(!slot||slot.panel!==p||slot.phase!=='approved'||!id(ticket)||ticket!==slot.ticket)throw fail();
    try{
      const wall=Date.now(),elapsed=performance.now(),hr=process.hrtime.bigint();
      if(!Number.isSafeInteger(wall)||wall<slot.wall||wall-slot.wall>=DISPATCH_MS||
        !Number.isFinite(elapsed)||elapsed<slot.elapsed||elapsed-slot.elapsed>=DISPATCH_MS||
        typeof hr!=='bigint'||hr<slot.hr||hr-slot.hr>=BigInt(DISPATCH_MS)*1000000n)throw fail();
      clearTimer(slot);slot.phase='dispatching';
      const result=slot.synthesis?await core.synthesisRun(p.scope,{ticket,approved:true,approvedLocalData:true}):await core.run(p.scope,{ticket,approved:true,...(slot.approvedExternal===true?{approvedExternal:true}:{})});
      if(pending!==slot||panel!==p)return envelope(p,ticket,refused());
      if(!equal(p.scope,actual())){clear();return envelope(p,ticket,refused());}
      p.sourceRunId=slot.synthesis?null:result.sourceRunId??null;
      return envelope(p,ticket,result);
    }catch{
      if(pending===slot)core.clear();return envelope(p,ticket,refused());
    }finally{retire(slot);}
  }
  function cancel(worldId,token,ticket){
    const p=exactPanel(worldId,token);
    if(!id(ticket))throw fail();
    if((held?.panel===p&&held.ticket===ticket)||(pending?.panel===p&&pending.ticket===ticket)||p.sourceRunId===ticket){
      clearTimer(pending);held=pending=null;p.sourceRunId=null;core.clear();remember(p,ticket,'cancel-requested');
      return {worldId,scope:token,ticket,status:'cancel-requested'};
    }
    // Idempotent acknowledgment only of exact known terminal ticket; never
    // touch the newer pending/held review on a retry or late cancellation.
    const terminal=p.terminal.get(ticket);
    if(terminal)return {worldId,scope:token,ticket,status:terminal};
    throw fail();
  }
  const args=(a,n)=>{if(a.length!==n)throw fail();};
  return Object.freeze({clear,actions:Object.freeze({
    harnessAdvisoryList:(...a)=>{args(a,0);return list();},
    harnessAdvisoryPreview:(...a)=>{args(a,3);return preview(...a);},
    harnessAdvisorySynthesisPreview:(...a)=>{args(a,3);return synthesisPreview(...a);},
    harnessAdvisoryRun:(...a)=>{args(a,3);return run(...a);},
    harnessAdvisoryDispatch:(...a)=>{args(a,3);return dispatch(...a);},
    harnessAdvisoryCancel:(...a)=>{args(a,3);return cancel(...a);}
  })});
}
module.exports={createCouncilDesktop};
