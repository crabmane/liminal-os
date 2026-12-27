'use strict';
// Native-local counts-only read. NO daemon discovery, shell, DOCKER_HOST,
// arbitrary paths, mutation, auto-start, credential lookup or retry.
const fs=require('node:fs');
const http=require('node:http');
const {types:{isProxy}}=require('node:util');
const {randomUUID,createHash}=require('node:crypto');
const elapsed=process.hrtime.bigint.bind(process.hrtime);
const SOCKET='/var/run/docker.sock',PARENT='/var/run',PATH='/containers/json?all=1';
const STATES=Object.freeze(['created','running','paused','restarting','removing','exited','dead']);
const LIMIT=Object.freeze({bytes:1048576,rows:256,chunks:4096,headerBytes:8192,headers:64,timeoutMs:3000,reviewMs:60000,depth:32});
const fail=()=>Error('Local Docker inventory unavailable, refused or stopped.');
const plain=x=>!!x&&typeof x==='object'&&!isProxy(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
const exact=(x,keys)=>plain(x)&&Reflect.ownKeys(x).length===keys.length&&keys.every(k=>Object.hasOwn(Object.getOwnPropertyDescriptor(x,k)??{},'value'));
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}(?![\s\S])/.test(x);
const ref=x=>!!x&&(typeof x==='object'||typeof x==='function');
const scopeOk=x=>exact(x,['organizationId','worldId','instance','owner'])&&id(x.organizationId)&&id(x.worldId)&&ref(x.instance)&&ref(x.owner);
const same=(a,b)=>scopeOk(a)&&scopeOk(b)&&a.organizationId===b.organizationId&&a.worldId===b.worldId&&a.instance===b.instance&&a.owner===b.owner;
function inspectSocket({lstat,realpath}) {
  // /var/run -> /run is standard. Nothing else is accepted. Refuse a
  // symlink at the final socket component, even if pointing at a socket.
  const parent=realpath(PARENT);
  if(parent!=='/run'&&parent!==PARENT)throw fail();
  const canonical=parent+'/docker.sock';
  const parentStat=lstat(parent);if(parentStat.isSymbolicLink()||!parentStat.isDirectory())throw fail();
  const before=lstat(SOCKET);
  if(before.isSymbolicLink()||!before.isSocket()||realpath(SOCKET)!==canonical)throw fail();
  const canonicalStat=lstat(canonical),after=lstat(SOCKET);
  if(canonicalStat.isSymbolicLink()||!canonicalStat.isSocket()||after.isSymbolicLink()||!after.isSocket()||
     before.dev!==after.dev||before.ino!==after.ino||after.dev!==canonicalStat.dev||after.ino!==canonicalStat.ino)throw fail();
  // This is preflight, not an atomic inode-bound connect. A trusted local
  // OS/daemon is required; a hostile root/host can still substitute it.
}
function uniqueJson(raw){
  const result=JSON.parse(raw),stack=[],tokens=/"(?:[^"\\]|\\[\s\S])*"|[\[\]{}:,]/g,colon=/\s*:/y;
  let m;while((m=tokens.exec(raw))){
    const t=m[0];
    if(t==='{'||t==='['){stack.push(t==='{'?new Set():null);if(stack.length>LIMIT.depth)throw fail();}
    else if(t==='}'||t===']')stack.pop();
    else if(t[0]==='"'&&stack.at(-1) instanceof Set){colon.lastIndex=tokens.lastIndex;if(colon.test(raw)){const name=JSON.parse(t),names=stack.at(-1);if(names.has(name))throw fail();names.add(name);}}
  }
  return result;
}
function project(raw){
  if(!raw||raw.charCodeAt(0)===0xfeff)throw fail();
  const rows=uniqueJson(raw);
  if(!Array.isArray(rows)||rows.length>LIMIT.rows)throw fail();
  const seen=new Set(),states=Object.fromEntries(STATES.map(k=>[k,0]));
  for(const row of rows){
    if(!plain(row)||typeof row.Id!=='string'||!(/^[a-f0-9]{64}(?![\s\S])/.test(row.Id))||seen.has(row.Id)||!STATES.includes(row.State))throw fail();
    seen.add(row.Id);states[row.State]++;
  }
  // IDs only validate uniqueness; all daemon-provided strings (including
  // names, image, labels, mount paths, command and status) are discarded.
  return Object.freeze({version:'liminal-docker-inventory/1',total:rows.length,states:Object.freeze(states)});
}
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
function responseLength(res){
  if(res.statusCode!==200||res.httpVersion!=='1.1'||!Array.isArray(res.rawHeaders)||res.rawHeaders.length%2||res.rawHeaders.length>LIMIT.headers*2)throw fail();
  let total=0;const names=new Map();
  for(let i=0;i<res.rawHeaders.length;i+=2){
    const n=res.rawHeaders[i],v=res.rawHeaders[i+1];
    if(typeof n!=='string'||typeof v!=='string'||!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+(?![\s\S])/.test(n)||/[^\x20-\x7e]/.test(v))throw fail();
    const k=n.toLowerCase();total+=Buffer.byteLength(n)+Buffer.byteLength(v)+4;
    if(total>LIMIT.headerBytes||names.has(k)||k==='via'||k==='forwarded'||k.startsWith('x-forwarded-')||k.startsWith('proxy-')||['upgrade','location','trailer','set-cookie'].includes(k)||(k==='connection'&&/(?:^|,)\s*upgrade\s*(?:,|$)/i.test(v)))throw fail();
    names.set(k,v);
  }
  if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(names.get('content-type')??'')||
    (names.has('content-encoding')&&names.get('content-encoding').toLowerCase()!=='identity'))throw fail();
  const length=names.get('content-length'),transfer=names.get('transfer-encoding');
  if(transfer!==undefined&&(transfer.toLowerCase()!=='chunked'||length!==undefined))throw fail();
  if(length===undefined)return null;
  if(!/^(?:0|[1-9][0-9]{0,6})(?![\s\S])/.test(length)||Number(length)>LIMIT.bytes)throw fail();
  return Number(length);
}
function prepareDockerInventory(input,{currentScope,platform=process.platform,lstat=fs.lstatSync,realpath=fs.realpathSync,request=http.request}={}){
  if(platform!=='linux'||typeof currentScope!=='function'||typeof lstat!=='function'||typeof realpath!=='function'||typeof request!=='function'||
     !exact(input,['scope'])||!scopeOk(input.scope))throw fail();
  const owner={...input.scope};
  function current(){try{return same(owner,currentScope());}catch{return false;}}
  if(!current())throw fail();
  const prepared=elapsed(), expires=prepared+BigInt(LIMIT.reviewMs)*1000000n;
  const review=Object.freeze({version:'liminal-local-docker-review/1',requestId:randomUUID(),organizationId:owner.organizationId,worldId:owner.worldId,
    socket:SOCKET,method:'GET',path:PATH,projection:'aggregate container state counts only',timeoutMs:LIMIT.timeoutMs,warning:'Docker socket is a privileged local capability. No mutation will be sent.'});
  const fingerprint=createHash('sha256').update(JSON.stringify(review)).digest('hex');
  let consumed=false;
  async function run(approval,{signal}={}){
    if(consumed)throw fail();consumed=true;
    if(!exact(approval,['approved','approvedLocalDocker','fingerprint'])||approval.approved!==true||approval.approvedLocalDocker!==true||approval.fingerprint!==fingerprint||
      !(signal instanceof AbortSignal)||signal.aborted||!current())throw fail();
    const start=elapsed();if(start<prepared||start>=expires)throw fail();
    const deadline=start+BigInt(LIMIT.timeoutMs)*1000000n;
    let last=start,req,res,closed=false,timer,onAbort;
    function check(){
      const now=elapsed();if(now<last||now>=deadline||signal.aborted||!current())throw fail();last=now;
    }
    function stop(){
      if(closed)return;closed=true;
      try{res?.destroy();}catch{}try{req?.destroy();}catch{}
    }
    try{
      check();inspectSocket({lstat,realpath});check();
      const stopped=new Promise((_,reject)=>{
        onAbort=()=>{stop();reject(fail());};
        signal.addEventListener('abort',onAbort,{once:true});
        const remaining=Number(deadline-elapsed())/1000000;timer=setTimeout(onAbort,Math.max(0,Math.ceil(remaining)));
      });
      const operation=async()=>{
        check();
        const response=await new Promise((resolve,reject)=>{
          const onResponse=r=>{
            r.on('error',()=>{});res=r;
            if(closed){try{r.destroy();}catch{}reject(fail());return;}
            resolve(r);
          };
          req=request({socketPath:SOCKET,path:PATH,method:'GET',agent:false,maxHeaderSize:LIMIT.headerBytes,
            headers:{Host:'localhost',Accept:'application/json','Accept-Encoding':'identity',Connection:'close'}},onResponse);
          req.on('error',()=>reject(fail()));
          req.on('upgrade',(_r,s)=>{s.destroy();reject(fail());});
          req.on('connect',(_r,s)=>{s.destroy();reject(fail());});
          check();req.end();
        });
        check();const declared=responseLength(response),chunks=[];let size=0;
        const reader=response[Symbol.asyncIterator]();
        for(;;){
          check();const part=await reader.next();check();
          if(!plain(part)||!Object.hasOwn(part,'done')||Reflect.ownKeys(part).some(k=>!['done','value'].includes(k)||!Object.hasOwn(Object.getOwnPropertyDescriptor(part,k)??{},'value'))||typeof part.done!=='boolean')throw fail();
          if(part.done){if(part.value!==undefined)throw fail();break;}
          if(!Object.hasOwn(part,'value')||chunks.length>=LIMIT.chunks)throw fail();
          const chunk=copyChunk(part.value,Math.min(LIMIT.bytes-size,declared===null?LIMIT.bytes:declared-size));size+=chunk.byteLength;chunks.push(chunk);
        }
        if(response.complete!==true||(declared!==null&&declared!==size)||response.rawTrailers?.length)throw fail();
        const raw=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(Buffer.concat(chunks,size));
        check();const result=project(raw);check();return result;
      };
      const result=await Promise.race([operation(),stopped]);check();return result;
    }catch{throw fail();}
    finally{clearTimeout(timer);if(onAbort)signal.removeEventListener('abort',onAbort);stop();}
  }
  return Object.freeze({review,fingerprint,run});
}
module.exports={prepareDockerInventory,SOCKET,PATH,STATES,LIMIT};
