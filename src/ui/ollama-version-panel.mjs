// Explicit owner review and fixed one-shot local read. No model inventory or
// availability inferred from a reported version.
const uuid=x=>typeof x==='string'&&x.length===36&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const exact=(x,keys)=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Reflect.ownKeys(x).length===keys.length&&keys.every(k=>Object.hasOwn(Object.getOwnPropertyDescriptor(x,k)??{},'value'));
const versionOk=x=>typeof x==='string'&&x.length<=40&&/^(?:0|[1-9][0-9]{0,5})\.(?:0|[1-9][0-9]{0,5})\.(?:0|[1-9][0-9]{0,5})(?:-(?:alpha|beta|rc)(?:[.-]?(?:0|[1-9][0-9]{0,3}))?)?(?![\s\S])/.test(x);
export function ollamaVersionPanel({call,node,button,row,text,registerCleanup,isCurrent=()=>true,paused=false}){
 const wrapper=node('section',null,{'aria-label':'Local Ollama version check'}),status=node('p','Not checked. No local version request sent.',{role:'status','aria-live':'polite'}),result=node('div');
 let disposed=false,ticket=null,receipt=null,sequence=0,busy=false;
 const active=()=>!disposed&&wrapper.isConnected&&isCurrent();
 const controls=()=>{review.disabled=paused||busy||!!ticket;dispatch.disabled=paused||busy||!receipt;cancel.disabled=!ticket;};
 const warn='Cancellation not confirmed. No late version shown. Use Stop All to invalidate outstanding work.';
 function cancelRemote(t,notify=false,serial=sequence){
  if(!uuid(t))return;
  let timer;
  void Promise.race([Promise.resolve().then(()=>call('ollamaVersionCancel',{ticket:t})),new Promise(r=>{timer=setTimeout(()=>r(null),300);})]).then(r=>{
   if(!exact(r,['status','ticket'])||r.ticket!==t||!['cancel-requested','not-active'].includes(r.status)){if(notify&&active()&&serial===sequence)status.textContent=warn;}
  }).catch(()=>{if(notify&&active()&&serial===sequence)status.textContent=warn;}).finally(()=>clearTimeout(timer));
 }
 function invalidate(message,notify=false){
  const prior=ticket;ticket=receipt=null;busy=false;sequence++;result.replaceChildren();status.textContent=message;controls();cancelRemote(prior,notify,sequence);
 }
 const review=button('Review local Ollama version check',async()=>{
  if(!active()||paused||busy||ticket)return;
  result.replaceChildren();status.textContent='Waiting for native approval…';
  try{ticket=globalThis.crypto.randomUUID();}catch{status.textContent='Version review unavailable.';return;}
  if(!uuid(ticket)){ticket=null;status.textContent='Version review unavailable.';return;}
  const current=ticket,serial=++sequence;busy=true;controls();
  try{
   const r=await call('ollamaVersionReview',{ticket:current});
   if(!active()||serial!==sequence||ticket!==current){cancelRemote(current);return;}
   if(!exact(r,['status','ticket','receipt'])||r.status!=='approved-awaiting-dispatch'||r.ticket!==current||!uuid(r.receipt)){invalidate('Version review cancelled or unavailable. No request sent.');return;}
   receipt=r.receipt;status.textContent='Approved. Choose Read approved local version while this review remains open.';
  }catch{if(active()&&serial===sequence)invalidate('Version review unavailable. No request sent.');}
  finally{if(active()&&serial===sequence){busy=false;controls();}}
 });
 const dispatch=button('Read approved local version',async()=>{
  if(!active()||paused||busy||!ticket||!receipt)return;
  const current=ticket,approved=receipt,serial=++sequence;receipt=null;busy=true;status.textContent='Checking local version once; waiting for connection closure…';result.replaceChildren();controls();
  try{
   const r=await call('ollamaVersionDispatch',{ticket:current,receipt:approved});
   if(!active()||serial!==sequence||ticket!==current){cancelRemote(current);return;}
   if(!exact(r,['status','ticket','version','measuredAt'])||r.status!=='reported-closed'||r.ticket!==current||!versionOk(r.version)||typeof r.measuredAt!=='string'||new Date(r.measuredAt).toISOString()!==r.measuredAt){invalidate('Local version unavailable or unverified. No inference health assumed.');return;}
   ticket=null;busy=false;
   status.textContent='One version response received; local connection closed. '+new Date(r.measuredAt).toLocaleString()+'.';
   result.append(text('Endpoint-reported version: '+r.version),text('This does not authenticate Ollama, verify installed models, inference health, privacy or external relay behavior.',true));controls();
  }catch{if(active()&&serial===sequence)invalidate('Local version unavailable or unverified. No inference health assumed.');}
 });
 const cancel=button('Cancel local version review / read',()=>{if(active())invalidate('Cancellation requested. No version shown; connection closure may still be pending.',true);});
 wrapper.append(node('h3','Local Ollama version check'),text('Optional Model Lab diagnostic: fixed GET http://127.0.0.1:11434/api/version only after native approval and a separate read. No model, prompts, credentials, startup, polling or fallback. A local process can impersonate or relay this endpoint.',true),row(review,dispatch,cancel),status,result);
 if(paused)status.textContent='Dispatch stopped. No local version request sent.';
 controls();registerCleanup?.(()=>{if(disposed)return;disposed=true;invalidate('',false);});return wrapper;
}
