'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const http=require('node:http'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {EventEmitter}=require('node:events');
const {prepareDockerInventory,SOCKET,PATH,STATES,LIMIT}=require('../src/core/docker-inventory');
const scope=()=>({organizationId:'org',worldId:'world',instance:{},owner:{}});
const stat=(type='socket',ino=42)=>({dev:1,ino,isSymbolicLink:()=>type==='link',isSocket:()=>type==='socket',isDirectory:()=>type==='directory'});
const opts=()=>({lstat:p=>p==='/run'?stat('directory'):stat(),realpath:p=>p==='/var/run'?'/run':'/run/docker.sock'});
const row=(state,i=1)=>({Id:i.toString(16).padStart(64,'0'),State:state,Names:['/private-container'],Image:'private-image',Labels:{secret:'hidden'},Mounts:[{Source:'/private/path'}],Command:'sensitive-command',Status:'sensitive status'});
const rows=STATES.map((s,i)=>row(s,i+1));
const allow=p=>({approved:true,approvedLocalDocker:true,fingerprint:p.fingerprint});
function stub(body=Buffer.from(JSON.stringify(rows)),{headers,status=200,parts,complete=true,tail=[],late}={}){
 let count=0,destroyed=0,settings;
 const request=(o,cb)=>{
  count++;settings=o;
  const q=new EventEmitter();
  q.end=()=>{if(late){late(()=>send(cb));return;}queueMicrotask(()=>send(cb));};q.destroy=()=>{destroyed++;};
  return q;
 };
 function send(cb){const data=parts??[{done:false,value:body},{done:true}];let i=0;
  const r=new EventEmitter();Object.assign(r,{statusCode:status,httpVersion:'1.1',rawHeaders:headers??['Content-Type','application/json','Content-Length',String(body.length)],complete,rawTrailers:tail,
    destroy(){destroyed++;},[Symbol.asyncIterator](){return{next:async()=>data[i++]};}});
  cb(r);
 }
 return {request,count:()=>count,settings:()=>settings,destroyed:()=>destroyed};
}
function fixture(transport=stub(),overrides={}){
 const s=scope();let current=s,stats=0;
 const p=prepareDockerInventory({scope:s},{...opts(),currentScope:()=>current,platform:'linux',lstat:p=>{stats++;return opts().lstat(p);},request:transport.request,...overrides});
 const control=new AbortController();
 return {p,transport,stats:()=>stats,change:()=>current={...s,owner:{}},control,run:(a=allow(p))=>p.run(a,{signal:control.signal})};
}
test('prepare inert, current exact one-use approval, fixed GET, counts only and no secret metadata',async()=>{
 const f=fixture();assert.equal(f.stats(),0);assert.equal(f.transport.count(),0);assert(Object.isFrozen(f.p.review));
 const r=await f.run();assert.deepEqual(r,{version:'liminal-docker-inventory/1',total:7,states:Object.fromEntries(STATES.map(s=>[s,1]))});
 assert.deepEqual(f.transport.settings(),{socketPath:SOCKET,path:PATH,method:'GET',agent:false,maxHeaderSize:LIMIT.headerBytes,headers:{Host:'localhost',Accept:'application/json','Accept-Encoding':'identity',Connection:'close'}});
 assert(Object.isFrozen(r.states));assert(!JSON.stringify(r).includes('private'));await assert.rejects(f.run());assert.equal(f.transport.count(),1);assert(f.transport.destroyed()>=2);
});
test('wrong/stale/foreign/aborted approval refuses even socket inspection and burns ticket',async()=>{
 for(const action of [f=>f.run({...allow(f.p),approvedLocalDocker:false}),f=>f.run(allow(fixture().p)),f=>{f.change();return f.run();},f=>{f.control.abort();return f.run();}]){
  const f=fixture();await assert.rejects(action(f));await assert.rejects(f.run());assert.equal(f.stats(),0);assert.equal(f.transport.count(),0);
 }
 const s=scope();assert.throws(()=>prepareDockerInventory({scope:s},{currentScope:()=>s,platform:'win32'}));assert.throws(()=>prepareDockerInventory({scope:s},{currentScope:()=>s,platform:'darwin'}));
});
test('final symlink, regular file, FIFO/device, wrong canonical parent, replaced inode and non-directory parent refuse connect',async()=>{
 for(const override of [
  {realpath:p=>p==='/var/run'?'/tmp/other':'/tmp/other/docker.sock'},
  {realpath:p=>p==='/var/run'?'/run':'/run/other.sock'},
  ...['link','file','fifo','device'].map(type=>({lstat:p=>p==='/run'?stat('directory'):stat(type)})),
  {lstat:p=>p==='/run'?stat('file'):stat()},
  {lstat:p=>p==='/run'?stat('directory'):stat('socket',p==='/run/docker.sock'?43:42)},
 ]){
  const f=fixture(stub(),override);await assert.rejects(f.run());assert.equal(f.transport.count(),0);
 }
});
test('empty genuine result is zero; invalid state/id, duplicate ID or JSON keys, over-row and malformed result refused',async()=>{
 const f=fixture(stub(Buffer.from('[]')));assert.equal((await f.run()).total,0);
 for(const data of [null,{},[row('unknown')],[{State:'running',Id:'short'}],[row('running'),row('exited')],
   Array.from({length:LIMIT.rows+1},(_,i)=>row('running',i+1)),[{...row('running'),State:1}]]){
  await assert.rejects(fixture(stub(Buffer.from(JSON.stringify(data)))).run());
 }
 for(const str of ['invalid','[{"Id":"'+row('running').Id+'","State":"running","St\\u0061te":"exited"}]', '\ufeff[]'])await assert.rejects(fixture(stub(Buffer.from(str))).run());
});
test('strict wire status, duplicate/redirect/proxy/encoding/length/UTF8, incomplete and terminal payload refusal',async()=>{
 const raw=Buffer.from(JSON.stringify(rows));
 for(const transport of [
  stub(raw,{status:302}),stub(raw,{status:500}),stub(raw,{headers:['Content-Type','application/json','content-type','application/json']}),
  stub(raw,{headers:['Content-Type','application/json','Via','1.1 proxy']}),
  stub(raw,{headers:['Content-Type','application/json','Location','http://localhost/']}),
  stub(raw,{headers:['Content-Type','application/json','Content-Encoding','gzip']}),
  stub(raw,{headers:['Content-Type','application/json','Content-Length','1']}),
  stub(raw,{headers:['Content-Type','application/json','Content-Length',String(LIMIT.bytes+1)]}),
  stub(raw,{complete:false}),stub(raw,{tail:['Foo','bar']}),stub(Buffer.from([255])),
  stub(raw,{parts:[{done:false,value:raw},{done:true,value:Buffer.from('extra')}]}),
  stub(raw,{parts:[{get done(){assert.fail('getter called');},value:raw}]}),
  stub(raw,{parts:[{done:1,value:raw}]})
 ]){const f=fixture(transport);await assert.rejects(f.run());assert.equal(transport.count(),1);assert(transport.destroyed()>=2);}
});
test('actual intrinsic byte limit, exact fragments, no overridden typed array bounds',async()=>{
 const buf=Buffer.from(JSON.stringify([{...row('running'),Labels:{big:'x'.repeat(LIMIT.bytes)}}]));
 Object.defineProperty(buf,'byteLength',{value:1});
 const f=fixture(stub(Buffer.alloc(0),{headers:['Content-Type','application/json'],parts:[{done:false,value:buf},{done:true}]}));await assert.rejects(f.run());
 const raw=Buffer.from(JSON.stringify(rows)),back=Buffer.concat([Buffer.from('p'),raw,Buffer.from('s')]);
 const g=fixture(stub(raw,{parts:[{done:false,value:back.subarray(1,7)},{done:false,value:back.subarray(7,raw.length+1)},{done:true}]}));assert.equal((await g.run()).total,7);
});
test('scope revocation after socket preflight prevents request, cancellation closes late response',async()=>{
 const s=scope();let current=s;const transport=stub();
 const p=prepareDockerInventory({scope:s},{...opts(),platform:'linux',currentScope:()=>current,lstat:p=>{current={...s,instance:{}};return opts().lstat(p);},request:transport.request});
 await assert.rejects(p.run(allow(p),{signal:new AbortController().signal}));assert.equal(transport.count(),0);
 let release;const late=stub(undefined,{late:f=>release=f});const f=fixture(late);const pending=f.run();f.control.abort();await assert.rejects(pending);release();await new Promise(r=>setImmediate(r));assert(late.destroyed()>=2);assert.equal(late.count(),1);
});
test('actual native HTTP over test-only disposable Unix socket, original request remains fixed, no real Docker access',{skip:process.platform!=='linux'||process.env.LIMINAL_TEST_LOCAL_DOCKER_SOCKET!=='1'},async()=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-docker-fixture-'));const socket=path.join(temp,'synthetic.sock');let received=0;
 const server=http.createServer((req,res)=>{received++;assert.equal(req.method,'GET');assert.equal(req.url,PATH);assert.equal(req.headers.host,'localhost');assert.equal(req.headers['accept-encoding'],'identity');
  res.writeHead(200,{'Content-Type':'application/json'});res.write('[');res.end(JSON.stringify(row('running')).slice(0)+']');});
 try{
  await new Promise((r,j)=>{server.once('error',j);server.listen(socket,r);});
  const s=scope();const f=prepareDockerInventory({scope:s},{...opts(),platform:'linux',currentScope:()=>s,request:(o,cb)=>{assert.equal(o.socketPath,SOCKET);return http.request({...o,socketPath:socket},cb);}});
  const r=await f.run(allow(f),{signal:new AbortController().signal});assert.equal(r.total,1);assert.equal(r.states.running,1);assert.equal(received,1);
 }finally{await new Promise(r=>server.close(r));fs.rmSync(temp,{recursive:true,force:true});}
});
test('native monotonic three-second deadline closes silent request; no retry',async()=>{
 const f=fixture(stub(undefined,{late:()=>{}})),start=process.hrtime.bigint();
 await assert.rejects(f.run());const ms=Number(process.hrtime.bigint()-start)/1e6;
 assert(ms>=2900&&ms<4000,'deadline '+ms);assert.equal(f.transport.count(),1);assert.equal(f.transport.destroyed(),1);
});
test('actual native HTTP parser with disposable IPv4 loopback fixture only',{skip:process.env.LIMINAL_TEST_LOCAL_DOCKER_TCP!=='1'},async()=>{
 let requests=0;
 const server=http.createServer((req,res)=>{
  requests++;assert.equal(req.method,'GET');assert.equal(req.url,PATH);
  res.writeHead(200,{'Content-Type':'application/json'});res.write('[');res.end(JSON.stringify(row('paused'))+']');
 });
 try{
  await new Promise((r,j)=>{server.once('error',j);server.listen({host:'127.0.0.1',port:0},r);});
  const s=scope();
  const f=prepareDockerInventory({scope:s},{...opts(),platform:'linux',currentScope:()=>s,request:(o,cb)=>{
   assert.equal(o.socketPath,SOCKET);const {socketPath,...wire}=o;
   return http.request({...wire,hostname:'127.0.0.1',port:server.address().port},cb);
  }});
  assert.equal((await f.run(allow(f),{signal:new AbortController().signal})).states.paused,1);assert.equal(requests,1);
 }finally{await new Promise(r=>server.close(r));}
});
test('scope revocation on a response fragment never exposes counts or retries',async()=>{
 const s=scope();let current=s,destroyed=0,calls=0;const body=Buffer.from(JSON.stringify(rows));
 const p=prepareDockerInventory({scope:s},{...opts(),platform:'linux',currentScope:()=>current,request:(_o,cb)=>{
  calls++;const req=new EventEmitter();req.destroy=()=>{destroyed++;};req.end=()=>queueMicrotask(()=>{
   const r=new EventEmitter();Object.assign(r,{statusCode:200,httpVersion:'1.1',rawHeaders:['Content-Type','application/json'],complete:true,rawTrailers:[],destroy(){destroyed++;},
    [Symbol.asyncIterator](){let step=0;return{next:async()=>{if(step++===0)return{done:false,value:body.subarray(0,5)};current={...s,worldId:'foreign'};return{done:false,value:body.subarray(5)};}};}});
   cb(r);
  });return req;
 }});
 await assert.rejects(p.run(allow(p),{signal:new AbortController().signal}));assert.equal(calls,1);assert.equal(destroyed,2);
});
test('native framed response excludes trailing raw bytes; no second request or reused connection',{skip:process.env.LIMINAL_TEST_LOCAL_DOCKER_TCP!=='1'},async()=>{
 const net=require('node:net');
 let connections=0,requests=0;
 const server=net.createServer(socket=>{
  connections++;let input='';
  socket.on('data',chunk=>{
   input+=chunk.toString('ascii');
   if(!input.includes('\r\n\r\n'))return;
   requests+=input.split('GET '+PATH+' HTTP/1.1').length-1;
   assert.match(input,/Connection: close\r\n/i);
   socket.end('HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: 2\r\nConnection: close\r\n\r\n[]junk');
  });
 });
 try{
  await new Promise((r,j)=>{server.once('error',j);server.listen({host:'127.0.0.1',port:0},r);});
  const s=scope();const f=prepareDockerInventory({scope:s},{...opts(),platform:'linux',currentScope:()=>s,request:(o,cb)=>{
   assert.equal(o.socketPath,SOCKET);assert.equal(o.agent,false);const {socketPath,...wire}=o;
   return http.request({...wire,hostname:'127.0.0.1',port:server.address().port},cb);
  }});
  // Node can return the complete framed [] before surfacing the malformed
  // post-frame bytes. Either refusal or that single parsed empty snapshot
  // is permitted; never claim validation of raw bytes outside the frame.
  try{const r=await f.run(allow(f),{signal:new AbortController().signal});assert.equal(r.total,0);}
  catch(e){assert.equal(e.message,'Local Docker inventory unavailable, refused or stopped.');}
  await assert.rejects(f.run(allow(f),{signal:new AbortController().signal}));
  assert.equal(connections,1);assert.equal(requests,1);
 }finally{await new Promise(r=>server.close(r));}
});
