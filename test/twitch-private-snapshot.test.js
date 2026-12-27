'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),http=require('node:http');
const {createPrivateTwitchSnapshot,VERSION,TTL}=require('../src/core/twitch-private-snapshot');
const tick=()=>new Promise(r=>setTimeout(r,10));
function fixture(){
 let current={organizationId:'org',worldId:'world',owner:{},instance:{},platform:'twitch',channelId:'123',sessionId:'session:1'},wall=100000,mono=100000,hook=null;
 const c=createPrivateTwitchSnapshot({scope:()=>{hook?.();return current;},now:()=>wall,elapsed:()=>mono});
 const rows=[{text:'<script>not executable</script>',receivedAtMs:wall-100,receivedElapsedMs:mono-100}];
 return {c,rows,input:()=>({approved:true,scope:current,rows}),move:()=>{current={...current,sessionId:'session:2'};},advance:n=>{mono+=n;},wall:n=>{wall+=n;},hook:h=>{hook=h;}};
}
function get(url,opts={}){
 return new Promise((resolve,reject)=>{
 const req=http.request(url,{agent:false,headers:{connection:'close',...opts.headers},method:opts.method??'GET'},res=>{const chunks=[];res.on('data',x=>chunks.push(x));res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks).toString()}));});
 req.on('error',reject);req.end();
 });
}
async function closed(c){for(let i=0;i<100;i++){const s=c.observe();if(s.closeConfirmed&&!s.cleanupPending&&!s.listenerOpen&&!s.trackedSockets){assert.equal(s.cleanupFailed,false);return;}await tick();}assert.fail(JSON.stringify(c.observe()));}
test('strict approval and bounded shape refused before listen; no callback-owned mutation becomes another session',async()=>{
 for(const input of [null,{approved:false}, {approved:true,scope:null,rows:[]}]){const f=fixture();await assert.rejects(f.c.start(input));assert.equal(f.c.observe().listenerOpen,false);}
 for(const mutate of [r=>r.push({...r[0],userId:'private'}),r=>r[0].text='x'.repeat(501),r=>r[0].text='bad\u202e',r=>r[0].receivedElapsedMs=-1,r=>r.push(...Array(50).fill(r[0])),r=>r[0].receivedAtMs=0]){
  const f=fixture();mutate(f.rows);await assert.rejects(f.c.start(f.input()));assert.equal(f.c.observe().listenerOpen,false);
 }
 const f=fixture(),request=f.input();f.hook(()=>{f.move();request.scope=f.input().scope;});await assert.rejects(f.c.start(request));assert.equal(f.c.observe().listenerOpen,false);
});
test('one exact actual loopback GET only, strict host/header/method/token and sanitized literal output',async t=>{
 if(process.env.LIMINAL_TEST_LOOPBACK!=='1')return t.skip('local loopback fixture opt-in');
 const f=fixture();t.after(()=>f.c.stop());const {url}=await f.c.start(f.input());
 const u=new URL(url);assert.equal(u.hostname,'127.0.0.1');assert.match(u.pathname,/^\/private-twitch\/[\w-]{43}$/);
 const wrong=await get(url+'x');assert.equal(wrong.status,404);assert.equal(wrong.body,'');
 assert.equal((await get(url,{headers:{host:'evil.invalid'}})).status,404);
 assert.equal((await get(url,{headers:{origin:'https://evil.invalid'}})).status,404);
 assert.equal((await get(url,{method:'POST'})).status,404);
 assert.equal((await get(url,{headers:{cookie:'secret'}})).status,404);
 assert.equal((await get(url+'?query')).status,404);
 const r=await get(url);assert.equal(r.status,200);assert.equal(r.headers['cache-control'],'no-store, private, max-age=0');assert.equal(r.headers['access-control-allow-origin'],undefined);
 assert.deepEqual(JSON.parse(r.body),{version:VERSION,platform:'twitch',messages:[{text:f.rows[0].text,receivedAtMs:f.rows[0].receivedAtMs}]});
 assert.doesNotMatch(r.body,/receivedElapsedMs|session:1|channelId|private-twitch\//);assert.equal(f.c.observe().state,'consumed');
 await closed(f.c);await assert.rejects(get(url));await assert.rejects(f.c.start(f.input()));
});
test('scope/transport generation revocation, frozen wall monotonic expiry, explicit stop, and in-flight bind cancel',async t=>{
 if(process.env.LIMINAL_TEST_LOOPBACK!=='1')return t.skip('local loopback fixture opt-in');
 for(const revoke of [f=>f.move(),f=>f.advance(TTL),f=>f.wall(-1),f=>f.c.stop()]){
  const f=fixture();const {url}=await f.c.start(f.input());revoke(f);await assert.rejects(get(url));await closed(f.c);
 }
 const f=fixture(),pending=f.c.start(f.input());f.c.stop();await assert.rejects(pending);await closed(f.c);
 const g=fixture();g.rows[0].receivedElapsedMs=100000-TTL+50;g.rows[0].receivedAtMs=100000-TTL+50;
 const {url}=await g.c.start(g.input());await new Promise(r=>setTimeout(r,80));await closed(g.c);await assert.rejects(get(url));
});
test('racing native clients receive at most one body; late reentrant revocation cannot disclose',async t=>{
 if(process.env.LIMINAL_TEST_LOOPBACK!=='1')return t.skip('local loopback fixture opt-in');
 const f=fixture();const {url}=await f.c.start(f.input());
 const result=await Promise.allSettled([get(url),get(url)]);
 assert.equal(result.filter(r=>r.status==='fulfilled'&&r.value.status===200).length,1);await closed(f.c);
 const g=fixture(),active=await g.c.start(g.input());let reads=0;
 g.hook(()=>{if(++reads===2)g.c.stop();});
 await assert.rejects(get(active.url));await closed(g.c);
});
test('proxy and accessor data are refused before traps/getters; ready or callback stop cannot revive a listener',async()=>{
 for(const part of ['input','scope','rows','row']){
  const f=fixture();let trapped=0;
  const wrap=target=>new Proxy(target,{ownKeys(t){trapped++;f.c.stop();return Reflect.ownKeys(t);},get(t,k,r){trapped++;f.c.stop();return Reflect.get(t,k,r);}});
  let input=f.input();
  if(part==='input')input=wrap(input);else if(part==='scope')input.scope=wrap(input.scope);else if(part==='rows')input.rows=wrap(input.rows);else input.rows[0]=wrap(input.rows[0]);
  await assert.rejects(f.c.start(input));assert.equal(trapped,0);assert.equal(f.c.observe().listenerOpen,false);
  f.c.stop();await assert.rejects(f.c.start(f.input()));await closed(f.c);
 }
 for(const part of ['input','scope','rows','row']){
  const f=fixture(),input=f.input();let accessed=0;
  const target=part==='input'?input:part==='scope'?input.scope:part==='rows'?input.rows:input.rows[0];
  const key=part==='input'?'approved':part==='scope'?'platform':part==='rows'?'0':'text';
  Object.defineProperty(target,key,{get(){accessed++;f.c.stop();return true;},enumerable:true,configurable:true});
  await assert.rejects(f.c.start(input));assert.equal(accessed,0);assert.equal(f.c.observe().listenerOpen,false);
 }
 const f=fixture();f.hook(()=>f.c.stop());await assert.rejects(f.c.start(f.input()));assert.equal(f.c.observe().state,'stopped');await closed(f.c);
 const g=fixture();let called=0;const current=g.input().scope;g.hook(()=>{called++;});
 // A trusted scope callback can yield a hostile proxy: refusal must not call its traps.
 const h=createPrivateTwitchSnapshot({scope:()=>new Proxy(current,{ownKeys(){called++;return Reflect.ownKeys(current);}}),now:()=>100000,elapsed:()=>100000});
 await assert.rejects(h.start(g.input()));assert.equal(called,0);await closed(h);
});
