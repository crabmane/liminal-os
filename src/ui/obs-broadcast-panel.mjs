// Separate explicit local overlay controls; this renderer cannot receive a URL
// or access the clipboard. Native confirmation and copy are main-only.
const labels={twitch:'Twitch',youtube:'YouTube',kick:'Kick'};
const states={idle:'Stopped',confirming:'Waiting for native consent',binding:'Starting local listener',listening:'Local overlay active',cancelled:'Cancelled',failed:'Local overlay failed',stopped:'Stopped','cleanup-blocked':'Local cleanup not confirmed'};
const terminal=new Set(['idle','cancelled','failed','stopped','cleanup-blocked']);
const reasons={'owner-cancelled':'Owner cancelled.','source-failed':'Local source failed.','reveal-failed':'Native copy could not be verified.','cleanup-failed':'Cleanup failure requires review.','url-copied':'Native clipboard copy completed.'};
const ticketOk=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
function safeView(v){
 const fields=['state','ticket','busy','providers','cleanupPending','cleanupFailed','reason'];
 if(!v||typeof v!=='object'||Object.keys(v).length!==fields.length||!fields.every(k=>Object.hasOwn(v,k))||
   !Object.hasOwn(states,v.state)||(v.ticket!==null&&!ticketOk(v.ticket))||(!terminal.has(v.state)&&!ticketOk(v.ticket))||
   ['busy','cleanupPending','cleanupFailed'].some(k=>typeof v[k]!=='boolean')||!Array.isArray(v.providers)||v.providers.length>3||
   new Set(v.providers).size!==v.providers.length||v.providers.some(p=>!Object.hasOwn(labels,p))||
   (v.reason!==null&&!Object.hasOwn(reasons,v.reason)))throw Error('Invalid local overlay status.');
 return {state:v.state,ticket:v.ticket,busy:v.busy,providers:v.providers.slice(),cleanupPending:v.cleanupPending,cleanupFailed:v.cleanupFailed,reason:v.reason};
}
const clean=v=>terminal.has(v.state)&&v.state!=='cleanup-blocked'&&!v.cleanupPending&&!v.cleanupFailed;
const matches=(v,t)=>v.ticket===t||(v.ticket===null&&terminal.has(v.state));
export function obsBroadcastPanel({call,node,button,row,text,registerCleanup}){
 const section=node('section',null,{'aria-label':'Local OBS overlay controls'});
 const status=node('p','Not started here. Choose providers and start, or refresh status.',{role:'status','aria-live':'polite'});
 const boxes=Object.keys(labels).map(p=>[p,node('input',null,{type:'checkbox','aria-label':'Include '+labels[p]+' local reader status in OBS'})]);
 let view=null,ticket=null,observed=null,unknown=false,busy=false,disposed=false,serial=0;
 const pendingStops=new Set(),retried=new Set();let confirmed=null,acknowledged=null;
 const active=()=>!disposed&&section.isConnected;
 const start=button('Start local OBS overlay',()=>request('begin'),true);
 const refresh=button('Refresh OBS overlay status',()=>request('status'));
 const claim=button('Manage reported OBS overlay',()=>request('claim'));
 const copy=button('Copy local OBS URL',()=>request('reveal'));
 const stop=button('Stop local OBS overlay',()=>requestStop(),true);
 function controls(){
   const running=view&&!terminal.has(view.state);
   for(const [,el] of boxes)el.disabled=busy||!!running||!!observed;
   start.disabled=busy||unknown||!!running||!!observed||view?.cleanupPending===true||view?.cleanupFailed===true||view?.state==='cleanup-blocked'||!boxes.some(([,el])=>el.checked);
   refresh.disabled=busy;claim.disabled=busy||!observed;
   copy.disabled=busy||unknown||!ticket||view?.state!=='listening'||view?.busy===true||view?.cleanupPending===true||view?.cleanupFailed===true;
   stop.disabled=!ticket||pendingStops.has(ticket);
 }
 function paint(next,observeOnly=false){
   view=next;unknown=false;
   if(observeOnly)observed=next.ticket;else{ticket=next.ticket;observed=null;}
   status.textContent=states[next.state]+'.'+(next.providers.length?' Selected: '+next.providers.map(p=>labels[p]).join(', ')+'.':'')+
     (next.cleanupPending?' Local listener closure is pending.':'')+(next.cleanupFailed?' Cleanup could not be fully verified.':'')+
     (next.reason?' '+reasons[next.reason]:'')+(observeOnly?' Reported session only; choose Manage reported OBS overlay before controlling it.':'');
   if(terminal.has(next.state))for(const [,el] of boxes)el.checked=false;
   controls();
 }
 function retryDetached(value){if(disposed&&ticketOk(value)&&confirmed!==value&&acknowledged!==value&&!retried.has(value)){retried.add(value);stopTicket(value);}}
 function stopTicket(value){
   if(!ticketOk(value)||pendingStops.has(value)||confirmed===value)return;
   pendingStops.add(value);
   try{void Promise.resolve(call('broadcastObsStop',value)).then(raw=>{const next=safeView(raw);if(matches(next,value)&&terminal.has(next.state)){acknowledged=value;if(clean(next))confirmed=value;}}).catch(()=>{}).finally(()=>{pendingStops.delete(value);if(disposed)retryDetached(value);else if(active())controls();});}
   catch{pendingStops.delete(value);retryDetached(value);}
 }
 async function request(kind){
   if(!active()||busy||kind==='begin'&&start.disabled||kind==='claim'&&claim.disabled||kind==='reveal'&&copy.disabled)return;
   const id=++serial,prior=ticket,reported=observed;busy=true;controls();let raw;
   try{
     if(kind==='begin')raw=await call('broadcastObsBegin',{providers:boxes.filter(([,el])=>el.checked).map(([p])=>p)});
     else if(kind==='reveal')raw=await call('broadcastObsReveal',prior);
     else raw=await call('broadcastObsStatus');
     const next=safeView(raw);
     if((kind==='reveal'||kind==='status'&&prior)&&!matches(next,prior)||kind==='claim'&&!matches(next,reported))throw Error('Scope changed.');
     if(!active()||serial!==id){if(kind==='begin')stopTicket(next.ticket);return;}
     paint(next,kind==='status'&&!prior&&next.ticket!==null);
   }catch{
     if(kind==='begin'&&ticketOk(raw?.ticket))stopTicket(raw.ticket);
     if(active()&&serial===id){unknown=true;status.textContent='Overlay status could not be verified. Stop the known session or refresh.';}
   }finally{if(active()&&serial===id){busy=false;controls();}}
 }
 async function requestStop(){
   if(!active()||!ticket||pendingStops.has(ticket))return;
   const prior=ticket,id=++serial;pendingStops.add(prior);busy=true;controls();
   try{const next=safeView(await call('broadcastObsStop',prior));if(!matches(next,prior))throw Error('Scope changed.');if(terminal.has(next.state)){acknowledged=prior;if(clean(next))confirmed=prior;}if(active()&&serial===id)paint(next);}
   catch{if(active()&&serial===id){unknown=true;status.textContent='Stop could not be verified. Try Stop again or refresh.';}}
   finally{pendingStops.delete(prior);if(active()&&serial===id){busy=false;controls();}else retryDetached(prior);}
 }
 for(const [,el] of boxes){el.addEventListener('change',controls);el.addEventListener('input',controls);}
 registerCleanup?.(()=>{
   if(disposed)return;disposed=true;serial++;const prior=ticket,needsStop=!(view&&clean(view)&&!unknown);
   view=ticket=observed=null;for(const [,el] of boxes)el.checked=false;status.textContent='Stopped here.';if(needsStop)stopTicket(prior);
 });
 section.append(node('h3','Local OBS Browser Source'),
   text('Optional local-only display of individually selected reader connection states, not channel broadcast status or audience metrics. No chat, identities, private work or credentials. Starting does not open OBS, publish or copy anything. The URL requires separate native approval and is copied only through native clipboard controls.',true),
   ...boxes.map(([p,el])=>row(el,text('Include '+labels[p]+' local reader status'))),
   row(start,refresh,claim),status,row(copy,stop),
   text('After native copy, paste the temporary private localhost URL into an authorized local OBS Browser Source. Clipboard history or sync may retain it. Remove the source before broadcasting if not wanted. Stop invalidates the URL; leaving Broadcast stops this panel’s owned overlay.',true));
 controls();return section;
}
