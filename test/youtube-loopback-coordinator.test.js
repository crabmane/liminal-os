'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events'),{createHash}=require('node:crypto');
const {createYouTubeLoopbackCoordinator}=require('../src/core/youtube-loopback-coordinator');
const {AUTH,TOKEN,SCOPE}=require('../src/core/youtube-desktop-oauth');
const ID='123456789012-fixture.apps.googleusercontent.com',SECRET='fixture-secret-F5dW3rP9a',CODE='4/fixture-code-K7mT3pQ9',ACCESS='ya29.fixture-bearer-5KpN8dG3',REFRESH='fixture-refresh-Q2mL7hA9';
const PORT=49152,BASE=1800000000000;
const tick=()=>new Promise(r=>setImmediate(r));
function fixture({enabled=true,holdBind=false,holdExchange=false,bound={address:'127.0.0.1',family:'IPv4',port:PORT}}={}){
  let server,handler,requestOpts,listenOpts,closeCalls=0,timerId=0,called=[],accepted=[],heldResponse=null;
  const timers=new Map();
  const schedule=(fn,ms)=>{const id=++timerId;timers.set(id,{fn,ms});return id;};
  const clear=id=>timers.delete(id);
  function bind(){server.listening=true;server.emit('listening');}
  const createServer=(opts,cb)=>{
    requestOpts=opts;handler=cb;server=new EventEmitter();server.listening=false;
    server.address=()=>bound;server.listen=opts=>{listenOpts=opts;if(!holdBind)queueMicrotask(bind);};
    server.close=cb=>{closeCalls++;if(server.listening){server.listening=false;cb?.();}else cb?.(Object.assign(Error('not running'),{code:'ERR_SERVER_NOT_RUNNING'}));};
    return server;
  };
  const request=(opts,onResponse)=>{
    const req=new EventEmitter();req.destroyed=false;req.destroy=()=>{req.destroyed=true;queueMicrotask(()=>req.emit('error',Error(ACCESS)));};
    req.end=payload=>{
      called.push({opts,payload,req});
      const deliver=()=>{
        const res=new EventEmitter();res.statusCode=200;res.headers={'content-type':'application/json'};res.destroy=()=>{};
        onResponse(res);res.emit('data',Buffer.from(JSON.stringify({access_token:ACCESS,expires_in:3600,scope:SCOPE,token_type:'Bearer',refresh_token:REFRESH})));res.emit('end');
      };
      if(holdExchange)heldResponse=deliver;else queueMicrotask(deliver);
    };return req;
  };
  const config=enabled?{enabled:true,clientId:ID,clientSecret:SECRET}:{enabled:false};
  const coordinator=createYouTubeLoopbackCoordinator(config,{createServer,request,wallNow:()=>BASE,elapsedNow:()=>1000,setTimer:schedule,clearTimer:clear,onToken:x=>accepted.push(x)});
  let url;
  async function start(){const r=await coordinator.start({approved:true});url=new URL(r.authorizationUrl);return url;}
  function callback({method='GET',remoteAddress='127.0.0.1',localAddress='127.0.0.1',localPort=PORT,rawHeaders=['Host','127.0.0.1:'+PORT],target,body,complete=true,extraParams='',requestEvent=null}={}){
    const socket=new EventEmitter();Object.assign(socket,{remoteAddress,localAddress,localPort,destroyed:false,destroy(){if(!this.destroyed){this.destroyed=true;this.emit('close');}}});
    server.emit('connection',socket);
    const req=new EventEmitter();Object.assign(req,{socket,method,rawHeaders,complete,url:target??('/?'+new URLSearchParams({code:CODE,state:url?.searchParams.get('state')??'state'})+extraParams)});
    const res=new EventEmitter();res.writeHead=(status,headers)=>{res.status=status;res.headers=headers;};res.end=(body,cb)=>{res.body=body;cb?.();};
    if(requestEvent)server.emit(requestEvent,req,res);else handler(req,res);if(body)req.emit('data',Buffer.from(body));req.emit('end');
    return {socket,req,res};
  }
  return {coordinator,start,callback,bind,called,accepted,timers,listen:()=>listenOpts,server:()=>server,options:()=>requestOpts,closed:()=>closeCalls,release:()=>heldResponse?.()};
}
test('disabled or unapproved requests never bind; precise OS IPv4 port and PKCE official URL',async()=>{
  const off=fixture({enabled:false});assert.equal((await off.coordinator.start({approved:true})).status,'disabled');assert.equal(off.server(),undefined);
  const unapproved=fixture();assert.equal((await unapproved.coordinator.start({approved:false})).status,'stopped');assert.equal(unapproved.server(),undefined);
  for(const bound of [{address:'0.0.0.0',family:'IPv4',port:PORT},{address:'::1',family:'IPv6',port:PORT},{address:'127.0.0.1',family:'IPv4',port:0}]){
    const f=fixture({bound});assert.deepEqual(await f.coordinator.start({approved:true}),{status:'failed'});assert.equal(f.coordinator.status().listenerOpen,false);assert.equal(f.called.length,0);
  }
  const f=fixture(),url=await f.start();
  assert.deepEqual(f.listen(),{host:'127.0.0.1',port:0,exclusive:true});assert.equal(f.options().maxHeaderSize,8192);assert.equal(f.server().maxRequestsPerSocket,1);assert.equal(f.server().maxHeadersCount,0);assert.equal(f.server().maxConnections,8);
  assert.equal(url.origin+url.pathname,AUTH);assert.equal(url.searchParams.get('redirect_uri'),'http://127.0.0.1:'+PORT);
  assert.match(url.searchParams.get('code_challenge'),/^[A-Za-z0-9_-]{43}$/);assert.equal(url.href.includes(SECRET),false);
  assert.equal(f.called.length,0);assert.deepEqual(await f.coordinator.start({approved:true}),{status:'awaiting-authorization'});
  f.coordinator.stop();assert.equal(f.coordinator.status().listenerOpen,false);
});
test('exact bodyless callback uses real helper PKCE, closes listener before token exchange, static response and no replay',async()=>{
  const f=fixture(),url=await f.start(),c=f.callback();assert.equal(f.coordinator.status().listenerOpen,false);await tick();
  assert.equal(c.res.status,200);assert.equal(c.socket.destroyed,true);assert.equal(c.res.headers['Cache-Control'],'no-store');assert.equal(c.res.headers['Referrer-Policy'],'no-referrer');assert.equal(c.res.headers.Location,undefined);
  assert.doesNotMatch(JSON.stringify({body:c.res.body,status:f.coordinator.status()}),/fixture-(secret|code|bearer|refresh)|authorizationUrl/);
  assert.equal(f.coordinator.status().state,'authorized');assert.equal(f.coordinator.status().trackedSockets,0);
  assert.equal(f.called.length,1);const {opts,payload}=f.called[0],form=new URLSearchParams(payload.toString());
  assert.equal(opts.protocol+'//'+opts.hostname+opts.path,TOKEN);assert.equal(form.get('client_secret'),SECRET);assert.equal(form.get('code'),CODE);
  assert.equal(createHash('sha256').update(form.get('code_verifier'),'ascii').digest('base64url'),url.searchParams.get('code_challenge'));
  assert.deepEqual(f.accepted,[{accessToken:ACCESS,scopes:[SCOPE],expiresAtMs:BASE+3600000}]);
  const replay=f.callback();await tick();assert.equal(replay.socket.destroyed,true);assert.equal(f.called.length,1);assert.equal(f.accepted.length,1);
});
test('foreign metadata, duplicate or malformed headers/path, body, wrong state and denial never exchange',async()=>{
  const host=['Host','127.0.0.1:'+PORT];
  for(const bad of [{method:'POST'},{remoteAddress:'192.0.2.1'},{localAddress:'0.0.0.0'},{localPort:PORT+1},
    {rawHeaders:[...host,'hOsT','127.0.0.1:'+PORT]},{rawHeaders:['Host','localhost:'+PORT]},
    {rawHeaders:[...host,'Transfer-Encoding','chunked']},{rawHeaders:[...host,'Content-Length','1']},{rawHeaders:[...host,'Expect','100-continue'],requestEvent:'checkContinue'},
    {rawHeaders:[...host,'Expect','custom'],requestEvent:'checkExpectation'},
    {rawHeaders:[...host,...Array.from({length:64},(_,i)=>['x-fixture-'+i,'v']).flat(),'host','127.0.0.1:'+PORT]},
    {rawHeaders:[...host,'X-Forwarded-For','127.0.0.1']},{rawHeaders:[...host,'Connection','upgrade']},
    {rawHeaders:[...host,'x-large','a'.repeat(8193)]},{rawHeaders:[...host,'x-bad','\n']},
    {target:'/favicon.ico'},{target:'http://127.0.0.1:'+PORT+'/?state=x'},{target:'/?'+ 'x'.repeat(8193)},
    {body:'x'},{complete:false},{extraParams:'&state=duplicate'}]){
    const f=fixture();await f.start();const c=f.callback(bad);await tick();
    assert.equal(f.called.length,0);assert.equal(f.accepted.length,0);assert.equal(f.coordinator.status().listenerOpen,false);
    assert.equal(c.socket.destroyed,true);assert.notEqual(c.res.status,200);
    if(c.res.body)assert.equal(c.res.body,'Authorization could not be completed. Return to LIMINAL OS.');
  }
  const f=fixture(),u=await f.start();const c=f.callback({target:'/?'+new URLSearchParams({state:u.searchParams.get('state'),error:'access_denied',error_description:'private denial fixture'})});await tick();
  assert.equal(f.coordinator.status().state,'denied');assert.equal(c.res.status,400);assert.equal(f.called.length,0);assert.doesNotMatch(c.res.body,/private denial/);
});
test('stop during binding and exchange, late callback, and expiry clean up without delivering bearer',async()=>{
  const f=fixture({holdBind:true});const pending=f.coordinator.start({approved:true});f.coordinator.stop();
  assert.deepEqual(await pending,{status:'stopped'});f.bind();assert.equal(f.coordinator.status().listenerOpen,false);assert.equal(f.called.length,0);
  const g=fixture({holdExchange:true});await g.start();const c=g.callback();assert.equal(g.called.length,1);
  g.coordinator.stop();g.release();await tick();assert.equal(g.accepted.length,0);assert.equal(c.socket.destroyed,true);assert.equal(g.coordinator.status().state,'stopped');
  const expired=fixture();await expired.start();
  for(const [k,v] of [...expired.timers])if(v.ms===300000&&expired.timers.has(k))v.fn();
  assert.equal(expired.coordinator.status().state,'expired');assert.equal(expired.coordinator.status().listenerOpen,false);assert.equal(expired.called.length,0);
});
