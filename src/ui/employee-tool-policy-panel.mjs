// Explicit HR employee scope. No user-supplied provider, tool list or grant.
const ID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const id=v=>typeof v==='string'&&v.length===36&&ID.test(v);
const exact=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===k.length&&k.every(a=>Object.hasOwn(x,a));
const count=n=>Number.isSafeInteger(n)&&n>=0;
const valid=(x,a)=>exact(x,['agentId','name','employmentVersion','mode','revision','pending','approved','approvalFingerprint'])&&x.agentId===a.id&&x.employmentVersion===a.employmentVersion&&typeof x.name==='string'&&x.name.length>0&&x.name.length<=40&&x.name.isWellFormed()&&!/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\uFFFD]/u.test(x.name)&&['standard','text-only'].includes(x.mode)&&(x.mode==='standard'&&x.revision===null||id(x.revision))&&count(x.pending)&&count(x.approved)&&x.pending+x.approved<=1000&&typeof x.approvalFingerprint==='string'&&/^[0-9a-f]{64}$/.test(x.approvalFingerprint);
export function employeeToolPolicyPanel({node,button,text,worldId,toolPolicyCurrent=()=>false,toolPolicyCall},a){
 const section=node('section',null,{'aria-label':'Employee tool execution policy','data-tool-policy-agent':a.id}),result=node('div'),notice=node('p','',{role:'status'});let generation=0,dead=false,busy=false;
 const current=()=>!dead&&section.isConnected&&toolPolicyCurrent();
 const stale=()=>{generation++;dead=true;read.disabled=true;result.replaceChildren();notice.textContent='Employee review changed. Reopen HR.';};
 section.addEventListener('liminal-tool-policy-stale',stale);
 const read=button('Review employee tool policy',async()=>{
  if(!current()||busy)return;const ticket=++generation,active=()=>current()&&ticket===generation;
  busy=true;read.disabled=true;result.replaceChildren();notice.textContent='Reading retained employee policy…';
  try{
   const r=await toolPolicyCall('harnessToolPolicyReview',{agentId:a.id,employmentVersion:a.employmentVersion});
   if(!active())return;
   if(!exact(r,['worldId','value','ticket','paused'])||r.worldId!==worldId||!valid(r.value,a)||typeof r.paused!=='boolean'||(r.paused?!id(r.ticket):r.ticket!==null))throw Error();
   const v=r.value;
   result.replaceChildren(node('strong',v.mode==='text-only'?'Text-only tool restriction':'Existing approval-gated tool policy'),text(v.pending+' pending · '+v.approved+' approved unused tool requests.',true));
   if(!r.paused){result.append(text('Stop dispatch and read the policy again to make a change.',true));return;}
   const change=button(v.mode==='standard'?'Apply text-only tool restriction':'Restore existing tool rules (native review)',async()=>{
    if(!active()||busy||!change.isConnected)return;busy=true;read.disabled=true;change.disabled=true;notice.textContent='Reviewing exact employee change…';
    try{const answer=await toolPolicyCall(v.mode==='standard'?'harnessToolPolicyRestrict':'harnessToolPolicyRestore',r.ticket);if(!active())return;
     if(!exact(answer,['worldId','status','value'])||answer.worldId!==worldId||!(answer.status==='cancelled'&&answer.value===null||answer.status==='changed'&&valid(answer.value,a)&&answer.value.mode!==(v.mode)&&answer.value.revision!==v.revision))throw Error();
     result.replaceChildren();notice.textContent=answer.status==='changed'?'Employee tool policy changed. Read it again to verify. Dispatch remains stopped.':'Native restore review cancelled. No change.';
    }catch{if(active()){result.replaceChildren();notice.textContent='Change unavailable or stale. Read the policy again before trying.';}}
    finally{if(active()){busy=false;read.disabled=false;}}
   });
   result.append(text(v.mode==='standard'?'Apply while dispatch is stopped. This revokes unused approvals and invalidates earlier tool proposals. Approval-waiting assignments can continue only after Resume. Already-started actions are not undone.':'A separate Cancel-default native review must authorize restoring the existing rules. Old approvals/proposals are not restored. No new grant or provider is configured.',true),change);
   notice.textContent='Current retained policy snapshot.';
  }catch{if(active())notice.textContent='Employee policy unavailable. Reopen HR.';}
  finally{if(active()){busy=false;read.disabled=false;}}
 });
 section.append(node('h3','Employee tool execution policy'),text('This restricts Harness provider-proposed tools (including reads, writes, plugins, checks and delegation). It does not suppress ordinary model text, automatic permitted context/report handling, or undo earlier work.',true),read,notice,result);
 return section;
}
