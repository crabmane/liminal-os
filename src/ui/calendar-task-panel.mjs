// Owner-selected local task reference; never schedules or executes an agent.
const ID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const id=v=>typeof v==='string'&&v.length===36&&ID.test(v);
const label=(v,n)=>typeof v==='string'&&v.length>0&&v.length<=n&&v.isWellFormed()&&v===v.trim()&&!/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\uFFFD]/u.test(v);
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const status=new Set(['queued','running','approval','waiting','done','failed','cancelled']);
const taskKeys=['id','projectId','employeeId','title','project','employee','status','updatedAt','employmentVersion'];
const validTask=(t,p)=>exact(t,taskKeys)&&id(t.id)&&id(t.projectId)&&t.projectId===p&&id(t.employeeId)&&label(t.title,80)&&label(t.project,60)&&label(t.employee,60)&&status.has(t.status)&&Number.isSafeInteger(t.updatedAt)&&t.updatedAt>=0&&t.updatedAt<=8640000000000000&&Number.isSafeInteger(t.employmentVersion)&&t.employmentVersion>=0;
const fail=()=>Error('Task association changed. Reload Calendar or choose the task again.');
export function calendarTaskPanel({node,button,row,text,worldId,calendarTaskCurrent=()=>false,calendarTaskCall,getCalendar,getSelected,calendarBusy,onChoice}){
 const section=node('section',null,{'aria-label':'Appointment task association'}),body=node('div'),notice=node('p','',{role:'status'});
 let generation=0,choice='keep',binding=null,scope=null,working=false;
 const current=()=>section.isConnected&&calendarTaskCurrent();
 const selected=()=>getCalendar().events.find(x=>x.id===getSelected())??null;
 const validResponse=(v,rev,keys)=>exact(v,[...keys,'worldId','scope','revision'])&&v.worldId===worldId&&id(v.scope)&&v.revision===rev;
 function reset({stale=false}={}){
  const changed=choice!=='keep';generation++;working=false;scope=null;binding=null;choice=stale&&changed?'stale':'keep';body.replaceChildren();draw();
 }
 section.addEventListener('liminal-calendar-task-reset',()=>reset({stale:true}));
 function draw(){
  const old=selected(),ticket=generation,active=()=>current()&&ticket===generation&&!calendarBusy()&&!working;
  const controls=node('div',null,{'aria-label':'Task link controls'});
  const keep=button('Keep existing task association',()=>{if(!active()||!controls.isConnected)return;reset();});
  const load=button('Choose task association',()=>{if(!active()||!controls.isConnected)return;void loadProjects();});
  const inspect=button('Review saved linked task',()=>{if(!active()||!controls.isConnected||!old?.taskId)return;void inspectCurrent(old);});
  load.disabled=calendarBusy()||working;inspect.disabled=load.disabled||!old?.taskId;keep.disabled=load.disabled;
  const prior=section.querySelector('[aria-label="Task link controls"]');controls.append(row(load,inspect,keep));
  prior?.replaceWith(controls);if(!prior)section.insertBefore(controls,body);
  notice.textContent=choice==='stale'?'Unsaved task selection was invalidated. Reload or explicitly choose again before saving.':choice===null?'Task association will be removed on the next explicit Save; employee association remains.':choice==='keep'?(old?.taskId?'A saved task reference exists. Review its current retained record explicitly.':'No selected task association changes.'):'Selected task: '+binding.title+' · '+binding.employee+' · '+binding.project+' · recorded '+binding.status+'. Save explicitly to associate both task and employee.'+(getCalendar().version<3?' First task link upgrades Calendar to v3. Older app versions cannot read or restore v3; keep a pre-migration backup for downgrade.':'');
 }
 function begin(){generation++;working=true;body.replaceChildren();draw();const ticket=generation,rev=getCalendar().revision,appointment=getSelected();return {rev,ticket,active:()=>current()&&generation===ticket&&getCalendar().revision===rev&&getSelected()===appointment};}
 function end(q){if(q.active()){working=false;draw();}}
 async function loadProjects(){
  choice=choice==='keep'?'keep':'stale';binding=null;scope=null;const q=begin();notice.textContent='Reading project choices…';
  try{
   const v=await calendarTaskCall('harnessCalendarTaskProjects',q.rev);if(!q.active())return;
   if(!validResponse(v,q.rev,['projects'])||!Array.isArray(v.projects)||v.projects.length>500||v.projects.some(p=>!exact(p,['id','name'])||!id(p.id)||!label(p.name,60))||new Set(v.projects.map(p=>p.id)).size!==v.projects.length)throw fail();
   const select=node('select',null,{'aria-label':'Task association project'});select.append(node('option','Choose a project',{value:''}));for(const p of v.projects)select.append(node('option',p.name,{value:p.id}));
   const result=node('div');let listEpoch=0;const activeRoster=()=>q.active()&&select.isConnected;
   const revokeChoice=()=>{choice=choice==='keep'?'keep':'stale';binding=null;scope=null;};
   const load=button('Read tasks in selected project',async()=>{
    if(!activeRoster()||working||calendarBusy()||!load.isConnected)return;
    const project=v.projects.find(p=>p.id===select.value);if(!project)return;
    const n=++listEpoch,still=()=>activeRoster()&&listEpoch===n&&select.value===project.id&&load.isConnected;
    // Rebuild choices separately from the project controls; stale responses
    // cannot select or save a task in a different project or appointment.
    working=true;revokeChoice();result.replaceChildren();draw();
    try{
     const r=await calendarTaskCall('harnessCalendarTaskChoices',v.scope,q.rev,project.id);if(!still())return;
     if(!validResponse(r,q.rev,['projectId','project','choices'])||r.scope!==v.scope||r.projectId!==project.id||r.project!==project.name||!Array.isArray(r.choices)||r.choices.length>100||r.choices.some(t=>!validTask(t,project.id)||t.project!==project.name)||new Set(r.choices.map(t=>t.id)).size!==r.choices.length)throw fail();
     const tasks=node('select',null,{'aria-label':'Appointment task'});tasks.append(node('option','Choose a task',{value:''}));
     for(const t of r.choices)tasks.append(node('option',t.title+' · '+t.employee+' · '+t.status+' · '+t.id,{value:t.id}));
     tasks.addEventListener('change',()=>{if(!still()||working||calendarBusy()||!tasks.isConnected)return;revokeChoice();draw();});
     const choose=button('Use selected task on next Save',()=>{if(!still()||working||calendarBusy()||!choose.isConnected)return;const t=r.choices.find(x=>x.id===tasks.value);if(!t)return;choice='link';binding={...t};scope=r.scope;onChoice();draw();});
     result.replaceChildren(tasks,choose,text(r.choices.length?'Only current employee tasks in this project.':'No current employee tasks in the selected project.',true));
    }catch{if(still())result.replaceChildren(text('Task choices unavailable, changed or exceed 100. No association selected.',true));}
    finally{if(still()){working=false;draw();}}
   });
   // Separate per-list epoch: project changes cancel held reads and discard
   // old selected bindings without disabling future explicit project refresh.
   select.addEventListener('change',()=>{if(!activeRoster()||calendarBusy())return;listEpoch++;working=false;revokeChoice();result.replaceChildren();draw();});
   body.replaceChildren(select,load,result);
  }catch{if(q.active())body.replaceChildren(text('Project choices unavailable. Reopen Calendar.',true));}
  finally{end(q);}
 }
 async function inspectCurrent(old){
  choice=choice==='keep'?'keep':'stale';binding=null;scope=null;const q=begin();notice.textContent='Reading the exact linked task…';
  try{
   const v=await calendarTaskCall('harnessCalendarTaskCurrent',q.rev,old.id);if(!q.active())return;
   if(!validResponse(v,q.rev,['appointmentId','taskId','projectId','employeeId','status','task'])||v.appointmentId!==old.id||v.taskId!==old.taskId||v.projectId!==old.taskProjectId||v.employeeId!==old.employeeId||
    !(v.status==='unavailable'&&v.task===null||v.status==='recorded'&&validTask(v.task,old.taskProjectId)&&v.task.id===old.taskId&&v.task.employeeId===old.employeeId))throw fail();
   const unlink=button('Unlink task on next Save',()=>{if(!q.active()||working||calendarBusy()||!unlink.isConnected)return;choice=null;scope=v.scope;binding=null;onChoice();draw();});
   body.replaceChildren(text(v.status==='recorded'?v.task.title+' · '+v.task.employee+' · '+v.task.project+' · recorded '+v.task.status+' · '+v.task.id:'Historical task unavailable or employee/project association changed. The saved reference is retained until you explicitly unlink it.',true),unlink);
  }catch{if(q.active())body.replaceChildren(text('Saved task review unavailable. Reload Calendar.',true));}
  finally{end(q);}
 }
 async function save(input){
  if(working)throw fail();if(choice==='keep')return null;
  if(choice==='stale'||!current()||!id(scope)||choice==='link'&&!binding)throw fail();
  const q=generation,rev=getCalendar().revision,selectedId=getSelected(),old=selected(),link=choice==='link'?{...binding}:null,oldIds=new Set(getCalendar().events.map(e=>e.id)),s=scope;
  const r=await calendarTaskCall('harnessCalendarTaskChange',s,{...input,taskLink:link});
  if(!current()||generation!==q||getSelected()!==selectedId||getCalendar().revision!==rev)throw fail();
  if(!exact(r,['version','revision','events','worldId','scope'])||r.worldId!==worldId||r.scope!==s||r.version!==3||!id(r.revision)||r.revision===rev||!Array.isArray(r.events)||r.events.length>100)throw fail();
  const e=selectedId?r.events.find(x=>x.id===selectedId):r.events.find(x=>!oldIds.has(x.id));
  if(!e||!id(e.id)||e.taskId!==(link?.id??null)||e.taskProjectId!==(link?.projectId??null)||e.employeeId!==(link?.employeeId??old?.employeeId??null)||e.start!==input.start||e.end!==input.end)throw fail();
  return r;
 }
 section.append(node('h3','Optional task association'),text('Link one actual local task and its current employee. A reference is not an assignment, schedule, attendance or authorization. Status is a retained snapshot; missing tasks remain historical references.',true),notice,body);draw();
 return {section,reset,draw,save};
}
