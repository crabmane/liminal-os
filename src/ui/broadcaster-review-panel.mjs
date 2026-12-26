// Local-only review display. No model execution or arbitrary text goes to IPC.
const UUID=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const literal=x=>typeof x==='string'&&x.length>0&&x.length<=500&&!/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\uFFFD]/u.test(x);
const time=x=>Number.isSafeInteger(x)&&x>=0&&x<=8640000000000000;
function projection(v){
 if(!exact(v,['enabled','revision','rows'])||typeof v.enabled!=='boolean'||!Array.isArray(v.rows)||v.rows.length>50||
    (v.enabled?!UUID(v.revision):v.revision!==null||v.rows.length!==0)||v.rows.some(x=>!exact(x,['text','receivedAtMs'])||!literal(x.text)||!time(x.receivedAtMs)))throw Error('Invalid sample.');
 return v;
}
export function broadcasterReviewPanel({call,node,button,row,text,chatMap,session}){
 const root=node('section',null,{'aria-label':'Local Twitch sample review'});
 const status=node('p','Off. Requires separate native owner consent.',{role:'status','aria-live':'polite'});
 const sample=node('div',null,{'aria-label':'Selected local Twitch sample rows'});
 const report=node('div',null,{'aria-label':'Local extractive Twitch report'});
 let owned=null,revision=null,enabled=false,pending=false,disposed=false,seq=0,checks=[],watch=null,lease=null,observing=false,receipt=null,mapReceipt=null,mapLease=null;
 const active=()=>!disposed&&root.isConnected;
 const start=button('Enable local sample review',()=>request('begin'));
 const refresh=button('Refresh local sample',()=>request('view'));
 const prepare=button('Prepare selected local review',()=>request('prepare'));
 const handoff=button('Review private local delivery',()=>request('handoff'));
 const dispatch=button('Deliver approved private snapshot',()=>request('dispatch'));
 const mapReview=button('Review private CRT snapshot',()=>request('mapReview'));
 const mapShow=button('Display approved private CRT',()=>request('mapShow'));
 const mapClear=button('Clear private CRT display',()=>{dropMap();status.textContent='Private CRT cleared.';sync();});
 function clearRemoteMap(ticket,token){if(UUID(ticket)&&UUID(token))try{void Promise.resolve(call('broadcastBroadcasterDisplayClear',ticket,token)).catch(()=>{});}catch{}}
 function dropMap(){
   const r=mapReceipt,l=mapLease;mapReceipt=mapLease=null;
   if(r){clearTimeout(r.timer);clearRemoteMap(r.ticket,r.token);}
   if(l){l.clear?.();clearRemoteMap(l.ticket,l.token);}
 }
 const clear=button('Clear local sample',()=>request('clear'));
 const stop=button('Stop local sample review',()=>end());
 function hide(){dropMap();receipt=null;observing=false;sample.replaceChildren();report.replaceChildren();checks=[];revision=null;if(watch!==null)clearInterval(watch);if(lease!==null)clearTimeout(lease);watch=lease=null;}
 function closeLocal(message){seq++;owned=null;enabled=false;pending=false;observing=false;hide();status.textContent=message;}
 function stopRemote(ticket){if(UUID(ticket))try{void Promise.resolve(call('broadcastBroadcasterStop',ticket)).catch(()=>{});}catch{}}
 function sync(){
   if(owned&&session()!==owned){const prior=owned;closeLocal('Local review cleared because the Twitch session changed.');stopRemote(prior);}
   if(mapReceipt&&chatMap?.capture()!==mapReceipt.epoch)dropMap();
   const available=!!session();
   start.disabled=!available||!!owned||pending;refresh.disabled=!available||!enabled||pending||!!receipt||!!mapReceipt;
   prepare.disabled=!available||!enabled||pending||!!receipt||!!mapReceipt||!revision||!checks.some(x=>x.input.checked);
   const selected=checks.filter(x=>x.input.checked);
   dispatch.disabled=!available||!enabled||pending||!revision||!receipt;
   handoff.disabled=!!receipt||!!mapReceipt||!available||!enabled||pending||!revision||!selected.length||selected.length>8||selected.reduce((n,x)=>n+new TextEncoder().encode(x.row.text).length,0)>2048;
   mapReview.disabled=!chatMap?.allowed()||!available||!enabled||pending||!!receipt||!!mapReceipt||!revision||!selected.length||selected.length>8||selected.reduce((n,x)=>n+new TextEncoder().encode(x.row.text).length,0)>2048;
   mapShow.disabled=!available||!enabled||pending||!mapReceipt||!chatMap?.allowed();
   mapClear.disabled=!mapReceipt&&!mapLease;
   for(const x of checks)x.input.disabled=pending||!!receipt||!!mapReceipt;
   clear.disabled=!available||!enabled||pending;stop.disabled=!owned;
 }
 function invalidate(message){seq++;pending=false;observing=false;hide();status.textContent=message;sync();}
 function beginWatch(){
   if(watch!==null)clearInterval(watch);
   const tick=async()=>{
     if(!active()||!owned||!revision||observing)return;
     const ticket=owned,rev=revision,serial=seq;observing=true;
     if(lease!==null)clearTimeout(lease);
     lease=setTimeout(()=>{if(active()&&owned===ticket&&revision===rev&&seq===serial)invalidate('Local sample display expired. Refresh manually.');},2000);lease?.unref?.();
     try{
       const v=await call('broadcastBroadcasterObserve',ticket,rev);
       if(!active()||owned!==ticket||revision!==rev||seq!==serial)return;
       if(!exact(v,['enabled','current'])||v.enabled!==true||v.current!==true){invalidate('Sample changed or ended. Refresh manually.');return;}
       const shown=mapLease;
       if(shown){
         const m=await call('broadcastBroadcasterDisplayObserve',ticket,shown.token);
         if(!active()||owned!==ticket||revision!==rev||seq!==serial)return;
         if(mapLease===shown&&(!exact(m,['current'])||m.current!==true)){dropMap();status.textContent='Private CRT expired or changed.';sync();}
       }
       clearTimeout(lease);lease=null;
     }catch{if(active()&&owned===ticket&&seq===serial)invalidate('Local sample status unavailable. Refresh manually.');}
     finally{if(seq===serial)observing=false;}
   };
   watch=setInterval(tick,1000);watch?.unref?.();
 }
 function render(v){
   hide();enabled=v.enabled;if(!enabled){closeLocal('Review stopped or unavailable.');sync();return;}
   revision=v.revision;checks=v.rows.map((r,i)=>{
     const input=node('input',null,{type:'checkbox','aria-label':'Select sample row '+(i+1)});
     input.addEventListener('change',()=>{report.replaceChildren();sync();});
     sample.append(row(input,node('p',(i+1)+'. '+new Date(r.receivedAtMs).toISOString()+' — '+r.text)));return {index:i+1,input,row:r};
   });
   status.textContent='Local review enabled. '+v.rows.length+' retained rows. Select exact rows; a new manual drain invalidates this selection.';
   beginWatch();
 }
 function renderReport(v,selected){
   const fields=['version','platform','selectedRows','distinctLiteralText','limitation','questions','repeatedSuggestions','questionCandidatesOmitted','suggestionCandidatesOmitted','draftInput'];
   if(!exact(v,fields)||v.version!=='liminal-twitch-review/1'||v.platform!=='twitch'||v.selectedRows!==selected.length||
     !Number.isInteger(v.distinctLiteralText)||v.distinctLiteralText<0||v.distinctLiteralText>selected.length||typeof v.limitation!=='string'||v.limitation.length>600)throw Error('Invalid review.');
   for(const list of [v.questions,v.repeatedSuggestions]){
     if(!Array.isArray(list)||list.length>20)throw Error('Invalid candidates.');
     for(const g of list)if(!exact(g,['text','selectedRows','firstReceiptMs','lastReceiptMs','indices'])||!literal(g.text)||!Array.isArray(g.indices)||g.indices.length!==g.selectedRows||
       g.indices.some(i=>!Number.isInteger(i)||i<1||i>selected.length||selected[i-1].text!==g.text)||!time(g.firstReceiptMs)||!time(g.lastReceiptMs))throw Error('Invalid candidate.');
   }
   const d=v.draftInput;if(!exact(d,['kind','instruction','source','messages'])||d.kind!=='untrusted-selected-twitch-sample'||typeof d.instruction!=='string'||d.instruction.length>1000||d.source!=='owner-selected local Twitch receipt sample'||!Array.isArray(d.messages)||d.messages.length!==selected.length||d.messages.some((r,i)=>!exact(r,['text','receivedAtMs'])||r.text!==selected[i].text||r.receivedAtMs!==selected[i].receivedAtMs))throw Error('Invalid draft.');
   report.replaceChildren(node('h4','Extractive local review (not AI output)'),node('p',v.selectedRows+' selected rows; '+v.distinctLiteralText+' distinct literal texts. '+v.limitation));
   for(const [label,list,omitted] of [['Question candidates',v.questions,v.questionCandidatesOmitted],['Repeated suggestion candidates',v.repeatedSuggestions,v.suggestionCandidatesOmitted]]){
     if(!Number.isSafeInteger(omitted)||omitted<0||omitted>50)throw Error('Invalid count.');
     report.append(node('h5',label),node('p',list.length+' shown; '+omitted+' omitted.'));
     for(const g of list)report.append(node('p',g.selectedRows+' selected row(s) — '+g.text));
   }
   const draft=node('pre',null,{'aria-label':'Untrusted local draft input'});draft.textContent=JSON.stringify(d,null,2);report.append(node('h5','Untrusted draft only · no model invoked'),draft);
 }
 async function request(kind){
   if(!active()||pending)return;
   if(kind==='begin'&&start.disabled||kind==='view'&&refresh.disabled||kind==='prepare'&&prepare.disabled||kind==='handoff'&&handoff.disabled||kind==='dispatch'&&dispatch.disabled||kind==='mapReview'&&mapReview.disabled||kind==='mapShow'&&mapShow.disabled||kind==='clear'&&clear.disabled)return;
   const ticket=kind==='begin'?session():owned,serial=++seq,rev=revision,approved=receipt,selected=checks.filter(x=>x.input.checked),mapApproved=mapReceipt,mapEpoch=kind==='mapReview'?chatMap?.capture():null;
   if(kind==='mapReview'){if(!mapEpoch)return;dropMap();}
   if(kind==='mapShow'){if(!mapApproved||chatMap?.capture()!==mapApproved.epoch||selected.length!==mapApproved.indices.length||selected.some((x,i)=>x.index!==mapApproved.indices[i])){dropMap();sync();return;}clearTimeout(mapApproved.timer);mapReceipt=null;}
   if(kind==='begin')owned=ticket;if(kind==='dispatch')receipt=null;pending=true;observing=false;if(lease!==null)clearTimeout(lease);lease=null;report.replaceChildren();sync();
   try{
     const sentElapsed=performance.now(),sentWall=Date.now();
     const v=kind==='mapReview'?await call('broadcastBroadcasterDisplayReview',ticket,{revision:rev,indices:selected.map(x=>x.index)}):kind==='mapShow'?await call('broadcastBroadcasterDisplayShow',ticket,mapApproved.token):kind==='dispatch'?await call('broadcastBroadcasterHandoffDispatch',ticket,approved):['prepare','handoff'].includes(kind)?await call(kind==='prepare'?'broadcastBroadcasterPrepare':'broadcastBroadcasterHandoff',ticket,{revision:rev,indices:selected.map(x=>x.index)}):
       await call({begin:'broadcastBroadcasterBegin',view:'broadcastBroadcasterView',clear:'broadcastBroadcasterClear'}[kind],ticket);
     if(!active()||owned!==ticket||session()!==ticket||seq!==serial){if(kind==='mapReview'&&v?.status==='approved-awaiting-display')clearRemoteMap(ticket,v.receipt);if(kind==='mapShow'&&v?.status==='displayed')clearRemoteMap(ticket,v.lease);if(kind==='begin'&&v?.enabled===true&&UUID(v.revision))try{void Promise.resolve(call('broadcastBroadcasterStopIfRevision',ticket,v.revision)).catch(()=>{});}catch{}return;}
     if(kind==='mapReview'){
       if(revision!==rev)throw Error('Stale sample.');
       if(v?.status==='approved-awaiting-display'&&exact(v,['status','receipt','ttlMs'])&&UUID(v.receipt)&&Number.isSafeInteger(v.ttlMs)&&v.ttlMs>0&&v.ttlMs<=30000){
         if(chatMap?.capture()!==mapEpoch){clearRemoteMap(ticket,v.receipt);return;}
         const elapsed=performance.now()-sentElapsed,wall=Date.now()-sentWall,remaining=v.ttlMs-Math.ceil(Math.max(elapsed,wall));
         if(!Number.isFinite(elapsed)||!Number.isFinite(wall)||elapsed<0||wall<0||remaining<1){clearRemoteMap(ticket,v.receipt);status.textContent='Private CRT approval expired.';return;}
         const r={ticket,token:v.receipt,epoch:mapEpoch,indices:selected.map(x=>x.index),timer:null};mapReceipt=r;
         r.timer=setTimeout(()=>{if(mapReceipt===r){dropMap();status.textContent='Private CRT approval expired.';sync();}},remaining);r.timer?.unref?.();
         status.textContent='CRT approved. Choose Display approved private CRT while this route is still open.';
       }else if(exact(v,['status'])&&['cancelled','unavailable'].includes(v.status)){status.textContent='Private CRT '+v.status+'.';}
       else throw Error('Invalid display approval.');
     }else if(kind==='mapShow'){
       if(revision!==rev||chatMap?.capture()!==mapApproved.epoch||!exact(v,['status','lease','ttlMs','rows'])||v.status!=='displayed'||!UUID(v.lease)||!Number.isSafeInteger(v.ttlMs)||v.ttlMs<1||v.ttlMs>30000||!Array.isArray(v.rows)||v.rows.length!==selected.length||
          v.rows.some((r,i)=>!exact(r,['text','receivedAtMs'])||!literal(r.text)||r.text!==selected[i].row.text||r.receivedAtMs!==selected[i].row.receivedAtMs)){
          if(UUID(v?.lease))clearRemoteMap(ticket,v.lease);throw Error('Invalid or stale private snapshot.');
       }
       const elapsed=performance.now()-sentElapsed,wall=Date.now()-sentWall;
       const remaining=v.ttlMs-Math.ceil(Math.max(elapsed,wall));
       if(!Number.isFinite(elapsed)||!Number.isFinite(wall)||elapsed<0||wall<0||remaining<1){clearRemoteMap(ticket,v.lease);throw Error('Private snapshot response expired.');}
       const local={ticket,token:v.lease,clear:null};mapLease=local;
       const cleanup=chatMap.show(v.rows,remaining,mapApproved.epoch,()=>active()&&owned===ticket&&session()===ticket&&revision===rev&&mapLease===local,()=>{
         if(mapLease===local){mapLease=null;clearRemoteMap(ticket,local.token);status.textContent='Private CRT cleared.';sync();}
       });
       if(!cleanup){if(mapLease===local)dropMap();status.textContent='Physical display unavailable.';}else{local.clear=cleanup;status.textContent='Private CRT snapshot shown locally. Not live chat or OBS.';}
     }else if(kind==='prepare'){if(revision!==rev)throw Error('Stale sample.');renderReport(v,selected.map(x=>x.row));}
     else if(kind==='handoff'&&v?.status==='approved-awaiting-dispatch'){
       if(revision!==rev||!exact(v,['status','receipt','cleanupFailed'])||v.cleanupFailed!==false||!UUID(v.receipt))throw Error('Private delivery unavailable.');
       receipt=v.receipt;status.textContent='Approved. Choose Deliver approved private snapshot while this pane is open. No listener started.';
     }else if(kind==='handoff'||kind==='dispatch'){
       if(revision!==rev||!exact(v,['status','cleanupFailed'])||typeof v.cleanupFailed!=='boolean'||!['delivered','cancelled','unavailable','cleanup-unconfirmed'].includes(v.status))throw Error('Private delivery unavailable.');
       status.textContent=v.cleanupFailed||v.status==='cleanup-unconfirmed'?'Private delivery cleanup unconfirmed. Stop review and inspect local cleanup.':v.status==='delivered'?'Private one-time local delivery verified. Receiver and listener closed. No public output.':v.status==='cancelled'?'Private delivery cancelled.':'Private delivery unavailable; select recent receipts.';
     }else render(projection(v));
   }catch{if(active()&&owned===ticket&&seq===serial){if(kind==='begin'){closeLocal('Local review unavailable.');stopRemote(ticket);sync();}else invalidate('Sample unavailable or changed. Refresh manually.');}}
   finally{if(active()&&seq===serial){pending=false;sync();}}
 }
 function end(){const prior=owned;closeLocal('Local sample review stopped.');stopRemote(prior);sync();}
 function onDrain(){if(owned&&enabled)invalidate('New manual drain changed the sample. Refresh to select rows.');}
 function cleanup(){if(disposed)return;disposed=true;window.removeEventListener('focus',sync);end();}
 root.append(node('h3','The Broadcaster · local Twitch review'),text('Explicitly enable future manually drained local rows, then refresh and select exact rows. Questions/repeated suggestions use literal wording only, not audience metrics. No AI, tools, storage, clipboard or publication.',true),
   row(start,refresh,clear,stop),status,sample,row(prepare,handoff,dispatch),row(mapReview,mapShow,mapClear),text('Optional private CRT: exact selected recent rows; separate native review then explicit display. Clears on blur, route, new manual drain, Stop or expiry. Not live chat or public OBS.',true),text('Private delivery: select up to 8 recent rows (2 KiB, within 30 seconds of actual receipt). Separate native exact approval, then explicit delivery click; one bundled local receiver, no public OBS, no raw capability or extra provider read.',true),report);
 if(chatMap)window.addEventListener('focus',sync);sync();return {element:root,sync,cleanup,onDrain};
}
