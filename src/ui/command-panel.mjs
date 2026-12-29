// Command Mode: the Dream Colony's AI agents. Everything here is read from the harness (agents,
// tasks, tool calls, approvals, events); nothing is drawn as progress that the harness did not
// record. State lives at module scope because every action re-renders the panel.
import { nameAll, heardAs } from './names.mjs';
import { projectTerritories } from './territories.mjs';
import { focusPlant } from './automation-panel.mjs';
import { avatar } from './staff-panel.mjs';
import { avatarSprite } from './sprites.mjs';

const KINDS={ollama:'Local Ollama (this PC)',magnitude:'Magnitude (this PC)','openai-compatible':'Local OpenAI-compatible server','claude-code':'Claude Code (your sign-in)',scripted:'Scripted demo (not AI)'};
const MODEL_HINT={ollama:'Ollama model, e.g. qwen3:8b',magnitude:'Exact downloaded Magnitude model ID','openai-compatible':'Model name the server expects','claude-code':'Claude Code default (optional)'};
const OPEN=['queued','running','approval','waiting'];
const blank=()=>({kind:'ollama',model:'',endpoint:'http://127.0.0.1:8080/v1',on:''});
const ON_WORKER=['ollama','claude-code','scripted'];
const COLUMNS={queued:'Queued',working:'Working',waiting:'Waiting for you',done:'Done',stopped:'Stopped'};
const PRIORITY={low:'Low',normal:'Normal',high:'High'};
const cmd={agent:null,task:null,models:[],starter:blank(),add:{name:'',profession:'Engineer',...blank()},intake:null,take:{id:'',profession:'Engineer',...blank()},look:null,project:'',department:'',
  board:{projectId:'',departmentId:''},draft:{projectId:'',agentId:'',title:'',goal:'',priority:'normal'}};

export function openCommand(agentId){ if(typeof agentId==='string'){cmd.agent=agentId;cmd.look=null;cmd.draft.agentId=agentId;} }
export function focusProject(projectId){ if(typeof projectId==='string')cmd.draft.projectId=projectId; }
// An owner explicitly chose this recommendation. Prefill only; Queue task and all
// usual approvals remain separate actions. A recommendation replaces the open draft.
export function openClassDraft(agentId,recommendation){
  openCommand(agentId);
  cmd.draft.title=recommendation.title;
  cmd.draft.goal=recommendation.goal;
  cmd.draft.priority='normal';
}

function localConfig(p){
  if(p.kind==='scripted')return {kind:'scripted'};
  if(p.kind==='openai-compatible')return {kind:p.kind,model:p.model.trim(),endpoint:p.endpoint.trim()};
  return {kind:p.kind,model:p.model.trim()};
}
// "Runs on" a worker wraps the model the agent uses; the worker runs it on its own machine.
function providerConfig(p){
  const inner=localConfig(p);
  return p.on&&ON_WORKER.includes(p.kind)?{kind:'worker',worker:p.on==='any'?null:p.on,provider:inner}:inner;
}
function eventText(e,names,titles){
  const who=names[e.agentId]??'An agent', d=e.data??{}, task=titles[e.taskId]?'“'+titles[e.taskId]+'”':'a task';
  switch(e.type){
    case 'agent.created':return d.name+' joined the colony ('+d.profession+', '+d.provider+')';
    case 'hr.hired':return d.name+(d.rehire?' rejoined ':' joined ')+(names[d.leadId]??'a lead')+' as a sub-agent';
    case 'hr.fired':return d.name+' left the roster · '+d.cancelled+' open tasks cancelled';
    case 'agent.updated':return who+' was updated';
    case 'agent.class':return who+(d.classId?' selected professional class '+d.classId:' cleared professional class');
    case 'office.assigned':return d.occupantId?who+' assigned to the Employee Office':'Employee Office vacated';
    case 'agent.state':return who+' · '+d.state+(d.reason?' · '+d.reason:'');
    case 'project.created':return 'Project '+d.name+' created';
    case 'task.created':return 'Task “'+d.title+'” queued for '+who+(d.priority&&d.priority!=='normal'?' at '+d.priority+' priority':'')+(d.scripted?' (scripted, not AI)':'');
    case 'task.priority':return task+' set to '+d.priority+' priority';
    case 'department.created':return 'Department '+d.name+' created';
    case 'department.removed':return 'Department '+d.name+' removed';
    case 'crew.pairing':return 'Pairing of '+d.a+' and '+d.b+' '+d.status+' (a suggestion for future reviews)';
    case 'agent.department':return who+(d.department?' joined '+d.department:' left their department');
    case 'task.state':return task+' · '+d.status+(d.reason?' · '+d.reason:'');
    case 'task.budget':return task+' hit its '+d.limit+' limit ('+d.used+' of '+d.max+')';
    case 'step.model':return (d.provider==='scripted'?who+' · scripted step (not AI)':
      who+' · model step '+d.seq+' · '+d.model+' · '+d.tokensIn+' in / '+d.tokensOut+' out'+(d.estimated?' (estimated)':'')+' · '+d.ms+' ms')+(d.worker?' · on worker '+d.worker:'');
    case 'worker.job':return 'Worker job '+d.outcome+(d.worker?' on '+(names[d.worker]??'worker '+d.worker.slice(0,8)):'')+(d.reason?': '+d.reason:'');
    case 'worker.listening':return 'Worker link open on '+d.host+':'+d.port;
    case 'worker.link':return 'Worker '+(d.name??'')+' '+d.state+(d.reason?' ('+d.reason+')':'');
    case 'step.tool':return who+' · '+d.tool+' · '+d.outcome;
    case 'approval.requested':return who+' asks to '+d.tool.replace('_',' ');
    case 'approval.decided':return 'Request '+d.decision;
    case 'provider.error':return who+' · provider error: '+d.message;
    case 'harness.recovered':return d.tasks+' task(s) recovered after a restart';
    case 'memory.created':return 'Memory “'+d.title+'” saved to '+d.scope+' memory'+(d.source==='agent'?' by '+who:'')+(d.redacted?' (a secret was masked)':'');
    case 'memory.updated':return 'Memory “'+d.title+'” is now version '+d.version;
    case 'memory.deleted':return d.count+' '+d.scope+' memor'+(d.count===1?'y':'ies')+' deleted';
    case 'memory.ingested':return 'Document “'+d.document+'” filed as '+d.count+' '+d.scope+' memor'+(d.count===1?'y':'ies');
    case 'memory.consolidated':return d.removed+' duplicate memor'+(d.removed===1?'y':'ies')+' merged';
    case 'memory.imported':return d.added+' memories imported, '+d.skipped+' skipped';
    case 'route.saved':return who+'’s route was saved with '+d.fallbacks+' fallback'+(d.fallbacks===1?'':'s');
    case 'route.fallback':return who+' moved from '+d.from+' to '+d.to+' · '+task;
    case 'provider.health':return d.provider+' '+d.model+' · '+(d.ok==='yes'?'reachable':d.ok==='no'?'not reachable':'not asked');
    case 'campaign.saved':return 'Campaign Desk: a campaign was '+(['planned','running','finished'].includes(d.state)?'marked '+d.state:d.state);
    case 'campaign.piece':return 'Campaign Desk: a piece was '+d.state.replace('_',' ');
    case 'campaign.proposal':return d.state==='asked'?who+' was asked for a draft of a campaign piece · '+task:d.state==='ready'?who+'’s draft is a proposal waiting for you · '+task:'Campaign Desk: a draft proposal was '+d.state;
    case 'media.production':return 'Media Studio: a production was '+({submitted:'sent for review',sent_back:'sent back to draft',reopened:'changed, so it is a draft again'}[d.state]??d.state);
    case 'media.asset':return 'Media Studio: a file was '+({moved:'found again in another place',attached:'attached to a campaign piece',detached:'detached from a campaign piece'}[d.state]??d.state);
    case 'media.proposal':return d.state==='asked'?who+' was asked for a draft of a production · '+task:d.state==='ready'?who+'’s draft is a proposal waiting for you · '+task:d.state==='ended'?who+'’s task for a draft ended, and no draft was taken from it · '+task:'Media Studio: a draft proposal was '+d.state;
    case 'ledger.entry':return 'Ledger: '+(d.kind==='revenue'?'a revenue':'an expense')+' entry was '+d.state;
    case 'ledger.recurring':return 'Ledger: a recurring item was '+d.state;
    case 'ledger.price':return 'Ledger: your price for '+d.provider+' '+d.model+' was '+(d.removed?'removed':'saved');
    case 'crm.contact':return 'Sales Floor: a contact was '+d.state;
    case 'crm.stage':return 'Sales Floor: a contact moved from '+d.from+' to '+d.to;
    case 'crm.consent':return 'Sales Floor: consent recorded as '+d.state;
    case 'crm.entry':return 'Sales Floor: a '+d.kind+' was added to a contact’s history';
    case 'crm.draft':return d.state==='asked'?who+' was asked for a draft about a contact'+(d.offDevice?' (allowed off this computer)':'')+' · '+task:d.state==='filed'?who+'’s draft was filed on the contact · '+task:'A draft for a contact ended without a report · '+task;
    case 'crm.imported':return 'Sales Floor: '+d.added+' contact'+(d.added===1?'':'s')+' imported, '+d.skipped+' left out';
    case 'plan.saved':return 'Plan “'+d.title+'” saved with '+d.steps+' step'+(d.steps===1?'':'s');
    case 'plan.state':return 'A plan is '+({active:'running',stopped:'stopped',done:'done'}[d.status]??d.status);
    case 'plan.step':return d.state==='held'?'Plan step '+d.seq+' could not start: '+(d.reason||'no reason recorded'):'Plan step '+d.seq+' '+d.state+(d.state==='dispatched'?' to '+who:'')+' · '+task;
    case 'plan.proposal':return d.state==='asked'?who+' was asked for a breakdown of a plan':'A proposed breakdown was accepted';
    case 'memory.retention':return d.removed?'Retention rule removed ('+d.source+' in '+(d.scope??'every layer')+')':'Retention rule: '+d.source+' in '+(d.scope??'every layer')+' kept '+d.days+' day'+(d.days===1?'':'s');
    case 'memory.expired':return d.count+' '+d.source+' memor'+(d.count===1?'y':'ies')+' removed by a retention rule ('+d.days+' day'+(d.days===1?'':'s')+')';
    case 'memory.summary':return who+' was asked for a summary of '+d.count+' '+d.scope+' memor'+(d.count===1?'y':'ies');
    case 'library.filed':return 'Document “'+d.document+'” filed in the library ('+d.count+' part'+(d.count===1?'':'s')+' taken in earlier)';
    case 'library.revised':return 'Document “'+d.document+'” is at revision '+d.revision+' ('+d.count+' part'+(d.count===1?'':'s')+')';
    case 'library.removed':return 'Document “'+d.document+'” removed from the library';
    case 'library.retrieved':return who+' was given '+d.count+' memor'+(d.count===1?'y':'ies')+(d.via==='context'?' at the start of ':d.via==='summary'?' to summarize in ':' by recall in ')+task+(d.documents?', from '+d.documents+' document'+(d.documents===1?'':'s'):'');
    case 'workflow.saved':return 'Workflow “'+d.workflow+'” '+(d.created?'created':'saved as version '+d.version);
    case 'workflow.deleted':return 'Workflow “'+d.workflow+'” deleted';
    case 'workflow.run':return 'Workflow “'+d.workflow+'” run '+d.status+' ('+d.trigger+')'+(d.reason?' · '+d.reason:'');
    case 'workflow.step':return 'Workflow station '+d.step+' · '+d.status+(d.attempt>1?' · try '+d.attempt:'')+(d.reason?' · '+d.reason:'');
    case 'workflow.skipped':return 'Workflow “'+d.workflow+'” skipped a '+(d.trigger==='schedule'?'scheduled':'triggered')+' run · '+d.reason;
    // Only how many and a plain reason: no file name, commit subject or call reaches this record.
    case 'workflow.trigger':{
      const [one,many]={file:['changed file','changed files'],commit:['new commit','new commits'],webhook:['call','calls']}[d.kind]??['event','events'];
      const what=d.kind==='commit'&&d.count===0?'another branch or a rewritten history':(d.count??1)+' '+((d.count??1)===1?one:many), who='Workflow “'+d.workflow+'” ';
      return who+(d.state==='armed'?(d.kind==='webhook'?'can be started by a call to its address':'watches for '+many+'; its next look is the starting point')
        :d.state==='noticed'?'noticed '+what:d.state==='started'?'was started by '+what:'has a problem with what starts it · '+d.reason);
    }
    case 'harness.stop':return d.stopped?'Agents stopped':'Agents resumed';
    default:return e.type;
  }
}

export async function commandPanel({call,act,say,open,hold,node,button,row,text,box}){
  const out=node('div',null,{class:'command-mode'});
  out.append(text('Command Mode drives the colony’s AI agents. Each agent answers through the model you set for it: local Ollama, Magnitude, or a local OpenAI-compatible server on this PC, or your own Claude Code sign-in, which sends the task and file contents the agent reads to Anthropic. An agent can also run its model on a worker machine from the Relay Tower. Agents can only list, read and search files in their project folder inside this world, hand work to each other, and propose writes. Every write, and every call to a plugin tool, waits for your approval here. Scripted agents use no model and are labelled.',true));
  const state=await call('harnessState');
  const former=state.formerAgents??[];
  const names=Object.fromEntries([...former.map(a=>[a.id,a.name+' (former)']),...(state.workers??[]).map((w)=>[w.id,w.name]),...state.agents.map((a)=>[a.id,a.name])]);
  if(open)out.append(row(button('Employee Office',()=>open('office')),button('HR Department',()=>open('hr')),button('Open the memory archive ('+(state.memories??0)+')',()=>open('memory')),
    button('Open the Automation Plant ('+(state.automation?.workflows??0)+(state.automation?.approvals?.length?' · '+state.automation.approvals.length+' waiting':'')+')',()=>open('automation')),
    button('Open the Engineering Lab ('+(state.lab?.checks??0)+' checks)',()=>open('lab')),
    button('Open the Plugin Store ('+(state.plugins?.enabled??0)+' on)',()=>open('market')),
    button('Open the Relay Tower ('+(state.relay?.online??0)+' worker'+((state.relay?.online??0)===1?'':'s')+' online)',()=>open('relay'))));
  const titles=Object.fromEntries(state.tasks.map((t)=>[t.id,t.title]));
  const pick=(label,options,current,onPick)=>{
    const sel=node('select',null,{'aria-label':label});
    for(const [value,name] of options)sel.append(node('option',name,{value,selected:value===current}));
    sel.addEventListener('change',()=>onPick(sel.value));
    return sel;
  };
  const input=(label,value,onInput,attrs={})=>{
    const el=node('input',null,{type:'text','aria-label':label,value,maxlength:'120',...attrs});
    el.addEventListener('input',()=>onInput(el.value));
    return el;
  };
  const workers=state.workers??[];
  const workerModels=[...new Set(workers.flatMap((w)=>w.models??[]))];
  const providerRow=(p,label)=>{
    if(p.on&&p.on!=='any'&&!workers.some((w)=>w.id===p.on))p.on='';
    const onWorker=!!p.on&&ON_WORKER.includes(p.kind);
    const items=[pick(label+' provider',Object.entries(KINDS),p.kind,(v)=>act(async()=>{p.kind=v;}))];
    if(p.kind!=='scripted')items.push(input(label+' model',p.model,(v)=>{p.model=v;},{placeholder:MODEL_HINT[p.kind],list:p.kind==='ollama'?(onWorker?'command-worker-models':'command-models'):null}));
    if(p.kind==='magnitude')items.push(text('Start your trusted Magnitude server locally; downloads and network access are not managed by LIMINAL OS.',true));
    if(p.kind==='openai-compatible')items.push(input(label+' endpoint',p.endpoint,(v)=>{p.endpoint=v;},{placeholder:'http://127.0.0.1:8080/v1'}));
    if(workers.length&&ON_WORKER.includes(p.kind))items.push(pick(label+' runs on',[['','This computer'],['any','Any worker (Relay Tower)'],...workers.map((w)=>[w.id,'Worker '+w.name+(w.online?'':' (offline)')])],p.on,(v)=>act(async()=>{p.on=v;})));
    if(p.kind==='ollama'&&!onWorker)items.push(button('Find local models',()=>act(async()=>{
      cmd.models=(await call('models',true)).map((m)=>m.name);
      say(cmd.models.length?'Local Ollama models listed.':'No local Ollama model is installed.');
    })));
    return row(...items);
  };
  const models=node('datalist',null,{id:'command-models'});
  for(const m of cmd.models)models.append(node('option',null,{value:m}));
  const remote=node('datalist',null,{id:'command-worker-models'});
  for(const m of workerModels)remote.append(node('option',null,{value:m}));
  out.append(models,remote);

  if(hold?.kind)out.append(box(text(hold.words)));
  if(!state.runner.active)out.append(box(text('Another LIMINAL harness process is running this world’s agents. This window shows what it records.')));
  if(state.runner.problem)out.append(box(text(state.runner.problem)));

  // Approvals first: an agent is waiting on you.
  if(state.approvals.length){
    out.append(node('h3','Waiting for you'));
    // Each pair of buttons is heard with its agent's name, so two waiting writes are never alike.
    const asks=nameAll(state.approvals,{label:a=>names[a.agentId]??'an agent'});
    for(const a of state.approvals){
      const card=box(node('strong',(names[a.agentId]??'An agent')+' wants to '+a.tool.replace('_',' ')),node('pre',a.summary));
      const yes=button('Approve this write',()=>act(async()=>{await call('harnessDecide',a.id,'approved');say('Write approved. The agent goes on.');}),true),
        no=button('Deny',()=>act(async()=>{await call('harnessDecide',a.id,'denied');say('Write denied. The agent is told.');}));
      yes.setAttribute('aria-label','Approve this write: '+asks.get(a.id));no.setAttribute('aria-label','Deny: '+asks.get(a.id));
      card.append(row(yes,no));
      out.append(card);
    }
  }

  // Agents and their looks.
  out.append(node('h3','Agents'));
  if(!state.agents.length){
    out.append(text('No agents yet. Start a crew of three (June the Archivist, Kit the Engineer, Moss the Sentinel who reviews) on one provider, or add agents one by one below.'),
      providerRow(cmd.starter,'Starter crew'),
      row(button('Create starter crew',()=>act(async()=>{
        const made=await call('harnessStarter',providerConfig(cmd.starter));
        say(made.length+' agent'+(made.length===1?'':'s')+' joined the colony.');
      }),true)));
  }
  const list=node('ul',null,{class:'crew-list agents'});
  for(const a of state.agents){
    const li=node('li',null,{'data-agent':a.id,'data-state':a.state});
    li.append(avatar(list.ownerDocument,null,avatarSprite(a.avatar)),node('span',a.name+' · '+a.profession+' · '+a.state+' · '+a.providerLabel+(a.leadId?' · reports to '+names[a.leadId]:'')),
      heardAs(button(cmd.agent===a.id?'Selected':'Select',()=>act(async()=>{openCommand(a.id);})),(cmd.agent===a.id?'Selected ':'Select ')+a.name));
    list.append(li);
  }
  if(state.agents.length)out.append(list);

  const chosen=state.agents.find((a)=>a.id===cmd.agent);
  if(chosen){
    cmd.look??={...chosen.avatar};
    const preview=avatar(list.ownerDocument,null,avatarSprite(cmd.look));
    preview.classList.add('avatar-preview');
    const parts=Object.entries(state.parts).map(([part,options])=>pick(chosen.name+' '+part,options.map((o)=>[o,o]),cmd.look[part],(v)=>act(async()=>{cmd.look[part]=v;})));
    const depts=[['','No department'],...state.departments.map((d)=>[d.id,d.name])];
    const dept=pick(chosen.name+' department',depts,chosen.departmentId??'',(v)=>act(async()=>{
      await call('harnessAssign',chosen.id,v||null);
      say(v?chosen.name+' joined '+state.departments.find((d)=>d.id===v).name+'.':chosen.name+' left their department.');
    }));
    out.append(box(node('strong','Customize '+chosen.name),row(preview,...parts),row(text('Department'),dept),
      row(button('Save look',()=>act(async()=>{await call('harnessAgentUpdate',chosen.id,{avatar:cmd.look});cmd.look=null;say(chosen.name+'’s look saved.');}),true),
        button('Reset',()=>act(async()=>{cmd.look=null;})))));
  }

  const add=node('details',null,{class:'add-agent'});
  add.append(node('summary','Add an agent'),
    row(input('New agent name',cmd.add.name,(v)=>{cmd.add.name=v;},{maxlength:'40'}),
      pick('New agent profession',Object.entries(state.professions).map(([k,v])=>[k,k+' · '+v]),cmd.add.profession,(v)=>{cmd.add.profession=v;})),
    providerRow(cmd.add,'New agent'),
    row(button('Add agent',()=>act(async()=>{
      const a=await call('harnessAgentCreate',{name:cmd.add.name,profession:cmd.add.profession,provider:providerConfig(cmd.add)});
      cmd.add={...cmd.add,name:''};openCommand(a.id);say(a.name+' joined the colony.');
    }))));
  if(!state.agents.length||cmd.add.name)add.open=true;
  out.append(add);

  // A traveler made in the Godot edition, taken in from its exported crew file. The person chooses
  // the file in the system's own dialog and it is read outside this window, which holds a ticket
  // and sends back only that ticket and an ID from the file.
  // The section stays as the person left it, open or closed, whether or not a file is held: a live
  // redraw would otherwise close it under them, or open it again after they closed it.
  const take=node('details',null,{class:'take-in'});
  take.addEventListener('toggle',()=>{cmd.takeOpen=take.open;});
  take.append(node('summary','Take in a traveler from the Godot edition'),
    text('Choose a crew file exported by the Godot edition. Only each traveler\'s ID and name are read. No permissions, memory or history come with them, and the file is not changed.',true));
  let held=null;
  if(cmd.intake){held=await call('harnessIdentityHeld',cmd.intake);if(!held)cmd.intake=null;}
  const putAway=()=>button('Put the crew file away',()=>act(async()=>{
    await call('harnessIdentityClose',cmd.intake);cmd.intake=null;cmd.take.id='';say('The crew file was put away. Nothing in it was changed.');
  }));
  if(!held){
    take.append(row(button('Choose a Godot crew file…',()=>act(async()=>{
      const r=await call('harnessIdentityOpen');
      if(!r){say('No crew file was chosen.');return;}
      cmd.intake=r.ticket;cmd.take.id='';
      const n=r.travelers.length,free=r.travelers.filter((t)=>!t.refusal).length;
      say(r.file+' holds '+(n===1?'1 traveler':n+' travelers')+'. '+(free===n?(n===1?'They can be taken in.':'All of them can be taken in.'):free+' of them can be taken in.'));
    }))));
  }else{
    const free=held.travelers.filter((t)=>!t.refusal);
    if(!free.some((t)=>t.id===cmd.take.id))cmd.take.id=free[0]?free[0].id:'';
    take.append(text('Holding '+held.file+', exported '+held.exportedAt+'.'));
    const ul=node('ul',null,{class:'tasks travelers','aria-label':'Travelers in the chosen crew file'});
    for(const t of held.travelers)ul.append(node('li',t.name+' · ID '+t.id+' · '+(t.refusal||'Can be taken in.')));
    take.append(ul);
    const chosen=free.find((t)=>t.id===cmd.take.id);
    if(chosen){
      take.append(row(pick('Traveler to take in',free.map((t)=>[t.id,t.name]),chosen.id,(v)=>act(async()=>{cmd.take.id=v;})),
          pick('Traveler profession',Object.entries(state.professions).map(([k,v])=>[k,k+' · '+v]),cmd.take.profession,(v)=>{cmd.take.profession=v;})),
        providerRow(cmd.take,'Traveler'),
        row(button('Take in '+chosen.name,()=>act(async()=>{
          const a=await call('harnessIdentityImport',cmd.intake,chosen.id,{profession:cmd.take.profession,provider:providerConfig(cmd.take)});
          cmd.take.id='';openCommand(a.id);
          say('Took in '+a.name+' from the Godot edition as '+a.profession+', using '+a.providerLabel+'. Same ID: '+a.id+'. Identity only: no permissions, memory or history came with them.');
        })),putAway()));
    }else take.append(text('No traveler in this file can be taken in here.'),row(putAway()));
  }
  if(cmd.takeOpen)take.open=true;
  out.append(take);

  // Departments group agents; the task board and usage can be read per department.
  out.append(node('h3','Departments'));
  const deptNames=Object.fromEntries(state.departments.map((d)=>[d.id,d.name]));
  if(state.departments.length){
    const ul=node('ul',null,{class:'tasks departments'});
    for(const d of state.departments){
      const members=state.agents.filter((a)=>a.departmentId===d.id).map((a)=>a.name);
      const li=node('li',null,{'data-department':d.id});
      li.append(node('span',d.name+' · '+(members.length?members.join(', '):'no agents yet')),
        heardAs(button('Remove',()=>act(async()=>{await call('harnessDepartmentRemove',d.id);say('Department '+d.name+' removed. Its agents stay in the colony.');})),'Remove '+d.name));
      ul.append(li);
    }
    out.append(ul);
  }else out.append(text('No departments yet. Name one, then pick it for an agent under Select.',true));
  out.append(row(input('New department name',cmd.department,(v)=>{cmd.department=v;},{maxlength:'40',placeholder:'New department name'}),
    button('Create department',()=>act(async()=>{const d=await call('harnessDepartmentCreate',{name:cmd.department});cmd.department='';say('Department '+d.name+' created.');}))));

  // Projects and tasks.
  out.append(node('h3','Give a task'));
  if(state.pairings?.length)out.append(text('Saved pairings, a suggestion for reviews: '+state.pairings.map((p)=>p.names.join(' and ')).join('; ')+'. Nothing is assigned for you. Change them in Crew Quarters.',true));
  if(!state.projects.length)out.append(text('A project is a folder inside this world where agents work. Name one to begin.'));
  out.append(row(input('New project name',cmd.project,(v)=>{cmd.project=v;},{maxlength:'60',placeholder:'New project name'}),
    button('Create project',()=>act(async()=>{const p=await call('harnessProjectCreate',{name:cmd.project});cmd.project='';cmd.draft.projectId=p.id;say('Project '+p.name+' created.');}))));
  if(state.projects.length&&state.agents.length){
    const d=cmd.draft;
    if(!state.projects.some((p)=>p.id===d.projectId))d.projectId=state.projects[0].id;
    if(!state.agents.some((a)=>a.id===d.agentId))d.agentId=state.agents[0].id;
    const goal=node('textarea',null,{'aria-label':'Task goal',maxlength:'4000',rows:'3',placeholder:'What should the agent do? It reports back when done.'});
    goal.value=d.goal;
    const queue=button('Queue task',()=>act(async()=>{
      const t=await call('harnessTaskCreate',{projectId:d.projectId,agentId:d.agentId,title:d.title,goal:d.goal,priority:d.priority});
      d.title='';d.goal='';d.priority='normal';cmd.task=t.id;say('Task queued for '+names[t.agentId]+(t.priority!=='normal'?' at '+t.priority+' priority':'')+'.');
    }),true,!d.title.trim()||!d.goal.trim());
    const ready=()=>{queue.disabled=!d.title.trim()||!d.goal.trim();};
    goal.addEventListener('input',()=>{d.goal=goal.value;ready();});
    out.append(row(pick('Task project',state.projects.map((p)=>[p.id,p.name]),d.projectId,(v)=>{d.projectId=v;}),
      pick('Task agent',state.agents.map((a)=>[a.id,a.name+' · '+a.profession]),d.agentId,(v)=>{d.agentId=v;}),
      input('Task title',d.title,(v)=>{d.title=v;ready();},{maxlength:'80',placeholder:'Short title'}),
      pick('Task priority',Object.entries(PRIORITY),d.priority,(v)=>{d.priority=v;})),goal,row(queue));
  }

  // The task board: every task of the world in columns, highest priority first. Agents take
  // queued tasks in that order; only a queued task can change priority.
  const b=cmd.board;
  if(b.projectId&&!state.projects.some((p)=>p.id===b.projectId))b.projectId='';
  if(b.departmentId&&!deptNames[b.departmentId])b.departmentId='';
  const use=state.tasks.length?await call('harnessUsage'):{projects:{}};
  if(state.projects.length)out.append(projectTerritories({node,button,text,row,projects:state.projects,usage:use.projects,names,selected:b.projectId,
    select:id=>act(async()=>{b.projectId=id;b.departmentId='';}),
    plant:id=>{focusPlant(id);open('automation');}}));
  if(state.tasks.length){
    out.append(node('h3','Task board'));
    out.append(row(pick('Board project',[['','All projects'],...state.projects.map((p)=>[p.id,p.name])],b.projectId,(v)=>act(async()=>{b.projectId=v;})),
      pick('Board department',[['','All departments'],...state.departments.map((d)=>[d.id,d.name])],b.departmentId,(v)=>act(async()=>{b.departmentId=v;}))));
    const columns=await call('harnessBoard',{projectId:b.projectId||null,departmentId:b.departmentId||null});
    const board=node('div',null,{class:'task-board'});
    // Tasks may share a title, so each is heard by one of its own, whatever the board is filtered to.
    const taskNames=nameAll([...new Map([...state.tasks,...Object.values(columns).flat()].map((t)=>[t.id,t])).values()]);
    for(const [key,label] of Object.entries(COLUMNS)){
      const list=columns[key]??[], col=node('section',null,{'data-column':key});
      col.append(node('h4',label+' ('+list.length+')'));
      const tasks=node('ul',null,{class:'tasks'});
      for(const t of list.slice(0,12)){
        const u=t.usage, li=node('li',null,{'data-task':t.id,'data-status':t.status,'data-priority':t.priority});
        li.append(node('span',t.title+' · '+(names[t.agentId]??'agent')+' · '+t.status+' · '+u.steps+' step'+(u.steps===1?'':'s')+' · '+u.tokensIn+' in / '+u.tokensOut+' out'+(u.estimated?' (estimated)':'')));
        if(t.status==='queued')li.append(pick('Priority for '+taskNames.get(t.id),Object.entries(PRIORITY),t.priority,(v)=>act(async()=>{await call('harnessPriority',t.id,v);say(t.title+' set to '+v+' priority.');})));
        else li.append(node('span',PRIORITY[t.priority]??t.priority,{class:'priority'}));
        li.append(heardAs(button(cmd.task===t.id?'Open':'View',()=>act(async()=>{cmd.task=t.id;})),(cmd.task===t.id?'Open ':'View ')+taskNames.get(t.id)));
        if(OPEN.includes(t.status))li.append(heardAs(button('Cancel',()=>act(async()=>{await call('harnessCancel',t.id);say('Task cancelled.');})),'Cancel '+taskNames.get(t.id)));
        tasks.append(li);
      }
      if(list.length>12)tasks.append(node('li','and '+(list.length-12)+' more'));
      col.append(tasks);
      board.append(col);
    }
    out.append(board);

    // Resource use as the harness recorded it, per agent and per department.
    const table=node('table',null,{class:'usage'}), head=node('tr');
    for(const h of ['Who','Tasks','Done','Stopped','Open','Tokens in','Tokens out','Model time'])head.append(node('th',h));
    table.append(head);
    const line=(who,e,kind)=>{
      const tr=node('tr',null,{'data-usage':kind});
      for(const v of [who,e.tasks,e.done,e.failed,e.open,e.tokensIn+(e.estimated?'*':''),e.tokensOut+(e.estimated?'*':''),e.modelSeconds+' s'])tr.append(node('td',String(v)));
      table.append(tr);
    };
    for(const a of [...state.agents,...former])if(use.agents[a.id])line(names[a.id],use.agents[a.id],'agent');
    for(const [id,e] of Object.entries(use.departments))line(id==='none'?'No department':'Department '+(deptNames[id]??'removed'),e,'department');
    out.append(node('h3','Usage (current department membership)'),table,text('Numbers are what model providers reported for each task. * means the harness estimated tokens where a provider gave none. Scripted steps use no model.',true));
    const ledger=use.historicalLedger;
    if(ledger && !ledger.available)out.append(node('h3','Treasury · historical usage'),text(ledger.reason,true));
    else if(ledger){
      const treasury=node('table',null,{class:'usage treasury','aria-label':'Historical department usage'}), header=node('tr');
      for(const h of ['Department at dispatch','Reported in/out','Estimated in/out','Model steps','Scripted steps (not AI)','Model time'])header.append(node('th',h,{scope:'col'}));
      treasury.append(header);
      const recorded=(label,e)=>{
        const row=node('tr');
        for(const v of [label,`${e.reportedTokensIn} / ${e.reportedTokensOut}`,`${e.estimatedTokensIn} / ${e.estimatedTokensOut}`,e.reportedSteps+e.estimatedSteps,e.scriptedSteps,`${(e.modelMs/1000).toFixed(1)} s`])row.append(node('td',String(v)));
        treasury.append(row);
      };
      for(const e of ledger.rows)recorded(e.attribution==='legacy'?'Unknown historical department':e.attribution==='unassigned'?'No department at dispatch':`${e.departmentName} (${e.departmentId.slice(0,8)})`,e);
      recorded('Total (all entries)',ledger.totals);
      out.append(node('h3','Treasury · historical usage'),treasury,text('Recorded steps only; failed or unreturned provider calls may not be counted. Old steps without a department snapshot stay unknown. Cost is not known; task token limits are not guaranteed spending limits.',true));
      if(ledger.omittedDepartments)out.append(text(`${ledger.omittedDepartments} older groups not listed; included in totals.`,true));
      if(ledger.unreadableSteps)out.append(text(`${ledger.unreadableSteps} unreadable recorded steps excluded; report incomplete.`,true));
    }
  }
  if(cmd.task&&titles[cmd.task]){
    const v=await call('harnessTask',cmd.task);
    const t=v.task, log=node('ul',null,{class:'chat-log'});
    for(const m of v.messages){
      const li=node('li',null,{'data-who':m.role});
      li.append(node('strong',m.role==='user'?'Goal':m.role==='assistant'?names[t.agentId]??'Agent':'Tool result'),node('span',m.content+(m.tools?' [asks: '+m.tools.join(', ')+']':'')));
      log.append(li);
    }
    const calls=v.calls.map((c)=>c.seq+'. '+c.tool+' ('+c.risk+') · '+c.state).join('\n');
    // What this task was really given from memory, at its start and by its own recall.
    const given=(v.sources??[]).map((s)=>(s.via==='context'?'At its start: ':s.via==='summary'?'To summarize: ':'By recall: ')+(s.state==='gone'?'a memory deleted since':'“'+s.title+'”, version '+s.version)
      +(s.documentId?' of '+(s.document?s.kind+' “'+s.document+'”':'a document removed since')+', revision '+s.revision:'')+(s.state==='changed'?' (reworded since)':''));
    out.append(box(node('strong',t.title+' · '+t.status),
      t.result?text('Report: '+t.result):t.error?text('Stopped: '+t.error):text('Budget: '+t.budget.maxSteps+' steps, '+t.budget.maxTokens+' tokens.',true),
      log,calls?node('pre',calls):text('No tool calls yet.',true),
      given.length?node('pre','Given from memory ('+given.length+')\n'+given.join('\n')):text('Given nothing from memory.',true)));
  }

  const events=await call('harnessEvents',{latest:12});
  if(events.length){
    out.append(node('h3','Recent activity'));
    const ol=node('ol',null,{class:'activity'});
    for(const e of events)ol.append(node('li',new Date(e.at).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit',second:'2-digit'})+' · '+eventText(e,names,titles)));
    out.append(ol);
  }
  return out;
}
