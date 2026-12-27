// A mounted owner-only handoff for the existing private native counts slot.
// Native URL and body never enter this renderer. Every step is separate.
const opaque=v=>typeof v==='string'&&v.length===36&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(v);
const exact=(r,fields)=>r&&typeof r==='object'&&!Array.isArray(r)&&Object.keys(r).length===fields.length&&fields.every(k=>Object.hasOwn(r,k));
const approved=r=>exact(r,['status','ticket'])&&r.status==='approved-awaiting-dispatch'&&opaque(r.ticket);
const states=new Set(['approved-awaiting-dispatch','binding','listening','stopped','consumed','cleanup-failed','unavailable']);
const stateReply=r=>exact(r,['state','cleanupPending','cleanupFailed'])&&states.has(r.state)&&typeof r.cleanupPending==='boolean'&&typeof r.cleanupFailed==='boolean';
export function mountTimeHistoryPrivate(host,{call,node,button,text,view,active}){
  const status=node('p','Nothing shared.',{role:'status','aria-live':'polite','data-time-history-private-status':'true'});
  const controls=node('div');
  let receipt=null,phase='idle',dead=false,busy=false,timer=null,serial=0,renderEpoch=0;
  const valid=()=>!dead&&active()&&host.isConnected;
  const same=n=>valid()&&serial===n;
  const clearTimer=()=>{if(timer!==null)clearTimeout(timer);timer=null;};
  async function stopExact(ticket){
    if(!opaque(ticket))return null;
    for(let i=0;i<2;i++){
      let timeout;
      try{
        const r=await Promise.race([Promise.resolve().then(()=>call('timeHistoryPrivateStop',ticket)),new Promise(resolve=>{timeout=setTimeout(()=>resolve(null),300);})]);
        if(stateReply(r)&&r.state!=='unavailable')return r;
      }catch{}finally{if(timeout!==undefined)clearTimeout(timeout);}
    }
    return null;
  }
  const stopMessage=r=>!r||r.cleanupFailed?'Cleanup unconfirmed. No success assumed; use Stop All if needed. Native authorization expires within its original limit.':
    r.cleanupPending?'Local cleanup pending. No closure assumed.':r.state==='consumed'?'One local response consumed; listener closure observed.':r.state==='stopped'?'Private handoff stopped; listener closure observed.':'Cleanup unconfirmed. No success assumed.';
  const reset=()=>{serial++;clearTimer();const id=receipt;receipt=null;phase='idle';busy=false;return id;};
  const clear=()=>{
    if(dead)return;
    dead=true;const id=reset();if(id)void stopExact(id);
    controls.replaceChildren();status.textContent='Private handoff view cleared.';
  };
  function render(){
    if(dead)return;
    const epoch=++renderEpoch;
    const control=(label,fn,disabled)=>{
      const b=button(label,()=>{if(valid()&&renderEpoch===epoch&&b.isConnected&&!b.disabled)fn();},false,disabled);
      return b;
    };
    controls.replaceChildren(
      control('Review private Time History read',review,busy||phase!=='idle'),
      control('Start one-time Time History listener',dispatch,busy||phase!=='approved'),
      control('Copy Time History URL in native dialog',copy,busy||phase!=='listening'),
      control('Check Time History handoff status',check,busy||!receipt),
      control('Stop private Time History handoff',stop,phase==='idle')
    );
  }
  function expire(n){
    if(!same(n))return;
    const id=reset();
    if(id)void stopExact(id);
    status.textContent='Private handoff expired or cancelled locally. No cleanup success assumed.';render();
  }
  async function review(){
    if(!valid()||busy||phase!=='idle')return;
    const n=++serial;busy=true;phase='reviewing';
    timer=setTimeout(()=>expire(n),30000);timer?.unref?.();
    status.textContent='Review the exact historical counts in the native dialog.';render();
    try{
      const r=await call('timeHistoryPrivateReview',view.worldId,view.scope,view.revision);
      if(!same(n)){
        if(r?.status==='approved-awaiting-dispatch'&&opaque(r.ticket))void stopExact(r.ticket);
        return;
      }
      if(approved(r)){receipt=r.ticket;phase='approved';status.textContent='Approved, not listening. Start separately if still desired.';}
      else{if(r?.status==='approved-awaiting-dispatch'&&opaque(r.ticket))void stopExact(r.ticket);clearTimer();phase='idle';status.textContent='Private Time History review cancelled or unavailable.';}
    }catch{if(same(n)){clearTimer();phase='idle';status.textContent='Private Time History review unavailable.';}}
    finally{if(same(n)){busy=false;render();}}
  }
  async function dispatch(){
    if(!valid()||busy||phase!=='approved'||!receipt)return;
    const n=serial,id=receipt;busy=true;phase='binding';render();
    try{
      const r=await call('timeHistoryPrivateDispatch',id);
      if(!same(n)){void stopExact(id);return;}
      if(exact(r,['status','ticket'])&&r.status==='listening'&&r.ticket===id){phase='listening';status.textContent='One-time local listener prepared. No URL copied. Use the separate native dialog.';}
      else{reset();void stopExact(id);status.textContent='Listener not verified; cleanup requested.';}
    }catch{void stopExact(id);if(same(n)){reset();status.textContent='Listener unavailable; cleanup requested.';}}
    finally{if(same(n)){busy=false;render();}else if(valid())render();}
  }
  async function copy(){
    if(!valid()||busy||phase!=='listening'||!receipt)return;
    const n=serial,id=receipt;busy=true;render();
    try{
      const r=await call('timeHistoryPrivateCopy',id);
      if(!same(n)){void stopExact(id);return;}
      if(exact(r,['status'])&&r.status==='copied'){phase='copied';status.textContent='Native copy confirmed. Paste only into a compatible trusted local Godot Time History receiver before expiry.';}
      else status.textContent='Copy cancelled or unavailable. Check status before assuming the listener still exists.';
    }catch{if(same(n))status.textContent='Copy unavailable; no successful copy assumed.';}
    finally{if(same(n)){busy=false;render();}}
  }
  async function check(){
    if(!valid()||busy||!receipt)return;
    const n=serial,id=receipt;busy=true;render();
    try{
      const r=await call('timeHistoryPrivateStatus',id);
      if(!same(n))return;
      if(!stateReply(r)||r.cleanupFailed)status.textContent='Local cleanup unverified; use Stop All if needed.';
      else if(r.cleanupPending)status.textContent='Local cleanup pending; no closure assumed.';
      else if(r.state==='consumed'){reset();status.textContent='One local response consumed; listener closure observed. No claim about recipient display.';}
      else if(r.state==='stopped'){reset();status.textContent='Private handoff stopped; listener closure observed.';}
      else if(r.state==='unavailable'){reset();status.textContent='Private handoff unavailable; no cleanup success assumed.';}
      else if(r.state==='listening')status.textContent='One-time listener prepared; not a live feed.';
      else if(r.state==='approved-awaiting-dispatch')status.textContent='Approved, not listening.';
      else status.textContent='Local status pending; no response or closure assumed.';
    }catch{if(same(n))status.textContent='Status unavailable; no cleanup success assumed.';}
    finally{if(same(n)){busy=false;render();}else if(valid())render();}
  }
  function stop(){
    if(!valid()||phase==='idle')return;
    const id=reset(),n=serial;
    status.textContent='Local handoff cancelled. Cleanup requested where a ticket is known; late authorization will not dispatch.';render();
    if(id)void stopExact(id).then(r=>{if(same(n)&&phase==='idle')status.textContent=stopMessage(r);});
  }
  host.append(node('h4','Private local Time History handoff'),text('Optional one-time counts-only historical handoff. Native review, separate listener start and separate native URL copy. Other local processes or clipboard synchronization can expose the capability. No live or authenticated data; never share publicly or use for OBS. Leaving or changing the view requests exact stop; if cleanup cannot be confirmed, use Stop All. The original native expiry still applies. Manual JSON remains available.',true),status,controls);
  render();return clear;
}
