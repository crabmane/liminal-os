'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {generateKeyPairSync,sign,constants}=require('node:crypto');
const {EventEmitter}=require('node:events');
const {PassThrough}=require('node:stream');
const http=require('node:http');
const net=require('node:net');
const {createKickRelayHttp,HOST,LIMITS}=require('../src/core/kick-relay-http');
const {LIMITS:VERIFY}=require('../src/core/kick-webhook');
const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
const AT=Date.parse('2026-12-25T09:00:00.000Z'),eventId=n=>'01J'+String(n).padStart(23,'0');
const route={routeId:'alpha',ownerId:'owner-alpha',broadcasterId:42,channelSlug:'alpha-channel',subscriptionId:eventId(900),sessionId:'alpha-session'};
const second={...route,routeId:'beta',ownerId:'owner-beta',broadcasterId:43,channelSlug:'beta-channel',subscriptionId:eventId(901),sessionId:'beta-session'};
const config={enabled:true,routes:[route,second],publicKey};
const text='synthetic chat !lights <script> sk-abcdefghijklmnopqrstuvwxyz0123456789';
function delivery(port=49152,r=route,n=1,{sentAt=AT,createdAt=AT,chunked=false}={}){
  const timestamp=new Date(sentAt).toISOString(),message=eventId(n);
  const bytes=Buffer.from(JSON.stringify({message_id:'chat-'+n,broadcaster:{user_id:r.broadcasterId,channel_slug:r.channelSlug},sender:{user_id:7,is_anonymous:false},content:text,created_at:new Date(createdAt).toISOString()}));
  const sig=sign('sha256',Buffer.concat([Buffer.from(message+'.'+timestamp+'.'),bytes]),{key:privateKey,padding:constants.RSA_PKCS1_PADDING}).toString('base64');
  return {bytes,headers:['Host',HOST+':'+port,'Kick-Event-Message-Id',message,'Kick-Event-Subscription-Id',r.subscriptionId,'Kick-Event-Signature',sig,'Kick-Event-Message-Timestamp',timestamp,'Kick-Event-Type','chat.message.sent','Kick-Event-Version','1','Content-Type','application/json',...(chunked?['Transfer-Encoding','chunked']:['Content-Length',String(bytes.length)])]};
}
class FakeSocket extends EventEmitter{
  constructor(properties={}){super();Object.assign(this,{remoteAddress:HOST,localAddress:HOST,localPort:49152,destroyed:false,wire:''},properties);}
  destroy(){if(!this.destroyed){this.destroyed=true;this.emit('close');}}
  end(value,cb){this.wire=value;cb?.();}
}
class FakeServer extends EventEmitter{
  constructor(options,receive){super();this.options=options;this.receive=receive;this.closes=0;this.listening=false;}
  listen(options){this.bound=options;queueMicrotask(()=>{this.listening=true;this.emit('listening');});}
  address(){return this.listening?{address:HOST,port:49152,family:'IPv4'}:null;}
  close(fn){this.closes++;this.listening=false;fn?.();}
}
function fixture(opts={}){
  let server,created=0,at=AT;
  const relay=createKickRelayHttp(config,{now:()=>at,serverFactory:(o,r)=>{created++;return server=new FakeServer(o,r);},...opts});
  return {relay,get server(){return server;},created:()=>created,tick:ms=>at+=ms};
}
function request(server,d,{socket=new FakeSocket(),method='POST',url='/kick/alpha',version='1.1',hold=false,trailers=[],connect=true,complete=true}={}){
  if(connect)server.emit('connection',socket);
  const req=new PassThrough(),res=new EventEmitter(),headers={};
  Object.assign(req,{socket,method,url,httpVersion:version,rawHeaders:d.headers,rawTrailers:trailers,complete:false});
  Object.assign(res,{socket,writableEnded:false,destroyed:false,statusCode:null,setHeader:(k,v)=>headers[k]=v});
  let finish;const done=new Promise(r=>finish=r);
  res.end=value=>{assert.equal(value,undefined,'no response payload');res.writableEnded=true;finish({status:res.statusCode,headers});};
  server.receive(req,res);
  if(!hold){req.complete=complete;req.end(d.bytes);}
  return {req,res,socket,done,finish(){req.complete=complete;req.end(d.bytes);}};
}
const deny=async item=>{assert.deepEqual(await item.done,{status:400,headers:{Connection:'close','Cache-Control':'no-store','Content-Length':'0'}});item.socket.destroy();};
const success=async item=>{assert.deepEqual(await item.done,{status:204,headers:{Connection:'close','Cache-Control':'no-store'}});item.socket.destroy();};
test('inert until explicit privileged approval, exact loopback ephemeral exclusive binding and strict parser options',async()=>{
  const off=createKickRelayHttp();await assert.rejects(off.start({approved:true}));assert.deepEqual(off.status(),{state:'disabled',port:null,sockets:0,listenerOpen:false,bindingPending:false,cleanupPending:false,cleanupFailed:false});
  const f=fixture();assert.equal(f.created(),0);await assert.rejects(f.relay.start());await assert.rejects(f.relay.start({approved:true,host:'0.0.0.0'}));assert.equal(f.created(),0);
  assert.deepEqual(await f.relay.start({approved:true}),{state:'listening',port:49152,sockets:0,listenerOpen:true,bindingPending:false,cleanupPending:false,cleanupFailed:false});
  assert.deepEqual(f.server.bound,{host:HOST,port:0,exclusive:true,backlog:LIMITS.sockets});
  assert.equal(f.server.options.insecureHTTPParser,false);assert.equal(f.server.options.requireHostHeader,true);assert.equal(f.server.options.maxHeaderSize,LIMITS.headerBytes);
  assert.equal(f.server.maxHeadersCount,0);assert.equal(f.server.maxConnections,LIMITS.sockets);assert.equal(f.server.maxRequestsPerSocket,1);
  await assert.rejects(f.relay.start({approved:true}));f.relay.stop();assert.equal(f.server.closes,1);
  assert.deepEqual(f.relay.status(),{state:'stopped',port:null,sockets:0,listenerOpen:false,bindingPending:false,cleanupPending:false,cleanupFailed:false});await assert.rejects(f.relay.start({approved:true}));
});
test('actual relay verifier receives exact RSA signed bytes and owner drain only, generic acceptance and duplicate rejection',async()=>{
  const f=fixture();await f.relay.start({approved:true});
  const d=delivery();await success(request(f.server,d));
  await deny(request(f.server,d));await deny(request(f.server,delivery(49152,second),{url:'/kick/alpha'}));
  await success(request(f.server,delivery(49152,second,2,{chunked:true}),{url:'/kick/beta'}));
  assert.deepEqual(f.relay.drain('unknown'),[]);
  for(const owner of ['owner-alpha','owner-beta']){
    const rows=f.relay.drain(owner);assert.deepEqual(rows,[{platform:'kick',receivedAtMs:AT,text:'synthetic chat !lights <script> [redacted secret]'}]);
    assert.doesNotMatch(JSON.stringify(rows),/alpha-channel|subscription|sender|chat-1|owner-alpha/);
  }
  assert.deepEqual(f.relay.drain('owner-alpha'),[]);f.relay.stop();
});
test('HTTP lookup rejects wrong literal route, host, method/HTTP version, forwarding, framing, duplicates and trailers',async()=>{
  const f=fixture();await f.relay.start({approved:true});
  const d=delivery(),changed=(headers)=>({...d,headers});
  for(const [data,options] of [
    [d,{url:'/kick/%61lpha'}],[d,{url:'/kick/alpha?owner=beta'}],[d,{url:'http://127.0.0.1:49152/kick/alpha'}],
    [d,{method:'GET'}],[d,{version:'1.0'}],[d,{url:'/kick/unknown'}],
    [changed(d.headers.concat(['HOST','127.0.0.1:49152'])),{}],[changed(d.headers.map((v,i)=>i===1?'localhost:49152':v)),{}],
    [changed(d.headers.concat(['X-Forwarded-For','1.2.3.4'])),{}],[changed(d.headers.concat(['Forwarded','for=localhost'])),{}],
    [changed(d.headers.concat(['Expect','100-continue'])),{}],[changed(d.headers.concat(['Trailer','Kick-Event-Signature'])),{}],
    [changed(d.headers.concat(['Content-Length','1'])),{}],[changed(d.headers.concat(['Transfer-Encoding','chunked'])),{}],
    [changed(d.headers.slice(0,-2).concat(['Content-Length',String(VERIFY.rawBytes+1)])),{}],
    [changed(d.headers.concat(Array.from({length:130},(_,i)=>i%2?'x':'X-Header'))),{}],
    [d,{trailers:['X-Anything','secret']}],[d,{complete:false}]
  ])await deny(request(f.server,data,options));
  assert.deepEqual(f.relay.drain('owner-alpha'),[]);f.relay.stop();
});
test('socket binding and capacity, single request per socket and parser diagnostics never reflected',async()=>{
 const f=fixture();await f.relay.start({approved:true});
 for(const properties of [{remoteAddress:'192.0.2.10'},{localAddress:'0.0.0.0'},{localPort:1234}]){
   const s=new FakeSocket(properties);f.server.emit('connection',s);assert.equal(s.destroyed,true);assert.equal(s.wire,'');
 }
 const sockets=Array.from({length:LIMITS.sockets},()=>new FakeSocket());
 for(const sock of sockets)f.server.emit('connection',sock);
 const excess=new FakeSocket();f.server.emit('connection',excess);assert.equal(excess.destroyed,true);assert.equal(f.relay.status().sockets,LIMITS.sockets);
 const s=sockets[0];const accepted=request(f.server,delivery(),{socket:s,connect:false});
 assert.equal((await accepted.done).status,204);
 const p=sockets[1];f.server.emit('clientError',Error(text),p);assert.equal(p.destroyed,true);assert.equal(p.wire,'HTTP/1.1 400 Bad Request\r\nConnection: close\r\nContent-Length: 0\r\nCache-Control: no-store\r\n\r\n');assert.ok(!p.wire.includes(text));
 const again=request(f.server,delivery(49152,route,8),{socket:s,connect:false});assert.equal(again.socket.destroyed,true);
 assert.equal(f.relay.drain('owner-alpha').length,1);f.relay.stop();assert.ok(sockets.every(x=>x.destroyed));
});
test('stale, incomplete/oversized streaming, stop and start failure close without retained owner data',async()=>{
 const f=fixture({bodyTimeoutMs:50});await f.relay.start({approved:true});
 await deny(request(f.server,delivery(49152,route,3,{sentAt:AT-VERIFY.freshnessMs})));
 const late=request(f.server,delivery(49152,route,4),{hold:true});f.tick(VERIFY.freshnessMs);late.finish();await deny(late);
 const huge=delivery(49152,route,5,{sentAt:AT+VERIFY.freshnessMs,createdAt:AT+VERIFY.freshnessMs,chunked:true});
 huge.bytes=Buffer.alloc(VERIFY.rawBytes+1);await deny(request(f.server,huge));
 const slow=request(f.server,delivery(49152,route,7,{sentAt:AT+VERIFY.freshnessMs,createdAt:AT+VERIFY.freshnessMs}),{hold:true});await deny(slow);
 const held=request(f.server,delivery(49152,route,6,{sentAt:AT+VERIFY.freshnessMs,createdAt:AT+VERIFY.freshnessMs}),{hold:true});
 f.relay.stop();await deny(held);assert.equal(held.socket.destroyed,true);assert.deepEqual(f.relay.drain('owner-alpha'),[]);
 const bad=createKickRelayHttp(config,{serverFactory:()=>{throw Error(text);}});await assert.rejects(bad.start({approved:true}),/failed or was refused/);assert.equal(bad.status().state,'failed');
 let lateServer;const pending=createKickRelayHttp(config,{serverFactory:(o,r)=>{lateServer=new FakeServer(o,r);lateServer.listen=()=>{};return lateServer;}});
 const starting=pending.start({approved:true});pending.stop();await assert.rejects(starting);assert.equal(lateServer.closes,0);lateServer.listening=true;lateServer.emit('listening');assert.equal(lateServer.closes,1);assert.equal(pending.status().state,'stopped');
});
test('cleanup failure is sticky; stop is inert but cannot claim a still-open listener or socket closed',async()=>{
 const f=fixture();await f.relay.start({approved:true});
 const held=new FakeSocket();held.destroy=()=>{throw Error('private close failure');};f.server.emit('connection',held);
 f.server.close=()=>{throw Error('private listener failure');};
 const stopped=f.relay.stop();
 assert.deepEqual(stopped,{state:'stopped',port:49152,sockets:1,listenerOpen:true,bindingPending:false,cleanupPending:true,cleanupFailed:true});
 assert.deepEqual(f.relay.drain('owner-alpha'),[]);await assert.rejects(f.relay.start({approved:true}));
 const refused=new FakeSocket();f.server.emit('connection',refused);assert.equal(refused.destroyed,true);
 assert.equal(f.relay.status().sockets,1);
 held.destroyed=true;held.emit('close');f.server.listening=false;
 assert.deepEqual(f.relay.status(),{state:'stopped',port:null,sockets:0,listenerOpen:false,bindingPending:false,cleanupPending:true,cleanupFailed:true},'a later apparent close is not a successful close callback');
 assert.doesNotMatch(JSON.stringify(f.relay.status()),/private/);
});
test('close callbacks must succeed and report actual closure; delayed sockets and late binding remain visible',async()=>{
 const f=fixture();await f.relay.start({approved:true});
 let closeReport;f.server.close=cb=>{closeReport=cb;f.server.listening=false;};
 const sock=new FakeSocket();sock.destroy=()=>{sock.destroyed=true;};f.server.emit('connection',sock);
 assert.equal(f.relay.stop().cleanupPending,true);closeReport();
 assert.equal(f.relay.status().sockets,1);assert.equal(f.relay.status().cleanupPending,true);
 sock.emit('close');assert.equal(f.relay.status().cleanupPending,false);assert.equal(f.relay.status().cleanupFailed,false);
 for(const badReport of [cb=>cb(Error('private close error')),cb=>cb()]){
   const g=fixture();await g.relay.start({approved:true});g.server.close=badReport;
   const status=g.relay.stop();assert.equal(status.listenerOpen,true);assert.equal(status.cleanupFailed,true);assert.equal(status.cleanupPending,true);
 }
 let lateServer;const pending=createKickRelayHttp(config,{serverFactory:(o,r)=>{lateServer=new FakeServer(o,r);lateServer.listen=()=>{};return lateServer;}});
 const starting=pending.start({approved:true});lateServer.close=()=>{throw Error('private pending close failure');};
 const early=pending.stop();await assert.rejects(starting);
 assert.equal(early.bindingPending,true);assert.equal(early.cleanupPending,true);assert.equal(early.cleanupFailed,false);
 lateServer.listening=true;lateServer.emit('listening');assert.equal(pending.status().listenerOpen,true);assert.equal(pending.status().cleanupFailed,true);assert.equal(pending.status().cleanupPending,true);
 lateServer.close=FakeServer.prototype.close;lateServer.emit('listening');
 assert.deepEqual(pending.status(),{state:'stopped',port:null,sockets:0,listenerOpen:false,bindingPending:false,cleanupPending:false,cleanupFailed:true});
 await assert.rejects(pending.start({approved:true}));
});
test('deferred stop waits for observed bind resolution; never-binding deadline stays sticky',async()=>{
 let server;const pending=createKickRelayHttp(config,{bindTimeoutMs:15,serverFactory:(o,r)=>{server=new FakeServer(o,r);server.listen=()=>{};return server;}});
 const start=pending.start({approved:true});const stopping=pending.stop();await assert.rejects(start);
 assert.deepEqual(stopping,{state:'stopped',port:null,sockets:0,listenerOpen:false,bindingPending:true,cleanupPending:true,cleanupFailed:false});
 assert.equal(server.closes,0);await new Promise(resolve=>setTimeout(resolve,40));
 assert.equal(server.closes,1);assert.equal(pending.status().bindingPending,true);assert.equal(pending.status().cleanupFailed,true);assert.equal(pending.status().cleanupPending,true);
 // A late listener can still appear after a timeout, but cannot activate.
 server.listening=true;server.emit('listening');assert.equal(server.closes,2);
 assert.deepEqual(pending.status(),{state:'stopped',port:null,sockets:0,listenerOpen:false,bindingPending:false,cleanupPending:false,cleanupFailed:true});
 await assert.rejects(pending.start({approved:true}));
 let stuckServer;const stuck=createKickRelayHttp(config,{bindTimeoutMs:15,serverFactory:(o,r)=>{stuckServer=new FakeServer(o,r);stuckServer.listen=()=>{};return stuckServer;}});
 await assert.rejects(stuck.start({approved:true}));assert.equal(stuckServer.closes,1);assert.equal(stuck.status().state,'failed');assert.equal(stuck.status().cleanupFailed,true);assert.equal(stuck.status().cleanupPending,true);assert.equal(stuck.status().bindingPending,true);
 stuckServer.emit('error',Error('private delayed bind failure'));assert.equal(stuck.status().cleanupPending,false);assert.equal(stuck.status().cleanupFailed,true);
 let failedServer;const failed=createKickRelayHttp(config,{serverFactory:(o,r)=>{failedServer=new FakeServer(o,r);failedServer.listen=()=>{};return failedServer;}});
 const waiting=failed.start({approved:true});failed.stop();await assert.rejects(waiting);
 failedServer.emit('error',Error('private bind rejection'));assert.equal(failedServer.closes,0);
 assert.deepEqual(failed.status(),{state:'stopped',port:null,sockets:0,listenerOpen:false,bindingPending:false,cleanupPending:false,cleanupFailed:false});
});
async function waitClosed(relay){
 relay.stop();
 for(let i=0;i<200;i++){const s=relay.status();if(!s.cleanupPending){assert.deepEqual(s,{state:'stopped',port:null,sockets:0,listenerOpen:false,bindingPending:false,cleanupPending:false,cleanupFailed:false});return;}await new Promise(resolve=>setTimeout(resolve,5));}
 assert.fail('native closure not confirmed');
}
test('optional actual Node same-turn start/stop resolves binding and closes without false failure',{skip:process.env.LIMINAL_TEST_LOOPBACK!=='1'},async t=>{
 const relay=createKickRelayHttp(config,{now:()=>AT});t.after(()=>relay.stop());
 const start=relay.start({approved:true});const stop=relay.stop();await assert.rejects(start);
 assert.equal(stop.state,'stopped');assert.equal(stop.cleanupFailed,false);assert.equal(stop.bindingPending,true);
 await waitClosed(relay);assert.deepEqual(relay.drain('owner-alpha'),[]);
 await assert.rejects(relay.start({approved:true}));
});
test('optional actual IPv4 loopback socket rehearsal (explicit local test opt-in)',{skip:process.env.LIMINAL_TEST_LOOPBACK!=='1'},async t=>{
 const relay=createKickRelayHttp(config,{now:()=>AT});
 t.after(()=>relay.stop());const bound=await relay.start({approved:true});
 const d=delivery(bound.port);const send=()=>new Promise((resolve,reject)=>{
   const req=http.request({host:HOST,port:bound.port,path:'/kick/alpha',method:'POST',headers:d.headers,agent:false},res=>{
     const pieces=[];res.on('data',x=>pieces.push(x));res.on('end',()=>resolve({status:res.statusCode,body:Buffer.concat(pieces).toString()}));});
   req.on('error',reject);req.end(d.bytes);
 });
 assert.deepEqual(await send(),{status:204,body:''});assert.deepEqual(await send(),{status:400,body:''});
 assert.equal(relay.drain('owner-alpha').length,1);await waitClosed(relay);
});

test('optional actual raw HTTP parser loopback rejection, framing and chunked body (explicit local test opt-in)',{skip:process.env.LIMINAL_TEST_LOOPBACK!=='1'},async t=>{
 const relay=createKickRelayHttp(config,{now:()=>AT});t.after(()=>relay.stop());
 const {port}=await relay.start({approved:true});
 function raw(headers,body,path='/kick/alpha'){
   const lines=['POST '+path+' HTTP/1.1'];for(let i=0;i<headers.length;i+=2)lines.push(headers[i]+': '+headers[i+1]);
   const wire=Buffer.concat([Buffer.from(lines.join('\r\n')+'\r\n\r\n'),body]);
   return new Promise((resolve,reject)=>{
     const chunks=[],socket=net.createConnection({host:HOST,port},()=>socket.write(wire));
     socket.setTimeout(3000,()=>socket.destroy(Error('local fixture timeout')));socket.on('error',reject);
     socket.on('data',x=>chunks.push(x));socket.on('end',()=>resolve(Buffer.concat(chunks).toString()));
   });
 }
 const d=delivery(port,route,20),chunk=delivery(port,route,21,{chunked:true});
 const framed=Buffer.concat([Buffer.from(chunk.bytes.length.toString(16)+'\r\n'),chunk.bytes,Buffer.from('\r\n0\r\n\r\n')]);
 const trailer=Buffer.concat([Buffer.from(chunk.bytes.length.toString(16)+'\r\n'),chunk.bytes,Buffer.from('\r\n0\r\nKick-Event-Type: chat.message.sent\r\n\r\n')]);
 const denied=[
   [d.headers.concat(['Host',HOST+':'+port]),d.bytes],[d.headers.concat(['Content-Length','1']),d.bytes],
   [d.headers.concat(['Expect','100-continue']),Buffer.alloc(0)],[d.headers.slice(0,-2).concat(['Content-Length',String(VERIFY.rawBytes+1)]),Buffer.alloc(0)],
   [chunk.headers,trailer],[d.headers,d.bytes,'/kick/%61lpha']
 ];
 for(const input of denied){const reply=await raw(...input);assert.match(reply,/^HTTP\/1\.1 400 Bad Request\r\n/);assert.ok(reply.endsWith('\r\n\r\n'));assert.doesNotMatch(reply,/chat-|alpha|script|100 Continue|abcdefghijklmnopqrstuvwxyz/);}
 assert.deepEqual(relay.drain('owner-alpha'),[]);
 const accepted=await raw(chunk.headers,framed);assert.match(accepted,/^HTTP\/1\.1 204 No Content\r\n/);assert.ok(accepted.endsWith('\r\n\r\n'));
 assert.equal(relay.drain('owner-alpha').length,1);await waitClosed(relay);
});
