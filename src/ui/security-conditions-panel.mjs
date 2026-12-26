// Explicit local review of typed recorded conditions, not an intrusion alarm.
const FORMAT='liminal-harness-security-conditions/1',WINDOW=256,SAMPLES=5;
const CATEGORIES=Object.freeze([
 ['approval-denied','Approval recorded as denied'],
 ['approval-voided','Approval recorded as void'],
 ['tool-denied','Tool outcome: denied'],
 ['tool-refused','Tool outcome: refused'],
 ['employee-policy-refusal','Employee tool policy refusal (restricted or stale)'],
 ['private-review-refusal','Private review response refused'],
 ['plugin-refusal','Plugin execution refused'],
 ['plugin-failure','Plugin run error or timeout'],
 ['worker-revoked','Worker enrollment revoked']
]);
const count=n=>Number.isSafeInteger(n)&&n>=0&&n<=WINDOW;
const id=n=>Number.isSafeInteger(n)&&n>=1;
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
export function validateSecurityConditions(v,worldId){
 if(!exact(v,['format','status','worldId','from','through','reviewed','olderOmitted','groups'])||v.format!==FORMAT||v.status!=='recorded'||v.worldId!==worldId||!count(v.reviewed)||
    !Array.isArray(v.groups)||v.groups.length!==CATEGORIES.length||Object.keys(v.groups).length!==v.groups.length)return false;
 if(v.reviewed===0?(v.from!==null||v.through!==null||v.olderOmitted!==false):
    (!id(v.from)||!id(v.through)||v.from!==Math.max(1,v.through-WINDOW+1)||v.reviewed!==v.through-v.from+1||v.olderOmitted!==(v.from>1)))return false;
 let total=0;const seen=new Set();
 for(let i=0;i<CATEGORIES.length;i++){
  const g=v.groups[i];if(!Object.hasOwn(v.groups,i)||!exact(g,['code','count','eventIds'])||g.code!==CATEGORIES[i][0]||!count(g.count)||!Array.isArray(g.eventIds)||
    g.eventIds.length!==Math.min(g.count,SAMPLES)||Object.keys(g.eventIds).length!==g.eventIds.length)return false;
  total+=g.count;
  let previous=null;
  for(let j=0;j<g.eventIds.length;j++){
   const event=g.eventIds[j];if(!Object.hasOwn(g.eventIds,j)||!id(event)||event<v.from||event>v.through||previous!==null&&event>=previous||seen.has(event))return false;
   seen.add(event);previous=event;
  }
 }
 return total<=v.reviewed;
}
export function securityConditionsPanel({node,row,text,button,worldId,auditCurrent,securityConditionsCall}){
 const section=node('section',null,{'aria-label':'Recorded security conditions'}),status=node('p','No security conditions read.',{role:'status','aria-live':'polite'}),out=node('div');
 let generation=0,busy=false,closed=false;
 const active=()=>section.isConnected&&!closed&&auditCurrent();
 function reset(close=false){generation++;busy=false;closed=closed||close;out.replaceChildren();status.textContent=closed?'Security review selection changed. Reopen the Security Bureau.':'No security conditions read.';read.disabled=closed;}
 const read=button('Review recorded security conditions',async()=>{
  if(!active()||busy)return;const n=++generation;busy=true;read.disabled=true;out.replaceChildren();status.textContent='Reading the bounded local event window…';
  const owns=()=>active()&&n===generation;
  try{
   const v=await securityConditionsCall();if(!owns())return;if(!validateSecurityConditions(v,worldId))throw Error();
   const total=v.groups.reduce((n,g)=>n+g.count,0);
   status.textContent=v.reviewed===0?'No retained events in this Harness snapshot. This is not an all-clear.':
     'Reviewed '+v.reviewed+' event records, IDs #'+v.from+'–'+v.through+'. '+(v.olderOmitted?'Earlier IDs were not reviewed. ':'')+
     (total===0?'No selected security conditions were recorded in this window. This is not an all-clear.':total+' selected condition events; review context before drawing conclusions.');
   for(let i=0;i<CATEGORIES.length;i++){
    const g=v.groups[i];out.append(node('p',CATEGORIES[i][1]+': '+g.count+(g.eventIds.length?' · '+(g.count>SAMPLES?'latest '+SAMPLES+' IDs: ':'event IDs: ')+g.eventIds.map(e=>'#'+e).join(', '):'')));
   }
  }catch{if(owns())status.textContent='Unavailable: invalid, incomplete, changed or oversized event history. No count or safety conclusion was established.';}
  finally{if(n===generation&&active()){busy=false;read.disabled=false;}}
 });
 section.append(node('h3','Recorded security conditions'),text('Read the latest contiguous 256 Harness event IDs at most (2 MiB of raw event fields). Counts are recorded events, not unique incidents or current permissions. A recorded denial, void or revoked enrollment can be normal; plugin errors may be ordinary failures. No inferred intent, fictional alarms, automatic monitoring, or action is taken. Only counts and up to five latest numeric event IDs per type are shown.',true),
   row(read,button('Clear security review',()=>{if(active())reset();})),status,out);
 return {section,reset};
}
