'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events'),fs=require('node:fs'),path=require('node:path');
const {createBroadcastSession}=require('../src/desktop/broadcast-session');
const {createTwitchDeviceOAuth,ACTIVATE,SCOPE}=require('../src/core/twitch-device-oauth');
const {createTwitchLiveReader}=require('../src/core/twitch-live-reader');
const {createTwitchHttps}=require('../src/core/twitch-https-reader');
const {TYPE,VERSION}=require('../src/core/twitch-eventsub-reader');
const SELECT={clientId:'FixtureClientLocal1234',broadcasterId:'12345',readAsUserId:'67890'},ORG='local-organization',DEVICE='fake-local-device-code-12345678',CODE='ABCDEF12',ACCESS='fake-local-bearer-65432100',REFRESH='fake-local-refresh-01020304';
const authorize={device_code:DEVICE,expires_in:1800,interval:5,user_code:CODE,verification_uri:ACTIVATE+'?public=true&device-code='+CODE};
const granted={access_token:ACCESS,refresh_token:REFRESH,expires_in:14820,scope:[SCOPE],token_type:'bearer'};
const pending={status:400,message:'authorization_pending'};
const auth={client_id:SELECT.clientId,user_id:SELECT.readAsUserId,scopes:[SCOPE],expires_in:14820};
const sub={id:'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',type:TYPE,version:VERSION,status:'enabled',condition:{broadcaster_user_id:SELECT.broadcasterId,user_id:SELECT.readAsUserId},transport:{method:'websocket',session_id:'socket-A'}};
const json=(status,data)=>({status,headers:{'content-type':'application/json'},chunks:[Buffer.from(JSON.stringify(data))]});
const flush=()=>new Promise(r=>setImmediate(r));
function transport(responses){
 const calls=[],requests=[];
 const request=(options,onResponse)=>{
  const req=new EventEmitter();requests.push(req);req.destroyed=false;
  req.destroy=()=>{req.destroyed=true;queueMicrotask(()=>req.emit('error',Error('private '+ACCESS)));};
  req.deliver=spec=>{
   const r=new EventEmitter();r.statusCode=spec.status;r.headers=spec.headers;r.destroyed=false;r.destroy=()=>{r.destroyed=true;};
   onResponse(r);for(const chunk of spec.chunks){if(r.destroyed)break;r.emit('data',chunk);}if(!r.destroyed)r.emit('end');
  };
  req.end=payload=>{calls.push({options,payload});const spec=responses.shift();if(!spec||spec.hold)return;queueMicrotask(()=>req.deliver(spec));};
  return req;
 };
 return {request,calls,requests,responses};
}
class Socket extends EventEmitter{
 constructor(url,options){super();this.url=url;this.options=options;this.closed=0;}
 terminate(){this.closed++;this.emit('close',1000,Buffer.from(ACCESS));}
 send(){assert.fail('No application frames');}
}
function fixture(options={}){
 let wall=Date.parse('2026-12-25T12:00:00Z'),elapsed=1000,seq=0,confirms=0;
 let scoped={organizationId:ORG,worldId:'default',instance:{},owner:{}};
 const dc=transport(options.deviceResponses??[json(200,authorize),json(400,pending),json(200,granted)]);
 const http=transport(options.httpResponses??[json(200,auth),json(200,auth),json(202,{data:[sub]})]);
 const sockets=[],timers=new Map(),intervals=new Map();let timerId=0,intervalId=0;
 const clocks={wallNow:()=>wall,elapsedNow:()=>elapsed};
 const timer={setTimer(fn,ms){const id=++timerId;timers.set(id,{fn,ms});return id;},clearTimer:id=>timers.delete(id)};
 const manager=createBroadcastSession({scope:()=>scoped,confirm:async selected=>{confirms++;assert.deepEqual(selected,SELECT);return options.confirm?options.confirm():true;},
  deviceFactory:(cfg,deps)=>createTwitchDeviceOAuth(cfg,{...deps,...clocks,...timer,request:dc.request}),
  liveFactory:cfg=>createTwitchLiveReader(cfg,{...clocks,httpsFactory:c=>createTwitchHttps(c,{request:http.request,now:()=>wall,...timer}),socketFactory:(url,o)=>{const s=new Socket(url,o);sockets.push(s);return s;},setInterval(fn,ms){const id=++intervalId;intervals.set(id,{fn,ms});return id;},clearInterval:id=>intervals.delete(id)}),
  now:()=>wall,...options.deps});
 const a=manager.actions,advance=ms=>{wall+=ms;elapsed+=ms;};
 const frame=(type,payload,extra={})=>Buffer.from(JSON.stringify({metadata:{message_id:'delivery-'+(++seq),message_type:type,message_timestamp:new Date(wall).toISOString(),...(['notification','revocation'].includes(type)?{subscription_type:TYPE,subscription_version:VERSION}:{}),...extra},payload}));
 const welcome=()=>frame('session_welcome',{session:{id:'socket-A',status:'connected',reconnect_url:null,keepalive_timeout_seconds:10,connected_at:new Date(wall).toISOString()}});
 const event=(text='!lights',id='chat-1')=>frame('notification',{subscription:sub,event:{broadcaster_user_id:SELECT.broadcasterId,chatter_user_id:'111',source_broadcaster_user_id:null,source_message_id:null,message_id:id,message:{text}}});
 return {a,manager,dc,http,sockets,timers,intervals,advance,welcome,event,confirms:()=>confirms,scope:()=>scoped,change:newScope=>{scoped={...scoped,...newScope};}};
}
const safe=v=>{const s=JSON.stringify(v);for(const p of [DEVICE,ACCESS,REFRESH])assert.equal(s.includes(p),false);};
test('inert status, strict arity/shape, explicit approval cancelled before any device or network request',async()=>{
 const f=fixture({confirm:()=>false});
 assert.deepEqual(f.a.broadcastTwitchStatus(),{state:'idle',ticket:null,busy:false,device:null,queuedEvents:0,gap:false,reason:null});
 await assert.rejects(f.a.broadcastTwitchBegin({...SELECT,bearer:ACCESS}));assert.throws(()=>f.a.broadcastTwitchStatus(ACCESS));assert.throws(()=>f.a.broadcastTwitchStop(null));assert.equal(f.confirms(),0);
 const v=await f.a.broadcastTwitchBegin(SELECT);assert.equal(v.state,'cancelled');assert.equal(v.device,null);safe(v);assert.equal(f.confirms(),1);assert.equal(f.dc.calls.length,0);assert.equal(f.http.calls.length,0);assert.equal(f.sockets.length,0);
});
test('actual synthetic device + HTTPS coordinator: only public code, explicit throttled poll, selected validation before read-only socket and literal safe drain',async()=>{
 const f=fixture(),begin=await f.a.broadcastTwitchBegin(SELECT);const ticket=begin.ticket;
 assert.equal(begin.state,'awaiting-authorization');assert.deepEqual(begin.device,{verificationUri:ACTIVATE,userCode:CODE});safe(begin);
 assert.equal(f.dc.calls.length,1);assert.equal(f.http.calls.length,0);assert.equal(f.sockets.length,0);
 assert.equal((await f.a.broadcastTwitchPoll(ticket)).state,'awaiting-authorization');assert.equal(f.dc.calls.length,1);
 f.advance(5000);assert.equal((await f.a.broadcastTwitchPoll(ticket)).state,'awaiting-authorization');assert.equal(f.dc.calls.length,2);
 f.advance(5000);let v=await f.a.broadcastTwitchPoll(ticket);safe(v);await flush();v=f.a.broadcastTwitchStatus();
 assert.equal(v.state,'awaiting-welcome');assert.equal(v.device,null);assert.equal(f.http.calls.length,1);assert.equal(f.sockets.length,1);assert.equal(f.http.calls[0].options.path,'/oauth2/validate');safe(v);
 f.sockets[0].emit('message',f.welcome(),false);await flush();v=f.a.broadcastTwitchStatus();assert.equal(v.state,'receiving');assert.equal(f.http.calls.length,3);assert.equal(f.http.calls[2].options.path,'/helix/eventsub/subscriptions');
 f.sockets[0].emit('message',f.event('<script>!lights</script>'),false);assert.equal(f.a.broadcastTwitchStatus().queuedEvents,1);
 const drained=f.a.broadcastTwitchDrain(ticket);assert.deepEqual(drained.events,[{text:'<script>!lights</script>',receivedAtMs:Date.parse('2026-12-25T12:00:10Z')}]);assert.equal(drained.view.queuedEvents,0);safe(drained);
 assert.deepEqual(f.a.broadcastTwitchDrain(ticket).events,[]);assert.throws(()=>f.a.broadcastTwitchDrain('foreign'));
 const stopped=f.a.broadcastTwitchStop(ticket);assert.equal(stopped.state,'stopped');assert.equal(f.sockets[0].closed,1);assert.equal(f.intervals.size,0);safe(stopped);
 f.sockets[0].emit('message',f.event('late'),false);assert.deepEqual(f.a.broadcastTwitchDrain(ticket).events,[]);
});
test('world instance switch during native confirmation invalidates pending ticket and late approval; stale ticket cannot stop newer session',async()=>{
 let resolve;const f=fixture({confirm:()=>new Promise(r=>resolve=r)}),begin=f.a.broadcastTwitchBegin(SELECT);
 const old=f.a.broadcastTwitchStatus().ticket;assert.equal(f.a.broadcastTwitchStatus().state,'confirming');
 f.change({instance:{}});assert.equal(f.a.broadcastTwitchStatus().state,'idle');resolve(true);assert.equal((await begin).state,'idle');assert.equal(f.dc.calls.length,0);
 const next=f.a.broadcastTwitchBegin(SELECT);const newer=f.a.broadcastTwitchStatus().ticket;assert.notEqual(newer,old);assert.throws(()=>f.a.broadcastTwitchStop(old));resolve(false);assert.equal((await next).state,'cancelled');
});
test('stop during device request cancels stream; late reply cannot show code or authorize',async()=>{
 const f=fixture({deviceResponses:[{hold:true}]}),starting=f.a.broadcastTwitchBegin(SELECT);await flush();
 const v=f.a.broadcastTwitchStatus();assert.equal(v.state,'requesting-device');assert.equal(f.dc.calls.length,1);assert.equal(f.a.broadcastTwitchStop(v.ticket).state,'stopped');assert.equal(f.dc.requests[0].destroyed,true);
 f.dc.requests[0].deliver(json(200,authorize));const ended=await starting;assert.equal(ended.state,'stopped');assert.equal(ended.device,null);safe(ended);assert.equal(f.http.calls.length,0);assert.equal(f.sockets.length,0);
});
test('scope change clears pending OAuth poll; late bearer cannot reach HTTPS validation or socket',async()=>{
 const f=fixture({deviceResponses:[json(200,authorize),{hold:true}]}),v=await f.a.broadcastTwitchBegin(SELECT);f.advance(5000);
 const poll=f.a.broadcastTwitchPoll(v.ticket);await flush();assert.equal(f.dc.calls.length,2);
 f.change({worldId:'other',instance:{}});assert.equal(f.a.broadcastTwitchStatus().state,'idle');assert.equal(f.dc.requests[1].destroyed,true);
 f.dc.requests[1].deliver(json(200,granted));assert.equal((await poll).state,'idle');assert.equal(f.http.calls.length,0);assert.equal(f.sockets.length,0);assert.throws(()=>f.a.broadcastTwitchDrain(v.ticket));
});
test('clear while trusted coordinator validation pending cancels HTTPS and late validation cannot open socket',async()=>{
 const f=fixture({deviceResponses:[json(200,authorize),json(200,granted)],httpResponses:[{hold:true}]}),v=await f.a.broadcastTwitchBegin(SELECT);
 f.advance(5000);await f.a.broadcastTwitchPoll(v.ticket);await flush();assert.equal(f.a.broadcastTwitchStatus().state,'validating');assert.equal(f.http.calls.length,1);
 f.manager.clear();assert.equal(f.http.requests[0].destroyed,true);f.http.requests[0].deliver(json(200,auth));await flush();
 assert.equal(f.a.broadcastTwitchStatus().state,'idle');assert.equal(f.sockets.length,0);assert.equal(f.timers.size,0);
});
test('wrong validation client/user stops before socket; activation URI and data errors never reach renderer',async()=>{
 for(const wrong of [{...auth,client_id:'foreign'},{...auth,user_id:'99999'}]){
   const f=fixture({deviceResponses:[json(200,authorize),json(200,granted)],httpResponses:[json(200,wrong)]}),v=await f.a.broadcastTwitchBegin(SELECT);f.advance(5000);await f.a.broadcastTwitchPoll(v.ticket);await flush();
   const ended=f.a.broadcastTwitchStatus();assert.ok(['failed','stopped'].includes(ended.state));assert.equal(f.sockets.length,0);assert.equal(ended.device,null);safe(ended);
 }
 const bad=fixture({deviceResponses:[json(200,{...authorize,verification_uri:'https://evil.test/'+DEVICE})]});const denied=await bad.a.broadcastTwitchBegin(SELECT);assert.equal(denied.state,'failed');assert.equal(denied.device,null);safe(denied);
});
test('global cleanup closes active socket and drops queued events; late callbacks cannot leak another scope',async()=>{
 const f=fixture({deviceResponses:[json(200,authorize),json(200,granted)]}),v=await f.a.broadcastTwitchBegin(SELECT);
 f.advance(5000);await f.a.broadcastTwitchPoll(v.ticket);await flush();f.sockets[0].emit('message',f.welcome(),false);await flush();f.sockets[0].emit('message',f.event('private local chat'),false);
 assert.equal(f.a.broadcastTwitchStatus().queuedEvents,1);f.change({owner:{}});f.manager.clear();assert.equal(f.sockets[0].closed,1);assert.equal(f.intervals.size,0);assert.equal(f.a.broadcastTwitchStatus().state,'idle');
 f.sockets[0].emit('message',f.event('late'),false);assert.throws(()=>f.a.broadcastTwitchDrain(v.ticket));
});
test('cleanup failure is explicit and blocks any future session; projection refuses invalid/foreign rows rather than echoing',async()=>{
 let onToken;const f=fixture({deps:{
  deviceFactory:(_c,x)=>{onToken=x.onToken;return {begin:async()=>({status:'awaiting-authorization',verificationUri:ACTIVATE,userCode:CODE}),poll:async()=>{onToken({accessToken:ACCESS,scope:SCOPE,expiresAtMs:Date.parse('2026-12-25T12:01:40Z')});return {status:'authorized'};},status:()=>({state:'awaiting-authorization'}),stop(){}};},
  liveFactory:()=>({start:async()=>{},status:()=>({state:'receiving',gap:false,queuedEvents:1,cleanupFailed:false}),drainEvents:()=>[{schema:'liminal-chat-event/1',platform:'twitch',channelId:'999',sessionId:'x',messageId:'x',authorId:'y',receivedAtMs:1,text:ACCESS}],stop(){throw Error(ACCESS);}})
 }});
 const b=await f.a.broadcastTwitchBegin(SELECT);await f.a.broadcastTwitchPoll(b.ticket);await flush();const r=f.a.broadcastTwitchDrain(b.ticket);
 assert.deepEqual(r.events,[]);assert.equal(r.view.reason,'cleanup-failed');assert.equal(r.view.gap,true);safe(r);await assert.rejects(f.a.broadcastTwitchBegin(SELECT));
});
test('main bridge includes narrow world-scoped operations and explicit cancel-default native prompt and lifecycle cleanup',()=>{
 const main=fs.readFileSync(path.resolve(__dirname,'../src/desktop/main.js'),'utf8');
 assert.match(main,/\.\.\.broadcast\.actions/);assert.match(main,/buttons:\['Cancel','Request read-only authorization'\],defaultId:0,cancelId:0/);
 assert.match(main,/worldsSwitch:\(id\)=>\{[^\n]*clearBroadcast\(\)/);assert.match(main,/worldsArchive:\(id\)=>\{\s*[^\n]*clearBroadcast\(\)/);
 assert.match(main,/if\(value\)\{[^\n]*clearBroadcast\(\)[^\n]*hub\.stopAll\(\)/);
 assert.match(main,/for\(const provider of \[obs,broadcast,youtube,kick\]\)try\{provider\.clear\(\);\}/);assert.match(main,/win\.on\('closed',\(\)=>\{clearBroadcast\(\);\}\)/);assert.match(main,/render-process-gone/);assert.match(main,/app\.on\('before-quit',event=>broadcastShutdown\.beforeQuit\(event\)\)/);
 const rootActions=main.match(/const rootActions=\[([^\]]*)\]/)[1];assert.equal(rootActions.includes('broadcastTwitch'),false);
});
