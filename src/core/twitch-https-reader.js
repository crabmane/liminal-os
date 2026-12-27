'use strict';
// Explicit local read-only HTTPS boundary. No WebSocket or stored credential.
const https=require('node:https');
const {reflectsCredential}=require('./credential-reflection');
const {TextDecoder}=require('node:util');
const {SUBSCRIBE,TYPE,VERSION,SCOPE}=require('./twitch-eventsub-reader');
const VALIDATE='https://id.twitch.tv/oauth2/validate';
const LIMITS=Object.freeze({responseBytes:65536,headerBytes:8192,timeoutMs:8000,tokenChars:2048});
const obj=x=>!!x&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
const exact=(x,k)=>obj(x)&&Reflect.ownKeys(x).length===k.length&&k.every(p=>Object.hasOwn(x,p)&&Object.hasOwn(Object.getOwnPropertyDescriptor(x,p),'value'));
const decimal=x=>typeof x==='string'&&/^[1-9]\d{0,24}$/.test(x);
const client=x=>typeof x==='string'&&/^[A-Za-z0-9]{1,80}$/.test(x);
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(x);
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(x);
const tokenOk=x=>typeof x==='string'&&x.length>=16&&x.length<=LIMITS.tokenChars&&/^[A-Za-z0-9._~-]+$/.test(x);
const whole=x=>Number.isSafeInteger(x)&&x>=0;
function createTwitchHttps(config={enabled:false},deps={}){
  if(!exact(config,['enabled','clientId','broadcasterId','readAsUserId'])&&!(exact(config,['enabled'])&&config.enabled===false))throw Error('Invalid Twitch HTTPS configuration.');
  if(typeof config.enabled!=='boolean'||(config.enabled&&(!client(config.clientId)||!decimal(config.broadcasterId)||!decimal(config.readAsUserId))))throw Error('Explicit Twitch client, channel and user selection required.');
  const enabled=config.enabled,clientId=config.clientId,broadcasterId=config.broadcasterId,readAsUserId=config.readAsUserId,request=deps.request??https.request,now=deps.now??Date.now,schedule=deps.setTimer??setTimeout,clear=deps.clearTimer??clearTimeout;
  if([request,now,schedule,clear].some(f=>typeof f!=='function'))throw Error('Trusted HTTPS request and clock required.');
  let stopped=false,busy=false,timedOut=false,cancel=null;
  const generic=()=>Error('Twitch HTTPS request failed or was refused.');
  function roundTrip(kind,token,body=null){
    if(stopped||timedOut)return Promise.reject(generic());
    const validation=kind==='validate',encoded=body===null?null:Buffer.from(JSON.stringify(body),'utf8');
    const headers={Accept:'application/json','Accept-Encoding':'identity',Authorization:(validation?'OAuth ':'Bearer ')+token};
    if(!validation){headers['Client-Id']=clientId;headers['Content-Type']='application/json';headers['Content-Length']=String(encoded.length);}
    // No caller URL, redirects, insecure TLS flag, socketPath, proxy or
    // agent choice. The two fixed endpoints are resolved here.
    const options={protocol:'https:',hostname:validation?'id.twitch.tv':'api.twitch.tv',port:443,path:validation?'/oauth2/validate':'/helix/eventsub/subscriptions',
      method:validation?'GET':'POST',headers,maxHeaderSize:LIMITS.headerBytes,agent:false,rejectUnauthorized:true,minVersion:'TLSv1.2'};
    return new Promise((resolve,reject)=>{
      let req,res,settled=false,size=0,parts=[];
      function finish(ok,value){
        if(settled)return;settled=true;cancel=null;parts=[];
        if(!ok){try{res?.destroy();}catch{}try{req?.destroy();}catch{}reject(generic());}
        else resolve(value);
      }
      cancel=()=>finish(false);
      try{
        req=request(options,r=>{
          res=r;r.on('error',()=>finish(false));r.on('aborted',()=>finish(false));r.on('close',()=>{if(!settled)finish(false);});
          if(settled||stopped){r.destroy();finish(false);return;}
          const status=r.statusCode,h=r.headers??{},length=h['content-length'],encoding=h['content-encoding'];
          // Never follow redirects or accept compressed bodies. Stream only
          // bounded bytes, regardless of the advertised Content-Length.
          if(!Number.isInteger(status)||status<200||status>599||(status>=300&&status<400)||
            (encoding!==undefined&&encoding!=='identity')||(length!==undefined&&(typeof length!=='string'||!/^\d{1,10}$/.test(length)||Number(length)>LIMITS.responseBytes))){finish(false);return;}
          r.on('data',chunk=>{
            if(settled)return;
            if(!Buffer.isBuffer(chunk)||chunk.length>LIMITS.responseBytes-size){finish(false);return;}
            if(chunk.length===0)return;size+=chunk.length;parts.push(chunk);
          });
          r.on('end',()=>{
            if(settled)return;
            if(stopped||(length!==undefined&&Number(length)!==size)){finish(false);return;}
            if(status!==200&&status!==202){finish(true,{status,data:null});return;}
            try{
              if(typeof h['content-type']!=='string'||!/^application\/json(?:\s*;|$)/i.test(h['content-type']))throw Error();
              const data=JSON.parse(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(Buffer.concat(parts,size)));
              finish(true,{status,data});
            }catch{finish(false);}
          });
        });
        req.on('error',()=>finish(false));
        if(settled){req.destroy();return;}
        if(encoded)req.end(encoded);else req.end();
      }catch{finish(false);}
    });
  }
  async function validateToken(token){
    const start=now();if(!whole(start))throw generic();
    const {status,data}=await roundTrip('validate',token),end=now();
    if(stopped||timedOut||!whole(end)||end<start||status!==200||!obj(data)||data.client_id!==clientId||data.user_id!==readAsUserId||
      !Array.isArray(data.scopes)||data.scopes.length>64||!data.scopes.every(s=>typeof s==='string'&&s.length<=128)||!data.scopes.includes(SCOPE)||
      !Number.isSafeInteger(data.expires_in)||data.expires_in<1||data.expires_in>31536000)throw generic();
    const expiresAtMs=start+data.expires_in*1000;
    if(!whole(expiresAtMs)||expiresAtMs<=end)throw generic();
    // Project only the required scope, not arbitrary remote data or credentials.
    const attestation={kind:'validated-user-token',userId:readAsUserId,scopes:[SCOPE],validatedAtMs:end,expiresAtMs};
    if(reflectsCredential(JSON.stringify(attestation),token))throw generic();
    return attestation;
  }
  function subscriptionInput(x){
    if(!exact(x,['generation','url','method','requiredScope','body'])||!Number.isSafeInteger(x.generation)||x.generation<1||x.url!==SUBSCRIBE||x.method!=='POST'||x.requiredScope!==SCOPE||
      !exact(x.body,['type','version','condition','transport'])||x.body.type!==TYPE||x.body.version!==VERSION||!exact(x.body.condition,['broadcaster_user_id','user_id'])||
      x.body.condition.broadcaster_user_id!==broadcasterId||x.body.condition.user_id!==readAsUserId||!exact(x.body.transport,['method','session_id'])||x.body.transport.method!=='websocket'||!id(x.body.transport.session_id))throw generic();
    return {generation:x.generation,body:{type:TYPE,version:VERSION,condition:{broadcaster_user_id:broadcasterId,user_id:readAsUserId},transport:{method:'websocket',session_id:x.body.transport.session_id}}};
  }
  function projectResponse(x,body){
    if(!obj(x)||!Array.isArray(x.data)||x.data.length!==1)return null;
    const s=x.data[0];
    if(!obj(s)||!uuid(s.id)||s.status!=='enabled'||s.type!==TYPE||s.version!==VERSION||!exact(s.condition,['broadcaster_user_id','user_id'])||s.condition.broadcaster_user_id!==broadcasterId||s.condition.user_id!==readAsUserId||
      !obj(s.transport)||s.transport.method!=='websocket'||s.transport.session_id!==body.transport.session_id)return null;
    // Canonical projection only, never return raw response/body.
    return {data:[{id:s.id,status:'enabled',type:TYPE,version:VERSION,condition:body.condition,transport:body.transport}]};
  }
  async function run(token,work){
    if(!enabled||stopped||busy||!tokenOk(token)||[clientId,broadcasterId,readAsUserId,VALIDATE,SUBSCRIBE].some(v=>reflectsCredential(v,token)))throw generic();
    busy=true;timedOut=false;let timer;
    try{
      // One absolute deadline for both validation and POST; a welcome
      // subscription cannot take two independent 8-second request windows.
      timer=schedule(()=>{timedOut=true;cancel?.();},LIMITS.timeoutMs);
      const result=await work();if(stopped||timedOut)throw generic();return result;
    }catch{throw generic();}finally{if(timer!==undefined)clear(timer);busy=false;timedOut=false;}
  }
  function validate(token){return run(token,()=>validateToken(token));}
  function subscribe(token,input){
    return run(token,async()=>{
      const x=subscriptionInput(input);
      if(reflectsCredential(x.generation,token)||reflectsCredential(JSON.stringify(x.body),token))throw generic();
      // Validate the SAME supplied token again immediately before the POST.
      // No token or token hash is retained as an authorization cache.
      await validateToken(token);
      if(stopped||timedOut)throw generic();
      const {status,data}=await roundTrip('subscribe',token,x.body);
      if(stopped)throw generic();
      if(status!==202)return {generation:x.generation,httpStatus:status,body:'{}'};
      const safe=projectResponse(data,x.body);
      if(!safe||reflectsCredential(JSON.stringify(safe),token))throw generic();
      return {generation:x.generation,httpStatus:202,body:JSON.stringify(safe)};
    });
  }
  function stop(){stopped=true;cancel?.();}
  function status(){return {enabled:enabled&&!stopped,busy,stopped};}
  return Object.freeze({validate,subscribe,stop,status});
}
module.exports={VALIDATE,LIMITS,createTwitchHttps};
