// Model Lab: each agent's own model, the models the owner lets it fall back to, in order, and
// whether each can be reached. Everything shown is read from the harness. A fallback is used only
// when the model before it cannot be reached, and the record says which model really answered.
import { nameAll } from './names.mjs';
const KIND={ollama:'Ollama on this computer','openai-compatible':'An OpenAI-compatible endpoint','claude-code':'Claude Code'};

export async function modelsPanel(ctx){
  const {call,act,say,open,node,button,row,text,box}=ctx;
  const lab=await call('harnessModels');
  const out=node('section',null,{class:'models'});
  const field=(name,el)=>{const label=node('label');label.append(node('span',name),el);return label;};
  const select=(caption,items,value)=>{
    const s=node('select',null,{'aria-label':caption});
    for(const [v,label] of items)s.append(node('option',label,{value:v,...(v===(value??items[0]?.[0])?{selected:''}:{})}));
    return s;
  };
  const chosen=s=>[...s.querySelectorAll('option')].find(o=>o.selected)?.getAttribute('value')??s.value??'';
  const line=(caption,attrs={})=>node('input',null,{type:'text',maxlength:'200','aria-label':caption,...attrs});
  const tick=caption=>node('input',null,{type:'checkbox','aria-label':caption});
  const when=at=>new Date(at).toISOString().slice(0,16).replace('T',' ')+' UTC';
  const state=p=>p.problem?'This build refuses the setting: '+p.problem:!p.health?'Not checked yet.':(p.health.ok===true?'Reachable':p.health.ok===false?'Not reachable':'Not asked')+' · '+p.health.message+' · checked '+when(p.health.at)+(p.health.ok!==null?' · '+p.health.ms+' ms':'');
  const named=nameAll(lab.routes,{id:r=>r.agentId,label:r=>r.name,made:()=>0});

  out.append(text('An agent uses the one model you chose for it. You may add up to three more for it to fall back to, in order, when the one before cannot be reached. Nothing is routed to a model you did not put on its list.'),
    text('A check asks a provider which models it has: no prompt and no task text is sent. Keys are read only from environment variables. A subscription to a chat app is not assumed to give this app access to its models.',true));

  out.append(node('h3','Routes ('+lab.routes.length+')'));
  if(!lab.routes.length)out.append(text('No agents yet.',true));
  for(const r of lab.routes){
    const name=named.get(r.agentId), parts=[node('strong',r.name)];
    const list=node('ol',null,{class:'models-route'});
    [r.primary,...r.fallbacks].forEach((p,i)=>{
      const li=node('li',null,{'data-where':p.where});
      li.append(node('span',(i===0?'Uses ':'Then ')+p.label+' · '+p.place+(p.scripted&&!/scripted/i.test(p.label)?' · scripted (not AI)':'')),text(p.scripted?'A script. No model is used.':state(p),true));
      list.append(li);
    });
    parts.push(list);
    if(r.primary.scripted){parts.push(text('A script is not a model, so there is nothing to fall back from.',true));out.append(box(...parts));continue;}
    const acts=[button('Check '+name+'’s models now',()=>act(async()=>{const got=await call('harnessModelsCheck',r.agentId), rows=got?[got.primary,...got.fallbacks]:[], n=rows.filter(p=>p.health&&p.health.ok!==null).length;
      say('Asked '+n+' of '+rows.length+(rows.length===1?' provider':' providers')+' on '+r.name+'’s route'+(n<rows.length?'; the others cannot be asked without running them':'')+'. No prompt was sent.');}))];
    if(r.fallbacks.length)acts.push(button('Remove '+name+'’s last fallback',()=>act(async()=>{
      const kept=(await call('harnessModels')).routes.find(x=>x.agentId===r.agentId);
      await call('harnessModelsFallbacks',r.agentId,{list:kept.fallbacks.slice(0,-1).map(p=>p.config),allowOffDevice:true},kept.revision);say('Fallback removed.');
    })));
    parts.push(row(...acts));
    if(r.fallbacks.length<r.max){
      const kind=select(name+': fallback kind',Object.entries(KIND)), model=line(name+': fallback model',{placeholder:'qwen3:8b'}), endpoint=line(name+': fallback endpoint',{placeholder:'leave empty for Ollama on this computer'});
      const off=tick(name+': allow this fallback to send task text off this computer');
      const adder=node('details',null,{class:'models-add'});
      adder.append(node('summary','Add a fallback for '+name),box(field('Kind',kind),field('Model',model),field('Endpoint on this computer (OpenAI-compatible only)',endpoint),
        text('An endpoint on another machine, or one that needs a key, is added with the command line: models fallback … --endpoint URL --key-env NAME --remote --allow-off-device. The window never takes the name of a key variable.',true),
        field('I allow this fallback to send the task’s text off this computer',off),
        row(button('Add fallback for '+name,()=>act(async()=>{
          const k=chosen(kind), c={kind:k,model:model.value.trim(),...(k==='openai-compatible'?{endpoint:endpoint.value.trim()}:{})};
          const next=await call('harnessModelsFallbacks',r.agentId,{list:[...r.fallbacks.map(p=>p.config),c],allowOffDevice:off.checked===true},r.revision);
          say(next.name+' now falls back to '+next.fallbacks.length+(next.fallbacks.length===1?' model.':' models.'));
        }),true))));
      parts.push(adder);
    }
    out.append(box(...parts));
  }

  out.append(node('h3','Calls that moved to another model ('+lab.moved.length+')'),text('Each line is one model call whose first model could not be reached, so the next on the route answered. Newest first.',true));
  if(!lab.moved.length)out.append(text('None so far.',true));
  else{
    const list=node('ol',null,{class:'models-moved'});
    for(const m of lab.moved)list.append(node('li',when(m.at)+' · '+(m.agentName??'an agent')+' · “'+(m.taskTitle??'a task')+'” · from '+m.from+' to '+m.to+' · '+m.reason));
    out.append(list);
  }
  out.append(row(button('Open the Server Room',()=>open('server')),button('Open the Treasury',()=>open('treasury'))));
  return out;
}
