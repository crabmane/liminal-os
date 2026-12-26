// Fixed rubric for one retained collaboration handoff, not a competency score.
const FORMAT='liminal-delegation-evidence-evaluation/1';
const terminal=['done','failed','cancelled'],criteria=['sameProjectLineage','linkedReturn','childRecordedDone','parentRecordedDone'];
const labels={sameProjectLineage:'Parent and child scope/lineage correspond',linkedReturn:'Recorded child terminal status followed by matching parent return',childRecordedDone:'Child task recorded done',parentRecordedDone:'Parent task recorded done'};
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const id=v=>typeof v==='string'&&v.length===36&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v);
const count=v=>Number.isSafeInteger(v)&&v>=0&&!Object.is(v,-0);
const positive=v=>count(v)&&v>0;
export const STALE='liminal-delegation-evaluation-stale';
export function validDelegationEvaluation(v,worldId,scope){
 if(!exact(v,['format','worldId','agentId','employmentVersion','windowLimited','status','reason','evaluation'])||v.format!==FORMAT||v.worldId!==worldId||v.agentId!==scope.agentId||!id(v.agentId)||v.employmentVersion!==scope.employmentVersion||!count(v.employmentVersion)||typeof v.windowLimited!=='boolean')return false;
 if(v.status==='unavailable')return ['no-settled-handoff','invalid-evidence','evidence-limit'].includes(v.reason)&&v.evaluation===null;
 const e=v.evaluation;
 if(v.status!=='evaluated'||v.reason!==null||!exact(e,['projectId','parentId','childId','callId','parentStatus','childStatus','parentScripted','childScripted','receipts','criteria'])||![e.projectId,e.parentId,e.childId,e.callId].every(id)||new Set([e.projectId,e.parentId,e.childId,e.callId]).size!==4||!terminal.includes(e.parentStatus)||!terminal.includes(e.childStatus)||typeof e.parentScripted!=='boolean'||typeof e.childScripted!=='boolean')return false;
 const r=e.receipts,keys=['parentCreated','childCreated','parentWaiting','childTerminal','returned','parentTerminal'];
 return exact(r,keys)&&keys.every((k,i)=>positive(r[k])&&(!i||r[k]>r[keys[i-1]]))&&exact(e.criteria,criteria)&&e.criteria.sameProjectLineage==='pass'&&e.criteria.linkedReturn==='pass'&&e.criteria.childRecordedDone===(e.childStatus==='done'?'pass':'not-met')&&e.criteria.parentRecordedDone===(e.parentStatus==='done'?'pass':'not-met');
}
export function delegationEvaluationPanel({node,row,text,button,worldId,classHistoryBindingCurrent=()=>false,classHistoryCurrent=()=>false,delegationEvaluationCall},a){
 const section=node('section',null,{'aria-label':'Retained delegation practice evaluation','data-delegation-evaluation-agent':a.id}),out=node('div',null,{role:'status','aria-live':'polite'}),scope=Object.freeze({agentId:a.id,employmentVersion:a.employmentVersion});
 let turn=0,busy=false,stale=false;
 const active=()=>section.isConnected&&!stale&&classHistoryCurrent();
 function sync(){load.disabled=busy||stale||!classHistoryBindingCurrent();}
 function invalidate(){stale=true;turn++;busy=false;out.replaceChildren(text('Employee or view changed. Reopen HR before evaluating evidence.',true));sync();}
 const load=button('Evaluate retained delegation practice',async()=>{
  if(!active()||busy||!section.contains(load))return;const n=++turn;busy=true;sync();out.replaceChildren(text('Checking retained handoff evidence…',true));
  const owns=()=>active()&&n===turn&&section.contains(load);
  try{
   const v=await delegationEvaluationCall(scope);if(!owns())return;if(!validDelegationEvaluation(v,worldId,scope))throw Error();
   const result=[node('h4','Delegation evidence rubric · one retained handoff')];
   if(v.status==='unavailable'){
    const reasons={'no-settled-handoff':'No selected linked settled handoff in the reviewed retained call window.','invalid-evidence':'Retained linkage or event evidence could not be revalidated.','evidence-limit':'Retained event evidence exceeds the reviewed bounds.'};
    result.push(text(reasons[v.reason],true));for(const k of criteria)result.push(text(labels[k]+': Unknown'));
   }else{
    const e=v.evaluation,r=e.receipts;
    for(const k of criteria)result.push(text(labels[k]+': '+(e.criteria[k]==='pass'?'Pass (recorded evidence)':'Not met (recorded status)')));
    result.push(text('Parent task '+e.parentId+' · '+e.parentStatus+' · '+(e.parentScripted?'Scripted marker (not AI)':'No scripted marker; live model capability unverified.'),true),
     text('Child task '+e.childId+' · '+e.childStatus+' · '+(e.childScripted?'Scripted marker (not AI)':'No scripted marker; live model capability unverified.'),true),
     text('Project '+e.projectId+' · delegate call '+e.callId,true),text('Recorded event IDs: parent created #'+r.parentCreated+', child created #'+r.childCreated+', parent waiting #'+r.parentWaiting+', child terminal #'+r.childTerminal+', return #'+r.returned+', parent terminal #'+r.parentTerminal,true));
   }
   if(v.windowLimited)result.push(text('Only the newest 10,000 retained tool-call row IDs were examined; earlier rows are not reviewed.',true));
   result.push(text('This evaluates recorded handoff mechanics and terminal statuses, not output correctness, verified completed real-world work, actual model skill, certification, promotion or permission. No automatic work starts.',true));out.replaceChildren(...result);
  }catch{if(owns())out.replaceChildren(text('Delegation evaluation unavailable or changed. Reopen HR.',true));}
  finally{if(n===turn&&active()){busy=false;sync();}}
 });
 load.setAttribute('aria-label','Evaluate retained delegation practice for '+a.name);section.addEventListener(STALE,invalidate);
 section.append(node('strong','AI University · delegation evidence evaluation'),text('Evaluate one retained settled linked handoff from this employee, using exact stored task and event evidence. No check, provider or task is run.',true),row(load),out);sync();return section;
}
