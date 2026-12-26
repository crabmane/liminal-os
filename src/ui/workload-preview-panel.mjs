// Owner-selected planning aid only. The existing Command Mode task form and
// queue are not touched; a saved class is descriptive, not verified ability.
const FORMAT='liminal-workload-preview/1',MAX_ROSTER=128,MAX_PROJECTS=128,MAX_TASKS=10000,MAX_TIES=12;
const EXCLUDED={former:'former employees',offline:'recorded offline',blocked:'approval/waiting or recorded blocked state',running:'recorded running tasks',uncertain:'other recorded state without running/blocked work',classMissing:'no saved class for filter',classMismatch:'saved class differs'};
const uuid=v=>typeof v==='string'&&v.length===36&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v);
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const count=(n,max)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
export function validWorkloadPreview(v,worldId,q,classes){
 if(!exact(v,['format','status','worldId','projectId','classId','reviewedEmployees','excluded','eligible','tied','recommendations'])||v.format!==FORMAT||v.status!=='recorded'||v.worldId!==worldId||v.projectId!==q.projectId||v.classId!==q.classId||
   !count(v.reviewedEmployees,MAX_ROSTER)||!count(v.eligible,v.reviewedEmployees)||!count(v.tied,v.eligible)||(v.eligible>0)!==(v.tied>0)||!exact(v.excluded,Object.keys(EXCLUDED))||
   !Object.values(v.excluded).every(n=>count(n,MAX_ROSTER))||Object.values(v.excluded).reduce((a,b)=>a+b,v.eligible)!==v.reviewedEmployees||
   !Array.isArray(v.recommendations)||v.recommendations.length!==Math.min(v.tied,MAX_TIES)||Object.keys(v.recommendations).length!==v.recommendations.length)return false;
 let previous=null;
 for(let i=0;i<v.recommendations.length;i++){
  const a=v.recommendations[i];if(!Object.hasOwn(v.recommendations,i)||!exact(a,['id','name','classId','state','worldQueued','projectQueued'])||!uuid(a.id)||
    typeof a.name!=='string'||!a.name.trim()||a.name.length>600||/[\x00-\x1f\x7f-\x9f\p{Cf}\p{Zl}\p{Zp}]/u.test(a.name)||
    !(a.classId===null||classes.has(a.classId))||q.classId!==null&&a.classId!==q.classId||!['idle','completed','failed'].includes(a.state)||
    !count(a.worldQueued,MAX_TASKS)||!count(a.projectQueued,a.worldQueued)||previous&&(a.id<=previous.id||a.worldQueued!==previous.worldQueued||a.projectQueued!==previous.projectQueued))return false;
  previous=a;
 }
 // Every eligible employee has at least the minimum world queue shown.
 // MAX_ROSTER × MAX_TASKS is safely below the integer limit; an
 // impossible aggregate must not become a plausible-looking suggestion.
 return previous===null||v.eligible*previous.worldQueued<=MAX_TASKS;
}
const choiceLabel=v=>{
 if(typeof v!=='string'||!v.trim()||v.length>60)return null;
 return v.replace(/\\|[\x00-\x1f\x7f-\x9f\p{Cf}\p{Zl}\p{Zp}]/gu,c=>c==='\\'?'\\\\':'\\u{'+c.codePointAt(0).toString(16).toUpperCase()+'}');
};
export function workloadPreviewPanel({node,row,text,button,worldId,workloadPreviewCurrent=()=>false,workloadPreviewCall},projects,catalog){
 const section=node('section',null,{'aria-label':'Next assignment workload preview'}),status=node('p','No workload preview read.',{role:'status','aria-live':'polite'}),result=node('div',null,{'aria-label':'Workload preview results'});
 const project=node('select',null,{'aria-label':'Next assignment project'}),classPick=node('select',null,{'aria-label':'Next assignment saved class'});
 project.append(node('option','Choose a project',{value:'',selected:true}));classPick.append(node('option','Any saved class or no class',{value:'',selected:true}));
 const classes=new Map(),projectIds=new Set();let valid=Array.isArray(projects)&&projects.length<=MAX_PROJECTS&&Array.isArray(catalog)&&catalog.length<=32;
 if(valid){
  const choices=[],prefixes=new Map();
  for(const p of projects){
   const label=p&&choiceLabel(p.name);
   if(!p||!uuid(p.id)||label===null||projectIds.has(p.id)){valid=false;break;}
   projectIds.add(p.id);const prefix=p.id.slice(0,8);prefixes.set(prefix,(prefixes.get(prefix)??0)+1);choices.push({id:p.id,label,prefix});
  }
  if(valid)for(const p of choices)project.append(node('option',p.label+' · '+(prefixes.get(p.prefix)>1?p.id:p.prefix),{value:p.id}));
 }
 if(valid)for(const c of catalog){
   const label=c&&choiceLabel(c.name);if(!c||typeof c.id!=='string'||!c.id||c.id.length>64||label===null||classes.has(c.id)){valid=false;break;}
   classes.set(c.id,label);classPick.append(node('option',label,{value:c.id}));
 }
 let generation=0,busy=false,closed=false;
 const active=()=>section.isConnected&&!closed&&workloadPreviewCurrent();
 const query=()=>({projectId:project.value||'',classId:classPick.value||null});
 const selected=q=>valid&&projectIds.has(q.projectId)&&(q.classId===null||classes.has(q.classId));
 function sync(){const q=query();read.disabled=closed||busy||!selected(q);project.disabled=closed||!valid;classPick.disabled=closed||!valid;}
 function clear(message='Selection changed. Read a new preview.',close=false){generation++;busy=false;closed=closed||close;result.replaceChildren();status.textContent=message;sync();}
 const read=button('Preview next assignment workload',async()=>{
  const q=query();if(!active()||busy||!selected(q))return;
  const n=++generation;busy=true;sync();result.replaceChildren();status.textContent='Reading recorded queue counts…';
  const owns=()=>active()&&n===generation&&query().projectId===q.projectId&&query().classId===q.classId;
  try{
   const v=await workloadPreviewCall(q);if(!owns())return;if(!validWorkloadPreview(v,worldId,q,classes))throw Error();
   status.textContent='Snapshot · '+v.reviewedEmployees+' employee records reviewed · '+v.eligible+' match the recorded-state rules. '+(v.eligible===0?'No suggestion under these rules; actual availability is unknown.':v.tied+' share the lowest queue counts under these rules.');
   result.append(text(Object.entries(EXCLUDED).map(([k,label])=>v.excluded[k]+' '+label).join(' · '),true));
   if(v.tied>MAX_TIES)result.append(text('Showing '+MAX_TIES+' of '+v.tied+' equal-score examples in UUID order, not a preference.',true));
   for(const a of v.recommendations)result.append(node('p',a.name+' ('+a.id.slice(0,8)+') · '+(a.classId===null?'No saved class':classes.get(a.classId))+' · recorded '+a.state+' · '+a.worldQueued+' queued in this world / '+a.projectQueued+' in the selected project'));
  }catch{if(owns())status.textContent='Preview unavailable: invalid, oversized or changed records or scope. No suggestion was made.';}
  finally{if(n===generation&&active()){busy=false;sync();}}
 });
 project.addEventListener('change',()=>clear());classPick.addEventListener('change',()=>clear());
 section.addEventListener('liminal-workload-preview-clear',()=>clear('Records or view changed. Read a new preview.'));
 section.addEventListener('liminal-workload-preview-close',()=>clear('Workload selection changed. Reopen HR.',true));
 section.append(node('h3','Next assignment workload preview'),text('Plan a new, not-yet-queued assignment. Choose a project and optionally an exact saved professional class. Review aggregate queued counts across this world (no other project names or task content), then the selected-project queue. Each exclusion is counted once, first matching rule: former, offline, approval/waiting or recorded blocked/approval/dependencies state, running, other uncertain recorded state, then missing or different saved class if a filter is selected. Only recorded idle/completed/failed employees without running, approval or waiting work remain. Lower world queue first, then lower selected-project queue. All equal scores tie. Saved state and class do not certify skill, current availability, fairness or permission. No task, agent, provider or authorization is changed; make any assignment separately in Command Mode.',true),
   row(project,classPick),row(read,button('Clear workload preview',()=>{if(active())clear('No workload preview read.');})),status,result);
 if(!valid)status.textContent='Project or class choices unavailable. Reopen HR.';sync();return section;
}
