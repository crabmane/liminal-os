'use strict';
// TRUSTED MAIN ONLY. The Hub exposes only scoped receipt operations.
// Dispatch uses the existing shared Council lease.
const {randomUUID}=require('node:crypto');
const {prepareLocalEmbedding,LIMIT}=require('./local-embedding-review');
const {localTag}=require('../core/ollama');
const {selectedSnippets}=require('./curtain-retrieval');
const {performance}=require('node:perf_hooks');
const {runSharedLocalReview}=require('./curtain-advisory');
const FAIL=()=>Error('Semantic memory review changed or unavailable.');
const id=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(x);
const exact=(x,keys)=>!!x&&typeof x==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(x))&&Reflect.ownKeys(x).length===keys.length&&keys.every(k=>Object.hasOwn(Object.getOwnPropertyDescriptor(x,k)??{},'value'));
const ref=x=>!!x&&(typeof x==='object'||typeof x==='function');
const same=(a,b)=>a&&b&&['worldId','instance','owner','harness','generation','organizationId','allowRun'].every(key=>a[key]===b[key]);
const DISPATCH_MS=5000,PREVIEW_MS=120000;
const hash=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
const bounded=(x,n)=>typeof x==='string'&&x.length<=n&&x.trim()!==''&&Buffer.byteLength(x)<=n;
function createArchivistSemanticPreparation({scope,confirm,requestImpl}={}){
  if(typeof scope!=='function'||typeof confirm!=='function')throw FAIL();
  let slot=null;
  function actual(){
    try{const s=scope();return s&&typeof s.worldId==='string'&&typeof s.organizationId==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(s.organizationId)&&ref(s.instance)&&ref(s.owner)&&ref(s.harness)&&s.harness.db.isOpen&&id(s.generation)&&s.allowRun===true?{...s}:null;}catch{return null;}
  }
  // Exact retired slot cleanup: callbacks may reenter and create another
  // review, so old cleanup must never clear the new slot.
  function clearHeld(h){
    if(slot!==h||!h)return false;
    slot=null;h.abort?.abort();const timer=h.timer;h.timer=null;h.timerToken=null;h.prepared=null;h.read=null;h.snapshot=null;
    if(timer)try{clearTimeout(timer);}catch{}
    return true;
  }
  const clear=()=>{clearHeld(slot);};
  function assertHeld(h,phase){if(slot!==h||h.phase!==phase)throw FAIL();}
  function clocks(h,phase){
    const check=()=>{if(h)assertHeld(h,phase);};
    check();const wall=Date.now();check();const elapsed=performance.now();check();const hr=process.hrtime.bigint();check();
    if(!Number.isSafeInteger(wall)||wall<0||wall>Number.MAX_SAFE_INTEGER-PREVIEW_MS||!Number.isFinite(elapsed)||elapsed<0||elapsed>Number.MAX_SAFE_INTEGER-PREVIEW_MS||
      typeof hr!=='bigint'||hr<0n)throw FAIL();
    return {wall,elapsed,hr};
  }
  function age(h,phase=h.phase){
    const now=clocks(h,phase),prev=h.last;
    if(now.wall<prev.wall||now.elapsed<prev.elapsed||now.hr<prev.hr)throw FAIL();
    h.last=now;
    const ms=Math.max(now.wall-h.started.wall,now.elapsed-h.started.elapsed,Number(now.hr-h.started.hr)/1000000);
    if(ms>=PREVIEW_MS)throw FAIL();
    if(phase==='approved-awaiting-lease'){
      const approved=h.approved;
      if(!approved||now.wall-approved.wall>=DISPATCH_MS||now.elapsed-approved.elapsed>=DISPATCH_MS||now.hr-approved.hr>=BigInt(DISPATCH_MS)*1000000n)throw FAIL();
    }
    assertHeld(h,phase);return ms;
  }
  function live(h,phase=h.phase){
    assertHeld(h,phase);
    const current=actual();
    // The scope callback may synchronously cancel/replace the exact review
    // while returning the old scope. Recheck slot and phase AFTER it returns.
    assertHeld(h,phase);if(!same(h.scope,current))throw FAIL();
    age(h,phase);assertHeld(h,phase);
  }
  function arm(h,ms,phase=h.phase){
    assertHeld(h,phase);
    if(h.timer){const old=h.timer;h.timer=null;h.timerToken=null;clearTimeout(old);assertHeld(h,phase);}
    const token={};h.timerToken=token;
    const timer=setTimeout(()=>{if(slot===h&&h.timerToken===token)clearHeld(h);},Math.max(1,Math.ceil(ms)));
    if(slot!==h||h.phase!==phase){try{clearTimeout(timer);}catch{}throw FAIL();}
    h.timer=timer;h.timer.unref?.();assertHeld(h,phase);
  }
  function prepare(input){
    const prior=slot;
    if(prior?.phase==='dispatching')throw FAIL();
    if(prior?.phase==='confirming'){
      try{live(prior,'confirming');}catch{clearHeld(prior);}
      if(slot)throw FAIL();
    }else if(prior)clearHeld(prior);
    if(slot)throw FAIL();
    // Reserve before calling native scope/clocks. A reentrant prepare or
    // explicit clear can retire this slot but cannot be overwritten by it.
    const held={scope:null,instanceToken:randomUUID(),ticket:randomUUID(),phase:'preparing',started:null,last:null,timer:null,timerToken:null};
    slot=held;
    try{
      if(!exact(input,['projectId','literalQuery','query','selected','model','digest','dimensions']))throw FAIL();
      // Structured references only. Capture them before calling the scope
      // getter; arbitrary existing IDs never become snippet authority.
      if((input.projectId!==null&&!id(input.projectId))||!bounded(input.literalQuery,480)||input.literalQuery.length>120||
        !bounded(input.query,LIMIT.queryBytes)||!localTag(input.model)||!hash(input.digest)||
        !Number.isInteger(input.dimensions)||input.dimensions<1||input.dimensions>LIMIT.dimensions||
        !Array.isArray(input.selected)||Object.getPrototypeOf(input.selected)!==Array.prototype||input.selected.length<1||input.selected.length>LIMIT.records||
        Reflect.ownKeys(input.selected).length!==input.selected.length+1||
        !Array.from({length:input.selected.length},(_,i)=>Object.hasOwn(Object.getOwnPropertyDescriptor(input.selected,String(i))??{},'value')).every(Boolean)||
        input.selected.some(r=>!exact(r,['id','version','sha256'])||!id(r.id)||!Number.isSafeInteger(r.version)||r.version<1||!hash(r.sha256)))throw FAIL();
      const checked=structuredClone(input);
      const started=clocks(held,'preparing');held.started=held.last=started;
      const s=actual();assertHeld(held,'preparing');if(!s)throw FAIL();held.scope=s;age(held,'preparing');
      const read=()=>{
        const phase=held.phase;live(held,phase);
        const records=selectedSnippets(s.harness,{projectId:checked.projectId,query:checked.literalQuery},checked.selected);
        live(held,phase);
        return {worldId:s.worldId,instance:held.instanceToken,generation:s.generation,projectId:checked.projectId,
          model:checked.model,digest:checked.digest,dimensions:checked.dimensions,query:checked.query,records};
      };
      const prepared=prepareLocalEmbedding(read);live(held,'preparing');
      held.prepared=prepared;held.read=read;
      held.snapshot=JSON.stringify(prepared.review.snapshot);
      held.phase='prepared';
      arm(held,PREVIEW_MS-age(held,'prepared'),'prepared');live(held,'prepared');
      // No raw body or snapshot is returned to the renderer. Exact preview is
      // available only from the native confirmation callback.
      return {ticket:held.ticket,status:'prepared-no-dispatch',worldId:s.worldId,projectId:checked.projectId,
        count:checked.selected.length,model:checked.model};
    }catch{clearHeld(held);throw FAIL();}
  }
  function revalidate(h,phase){
    live(h,phase);
    const data=h.read();assertHeld(h,phase);
    if(JSON.stringify(data)!==h.snapshot)throw FAIL();
    live(h,phase);
  }
  async function consent(ticket){
    const h=slot;
    if(!h||ticket!==h.ticket||h.phase!=='prepared')throw FAIL();
    h.phase='confirming';
    try{
      revalidate(h,'confirming');
      const approved=await confirm(Object.freeze({...h.prepared.review,organizationId:h.scope.organizationId}));
      revalidate(h,'confirming');
      if(approved!==true){clearHeld(h);return {ticket,status:'cancelled'};}
      const remaining=PREVIEW_MS-age(h,'confirming');
      h.phase='approved-awaiting-lease';h.approved=h.last;
      arm(h,Math.min(remaining,DISPATCH_MS),'approved-awaiting-lease');live(h,'approved-awaiting-lease');
      // Native consent sends nothing. Only a separate still-mounted dispatch
      // consumes this receipt through the shared model lease.
      return {ticket,status:h.phase};
    }catch{clearHeld(h);return {ticket,status:'stopped'};}
  }
  function cancel(ticket){
    // A late cancel from a retired selection cannot clear a newer review.
    if(!slot||ticket!==slot.ticket)return false;
    return clearHeld(slot);
  }
  function current(ticket){
    const h=slot;
    if(!h||ticket!==h.ticket||h.phase!=='approved-awaiting-lease')return false;
    try{
      revalidate(h,'approved-awaiting-lease');
      assertHeld(h,'approved-awaiting-lease');return true;
    }catch{clearHeld(h);return false;}
  }
  async function dispatch(ticket){
    const h=slot;if(!h||h.ticket!==ticket||h.phase!=='approved-awaiting-lease')throw FAIL();
    try{
      revalidate(h,'approved-awaiting-lease');assertHeld(h,'approved-awaiting-lease');
      const old=h.timer;h.timer=null;h.timerToken=null;if(old)clearTimeout(old);
      assertHeld(h,'approved-awaiting-lease');h.phase='dispatching';h.abort=new AbortController();
      const {generation,...scope}=h.scope;
      const prepared=h.prepared;
      const result=await runSharedLocalReview({scope,currentScope:()=>{live(h,'dispatching');const {generation,...current}=h.scope;return current;},signal:h.abort.signal,timeoutMs:30000,approved:true,mounted:true},
        ({signal,check,trackSettlement})=>prepared.run({approved:true,fingerprint:prepared.fingerprint},{signal,requestImpl,leaseCheck:check,trackSettlement}));
      revalidate(h,'dispatching');return {ticket,status:'complete',result};
    }catch{return {ticket,status:'stopped'};}
    finally{clearHeld(h);}
  }
  return Object.freeze({prepare,consent,cancel,clear,current,dispatch});
}
module.exports={createArchivistSemanticPreparation,DISPATCH_MS,PREVIEW_MS};
