import {validTriageRetrospective} from './triage-retrospective-panel.mjs';
// Current-world owner-only retained task metadata, not another task queue.
const FORMAT='liminal-task-triage/1', LIMIT=1000, PAGE=24, MAX_TIME=8640000000000000;
const FILTERS=Object.freeze({queued:'Queued (priority, oldest created first)',waiting:'Waiting (oldest updated first)',approval:'Approval-state tasks (oldest updated first)',failed:'Failed (newest finished first)'});
const PRIORITY=Object.freeze(['low','normal','high']);
const ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const BAD=/[\x00-\x1f\x7f-\x9f\u2028\u2029\u202a-\u202e\u2066-\u2069]/;
const time=v=>Number.isSafeInteger(v)&&v>=0&&v<=MAX_TIME;
const label=(v,max)=>typeof v==='string'&&v.length>0&&v.length<=max&&v.isWellFormed()&&v.trim()===v&&!BAD.test(v);
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
function valid(r,world,filter){
  if(!exact(r,['format','filter','status','reason','takenAt','count','rows','worldId','linkTicket'])||
    r.format!==FORMAT||r.worldId!==world||r.filter!==filter||r.status!=='recorded'||r.reason!==null||!time(r.takenAt)||typeof r.linkTicket!=='string'||r.linkTicket.length!==36||!ID.test(r.linkTicket)||r.linkTicket[14]!=='4'||!/[89ab]/.test(r.linkTicket[19])||
    !Number.isSafeInteger(r.count)||r.count<0||r.count>LIMIT||!Array.isArray(r.rows)||r.rows.length!==Math.min(r.count,PAGE))return false;
  const seen=new Set();
  let prior=null;
  for(const x of r.rows){
    if(!exact(x,['id','title','project','employee','priority','createdAt','updatedAt','finishedAt'])||
      typeof x.id!=='string'||x.id.length!==36||!ID.test(x.id)||seen.has(x.id)||!label(x.title,80)||!label(x.project,60)||!label(x.employee,64)||
      !PRIORITY.includes(x.priority)||!time(x.createdAt)||!time(x.updatedAt)||(filter==='failed'?!time(x.finishedAt):x.finishedAt!==null))return false;
    if(prior&& (filter==='queued'?(PRIORITY.indexOf(prior.priority)<PRIORITY.indexOf(x.priority)||
      prior.priority===x.priority&&prior.createdAt>x.createdAt):(filter==='waiting'||filter==='approval')?prior.updatedAt>x.updatedAt:prior.finishedAt<x.finishedAt))return false;
    seen.add(x.id);prior=x;
  }
  return true;
}
export function taskTriagePanel({call,isCurrent,worldId,open,openTaskRetrospective,node,button,row,text,box}){
  const out=node('section',null,{'aria-label':'Task triage inbox'});
  const status=node('p','Not read yet.',{role:'status','aria-live':'polite'}),result=node('div');
  const select=node('select',null,{'aria-label':'Task triage record status'});
  for(const [value,title] of Object.entries(FILTERS))select.append(node('option',title,{value,selected:value==='queued'}));
  let filter='queued',generation=0,busy=false;
  const current=()=>out.isConnected&&isCurrent();
  const stamp=value=>new Date(value).toISOString();
  const read=button('Read retained tasks',async()=>{
    if(busy||!current())return;
    const chosen=filter,token=++generation,now=()=>current()&&token===generation&&chosen===filter;
    busy=true;read.setAttribute('aria-disabled','true');result.replaceChildren();status.textContent='Reading current-world retained tasks…';
    try{
      const r=await call('harnessTaskTriage',worldId,chosen);if(!now())return;
      if(exact(r,['format','filter','status','reason','count','rows','worldId'])&&r.worldId===worldId&&r.format===FORMAT&&r.filter===chosen&&
        r.status==='unavailable'&&r.count===null&&Array.isArray(r.rows)&&r.rows.length===0&&['not-open','record-limit','invalid-metadata'].includes(r.reason)){
        status.textContent=r.reason==='not-open'?'The current world has no open Harness. No runtime was started by this inbox.':
          r.reason==='record-limit'?'Unavailable: more than 1,000 matching records. No truncated count is shown.':'Unavailable: a stored task label, reference, timestamp, priority or local clock is invalid.';
        return;
      }
      if(!valid(r,worldId,chosen))throw Error();
      status.textContent='Local snapshot read '+stamp(r.takenAt)+'. Read again for current records.';
      result.append(node('h3',r.count+' recorded '+chosen+' task'+(r.count===1?'':'s')),text('Showing '+r.rows.length+' of '+r.count+' matching records. Not a dispatch prediction.',true));
      const list=node('ol',null,{'aria-label':'Retained task records'});
      let used=false;const links=[];
      for(const x of r.rows){
        const card=node('li',null,{'data-task-triage-record':x.id});
        card.append(node('strong',x.title),text('Project: '+x.project+' · Employee: '+x.employee+' · Priority: '+x.priority),
          text('Created '+stamp(x.createdAt)+' · Updated '+stamp(x.updatedAt)+(x.finishedAt===null?'':' · Finished '+stamp(x.finishedAt)),true),
          text('Task reference: '+x.id,true));
        if(openTaskRetrospective){
          const link=button('Open exact task in Curtain Archive',async()=>{
            const mounted=()=>now()&&select.value===chosen&&result.contains(card)&&card.contains(link);
            if(!mounted()||busy||used)return;used=true;busy=true;for(const b of links)b.disabled=true;read.setAttribute('aria-disabled','true');
            status.textContent='Checking the exact selected retained task before opening Curtain Archive…';
            try{
              const detail=await call('harnessTaskTriageRetrospective',worldId,chosen,{ticket:r.linkTicket,taskId:x.id});
              if(!mounted())return;
              if(!validTriageRetrospective(detail,worldId,chosen,x)||!openTaskRetrospective(detail,chosen,x))throw Error();
            }catch{if(mounted())status.textContent='Task link unavailable or changed. Read retained tasks again.';}
            finally{busy=false;read.removeAttribute('aria-disabled');}
          });links.push(link);card.append(link);
        }
        list.append(card);
      }
      result.append(list);
    }catch{if(now())status.textContent='Task triage could not be read. No current records are available.';}
    finally{busy=false;read.removeAttribute('aria-disabled');}
  });
  select.addEventListener('change',()=>{
    if(!current()||!Object.hasOwn(FILTERS,select.value))return;
    filter=select.value;generation++;result.replaceChildren();status.textContent='Filter changed. Read retained tasks to review it.';
  });
  const navigate=(label,to)=>button(label,()=>{if(current())open(to);});
  out.append(text('Read the current world’s retained tasks across all its local projects, including older rows not shown by the main task board. Only names, task references, recorded priority and timestamps are shown here. Open one exact retained row in Curtain Archive to read its bounded event receipts. The link expires after 60 seconds or a new read. Waiting and approval mean recorded task statuses, not necessarily a pending request or a confirmed blocker. Use Approval attention to review actual request counts. No task, retry, decision or data transfer occurs.',true),
    row(select,read),row(navigate('Open Command Mode task board','command'),navigate('Open Approval attention inbox','approvalAttention')),status,result);
  return out;
}
