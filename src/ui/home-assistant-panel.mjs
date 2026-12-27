// One native approval and separate mounted dispatch. Never starts a check
// automatically; no response content, credentials, persistent state or actions.
const uuid=x=>typeof x==='string'&&x.length===36&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(x);
const exact=(x,keys)=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Reflect.ownKeys(x).length===keys.length&&keys.every(k=>Object.hasOwn(Object.getOwnPropertyDescriptor(x,k)??{},'value'));
function observed(r,t){return exact(r,['status','ticket','measuredAt','httpStatus','observation','authenticated','identityVerified'])&&r.status==='observed'&&r.ticket===t&&
  typeof r.measuredAt==='string'&&Number.isFinite(Date.parse(r.measuredAt))&&new Date(r.measuredAt).toISOString()===r.measuredAt&&r.authenticated===false&&r.identityVerified===false&&
  ((r.httpStatus===401&&r.observation==='http-authentication-required')||(r.httpStatus===200&&r.observation==='documented-api-signature'));}
export function homeAssistantPanel({call,node,button,row,text,registerCleanup,isCurrent=()=>true,paused=false}){
  const wrapper=node('section',null,{'aria-label':'Local Home Assistant reachability'}),status=node('p','Not checked. No Home Assistant request sent.',{role:'status','aria-live':'polite'}),result=node('div');
  let disposed=false,ticket=null,receipt=null,sequence=0,busy=false;
  const active=()=>!disposed&&wrapper.isConnected&&isCurrent();
  const controls=()=>{review.disabled=paused||busy||!!ticket;dispatch.disabled=paused||busy||!receipt;cancel.disabled=!ticket;};
  const warning='Cancellation could not be confirmed. No late observation shown; use Stop All to invalidate outstanding work.';
  function cancelRemote(t,notify=false,serial=sequence){
    if(!uuid(t))return;
    let timer;
    void Promise.race([Promise.resolve().then(()=>call('homeAssistantCancel',{ticket:t})),new Promise(r=>{timer=setTimeout(()=>r(null),300);})]).then(r=>{
      if(!exact(r,['status','ticket'])||r.ticket!==t||!['cancel-requested','not-active'].includes(r.status)){if(notify&&active()&&sequence===serial)status.textContent=warning;}
    }).catch(()=>{if(notify&&active()&&sequence===serial)status.textContent=warning;}).finally(()=>clearTimeout(timer));
  }
  function invalidate(message,notify=false){const prior=ticket;ticket=receipt=null;busy=false;sequence++;result.replaceChildren();status.textContent=message;controls();cancelRemote(prior,notify,sequence);}
  const review=button('Review local Home Assistant check',async()=>{
    if(!active()||paused||busy||ticket)return;
    result.replaceChildren();status.textContent='Waiting for native approval…';
    try{ticket=globalThis.crypto.randomUUID();}catch{status.textContent='Home Assistant review unavailable.';return;}
    if(!uuid(ticket)){ticket=null;status.textContent='Home Assistant review unavailable.';return;}
    const current=ticket,serial=++sequence;busy=true;controls();
    try{
      const r=await call('homeAssistantReview',{ticket:current});
      if(!active()||serial!==sequence||ticket!==current){cancelRemote(current);return;}
      if(!exact(r,['status','ticket','receipt'])||r.status!=='approved-awaiting-dispatch'||r.ticket!==current||!uuid(r.receipt)){invalidate('Home Assistant review cancelled or unavailable. No check requested.');return;}
      receipt=r.receipt;status.textContent='Approved. Choose Check approved local Home Assistant address while this review remains open. Approval expires shortly.';
    }catch{if(active()&&serial===sequence)invalidate('Home Assistant review unavailable. No check requested.');}
    finally{if(active()&&serial===sequence){busy=false;controls();}}
  });
  const dispatch=button('Check approved local Home Assistant address',async()=>{
    if(!active()||paused||busy||!ticket||!receipt)return;
    const current=ticket,approved=receipt,serial=++sequence;receipt=null;busy=true;status.textContent='Checking the fixed local address once…';result.replaceChildren();controls();
    try{
      const r=await call('homeAssistantDispatch',{ticket:current,receipt:approved});
      if(!active()||serial!==sequence||ticket!==current){cancelRemote(current);return;}
      if(!observed(r,current)){invalidate('Home Assistant reachability unavailable. No service state inferred.');return;}
      ticket=null;busy=false;status.textContent='Observed '+new Date(r.measuredAt).toLocaleTimeString()+' on this device. One observation, not monitoring.';
      result.append(text(r.httpStatus===401?'HTTP 401: a local endpoint requires authentication. A denied check may be logged; do not repeat it.':'HTTP 200: the local endpoint returned the documented API signature.'),
        text('Service identity unverified. Not authenticated; no device access established.'));
      controls();
    }catch{if(active()&&serial===sequence)invalidate('Home Assistant reachability unavailable. No service state inferred.');}
  });
  const cancel=button('Cancel Home Assistant review / check',()=>{if(active())invalidate('Cancellation requested. No observation shown.',true);});
  wrapper.append(node('h3','Local Home Assistant reachability'),text('Optional one-shot check of http://127.0.0.1:8123/api/ only. No credentials, device actions, auto-retry or polling. An unauthenticated request may be logged as a failed login and contribute to IP banning. Only for a trusted local service already configured on this port; other ports, TLS and remote services are unsupported.',true),
    row(review,dispatch,cancel),status,result);
  if(paused)status.textContent='Dispatch stopped. No Home Assistant request sent.';
  controls();registerCleanup?.(()=>{if(disposed)return;disposed=true;invalidate('',false);});
  return wrapper;
}
