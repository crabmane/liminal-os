// Approval Office: everything that waits for the owner, in one queue, and what was decided. It
// reads the harness's own records. A press here is the same decision as in Command Mode or the
// Automation Plant: it approves or denies that one exact call or step and nothing else. What an
// outside client proposes is shown whole, as a stranger's text, and decided here in the same way.
import { clientNames } from './comms-panel.mjs';
const RISK={read:'reads',write:'changes a file or a record',delegate:'hands work to another agent',command:'runs a command',plugin:'calls a plugin'};
const SCRIPTED=' (scripted, not AI)';
const WAS={approved:'Approved',denied:'Denied',used:'Approved and carried out',void:'Ended before a decision'};

// Kept between draws: the file write being read whole.
const ui={whole:null};

export async function approvalsPanel(ctx){
  const {call,act,say,open,node,button,row,text,box}=ctx;
  const office=await call('harnessApprovalOffice');
  let whole=null;
  if(ui.whole&&office.items.some(x=>x.id===ui.whole)){try{whole=await call('harnessApprovalWhole',ui.whole);}catch{ui.whole=null;}}else ui.whole=null;
  const out=node('section',null,{class:'approvals'});
  const ago=ms=>ms==null?'':ms<60000?'under a minute':ms<3600000?Math.floor(ms/60000)+' min':ms<86400000?Math.floor(ms/3600000)+' h':Math.floor(ms/86400000)+' d';
  const when=at=>new Date(at).toISOString().slice(0,16).replace('T',' ')+' UTC';
  // A request is named by what does not change while it waits: who asks, for what, in which task.
  // A workflow step always carries its own step id: two steps of one run may share a title, and
  // a decided step leaves this screen, so nothing else would keep the name the same. One that
  // still reads the same as another on this screen, waiting or decided below, carries the start
  // of its own id too (a step, of its run), never a position in the list. So a request keeps its
  // name when another is decided, and a name is never passed from one request to another.
  // A proposal always carries the start of its own id: one client may propose the same thing twice.
  const clients=clientNames(office.clients), who=x=>clients.has(x.grantId)?'“'+clients.get(x.grantId)+'”':x.client;
  const label=x=>x.kind==='mcp'?who(x)+'’s proposal of '+x.what+' ('+x.id.slice(0,8)+')':x.kind==='step'?x.workflow+' · '+x.title+' (step '+x.stepId+')':x.agentName+'’s '+x.tool.replaceAll('_',' ')+' in “'+x.taskTitle+'”';
  const heard=x=>label(x).toLowerCase().replace(/\s+/g,' ').trim(), shared=new Map();
  for(const x of [...office.items,...office.history])shared.set(heard(x),(shared.get(heard(x))??0)+1);
  const named=new Map(office.items.map(x=>[x.id,label(x)+(shared.get(heard(x))>1?' ('+String(x.id).slice(0,8)+')':'')]));

  out.append(text('Everything that waits for you, longest wait first. An approval is for one exact call, step or proposal: it cannot be reused, and it grants nothing beyond it.'),
    text('An agent’s autonomy level decides what it may ask for at all; you set it in its personnel file. Nothing here is decided for you.',true));

  out.append(node('h3','Waiting for you ('+office.items.length+')'));
  if(!office.items.length)out.append(text('Nothing is waiting.',true));
  for(const x of office.items){
    const name=named.get(x.id);
    if(x.kind==='call'){
      out.append(box(node('strong',x.agentName+(x.scripted?SCRIPTED:'')+' wants to '+x.tool.replaceAll('_',' ')),
        text('This '+(RISK[x.risk]??x.risk)+' · task “'+x.taskTitle+'” in '+x.projectName+(x.plan?' · step '+x.plan.seq+' of the plan “'+x.plan.title+'”':'')+' · autonomy level '+x.level+' · waiting '+ago(x.waitingMs),true),
        node('pre',x.summary,{class:'approvals-call'}),
        // A file longer than the summary is read whole here, before the decision: the approval is for all of it.
        ...(x.more?(ui.whole===x.id&&whole?[text('The whole file, '+whole.characters+' characters, to be written to '+whole.path+':',true),node('pre',whole.content,{class:'approvals-call approvals-whole'}),
          row(button('Fold away all of '+name,()=>act(async()=>{ui.whole=null;})))]:[row(button('Read all of '+name,()=>act(async()=>{ui.whole=x.id;})))]):[]),
        row(button('Approve '+name,()=>act(async()=>{await call('harnessDecide',x.id,'approved');say('Approved. The agent goes on with that one call.');}),true),
          button('Deny '+name,()=>act(async()=>{await call('harnessDecide',x.id,'denied');say('Denied. The agent is told.');})))));
    }else if(x.kind==='mcp'){
      const decide=(word,decision,main)=>button(word+' '+name,()=>act(async()=>{say((await call('harnessMcpDecide',x.id,decision,x.mark)).ending);}),main);
      out.append(box(node('strong',who(x)+' proposes '+x.what),text('This is text written by an outside client, a program you let in. Nothing has been changed. · waiting '+ago(x.waitingMs),true),
        ...x.fields.flatMap(f=>f.long?[text(f.label+':',true),node('pre',f.text,{class:'approvals-call'})]:[text(f.label+': '+f.text)]),
        ...(x.hidden?[text(x.hidden+(x.hidden===1?' character in it does not show, or shows as something else. It is':' characters in it do not show, or show as something else. They are')+' printed here as \\u{…} codes, and would be kept as sent.')]:[]),
        ...(x.why?[text(x.why)]:[]),
        row(...(x.canApprove?[decide('Approve','approve',true)]:[]),decide('Deny','deny'))));
    }else{
      out.append(box(node('strong','Workflow “'+x.workflow+'” waits at “'+x.title+'”'),
        text((x.stepKind==='check'?'A check that runs as you, not in a sandbox':'A step that asks for your go-ahead')+(x.at?' · waiting '+ago(x.waitingMs):''),true),
        node('pre',x.summary,{class:'approvals-call'}),
        row(button('Approve '+name,()=>act(async()=>{await call('harnessWorkflowDecide',x.runId,x.stepId,'approved');say('Approved. The workflow goes on.');}),true),
          button('Deny '+name,()=>act(async()=>{await call('harnessWorkflowDecide',x.runId,x.stepId,'denied');say('Denied. The workflow is told.');})))));
    }
  }

  out.append(node('h3','Decided ('+office.history.length+')'),text('Tool calls you decided, newest first, and calls that ended before a decision. Workflow decisions are in each run’s own record.',true));
  if(!office.history.length)out.append(text(office.proposals.length?'No tool call has been decided yet.':'Nothing has been decided yet.',true));
  else{
    const list=node('ol',null,{class:'approvals-history'});
    for(const d of office.history)list.append(node('li',when(d.at)+' · '+(WAS[d.status]??d.status)+' · '+d.agentName+(d.scripted?SCRIPTED:'')+' · '+d.tool.replaceAll('_',' ')+' · task “'+d.taskTitle+'”'));
    out.append(list);
  }
  if(office.proposals.length){
    const list=node('ol',null,{class:'approvals-history'});
    for(const r of office.proposals)list.append(node('li',when(r.decidedAt??r.at)+' · '+who(r)+' proposed '+r.summary+' · '+r.ending));
    out.append(node('h3','Proposals of outside clients, decided ('+office.proposals.length+')'),list);
  }
  out.append(row(button('Open Command Mode',()=>open('command')),button('Open the Automation Plant',()=>open('automation'))));
  return out;
}
