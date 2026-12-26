'use strict';
// Privileged, explicit one-session YouTube connection. Renderer receives only
// status, opaque local ticket and bounded literal text; never paths or OAuth data.
const {randomUUID}=require('node:crypto');
const {performance}=require('node:perf_hooks');
const {createYouTubeLoopbackCoordinator}=require('../core/youtube-loopback-coordinator');
const {createYouTubeReader,LIMITS}=require('../core/youtube-live-reader');
const {AUTH,SCOPE}=require('../core/youtube-desktop-oauth');
const {reflectsCredential}=require('../core/credential-reflection');
const {readConfig}=require('./youtube-config');
const exact=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x))&&Reflect.ownKeys(x).length===k.length&&k.every(p=>Object.hasOwn(x,p)&&Object.hasOwn(Object.getOwnPropertyDescriptor(x,p),'value'));
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(x);
const chatId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,256}={0,2}$/.test(x);
const ref=x=>!!x&&(typeof x==='object'||typeof x==='function');
const validScope=x=>exact(x,['organizationId','worldId','instance','owner'])&&id(x.organizationId)&&id(x.worldId)&&ref(x.instance)&&ref(x.owner);
const sameScope=(a,b)=>validScope(a)&&validScope(b)&&a.organizationId===b.organizationId&&a.worldId===b.worldId&&a.instance===b.instance&&a.owner===b.owner;
const textOk=x=>typeof x==='string'&&x.length>0&&x.length<=500&&!/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\uFFFD]/u.test(x);
const timeOk=x=>Number.isSafeInteger(x)&&x>=0&&x<=8640000000000000;
const elapsedOk=x=>Number.isFinite(x)&&x>=0&&x<=Number.MAX_SAFE_INTEGER;
const fail=()=>Error('The local YouTube session is unavailable or changed. Reopen Broadcast.');
const CAP=100;
const closureSettled=s=>s?.cleanupFailed===false&&s.closeConfirmed===true&&s.cleanupPending===false&&
  s.listenerOpen===false&&s.bindingPending===false&&s.trackedSockets===0;
function verifiedUrl(raw,clientId,secret){
  if(typeof raw!=='string'||raw.length>4096||reflectsCredential(raw,secret))throw fail();
  const u=new URL(raw),p=u.searchParams,port=/^http:\/\/127\.0\.0\.1:([1-9]\d{3,4})$/.exec(p.get('redirect_uri')??'');
  if(u.origin+u.pathname!==AUTH||u.hash||u.username||u.password||[...p].length!==7||
    p.get('client_id')!==clientId||!port||Number(port[1])<1024||Number(port[1])>65535||
    p.get('response_type')!=='code'||p.get('scope')!==SCOPE||p.get('code_challenge_method')!=='S256'||
    !/^[A-Za-z0-9_-]{43}$/.test(p.get('state')??'')||!/^[A-Za-z0-9_-]{43}$/.test(p.get('code_challenge')??''))throw fail();
  return u.href;
}
function createYouTubeSession({scope,confirm,selectConfig,openBrowser,coordinatorFactory=createYouTubeLoopbackCoordinator,readerFactory=createYouTubeReader,now=Date.now,elapsedNow=()=>performance.now(),setTimer=setTimeout,clearTimer=clearTimeout,canProceed=()=>true}={}){
  if([scope,confirm,selectConfig,openBrowser,coordinatorFactory,readerFactory,now,elapsedNow,setTimer,clearTimer,canProceed].some(f=>typeof f!=='function'))throw fail();
  let current=null,retiring=null,cleanupBlocked=false;
  const permitted=()=>{try{return canProceed()===true;}catch{return false;}};
  function actual(){try{const s=scope();return validScope(s)?s:null;}catch{return null;}}
  function coexistenceBlocked(){
    if(cleanupBlocked)return true;
    try{
      if(current?.live&&!sameScope(current.scope,actual()))return true;
      const pending=retiring?.status();
      if(retiring&&!closureSettled(pending))return true;
      const v=current?.coordinator?.status();
      if(current?.coordinator&&(!v||typeof v.cleanupFailed!=='boolean'))return true;
      return v?.cleanupFailed===true||v?.reason==='cleanup-failed'||v?.state==='cleanup-blocked'||v?.cleanupPending===true||
        !!(v&&['denied','expired','failed','stopped'].includes(v.state)&&!closureSettled(v));
    }catch{return true;}
  }
  function observeCleanup(){
    let pending=false,failed=cleanupBlocked;
    try{
      if(retiring){const s=retiring.status();pending=!closureSettled(s);failed=failed||s?.cleanupFailed!==false;}
      else if(current?.coordinator){const s=current.coordinator.status();pending=s?.cleanupPending===true;failed=failed||s?.cleanupFailed!==false;}
    }catch{failed=true;pending=true;}
    return {active:!!current?.live,pending,failed};
  }
  function observeConnection(){
    try{
      if(cleanupBlocked||retiring)return 'unknown';
      const s=current;if(!s?.live)return 'disconnected';
      if(!sameScope(s.scope,actual())||s.coordinator?.status()?.cleanupFailed!==false)return 'unknown';
      if(s.state!=='reading'||!s.reader)return 'unknown';
      if(s.reader.status().status!=='reading')return 'disconnected';
      const stamp=now(),elapsed=elapsedNow(),receipt=s.lastVerifiedPoll;
      // A successfully verified poll, even an empty page, establishes recent
      // local reader contact. Authorization alone is not reader evidence.
      return timeOk(stamp)&&elapsedOk(elapsed)&&timeOk(receipt?.wall)&&elapsedOk(receipt?.elapsed)&&stamp>=receipt.wall&&elapsed>=receipt.elapsed&&stamp-receipt.wall<=60000&&elapsed-receipt.elapsed<=60000?'live':'unknown';
    }catch{return 'unknown';}
  }
  function cleanupStatus(){
    if(retiring)try{const s=retiring.status();if(s.cleanupFailed===true)cleanupBlocked=true;
      if(closureSettled(s))retiring=null;
    }catch{cleanupBlocked=true;}
  }
  const idle=()=>{cleanupStatus();return {state:cleanupBlocked||retiring?'cleanup-blocked':'idle',ticket:null,busy:false,queuedEvents:0,gap:cleanupBlocked,reason:cleanupBlocked?'cleanup-failed':null};};
  function finish(s,state,reason,gap=false){
    if(!s.live)return;
    s.live=false;s.state=state;s.reason=reason;s.gap=s.gap||gap;s.busy=false;
    s.url=s.secret=s.guard=null;s.lastVerifiedPoll=null;s.events.length=0;s.opened=false;
    if(s.timer!==null){try{clearTimer(s.timer);}catch{cleanupBlocked=true;}s.timer=null;}
    try{s.reader?.stop();}catch{cleanupBlocked=true;}
    try{if(s.coordinator){retiring=s.coordinator;if(s.coordinator.stop()?.cleanupFailed===true)cleanupBlocked=true;}}catch{cleanupBlocked=true;}
    s.reader=s.coordinator=null;cleanupStatus();
    if(cleanupBlocked){s.state='cleanup-blocked';s.reason='cleanup-failed';s.gap=true;}
  }
  function clear(){const old=current;current=null;if(old)finish(old,'stopped',null);cleanupStatus();}
  function matches(s){if(current!==s)return false;if(!sameScope(s.scope,actual())){clear();return false;}return true;}
  const active=s=>s.live&&matches(s);
  function allowAuthorization(s){if(!active(s))return false;if(!permitted()){finish(s,'failed','authorization-failed');return false;}return true;}
  function reconcile(s){
    if(!active(s))return;
    try{
      if(s.coordinator){
        const c=s.coordinator.status();
        if(c.cleanupFailed===true){finish(s,'cleanup-blocked','cleanup-failed',true);cleanupBlocked=true;return;}
        if(['denied','expired','failed','stopped'].includes(c.state)){finish(s,c.state==='stopped'?'failed':c.state,c.state==='denied'?'authorization-denied':c.state==='expired'?'authorization-expired':'authorization-failed');return;}
      }
      if(s.reader&&s.reader.status().status!=='reading')finish(s,'stopped','reader-ended',true);
    }catch{finish(s,'failed','session-failed',true);}
  }
  function view(s){
    if(!s||!matches(s))return idle();reconcile(s);
    if(!matches(s))return idle();cleanupStatus();
    if(cleanupBlocked||retiring)return {state:'cleanup-blocked',ticket:s.ticket,busy:false,queuedEvents:0,gap:cleanupBlocked||s.gap,reason:cleanupBlocked?'cleanup-failed':null};
    return {state:s.state,ticket:s.ticket,busy:s.busy,queuedEvents:s.events.length,gap:s.gap,reason:s.reason};
  }
  const status=()=>view(current);
  function slot(ticket){
    const s=current;if(!s||ticket!==s.ticket||!matches(s))throw fail();
    reconcile(s);if(!matches(s))throw fail();return s;
  }
  function authorized(s,grant){
    if(!s.opened||s.state!=='awaiting-authorization'||!allowAuthorization(s)||s.reader||typeof s.guard!=='function'||!exact(grant,['accessToken','scopes','expiresAtMs'])||
      !Array.isArray(grant.scopes)||grant.scopes.length!==1||grant.scopes[0]!==SCOPE||!timeOk(grant.expiresAtMs))throw fail();
    const at=now();if(!timeOk(at)||grant.expiresAtMs<=at||s.guard(s.selected)||s.guard(grant.accessToken))throw fail();
    try{
      s.reader=readerFactory({enabled:true,liveChatId:s.selected},{privateGuard:value=>typeof s.guard!=='function'||s.guard(value)});
      if(s.reader.start({...grant,liveChatId:s.selected}).status!=='reading')throw fail();
      s.state='reading';s.url=null;
      s.timer=setTimer(()=>{if(active(s))finish(s,'expired','authorization-expired',true);},Math.min(LIMITS.sessionMs,grant.expiresAtMs-at));s.timer?.unref?.();
    }catch{if(active(s))finish(s,'failed','authorization-failed');throw fail();}
  }
  async function begin(input){
    if(!exact(input,['liveChatId'])||!chatId(input.liveChatId))throw fail();
    status();cleanupStatus();if(cleanupBlocked||retiring||current?.live)throw fail();
    if(!permitted())return {...idle(),state:'cancelled',reason:'owner-cancelled'};
    const a=actual();if(!a)throw fail();
    const s={scope:{...a},ticket:randomUUID(),selected:input.liveChatId,live:true,state:'confirming',reason:null,busy:true,events:[],gap:false,url:null,secret:null,guard:null,opened:false,coordinator:null,reader:null,timer:null,lastVerifiedPoll:null};
    current=s;
    try{
      const approved=await confirm({liveChatId:s.selected});if(!active(s))return idle();
      if(approved!==true||!permitted()){finish(s,'cancelled','owner-cancelled');return view(s);}
      s.state='selecting-config';
      const file=await selectConfig();if(!active(s))return idle();
      if(file===null||!permitted()){finish(s,'cancelled','owner-cancelled');return view(s);}
      let config;
      try{config=readConfig(file);s.secret=config.clientSecret??null;if(reflectsCredential(s.selected,s.secret))throw fail();}
      catch{finish(s,'failed','config-refused');return view(s);}
      s.state='binding';
      s.coordinator=coordinatorFactory({enabled:true,...config},{onToken:grant=>authorized(s,grant),onGuard:guard=>{if(!s.opened||s.state!=='awaiting-authorization'||!allowAuthorization(s)||typeof guard!=='function'||s.guard)throw fail();s.guard=guard;s.secret=null;},canAccept:()=>s.opened&&s.state==='awaiting-authorization'&&allowAuthorization(s)});
      const result=await s.coordinator.start({approved:true});if(!active(s))return idle();
      if(!exact(result,['status','authorizationUrl'])||result.status!=='awaiting-authorization')throw fail();
      s.url=verifiedUrl(result.authorizationUrl,config.clientId,s.secret);s.state='awaiting-browser';
    }catch{if(active(s))finish(s,'failed','authorization-failed');}
    finally{s.busy=false;}
    return current===s?view(s):idle();
  }
  async function open(ticket){
    const s=slot(ticket);if(!s.live||s.busy||s.state!=='awaiting-browser'||!s.url||s.opened)return view(s);
    if(!permitted()){finish(s,'failed','browser-open-failed');return view(s);}
    s.busy=true;s.opened=true;s.state='awaiting-authorization';
    const url=s.url;s.url=null;
    try{await openBrowser(url);if(active(s)&&!permitted())finish(s,'failed','browser-open-failed');}
    catch{if(active(s))finish(s,'failed','browser-open-failed');}
    finally{s.busy=false;}
    return current===s?view(s):idle();
  }
  async function poll(ticket){
    const s=slot(ticket);if(!s.live||s.busy||s.state!=='reading')return view(s);
    if(!permitted()){finish(s,'failed','authorization-failed');return view(s);}
    s.busy=true;
    try{
      const result=await s.reader.poll();if(!active(s))return idle();
      if(result.status==='received'){
        const at=now();if(!timeOk(at)||!Array.isArray(result.messages)||result.messages.length>LIMITS.items)throw fail();
        const projected=[];
        for(const row of result.messages){
          if(!exact(row,['id','publishedAt','text'])||!textOk(row.text)||[row.id,row.publishedAt,row.text].some(x=>typeof s.guard!=='function'||s.guard(x)))throw fail();
          projected.push({text:row.text,receivedAtMs:at});
        }
        let elapsed;try{elapsed=elapsedNow();}catch{}
        s.lastVerifiedPoll=elapsedOk(elapsed)?{wall:at,elapsed}:null;s.events.push(...projected);if(s.events.length>CAP){s.gap=true;s.events.splice(0,s.events.length-CAP);}
      }else if(result.status!=='waiting'&&result.status!=='reading'&&result.status!=='stopped')throw fail();
      else if(result.reason==='bounded-retry'||result.status==='stopped')s.lastVerifiedPoll=null;
      reconcile(s);
    }catch{if(active(s))finish(s,'failed','event-projection-refused',true);}
    finally{s.busy=false;}
    return current===s?view(s):idle();
  }
  function drain(ticket){
    const s=slot(ticket);if(!s.live||s.state!=='reading')return {view:view(s),events:[]};
    const events=s.events.splice(0),next=view(s);return {view:next,events:next.state==='reading'&&next.ticket===ticket?events:[]};
  }
  function stop(ticket){const s=slot(ticket);finish(s,'stopped',null);return view(s);}
  const arity=(a,n)=>{if(a.length!==n)throw fail();};
  return Object.freeze({clear,observeCleanup,observeConnection,coexistenceBlocked,exclusiveBlocked:()=>!!current?.live||coexistenceBlocked(),actions:Object.freeze({
    broadcastYouTubeStatus:(...a)=>{arity(a,0);return status();},
    broadcastYouTubeBegin:(...a)=>{arity(a,1);return begin(a[0]);},
    broadcastYouTubeOpen:(...a)=>{arity(a,1);return open(a[0]);},
    broadcastYouTubePoll:(...a)=>{arity(a,1);return poll(a[0]);},
    broadcastYouTubeDrain:(...a)=>{arity(a,1);return drain(a[0]);},
    broadcastYouTubeStop:(...a)=>{arity(a,1);return stop(a[0]);}
  })});
}
module.exports={createYouTubeSession};
