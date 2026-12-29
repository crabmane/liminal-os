import { nameStations, productionFloor } from './production-floor.mjs';
import { nameAll, heardAs } from './names.mjs';
import { visible } from './studio-panel.mjs';
// Automation Plant: the colony's workflows, drawn as a line of stations. Each station is a real
// workflow step the harness runs: agent steps become agent tasks, approval steps wait for you,
// condition steps pick a branch, archive steps file the run in project memory. Nothing here is
// animated from a script; a station's colour is the status the harness recorded.
const KIND={agent:'Agent',approval:'Your approval',condition:'Condition',check:'Check',commit:'Commit',archive:'Archive'};
const STATUS={pending:'waiting its turn',running:'working',waiting:'waiting for you',done:'done',failed:'failed',skipped:'skipped',cancelled:'cancelled'};
const auto={open:null,step:null,draft:null,run:null,confirm:null,input:'',runFor:null,made:0,
  make:{templateId:'release-train',projectId:'',agentId:'',name:''},add:'agent',importTo:'',
  // This page is drawn again on every live event. What was typed or picked for when a workflow runs,
  // and for a recovered copy, is kept here between draws and put back. It is kept under the workflow's
  // own id and the control's part, never under a name, which can change or come twice. It goes when it
  // is saved or when its workflow goes.
  typed:new Map(),
  hookPort:''};
const key=(id,part)=>id+'\u0000'+part;

export function focusPlant(projectId){
  auto.territory=projectId;
  auto.make.projectId=projectId;
  auto.open=null;auto.run=null;auto.step=null;auto.draft=null;auto.confirm=null;
}

export function openWorkflow(id){ if(typeof id==='string'){auto.open=id;auto.step=null;auto.draft=null;auto.run=null;auto.confirm=null;} }

const plural=(n,one,many)=>n+' '+(n===1?one:many);
const DAYS=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const clock=(hour,minute)=>hour.padStart(2,'0')+':'+minute.padStart(2,'0');
// A schedule as the picks of this page. Weekly and monthly are cron schedules of one shape: the two
// functions below are the only place that reads and writes it, and any other cron stays as written.
export function schedulePicks(s){
  const p={how:'none',every:'60',time:'07:00',weekday:'1',monthday:'1',cron:s?.cron??'0 7 * * 1-5'};
  if(s?.every)return {...p,how:'every',every:String(s.every)};
  if(s?.daily)return {...p,how:'daily',time:s.daily};
  if(!s?.cron)return p;
  const week=/^(\d{1,2}) (\d{1,2}) \* \* ([0-7])$/.exec(s.cron), month=/^(\d{1,2}) (\d{1,2}) (\d{1,2}) \* \*$/.exec(s.cron);
  if(week)return {...p,how:'weekly',time:clock(week[2],week[1]),weekday:String(week[3]%7)};
  if(month)return {...p,how:'monthly',time:clock(month[2],month[1]),monthday:String(Number(month[3]))};
  return {...p,how:'cron'};
}
export function scheduleFrom(p){
  if(p.how==='none')return null;
  if(p.how==='every')return {every:Number(p.every)};
  if(p.how==='daily')return {daily:p.time.trim()};
  if(p.how==='cron')return {cron:p.cron};
  const at=/^([01]\d|2[0-3]):([0-5]\d)$/.exec(p.time.trim());
  if(!at)throw Error('A time of day is HH:MM on the 24-hour clock.');
  const cron=Number(at[2])+' '+Number(at[1])+' ';
  return {cron:cron+(p.how==='weekly'?'* * '+p.weekday:p.monthday+' * *')};
}
export function howItStarts(w){
  const p=schedulePicks(w.schedule), local=' (this computer’s local time)', t=w.trigger;
  const s={every:'every '+plural(Number(p.every),'minute','minutes'),daily:'daily at '+p.time,weekly:'weekly on '+DAYS[p.weekday]+' at '+p.time+local,
    monthly:'monthly on day '+p.monthday+' at '+p.time+local,cron:'on the cron schedule “'+p.cron+'”'+local}[p.how];
  const event=t&&{'task.done':'when a task in the project finishes','file.changed':t.path==='.'?'when a file in the project folder changes':'when “'+visible(t.path).shown+'” changes',
    'repo.commit':'when the project repository has a new commit',webhook:'when a call comes in to its address'}[t.on];
  return [s,event].filter(Boolean).join(' and ')||'when you start it';
}
// The secret of a call is on the page and nowhere else: this module, the events and the notices never
// hold it. A redraw takes it over from the section it replaces, for the same workflow only, so it goes
// with that section when the page is left or another workflow is opened. Beside it stands the mark of
// the secret it is, from the harness: once that is not the mark of the secret in force, it is void and
// goes too. `auto.made` counts the secrets made here, for a draw that asked before one was made.
const secretSlot=(id)=>[...document.querySelectorAll('[data-hook-secret]')].find((e)=>e.getAttribute('data-hook-secret')===id);
function fillSlot(slot,secret){slot.querySelector('pre').textContent=secret;slot.toggleAttribute('hidden',!secret);}

export async function automationPanel({call,act,say,node,button,row,text,box}){
  const out=node('div',null,{class:'automation-plant'}), made=auto.made;
  out.append(text('Workflows the harness really runs. An agent station hands its goal to that agent as a task, an approval station waits for you, a condition station picks a branch, a check station runs one of your Engineering Lab checks, a commit station commits the project repository, and an archive station files the run in project memory. Schedules and triggers only fire while dispatch is running.',true));
  const state=await call('harnessState');
  const agents=state.agents.map((a)=>[a.id,a.name]), projects=state.projects.map((p)=>[p.id,p.name]);
  const had=(w,part,saved)=>auto.typed.get(key(w.id,part))??saved;
  const keep=(w,part)=>(v)=>{auto.typed.set(key(w.id,part),v);};
  const forget=(w,part)=>{for(const k of [...auto.typed.keys()])if(k.startsWith(key(w.id,part)))auto.typed.delete(k);};
  const called=(b,name)=>{b.setAttribute('aria-label',name);return b;};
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
  // Rows repeat a button for each record, so each one is given a name of its own to be called by.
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
  const all=await call('harnessWorkflows'), ids=new Set(all.map((w)=>w.id));
  for(const k of [...auto.typed.keys()])if(!ids.has(k.slice(0,k.indexOf('\u0000'))))auto.typed.delete(k);
  const flowName=nameAll(all,{label:(w)=>w.name,forms:(n)=>['Open '+n,'Close '+n],reserved:['Close the station']});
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
      row(heardAs(button(auto.open===w.id?'Close':'Open',()=>act(async()=>{if(auto.open===w.id)auto.open=null;else openWorkflow(w.id);})),(auto.open===w.id?'Close ':'Open ')+flowName.get(w.id))));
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
    const watch=await call('harnessWorkflowWatch',w.id);
    if(watch.kind==='webhook')watch.hooks=await call('harnessHooks');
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
    view.append(node('h4','When it runs'),startControls(w),watchView(w,watch),notConnected());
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
        st.append(node('strong',names.get(s.id)),node('span',who,{class:'muted'}),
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
  // A field under its own name. `when` lists the picks it goes with: it is not shown for any other.
  function field(name,el,when){const l=node('label',null,{'data-for':when});l.append(node('span',name),el);return l;}
  // One choice, the fields that go with it and its button. A pick shows its own fields at once.
  function choice(label,options,current,onPick,fields,save){
    const show=(v)=>{for(const f of fields)f.toggleAttribute('hidden',!f.getAttribute('data-for').split(' ').includes(v));};
    const line=row(field(label,pick(label,options,current,(v)=>{onPick(v);show(v);}),''),...fields,save);
    show(current);
    return line;
  }
  function startControls(w){
    const saved=schedulePicks(w.schedule), on=w.trigger?.on??'none';
    const s=(part)=>had(w,'schedule.'+part,saved[part]), t=(part)=>had(w,'trigger.'+part,part==='on'?on:w.trigger?.path??'.');
    const saveSchedule=button('Save schedule',()=>act(async()=>{
      await call('harnessWorkflowSave',w.id,{schedule:scheduleFrom({how:s('how'),every:s('every'),time:s('time'),weekday:s('weekday'),monthday:s('monthday'),cron:s('cron')})});
      forget(w,'schedule.');say('Schedule saved.');
    }));
    const saveTrigger=button('Save trigger',()=>act(async()=>{
      const event=t('on');
      await call('harnessWorkflowSave',w.id,{trigger:event==='none'?null:event==='file.changed'?{on:event,path:t('path').trim()||'.'}:{on:event}});
      forget(w,'trigger.');say('Trigger saved.'+(event==='none'||w.enabled?'':' The workflow is off: turn it on to use it.'));
    }));
    const wrap=node('div',null,{class:'automation-when'});
    wrap.append(text('Runs '+howItStarts(w)+'. It is '+(w.enabled?'on':'off')+(w.enabled&&w.nextRunAt?'; next scheduled run '+new Date(w.nextRunAt).toLocaleString()+'.':'.'),true),
      choice('Schedule',[['none','No schedule'],['every','Every few minutes'],['daily','Daily'],['weekly','Weekly'],['monthly','Monthly'],['cron','Cron expression']],s('how'),keep(w,'schedule.how'),[
        field('Minutes between runs',input('Minutes between runs',s('every'),keep(w,'schedule.every'),{inputmode:'numeric',maxlength:'5'}),'every'),
        field('Day of the week',pick('Day of the week',[1,2,3,4,5,6,0].map((d)=>[String(d),DAYS[d]]),s('weekday'),keep(w,'schedule.weekday')),'weekly'),
        field('Day of the month',pick('Day of the month',Array.from({length:31},(_,i)=>[String(i+1),(i+1)+(i<28?'':' (months without it are skipped)')]),s('monthday'),keep(w,'schedule.monthday')),'monthly'),
        field('Time of day',input('Time of day',s('time'),keep(w,'schedule.time'),{maxlength:'5',placeholder:'HH:MM'}),'daily weekly monthly'),
        field('Cron expression',input('Cron expression',s('cron'),keep(w,'schedule.cron'),{maxlength:'100',placeholder:'minute hour day-of-month month day-of-week'}),'cron'),
      ],saveSchedule),
      choice('Start when',[['none','No event starts it'],['task.done','A task in the project finishes'],['file.changed','A file changes'],['repo.commit','There is a new commit'],['webhook','A call comes in to this computer']],t('on'),keep(w,'trigger.on'),[
        field('Watched file or folder',input('Watched file or folder',t('path'),keep(w,'trigger.path'),{maxlength:'500',placeholder:'inside the project folder; . is all of it'}),'file.changed'),
      ],saveTrigger),
      text('A run that starts by itself asks for every approval a run started by hand does, and each of its agents needs autonomy level 4.',true),
      row(button(w.enabled?'Turn off':'Turn on',()=>act(async()=>{await call('harnessWorkflowSave',w.id,{enabled:!w.enabled});say('“'+w.name+'” is '+(w.enabled?'off':'on')+'.');}),!w.enabled)));
    return wrap;
  }
  // What the harness says about the trigger that is saved: files and commits by their last look, a
  // call by its address, its secret and its limits. A finished task needs no more words than above.
  function watchView(w,x){
    const v=node('section',null,{class:'automation-watch','data-watch':x.kind??'none'});
    if(!x.kind){v.toggleAttribute('hidden',true);return v;}
    v.append(node('h4',x.kind==='webhook'?'The address for calls':'What it watches'));
    if(x.words!==x.problem)v.append(text(x.words));
    if(x.problem)v.append(text('Problem: '+x.problem));
    if(x.kind==='webhook')v.append(...hookView(w,x));
    else if(x.enabled)v.append(text(x.lastLook?'Last look: '+new Date(x.lastLook).toLocaleString()+'. This page does not redraw for a look that finds nothing.':'It has not looked yet.',true),
      row(button('Show the latest look',()=>act(async()=>{}))));
    const notes=node('ul');
    for(const n of x.notes)notes.append(node('li',n));
    v.append(notes);
    return v;
  }
  function hookView(w,x){
    const at=x.hooks, address=node('p','Address: ');address.append(node('code','POST http://127.0.0.1:'+(at.listening?at.port:'<port>')+'/v1/hooks/'+w.id));
    const port=input('Port for calls',auto.hookPort,(v)=>{auto.hookPort=v;},{inputmode:'numeric',maxlength:'5',placeholder:'any free one'});
    const slot=node('div',null,{'data-hook-secret':w.id}), old=secretSlot(w.id);
    const before=old&&(old.getAttribute('data-mark')===x.secretMark||made!==auto.made)?old:null;
    slot.append(text('The new secret. Copy it now: it is shown this once and cannot be read back.'),node('pre',null,{class:'relay-code'}),
      row(button('Put the secret away',()=>act(async()=>{const s=secretSlot(w.id);if(s)fillSlot(s,'');}))));
    fillSlot(slot,before?.querySelector('pre').textContent??'');
    slot.setAttribute('data-mark',before?.getAttribute('data-mark')??'');
    return [address,
      text(at.elsewhere?'Another program was running this world when this window opened it, so this window cannot answer calls. They are answered only if that program is “harness serve”, which printed its port. Once it has ended, close the app and open it again.':
        at.listening?'This window answers calls on port '+at.port+', on this computer only, until you stop it, change the world or close the app.':'Nothing answers calls now. Press “Listen for calls” to have this window answer them, on this computer only. Or close the app and start “harness serve”, which prints its port: only one of the two can run a world.'),
      at.elsewhere?null:at.listening?row(button('Stop listening',()=>act(async()=>{await call('harnessHooksStop');say('The window no longer answers calls.');}))):row(field('Port for calls',port),button('Listen for calls',()=>act(async()=>{const y=await call('harnessHooksListen',auto.hookPort.trim());say('The window answers calls on port '+y.port+'.');}))),
      text('The sender puts the secret in the header “Authorization: Bearer <secret>”. The body is JSON, up to 64 KB; the run keeps at most 4,000 characters of it and an agent is shown at most the first 1,500, as quoted data and never as instructions.',true),
      slot,row(button('Make a new secret',()=>act(async()=>{
        // The page may have been drawn again, or left, while the harness made it: it goes where the page is now.
        const {secret,mark}=await call('harnessWorkflowHookSecret',w.id), s=secretSlot(w.id);
        auto.made++;
        if(s){fillSlot(s,secret);s.setAttribute('data-mark',mark);}
        say(s?'A new secret is shown under “The address for calls”. Any secret before it no longer works.':'A new secret was made, but the page was left before it could be shown. Make another one.');
      }),!x.hasSecret)),
      text('A new secret ends the one before it at once, and so does another trigger. The app keeps only a hash of it.',true)].filter(Boolean);
  }
  function notConnected(){
    const v=node('section',null,{class:'automation-not-connected'}), list=node('ul');
    for(const why of ['Calendar · not connected. The app has no calendar it can read, so a meeting cannot start a workflow.',
      'E-mail · not connected. The app has no mailbox it can read, so a message cannot start a workflow.',
      'GitHub · not connected. It would need your account and a connection over the network that the app does not have. A new commit in the project repository on this computer can start one.'])list.append(node('li',why));
    v.append(text('Not connected:',true),list);
    return v;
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
    const review=node('details',null,{class:'blueprint-review'}), part='recover.'+r.id;
    review.open=had(w,part+'.open',false);
    review.addEventListener('toggle',()=>keep(w,part+'.open')(review.open));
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
    name.value=had(w,part+'.name','');
    const save=button('Save disabled copy',()=>act(async()=>{
      const copy=await call('harnessRecoverBlueprint',{runId:r.id,workflowId:w.id,projectId:w.projectId,version:r.version,name:name.value.trim()});
      forget(w,part);say('Saved “'+copy.name+'”. No work started.');
    }),false,!name.value.trim());
    name.addEventListener('input',()=>{keep(w,part+'.name')(name.value);save.disabled=!name.value.trim();});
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
    const s=auto.draft.s, others=w.steps.filter((x)=>x.id!==s.id), named=nameStations(w.steps);
    const ed=node('section',null,{class:'automation-step','data-edit-step':s.id});
    ed.append(node('h4','Station “'+s.title+'” · '+KIND[s.kind]),input('Station title',s.title,(v)=>{s.title=v;},{maxlength:'60'}));
    if(others.length){
      const waits=node('fieldset',null,{class:'automation-after'});
      waits.append(node('legend','Waits for'));
      const names=stationNames(w.steps);
      for(const o of others){
        const tick=node('input',null,{type:'checkbox','aria-label':'Waits for '+names.get(o.id),checked:s.after.includes(o.id)});
        tick.addEventListener('change',()=>{s.after=tick.checked?[...s.after,o.id]:s.after.filter((x)=>x!==o.id);});
        const l=node('label');l.append(tick,document.createTextNode(' '+named.get(o.id)));waits.append(l);
      }
      ed.append(waits);
      const conds=others.filter((o)=>o.kind==='condition');
      if(conds.length)ed.append(row(pick('Runs only if',[['','Always'],...conds.flatMap((c)=>[[c.id+':yes',named.get(c.id)+' is yes'],[c.id+':no',named.get(c.id)+' is no']])],s.when?s.when.step+':'+s.when.is:'',(v)=>{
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
      ed.append(row(pick('Checks station',others.map((o)=>[o.id,named.get(o.id)]),s.step,(v)=>{s.step=v;if(!s.after.includes(v))s.after.push(v);}),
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
    })),called(button('Close',()=>act(async()=>{auto.step=null;auto.draft=null;})),'Close the station')));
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
