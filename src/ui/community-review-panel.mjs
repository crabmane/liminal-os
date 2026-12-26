// Only fixed local Station preview labels/classes. No HTML from viewers,
// provider calls, real world effects, model/tool actions or animation.
const EFFECTS=Object.freeze({'lights-accent':{label:'Lighting accent',ms:8000},'weather-mist':{label:'Mist overlay',ms:10000},'dance-gesture':{label:'Gesture cue',ms:4000}});
const COMMANDS=Object.freeze({'!lights':'Lighting accent','!weather':'Mist overlay','!dance':'Gesture cue'});
const UUID=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(x);
const TIME=x=>Number.isSafeInteger(x)&&x>=0&&x<=8640000000000000;
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
function projection(v){
  if(!exact(v,['enabled','proposals','cosmetic'])||typeof v.enabled!=='boolean'||!Array.isArray(v.proposals)||v.proposals.length>3)throw Error('Invalid local review.');
  const ids=new Set(),proposals=v.proposals.map(p=>{
    if(!exact(p,['id','effect','expiresAtMs'])||!UUID(p.id)||ids.has(p.id)||!Object.hasOwn(EFFECTS,p.effect)||!TIME(p.expiresAtMs))throw Error('Invalid local review.');
    ids.add(p.id);return {id:p.id,effect:p.effect,expiresAtMs:p.expiresAtMs};
  });
  let cosmetic=null;if(v.cosmetic!==null){
    const c=v.cosmetic;if(!exact(c,['effect','expiresAtMs'])||!Object.hasOwn(EFFECTS,c.effect)||!TIME(c.expiresAtMs))throw Error('Invalid local review.');
    cosmetic={effect:c.effect,expiresAtMs:c.expiresAtMs};
  }
  if(!v.enabled&&(proposals.length||cosmetic))throw Error('Invalid local review.');
  return {enabled:v.enabled,proposals,cosmetic};
}
export function communityReviewPanel({call,node,button,row,text,session,mapDisplay}){
  const root=node('section',null,{'aria-label':'Local Twitch cosmetic review'});
  const status=node('p','Off. Requires separate native owner consent.',{role:'status','aria-live':'polite'});
  const list=node('div',null,{'aria-label':'Viewer cosmetic proposals'});
  const mapStatus=node('p','No cosmetic shown on map.',{role:'status'});
  const preview=node('div','No approved local preview.',{'aria-label':'Contained local cosmetic preview',class:'community-preview'});
  const options=Object.keys(COMMANDS).map(command=>{const input=node('input',null,{type:'checkbox','aria-label':'Allow '+command});return {command,input};});
  let disposed=false,owned=null,spentTicket=null,enabled=false,pending=false,seq=0,previewLease=null,timer=null,watchdog=null,refreshBusy=false,lastClock=null,visualEpoch=0,mapRelease=null;
  const active=()=>!disposed&&root.isConnected;
  const stamp=()=>{
    const wall=Date.now(),mono=globalThis.performance?.now();
    if(!TIME(wall)||!Number.isFinite(mono)||mono<0||lastClock&&(wall<lastClock.wall||mono<lastClock.mono))return null;
    lastClock={wall,mono};return lastClock;
  };
  function hide(){visualEpoch++;previewLease=null;mapRelease?.();mapRelease=null;mapStatus.textContent='No cosmetic shown on map.';applyMap.disabled=true;if(timer!==null)clearTimeout(timer);if(watchdog!==null)clearTimeout(watchdog);timer=watchdog=null;preview.className='community-preview';preview.textContent='No approved local preview.';}
  function closeLocal(message='Off. Requires separate native owner consent.'){
    seq++;enabled=false;pending=false;refreshBusy=false;owned=null;hide();list.replaceChildren();status.textContent=message;
  }
  function stopRemote(ticket){if(UUID(ticket))try{void Promise.resolve(call('broadcastCommunityStop',ticket)).catch(()=>{});}catch{}}
  function sync(){
    if(owned&&session()!==owned){const prior=owned;closeLocal('Local review display cleared because the Twitch session changed.');stopRemote(prior);}
    const available=!!session();
    begin.disabled=!available||spentTicket===session()||enabled||pending||!options.some(x=>x.input.checked);
    for(const x of options)x.input.disabled=!available||spentTicket===session()||enabled||pending;
    refresh.disabled=!available||!enabled||pending||refreshBusy;
    reset.disabled=!available||!enabled||pending;
    stop.disabled=!owned;
    applyMap.disabled=!active()||!mapDisplay?.allowed()||!previewLease||!previewLease.verified||previewLease.mapRequested!==null||pending||!enabled;
  }
  function valid(serial,ticket){return active()&&serial===seq&&owned===ticket&&session()===ticket;}
  function render(v){
    enabled=v.enabled;list.replaceChildren();
    if(!enabled){hide();status.textContent='Review stopped or expired. Reconnect a fresh authorized Twitch session to enable again.';return;}
    status.textContent='Local review enabled. Proposals require your approval; no chat command executes automatically.';
    if(!v.proposals.length)list.append(text('No pending proposals.',true));
    for(const p of v.proposals){
      const card=node('div',null,{class:'community-proposal'});
      card.append(node('p',EFFECTS[p.effect].label+' · expires '+new Date(p.expiresAtMs).toISOString()),
        row(button('Approve '+EFFECTS[p.effect].label,()=>decide(p,'approve')),button('Reject '+EFFECTS[p.effect].label,()=>decide(p,'reject'))));
      list.append(card);
    }
  }
  async function start(){
    if(!active()||begin.disabled)return;
    const ticket=session(),serial=++seq;
    owned=ticket;pending=true;hide();sync();
    try{
      const result=await call('broadcastCommunityBegin',ticket,options.filter(x=>x.input.checked).map(x=>x.command));
      if(!valid(serial,ticket)){if(exact(result,['enabled'])&&result.enabled===true&&(disposed||owned!==ticket))stopRemote(ticket);return;}
      if(!exact(result,['enabled'])||result.enabled!==true){closeLocal('Local review authorization cancelled or refused.');return;}
      enabled=true;spentTicket=ticket;status.textContent='Local review enabled. Read Twitch messages to collect proposals, then view them.';
    }catch{if(valid(serial,ticket))closeLocal('Local review could not be enabled.');}
    finally{if(active()&&serial===seq){pending=false;sync();}else if(active())sync();}
  }
  async function getView(){
    if(!active()||!enabled||pending||refreshBusy||!owned)return;
    const ticket=owned,serial=seq;refreshBusy=true;sync();
    try{const v=projection(await call('broadcastCommunityView',ticket));if(valid(serial,ticket))render(v);}
    catch{if(valid(serial,ticket)){hide();list.replaceChildren();status.textContent='Local review status unavailable.';}}
    finally{if(valid(serial,ticket)){refreshBusy=false;sync();}}
  }
  function cosmeticProjection(v){
    if(!exact(v,['enabled','cosmetic']))throw Error('Invalid cosmetic observation.');
    return projection({...v,proposals:[]});
  }
  // Visual lease begins ONLY with this panel's explicit approve click. The
  // watchdog is measured from the last successful local observation, not
  // the next request; a slow/missed reply can never renew it late.
  function observeLease(serial,ticket){
    const lease=previewLease,requestAt=stamp(),mapIntent=lease?.mapRequested;
    if(!lease||!requestAt||!valid(serial,ticket)||globalThis.document?.hidden||requestAt.mono>=lease.deadlineMono||requestAt.wall>=lease.expiresAtMs||requestAt.mono-lease.lastVerifiedMono>=250){hide();return;}
    const gap=Math.min(250-(requestAt.mono-lease.lastVerifiedMono),lease.deadlineMono-requestAt.mono,lease.expiresAtMs-requestAt.wall);
    if(gap<=0){hide();return;}
    if(watchdog!==null)clearTimeout(watchdog);
    watchdog=setTimeout(()=>{if(previewLease===lease)hide();},gap);
    let response;try{response=call('broadcastCommunityObserve',ticket);}catch{hide();return;}
    void Promise.resolve(response).then(value=>{
      if(previewLease!==lease)return;
      const at=stamp();let v;try{v=cosmeticProjection(value);}catch{hide();return;}
      if(!at||!valid(serial,ticket)||globalThis.document?.hidden||at.mono-lease.lastVerifiedMono>=250||at.mono>=lease.deadlineMono||at.wall>=lease.expiresAtMs||!v.enabled||v.cosmetic?.effect!==lease.effect||v.cosmetic.expiresAtMs!==lease.expiresAtMs){hide();return;}
      clearTimeout(watchdog);watchdog=null;lease.lastVerifiedMono=at.mono;
      preview.className='community-preview community-preview-'+lease.effect;
      preview.textContent='Approved local preview: '+EFFECTS[lease.effect].label+' (static, not the world or stream).';
      lease.verified=true;
      if(mapIntent&&lease.mapRequested===mapIntent&&!lease.mapUsed){
        lease.mapUsed=true;
        try{
          if(mapDisplay?.allowed())mapRelease=mapDisplay.apply(lease.effect,()=>previewLease===lease&&valid(serial,ticket)&&!globalThis.document?.hidden,mapIntent,()=>{
            if(previewLease===lease&&lease.mapRequested===mapIntent)mapStatus.textContent='No cosmetic shown on map.';
          });
          if(mapRelease)mapStatus.textContent='Cosmetic viewer preview, not real events · '+EFFECTS[lease.effect].label;
        }catch{hide();return;}
      }
      sync();
      const remaining=Math.min(lease.deadlineMono-at.mono,lease.expiresAtMs-at.wall);
      watchdog=setTimeout(()=>{if(previewLease===lease)hide();},Math.min(250,remaining));
      timer=setTimeout(()=>observeLease(serial,ticket),Math.min(100,remaining));
    },()=>{if(previewLease===lease)hide();});
  }
  async function decide(p,decision){
    if(!active()||!enabled||pending||refreshBusy||!owned)return;
    const ticket=owned,serial=seq,click=stamp();pending=true;
    if(decision==='approve')hide();const epoch=visualEpoch;sync();
    try{
      const result=await call('broadcastCommunityDecide',ticket,{id:p.id,decision});
      if(!valid(serial,ticket))return;
      if(!exact(result,['status'])||result.status!==(decision==='approve'?'cosmetic-state-set':'rejected'))throw Error('Invalid decision.');
      list.replaceChildren();status.textContent='Decision recorded. Review remaining viewer proposals.';
      const v=cosmeticProjection(await call('broadcastCommunityObserve',ticket));if(!valid(serial,ticket))return;
      const now=stamp();
      if(decision==='approve'&&epoch===visualEpoch&&!globalThis.document?.hidden&&click&&now&&v.enabled&&v.cosmetic?.effect===p.effect&&now.mono-click.mono<250&&v.cosmetic.expiresAtMs>now.wall&&v.cosmetic.expiresAtMs<=click.wall+EFFECTS[p.effect].ms+250){
        previewLease={effect:p.effect,expiresAtMs:v.cosmetic.expiresAtMs,deadlineMono:click.mono+Math.min(EFFECTS[p.effect].ms,v.cosmetic.expiresAtMs-click.wall),lastVerifiedMono:now.mono,verified:false,mapRequested:null,mapUsed:false};
        observeLease(serial,ticket);
      }
    }catch{if(valid(serial,ticket)){hide();list.replaceChildren();status.textContent='Review decision could not be verified.';}}
    finally{if(valid(serial,ticket)){pending=false;sync();}}
  }
  async function resetPreview(){
    if(!active()||!enabled||pending||!owned)return;
    const ticket=owned,serial=seq;hide();pending=true;sync();
    try{const v=await call('broadcastCommunityReset',ticket);if(!valid(serial,ticket))return;if(v?.status!=='cosmetic-state-reset')throw Error('Invalid reset.');}
    catch{if(valid(serial,ticket))status.textContent='Local reset could not be verified.';}
    finally{if(valid(serial,ticket)){pending=false;sync();}}
  }
  function stopReview(){
    if(!owned)return;const ticket=owned;closeLocal('Local review stopped; awaiting cleanup confirmation.');const serial=seq;sync();
    const failed=()=>{if(active()&&seq===serial&&!owned)status.textContent='Review stop could not be verified. Stop the Twitch session to clear it.';};
    try{void Promise.resolve(call('broadcastCommunityStop',ticket)).then(v=>{if(v?.status!=='stopped'){failed();return;}if(active()&&seq===serial&&!owned)status.textContent='Local review stopped. Reconnect a fresh authorized Twitch session to enable again.';},failed);}catch{failed();}
  }
  // A distinct owner click opts in to one display of the already-approved
  // exact effect. The next existing watchdog observation (not a new poll)
  // must verify it, then it is never automatically re-applied.
  const applyMap=button('Show approved effect on mall map',()=>{
    const lease=previewLease,at=stamp();
    if(applyMap.disabled)return;
    if(!lease||!at||!valid(seq,owned)||!mapDisplay?.allowed()||
       at.mono-lease.lastVerifiedMono>=250||at.mono>=lease.deadlineMono||at.wall>=lease.expiresAtMs){hide();return;}
    lease.mapRequested=mapDisplay.capture();if(!lease.mapRequested){hide();return;}sync();
  });
  const begin=button('Enable local cosmetic review',start,true),refresh=button('Review viewer proposals',getView),reset=button('Reset local preview',resetPreview),stop=button('Stop local review',stopReview);
  for(const x of options)x.input.addEventListener('change',sync);
  root.append(node('h4','Optional community cosmetic review'),text('Separate local owner approval. Only exact selected commands from newly received Twitch messages you manually read can make proposals. No world state, agent, stream, model or tool actions. An additional explicit click can show the approved cosmetic on this local mall map only.',true),
    ...options.map(x=>row(x.input,text(x.command+' · '+COMMANDS[x.command]))),row(begin,refresh,reset,stop),status,list,preview,row(applyMap),mapStatus);
  // Clear immediately on hidden tab/suspension; no automatic restoration.
  const visibility=()=>{if(globalThis.document?.hidden)hide();};
  globalThis.document?.addEventListener('visibilitychange',visibility);
  const blur=()=>hide();globalThis.window?.addEventListener('blur',blur);
  function cleanup(){if(disposed)return;const prior=owned;disposed=true;closeLocal();globalThis.document?.removeEventListener('visibilitychange',visibility);globalThis.window?.removeEventListener('blur',blur);stopRemote(prior);}
  sync();return {element:root,sync,cleanup};
}
