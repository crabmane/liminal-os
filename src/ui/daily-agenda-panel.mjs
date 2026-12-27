import {civilDate,dayWindow,appointmentProjection,sortedAppointments,validAgenda} from '../core/daily-agenda-model.mjs';
export const RESET='liminal-daily-agenda-reset';
const minutes=m=>`${m} min`;
const label=(ms,zone)=>new Date(ms).toLocaleString(undefined,{timeZone:zone,year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'});
// A saved editor revision is the other half of the read: if another editor
// changed appointments, explicitly reload rather than mix old/new views.
function matchesSaved(r,calendar){
 if(!calendar||r.revision!==calendar.revision||!Array.isArray(calendar.events)||calendar.events.length>100)return false;
 try{
  const entries=sortedAppointments(calendar.events.filter(e=>e.start<r.window.end&&e.end>r.window.start).map(e=>appointmentProjection(e,r.window)));
  return entries.length===r.appointments.length&&entries.every((e,i)=>Object.keys(e).every(k=>e[k]===r.appointments[i][k]));
 }catch{return false;}
}
export function dailyAgendaPanel({node,row,text,button,worldId,dailyAgendaCurrent=()=>false,dailyAgendaCall,calendarBusy,getCalendar}){
 const section=node('section',null,{'aria-label':'Saved daily agenda'}),date=node('input',null,{type:'date',min:'2000-01-01',max:'2100-12-31','aria-label':'Agenda local date'}),out=node('div',null,{role:'status','aria-live':'polite'});
 date.value=civilDate(Date.now());let turn=0,busy=false;
 const active=()=>section.isConnected&&dailyAgendaCurrent(),ready=()=>active()&&!calendarBusy();
 function sync(){load.disabled=busy||calendarBusy();date.disabled=calendarBusy();}
 function reset(){turn++;busy=false;out.replaceChildren(text('No daily snapshot loaded. Choose a date and read saved appointments.',true));sync();}
 const load=button('Read daily agenda',async()=>{
  if(!ready()||busy||!section.contains(load)||!section.contains(date))return;
  const chosen=date.value,calendar=getCalendar();try{dayWindow(chosen);}catch{out.replaceChildren(text('Choose a valid local calendar day (2000–2100).',true));return;}
  const n=++turn;busy=true;sync();out.replaceChildren(text('Reading saved calendar day…',true));
  const owns=()=>ready()&&n===turn&&date.value===chosen&&getCalendar()===calendar&&section.contains(load)&&section.contains(date);
  try{
   const v=await dailyAgendaCall(chosen);if(!owns())return;
   if(!validAgenda(v,worldId,chosen)||!matchesSaved(v,calendar))throw Error();
   const w=v.window,items=[node('h4','Saved day · '+w.day+' ('+w.zone+')'),text('Day window: '+label(w.start,w.zone)+' – '+label(w.end,w.zone)+' · '+minutes((w.end-w.start)/60000)),
    text(v.appointments.length+' intersecting saved appointment(s) · '+minutes(v.scheduledMinutes)+' covered · '+minutes(v.overlapMinutes)+' with overlapping appointments',true)];
   for(const e of v.appointments)items.push(text(e.title+' · '+label(e.clippedStart,w.zone)+' – '+label(e.clippedEnd,w.zone)+(e.start<w.start?' · continued from previous day':'')+(e.end>w.end?' · continues after this day':'')+(e.employeeLinked?' · employee-linked local record':' · owner appointment')));
   if(!v.appointments.length)items.push(text('No saved appointments intersect this day.',true));
   items.push(node('h4','Unbooked blocks in saved appointments only'));
   for(const g of v.unbooked)items.push(text(label(g.start,w.zone)+' – '+label(g.end,w.zone)+' · '+minutes((g.end-g.start)/60000),true));
   if(!v.unbooked.length)items.push(text('No unbooked interval in the saved day.',true));
   items.push(text('This is a read-time local snapshot, not free/busy availability, attendance, work hours, reminders or alarms. Unsaved drafts and other calendars are not included.',true));out.replaceChildren(...items);
  }catch{if(owns())out.replaceChildren(text('Daily agenda unavailable or saved calendar changed. Reload Calendar and read again.',true));}
  finally{if(n===turn&&active()){busy=false;sync();}}
 });
 section.addEventListener(RESET,reset);date.addEventListener('input',()=>{if(active())reset();});date.addEventListener('change',()=>{if(active())reset();});
 section.append(node('h3','Daily planning · local calendar'),text('Review one civil day of the saved owner calendar, including overnight and overlapping appointments. Nothing is scheduled or dispatched.',true),row(date,load),out);reset();return {section,reset};
}
