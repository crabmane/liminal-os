// Crew chat: talk with one crew member. Every reply comes from a real model the user approves for
// that one message, through the route they pick. The character can only talk. State lives at
// module scope because an action re-renders the panel.
const ROUTES={ollama:'Local Ollama',assigned:'Saved local setup','claude-code':'Claude Code'};
const chat={staff:null,route:'ollama',models:[],model:'',claudeModel:'',draft:''};

export function forgetChatSelection(){chat.staff=null;chat.draft='';}
export function chatWith(staffId){ if(typeof staffId==='string'&&staffId!==chat.staff){chat.staff=staffId;chat.draft='';return true;}return false; }

export async function chatPanel({call,act,say,projectId,crew=[],paused=false,node,button,row,text,box}){
  const out=node('div',null,{class:'crew-chat'});
  out.append(text('Talk with a crew member. Each reply comes from a real model that you approve for that one message. Local Ollama is contacted at 127.0.0.1; the independent daemon may log or relay requests. Claude Code runs your own Claude Code, which sends this conversation and the crew member’s name, role, faction and simulated mood to Anthropic under your sign-in. The crew member can only talk: no tools, files or sessions are reachable, nothing is replied for them if the model fails, and Stop All cancels a reply.',true));
  crew=crew.filter(m=>!m.agent);
  if(!projectId){out.append(text('Claim a storefront and hire crew in Staff Tower to meet them.'));return out;}
  if(!crew.length){out.append(text('No crew yet. Hire staff in Staff Tower.'));return out;}
  if(!crew.some((m)=>m.id===chat.staff))chat.staff=crew[0].id;
  const who=crew.find((m)=>m.id===chat.staff);
  const pick=(label,options,current,onPick)=>{
    const sel=node('select',null,{'aria-label':label});
    for(const [value,name] of options)sel.append(node('option',name,{value,selected:value===current}));
    sel.addEventListener('change',()=>onPick(sel.value));
    return sel;
  };
  const staff=who.id;let saved=null;
  try{saved=await call('localSetupRead',projectId,staff);}catch{}
  let pending=false;
  const cancelPending=()=>{if(pending)void call('localSetupCancel').catch(()=>{});};
  out.append(row(pick('Crew member to talk with',crew.map((m)=>[m.id,m.label+' · '+m.role]),chat.staff,(v)=>{if(!out.isConnected)return;cancelPending();act(async()=>{chatWith(v);});}),
    pick('Model route',Object.entries(ROUTES),chat.route,(v)=>{if(!out.isConnected)return;cancelPending();act(async()=>{chat.route=v;});})));

  if(saved){
    const info=box(node('h3','Saved local setup preference'),text(saved.value?
      saved.value.model+' · '+saved.value.context+' context requested · revalidation required. Not an execution grant.':
      saved.status==='invalid'?'Invalid saved setup; clear it before using another.':'No active saved setup.'));
    for(const [operation,label,enabled] of [['disable','Disable saved setup',!!saved.value],['restore','Restore previous setup',saved.canRestore],['clear','Clear saved setup',saved.revision!==null]]){
      const change=button(label,()=>{
        if(!out.isConnected||!change.isConnected||pending||chat.staff!==staff)return;
        return act(async()=>{
          pending=true;
          try{const r=await call('localSetupChange',{project:projectId,staff,revision:saved.revision,operation});
            if(out.isConnected)say(r?'Saved setup changed.':'Setup change cancelled.');}
          finally{pending=false;}
        });
      },false,!enabled||paused);
      info.append(change);
    }
    out.append(info);
  }
  let ready=!paused,cloud=null;
  if(chat.route==='ollama'){
    const find=button('Find installed models',()=>act(async()=>{
      chat.models=await call('models',true);
      chat.model=chat.models.some((m)=>m.name===chat.model)?chat.model:(chat.models[0]?.name??'');
      say(chat.models.length?'Local model list loaded.':'No eligible local model is installed.');
    }),false,paused);
    out.append(row(find));
    if(chat.models.length)out.append(row(pick('Chat model',chat.models.map((m)=>[m.name,m.name]),chat.model,(v)=>{chat.model=v;})));
    ready=ready&&!!chat.model;
  }else if(chat.route==='assigned'){
    ready=ready&&saved?.status==='revalidation-required'&&!!saved.value;
    cloud=node('input',null,{type:'checkbox',id:'assigned-cloud-off'});
    const label=node('label',' I disabled Ollama cloud features.',{for:'assigned-cloud-off'});label.prepend(cloud);
    out.append(text('One short message to the saved model (2048 context, 32 output tokens requested). Only this crew member’s name and role and your current message are sent. No prior chat or project/session content is sent. The local daemon may log or relay requests. Native approval shows the exact request; no automatic fallback.'),label);
  }else{
    const model=node('input',null,{type:'text','aria-label':'Claude Code model (optional)',placeholder:'Claude Code default',maxlength:'64',value:chat.claudeModel});
    model.addEventListener('input',()=>{chat.claudeModel=model.value;});
    out.append(row(model));
  }

  const log=node('ul',null,{class:'chat-log','aria-live':'polite'});
  const lines=await call('crewChatLog',projectId,staff);
  if(!lines.length)log.append(node('li','No messages yet. Say hello to '+who.label+'.',{class:'muted'}));
  for(const l of lines){
    const li=node('li',null,{'data-who':l.who});
    li.append(node('strong',l.who==='you'?'You':who.label+' ('+l.model+' · '+(ROUTES[l.route]??l.route)+')'),node('span',l.text));
    log.append(li);
  }
  out.append(box(log));

  const field=node('textarea',null,{'aria-label':'Message to '+who.label,maxlength:'600',rows:'3'});
  field.value=chat.draft;
  const route=chat.route;
  const canSend=()=>ready&&!!field.value.trim()&&(route!=='assigned'||cloud.checked===true)&&!pending;
  const send=button('Approve and send to '+ROUTES[route],()=>{
    if(!out.isConnected||!send.isConnected||chat.staff!==staff||chat.route!==route||!canSend())return;
    const said=field.value;
    return act(async()=>{
    if(route==='assigned'){
      pending=true;send.disabled=true;
      try{
        const r=await call('localSetupChat',projectId,staff,{revision:saved.revision,text:said,cloudDisabled:true});
        if(out.isConnected){if(r){chat.draft='';say(who.label+' replied through the reviewed local setup ('+r.model+').');}else say('Local message cancelled.');}
      }finally{pending=false;send.disabled=!canSend();}
      return;
    }
    say('Waiting for '+who.label+'’s reply through '+ROUTES[chat.route]+'. Stop All cancels it.');
    const r=await call('crewChat',projectId,chat.staff,{text:chat.draft,route:chat.route,
      model:chat.route==='ollama'?chat.model:chat.claudeModel.trim(),approved:true});
    chat.draft='';
    say(who.label+' replied through '+(ROUTES[r.route]??r.route)+' ('+r.model+').');
  });},true,!canSend());
  field.addEventListener('input',()=>{cancelPending();chat.draft=field.value;send.disabled=!canSend();});
  cloud?.addEventListener('change',()=>{cancelPending();send.disabled=!canSend();});
  out.append(field,row(send));
  if(paused)out.append(text('Dispatch is stopped. Resume dispatch to talk with the crew.'));
  else if(chat.route==='ollama'&&!chat.model)out.append(text('Find an installed local model first.'));
  return out;
}
