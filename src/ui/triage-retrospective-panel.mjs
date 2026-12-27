// Local fixed destination in the existing Curtain Archive. No external URI,
// arbitrary route, task action or re-fetch of full task content.
const FORMAT='liminal-triage-retrospective/1',ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ROW=['id','title','project','employee','priority','createdAt','updatedAt','finishedAt'];
const filters=['queued','waiting','approval','failed'],priority=['low','normal','high'];
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const integer=v=>Number.isSafeInteger(v)&&v>=0;
const time=v=>integer(v)&&v<=8640000000000000;
const date=v=>{try{return typeof v==='string'&&v.length<=27&&time(Date.parse(v))&&new Date(v).toISOString()===v;}catch{return false;}};
const label=(v,n)=>typeof v==='string'&&v.length>0&&v.length<=n&&v.trim()===v&&!/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(v);
const fixed=new Set(['Task created (scripted, not AI)','Task created (not marked scripted)','Budget unavailable','Scripted response recorded (not AI)','Model response recorded (capability not independently verified)','Approval requested','Provider error recorded','Owner accepted checked task evidence']);
const num='(?:0|[1-9][0-9]{0,15}|unavailable)';
const budget=new RegExp('^Budget limit recorded \\('+num+' of '+num+'\\)$'),dispatch=new RegExp('^Dispatch attempt reserved: '+num+'$');
function eventLabel(s){return typeof s==='string'&&s.length<=160&&!/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(s)&&(fixed.has(s)||budget.test(s)||dispatch.test(s)||/^Recorded task state: (queued|running|approval|waiting|done|failed|cancelled)$/.test(s)||/^Tool outcome: (ok|error|denied|refused)$/.test(s)||/^Approval decision: (approved|denied|void)$/.test(s));}
export function validTriageRetrospective(r,world,filter,row){
 if(!exact(r,['format','worldId','filter','task','events','capped','invalid','unrecognized'])||r.format!==FORMAT||r.worldId!==world||r.filter!==filter||!filters.includes(filter)||!exact(r.task,ROW)||!exact(row,ROW)||ROW.some(k=>r.task[k]!==row[k]))return false;
 const t=r.task;if(typeof t.id!=='string'||t.id.length!==36||!ID.test(t.id)||!label(t.title,80)||!label(t.project,60)||!label(t.employee,64)||!priority.includes(t.priority)||!time(t.createdAt)||!time(t.updatedAt)||(filter==='failed'?!time(t.finishedAt):t.finishedAt!==null))return false;
 if(!Array.isArray(r.events)||r.events.length>100||!integer(r.invalid)||!integer(r.unrecognized)||typeof r.capped!=='boolean'||r.invalid+r.unrecognized+r.events.length>100||r.capped&&r.invalid+r.unrecognized+r.events.length!==100)return false;
 let before=0;for(const e of r.events){if(!exact(e,['id','at','label'])||!integer(e.id)||e.id<=before||!date(e.at)||!eventLabel(e.label))return false;before=e.id;}return true;
}
export function linkedTriageRetrospectivePanel({report,node,button,row,text,open,isCurrent}){
 const root=node('section',null,{'aria-label':'Linked task retrospective','data-linked-task':report.task.id});
 const t=report.task,list=node('ol',null,{'aria-label':'Linked retained task receipts'});
 for(const e of report.events)list.append(node('li','#'+e.id+' · '+e.at+' · '+e.label));
 const stamp=t=>new Date(t).toISOString();
 root.append(node('h3','Linked task retrospective · Task triage'),node('h4',t.title),text('Recorded state at link: '+report.filter+' · Priority: '+t.priority),text('Project: '+t.project+' · Employee: '+t.employee),text('Task reference: '+t.id,true),
  text('Created '+stamp(t.createdAt)+' · Updated '+stamp(t.updatedAt)+(t.finishedAt===null?'':' · Finished '+stamp(t.finishedAt)),true),
  text('Exact selected retained record, read at navigation; not live status, task success or approval.',true),
  node('h4','Recorded event receipts'),...(report.events.length?[list]:[text('No eligible recorded event receipts on this bounded view.',true)]),
  text(`${report.events.length} eligible · ${report.invalid} invalid · ${report.unrecognized} unrecognized record(s)${report.capped?' · more than 100 retained event records; showing only the first 100.':'.'}`,true),
  text('No goals, messages, provider errors, raw results, tool arguments or private reasoning are displayed. Nothing is dispatched, retried, approved or saved.',true),row(button('Return to Task triage inbox',()=>{if(root.isConnected&&isCurrent())open('taskTriage');})));
 return root;
}
