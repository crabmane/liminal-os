// Ephemeral Station control; no remote endpoint, credentials or persistent grant.
const uuid=x=>typeof x==='string'&&x.length===36&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const exact=(x,keys)=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Reflect.ownKeys(x).length===keys.length&&keys.every(k=>Object.hasOwn(Object.getOwnPropertyDescriptor(x,k)??{},'value'));
const count=n=>Number.isSafeInteger(n)&&n>=0&&!Object.is(n,-0);
function measured(r,t){
 if(!exact(r,['status','ticket','measuredAt','snapshot'])||r.status!=='measured-closed'||r.ticket!==t||typeof r.measuredAt!=='string'||!Number.isFinite(Date.parse(r.measuredAt))||new Date(r.measuredAt).toISOString()!==r.measuredAt)return false;
 const v=r.snapshot,keys=['format','edition','scope','reported','estimated','scriptedSteps','unknownSteps','omittedModelSteps','inspectedSteps','olderHistoryOmitted','apiCost'];
 if(!exact(v,keys)||v.format!=='liminal-organization-resource-usage/1'||v.edition!=='electron'||v.scope!=='selected-original-world'||v.apiCost!==null||typeof v.olderHistoryOmitted!=='boolean')return false;
 for(const x of [v.reported,v.estimated]){
  if(!exact(x,['steps','tokensIn','tokensOut'])||![x.steps,x.tokensIn,x.tokensOut].every(count)||x.steps>10000||(!x.steps&&(x.tokensIn||x.tokensOut)))return false;
 }
 const parts=[v.reported.steps,v.estimated.steps,v.scriptedSteps,v.unknownSteps,v.omittedModelSteps];
 return count(v.inspectedSteps)&&v.inspectedSteps<=10000&&parts.every(n=>count(n)&&n<=10000)&&parts.reduce((a,b)=>a+b,0)===v.inspectedSteps&&(!v.olderHistoryOmitted||v.inspectedSteps===10000);
}
export function resourceMcpPanel({call,node,button,row,text,registerCleanup,isCurrent=()=>true,paused=false}){
 const wrapper=node('section',null,{'aria-label':'Scoped local resource MCP connection'}),status=node('p','Not tested. No resource MCP subprocess requested.',{role:'status','aria-live':'polite'}),result=node('div');
 let disposed=false,ticket=null,receipt=null,sequence=0,busy=false;
 const active=()=>!disposed&&wrapper.isConnected&&isCurrent();
 const controls=()=>{review.disabled=paused||busy||!!ticket;dispatch.disabled=paused||busy||!receipt;cancel.disabled=!ticket;};
 const warn='Cancellation could not be confirmed. No late snapshot is shown. Use Stop All to invalidate outstanding work.';
 function cancelRemote(t,notify=false,serial=sequence){
  if(!uuid(t))return;
  let timer;
  void Promise.race([Promise.resolve().then(()=>call('resourceMcpCancel',{ticket:t})),new Promise(r=>{timer=setTimeout(()=>r(null),300);})]).then(r=>{
    if(!exact(r,['status','ticket'])||r.ticket!==t||!['cancel-requested','not-active'].includes(r.status)){if(notify&&active()&&serial===sequence)status.textContent=warn;}
  }).catch(()=>{if(notify&&active()&&serial===sequence)status.textContent=warn;}).finally(()=>clearTimeout(timer));
 }
 function invalidate(message,notify=false){
  const prior=ticket;ticket=receipt=null;busy=false;sequence++;result.replaceChildren();status.textContent=message;controls();cancelRemote(prior,notify,sequence);
 }
 const review=button('Review scoped local resource MCP connection',async()=>{
  if(!active()||paused||busy||ticket)return;
  result.replaceChildren();status.textContent='Waiting for native approval…';
  try{ticket=globalThis.crypto.randomUUID();}catch{status.textContent='Resource MCP review unavailable.';return;}
  if(!uuid(ticket)){ticket=null;status.textContent='Resource MCP review unavailable.';return;}
  const current=ticket,serial=++sequence;busy=true;controls();
  try{
   const r=await call('resourceMcpReview',{ticket:current});
   if(!active()||serial!==sequence||ticket!==current){cancelRemote(current);return;}
   if(!exact(r,['status','ticket','receipt'])||r.status!=='approved-awaiting-dispatch'||r.ticket!==current||!uuid(r.receipt)){invalidate('Resource MCP review cancelled or unavailable. No snapshot was measured.');return;}
   receipt=r.receipt;status.textContent='Approved. Choose Test approved scoped local resource MCP connection while this review remains open.';
  }catch{if(active()&&serial===sequence)invalidate('Resource MCP review unavailable. No snapshot was measured.');}
  finally{if(active()&&serial===sequence){busy=false;controls();}}
 });
 const dispatch=button('Test approved scoped local resource MCP connection',async()=>{
  if(!active()||paused||busy||!ticket||!receipt)return;
  const current=ticket,approved=receipt,serial=++sequence;receipt=null;busy=true;status.textContent='Testing local stdio once. Waiting for child closure…';result.replaceChildren();controls();
  try{
   const r=await call('resourceMcpDispatch',{ticket:current,receipt:approved});
   if(!active()||serial!==sequence||ticket!==current){cancelRemote(current);return;}
   if(!measured(r,current)){invalidate('Resource MCP connection unavailable. No counts inferred.');return;}
   const v=r.snapshot;ticket=null;busy=false;
   status.textContent='Connection test complete; bundled child closed. Local snapshot: '+new Date(r.measuredAt).toLocaleString()+'. Not live telemetry.';
   result.append(text('Selected organization’s original/default world only (not the active child world).'),
    text('Provider-reported: '+v.reported.steps+' steps · '+v.reported.tokensIn+' input tokens · '+v.reported.tokensOut+' output tokens'),
    text('Estimated: '+v.estimated.steps+' steps · '+v.estimated.tokensIn+' input tokens · '+v.estimated.tokensOut+' output tokens'),
    text('Scripted steps: '+v.scriptedSteps),text('Unknown steps: '+v.unknownSteps),text('Omitted model steps: '+v.omittedModelSteps),text('Inspected steps: '+v.inspectedSteps),
    text(v.olderHistoryOmitted?'Older history omitted. Snapshot is incomplete.':'No older step history omitted by the snapshot cap.'),
    text('Actual API cost: unknown. No billing inferred.'));
   controls();
  }catch{if(active()&&serial===sequence)invalidate('Resource MCP connection unavailable. No counts inferred.');}
 });
 const cancel=button('Cancel resource MCP review / test',()=>{if(active())invalidate('Cancellation requested. No snapshot shown; child closure not yet confirmed.',true);});
 wrapper.append(node('h3','Scoped local resource MCP connection'),text('Optional, one-shot local read-only connection test. Reads only the selected organization’s original/default world, even if you are visiting a child world. No arbitrary server, network, model execution or persistent permission.',true),row(review,dispatch,cancel),status,result);
 if(paused)status.textContent='Dispatch stopped. No resource MCP subprocess requested.';
 controls();
 registerCleanup?.(()=>{if(disposed)return;disposed=true;invalidate('',false);});
 return wrapper;
}
