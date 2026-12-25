'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events'),{execFileSync}=require('node:child_process'),path=require('node:path');
const {OPTIONS,LIMITS,createTwitchLiveReader}=require('../src/core/twitch-live-reader');
const {SOCKET,TYPE,VERSION,SCOPE}=require('../src/core/twitch-eventsub-reader');
const NOW=Date.parse('2026-12-25T10:00:00Z'),TOKEN='fixture-token-not-a-real-secret-123456789',config={enabled:true,organizationId:'local-org-a',clientId:'FixtureClient',broadcasterId:'12345',readAsUserId:'67890'},ORG=config.organizationId;
const condition={broadcaster_user_id:config.broadcasterId,user_id:config.readAsUserId};
const sub=(session='socket-A',extra={})=>({id:'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',type:TYPE,version:VERSION,status:'enabled',condition,transport:{method:'websocket',session_id:session},...extra});
class FakeSocket extends EventEmitter {
  constructor(url,opts){super();this.url=url;this.options=opts;this.terminated=0;}
  terminate(){this.terminated++;this.emit('close',1000,Buffer.from('private provider close reason'));}
  send(){assert.fail('No application frames may be sent');}
}
function fixture(options={}){
 let wall=NOW,elapsed=1000,n=0,callback,cleared=0,stopped=0,validations=0;const sockets=[],requests=[];
 const auth=()=>({kind:'validated-user-token',userId:config.readAsUserId,scopes:[SCOPE],validatedAtMs:wall,expiresAtMs:wall+7200000});
 const httpsReader={validate:async token=>{assert.equal(token,TOKEN);validations++;return auth();},
  subscribe:async(token,req)=>{assert.equal(token,TOKEN);requests.push(req);return {generation:req.generation,httpStatus:202,body:JSON.stringify({data:[sub(req.body.transport.session_id)]})};},stop(){stopped++;},...options.http};
 const reader=createTwitchLiveReader(config,{
   socketFactory:(url,opts)=>{const s=new FakeSocket(url,opts);sockets.push(s);return s;},
   httpsFactory:selected=>{assert.deepEqual(selected,{enabled:true,clientId:config.clientId,broadcasterId:config.broadcasterId,readAsUserId:config.readAsUserId});return httpsReader;},
   wallNow:()=>wall,elapsedNow:()=>elapsed,setInterval:(fn,ms)=>{assert.equal(ms,LIMITS.tickMs);callback=fn;return 1;},clearInterval:handle=>{assert.equal(handle,1);cleared++;},...options.deps});
 const frame=(type,payload,metadata={})=>Buffer.from(JSON.stringify({metadata:{message_id:'delivery-'+(++n),message_timestamp:new Date(wall).toISOString(),message_type:type,...(['notification','revocation'].includes(type)?{subscription_type:TYPE,subscription_version:VERSION}:{}),...metadata},payload}));
 const welcome=(id='socket-A',timeout=10)=>frame('session_welcome',{session:{id,status:'connected',keepalive_timeout_seconds:timeout,reconnect_url:null,connected_at:new Date(wall).toISOString()}});
 const notification=(id='chat-1',session='socket-A',over={})=>frame('notification',{subscription:sub(session),event:{broadcaster_user_id:config.broadcasterId,chatter_user_id:'111',message_id:id,message:{text:'!lights'},source_broadcaster_user_id:null,source_message_id:null,...over}});
 const reconnect=(url='wss://eventsub.wss.twitch.tv?opaque=test')=>frame('session_reconnect',{session:{id:'socket-A',status:'reconnecting',keepalive_timeout_seconds:null,reconnect_url:url,connected_at:new Date(wall).toISOString()}});
 const flush=()=>new Promise(r=>setImmediate(r));
 const start=async(timeout=10)=>{assert.equal((await reader.start(TOKEN,ORG)).state,'awaiting-welcome');sockets[0].emit('message',welcome('socket-A',timeout),false);await flush();assert.equal(reader.status().state,'receiving');};
 return {reader,sockets,requests,start,flush,frame,welcome,notification,reconnect,advance:ms=>{wall+=ms;elapsed+=ms;},tick:()=>callback?.(),cleared:()=>cleared,stopped:()=>stopped,validations:()=>validations,auth};
}
test('inert disabled or unapproved local organization/token; no HTTP or socket, exact loader works from pinned app root without connection',async()=>{
 let calls=0;const disabled=createTwitchLiveReader({enabled:false},{socketFactory:()=>calls++,httpsFactory:()=>calls++});
 assert.equal((await disabled.start(TOKEN,ORG)).state,'disabled');const f=fixture();assert.equal((await f.reader.start(TOKEN,'foreign')).reason,'authorization-required');assert.equal((await f.reader.start('bad',ORG)).reason,'authorization-required');assert.equal(f.sockets.length,0);assert.equal(calls,0);
 // Fresh process runs actual read-only package verification/lazy require,
 // including peer opt-out; no WebSocket constructor or network.
 const code="const assert=require('node:assert/strict'),{loadPinnedWs}=require('./src/core/twitch-live-reader');const ws=loadPinnedWs();assert.equal(typeof ws.Receiver,'function');assert.equal(process.env.WS_NO_BUFFER_UTIL,'1');assert.equal(process.env.WS_NO_UTF_8_VALIDATE,'1');assert.equal(loadPinnedWs(),ws);console.log('verified')";
 assert.equal(execFileSync(process.execPath,['-e',code],{cwd:path.resolve(__dirname,'..'),encoding:'utf8',timeout:10000}).trim(),'verified');
});
test('owner explicit start validates token before opening fixed TLS socket, exact options, welcome/subscribe and bounded inert event drain by organization',async()=>{
 const f=fixture();await f.start();assert.equal(f.validations(),1);assert.equal(f.sockets[0].url,SOCKET);assert.deepEqual(f.sockets[0].options,OPTIONS);
 assert.equal(OPTIONS.rejectUnauthorized,true);assert.equal(OPTIONS.followRedirects,false);assert.equal(OPTIONS.perMessageDeflate,false);assert.equal(OPTIONS.maxPayload,65536);assert.equal(OPTIONS.maxFragments,64);assert.equal(OPTIONS.maxBufferedChunks,128);assert.equal(OPTIONS.maxPendingAutoPongs,4);
 assert.equal(f.requests.length,1);f.sockets[0].emit('message',f.notification(),false);assert.equal(f.reader.status().queuedEvents,1);assert.deepEqual(f.reader.drainEvents('foreign'),[]);
 const [e]=f.reader.drainEvents(ORG);assert.equal(e.platform,'twitch');assert.equal(e.channelId,config.broadcasterId);assert.equal(e.text,'!lights');assert.ok(e.sessionId);assert.equal(Object.hasOwn(e,'proposal'),false);assert.equal(f.reader.status().queuedEvents,0);
 f.sockets[0].emit('message',f.notification('secret','socket-A',{message:{text:TOKEN}}),false);assert.deepEqual(f.reader.drainEvents(ORG),[]);assert.equal(f.reader.status().reason,'credential-reflection-refused');assert.equal(JSON.stringify(f.reader.status()).includes(TOKEN),false);f.reader.stop();
});
test('stop during initial validation never opens socket even if a late validation succeeds; terminal no restart',async()=>{
 let release;const f=fixture({http:{validate:()=>new Promise(r=>release=r)}}),pending=f.reader.start(TOKEN,ORG);
 assert.equal(f.reader.status().state,'validating');assert.equal(f.sockets.length,0);f.reader.stop();release(f.auth());assert.equal((await pending).state,'stopped');assert.equal(f.sockets.length,0);assert.equal(f.stopped(),1);
 assert.equal((await f.reader.start(TOKEN,ORG)).state,'stopped');
});
test('stop while subscription is pending aborts HTTPS and socket; delayed response or message/error cannot revive anything',async()=>{
 let release;const f=fixture({http:{subscribe:()=>new Promise(r=>release=r)}});await f.reader.start(TOKEN,ORG);f.sockets[0].emit('message',f.welcome(),false);await f.flush();
 assert.equal(f.reader.status().state,'awaiting-subscription');f.reader.stop();assert.equal(f.stopped(),1);assert.equal(f.cleared(),1);assert.equal(f.sockets[0].terminated,1);
 release({generation:1,httpStatus:202,body:JSON.stringify({data:[sub()]})});await f.flush();f.sockets[0].emit('message',f.notification(),false);f.sockets[0].emit('error',Error(TOKEN));assert.equal(f.reader.status().state,'stopped');assert.deepEqual(f.reader.drainEvents(ORG),[]);
});
test('handoff same local session, old generation callbacks ignored, no second subscription; revoked or malformed reconnect closes everything',async()=>{
 const f=fixture();await f.start();f.sockets[0].emit('message',f.notification(),false);const local=f.reader.drainEvents(ORG)[0].sessionId;
 const generation=f.reader.observeReviewGeneration(ORG);assert.equal(generation,1);assert.equal(f.reader.observeReviewGeneration('foreign'),null);assert.equal(f.reader.observeSessionId(ORG),local);
 f.sockets[0].emit('message',f.reconnect(),false);assert.equal(f.reader.status().state,'handoff');assert.equal(f.reader.observeReviewGeneration(ORG),null);assert.equal(f.sockets.length,2);assert.equal(f.sockets[0].terminated,0);
 f.sockets[1].emit('message',f.welcome('socket-B'),false);assert.equal(f.reader.status().state,'receiving');assert.equal(f.reader.observeReviewGeneration(ORG),generation+1);assert.equal(f.reader.observeSessionId(ORG),local);assert.equal(f.sockets[0].terminated,1);assert.equal(f.requests.length,1);
 f.sockets[0].emit('message',f.notification('late'),false);f.sockets[1].emit('message',f.notification('chat-1','socket-B'),false);assert.deepEqual(f.reader.drainEvents(ORG),[]);
 f.sockets[1].emit('message',f.notification('chat-2','socket-B'),false);assert.equal(f.reader.drainEvents(ORG)[0].sessionId,local);
 f.sockets[1].emit('message',f.frame('revocation',{subscription:sub('socket-B',{status:'authorization_revoked'})}),false);assert.equal(f.reader.status().state,'revoked');assert.equal(f.reader.observeReviewGeneration(ORG),null);assert.equal(f.reader.status().trackedSockets,0);assert.equal(f.stopped(),1);
 const g=fixture();await g.start();g.sockets[0].emit('message',g.reconnect('wss://evil.test/'),false);assert.equal(g.reader.status().state,'disconnected');assert.equal(g.sockets.length,1);
 const h=fixture();await h.start();h.sockets[0].emit('message',h.reconnect('wss://eventsub.wss.twitch.tv?value='+TOKEN),false);assert.equal(h.reader.status().state,'disconnected');assert.equal(h.sockets.length,1);
});
test('binary/oversize frame, unexpected upgrade and socket error terminate and suppress raw provider text',async()=>{
 for(const [data,binary] of [[Buffer.from('ignored'),true],[Buffer.alloc(65537),false],['not-buffer',false]]){
   const f=fixture();await f.start();f.sockets[0].emit('message',data,binary);assert.equal(f.reader.status().state,'disconnected');assert.equal(f.reader.status().gap,true);assert.equal(f.sockets[0].terminated,1);assert.deepEqual(f.reader.drainEvents(ORG),[]);
 }
 const f=fixture();await f.reader.start(TOKEN,ORG);let destroyed=0;f.sockets[0].emit('unexpected-response',{destroy(){destroyed++;}},{destroy(){destroyed++;}});assert.equal(destroyed,2);assert.equal(f.reader.status().state,'disconnected');
 const g=fixture();await g.start();g.sockets[0].emit('error',Error(TOKEN));assert.equal(g.reader.status().state,'disconnected');assert.equal(JSON.stringify(g.reader.status()).includes(TOKEN),false);
});
test('queue and keepalive deadlines fail closed, stop clears queued raw chat; no actual effects',async()=>{
 const f=fixture();await f.start();
 for(let i=0;i<LIMITS.queue;i++)f.sockets[0].emit('message',f.notification('chat-'+i),false);
 assert.equal(f.reader.status().queuedEvents,LIMITS.queue);f.sockets[0].emit('message',f.notification('overflow'),false);assert.equal(f.reader.status().state,'disconnected');assert.equal(f.reader.status().reason,'local-event-capacity');assert.equal(f.reader.status().queuedEvents,0);
 const g=fixture();await g.start();g.advance(10000);g.tick();assert.equal(g.reader.status().state,'disconnected');assert.equal(g.reader.status().gap,true);assert.equal(g.sockets[0].terminated,1);assert.equal(g.cleared(),1);
});
test('monotonic periodic revalidation before expiry with active keepalives; stop cancels pending validation and ignores late result',async()=>{
 let calls=0,release;const f=fixture({http:{validate:async()=>{calls++;if(calls===1)return f.auth();return new Promise(r=>release=r);}}});
 await f.start(600);
 for(let i=0;i<5;i++){f.advance(600000-1);f.sockets[0].emit('message',f.frame('session_keepalive',{}),false);f.tick();}f.advance(5);f.tick();await f.flush();assert.equal(calls,2);
 f.reader.stop();release(f.auth());await f.flush();assert.equal(f.reader.status().state,'stopped');assert.equal(f.stopped(),1);assert.equal(f.cleared(),1);
});

test('raw/selectively encoded/mixed/double credential reflection is terminal before reconnect or event projection; config correlation never starts',async()=>{
 for(const encoded of [TOKEN.replace('f','%66'),'%bad-'+TOKEN.replace('f','%66'),TOKEN.replace('f','%2566'),TOKEN.replace('f','%66').replace('t','%74')]){
   const f=fixture();await f.start();f.sockets[0].emit('message',f.reconnect('wss://eventsub.wss.twitch.tv?opaque='+encoded),false);assert.equal(f.reader.status().reason,'credential-reflection-refused');assert.equal(f.sockets.length,1);assert.equal(f.stopped(),1);
   const g=fixture();await g.start();g.sockets[0].emit('message',g.notification('reflected','socket-A',{message:{text:encoded}}),false);assert.equal(g.reader.status().reason,'credential-reflection-refused');assert.deepEqual(g.reader.drainEvents(ORG),[]);assert.equal(g.stopped(),1);
 }
 let requests=0;const correlated='FixtureClientToken1234567890',o=createTwitchLiveReader({...config,clientId:correlated},{httpsFactory:()=>{requests++;return {};}});assert.equal((await o.start(correlated,ORG)).reason,'credential-reflection-refused');assert.equal(requests,0);
 const numeric='1234567890123456',p=createTwitchLiveReader({...config,broadcasterId:numeric},{httpsFactory:()=>{requests++;return {};}});assert.equal((await p.start(numeric,ORG)).reason,'credential-reflection-refused');assert.equal(requests,0);
});

test('fixed origin, remote session ID, message ID and numeric field credential reflection are refused with no leakage',async()=>{
 let calls=0;const fixed='eventsub.wss.twitch.tv',r=createTwitchLiveReader(config,{httpsFactory:()=>{calls++;}});assert.equal((await r.start(fixed,ORG)).reason,'credential-reflection-refused');assert.equal(calls,0);
 const f=fixture();await f.reader.start(TOKEN,ORG);f.sockets[0].emit('message',f.welcome(TOKEN),false);await f.flush();assert.equal(f.reader.status().reason,'credential-reflection-refused');assert.equal(f.requests.length,0);
 const g=fixture();await g.start();g.sockets[0].emit('message',g.notification(TOKEN),false);assert.equal(g.reader.status().reason,'credential-reflection-refused');assert.deepEqual(g.reader.drainEvents(ORG),[]);
 const {reflectsCredential}=require('../src/core/credential-reflection');assert.equal(reflectsCredential(1234567890123456,'1234567890123456'),true);assert.equal(reflectsCredential('not-token','fixture-token-not-a-secret-123'),false);
});
