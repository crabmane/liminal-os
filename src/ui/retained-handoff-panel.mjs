// Explicit owner-mediated quoted task result; no automatic agent dispatch.
const uuid=v=>typeof v==='string'&&v.length===36&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
export function retainedHandoffPanel({node,button,row,text,call,current,task,agents,worldId,onQueued}){
 const section=node('fieldset',null,{'aria-label':'Retained agent handoff'}),select=node('select',null,{'aria-label':'Handoff recipient'});
 select.append(node('option','Choose recipient',{value:''}));
 for(const a of agents.filter(a=>a.id!==task.agentId&&['ollama','scripted'].includes(a.provider?.kind)).slice(0,100))select.append(node('option',a.name+' · '+(a.provider?.kind==='scripted'?'Scripted (not AI)':'Local Ollama'),{value:a.id}));
 const status=node('p','No handoff reviewed.',{role:'status','aria-live':'polite'}),report=node('div');let held=null,generation=0,busy=false,closed=false;
 const live=()=>!closed&&section.isConnected&&current()&&!section.inert;
 const cancel=t=>{if(uuid(t))try{void Promise.resolve(call('harnessRetainedHandoffCancel',t)).catch(()=>{});}catch{}};
 function sync(){preview.disabled=closed||busy||!uuid(select.value);apply.disabled=closed||busy||!held;select.disabled=closed||busy;}
 function invalidate(close=false){generation++;if(held)cancel(held.ticket);held=null;busy=false;closed=closed||close;report.replaceChildren();status.textContent='No handoff reviewed.';sync();}
 const preview=button('Preview retained handoff',async()=>{
  if(!live()||busy||!uuid(select.value))return;
  invalidate();const chosen=select.value,turn=generation;busy=true;sync();let r;
  const valid=()=>live()&&turn===generation&&select.value===chosen;
  try{
   r=await call('harnessRetainedHandoffPreview',{projectId:task.projectId,sourceTaskId:task.id,recipientId:chosen});
   if(!valid()){cancel(r?.ticket);return;}
   if(!uuid(r?.ticket)||r.worldId!==worldId||r.meta?.sourceTaskId!==task.id||r.meta.sourceAgentId!==task.agentId||r.meta.projectId!==task.projectId||r.meta.recipientId!==chosen||r.quote!==task.result||typeof r.recipientName!=='string'||r.recipientName!==agents.find(a=>a.id===chosen)?.name||!['ollama','scripted'].includes(r.recipientProvider)||r.recipientProvider!==agents.find(a=>a.id===chosen)?.provider?.kind||r.quote.length>2048){cancel(r.ticket);throw Error();}
   held=r;report.append(text('Source: '+r.sourceName+' · '+r.meta.sourceTaskId+' · '+(r.sourceScripted?'Scripted (not AI)':r.sourceProvider)),text('Recipient: '+r.recipientName+' · '+(r.recipientModel??'Scripted (not AI)')),node('pre',r.quote),text('The exact quote is retained in the new task, without tools or other memory. Local Ollama may relay or log data. Native confirmation is required.',true));
   status.textContent='Review only. Nothing queued.';
  }catch{if(valid())status.textContent='Handoff unavailable. Choose an eligible retained answer and recipient.';}
  finally{if(valid()){busy=false;sync();}}
 });
 const apply=button('Request native approval to queue handoff',async()=>{
  if(!live()||busy||!held||held.meta.recipientId!==select.value)return;
  const p=held,turn=generation;busy=true;sync();
  try{
   const t=await call('harnessRetainedHandoffApply',p.ticket);
   if(!live()||turn!==generation)return;
   if(t===null)status.textContent='Cancelled. Nothing queued.';
   else if(t?.agentId===p.meta.recipientId&&t.projectId===task.projectId&&uuid(t.id)){status.textContent='Handoff task queued. Check its actual task state.';onQueued(t);}
   else throw Error();
  }catch{if(live()&&turn===generation)status.textContent='Handoff unavailable or changed. Check task history.';}
  finally{cancel(p.ticket);if(turn===generation){held=null;busy=false;report.replaceChildren();sync();}}
 });
 select.addEventListener('change',()=>{if(live())invalidate();});
 section.addEventListener('liminal-retained-handoff-close',()=>invalidate(true));
 section.append(node('legend','Retained agent handoff'),text('Forward this actual completed answer to one distinct active agent in the same project. Only recent, independently retained single-turn answers and fixed local routes qualify.',true),select,row(preview,apply),status,report);
 sync();return section;
}
