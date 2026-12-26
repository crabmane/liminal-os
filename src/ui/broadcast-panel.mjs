import { broadcasterReviewPanel } from './broadcaster-review-panel.mjs';
import { createProviderFeed } from './broadcast-provider-feed.mjs';
import { youtubeBroadcastPanel } from './youtube-broadcast-panel.mjs';
import { kickBroadcastPanel } from './kick-broadcast-panel.mjs';
import { obsBroadcastPanel } from './obs-broadcast-panel.mjs';
import { communityReviewPanel } from './community-review-panel.mjs';
// Optional Twitch receiver. The renderer never accepts credential material,
// starts a session implicitly, or interprets chat as commands.
const ACTIVATE='https://www.twitch.tv/activate';
const states={
  idle:'Disconnected',confirming:'Waiting for local consent', 'requesting-device':'Requesting device authorization',
  'awaiting-authorization':'Waiting for your Twitch authorization',validating:'Validating authorization',
  'awaiting-welcome':'Connecting to Twitch EventSub','awaiting-subscription':'Waiting for read-only subscription confirmation',
  receiving:'Receiving Twitch chat',handoff:'Reconnecting; messages may be missed',
  cancelled:'Authorization cancelled',failed:'Connection failed',expired:'Authorization expired',
  stopped:'Stopped',revoked:'Authorization revoked',disconnected:'Disconnected','cleanup-blocked':'Connection blocked pending cleanup'
};
const terminal=new Set(['idle','cancelled','failed','expired','stopped','revoked','disconnected','cleanup-blocked']);
const ticketOk=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const codeOk=x=>typeof x==='string'&&/^[A-Z0-9]{4,12}(?:-[A-Z0-9]{2,8})?$/.test(x);
const publicClient=x=>typeof x==='string'&&/^[A-Za-z0-9]{16,80}$/.test(x);
const numeric=x=>typeof x==='string'&&/^[1-9]\d{0,24}$/.test(x);
const textOk=x=>typeof x==='string'&&x.length>0&&x.length<=500&&!/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(x);
const timeOk=x=>Number.isSafeInteger(x)&&x>=0&&x<=8640000000000000;
const DRAIN_LIMIT=100;
const reasons={'owner-cancelled':'Owner cancelled authorization.','authorization-expired':'Authorization expired.','device-request-failed':'Device request failed.','device-poll-failed':'Authorization check failed.','authorization-start-failed':'Authorized connection could not be started.','event-projection-refused':'A received event was refused.','connection-ended':'Connection ended.','session-failed':'Session failed.','coordinator-refused':'Connection was refused.'};
function safeView(v){
  if(!v||typeof v!=='object'||typeof v.state!=='string'||!Object.hasOwn(states,v.state)||
    (v.ticket!==null&&!ticketOk(v.ticket))||typeof v.busy!=='boolean'||typeof v.gap!=='boolean'||
    !Number.isSafeInteger(v.queuedEvents)||v.queuedEvents<0||v.queuedEvents>100||
    (v.cleanupFailed!==undefined&&typeof v.cleanupFailed!=='boolean'))throw Error('Invalid connection status.');
  if(!terminal.has(v.state)&&!ticketOk(v.ticket))throw Error('Missing connection ticket.');
  let device=null;
  if(v.device!==null){
    if(v.state!=='awaiting-authorization'||v.device?.verificationUri!==ACTIVATE||!codeOk(v.device?.userCode))throw Error('Invalid device authorization.');
    device={userCode:v.device.userCode};
  }
  return {state:v.state,ticket:v.ticket,busy:v.busy,gap:v.gap,queuedEvents:v.queuedEvents,cleanupFailed:v.cleanupFailed===true||v.reason==='cleanup-failed',reason:typeof v.reason==='string'&&Object.hasOwn(reasons,v.reason)?reasons[v.reason]:null,device};
}
function expectedTicket(next,prior){
  return next.ticket===prior||(next.ticket===null&&terminal.has(next.state));
}
function twitchBroadcastPanel({call,node,button,row,text,box,registerCleanup,mapDisplay,chatMap}){
  const section=node('section',null,{'aria-label':'Twitch read-only panel'});
  const client=node('input',null,{type:'text',maxlength:80,'aria-label':'Public Twitch client ID',autocomplete:'off',spellcheck:false});
  const broadcaster=node('input',null,{type:'text',maxlength:25,inputmode:'numeric','aria-label':'Twitch broadcaster numeric ID',autocomplete:'off'});
  const reader=node('input',null,{type:'text',maxlength:25,inputmode:'numeric','aria-label':'Twitch read-as numeric user ID',autocomplete:'off'});
  const consent=node('input',null,{type:'checkbox','aria-label':'Request read-only Twitch device authorization'});
  const status=node('p','No connection confirmed in this panel. Refresh status or request authorization.',{role:'status','aria-live':'polite'});
  const authorization=node('div',null,{'aria-label':'Twitch device authorization'});
  const history=node('ol',null,{'aria-label':'Twitch received text'});
  let view=null,ticket=null,observedTicket=null,busy=false,disposed=false,unknown=false,sequence=0;
  const active=()=>!disposed&&section.isConnected;
  const feed=createProviderFeed('Twitch',history,node);
  const clearHistory=()=>feed.clear();
  const community=communityReviewPanel({call,node,button,row,text,mapDisplay,session:()=>!disposed&&!unknown&&ticket&&view?.state==='receiving'?ticket:null});
  const broadcasterReview=broadcasterReviewPanel({call,node,button,row,text,chatMap,session:()=>!disposed&&!unknown&&ticket&&view?.state==='receiving'?ticket:null});
  const pendingStops=new Set(),detachRetries=new Set();
  let confirmedStop=null;
  const cleanTerminal=next=>terminal.has(next.state)&&next.state!=='cleanup-blocked'&&!next.cleanupFailed;
  function retryDetached(value){if(disposed&&ticketOk(value)&&confirmedStop!==value&&!detachRetries.has(value)){detachRetries.add(value);stopTicket(value);}}
  function stopTicket(value){
    if(!ticketOk(value)||pendingStops.has(value)||confirmedStop===value)return;
    pendingStops.add(value);
    try{void Promise.resolve(call('broadcastTwitchStop',value)).then(result=>{
      const next=safeView(result);if(expectedTicket(next,value)&&cleanTerminal(next))confirmedStop=value;
    }).catch(()=>{}) .finally(()=>{pendingStops.delete(value);if(active())controls();else retryDetached(value);});}catch{pendingStops.delete(value);retryDetached(value);}
  }
  function wipe(){
    client.value=broadcaster.value=reader.value='';consent.checked=false;
    authorization.replaceChildren();clearHistory();status.textContent='Disconnected.';
  }
  function cleanup(){
    if(disposed)return;
    disposed=true;sequence++;community.cleanup();broadcasterReview.cleanup();
    const prior=ticket,needsStop=!(view&&cleanTerminal(view)&&!unknown);ticket=null;observedTicket=null;view=null;wipe();if(needsStop)stopTicket(prior);
  }
  registerCleanup?.(cleanup);
  const begin=button('Request Twitch device authorization',()=>request('begin'),true);
  const poll=button('Check authorization',()=>request('poll'));
  const refresh=button('Refresh connection status',()=>request('status'));
  const claim=button('Manage reported session',()=>request('claim'));
  const drain=button('Read buffered Twitch messages',()=>request('drain'));
  const stop=button('Stop Twitch session',()=>requestStop(),true);
  const clear=button('Clear displayed messages',()=>clearHistory());
  const fields=[client,broadcaster,reader,consent];
  function controls(){
    const running=view&&!terminal.has(view.state);
    for(const f of fields)f.disabled=busy||!!running;
    begin.disabled=unknown||busy||!!running||view?.state==='cleanup-blocked'||view?.cleanupFailed===true||!!observedTicket||!consent.checked||!publicClient(client.value)||!numeric(broadcaster.value)||!numeric(reader.value);
    poll.disabled=unknown||busy||view?.busy===true||view?.state!=='awaiting-authorization'||!ticket;
    refresh.disabled=busy;
    claim.disabled=busy||!observedTicket;
    drain.disabled=unknown||busy||view?.busy===true||!['receiving','handoff'].includes(view?.state)||!ticket;
    stop.disabled=!ticket||pendingStops.has(ticket);community.sync();broadcasterReview.sync();
  }
  function paint(next){
    if(ticket!==next.ticket)clearHistory();
    view=next;ticket=next.ticket;observedTicket=null;unknown=false;
    status.textContent=states[next.state]+'.'+(next.gap?' Message continuity is not guaranteed; a gap was reported.':'')+
      (next.cleanupFailed?' Cleanup could not be fully verified.':'')+(next.reason?' '+next.reason:'')+
      (next.state==='receiving'||next.state==='handoff'?' Buffered local messages: '+next.queuedEvents+'.':'');
    authorization.replaceChildren();
    if(next.device)authorization.append(box(node('strong','Authorize on Twitch'),text('Open this exact official page in your own browser: '+ACTIVATE),
      node('p','User code: '+next.device.userCode),text('Enter only this user code on Twitch. Never enter a password, bearer token or client secret in LIMINAL OS. Then press Check authorization.',true)));
    if(terminal.has(next.state)){authorization.replaceChildren();clearHistory();consent.checked=false;}
    controls();
  }
  function paintObserved(next){
    // An explicit status refresh is observational, not permission to adopt
    // another panel's session. Management requires a fresh same-ticket check.
    view=next;observedTicket=next.ticket;unknown=false;
    authorization.replaceChildren();clearHistory();consent.checked=false;
    status.textContent=states[next.state]+'. Reported session only; choose Manage reported session to control that exact session.'+
      (next.gap?' Message continuity is not guaranteed; a gap was reported.':'')+
      (next.cleanupFailed?' Cleanup could not be fully verified.':'');
    controls();
  }
  async function request(kind){
    if(!active()||busy)return;
    if(kind==='begin'&&begin.disabled||kind==='poll'&&poll.disabled||kind==='drain'&&drain.disabled||kind==='claim'&&claim.disabled)return;
    const serial=++sequence,prior=ticket,observed=observedTicket;
    busy=true;controls();
    let result;
    try{
      if(kind==='begin')result=await call('broadcastTwitchBegin',{clientId:client.value,broadcasterId:broadcaster.value,readAsUserId:reader.value});
      else if(kind==='poll')result=await call('broadcastTwitchPoll',prior);
      else if(kind==='drain'){broadcasterReview.onDrain();result=await call('broadcastTwitchDrain',prior);}
      else result=await call('broadcastTwitchStatus');
      const next=safeView(kind==='drain'?result?.view:result);
      if((kind==='poll'||kind==='drain'||(kind==='status'&&prior))&&!expectedTicket(next,prior))throw Error('Connection scope changed.');
      if(kind==='claim'&&!expectedTicket(next,observed))throw Error('Reported session changed.');
      if(!active()||sequence!==serial){
        // Only Begin can create a ticket; its own late reply must be stopped.
        // Other operations already know their exact previous ticket.
        if(kind==='begin')stopTicket(next.ticket);
        return;
      }
      if(kind==='drain'&&(!Array.isArray(result.events)||result.events.length>DRAIN_LIMIT||result.events.some(e=>!textOk(e?.text)||!timeOk(e?.receivedAtMs))))throw Error('Invalid message projection.');
      if(kind==='status'&&!prior&&next.ticket!==null)paintObserved(next);
      else paint(next);
      if(kind==='drain'&&['receiving','handoff'].includes(next.state)){
        feed.append(result.events);
      }
    }catch{
      if(kind==='begin'&&ticketOk(result?.ticket))stopTicket(result.ticket);
      else if(kind==='poll'||kind==='drain')stopTicket(prior);
      if(active()&&sequence===serial){
        authorization.replaceChildren();clearHistory();unknown=true;
        status.textContent='Connection status could not be verified. Stop the known session or refresh before trying again.';
      }
    }finally{if(active()&&sequence===serial){busy=false;controls();}}
  }
  async function requestStop(){
    if(!active()||!ticket||pendingStops.has(ticket))return;
    const prior=ticket,serial=++sequence;unknown=true;community.sync();broadcasterReview.sync();pendingStops.add(prior);busy=true;controls();authorization.replaceChildren();clearHistory();
    try{
      const next=safeView(await call('broadcastTwitchStop',prior));
      if(!expectedTicket(next,prior))throw Error('Connection scope changed.');
      if(cleanTerminal(next))confirmedStop=prior;
      if(active()&&sequence===serial)paint(next);
    }catch{if(active()&&sequence===serial){unknown=true;status.textContent='Stop could not be verified. Try Stop again or refresh connection status.';}}
    finally{pendingStops.delete(prior);if(active()&&sequence===serial){busy=false;controls();}else retryDetached(prior);}
  }
  for(const f of [client,broadcaster,reader]){const edited=()=>{consent.checked=false;controls();};f.addEventListener('input',edited);f.addEventListener('change',edited);}
  consent.addEventListener('change',controls);consent.addEventListener('input',controls);
  section.append(node('h3','Broadcast District · Twitch read-only'),
    text('Optional one-session connection to an explicitly selected Twitch chat. No posting, AI, tools, summaries or stored history. Optional exact cosmetic commands require separate local review. YouTube and Kick are separate selectable panels. Kick requires both other providers to stop.',true),
    text('Use the public client ID of your authorized Twitch application (not a client secret) and the exact numeric broadcaster and read-as user IDs.',true),
    node('label','Public Twitch client ID'),client,node('label','Broadcaster numeric ID'),broadcaster,node('label','Read-as numeric user ID'),reader,
    row(consent,text('I want to request read-only Twitch authorization for these IDs.')),row(begin,refresh,claim),status,authorization,row(poll,drain,stop),
    node('h4','Received Twitch text'),text('Only locally received text and UTC receipt times. At most 50 messages are shown, not the complete chat or an audience metric. Leaving or stopping clears this view.',true),
    feed.search,history,row(clear),community.element,broadcasterReview.element);
  controls();return section;
}

// The default is still single-provider. Dual is a separate opt-in workspace,
// with independent panels and no shared message records or provider sorting.
export function broadcastPanel(ctx){
  const {node,button,row,text,registerCleanup}=ctx;
  const section=node('section',null,{'aria-label':'Broadcast District'}),host=node('div');
  let selected=null,cleanups=[],disposed=false,overlayCleanup=null;
  const twitch=button('Twitch',()=>select('twitch'));
  const youtube=button('YouTube',()=>select('youtube'));
  const dual=button('Twitch + YouTube',()=>select('dual'));
  const kick=button('Kick',()=>select('kick'));
  function clearMode(){for(const cleanup of cleanups)cleanup();cleanups=[];host.replaceChildren();}
  function mount(provider,target){
    const child=provider==='twitch'?twitchBroadcastPanel:provider==='youtube'?youtubeBroadcastPanel:kickBroadcastPanel;
    target.append(child({...ctx,registerCleanup:fn=>{if(disposed)fn();else cleanups.push(fn);}}));
  }
  function select(provider){
    if(disposed||provider===selected)return;
    clearMode();selected=provider;
    twitch.setAttribute('aria-pressed',String(provider==='twitch'));youtube.setAttribute('aria-pressed',String(provider==='youtube'));dual.setAttribute('aria-pressed',String(provider==='dual'));kick.setAttribute('aria-pressed',String(provider==='kick'));
    if(provider!=='dual'){host.className='';mount(provider,host);return;}
    host.className='broadcast-dual-workspace';
    const filters=node('div',null,{'aria-label':'Dual chat feed visibility'});
    const columns=node('div',null,{class:'broadcast-dual-streams'});
    for(const name of ['Twitch','YouTube']){
      const providerHost=node('div',null,{class:'broadcast-provider-stream'});
      columns.append(providerHost);mount(name.toLowerCase(),providerHost);
      const show=node('input',null,{type:'checkbox','aria-label':'Show '+name+' messages in dual view'});show.checked=true;
      show.addEventListener('change',()=>{
        const list=providerHost.querySelector('[aria-label="'+name+' received text"]');
        if(list){if(show.checked)list.removeAttribute('hidden');else list.setAttribute('hidden','');}
      });
      filters.append(row(show,text('Show '+name+' messages')));
    }
    host.append(text('Dual view: independent chronological Twitch and YouTube streams, each with its own authorization, controls and temporary messages. Feed filters only hide that provider’s list; both sets of connection controls remain available. No cross-provider aggregation, metrics or storage.',true),filters,columns);
  }
  registerCleanup?.(()=>{if(disposed)return;disposed=true;clearMode();overlayCleanup?.();overlayCleanup=null;});
  section.append(row(twitch,youtube,dual,kick),text('Changing view stops this workspace’s owned sessions and clears their displayed text. Dual mode does not automatically authorize, open or poll either provider. Kick is separate and requires both other providers to stop.',true),host);
  section.append(obsBroadcastPanel({...ctx,registerCleanup:fn=>{if(disposed)fn();else overlayCleanup=fn;}}));
  select('twitch');return section;
}
