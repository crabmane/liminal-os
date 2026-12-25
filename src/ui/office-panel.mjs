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
