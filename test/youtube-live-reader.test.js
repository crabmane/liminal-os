'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createYouTubeReader,ENDPOINT,READ_SCOPE,LIMITS}=require('../src/core/youtube-live-reader');
const CHAT='FixtureLiveChat=',TOKEN='ya29.Fixture_Q7vKp9mX4sL0nR2z+/=',BASE=Date.parse('2026-12-25T00:00:00Z');
const auth=extra=>({accessToken:TOKEN,scopes:[READ_SCOPE],expiresAtMs:BASE+3600000,liveChatId:CHAT,...extra});
const message=(id,at=BASE,extra={})=>({kind:'youtube#liveChatMessage',id,snippet:{liveChatId:CHAT,publishedAt:new Date(at).toISOString(),type:'textMessageEvent',textMessageDetails:{messageText:'literal !lights <not markup>'},...extra}});
const page=(nextPageToken,items=[],pollingIntervalMillis=3000)=>({kind:'youtube#liveChatMessageListResponse',nextPageToken,items,pollingIntervalMillis});
const error=reason=>({error:{errors:[{reason,message:'private provider diagnostic'}]}});
function fixture(responses,enabled=true,selected=CHAT){
  let t=0;const calls=[];
  const fetch=async(url,init)=>{
    calls.push({url,init});
    const item=responses.shift();assert.ok(item,'Unexpected request');
    if(typeof item==='function')return item(url,init);
    const response=new Response(item.raw??JSON.stringify(item.data),{status:item.status??200,headers:{'content-type':'application/json',...item.headers}});
    Object.defineProperty(response,'url',{value:url});return response;
  };
  const reader=createYouTubeReader({enabled,liveChatId:selected},{fetch,wallNow:()=>BASE+t,elapsedNow:()=>t});
  return {reader,calls,advance:n=>{t+=n;}};
}
test('disabled, wrong chat and broader or expired authorization never contact transport',async()=>{
  for(const [enabled,a] of [[false,auth()],[true,auth({liveChatId:'Other'})],[true,auth({scopes:[READ_SCOPE,'broad']})],[true,auth({expiresAtMs:BASE})]]){
    const {reader,calls}=fixture([],enabled);reader.start(a);assert.notEqual((await reader.poll()).status,'received');assert.equal(calls.length,0);
  }
});
test('poll honors exact chat, official GET parameters and interval; transient text only, stale and replay filtered',async()=>{
  const f=fixture([{data:page('opaqueA',[message('old',BASE-1),message('first'),message('first'),message('tip',BASE,{type:'superChatEvent'}),message('command',BASE,{textMessageDetails:{messageText:'!weather'}})])},
    {data:page('opaqueB',[message('first'),message('second',BASE+3000)])}]);
  assert.equal(f.reader.start(auth()).status,'reading');
  const result=await f.reader.poll();assert.equal(result.status,'received');assert.deepEqual(result.messages.map(m=>m.id),['first','command']);
  assert.equal(result.messages[0].text,'literal !lights <not markup>');
  assert.equal(result.nextPollAfterMs,3000);assert.equal((await f.reader.poll()).retryAfterMs,3000);
  assert.equal(f.calls.length,1);f.advance(3000);
  const next=await f.reader.poll();assert.deepEqual(next.messages.map(m=>m.id),['second']);
  const req=f.calls[1],url=new URL(req.url);
  assert.equal(url.origin+url.pathname,ENDPOINT);assert.equal(url.searchParams.get('liveChatId'),CHAT);
  assert.equal(url.searchParams.get('pageToken'),'opaqueA');assert.equal(url.searchParams.get('part'),'id,snippet');
  assert.equal(req.init.method,'GET');assert.equal(req.init.redirect,'error');assert.equal(req.init.credentials,'omit');
  assert.equal(req.init.headers.Authorization,'Bearer '+TOKEN);assert.ok(!JSON.stringify(next).includes(TOKEN));
  f.reader.stop();assert.equal((await f.reader.poll()).status,'stopped');assert.equal(f.calls.length,2);
});
test('foreign scoped messages, malformed timestamp, replayed page token and invalid UTF8 stop without text',async()=>{
  for(const data of [page('a',[message('x',BASE,{liveChatId:'Other'})]),page('a',[message('x',BASE,{publishedAt:'2026-02-30T00:00:00Z'})]),page('a',[],LIMITS.maxDelayMs+1)]){
    const f=fixture([{data}]);f.reader.start(auth());assert.equal((await f.reader.poll()).status,'stopped');
  }
  const f=fixture([{data:page('same')},{data:page('same',[message('x',BASE+3000)])}]);f.reader.start(auth());await f.reader.poll();f.advance(3000);assert.equal((await f.reader.poll()).reason,'page-replay-or-capacity');
  for(const raw of [new Uint8Array([255]),' '.repeat(LIMITS.responseBytes+1),'{"wrong":true}']){
    const v=fixture([{raw}]);v.reader.start(auth());assert.equal((await v.reader.poll()).status,'stopped');
  }
});
test('quota, ended, disabled, not found, forbidden and revocation are terminal; no provider diagnostic leaks',async()=>{
  for(const [status,reason,expected] of [[403,'quotaExceeded','quota-exhausted'],[429,'quotaExceeded','quota-exhausted'],[403,'liveChatEnded','live-chat-ended'],[403,'liveChatDisabled','live-chat-disabled'],[404,'liveChatNotFound','live-chat-not-found'],[403,'forbidden','authorization-forbidden'],[401,'authError','authorization-revoked']]){
    const f=fixture([{status,data:error(reason)}]);f.reader.start(auth());const r=await f.reader.poll();assert.equal(r.reason,expected);assert.ok(!JSON.stringify(r).includes('private provider diagnostic'));await f.reader.poll();assert.equal(f.calls.length,1);
  }
  const f=fixture([{data:{...page('end'),offlineAt:new Date(BASE).toISOString()}}]);f.reader.start(auth());assert.equal((await f.reader.poll()).reason,'live-chat-ended');
});
test('bounded rate retry honors Retry-After and then stops, no automatic transport',async()=>{
  const f=fixture(Array.from({length:4},()=>({status:429,data:error('rateLimitExceeded'),headers:{'retry-after':'9'}})));
  f.reader.start(auth());
  for(let i=0;i<3;i++){const r=await f.reader.poll();assert.equal(r.reason,'bounded-retry');assert.ok(r.retryAfterMs>=9000);assert.equal((await f.reader.poll()).reason,'provider-poll-delay');f.advance(r.retryAfterMs);}
  assert.equal((await f.reader.poll()).reason,'retry-limit');assert.equal(f.calls.length,4);
  const g=fixture([{status:503,data:{},headers:{'retry-after':'100000'}}]);g.reader.start(auth());assert.equal((await g.reader.poll()).reason,'retry-delay-exceeds-session-policy');
});
test('single flight, owner stop and late response cannot deliver; expiry checked independently',async()=>{
  let release;
  const f=fixture([(url)=>new Promise(resolve=>{release=()=>{const r=new Response(JSON.stringify(page('late',[message('late')])),{headers:{'content-type':'application/json'}});Object.defineProperty(r,'url',{value:url});resolve(r);};})]);
  f.reader.start(auth());const pending=f.reader.poll();assert.equal((await f.reader.poll()).reason,'request-in-flight');f.reader.stop();release();assert.equal((await pending).status,'stopped');assert.equal(f.calls.length,1);assert.equal(f.calls[0].init.signal.aborted,true);
  const expired=fixture([]);expired.reader.start(auth({expiresAtMs:BASE+100}));expired.advance(100);assert.equal((await expired.reader.poll()).reason,'authorization-or-session-expired');assert.equal(expired.calls.length,0);
});


test('credential reflection in selected chat, pagination, and returned text or event ID fails closed',async()=>{
  const fake='FixtureA9bZ6qV8mK3tX5pR1sD7';
  const chosen=fixture([],true,'Prefix'+fake+'Suffix');
  assert.equal(chosen.reader.start(auth({liveChatId:'Prefix'+fake+'Suffix',accessToken:fake})).reason,'credential-reflection-refused');
  assert.equal((await chosen.reader.poll()).status,'stopped');assert.equal(chosen.calls.length,0);
  const short=fixture([]);assert.equal(short.reader.start(auth({accessToken:'x'})).reason,'authorization-required');assert.equal(short.calls.length,0);
  // Guard assembled URL independently, even when the selected ID is safe.
  const assembled=fixture([]);assembled.reader.start(auth({accessToken:'youtube.googleapis.com'}));
  assert.equal((await assembled.reader.poll()).reason,'credential-reflection-refused');assert.equal(assembled.calls.length,0);
  assert.throws(()=>fixture([],true,encodeURIComponent(TOKEN)));
  const encodedPage=fixture([{data:page(encodeURIComponent(TOKEN))}]);encodedPage.reader.start(auth());
  assert.equal((await encodedPage.reader.poll()).status,'stopped');await encodedPage.reader.poll();assert.equal(encodedPage.calls.length,1);
  for(const data of [
    page(TOKEN,[message('valid-first')]),
    page('prefix'+TOKEN+'suffix'),
    page('next',[message('safe'),message(TOKEN)]),
    page('next',[message('reflected',BASE,{textMessageDetails:{messageText:'prefix '+TOKEN+' suffix'}})]),
    page('next',[message('encoded',BASE,{textMessageDetails:{messageText:'prefix '+encodeURIComponent(TOKEN)+' suffix'}})]),
    page('next',[message('selectively-encoded',BASE,{textMessageDetails:{messageText:TOKEN.replace('+','%2b').replace('/','%2F').replace('=','%3d')}})]),
    page('next',[message('double-encoded',BASE,{textMessageDetails:{messageText:encodeURIComponent(encodeURIComponent(TOKEN))}})])
  ]){
    const f=fixture([{data}]);assert.equal(f.reader.start(auth()).status,'reading');const result=await f.reader.poll();
    assert.equal(result.status,'stopped');assert.equal(result.reason,'credential-reflection-refused');assert.equal(Object.hasOwn(result,'messages'),false);
    assert.equal(JSON.stringify(result).includes(TOKEN),false);assert.equal(JSON.stringify(result).includes(encodeURIComponent(TOKEN)),false);
    await f.reader.poll();assert.equal(f.calls.length,1);assert.equal(f.calls[0].url.includes(TOKEN),false);assert.equal(f.calls[0].url.includes(encodeURIComponent(TOKEN)),false);
  }
});
