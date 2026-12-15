// Command Mode: the Dream Colony's AI agents. Everything here is read from the harness (agents,
// tasks, tool calls, approvals, events); nothing is drawn as progress that the harness did not
// record. State lives at module scope because every action re-renders the panel.
import { avatar } from './staff-panel.mjs';
import { avatarSprite } from './sprites.mjs';

const KINDS={ollama:'Local Ollama (this PC)','openai-compatible':'Local OpenAI-compatible server','claude-code':'Claude Code (your sign-in)',scripted:'Scripted demo (not AI)'};
const MODEL_HINT={ollama:'Ollama model, e.g. qwen3:8b','openai-compatible':'Model name the server expects','claude-code':'Claude Code default (optional)'};
const OPEN=['queued','running','approval','waiting'];
const blank=()=>({kind:'ollama',model:'',endpoint:'http://127.0.0.1:8080/v1'});
const cmd={agent:null,task:null,models:[],starter:blank(),add:{name:'',profession:'Engineer',...blank()},look:null,project:'',
  draft:{projectId:'',agentId:'',title:'',goal:''}};

export function openCommand(agentId){ if(typeof agentId==='string'){cmd.agent=agentId;cmd.look=null;cmd.draft.agentId=agentId;} }
export function focusProject(projectId){ if(typeof projectId==='string')cmd.draft.projectId=projectId; }

function providerConfig(p){
  if(p.kind==='scripted')return {kind:'scripted'};
  if(p.kind==='openai-compatible')return {kind:p.kind,model:p.model.trim(),endpoint:p.endpoint.trim()};
  return {kind:p.kind,model:p.model.trim()};
}
function eventText(e,names,titles){
  const who=names[e.agentId]??'An agent', d=e.data??{}, task=titles[e.taskId]?'“'+titles[e.taskId]+'”':'a task';
  switch(e.type){
    case 'agent.created':return d.name+' joined the colony ('+d.profession+', '+d.provider+')';
    case 'agent.updated':return who+' was updated';
    case 'agent.state':return who+' · '+d.state+(d.reason?' · '+d.reason:'');
    case 'project.created':return 'Project '+d.name+' created';
    case 'task.created':return 'Task “'+d.title+'” queued for '+who+(d.scripted?' (scripted, not AI)':'');
    case 'task.state':return task+' · '+d.status+(d.reason?' · '+d.reason:'');
    case 'task.budget':return task+' hit its '+d.limit+' limit ('+d.used+' of '+d.max+')';
    case 'step.model':return d.provider==='scripted'?who+' · scripted step (not AI)':
      who+' · model step '+d.seq+' · '+d.model+' · '+d.tokensIn+' in / '+d.tokensOut+' out'+(d.estimated?' (estimated)':'')+' · '+d.ms+' ms';
    case 'step.tool':return who+' · '+d.tool+' · '+d.outcome;
    case 'approval.requested':return who+' asks to '+d.tool.replace('_',' ');
    case 'approval.decided':return 'Request '+d.decision;
    case 'provider.error':return who+' · provider error: '+d.message;
    case 'harness.recovered':return d.tasks+' task(s) recovered after a restart';
    case 'harness.stop':return d.stopped?'Agents stopped':'Agents resumed';
    default:return e.type;
  }
}

export async function commandPanel({call,act,say,paused=false,node,button,row,text,box}){
  const out=node('div',null,{class:'command-mode'});
  out.append(text('Command Mode drives the colony’s AI agents. Each agent answers through the model you set for it: local Ollama or a local OpenAI-compatible server on this PC, or your own Claude Code sign-in, which sends the task and file contents the agent reads to Anthropic. Agents can only list, read and search files in their project folder inside this world, hand work to each other, and propose writes. Every write waits for your approval here. Scripted agents use no model and are labelled.',true));
  const state=await call('harnessState');
  const names=Object.fromEntries(state.agents.map((a)=>[a.id,a.name]));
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
  const providerRow=(p,label)=>{
    const items=[pick(label+' provider',Object.entries(KINDS),p.kind,(v)=>act(async()=>{p.kind=v;}))];
    if(p.kind!=='scripted')items.push(input(label+' model',p.model,(v)=>{p.model=v;},{placeholder:MODEL_HINT[p.kind],list:p.kind==='ollama'?'command-models':null}));
    if(p.kind==='openai-compatible')items.push(input(label+' endpoint',p.endpoint,(v)=>{p.endpoint=v;},{placeholder:'http://127.0.0.1:8080/v1'}));
    if(p.kind==='ollama')items.push(button('Find local models',()=>act(async()=>{
      cmd.models=(await call('models',true)).map((m)=>m.name);
      say(cmd.models.length?'Local Ollama models listed.':'No local Ollama model is installed.');
    })));
    return row(...items);
  };
  const models=node('datalist',null,{id:'command-models'});
  for(const m of cmd.models)models.append(node('option',null,{value:m}));
  out.append(models);

  if(paused)out.append(box(text('Dispatch is stopped, so agents are stopped too. Queued tasks wait until you resume dispatch.')));
  if(!state.runner.active)out.append(box(text('Another LIMINAL harness process is running this world’s agents. This window shows what it records.')));

  // Approvals first: an agent is waiting on you.
  if(state.approvals.length){
    out.append(node('h3','Waiting for you'));
    for(const a of state.approvals){
      const card=box(node('strong',(names[a.agentId]??'An agent')+' wants to '+a.tool.replace('_',' ')),node('pre',a.summary));
      card.append(row(button('Approve this write',()=>act(async()=>{await call('harnessDecide',a.id,'approved');say('Write approved. The agent goes on.');}),true),
        button('Deny',()=>act(async()=>{await call('harnessDecide',a.id,'denied');say('Write denied. The agent is told.');}))));
      out.append(card);
    }
  }

  // Agents and their looks.
  out.append(node('h3','Agents'));
  if(!state.agents.length){
    out.append(text('No agents yet. Start a crew of three (Vesper the Architect, Rivet the Engineer, Lumen the Oracle) on one provider, or add agents one by one below.'),
      providerRow(cmd.starter,'Starter crew'),
      row(button('Create starter crew',()=>act(async()=>{
        const made=await call('harnessStarter',providerConfig(cmd.starter));
        say(made.length+' agent'+(made.length===1?'':'s')+' joined the colony.');
      }),true)));
  }
  const list=node('ul',null,{class:'crew-list agents'});
  for(const a of state.agents){
    const li=node('li',null,{'data-agent':a.id,'data-state':a.state});
    li.append(avatar(list.ownerDocument,null,avatarSprite(a.avatar)),node('span',a.name+' · '+a.profession+' · '+a.state+' · '+a.providerLabel),
      button(cmd.agent===a.id?'Selected':'Select',()=>act(async()=>{openCommand(a.id);})));
    list.append(li);
  }
  if(state.agents.length)out.append(list);

  const chosen=state.agents.find((a)=>a.id===cmd.agent);
  if(chosen){
    cmd.look??={...chosen.avatar};
    const preview=avatar(list.ownerDocument,null,avatarSprite(cmd.look));
    preview.classList.add('avatar-preview');
    const parts=Object.entries(state.parts).map(([part,options])=>pick(chosen.name+' '+part,options.map((o)=>[o,o]),cmd.look[part],(v)=>act(async()=>{cmd.look[part]=v;})));
    out.append(box(node('strong','Customize '+chosen.name),row(preview,...parts),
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

  // Projects and tasks.
  out.append(node('h3','Give a task'));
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
      const t=await call('harnessTaskCreate',{projectId:d.projectId,agentId:d.agentId,title:d.title,goal:d.goal});
      d.title='';d.goal='';cmd.task=t.id;say('Task queued for '+names[t.agentId]+'.');
    }),true,!d.title.trim()||!d.goal.trim());
    const ready=()=>{queue.disabled=!d.title.trim()||!d.goal.trim();};
    goal.addEventListener('input',()=>{d.goal=goal.value;ready();});
    out.append(row(pick('Task project',state.projects.map((p)=>[p.id,p.name]),d.projectId,(v)=>{d.projectId=v;}),
      pick('Task agent',state.agents.map((a)=>[a.id,a.name+' · '+a.profession]),d.agentId,(v)=>{d.agentId=v;}),
      input('Task title',d.title,(v)=>{d.title=v;ready();},{maxlength:'80',placeholder:'Short title'})),goal,row(queue));
  }

  if(state.tasks.length){
    out.append(node('h3','Tasks'));
    const tasks=node('ul',null,{class:'tasks'});
    for(const t of state.tasks.slice(0,12)){
      const u=t.usage, li=node('li',null,{'data-task':t.id,'data-status':t.status});
      li.append(node('span',t.title+' · '+(names[t.agentId]??'agent')+' · '+t.status+' · '+u.steps+' step'+(u.steps===1?'':'s')+' · '+u.tokensIn+' in / '+u.tokensOut+' out'+(u.estimated?' (estimated)':'')),
        button(cmd.task===t.id?'Open':'View',()=>act(async()=>{cmd.task=t.id;})));
      if(OPEN.includes(t.status))li.append(button('Cancel',()=>act(async()=>{await call('harnessCancel',t.id);say('Task cancelled.');})));
      tasks.append(li);
    }
    out.append(tasks);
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
    out.append(box(node('strong',t.title+' · '+t.status),
      t.result?text('Report: '+t.result):t.error?text('Stopped: '+t.error):text('Budget: '+t.budget.maxSteps+' steps, '+t.budget.maxTokens+' tokens.',true),
      log,calls?node('pre',calls):text('No tool calls yet.',true)));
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
