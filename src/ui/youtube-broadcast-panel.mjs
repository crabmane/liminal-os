import { createProviderFeed } from './broadcast-provider-feed.mjs';
// A separate, optional YouTube viewer. The privileged desktop manager selects
// native configuration, handles Google OAuth and owns all credential material.
const states={
  idle:'Disconnected',confirming:'Waiting for local consent','selecting-config':'Waiting for native Desktop configuration selection',
  binding:'Preparing local callback listener','awaiting-browser':'Ready to open official Google authorization',
  'awaiting-authorization':'Waiting for your Google authorization',reading:'YouTube read-only session ready',
  stopped:'Stopped',cancelled:'Authorization cancelled',denied:'Authorization denied',expired:'Authorization expired',failed:'Connection failed','cleanup-blocked':'Connection blocked pending cleanup'
};
const terminal=new Set(['idle','stopped','cancelled','denied','expired','failed','cleanup-blocked']);
const reasons={'owner-cancelled':'Owner cancelled authorization.','config-refused':'Native Desktop configuration was refused.',
  'session-failed':'Session failed.','browser-open-failed':'Official browser opening could not be verified.',
  'authorization-denied':'Authorization denied.','authorization-expired':'Authorization expired.',
  'authorization-failed':'Authorization could not be completed.','reader-ended':'Read-only session ended.','event-projection-refused':'A received event was refused.'};
const idOk=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,256}={0,2}$/.test(x);
const ticketOk=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const textOk=x=>typeof x==='string'&&x.length>0&&x.length<=500&&!/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\uFFFD]/u.test(x);
const timeOk=x=>Number.isSafeInteger(x)&&x>=0&&x<=8640000000000000;
const exact=(o,keys)=>!!o&&typeof o==='object'&&!Array.isArray(o)&&Reflect.ownKeys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k)&&Object.hasOwn(Object.getOwnPropertyDescriptor(o,k),'value'));
const DRAIN_LIMIT=100;
function safeView(v){
  if(!exact(v,['state','ticket','busy','queuedEvents','gap','reason'])||typeof v.state!=='string'||!Object.hasOwn(states,v.state)||
    (v.ticket!==null&&!ticketOk(v.ticket))||typeof v.busy!=='boolean'||typeof v.gap!=='boolean'||
    !Number.isSafeInteger(v.queuedEvents)||v.queuedEvents<0||v.queuedEvents>DRAIN_LIMIT||!(v.reason===null||typeof v.reason==='string'))throw Error('Invalid connection status.');
  if(!terminal.has(v.state)&&!ticketOk(v.ticket))throw Error('Missing connection ticket.');
  return {state:v.state,ticket:v.ticket,busy:v.busy,queuedEvents:v.queuedEvents,gap:v.gap,
    cleanupFailed:v.reason==='cleanup-failed',reason:Object.hasOwn(reasons,v.reason)?reasons[v.reason]:null};
}
const expectedTicket=(next,prior)=>next.ticket===prior||(next.ticket===null&&terminal.has(next.state));
export function youtubeBroadcastPanel({call,node,button,row,text,registerCleanup}){
  const section=node('section',null,{'aria-label':'YouTube read-only panel'});
  const liveChat=node('input',null,{type:'text',maxlength:258,'aria-label':'Public YouTube live chat ID',autocomplete:'off',spellcheck:false});
  const consent=node('input',null,{type:'checkbox','aria-label':'Request read-only YouTube authorization'});
  const status=node('p','No connection confirmed in this panel. Refresh status or request authorization.',{role:'status','aria-live':'polite'});
  const history=node('ol',null,{'aria-label':'YouTube received text'});
  let view=null,ticket=null,observedTicket=null,busy=false,unknown=false,disposed=false,sequence=0;
  const active=()=>!disposed&&section.isConnected;
  const feed=createProviderFeed('YouTube',history,node);
  const clearHistory=()=>feed.clear();
  const pendingStops=new Set(),detachRetries=new Set();
  let confirmedStop=null;
  const cleanTerminal=next=>terminal.has(next.state)&&next.state!=='cleanup-blocked'&&!next.cleanupFailed;
  function retryDetached(value){if(disposed&&ticketOk(value)&&confirmedStop!==value&&!detachRetries.has(value)){detachRetries.add(value);stopTicket(value);}}
  function stopTicket(value){
    if(!ticketOk(value)||pendingStops.has(value)||confirmedStop===value)return;
    pendingStops.add(value);
    try{void Promise.resolve(call('broadcastYouTubeStop',value)).then(result=>{
      const next=safeView(result);if(expectedTicket(next,value)&&cleanTerminal(next))confirmedStop=value;
    }).catch(()=>{}) .finally(()=>{pendingStops.delete(value);if(active())controls();else retryDetached(value);});}catch{pendingStops.delete(value);retryDetached(value);}
  }
  function cleanup(){
    if(disposed)return;
    disposed=true;sequence++;
    const prior=ticket,needsStop=!(view&&cleanTerminal(view)&&!unknown);ticket=observedTicket=view=null;
    liveChat.value='';consent.checked=false;status.textContent='Disconnected.';clearHistory();if(needsStop)stopTicket(prior);
  }
  registerCleanup?.(cleanup);
  const begin=button('Choose Desktop configuration and request authorization',()=>request('begin'),true);
  const browser=button('Open official Google authorization',()=>request('open'),true);
  const refresh=button('Refresh YouTube status',()=>request('status'));
  const claim=button('Manage reported YouTube session',()=>request('claim'));
  const poll=button('Poll YouTube live chat',()=>request('poll'));
  const drain=button('Read buffered YouTube messages',()=>request('drain'));
  const stop=button('Stop YouTube session',()=>requestStop(),true);
  const clear=button('Clear displayed YouTube messages',clearHistory);
  function controls(){
    const running=view&&!terminal.has(view.state);
    liveChat.disabled=consent.disabled=busy||!!running;
    begin.disabled=unknown||busy||!!running||!!observedTicket||view?.state==='cleanup-blocked'||view?.cleanupFailed===true||!consent.checked||!idOk(liveChat.value);
    browser.disabled=unknown||busy||view?.busy===true||view?.state!=='awaiting-browser'||!ticket;
    refresh.disabled=busy;claim.disabled=busy||!observedTicket;
    poll.disabled=drain.disabled=unknown||busy||view?.busy===true||view?.state!=='reading'||!ticket;
    stop.disabled=!ticket||pendingStops.has(ticket);
  }
  function message(next){
    return states[next.state]+'.'+(next.gap?' Message continuity is not guaranteed; a gap was reported.':'')+
      (next.cleanupFailed?' Cleanup could not be fully verified.':'')+(next.reason?' '+next.reason:'')+
      (next.state==='reading'?' Buffered local messages: '+next.queuedEvents+'.':'');
  }
  function paint(next){
    if(ticket!==next.ticket)clearHistory();
    view=next;ticket=next.ticket;observedTicket=null;unknown=false;
    status.textContent=message(next)+(next.state==='awaiting-authorization'?' Complete authorization in Google, then refresh status here.':'');
    if(terminal.has(next.state)){clearHistory();consent.checked=false;}
    controls();
  }
  function paintObserved(next){
    view=next;observedTicket=next.ticket;unknown=false;clearHistory();consent.checked=false;
    status.textContent=message(next)+' Reported session only; choose Manage reported YouTube session to control that exact session.';
    controls();
  }
  async function request(kind){
    if(!active()||busy)return;
    const guard={begin,browser,poll,drain,claim}[kind==='open'?'browser':kind];
    if(guard?.disabled)return;
    const prior=ticket,observed=observedTicket,serial=++sequence;
    busy=true;controls();let result;
    try{
      if(kind==='begin')result=await call('broadcastYouTubeBegin',{liveChatId:liveChat.value});
      else if(kind==='open')result=await call('broadcastYouTubeOpen',prior);
      else if(kind==='poll')result=await call('broadcastYouTubePoll',prior);
      else if(kind==='drain')result=await call('broadcastYouTubeDrain',prior);
      else result=await call('broadcastYouTubeStatus');
      const next=safeView(kind==='drain'?result?.view:result);
      if((['open','poll','drain'].includes(kind)||(kind==='status'&&prior))&&!expectedTicket(next,prior))throw Error('Connection scope changed.');
      if(kind==='claim'&&!expectedTicket(next,observed))throw Error('Reported session changed.');
      if(!active()||sequence!==serial){if(kind==='begin')stopTicket(next.ticket);return;}
      if(kind==='drain'&&(!exact(result,['view','events'])||!Array.isArray(result.events)||result.events.length>DRAIN_LIMIT||
        result.events.some(e=>!exact(e,['text','receivedAtMs'])||!textOk(e.text)||!timeOk(e.receivedAtMs))))throw Error('Invalid message projection.');
      if(kind==='status'&&!prior&&next.ticket!==null)paintObserved(next);else paint(next);
      if(kind==='drain'&&next.state==='reading'){
        feed.append(result.events);
      }
    }catch{
      if(kind==='begin'&&ticketOk(result?.ticket))stopTicket(result.ticket);
      else if(['open','poll','drain'].includes(kind))stopTicket(prior);
      if(active()&&sequence===serial){clearHistory();unknown=true;status.textContent='YouTube connection status could not be verified. Stop the known session or refresh before trying again.';}
    }finally{if(active()&&sequence===serial){busy=false;controls();}}
  }
  async function requestStop(){
    if(!active()||!ticket||pendingStops.has(ticket))return;
    const prior=ticket,serial=++sequence;pendingStops.add(prior);busy=true;clearHistory();controls();
    try{
      const next=safeView(await call('broadcastYouTubeStop',prior));
      if(!expectedTicket(next,prior))throw Error('Connection scope changed.');
      if(cleanTerminal(next))confirmedStop=prior;
      if(active()&&sequence===serial)paint(next);
    }catch{if(active()&&sequence===serial){unknown=true;status.textContent='YouTube stop could not be verified. Try Stop again or refresh status.';}}
    finally{pendingStops.delete(prior);if(active()&&sequence===serial){busy=false;controls();}else retryDetached(prior);}
  }
  for(const event of ['input','change'])liveChat.addEventListener(event,()=>{consent.checked=false;controls();});
  consent.addEventListener('input',controls);consent.addEventListener('change',controls);
  section.append(node('h3','Broadcast District · YouTube read-only'),
    text('One explicitly selected YouTube live chat. No posting, commands, AI, tools, analytics, summaries or stored history. This is separate from Twitch.',true),
    text('Enter the exact public live chat ID, not a video link. The request opens a native consent prompt and a native chooser for your registered Google Desktop OAuth configuration. Never paste a client secret, token, configuration or authentication URL into LIMINAL OS.',true),
    node('label','Public YouTube live chat ID'),liveChat,row(consent,text('I want to request read-only YouTube authorization for this chat ID.')),
    row(begin,refresh,claim),status,row(browser),
    text('The official Google browser opens only after you press Open official Google authorization. Complete consent there and refresh status here. Poll live chat manually after the reader is ready.',true),
    row(poll,drain,stop),node('h4','Received YouTube text'),
    text('Only literal received text and UTC receipt times. At most 50 messages are shown; this is not a complete chat or audience metric. Leaving or stopping clears this view.',true),
    feed.search,history,row(clear));
  controls();return section;
}
