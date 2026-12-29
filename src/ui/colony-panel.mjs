// Colony: a simulation layered on the real crew. Everything this panel changes is game state;
// it never starts, stops or edits a real session. Drafts live at module scope because an
// action re-renders the panel.
import { heardAs } from './names.mjs';
const DUTY={work:'on a real session',job:'at their job',rest:'resting',socialize:'socializing',wander:'wandering'};
const draft={name:'',motto:'',color:'#88c0a8'};
const tone=(v)=>v>=30?'warm':v<=-30?'hostile':v<0?'tense':'neutral';

export function swatch(document,color){
  const ns='http://www.w3.org/2000/svg';
  const s=document.createElementNS(ns,'svg');
  s.setAttribute('class','swatch');s.setAttribute('width','10');s.setAttribute('height','10');s.setAttribute('aria-hidden','true');
  const r=document.createElementNS(ns,'rect');
  r.setAttribute('width','10');r.setAttribute('height','10');r.setAttribute('fill',/^#[0-9a-f]{6}$/i.test(color??'')?color:'#555555');
  s.append(r);return s;
}

export async function colonyPanel({call,act,say,projectId,node,button,row,text,box}){
  const out=node('div',null,{class:'colony'});
  out.append(text('Simulation. Needs, jobs, colony stock, events and factions are a game layered on your crew. Real sessions only nudge it: a finished session lifts that crew member’s mood, a blocked one lowers it, and a hand-off between factions warms them. Nothing here starts or changes real work.',true));
  if(!projectId){out.append(text('Claim a storefront and hire crew in Staff Tower to found a colony.'));return out;}
  const v=await call('colonySummary',projectId);
  const doc=out.ownerDocument;
  const faction=Object.fromEntries(v.factions.map((f)=>[f.id,f]));
  const choose=(label,options,current,onPick)=>{
    const sel=node('select',null,{'aria-label':label});
    for(const [value,name] of options)sel.append(node('option',name,{value,selected:value===current}));
    sel.addEventListener('change',()=>onPick(sel.value));
    return sel;
  };
  out.append(box(text('Tick '+v.tick+' · one tick every '+Math.round(v.tickMs/1000)+' s while the app is open'),
    text('Rations '+v.resources.rations+' · Power '+v.resources.power+' · Parts '+v.resources.parts)));

  out.append(node('h3','Crew'));
  const crew=node('ul',null,{class:'colony-crew'});
  if(!v.crew.length)crew.append(node('li','No crew yet. Hire staff in Staff Tower.',{class:'muted'}));
  for(const c of v.crew){
    const li=node('li',null,{'data-colony-crew':c.id});
    const head=node('strong');head.append(swatch(doc,faction[c.faction]?.color),c.label+' · '+c.role);
    li.append(head,
      node('span',(faction[c.faction]?.name??'No faction')+' · '+(DUTY[c.duty]??c.duty)),
      node('span','Energy '+c.energy+' · Mood '+c.mood+' · Social '+c.social),
      row(choose('Job for '+c.label,Object.entries(v.jobs),c.job,(job)=>act(async()=>{await call('colonyJob',projectId,{staff:c.id,job});say(c.label+' now works '+v.jobs[job]+' (simulation).');})),
        choose('Faction for '+c.label,v.factions.map((f)=>[f.id,f.name]),c.faction,(id)=>act(async()=>{await call('factionJoin',projectId,{staff:c.id,faction:id});say(c.label+' joined '+faction[id].name+' (simulation).');}))));
    crew.append(li);
  }
  out.append(crew);

  out.append(node('h3','Factions'));
  const list=node('ul',null,{class:'colony-factions'});
  for(const f of v.factions){
    const li=node('li',null,{'data-faction':f.id});
    const head=node('strong');head.append(swatch(doc,f.color),f.name+' · '+f.members+' member'+(f.members===1?'':'s'));
    li.append(head);
    if(f.motto)li.append(node('span','“'+f.motto+'”'));
    list.append(li);
  }
  out.append(list);
  if(v.relations.length){
    out.append(node('h3','Relations'));
    const rel=node('ul',null,{class:'colony-factions'});
    for(const r of v.relations){
      const a=faction[r.a],b=faction[r.b];
      if(!a||!b)continue;
      const li=node('li',null,{'data-relation':r.a+'|'+r.b});
      li.append(node('span',a.name+' and '+b.name+': '+r.value+' ('+tone(r.value)+')'));
      if(r.value<30)li.append(heardAs(button('Host a truce feast (10 rations)',()=>act(async()=>{await call('factionTruce',projectId,{a:r.a,b:r.b});say('Truce feast held (simulation).');}),false,v.resources.rations<10),'Host a truce feast (10 rations) for '+a.name+' and '+b.name));
      rel.append(li);
    }
    out.append(rel);
  }
  if(v.factions.length<6){
    const name=node('input',null,{'aria-label':'New faction name',maxlength:40,placeholder:'Faction name',value:draft.name});
    const motto=node('input',null,{'aria-label':'New faction motto',maxlength:80,placeholder:'Motto (optional)',value:draft.motto});
    const color=node('input',null,{'aria-label':'New faction color',type:'color',value:draft.color});
    name.addEventListener('input',()=>{draft.name=name.value;});
    motto.addEventListener('input',()=>{draft.motto=motto.value;});
    color.addEventListener('input',()=>{draft.color=color.value;});
    out.append(box(node('h3','Found a faction'),row(name,color),motto,button('Found faction',()=>act(async()=>{
      await call('factionCreate',projectId,{name:draft.name,color:draft.color,motto:draft.motto});
      say(draft.name.trim()+' founded (simulation).');draft.name='';draft.motto='';
    }),true)));
  }

  out.append(node('h3','Colony log'));
  const log=node('ul',null,{class:'colony-events'});
  if(!v.events.length)log.append(node('li','Quiet so far. Events arrive as ticks pass.',{class:'muted'}));
  for(const e of v.events){
    const li=node('li');
    li.append(node('span',e.kind==='real'?'REAL':'SIM',{class:'tag'+(e.kind==='real'?' real':'')}),e.text);
    log.append(li);
  }
  out.append(log);
  return out;
}
