import {civilDate,dayWindow} from '../core/daily-agenda-model.mjs';
const FORMAT='liminal-workday-review/1',TASKS=['queued','running','approval','waiting','failed'],APPROVALS=['tools','workflows'];
const exact=(v,keys)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v))&&Reflect.ownKeys(v).length===keys.length&&keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return d?.enumerable&&Object.hasOwn(d,'value');});
const time=n=>Number.isSafeInteger(n)&&n>=0&&n<=8640000000000000;
function validGroup(v,max,reasons){
 return exact(v,['status','count','reason'])&&(v.status==='recorded'?Number.isSafeInteger(v.count)&&v.count>=0&&v.count<=max&&v.reason===null:
 v.status==='unavailable'&&v.count===null&&reasons.includes(v.reason));
}
function validReview(v,worldId,day){
 try{
  const w=dayWindow(day);
  return exact(v,['format','worldId','window','takenAt','tasks','approvals','appointments'])&&v.format===FORMAT&&v.worldId===worldId&&time(v.takenAt)&&exact(v.window,Object.keys(w))&&Object.keys(w).every(k=>v.window[k]===w[k])&&
   exact(v.tasks,TASKS)&&TASKS.every(k=>validGroup(v.tasks[k],1000,['record-limit']))&&
   exact(v.approvals,APPROVALS)&&APPROVALS.every(k=>validGroup(v.approvals[k],1000,['record-limit','invalid-time']))&&
   validGroup(v.appointments,100,['invalid-calendar']);
 }catch{return false;}
}
export function workdayReviewPanel({node,row,text,button,worldId,workdayCurrent,workdayCall,open}){
 const section=node('section',null,{'aria-label':'Workday review quick action'}),date=node('input',null,{type:'date',min:'2000-01-01',max:'2100-12-31','aria-label':'Planning local date'}),result=node('div',null,{role:'status','aria-live':'polite'});
 date.value=civilDate(Date.now());let turn=0,busy=false;
 const active=()=>{if(!section.isConnected||!workdayCurrent())return false;for(let el=section;el;el=el.parentElement)if(el.inert||el.hasAttribute('inert'))return false;return true;};
 function reset(){turn++;busy=false;read.disabled=false;result.replaceChildren(text('Choose a local date and read one current-world snapshot.',true));}
 const read=button('Read workday review',async()=>{
  if(!active()||busy||!section.contains(read)||!section.contains(date))return;
  const day=date.value;try{dayWindow(day);}catch{result.replaceChildren(text('Choose a valid local date (2000–2100).',true));return;}
  const n=++turn;busy=true;read.disabled=true;result.replaceChildren(text('Reading current saved records…',true));
  const owns=()=>active()&&n===turn&&date.value===day&&section.contains(read)&&section.contains(date)&&section.contains(result);
  try{
   const v=await workdayCall(day);if(!owns())return;
   if(!validReview(v,worldId,day))throw Error();
   const report=node('section',null,{'aria-label':'Recorded workday snapshot'}),list=node('ul');
   const show=(name,g)=>node('li',name+': '+(g.status==='recorded'?String(g.count)+' recorded':g.reason==='record-limit'?'Unavailable (over 1,000 matching records)':g.reason==='invalid-time'?'Unavailable (invalid recorded timestamp)':'Unavailable (saved calendar could not be validated)'));
   for(const status of TASKS)list.append(show((status==='approval'?'Awaiting approval':status[0].toUpperCase()+status.slice(1))+' task records',v.tasks[status]));
   const approvals=node('ul');approvals.append(show('Pending tool approval records',v.approvals.tools),show('Waiting workflow review records',v.approvals.workflows));
   const appointments=node('ul');appointments.append(show('Saved appointments',v.appointments));
   const visit=(label,route)=>button(label,()=>{if(owns()&&report.isConnected&&result.contains(report))open(route);});
   report.append(node('h4','Saved workday review · '+day+' ('+v.window.zone+')'),text('Snapshot at '+new Date(v.takenAt).toISOString()+'. Read again for changed records.',true),
    node('h5','Current task statuses (not filtered by date)'),list,row(visit('Open task triage','taskTriage'),visit('Open Command Mode','command')),
    node('h5','Current approval queues (not filtered by date)'),approvals,row(visit('Open approval attention','approvalAttention'),visit('Open Automation Plant','automation')),
    node('h5','Saved appointments intersecting selected day'),appointments,row(visit('Open Calendar','calendar')));
   report.append(text('Counts are separate, not unique tasks or a summed workload. A saved status is not proof of active execution; this is not urgency, scheduling, attendance or availability. Review and authorize any subsequent action separately in its source desk.',true));result.replaceChildren(report);
  }catch{if(owns())result.replaceChildren(text('Workday review unavailable. Reopen the desk or read again.',true));}
  finally{if(n===turn){busy=false;read.disabled=false;if(!active()&&section.isConnected)result.replaceChildren(text('Selection changed. Read again when the desk is available.',true));}}
 });
 date.addEventListener('input',()=>{if(active())reset();});date.addEventListener('change',()=>{if(active())reset();});
 section.append(node('h3','Workday review · manual quick action'),text('One explicit local read combines bounded task, approval and selected-day calendar counts. No private titles, IDs, task outputs, model, automatic refresh, save or execution.',true),row(date,read),result);reset();return section;
}
