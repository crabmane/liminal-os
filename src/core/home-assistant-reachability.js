'use strict';
// Main-process source seam only. A single explicit unauthenticated status
// request, never a discovery, login, API client or device-control capability.
const {request}=require('node:http');
const {createHash,randomUUID}=require('node:crypto');
const {types:{isProxy}}=require('node:util');
const elapsed=process.hrtime.bigint.bind(process.hrtime);
const HOST='127.0.0.1',PORT=8123,PATH='/api/';
const LIMIT=Object.freeze({bytes:1024,chunks:128,headerBytes:8192,headers:64,timeoutMs:3000,reviewMs:60000});
const fail=()=>Error('Local Home Assistant reachability check unavailable, refused or stopped.');
const plain=x=>!!x&&typeof x==='object'&&!isProxy(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
const exact=(x,keys)=>plain(x)&&Reflect.ownKeys(x).length===keys.length&&keys.every(k=>Object.hasOwn(Object.getOwnPropertyDescriptor(x,k)??{},'value'));
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}(?![\s\S])/.test(x);
const ref=x=>!!x&&(typeof x==='object'||typeof x==='function');
const scopeOk=x=>exact(x,['organizationId','worldId','instance','owner'])&&id(x.organizationId)&&id(x.worldId)&&ref(x.instance)&&ref(x.owner);
const same=(a,b)=>scopeOk(a)&&scopeOk(b)&&a.organizationId===b.organizationId&&a.worldId===b.worldId&&a.instance===b.instance&&a.owner===b.owner;
const typed=Object.getPrototypeOf(Uint8Array.prototype);
const intrinsic=k=>Object.getOwnPropertyDescriptor(typed,k).get;
const byteLength=intrinsic('byteLength'),byteOffset=intrinsic('byteOffset'),bufferOf=intrinsic('buffer'),kindOf=intrinsic(Symbol.toStringTag);
function copyChunk(value,remaining){
  if(!ArrayBuffer.isView(value)||kindOf.call(value)!=='Uint8Array'||
    ['byteLength','byteOffset','buffer','length','constructor',Symbol.toStringTag,Symbol.iterator].some(k=>Object.hasOwn(value,k)))throw fail();
  const len=byteLength.call(value),off=byteOffset.call(value),buf=bufferOf.call(value);
  if(!Number.isSafeInteger(len)||len<1||len>remaining||!Number.isSafeInteger(off)||off<0||Object.getPrototypeOf(buf)!==ArrayBuffer.prototype)throw fail();
  return Buffer.from(Buffer.from(buf,off,len));
}
function headers(res){
  if(![200,401].includes(res.statusCode)||res.httpVersion!=='1.1'||!Array.isArray(res.rawHeaders)||res.rawHeaders.length%2||res.rawHeaders.length>LIMIT.headers*2)throw fail();
  let total=0;const names=new Map();
  for(let i=0;i<res.rawHeaders.length;i+=2){
    const n=res.rawHeaders[i],v=res.rawHeaders[i+1];
    if(typeof n!=='string'||typeof v!=='string'||!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+(?![\s\S])/.test(n)||/[^\x20-\x7e]/.test(v))throw fail();
    const k=n.toLowerCase();total+=Buffer.byteLength(n)+Buffer.byteLength(v)+4;
    if(total>LIMIT.headerBytes||names.has(k)||k==='via'||k==='forwarded'||k.startsWith('x-forwarded-')||k.startsWith('proxy-')||
      ['upgrade','location','trailer','set-cookie'].includes(k)||(k==='connection'&&/(?:^|,)\s*upgrade\s*(?:,|$)/i.test(v)))throw fail();
    names.set(k,v);
  }
  if(names.has('content-encoding')&&names.get('content-encoding').toLowerCase()!=='identity')throw fail();
  if(res.statusCode===200&&!/^application\/json(?:;\s*charset=utf-8)?$/i.test(names.get('content-type')??''))throw fail();
  const length=names.get('content-length'),transfer=names.get('transfer-encoding');
  if(transfer!==undefined&&(transfer.toLowerCase()!=='chunked'||length!==undefined))throw fail();
  if(length===undefined)return null;
  if(!/^(?:0|[1-9][0-9]{0,3})(?![\s\S])/.test(length)||Number(length)>LIMIT.bytes)throw fail();
  return Number(length);
}
const result=(status,httpStatus)=>Object.freeze({version:'liminal-home-assistant-reachability/1',status,httpStatus,authenticated:false,identityVerified:false});
// Exactly the documented one-field JSON response, not a general JSON parser.
// Reject duplicates, hidden data, alternative objects, escape spellings and BOM.
const apiSignature=/^[ \t\r\n]*\{[ \t\r\n]*"message"[ \t\r\n]*:[ \t\r\n]*"API running\."[ \t\r\n]*\}[ \t\r\n]*(?![\s\S])/;
let active=null;
function prepareHomeAssistantReachability(input,{currentScope,requestImpl=request}={}){
  if(typeof currentScope!=='function'||typeof requestImpl!=='function'||!exact(input,['scope'])||!scopeOk(input.scope))throw fail();
  const owner={...input.scope};
  function current(){try{return same(owner,currentScope());}catch{return false;}}
  if(!current())throw fail();
  const prepared=elapsed(),expires=prepared+BigInt(LIMIT.reviewMs)*1000000n;
  const review=Object.freeze({version:'liminal-home-assistant-review/1',requestId:randomUUID(),organizationId:owner.organizationId,worldId:owner.worldId,
    url:'http://'+HOST+':'+PORT+PATH,method:'GET',timeoutMs:LIMIT.timeoutMs,credentials:false,
    warning:'No credentials will be sent. A 401 may be logged as an authentication failure and contribute to an IP ban; do not repeat as monitoring. A local service may imitate or relay this endpoint. This does not prove Home Assistant identity or access.'});
  const fingerprint=createHash('sha256').update(JSON.stringify(review)).digest('hex');
  let consumed=false;
  async function run(approval,{signal}={}){
    if(consumed)throw fail();consumed=true;
    if(!exact(approval,['approved','approvedLocalHomeAssistant','fingerprint'])||approval.approved!==true||approval.approvedLocalHomeAssistant!==true||
      approval.fingerprint!==fingerprint||!(signal instanceof AbortSignal)||signal.aborted||active)throw fail();
    const start=elapsed();if(start<prepared||start>=expires)throw fail();
    // Dispatch never extends the approved review lifetime. A scope callback
    // can consume the remaining time, so check both before and after it.
    const operationDeadline=start+BigInt(LIMIT.timeoutMs)*1000000n;
    const deadline=operationDeadline<expires?operationDeadline:expires;
    const lease={};active=lease;
    let last=start,req,res,attached=false,requestClosed=false,responseClosed=true,done=false,timer,onAbort;
    const sockets=new Set();
    const closed=()=>{if(active===lease&&attached&&requestClosed&&responseClosed&&!sockets.size)active=null;};
    const watchSocket=s=>{
      if(!s||sockets.has(s))return;
      sockets.add(s);s.once('close',()=>{sockets.delete(s);closed();});
    };
    function check(){
      const before=elapsed();
      if(before<last||before>=deadline||signal.aborted||active!==lease||!current())throw fail();
      const after=elapsed();
      if(after<before||after>=deadline||signal.aborted||active!==lease)throw fail();
      last=after;
    }
    try{
      check();
      const r=await new Promise((resolve,reject)=>{
        const stop=()=>{try{res?.destroy();}catch{}try{req?.destroy();}catch{}};
        const finish=(value,error)=>{
          if(done)return;
          if(!error){try{check();}catch{error=true;}}
          done=true;clearTimeout(timer);signal.removeEventListener('abort',onAbort);stop();
          if(error)reject(fail());else resolve(value);
        };
        const bad=()=>finish(null,true);
        onAbort=bad;signal.addEventListener('abort',onAbort,{once:true});
        timer=setTimeout(bad,Math.max(0,Math.ceil(Number(deadline-elapsed())/1000000)));
        try{
          check();
          req=requestImpl({hostname:HOST,port:PORT,path:PATH,method:'GET',agent:false,maxHeaderSize:LIMIT.headerBytes,
            headers:{Host:HOST+':'+PORT,Accept:'application/json','Accept-Encoding':'identity',Connection:'close'}},response=>{
            try{
              response.on('error',bad);responseClosed=false;response.once('close',()=>{responseClosed=true;closed();});watchSocket(response.socket);
              res=response;
              if(done){stop();return;}
              check();const declared=headers(response);
              if(response.statusCode===401){
                // Header observation only. Do not read an authentication
                // error body, challenge content or any device metadata.
                finish(result('http-authentication-required',401),false);return;
              }
              let size=0,chunks=[];
              response.on('aborted',bad);
              response.on('close',()=>{if(!done)bad();});
              response.on('data',value=>{
                if(done)return;
                try{
                  check();if(chunks.length>=LIMIT.chunks)throw fail();
                  const piece=copyChunk(value,Math.min(LIMIT.bytes-size,declared===null?LIMIT.bytes:declared-size));
                  size+=piece.byteLength;chunks.push(piece);check();
                }catch{bad();}
              });
              response.on('end',()=>{
                if(done)return;
                try{
                  check();if(response.complete!==true||(declared!==null&&declared!==size)||response.rawTrailers?.length)throw fail();
                  const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(Buffer.concat(chunks,size));
                  if(!apiSignature.test(text))throw fail();check();
                  finish(result('documented-api-signature',200),false);
                }catch{bad();}
              });
            }catch{bad();}
          });
          req.on('error',bad);req.once('close',()=>{requestClosed=true;closed();});
          req.on('socket',watchSocket);
          req.on('upgrade',(_r,s)=>{watchSocket(s);s.destroy();bad();});
          req.on('connect',(_r,s)=>{watchSocket(s);s.destroy();bad();});
          attached=true;closed();
          if(done){stop();return;}
          check();req.end();
        }catch{if(!req){attached=requestClosed=true;closed();}bad();}
      });
      // The lease may already have closed after successful response. The
      // result still needs fresh scope/cancellation/deadline verification.
      const before=elapsed();if(before<last||before>=deadline||signal.aborted||!current())throw fail();
      const after=elapsed();if(after<before||after>=deadline||signal.aborted)throw fail();
      return r;
    }catch{throw fail();}
    finally{if(!attached&&!req){attached=requestClosed=true;closed();}}
  }
  return Object.freeze({review,fingerprint,run});
}
const observeHomeAssistantReachability=()=>({active:active!==null,pending:active!==null,failed:false});
module.exports={prepareHomeAssistantReachability,observeHomeAssistantReachability,HOST,PORT,PATH,LIMIT};
