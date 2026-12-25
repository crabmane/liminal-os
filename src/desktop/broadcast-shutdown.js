'use strict';
// Bounded normal-quit barrier. Close the authorization lane *before* clearing
// sessions; it remains closed across before/will-quit and Discord delays.
const {performance}=require('node:perf_hooks');
const LIMITS=Object.freeze({waitMs:10000,pollMs:50,polls:200});
function createBroadcastShutdown({clear,observe,warn,quit,now=()=>performance.now(),sleep=ms=>new Promise(r=>setTimeout(r,ms))}={}){
  if([clear,observe,warn,quit,now,sleep].some(f=>typeof f!=='function'))throw Error('Broadcast shutdown unavailable.');
  let closing=false,waiting=false,approved=null;
  const canBegin=()=>!closing;
  function evidence(){
    try{const s=observe();if(s&&['active','pending','failed'].every(k=>typeof s[k]==='boolean'))return {active:s.active,pending:s.pending,failed:s.failed};}catch{}
    return {active:false,pending:true,failed:true};
  }
  const clean=s=>!s.active&&!s.pending&&!s.failed;
  // Approval covers only the observed outstanding cleanup at the decision.
  // The closed lane prevents replacement work; newly worsened evidence must
  // return to the barrier, not inherit an earlier clean/uncertain approval.
  const covered=(s,a)=>!!a&&['active','pending','failed'].every(k=>!s[k]||a[k]);
  async function wait(){
    let s=evidence(),start=now();
    if(!Number.isFinite(start))return {active:s.active,pending:true,failed:true};
    for(let i=0;i<LIMITS.polls&&(s.active||s.pending);i++){
      const elapsed=now()-start;if(!Number.isFinite(elapsed)||elapsed<0||elapsed>=LIMITS.waitMs)break;
      await sleep(Math.min(LIMITS.pollMs,LIMITS.waitMs-elapsed));s=evidence();
    }
    return s;
  }
  function beforeQuit(event){
    closing=true;
    if(waiting){event.preventDefault();return false;}
    let clearFailed=false;try{clear();}catch{clearFailed=true;}
    const snapshot=()=>{const s=evidence();return {...s,failed:s.failed||clearFailed};};
    const initial=snapshot();
    if(clean(initial)){approved=initial;return true;}
    if(covered(initial,approved)){approved=initial;return true;}
    approved=null;event.preventDefault();waiting=true;
    void (async()=>{
      let final;try{final=await wait();}catch{final={active:false,pending:true,failed:true};}
      final={...final,failed:final.failed||clearFailed};
      if(!clean(final)){
        let proceed=false;try{proceed=await warn()===true;}catch{}
        if(!proceed){waiting=false;closing=false;approved=null;return;}
      }
      waiting=false;approved=final;
      // Recheck at the next beforeQuit even after explicit approval. If quit
      // itself throws, stay inert until another real quit/cancel decision.
      try{quit();}catch{approved=null;}
    })();
    return false;
  }
  function windowClose(event){
    closing=true;const s=evidence();
    // Keep the owner window alive for a cancel-default cleanup warning.
    if(!waiting&&(clean(s)||covered(s,approved)))return;
    event.preventDefault();if(!waiting)quit();
  }
  return Object.freeze({beforeQuit,windowClose,canBegin});
}
function observeBroadcastCleanup(...providers){
  const result={active:false,pending:false,failed:false};
  for(const p of providers){
    try{
      const s=p.observeCleanup();
      if(!s||!['active','pending','failed'].every(k=>typeof s[k]==='boolean'))throw Error('Unverified cleanup.');
      for(const k of Object.keys(result))result[k]=result[k]||s[k];
    }catch{result.pending=result.failed=true;}
  }
  return result;
}
module.exports={createBroadcastShutdown,observeBroadcastCleanup,LIMITS};
