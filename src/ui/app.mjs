import { ROOMS, drawMap, STEP_MS, stationWorld, toggleMinimap } from './map.mjs';
import { workflowPanel } from './workflow-panel.mjs';
import { graphPanel } from './graph-panel.mjs';
import { staffPanel, avatar } from './staff-panel.mjs';
import { colonyPanel, swatch } from './colony-panel.mjs';
import { chatPanel, chatWith } from './chat-panel.mjs';
import { commandPanel, openCommand, focusProject } from './command-panel.mjs';
import { memoryPanel } from './memory-panel.mjs';
import { automationPanel } from './automation-panel.mjs';
import { constructionBox } from './construction.mjs';
import { serverPanel } from './server-panel.mjs';
import { avatarSprite } from './sprites.mjs';
import { NOOK } from './expedition.mjs';
import { locate } from './world.mjs';
import { wingConsole } from './wing-console.mjs';
import { layoutPanel } from './layout-panel.mjs';
import { ecosystemPanel } from './ecosystem-panel.mjs';
import { mountWorlds } from './worlds-panel.mjs';
import { sealedReceiptSource,sealedReceiptInbox } from './sealed-receipt-panel.mjs';

const $ = (id) => document.getElementById(id);
const rawCall = (name,...args) => window.mall.scopedCall && data.worldId &&
    !['summary','worldsList','worldsCreate','worldsSwitch','worldsArchive','worldsRestore'].includes(name)
  ?window.mall.scopedCall(data.worldId,name,...args):window.mall.call(name,...args);
// Only calls that do real work light the run lamp: a check, a model run, a guide choice, a worktree or worker check, a crew chat reply.
const RUN_CALLS=new Set(['run','runModel','choose','worktree','mcpEvidence','workerCheck','crewChat']);
let live=0;
async function call(name,...args){
  if(!RUN_CALLS.has(name))return rawCall(name,...args);
  live++;renderRunState();
  try{return await rawCall(name,...args);}finally{live--;renderRunState();}
}
const notes = $('notice');
const controls = $('directory'), panel = $('panel'), picture = $('mall-map'), stop = $('stop');
const asText = (status) => ({ choice:'Needs your choice', blocked:'Blocked', review:'Patch ready for review' })[status] ?? status;
const jobText={queued:'Queued',finished:'Receipt ready',missed:'Window closed',cancelled:'Cancelled',blocked:'Blocked'};
const receiptMode={'workflow-graph':'Workflow Graph · offline check','workflow-offline':'Workflow · offline check','scripted-offline':'Offline rehearsal','scheduled-offline':'Night Shift · offline check','local-ollama':'Local Ollama','local-model-attempt':'Local model unavailable'};
const projectLabel = (id) => data.projects.find((p)=>p.id===id)?.label ?? 'Sample project';
const date = (x) => new Date(x).toLocaleString();
const isControl = (el) => !!el?.closest?.('input, select, textarea, button, a');
// Walking keys mean nothing to a button, so a click on one never leaves the walker stuck.
const takesKeys = (el) => isControl(el) && !el.closest('button');
let data = { projects:[], receipts:[], events:[], jobs:[], paused:false };
let models=[], modelName='', cloudDisabled=false, whenValue='', nightCount=5, delayMessage='';
function localDate(mins=2){
  const d=new Date(Date.now()+mins*60000);
  return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
}
let overlay=null, mount=null, workerResult=null;
let station=null, nooks=new Map(), wings=null, buildings=new Map(), construction=null, harnessView=null; // + buildings in the open world, last harness state // the open world, the nooks read so far, the Passage Gate console
let room='atrium', pos=[...ROOMS.atrium.at], selected=null, receipt=null, moving=0, busy=false;

function node(tag,text,attrs={}) {
  const e=document.createElement(tag);
  if(text!=null) e.textContent=text;
  for(const [k,v] of Object.entries(attrs)) if(v!=null && v!==false) e.setAttribute(k,v===true?'':String(v));
  return e;
}
function button(text,fn,primary=false,disabled=false) {
  const b=node('button',text,{class:primary?'primary':null,disabled});
  b.addEventListener('click',fn); return b;
}
function title(text) { return node('h2',text,{tabindex:-1}); }
function row(...items) { const r=node('div',null,{class:'row'}); r.append(...items); return r; }
function box(...items) { const b=node('div',null,{class:'readout'}); b.append(...items); return b; }
function text(value,muted=false) { return node('p',value,{class:muted?'muted':null}); }
// Each building's gear says what it can really do. Scenery grants nothing.
const GEAR={
  atrium:['Directory kiosk','tools hub, crew and worlds'],shop:['Claim kit','disposable sample projects'],
  arcade:['Test bench','offline check, local model, Night Shift'],outbox:['Outbox','receipts and patch export'],
  garden:['Planters','scenery only'],archive:['Memory archive','colony memory: search, edit, export'],transit:['Transit gate','World Directory'],
  residence:['Housing','furnish with Layout Studio'],passage:['Passage Gate','generated wings'],
};
const dirs={};
for(const [id,r] of Object.entries(ROOMS)){
  const b=button(r.code+' '+r.label,()=>go(id));
  b.title=GEAR[id]?GEAR[id][0]+': '+GEAR[id][1]:'';
  controls.append(b); dirs[id]=b;
  if(GEAR[id]){const li=node('li');li.append(node('strong',r.label),node('span',' '+GEAR[id][0]+' · '+GEAR[id][1]));$('gear-legend')?.append(li);}
}
const RUN_LABEL={idle:'IDLE',running:'RUN IN PROGRESS',paused:'DISPATCH STOPPED',queued:'NIGHT SHIFT QUEUED'};
function renderRunState(){
  const lamp=$('run-state');if(!lamp)return;
  const queued=(data.jobs??[]).filter((j)=>j.status==='queued').length;
  const agentsBusy=(data.crew??[]).some((m)=>m.agent&&m.status==='active'); // a Command Mode agent mid-step is real work
  const state=live||agentsBusy?'running':data.paused?'paused':queued?'queued':'idle';
  lamp.dataset.state=state;$('run-label').textContent=RUN_LABEL[state];
}
const EVENT_NAMES={'storefront.claimed':'Storefront claimed','check.review':'Patch verified','check.choice':'Waiting for a guide choice','check.blocked':'Check blocked','dispatch.paused':'Dispatch stopped','dispatch.resumed':'Dispatch resumed',
  'night.queued':'Night Shift queued','night.series.queued':'Nightly series queued','night.cancelled':'Night Shift cancelled','night.series.cancelled':'Nightly series cancelled',
  'night.finished':'Night Shift receipt ready','night.missed':'Night Shift window closed','night.blocked':'Night Shift blocked'};
const clock=(x)=>{const d=new Date(x);return isNaN(d)?'':d.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});};
// The roster, standings, log and status bar only ever show recorded kernel state.
function renderShell(){
  renderRunState();
  const crew=data.crew??[], roster=$('crew-roster'), board=$('leaderboard'), log=$('comms-log');
  if(roster){
    roster.replaceChildren();
    if(!crew.length)roster.append(node('li',selected?'No crew yet. Hire staff in Staff Tower.':'Claim a storefront, then hire crew in Staff Tower.',{class:'muted'}));
    for(const m of crew){
      const li=node('li',null,{'data-status':m.status});
      const lit=m.status==='active';
      li.append(avatar(document,m.role,m.avatar?avatarSprite(m.avatar):null),node('div',null,{class:'who'}),node('span',null,{class:'lamp'+(lit?' on':''),'aria-hidden':'true'}));
      li.querySelector('.who').append(node('strong',m.label),node('span',m.agent?m.profession+' · AI agent · '+m.state+(m.scripted?' · scripted, not AI':'')+' · '+m.done+' done':
        m.role+' · '+(m.status==='idle'?'idle':m.status)+' · Lv '+(1+Math.floor(m.done/2))));
      if(m.factionName!=null){
        const sim=node('span',null,{class:'sim'});
        sim.append(swatch(document,m.color),'Sim: '+m.factionName+' · mood '+m.mood+' · energy '+m.energy);
        li.querySelector('.who').append(sim);
      }
      const talk=m.agent?button('Command',()=>{openCommand(m.agentId);openPanel('command');}):button('Talk',()=>{chatWith(m.id);openPanel('chat');});
      talk.setAttribute('aria-label',(m.agent?'Open Command Mode for ':'Talk to ')+m.label);talk.classList.add('talk');
      li.append(talk);
      roster.append(li);
    }
  }
  if(board){
    board.replaceChildren();
    const ranked=[...crew].sort((a,b)=>b.done-a.done||a.label.localeCompare(b.label));
    if(!ranked.length)board.append(node('li','Standings fill in as crew finish Staff Tower sessions.',{class:'muted'}));
    for(const m of ranked.slice(0,5))board.append(node('li',m.label+' · '+m.done+' session'+(m.done===1?'':'s')+' done'));
  }
  if(log){
    log.replaceChildren();
    for(const e of (data.events??[]).slice(0,8))log.append(node('li',(clock(e.at??e.created)?clock(e.at??e.created)+' · ':'')+(EVENT_NAMES[e.kind]??e.kind)));
    if(!log.children.length)log.append(node('li','Nothing recorded yet.',{class:'muted'}));
  }
  const set=(id,v)=>{const el=$(id);if(el)el.textContent=v;};
  set('hud-dispatch',data.paused?'DISPATCH STOPPED':'DISPATCH ON');
  set('hud-receipts','RECEIPTS '+data.receipts.length);
  set('hud-shifts','NIGHT SHIFTS QUEUED '+(data.jobs??[]).filter((j)=>j.status==='queued').length);
  set('hud-crew','CREW '+crew.length);
  const c=data.colony;
  set('colony-stats',c?'Tick '+c.tick+' · rations '+c.resources.rations+' · power '+c.resources.power+' · parts '+c.resources.parts:selected?'No colony yet.':'Claim a storefront to found a colony.');
}
function tick(){const el=$('station-clock');if(el&&el.firstChild)el.firstChild.textContent=new Date().toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});}
tick();const ticker=setInterval(tick,30000);ticker?.unref?.(); // never hold a test process open
function say(msg=''){ notes.textContent=msg; }
async function refresh(){
  const prior=data.worldId;
  data=await call('summary');
  if(prior && prior!==data.worldId){
    receipt=null; selected=null; workerResult=null; moving++;room='atrium';pos=[...ROOMS.atrium.at]; whenValue='';modelName='';models=[];
  }
  if(!data.projects.some((p)=>p.id===selected)) selected=data.projects[0]?.id??null;
  data.crew=await crewFor(selected);
}
// The colony is a simulation; if it cannot load, the real roster still shows unchanged.
async function colonyFor(project){
  if(!project)return null;
  try{return await call('colonySummary',project);}catch{return null;}
}
// Staff profiles walk the floor as avatars; each shows its open session's status, if any.
// Dream Colony agents live in the same station. Their status comes only from recorded harness
// state: working states light the lamp, approval shows the review badge, failures the blocked one.
const AGENT_STATUS={planning:'active',working:'active',tool:'active',collaborating:'active',testing:'active',approval:'review',dependencies:'queued',blocked:'blocked',failed:'blocked'};
const PROFESSION_ROLE={Architect:'Coordinator',Engineer:'Builder',Oracle:'Researcher',Sentinel:'Reviewer',Archivist:'Researcher',Caretaker:'Coordinator'};
async function agentsFor(){
  try{
    const h=await call('harnessState');
    harnessView=h;
    return h.agents.map((a)=>({id:'h:'+a.id,agentId:a.id,agent:true,label:a.name,role:PROFESSION_ROLE[a.profession]??'Builder',profession:a.profession,
      status:AGENT_STATUS[a.state]??'idle',state:a.state,scripted:a.scripted,avatar:a.avatar,color:a.avatar.outfit,
      done:h.tasks.filter((t)=>t.agentId===a.id&&t.status==='done').length}));
  }catch{return [];}
}
async function crewFor(project){
  data.colony=await colonyFor(project);
  const agents=await agentsFor();
  if(!project)return agents;
  const factions=Object.fromEntries((data.colony?.factions??[]).map((f)=>[f.id,f]));
  const sim=Object.fromEntries((data.colony?.crew??[]).map((c)=>[c.id,{mood:c.mood,energy:c.energy,duty:c.working?undefined:c.duty,job:c.job,
    color:factions[c.faction]?.color,factionName:factions[c.faction]?.name??null}]));
  try{
    const {profiles=[],sessions=[]}=await call('staffSummary',project);
    return [...profiles.map((p)=>({id:p.id,label:p.label,role:p.role,
      status:sessions.find((s)=>s.staff===p.id&&s.status!=='done')?.status??'idle',
      done:sessions.filter((s)=>s.staff===p.id&&s.status==='done').length,...(sim[p.id]??{})})),...agents];
  }catch{return agents;}
}
// Colony ticks are owed by elapsed time; refresh the dock and floor (never an open panel) twice a tick.
const colonyTimer=setInterval(()=>{
  if(!selected||busy||overlay)return;
  const d=data, project=selected;
  crewFor(project).then((crew)=>{if(data!==d||selected!==project||busy||overlay)return;data.crew=crew;renderShell();renderMap();}).catch(()=>{});
},15000);colonyTimer?.unref?.();
function focusTitle(){ panel.querySelector('h2')?.focus(); }
async function act(fn){
  if(busy) return;
  busy=true;
  try { say(''); await fn(); await refresh(); render(); focusTitle(); }
  catch(err){ say(err.message); }
  finally { busy=false; }
}
function go(id,arrival=ROOMS[id].at){
  overlay=null;
  moving++; room=id; pos=[...arrival]; say(''); render();
  focusTitle();
}
// The atrium and the generated wings are one floor. Each saved world and passage seed has its
// own wings, so a new seed sends a walker who was standing in one back to the Passage Gate.
function world(){
  const seed=data.layout?.seed||'after-hours', id=data.worldId||'local';
  if(station?.seed===seed&&station.worldId===id)return station;
  if(station&&locate(...pos)){moving++;pos=[...ROOMS.passage.at];}
  const built=new Map();
  const open=station=stationWorld(seed,id,(cx,cy)=>built.has(cx+':'+cy));
  nooks=new Map();buildings=built;
  construction=constructionBox({node,button,row,text,box,world:open,call,buildings:built,onOpen:openBuilding,
    onChange:(cx,cy,b)=>{if(station!==open)return;if(b)built.set(cx+':'+cy,b);else built.delete(cx+':'+cy);renderMap();}});
  call('buildings',seed).then((list)=>{if(station!==open)return;for(const b of list)built.set(b.cx+':'+b.cy,b);renderMap();}).catch(()=>{});
  wings=wingConsole({node,button,row,text,box,world:open,step,home:()=>go('atrium',ROOMS.passage.at),
    loadFurnishing:(wingSeed,coords)=>call('wingFurnishing',wingSeed,coords),
    saveFurnishing:(wingSeed,coords,item)=>call('furnishWing',wingSeed,coords,item),
    onNook:(cx,cy,item)=>{if(station===open){nooks.set(cx+':'+cy,item);renderMap();}},
    loadOverview:(wingSeed)=>call('wingsOverview',wingSeed),
    furnishMany:(wingSeed,list,item)=>call('furnishWings',wingSeed,list,item),
    clearSeed:(wingSeed)=>call('clearWings',wingSeed),
    undoBulk:(wingSeed)=>call('undoWings',wingSeed),
    onNooks:(changed)=>{if(station===open){for(const [cx,cy,item] of changed)nooks.set(cx+':'+cy,item);renderMap();}}});
  return open;
}
// Walking out of the atrium opens the Passage Gate console; the walker is never moved for it.
function arrive(){
  if(room!=='passage'&&!overlay&&locate(...pos)){room='passage';say('');render();}
  else renderMap();
}
function step(dx,dy){
  const next=[pos[0]+dx,pos[1]+dy];
  if(!world().walkable(...next))return;
  moving++;pos=next;arrive();
}
async function travel(to,id){
  const open=world();
  if(!open.walkable(...to)) return;
  const trip=++moving, steps=open.path(pos,to);
  if(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches){
    if(steps.length){pos=to;arrive();}
    if(id)go(id);
    return;
  }
  if(!steps.length && pos.join(':')!==to.join(':')) return;
  for(const next of steps){
    if(trip!==moving) return;
    pos=next; arrive();
    await new Promise((resolve)=>setTimeout(resolve,STEP_MS));
  }
  if(id && trip===moving) go(id);
}
const put=(id,value)=>{const el=$(id);if(el&&el.textContent!==value)el.textContent=value;};
function renderMap(){
  const open=world(), at=locate(...pos);
  drawMap(picture,pos,room,{ shop:!!selected, arcade:!!data.receipts.length, outbox:!!data.receipts.length },(target,id)=>travel(target,id),data.layout,data.crew,{world:open,nooks,
    buildings:new Map([...buildings].map(([k,b])=>[k,{...b,...buildingStatus(b)}])),
    onBuilding:(cx,cy)=>{const b=buildings.get(cx+':'+cy);if(b)openBuilding(b);},onCrew:(id)=>{
    if(id.startsWith('h:')){openCommand(id.slice(2));openPanel('command');}else{chatWith(id);openPanel('chat');}
  }});
  wings.update(pos);construction.update(pos);
  put('floor-context','PIXEL EDITION / '+(!at?'ATRIUM':at.hub?'PASSAGE HUB':at.hood?'CREW NEIGHBORHOOD':(open.wing(at.cx,at.cy).theme.name+' '+at.cx+','+at.cy).toUpperCase()));
  put('map-instructions',at?.hood
    ?'WASD / arrow keys or click a tile to walk · idle crew live here (simulation) · M shows or hides the map'
    :at
    ?'WASD / arrow keys or click a deck tile to walk · gold tiles are gates · E on a gold ring furnishes that wing · M map'
    :'WASD / arrow keys to walk · E to enter · the south doorways lead to the Crew Neighborhood · M map');
}
async function showReceipt(id){
  if(id!==null) receipt=await call('receipt',id); else receipt=null;
  go('outbox');
}
function evidence(label,records) {
  const el=node('div',null,{class:'readout'});
  el.append(node('h3',label));
  if(!records?.length){el.append(text('No link evidence.',true));return el;}
  const list=node('ul');
  for(const x of records) list.append(node('li',`README.md:${x.line} → ${x.target}: ${x.exists?'found':'missing'}`));
  el.append(list); return el;
}
function checklist(items){
  const list=node('ol',null,{class:'workflow'});
  for(const [status,label] of items){
    const li=node('li');
    li.append(node('span',status==='done'?'✓':status==='waiting'?'…':'·',{'aria-hidden':'true'}),node('div',status==='done'?label+' · Recorded':status==='waiting'?label+' · Waiting':label));
    list.append(li);
  }
  return list;
}
function projectOptions(){
  const list=node('select',null,{id:'project-select','aria-label':'Current rehearsal project'});
  for(const p of data.projects) list.append(node('option',p.label+' · '+p.id.slice(0,6),{value:p.id,selected:p.id===selected}));
  list.addEventListener('change',()=>{selected=list.value; render(); $('project-select')?.focus();});
  return list;
}
function receiptOptions(){
  const current=receipt?.id, list=node('select',null,{id:'receipt-select','aria-label':'Saved receipts'});
  for(const r of data.receipts) list.append(node('option',`#${r.id} · ${asText(r.status)}`,{value:r.id,selected:r.id===current}));
  list.addEventListener('change',()=>act(async()=>{await showReceipt(Number(list.value)); $('receipt-select')?.focus();}));
  return list;
}
// What a building shows on its sign, read from the last recorded harness state (never invented).
function buildingStatus(b){
  const h=harnessView;
  if(!h)return {};
  if(b.kind==='command_office'){const busy=h.agents.filter((a)=>AGENT_STATUS[a.state]==='active').length;return {status:h.agents.length+' agents · '+busy+' working'};}
  if(b.kind==='approval_desk')return {status:h.approvals.length+' waiting',alert:h.approvals.length>0};
  if(b.kind==='automation_plant'&&h.automation){const a=h.automation,gates=a.approvals.length;return {status:a.workflows+' workflows · '+a.running+' running'+(gates?' · '+gates+' waiting for you':''),alert:gates>0};}
  if(b.kind==='project_lab'){
    const p=h.projects.find((x)=>x.id===b.projectId), tasks=h.tasks.filter((t)=>t.projectId===b.projectId);
    return {status:(p?.name??'project')+' · '+tasks.length+' tasks · '+tasks.filter((t)=>t.status==='done').length+' done'};
  }
  return {};
}
function openBuilding(b){
  if(b.opens==='command'){if(b.projectId)focusProject(b.projectId);openPanel('command');}
  else if(['server','workflows','colony','automation'].includes(b.opens))openPanel(b.opens);
}
function openPanel(name){
  overlay=name; say(''); render();focusTitle();
}
function mountSection(holder,id){
  const ctx={call,act,say,open:openPanel,node,button,row,text,box,projectId:selected,room,receipts:data.receipts,crew:data.crew??[],paused:data.paused};
  const modules={workflows:workflowPanel,graphs:graphPanel,staff:staffPanel,layout:layoutPanel,ecosystem:ecosystemPanel,colony:colonyPanel,chat:chatPanel,command:commandPanel,server:serverPanel,memory:memoryPanel,automation:automationPanel};
  if(id==='worlds'){
    const catalogue=node('div');
    holder.append(catalogue);
    mount=mountWorlds(catalogue,{
      list:()=>call('worldsList'),create:(label)=>call('worldsCreate',label),
      switchWorld:(target)=>call('worldsSwitch',target),stopAll:()=>call('pause',true),
      archive:(target)=>call('worldsArchive',target),restore:(target)=>call('worldsRestore',target),
      onChange:()=>act(async()=>{say('World selection updated.');})
    });
    void mount.refresh();
    holder.append(node('h3','Private Worker · this device only'),text('Approve sending the selected disposable README and guide filenames to a temporary authenticated loopback receiver. No other device, shell or files are involved. The listener closes immediately after the check.',true));
    if(!selected) holder.append(text('Claim a storefront before trying the private worker or importing evidence.'));
    else {
      holder.append(button('Approve one local worker check',()=>act(async()=>{
        workerResult=await call('workerCheck',selected,true);
        say(workerResult.status==='complete'?'Authenticated worker response verified.':'No verified worker result; nothing was retried.');
      }),false,data.paused));
      if(workerResult)holder.append(box(text(workerResult.status==='complete'?
        workerResult.count+' link(s) checked · '+workerResult.missing.length+' missing':'Worker outcome: '+workerResult.status,true)));
      const inbox=node('section'); holder.append(inbox); void shareInbox(inbox,selected).catch(e=>{if(inbox.isConnected)inbox.append(text(e.message));});
      const sealedInbox=node('section'); holder.append(sealedInbox);
      void sealedReceiptInbox(sealedInbox,{...ctx,projectId:selected}).catch(e=>{if(sealedInbox.isConnected)sealedInbox.append(text(e.message));});
    }
    return;
  }
  if(id==='maintenance'){
    holder.append(text('Back up this world’s workflows, receipts, sample files, Staff, housing, installs and Studio records. Other worlds and imported cross-world summaries are not included. Keep the backup private.',true),
      button('Export verified world backup…',()=>act(async()=>{
        const r=await call('backupWorld');say(r?'Verified backup saved ('+r.files+' files).':'Backup cancelled.');
      }),true));
    return;
  }
  Promise.resolve().then(()=>modules[id](ctx)).then(section=>{
    if(holder.isConnected && section)holder.replaceChildren(section);
  }).catch(err=>{if(holder.isConnected) holder.replaceChildren(text(err.message));});
}
async function shareInbox(host,projectId){
  host.append(node('h3','Cross-world evidence'),text('Only counts, status, and source receipt provenance can be imported into this project. No patch or raw files.',true));
  const overview=await call('shareList',projectId);
  if(!host.isConnected)return;
  for(const item of overview.incoming){
    const card=box(text(item.sourceLabel+' offers receipt #'+item.receiptId));
    card.append(button('Preview this evidence summary',async()=>{
      try{
        const plan=await call('sharePreview',item.token,projectId);
        const s=plan.summary;
        card.replaceChildren(text('Receipt #'+s.sourceReceiptId+' · '+s.status),
          text((s.before?.broken??0)+' missing before · '+(s.after?.checked??0)+' checked after.',true),
          button('Approve import into this project',()=>act(async()=>{
            await call('shareImport',item.token,{projectId,fingerprint:plan.fingerprint,approved:true});say('Summary imported into this project.');
          }),true));
      }catch(e){say(e.message);}
    }));
    host.append(card);
  }
  if(!overview.incoming.length)host.append(text('No pending offers from other worlds.',true));
  for(const saved of overview.saved)host.append(box(text('Imported receipt #'+saved.summary.sourceReceiptId+' · '+saved.summary.status),
    text('Evidence fingerprint '+saved.fingerprint,true)));
}
async function sourceShare(host,r){
  const listing=await call('worldsList');
  if(!host.isConnected)return;
  const destinations=listing.worlds.filter(x=>!x.archived&&x.id!==listing.activeId);
  if(!destinations.length){host.replaceChildren(text('Create another world before sharing a summary.'));return;}
  const list=node('select',null,{'aria-label':'Destination world'});
  for(const w of destinations)list.append(node('option',w.label,{value:w.id}));
  host.replaceChildren(text('Share only this receipt’s counts and status. The destination project must approve the import within ten minutes.',true),
    row(list,button('Approve offering summary',()=>act(async()=>{
      await call('shareStage',{receiptId:r.id,destinationId:list.value,approved:true});
      say('Summary offered. Open World Directory in the destination and approve it there.');
    }),true)));
}
function render(){
  mount?.destroy?.();mount=null;
  renderMap();renderShell();
  const tag=$('world-context');if(tag)tag.textContent=data.worldLabel||'Closing Shift';
  stop.textContent=data.paused?'Resume dispatch':'Stop All';
  stop.setAttribute('aria-pressed',String(data.paused));
  Object.entries(dirs).forEach(([id,el])=>{
    if(id===room) el.setAttribute('aria-current','location'); else el.removeAttribute('aria-current');
  });
  const content=[];
  if(overlay){
    const captions={workflows:'Workflow Stockroom',graphs:'Workflow Graph',staff:'Staff Tower',layout:'Layout Studio',ecosystem:'Ecosystem Wing',worlds:'World Directory',maintenance:'Maintenance',colony:'Colony · simulation',chat:'Crew chat',command:'Command Mode · AI agents',server:'Server Room · this device',memory:'Memory Archive · colony memory',automation:'Automation Plant · agent workflows'};
    const holder=node('section');
    // A building or a neighbour opened out in the wings leads back to where the walker stands.
    const back=locate(...pos)?button('Back to the wing',()=>{overlay=null;room='passage';say('');render();focusTitle();}):button('Back to Atrium',()=>go('atrium'));
    panel.replaceChildren(title(captions[overlay]),row(back),holder);
    mountSection(holder,overlay);
    return;
  }
  if(room==='atrium'){
    content.push(title('Atrium'),text('The night cycle is on and the directory kiosk is lit. Claim a disposable storefront, put the test bench to work on a real documentation check, and collect the receipt at Customer Service.'),
      row(button('Visit storefront',()=>go('shop'),true),button('Walk to Passage Gate',()=>travel(ROOMS.passage.at,'passage'))),
      node('h3','Local workspace'), box(text(data.projects.length+' sample storefront(s) · '+data.receipts.length+' check receipt(s)'),
        text(data.paused?'Dispatch is stopped. Existing receipts are still readable.':'Checks run only with your approval. Night Shift only runs while the app is open.',true)));
    if(data.events.length){ const list=node('ul');
      const names=EVENT_NAMES;
      for(const event of data.events.slice(0,5)) list.append(node('li',names[event.kind]??event.kind));
      content.push(node('h3','Latest recorded activity'),list);
    }
    content.push(node('h3','Station tools'),row(button('Command Mode',()=>openPanel('command')),button('Memory Archive',()=>openPanel('memory')),button('Automation Plant',()=>openPanel('automation')),button('Staff Tower',()=>openPanel('staff')),button('Colony',()=>openPanel('colony')),button('Workflows',()=>openPanel('workflows')),button('Workflow Graph',()=>openPanel('graphs')),
      button('Layout Studio',()=>openPanel('layout')),button('Ecosystem',()=>openPanel('ecosystem')),
      button('World Directory',()=>openPanel('worlds')),button('Maintenance',()=>openPanel('maintenance'))));
  }else if(room==='shop'){
    content.push(title('Storefront'),text('Open a disposable shop. The sample is stored locally, separate from your repositories.'),
      row(button('Claim sample',()=>act(async()=>{selected=(await call('claim','single')).id; say('Storefront claimed.');}),true),
        button('Claim two-guide sample',()=>act(async()=>{selected=(await call('claim','two')).id; say('Two-guide storefront claimed.');})),
        button('Claim varied sample',()=>act(async()=>{selected=(await call('claim','varied')).id; say('Directory Workshop claimed.');}))));
    if(data.projects.length){
      content.push(node('h3','Current project'),projectOptions(),row(button('Go to Arcade QA',()=>go('arcade'),true),
        button('Open Staff Tower',()=>openPanel('staff')),button('Open Workflows',()=>openPanel('workflows'))));
    }
  }else if(room==='arcade'){
    content.push(title('Arcade QA'),text('Before dispatch, review the scope. This is a deterministic offline check, not an AI run.'),
      checklist([['pending','Check the original documentation link'],['pending','Draft the fix without touching the original'],['pending','Verify the proposed link'],['pending','Leave the diff at Customer Service']]));
    if(!selected){content.push(text('Claim a sample storefront first.'),button('Go to Storefront',()=>go('shop')));}
    else{
      content.push(box(node('h3',projectLabel(selected)),text('Read only README.md and docs/*.md in the sample. Check the original, test an in-memory draft and record the evidence. No shell, network, model, writes to the sample or merges.'),text('Cloud limit: $0. No schedule.',true)),
        row(button('Approve and run local check',()=>act(async()=>{const result=await call('run',selected,true); await refresh(); await showReceipt(result.id);}),true,data.paused)));
      if(data.paused) content.push(text('Dispatch is stopped. Use Resume dispatch to allow a check.',true));
      content.push(modelControls(),nightControls());
    }
  }else if(room==='outbox'){
    content.push(title('Customer Service'),text('Outbox receipts are local and persist after closing the app.',true));
    if(!data.receipts.length){content.push(text('The Outbox is empty.'),button('Go to Arcade QA',()=>go('arcade')));}
    else if(!receipt){
      content.push(button('Open latest receipt',()=>act(()=>showReceipt(data.receipts[0].id)),true));
      for(const item of data.receipts.slice(1,5)) content.push(button('Open receipt #'+item.id,()=>act(()=>showReceipt(item.id))));
    }else{
      const r=receipt;
      content.push(receiptOptions(),node('h3',asText(r.status)),node('p',`#${r.id} · ${projectLabel(r.project)} · ${date(r.created)} · ${r.elapsedMs} ms · $0 cloud`,{class:'small muted'}),
        checklist([[r.before.some((x)=>!x.exists)?'done':'pending','Broken link found'],
          [r.patch?'done':r.status==='choice'?'waiting':'pending','Patch prepared'],
          [r.after?.length&&r.after.every((x)=>x.exists)?'done':'pending','Draft link verified'],
          ['done','Receipt saved']]),
        evidence('Original check',r.before));
      content.push(text(receiptMode[r.mode]||'Offline check',true));
      if(r.note)content.push(text(r.note));
      if(r.model)content.push(text(`${r.model.model} · input tokens ${r.model.promptTokens??'unreported'} · output tokens ${r.model.outputTokens??'unreported'}`,true));
      if(r.after) content.push(evidence('Draft check',r.after));
      if(r.status==='choice'){
        const follow=data.receipts.find((item)=>item.parent===r.id);
        content.push(text(follow?'A guide choice is already on file.':'More than one guide fits. No patch was prepared. Choose the intended target.'));
        if(follow) content.push(button('Open follow-up receipt #'+follow.id,()=>act(()=>showReceipt(follow.id)),true));
        else for(const guide of r.candidates) content.push(row(button('Use '+guide,()=>act(async()=>{const next=await call('choose',r.id,guide); await refresh(); await showReceipt(next.id);}),false,data.paused)));
      }
      if(r.status==='blocked') content.push(text('Expected one missing link and a matching start guide. No patch was prepared.'));
      if(r.patch){
        const share=node('div');
        if(data.worldId)content.push(row(button('Prepare cross-world summary',()=>sourceShare(share,r).catch(e=>say(e.message)))),share,
          sealedReceiptSource({call,node,button,box,text,say},r));
        content.push(button('Check evidence through local MCP',()=>act(async()=>{
          const proof=await call('mcpEvidence',r.id,true);
          say('MCP confirmed: '+proof.brokenBefore+' missing before · '+proof.checkedAfter+' verified after.');
        }),false,data.paused));
        content.push(text('The proposed copy passed. The original files were not changed.'),node('pre',r.patch,{id:'patch'}),
          button('Export patch…',()=>act(async()=>{if(await call('export',r.id)) say('Patch exported.'); else say('Export cancelled.');}),true),
          text('Optional: use local Git to apply the snapshot patch in a disposable worktree. The original is untouched and the scratch folder is removed.',true),
          button('Approve Git worktree check',()=>act(async()=>{receipt=await call('worktree',r.id,true);say('Verified in a disposable worktree.');}),false,data.paused));
        if(r.worktree) content.push(box(text('Git worktree verified · only '+r.worktree.changedPaths.join(', ')+' changed'),text('Temporary checkout cleaned up.',true)));
      }
    }
  }else if(room==='passage'){
    content.push(title('Passage Gate'),wings.element,construction.element);
  }else{
    content.push(title(ROOMS[room]?.label||'Mall wing'),text('Furniture is scenery and does not grant new permissions.',true),
      row(button('Open this room’s layout editor',()=>openPanel('layout'))));
    if(room==='archive')content.push(text('The file stacks hold the colony’s memory: what agents may recall, where each note came from, and every earlier version.',true),
      row(button('Open the memory archive',()=>openPanel('memory'),true)));
    if(room==='transit')content.push(row(button('Walk to Passage Gate',()=>travel(ROOMS.passage.at,'passage')),
      button('Open World Directory',()=>openPanel('worlds'),true)));
  }
  panel.replaceChildren(...content);
}
$('colony-open')?.addEventListener('click',()=>openPanel('colony'));
$('command-open')?.addEventListener('click',()=>openPanel('command'));
stop.addEventListener('click',async()=>{
  try{
    const pausing=!data.paused;
    await call('pause',pausing); await refresh(); render(); focusTitle();
    say(pausing?'Dispatch stopped. In-flight local inference was asked to stop.':'Dispatch resumed.');
  }catch(error){say(error.message);}
});
function modelControls(){
  const items=[node('h3','Local model · optional'),text('Only the missing filename, nearby sample guide filenames, and their first lines go to Ollama at 127.0.0.1. No project shell, cloud-model fallback, or file writes.',true)];
  items.push(button('Find installed models',()=>act(async()=>{
    models=await call('models',true);
    modelName=models.some((x)=>x.name===modelName)?modelName:(models[0]?.name??'');
    say(models.length?'Local model list loaded.':'No eligible local model is installed.');
  }),false,data.paused));
  if(models.length){
    const selection=node('select',null,{'aria-label':'Installed local model'});
    for(const m of models)selection.append(node('option',m.name,{value:m.name,selected:m.name===modelName}));
    selection.addEventListener('change',()=>{modelName=selection.value;});
    const guard=node('input',null,{type:'checkbox',id:'cloud-off',checked:cloudDisabled});
    const guardLabel=node('label',' I disabled Ollama cloud features.',{for:'cloud-off'}); guardLabel.prepend(guard);
    const run=button('Approve and run local model',()=>act(async()=>{
      say('Waiting for the local model. Use Stop All to cancel.');
      const r=await call('runModel',selected,{model:modelName,approved:true,cloudDisabled});
      await refresh(); await showReceipt(r.id);
    }),true,data.paused||!cloudDisabled);
    guard.addEventListener('change',()=>{cloudDisabled=guard.checked;run.disabled=data.paused||!cloudDisabled;});
    items.push(row(selection),guardLabel,row(run));
  }
  return box(...items);
}
function nightControls(){
  const field=node('input',null,{type:'datetime-local',id:'night-when','aria-label':'Night Shift start on this computer'});
  field.value=whenValue||localDate();
  field.addEventListener('input',()=>{whenValue=field.value;});
  const schedule=button('Approve one-time Night Shift',()=>act(async()=>{
    const due=new Date(field.value).getTime();
    await call('schedule',selected,{due,approved:true});
    say('One-time offline check queued. Keep this application open.');
  }),true,data.paused);
  const repeat=node('select',null,{id:'night-repeat','aria-label':'Number of nights in a row'});
  for(let n=2;n<=7;n++)repeat.append(node('option',n+' nights',{value:n}));
  // Only ever switch the wanted option on: assigning false, or a value to the select, is not portable across DOMs.
  for(const option of repeat.children)if(option.value===String(nightCount))option.selected=true;
  const nights=()=>{const n=Number(repeat.value);return Number.isSafeInteger(n)?n:nightCount;};
  repeat.addEventListener('change',()=>{nightCount=nights();});
  const series=button('Approve nightly Night Shift series',()=>act(async()=>{
    const due=new Date(field.value).getTime(), count=nights();
    await call('schedule',selected,{due,approved:true,nights:count});
    say('Nightly series queued: '+count+' nights at this local time. Keep this application open.');
  }),false,data.paused);
  const items=[node('h3','Night Shift · offline only'),text('Runs one check on the unchanged sample at the chosen local time. Keep the app open. If it reopens after the 15-minute dispatch window, the job is marked missed. No model, shell or network.',true),row(field,schedule),
    text('Nightly series: one approval queues that same check at this local time for 2 to 7 nights in a row. Each night stands alone and runs only if the sample is still unchanged; a night that is missed, blocked or cancelled never touches the others. Nothing here wakes or starts the app.',true),row(repeat,series)];
  const mine=data.jobs.filter((j)=>j.project===selected);
  // Queued shifts come first, soonest first, and all of them: nothing waits to run out of sight. Recent history follows.
  const waiting=mine.filter((j)=>j.status==='queued').sort((a,b)=>a.due-b.due||a.id-b.id);
  const lastQueued=new Map(waiting.filter((j)=>j.series!=null).map((j)=>[j.series,j.id]));
  for(const job of [...waiting,...mine.filter((j)=>j.status!=='queued').slice(0,6)]){
    const place=job.series!=null?` · nightly series #${job.series}, night ${job.night} of ${job.nights}`:'';
    items.push(text(`#${job.id} · ${date(job.due)} · ${jobText[job.status]}${place}${job.reason?' · '+job.reason:''}`));
    if(job.status==='queued')items.push(button('Cancel shift #'+job.id,()=>act(async()=>{await call('cancelJob',job.id);say('Scheduled shift cancelled.');})));
    if(job.receipt)items.push(button('Open scheduled receipt #'+job.receipt,()=>act(()=>showReceipt(job.receipt))));
    if(job.status==='queued'&&lastQueued.get(job.series)===job.id)items.push(button('Cancel nightly series #'+job.series,()=>act(async()=>{
      const count=await call('cancelSeries',job.series);
      say(count+' queued night'+(count===1?'':'s')+' of the series cancelled.');
    })));
  }
  return box(...items);
}
// Harness events arrive as they happen. Redraw the crew from recorded state (a few at a time), and
// an open Command Mode unless the user is typing in it.
let harnessPending=null;
const editingIn=(el)=>{const a=document.activeElement;return !!a&&el.contains(a)&&/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName);};
window.mall?.onHarness?.((message)=>{
  if(!message||message.worldId!==data.worldId||harnessPending)return;
  harnessPending=setTimeout(async()=>{
    harnessPending=null;
    if(busy)return;
    const d=data, project=selected;
    try{
      const crew=await crewFor(project);
      if(data!==d||selected!==project||busy)return;
      data.crew=crew;renderShell();renderMap();
      if((overlay==='command'||overlay==='automation')&&!editingIn(panel))render();
    }catch{}
  },250);
  harnessPending?.unref?.();
});
window.mall?.onUpdate?.(async(note)=>{
  if(note){delayMessage=note;say(note);}
  if(busy)return;
  try{await refresh();render();if(delayMessage)say(delayMessage);}catch(e){say(e.message);}
});
const keys={w:[0,-1],ArrowUp:[0,-1],a:[-1,0],ArrowLeft:[-1,0],s:[0,1],ArrowDown:[0,1],d:[1,0],ArrowRight:[1,0]};
window.addEventListener('keydown',(e)=>{
  if(e.altKey||e.ctrlKey||e.metaKey) return;
  const m=keys[e.key]??keys[e.key?.toLowerCase()];
  if(m){
    if(takesKeys(e.target)) return;
    e.preventDefault(); step(...m);
  }else if(e.key?.toLowerCase()==='e'&&!isControl(e.target)){
    const local=Object.keys(ROOMS).find((id)=>ROOMS[id].at.join(':')===pos.join(':'));
    const at=locate(...pos);
    if(local) go(local);
    else if(at&&!at.hub&&!at.hood&&at.x===NOOK[0]&&at.y===NOOK[1]) $('expedition-prop')?.focus();
    else say(at?.hood?'The Crew Neighborhood has no rooms to enter. Click a crew member to talk.':at?'Stand on a gold ring to furnish this wing, or walk on through a gate.':'Walk to a room marker or use the directory.');
  }else if(e.key?.toLowerCase()==='m'&&!isControl(e.target)){
    say(toggleMinimap(picture)?'Station map shown.':'Station map hidden.');
  }
});
try { await refresh(); render(); }
catch(err){ say(window.mall?err.message:'Start the desktop app with npm start or the Windows launcher.'); }
