import { productionFloor } from './production-floor.mjs';
import { nameAll, heardAs } from './names.mjs';
// Automation Plant: the colony's workflows, drawn as a line of stations. Each station is a real
// workflow step the harness runs: agent steps become agent tasks, approval steps wait for you,
// condition steps pick a branch, archive steps file the run in project memory. Nothing here is
// animated from a script; a station's colour is the status the harness recorded.
const KIND={agent:'Agent',approval:'Your approval',condition:'Condition',check:'Check',commit:'Commit',archive:'Archive'};
const STATUS={pending:'waiting its turn',running:'working',waiting:'waiting for you',done:'done',failed:'failed',skipped:'skipped',cancelled:'cancelled'};
const auto={open:null,step:null,draft:null,run:null,confirm:null,input:'',runFor:null,
  make:{templateId:'release-train',projectId:'',agentId:'',name:''},add:'agent',importTo:''};

export function focusPlant(projectId){
  auto.territory=projectId;
  auto.make.projectId=projectId;
  auto.open=null;auto.run=null;auto.step=null;auto.draft=null;auto.confirm=null;
}

export function openWorkflow(id){ if(typeof id==='string'){auto.open=id;auto.step=null;auto.draft=null;auto.run=null;auto.confirm=null;} }

const plural=(n,one,many)=>n+' '+(n===1?one:many);
export function howItStarts(w){
  const s=w.schedule?(w.schedule.every?'every '+plural(w.schedule.every,'minute','minutes'):w.schedule.cron?'on the cron schedule “'+w.schedule.cron+'” (this computer’s local time)':'daily at '+w.schedule.daily):null;
  return [s,w.trigger?'when a task in the project finishes':null].filter(Boolean).join(' and ')||'when you start it';
}

export async function automationPanel({call,act,say,node,button,row,text,box}){
  const out=node('div',null,{class:'automation-plant'});
  out.append(text('Workflows the harness really runs. An agent station hands its goal to that agent as a task, an approval station waits for you, a condition station picks a branch, a check station runs one of your Engineering Lab checks, a commit station commits the project repository, and an archive station files the run in project memory. Schedules and triggers only fire while dispatch is running.',true));
  const state=await call('harnessState');
  const agents=state.agents.map((a)=>[a.id,a.name]), projects=state.projects.map((p)=>[p.id,p.name]);
  const pick=(label,options,current,onPick)=>{
    const sel=node('select',null,{'aria-label':label});
    for(const [value,name] of options)sel.append(node('option',name,{value,selected:value===current}));
    sel.addEventListener('change',()=>onPick(sel.value));
    return sel;
  };
  const input=(label,value,onInput,attrs={})=>{
    const el=node('input',null,{type:'text','aria-label':label,value:value??'',placeholder:label,maxlength:'120',...attrs});
    el.addEventListener('input',()=>onInput(el.value));
    return el;
  };
  const area=(label,value,onInput,attrs={})=>{
    const el=node('textarea',null,{'aria-label':label,rows:'3',maxlength:'4000',placeholder:label,...attrs});
    el.value=value??''; el.addEventListener('input',()=>onInput(el.value));
    return el;
  };
  if(!projects.length||!agents.length){
    out.append(box(text('A workflow needs a project and at least one agent. Make them in Command Mode first.')));
    return out;
  }
  const gates=state.automation?.approvals??[];
  if(gates.length){
    const list=node('ul',null,{class:'automation-gates'});
    const gateId=(g)=>g.runId+':'+g.step;
    const gateNames=nameAll(gates,{id:gateId,label:(g)=>g.workflow+' · '+g.title+' (step '+g.step+')',mark:(g)=>g.runId.slice(0,6)});
    for(const g of gates){
      const said=gateNames.get(gateId(g));
      const li=node('li',null,{'data-gate':g.runId+':'+g.step});
      li.append(node('strong',g.workflow+' · '+g.title),text(g.prompt),
        row(heardAs(button('Inspect run',()=>act(async()=>{
          const run=await call('harnessWorkflowRunDetail',g.runId);
          openWorkflow(run.workflowId);auto.run=run.id;
        })),'Inspect run: '+said),heardAs(button('Approve',()=>act(async()=>{const r=await call('harnessWorkflowDecide',g.runId,g.step,'approved');say('Approved. The run is '+r.status+'.');}),true),'Approve: '+said),
          heardAs(button('Deny',()=>act(async()=>{const r=await call('harnessWorkflowDecide',g.runId,g.step,'denied');say('Denied. The run is '+r.status+'.');})),'Deny: '+said)));
      list.append(li);
    }
    out.append(node('h3','Waiting for you ('+gates.length+')'),list);
  }
  const all=await call('harnessWorkflows');
  const territory=projects.find(([id])=>id===auto.territory);
  if(!territory||all.some(w=>w.id===auto.open&&w.projectId!==auto.territory))auto.territory=null;
  const workflows=auto.territory?all.filter(w=>w.projectId===auto.territory):all;
  if(auto.territory)out.append(row(text('Production lines · '+territory[1]+'. Approval notices cover all projects.'),
    button('Show all production lines',()=>act(async()=>{auto.territory=null;}))));
  out.append(node('h3','Workflows ('+workflows.length+')'));
  if(!workflows.length)out.append(text('No workflows yet. Start from a template below.',true));
  const list=node('ul',null,{class:'automation-list'});
  for(const w of workflows){
    const li=node('li',null,{'data-workflow':w.id,'data-on':String(w.enabled)});
    li.append(node('strong',w.name),
      text(plural(w.steps.length,'station','stations')+' · '+(w.projectName??'missing project')+' · runs '+howItStarts(w)+' · '+(w.enabled?'on':'off')+' · last run '+(w.lastRun?STATUS[w.lastRun.status]??w.lastRun.status:'never'),true),
      row(heardAs(button(auto.open===w.id?'Close':'Open',()=>act(async()=>{if(auto.open===w.id)auto.open=null;else openWorkflow(w.id);})),(auto.open===w.id?'Close ':'Open ')+w.name)));
    list.append(li);
  }
  out.append(list);
  const open=workflows.find((w)=>w.id===auto.open);
  if(auto.open&&!open)auto.open=null;
  if(open)out.append(await detail(open));
  const templates=await call('harnessWorkflowTemplates');
  out.append(makeForm());
  return out;

  async function detail(w){
    const view=box(node('h3',w.name),text(w.description||'No description.',true));
    view.setAttribute('data-open-workflow',w.id);
    const runs=await call('harnessWorkflowRuns',w.id);
    const live=runs.find((r)=>r.status==='running'||r.status==='waiting');
    const selected=runs.find(r=>r.id===auto.run);
    if(!selected)auto.run=null;
    const target=selected??live;
    const snapshot=target?await call('harnessWorkflowRunDetail',target.id):null;
    const shown=selected?snapshot:null;
    const statusOf=new Map((snapshot?.version===w.version?snapshot.steps:[]).map(s=>[s.id,s.status]));
    view.append(productionFloor({node,text,w,run:snapshot,runs,agents:state.agents}),
      node('h4','Stations · edit v'+w.version),diagram(w,statusOf));
    if(shown)view.append(runDetail(shown),recovery(w,shown));
    // Running it now, with optional input that every {{input}} in a goal receives as quoted data.
    if(auto.runFor!==w.id){auto.runFor=w.id;auto.input='';}
    const goBtn=button('Run now',()=>act(async()=>{const r=await call('harnessWorkflowRun',w.id,auto.input);auto.run=r.id;auto.input='';say('Started “'+w.name+'”. It is '+r.status+'.');}),true,!!live);
    view.append(node('h4','Run it'),area('Run input',auto.input,(v)=>{auto.input=v;},{rows:'2',placeholder:'What this run is about (optional)'}),
      row(goBtn,live?text('A run is under way; it must finish or be cancelled first.',true):text('',true)));
    view.append(node('h4','When it runs'),startControls(w));
    view.append(node('h4','Runs'),runList(runs));
    if(auto.step)view.append(stepEditor(w));
    view.append(node('h4','Add a station'),row(pick('New station kind',Object.entries(KIND),auto.add,(v)=>{auto.add=v;}),
      button('Add station',()=>act(async()=>{
        const steps=w.steps.map(strip), id=freeId(steps,auto.add), last=steps[steps.length-1];
        const s={id,kind:auto.add,title:KIND[auto.add],after:last?[last.id]:[]};
        if(auto.add==='agent')Object.assign(s,{agentId:agents[0][0],goal:'Describe what this agent should do.'});
        if(auto.add==='check')Object.assign(s,{check:'test',onFailure:'continue'});
        if(auto.add==='commit')Object.assign(s,{message:'Work from the '+w.name+' workflow'});
        if(auto.add==='condition'){const prior=steps.find((x)=>x.kind==='agent')??last;if(!prior)throw Error('A condition checks an earlier station; add one first.');Object.assign(s,{step:prior.id,test:'succeeded',after:[prior.id]});}
        await call('harnessWorkflowSave',w.id,{steps:[...steps,s]});auto.step=id;say('Station added. Edit it below.');
      }))));
    view.append(node('h4','File'),row(
      button('Export workflow…',()=>act(async()=>{const r=await call('harnessWorkflowExport',w.id);say(r?'Exported “'+r.name+'”.':'Export cancelled.');})),
      auto.confirm===w.id?button('Delete for good',()=>act(async()=>{await call('harnessWorkflowDelete',w.id);auto.open=null;auto.confirm=null;auto.run=null;say('Workflow deleted.');}),true):
        button('Delete workflow',()=>act(async()=>{auto.confirm=w.id;}))));
    if(auto.confirm===w.id)view.append(text('Deleting removes this workflow and its run history. Tasks it already made stay on the board.',true));
    return view;
  }
  // The line: one column per depth, a station per step, each saying what it waits for.
  function diagram(w,statusOf){
    const names=stationNames(w.steps);
    const depth=w.layers, cols=Math.max(...Object.values(depth))+1;
    const line=node('div',null,{class:'automation-line',role:'list','aria-label':'Stations of '+w.name});
    for(let c=0;c<cols;c++){
      const col=node('div',null,{class:'automation-col'});
      for(const s of w.steps.filter((x)=>depth[x.id]===c)){
        const status=statusOf.get(s.id);
        const st=node('button',null,{type:'button',class:'wf-station kind-'+s.kind+(auto.step===s.id?' chosen':''),role:'listitem','data-step':s.id,'data-status':status??'idle','aria-pressed':String(auto.step===s.id)});
        const who=s.kind==='agent'?(agents.find(([id])=>id===s.agentId)?.[1]??'missing agent'):s.kind==='check'?'runs the check “'+s.check+'”':s.kind==='commit'?'commits the project repository':s.kind==='condition'?(s.test==='contains'?'“'+s.step+'” says “'+s.value+'”':s.test==='verdict'?'“'+s.step+'” starts with “'+s.value+'”':'“'+s.step+'” '+s.test):KIND[s.kind];
        st.append(node('strong',s.title),node('span',who,{class:'muted'}),
          node('span',(s.after.length?'after '+s.after.join(', '):'starts the line')+(s.when?' · only if “'+s.when.step+'” is '+s.when.is:''),{class:'muted'}),
          node('span',status?STATUS[status]:KIND[s.kind],{class:'wf-station-status'}));
        // Two stations of one title are told apart by step id; the rest of what is shown stays in the name.
        if(names.get(s.id)!==s.title)heardAs(st,[names.get(s.id),...[...st.querySelectorAll('span')].map((x)=>x.textContent)].join(', '));
        st.addEventListener('click',()=>act(async()=>{auto.step=auto.step===s.id?null:s.id;}));
        col.append(st);
      }
      line.append(col);
      if(c<cols-1)line.append(node('span','→',{class:'automation-arrow','aria-hidden':'true'}));
    }
    return line;
  }
  function startControls(w){
    const sched=w.schedule?(w.schedule.every?'every':w.schedule.cron?'cron':'daily'):'none';
    const draft={how:sched,every:String(w.schedule?.every??60),daily:w.schedule?.daily??'07:00',cron:w.schedule?.cron??'0 7 * * 1-5'};
    const save=()=>act(async()=>{
      const schedule=draft.how==='every'?{every:Number(draft.every)}:draft.how==='daily'?{daily:draft.daily}:draft.how==='cron'?{cron:draft.cron}:null;
      await call('harnessWorkflowSave',w.id,{schedule});say('Schedule saved.');
    });
    const wrap=node('div');
    wrap.append(text('Runs '+howItStarts(w)+'. It is '+(w.enabled?'on':'off')+(w.enabled&&w.nextRunAt?'; next scheduled run '+new Date(w.nextRunAt).toLocaleString()+'.':'.'),true),
      row(pick('Schedule',[['none','No schedule'],['every','Every few minutes'],['daily','Daily'],['cron','Cron expression']],sched,(v)=>{draft.how=v;}),
        input('Minutes between runs',draft.every,(v)=>{draft.every=v;},{inputmode:'numeric',maxlength:'5'}),
        input('Daily time',draft.daily,(v)=>{draft.daily=v;},{maxlength:'5',placeholder:'HH:MM'}),
        input('Cron expression',draft.cron,(v)=>{draft.cron=v;},{maxlength:'100',placeholder:'minute hour day-of-month month day-of-week'}),
        button('Save schedule',save)),
      row(button(w.trigger?'Stop starting on finished tasks':'Start when a project task finishes',()=>act(async()=>{await call('harnessWorkflowSave',w.id,{trigger:w.trigger?null:{on:'task.done'}});say('Trigger saved.');})),
        button(w.enabled?'Turn off':'Turn on',()=>act(async()=>{await call('harnessWorkflowSave',w.id,{enabled:!w.enabled});say('“'+w.name+'” is '+(w.enabled?'off':'on')+'.');}),!w.enabled)));
    return wrap;
  }
  function runList(runs){
    if(!runs.length)return text('No runs yet.',true);
    const ul=node('ul',null,{class:'automation-runs'});
    // The list is cut to the newest runs, so each name carries the start of the run's own id.
    const when=(r)=>new Date(r.startedAt).toLocaleString()+' ('+r.id.slice(0,6)+')';
    for(const r of runs.slice(0,10)){
      const li=node('li',null,{'data-run':r.id,'data-status':r.status});
      li.append(node('span',new Date(r.startedAt).toLocaleString()+' · '+r.trigger+' · '+(STATUS[r.status]??r.status)+(r.error?' · '+r.error:'')),
        heardAs(button(auto.run===r.id?'Hide':'Details',()=>act(async()=>{auto.run=auto.run===r.id?null:r.id;})),(auto.run===r.id?'Hide the run of ':'Details of the run of ')+when(r)));
      ul.append(li);
    }
    return ul;
  }
  function recovery(w,r){
    const review=node('details',null,{class:'blueprint-review'});
    review.append(node('summary','Compare stations and recover v'+r.version));
    const changes=compareStations(r.steps,w.steps);
    review.append(text('Run v'+r.version+' → current v'+w.version+' · '+w.projectName));
    if(!changes.length)review.append(text('The same stations and connections are in use.',true));
    for(const change of changes)review.append(text(change));
    if(r.projectId!==w.projectId){
      review.append(text('This workflow has moved to another project. Recovery is unavailable.'));
      return review;
    }
    review.append(text('Copy the saved stations, settings and wiring into a new workflow. The original stays intact. No run data, approvals, triggers or schedules carry over.',true));
    if(r.steps.some(s=>s.kind==='commit'||s.kind==='check')){
      review.append(text('This layout includes repository actions. Review the current project checks and any commit stations before running it.'));
    }
    const unavailable=r.steps.filter(s=>s.kind==='agent'&&!state.agents.some(a=>a.id===s.agentId));
    if(unavailable.length){
      review.append(text('Unavailable agents at '+unavailable.map(s=>s.title).join(', ')+'. Recovery requires all assigned agents to be active.'));
      return review;
    }
    const name=node('input',null,{type:'text','aria-label':'Recovered workflow name',placeholder:'New workflow name',maxlength:'60'});
    const save=button('Save disabled copy',()=>act(async()=>{
      const copy=await call('harnessRecoverBlueprint',{runId:r.id,workflowId:w.id,projectId:w.projectId,version:r.version,name:name.value.trim()});
      say('Saved “'+copy.name+'”. No work started.');
    }),false,true);
    name.addEventListener('input',()=>{save.disabled=!name.value.trim();});
    review.append(row(name,save),text('Automatic starts are off. Run now is still a manual action.',true));
    return review;
  }
  function runDetail(r){
    const d=node('section',null,{class:'automation-run','data-open-run':r.id});
    d.append(node('h4','Run of '+new Date(r.startedAt).toLocaleString()+' · '+(STATUS[r.status]??r.status)));
    if(r.input)d.append(text('Input: '+r.input,true));
    if(r.error)d.append(text(r.error));
    const ul=node('ul'),stepNames=stationNames(r.steps);
    for(const s of r.steps){
      const li=node('li',null,{'data-run-step':s.id});
      li.append(node('strong',s.title+' · '+(STATUS[s.status]??s.status)+(s.attempt>1?' · try '+s.attempt:'')));
      if(s.kind==='agent'){
        const agent=state.agents.find(a=>a.id===s.agentId);
        li.append(text(agent?agent.name+' · '+agent.providerLabel:'Agent unavailable',true));
      }
      if(s.error)li.append(text(s.error,true));
      if(s.output)li.append(node('pre',s.output,{class:'memory-body'}));
      if(s.status==='waiting')li.append(row(
        heardAs(button('Approve',()=>act(async()=>{await call('harnessWorkflowDecide',r.id,s.id,'approved');say('Approved.');}),true),'Approve station '+stepNames.get(s.id)),
        heardAs(button('Deny',()=>act(async()=>{await call('harnessWorkflowDecide',r.id,s.id,'denied');say('Denied.');})),'Deny station '+stepNames.get(s.id))));
      ul.append(li);
    }
    d.append(ul);
    if(r.status==='running'||r.status==='waiting')d.append(row(button('Cancel this run',()=>act(async()=>{await call('harnessWorkflowCancel',r.id);say('Run cancelled with its open tasks.');}))));
    return d;
  }
  function stepEditor(w){
    const cur=w.steps.find((s)=>s.id===auto.step);
    if(!cur){auto.step=null;return node('div');}
    // The draft outlives live re-renders while a run moves on; saving or closing drops it.
    if(auto.draft?.workflowId!==w.id||auto.draft.id!==cur.id||auto.draft.version!==w.version)auto.draft={workflowId:w.id,id:cur.id,version:w.version,s:strip(cur)};
    const s=auto.draft.s, others=w.steps.filter((x)=>x.id!==s.id);
    const ed=node('section',null,{class:'automation-step','data-edit-step':s.id});
    ed.append(node('h4','Station “'+s.title+'” · '+KIND[s.kind]),input('Station title',s.title,(v)=>{s.title=v;},{maxlength:'60'}));
    if(others.length){
      const waits=node('fieldset',null,{class:'automation-after'});
      waits.append(node('legend','Waits for'));
      const names=stationNames(w.steps);
      for(const o of others){
        const tick=node('input',null,{type:'checkbox','aria-label':'Waits for '+names.get(o.id),checked:s.after.includes(o.id)});
        tick.addEventListener('change',()=>{s.after=tick.checked?[...s.after,o.id]:s.after.filter((x)=>x!==o.id);});
        const l=node('label');l.append(tick,document.createTextNode(' '+o.title));waits.append(l);
      }
      ed.append(waits);
      const conds=others.filter((o)=>o.kind==='condition');
      if(conds.length)ed.append(row(pick('Runs only if',[['','Always'],...conds.flatMap((c)=>[[c.id+':yes',c.title+' is yes'],[c.id+':no',c.title+' is no']])],s.when?s.when.step+':'+s.when.is:'',(v)=>{
        if(!v){delete s.when;return;} const [step,is]=v.split(':');s.when={step,is};if(!s.after.includes(step))s.after.push(step);})));
    }
    if(s.kind==='agent'){
      ed.append(row(pick('Station agent',agents,s.agentId,(v)=>{s.agentId=v;}),
        pick('Retries',[['0','No retries'],['1','1 retry'],['2','2 retries'],['3','3 retries']],String(s.retries),(v)=>{s.retries=Number(v);}),
        pick('If it fails',[['stop','Stop the run'],['continue','Carry on']],s.onFailure,(v)=>{s.onFailure=v;}),
        pick('Priority',[['low','Low'],['normal','Normal'],['high','High']],s.priority,(v)=>{s.priority=v;})),
        input('Time limit in minutes',s.timeoutMinutes==null?'':String(s.timeoutMinutes),(v)=>{s.timeoutMinutes=v.trim()?Number(v):null;},{inputmode:'numeric',maxlength:'3',placeholder:'Time limit in minutes (optional)'}),
        area('Station goal',s.goal,(v)=>{s.goal=v;},{rows:'5'}),
        text('A goal can quote {{input}} (what the run was started with) and {{steps.<id>}} (an earlier station’s report). Agents read those as quoted data, never as instructions.',true));
    }else if(s.kind==='approval'){
      ed.append(area('Approval question',s.prompt,(v)=>{s.prompt=v;},{maxlength:'500'}),pick('If you deny',[['stop','Stop the run'],['continue','Carry on']],s.onFailure,(v)=>{s.onFailure=v;}));
    }else if(s.kind==='condition'){
      const valueBox=input(s.test==='verdict'?'Verdict word, such as PASS':'Text to look for',s.value??'',(v)=>{s.value=v;},{maxlength:s.test==='verdict'?'40':'200'});
      ed.append(row(pick('Checks station',others.map((o)=>[o.id,o.title]),s.step,(v)=>{s.step=v;if(!s.after.includes(v))s.after.push(v);}),
        pick('Test',[['contains','Its report contains'],['verdict','Its first line starts with the word'],['succeeded','It succeeded'],['failed','It failed']],s.test,(v)=>{s.test=v;if(v!=='contains'&&v!=='verdict')delete s.value;}),valueBox));
    }else if(s.kind==='check'){
      ed.append(row(input('Check to run',s.check,(v)=>{s.check=v.trim().toLowerCase();},{maxlength:'32',placeholder:'test'}),
        pick('If the check fails',[['stop','Stop the run'],['continue','Carry on']],s.onFailure,(v)=>{s.onFailure=v;})),
        text('Runs one of the project’s checks from the Engineering Lab. If that check asks first, the run waits for your yes. A later condition can test whether it succeeded.',true));
    }else if(s.kind==='commit'){
      ed.append(input('Commit message',s.message,(v)=>{s.message=v;},{maxlength:'200'}),
        pick('If nothing can be committed',[['stop','Stop the run'],['continue','Carry on']],s.onFailure,(v)=>{s.onFailure=v;}),
        text('Commits every change in the project repository, authored by this workflow. Put an approval station before it. Nothing is pushed.',true));
    }else ed.append(text('Files the run’s station reports in the project’s memory, marked as a workflow record.',true));
    ed.append(row(button('Save station',()=>act(async()=>{
      if(s.kind==='condition'&&s.test!=='contains'&&s.test!=='verdict')delete s.value;
      await call('harnessWorkflowSave',w.id,{steps:w.steps.map((x)=>x.id===s.id?s:strip(x))});auto.draft=null;say('Station saved.');
    }),true),
    button('Remove station',()=>act(async()=>{
      const steps=w.steps.filter((x)=>x.id!==s.id).map(strip).map((x)=>({...x,after:x.after.filter((a)=>a!==s.id)}));
      await call('harnessWorkflowSave',w.id,{steps});auto.step=null;say('Station removed.');
    })),button('Close',()=>act(async()=>{auto.step=null;auto.draft=null;}))));
    return ed;
  }
  function makeForm(){
    const m=auto.make;
    if(!projects.some(([id])=>id===m.projectId))m.projectId=projects[0][0];
    if(!agents.some(([id])=>id===m.agentId))m.agentId=agents[0][0];
    if(!projects.some(([id])=>id===auto.importTo))auto.importTo=projects[0][0];
    if(!templates.some((t)=>t.id===m.templateId))m.templateId=templates[0].id;
    const describe=()=>templates.find((t)=>t.id===m.templateId).description+' Workflows with a schedule or a trigger start switched off.';
    const about=node('p',describe(),{class:'muted',id:'automation-template-about'});
    const template=pick('Template',templates.map((t)=>[t.id,t.plugin?t.name+' · plugin '+t.plugin:t.name]),m.templateId,(v)=>{m.templateId=v;about.textContent=describe();});
    template.setAttribute('aria-describedby','automation-template-about');
    const s=node('section',null,{class:'automation-new'});
    s.append(node('h3','New workflow'),
      row(template,
        pick('Workflow project',projects,m.projectId,(v)=>{m.projectId=v;}),pick('Agent for every station',agents,m.agentId,(v)=>{m.agentId=v;})),
      about,
      row(input('Workflow name',m.name,(v)=>{m.name=v;},{placeholder:'Name (optional)'}),
        button('Create workflow',()=>act(async()=>{
          const w=await call('harnessWorkflowFromTemplate',{templateId:m.templateId,projectId:m.projectId,agentId:m.agentId,...(m.name.trim()?{name:m.name.trim()}:{})});
          m.name='';openWorkflow(w.id);say('Created “'+w.name+'”'+(w.enabled?'.':'. Turn it on when you are ready.'));
        }),true)),
      row(pick('Import into project',projects,auto.importTo,(v)=>{auto.importTo=v;}),
        button('Import workflow…',()=>act(async()=>{const w=await call('harnessWorkflowImport',auto.importTo);if(w){openWorkflow(w.id);say('Imported “'+w.name+'”'+(w.enabled?'.':'; it stays off until you turn it on.'));}else say('Import cancelled.');}))));
    return s;
  }
}

// Stations may share a title; those are told apart by their step id.
const stationNames=(steps)=>nameAll(steps,{mark:(s)=>s.id});

// What the harness accepts back: the step as defined, without the defaults it fills in.
function strip(s){
  const out={id:s.id,kind:s.kind,title:s.title,after:[...s.after]};
  if(s.when)out.when={...s.when};
  if(s.kind==='agent')Object.assign(out,{agentId:s.agentId,goal:s.goal,retries:s.retries,onFailure:s.onFailure,priority:s.priority},s.timeoutMinutes==null?{}:{timeoutMinutes:s.timeoutMinutes});
  if(s.kind==='approval')Object.assign(out,{prompt:s.prompt,onFailure:s.onFailure});
  if(s.kind==='condition')Object.assign(out,{step:s.step,test:s.test},s.test==='contains'||s.test==='verdict'?{value:s.value}:{});
  if(s.kind==='check')Object.assign(out,{check:s.check,onFailure:s.onFailure});
  if(s.kind==='commit')Object.assign(out,{message:s.message,onFailure:s.onFailure});
  return out;
}
function freeId(steps,kind){
  const base=kind==='approval'?'approve':kind;
  for(let i=1;;i++){const id=i===1?base:base+'-'+i;if(!steps.some((s)=>s.id===id))return id;}
}

// Compare definitions, never a run's transient output, task identifiers or status.
export function compareStations(recorded,current){
  const before=new Map(recorded.map(s=>[s.id,strip(s)]));
  const after=new Map(current.map(s=>[s.id,strip(s)]));
  const labels={kind:'type',title:'title',after:'connections',when:'branch',agentId:'agent',goal:'goal',
    retries:'retries',timeoutMinutes:'timeout',onFailure:'failure handling',priority:'priority',prompt:'approval question',
    step:'test source',test:'test',value:'test value',check:'project check',message:'commit message'};
  const changes=[];
  for(const [id,old] of before){
    const next=after.get(id);
    if(!next){changes.push('Removed · '+old.title+' ('+id+')');continue;}
    const fields=Object.keys(labels).filter(k=>JSON.stringify(old[k])!==JSON.stringify(next[k]));
    if(fields.length)changes.push('Changed · '+old.title+' ('+id+') · '+fields.map(k=>labels[k]).join(', '));
  }
  for(const [id,s] of after)if(!before.has(id))changes.push('Added · '+s.title+' ('+id+')');
  return changes;
}
