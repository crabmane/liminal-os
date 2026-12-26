import {createProviderFeed} from './broadcast-provider-feed.mjs';
// Explicit separate Kick workspace. Credential file, local route address and
// forwarding/cleanup consent are confined to trusted native dialogs.
const states={
  idle:'Disconnected','confirming-prepare':'Waiting for local consent','selecting-config':'Waiting for native registered app file',
  preparing:'Preparing inactive local relay',prepared:'Local relay prepared; no remote subscription',
  'confirming-forwarding':'Waiting for native forwarding and cleanup confirmation',subscribing:'Checking exact remote subscription',
  'awaiting-delivery':'Subscription verified; waiting for a verified signed delivery',receiving:'Verified Kick messages received',
  stopped:'Stopped',cancelled:'Preparation cancelled',expired:'Session expired',failed:'Connection failed',
  'cleanup-pending':'Stopped locally; cleanup still pending','cleanup-blocked':'Connection blocked: cleanup could not be verified'
};
const terminal=new Set(['idle','stopped','cancelled','expired','failed','cleanup-pending','cleanup-blocked']);
const reasons={'owner-cancelled':'Owner cancelled preparation.','config-refused':'Native registered app configuration was refused.',
  'prepare-failed':'Preparation failed.','forwarding-not-confirmed':'Forwarding was not confirmed; no subscription was requested.',
  'subscribe-failed':'Subscription could not be verified.','event-projection-refused':'A received event was refused.',
  'provider-busy':'Another provider is active or cleanup is pending. Stop it before preparing Kick.','session-expired':'Session expired.','reader-ended':'Reader ended.','cleanup-failed':'Manual cleanup review may be required.'};
const ticketOk=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const decimal=x=>typeof x==='string'&&/^[1-9]\d{0,15}$/.test(x)&&Number.isSafeInteger(Number(x));
const routeOk=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(x);
const slugOk=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const textOk=x=>typeof x==='string'&&x.length>0&&x.length<=500&&!/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\uFFFD]/u.test(x);
const timeOk=x=>Number.isSafeInteger(x)&&x>=0&&x<=8640000000000000;
const exact=(o,keys)=>!!o&&typeof o==='object'&&!Array.isArray(o)&&Reflect.ownKeys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k)&&Object.hasOwn(Object.getOwnPropertyDescriptor(o,k),'value'));
const DRAIN_LIMIT=128;
function safeView(v){
  const fields=['state','ticket','busy','queuedEvents','gap','reason','localListenerOpen','localCleanupPending','remoteCleanupPending','cleanupPending','cleanupFailed'];
  if(!exact(v,fields)||!Object.hasOwn(states,v.state)||(v.ticket!==null&&!ticketOk(v.ticket))||typeof v.busy!=='boolean'||typeof v.gap!=='boolean'||
    !['awaiting-delivery','receiving'].includes(v.state)&&v.queuedEvents!==0||['awaiting-delivery','receiving'].includes(v.state)&&v.queuedEvents!==null||
    !(v.reason===null||typeof v.reason==='string')||![true,false,null].includes(v.localListenerOpen)||fields.slice(7).some(k=>typeof v[k]!=='boolean')||
    (!terminal.has(v.state)&&!ticketOk(v.ticket))||((v.localCleanupPending||v.remoteCleanupPending)&&!v.cleanupPending)||
    (v.state==='cleanup-pending'&&!v.cleanupPending)||(v.state==='cleanup-blocked'&&!v.cleanupFailed)||
    (terminal.has(v.state)&&v.localListenerOpen!==false&&!v.cleanupPending&&!v.cleanupFailed))throw Error('Invalid Kick status.');
  return {state:v.state,ticket:v.ticket,busy:v.busy,queuedEvents:v.queuedEvents,gap:v.gap,reason:Object.hasOwn(reasons,v.reason)?reasons[v.reason]:null,
    localListenerOpen:v.localListenerOpen,localCleanupPending:v.localCleanupPending,remoteCleanupPending:v.remoteCleanupPending,cleanupPending:v.cleanupPending,cleanupFailed:v.cleanupFailed};
}
const expectedTicket=(next,prior)=>next.ticket===prior||(next.ticket===null&&terminal.has(next.state));
export function kickBroadcastPanel({call,node,button,row,text,registerCleanup}){
  const section=node('section',null,{'aria-label':'Kick read-only panel'});
  const broadcaster=node('input',null,{type:'text',maxlength:16,inputmode:'numeric','aria-label':'Kick broadcaster numeric ID',autocomplete:'off'});
  const slug=node('input',null,{type:'text',maxlength:128,'aria-label':'Kick channel slug',autocomplete:'off',spellcheck:false});
  const route=node('input',null,{type:'text',maxlength:64,'aria-label':'Kick local route ID',autocomplete:'off',spellcheck:false});
  const consent=node('input',null,{type:'checkbox','aria-label':'Request read-only Kick preparation'});
  const status=node('p','No Kick connection confirmed. Prepare or refresh status explicitly.',{role:'status','aria-live':'polite'});
  const history=node('ol',null,{'aria-label':'Kick received text'});
  let view=null,ticket=null,observedTicket=null,busy=false,unknown=false,disposed=false,sequence=0;
  const active=()=>!disposed&&section.isConnected;
  const feed=createProviderFeed('Kick',history,node),clearHistory=()=>feed.clear();
  const pendingStops=new Set(),detachRetries=new Set(),acknowledged=new Set();
  const stopAcknowledged=v=>terminal.has(v.state);
  function remember(set,value){set.add(value);if(set.size>32)set.delete(set.values().next().value);}
  function retryDetached(value){if(disposed&&ticketOk(value)&&!acknowledged.has(value)&&!detachRetries.has(value)){remember(detachRetries,value);stopTicket(value);}}
  function stopTicket(value){
    if(!ticketOk(value)||pendingStops.has(value)||acknowledged.has(value))return;
    pendingStops.add(value);
    try{void Promise.resolve(call('broadcastKickStop',value)).then(result=>{
      const next=safeView(result);if(expectedTicket(next,value)&&stopAcknowledged(next))remember(acknowledged,value);
    }).catch(()=>{}).finally(()=>{pendingStops.delete(value);if(active())controls();else retryDetached(value);});}
    catch{pendingStops.delete(value);retryDetached(value);}
  }
  function cleanup(){
    if(disposed)return;disposed=true;sequence++;const prior=ticket,needsStop=!(view&&stopAcknowledged(view)&&!unknown);
    ticket=observedTicket=view=null;broadcaster.value=slug.value=route.value='';consent.checked=false;status.textContent='Disconnected.';clearHistory();
    if(needsStop)stopTicket(prior);
  }
  registerCleanup?.(cleanup);
  const begin=button('Prepare Kick relay',()=>request('begin'),true);
  const subscribe=button('Confirm forwarding and subscribe',()=>request('subscribe'),true);
  const refresh=button('Refresh Kick status',()=>request('status'));
  const claim=button('Manage reported Kick session',()=>request('claim'));
  const drain=button('Read buffered Kick messages',()=>request('drain'));
  const stop=button('Stop Kick session',requestStop,true);
  const clear=button('Clear displayed Kick messages',clearHistory);
  function controls(){
    const running=view&&!terminal.has(view.state);
    for(const f of [broadcaster,slug,route,consent])f.disabled=busy||!!running;
    begin.disabled=unknown||busy||!!running||!!observedTicket||view?.cleanupPending===true||view?.cleanupFailed===true||!consent.checked||!decimal(broadcaster.value)||!slugOk(slug.value)||!routeOk(route.value);
    subscribe.disabled=unknown||busy||view?.busy===true||view?.state!=='prepared'||!ticket;
    drain.disabled=unknown||busy||view?.busy===true||!['awaiting-delivery','receiving'].includes(view?.state)||!ticket;
    refresh.disabled=busy;claim.disabled=busy||!observedTicket;
    stop.disabled=!ticket||pendingStops.has(ticket)||(!unknown&&view&&stopAcknowledged(view));
  }
  function message(next){
    return states[next.state]+'.'+(next.cleanupPending?' Cleanup has not finished; refresh status before another provider.':'')+
      (next.cleanupFailed?' Manual cleanup review is required; no clean closure is confirmed.':'')+(next.reason?' '+next.reason:'')+
      (next.gap?' Message continuity is not guaranteed.':'')+(next.queuedEvents===null?' Buffered count is not reported. Read manually for verified events.':'');
  }
  function paint(next){
    if(ticket!==next.ticket)clearHistory();view=next;ticket=next.ticket;observedTicket=null;unknown=false;
    status.textContent=message(next);if(terminal.has(next.state)){clearHistory();consent.checked=false;}controls();
  }
  function observed(next){
    view=next;observedTicket=next.ticket;unknown=false;clearHistory();consent.checked=false;
    status.textContent=message(next)+' Reported session only; choose Manage reported Kick session to control that exact session.';controls();
  }
  async function request(kind){
    if(!active()||busy)return;
    if({begin,subscribe,drain,claim}[kind]?.disabled)return;
    const prior=ticket,report=observedTicket,serial=++sequence;busy=true;controls();let result;
    try{
      if(kind==='begin')result=await call('broadcastKickBegin',{broadcasterId:broadcaster.value,channelSlug:slug.value,routeId:route.value});
      else if(kind==='subscribe')result=await call('broadcastKickSubscribe',prior);
      else if(kind==='drain')result=await call('broadcastKickDrain',prior);
      else result=await call('broadcastKickStatus');
      const next=safeView(kind==='drain'?result?.view:result);
      if((['subscribe','drain'].includes(kind)||(kind==='status'&&prior))&&!expectedTicket(next,prior))throw Error('Kick scope changed.');
      if(kind==='claim'&&!expectedTicket(next,report))throw Error('Reported session changed.');
      if(!active()||sequence!==serial){if(kind==='begin'&&!stopAcknowledged(next))stopTicket(next.ticket);return;}
      if(kind==='drain'&&(!exact(result,['view','events'])||!Array.isArray(result.events)||result.events.length>DRAIN_LIMIT||result.events.some(e=>!exact(e,['text','receivedAtMs'])||!textOk(e.text)||!timeOk(e.receivedAtMs))))throw Error('Invalid message projection.');
      if(kind==='status'&&!prior&&next.ticket!==null)observed(next);else paint(next);
      if(kind==='drain'&&next.state==='receiving')feed.append(result.events);
    }catch{
      if(kind==='begin'&&ticketOk(result?.ticket))stopTicket(result.ticket);
      else if(['subscribe','drain'].includes(kind))stopTicket(prior);
      if(active()&&sequence===serial){clearHistory();unknown=true;status.textContent='Kick status could not be verified. Stop the known session or refresh before trying again.';}
    }finally{if(active()&&sequence===serial){busy=false;controls();}}
  }
  async function requestStop(){
    if(!active()||!ticket||pendingStops.has(ticket))return;
    const prior=ticket,serial=++sequence;pendingStops.add(prior);busy=true;clearHistory();controls();
    try{
      const next=safeView(await call('broadcastKickStop',prior));if(!expectedTicket(next,prior))throw Error('Kick scope changed.');
      if(stopAcknowledged(next))remember(acknowledged,prior);
      if(active()&&sequence===serial)paint(next);
    }catch{if(active()&&sequence===serial){unknown=true;status.textContent='Kick stop could not be verified. Try Stop or refresh status.';}}
    finally{pendingStops.delete(prior);if(active()&&sequence===serial){busy=false;controls();}else retryDetached(prior);}
  }
  for(const f of [broadcaster,slug,route])for(const e of ['input','change'])f.addEventListener(e,()=>{consent.checked=false;controls();});
  for(const e of ['change','input'])consent.addEventListener(e,controls);
  section.append(node('h3','Broadcast District · Kick read-only'),
    text('Separate single-provider workspace. Stop Twitch and YouTube before preparing Kick. No posting, commands, agents, tools, summaries or history storage.',true),
    text('Enter only the public numeric broadcaster ID, channel slug and a local route label. Prepare opens a native consent prompt and registered-app JSON chooser. Never paste a client secret, token, configuration file path or forwarding URL here.',true),
    node('label','Kick broadcaster numeric ID'),broadcaster,node('label','Kick channel slug'),slug,node('label','Kick local route ID'),route,
    row(consent,text('I want to prepare a read-only local Kick relay for this scope.')),row(begin,refresh,claim),status,row(subscribe,drain,stop),
    text('Preparation is inactive. The separate native confirmation shows the exact local address and requires your already authorized public forwarding and exact subscription cleanup consent. LIMINAL OS does not deploy ingress or prove public reachability.',true),
    node('h4','Received Kick text'),text('Only verified literal text and UTC receipt times, at most 50 displayed. Not complete chat or an audience metric. Leaving or stopping clears this view.',true),feed.search,history,row(clear));
  controls();return section;
}
