'use strict';
// Inert privileged foundations only. No renderer or account setup, subscription,
// key installation, credential persistence, refresh, browser or background work.
const https=require('node:https');
const {createHash}=require('node:crypto');
const {performance}=require('node:perf_hooks');
const {TextDecoder}=require('node:util');
const {reflectsCredential}=require('./credential-reflection');
const {KEY_BYTES,validatedKickPublicKey}=require('./kick-rsa-public-key');
const TOKEN='https://id.kick.com/oauth/token';
const INTROSPECT='https://id.kick.com/oauth/token/introspect';
const PUBLIC_KEY='https://api.kick.com/public/v1/public-key';
const LIMITS=Object.freeze({bytes:16384,headers:16384,chunks:1024,timeoutMs:8000,tokenChars:2048,keyBytes:KEY_BYTES,tokenSeconds:30*86400});
const fail=()=>Error('Kick app credential or key request failed or was refused.');
const object=v=>!!v&&typeof v==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
const shape=(v,required,optional=[])=>object(v)&&required.every(k=>Object.hasOwn(v,k))&&Reflect.ownKeys(v).every(k=>[...required,...optional].includes(k)&&Object.hasOwn(Object.getOwnPropertyDescriptor(v,k),'value'));
const approved=v=>shape(v,['approved'])&&v.approved===true;
const id=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{16,128}$/.test(v);
const secret=v=>typeof v==='string'&&v.length>=16&&v.length<=LIMITS.tokenChars&&/^[A-Za-z0-9._~+/-]+={0,2}$/.test(v);
const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const reflected=(a,b)=>!!b&&(reflectsCredential(a,b)||reflectsCredential(b,a));
const staticFields=[TOKEN,INTROSPECT,PUBLIC_KEY,'client_credentials','application/x-www-form-urlencoded','application/json'];
function seconds(v){
  if(typeof v==='string'&&/^[1-9][0-9]{0,7}$/.test(v))v=Number(v);
  return integer(v,1,LIMITS.tokenSeconds)?v:null;
}
function decode(bytes,forbidden=[]){
  const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
  if(!text||text.charCodeAt(0)===0xfeff||forbidden.some(v=>reflectsCredential(text,v)))throw fail();
  const data=JSON.parse(text),stack=[],tokens=/"(?:[^"\\]|\\[\s\S])*"|[\[\]{}:,]/g;
  let match;
  while((match=tokens.exec(text))){
    const t=match[0];
    if(t==='{'||t==='['){stack.push(t==='{'?new Set():null);if(stack.length>16)throw fail();}
    else if(t==='}'||t===']')stack.pop();
    else if(t[0]==='"'&&stack.at(-1) instanceof Set&&/^\s*:/.test(text.slice(tokens.lastIndex))){
      const k=JSON.parse(t),keys=stack.at(-1);if(keys.has(k))throw fail();keys.add(k);
    }
  }
  if(forbidden.some(v=>reflectsCredential(JSON.stringify(data),v)))throw fail();
  return data;
}
function framed(raw){
  if(!Array.isArray(raw)||raw.length%2||raw.length>128)throw fail();
  let bytes=0;const found=new Map();
  for(let i=0;i<raw.length;i+=2){
    const k=raw[i],v=raw[i+1];
    if(typeof k!=='string'||k.length>128||!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(k)||typeof v!=='string'||v.length>8192||/[\x00-\x08\x0a-\x1f\x7f]/.test(v))throw fail();
    bytes+=Buffer.byteLength(k)+Buffer.byteLength(v)+4;if(bytes>LIMITS.headers)throw fail();
    const n=k.toLowerCase();
    if(['content-type','content-length','content-encoding','transfer-encoding'].includes(n)){if(found.has(n))throw fail();found.set(n,v);}
  }
  const type=found.get('content-type'),length=found.get('content-length'),encoding=found.get('content-encoding'),transfer=found.get('transfer-encoding');
  if(typeof type!=='string'||!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(type)||(encoding!==undefined&&encoding.toLowerCase()!=='identity')||
    (length!==undefined&&(!/^[1-9][0-9]{0,4}$/.test(length)||+length>LIMITS.bytes||transfer!==undefined))||
    (transfer!==undefined&&transfer.toLowerCase()!=='chunked'))throw fail();
  return length===undefined?null:+length;
}
function transport(deps){
  const request=deps.request??https.request,now=deps.now??Date.now,mono=deps.monotonic??(()=>performance.now()),timeout=deps.timeoutMs??LIMITS.timeoutMs;
  if([request,now,mono].some(f=>typeof f!=='function')||!integer(timeout,1,LIMITS.timeoutMs))throw fail();
  let lastWall=-1,lastMono=-1,deadlineWall=0,deadlineMono=0,cancel=null,stopped=false,timer;
  function clock(){
    const at=now(),m=mono();
    if(!integer(at,0,Number.MAX_SAFE_INTEGER-10000000000)||!Number.isFinite(m)||m<0||m>Number.MAX_SAFE_INTEGER-10000000000||at<lastWall||m<lastMono)throw fail();
    lastWall=at;lastMono=m;return {at,m};
  }
  function check(){
    const t=clock();if(stopped||t.at>=deadlineWall||t.m>=deadlineMono)throw fail();return t;
  }
  function start(){
    const t=clock();deadlineWall=t.at+timeout;deadlineMono=t.m+timeout;
    timer=setTimeout(()=>{stopped=true;cancel?.();},timeout);
    return t;
  }
  function stop(){stopped=true;cancel?.();if(timer!==undefined){clearTimeout(timer);timer=undefined;}}
  function round(kind,body=null,bearer=null,forbidden=[]){
    check();
    // No dynamic destination, query, redirects, arbitrary method or transport
    // overrides. The separate key GET never accepts credential parameters.
    const key=kind==='key',introspect=kind==='introspect';
    if(!key&&!introspect&&kind!=='token')throw fail();
    const options={protocol:'https:',hostname:key?'api.kick.com':'id.kick.com',port:443,path:key?'/public/v1/public-key':introspect?'/oauth/token/introspect':'/oauth/token',
      method:key?'GET':'POST',maxHeaderSize:LIMITS.headers,agent:false,rejectUnauthorized:true,minVersion:'TLSv1.2',
      headers:{Accept:'application/json','Accept-Encoding':'identity'}};
    if(forbidden.some(v=>reflectsCredential(JSON.stringify(options),v)))throw fail();
    if(kind==='token'){
      options.headers['Content-Type']='application/x-www-form-urlencoded';options.headers['Content-Length']=String(body.length);
    }else if(introspect){options.headers.Authorization='Bearer '+bearer;options.headers['Content-Length']='0';}
    return new Promise((resolve,reject)=>{
      let req,res,settled=false,parts=[],size=0,count=0;
      function finish(ok,value){
        if(settled)return;settled=true;cancel=null;parts=[];
        if(ok)resolve(value);else{try{res?.destroy();}catch{}try{req?.destroy();}catch{}reject(fail());}
      }
      cancel=()=>finish(false);
      try{
        req=request(options,r=>{
          res=r;r.on('error',()=>finish(false));r.on('aborted',()=>finish(false));r.on('close',()=>{if(!settled)finish(false);});
          if(settled){r.destroy();return;}
          let length;try{check();length=framed(r.rawHeaders);}catch{finish(false);return;}
          if(r.statusCode!==200){finish(false);return;}
          r.on('data',chunk=>{
            if(settled)return;try{check();}catch{finish(false);return;}
            if(!Buffer.isBuffer(chunk)||++count>LIMITS.chunks||chunk.length>LIMITS.bytes-size||(length!==null&&chunk.length>length-size)){finish(false);return;}
            if(chunk.length){size+=chunk.length;parts.push(Buffer.from(chunk));}
          });
          r.on('end',()=>{
            if(settled)return;
            try{check();if(!size||(length!==null&&length!==size))throw fail();finish(true,decode(Buffer.concat(parts,size),forbidden));}catch{finish(false);}
          });
        });
        req.on('error',()=>finish(false));if(settled){req.destroy();return;}if(body)req.end(body);else req.end();
      }catch{finish(false);}
    });
  }
  return {start,check,round,stop};
}
function configDisabled(c){return shape(c,['enabled'])&&c.enabled===false;}
function callback(fn,value){
  const result=fn(value); // must be a trusted synchronous privileged recipient
  if(result&&typeof result.then==='function'){Promise.resolve(result).catch(()=>{});throw fail();}
}
function createKickAppAuth(config={enabled:false},deps={}){
  const disabled=configDisabled(config);
  if(!disabled&&(!shape(config,['enabled','clientId','clientSecret'])||config.enabled!==true||!id(config.clientId)||!secret(config.clientSecret)))throw fail();
  let clientId=disabled?null:config.clientId,clientSecret=disabled?null:config.clientSecret,state=disabled?'disabled':'idle';
  if(!disabled&&([clientId,...staticFields].some(v=>reflectsCredential(v,clientSecret))||typeof deps.onToken!=='function'))throw fail();
  const io=transport(deps),wipe=()=>{clientId=clientSecret=null;};
  async function begin(consent){
    if(state!=='idle'||!approved(consent))throw fail();
    state='requesting';
    try{
      const start=io.start(),form={client_id:clientId,grant_type:'client_credentials'};
      if(reflectsCredential(new URLSearchParams(form).toString(),clientSecret))throw fail();
      const data=await io.round('token',Buffer.from(new URLSearchParams({...form,client_secret:clientSecret}).toString()),null,[clientSecret]);
      const expiry=seconds(data?.expires_in);
      if(state!=='requesting'||!shape(data,['access_token','token_type','expires_in'])||!secret(data.access_token)||typeof data.token_type!=='string'||!/^bearer$/i.test(data.token_type)||expiry===null||
        [clientId,clientSecret,...staticFields].some(x=>reflected(data.access_token,x)))throw fail();
      const bearer=data.access_token,issuedUntil=start.at+expiry*1000;
      let now=io.check();if(now.at>=issuedUntil||now.m>=start.m+expiry*1000)throw fail();
      // A grant response alone does not prove token kind/client. Confirm exact
      // app identity and no user scopes at the official introspection endpoint.
      const result=await io.round('introspect',null,bearer,[clientSecret,bearer]);
      now=io.check();const v=result?.data;
      if(state!=='requesting'||!shape(result,['data'],['message'])||!shape(v,['active','client_id','token_type','scope','exp'])||
        v.active!==true||v.client_id!==clientId||v.token_type!=='app'||v.scope!==''||
        !integer(v.exp,1,Math.floor(Number.MAX_SAFE_INTEGER/1000))||(Object.hasOwn(result,'message')&&result.message!=='OK'))throw fail();
      const expiresAtMs=Math.min(issuedUntil,v.exp*1000);
      if(expiresAtMs<=now.at||now.m>=start.m+expiry*1000)throw fail();
      const receipt={accessToken:bearer,clientId,tokenType:'app',scopes:[],expiresAtMs};
      if(reflectsCredential(JSON.stringify(receipt),clientSecret))throw fail();
      state='authorized';wipe();io.stop();callback(deps.onToken,receipt);
      if(state!=='authorized')throw fail();return {status:state};
    }catch{if(state!=='stopped')state='failed';wipe();io.stop();throw fail();}
  }
  function stop(){if(state!=='disabled'){state='stopped';wipe();io.stop();}}
  return Object.freeze({begin,stop,status:()=>({state})});
}
function parsePublicKey(pem){
  const validated=typeof pem==='string'?validatedKickPublicKey(pem):null;
  if(!validated)throw fail();
  return {publicKey:validated.publicKey,fingerprintSha256:createHash('sha256').update(validated.der).digest('hex')};
}
function createKickPublicKeyFetch(config={enabled:false},deps={}){
  if(!shape(config,['enabled'])||typeof config.enabled!=='boolean'||(config.enabled&&typeof deps.onKey!=='function'))throw fail();
  let state=config.enabled?'idle':'disabled';const io=transport(deps);
  async function begin(consent){
    if(state!=='idle'||!approved(consent))throw fail();state='requesting';
    try{
      io.start();const data=await io.round('key'),now=io.check();
      if(state!=='requesting'||!shape(data,['data'],['message'])||!shape(data.data,['public_key'])||
        (Object.hasOwn(data,'message')&&(typeof data.message!=='string'||data.message.length>128||/[^\x20-\x7e]/.test(data.message))))throw fail();
      const parsed=parsePublicKey(data.data.public_key);io.check();
      state='retrieved';io.stop();callback(deps.onKey,{...parsed,retrievedAtMs:now.at});
      if(state!=='retrieved')throw fail();return {status:state};
    }catch{if(state!=='stopped')state='failed';io.stop();throw fail();}
  }
  function stop(){if(state!=='disabled'){state='stopped';io.stop();}}
  return Object.freeze({begin,stop,status:()=>({state})});
}
module.exports={TOKEN,INTROSPECT,PUBLIC_KEY,LIMITS,createKickAppAuth,createKickPublicKeyFetch};
