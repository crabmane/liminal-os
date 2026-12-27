import {calendarTaskPanel} from './calendar-task-panel.mjs';
// Owner appointments are inert local records; this UI has no dispatch hook.
import {dailyAgendaPanel} from './daily-agenda-panel.mjs';
const pad=n=>String(n).padStart(2,'0');
const localField=ms=>{const d=new Date(ms);return [d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-')+'T'+pad(d.getHours())+':'+pad(d.getMinutes());};
export function localMinute(s){
  if(typeof s!=='string'||s.length!==16||!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(s))throw Error('Choose a local date and time.');
  const d=new Date(s);
  if(!Number.isFinite(+d)||localField(+d)!==s)throw Error('This local time does not exist.');
  return +d;
}
const label=ms=>new Date(ms).toLocaleString(undefined,{year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'});
export async function calendarPanel(ctx){
  const {call,node,button,text,row,isCurrent=()=>true}=ctx;
  const out=node('div',null,{class:'local-calendar'});
  out.append(text('This world’s private local appointments. Times are saved as UTC instants and shown in your system time zone. Nonexistent local times are refused; new repeated times use the earlier occurrence. No alarms, task starts, agent scheduling or external synchronization.',true));
  const status=node('p','',{role:'status','aria-live':'polite'});
  const list=node('div',null,{'aria-label':'Appointments'});
  const title=node('input',null,{type:'text',maxlength:120,'aria-label':'Appointment title'});
  const start=node('input',null,{type:'datetime-local','aria-label':'Appointment start'});
  const end=node('input',null,{type:'datetime-local','aria-label':'Appointment end'});
  let saved=await call('harnessCalendar'),selected=null,busy=false,confirmRemove=null,roster=null,linkChoice='keep';
  const current=()=>out.isConnected&&isCurrent();
  const agenda=dailyAgendaPanel({...ctx,calendarBusy:()=>busy,getCalendar:()=>saved});
  const employeeSelect=node('select',null,{'aria-label':'Appointment employee association'});
  const employeeHint=node('p','',{role:'status'});
  const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
  const validateRoster=r=>{
    if(!r||typeof r.worldId!=='string'||!uuid(r.scope)||r.revision!==saved.revision||
      !Array.isArray(r.choices)||!Array.isArray(r.historical)||r.choices.length+r.historical.length>500)throw Error('Calendar changed. Reload before choosing an employee.');
    const all=[...r.choices,...r.historical];
    if(new Set(all.map(e=>e?.id)).size!==all.length||all.some(e=>!e||Object.keys(e).length!==2||!uuid(e.id)||typeof e.name!=='string'||!e.name.trim()||e.name.length>240||/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\uFFFD]/u.test(e.name)))throw Error('Employee choices unavailable.');
    return r;
  };
  const taskLink=calendarTaskPanel({...ctx,getCalendar:()=>saved,getSelected:()=>selected,calendarBusy:()=>busy,onChoice:()=>{linkChoice='keep';draw();}});
  const clear=()=>{taskLink.reset();selected=null;confirmRemove=null;linkChoice='keep';title.value='';start.value='';end.value='';draw();};
  async function run(fn){if(busy||!current())return;busy=true;agenda.reset();draw();try{await fn();}catch(e){if(current())status.textContent=e.message;}finally{busy=false;if(current()){agenda.reset();draw();}}}
  const add=button('New appointment',()=>{if(!busy)clear();});
  const reload=button('Reload calendar (discard draft)',()=>run(async()=>{const next=await call('harnessCalendar');if(!current())return;saved=next;roster=null;clear();status.textContent='Calendar reloaded.';}));
  const loadEmployees=button('Choose employee association',()=>run(async()=>{
    const value=await call('harnessCalendarEmployeeRoster');if(!current())return;
    roster=validateRoster(value);linkChoice='keep';status.textContent='Choose an optional association, then save deliberately. No agent work is assigned.';
  }));
  employeeSelect.addEventListener('change',()=>{if(!busy&&current()&&roster){taskLink.reset();linkChoice=employeeSelect.value;}});
  const save=button('Save appointment',()=>run(async()=>{
    const original=saved.events.find(e=>e.id===selected);
    // If the wall clock repeats at a fall-back transition, editing only a title
    // preserves the original UTC instant rather than picking the other occurrence.
    const instant=(field,key)=>original&&localField(original[key])===field.value?original[key]:localMinute(field.value);
    const input={op:selected?'update':'create',expectedRevision:saved.revision,title:title.value,start:instant(start,'start'),end:instant(end,'end')};
    if(selected)input.id=selected;
    let next=await taskLink.save(input);if(!current())return;
    if(next){/* Exact selected task association saved by the existing Calendar writer. */}
    else if(linkChoice!=='keep'){
      if(!roster||roster.revision!==saved.revision||linkChoice!=='none'&&!roster.choices.some(e=>e.id===linkChoice))throw Error('Reload calendar and choose a current employee.');
      input.employeeId=linkChoice==='none'?null:linkChoice;
      next=await call('harnessCalendarEmployeeChange',roster.worldId,roster.scope,input);
      if(!current())return;
      if(next?.worldId!==roster.worldId||next.scope!==roster.scope||![1,2,3].includes(next.version)||!uuid(next.revision)||!Array.isArray(next.events))throw Error('Calendar save outcome unavailable. Reload before editing.');
    }else{
      next=await call('harnessCalendarChange',input);if(!current())return;
    }
    saved=next;roster=null;clear();status.textContent='Appointment saved.';
  }));
  const remove=button('Remove appointment',()=>{
    if(busy||!selected)return;
    if(confirmRemove!==selected){confirmRemove=selected;status.textContent='Press Confirm removal to delete this appointment.';draw();return;}
    run(async()=>{const next=await call('harnessCalendarChange',{op:'remove',expectedRevision:saved.revision,id:selected});if(!current())return;saved=next;roster=null;clear();status.textContent='Appointment removed.';});
  });
  function draw(){
    list.replaceChildren();
    for(const e of saved.events){
      const b=button(e.title,()=>{if(busy)return;selected=e.id;taskLink.reset();confirmRemove=null;linkChoice='keep';title.value=e.title;start.value=localField(e.start);end.value=localField(e.end);draw();title.focus();});
      b.setAttribute('data-appointment-id',e.id);
      b.disabled=busy;
      const association=e.employeeId?roster?.historical.find(x=>x.id===e.employeeId)?' · Former employee: '+roster.historical.find(x=>x.id===e.employeeId).name:roster?.choices.find(x=>x.id===e.employeeId)?' · Employee: '+roster.choices.find(x=>x.id===e.employeeId).name:' · Employee-linked historical/local appointment':' · Owner appointment (unlinked)';
      list.append(row(b,text(label(e.start)+' – '+label(e.end)+association+(e.taskId?' · Task-linked appointment':''),true)));
    }
    if(!saved.events.length)list.append(text('No appointments saved.',true));
    employeeSelect.replaceChildren(node('option',selected?'Keep existing association':'Owner appointment (no new link)',{value:'keep',selected:linkChoice==='keep'}));
    if(roster){
      employeeSelect.append(node('option','Explicitly leave unlinked / remove link',{value:'none',selected:linkChoice==='none'}));
      for(const e of roster.choices)employeeSelect.append(node('option',e.name,{value:e.id,selected:linkChoice===e.id}));
    }
    employeeSelect.disabled=busy||!roster;loadEmployees.disabled=busy;
    employeeHint.textContent=roster?'Only current employees can receive new links. Former employee associations remain historical unless explicitly removed.':'Load current employee choices only if you want to link or unlink an appointment.';
    add.disabled=reload.disabled=save.disabled=busy;remove.disabled=busy||!selected;
    remove.textContent=confirmRemove?'Confirm removal':'Remove appointment';taskLink.draw();
  }
  out.append(status,agenda.section,list,row(add,reload),node('p','Appointment title'),title,node('p','Starts (local)'),start,node('p','Ends (local)'),end,node('h3','Optional employee association'),text('A calendar link records an owner-selected appointment only. It does not assign work, establish availability, working hours, attendance or staffing capacity.',true),loadEmployees,employeeSelect,employeeHint,taskLink.section,row(save,remove));
  draw();return out;
}
