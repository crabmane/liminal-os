// Approval Office: everything that waits for the owner, in one queue, and what was decided. It
// reads the harness's own records. A press here is the same decision as in Command Mode or the
// Automation Plant: it approves or denies that one exact call or step and nothing else.
import { nameAll } from './names.mjs';
const RISK={read:'reads',write:'changes a file or a record',delegate:'hands work to another agent',command:'runs a command',plugin:'calls a plugin'};
const WAS={approved:'Approved',denied:'Denied',used:'Approved and carried out',void:'Ended before a decision'};

export async function approvalsPanel(ctx){
  const {call,act,say,open,node,button,row,text,box}=ctx;
  const office=await call('harnessApprovalOffice');
  const out=node('section',null,{class:'approvals'});
  const ago=ms=>ms==null?'':ms<60000?'under a minute':ms<3600000?Math.floor(ms/60000)+' min':ms<86400000?Math.floor(ms/3600000)+' h':Math.floor(ms/86400000)+' d';
  const when=at=>new Date(at).toISOString().slice(0,16).replace('T',' ')+' UTC';
  // Two requests may read the same. Each keeps a control name of its own while it waits.
  const named=nameAll(office.items,{label:x=>x.kind==='call'?x.agentName+'’s '+x.tool.replaceAll('_',' '):x.workflow+' · '+x.title,made:x=>x.at??0});

  out.append(text('Everything that waits for you, longest wait first. An approval is for one exact call or step: it cannot be reused, and it grants nothing beyond it.'),
    text('An agent’s autonomy level decides what it may ask for at all; you set it in its personnel file. Nothing here is decided for you.',true));

  out.append(node('h3','Waiting for you ('+office.items.length+')'));
  if(!office.items.length)out.append(text('Nothing is waiting.',true));
  for(const x of office.items){
    const name=named.get(x.id);
    if(x.kind==='call'){
      out.append(box(node('strong',x.agentName+' wants to '+x.tool.replaceAll('_',' ')),
        text('This '+(RISK[x.risk]??x.risk)+' · task “'+x.taskTitle+'” in '+x.projectName+(x.plan?' · step '+x.plan.seq+' of the plan “'+x.plan.title+'”':'')+' · autonomy level '+x.level+' · waiting '+ago(x.waitingMs),true),
        node('pre',x.summary,{class:'approvals-call'}),
        row(button('Approve '+name,()=>act(async()=>{await call('harnessDecide',x.id,'approved');say('Approved. The agent goes on with that one call.');}),true),
          button('Deny '+name,()=>act(async()=>{await call('harnessDecide',x.id,'denied');say('Denied. The agent is told.');})))));
    }else{
      out.append(box(node('strong','Workflow “'+x.workflow+'” waits at “'+x.title+'”'),
        text((x.stepKind==='check'?'A check that runs as you, not in a sandbox':'A step that asks for your go-ahead')+(x.at?' · waiting '+ago(x.waitingMs):''),true),
        node('pre',x.summary,{class:'approvals-call'}),
        row(button('Approve '+name,()=>act(async()=>{await call('harnessWorkflowDecide',x.runId,x.stepId,'approved');say('Approved. The workflow goes on.');}),true),
          button('Deny '+name,()=>act(async()=>{await call('harnessWorkflowDecide',x.runId,x.stepId,'denied');say('Denied. The workflow is told.');})))));
    }
  }

  out.append(node('h3','Decided ('+office.history.length+')'),text('Tool calls you decided, newest first, and calls that ended before a decision. Workflow decisions are in each run’s own record.',true));
  if(!office.history.length)out.append(text('Nothing has been decided yet.',true));
  else{
    const list=node('ol',null,{class:'approvals-history'});
    for(const d of office.history)list.append(node('li',when(d.at)+' · '+(WAS[d.status]??d.status)+' · '+d.agentName+' · '+d.tool.replaceAll('_',' ')+' · task “'+d.taskTitle+'”'));
    out.append(list);
  }
  out.append(row(button('Open Command Mode',()=>open('command')),button('Open the Automation Plant',()=>open('automation'))));
  return out;
}
