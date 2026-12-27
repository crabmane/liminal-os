// The Engineering District's employee office. A desk assignment is just a saved
// location; the existing Command Mode owns all task execution and approval controls.
import { openCommand } from './command-panel.mjs';
import { openMemory } from './memory-panel.mjs';
import { workforcePanel } from './workforce-panel.mjs';

export async function officePanel(ctx) {
  const {call,act,say,open,node,button,row,text,box}=ctx;
  const view = await call('harnessOffice');
  const out = node('div', null, {class:'employee-office'});
  out.append(text('One desk in the Engineering District. Assign a current employee to see their recorded task budget and project memories. Assigning a desk does not start work, move permissions or change an appointment.',true));
  const employee = view.employee;
  const choices = node('select',null,{'aria-label':'Office employee'});
  choices.append(node('option','Choose an employee',{value:'',selected:!employee||employee.former}));
  for(const a of view.choices) choices.append(node('option',a.name+' · '+a.profession,{value:a.id,selected:employee?.id===a.id}));
  const assign = button('Assign employee to office',()=>act(async()=>{
    await call('harnessOfficeAssign',{agentId:choices.value,expectedAgentId:employee?.id??null,expectedRevision:view.revision});
    say('Office assignment saved. No work started.');
  }),false,true);
  const ready = ()=>{assign.disabled=!view.choices.some(a=>a.id===choices.value)||choices.value===employee?.id;};
  choices.addEventListener('change',ready);
  out.append(row(choices,assign,button('Vacate office',()=>act(async()=>{
    await call('harnessOfficeAssign',{agentId:null,expectedAgentId:employee?.id??null,expectedRevision:view.revision});
    say('Office vacated; the employee and records stay.');
  }),false,!employee)),row(button('Manage employees in Command Mode',()=>open('command')),button('Human Resources',()=>open('hr'))));
  if(!employee) {
    out.append(text('The desk is vacant. Create an employee in Command Mode or hire one in HR, then assign them here.',true));
    return out;
  }
  out.append(box(node('h3',employee.name+' · '+employee.profession),
    text('Department: '+(employee.department??'Unassigned')),
    text(employee.former?'Former employee (historical desk; no new work)':('Recorded state: '+employee.state)),
    text(employee.providerLabel+(employee.scripted?' · scripted, not AI':''),true),
    row(button('Open assigned employee in Command Mode',()=>{openCommand(employee.id);open('command');},true,employee.former))));
  const workforce=workforcePanel(ctx,employee.id);out.append(workforce);
  choices.addEventListener('change',()=>workforce.dispatchEvent(new workforce.ownerDocument.defaultView.Event('workforce-invalidate')));

  const history=node('section',null,{'aria-label':'Office assignment evidence'}),historyResult=node('div',null,{'role':'status','aria-live':'polite'});
  let historyEpoch=0;
  const historyCurrent=()=>history.isConnected&&ctx.isCurrent?.()!==false&&choices.value===employee.id;
  const historyButton=button('Read office assignment history',async()=>{
    if(!historyCurrent())return;
    const epoch=++historyEpoch,current=()=>historyCurrent()&&historyEpoch===epoch;
    historyButton.disabled=true;historyResult.replaceChildren(text('Reading recorded desk changes…',true));
    try{
      const r=await call('harnessOfficeAssignmentHistory',view.worldId,view.scope,{employeeId:employee.id,revision:view.revision});
      if(!current())return;
      if(r?.version!==1||r.worldId!==view.worldId||r.scope!==view.scope||r.employeeId!==employee.id||r.revision!==view.revision||
         typeof r.truncated!=='boolean'||r.schedule!==null||r.availability!==null||!Array.isArray(r.records)||r.records.length>100)throw Error('Invalid evidence.');
      const labels={assigned:'Assigned to this desk',vacated:'Vacated this desk',replaced:'Replaced at this desk'};
      let previous=Infinity;
      for(const a of r.records){
        if(!a||Object.keys(a).length!==3||!Number.isSafeInteger(a.receiptId)||a.receiptId<=0||a.receiptId>=previous||
           !Number.isSafeInteger(a.at)||a.at<0||a.at>8640000000000000||!Object.hasOwn(labels,a.change))throw Error('Invalid receipt.');
        previous=a.receiptId;
      }
      // Exact current desk metadata check after the possibly held evidence
      // reply. It reads no history or employee data and never opens a runtime.
      const verified=await call('harnessOfficeAssignmentCurrent',view.worldId,view.scope,{employeeId:employee.id,revision:view.revision});
      if(!current())return;
      if(verified?.version!==1||verified.current!==true||verified.worldId!==view.worldId||verified.scope!==view.scope||verified.employeeId!==employee.id||verified.revision!==view.revision)throw Error('Office revision changed.');
      historyResult.replaceChildren(text(r.truncated?'Bounded recent evidence only; older receipts may be outside this review.':'Recorded desk-change evidence in the reviewed range.',true));
      if(!r.records.length)historyResult.append(text('No matching receipt in this review. This does not establish when or whether the employee was present.',true));
      else for(const a of r.records)historyResult.append(box(text('Receipt #'+a.receiptId+' · '+labels[a.change]),text(new Date(a.at).toISOString()+' UTC receipt timestamp',true)));
    }catch{if(current())historyResult.replaceChildren(text('Office assignment evidence unavailable. Reopen the selected office.',true));}
    finally{if(current())historyButton.disabled=false;}
  });
  choices.addEventListener('change',()=>{historyEpoch++;historyResult.replaceChildren(text('Selection changed. Reopen the assigned office to read evidence.',true));historyButton.disabled=choices.value!==employee.id;});
  history.append(node('h3','Recorded desk assignment history'),text('Actual local assignment receipts for this employee only. No attendance, staffing capacity, working hours, availability or schedule is inferred. Only explicitly linked v2 calendar appointments have an employee association; earlier unlinked appointments remain owner-only.',true),historyButton,historyResult);
  out.append(history);

  const appointments=node('section',null,{'aria-label':'Linked office appointments'}),appointmentResult=node('div',null,{'role':'status','aria-live':'polite'});
  let appointmentEpoch=0;
  const appointmentCurrent=()=>appointments.isConnected&&ctx.isCurrent?.()!==false&&choices.value===employee.id;
  const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
  const localTime=ms=>Number.isSafeInteger(ms)&&ms%60000===0&&ms>=Date.UTC(2000,0,1)&&ms<Date.UTC(2101,0,1);
  const appointmentButton=button('Read linked employee appointments',async()=>{
    if(!appointmentCurrent())return;
    const epoch=++appointmentEpoch,current=()=>appointmentCurrent()&&appointmentEpoch===epoch;
    appointmentButton.disabled=true;appointmentResult.replaceChildren(text('Reading explicitly linked local appointments…',true));
    try{
      const binding={employeeId:employee.id,revision:view.revision};
      const r=await call('harnessOfficeLinkedAppointments',view.worldId,view.scope,binding);
      if(!current())return;
      if(r?.version!==1||r.worldId!==view.worldId||r.scope!==view.scope||r.employeeId!==employee.id||r.revision!==view.revision||
        !(r.calendarRevision===null||uuid(r.calendarRevision))||r.schedule!==null||r.availability!==null||!Array.isArray(r.appointments)||r.appointments.length>100)throw Error('Invalid appointment evidence.');
      const seen=new Set();
      for(const a of r.appointments){
        if(!a||Object.keys(a).length!==4||!uuid(a.id)||seen.has(a.id)||typeof a.title!=='string'||a.title.length<1||a.title.length>120||a.title!==a.title.trim()||/[\x00-\x1f\x7f]/.test(a.title)||!localTime(a.start)||!localTime(a.end)||a.end<=a.start)throw Error('Invalid appointment evidence.');
        seen.add(a.id);
      }
      const checked=await call('harnessOfficeLinkedAppointmentsCurrent',view.worldId,view.scope,{...binding,calendarRevision:r.calendarRevision});
      if(!current())return;
      if(checked?.version!==1||checked.current!==true||checked.worldId!==view.worldId||checked.scope!==view.scope||checked.employeeId!==employee.id||checked.revision!==view.revision||checked.calendarRevision!==r.calendarRevision)throw Error('Calendar or desk changed.');
      appointmentResult.replaceChildren(text('Historical/local appointment snapshot as read. Times shown in UTC. Re-read to refresh.',true));
      if(!r.appointments.length)appointmentResult.append(text('No explicitly linked appointment in the current saved calendar.',true));
      for(const a of r.appointments)appointmentResult.append(box(node('strong',a.title.replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/gu,ch=>'\\u{'+ch.codePointAt(0).toString(16).toUpperCase()+'}')),text(new Date(a.start).toISOString()+' – '+new Date(a.end).toISOString()+' UTC',true)));
    }catch{if(current())appointmentResult.replaceChildren(text('Office appointment evidence unavailable. Reopen the selected office and re-read.',true));}
    finally{if(current())appointmentButton.disabled=false;}
  });
  choices.addEventListener('change',()=>{appointmentEpoch++;appointmentResult.replaceChildren(text('Selection changed. Reopen the assigned office to read linked appointments.',true));appointmentButton.disabled=choices.value!==employee.id;});
  appointments.append(node('h3','Explicitly linked local appointments'),text('Appointments intentionally linked to the assigned employee in Calendar, including retained former-employee associations. Owner-only and other employee appointments are excluded. Nothing schedules work or establishes attendance, actual working hours, availability or capacity.',true),appointmentButton,appointmentResult);
  out.append(appointments);
  const l=view.ledger;
  out.append(node('h3','Recorded computational ledger'),
    text(l.tasks+' tasks · '+l.done+' done · '+l.open+' open · '+l.stopped+' stopped'),
    text(l.tokensIn+' input / '+l.tokensOut+' output tokens'+(l.estimated?' (includes estimates)':' (recorded counts)')+' · '+l.steps+' recorded steps · '+l.ms+' ms'),
    text(l.scriptedSteps+' recorded scripted steps use no model tokens or model API fees. Total API cost is unknown; this ledger does not receive pricing, subscriptions, failed-call costs or electricity bills.',true),
    node('h3','Recent task budgets ('+view.tasks.length+' of '+l.tasks+')'));
  if(!view.tasks.length)out.append(text('No tasks for this employee yet.',true));
  for(const t of view.tasks)out.append(box(node('strong',t.title+' · '+t.status),
    text('Token limit: '+t.budget.maxTokens+' · Used: '+(t.usage.tokensIn+t.usage.tokensOut)+(t.usage.estimated?' (includes estimates)':'')+
      ' · Recorded remaining: '+Math.max(0,t.budget.maxTokens-t.usage.tokensIn-t.usage.tokensOut)),
    text(t.dispatchBudget?.available?'Dispatch attempts: '+t.dispatchBudget.attemptsUsed+' / '+t.dispatchBudget.attemptLimit+' · '+t.dispatchBudget.recordedReplies+' recorded replies · '+t.dispatchBudget.unreturnedReservations+' without a recorded reply':(t.dispatchBudget?.reason??'Dispatch budget unavailable.'),true),
    text('Time guard: '+t.budget.maxMs+' ms · Recorded: '+t.usage.ms+' ms. Neither token nor time guard guarantees provider usage or cost.',true)));
  out.append(node('h3','Task reports in the Memory Archive ('+view.memories.length+' of '+view.memoryCount+')'));
  if(!view.memories.length)out.append(text('No attributed task reports for this employee yet.',true));
  for(const m of view.memories)out.append(box(node('strong',m.title),text(m.attribution,true),text(m.excerpt),
    button('Read full memory: '+m.title,()=>{openMemory(m.id);open('memory');})));
  return out;
}
