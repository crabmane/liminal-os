'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {SOCKET,SUBSCRIBE,TYPE,VERSION,SCOPE,LIMITS,createTwitchReader}=require('../src/core/twitch-eventsub-reader');
const {createChatGate}=require('../src/core/curtain-chat-gate');
const BASE=Date.parse('2026-12-25T10:00:00Z'),config={enabled:true,broadcasterId:'12345',readAsUserId:'67890',localSessionId:'local-1'};
const timestamp=ms=>new Date(ms).toISOString().replace(/\.([0-9]{3})Z$/,'.$1000000Z');
const validAuth=()=>({kind:'validated-user-token',userId:config.readAsUserId,scopes:[SCOPE],validatedAtMs:BASE,expiresAtMs:BASE+7200000});
const condition={broadcaster_user_id:config.broadcasterId,user_id:config.readAsUserId};
const sub=(session='socket-A',extra={})=>({id:'subscription-1',type:TYPE,version:VERSION,status:'enabled',condition,transport:{method:'websocket',session_id:session},cost:0,...extra});
const fix=(opts={})=>{
 let wall=BASE,elapsed=1000,n=0;const opens=[],requests=[],closes=[];
 const transport={open:r=>opens.push(r),subscribe:r=>requests.push(r),close:g=>closes.push(g),...opts};
 const reader=createTwitchReader(config,transport,{wallNow:()=>wall,elapsedNow:()=>elapsed});
 const wire=(type,payload,metadata={})=>JSON.stringify({metadata:{message_id:'delivery-'+(++n),message_timestamp:timestamp(wall),message_type:type,...(['notification','revocation'].includes(type)?{subscription_type:TYPE,subscription_version:VERSION}:{}),...metadata},payload});
 const welcome=(id='socket-A',timeout=10)=>wire('session_welcome',{session:{id,status:'connected',keepalive_timeout_seconds:timeout,reconnect_url:null,connected_at:timestamp(wall)}});
 const notice=(id='chat-1',session='socket-A',patch={},metadata={},subPatch={})=>wire('notification',{subscription:sub(session,subPatch),event:{broadcaster_user_id:config.broadcasterId,chatter_user_id:'111',message_id:id,message:{text:'!lights',fragments:[{type:'text',text:'!lights'}]},badges:[{set_id:'moderator'}],source_broadcaster_user_id:null,source_message_id:null,...patch}},metadata);
 const reconnect=(url='wss://eventsub.wss.twitch.tv?token=opaque.test',id='socket-A')=>wire('session_reconnect',{session:{id,status:'reconnecting',keepalive_timeout_seconds:null,reconnect_url:url,connected_at:timestamp(wall)}});
 const subscribed=()=>{reader.start(validAuth());reader.receive(1,welcome());return reader.subscriptionResult(1,202,JSON.stringify({data:[sub()]}));};
 const advance=ms=>{wall+=ms;elapsed+=ms;};
 return {reader,opens,requests,closes,wire,welcome,notice,reconnect,subscribed,advance,wall:()=>wall,rollback:()=>elapsed--,advanceElapsed:ms=>elapsed+=ms};
};
test('disabled by default; explicit selected broadcaster and user, wrong token scope or expired attestation never opens',()=>{
 assert.deepEqual(createTwitchReader().start(validAuth()),{status:'disabled'});
 for(const a of [{...validAuth(),userId:'999'},{...validAuth(),kind:'app-token'},{...validAuth(),scopes:['user:write:chat']},{...validAuth(),expiresAtMs:BASE},{...validAuth(),validatedAtMs:BASE-LIMITS.authMs},{...validAuth(),token:'never accepted'}]){
   const f=fix();assert.equal(f.reader.start(a).status,'stopped');assert.equal(f.opens.length,0);
 }
 assert.throws(()=>createTwitchReader({...config,broadcasterId:'../other'}));
});
test('exact official welcome then subscription request, matched HTTP202 and literal normalized event, no credential/badges returned',()=>{
 const f=fix();assert.equal(f.reader.start(validAuth()).status,'awaiting-welcome');assert.deepEqual(f.opens,[{generation:1,url:SOCKET}]);
 assert.equal(f.reader.receive(1,f.welcome()).status,'awaiting-subscription');
 assert.deepEqual(f.requests,[{generation:1,url:SUBSCRIBE,method:'POST',requiredScope:SCOPE,body:{type:TYPE,version:VERSION,condition,transport:{method:'websocket',session_id:'socket-A'}}}]);
 assert.equal(f.reader.subscriptionResult(1,202,JSON.stringify({data:[sub()]})).status,'receiving');
 const r=f.reader.receive(1,f.notice());
 assert.deepEqual(r,{status:'event',event:{schema:'liminal-chat-event/1',platform:'twitch',channelId:config.broadcasterId,sessionId:config.localSessionId,messageId:'chat-1',authorId:'111',receivedAtMs:BASE,text:'!lights'},receivedElapsedMs:1000});
 const gate=createChatGate({enabled:true,scope:{platform:'twitch',channelId:config.broadcasterId,sessionId:config.localSessionId},allow:['!lights']},()=>BASE);
 assert.equal(gate.review(r.event).proposal.effect,'lights-accent'); // isolated manual consumer only; reader invokes nothing.
 assert.equal(f.requests.length,1);assert.equal(f.opens.length,1);assert.equal(f.closes.length,0);
});
test('foreign user/channel/session/subscription, HTTP refusal and pre-confirm notification gap never produces event',()=>{
 for(const altered of [sub('socket-B'),sub('socket-A',{condition:{...condition,user_id:'999'}}),sub('socket-A',{version:'2'}),sub('socket-A',{status:'pending'}),sub('socket-A',{condition:{...condition,extra:true}})]){
   const f=fix();f.reader.start(validAuth());f.reader.receive(1,f.welcome());assert.equal(f.reader.subscriptionResult(1,202,JSON.stringify({data:[altered]})).status,'disconnected');assert.deepEqual(f.closes,[1]);
 }
 const f=fix();f.reader.start(validAuth());f.reader.receive(1,f.welcome());
 assert.equal(f.reader.receive(1,f.notice()).reason,'subscription-unconfirmed');assert.equal(f.reader.status().gap,true);
 assert.equal(f.reader.subscriptionResult(1,401,'{}').status,'disconnected');
 for(const [eventPatch,subPatch] of [[{broadcaster_user_id:'999'},{}],[{}, {id:'foreign'}],[{},{condition:{...condition,broadcaster_user_id:'999'}}],[{},{transport:{method:'websocket',session_id:'wrong'}}]]){
   const g=fix();g.subscribed();assert.equal(g.reader.receive(1,g.notice('1','socket-A',eventPatch,{},subPatch)).status,'disconnected');
 }
});
test('handoff opens only official opaque URL, continues old socket until new welcome, transfers without extra subscription and retains replay scope',()=>{
 const f=fix();f.subscribed();const first=f.notice('chat-1');assert.equal(f.reader.receive(1,first).status,'event');
 const url='wss://eventsub.wss.twitch.tv/ws?opaque=%2B%3D&x=y';
 assert.equal(f.reader.receive(1,f.reconnect(url)).status,'handoff');assert.deepEqual(f.opens,[{generation:1,url:SOCKET},{generation:2,url}]);assert.deepEqual(f.closes,[]);
 assert.equal(f.reader.receive(1,f.notice('chat-2')).status,'event');
 assert.equal(f.reader.receive(2,f.welcome('socket-B')).status,'receiving');assert.deepEqual(f.closes,[1]);assert.equal(f.requests.length,1);
 assert.equal(f.reader.receive(1,f.notice('late')).reason,'stale-callback');assert.equal(f.reader.socketClosed(1).reason,'stale-callback');
 assert.equal(f.reader.receive(2,f.notice('chat-1','socket-B')).reason,'duplicate');const e=f.reader.receive(2,f.notice('chat-3','socket-B'));assert.equal(e.event.sessionId,'local-1');assert.equal(f.reader.status().gap,false);
 for(const external of ['ws://eventsub.wss.twitch.tv?x=1','wss://eventsub.wss.twitch.tv.evil.test?x=1','wss://eventsub.wss.twitch.tv@evil.test?x=1','wss://eventsub.wss.twitch.tv:443?x=1','wss://eventsub.wss.twitch.tv/other?x=1','wss://eventsub.wss.twitch.tv?x=1#fragment','wss://eventsub.wss.twitch.tv?x=1\\bad','wss://eventsub.wss.twitch.tv?x=1\n']){
   const g=fix();g.subscribed();assert.equal(g.reader.receive(1,g.reconnect(external)).status,'disconnected');assert.equal(g.opens.length,1);
 }
});
test('keepalives extend timeout, clock rollback, lost socket, revocation and emergency stop refuse late callbacks without retry',()=>{
 const f=fix();f.subscribed();f.advance(9000);assert.equal(f.reader.receive(1,f.wire('session_keepalive',{})).status,'receiving');f.advance(9000);assert.equal(f.reader.tick().status,'receiving');f.advance(1000);assert.equal(f.reader.tick().reason,'socket-timeout');assert.equal(f.reader.status().gap,true);assert.equal(f.opens.length,1);assert.equal(f.reader.start(validAuth()).status,'disconnected');
 const r=fix();r.subscribed();const revoked=r.wire('revocation',{subscription:sub('socket-A',{status:'authorization_revoked'})});assert.equal(r.reader.receive(1,revoked).status,'revoked');assert.deepEqual(r.closes,[1]);assert.equal(r.reader.receive(1,r.notice()).status,'revoked');
 const k=fix();k.subscribed();k.reader.receive(1,k.reconnect());assert.equal(k.reader.socketClosed(1).reason,'socket-lost');assert.deepEqual(k.closes,[1,2]);assert.equal(k.reader.receive(2,k.welcome('socket-B')).status,'disconnected');
 const a=fix();a.subscribed();a.rollback();assert.equal(a.reader.tick().reason,'clock-unavailable');
 const s=fix();s.subscribed();s.reader.receive(1,s.reconnect());assert.equal(s.reader.stop().status,'stopped');assert.deepEqual(s.closes,[1,2]);assert.equal(s.reader.receive(2,s.welcome('socket-B')).status,'stopped');assert.equal(s.reader.start(validAuth()).status,'stopped');
});
test('duplicated wire delivery and chat ID denied, share copies and rejected controls/oversize text never emit, bounded cache refuses before eviction',()=>{
 const f=fix();f.subscribed();let raw=f.notice();assert.equal(f.reader.receive(1,raw).status,'event');assert.equal(f.reader.receive(1,raw).reason,'duplicate');assert.equal(f.reader.receive(1,f.notice()).reason,'duplicate');
 assert.equal(f.reader.receive(1,f.notice('shared','socket-A',{source_broadcaster_user_id:'999',source_message_id:'shared'})).reason,'shared-chat-copy-or-unknown');
 assert.equal(f.reader.receive(1,f.notice('shared')).reason,'duplicate');
 assert.equal(f.reader.receive(1,f.notice('unknown-source','socket-A',{source_message_id:undefined})).reason,'shared-chat-copy-or-unknown');
 for(const body of ['x'.repeat(501),'bad\u202e','\ud800'])assert.equal(f.reader.receive(1,f.notice('invalid'+body.length,'socket-A',{message:{text:body}})).reason,'unsupported-chat-text');
 for(let i=0;i<LIMITS.replayEntries-9;i++)assert.equal(f.reader.receive(1,f.wire('session_keepalive',{})).status,'receiving');
 assert.equal(f.reader.receive(1,f.wire('session_keepalive',{})).reason,'replay-capacity');assert.equal(f.reader.status().gap,true);
});
test('malformed envelope, invalid UTF8/oversize bytes, timestamps, unknown type and unconfirmed or revoked state fail closed',()=>{
 for(const input of ['not json',Buffer.from([0xff]),Buffer.alloc(LIMITS.frameBytes+1),'{}','\ud800']){
   const f=fix();f.reader.start(validAuth());assert.equal(f.reader.receive(1,input).status,'disconnected');
 }
 for(const stamp of ['2026-02-30T10:00:00Z','2026-12-25T10:00:06Z','2026-12-25T09:58:00Z','bad']){
   const f=fix();f.reader.start(validAuth());assert.equal(f.reader.receive(1,f.wire('session_welcome',JSON.parse(f.welcome()).payload,{message_timestamp:stamp})).status,'disconnected');
 }
 const f=fix();f.reader.start(validAuth());assert.equal(f.reader.receive(1,f.wire('unknown',{})).status,'disconnected');
});
test('authorization revalidation expires independently of healthy keepalive; matching fresh attestation extends deadline',()=>{
 const f=fix();f.reader.start({...validAuth(),validatedAtMs:BASE-LIMITS.authMs+2000});f.reader.receive(1,f.welcome());f.reader.subscriptionResult(1,202,JSON.stringify({data:[sub()]}));f.advance(1000);
 assert.equal(f.reader.revalidate({...validAuth(),validatedAtMs:f.wall()}).status,'receiving');f.advance(1000);assert.equal(f.reader.tick().status,'receiving');
 const r=fix();r.reader.start({...validAuth(),expiresAtMs:BASE+1000});r.reader.receive(1,r.welcome());r.reader.subscriptionResult(1,202,JSON.stringify({data:[sub()]}));r.advance(1000);assert.equal(r.reader.tick().reason,'authorization-revalidation-required');
});

test('injected transport failures close tracked sockets, mark cleanup failure without echoing arbitrary errors',()=>{
 const f=fix({open:()=>{throw Error('secret-url');}});assert.equal(f.reader.start(validAuth()).reason,'transport-open-failed');assert.deepEqual(f.closes,[1]);assert.equal(JSON.stringify(f.reader.status()).includes('secret-url'),false);
 const g=fix({subscribe:()=>{throw Error('secret-token');},close:()=>{throw Error('private');}});g.reader.start(validAuth());assert.equal(g.reader.receive(1,g.welcome()).reason,'subscription-request-failed');assert.equal(g.reader.status().cleanupFailed,true);assert.equal(JSON.stringify(g.reader.status()).includes('private'),false);
});

test('repeating an old attestation cannot extend elapsed authorization if wall clock freezes; handoff timeout closes both sockets',()=>{
 const f=fix();const old={...validAuth(),validatedAtMs:BASE-LIMITS.authMs+2000};f.reader.start(old);f.reader.receive(1,f.welcome());f.reader.subscriptionResult(1,202,JSON.stringify({data:[sub()]}));f.advanceElapsed(1000);assert.equal(f.reader.revalidate(old).reason,'stale-authorization-attestation');f.advanceElapsed(1000);assert.equal(f.reader.tick().reason,'authorization-revalidation-required');
 const g=fix();g.reader.start(validAuth());g.reader.receive(1,g.welcome('socket-A',600));g.reader.subscriptionResult(1,202,JSON.stringify({data:[sub()]}));g.reader.receive(1,g.reconnect());g.advance(LIMITS.handoffMs);assert.equal(g.reader.tick().reason,'handoff-timeout');assert.deepEqual(g.closes,[1,2]);
});
