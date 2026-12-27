'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),http=require('node:http');
const {randomUUID}=require('node:crypto');
const net=require('node:net');
const {createOllamaVersionSession,createOllamaVersionNativeConsent,parseVersion}=require('../src/desktop/ollama-version-session');
const {createBroadcastConsentGuard}=require('../src/desktop/broadcast-consent-guard');
const {createBroadcastShutdown,observeBroadcastCleanup}=require('../src/desktop/broadcast-shutdown');
const owner=()=>({organizationId:'org',worldId:'world',instance:{},owner:{}});
const clean={active:false,pending:false,failed:false};
const delay=()=>new Promise(r=>setTimeout(r,5));
const until=async f=>{for(let i=0;i<500;i++){if(f())return;await delay();}assert.fail('fixture did not settle');};
async function fixture(t,respond){
 const calls=[],sockets=new Set();
 const server=http.createServer((req,res)=>{calls.push({url:req.url,method:req.method,headers:req.headers});respond(req,res);});
 server.on('connection',s=>{sockets.add(s);s.once('close',()=>sockets.delete(s));});
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 t.after(async()=>{for(const s of sockets)s.destroy();await new Promise(r=>server.close(r));});
 const request=(options,callback)=>{
  assert.equal(options.hostname,'127.0.0.1');assert.equal(options.port,11434);assert.equal(options.path,'/api/version');assert.equal(options.method,'GET');
  assert.equal(options.agent,false);assert.deepEqual(options.headers,{Accept:'application/json','Accept-Encoding':'identity',Connection:'close'});
  // Actual direct loopback TCP in a disposable ephemeral port, never host Ollama.
  return http.request({...options,port:server.address().port},callback);
 };
 return {request,calls,sockets};
}
const send=(res,body='{"version":"0.17.3"}',status=200,headers={})=>{res.writeHead(status,{'Content-Type':'application/json',...headers});res.end(body);};
const approve=async a=>{const ticket=randomUUID(),r=await a.actions.ollamaVersionReview({ticket});assert.equal(r.status,'approved-awaiting-dispatch');return {ticket,receipt:r.receipt};};

test('strict bounded single-key literal version response',()=>{
 for(const v of ['0.17.3','1.0.0-rc.2','0.17.2-beta1'])assert.equal(parseVersion(Buffer.from(JSON.stringify({version:v}))),v);
 for(const raw of ['{"version":"0.1.2","version":"0.1.3"}','{"version":"0.1.2","private":"secret"}','{"version":"0.1.2\\n"}','{"ver\\u0073ion":"0.1.2"}','{"version":"00.1.2"}','{"version":"1.2.3-private-secret"}','{"version":"1.2.3 + build"}','{"version":"1.2.3"}x','\uFEFF{"version":"1.2.3"}','{'+' '.repeat(1200)+'}'])assert.throws(()=>parseVersion(Buffer.from(raw)));
});
test('actual HTTP fixture native Cancel-default consent and separate one-use exact read, no identity or health claim',async t=>{
 const f=await fixture(t,(_req,res)=>send(res));
 const s=owner(),guard=createBroadcastConsentGuard({scope:()=>s,blocked:()=>false});let choice=0,dialogCount=0;
 const confirm=createOllamaVersionNativeConsent({guard,dialog:{showMessageBox(w,o){assert.equal(w,s.owner);assert.equal(o.defaultId,0);assert.equal(o.cancelId,0);assert.match(o.detail,/127\.0\.0\.1:11434\/api\/version/);assert.match(o.detail,/impersonate or relay/);dialogCount++;return {response:choice};}}});
 const a=createOllamaVersionSession({scope:()=>s,canProceed:()=>true,confirm,request:f.request});
 assert.equal(f.calls.length,0);
 assert.equal((await a.actions.ollamaVersionReview({ticket:randomUUID()})).status,'cancelled');assert.equal(f.calls.length,0);
 choice=1;const input=await approve(a);assert.equal(f.calls.length,0);assert.equal(dialogCount,2);
 assert.throws(()=>a.actions.ollamaVersionDispatch({...input,url:'http://outside.invalid'}));
 assert.throws(()=>a.actions.ollamaVersionDispatch({...input,receipt:randomUUID()}));
 const p=a.actions.ollamaVersionDispatch(input);assert.throws(()=>a.actions.ollamaVersionDispatch(input));
 const r=await p;assert.equal(r.status,'reported-closed');assert.equal(r.version,'0.17.3');assert.equal(r.ticket,input.ticket);assert.deepEqual(Object.keys(r).sort(),['measuredAt','status','ticket','version']);
 assert.equal(f.calls.length,1);assert.equal(f.calls[0].url,'/api/version');assert.equal(f.calls[0].method,'GET');
 assert.equal(f.calls[0].headers.authorization,undefined);assert.equal(f.calls[0].headers['content-length'],undefined);
 assert.deepEqual(a.observeCleanup(),clean);assert.throws(()=>a.actions.ollamaVersionDispatch(input));
});
test('malformed HTTP response is refused, no redirects, fallback, retries or private body projection',async t=>{
 let response;const f=await fixture(t,(q,r)=>response(q,r));const s=owner(),a=createOllamaVersionSession({scope:()=>s,canProceed:()=>true,confirm:async()=>true,request:f.request});
 const cases=[
  (_q,r)=>send(r,'private body',302,{Location:'https://outside.invalid/'}),
  (_q,r)=>send(r,'{"version":"1.2.3","private":"private body"}'),
  (_q,r)=>send(r,'{"version":"1.2.3","version":"0.1.2"}'),
  (_q,r)=>send(r,'{"version":"1.2.3"}',200,{'Content-Encoding':'gzip'}),
  (_q,r)=>send(r,'{"version":"1.2.3"}',200,{Via:'1.1 proxy'}),
  (_q,r)=>send(r,'{"version":"1.2.3"}',200,{'Set-Cookie':'private'}),
  (_q,r)=>send(r,'{"version":"1.2.3"}',200,{'Content-Type':'text/html'}),
  (_q,r)=>send(r,'x'.repeat(1025)),
  (_q,r)=>send(r,'{"version":"1.2.3"}',200,{'Content-Length':'1200'}),
  (_q,r)=>send(r,Buffer.from([0xff,0xfe])),
  (_q,r)=>send(r,'{"version":"1.2.3"}',200,{'Content-Length':'20'}),
 ];
 for(const fn of cases){
  response=fn;const input=await approve(a),r=await a.actions.ollamaVersionDispatch(input);assert.deepEqual(r,{status:'unavailable',ticket:input.ticket});
  await until(()=>!a.observeCleanup().active&&!a.observeCleanup().pending);assert.deepEqual(a.observeCleanup(),clean);
 }
 assert.equal(f.calls.length,cases.length);
});
test('late native approval, exact scope replacement, expired review and stop before request make no transport',async()=>{
 let s=owner(),permit=true,release,now=10,requests=0;
 const a=createOllamaVersionSession({scope:()=>s,canProceed:()=>permit,confirm:()=>new Promise(r=>release=r),mono:()=>now,request:()=>{requests++;assert.fail('No request');}});
 for(const mode of ['cancel','scope','pause','expired']){
  const ticket=randomUUID(),p=a.actions.ollamaVersionReview({ticket});await until(()=>release);
  if(mode==='cancel'){a.actions.ollamaVersionCancel({ticket});}
  if(mode==='scope')s={...s,instance:{}};
  if(mode==='pause')permit=false;
  if(mode==='expired')now+=30000;
  release(true);release=null;assert.equal((await p).status,'cancelled');permit=true;assert.deepEqual(a.observeCleanup(),clean);
 }
 const ticket=randomUUID(),p=a.actions.ollamaVersionReview({ticket});await until(()=>release);release(true);
 const r=await p;assert.equal(r.status,'approved-awaiting-dispatch');now+=30000;
 assert.equal((await a.actions.ollamaVersionDispatch({ticket,receipt:r.receipt})).status,'unavailable');assert.equal(requests,0);
});
test('actual stalled socket Stop All and normal shutdown observe real closure; no overlapping read',async t=>{
 const f=await fixture(t,(_q,r)=>{r.writeHead(200,{'Content-Type':'application/json'});r.write('{"version":');});
 const s=owner();const a=createOllamaVersionSession({scope:()=>s,canProceed:()=>true,confirm:async()=>true,request:f.request});
 const input=await approve(a),p=a.actions.ollamaVersionDispatch(input);await until(()=>f.calls.length===1);
 let quit=0,clears=0;
 const shutdown=createBroadcastShutdown({clear:()=>{a.clear();clears++;},observe:()=>observeBroadcastCleanup(a),warn:async()=>assert.fail('clean closure'),quit:()=>quit++,sleep:delay});
 assert.equal(shutdown.beforeQuit({preventDefault(){}}),false);assert.equal(clears,1);
 assert.deepEqual(await p,{status:'unavailable',ticket:input.ticket});assert.equal(quit,0);
 await until(()=>quit===1);assert.deepEqual(a.observeCleanup(),clean);assert.equal(f.calls.length,1);
});

test('actual raw peer holds connection open and may attempt delayed post-frame bytes; only framed version and local closure reported',async t=>{
 for(const delayed of [false,true]){
  let connections=0,requests=0,peerEnded=false,peer=null,attempted=false,timer=null;
  const server=net.createServer({allowHalfOpen:true},socket=>{
   connections++;peer=socket;let received='';
   socket.on('error',()=>{});socket.on('end',()=>{peerEnded=true;});
   socket.on('data',part=>{
    received+=part.toString('ascii');
    if(!received.includes('\r\n\r\n'))return;
    requests++;assert.match(received,/^GET \/api\/version HTTP\/1\.1\r\n/);
    assert.match(received,/\r\nConnection: close\r\n/i);
    assert(!received.includes('Authorization:'));
    const body='{"version":"0.17.3"}';
    // Deliberately do not end the server socket, even when the client
    // ends its side; the success is observed local closure, not remote.
    socket.write('HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: '+Buffer.byteLength(body)+'\r\nConnection: keep-alive\r\n\r\n'+body);
    if(delayed)timer=setTimeout(()=>{attempted=true;if(!socket.destroyed)socket.write('PRIVATE DELAYED TRAILING WIRE BYTES',()=>{});},100);
   });
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  t.after(async()=>{clearTimeout(timer);peer?.destroy();await new Promise(r=>server.close(r));});
  const s=owner(),a=createOllamaVersionSession({scope:()=>s,canProceed:()=>true,confirm:async()=>true,
   request:(o,cb)=>{assert.equal(o.hostname,'127.0.0.1');assert.equal(o.port,11434);return http.request({...o,port:server.address().port},cb);}});
  const input=await approve(a),r=await a.actions.ollamaVersionDispatch(input);
  assert.equal(r.status,'reported-closed');assert.equal(r.version,'0.17.3');assert.deepEqual(Object.keys(r).sort(),['measuredAt','status','ticket','version']);
  assert.deepEqual(a.observeCleanup(),clean);await until(()=>peerEnded);
  if(delayed)await until(()=>attempted);
  assert.equal(connections,1);assert.equal(requests,1);assert.throws(()=>a.actions.ollamaVersionDispatch(input));
 }
});
