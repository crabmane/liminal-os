'use strict';
// Optional local TCP smoke: no external OAuth requests, only an injected
// synthetic token response and an OS-assigned IPv4 loopback server.
const test=require('node:test'),assert=require('node:assert/strict'),http=require('node:http'),net=require('node:net'),{EventEmitter}=require('node:events');
const {createYouTubeLoopbackCoordinator}=require('../src/core/youtube-loopback-coordinator');
const {SCOPE}=require('../src/core/youtube-desktop-oauth');
const ID='123456789012-fixture.apps.googleusercontent.com',CODE='fixture-code-native-123456',ACCESS='ya29.fixture-native-fake-bearer-9876';
function setup(t){
  let accepted=[],requests=0;
  const request=(opts,cb)=>{
    requests++;assert.equal(opts.hostname,'oauth2.googleapis.com');
    const req=new EventEmitter();req.destroy=()=>{};
    req.end=()=>queueMicrotask(()=>{
      const res=new EventEmitter();res.statusCode=200;res.headers={'content-type':'application/json'};res.destroy=()=>{};
      cb(res);res.emit('data',Buffer.from(JSON.stringify({access_token:ACCESS,expires_in:3600,scope:SCOPE,token_type:'Bearer'})));res.emit('end');
    });return req;
  };
  const c=createYouTubeLoopbackCoordinator({enabled:true,clientId:ID},{request,onToken:x=>accepted.push(x)});
  t.after(()=>c.stop());
  return {c,accepted,requests:()=>requests};
}
async function redirect(c){
  const view=await c.start({approved:true});
  assert.equal(view.status,'awaiting-authorization','Native IPv4 loopback bind required for this optional smoke.');
  const auth=new URL(view.authorizationUrl),local=new URL(auth.searchParams.get('redirect_uri'));
  assert.equal(local.hostname,'127.0.0.1');
  local.search=new URLSearchParams({code:CODE,state:auth.searchParams.get('state')}).toString();return local;
}
test('real local IPv4 listener receives callback and closes; token exchange is synthetic',async t=>{
  const f=setup(t),local=await redirect(f.c);
  const result=await new Promise((resolve,reject)=>http.get(local,{agent:false,timeout:3000},r=>{
    let body='';r.setEncoding('utf8');r.on('data',x=>body+=x);r.on('end',()=>resolve({status:r.statusCode,body}));
  }).on('error',reject));
  assert.deepEqual(result,{status:200,body:'Authorization received. Return to LIMINAL OS.'});
  assert.equal(f.accepted[0].accessToken,ACCESS);assert.equal(f.requests(),1);assert.equal(f.c.status().listenerOpen,false);
});
test('real local parser refuses duplicate Host and Expect without token exchange or 100 Continue',async t=>{
  for(const extra of ['Host: 127.0.0.1:','Expect: 100-continue']){
    const f=setup(t),local=await redirect(f.c);
    const raw=await new Promise((resolve,reject)=>{
      const socket=net.connect({host:'127.0.0.1',port:Number(local.port)});let body='';
      socket.setTimeout(3000,()=>{socket.destroy();reject(Error('Local callback timed out'));});
      socket.on('error',reject);socket.on('data',x=>body+=x.toString());socket.on('close',()=>resolve(body));
      socket.on('connect',()=>socket.end('GET '+local.pathname+local.search+' HTTP/1.1\r\nHost: '+local.host+'\r\n'+extra+(extra.endsWith(':')?local.port:'')+'\r\nConnection: close\r\n\r\n'));
    });
    assert.doesNotMatch(raw,/HTTP\/1\.1 (200|100)/);assert.equal(f.requests(),0);assert.deepEqual(f.accepted,[]);assert.equal(f.c.status().listenerOpen,false);
  }
});

async function awaitClosure(c){
  for(let i=0;i<200;i++){const s=c.status();if(s.closeConfirmed&&!s.cleanupPending){assert.equal(s.bindingPending,false);assert.equal(s.listenerOpen,false);assert.equal(s.trackedSockets,0);assert.equal(s.cleanupFailed,false);return;}await new Promise(resolve=>setTimeout(resolve,5));}
  assert.fail('Native listener close callback did not settle');
}
test('real local TCP stop before listening retains bind and close evidence until native completion',async t=>{
  const f=setup(t),starting=f.c.start({approved:true}),stopped=f.c.stop();
  assert.equal(stopped.state,'stopped');assert.equal(stopped.bindingPending,true);assert.equal(stopped.closeConfirmed,false);
  assert.equal(stopped.cleanupPending,true);assert.deepEqual(await starting,{status:'stopped'});
  await awaitClosure(f.c);assert.equal(f.requests(),0);
});
