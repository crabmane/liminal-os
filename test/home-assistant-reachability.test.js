'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const http=require('node:http');
const {EventEmitter}=require('node:events');
const {prepareHomeAssistantReachability,HOST,PORT,PATH,LIMIT}=require('../src/core/home-assistant-reachability');
const scope=()=>({organizationId:'org',worldId:'mall',instance:{},owner:{}});
const approval=p=>({approved:true,approvedLocalHomeAssistant:true,fingerprint:p.fingerprint});
const expected=(status,httpStatus)=>({version:'liminal-home-assistant-reachability/1',status,httpStatus,authenticated:false,identityVerified:false});
const fail=/^Error: Local Home Assistant reachability check unavailable, refused or stopped\.$/;
const BODY=Buffer.from('{"message":"API running."}');
const tick=()=>new Promise(r=>setImmediate(r));
function transport({status=200,body=BODY,header,fragments,complete=true,trailers=[],late,holdClose=false,beforeData}={}){
  let requests=0,settings,destroys=0,releaseClose,release;
  const requestImpl=(options,callback)=>{
    requests++;settings=options;
    const req=new EventEmitter(),res=new EventEmitter();
    Object.assign(res,{statusCode:status,httpVersion:'1.1',rawHeaders:header??['Content-Type','application/json','Content-Length',String(body.length)],complete,rawTrailers:trailers});
    let reqDestroyed=false,resDestroyed=false,sent=false;
    const destroy=(emitter)=>{destroys++;if(holdClose){const old=releaseClose;releaseClose=()=>{old?.();emitter.emit('close');};}else queueMicrotask(()=>emitter.emit('close'));};
    req.destroy=()=>{if(!reqDestroyed){reqDestroyed=true;destroy(req);}};
    res.destroy=()=>{if(!resDestroyed){resDestroyed=true;destroy(res);}};
    function send(){if(sent)return;sent=true;callback(res);if(resDestroyed)return;beforeData?.();for(const chunk of fragments??[body]){if(resDestroyed)return;res.emit('data',chunk);}if(!resDestroyed)res.emit('end');}
    req.end=()=>{release=send;if(!late)queueMicrotask(send);};
    return req;
  };
  return {requestImpl,requests:()=>requests,settings:()=>settings,destroys:()=>destroys,release:()=>release?.(),releaseClose:()=>releaseClose?.()};
}
function fixture(t=transport()){
  const s=scope();let current=s;
  const p=prepareHomeAssistantReachability({scope:s},{currentScope:()=>current,requestImpl:t.requestImpl});
  const abort=new AbortController();
  return {p,t,abort,change:()=>current={...s,owner:{}},run:(a=approval(p))=>p.run(a,{signal:abort.signal})};
}
test('inert exact review and one real-shaped fixed GET with no credential, remote or user input',async()=>{
  const f=fixture();assert.equal(f.t.requests(),0);assert(Object.isFrozen(f.p.review));assert.equal(f.p.review.url,'http://127.0.0.1:8123/api/');assert.equal(f.p.review.credentials,false);
  assert.match(f.p.review.warning,/IP ban/);
  const r=await f.run();assert.deepEqual(r,expected('documented-api-signature',200));assert(Object.isFrozen(r));
  assert.deepEqual(f.t.settings(),{hostname:HOST,port:PORT,path:PATH,method:'GET',agent:false,maxHeaderSize:LIMIT.headerBytes,
    headers:{Host:'127.0.0.1:8123',Accept:'application/json','Accept-Encoding':'identity',Connection:'close'}});
  await assert.rejects(f.run(),fail);assert.equal(f.t.requests(),1);await tick();
});
test('401 is header-only generic authentication-required observation, not a successful identity, login or access',async()=>{
  const f=fixture(transport({status:401,body:Buffer.from('PRIVATE ERROR'),header:['Content-Type','text/plain; charset=utf-8','Content-Length','13','WWW-Authenticate','Bearer realm="private"'],beforeData:()=>assert.fail('401 body must not be read')}));
  const r=await f.run();assert.deepEqual(r,expected('http-authentication-required',401));assert(!JSON.stringify(r).includes('private'));assert.equal(f.t.requests(),1);await tick();
});
test('wrong approval, denied, stale or revoked/aborted scope burns ticket without sending',async()=>{
  for(const act of [f=>f.run({...approval(f.p),approved:false}),f=>f.run(approval(fixture().p)),f=>{f.change();return f.run();},f=>{f.abort.abort();return f.run();}]){
    const f=fixture();await assert.rejects(act(f),fail);await assert.rejects(f.run(),fail);assert.equal(f.t.requests(),0);
  }
  const s=scope();assert.throws(()=>prepareHomeAssistantReachability({scope:s,url:'http://elsewhere'},{currentScope:()=>s}),fail);
  assert.throws(()=>prepareHomeAssistantReachability({scope:new Proxy(s,{})},{currentScope:()=>s}),fail);
});
test('strict documented JSON only: no duplicates, sensitive fields, escaped aliases, invalid UTF8 or BOM',async()=>{
  for(const value of ['{}','{"message":"API running.","name":"private"}','{"message":"wrong","message":"API running."}','{"message":"API runn\\u0069ng."}','\ufeff{"message":"API running."}','{"message":"API running."}junk','[{"message":"API running."}]']){
    const f=fixture(transport({body:Buffer.from(value)}));await assert.rejects(f.run(),fail);assert.equal(f.t.requests(),1);await tick();
  }
  const invalid=fixture(transport({body:Buffer.from([255])}));await assert.rejects(invalid.run(),fail);await tick();
  const okay=fixture(transport({body:Buffer.from(' \n{ "message" : "API running." }\r\n')}));assert.equal((await okay.run()).httpStatus,200);await tick();
});
test('HTTP redirect, unexpected status, duplicate/relay/compression/length/oversize/incomplete/trailer refused',async()=>{
  for(const spec of [{status:302},{status:403},{status:503},{header:['Content-Type','application/json','content-type','application/json']},
    {header:['Content-Type','application/json','Location','http://elsewhere/']},{header:['Content-Type','application/json','Via','1.1 proxy']},
    {header:['Content-Type','application/json','Set-Cookie','private']},{header:['Content-Type','application/json','Content-Encoding','gzip']},
    {header:['Content-Type','text/html']},{header:['Content-Type','application/json','Content-Length','1']},
    {header:['Content-Type','application/json','Content-Length',String(LIMIT.bytes+1)]},
    {header:['Content-Type','application/json','Content-Length',String(BODY.length),'Transfer-Encoding','chunked']},{complete:false},{trailers:['Secret','private']}]){
    const f=fixture(transport(spec));await assert.rejects(f.run(),fail);assert.equal(f.t.requests(),1);await tick();
  }
});
test('fragment cap, intrinsic buffer bounds, empty chunk and exact actual Content-Length',async()=>{
  const hostile=Buffer.from(BODY);Object.defineProperty(hostile,'length',{value:1});
  for(const spec of [
    {fragments:[hostile]},{fragments:[Buffer.alloc(0),BODY]},{body:Buffer.concat([BODY,Buffer.from(' ')]),fragments:[BODY]},
    {header:['Content-Type','application/json'],fragments:Array.from({length:LIMIT.chunks+1},()=>Buffer.from(' '))},
    {header:['Content-Type','application/json'],fragments:[Buffer.alloc(LIMIT.bytes+1)]}]){
    const f=fixture(transport(spec));await assert.rejects(f.run(),fail);await tick();
  }
  const f=fixture(transport({fragments:[BODY.subarray(0,9),BODY.subarray(9)]}));assert.equal((await f.run()).httpStatus,200);await tick();
});
test('one active process request, held until observed close; reentry cannot overlap; stale midresponse refuses',async()=>{
  const a=fixture(transport({holdClose:true})),b=fixture();
  assert.equal((await a.run()).httpStatus,200);
  await assert.rejects(b.run(),fail);assert.equal(b.t.requests(),0);
  a.t.releaseClose();await tick();
  let changed;const c=fixture(transport({beforeData:()=>changed()}));changed=c.change;
  await assert.rejects(c.run(),fail);await tick();
  const d=fixture();assert.equal((await d.run()).httpStatus,200);await tick();
});
test('cancellation closes late response and rejects stale scope; deadline stops silent request without retry',async()=>{
  const f=fixture(transport({late:true})),pending=f.run();f.abort.abort();await assert.rejects(pending,fail);
  f.t.release();await tick();assert.equal(f.t.requests(),1);assert.equal(f.t.destroys(),2);
  const g=fixture(transport({late:true})),start=process.hrtime.bigint();await assert.rejects(g.run(),fail);
  const ms=Number(process.hrtime.bigint()-start)/1e6;assert(ms>=2900&&ms<4500,'deadline '+ms);assert.equal(g.t.requests(),1);await tick();
});
test('absolute approval expiry is enforced after scope callback and after response data, not extended by dispatch',async()=>{
  const entry=require.resolve('../src/core/home-assistant-reachability'),cached=require.cache[entry],real=process.hrtime.bigint;
  let clock=0n,fresh;
  // Capture a synthetic monotonic source in a separate module instance.
  // The production export does not accept a configurable clock or endpoint.
  try{process.hrtime.bigint=()=>clock;delete require.cache[entry];fresh=require(entry).prepareHomeAssistantReachability;}
  finally{process.hrtime.bigint=real;require.cache[entry]=cached;}
  const s=scope();let advanced=false,checks=0;
  const t=transport();
  const p=fresh({scope:s},{currentScope:()=>{
    if(++checks===2){clock+=20_000_000n;advanced=true;}return s;
  },requestImpl:t.requestImpl});
  clock=59_990_000_000n;
  await assert.rejects(p.run(approval(p),{signal:new AbortController().signal}),fail);
  assert(advanced);assert.equal(t.requests(),0);
  // A request dispatched within review lifetime must not project a result
  // after that absolute deadline either, even though three seconds remain.
  clock=100_000_000_000n;
  const late=transport({beforeData:()=>{clock+=1_000_000n;}});
  const q=fresh({scope:s},{currentScope:()=>s,requestImpl:late.requestImpl});
  clock=159_999_000_000n;
  await assert.rejects(q.run(approval(q),{signal:new AbortController().signal}),fail);
  assert.equal(late.requests(),1);assert.equal(late.destroys(),2);await tick();
});
test('actual disposable IPv4 HTTP loopback fixture only: GET signature, 401, no redirect follow or credentials',{skip:process.env.LIMINAL_TEST_HOME_ASSISTANT_TCP!=='1'},async()=>{
  let next='success',seen=[];
  const server=http.createServer((req,res)=>{
    seen.push({method:req.method,url:req.url,headers:req.headers});
    if(next==='success'){res.writeHead(200,{'Content-Type':'application/json'});res.write('{"message":');res.end('"API running."}');}
    else if(next==='auth'){res.writeHead(401,{'Content-Type':'text/plain'});res.end('private unknown server message');}
    else {res.writeHead(302,{Location:'/api/states'});res.end();}
  });
  try{
    await new Promise((r,j)=>{server.once('error',j);server.listen({host:'127.0.0.1',port:0},r);});
    function actual(){
      const s=scope();
      const p=prepareHomeAssistantReachability({scope:s},{currentScope:()=>s,requestImpl:(o,cb)=>{
        assert.equal(o.hostname,HOST);assert.equal(o.port,PORT);assert.equal(o.path,PATH);assert.equal(o.agent,false);
        return http.request({...o,port:server.address().port},cb);
      }});
      return p.run(approval(p),{signal:new AbortController().signal});
    }
    assert.deepEqual(await actual(),expected('documented-api-signature',200));
    // Wait for the actual fixture's close events, not an arbitrary unbounded wait.
    await new Promise(r=>setTimeout(r,50));
    next='auth';assert.deepEqual(await actual(),expected('http-authentication-required',401));
    await new Promise(r=>setTimeout(r,50));
    next='redirect';await assert.rejects(actual(),fail);await new Promise(r=>setTimeout(r,50));
    assert.equal(seen.length,3);
    for(const item of seen){assert.equal(item.url,PATH);assert.equal(item.method,'GET');assert.equal(item.headers.host,'127.0.0.1:8123');
      assert.equal(item.headers.authorization,undefined);assert.equal(item.headers.cookie,undefined);assert.equal(item.headers.connection,'close');}
  }finally{await new Promise(r=>server.close(r));}
});
