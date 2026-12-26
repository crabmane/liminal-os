// Explicit owner review and one fixed local counts-only inventory read.
const uuid=x=>typeof x==='string'&&x.length===36&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const exact=(x,keys)=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Reflect.ownKeys(x).length===keys.length&&keys.every(k=>Object.hasOwn(Object.getOwnPropertyDescriptor(x,k)??{},'value'));
const count=(x,max)=>Number.isSafeInteger(x)&&x>=0&&x<=max&&!Object.is(x,-0);
function snapshotOk(x){
 return exact(x,['total','types','loadedModels','loadedInstances'])&&count(x.total,128)&&
  exact(x.types,['llm','embedding','decision'])&&Object.values(x.types).every(n=>count(n,128))&&
  x.types.llm+x.types.embedding+x.types.decision===x.total&&count(x.loadedModels,x.total)&&
  count(x.loadedInstances,256)&&x.loadedInstances>=x.loadedModels&&(!x.loadedModels?x.loadedInstances===0:true);
}
export function lmStudioInventoryPanel({call,node,button,row,text,registerCleanup,isCurrent=()=>true,paused=false}){
 const wrapper=node('section',null,{'aria-label':'Local LM Studio model counts'}),status=node('p','Not checked. No local model inventory request sent.',{role:'status','aria-live':'polite'}),result=node('div');
 let disposed=false,ticket=null,receipt=null,sequence=0,busy=false;
 const active=()=>!disposed&&wrapper.isConnected&&isCurrent();
 const controls=()=>{review.disabled=paused||busy||!!ticket;dispatch.disabled=paused||busy||!receipt;cancel.disabled=!ticket;};
 const warn='Cancellation not confirmed. No late model counts shown. Use Stop All to invalidate outstanding work.';
 function cancelRemote(t,notify=false,serial=sequence){
  if(!uuid(t))return;
  let timer;
  void Promise.race([Promise.resolve().then(()=>call('lmStudioInventoryCancel',{ticket:t})),new Promise(r=>{timer=setTimeout(()=>r(null),300);})]).then(r=>{
   if(!exact(r,['status','ticket'])||r.ticket!==t||!['cancel-requested','not-active'].includes(r.status)){if(notify&&active()&&serial===sequence)status.textContent=warn;}
  }).catch(()=>{if(notify&&active()&&serial===sequence)status.textContent=warn;}).finally(()=>clearTimeout(timer));
 }
 function invalidate(message,notify=false){
  const prior=ticket;ticket=receipt=null;busy=false;sequence++;result.replaceChildren();status.textContent=message;controls();cancelRemote(prior,notify,sequence);
 }
 const review=button('Review local LM Studio model counts',async()=>{
  if(!active()||paused||busy||ticket)return;
  result.replaceChildren();status.textContent='Waiting for native approval…';
  try{ticket=globalThis.crypto.randomUUID();}catch{status.textContent='Model count review unavailable.';return;}
  if(!uuid(ticket)){ticket=null;status.textContent='Model count review unavailable.';return;}
  const current=ticket,serial=++sequence;busy=true;controls();
  try{
   const r=await call('lmStudioInventoryReview',{ticket:current});
   if(!active()||serial!==sequence||ticket!==current){cancelRemote(current);return;}
   if(!exact(r,['status','ticket','receipt'])||r.status!=='approved-awaiting-dispatch'||r.ticket!==current||!uuid(r.receipt)){invalidate('Model count review cancelled or unavailable. No request sent.');return;}
   receipt=r.receipt;status.textContent='Approved. Choose Read approved LM Studio counts while this review remains open.';
  }catch{if(active()&&serial===sequence)invalidate('Model count review unavailable. No request sent.');}
  finally{if(active()&&serial===sequence){busy=false;controls();}}
 });
 const dispatch=button('Read approved LM Studio counts',async()=>{
  if(!active()||paused||busy||!ticket||!receipt)return;
  const current=ticket,approved=receipt,serial=++sequence;receipt=null;busy=true;status.textContent='Reading local model counts once; waiting for connection closure…';result.replaceChildren();controls();
  try{
   const r=await call('lmStudioInventoryDispatch',{ticket:current,receipt:approved});
   if(!active()||serial!==sequence||ticket!==current){cancelRemote(current);return;}
   if(!exact(r,['status','ticket','snapshot','measuredAt'])||r.status!=='reported-closed'||r.ticket!==current||!snapshotOk(r.snapshot)||typeof r.measuredAt!=='string'||new Date(r.measuredAt).toISOString()!==r.measuredAt){invalidate('Local model counts unavailable or unverified. No inference health assumed.');return;}
   ticket=null;busy=false;
   status.textContent='One counts response received; local connection closed. '+new Date(r.measuredAt).toLocaleString()+'.';
   const v=r.snapshot;
   result.append(text('Endpoint-reported available models: '+v.total),text('LLMs: '+v.types.llm+' · Embedding: '+v.types.embedding+' · Decision: '+v.types.decision),
    text('Models with loaded instances: '+v.loadedModels+' · Loaded instances: '+v.loadedInstances),
    text('Reported counts only. This does not authenticate LM Studio, verify local model files, inference health, privacy or external relay behavior.',true));controls();
  }catch{if(active()&&serial===sequence)invalidate('Local model counts unavailable or unverified. No inference health assumed.');}
 });
 const cancel=button('Cancel LM Studio review / read',()=>{if(active())invalidate('Cancellation requested. No model counts shown; connection closure may still be pending.',true);});
 wrapper.append(node('h3','Local LM Studio model counts'),text('Optional Model Lab diagnostic: fixed GET http://127.0.0.1:1234/api/v1/models only after native approval and a separate read. Counts only; no names, IDs, prompts, credentials, load/unload, startup, polling or fallback. Protected endpoints are unavailable; do not disable authentication. A local process can impersonate or relay this endpoint.',true),row(review,dispatch,cancel),status,result);
 if(paused)status.textContent='Dispatch stopped. No local model inventory request sent.';
 controls();registerCleanup?.(()=>{if(disposed)return;disposed=true;invalidate('',false);});return wrapper;
}
