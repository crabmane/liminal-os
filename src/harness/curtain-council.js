'use strict';
// Owner-selected draft graph only. Execution remains with existing Automation,
// including task budgets, provider configuration, tool approvals and Stop All.
const {createHash}=require('node:crypto');
const {redact}=require('./tools');
const {BUDGET}=require('./task-budget');
const {roster:projectRoster,projectFor}=require('./project-export');
const MAX_AGENTS=100,MIN=2,MAX=4,AGENDA=1200,TITLE=40,TIMEOUT=5;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const id=x=>typeof x==='string'&&UUID.test(x);
const plain=(x,keys)=>!!x&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x))&&Reflect.ownKeys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k)&&Object.hasOwn(Object.getOwnPropertyDescriptor(x,k),'value'));
const safe=(x,n)=>typeof x==='string'&&x.length<=n&&x.trim().length>0&&redact(x)===x&&!/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(x);
const allowedKinds=['scripted','ollama','openai-compatible','magnitude','claude-code','worker'];
function roster(h){
  const project=projectRoster(h);
  const rows=h.all('SELECT id FROM agents WHERE fired_at IS NULL ORDER BY created_at,id LIMIT ?',MAX_AGENTS+1),agents=[];
  for(const row of rows.slice(0,MAX_AGENTS)){
    if(!id(row.id))continue;
    try{
      const a=h.activeAgent(row.id);
      if(!safe(a.name,40)||!allowedKinds.includes(a.provider?.kind)||typeof a.scripted!=='boolean')continue;
      agents.push({id:a.id,name:a.name,kind:a.provider.kind,scripted:a.scripted});
    }catch{}
  }
  return {projects:project.projects,agents,omitted:project.omitted||rows.length>MAX_AGENTS};
}
function checkedInput(input){
  if(!plain(input,['projectId','agentIds','title','agenda'])||!id(input.projectId)||!Array.isArray(input.agentIds)||input.agentIds.length<MIN||input.agentIds.length>MAX||
    !input.agentIds.every(id)||new Set(input.agentIds).size!==input.agentIds.length||!safe(input.title,TITLE)||!safe(input.agenda,AGENDA)||
    /\{\{|\}\}/.test(input.agenda))throw Error('Choose one project, 2–4 distinct active agents, a short title and a plain one-line agenda without secrets or workflow placeholders.');
  return {projectId:input.projectId,agentIds:[...input.agentIds],title:input.title.trim(),agenda:input.agenda.trim()};
}
function gatePrompt(project,agents,agenda){
  const digest=createHash('sha256').update(agenda).digest('hex');
  const scope='Draft project: '+project.name+'. Crew: '+agents.map(a=>a.name+' ('+a.kind+(a.scripted?' / not AI':'')+')').join('; ')+'. ';
  const warning='Inspect full station goals and current project, agents, providers and tools; they may have changed. Approve only authorized work. Provider calls may send context and incur costs.';
  const full=scope+'Draft agenda: '+agenda+'. '+warning;
  if(full.length<=500)return full;
  const hashed=scope+'Draft agenda SHA256: '+digest+'. '+warning;
  if(hashed.length<=500)return hashed;
  // Never cut a label or agenda into a misleading partial value when the
  // ordinary approval step's immutable 500-character limit is reached.
  const scopeDigest=createHash('sha256').update(JSON.stringify([project.id,project.name,agents.map(a=>[a.id,a.name,a.kind,a.scripted])])).digest('hex');
  return 'Draft scope labels exceed gate limit; inspect the selected stations. Scope SHA256: '+scopeDigest+'. Draft agenda SHA256: '+digest+'. '+warning;
}
function preview(h,input){
  input=checkedInput(input);
  const view=roster(h),project=view.projects.find(p=>p.id===input.projectId);
  const agents=input.agentIds.map(x=>view.agents.find(a=>a.id===x));
  if(!project||agents.some(a=>!a))throw Error('Selected project or agent is no longer available. Review a fresh roster.');
  const p=projectFor(h,input.projectId);
  const current=input.agentIds.map(a=>h.activeAgent(a));
  const binding=createHash('sha256').update(JSON.stringify([p.id,p.name,p.folder,p.createdAt,current.map(a=>[a.id,a.name,a.profession,a.provider,a.employmentVersion,a.departmentId])])).digest('hex');
  const stationIds=agents.map((_,i)=>'view-'+(i+1));
  const steps=[
    {id:'owner-start',kind:'approval',title:'Owner approves council work',prompt:gatePrompt(project,agents,input.agenda),onFailure:'stop'},
    ...agents.map((a,i)=>({id:stationIds[i],kind:'agent',title:'Independent view '+(i+1),after:['owner-start'],agentId:a.id,
      goal:'Give an independent planning perspective on the owner agenda. Separate recorded facts, unknowns and suggested next steps. Do not write files, contact external services, delegate, or perform proposed actions. Report only a concise advisory answer; no private reasoning is requested. These are instructions, not an enforced tool restriction. Owner agenda: '+input.agenda,
      retries:0,timeoutMinutes:TIMEOUT,onFailure:'stop',priority:'normal'})),
    {id:'owner-review',kind:'approval',title:'Owner reviews council views',after:stationIds,prompt:'Read the individual task reports and evidence in this run. Decide whether you accept this review as complete. No action, publication, archive write or further model call follows this decision.',onFailure:'stop'}
  ];
  const definition={name:'Dream Council · '+input.title,projectId:p.id,description:'Owner-reviewed independent perspectives with a final human review. No schedule or trigger; manual start only. Existing task and tool permissions apply.',steps,enabled:false,schedule:null,trigger:null};
  // Existing validator is the source of truth for graph, active roster and budgets.
  h.automation.normalize(definition);
  return {input,binding,definition,view:{project,agents,agenda:input.agenda,name:definition.name,
    steps:steps.map(s=>({title:s.title,kind:s.kind,...(s.kind==='agent'?{agentId:s.agentId}: {})})),
    budget:{maxSteps:BUDGET.maxSteps[0],maxTokens:BUDGET.maxTokens[0],maxMs:TIMEOUT*60000,callTimeoutMs:BUDGET.callTimeoutMs[0],retries:0}}};
}
function save(h,held){
  const fresh=preview(h,held.input);
  if(fresh.binding!==held.binding||JSON.stringify(fresh.definition)!==JSON.stringify(held.definition))throw Error('The selected project or crew changed. Preview again.');
  const result=h.automation.create(fresh.definition);
  return {id:result.id,name:result.name,version:result.version};
}
module.exports={roster,preview,save};
