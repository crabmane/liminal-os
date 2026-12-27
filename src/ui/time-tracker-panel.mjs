// An owner-controlled wall-clock record. No renderer clock supplies measurements.
import {mountTimeHistoryPrivate} from "./time-history-private-panel.mjs";
const uuid=v=>typeof v==='string'&&v.length===36&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(v);
const time=v=>Number.isSafeInteger(v)&&v>=Date.UTC(2000,0,1)&&v<Date.UTC(2101,0,1);
const duration=v=>Number.isSafeInteger(v)&&v>=0&&v<=86400000;
const format=ms=>{const s=Math.floor(ms/1000);return [Math.floor(s/3600),Math.floor(s%3600/60),s%60].map(n=>String(n).padStart(2,'0')).join(':');};
const date=ms=>new Date(ms).toLocaleString(undefined,{year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',timeZoneName:'short'});
const validItem=r=>r&&uuid(r.id)&&(r.projectId===null||uuid(r.projectId))&&time(r.startedAt);
function validate(v){
  if(!v||typeof v.worldId!=='string'||!uuid(v.scope)||v.version!==1||!(v.revision===null||uuid(v.revision))||
    !(v.active===null||validItem(v.active))||!Array.isArray(v.history)||v.history.length>100||!v.history.every(r=>validItem(r)&&
      (r.outcome==='interrupted'&&r.endedAt===null&&r.elapsedMs===null||r.outcome==='stopped'&&time(r.endedAt)&&duration(r.elapsedMs)&&r.endedAt-r.startedAt===r.elapsedMs))||
    !Array.isArray(v.projects)||v.projects.length>500||v.projects.some(p=>!p||!uuid(p.id)||typeof p.name!=='string'||!p.name.trim()||p.name.length>240)||
    !['idle','running','clock-refused'].includes(v.status)||!(v.observedAt===null||time(v.observedAt))||
    !(v.elapsedMs===null||duration(v.elapsedMs))||v.status==='running'&&(!v.active||v.elapsedMs===null)||
    v.status!=='running'&&v.elapsedMs!==null)throw Error('Time Tracker outcome unavailable. Reload before editing.');
  return v;
}
export function validatePortableTimeTracker(body){
  if(typeof body!=='string'||body.length>256||!/^[\x20-\x7e]+$/.test(body))throw Error('Historical counts unavailable.');
  const m=/^\{"format":"liminal-time-tracker-history\/1","edition":"electron","scope":"selected-world-history","counts":\{"total":(0|[1-9][0-9]{0,2}),"stopped":(0|[1-9][0-9]{0,2}),"interrupted":(0|[1-9][0-9]{0,2})\},"recordedWallMs":(0|[1-9][0-9]{0,9})\}$/.exec(body);
  if(!m||m[0]!==body)throw Error('Historical counts unavailable.');
  const [total,stopped,interrupted,recordedWallMs]=m.slice(1).map(Number);
  if(total>100||total!==stopped+interrupted||recordedWallMs>stopped*86400000)throw Error('Historical counts unavailable.');
  return body;
}
// Derived solely from the already-validated portable aggregate. No new report fields.
export function formatPortableTimeTrackerDuration(body){
  const report=JSON.parse(validatePortableTimeTracker(body));
  const stopped=report.counts.stopped,elapsed=report.recordedWallMs;
  if(stopped===0)return 'No stopped durations recorded; aggregate unavailable.\nAverage per stopped record: unavailable.';
  const readable=ms=>`${Math.floor(ms/3600000)}:${String(Math.floor(ms/60000)%60).padStart(2,'0')}:${String(Math.floor(ms/1000)%60).padStart(2,'0')}.${String(ms%1000).padStart(3,'0')}`;
  const average=Math.floor(elapsed/stopped);
  return `Aggregate recorded wall-clock duration: ${elapsed} ms (${readable(elapsed)})\nAverage per stopped record (rounded down to whole ms): ${average} ms (${readable(average)})`;
}
export async function timeTrackerPanel({call,node,button,text,row,isCurrent,registerCleanup,paused}){
  const out=node('section',null,{class:'local-time-tracker','aria-label':'Local Time Tracker'});
  let saved=null,disposed=false,pending=false,uncertain=false,selection='',confirmInterrupt=null,privateCleanup=null;
  const current=()=>!disposed&&isCurrent()&&out.isConnected;
  const portableText=node('textarea',null,{readonly:true,rows:3,'aria-label':'Historical counts JSON to manually copy'});
  const portableHint=node('p','No historical counts preview.',{role:'status'});
  const clearPortable=()=>{portableText.value='';portableHint.textContent='No historical counts preview.';};
  const handoff=node('section',null,{'aria-label':'Private Time History handoff'});
  const clearHandoff=()=>{privateCleanup?.();privateCleanup=null;handoff.replaceChildren();};
  const mountHandoff=()=>{clearHandoff();if(!saved||pending||uncertain||disposed)return;
    if(paused){handoff.append(text('Private local handoff is unavailable while dispatch is stopped. Manual historical JSON remains available.',true));return;}
    const selected=saved;privateCleanup=mountTimeHistoryPrivate(handoff,{call,node,button,text,view:selected,active:()=>current()&&saved===selected&&!pending&&!uncertain});};
  registerCleanup(()=>{disposed=true;clearHandoff();saved=null;selection='';confirmInterrupt=null;clearPortable();out.replaceChildren();});
  const status=node('p','',{role:'status','aria-live':'polite'});
  const reading=node('p','',{role:'status','aria-live':'polite','data-time-tracker-reading':'true'});
  const history=node('div',null,{'aria-label':'Recorded timer history'});
  const project=node('select',null,{'aria-label':'Optional existing project'});
  const reload=button('Refresh elapsed / reload',()=>run(async()=>{
    const next=validate(await call('harnessTimeTracker'));if(!current())return;
    saved=next;selection='';confirmInterrupt=null;uncertain=false;
    return 'Time Tracker refreshed.';
  }));
  const preview=button('Preview historical counts for Godot',()=>run(async()=>{
    const before=saved;
    const reply=await call('harnessTimeTrackerPortable',before.worldId,before.scope,before.revision);
    if(!current()||saved!==before)return;
    if(!reply||reply.worldId!==before.worldId||reply.scope!==before.scope||reply.revision!==before.revision)throw Error('Historical counts unavailable.');
    portableText.value=validatePortableTimeTracker(reply.body);
    portableHint.textContent='Historical counts from the selected world at preview. Manually select and copy this JSON if you want to transfer it. It may disclose activity; no live or authenticated data. '+formatPortableTimeTrackerDuration(reply.body)+' Interrupted records are excluded from the average.';
    portableText.focus();
    return 'Historical counts previewed; nothing copied automatically.';
  }));
  const start=button('Start timer',()=>run(()=>change({op:'start',projectId:selection||null},'Timer started.')));
  const stop=button('Stop timer',()=>run(()=>change({op:'stop',id:saved.active.id},'Timer stopped; wall time recorded.')));
  const interrupt=button('Interrupt without duration',()=>{
    if(!current()||pending||uncertain||!saved?.active)return;
    if(confirmInterrupt!==saved.active.id){confirmInterrupt=saved.active.id;status.textContent='Confirm interruption. No elapsed duration will be recorded.';draw();return;}
    void run(()=>change({op:'interrupt',id:saved.active.id},'Timer interrupted; duration unknown.'));
  });
  project.addEventListener('change',()=>{if(current()&&!pending&&!uncertain){selection=project.value;confirmInterrupt=null;mountHandoff();}});
  async function change(input,message){
    const before=saved;
    const next=validate(await call('harnessTimeTrackerChange',before.worldId,before.scope,{...input,expectedRevision:before.revision}));
    if(!current())return;
    if(next.worldId!==before.worldId||next.scope!==before.scope||next.revision===before.revision)throw Error('Time Tracker outcome unavailable. Reload before editing.');
    saved=next;confirmInterrupt=null;selection='';
    return message;
  }
  async function run(fn){
    if(!current()||pending)return;
    pending=true;clearHandoff();clearPortable();draw();
    try{const message=await fn();if(current())status.textContent=message||'';}
    catch(e){if(current()){uncertain=true;status.textContent=e.message+' Refresh before another change.';}}
    finally{pending=false;if(current()){draw();mountHandoff();}}
  }
  function draw(){
    if(!saved)return;
    const active=saved.active;
    const name=id=>id===null?'No project':saved.projects.find(p=>p.id===id)?.name||'Existing project';
    reading.textContent=active?
      (saved.status==='running'?'Running · observed elapsed '+format(saved.elapsedMs):'Clock refused; duration unknown. Interrupt instead of guessing.')+
      ' · '+name(active.projectId)+' · Started '+date(active.startedAt):
      saved.status==='clock-refused'?'No active timer. Device clock refused.':'No active timer.';
    if(saved.observedAt!==null)reading.textContent+=' · Checked '+date(saved.observedAt);
    history.replaceChildren();
    for(const item of [...saved.history].reverse())history.append(text(name(item.projectId)+' · Started '+date(item.startedAt)+' · '+
      (item.outcome==='stopped'?'Stopped '+date(item.endedAt)+' · Recorded wall time '+format(item.elapsedMs):'Interrupted · duration unknown'),true));
    if(!saved.history.length)history.append(text('No recorded timers yet.',true));
    project.replaceChildren(node('option','No project',{value:'',selected:selection===''}));
    for(const p of saved.projects)project.append(node('option',p.name,{value:p.id,selected:selection===p.id}));
    const locked=pending||uncertain;
    reload.disabled=pending;preview.disabled=locked;
    project.disabled=locked||!!active;
    start.disabled=locked||!!active||saved.status!=='idle'||saved.history.length>=100;
    stop.disabled=locked||!active||saved.status!=='running';
    interrupt.disabled=locked||!active;
    interrupt.textContent=confirmInterrupt===active?.id?'Confirm interruption':'Interrupt without duration';
  }
  out.append(text('Start or stop one personal timer in this world, optionally linked to an existing project. Elapsed time is the observed device wall-clock difference, including time while the app is closed; it is not attendance, billable labor, agent activity or productivity. No task, alert, or provider is started. This panel measures only on opening or Refresh/Start/Stop. Up to 24 hours per timer and 100 history rows; no automatic deletion. Restore interrupts an active timer without guessing time.',true),
    status,reading,node('label','Optional project (before Start)',{for:'time-tracker-project'}),project,row(start,stop,interrupt,reload),node('h3','Recorded timer history'),history,
    node('h3','Portable historical counts'),text('Preview only total completed/interrupted records and the aggregate recorded wall duration of stopped timers. Active timers, individual records, identities, project titles, timestamps and notes are excluded. Counts can disclose activity; copy/paste manually only.',true),preview,portableHint,portableText,handoff);
  project.id='time-tracker-project';
  try{
    const v=validate(await call('harnessTimeTracker'));
    if(!disposed&&isCurrent()){saved=v;draw();mountHandoff();}
  }catch(e){if(!disposed&&isCurrent()){uncertain=true;status.textContent=e.message;start.disabled=stop.disabled=interrupt.disabled=project.disabled=preview.disabled=true;}}
  return out;
}
