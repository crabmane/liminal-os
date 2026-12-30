import { researchPanel } from './research-panel.mjs';
import { expansionPanel } from './expansion-panel.mjs';
import { createMap3d } from './map3d/view.mjs';
import { ROOMS, drawMap, stationWorld, toggleMinimap, viewMap, fitMap, describeTile, crewTile, still } from './map.mjs';
import { DISTRICTS, district as findDistrict, districtOf, drawColony, viewColony, neighbour, routesFrom, COLONY_ZOOM, LAYERS, GATES, BRIDGES, ROUTES, crewTitle, crewTone, planRide, rideCard, moveTrain } from './colony-map.mjs';
import { workflowPanel } from './workflow-panel.mjs';
import { graphPanel } from './graph-panel.mjs';
import { staffPanel, avatar } from './staff-panel.mjs';
import { hrPanel } from './hr-panel.mjs';
import { hqPanel } from './hq-panel.mjs';
import { academyPanel } from './academy-panel.mjs';
import { libraryPanel } from './library-panel.mjs';
import { planningPanel } from './planning-panel.mjs';
import { approvalsPanel } from './approvals-panel.mjs';
import { modelsPanel } from './models-panel.mjs';
import { crmPanel } from './crm-panel.mjs';
import { ledgerPanel } from './ledger-panel.mjs';
import { campaignsPanel } from './campaigns-panel.mjs';
import { sitesPanel } from './sites-panel.mjs';
import { studioPanel } from './studio-panel.mjs';
import { commsPanel } from './comms-panel.mjs';
import { treasuryPanel } from './treasury-panel.mjs';
import { colonyPanel, swatch } from './colony-panel.mjs';
import { chatPanel, chatWith } from './chat-panel.mjs';
import { commandPanel, openCommand, focusProject } from './command-panel.mjs';
import { fill, typingIn, readingIn, showsOnce } from './mount.mjs';
import { crewPanel, jobLine } from './crew-panel.mjs';
import { casePanel, startScene } from './case-panel.mjs';
import { routineFor } from './crew-routines.mjs';
import { memoryPanel } from './memory-panel.mjs';
import { officePanel } from './office-panel.mjs';
import { stationFinder } from './station-finder.mjs';
import { desktopPanel } from './desktop-panel.mjs';
import { updatePanel } from './update-panel.mjs';
import { panelCaptions } from './panels.mjs';
import { automationPanel } from './automation-panel.mjs';
import { labPanel } from './lab-panel.mjs';
import { marketPanel, applyTheme } from './market-panel.mjs';
import { relayPanel } from './relay-panel.mjs';
import { retroWorkspace } from './retro-workspace.mjs';
import { weatherDesk } from './weather.mjs';
import { settingsPanel } from './settings-panel.mjs';
import { idleCourt } from './idle-court.mjs';
import { createArrival } from './cinematic.mjs';
import { applyDisplay, currentDisplay, currentSky, updateLighting, playCue, cueFor } from './comfort.mjs';
import { constructionBox } from './construction.mjs';
import { serverPanel } from './server-panel.mjs';
import { maintenancePanel } from './maintenance-panel.mjs';
import { timeMachinePanel } from './time-machine-panel.mjs';
import { securityPanel } from './security-panel.mjs';
import { avatarSprite } from './sprites.mjs';
import { NOOK } from './expedition.mjs';
import { locate, HOME, VIEW, iso, inAtrium, clampZoom, panBy } from './world.mjs';
import { wingConsole } from './wing-console.mjs';
import { layoutPanel } from './layout-panel.mjs';
import { ecosystemPanel } from './ecosystem-panel.mjs';
import { mountWorlds } from './worlds-panel.mjs';
import { sealedReceiptSource,sealedReceiptInbox } from './sealed-receipt-panel.mjs';
import { scoutPanel } from './scout-panel.mjs';
import { cityView } from './city/view.mjs';
import { cityPanel } from './city/panel.mjs';
import { stationPanel } from './station-panel.mjs';
import { homeView } from './home/view.mjs';
import { holdOf } from '../core/hold.mjs';
import { homePanel } from './home/panel.mjs';

const $ = (id) => document.getElementById(id);
const rawCall = (name,...args) => window.mall.scopedCall && data.worldId &&
    !['summary','worldsList','worldsCreate','worldsSwitch','worldsArchive','worldsRestore'].includes(name)
  ?window.mall.scopedCall(data.worldId,name,...args):window.mall.call(name,...args);
// Only calls that do real work light the run lamp: a check, a model run, a guide choice, a worktree or worker check, a crew chat reply.
const RUN_CALLS=new Set(['run','runModel','choose','worktree','mcpEvidence','workerCheck','crewChat']);
let live=0, desktopPins=[], scoutScopeEpoch=0;
async function call(name,...args){
  // Revoke the previous Scout controls before an accepted or refused
  // lifecycle request can replace or clear their world-local state.
  if(['pause','worldsSwitch','worldsArchive'].includes(name))scoutScopeEpoch++;
  if(name==='displayGet'||name==='displaySet'){
    const view=await rawCall(name,...args);
    desktopPins=Array.isArray(view?.prefs?.desktopPins)?view.prefs.desktopPins:[];
    // The settings page applies what it saved; the map then follows the choice.
    if(name==='displaySet')queueMicrotask(()=>queueMicrotask(()=>syncMap3d()));
    return view;
  }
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
// Map keys mean nothing to a button, so a click on one never leaves the camera or cursor stuck.
const takesKeys = (el) => isControl(el) && !el.closest('button');
let data = { projects:[], receipts:[], events:[], jobs:[], paused:false, hold:holdOf() };
let screensaver, retro;
const arrival = createArrival({ call, summary: () => data, openPanel, render: () => render(), say });
let models=[], modelName='', cloudDisabled=false, whenValue='', nightCount=5, delayMessage='';
function localDate(mins=2){
  const d=new Date(Date.now()+mins*60000);
  return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
}
let expansion=null, overlay=null, mount=null, workerResult=null;
let station=null, nooks=new Map(), wings=null, buildings=new Map(), construction=null, harnessView=null; // + buildings in the open world, last harness state // the open world, the nooks read so far, the Passage Gate console
let room='atrium', pos=[...ROOMS.atrium.at], selected=null, receipt=null, moving=0, busy=false;
// The overseer camera (a focus tile and a zoom) and the colonist picked for the inspect card.
// `pos` is the selected tile: the cursor on the map and the tile the inspect card describes.
let view={focus:[...HOME],zoom:1}, picked=null;
// Two levels of one map. 'colony' is the whole Dream Colony, twelve districts from above;
// 'local' is the walkable floor: the atrium, the Crew Neighborhood and the generated wings.
let mode='colony', chosen='nexus', cview={x:0,y:0,zoom:1}, cfit=null;
// Which system layers the colony map draws. The service deck starts off so the first view stays clear.
const layers=new Set(['concourse','transit','hidden']);
const HOME_DISTRICT={atrium:'nexus',shop:'mall',outbox:'mall',arcade:'engineering',archive:'archive',garden:'botanical',residence:'residential',transit:'hypernet',passage:'backrooms'};
const HOOD_DOOR=[8,13];
// The Infinite City: a 3D view over the map area. It opens the same panels as everything else.
const cityDesk=$('city-layer')?cityView({layer:$('city-layer'),call,say,saidAgo:()=>performance.now()-(say.at??-Infinity),world:()=>data?.worldId??null,sky:currentSky,display:currentDisplay,hasPanel:(id)=>hasPanel(id),open:(id,arg)=>openCityApp(id,arg),finder:()=>finder.open(),
  covered:()=>!!homeDesk?.active()||!!$('idle-court')?.open,controllerActivity:()=>homeDesk?.active() ? true : screensaver?.controllerActivity() ?? false,
  room:(id)=>{cityDesk.close();enterPlace(id);},closed:()=>{$('city-open')?.setAttribute('aria-pressed','false');}}):null;
// A city building opens a panel the same way a district does; an expansion gate also says which side.
function openCityApp(id,arg=null){
  if(id==='home'&&homeDesk){void enterHome();return;} // a home is walked into, not read about
  if(id==='expansion'){const g=GATES.find((x)=>x.side===arg)??GATES[0];expansion={side:g.side,station:g.from};}
  openPanel(id);
}
$('city-open')?.addEventListener('click',()=>{const on=!cityDesk?.active();$('city-open').setAttribute('aria-pressed',String(on));void cityDesk?.toggle();});
// The owner's own room. It covers the station below the mast; the mast, with its Stop button, stays.
const homeDesk=$('home-layer')?homeView({layer:$('home-layer'),call,say,still,covered:()=>!!$('idle-court')?.open,hasPanel:(id)=>hasPanel(id),open:(id)=>openPanel(id),
  data:()=>({worldId:data?.worldId??null,worldLabel:$('world-context')?.textContent??'',projectId:selected,projects:data?.projects??[],crew:data?.crew??[],paused:!!data?.paused,hold:data?.hold,receipts:data?.receipts??[],jobs:data?.jobs??[]}),
  closed:()=>{coverStation(false);$('home-open')?.setAttribute('aria-pressed','false');}}):null;
// What lies under the room cannot be reached while it is open.
function coverStation(on){for(const part of $('home-layer')?.parentElement?.children??[])if(part!==$('home-layer')){if(on)part.setAttribute('inert','');else part.removeAttribute('inert');}}
function enterHome(where={}){coverStation(true);$('home-open')?.setAttribute('aria-pressed','true');return homeDesk?.show(where);}
$('home-open')?.addEventListener('click',()=>{if(homeDesk?.active())homeDesk.close();else void enterHome();});
const near=(a,b,r)=>Math.abs(a[0]-b[0])<=r&&Math.abs(a[1]-b[1])<=r;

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
// The district quick reference: the colony map's directory, one button per district.
const strip={};
for(const d of DISTRICTS){
  const b=button(d.n+' '+d.short.toLowerCase().replace(/\b\w/g,(c)=>c.toUpperCase()),()=>{showDesk();chooseDistrict(d.id,true);focusTitle();});
  b.dataset.district=d.id;b.style?.setProperty?.('--district',d.color);
  $('district-strip')?.append(b);strip[d.id]=b;
}
const RUN_LABEL={idle:'IDLE',running:'RUN IN PROGRESS',paused:'DISPATCH STOPPED',held:'HELD BY SAFE MODE',queued:'NIGHT SHIFT QUEUED'};
// Safe mode holds every run, but Stop All stays a saved choice of its own, so the two are never said as one.
const stopped=()=>!!(data.safe?data.stopped:data.paused);
function renderRunState(){
  const lamp=$('run-state');if(!lamp)return;
  const queued=(data.jobs??[]).filter((j)=>j.status==='queued').length;
  const agentsBusy=(data.crew??[]).some((m)=>m.agent&&m.status==='active'); // a Command Mode agent mid-step is real work
  const state=live||agentsBusy?'running':stopped()?'paused':data.paused?'held':queued?'queued':'idle';
  lamp.dataset.state=state;$('run-label').textContent=RUN_LABEL[state];
}
const EVENT_NAMES={'storefront.claimed':'Storefront claimed','check.review':'Patch verified','check.choice':'Waiting for a guide choice','check.blocked':'Check blocked','dispatch.paused':'Dispatch stopped','dispatch.resumed':'Dispatch resumed',
  'night.queued':'Night Shift queued','night.series.queued':'Nightly series queued','night.cancelled':'Night Shift cancelled','night.series.cancelled':'Nightly series cancelled',
  'night.finished':'Night Shift receipt ready','night.missed':'Night Shift window closed','night.blocked':'Night Shift blocked'};
const clock=(x)=>{const d=new Date(x);return isNaN(d)?'':d.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});};
// The roster, standings, log and status bar only ever show recorded kernel state.
// What the roster last drew. An update that changes none of it leaves the rows as they are, so
// whatever holds the keyboard there keeps it.
let rosterDrawn=null;
function renderShell(){
  renderRunState();
  const crew=data.crew??[], roster=$('crew-roster'), board=$('leaderboard'), log=$('comms-log');
  const drawn=JSON.stringify([picked,selected,crew]);
  if(roster&&drawn!==rosterDrawn){
    rosterDrawn=drawn;
    finder.refresh();
    // Rebuilt rows are new elements. The row, or its button, that held the keyboard holds it again.
    const on=document.activeElement, was=on&&roster.contains(on)?on.closest?.('li[data-member]'):null;
    const held=was?{id:was.dataset.member,button:on!==was}:null;
    roster.replaceChildren();
    if(!crew.length)roster.append(node('li',selected?'No crew yet. Hire staff in Staff Tower.':'Claim a storefront, then hire crew in Staff Tower.',{class:'muted'}));
    for(const m of crew){
      const li=node('li',null,{'data-status':m.status,'data-member':m.id,class:m.id===picked?'picked':null,tabindex:'0','aria-label':'Inspect '+m.label});
      li.addEventListener('click',(e)=>{if(!e.target?.closest?.('button'))pickCrew(m.id,true);});
      li.addEventListener('keydown',(e)=>{if((e.key==='Enter'||e.key===' ')&&e.target===li){e.preventDefault();pickCrew(m.id,true);}});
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
    if(held){
      const again=[...roster.children].find((li)=>li.dataset?.member===held.id);
      (held.button?again?.querySelector('.talk'):again)?.focus({preventScroll:true});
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
  set('hud-dispatch',stopped()?'DISPATCH STOPPED':data.paused?'HELD BY SAFE MODE':'DISPATCH ON');
  set('hud-receipts','RECEIPTS '+data.receipts.length);
  set('hud-shifts','NIGHT SHIFTS QUEUED '+(data.jobs??[]).filter((j)=>j.status==='queued').length);
  set('hud-crew','CREW '+crew.length);
  const c=data.colony;
  set('colony-stats',c?'Tick '+c.tick+' · rations '+c.resources.rations+' · power '+c.resources.power+' · parts '+c.resources.parts:selected?'No colony yet.':'Claim a storefront to found a colony.');
}
const clockDocument=document;
const court=$('idle-court');
const covered=()=>currentDisplay().lowPower && (clockDocument.hidden || court?.open);
const weather = weatherDesk(clockDocument, call);
$('sky-badge')?.addEventListener('click',()=>openPanel('settings'));
let ticker;
function tick(){
  // A renderer that has been replaced must not leave a clock callback behind.
  if(globalThis.document!==clockDocument){clearInterval(ticker);return;}
  weather.tick(Date.now());
  // Keep the saver responsive to approvals even while the clock is covered.
  if(covered()){screensaver?.tick();return;}
  // Read the wall clock every time, rather than counting seconds, so resume and clock changes
  // cannot leave the display running on an old time. Use the same sample for light and the clock.
  const now=new Date(), el=$('station-clock-value');
  if(el){
    const local=now.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit',second:'2-digit'});
    if(el.textContent!==local)el.textContent=local;
  }
  updateLighting(now);
  screensaver?.tick();
}
tick();ticker=setInterval(tick,1000);ticker?.unref?.();
window.addEventListener('focus',tick);
clockDocument.addEventListener('visibilitychange',()=>{if(!clockDocument.hidden)resumeDesk();});
court?.addEventListener('close',()=>{if(currentDisplay().lowPower)resumeDesk();});
// say.at is when the notice line last changed: a part that speaks unasked (the city's hint to a slow
// device) waits for a quiet moment instead of replacing what an action just said.
function say(msg=''){ notes.textContent=msg; say.at=performance.now(); }
async function refresh(){
  const prior=data.worldId, priorPaused=data.paused;
  data=await call('summary');
  if(prior && (prior!==data.worldId||priorPaused!==data.paused))scoutScopeEpoch++;
  data.hold??=holdOf({safe:data.safe,stopped:data.safe?data.stopped:data.paused});
  // Safe mode is said across the top for as long as it lasts.
  const bar=$('safe-bar');
  if(bar){bar.hidden=!data.safe;bar.textContent=data.safe?'SAFE MODE · agents, schedules, plugins and links are off until you restart':'';}
  if(prior && prior!==data.worldId){
    finder.forget();
    expansion=null; if(overlay==='expansion')overlay=null;
    receipt=null; selected=null; workerResult=null; moving++;room='atrium';pos=[...ROOMS.atrium.at]; whenValue='';modelName='';models=[];
  }
  if(!data.projects.some((p)=>p.id===selected)) selected=data.projects[0]?.id??null;
  data.crew=await crewFor(selected);
  data.casebook=await caseFor();
  try{data.research=await call('researchList');}catch{data.research=[];}
  void cityDesk?.refresh();
  void homeDesk?.refresh();
}
// The optional case is fiction kept in the colony save; if it cannot load, nothing else changes.
async function caseFor(){
  try{return await call('caseBook');}catch{return null;}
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
    applyTheme(h.plugins?.theme??null);
    const hour=new Date().getHours();
    return h.agents.map((a)=>{
      const status=AGENT_STATUS[a.state]??'idle', mine=h.tasks.filter((t)=>t.agentId===a.id), job=mine.find((t)=>!['done','failed','cancelled'].includes(t.status));
      return {id:'h:'+a.id,agentId:a.id,agent:true,label:a.name,role:PROFESSION_ROLE[a.profession]??'Builder',profession:a.profession,
        status,state:a.state,scripted:a.scripted,avatar:a.avatar,color:a.avatar.outfit,
        done:mine.filter((t)=>t.status==='done').length,job:job?{title:job.title,status:job.status}:null,
        // Off duty is a simulation over the device clock. It is drawn only while nothing is open and is never read when work starts.
        ...(status==='idle'&&!job?{offDuty:routineFor({name:a.name,profession:a.profession},hour)}:{})};
    });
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
let refreshOwed=false;
function resumeDesk(){
  tick();
  if(refreshOwed&&!covered())pollColony();
}
function pollColony(){
  if(globalThis.document!==clockDocument){clearInterval(colonyTimer);return;}
  if(!selected||busy||overlay)return;
  // Only the periodic view refresh can wait. Leave harness events and jobs alone.
  refreshOwed=!!covered();
  if(refreshOwed)return;
  const d=data, project=selected;
  crewFor(project).then((crew)=>{
    if(globalThis.document!==clockDocument||data!==d||selected!==project||busy||overlay)return;
    if(covered()){refreshOwed=true;return;}
    data.crew=crew;renderShell();renderMap();
  }).catch(()=>{});
}
const colonyTimer=setInterval(pollColony,15000);colonyTimer?.unref?.();
function focusTitle(){ panel.querySelector('h2')?.focus(); }
async function act(fn,scope=null){
  const current=scope?.current??(()=>true);
  if(busy||!current()) return;
  busy=true;
  let checking=false;
  const verify=async()=>{
    checking=true;
    await refresh();
    if(current())return true;
    // A world/Stop change that arrived while busy has now been observed.
    // Show that fresh summary, never an old action's notice or focus.
    if(scope?.refreshChanged?.())render();
    return false;
  };
  try {
    say(''); await fn();
    if(!current()||!await verify())return;
    scope?.publish?.();
    render(); focusTitle();
  }catch(err){
    if(!current())return;
    // A scoped action error may also arrive after an unseen world change.
    // Verify the fresh summary before publishing even a failure message.
    if(scope?.current){
      const failedCheck=()=>{if(current())say('Could not verify the Scout selection. Reopen Scout tools.');};
      if(checking){failedCheck();return;}
      try{if(!await verify())return;}catch{failedCheck();return;}
    }
    // The studio keeps typed drafts and redraws their current status after a refusal.
    if(scope?.redraw)try { await refresh(); render(); focusTitle(); } catch { /* keep the original refusal */ }
    if(current())say(err.message);
  }
  finally { busy=false; }
}
function go(id,arrival=ROOMS[id].at){
  overlay=null;mode='local';
  moving++; room=id; pos=[...arrival]; picked=null; say('');
  showDesk();
  if(inAtrium(...pos)&&!near(view.focus,HOME,9))view={focus:[...HOME],zoom:view.zoom};
  render();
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
// Selecting a tile out past the atrium opens the Passage Gate console; the selection is never moved for it.
function arrive(){
  if(room!=='passage'&&!overlay&&locate(...pos)){room='passage';say('');render();}
  else renderMap();
}
// One tile in a direction, for the arrow keys and the wing console's buttons. The camera follows
// once the cursor nears the edge of the view.
function step(dx,dy){
  const next=[pos[0]+dx,pos[1]+dy];
  if(!world().walkable(...next))return;
  moving++;pos=next;picked=null;follow();arrive();
}
// The part of the map that no window covers, in drawing units, or null before the page is laid out.
function openArea(){
  const r=picture.getBoundingClientRect?.(), vb=picture.viewBox?.baseVal;
  if(!r?.width||!r?.height||!vb?.width)return null;
  let {left,right,top,bottom}=r;
  const edge=(id,side)=>{const el=$(id);if(!el||el.classList.contains('collapsed'))return null;const b=el.getBoundingClientRect?.();return b?.width?b[side]:null;};
  const desk=edge('desk','left'), dock=edge('overview','right'), bar=document.querySelector('.tabbar')?.getBoundingClientRect?.();
  if(desk!=null)right=Math.min(right,desk);
  if(dock!=null)left=Math.max(left,dock);
  if(bar?.height)bottom=Math.min(bottom,bar.top);
  const k=vb.width/r.width;
  return right-left<80||bottom-top<80?null:{x0:vb.x+(left-r.left)*k,x1:vb.x+(right-r.left)*k,y0:vb.y+(top-r.top)*k,y1:vb.y+(bottom-r.top)*k};
}
// Keep the cursor where it can be seen: once it nears the edge of the open part of the map, the
// camera recentres on it there.
function follow(){
  const [a,b]=iso(pos[0]+.5,pos[1]+.5), [c,d]=iso(...view.focus), z=clampZoom(view.zoom);
  const x=VIEW[0]/2+(a-c)*z, y=VIEW[1]/2+(b-d)*z, o=openArea();
  if(!o){
    if(Math.abs(x-VIEW[0]/2)>VIEW[0]*.32||Math.abs(y-VIEW[1]/2)>VIEW[1]*.3)view={focus:[pos[0]+.5,pos[1]+.5],zoom:view.zoom};
    return;
  }
  const mx=Math.min(84,(o.x1-o.x0)/4), my=Math.min(56,(o.y1-o.y0)/4);
  if(x>o.x0+mx&&x<o.x1-mx&&y>o.y0+my&&y<o.y1-my)return;
  view={focus:panBy([pos[0]+.5,pos[1]+.5],(o.x0+o.x1)/2-VIEW[0]/2,(o.y0+o.y1)/2-VIEW[1]/2,z),zoom:view.zoom};
}
// A click on the map selects: a tile shows its inspect card; a room's sign or the gate goes in.
function select(to,id){
  if(!id&&!world().walkable(...to))return;
  moving++;pos=[...to];picked=null;
  if(id){go(id,to);return;}
  arrive();
}
function pickCrew(id,center=false){
  picked=id;
  const at=center&&mode!=='colony'&&crewTile(picture,id);
  if(at)view={focus:[at[0]+.5,at[1]+.5],zoom:view.zoom};
  renderMap();renderShell();
}
function pan(dx,dy){view={focus:panBy(view.focus,dx,dy,view.zoom),zoom:view.zoom};viewMap(picture,view);}
// Zoom about a point of the picture (viewBox units), keeping the tile under it in place.
function zoomBy(f,px=VIEW[0]/2,py=VIEW[1]/2){
  const z=clampZoom(view.zoom), z2=clampZoom(z*f);
  if(z2===z)return;
  const k=1/z-1/z2;
  view={focus:panBy(view.focus,-(px-VIEW[0]/2)*k,-(py-VIEW[1]/2)*k,1),zoom:z2};
  viewMap(picture,view);
}
const put=(id,value)=>{const el=$(id);if(el&&el.textContent!==value)el.textContent=value;};
// ---- The colony map ----
// What each district's sign says. Every figure is recorded state already loaded for the page;
// a district with no reading says what it is instead of inventing one.
function districtStatus(){
  const h=harnessView, crew=data.crew??[], n=(count,word)=>count+' '+word+(count===1?'':'s'), out={};
  const set=(id,short,long,alert=false)=>{out[id]={short,long,alert};};
  const busy=h?h.agents.filter((a)=>AGENT_STATUS[a.state]==='active').length:0, waiting=(h?.approvals?.length??0)+(h?.proposals??0);
  set('nexus',!h?'command desk':waiting?waiting+' waiting for you':n(h.agents.length,'agent')+' · '+busy+' working',
    h?n(h.agents.length,'agent')+' · '+busy+' working · '+n(waiting,'approval')+' waiting for you':'The agent harness has not reported yet.',waiting>0);
  const p=h?.plugins;
  set('mall',p?n(p.installed,'plugin')+' · '+p.enabled+' on':n(data.projects.length,'storefront'),
    (p?n(p.installed,'plugin')+' installed · '+p.enabled+' on · ':'')+n(data.projects.length,'sample storefront')+' · '+n(data.receipts.length,'receipt'));
  const l=h?.lab;
  set('engineering',l?n(l.repos,'repo')+' · '+n(l.checks,'check'):'test bench',
    l?l.repos+' repositor'+(l.repos===1?'y':'ies')+' · '+n(l.checks,'check')+(l.running?' · '+l.running+' running':''):'The offline test bench is in Arcade QA.');
  set('archive',h&&h.memories!=null?n(h.memories,'memory').replace('memorys','memories'):'colony memory',h&&h.memories!=null?n(h.memories,'memory').replace('memorys','memories')+' in the archive':'Colony memory: search, edit, export.');
  set('observatory','this device','Measured readings from this device only. A reading that is not available shows as unknown.');
  const a=h?.automation, gates=a?.approvals?.length??0;
  set('industrial',!a?'workflows':gates?gates+' waiting for you':n(a.workflows,'workflow')+' · '+a.running+' running',
    a?n(a.workflows,'workflow')+' · '+a.running+' running'+(gates?' · '+gates+' waiting for you':''):'Agent workflows and schedules.',gates>0);
  const home=crew.filter((m)=>districtOf(m)==='residential').length, free=crew.filter((m)=>!m.status||m.status==='idle').length;
  set('residential',crew.length+' crew · '+home+' home',n(crew.length,'crew member')+' · '+free+' with nothing open · '+home+' drawn at home');
  const c=data.colony;
  set('botanical',c?.tick!=null?'simulation · tick '+c.tick:'simulation',
    c?.resources?'Simulation · tick '+c.tick+' · rations '+c.resources.rations+' · power '+c.resources.power+' · parts '+c.resources.parts:'The colony simulation starts with a sample storefront.');
  const queued=(data.jobs??[]).filter((j)=>j.status==='queued').length;
  set('midnight',queued?n(queued,'shift')+' queued':'no shift queued',n(queued,'Night Shift')+' queued · backups and repair in Maintenance');
  const seed=data.layout?.seed||'after-hours';
  set('dreamscape','seed '+seed,'Layout Studio · passage seed '+seed);
  set('backrooms',n(buildings.size,'building'),'Generated wings past the Passage Gate · '+n(buildings.size,'building')+' placed');
  const w=h?.relay;
  set('hypernet',!w?'world gate':w.listening?w.online+' of '+w.enrolled+' online':'link off · '+w.enrolled+' enrolled',
    (w?(w.listening?w.online+' of '+w.enrolled+' workers online':'Worker link off · '+w.enrolled+' enrolled')+' · ':'')+'world: '+(data.worldLabel||'Closing Shift'));
  return out;
}
// The bottom bar is one row on the local floor and two on the colony map; the hint line and the
// inspect card sit just above it, whatever its height.
function measureBar(){
  const bar=document.querySelector('.tabbar'), h=bar?.getBoundingClientRect?.().height;
  if(h)document.documentElement?.style?.setProperty?.('--bar-h',Math.round(h)+'px');
}
// The part of the picture the colony is fitted into: clear of the colonist bar and the hint line.
function colonyArea(){const o=openArea();return o?{x0:o.x0+4,x1:o.x1-4,y0:o.y0+34,y1:o.y1-20}:null;}
function showColony(){const f=viewColony(picture,cview,colonyArea());if(f){cfit=f;cview={x:f.x,y:f.y,zoom:f.zoom};}map3d?.refit();}
// The colony map in 3D (map3d/view.mjs), when the owner has turned it on: a second drawing of the
// same map from the same state. The flat map is drawn underneath either way and is what shows
// whenever the 3D one cannot.
let map3d=null, map3dTrain=null, map3dStatus, map3dNo=null; // map3dNo: why the 3D map is not shown although it was asked for
const map3dOn=()=>!!map3d?.active();
const mapFocus=()=>map3dOn()?map3d.canvas():picture;
const mapHeld=()=>{const a=document.activeElement;return !!a&&(a===picture||a===map3d?.canvas());};
function map3dState(status=districtStatus()){
  return {selected:chosen,status,picked,layers:[...layers],ride:map3dTrain,caseMark:data.casebook?.mark??null,
    crew:(data.crew??[]).map((m)=>({id:m.id,title:crewTitle(m),district:districtOf(m),color:crewTone(m),status:m.status??null}))};
}
// held: whether the map had the keyboard. Whichever map is showing afterwards then has it.
function syncMap3d(status,held=mapHeld()){
  const wants=mode==='colony'&&currentDisplay().map==='3d'&&!currentDisplay().lowPower;
  if(wants&&!map3dOn()&&!map3dNo){
    map3d??=createMap3d({layer:document.querySelector('.canvas'),display:currentDisplay,still:()=>still()||currentDisplay().effects==='balanced',
      wanted:()=>mode==='colony'&&!cityDesk?.active()&&!homeDesk?.active()&&!retro?.active()&&!court?.open&&!document.hidden,
      area:()=>{const o=colonyArea(),r=picture.getBoundingClientRect?.(),vb=picture.viewBox?.baseVal;if(!o||!r?.width||!vb?.width)return null;
        const k=r.width/vb.width;return {x0:(o.x0-vb.x)*k,x1:(o.x1-vb.x)*k,y0:(o.y0-vb.y)*k,y1:(o.y1-vb.y)*k};},
      on:{district:(id)=>chooseDistrict(id,false,true),enter:(id)=>{if(id!==chosen)chooseDistrict(id);enterDistrict(id);},crew:(id)=>pickCrew(id),
        lost:(why,had)=>{map3dNo=why;syncMap3d(undefined,had);say(why);}}});
    const why=map3d.show();
    if(why){map3dNo=why;say(why);}
  }
  if((!wants||map3dNo)&&map3dOn())map3d.hide();
  if(!wants)map3dNo=null;
  if(map3dOn())map3d.set(map3dState(status));
  if(document.body)document.body.dataset.map3d=map3dOn()?'on':'off';
  if(held&&document.activeElement!==mapFocus())mapFocus().focus?.({preventScroll:true});
  map3dBar();if(mode==='colony')renderMapHint();
}
// The switch, and while the 3D map is up the same moves as its keys, for a hand on a mouse or a screen.
function map3dBar(){
  const bar=$('map3d-bar');if(!bar)return;
  bar.hidden=mode!=='colony';
  const on=map3dOn(), low=!!currentDisplay().lowPower, key=[on,low,bar.hidden].join();
  if(bar.dataset.drawn===key)return;
  bar.dataset.drawn=key;
  const flip=button('3D map',toggleMap3d);flip.id='map3d-toggle';flip.setAttribute('aria-pressed',String(on));flip.disabled=low;
  flip.title=low?'A low-power session keeps the flat map.':on?'Back to the flat map (V)':'See the colony in 3D: turn, tilt and zoom (V)';
  const small=(label,name,fn)=>{const b=button(label,fn);b.setAttribute('aria-label',name);b.title=name;return b;};
  const had=document.activeElement?.closest?.('#map3d-bar')?document.activeElement.id||document.activeElement.getAttribute('aria-label'):null;
  bar.replaceChildren(flip,...(on?[small('⟲','Turn left (Q)',()=>map3d.turn(-.35)),small('⟳','Turn right (R)',()=>map3d.turn(.35)),small('+','Closer (+)',()=>map3d.zoom(1.25)),
    small('−','Farther (−)',()=>map3d.zoom(1/1.25)),small('⌂','Whole colony (H)',()=>{map3d.reset();say('Camera back over the whole colony.');})]:[]));
  if(had)(bar.querySelector('#'+CSS_ID(had))??flip).focus?.();
}
const CSS_ID=(id)=>/^[a-z0-9-]+$/i.test(id)?id:'map3d-toggle';
async function toggleMap3d(){
  if(currentDisplay().lowPower){say('A low-power session keeps the flat map.');return;}
  const on=map3dOn();
  map3dNo=null;
  try{applyDisplay((await call('displaySet',{map:on?'flat':'3d'})).prefs);}catch(e){say(e.message);return;}
  syncMap3d();
  // Open settings show the choice made here: its radio, and which profile now matches.
  for(const input of panel?.querySelectorAll('input[name="display-map"]')??[])input.checked=input.getAttribute('value')===currentDisplay().map;
  panel?.querySelector('[data-setting="profile"]')?.refresh();
  if(map3dOn())say('The colony map is in 3D. Drag to turn it.');
  else if(on)say('The colony map is flat again.');
}
function renderMapHint(){
  put('map-instructions',map3dOn()?'Drag to turn · right-drag or WASD to move · wheel or + / − to zoom · click a district to select it · arrow keys move between districts · E goes in · H whole colony · V flat map'
    :'Click a district to select it · arrow keys move between districts · E goes in · drag or WASD to pan · wheel or + / − to zoom · H whole colony · V 3D map · C local view');
}
function panColony(dx,dy){
  if(map3dOn()){map3d.slide(-dx,-dy);return;}
  cview={...cview,x:cview.x+dx,y:cview.y+dy};showColony();
}
// Zoom about a point of the picture (viewBox units), keeping the district under it in place.
function zoomColony(f,px=null,py=null){
  if(map3dOn()){map3d.zoom(f);return;}
  const z=cview.zoom, z2=Math.max(COLONY_ZOOM.min,Math.min(COLONY_ZOOM.max,z*f));
  if(z2===z||!cfit)return;
  const ax=(px??cfit.cx)-cfit.cx, ay=(py??cfit.cy)-cfit.cy, r=z2/z;
  cview={x:ax-(ax-cview.x)*r,y:ay-(ay-cview.y)*r,zoom:z2};showColony();
}
// A layer switch shows or hides part of the drawing. Nothing real is turned off.
function setLayer(id,on=!layers.has(id)){
  const l=LAYERS.find((x)=>x.id===id);if(!l)return;
  if(on)layers.add(id);else layers.delete(id);
  picture.dataset.layers=LAYERS.filter((l)=>layers.has(l.id)).map((l)=>l.id).join(' ');
  renderWorld();
  if(map3dOn())map3d.set(map3dState(map3dStatus));
  say(l.n+' '+l.name+(on?' shown.':' hidden.'));
}
const LEGEND=[['line','#7fe9ff','Walkway (L1)'],['line','#b98cff','Violet Loop (L2)'],['dash','#d9f6ff','Glass Shuttle (L2)'],['dots','#ffd27a','South lift (L2)'],
  ['dash','#5ce0c6','Service deck (L3): scenery'],['door','#ff9ad5','Door to a hidden room (L4)'],['plot','#b6a8f0','Expansion gate · generated wing'],
  ['pawn','#9ff0b8','Crew member, drawn where their work is'],['alert','#ffcc66','Something is waiting for you']];
function legendMark(kind,color){
  const NS='http://www.w3.org/2000/svg', make=(tag,attrs)=>{const e=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));return e;};
  const svg=make('svg',{viewBox:'0 0 26 10',width:26,height:10,'aria-hidden':'true',class:'swatch','data-swatch':kind});
  if(kind==='line'||kind==='dash'||kind==='dots')svg.append(make('line',{x1:1,y1:5,x2:25,y2:5,stroke:color,'stroke-width':2.4,...(kind==='dash'?{'stroke-dasharray':'7 3'}:kind==='dots'?{'stroke-dasharray':'2 3'}:{})}));
  else if(kind==='door')svg.append(make('rect',{x:9,y:.6,width:8,height:8.8,fill:'#140f2c',stroke:color,'stroke-width':1.2}),make('rect',{x:11,y:2.4,width:4,height:6,fill:color,opacity:.6}));
  else if(kind==='plot')svg.append(make('path',{d:'M13,.8L24,5L13,9.2L2,5Z',fill:color,'fill-opacity':.12,stroke:color,'stroke-width':1,'stroke-dasharray':'3 2'}));
  else if(kind==='pawn')svg.append(make('rect',{x:10.5,y:3.4,width:5,height:6,fill:'#5a86c9'}),make('rect',{x:11,y:.4,width:4,height:3.4,fill:'#f0c8a0'}),make('rect',{x:16,y:.4,width:2.4,height:2.4,fill:color}));
  else svg.append(make('circle',{cx:13,cy:5,r:3.6,fill:color,stroke:'#140f2c','stroke-width':1}));
  return svg;
}
// The colony half of the Overview window: what the map shows, its four layers, a legend and the gates.
function renderWorld(){
  const host=$('colony-overview');if(!host)return;
  if(!host.firstChild){
    const switches=node('div',null,{class:'layer-switches',role:'group','aria-label':'System layers'});
    LAYERS.forEach((l,i)=>{
      const b=button(l.n+' '+l.name,()=>setLayer(l.id)), wrap=node('div',null,{class:'layer'});
      b.dataset.layerSwitch=l.id;b.title='Key '+(i+1);
      wrap.append(b,node('span',l.note));switches.append(wrap);
    });
    const legend=node('ul',null,{class:'world-legend'});
    for(const [kind,color,label] of LEGEND){const li=node('li');li.append(legendMark(kind,color),node("span",label));legend.append(li);}
    const zones=node('ul',null,{class:'world-zones'});
    for(const g of GATES){
      const d=findDistrict(g.from), li=node('li'), b=button(g.side+' gate · '+g.name,()=>{chooseDistrict(g.from,true);focusTitle();});
      b.dataset.gate=g.side;b.title='Beside '+d.n+' '+d.name;
      li.append(b);zones.append(li);
    }
    host.append(node('h3','World overview'),node('ul',null,{class:'world-facts'}),
      node('h3','System layers'),switches,node('p','Keys 1 to 4 switch a layer on the colony map. A switch shows or hides part of the drawing and changes nothing else.',{class:'world-note'}),
      node('h3','Legend'),legend,
      node('h3','Expansion zones'),zones,node('p','Each gate opens a generated wing. Returning to the station never changes a project.',{class:'world-note'}));
  }
  const h=harnessView, crew=data?.crew??[], d=findDistrict(chosen), n=(count,word)=>count+' '+word+(count===1?'':'s');
  const waiting=(h?.approvals?.length??0)+(h?.automation?.approvals?.length??0)+(h?.proposals??0);
  const busy=h?h.agents.filter((a)=>AGENT_STATUS[a.state]==='active').length:0;
  const facts=[DISTRICTS.length+' districts, all open',
    n(BRIDGES.length,'walkway')+' · '+n(ROUTES.rail.length,'rail line')+' · '+n(ROUTES.lift.length,'lift'),
    n(crew.length,'crew member')+(h?' · '+n(h.agents.length,'AI agent')+', '+busy+' working':''),
    waiting?n(waiting,'approval')+' waiting for you':'Nothing is waiting for you',
    'Selected: '+d.n+' '+d.name];
  host.querySelector('.world-facts').replaceChildren(...facts.map((f,i)=>node('li',f,{class:i===3&&waiting?'alert':null})));
  for(const l of LAYERS)host.querySelector('[data-layer-switch="'+l.id+'"]')?.setAttribute('aria-pressed',String(layers.has(l.id)));
}
// Selecting a district never closes a panel that is open; the directory strip and the console do.
// A transit ride (L2): the map's selection travels from one district to another and a car is drawn on
// the line. It is view state only. Nothing goes over the bridge, nothing is saved, and no task waits.
const HOP_MS=1500, DWELL_MS=350, CALM_HOP_MS=700;
const rideClock=()=>globalThis.performance?.now?.()??Date.now();
const stopName=(id)=>{const d=findDistrict(id);return d.n+' '+d.name;};
let ride=null, rideTo=null, rideTimer=null, rideNote=null;
function rideLine(i){
  const hop=ride.hops[i], next=ride.hops[i+1];
  return 'Riding the '+hop.service.name+' from '+stopName(hop.from)+' to '+stopName(hop.to)+'. '+
    (!next?'That is your stop.':next.service!==hop.service?'Change there to the '+next.service.name+'.':'After that: '+stopName(next.to)+'.');
}
function drawTrain(){
  if(!ride||mode!=='colony'){moveTrain(picture,null);trainIn3d(null);return;}
  const e=rideClock()-ride.t0, i=Math.min(ride.hops.length-1,Math.max(0,Math.floor(e/ride.span))), hop=ride.hops[i];
  // With less motion asked for, the car waits at each stop and then stands at the next one.
  const p=ride.calm?0:Math.min(1,Math.max(0,(e-i*ride.span)/HOP_MS));
  const car={service:hop.service,from:hop.from,to:hop.to,p:p*p*(3-2*p),ahead:hop.to};
  moveTrain(picture,car);trainIn3d(car);
}
function trainIn3d(car){map3dTrain=car;if(map3dOn())map3d.set({...map3dState(map3dStatus),ride:car});}
function endRide(){
  if(rideTimer){
    if(ride?.calm)clearTimeout(rideTimer);
    else clearInterval(rideTimer);
  }
  rideTimer=null;ride=null;rideNote=null;moveTrain(picture,null);trainIn3d(null);
}
// A stationary car only changes at a stop. Schedule against the original
// departure so a delayed callback never extends the following leg.
function nextStop(){
  const remaining=ride.t0+(ride.i+1)*ride.span-rideClock();
  rideTimer=setTimeout(tickRide,Math.max(1,Math.ceil(remaining)));
  rideTimer?.unref?.();
}
function tickRide(){
  if(!ride)return;
  if(mode!=='colony'){endRide();return;}
  const i=Math.floor((rideClock()-ride.t0)/ride.span);
  if(i>=ride.hops.length){arriveRide();return;}
  if(i!==ride.i){
    const changed=ride.hops[i].service!==ride.hops[ride.i].service;
    ride.i=i;
    if(rideNote)rideNote.textContent=rideLine(i);
    if(changed)say('Changed to the '+ride.hops[i].service.name+' at '+stopName(ride.hops[i].from)+'.');
  }
  drawTrain();
  if(ride.calm)nextStop();
}
function boardRide(){
  const plan=planRide(chosen,rideTo);
  if(!plan)return;
  endRide();
  const hops=plan.legs.flatMap((leg)=>leg.stops.slice(1).map((to,i)=>({service:leg.service,from:leg.stops[i],to})));
  const calm=still();
  ride={plan,hops,i:0,t0:rideClock(),calm,span:calm?CALM_HOP_MS:HOP_MS+DWELL_MS};
  if(!layers.has('transit'))setLayer('transit',true);
  if(calm)nextStop();
  else {rideTimer=setInterval(tickRide,40);rideTimer?.unref?.();}
  render();
  say('Boarded the '+hops[0].service.name+' at '+stopName(plan.from)+' for '+stopName(plan.to)+'. No task waits for this ride.');
  $('ride-arrive')?.focus?.();
}
function arriveRide(){
  if(!ride)return;
  const {plan}=ride, active=document.activeElement, inCard=!!active&&!!$('ride-card')?.contains?.(active);
  endRide();
  chooseDistrict(plan.to);
  finder.refresh();
  say('Arrived at '+stopName(plan.to)+' after '+plan.stops+(plan.stops===1?' stop.':' stops.'));
  if(inCard&&!overlay)focusTitle();
}
function transitSection(d){
  const out=[node('h3','Transit (L2)')];
  if(ride){
    rideNote=node('p',rideLine(ride.i),{id:'ride-status'});
    const card=box(node('p','Destination: '+stopName(ride.plan.to),{class:'ride-destination'}),rideNote,
      text('The car on the map is this ride. It moves only the map\'s selection: tasks run on and nothing is saved.',true));
    card.id='ride-card';card.dataset.riding='true';
    const arrive=button('Arrive now',arriveRide,true);arrive.id='ride-arrive';
    out.push(card,row(arrive));
    return out;
  }
  if(!rideTo||rideTo===d.id||!findDistrict(rideTo))rideTo=d.id==='nexus'?'hypernet':'nexus';
  const pick=node('select',null,{id:'ride-to'}), card=box();
  card.id='ride-card';
  for(const x of DISTRICTS)if(x.id!==d.id)pick.append(node('option',x.n+' '+x.name,{value:x.id,selected:x.id===rideTo}));
  const fill=()=>{
    const c=rideCard(planRide(d.id,rideTo)), legs=node('ol',null,{class:'routes'});
    for(const leg of c.legs)legs.append(node('li',leg));
    card.replaceChildren(node('p',c.destination,{class:'ride-destination'}),legs,node('p',c.interchange,{class:'ride-interchange'}),text(c.total,true));
  };
  fill();
  pick.addEventListener('change',()=>{if(findDistrict(pick.value)&&pick.value!==d.id){rideTo=pick.value;fill();}});
  const board=button('Board',boardRide,true);board.id='ride-board';
  out.push(text('Every public stop is open. The card shows where a ride ends and its next interchange before you board. A ride moves only this map\'s selection: no task waits for it.',true),
    row(node('label','Ride to',{for:'ride-to'}),pick,board),card);
  return out;
}
// pressed: chosen by a press on the 3D map, where it already is under the pointer.
function chooseDistrict(id,show=false,pressed=false){
  if(!findDistrict(id))return;
  if(id===chosen&&!pressed&&map3dOn())map3d.centre(id);
  const dropped=ride&&id!==chosen?ride.plan.to:null;
  if(dropped)endRide();
  chosen=id;say(dropped?'You got off: the ride to '+stopName(dropped)+' was dropped.':'');
  if(show)overlay=null;
  if(overlay)renderMap();else render();
}
// Stand the cursor on a tile of the local floor that is not a room, such as the Crew Neighborhood.
function visit(to){
  if(!world().walkable(...to))return;
  mode='local';overlay=null;moving++;pos=[...to];picked=null;say('');
  room=locate(...pos)?'passage':'atrium';
  view={focus:[to[0]+.5,to[1]+.5],zoom:view.zoom};
  showDesk();render();focusTitle();
}
function enterPlace(to){if(to==='hood')visit(HOOD_DOOR);else go(to);}
// E on a district goes inside where it has a room, and opens its tool where it does not.
function enterDistrict(id=chosen){
  const d=findDistrict(id);if(!d)return;
  if(d.enter.length)enterPlace(d.enter[0][1]);
  else if(d.tool)openPanel(d.tool[1]);
}
function setMode(next){
  if(mode===next)return;
  mode=next;
  if(next!=='colony')endRide();
  if(next==='colony')chosen=HOME_DISTRICT[room]??chosen;
  render();
  say(next==='colony'?'Colony map: the twelve districts.':'Local view: the floor you can walk.');
}
// The optional case's step at this district, if one waits here. It is fiction: a step changes the
// casebook and nothing else. Replaying closing time at 08 boards the ordinary ride to 12 and opens
// the scene in the casebook, where it can be paused, skipped or replayed.
function caseSection(d){
  const c=data.casebook;
  if(!c||c.shelved)return [];
  const move=c.now.find((m)=>m.at===d.id);
  if(!move)return [];
  const step=(pick)=>()=>act(async()=>{
    const v=await call('caseStep',pick?{do:'act',at:d.id,pick}:{do:'act',at:d.id});
    if(d.id==='botanical'&&v.final==='seen'){
      startScene({calm:still()});
      rideTo='hypernet';boardRide();
      overlay='case';showDesk();
    }
    say(v.said);
  });
  const card=box(node('strong',c.title+' · fiction'),node('span',move.prompt));
  card.id='case-card';
  if(c.ticket==='booth')card.append(node('span',c.booth,{class:'muted'}));
  const picks=move.options?move.options.map((o)=>{const b=button(o.label,step(o.id));b.setAttribute('data-case-pick',o.id);return b;}):[];
  const main=button(move.label,step(),true);main.id='case-act';
  const book=button('Open the casebook',()=>openPanel('case'));book.id='case-open';
  return [node('h3','Case · fiction'),card,row(...(picks.length?picks:[main]),book),
    text('Optional. A step changes only the casebook: no task waits for it, and it can be put away in the casebook.',true)];
}
// From a panel to a district on the colony map.
function goDistrict(id){
  if(!findDistrict(id))return;
  if(mode!=='colony')setMode('colony');
  chooseDistrict(id,true);focusTitle();
}
function districtConsole(){
  const d=findDistrict(chosen), s=districtStatus()[d.id]??{}, here=(data.crew??[]).filter((m)=>districtOf(m)===d.id), r=routesFrom(d.id);
  const name=(id)=>{const x=findDistrict(id);return x.n+' '+x.name;};
  const acts=[];
  if(d.tool)acts.push(button(d.tool[0],()=>openPanel(d.tool[1]),true));
  for(const [label,to] of d.more)acts.push(button(label,()=>openPanel(to)));
  for(const [label,to] of d.enter)acts.push(button('Enter '+label,()=>enterPlace(to),!d.tool));
  const routes=node('ul',null,{class:'routes'});
  routes.append(node('li','On foot: '+r.walk.map(name).join(', ')));
  for(const line of r.rail)routes.append(node('li',line.line.name+': '+line.stops.map(name).join(' and ')));
  if(r.lift.length)routes.append(node('li','South lift: '+r.lift.map(name).join(', ')));
  const walkTo={botanical:'hypernet',hypernet:'botanical'}[d.id];
  if(walkTo&&data.research?.some(p=>p.id==='transit'&&p.kept))
    acts.push(button('Take the garden shortcut',()=>goDistrict(walkTo)));
  if(r.gate){
    routes.append(node('li',r.gate.side+' gate: '+r.gate.name));
    acts.push(button('Enter '+r.gate.name,()=>{expansion={side:r.gate.side,station:d.id};openPanel(r.gate.panel);}));
  }
  const plan=node('dl',null,{class:'plan',id:'district-plan'});
  for(const [k,v] of [['Landmark',d.landmark],['The plan',d.plan],['First bay to fit out',d.bay]])plan.append(node('dt',k),node('dd',v));
  return [title(d.n+' '+d.name),text(d.role),
    box(text(s.long||''),text(here.length?'Drawn here now: '+here.map((m)=>m.label).join(', ')+'.':'No crew are drawn here right now.',true)),
    row(...acts),...caseSection(d),node('h3','District plan'),plan,
    text('From the world design: what this district is for. Only the buttons above work today, and the rest of the plan is not built yet.',true),
    node('h3','Routes from here'),routes,...transitSection(d),
    text('Arrow keys move between districts, E goes in, T goes to the ride picker, and C switches between this colony map and the local view. Crew are drawn by recorded state: at home when nothing is open, otherwise in the district for their work. The drawing changes nothing.',true)];
}
function renderMap(){
  const open=world(), at=locate(...pos);
  drawMap(picture,pos,room,{ shop:!!selected, arcade:!!data.receipts.length, outbox:!!data.receipts.length },(target,id)=>select(target,id),data.layout,data.crew,{world:open,nooks,view,selected:picked,stock:data.colony?.resources??null,
    buildings:new Map([...buildings].map(([k,b])=>[k,{...b,...buildingStatus(b),
      ownership:b.claim?.departmentId?(harnessView?.departments?.find(d=>d.id===b.claim.departmentId)?.name??'Former or unavailable department'):null}])),
    onBuilding:(cx,cy)=>{const b=buildings.get(cx+':'+cy);if(b)openBuilding(b);},onCrew:(id)=>pickCrew(id)});
  wings.update(pos);construction.update(pos);
  if(picture.dataset.mode!==mode){
    picture.dataset.mode=mode;
    if(document.body)document.body.dataset.map=mode;
    measureBar();
  }
  const toggle=$('map-toggle');
  if(toggle){put('map-toggle',mode==='colony'?'Local view':'Colony map');toggle.title=mode==='colony'?'Show the floor you can walk (C)':'Show the twelve districts (C)';}
  if(mode==='colony'){
    const d=findDistrict(chosen), status=districtStatus();
    drawColony(picture,{selected:chosen,status,crew:data.crew??[],picked,caseMark:data.casebook?.mark??null,onDistrict:(id)=>chooseDistrict(id),onCrew:(id)=>pickCrew(id)});
    drawTrain();
    picture.dataset.layers=LAYERS.filter((l)=>layers.has(l.id)).map((l)=>l.id).join(' ');
    showColony();renderWorld();
    for(const [id,b] of Object.entries(strip)){
      if(id===chosen)b.setAttribute('aria-current','location');else b.removeAttribute('aria-current');
      const it=findDistrict(id);b.title=it.n+' '+it.name+': '+it.role+' '+(status[id]?.long??'');
    }
    put('floor-context','DREAM COLONY / '+d.n+' '+d.name.toUpperCase());
    map3dStatus=status;syncMap3d(status);
    renderInspect();
    return;
  }
  syncMap3d();
  put('floor-context','PIXEL EDITION / '+(!at?'ATRIUM':at.hub?'PASSAGE HUB':at.hood?'CREW NEIGHBORHOOD':(open.wing(at.cx,at.cy).theme.name+' '+at.cx+','+at.cy).toUpperCase()));
  put('map-instructions','Drag or WASD to pan · wheel or + / − to zoom · click a tile or colonist to inspect · arrow keys move the cursor · E enters · H home · M map · C colony map');
  renderInspect();
}
// The inspect card: the selected colonist's recorded state, or what the selected tile is.
function renderInspect(){
  const card=$('inspect');if(!card)return;
  const m=picked?(data.crew??[]).find((c)=>c.id===picked):null;
  if(picked&&!m)picked=null;
  const head=node('div',null,{class:'inspect-head'}), who=node('div');
  card.replaceChildren(head);
  if(m){
    card.dataset.kind='crew';
    head.append(avatar(document,m.role,m.avatar?avatarSprite(m.avatar):null),who);
    who.append(node('strong',m.label),node('span',m.agent?m.profession+' · AI agent':m.role+' · Staff'));
    const facts=node('ul',null,{class:'facts'});
    facts.append(node('li',m.agent?'Recorded state: '+m.state+(m.scripted?' (scripted, not AI)':''):'Session: '+(m.status==='idle'?'none open':m.status)),
      node('li',m.done+' '+(m.agent?'task':'session')+(m.done===1?'':'s')+' done'));
    // The real job record, or an explicit idle state. The off-duty line is story and says so.
    if(m.agent)facts.append(node('li',m.job?jobLine(m.job):'Idle: no open task.',{'data-job':m.job?'open':'idle'}));
    if(m.offDuty)facts.append(node('li','Off duty (simulation): '+m.offDuty.doing+'.',{'data-off-duty':m.offDuty.district}));
    if(m.factionName!=null)facts.append(node('li','Simulation: '+m.factionName+' · mood '+m.mood+' · energy '+m.energy+(m.duty?' · '+m.duty:'')));
    const open=m.agent?button('Open Command Mode',()=>{openCommand(m.agentId);openPanel('command');},true):button('Talk',()=>{chatWith(m.id);openPanel('chat');},true);
    open.setAttribute('aria-label',(m.agent?'Open Command Mode for ':'Talk to ')+m.label+' (inspect card)');
    card.append(facts,row(open,mode==='colony'?button('Show district',()=>chooseDistrict(districtOf(m),true)):button('Center',()=>{const at=crewTile(picture,m.id);if(at){view={focus:[at[0]+.5,at[1]+.5],zoom:view.zoom};viewMap(picture,view);}}),
      button('Close',()=>{picked=null;renderMap();renderShell();})));
    return;
  }
  if(mode==='colony'){
    // The console carries the district's card; the map only repeats it while the console is folded away.
    card.dataset.kind='district';
    if(!$('desk')?.classList.contains('collapsed')){card.replaceChildren();return;}
    const d=findDistrict(chosen), s=districtStatus()[d.id]??{};
    head.append(who);
    who.append(node('strong',d.n+' '+d.name),node('span',s.long||d.role));
    const acts=[];
    if(d.tool)acts.push(button('Open '+d.tool[0],()=>openPanel(d.tool[1]),true));
    for(const [label,to] of d.enter)acts.push(button('Enter '+label,()=>enterPlace(to),!d.tool));
    acts.push(button('Console',()=>{showDesk();render();}));
    card.append(node('ul',null,{class:'facts'}),row(...acts));
    card.querySelector('.facts').append(node('li',d.role));
    return;
  }
  const info=describeTile(picture,...pos);
  card.dataset.kind='tile';
  head.append(who);
  who.append(node('strong',info.title),node('span',info.place+' · tile '+pos[0]+', '+pos[1]));
  if(info.lines.length){const facts=node('ul',null,{class:'facts'});for(const l of info.lines)facts.append(node('li',l));card.append(facts);}
  const actions=[];
  if(info.room&&info.room!==room)actions.push(button('Go in',()=>go(info.room),true));
  const b=info.building&&buildings.get(info.building.join(':'));
  if(b)actions.push(button('Open',()=>openBuilding(b),true));
  if(actions.length)card.append(row(...actions));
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
  if(b.kind==='hr_department'){const n=h.agents.filter(a=>a.leadId).length;return {status:n+' sub-agent'+(n===1?'':'s')+' on staff'};}
  if(b.kind==='approval_desk'){const n=h.approvals.length+(h.proposals??0);return {status:n+' waiting',alert:n>0};}
  if(b.kind==='automation_plant'&&h.automation){const a=h.automation,gates=a.approvals.length;return {status:a.workflows+' workflows · '+a.running+' running'+(gates?' · '+gates+' waiting for you':''),alert:gates>0};}
  if(b.kind==='engineering_lab'&&h.lab){const l=h.lab;return {status:l.repos+' repositor'+(l.repos===1?'y':'ies')+' · '+l.checks+' check'+(l.checks===1?'':'s')+(l.running?' · '+l.running+' running':'')};}
  if(b.kind==='relay_tower'&&h.relay){const w=h.relay;return {status:w.listening?w.online+' of '+w.enrolled+' workers online':'link off · '+w.enrolled+' enrolled'};}
  if(b.kind==='plugin_store'&&h.plugins){const p=h.plugins;return {status:p.installed+' plugin'+(p.installed===1?'':'s')+' · '+p.enabled+' on'+(p.running?' · '+p.running+' running':'')};}
  if(b.kind==='project_lab'){
    const p=h.projects.find((x)=>x.id===b.projectId), tasks=h.tasks.filter((t)=>t.projectId===b.projectId);
    return {status:(p?.name??'project')+' · '+tasks.length+' tasks · '+tasks.filter((t)=>t.status==='done').length+' done'};
  }
  return {};
}
function openBuilding(b){
  if(b.opens==='command'){if(b.projectId)focusProject(b.projectId);openPanel('command');}
  else if(['server','workflows','colony','automation','lab','market','relay','hr','hq','academy','treasury','library','planning','approvals','models','crm','ledger','campaigns','web','studio','comms'].includes(b.opens))openPanel(b.opens);
}
function showDesk(){$('desk')?.classList.remove('collapsed');$('desk-toggle')?.setAttribute('aria-expanded','true');}
// Leaving a panel leads back to where the camera's cursor stands (the button and Escape).
function closeOverlay(){
  if(cityDesk?.active()){overlay=null;say('');render();void cityDesk.open();return;}
  if(mode==='colony'){overlay=null;say('');render();focusTitle();return;}
  if(locate(...pos)){overlay=null;room='passage';say('');render();focusTitle();}
  else go('atrium');
}
let keysWanted=false;
// The section on screen, kept while the same panel redraws.
let shown=null;
function openPanel(name){
  if(homeDesk?.active())homeDesk.close(); // a panel lies under the room
  overlay=name; say(''); showDesk(); render();focusTitle();
}
function mountSection(holder,id){
  const ctx={displayApplied:()=>syncMap3d(),enterHome,city:cityDesk,hasPanel,openApp:openCityApp,finder:()=>finder.open(),goRoom:(id)=>{cityDesk?.close();enterPlace(id);},call,act,say,expansion,weather,retro,previewCourt:(black)=>screensaver?.preview(black),resumeOrientation:()=>arrival.tutorial(),endShift:()=>arrival.endShift(),replayDeparture:()=>arrival.replayDeparture(),open:openPanel,go:goDistrict,node,button,row,text,box,projectId:selected,room,receipts:data.receipts,crew:data.crew??[],paused:data.paused,hold:data.hold};
  if(id==='scout'){
    // A passive refresh can install the next world's summary before the
    // old panel is replaced. Never let the old controls acquire that scope.
    const worldId=data.worldId, paused=data.paused, epoch=++scoutScopeEpoch;
    let notice=null;
    const current=()=>Boolean(worldId&&data.worldId===worldId&&epoch===scoutScopeEpoch&&overlay==='scout'&&holder.isConnected);
    const canAct=()=>current()&&!holder.inert;
    ctx.call=async(name,...args)=>{
      if(!['scoutState','scoutBudgetSet','scoutPatrolReset'].includes(name)||!current()||(name!=='scoutState'&&!canAct()))
        throw Error('The Scout selection changed. Reopen Scout tools.');
      const value=await (window.mall.scopedCall?window.mall.scopedCall(worldId,name,...args):call(name,...args));
      if(!current())throw Error('The Scout selection changed. Reopen Scout tools.');
      return value;
    };
    // A successful reply belongs to this mounted scope until a fresh
    // summary verifies it; onUpdate may have been suppressed while busy.
    ctx.say=message=>{if(current())notice=message;};
    ctx.act=fn=>{
      if(!canAct()||busy)return;
      notice=null;
      return act(async()=>{if(canAct())await fn();},{
        current,
        refreshChanged:()=>overlay==='scout'&&holder.isConnected&&(data.worldId!==worldId||data.paused!==paused),
        publish:()=>{if(notice!==null&&current())say(notice);}
      });
    };
  }
  const modules={maintenance:maintenancePanel,timemachine:timeMachinePanel,security:securityPanel,home:homePanel,city:cityPanel,research:researchPanel,expansion:expansionPanel,workflows:workflowPanel,graphs:graphPanel,staff:staffPanel,hr:hrPanel,hq:hqPanel,academy:academyPanel,library:libraryPanel,planning:planningPanel,approvals:approvalsPanel,models:modelsPanel,crm:crmPanel,ledger:ledgerPanel,campaigns:campaignsPanel,web:sitesPanel,studio:studioPanel,comms:commsPanel,treasury:treasuryPanel,layout:layoutPanel,ecosystem:ecosystemPanel,colony:colonyPanel,chat:chatPanel,command:commandPanel,crew:crewPanel,case:casePanel,server:serverPanel,memory:memoryPanel,office:officePanel,automation:automationPanel,lab:labPanel,market:marketPanel,relay:relayPanel,settings:settingsPanel,updates:updatePanel,desktop:desktopPanel,scout:scoutPanel,station:stationPanel};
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
  // A redraw that follows the person's own action (busy) freezes the old section; any other redraw
  // leaves it usable and gives way to someone typing in it or with text of it selected, and to a secret that is shown once.
  void fill(holder,()=>modules[id](ctx),(err)=>text(err.message),busy?undefined:()=>typingIn(holder)||readingIn(holder)||showsOnce(holder)).then((made)=>{
    if(made&&id==='settings'&&keysWanted){keysWanted=false;$('keyboard-help')?.focus();}
  });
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
// Every panel the console can show, by id. A city building opens one of these or says it is not built yet.
const captions=panelCaptions;
const hasPanel=(id)=>Object.hasOwn(captions,id);
function render(live=false){
  mount?.destroy?.();mount=null;
  renderMap();renderShell();
  const tag=$('world-context');if(tag)tag.textContent=data.worldLabel||'Closing Shift';
  stop.textContent=stopped()?'Resume dispatch':'Stop All';
  stop.setAttribute('aria-pressed',String(stopped()));
  // Resuming is refused in safe mode, so the button is not offered as if it could.
  stop.disabled=!!data.safe&&stopped();
  Object.entries(dirs).forEach(([id,el])=>{
    if(id===room) el.setAttribute('aria-current','location'); else el.removeAttribute('aria-current');
  });
  const content=[];
  if(overlay){
    // A panel that is already open keeps its section on screen while the next one is made, so a
    // live event does not flash it empty. The World Directory builds itself in place, so it starts
    // from an empty holder.
    const kept=shown?.overlay===overlay&&shown.holder.isConnected&&overlay!=='worlds';
    const holder=kept?shown.holder:node('section');
    // A building or a neighbour opened out in the wings leads back to where the walker stands.
    const way=cityDesk?.active()?'Back to the city':mode==='colony'?'Back to colony map':locate(...pos)?'Back to the wing':'Back to Atrium';
    // Every action leaves the keyboard on the heading. A live event leaves the heading and the way
    // back as they are when neither has changed, so the keyboard stays there; anything else draws
    // them again.
    // The launcher and manual checker manage their own state. Passive world updates
    // need not reconstruct them, discard their result or move keyboard focus.
    if(!((live===true||['desktop','updates'].includes(overlay))&&kept&&shown.caption===captions[overlay]&&shown.way===way))
      panel.replaceChildren(title(captions[overlay]),row(button(way,closeOverlay)),holder);
    shown={overlay,holder,caption:captions[overlay],way};
    if(!['desktop','updates'].includes(overlay)||!kept)mountSection(holder,overlay);
    return;
  }
  // A closed panel is let go whole: a section that showed a secret once must not live on here.
  shown=null;
  if(mode==='colony'){panel.replaceChildren(...districtConsole());return;}
  if(room==='atrium'){
    content.push(title('Atrium'),text('The night cycle is on and the directory kiosk is lit. Claim a disposable storefront, put the test bench to work on a real documentation check, and collect the receipt at Customer Service.'),
      row(button('Visit storefront',()=>go('shop'),true),button('Walk to Passage Gate',()=>go('passage'))),
      node('h3','Local workspace'), box(text(data.projects.length+' sample storefront(s) · '+data.receipts.length+' check receipt(s)'),
        text(data.hold.kind?data.hold.words+' Existing receipts are still readable.':'Checks run only with your approval. Night Shift only runs while the app is open.',true)));
    if(data.events.length){ const list=node('ul');
      const names=EVENT_NAMES;
      for(const event of data.events.slice(0,5)) list.append(node('li',names[event.kind]??event.kind));
      content.push(node('h3','Latest recorded activity'),list);
    }
    content.push(node('h3','Station tools'),row(button('Station desktop',()=>openPanel('desktop'),true)),row(button('Command Mode',()=>openPanel('command')),button('Employee Office',()=>openPanel('office')),button('Executive Headquarters',()=>openPanel('hq')),button('Memory Archive',()=>openPanel('memory')),button('Automation Plant',()=>openPanel('automation')),button('Engineering Lab',()=>openPanel('lab')),button('Plugin Store',()=>openPanel('market')),button('Relay Tower',()=>openPanel('relay')),button('Comfort and display',()=>openPanel('settings')),button('Staff Tower',()=>openPanel('staff')),button('HR Department',()=>openPanel('hr')),button('Crew Quarters',()=>openPanel('crew')),button('Casebook',()=>openPanel('case')),button('Colony',()=>openPanel('colony')),button('Workflows',()=>openPanel('workflows')),button('Workflow Graph',()=>openPanel('graphs')),
      button('Layout Studio',()=>openPanel('layout')),button('Ecosystem',()=>openPanel('ecosystem')),
      button('World Directory',()=>openPanel('worlds')),button('Maintenance',()=>openPanel('maintenance')),button('Scout tools',()=>openPanel('scout')),button('Station Board',()=>openPanel('station'))));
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
      if(data.paused) content.push(text(data.hold.words+' No check can run until then.',true));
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
    if(room==='residence')content.push(row(button('HR Department',()=>openPanel('hr'),true)));
    if(room==='archive')content.push(text('The file stacks hold the colony’s memory: what agents may recall, where each note came from, and every earlier version.',true),
      row(button('Open the memory archive',()=>openPanel('memory'),true)));
    if(room==='transit')content.push(row(button('Walk to Passage Gate',()=>go('passage')),
      button('Open World Directory',()=>openPanel('worlds'),true)));
  }
  panel.replaceChildren(...content);
}
$('colony-open')?.addEventListener('click',()=>openPanel('colony'));
$('map-toggle')?.addEventListener('click',()=>setMode(mode==='colony'?'local':'colony'));
$('command-open')?.addEventListener('click',()=>openPanel('command'));
const finder=stationFinder({
  node,
  snapshot:()=>({world:data.worldId,crew:data.crew,pins:desktopPins,riding:!!ride,
    from:mode==='colony'?chosen:HOME_DISTRICT[room]??chosen}),
  navigate(item,trip){
    if(homeDesk?.active())homeDesk.close(); // where the Finder leads lies under the room
    if(!trip&&item.kind==='App'){openPanel(item.id);return;}
    picked=null;
    showDesk();
    if(trip){
      rideTo=item.stop.id;
      goDistrict(item.plan.from);
      $('ride-board')?.focus();
      return;
    }
    goDistrict(item.stop.id);
    if(item.kind==='Crew'){
      pickCrew(item.id,true);
      $('inspect')?.querySelector('button')?.focus();
    }
  },
});
$('finder-open').addEventListener('click',()=>{if(!arrival.active())finder.open();});
$('desktop-open')?.addEventListener('click',()=>openPanel('desktop'));
stop.addEventListener('click',async()=>{
  try{
    const pausing=!stopped();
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
let harnessPending=null, linkOpened=false; // the link's opening may arrive behind another event of the same moment
const editingIn=typingIn;
window.mall?.onHarness?.((message)=>{
  if(message?.seal){if(message.worldId===data.worldId)say('This world\u2019s activity record does not match its seal. The Station Board says where.');return;}
  if(message&&message.worldId===data.worldId){
    const cue=cueFor(message.event);
    if(cue)playCue(cue);
    if(cue==='approval')screensaver?.wake();
  }
  if(message&&message.worldId===data.worldId)homeDesk?.heard(message);
  if(message?.worldId===data.worldId&&message.event?.type==='worker.listening')linkOpened=true;
  if(!message||message.worldId!==data.worldId||harnessPending)return;
  harnessPending=setTimeout(async()=>{
    harnessPending=null;
    const relayNews=linkOpened;linkOpened=false;
    // The city shows recorded state: an event of this world is the moment to read it again,
    // so a window lights or an agent sits down now and not at the city's next look.
    if(cityDesk?.active())void cityDesk.readLive?.();
    if(busy)return;
    const d=data, project=selected;
    try{
      const crew=await crewFor(project);
      if(data!==d||selected!==project||busy)return;
      data.crew=crew;renderShell();renderMap();
      if((overlay==='command'||overlay==='automation'||overlay==='lab'||overlay==='crew'||overlay==='office'||overlay==='web'||overlay==='studio'||overlay==='comms'||(overlay==='relay'&&relayNews))&&!editingIn(panel)&&!readingIn(panel)&&!showsOnce(panel))render(true);
    }catch{}
  },250);
  harnessPending?.unref?.();
});
window.mall?.onUpdate?.(async(note)=>{
  if(note){delayMessage=note;say(note);}
  if(busy)return;
  try{await refresh();render();if(delayMessage)say(delayMessage);}catch(e){say(e.message);}
});
// WASD pans the camera (a screen step; Shift for three); the arrow keys move the cursor a tile.
const PAN={w:[0,42],a:[56,0],s:[0,-42],d:[-56,0]};
const CURSOR={ArrowUp:[0,-1],ArrowLeft:[-1,0],ArrowDown:[0,1],ArrowRight:[1,0]};
// F6 moves between the page's regions, as in a browser.
const REGIONS=[
  ()=>mapFocus(),
  ()=>$('crew-roster')?.querySelector('[tabindex="0"]'),
  ()=>$(mode==='colony'?'district-strip':'directory')?.querySelector('button'),
  ()=>{showDesk();return panel.querySelector('h2')||panel.querySelector('button');},
];
function cycleRegion(dir){
  const a=document.activeElement, at=[mapFocus(),$('crew-roster'),$(mode==='colony'?'district-strip':'directory'),$('desk')].findIndex((el)=>el&&a&&(el===a||el.contains(a)));
  for(let i=1;i<=REGIONS.length;i++){
    const el=REGIONS[((at<0?(dir>0?-1:0):at)+dir*i+REGIONS.length*4)%REGIONS.length]();
    if(el){el.focus();return;}
  }
}
const typing=(el)=>!!el?.closest?.('textarea, select, input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="button"])');
window.addEventListener('keydown',(e)=>{
  if(arrival.active()||finder.active()) return;
  if((e.ctrlKey||e.metaKey)&&!e.altKey&&!e.shiftKey&&!e.isComposing&&e.key?.toLowerCase()==='k'){
    e.preventDefault();finder.open();return;
  }
  // The owner's room lies over all of this: a key is the room's, also when nothing in it has the focus.
  if(homeDesk?.active()&&e.key!=='F6'){if(!isControl(e.target))homeDesk.key(e);return;}
  if(e.altKey||e.ctrlKey||e.metaKey) return;
  const k=e.key?.length===1?e.key.toLowerCase():e.key;
  // Inside the city view its own keys apply; only the app-wide ones pass.
  if(cityDesk?.active()&&e.target?.closest?.('#city-layer')&&!['F6','Escape','?'].includes(k))return;
  if(k==='F6'){e.preventDefault();cycleRegion(e.shiftKey?-1:1);return;}
  if(k==='Escape'&&!typing(e.target)){
    if(picked){picked=null;renderMap();renderShell();return;}
    if(overlay){e.preventDefault();closeOverlay();return;}
  }
  if(k==='?'&&!takesKeys(e.target)){e.preventDefault();keysWanted=true;openPanel('settings');return;}
  if(PAN[k]||CURSOR[k]){
    if(takesKeys(e.target)) return;
    e.preventDefault();
    if(mode==='colony'){
      if(PAN[k]){const n=e.shiftKey?3:1;panColony(PAN[k][0]*n,PAN[k][1]*n);}
      else chooseDistrict(neighbour(chosen,...(map3dOn()?map3d.way(...CURSOR[k]):CURSOR[k])));
      return;
    }
    if(PAN[k]){const n=e.shiftKey?3:1;pan(PAN[k][0]*n,PAN[k][1]*n);}
    else step(...CURSOR[k]);
    return;
  }
  // Layer keys also work from a focused button (a switch keeps focus after a click), never from a field.
  if(mode==='colony'&&k?.length===1&&k>='1'&&k<=String(LAYERS.length)&&!takesKeys(e.target)){setLayer(LAYERS[Number(k)-1].id);return;}
  // A letter pressed on one of the map's own buttons is still for the map.
  if(isControl(e.target)&&!(e.target.closest('#map3d-bar')&&k!=='Enter'&&k!==' '))return;
  if(k==='c'){setMode(mode==='colony'?'local':'colony');return;}
  if(mode==='colony'){
    if(k==='e'||(k==='Enter'&&e.target===mapFocus())){e.preventDefault();enterDistrict();}
    else if(k==='+'||k==='='){e.preventDefault();zoomColony(1.25);}
    else if(k==='-'||k==='_'){e.preventDefault();zoomColony(1/1.25);}
    else if(k==='v'){e.preventDefault();void toggleMap3d();}
    else if(map3dOn()&&(k==='q'||k==='r')){e.preventDefault();map3d.turn(k==='q'?-.2:.2);}
    else if(map3dOn()&&(k==='PageUp'||k==='PageDown')&&(e.target===mapFocus()||e.target.closest?.('#map3d-bar'))){e.preventDefault();map3d.tilt(k==='PageUp'?.12:-.12);}
    else if(k==='h'||k==='Home'){map3d?.reset();cview={x:0,y:0,zoom:1};showColony();say('Camera back over the whole colony.');}
    else if(k==='t'){e.preventDefault();if(overlay){overlay=null;render();}showDesk();($('ride-to')??$('ride-arrive'))?.focus?.();}
    else if(k==='m')say('The station map belongs to the local view. Press C to switch.');
    return;
  }
  if(k==='e'){
    const local=Object.keys(ROOMS).find((id)=>ROOMS[id].at.join(':')===pos.join(':'));
    const at=locate(...pos);
    if(local) go(local);
    else if(at&&!at.hub&&!at.hood&&at.x===NOOK[0]&&at.y===NOOK[1]) $('expedition-prop')?.focus();
    else say(at?.hood?'The Crew Neighborhood has no rooms to enter. Click a colonist to inspect them.':at?'Select a gold ring to furnish this wing.':'Select a room doorway or use the directory.');
  }else if(k==='m'){
    say(toggleMinimap(picture)?'Station map shown.':'Station map hidden.');
  }else if(k==='+'||k==='='){e.preventDefault();zoomBy(1.25);}
  else if(k==='-'||k==='_'){e.preventDefault();zoomBy(1/1.25);}
  else if(k==='h'||k==='Home'){view={focus:[...HOME],zoom:1};viewMap(picture,view);say('Camera back over the atrium.');}
});
// Drag to pan (a press that moves under five pixels is still a click); the wheel zooms about the pointer.
const svgPoint=(e)=>{
  const r=picture.getBoundingClientRect?.(), vb=picture.viewBox?.baseVal;
  if(!r?.width||!vb?.width)return [VIEW[0]/2,VIEW[1]/2];
  return [vb.x+(e.clientX-r.left)/r.width*vb.width,vb.y+(e.clientY-r.top)/r.height*vb.height];
};
const svgScale=()=>{const r=picture.getBoundingClientRect?.(), vb=picture.viewBox?.baseVal;return r?.width&&vb?.width?r.width/vb.width:1;};
let drag=null, dragged=false;
picture.addEventListener('pointerdown',(e)=>{
  dragged=false;
  if(e.button!==0&&e.button!==1)return;
  drag={id:e.pointerId,x:e.clientX,y:e.clientY,focus:[...view.focus],colony:mode==='colony'?{...cview}:null,scale:svgScale(),moved:false};
});
picture.addEventListener('pointermove',(e)=>{
  if(!drag||e.pointerId!==drag.id)return;
  const dx=e.clientX-drag.x, dy=e.clientY-drag.y;
  if(!drag.moved){
    if(Math.hypot(dx,dy)<5)return;
    drag.moved=true;picture.setPointerCapture?.(e.pointerId);picture.classList.add('dragging');
  }
  if(drag.colony){cview={...cview,x:drag.colony.x+dx/drag.scale,y:drag.colony.y+dy/drag.scale};showColony();return;}
  view={focus:panBy(drag.focus,dx/drag.scale,dy/drag.scale,view.zoom),zoom:view.zoom};
  viewMap(picture,view);
});
const endDrag=(e)=>{if(!drag||e.pointerId!==drag.id)return;dragged=drag.moved;drag=null;picture.classList.remove('dragging');};
picture.addEventListener('pointerup',endDrag);picture.addEventListener('pointercancel',endDrag);
picture.addEventListener('click',(e)=>{if(dragged){dragged=false;e.stopPropagation();e.preventDefault?.();}},true);
picture.addEventListener('wheel',(e)=>{e.preventDefault?.();(mode==='colony'?zoomColony:zoomBy)(e.deltaY<0?1.15:1/1.15,...svgPoint(e));},{passive:false});
// The drawing grows with the window, so a bigger window shows more of the colony.
const fit=()=>{const r=picture.getBoundingClientRect?.();if(r?.width&&r?.height)fitMap(picture,r.width,r.height);measureBar();if(mode==='colony')showColony();};
// The colony is fitted above the bottom bar, so a bar that changes height refits it as well.
if(globalThis.ResizeObserver){const watch=new ResizeObserver(fit);watch.observe(picture);const bar=document.querySelector('.tabbar');if(bar)watch.observe(bar);}
// Overview and Console fold away to give the map the window; opening a room or panel unfolds the console.
const fold=(button,el)=>button?.addEventListener('click',()=>{const shut=!el.classList.contains('collapsed');el.classList[shut?'add':'remove']('collapsed');button.setAttribute('aria-expanded',String(!shut));if(mode==='colony'){showColony();renderInspect();}});
fold($('overview-toggle'),$('overview'));fold($('desk-toggle'),$('desk'));
try { applyDisplay((await call('displayGet')).prefs); } catch {}
try {
  await refresh(); render(); fit();
  const interrupted = () => arrival.active() || busy || !!drag ||
    !!harnessView?.approvals?.length || !!harnessView?.automation?.approvals?.length || !!harnessView?.proposals;
  const blocked = () => interrupted() || finder.active();
  retro = retroWorkspace({ win:window, node, button, open:openPanel, weather, blocked,
    snapshot:()=>({world:data.worldLabel || 'Local', jobs:data.jobs.length, projects:data.projects.length,
      receipts:data.receipts.length, paused:data.paused, dispatch:stopped()?'PAUSED':data.paused?'HELD BY SAFE MODE':'ON'}) });
  screensaver = idleCourt(window, () => currentDisplay().oledMinutes ? interrupted() : retro?.active() || blocked());
  await arrival.start();
}
catch(err){ say(window.mall?err.message:'Start the desktop app with npm start or the Windows launcher.'); }
