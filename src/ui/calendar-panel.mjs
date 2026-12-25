// Owner appointments are inert local records; this UI has no dispatch hook.
const pad=n=>String(n).padStart(2,'0');
const localField=ms=>{const d=new Date(ms);return [d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-')+'T'+pad(d.getHours())+':'+pad(d.getMinutes());};
export function localMinute(s){
  if(typeof s!=='string'||s.length!==16||!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(s))throw Error('Choose a local date and time.');
  const d=new Date(s);
  if(!Number.isFinite(+d)||localField(+d)!==s)throw Error('This local time does not exist.');
  return +d;
}
const label=ms=>new Date(ms).toLocaleString(undefined,{year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'});
export async function calendarPanel({call,node,button,text,row}){
  const out=node('div',null,{class:'local-calendar'});
  out.append(text('This world’s private local appointments. Times are saved as UTC instants and shown in your system time zone. Nonexistent local times are refused; new repeated times use the earlier occurrence. No alarms, task starts, agent scheduling or external synchronization.',true));
  const status=node('p','',{role:'status','aria-live':'polite'});
  const list=node('div',null,{'aria-label':'Appointments'});
  const title=node('input',null,{type:'text',maxlength:120,'aria-label':'Appointment title'});
  const start=node('input',null,{type:'datetime-local','aria-label':'Appointment start'});
  const end=node('input',null,{type:'datetime-local','aria-label':'Appointment end'});
  let saved=await call('harnessCalendar'),selected=null,busy=false,confirmRemove=null;
  const clear=()=>{selected=null;confirmRemove=null;title.value='';start.value='';end.value='';draw();};
  async function run(fn){if(busy||!out.isConnected)return;busy=true;draw();try{await fn();}catch(e){status.textContent=e.message;}finally{busy=false;draw();}}
  const add=button('New appointment',()=>{if(!busy)clear();});
  const reload=button('Reload calendar (discard draft)',()=>run(async()=>{saved=await call('harnessCalendar');clear();status.textContent='Calendar reloaded.';}));
  const save=button('Save appointment',()=>run(async()=>{
    const original=saved.events.find(e=>e.id===selected);
    // If the wall clock repeats at a fall-back transition, editing only a title
    // preserves the original UTC instant rather than picking the other occurrence.
    const instant=(field,key)=>original&&localField(original[key])===field.value?original[key]:localMinute(field.value);
    const input={op:selected?'update':'create',expectedRevision:saved.revision,title:title.value,start:instant(start,'start'),end:instant(end,'end')};
    if(selected)input.id=selected;
    saved=await call('harnessCalendarChange',input);clear();status.textContent='Appointment saved.';
  }));
  const remove=button('Remove appointment',()=>{
    if(busy||!selected)return;
    if(confirmRemove!==selected){confirmRemove=selected;status.textContent='Press Confirm removal to delete this appointment.';draw();return;}
    run(async()=>{saved=await call('harnessCalendarChange',{op:'remove',expectedRevision:saved.revision,id:selected});clear();status.textContent='Appointment removed.';});
  });
  function draw(){
    list.replaceChildren();
    for(const e of saved.events){
      const b=button(e.title,()=>{if(busy)return;selected=e.id;confirmRemove=null;title.value=e.title;start.value=localField(e.start);end.value=localField(e.end);draw();title.focus();});
      b.setAttribute('data-appointment-id',e.id);
      b.disabled=busy;list.append(row(b,text(label(e.start)+' – '+label(e.end),true)));
    }
    if(!saved.events.length)list.append(text('No appointments saved.',true));
    add.disabled=reload.disabled=save.disabled=busy;remove.disabled=busy||!selected;
    remove.textContent=confirmRemove?'Confirm removal':'Remove appointment';
  }
  out.append(status,list,row(add,reload),node('p','Appointment title'),title,node('p','Starts (local)'),start,node('p','Ends (local)'),end,row(save,remove));
  draw();return out;
}
