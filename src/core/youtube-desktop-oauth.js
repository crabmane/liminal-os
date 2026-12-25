'use strict';
// Privileged, single-use installed-app authorization helper. A future
// consent-gated coordinator owns the system browser and loopback listener.
const https=require('node:https');
const {randomBytes,createHash,timingSafeEqual}=require('node:crypto');
const {performance}=require('node:perf_hooks');
const {TextDecoder}=require('node:util');
const {reflectsCredential,credentialFingerprintGuard}=require('./credential-reflection');
const AUTH='https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN='https://oauth2.googleapis.com/token';
const SCOPE='https://www.googleapis.com/auth/youtube.readonly';
const LIMITS=Object.freeze({sessionMs:300000,requestMs:10000,responseBytes:16384,headerBytes:8192,callbackBytes:8192,tokenSeconds:86400});
const generic=()=>Error('YouTube desktop authorization failed or was refused.');
const plain=o=>!!o&&typeof o==='object'&&!Array.isArray(o)&&[Object.prototype,null].includes(Object.getPrototypeOf(o));
const shape=(o,required,optional=[])=>plain(o)&&required.every(k=>Object.hasOwn(o,k))&&Reflect.ownKeys(o).every(k=>[...required,...optional].includes(k)&&Object.hasOwn(Object.getOwnPropertyDescriptor(o,k),'value'));
const client=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{12,180}\.apps\.googleusercontent\.com$/.test(x);
const opaque=x=>typeof x==='string'&&/^[A-Za-z0-9_.~+/=-]{16,4096}$/.test(x);
const integer=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const reflected=(a,b)=>!!b&&(reflectsCredential(a,b)||reflectsCredential(b,a));
const STATIC_PUBLIC=[AUTH,TOKEN,SCOPE,'awaiting-authorization','authorization_code','code_challenge_method','authorizationUrl','code_verifier','redirect_uri','client_id','application/x-www-form-urlencoded','application/json'];
function parse(raw){
  const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(raw);
  if(text.charCodeAt(0)===0xfeff)throw generic();
  const data=JSON.parse(text),stack=[];let token;
  const scan=/"(?:[^"\\]|\\[\s\S])*"|[\[\]{}:,]/g;
  while((token=scan.exec(text))){
    const s=token[0];
    if(s==='{'||s==='['){stack.push(s==='{'?new Set():null);if(stack.length>16)throw generic();}
    else if(s==='}'||s===']')stack.pop();
    else if(s[0]==='"'&&stack.at(-1) instanceof Set&&/^\s*:/.test(text.slice(scan.lastIndex))){
      const set=stack.at(-1),name=JSON.parse(s);if(set.has(name))throw generic();set.add(name);
    }
  }
  return data;
}
function createYouTubeDesktopOAuth(config={enabled:false},deps={}){
  if(!shape(config,['enabled'],['clientId','clientSecret'])||typeof config.enabled!=='boolean'||
    (!config.enabled&&Reflect.ownKeys(config).length!==1)||
    (config.enabled&&(!client(config.clientId)||(Object.hasOwn(config,'clientSecret')&&!opaque(config.clientSecret)))))throw generic();
  const enabled=config.enabled,clientId=config.clientId;
  let clientSecret=config.clientSecret??null;
  // Public native client IDs and static protocol fields must never contain
  // the separately supplied secret, even as a selectively escaped value.
  if([clientId,...STATIC_PUBLIC].some(v=>reflectsCredential(v,clientSecret)))throw generic();
  const request=deps.request??https.request,wall=deps.wallNow??Date.now,elapsed=deps.elapsedNow??(()=>Math.floor(performance.now()));
  const schedule=deps.setTimer??setTimeout,clear=deps.clearTimer??clearTimeout,onToken=deps.onToken,onGuard=deps.onGuard;
  if([request,wall,elapsed,schedule,clear].some(f=>typeof f!=='function')||(enabled&&typeof onToken!=='function')||(onGuard!==undefined&&typeof onGuard!=='function'))throw generic();
  let state=enabled?'idle':'disabled',verifier=null,nonce=null,redirectUri=null,authority=null,deadlineWall=0,deadlineElapsed=0,lastWall=-1,lastElapsed=-1,expiryTimer,cancel=null;
  function clock(){
    const w=wall(),e=elapsed();
    if(!integer(w,0,Number.MAX_SAFE_INTEGER-100000000)||!integer(e,0,Number.MAX_SAFE_INTEGER-100000000)||w<lastWall||e<lastElapsed)throw generic();
    lastWall=w;lastElapsed=e;return {w,e};
  }
  function remaining(t){return Math.min(deadlineWall-t.w,deadlineElapsed-t.e);}
  function terminal(to){
    state=to;verifier=nonce=redirectUri=authority=clientSecret=null;
    deadlineWall=deadlineElapsed=0;
    if(expiryTimer!==undefined){clear(expiryTimer);expiryTimer=undefined;}
  }
  function expire(){if(!['awaiting-authorization','exchanging'].includes(state))return;terminal('expired');cancel?.();}
  function begin(port){
    // Port must come from a listener already bound by trusted main process to
    // 127.0.0.1 on an OS-assigned port; this helper does not bind or open URLs.
    if(state!=='idle'||!integer(port,1024,65535))throw generic();
    try{
      const t=clock();verifier=randomBytes(48).toString('base64url');nonce=randomBytes(32).toString('base64url');
      authority='127.0.0.1:'+port;redirectUri='http://'+authority;
      deadlineWall=t.w+LIMITS.sessionMs;deadlineElapsed=t.e+LIMITS.sessionMs;
      const url=new URL(AUTH);url.search=new URLSearchParams({
        client_id:clientId,redirect_uri:redirectUri,response_type:'code',scope:SCOPE,state:nonce,
        code_challenge:createHash('sha256').update(verifier,'ascii').digest('base64url'),code_challenge_method:'S256',
      }).toString();
      const publicResult={status:'awaiting-authorization',authorizationUrl:url.href};
      if([authority,redirectUri,nonce,verifier,url.href,JSON.stringify(publicResult)].some(v=>reflectsCredential(v,clientSecret)))throw generic();
      state='awaiting-authorization';expiryTimer=schedule(expire,LIMITS.sessionMs);expiryTimer?.unref?.();
      return publicResult; // privileged system-browser coordinator only
    }catch{terminal('failed');throw generic();}
  }
  function exchange(fields,ms){
    const encoded=Buffer.from(new URLSearchParams(fields).toString(),'utf8');
    return new Promise((resolve,reject)=>{
      let req,res,timer,settled=false,size=0,chunks=[];
      function finish(ok,value){
        if(settled)return;settled=true;cancel=null;chunks=[];if(timer!==undefined)clear(timer);
        if(ok)resolve(value);else{try{res?.destroy();}catch{}try{req?.destroy();}catch{}reject(generic());}
      }
      cancel=()=>finish(false);
      try{
        timer=schedule(()=>finish(false),ms);
        req=request({protocol:'https:',hostname:'oauth2.googleapis.com',port:443,path:'/token',method:'POST',agent:false,
          rejectUnauthorized:true,minVersion:'TLSv1.2',maxHeaderSize:LIMITS.headerBytes,
          headers:{Accept:'application/json','Accept-Encoding':'identity','Content-Type':'application/x-www-form-urlencoded','Content-Length':String(encoded.length)}},r=>{
          res=r;r.on('error',()=>finish(false));r.on('aborted',()=>finish(false));r.on('close',()=>{if(!settled)finish(false);});
          if(settled){r.destroy();return;}
          const h=r.headers??{},length=h['content-length'];
          if(r.statusCode!==200||(h['content-encoding']!==undefined&&h['content-encoding']!=='identity')||
            typeof h['content-type']!=='string'||!/^application\/json(?:\s*;|$)/i.test(h['content-type'])||
            (length!==undefined&&(typeof length!=='string'||!/^\d{1,10}$/.test(length)||Number(length)>LIMITS.responseBytes))){finish(false);return;}
          r.on('data',chunk=>{
            if(settled)return;if(!Buffer.isBuffer(chunk)||chunk.length>LIMITS.responseBytes-size){finish(false);return;}
            size+=chunk.length;chunks.push(chunk);
          });
          r.on('end',()=>{
            if(settled)return;if(length!==undefined&&Number(length)!==size){finish(false);return;}
            try{finish(true,parse(Buffer.concat(chunks,size)));}catch{finish(false);}
          });
        });
        req.on('error',()=>finish(false));if(settled){req.destroy();return;}req.end(encoded);
      }catch{finish(false);}
    });
  }
  async function acceptCallback(callback){
    if(state!=='awaiting-authorization')throw generic();
    try{
      const start=clock(),left=remaining(start);
      if(left<=0){expire();throw generic();}
      // A trusted HTTP adapter must derive these facts from actual accepted
      // socket/request metadata (never from renderer fields or forwarding headers).
      if(!shape(callback,['method','remoteAddress','host','target'])||callback.method!=='GET'||callback.remoteAddress!=='127.0.0.1'||callback.host!==authority||
        typeof callback.target!=='string'||callback.target.length>LIMITS.callbackBytes||
        !callback.target.startsWith('/?')||/[^\x21-\x7e]|#|%(?![0-9a-f]{2})/i.test(callback.target))throw generic();
      if([callback.host,callback.target].some(v=>reflectsCredential(v,clientSecret)))throw generic();
      const params=new URLSearchParams(callback.target.slice(2)),seen=new Set();
      for(const [k,v] of params){if(reflectsCredential(k,clientSecret)||reflectsCredential(v,clientSecret)||seen.has(k)||!['code','state','scope','authuser','prompt','iss','error','error_description','error_uri'].includes(k))throw generic();seen.add(k);}
      const incoming=params.get('state');
      if(typeof incoming!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(incoming)||!timingSafeEqual(Buffer.from(incoming),Buffer.from(nonce)))throw generic();
      if(params.has('iss')&&params.get('iss')!=='https://accounts.google.com')throw generic();
      if(params.has('error')){
        if(params.has('code'))throw generic();
        terminal('denied');throw generic();
      }
      if(params.has('error_description')||params.has('error_uri')||(params.has('scope')&&params.get('scope')!==SCOPE)||
        (params.has('authuser')&&!/^\d{1,4}$/.test(params.get('authuser')))||
        (params.has('prompt')&&!['none','consent','select_account'].includes(params.get('prompt'))))throw generic();
      const code=params.get('code');
      if(!opaque(code)||[nonce,verifier,clientId,clientSecret].some(x=>reflected(code,x)))throw generic();
      // Consume this authorization on the first valid callback, before network.
      state='exchanging';
      const form={client_id:clientId,code,code_verifier:verifier,redirect_uri:redirectUri,grant_type:'authorization_code'};
      if([JSON.stringify(form),new URLSearchParams(form).toString()].some(v=>reflectsCredential(v,clientSecret)))throw generic();
      if(clientSecret!==null)form.client_secret=clientSecret; // only intended destination
      const data=await exchange(form,Math.min(LIMITS.requestMs,left)),end=clock();
      if(state!=='exchanging')throw generic();
      if(remaining(end)<=0){expire();throw generic();}
      if(!shape(data,['access_token','expires_in','token_type','scope'],['refresh_token','refresh_token_expires_in'])||data.token_type!=='Bearer'||data.scope!==SCOPE||
        !opaque(data.access_token)||!integer(data.expires_in,1,LIMITS.tokenSeconds)||
        (Object.hasOwn(data,'refresh_token')&&!opaque(data.refresh_token))||
        (Object.hasOwn(data,'refresh_token_expires_in')&&(!Object.hasOwn(data,'refresh_token')||!integer(data.refresh_token_expires_in,1,Number.MAX_SAFE_INTEGER))))throw generic();
      const sensitive=[code,nonce,verifier,clientId,clientSecret];
      if([...sensitive,data.refresh_token].some(x=>reflected(data.access_token,x))||
        (data.refresh_token&&sensitive.some(x=>reflected(data.refresh_token,x))))throw generic();
      const expiresAtMs=start.w+1000*data.expires_in;
      if(expiresAtMs<=end.w||start.e+1000*data.expires_in<=end.e)throw generic();
      const receipt={accessToken:data.access_token,scopes:[SCOPE],expiresAtMs};
      if(reflectsCredential(JSON.stringify(receipt),clientSecret))throw generic();
      // Optional trusted callback receives a one-way reflection matcher, not
      // the consumed code/verifier/state/refresh token or raw client secret.
      if(onGuard)onGuard(credentialFingerprintGuard([code,nonce,verifier,data.refresh_token,clientSecret]));
      terminal('authorized');
      // Only the trusted synchronous callback receives the access token; the
      // caller separately binds it to an explicitly selected chat. No refresh.
      onToken(receipt);
      if(state!=='authorized')throw generic();
      return {status:state};
    }catch{
      if(!['stopped','expired','denied'].includes(state))terminal('failed');
      throw generic();
    }
  }
  function stop(){if(state!=='disabled'){terminal('stopped');cancel?.();}}
  return Object.freeze({begin,acceptCallback,stop,status:()=>({state})});
}
module.exports={AUTH,TOKEN,SCOPE,LIMITS,createYouTubeDesktopOAuth};
