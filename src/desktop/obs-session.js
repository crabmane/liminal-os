'use strict';
// Privileged owner-controlled local Browser Source lifecycle. No IPC, native
// dialog implementation, clipboard/browser, provider transport or persistence.
const {randomUUID}=require('node:crypto');
const {createObsOverlay,VERSION,LIMITS}=require('../core/obs-overlay');
const PROVIDERS=Object.freeze(['twitch','youtube','kick']);
const STATES=Object.freeze(['live','unknown','disconnected']);
const fail=()=>Error('The local overlay is unavailable or changed.');
const exact=(x,k)=>!!x&&typeof x==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(x))&&Reflect.ownKeys(x).length===k.length&&k.every(p=>Object.hasOwn(Object.getOwnPropertyDescriptor(x,p)??{},'value'));
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(x);
const ref=x=>!!x&&(typeof x==='object'||typeof x==='function');
const validScope=x=>exact(x,['organizationId','worldId','instance','owner'])&&id(x.organizationId)&&id(x.worldId)&&ref(x.instance)&&ref(x.owner);
const sameScope=(a,b)=>validScope(a)&&validScope(b)&&a.organizationId===b.organizationId&&a.worldId===b.worldId&&a.instance===b.instance&&a.owner===b.owner;
const closure=s=>typeof s?.cleanupFailed==='boolean'&&s.closeConfirmed===true&&s.cleanupPending===false&&s.bindingPending===false&&s.listenerOpen===false&&s.trackedSockets===0;
function selection(input){
 if(!exact(input,['providers'])||!Array.isArray(input.providers)||input.providers.length<1||input.providers.length>3||Reflect.ownKeys(input.providers).length!==input.providers.length+1)throw fail();
 const names=[];
 for(let i=0;i<input.providers.length;i++){
   const d=Object.getOwnPropertyDescriptor(input.providers,String(i));
   if(!d||!Object.hasOwn(d,'value')||!PROVIDERS.includes(d.value)||names.includes(d.value))throw fail();
   names.push(d.value);
 }
 return PROVIDERS.filter(k=>names.includes(k));
}
function capability(raw){
 if(typeof raw!=='string'||!/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}\/overlay\/[A-Za-z0-9_-]{43}$/.test(raw))throw fail();
 const u=new URL(raw),port=Number(u.port);
 if(u.href!==raw||port<1||port>65535)throw fail();
 return raw;
}
function createObsSession({scope,confirmStart,confirmReveal,reveal,observe,overlayFactory=createObsOverlay,setTimer=setTimeout,clearTimer=clearTimeout,canProceed=()=>true}={}){
 if([scope,confirmStart,confirmReveal,reveal,observe,overlayFactory,setTimer,clearTimer,canProceed].some(f=>typeof f!=='function'))throw fail();
 let current=null,retiring=null,cleanupFailed=false,nativeBusy=false;
 const permitted=()=>{try{return canProceed()===true;}catch{return false;}};
 function actual(){try{const s=scope();return validScope(s)?s:null;}catch{return null;}}
 function cleanup(){
   if(retiring)try{const r=retiring.status();if(r?.cleanupFailed!==false)cleanupFailed=true;if(closure(r))retiring=null;}catch{cleanupFailed=true;}
 }
 function observeCleanup(){
   let pending=false,failed=cleanupFailed;
   try{
     if(retiring){const r=retiring.observe();pending=!closure(r);failed=failed||r?.cleanupFailed!==false;}
     else if(current?.overlay){const r=current.overlay.observe();pending=r?.cleanupPending===true||r?.bindingPending===true;failed=failed||r?.cleanupFailed!==false;}
   }catch{pending=true;failed=true;}
   return {active:!!current?.live,pending,failed};
 }
 function idle(){cleanup();return {state:cleanupFailed||retiring?'cleanup-blocked':'idle',ticket:null,busy:false,providers:[],cleanupPending:!!retiring,cleanupFailed,reason:cleanupFailed?'cleanup-failed':null};}
 function finish(s,state,reason=null){
   if(!s.live)return;
   s.live=false;s.state=state;s.reason=reason;s.busy=false;s.url=null;
   if(s.timer!==null){try{clearTimer(s.timer);}catch{cleanupFailed=true;}s.timer=null;}
   if(s.overlay){
     retiring=s.overlay;try{if(retiring.stop()?.cleanupFailed!==false)cleanupFailed=true;}catch{cleanupFailed=true;}
     s.overlay=null;
   }
   cleanup();
 }
 function clear(){const s=current;current=null;if(s)finish(s,'stopped');cleanup();}
 function matches(s){if(current!==s)return false;if(!sameScope(s.scope,actual())){clear();return false;}return true;}
 const active=s=>s.live&&matches(s);
 function reconcile(s){
   if(!active(s)||!s.overlay)return;
   try{
     const v=s.overlay.status();
     if(v?.cleanupFailed!==false){cleanupFailed=true;finish(s,'cleanup-blocked','cleanup-failed');return;}
     if(s.state==='listening'&&(v.state!=='listening'||v.listenerOpen!==true)){finish(s,v.state==='failed'?'failed':'stopped',v.state==='failed'?'source-failed':null);}
   }catch{cleanupFailed=true;finish(s,'cleanup-blocked','cleanup-failed');}
 }
 function view(s){
   if(!s||!matches(s))return idle();
   reconcile(s);if(!matches(s))return idle();cleanup();
   const block=cleanupFailed||!!retiring;
   return {state:block?'cleanup-blocked':s.state,ticket:s.ticket,busy:block?false:s.busy,providers:s.live?s.providers.slice():[],
     cleanupPending:!!retiring,cleanupFailed,reason:cleanupFailed?'cleanup-failed':block?null:s.reason};
 }
 const status=()=>view(current);
 function slot(ticket){const s=current;if(!s||ticket!==s.ticket||!matches(s))throw fail();reconcile(s);if(!matches(s))throw fail();return s;}
 function refresh(s){
   if(!active(s)||s.state!=='listening')return;
   if(!permitted()){finish(s,'stopped');return;}
   reconcile(s);if(!active(s))return;
   const providers={};
   for(const name of s.providers){
     let observed;try{observed=observe(name);}catch{}
     if(!active(s))return;
     providers[name]=STATES.includes(observed)?observed:'unknown';
   }
   try{
     s.overlay.update({version:VERSION,providers});if(!active(s))return;
     s.timer=setTimer(()=>{s.timer=null;refresh(s);},LIMITS.refreshMs);s.timer?.unref?.();
   }catch{if(active(s))finish(s,'failed','source-failed');}
 }
 async function begin(input){
   const providers=selection(input);status();if(cleanupFailed||retiring||current?.live||nativeBusy||!permitted())throw fail();
   const a=actual();if(!a)throw fail();
   const s={scope:{...a},ticket:randomUUID(),providers,live:true,state:'confirming',reason:null,busy:true,overlay:null,url:null,timer:null};
   current=s;
   try{
     let approved;nativeBusy=true;try{approved=await confirmStart({providers:providers.slice()});}finally{nativeBusy=false;}
     if(!active(s))return idle();
     if(approved!==true||!permitted()){finish(s,'cancelled','owner-cancelled');return view(s);}
     s.state='binding';s.overlay=overlayFactory({enabled:true},{scope});if(!active(s))return current===s?view(s):idle();if(!permitted()){finish(s,'cancelled','owner-cancelled');return view(s);}
     // Constructed service is inert until exact owner approval; no status can
     // expose its capability or initiate any provider request.
     const r=await s.overlay.start({approved:true,providers:providers.slice()});
     if(!active(s))return current===s?view(s):idle();
     if(!permitted()){finish(s,'cancelled','owner-cancelled');return view(s);}
     if(!exact(r,['url']))throw fail();s.url=capability(r.url);
     const v=s.overlay.status();if(v?.state!=='listening'||v.listenerOpen!==true||v.cleanupFailed!==false)throw fail();
     s.state='listening';refresh(s);
   }catch{if(active(s))finish(s,'failed','source-failed');}
   finally{s.busy=false;}
   return current===s?view(s):idle();
 }
 async function nativeReveal(ticket){
   const s=slot(ticket);
   if(!s.live||s.busy||s.state!=='listening'||!s.url||nativeBusy||!permitted())return view(s);
   s.busy=true;s.reason=null;nativeBusy=true;let mayTake=true,took=false;
   try{
     const allowed=await confirmReveal({providers:s.providers.slice()});
     if(!active(s))return current===s?view(s):idle();
     reconcile(s);if(!active(s))return current===s?view(s):idle();
     if(allowed===true&&permitted()){
       // One-use accessor, invoked by trusted native code immediately before
       // showing/copying. A delayed callback cannot recover a stale URL.
       const takeUrl=()=>{
         if(!mayTake||!active(s)||!s.busy||s.state!=='listening'||!s.url||!permitted())throw fail();
         reconcile(s);if(!active(s)||!s.url)throw fail();
         mayTake=false;took=true;return s.url;
       };
       let result;try{result=reveal(takeUrl);}finally{mayTake=false;}
       const copied=await result;
       if(active(s)&&took&&copied===true&&permitted())s.reason='url-copied';
     }else if(active(s))s.reason='owner-cancelled';
   }catch{if(active(s))s.reason='reveal-failed';}
   finally{mayTake=false;s.busy=false;nativeBusy=false;}
   return current===s?view(s):idle();
 }
 function stop(ticket){const s=slot(ticket);finish(s,'stopped');return view(s);}
 const arity=(a,n)=>{if(a.length!==n)throw fail();};
 return Object.freeze({clear,observeCleanup,actions:Object.freeze({
   broadcastObsStatus:(...a)=>{arity(a,0);return status();},
   broadcastObsBegin:(...a)=>{arity(a,1);return begin(a[0]);},
   broadcastObsReveal:(...a)=>{arity(a,1);return nativeReveal(a[0]);},
   broadcastObsStop:(...a)=>{arity(a,1);return stop(a[0]);}
 })});
}
module.exports={createObsSession};
