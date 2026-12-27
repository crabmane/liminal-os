import { productionFloor } from './production-floor.mjs';
import {PROPOSAL_TEMPLATE,PROPOSAL_REVIEW,isProposalGraph,noAgentTemplate} from '../core/project-proposal.mjs';
import {connectorCatalogPanel} from './mcp-discovery-panel.mjs';
// Automation Plant: the colony's workflows, drawn as a line of stations. Each station is a real
// workflow step the harness runs: agent steps become agent tasks, approval steps wait for you,
// condition steps pick a branch, archive steps file the run in project memory. Nothing here is
// animated from a script; a station's colour is the status the harness recorded.
const KIND={agent:'Agent',approval:'Your approval',condition:'Condition',check:'Check',commit:'Commit',archive:'Archive','activity-summary':'Recorded activity','project-proposal':'Project proposal'};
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
  const s=w.schedule?(w.schedule.every?'every '+plural(w.schedule.every,'minute','minutes'):'daily at '+w.schedule.daily):null;
  return [s,w.trigger?'when a task in the project finishes':null].filter(Boolean).join(' and ')||'when you start it';
}

export async function automationPanel({call,act,say,node,button,row,text,box,isCurrent=()=>true,worldId,workflowCompareCurrent,workflowCompareCall,workflowRecoverCall,connectorCatalogCall,graphRoute}){
  const out=node('div',null,{class:'automation-plant'});
  const mountEpoch=(auto.mountEpoch??0)+1;auto.mountEpoch=mountEpoch;
  const buildCurrent=()=>auto.mountEpoch===mountEpoch&&isCurrent()&&
    (typeof workflowCompareCurrent!=='function'||workflowCompareCurrent());
  if(auto.scopeWorld!==worldId||auto.scopeRoute!==graphRoute){auto.confirm=null;auto.scopeWorld=worldId;auto.scopeRoute=graphRoute;}
  // Every control belongs to this exact mounted Plant instance. A retained
  // button/input cannot arm, run, edit or delete after navigation/Stop/refresh.
  const attached=(el=out)=>{
    if(!out.isConnected||!el?.isConnected||!out.contains(el)||!isCurrent()||
      typeof workflowCompareCurrent==='function'&&!workflowCompareCurrent())return false;
    for(let p=el;p;p=p.parentElement)if(p.inert||p.hasAttribute('inert'))return false;
    const workflow=el.closest?.('[data-open-workflow]'),run=el.closest?.('[data-open-run]');
    if(workflow&&workflow.getAttribute('data-open-workflow')!==auto.open||run&&run.getAttribute('data-open-run')!==auto.run)return false;
    return true;
  };
  const rawButton=button;
  button=(label,handler,...args)=>{
    let control;
    control=rawButton(label,(...values)=>{if(attached(control))return handler(...values);},...args);
    return control;
  };
  const rawSay=say;
  say=message=>{if(attached())rawSay(message);};
  const rawAct=act;
  act=fn=>{if(attached())return rawAct((...args)=>{if(attached())return fn(...args);});};

  out.append(text('Workflows the harness really runs. An agent station hands its goal to that agent as a task, an approval station waits for you, a condition station picks a branch, a check station runs one of your Engineering Lab checks, a commit station commits the project repository, an archive station files the run in project memory, and a recorded activity station counts retained task records for the previous UTC day. A fixed local proposal station drafts a review-only reliability proposal when at least two recorded failures occur. Schedules and triggers only fire while dispatch is running.',true));
  if(connectorCatalogCall&&workflowCompareCurrent)out.append(connectorCatalogPanel({call:connectorCatalogCall,current:workflowCompareCurrent,worldId,node,button,text}));
  const state=await call('harnessState');
  if(!buildCurrent())return out;
  const agents=state.agents.map((a)=>[a.id,a.name]), projects=state.projects.map((p)=>[p.id,p.name]);
  const pick=(label,options,current,onPick)=>{
    const sel=node('select',null,{'aria-label':label});
    for(const [value,name] of options)sel.append(node('option',name,{value,selected:value===current}));
    sel.addEventListener('change',()=>{if(attached(sel))onPick(sel.value);});
    return sel;
  };
  const input=(label,value,onInput,attrs={})=>{
    const el=node('input',null,{type:'text','aria-label':label,value:value??'',placeholder:label,maxlength:'120',...attrs});
    el.addEventListener('input',()=>{if(attached(el))onInput(el.value);});
    return el;
  };
  const area=(label,value,onInput,attrs={})=>{
    const el=node('textarea',null,{'aria-label':label,rows:'3',maxlength:'4000',placeholder:label,...attrs});
    el.value=value??''; el.addEventListener('input',()=>{if(attached(el))onInput(el.value);});
    return el;
  };
  // Retained review gates do not require an active agent roster. The
  // creation/editing UI below still requires both a project and an agent.
  const canEdit=!!(projects.length&&agents.length);
  const isProposal=w=>Array.isArray(w?.steps)&&isProposalGraph(w.steps.map(strip));
  const gates=state.automation?.approvals??[];
  if(gates.length){
    const list=node('ul',null,{class:'automation-gates'});
    for(const g of gates){
      const li=node('li',null,{'data-gate':g.runId+':'+g.step});
      const active=()=>attached(li);
      const actions=[];
      if(canEdit||g.step===PROPOSAL_REVIEW)actions.push(button('Inspect run',()=>{if(active())act(async()=>{
        const run=await call('harnessWorkflowRunDetail',g.runId);
        if(active()&&run?.id===g.runId&&(canEdit||isProposal(run))){openWorkflow(run.workflowId);auto.run=run.id;}
      });}));
      // Navigation into this desk never decides a request. Only the attached
      // original gate button may ask the established engine to decide it.
      actions.push(button('Approve',()=>{if(active())act(async()=>{if(!active())return;const r=await call('harnessWorkflowDecide',g.runId,g.step,'approved');if(active()&&r?.id===g.runId)say('Approved. The run is '+r.status+'.');});},true),
        button('Deny',()=>{if(active())act(async()=>{if(!active())return;const r=await call('harnessWorkflowDecide',g.runId,g.step,'denied');if(active()&&r?.id===g.runId)say('Denied. The run is '+r.status+'.');});}));
      li.append(node('strong',g.workflow+' · '+g.title),text(g.prompt),row(...actions));
      list.append(li);
    }
    out.append(node('h3','Waiting for you ('+gates.length+')'),list);
  }
  if(!canEdit){
    out.append(box(text('Agent workflows need a project and an active agent. Existing review gates are available above. Daily recorded activity and project proposal reviews use no agent.')));
    if(!projects.length)return out;
  }
  const saved=await call('harnessWorkflows');
  if(!buildCurrent())return out;
  const all=canEdit?saved:saved.filter(w=>w.steps.length===1&&w.steps[0].kind==='activity-summary'||isProposal(w));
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
      row(button(auto.open===w.id?'Close':'Open',()=>act(async()=>{if(auto.open===w.id)auto.open=null;else openWorkflow(w.id);}))));
    list.append(li);
  }
  out.append(list);
  const open=workflows.find((w)=>w.id===auto.open);
  if(auto.open&&!open)auto.open=null;
  if(open)out.append(await detail(open));
  if(canEdit)out.append(makeForm());else out.append(summaryForm(),proposalForm());
  return out;

  async function detail(w){
    const proposal=isProposal(w);
    const view=box(node('h3',w.name),text(w.description||'No description.',true));
    view.setAttribute('data-open-workflow',w.id);
    const requestedRun=auto.run;
    const runs=await call('harnessWorkflowRuns',w.id);
    if(!buildCurrent()||auto.open!==w.id||auto.run!==requestedRun)return view;
    const live=runs.find((r)=>r.status==='running'||r.status==='waiting');
    const selected=runs.find(r=>r.id===auto.run);
    if(!selected)auto.run=null;
    const target=selected??live;
    const selectedRun=auto.run;
    const snapshot=target?await call('harnessWorkflowRunDetail',target.id):null;
    if(!buildCurrent()||auto.open!==w.id||auto.run!==selectedRun||target&&(snapshot?.id!==target.id||snapshot.workflowId!==w.id))return view;
    const shown=selected?snapshot:null;
    const statusOf=new Map((snapshot?.version===w.version?snapshot.steps:[]).map(s=>[s.id,s.status]));
    view.append(productionFloor({node,text,w,run:snapshot,runs,agents:state.agents}),
      node('h4','Stations · edit v'+w.version),diagram(w,statusOf));
    if(shown)view.append(runDetail(shown,w),recovery(w,shown));
    // Running it now, with optional input that every {{input}} in a goal receives as quoted data.
    if(auto.runFor!==w.id){auto.runFor=w.id;auto.input='';}
    const goBtn=button('Run now',()=>act(async()=>{
      if(!attached(goBtn))return;
      const previous=auto.run;
      const r=await call('harnessWorkflowRun',w.id,proposal?'':auto.input);
      if(!attached(goBtn)||auto.run!==previous||r?.workflowId!==w.id||proposal&&(!isProposal(r)||r.trigger!=='manual'||r.projectId!==w.projectId))return;
      auto.run=r.id;auto.input='';say('Started “'+w.name+'”. It is '+r.status+'.');
    }),true,!!live);
    view.append(node('h4','Run it'),proposal?text('Fixed deterministic scan of retained counts; no run input or agent work.'):area('Run input',auto.input,(v)=>{auto.input=v;},{rows:'2',placeholder:'What this run is about (optional)'}),
      row(goBtn,live?text('A run is under way; it must finish or be cancelled first.',true):text('',true)));
    view.append(node('h4','When it runs'),startControls(w));
    view.append(node('h4','Runs'),runList(runs));
    if(auto.step&&!proposal)view.append(stepEditor(w));
    if(proposal)view.append(text('Proposal stations are fixed, review-only and cannot create projects or tasks.',true));
    if(canEdit&&!proposal)view.append(node('h4','Add a station'),row(pick('New station kind',Object.entries(KIND).filter(([kind])=>kind!=='project-proposal'),auto.add,(v)=>{auto.add=v;}),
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
      auto.confirm===w.id?button('Delete for good',()=>act(async()=>{await call('harnessWorkflowDelete',w.id);if(!attached(view))return;auto.open=null;auto.confirm=null;auto.run=null;say('Workflow deleted.');}),true):
        button('Delete workflow',()=>act(async()=>{auto.confirm=w.id;}))));
    if(auto.confirm===w.id)view.append(text('Deleting removes this workflow and its run history. Tasks it already made stay on the board.',true));
    return view;
  }
  // The line: one column per depth, a station per step, each saying what it waits for.
  function diagram(w,statusOf){
    const depth=w.layers, cols=Math.max(...Object.values(depth))+1;
    const line=node('div',null,{class:'automation-line',role:'list','aria-label':'Stations of '+w.name});
    for(let c=0;c<cols;c++){
      const col=node('div',null,{class:'automation-col'});
      for(const s of w.steps.filter((x)=>depth[x.id]===c)){
        const status=statusOf.get(s.id);
        const st=node('button',null,{type:'button',class:'wf-station kind-'+s.kind+(auto.step===s.id?' chosen':''),role:'listitem','data-step':s.id,'data-status':status??'idle','aria-pressed':String(auto.step===s.id)});
        const who=s.kind==='agent'?(agents.find(([id])=>id===s.agentId)?.[1]??'missing agent'):s.kind==='check'?'runs the check “'+s.check+'”':s.kind==='commit'?'commits the project repository':s.kind==='condition'?(s.test==='contains'?'“'+s.step+'” says “'+s.value+'”':'“'+s.step+'” '+s.test):KIND[s.kind];
        st.append(node('strong',s.title),node('span',who,{class:'muted'}),
          node('span',(s.after.length?'after '+s.after.join(', '):'starts the line')+(s.when?' · only if “'+s.when.step+'” is '+s.when.is:''),{class:'muted'}),
          node('span',status?STATUS[status]:KIND[s.kind],{class:'wf-station-status'}));
        if(isProposal(w))st.disabled=true;else st.addEventListener('click',()=>{if(attached(st))act(async()=>{auto.step=auto.step===s.id?null:s.id;});});
        col.append(st);
      }
      line.append(col);
      if(c<cols-1)line.append(node('span','→',{class:'automation-arrow','aria-hidden':'true'}));
    }
    return line;
  }
  function startControls(w){
    const proposal=isProposal(w);
    const sched=w.schedule?(w.schedule.every?'every':'daily'):'none';
    const draft={how:sched,every:String(w.schedule?.every??60),daily:w.schedule?.daily??'07:00'};
    const save=()=>act(async()=>{
      const schedule=draft.how==='every'?{every:Number(draft.every)}:draft.how==='daily'?{daily:draft.daily}:null;
      const saved=await call('harnessWorkflowSave',w.id,{schedule});if(!attached(wrap))return;say('Schedule saved.'+((saved.schedule||saved.trigger)&&!saved.enabled?' Automatic starts are off; review and Turn on separately.':''));
    });
    const wrap=node('div');
    wrap.append(text('Runs '+howItStarts(w)+'. It is '+(w.enabled?'on':'off')+(w.enabled&&w.nextRunAt?'; next scheduled run '+new Date(w.nextRunAt).toLocaleString()+'.':'.'),true),
      text('New or changed automatic settings and changed executable graphs must be reviewed and turned on separately. Turning off does not cancel an existing run.',true),
      row(pick('Schedule',proposal?[['none','No schedule'],['daily','Daily']]:[['none','No schedule'],['every','Every few minutes'],['daily','Daily']],sched,(v)=>{draft.how=v;}),
        proposal?text('Daily or manual only.',true):input('Minutes between runs',draft.every,(v)=>{draft.every=v;},{inputmode:'numeric',maxlength:'5'}),
        input('Daily time',draft.daily,(v)=>{draft.daily=v;},{maxlength:'5',placeholder:'HH:MM'}),
        button('Save schedule',save)),
      row(proposal?text('No event trigger.',true):button(w.trigger?'Stop starting on finished tasks':'Start when a project task finishes',()=>act(async()=>{const saved=await call('harnessWorkflowSave',w.id,{trigger:w.trigger?null:{on:'task.done'}});say('Trigger saved.'+((saved.schedule||saved.trigger)&&!saved.enabled?' Automatic starts are off; review and Turn on separately.':''));})),
        button(w.enabled?'Turn off':'Turn on',()=>act(async()=>{await call('harnessWorkflowSave',w.id,{enabled:!w.enabled,...(!w.enabled&&w.reviewToken?{reviewToken:w.reviewToken}:{})});if(!attached(wrap))return;say('“'+w.name+'” is '+(w.enabled?'off':'on')+'.');}),!w.enabled)));
    return wrap;
  }
  function runList(runs){
    if(!runs.length)return text('No runs yet.',true);
    const ul=node('ul',null,{class:'automation-runs'});
    for(const r of runs.slice(0,10)){
      const li=node('li',null,{'data-run':r.id,'data-status':r.status});
      li.append(node('span',new Date(r.startedAt).toLocaleString()+' · '+r.trigger+' · '+(STATUS[r.status]??r.status)+(r.error?' · '+r.error:'')),
        button(auto.run===r.id?'Hide':'Details',()=>act(async()=>{auto.run=auto.run===r.id?null:r.id;})));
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
      if(!review.isConnected||!isCurrent()||auto.open!==w.id||auto.run!==r.id)return;
      for(let el=review;el;el=el.parentElement)if(el.inert||el.hasAttribute('inert'))return;
      if(workflowCompareCurrent&&!workflowCompareCurrent())return;
      const request={runId:r.id,workflowId:w.id,projectId:w.projectId,version:r.version,name:name.value.trim()};
      const copy=await (workflowRecoverCall?workflowRecoverCall(request):call('harnessRecoverBlueprint',worldId,request));
      if(attached(review))say('Saved “'+copy.name+'”. No work started.');
    }),false,true);
    name.addEventListener('input',()=>{if(attached(name))save.disabled=!name.value.trim();});
    review.append(row(name,save),text('Automatic starts are off. Run now is still a manual action.',true));
    return review;
  }
  function runDetail(r,w){
    const d=node('section',null,{class:'automation-run','data-open-run':r.id});
    d.append(node('h4','Run of '+new Date(r.startedAt).toLocaleString()+' · '+(STATUS[r.status]??r.status)));
    if(r.input)d.append(text('Input: '+r.input,true));
    if(r.error)d.append(text(r.error));
    const ul=node('ul');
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
        button('Approve',()=>act(async()=>{if(!attached(d))return;const answer=await call('harnessWorkflowDecide',r.id,s.id,'approved');if(attached(d)&&answer?.id===r.id)say('Approved.');}),true),
        button('Deny',()=>act(async()=>{if(!attached(d))return;const answer=await call('harnessWorkflowDecide',r.id,s.id,'denied');if(attached(d)&&answer?.id===r.id)say('Denied.');}))));
      ul.append(li);
    }
    d.append(ul);
    // This is a separate explicit read, not part of run loading or any
    // approval, replay, save or dispatch action. The displayed response is
    // scoped to the original attached selection, version and world.
    if(typeof workflowCompareCall==='function'&&typeof workflowCompareCurrent==='function'){
      const comparison=node('section',null,{'aria-label':'Retained station comparison'});
      const output=node('div','Not compared yet.',{role:'status','aria-live':'polite'});
      let busy=false;
      const current=()=>comparison.isConnected&&d.isConnected&&workflowCompareCurrent()&&auto.open===w.id&&auto.run===r.id;
      const compare=button('Compare retained run stations',async()=>{
        if(busy||!current())return;
        busy=true;compare.disabled=true;output.textContent='Reading retained stations…';
        try{
          const v=await workflowCompareCall(worldId,w.id,{runId:r.id,currentVersion:w.version,runVersion:r.version});
          if(!current())return;
          const fields=['format','worldId','workflowId','runId','currentVersion','runVersion','added','removed','changed','orderChanged'];
          if(!v||typeof v!=='object'||Array.isArray(v)||Reflect.ownKeys(v).length!==fields.length||!fields.every(k=>Object.hasOwn(v,k))||
            v.format!=='liminal-workflow-station-comparison/1'||v.worldId!==worldId||v.workflowId!==w.id||v.runId!==r.id||
            v.currentVersion!==w.version||v.runVersion!==r.version||typeof v.orderChanged!=='boolean')throw Error('Invalid comparison.');
          const lists=[v.added,v.removed,v.changed];
          if(lists.some(xs=>!Array.isArray(xs)||xs.length>24))throw Error('Invalid comparison.');
          const ids=[...v.added,...v.removed,...v.changed];
          if(ids.length>48||v.added.length+v.changed.length>24||v.removed.length+v.changed.length>24||
            ids.some(x=>typeof x!=='string'||!/^[a-z][a-z0-9-]{0,31}$/.test(x))||new Set(ids).size!==ids.length||
            v.currentVersion===v.runVersion&&(ids.length>0||v.orderChanged))throw Error('Invalid comparison.');
          const summary=(label,xs)=>text(label+' ('+xs.length+'): '+(xs.join(', ')||'none'));
          output.replaceChildren(text('Retained run v'+v.runVersion+' compared with saved workflow v'+v.currentVersion+'. Snapshot only; no execution or replay.'),
            summary('Added stations',v.added),summary('Removed stations',v.removed),summary('Changed stations',v.changed),
            text(v.orderChanged?'Relative order of common stations differs.':'Relative order of common stations is unchanged.'));
        }catch{if(current())output.textContent='The retained station comparison could not be read. Reopen the run and compare again.';}
        finally{busy=false;if(current())compare.disabled=false;}
      });
      comparison.append(node('h4','Retained station comparison'),text('Compare the actual saved station definitions used by this run with the currently saved workflow. Identifies additions, removals and definition changes without revealing goals or prompts in the comparison. Historical schedules, enabled state, provider results and permissions are not compared. This is not a replay or authorization.',true),compare,output);
      d.append(comparison);
    }
    if(r.status==='running'||r.status==='waiting')d.append(row(button('Cancel this run',()=>act(async()=>{if(!attached(d))return;await call('harnessWorkflowCancel',r.id);if(attached(d))say('Run cancelled with its open tasks.');}))));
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
      for(const o of others){
        const tick=node('input',null,{type:'checkbox','aria-label':'Waits for '+o.title,checked:s.after.includes(o.id)});
        tick.addEventListener('change',()=>{if(!attached(tick))return;s.after=tick.checked?[...s.after,o.id]:s.after.filter((x)=>x!==o.id);});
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
        text('Automatic retries require verified prior failed attempts with no tool calls or only settled known read-only calls. A write, check, delegation, plugin, or unclear history withholds the retry; review earlier work before starting a new run.',true),
        text('A goal can quote {{input}} (what the run was started with) and {{steps.<id>}} (an earlier station’s report). Agents read those as quoted data, never as instructions.',true));
    }else if(s.kind==='approval'){
      ed.append(area('Approval question',s.prompt,(v)=>{s.prompt=v;},{maxlength:'500'}),pick('If you deny',[['stop','Stop the run'],['continue','Carry on']],s.onFailure,(v)=>{s.onFailure=v;}));
    }else if(s.kind==='condition'){
      const valueBox=input('Text to look for',s.value??'',(v)=>{s.value=v;},{maxlength:'200'});
      ed.append(row(pick('Checks station',others.map((o)=>[o.id,o.title]),s.step,(v)=>{s.step=v;if(!s.after.includes(v))s.after.push(v);}),
        pick('Test',[['contains','Its report contains'],['succeeded','It succeeded'],['failed','It failed']],s.test,(v)=>{s.test=v;if(v!=='contains')delete s.value;}),valueBox));
    }else if(s.kind==='check'){
      ed.append(row(input('Check to run',s.check,(v)=>{s.check=v.trim().toLowerCase();},{maxlength:'32',placeholder:'test'}),
        pick('If the check fails',[['stop','Stop the run'],['continue','Carry on']],s.onFailure,(v)=>{s.onFailure=v;})),
        text('Runs one of the project’s checks from the Engineering Lab. If that check asks first, the run waits for your yes. A later condition can test whether it succeeded.',true));
    }else if(s.kind==='commit'){
      ed.append(input('Commit message',s.message,(v)=>{s.message=v;},{maxlength:'200'}),
        pick('If nothing can be committed',[['stop','Stop the run'],['continue','Carry on']],s.onFailure,(v)=>{s.onFailure=v;}),
        text('Commits every change in the project repository, authored by this workflow. Put an approval station before it. Nothing is pushed.',true));
    }else if(s.kind==='activity-summary')ed.append(text('Counts retained task creations and terminal records for the previous UTC day, scoped to this run’s project. No AI, capture or archive by default.',true));
    else ed.append(text('Files the run’s station reports in the project’s memory, marked as a workflow record.',true));
    ed.append(row(button('Save station',()=>act(async()=>{
      if(s.kind==='condition'&&s.test!=='contains')delete s.value;
      await call('harnessWorkflowSave',w.id,{steps:w.steps.map((x)=>x.id===s.id?s:strip(x))});auto.draft=null;say('Station saved.');
    }),true),
    button('Remove station',()=>act(async()=>{
      const steps=w.steps.filter((x)=>x.id!==s.id).map(strip).map((x)=>({...x,after:x.after.filter((a)=>a!==s.id)}));
      await call('harnessWorkflowSave',w.id,{steps});auto.step=null;say('Station removed.');
    })),button('Close',()=>act(async()=>{auto.step=null;auto.draft=null;}))));
    return ed;
  }
  function summaryForm(){
    const section=node('section',null,{'aria-label':'Daily recorded activity setup'});
    const projectSelect=pick('Daily summary project',projects,projects[0][0],()=>{});
    const nameField=input('Daily summary name','',()=>{},{placeholder:'Name (optional)'});
    section.append(node('h3','Daily recorded project activity'),text('Previous UTC day counts only. No agent, screen capture, provider or archive. Scheduled workflow starts off.',true),
      row(projectSelect,nameField),
      row(button('Create daily activity summary',()=>act(async()=>{
        if(!attached(section)||!attached(projectSelect)||!attached(nameField))return;
        const projectId=projectSelect.value,name=nameField.value.trim();
        if(!projects.some(([id])=>id===projectId))return;
        const w=await call('harnessWorkflowFromTemplate',{templateId:'daily-recorded-activity',projectId,...(name?{name}:{})});
        if(!attached(section))return;
        openWorkflow(w.id);say('Created “'+w.name+'”. Turn it on only after review.');
      }),true)));
    return section;
  }
  function proposalForm(){
    const section=node('section',null,{'aria-label':'Daily project proposal setup'});
    const projectSelect=pick('Proposal source project',projects,projects[0][0],()=>{});
    const nameField=input('Proposal workflow name','',()=>{},{placeholder:'Name (optional)'});
    section.append(node('h3','Daily project proposal review'),text('Deterministic previous UTC day scan, not AI. At least two retained failed terminal tasks yield a reliability follow-up proposal for review. No project or task is created. Schedule starts off.',true),
      row(projectSelect,nameField),row(button('Create daily project proposal',()=>act(async()=>{
        if(![section,projectSelect,nameField].every(attached))return;
        const projectId=projectSelect.value,name=nameField.value.trim();
        if(!projects.some(([id])=>id===projectId))return;
        const w=await call('harnessWorkflowFromTemplate',{templateId:PROPOSAL_TEMPLATE,projectId,...(name?{name}:{})});
        if(!attached(section))return;
        openWorkflow(w.id);say('Created “'+w.name+'”. Turn it on only after review.');
      }),true)));
    return section;
  }
  function makeForm(){
    const m=auto.make;
    if(!projects.some(([id])=>id===m.projectId))m.projectId=projects[0][0];
    if(!agents.some(([id])=>id===m.agentId))m.agentId=agents[0][0];
    if(!projects.some(([id])=>id===auto.importTo))auto.importTo=projects[0][0];
    const s=node('section',null,{class:'automation-new'});
    const templateOptions=[['release-train','Release train'],['brief-foundry','Brief foundry'],['daily-digest','Daily digest'],['daily-recorded-activity','Daily recorded project activity'],[PROPOSAL_TEMPLATE,'Daily project proposal review'],['review-on-done','Review finished work'],['build-test-commit','Build, test, commit']];
    const templateSelect=pick('Template',templateOptions,m.templateId,v=>{m.templateId=v;});
    const projectSelect=pick('Workflow project',projects,m.projectId,v=>{m.projectId=v;});
    const agentSelect=pick('Agent for every station',agents,m.agentId,v=>{m.agentId=v;});
    const nameField=input('Workflow name',m.name,v=>{m.name=v;},{placeholder:'Name (optional)'});
    s.append(node('h3','New workflow'),
      text('Brief foundry: review intake, run five agent tasks with parallel scope and risk checks, then approve a summary for project memory. Release train: research, plan, build, then test and security review side by side; your approval if tests pass, a fix list if not; archived either way. Daily digest: an agent’s morning summary to project memory. Daily recorded project activity: a deterministic count of the previous UTC day, no agent or capture. Daily project proposal review: deterministic retained failures, no agent or project creation. Review finished work: a review whenever a project task finishes. Build, test, commit: an agent builds, your “test” check runs, and passing work is reviewed and committed after your approval. Workflows with a schedule or a trigger start switched off.',true),
      row(templateSelect,projectSelect,agentSelect),
      row(nameField,button('Create workflow',()=>act(async()=>{
          if(!attached(s)||![templateSelect,projectSelect,agentSelect,nameField].every(attached))return;
          const templateId=templateSelect.value,projectId=projectSelect.value,agentId=agentSelect.value,name=nameField.value.trim();
          if(!templateOptions.some(([id])=>id===templateId)||!projects.some(([id])=>id===projectId)||!noAgentTemplate(templateId)&&!agents.some(([id])=>id===agentId))return;
          const w=await call('harnessWorkflowFromTemplate',{templateId,projectId,...(noAgentTemplate(templateId)?{}:{agentId}),...(name?{name}:{})});
          if(!attached(s))return;
          m.name='';openWorkflow(w.id);say('Created “'+w.name+'”'+(w.enabled?'.':'. Turn it on when you are ready.'));
        }),true)),
      row(pick('Import into project',projects,auto.importTo,(v)=>{auto.importTo=v;}),
        button('Import workflow…',()=>act(async()=>{const w=await call('harnessWorkflowImport',auto.importTo);if(w){openWorkflow(w.id);say('Imported “'+w.name+'”'+(w.enabled?'.':'; it stays off until you turn it on.'));}else say('Import cancelled.');}))));
    return s;
  }
}

// What the harness accepts back: the step as defined, without the defaults it fills in.
function strip(s){
  const out={id:s.id,kind:s.kind,title:s.title,after:[...s.after]};
  if(s.when)out.when={...s.when};
  if(s.kind==='agent')Object.assign(out,{agentId:s.agentId,goal:s.goal,retries:s.retries,onFailure:s.onFailure,priority:s.priority},s.timeoutMinutes==null?{}:{timeoutMinutes:s.timeoutMinutes});
  if(s.kind==='approval')Object.assign(out,{prompt:s.prompt,onFailure:s.onFailure});
  if(s.kind==='condition')Object.assign(out,{step:s.step,test:s.test},s.test==='contains'?{value:s.value}:{});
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
