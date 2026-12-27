'use strict';
// Privileged-only, opt-in public client device authorization. No IPC, browser,
// renderer, storage, refresh, subscription or chat connection is wired here.
const https=require('node:https');
const {performance}=require('node:perf_hooks');
const {TextDecoder}=require('node:util');
const DEVICE='/oauth2/device',TOKEN='/oauth2/token',SCOPE='user:read:chat';
const GRANT='urn:ietf:params:oauth:grant-type:device_code';
const ACTIVATE='https://www.twitch.tv/activate';
const LIMITS=Object.freeze({responseBytes:16384,headerBytes:8192,timeoutMs:8000,deviceSeconds:1800,minIntervalSeconds:5,maxIntervalSeconds:120,tokenSeconds:86400,polls:360});
const plain=x=>!!x&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
const exact=(o,k)=>plain(o)&&Reflect.ownKeys(o).length===k.length&&k.every(p=>Object.hasOwn(o,p)&&Object.hasOwn(Object.getOwnPropertyDescriptor(o,p),'value'));
const client=x=>typeof x==='string'&&/^[A-Za-z0-9]{16,80}$/.test(x);
const secret=x=>typeof x==='string'&&/^[A-Za-z0-9._~-]{16,2048}$/.test(x);
const user=x=>typeof x==='string'&&/^[A-Z0-9]{4,12}(?:-[A-Z0-9]{2,8})?$/.test(x);
const integer=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const clock=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=Number.MAX_SAFE_INTEGER-20000000;
const generic=()=>Error('Twitch device authorization failed or was refused.');
const reflected=(a,b)=>a.includes(b)||b.includes(a);

function parse(raw){
  const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(raw);
  if(text.charCodeAt(0)===0xfeff)throw generic();
  const value=JSON.parse(text),stack=[];
  const tokens=/"(?:[^"\\]|\\[\s\S])*"|[\[\]{}:,]/g;let t;
  while((t=tokens.exec(text))){
    const token=t[0];
    if(token==='{'||token==='['){stack.push(token==='{'?new Set():null);if(stack.length>32)throw generic();}
    else if(token==='}'||token===']')stack.pop();
    else if(token[0]==='"'&&stack.at(-1) instanceof Set&&/^\s*:/.test(text.slice(tokens.lastIndex))){
      const set=stack.at(-1),name=JSON.parse(token);if(set.has(name))throw generic();set.add(name);
    }
  }
  return value;
}
function verificationUri(value,code){
  // The official documentation shows this exact query; never send its raw URI
  // to a renderer. Give the user only the fixed activation page and separate code.
  return value===ACTIVATE||value===ACTIVATE+'?public=true&device-code='+code;
}
function createTwitchDeviceOAuth(config={enabled:false},deps={}){
  if(!(exact(config,['enabled'])&&config.enabled===false)&&!(exact(config,['enabled','clientId'])&&config.enabled===true&&client(config.clientId)))throw Error('Explicit public Twitch client configuration required.');
  const enabled=config.enabled,clientId=config.clientId;
  const request=deps.request??https.request,wall=deps.wallNow??Date.now,elapsed=deps.elapsedNow??(()=>performance.now());
  const schedule=deps.setTimer??setTimeout,clear=deps.clearTimer??clearTimeout,onToken=deps.onToken;
  if([request,wall,elapsed,schedule,clear].some(f=>typeof f!=='function')||(enabled&&typeof onToken!=='function'))throw Error('Trusted authorization coordinator required.');
  let state=enabled?'idle':'disabled',busy=false,cancel=null,lastWall=-1,lastElapsed=-1;
  let deviceCode=null,userCode=null,deadline=0,wallDeadline=0,next=0,intervalMs=0,polls=0,expiryTimer;
  function wipe(){
    deviceCode=userCode=null;deadline=wallDeadline=next=intervalMs=0;
    if(expiryTimer!==undefined){clear(expiryTimer);expiryTimer=undefined;}
  }
  function terminal(which='failed'){state=which;wipe();}
  function readClock(){
    const w=wall(),e=elapsed();
    if(!clock(w)||!Number.isSafeInteger(w)||!clock(e)||w<lastWall||e<lastElapsed)throw generic();
    lastWall=w;lastElapsed=e;return {w,e};
  }
  function roundTrip(path,fields,ms=LIMITS.timeoutMs){
    // Only callsites below choose the two official paths; no caller URL/redirect.
    const encoded=Buffer.from(new URLSearchParams(fields).toString(),'utf8');
    const options={protocol:'https:',hostname:'id.twitch.tv',port:443,path,method:'POST',
      headers:{Accept:'application/json','Accept-Encoding':'identity','Content-Type':'application/x-www-form-urlencoded','Content-Length':String(encoded.length)},
      maxHeaderSize:LIMITS.headerBytes,agent:false,rejectUnauthorized:true,minVersion:'TLSv1.2'};
    return new Promise((resolve,reject)=>{
      let req,res,timer,settled=false,size=0,chunks=[];
      function finish(ok,value){
        if(settled)return;settled=true;cancel=null;chunks=[];if(timer!==undefined)clear(timer);
        if(ok)resolve(value);
        else{try{res?.destroy();}catch{}try{req?.destroy();}catch{}reject(generic());}
      }
      cancel=()=>finish(false);
      try{
        timer=schedule(()=>finish(false),ms);
        req=request(options,r=>{
          res=r;r.on('error',()=>finish(false));r.on('aborted',()=>finish(false));r.on('close',()=>{if(!settled)finish(false);});
          if(settled){r.destroy();return;}
          const status=r.statusCode,h=r.headers??{},length=h['content-length'],encoding=h['content-encoding'];
          if(![200,400].includes(status)||(encoding!==undefined&&encoding!=='identity')||
            typeof h['content-type']!=='string'||!/^application\/json(?:\s*;|$)/i.test(h['content-type'])||
            (length!==undefined&&(typeof length!=='string'||!/^\d{1,10}$/.test(length)||Number(length)>LIMITS.responseBytes))){finish(false);return;}
          r.on('data',chunk=>{
            if(settled)return;
            if(!Buffer.isBuffer(chunk)||chunk.length>LIMITS.responseBytes-size){finish(false);return;}
            size+=chunk.length;chunks.push(chunk);
          });
          r.on('end',()=>{
            if(settled)return;
            if(length!==undefined&&Number(length)!==size){finish(false);return;}
            try{finish(true,{status,data:parse(Buffer.concat(chunks,size))});}catch{finish(false);}
          });
        });
        req.on('error',()=>finish(false));if(settled){req.destroy();return;}req.end(encoded);
      }catch{finish(false);}
    });
  }
  async function begin(){
    if(state!=='idle'||busy)throw generic();
    busy=true;
    try{
      const start=readClock(),{status,data}=await roundTrip(DEVICE,{client_id:clientId,scopes:SCOPE}),end=readClock();
      if(state!=='idle'||status!==200||!exact(data,['device_code','expires_in','interval','user_code','verification_uri'])||
        !secret(data.device_code)||!user(data.user_code)||!verificationUri(data.verification_uri,data.user_code)||
        reflected(data.device_code,data.user_code)||reflected(data.device_code,clientId)||reflected(data.user_code,clientId)||
        !integer(data.expires_in,1,LIMITS.deviceSeconds)||!integer(data.interval,1,LIMITS.maxIntervalSeconds))throw generic();
      deadline=start.e+data.expires_in*1000;wallDeadline=start.w+data.expires_in*1000;
      intervalMs=Math.max(data.interval,LIMITS.minIntervalSeconds)*1000;next=end.e+intervalMs;
      if(deadline<=next||wallDeadline<=end.w)throw generic();
      deviceCode=data.device_code;userCode=data.user_code;state='awaiting-authorization';
      expiryTimer=schedule(()=>{if(state==='awaiting-authorization'){terminal('expired');cancel?.();}},Math.ceil(Math.min(deadline-end.e,wallDeadline-end.w)));
      expiryTimer?.unref?.();
      return {status:state,verificationUri:ACTIVATE,userCode};
    }catch{if(state!=='stopped')terminal();throw generic();}finally{busy=false;}
  }
  async function poll(){
    if(state!=='awaiting-authorization'||busy)throw generic();
    busy=true;
    try{
      const start=readClock();
      if(start.e>=deadline||start.w>=wallDeadline){terminal('expired');return {status:state};}
      if(start.e<next)return {status:state}; // no request before the documented interval
      if(polls>=LIMITS.polls)throw generic();polls++;
      const {status,data}=await roundTrip(TOKEN,{client_id:clientId,scopes:SCOPE,device_code:deviceCode,grant_type:GRANT},Math.min(LIMITS.timeoutMs,Math.ceil(Math.min(deadline-start.e,wallDeadline-start.w))));
      const end=readClock();
      if(state==='expired')return {status:state};
      if(state!=='awaiting-authorization')throw generic();
      if(end.e>=deadline||end.w>=wallDeadline){terminal('expired');return {status:state};}
      if(status===400&&exact(data,['status','message'])&&data.status===400&&data.message==='authorization_pending'){
        next=end.e+intervalMs;return {status:state};
      }
      if(status!==200||!exact(data,['access_token','refresh_token','scope','token_type','expires_in'])||data.token_type!=='bearer'||
        !secret(data.access_token)||!secret(data.refresh_token)||!Array.isArray(data.scope)||data.scope.length!==1||data.scope[0]!==SCOPE||
        !integer(data.expires_in,1,LIMITS.tokenSeconds)||
        [deviceCode,userCode,clientId,data.refresh_token].some(x=>reflected(data.access_token,x))||
        [deviceCode,userCode,clientId].some(x=>reflected(data.refresh_token,x)))throw generic();
      const expiresAtMs=start.w+data.expires_in*1000;
      if(!Number.isSafeInteger(expiresAtMs)||expiresAtMs<=end.w||start.e+data.expires_in*1000<=end.e)throw generic();
      // Only this trusted in-process callback receives the bearer. No refresh
      // token is retained or returned; the receiving coordinator must validate.
      terminal('authorized');
      onToken({accessToken:data.access_token,scope:SCOPE,expiresAtMs});
      if(state!=='authorized')throw generic();
      return {status:state};
    }catch{if(state==='expired')return {status:state};if(state!=='stopped')terminal();throw generic();}finally{busy=false;}
  }
  function stop(){terminal('stopped');cancel?.();}
  function status(){return {state,busy};}
  return Object.freeze({begin,poll,stop,status});
}
module.exports={DEVICE,TOKEN,SCOPE,GRANT,ACTIVATE,LIMITS,createTwitchDeviceOAuth};
