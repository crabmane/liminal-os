'use strict';
// Standalone trusted main-process seam. No renderer IPC or automatic retrieval.
const {request}=require('node:http');
const {randomUUID,createHash}=require('node:crypto');
const {hrtime}=require('node:process');
const {performance}=require('node:perf_hooks');
const {localTag,installed}=require('../core/ollama');
const {redact}=require('./tools');
const HOST='127.0.0.1',PORT=11434;
const LIMIT=Object.freeze({records:8,textBytes:2000,queryBytes:512,requestBytes:20000,dimensions:2048,responseBytes:524288,fragments:2048,timeoutMs:60000});
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v);
const hash=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const exact=(x,keys)=>!!x&&typeof x==='object'&&[null,Object.prototype].includes(Object.getPrototypeOf(x))&&Reflect.ownKeys(x).length===keys.length&&keys.every(k=>Object.hasOwn(Object.getOwnPropertyDescriptor(x,k)??{},'value'));
const safe=(s,n)=>typeof s==='string'&&s.trim()&&Buffer.byteLength(s)<=n&&redact(s)===s&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\p{Cf}\p{Cs}]/u.test(s);
function freeze(x){if(x&&typeof x==='object'){for(const v of Object.values(x))freeze(v);Object.freeze(x);}return x;}
function fail(){throw Error('Local embedding review unavailable, unsafe or changed. No ranking established.');}
function snapshot(readCurrent){
  // The trusted caller must reread the exact selected canonical records from the
  // open Harness, filter permissions/reserved/former/foreign records, and provide
  // the actual snippet and citation fingerprint of each still-current revision.
  // The generation must change on selection, close, reopen or world transition.
  const s=readCurrent();
  if(!exact(s,['worldId','instance','generation','projectId','model','digest','dimensions','query','records'])||
      !safe(s.worldId,120)||!uuid(s.instance)||!uuid(s.generation)||(s.projectId!==null&&!uuid(s.projectId))||
      !localTag(s.model)||redact(s.model)!==s.model||!hash(s.digest)||!Number.isInteger(s.dimensions)||s.dimensions<1||s.dimensions>LIMIT.dimensions||
      !safe(s.query,LIMIT.queryBytes)||!Array.isArray(s.records)||!s.records.length||s.records.length>LIMIT.records)fail();
  const ids=new Set(),records=[];
  for(const r of s.records){
    if(!exact(r,['id','projectId','version','sha256','title','source','snippet'])||!uuid(r.id)||ids.has(r.id)||r.projectId!==s.projectId||
        !Number.isSafeInteger(r.version)||r.version<1||!hash(r.sha256)||!safe(r.title,480)||
        !['user','document','import','agent','task'].includes(r.source)||!safe(r.snippet,LIMIT.textBytes))fail();
    ids.add(r.id);records.push({id:r.id,projectId:r.projectId,version:r.version,sha256:r.sha256,title:r.title,source:r.source,snippet:r.snippet});
  }
  return {worldId:s.worldId,instance:s.instance,generation:s.generation,projectId:s.projectId,model:s.model,digest:s.digest,dimensions:s.dimensions,query:s.query,records};
}
function exactInstalled(tags,s){
  const verified=installed(tags);
  // Count even rejected lookalikes before matching the local GGUF record.
  const claims=tags.models.filter(m=>m&&(m.name===s.model||m.model===s.model));
  return claims.length===1&&verified.some(m=>m.name===s.model&&m.digest===s.digest)&&
    [undefined,null,''].includes(claims[0].remote_host)&&[undefined,null,''].includes(claims[0].remote_model);
}
function rank(data,s){
  if(!data||typeof data!=='object'||Array.isArray(data)||Object.keys(data).some(k=>!['model','embeddings','total_duration','load_duration','prompt_eval_count'].includes(k))||
      data.model!==s.model||!Array.isArray(data.embeddings)||data.embeddings.length!==s.records.length+1)fail();
  for(const k of ['total_duration','load_duration','prompt_eval_count'])if(Object.hasOwn(data,k)&&(!Number.isSafeInteger(data[k])||data[k]<0))fail();
  const vectors=data.embeddings.map(v=>{
    if(!Array.isArray(v)||v.length!==s.dimensions||v.some(n=>typeof n!=='number'||!Number.isFinite(n)||Math.abs(n)>1))fail();
    const norm=Math.hypot(...v);if(!Number.isFinite(norm)||norm===0||Math.abs(norm-1)>0.01)fail();
    return v.map(n=>n/norm);
  });
  const ranking=s.records.map(({id,version,sha256,title,source},i)=>{
    const score=vectors[i+1].reduce((sum,n,j)=>sum+n*vectors[0][j],0);
    if(!Number.isFinite(score)||Math.abs(score)>1.000000001)fail();
    return {id,version,sha256,title,source,score:Math.max(-1,Math.min(1,score))};
  }).sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id));
  return freeze({kind:'local-model-cosine-estimate',model:s.model,digest:s.digest,dimensions:s.dimensions,projectId:s.projectId,ranking,
    inputTokens:Number.isSafeInteger(data.prompt_eval_count)?data.prompt_eval_count:null,usageSource:Number.isSafeInteger(data.prompt_eval_count)?'reported':'unknown'});
}
// Same intrinsic byte-view guards used by the OpenAI advisory transport.
const typedProto=Object.getPrototypeOf(Uint8Array.prototype);
const typedGet=name=>Object.getOwnPropertyDescriptor(typedProto,name).get;
const getByteLength=typedGet('byteLength'),getByteOffset=typedGet('byteOffset'),getBuffer=typedGet('buffer'),getTypedKind=typedGet(Symbol.toStringTag);
function boundedChunk(value,remaining){
  if(!ArrayBuffer.isView(value)||getTypedKind.call(value)!=='Uint8Array'||
     ['byteLength','byteOffset','buffer','length','constructor',Symbol.toStringTag,Symbol.iterator].some(k=>Object.hasOwn(value,k)))fail();
  const length=getByteLength.call(value),offset=getByteOffset.call(value),buffer=getBuffer.call(value);
  if(!Number.isSafeInteger(length)||length<1||length>remaining||!Number.isSafeInteger(offset)||offset<0||
      Object.getPrototypeOf(buffer)!==ArrayBuffer.prototype)fail();
  return Buffer.from(Buffer.from(buffer,offset,length));
}
// Bounded lexical duplicate-key/depth scan from the Gemini/Kick strict JSON
// decoders. A sticky colon test avoids copying the response suffix per key.
function parseStrict(text){
  const value=JSON.parse(text),stack=[],scan=/"(?:[^"\\]|\\[\s\S])*"|[\[\]{}:,]/g,colon=/\s*:/y;
  let match;
  while((match=scan.exec(text))){
    const token=match[0];
    if(token==='{'||token==='['){stack.push(token==='{'?new Set():null);if(stack.length>16)fail();}
    else if(token==='}'||token===']')stack.pop();
    else if(token[0]==='"'&&stack.at(-1) instanceof Set){
      colon.lastIndex=scan.lastIndex;
      if(colon.test(text)){const key=JSON.parse(token),keys=stack.at(-1);if(keys.has(key))fail();keys.add(key);}
    }
  }
  return value;
}
// Fixed host, no proxy/redirect, no authorization header, no model management.
// Synthetic tests inject only the trusted Node request function.
function boundedJson(route,payload,{requestImpl,signal,check,trackSettlement,beforeEgress}){
  const method=route==='/api/tags'?'GET':'POST';
  if(route!=='/api/tags'&&route!=='/api/embed')fail();
  return new Promise((resolve,reject)=>{
    let req,res,done=false,count=0,size=0,parts=[],declared=null;
    // Actual request, response and socket closure, not destroy() or the
    // bounded result promise, attests that the underlying operation ended.
    let settle,requestClosed=false,responseClosed=true,attached=false;const sockets=new Set();
    if(trackSettlement)trackSettlement(new Promise(r=>settle=r));
    const closed=()=>{if(attached&&requestClosed&&responseClosed&&!sockets.size)settle?.();};
    const socket=s=>{
      if(!settle||!s||sockets.has(s))return;
      sockets.add(s);s.once('close',()=>{sockets.delete(s);closed();});
    };
    const stop=()=>{if(done)return;done=true;signal.removeEventListener('abort',stop);try{req?.destroy();}catch{}try{res?.destroy();}catch{}reject(Error('Local embedding transport failed.'));};
    const checked=()=>{try{check();return true;}catch{stop();return false;}};
    signal.addEventListener('abort',stop,{once:true});
    if(signal.aborted||!checked()){stop();attached=requestClosed=true;closed();return;}
    try{beforeEgress?.();}catch{stop();attached=requestClosed=true;closed();return;}
    try{
      req=requestImpl({hostname:HOST,port:PORT,path:route,method,agent:false,signal,headers:{accept:'application/json','accept-encoding':'identity',...(payload===null?{}:{'content-type':'application/json','content-length':Buffer.byteLength(payload)})}},r=>{
        try{
        if(settle){responseClosed=false;r.once('close',()=>{responseClosed=true;closed();});socket(r.socket);}
        if(done){r?.on('error',()=>{});r?.destroy();return;}res=r;
        r.on('error',stop);
        if(!checked())return;
        const h=r.headers??{},length=h['content-length'];
        if(r.statusCode!==200||typeof h['content-type']!=='string'||!/^application\/json(?:;|$)/i.test(h['content-type'])||
            (h['content-encoding']!==undefined&&h['content-encoding']!=='identity')||
            (length!==undefined&&(typeof length!=='string'||!/^\d+$/.test(length)||!Number.isSafeInteger(+length)||+length>LIMIT.responseBytes))){stop();return;}
        declared=length===undefined?null:+length;
        r.on('aborted',stop);r.on('close',()=>{if(!done)stop();});
        r.on('data',b=>{
          if(done||!checked())return;
          try{
            if(++count>LIMIT.fragments)fail();
            const piece=boundedChunk(b,Math.min(LIMIT.responseBytes-size,declared===null?Infinity:declared-size));
            size+=piece.length;parts.push(piece);checked();
          }catch{stop();}
        });
        r.on('end',()=>{
          if(done||!checked())return;
          try{
            if(declared!==null&&size!==declared)throw Error();
            const value=parseStrict(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(parts)));if(!checked())return;
            done=true;signal.removeEventListener('abort',stop);resolve(value);
          }catch{stop();}
        });
        }catch{stop();}
      });
      req.on('error',stop);
      if(settle){req.on('socket',socket);socket(req.socket);req.once('close',()=>{requestClosed=true;closed();});attached=true;closed();}
      if(done){req.destroy();return;}if(!checked())return;
      beforeEgress?.();if(!checked())return;
      req.end(payload??undefined);
    }catch{stop();}
  });
}
function prepareLocalEmbedding(readCurrent,{timeoutMs=30000}={}){
  if(typeof readCurrent!=='function'||!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>LIMIT.timeoutMs)fail();
  let s;try{s=freeze(snapshot(readCurrent));}catch{fail();}
  const encoded=JSON.stringify(s);
  const body=freeze({model:s.model,input:[s.query,...s.records.map(r=>r.snippet)],truncate:false,dimensions:s.dimensions,keep_alive:'0s'});
  const payload=JSON.stringify(body);if(Buffer.byteLength(payload)>LIMIT.requestBytes)fail();
  const review=freeze({requestId:randomUUID(),destination:'http://127.0.0.1:11434',metadataEndpoint:'/api/tags',embeddingEndpoint:'/api/embed',timeoutMs,
    disclosure:'The selected query and exact snippets will be sent once to the local Ollama daemon. The daemon may relay data or keep logs; loopback does not prove offline processing. Verify your daemon and obtain native owner consent. No vector persistence or model downloads.',
    snapshot:s,body});
  const fingerprint=createHash('sha256').update(JSON.stringify(review)).digest('hex');let consumed=false;
  return Object.freeze({review,fingerprint,async run(approval,deps={}){
    if(consumed)fail();
    consumed=true;
    let signal,requestImpl,trackSettlement,leaseCheck;
    try{
      if(!exact(approval,['approved','fingerprint'])||approval.approved!==true||approval.fingerprint!==fingerprint)fail();
      ({signal,requestImpl=request,trackSettlement,leaseCheck}=deps);
      if(trackSettlement!==undefined&&typeof trackSettlement!=='function'||leaseCheck!==undefined&&typeof leaseCheck!=='function')fail();
    }catch{fail();}
    const start=performance.now(),startHr=hrtime.bigint(),controller=new AbortController();
    if(!Number.isFinite(start)||start<0||typeof startHr!=='bigint'||startHr<0n)fail();
    let last=start,lastHr=startHr;
    function check(){
      leaseCheck?.();
      if(signal?.aborted||controller.signal.aborted)fail();
      const now=performance.now(),nowHr=hrtime.bigint();
      if(!Number.isFinite(now)||now<last||typeof nowHr!=='bigint'||nowHr<lastHr||now-start>=timeoutMs||nowHr-startHr>=BigInt(timeoutMs)*1000000n){controller.abort();fail();}
      last=now;lastHr=nowHr;
    }
    function revalidate(){check();if(JSON.stringify(snapshot(readCurrent))!==encoded)fail();check();}
    const cancel=()=>controller.abort(),timer=setTimeout(cancel,timeoutMs);signal?.addEventListener('abort',cancel,{once:true});
    try{
      revalidate();
      const tags=await boundedJson('/api/tags',null,{requestImpl,signal:controller.signal,check,trackSettlement,beforeEgress:revalidate});revalidate();
      if(!exactInstalled(tags,s))fail();
      const reply=await boundedJson('/api/embed',payload,{requestImpl,signal:controller.signal,check,trackSettlement,beforeEgress:revalidate});revalidate();
      const result=rank(reply,s);revalidate();
      // Recheck installed digest after inference before showing any estimate.
      const after=await boundedJson('/api/tags',null,{requestImpl,signal:controller.signal,check,trackSettlement,beforeEgress:revalidate});revalidate();
      if(!exactInstalled(after,s))fail();
      revalidate();return result;
    }catch{fail();}finally{clearTimeout(timer);signal?.removeEventListener('abort',cancel);controller.abort();}
  }});
}
module.exports={prepareLocalEmbedding,LIMIT};
