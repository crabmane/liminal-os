// Explicit native approval, then explicit mounted one-use dispatch.
// No automatic reads, no raw Docker response or persistent state.
const states=['created','running','paused','restarting','removing','exited','dead'];
const uuid=x=>typeof x==='string'&&x.length===36&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const exact=(x,keys)=>!!x&&typeof x==='object'&&Reflect.ownKeys(x).length===keys.length&&keys.every(k=>Object.hasOwn(Object.getOwnPropertyDescriptor(x,k)??{},'value'));
const count=n=>Number.isSafeInteger(n)&&n>=0&&n<=256;
function measured(r,t){return exact(r,['status','ticket','measuredAt','total','states'])&&r.status==='measured'&&r.ticket===t&&typeof r.measuredAt==='string'&&Number.isFinite(Date.parse(r.measuredAt))&&new Date(r.measuredAt).toISOString()===r.measuredAt&&count(r.total)&&exact(r.states,states)&&states.every(k=>count(r.states[k]))&&states.reduce((n,k)=>n+r.states[k],0)===r.total;}
export function dockerInventoryPanel({call,node,button,row,text,box,registerCleanup,isCurrent=()=>true,platform,paused=false}){
 const wrapper=node('section',null,{'aria-label':'Local Docker inventory'}),status=node('p','Not measured. No Docker access requested.',{role:'status','aria-live':'polite'}),result=node('div');
 let disposed=false,ticket=null,receipt=null,sequence=0,busy=false;
 const active=()=>!disposed&&wrapper.isConnected&&isCurrent();
 const available=platform==='linux'&&!paused;
 const controls=()=>{review.disabled=!available||busy||!!ticket;dispatch.disabled=!available||busy||!receipt;cancel.disabled=!ticket;};
 const warn='Docker cancellation could not be confirmed. No late result is shown; use Stop All to invalidate outstanding work.';
 function cancelRemote(t,notify=false){
   if(!uuid(t))return;
   let timer;
   void Promise.race([Promise.resolve().then(()=>call('dockerInventoryCancel',{ticket:t})),new Promise(r=>{timer=setTimeout(()=>r(null),300);})]).then(reply=>{
     if(!exact(reply,['status','ticket'])||reply.ticket!==t||!['cancel-requested','not-active'].includes(reply.status)){if(notify&&active())status.textContent=warn;}
   }).catch(()=>{if(notify&&active())status.textContent=warn;}).finally(()=>clearTimeout(timer));
 }
 function invalidate(message,notify=false){const prior=ticket;ticket=receipt=null;busy=false;sequence++;result.replaceChildren();status.textContent=message;controls();cancelRemote(prior,notify);}
 const review=button('Review local Docker read',async()=>{
  if(!active()||!available||busy||ticket)return;
  result.replaceChildren();status.textContent='Waiting for native approval…';
  try{ticket=globalThis.crypto.randomUUID();}catch{status.textContent='Docker review unavailable.';return;}
  if(!uuid(ticket)){ticket=null;status.textContent='Docker review unavailable.';return;}
  const current=ticket,serial=++sequence;busy=true;controls();
  try{
   const r=await call('dockerInventoryReview',{ticket:current});
   if(!active()||serial!==sequence||ticket!==current){cancelRemote(current);return;}
   if(!exact(r,['status','ticket','receipt'])||r.status!=='approved-awaiting-dispatch'||r.ticket!==current||!uuid(r.receipt)){invalidate('Docker review cancelled or unavailable. No measurement was made.');return;}
   receipt=r.receipt;status.textContent='Approved. Choose Measure approved Docker snapshot while this review remains open.';
  }catch{if(active()&&serial===sequence)invalidate('Docker review unavailable. No measurement was made.');}
  finally{if(active()&&serial===sequence){busy=false;controls();}}
 });
 const dispatch=button('Measure approved Docker snapshot',async()=>{
  if(!active()||!available||busy||!ticket||!receipt)return;
  const current=ticket,approved=receipt,serial=++sequence;receipt=null;busy=true;status.textContent='Reading local Docker counts once…';result.replaceChildren();controls();
  try{
   const r=await call('dockerInventoryDispatch',{ticket:current,receipt:approved});
   if(!active()||serial!==sequence||ticket!==current){cancelRemote(current);return;}
   if(!measured(r,current)){invalidate('Docker measurement unavailable. No counts inferred.');return;}
   ticket=null;busy=false;status.textContent='Measured '+new Date(r.measuredAt).toLocaleTimeString()+' on this device. Snapshot, not live telemetry.';
   result.append(text('Total containers: '+r.total),...states.map(k=>text(k+': '+r.states[k])));controls();
  }catch{if(active()&&serial===sequence)invalidate('Docker measurement unavailable. No counts inferred.');}
 });
 const cancel=button('Cancel Docker review / read',()=>{if(active())invalidate('Cancelled. No counts inferred.',true);});
 wrapper.append(node('h3','Local Docker inventory'),text('Optional Linux-only aggregate container state counts. The local Docker control socket is privileged. No changes, remote access, or automatic discovery.',true),
  row(review,dispatch,cancel),status,result);
 if(!available)status.textContent=platform!=='linux'?'Unavailable on this platform. No Docker access requested.':'Dispatch stopped. No Docker access requested.';
 controls();
 registerCleanup?.(()=>{if(disposed)return;disposed=true;invalidate('',true);});
 return wrapper;
}
