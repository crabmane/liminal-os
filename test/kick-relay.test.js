'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {generateKeyPairSync,sign,constants}=require('node:crypto');
const {Readable,PassThrough}=require('node:stream');
const {createKickRelay,LIMITS}=require('../src/core/kick-relay');
const {LIMITS:VERIFY}=require('../src/core/kick-webhook');
const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
const other=generateKeyPairSync('rsa',{modulusLength:2048});
const AT=Date.parse('2026-12-25T09:00:00.000Z');
const eventId=n=>'01J'+String(n).padStart(23,'0');
const alpha={routeId:'alpha',ownerId:'local-alpha',broadcasterId:42,channelSlug:'alpha-channel',subscriptionId:eventId(900),sessionId:'alpha-session'};
const alias={...alpha,routeId:'alpha-alias',subscriptionId:eventId(901)};
const beta={routeId:'beta',ownerId:'local-beta',broadcasterId:43,channelSlug:'beta-channel',subscriptionId:eventId(902),sessionId:'beta-session'};
const config={enabled:true,routes:[alpha,alias,beta],publicKey};
function delivery(route=alpha,n=1,{body={},sentAt=AT,createdAt=AT,subscription=route.subscriptionId,key=privateKey,raw,chunked=false}={}){
  const timestamp=new Date(sentAt).toISOString(),message=eventId(n);
  const bytes=raw??Buffer.from(JSON.stringify({message_id:'chat-'+n,broadcaster:{user_id:route.broadcasterId,channel_slug:route.channelSlug,username:'discard-name'},sender:{user_id:7,is_anonymous:false,username:'discard-sender'},content:'ordinary viewer chat',created_at:new Date(createdAt).toISOString(),...body}));
  const signature=sign('sha256',Buffer.concat([Buffer.from(message+'.'+timestamp+'.'),bytes]),{key,padding:constants.RSA_PKCS1_PADDING}).toString('base64');
  const headers=['Kick-Event-Message-Id',message,'Kick-Event-Subscription-Id',subscription,'Kick-Event-Signature',signature,'Kick-Event-Message-Timestamp',timestamp,'Kick-Event-Type','chat.message.sent','Kick-Event-Version','1','Content-Type','application/json; charset=utf-8',...(chunked?['Transfer-Encoding','chunked']:['Content-Length',String(bytes.length)])];
  return {headers,bytes};
}
const relay=(opts={})=>createKickRelay(config,{now:()=>AT,...opts});
const stream=d=>Readable.from([d.bytes.subarray(0,11),d.bytes.subarray(11)]);
const send=(r,route,d)=>r.receive(route.routeId,'POST',d.headers,stream(d));
function unread(){
  let reads=0;const body=new Readable({read(){reads++;this.push(Buffer.from('x'));this.push(null);}});
  return {body,reads:()=>reads};
}
test('inert by default, explicit routing, no owner ambiguity or unsigned-header mapping',async()=>{
  const d=delivery(),u=unread(),disabled=createKickRelay();
  assert.deepEqual(await disabled.receive('alpha','POST',d.headers,u.body),{status:'ignored',reason:'disabled'});
  assert.equal(u.reads(),0);assert.deepEqual(disabled.drain('local-alpha'),[]);
  disabled.stop();const disabledAfter=unread();assert.equal((await disabled.receive('alpha','POST',d.headers,disabledAfter.body)).reason,'stopped');assert.equal(disabledAfter.reads(),0);
  for(const routes of [[alpha,{...alias,ownerId:'other'}],[alpha,{...alias,sessionId:'other'}],[alpha,{...alias,channelSlug:'other'}],[alpha,{...beta,channelSlug:alpha.channelSlug}],[alpha,alpha],[alpha,{...alias,subscriptionId:alpha.subscriptionId}],[{...alpha,routeId:'../../public'}],[{...alpha,ownerId:'bad id'}]]){
    assert.throws(()=>createKickRelay({...config,routes}));
  }
  assert.throws(()=>createKickRelay({...config,publicKey:privateKey}));
  assert.throws(()=>createKickRelay({enabled:true,routes:[]}));
  assert.throws(()=>createKickRelay({enabled:false,routes:[alpha]}));
  let invoked=0;const accessor={get enabled(){invoked++;return true;}};assert.throws(()=>createKickRelay(accessor));assert.equal(invoked,0);
  const routeAccessor=[alpha];Object.defineProperty(routeAccessor,'0',{get(){invoked++;return alpha;}});assert.throws(()=>createKickRelay({...config,routes:routeAccessor}));assert.equal(invoked,0);
  assert.throws(()=>createKickRelay({...config,routes:new Array(1)}));
});
test('pre-body refusal for wrong route, method, metadata, framing or signature shape without reading stream',async()=>{
  const r=relay(),d=delivery();
  const cases=[
    ['wrong','POST',d.headers,'unknown-route'],
    ['alpha','GET',d.headers,'unsupported-method'],
    ['alpha','POST',d.headers.concat(['content-length','1']),'invalid-framing'],
    ['alpha','POST',d.headers.concat(['transfer-encoding','chunked']),'invalid-framing'],
    ['alpha','POST',d.headers.slice(0,-2).concat(['Content-Length',String(LIMITS.bodyBytes+1)]),'invalid-framing'],
    ['alpha','POST',d.headers.slice(0,-2).concat(['Content-Length','0001']),'invalid-framing'],
    ['alpha','POST',d.headers.slice(0,-2),'invalid-framing'],
    ['alpha','POST',d.headers.concat(['Content-Encoding','gzip']),'invalid-framing'],
    ['alpha','POST',d.headers.concat(['bad header','x']),'invalid-framing'],
    ['alpha','POST',d.headers.concat(['X-a','x'.repeat(8192),'X-b','y'.repeat(8192)]),'invalid-framing'],
    ['alpha','POST',d.headers.concat(['kick-event-type','chat.message.sent']),'invalid-headers'],
    ['alpha','POST',delivery(beta).headers,'foreign-scope'],
    ['alpha','POST',delivery(alpha,2,{sentAt:AT-VERIFY.freshnessMs}).headers,'stale-or-future'],
    ['alpha','POST',d.headers.map((s,i)=>i===5?'not-a-signature':s),'invalid-signature']
  ];
  for(const [route,method,headers,reason] of cases){
    const u=unread();assert.deepEqual(await r.receive(route,method,headers,u.body),{status:'ignored',reason});assert.equal(u.reads(),0);assert.equal(u.body.destroyed,true);
  }
  const brokenDestroy=new Readable({read(){assert.fail('Refused stream read');},destroy(_err,callback){callback(Error('inert destroy error'));}});
  assert.equal((await r.receive('wrong','POST',d.headers,brokenDestroy)).reason,'unknown-route');
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(r.status().queued,0);
  r.stop();
});
test('real signed scope, alias replay shared across subscriptions, and owner-only safe drain',async()=>{
  const r=relay();
  const d=delivery(alpha,1,{body:{content:'ordinary chat !lights sk-abcdefghijklmnopqrstuvwxyz0123456789'}});
  assert.deepEqual(await send(r,alpha,d),{status:'verified'});
  // Subscription header is not signed. It must not allow replay via another
  // configured receiver for the same signed owner/channel/session.
  const changed={...d,headers:d.headers.map((v,i)=>i===3?alias.subscriptionId:v)};
  assert.equal((await send(r,alias,changed)).reason,'duplicate');
  assert.equal((await send(r,alias,delivery(alias,2,{body:{message_id:'chat-1'}}))).reason,'duplicate');
  const wrong=delivery(beta,3,{subscription:alpha.subscriptionId});
  assert.equal((await send(r,alpha,wrong)).reason,'foreign-scope');
  assert.equal((await send(r,alpha,delivery(alpha,4,{body:{broadcaster:{user_id:42,channel_slug:'fake'}}}))).reason,'foreign-scope');
  assert.equal((await send(r,alpha,delivery(alpha,5,{key:other.privateKey}))).reason,'invalid-signature');
  assert.equal((await send(r,beta,delivery(beta,6,{body:{message_id:'chat-1',content:'Beta own chat'}}))).status,'verified');
  assert.deepEqual(r.drain('unknown-owner'),[]);
  assert.deepEqual(r.drain('local-beta'),[{platform:'kick',receivedAtMs:AT,text:'Beta own chat'}]);
  const feed=r.drain('local-alpha');
  assert.deepEqual(feed,[{platform:'kick',receivedAtMs:AT,text:'ordinary chat !lights [redacted secret]'}]);
  assert.doesNotMatch(JSON.stringify(feed),/subscription|sender|channel|messageId|authorId|sessionId|discard|abcdefghijklmnopqrstuvwxyz/);
  assert.deepEqual(r.drain('local-alpha'),[]);
  assert.equal(r.status().queued,0);r.stop();
});
test('bounded streaming, exact body lengths and copied header snapshot',async()=>{
  const r=relay(),d=delivery(alpha,20,{chunked:true});
  const pending=new PassThrough();
  const result=r.receive('alpha','POST',d.headers,pending);
  // Original caller-owned header array cannot change verification once intake starts.
  d.headers[3]=beta.subscriptionId;
  pending.write(d.bytes.subarray(0,13));pending.end(d.bytes.subarray(13));
  assert.deepEqual(await result,{status:'verified'});
  const short=delivery(alpha,21);assert.equal((await r.receive('alpha','POST',short.headers,Readable.from([short.bytes.subarray(0,-1)]))).reason,'invalid-body');
  const longer=delivery(alpha,22);assert.equal((await r.receive('alpha','POST',longer.headers,Readable.from([longer.bytes,Buffer.from('x')]))).reason,'body-limit');
  const huge=delivery(alpha,23,{chunked:true});assert.equal((await r.receive('alpha','POST',huge.headers,Readable.from([Buffer.alloc(LIMITS.bodyBytes+1)]))).reason,'body-limit');
  const chunks=delivery(alpha,24,{chunked:true});assert.equal((await r.receive('alpha','POST',chunks.headers,Readable.from(Array.from({length:LIMITS.bodyChunks+1},()=>Buffer.from('a'))))).reason,'body-limit');
  const encoded=Readable.from(['bad string']);assert.equal((await r.receive('alpha','POST',delivery(alpha,25,{chunked:true}).headers,encoded)).reason,'body-limit');
  const bad=delivery(alpha,26);const changed=Buffer.from(bad.bytes);changed[0]^=1;assert.equal((await r.receive('alpha','POST',bad.headers,Readable.from([changed]))).reason,'invalid-signature');
  const late=delivery(alpha,27),lateDestroy=new Readable({read(){this.push(late.bytes);this.push(null);},destroy(_err,callback){callback(Error('inert late destroy error'));}});
  assert.equal((await r.receive('alpha','POST',late.headers,lateDestroy)).status,'verified');
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(r.status().queued,2);r.stop();
});
test('slow streams time out, errors drain, stale on completion and shared clock rollback fail closed',async()=>{
  let at=AT;const r=relay({now:()=>at,timeoutMs:100});
  const slow=new PassThrough();assert.equal((await r.receive('alpha','POST',delivery(alpha,30).headers,slow)).reason,'body-timeout');assert.equal(slow.destroyed,true);
  const error=new PassThrough(),errorResult=r.receive('alpha','POST',delivery(alpha,31).headers,error);error.destroy(Error('inert fixture error'));
  assert.equal((await errorResult).reason,'stream-error');
  const close=new PassThrough(),closed=r.receive('alpha','POST',delivery(alpha,32).headers,close);close.destroy();assert.equal((await closed).reason,'stream-closed');
  const delayed=delivery(alpha,33),body=new PassThrough(),accepted=r.receive('alpha','POST',delayed.headers,body);
  at=AT+VERIFY.freshnessMs;body.end(delayed.bytes);
  assert.equal((await accepted).reason,'stale-or-future');
  at=AT;assert.equal((await send(r,beta,delivery(beta,34))).reason,'clock-unavailable');
  assert.equal(r.status().inFlight,0);assert.equal(r.status().queued,0);r.stop();
});
test('global intake and owner queue capacities, terminal stop removes pending and buffered data',async()=>{
  const r=relay(),streams=Array.from({length:LIMITS.inFlight},()=>new PassThrough());
  const held=streams.map((body,i)=>r.receive('alpha','POST',delivery(alpha,100+i).headers,body));
  assert.equal(r.status().inFlight,LIMITS.inFlight);
  const u=unread();assert.equal((await r.receive('alpha','POST',delivery(alpha,110).headers,u.body)).reason,'intake-capacity');assert.equal(u.reads(),0);
  r.stop();assert.deepEqual(await Promise.all(held),streams.map(()=>({status:'ignored',reason:'stopped'})));
  assert.ok(streams.every(s=>s.destroyed));assert.deepEqual(r.status(),{enabled:false,stopped:true,inFlight:0,queued:0});
  assert.deepEqual(r.drain('local-alpha'),[]);
  const stopped=unread();assert.equal((await r.receive('alpha','POST',delivery(alpha,111).headers,stopped.body)).reason,'stopped');assert.equal(stopped.reads(),0);
  const bounded=relay();
  for(let i=0;i<LIMITS.queued;i++)assert.equal((await send(bounded,alpha,delivery(alpha,1000+i))).status,'verified');
  const full=unread();assert.equal((await bounded.receive('beta','POST',delivery(beta,2000).headers,full.body)).reason,'queue-capacity');assert.equal(full.reads(),0);
  assert.equal(bounded.drain('local-beta').length,0);assert.equal(bounded.drain('local-alpha').length,LIMITS.queued);
  bounded.stop();
});

test('shared replay capacity across owner routes and aliases expires without evicting live IDs',async()=>{
  let at=AT;const r=relay({now:()=>at});
  for(let i=0;i<VERIFY.replayEntries;i++){
    const route=i%3===0?alpha:i%3===1?alias:beta;
    assert.equal((await send(r,route,delivery(route,3000+i))).status,'verified');
    r.drain(route.ownerId);
  }
  assert.equal((await send(r,beta,delivery(beta,4000))).reason,'replay-capacity');
  assert.equal((await send(r,alias,delivery(alias,3000))).reason,'duplicate');
  at=AT+VERIFY.freshnessMs;
  assert.equal((await send(r,alpha,delivery(alpha,3000))).reason,'stale-or-future');
  assert.equal((await send(r,beta,delivery(beta,4001,{sentAt:at,createdAt:at}))).status,'verified');
  r.stop();
});
