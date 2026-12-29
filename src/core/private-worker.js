'use strict';
const {createHmac, randomBytes, randomUUID, timingSafeEqual}=require('node:crypto');
const {check}=require('./shift');
const {createServer,request}=require('node:http');
const netLog=require('./net-log');
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const SHA=/^[0-9a-f]{64}$/;
const DOC=/^docs\/[a-z][a-z0-9-]{0,60}\.md$/;
const MAILBOX_MAX=16;
const JOB_CAP=32;
const MAX_INBOUND=24*1024;
const MAX_OUTBOUND=64*1024;
const ROUTE='/v1/check';
const MAX_TTL=15*60_000;
const hasShape=(o,keys)=>!!o&&Object.getPrototypeOf(o)===Object.prototype&&
  Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const world=(id)=>typeof id==='string'&&(id==='default'||UUID.test(id));
const uid=(id)=>typeof id==='string'&&UUID.test(id);
const tick=(n)=>Number.isSafeInteger(n)&&n>0;
const grantShape=(g)=>hasShape(g,['grantId','worldId','projectId','expiresAt','secret'])&&
  uid(g.grantId)&&world(g.worldId)&&uid(g.projectId)&&tick(g.expiresAt)&&typeof g.secret==='string'&&SHA.test(g.secret);
const signature=(secret,data)=>createHmac('sha256',Buffer.from(secret,'hex')).update(JSON.stringify(data)).digest('hex');
const validMac=(actual,target)=>typeof actual==='string'&&SHA.test(actual)&&timingSafeEqual(Buffer.from(actual,'hex'),Buffer.from(target,'hex'));
function makeSample(sample){
  if(!hasShape(sample,['readme','files'])||typeof sample.readme!=='string'||
      Buffer.byteLength(sample.readme)>16*1024||/[\x00\r]/.test(sample.readme)||
      !Array.isArray(sample.files)||sample.files.length>24||
      [...sample.files].some(s=>typeof s!=='string'||!DOC.test(s))||
      new Set(sample.files).size!==sample.files.length) throw Error('Invalid bounded check sample.');
  const names=[...sample.files];
  names.sort();
  return {readme:sample.readme,files:names};
}
function jobData(job){
  return ['liminal-private-worker:request:v1',job.grantId,job.worldId,job.projectId,job.sequence,job.requestId,
    'markdown-links',job.sample.readme,job.sample.files];
}
function outcomeData(o){
  return ['liminal-private-worker:result:v1',o.grantId,o.worldId,o.projectId,o.sequence,o.requestId,o.count,o.missing];
}
function makeCheckEnvelope({grant,sequence,sample,requestId=randomUUID()}){
  if(!grantShape(grant)||!tick(sequence)||!uid(requestId))throw Error('Invalid private-check grant or request.');
  const {grantId,worldId,projectId}=grant;
  const job={grantId,worldId,projectId,sequence,requestId,kind:'markdown-links',sample:makeSample(sample)};
  const encoded=JSON.stringify({...job,mac:signature(grant.secret,jobData(job))});
  if(Buffer.byteLength(encoded)>MAX_INBOUND)throw Error('Encoded private check exceeds the request limit.');
  return encoded;
}
class WorkerRejection extends Error { constructor(){super('Private check denied before execution.');this.name='WorkerRejection';} }
class PrivateWorker {
  #grants=new Map();
  constructor({authorize,now=Date.now}={}){
    if(typeof authorize!=='function'||typeof now!=='function')throw Error('A local authorization gate is required.');
    this.authorize=authorize;this.now=now;
  }
  #prune(now){for(const [key,g] of this.#grants) if(g.expiresAt<=now)this.#grants.delete(key);}
  pair({worldId,projectId,approved,ttlMs=5*60_000}={}){
    if(approved!==true||!world(worldId)||!uid(projectId)||!tick(ttlMs)||ttlMs>MAX_TTL||
      this.authorize({worldId,projectId})!==true) throw Error('Approve a specific active world and project before pairing.');
    const now=this.now();this.#prune(now);
    if(this.#grants.size>=MAILBOX_MAX)throw Error('Too many active private-worker grants.');
    const grantId=randomUUID();
    const grant={grantId,worldId,projectId,expiresAt:now+ttlMs,secret:randomBytes(32).toString('hex')};
    this.#grants.set(grantId,{...grant,sequence:0,requests:new Set()});
    return grant;
  }
  revoke(grantId){return uid(grantId)&&this.#grants.delete(grantId);}
  revokeAll(){this.#grants.clear();}
  receive(envelope){
    if(typeof envelope!=='string'||Buffer.byteLength(envelope)>MAX_INBOUND)throw new WorkerRejection();
    let job;
    try{job=JSON.parse(envelope);}catch{throw new WorkerRejection();}
    if(!hasShape(job,['grantId','worldId','projectId','sequence','requestId','kind','sample','mac'])||
        !uid(job.grantId)||!world(job.worldId)||!uid(job.projectId)||!tick(job.sequence)||!uid(job.requestId)||
        job.kind!=='markdown-links') throw new WorkerRejection();
    this.#prune(this.now());
    const grant=this.#grants.get(job.grantId);
    if(!grant||grant.worldId!==job.worldId||grant.projectId!==job.projectId||
       job.sequence<=grant.sequence||grant.requests.has(job.requestId)||grant.requests.size>=JOB_CAP)throw new WorkerRejection();
    let cleaned;
    try{cleaned=makeSample(job.sample);}catch{throw new WorkerRejection();}
    if(!job.sample.files.every((v,i)=>v===cleaned.files[i]))throw new WorkerRejection();
    if(!validMac(job.mac,signature(grant.secret,jobData(job)))||
       this.authorize({worldId:grant.worldId,projectId:grant.projectId})!==true)throw new WorkerRejection();
    // Consume before the deterministic check. Even a computation/readback failure cannot be replayed.
    grant.sequence=job.sequence;
    grant.requests.add(job.requestId);
    const listings=Object.fromEntries(cleaned.files.map(f=>[f,true]));
    const hits=check(cleaned.readme,listings);
    const missing=hits.filter(hit=>!hit.exists).map(({line,target})=>({line,target}));
    const result={grantId:grant.grantId,worldId:grant.worldId,projectId:grant.projectId,sequence:job.sequence,
      requestId:job.requestId,count:hits.length,missing};
    return JSON.stringify({...result,mac:signature(grant.secret,outcomeData(result))});
  }
}
async function runPrivateCheck({grant,sequence,sample,transport,timeoutMs=1500,requestId=randomUUID()}={}){
  if(typeof transport!=='function'||!tick(timeoutMs)||timeoutMs>30_000)throw Error('Invalid private transport configuration.');
  const message=makeCheckEnvelope({grant,sequence,sample,requestId});
  let timer;
  const controller=new AbortController();
  const expired=Symbol('expired');
  try{
    const reply=await Promise.race([Promise.resolve().then(()=>transport(message,{signal:controller.signal})),
      new Promise(resolve=>{timer=setTimeout(()=>{resolve(expired);controller.abort();},timeoutMs);})]);
    if(reply===expired||typeof reply!=='string'||Buffer.byteLength(reply)>MAX_OUTBOUND) return {status:'unknown',requestId};
    const r=JSON.parse(reply);
    if(!hasShape(r,['grantId','worldId','projectId','sequence','requestId','count','missing','mac'])||
       r.grantId!==grant.grantId||r.worldId!==grant.worldId||r.projectId!==grant.projectId||
       r.sequence!==sequence||r.requestId!==requestId||!Number.isSafeInteger(r.count)||r.count<0||
       !Array.isArray(r.missing)||r.missing.length>r.count||
       r.missing.some(x=>!hasShape(x,['line','target'])||!tick(x.line)||!DOC.test(x.target))||
       !validMac(r.mac,signature(grant.secret,outcomeData(r)))) return {status:'unknown',requestId};
    return {status:'complete',requestId,count:r.count,missing:r.missing};
  }catch(error){
    // Only a local/in-process gate can signal this class. Real transport failures are indeterminate.
    return {status:error instanceof WorkerRejection?'rejected':'unknown',requestId};
  }finally{clearTimeout(timer);}
}
// Explicitly opted-in same-device transport. It never accepts a host or a caller-supplied request path.
async function listenPrivateWorker(worker,{approved,port=0}={}){
  if(!(worker instanceof PrivateWorker)||approved!==true||!Number.isInteger(port)||port<0||port>65535)
    throw Error('Approve the local private worker before listening.');
  const code=(res,status)=>{res.writeHead(status,{'Cache-Control':'no-store','Connection':'close'});res.end();};
  const server=createServer({requestTimeout:2500,headersTimeout:1500,keepAliveTimeout:100,maxHeaderSize:4096},(req,res)=>{
    const host='127.0.0.1:'+server.address()?.port;
    if(req.method!=='POST'||req.url!==ROUTE||req.headers.host!==host||
        req.headers.origin||req.headers['content-encoding']||req.headers['transfer-encoding']||
        req.headers['content-type']!=='application/json'||req.socket.remoteAddress!=='127.0.0.1'){
      code(res,403);return;
    }
    const length=req.headers['content-length'];
    if(typeof length!=='string'||!/^[0-9]{1,5}$/.test(length)||+length>MAX_INBOUND||+length<1){
      code(res,413);return;
    }
    let received=0;
    const buffers=[];
    req.setTimeout(2000,()=>req.destroy());
    req.on('error',()=>{if(!res.writableEnded)res.destroy();});
    req.on('data',b=>{
      received+=b.length;
      if(received>+length||received>MAX_INBOUND)req.destroy();
      else buffers.push(b);
    });
    req.on('end',()=>{
      if(received!==+length){code(res,400);return;}
      try{
        const response=worker.receive(Buffer.concat(buffers).toString('utf8'));
        if(Buffer.byteLength(response)>MAX_OUTBOUND){code(res,500);return;}
        res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store',
          'Content-Length':Buffer.byteLength(response),'Connection':'close'});
        res.end(response);
      }catch(error){code(res,error instanceof WorkerRejection?403:500);}
    });
  });
  server.maxConnections=4;
  server.maxRequestsPerSocket=1;
  server.on('checkContinue',(_req,res)=>code(res,417));
  await new Promise((resolve,reject)=>{
    server.once('error',reject);
    server.listen(port,'127.0.0.1',()=>{server.off('error',reject);resolve();});
  });
  // If a runtime error occurs, fail closed and revoke all credentials, rather than starting again.
  server.on('error',()=>{worker.revokeAll();server.close();});
  return {port:server.address().port,close:()=>new Promise(resolve=>{
    worker.revokeAll();
    server.close(resolve);
    server.closeAllConnections();
  })};
}
function loopbackPrivateTransport(port){
  if(!tick(port)||port>65535)throw Error('Invalid loopback worker port.');
  return (wire,{signal}={})=>netLog.sent({to:{host:'127.0.0.1',port},why:'other',by:'private-check'},()=>new Promise((resolve,reject)=>{
    if(typeof wire!=='string'||Buffer.byteLength(wire)>MAX_INBOUND){reject(Error('Invalid private-check request.'));return;}
    const req=request({hostname:'127.0.0.1',port,path:ROUTE,method:'POST',agent:false,signal,
      headers:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(wire),'Connection':'close'}},res=>{
      if(res.statusCode!==200){res.resume();reject(Error('Private worker did not return an authenticated result.'));return;}
      const chunks=[];
      let total=0;
      res.on('data',b=>{
        total+=b.length;
        if(total>MAX_OUTBOUND)req.destroy(Error('Private worker response exceeded the byte limit.'));
        else chunks.push(b);
      });
      res.on('error',reject);
      res.on('end',()=>resolve(Buffer.concat(chunks).toString('utf8')));
    });
    req.on('error',reject);
    req.end(wire);
  }));
}
module.exports={PrivateWorker,makeCheckEnvelope,runPrivateCheck,listenPrivateWorker,loopbackPrivateTransport};
