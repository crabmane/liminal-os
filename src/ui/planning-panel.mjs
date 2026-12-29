// Planning Room: the owner's objectives, each broken into steps for agents. A started plan makes
// real tasks, one step at a time as the steps before it finish. Everything shown is read from the
// harness: a step's state is its task's state, an estimate is a figure someone wrote, and recorded
// use is what the tasks themselves recorded. A plan grants nothing.
import { nameAll } from './names.mjs';
const SCRIPTED=' (scripted, not AI)';
const STATUS={draft:'Draft',active:'Running',done:'Done',stopped:'Stopped'};
const STATE={pending:'waits for earlier steps',ready:'ready, no task yet',queued:'queued',running:'running',approval:'waiting for your approval',waiting:'waiting for a sub-task',
  done:'done',failed:'failed',cancelled:'cancelled'};
// Kept between draws: which plan is open.
const ui={open:null};

export async function planningPanel(ctx){
  const {call,act,say,open,node,button,row,text,box}=ctx;
  const plans=await call('harnessPlans'), state=await call('harnessState');
  const out=node('section',null,{class:'planning'});
  const field=(name,el)=>{const label=node('label');label.append(node('span',name),el);return label;};
  const select=(caption,items,value)=>{
    const s=node('select',null,{'aria-label':caption});
    for(const [v,label] of items)s.append(node('option',label,{value:v,...(v===(value??items[0]?.[0])?{selected:''}:{})}));
    return s;
  };
  const chosen=s=>[...s.querySelectorAll('option')].find(o=>o.selected)?.getAttribute('value')??s.value??'';
  const line=(caption,value,attrs={})=>{const el=node('input',null,{type:'text',maxlength:'120','aria-label':caption,...attrs});el.value=value??'';return el;};
  const area=(caption,value,max)=>{const el=node('textarea',null,{rows:'4',maxlength:String(max),'aria-label':caption});el.value=value??'';return el;};
  const count=n=>n==null?'not given':Number(n).toLocaleString('en-US');
  const day=at=>new Date(at).toISOString().slice(0,10);
  const number=v=>v.trim()===''?null:Number(v);
  const date=v=>{if(v.trim()==='')return null;const at=Date.parse(v.trim()+'T23:59:59Z');return Number.isFinite(at)?at:NaN;};
  const agents=state.agents.map(a=>[a.id,a.name+(a.scripted?SCRIPTED:'')]), projects=state.projects.map(p=>[p.id,p.name]);
  // Two plans may share a title. Each keeps a control name of its own.
  const named=nameAll(plans,{reserved:['new plan']});

  out.append(text('An objective is broken into steps, each for one agent. Starting a plan makes a real task for every step that waits for nothing; a later step’s task is made when the steps it follows are done, and it is handed their reports as quoted data.'),
    text('A plan grants nothing: each task goes through the same approvals, autonomy levels and spending limits as any other. A deadline is shown and marked when it has passed; it starts and stops nothing.',true));

  out.append(node('h3','Plans ('+plans.length+')'));
  if(!plans.length)out.append(text('None yet. Write one below.',true));
  for(const p of plans){
    const name=named.get(p.id);
    const head=[node('strong',p.title),text(STATUS[p.status]+' · '+p.projectName+' · '+p.done+' of '+p.steps+(p.steps===1?' step':' steps')+' done'
      +(p.failed?' · '+p.failed+' failed':'')+(p.deadline?' · due '+day(p.deadline)+(p.overdue?' (overdue)':''):''),true)];
    if(ui.open!==p.id){out.append(box(...head,row(button('Open '+name,()=>act(async()=>{ui.open=p.id;})))));continue;}
    const v=await call('harnessPlan',p.id);
    const parts=[...head,text('Objective: '+v.objective),...(v.risks?[text('Risks: '+v.risks)]:[]),
      text('Tokens: estimate '+count(v.totals.estimateTokens)+' · recorded '+count(v.totals.actualTokens)+(v.totals.estimated?' (partly estimated)':'')+' · budget '+count(v.budgetTokens)
        +(v.budgetTokens!=null&&v.totals.actualTokens>v.budgetTokens?' (over the budget you wrote)':'')+(v.totals.approvals?' · '+v.totals.approvals+' waiting for your approval':''),true)];
    const list=node('ol',null,{class:'planning-steps'});
    for(const s of v.steps){
      const li=node('li',null,{'data-step':String(s.seq),'data-state':s.state});
      li.append(node('strong',s.title),text((s.agentName??'an agent')+(s.scripted?SCRIPTED:'')+' · '+(STATE[s.state]??s.state)+(s.after.length?' · after step '+s.after.join(', '):'')
        +' · estimate '+count(s.estimateTokens)+' · recorded '+(s.actualTokens==null?'nothing yet':count(s.actualTokens)+(s.estimated?' (estimated)':'')+(s.attempts>1?' over '+s.attempts+' tries':''))
        +(s.deadline?' · due '+day(s.deadline)+(s.overdue?' (overdue)':''):'')+(s.approvals?' · '+s.approvals+' waiting for your approval':''),true),text(s.goal,true));
      if(s.heldBy)li.append(text('Not started: '+s.heldBy));
      if(s.error)li.append(text('Stopped: '+s.error));
      if(v.status==='active'&&(s.state==='failed'||s.state==='cancelled'))li.append(row(button('Try step '+s.seq+' of '+name+' again',()=>act(async()=>{await call('harnessPlanRetry',v.id,s.seq,v.revision);say('Step '+s.seq+' has a new task.');}))));
      list.append(li);
    }
    parts.push(node('h4','Steps ('+v.steps.length+')'),v.steps.length?list:text('No steps yet. Add them below, or ask an agent for a breakdown.',true));

    if(v.status==='draft'){
      if(agents.length){
        const title=line(name+': new step title',''), goal=area(name+': new step goal','',4000), who=select(name+': new step agent',agents);
        const after=line(name+': new step follows','',{placeholder:'1, 2',maxlength:'60'}), est=line(name+': new step estimate in tokens','',{inputmode:'numeric',maxlength:'13'}), due=line(name+': new step deadline','',{placeholder:'YYYY-MM-DD',maxlength:'10'});
        const adder=node('details',null,{class:'planning-step-add'});
        adder.append(node('summary','Add a step to '+name),box(field('Title',title),field('Goal',goal),field('Agent',who),field('Follows steps (numbers, or empty)',after),field('Estimate in tokens (or empty)',est),field('Deadline (or empty)',due),
          row(button('Add step to '+name,()=>act(async()=>{
            const list=after.value.trim()===''?[]:after.value.split(',').map(x=>/^\s*\d{1,3}\s*$/.test(x)?Number(x):NaN);
            const next=await call('harnessPlanStepAdd',v.id,{title:title.value,goal:goal.value,agentId:chosen(who),after:list,estimateTokens:number(est.value),deadline:date(due.value)},v.revision);
            say('Step '+next.steps.length+' added.');
          }),true))));
        parts.push(adder);
        const lead=select(name+': breakdown by',agents);
        parts.push(row(lead,button('Ask for a breakdown of '+name,()=>act(async()=>{const next=await call('harnessPlanPropose',v.id,chosen(lead),v.revision);say('Asked '+next.proposal.agentName+(next.proposal.scripted?SCRIPTED:'')+' for a breakdown. It is a real task; its report is shown here when it is done.');}))));
      }else parts.push(text('Add an agent before adding steps.',true));
      if(v.steps.length)parts.push(row(button('Remove the last step of '+name,()=>act(async()=>{await call('harnessPlanStepRemove',v.id,v.revision);say('Step removed.');}))));
    }
    if(v.proposal){
      const pr=v.proposal, lines=[node('strong','Breakdown proposed by '+pr.agentName+(pr.scripted?SCRIPTED:''))];
      if(pr.steps){
        lines.push(text('A proposal is the agent’s report, read as data. Nothing of it is used until you accept it, and nothing starts until you start the plan.',true));
        const ol=node('ol',null,{class:'planning-proposal'});
        for(const s of pr.steps)ol.append(node('li',s.title+' · '+s.agentName+(s.scripted?SCRIPTED:'')+(s.after.length?' · after step '+s.after.join(', '):'')+(s.estimateTokens!=null?' · estimate '+count(s.estimateTokens):'')+' · '+s.goal));
        lines.push(ol);
        if(v.status==='draft')lines.push(row(button('Use this breakdown for '+name,()=>act(async()=>{const next=await call('harnessPlanAccept',v.id,v.revision);say('The plan now has '+next.steps.length+(next.steps.length===1?' step':' steps')+'. Nothing has started.');}),true)));
      }else lines.push(text(pr.problem?'The proposal cannot be used: '+pr.problem:'The task is '+(STATE[pr.status]??pr.status)+'.',true));
      parts.push(box(...lines));
    }
    const acts=[];
    if((v.status==='draft'||v.status==='stopped')&&v.steps.length)acts.push(button((v.status==='draft'?'Start ':'Go on with ')+name,()=>act(async()=>{const next=await call('harnessPlanStart',v.id,v.revision);say(next.steps.filter(s=>s.taskId).length+' of '+next.steps.length+' steps have a task now.');}),true));
    if(v.status==='active'){
      acts.push(button('Stop '+name,()=>act(async()=>{await call('harnessPlanStop',v.id,v.revision);say('Stopped. No further step will be dispatched; tasks already made go on.');})));
      if(v.steps.some(s=>s.state==='ready'))acts.push(button('Dispatch ready steps of '+name,()=>act(async()=>{const next=await call('harnessPlanGo',v.id,v.revision);say(next.dispatched+(next.dispatched===1?' step':' steps')+' dispatched.');})));
    }
    acts.push(button('Close '+name,()=>act(async()=>{ui.open=null;})));
    parts.push(row(...acts));
    out.append(box(...parts));
  }

  if(projects.length){
    const project=select('New plan project',projects), title=line('New plan title',''), objective=area('New plan objective','',4000), risks=area('New plan risks','',2000);
    const budget=line('New plan budget in tokens','',{inputmode:'numeric',maxlength:'13'}), due=line('New plan deadline','',{placeholder:'YYYY-MM-DD',maxlength:'10'});
    const adder=node('details',null,{class:'planning-add'});
    adder.append(node('summary','Write a plan'),box(field('Project',project),field('Title',title),field('Objective',objective),field('Risks (or empty)',risks),field('Budget in tokens (or empty)',budget),field('Deadline (or empty)',due),
      row(button('Save new plan',()=>act(async()=>{
        const p=await call('harnessPlanCreate',{projectId:chosen(project),title:title.value,objective:objective.value,risks:risks.value,budgetTokens:number(budget.value),deadline:date(due.value)});
        ui.open=p.id;say('Saved “'+p.title+'” as a draft. Nothing starts until you start it.');
      }),true))));
    out.append(adder);
  }else out.append(text('Create a project before writing a plan.',true));
  out.append(row(button('Open Command Mode',()=>open('command'))));
  return out;
}
