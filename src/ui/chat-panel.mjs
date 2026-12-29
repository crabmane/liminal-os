// Crew chat: talk with one crew member. Every reply comes from a real model the user approves for
// that one message, through the route they pick. The character can only talk. State lives at
// module scope because an action re-renders the panel.
const ROUTES={ollama:'Local Ollama','claude-code':'Claude Code'};
const chat={staff:null,route:'ollama',models:[],model:'',claudeModel:'',draft:''};

export function chatWith(staffId){ if(typeof staffId==='string'&&staffId!==chat.staff){chat.staff=staffId;chat.draft='';} }

export async function chatPanel({call,act,say,projectId,crew=[],paused=false,node,button,row,text,box}){
  const out=node('div',null,{class:'crew-chat'});
  out.append(text('Talk with a crew member. Each reply comes from a real model that you approve for that one message. Local Ollama stays on this PC at 127.0.0.1. Claude Code runs your own Claude Code, which sends this conversation and the crew member’s name, role, faction, simulated mood and the title and state of their current work session to Anthropic under your sign-in. The crew member can only talk: no tools, files or sessions are reachable, nothing is replied for them if the model fails, and Stop All cancels a reply.',true));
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
  out.append(row(pick('Crew member to talk with',crew.map((m)=>[m.id,m.label+' · '+m.role]),chat.staff,(v)=>act(async()=>{chatWith(v);})),
    pick('Model route',Object.entries(ROUTES),chat.route,(v)=>act(async()=>{chat.route=v;}))));

  let ready=!paused;
  if(chat.route==='ollama'){
    const find=button('Find installed models',()=>act(async()=>{
      chat.models=await call('models',true);
      chat.model=chat.models.some((m)=>m.name===chat.model)?chat.model:(chat.models[0]?.name??'');
      say(chat.models.length?'Local model list loaded.':'No eligible local model is installed.');
    }),false,paused);
    out.append(row(find));
    if(chat.models.length)out.append(row(pick('Chat model',chat.models.map((m)=>[m.name,m.name]),chat.model,(v)=>{chat.model=v;})));
    ready=ready&&!!chat.model;
  }else{
    const model=node('input',null,{type:'text','aria-label':'Claude Code model (optional)',placeholder:'Claude Code default',maxlength:'64',value:chat.claudeModel});
    model.addEventListener('input',()=>{chat.claudeModel=model.value;});
    out.append(row(model));
  }

  const log=node('ul',null,{class:'chat-log','aria-live':'polite'});
  const lines=await call('crewChatLog',projectId,chat.staff);
  if(!lines.length)log.append(node('li','No messages yet. Say hello to '+who.label+'.',{class:'muted'}));
  for(const l of lines){
    const li=node('li',null,{'data-who':l.who});
    li.append(node('strong',l.who==='you'?'You':who.label+' ('+l.model+' · '+(ROUTES[l.route]??l.route)+')'),node('span',l.text));
    log.append(li);
  }
  out.append(box(log));

  const field=node('textarea',null,{'aria-label':'Message to '+who.label,maxlength:'600',rows:'3'});
  field.value=chat.draft;
  const send=button('Approve and send to '+ROUTES[chat.route],()=>act(async()=>{
    say('Waiting for '+who.label+'’s reply through '+ROUTES[chat.route]+'. Stop All cancels it.');
    const r=await call('crewChat',projectId,chat.staff,{text:chat.draft,route:chat.route,
      model:chat.route==='ollama'?chat.model:chat.claudeModel.trim(),approved:true});
    chat.draft='';
    say(who.label+' replied through '+(ROUTES[r.route]??r.route)+' ('+r.model+').');
  }),true,!ready||!chat.draft.trim());
  field.addEventListener('input',()=>{chat.draft=field.value;send.disabled=!ready||!field.value.trim();});
  out.append(field,row(send));
  if(paused)out.append(text('Dispatch is stopped. Resume dispatch to talk with the crew.'));
  else if(chat.route==='ollama'&&!chat.model)out.append(text('Find an installed local model first.'));
  return out;
}
