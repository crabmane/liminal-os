// One follow-up practice suggestion from a validated historical checked task.
const FORMAT='liminal-academy-practice-recommendation/1';
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const id=v=>typeof v==='string'&&v.length===36&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v);
const positive=v=>Number.isSafeInteger(v)&&v>0;
export function validRecommendation(v,worldId,agentId){
 if(!exact(v,['format','worldId','agentId','status','reason','practice','evidence'])||v.format!==FORMAT||v.worldId!==worldId||v.agentId!==agentId||!id(agentId))return false;
 if(v.status==='unavailable')return ['record-limit','evidence-limit','no-validated-acceptance'].includes(v.reason)&&v.practice===null&&v.evidence===null;
 const e=v.evidence,p=v.practice;
 return v.status==='recommended'&&v.reason==='accepted-checked-task'&&exact(p,['id','title'])&&p.id==='quality-assurance-engineer'&&p.title==='Prepare acceptance checks'&&
  exact(e,['acceptanceEventId','taskId','projectId','checkRunId','checkEventId','scripted'])&&positive(e.acceptanceEventId)&&positive(e.checkEventId)&&e.checkEventId<e.acceptanceEventId&&[e.taskId,e.projectId,e.checkRunId].every(id)&&typeof e.scripted==='boolean';
}
export function academyRecommendationPanel({node,button,row,text,worldId,academyRecommendationCurrent=()=>false,academyRecommendationCall},a){
 const section=node('section',null,{'aria-label':'Academy practice recommendation','data-recommendation-agent':a.id}),out=node('div',null,{role:'status','aria-live':'polite'});
 let busy=false;const active=()=>section.isConnected&&academyRecommendationCurrent();
 const load=button('Recommend follow-up practice',async()=>{
  if(!active()||busy)return;busy=true;load.disabled=true;out.replaceChildren(text('Revalidating retained checked evidence…',true));
  try{
   const v=await academyRecommendationCall(a.id);if(!active())return;
   if(!validRecommendation(v,worldId,a.id))throw Error();
   if(v.status==='unavailable'){
    const reason={'record-limit':'The retained review count exceeds the limit.','evidence-limit':'Retained evidence exceeds the reviewed size limit.','no-validated-acceptance':'No owner-accepted checked task could be revalidated.'}[v.reason];
    out.replaceChildren(text('No recommendation: '+reason+' No conclusion about this employee’s ability.',true));return;
   }
   const e=v.evidence;
   out.replaceChildren(node('h4','Suggested practice: '+v.practice.title),text('Use this retained, owner-accepted checked task as an example. Document the actual check, its expected result, what it verifies and what remains untested. Separate planned checks from checks actually performed.',true),
    text('Acceptance event #'+e.acceptanceEventId+' · check event #'+e.checkEventId),text('Task '+e.taskId+' · project '+e.projectId+' · check run '+e.checkRunId,true),
    text(e.scripted?'Evidence contains scripted steps (not AI).':'Evidence has no scripted marker; this is not proof of live model capability.',true),
    text('A follow-up practice suggestion, not a skill deficit, capability assessment, certification, class change, promotion, new task or permission.',true));
  }catch{if(active())out.replaceChildren(text('The Academy practice recommendation is unavailable or changed. Reopen HR.',true));}
  finally{if(active()){busy=false;load.disabled=false;}}
 });
 section.append(node('strong','AI University · practice recommendation'),text('Review one employee’s retained checked-task acceptance evidence from this open world. No task or model is run.',true),row(load),out);
 return section;
}
