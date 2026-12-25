// Station DOM to production privileged session, with synthetic provider wire fixtures.
// No Electron process, native dialog, live credentials or network is used.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {EventEmitter} from 'node:events';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
// Same wire contract as broadcast-session.test.js: only transport and clock are synthetic.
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
 const manager=createBroadcastSession({scope:()=>scoped,confirmBroadcaster:options.confirmBroadcaster??(async()=>false),confirm:async selected=>{confirms++;assert.deepEqual(selected,SELECT);return options.confirm?options.confirm():true;},
  deviceFactory:(cfg,deps)=>createTwitchDeviceOAuth(cfg,{...deps,...clocks,...timer,request:dc.request}),
  liveFactory:(cfg,extra)=>createTwitchLiveReader(cfg,{...extra,...clocks,httpsFactory:c=>createTwitchHttps(c,{request:http.request,now:()=>wall,...timer}),socketFactory:(url,o)=>{const s=new Socket(url,o);sockets.push(s);return s;},setInterval(fn,ms){const id=++intervalId;intervals.set(id,{fn,ms});return id;},clearInterval:id=>intervals.delete(id)}),
  now:()=>wall,communityElapsedNow:()=>elapsed,sampleElapsedNow:()=>elapsed,sampleSetTimer:timer.setTimer,sampleClearTimer:timer.clearTimer,...options.deps});
 const a=manager.actions,advance=ms=>{wall+=ms;elapsed+=ms;};
 const frame=(type,payload,extra={})=>Buffer.from(JSON.stringify({metadata:{message_id:'delivery-'+(++seq),message_type:type,message_timestamp:new Date(wall).toISOString(),...(['notification','revocation'].includes(type)?{subscription_type:TYPE,subscription_version:VERSION}:{}),...extra},payload}));
 const welcome=(socket='socket-A')=>frame('session_welcome',{session:{id:socket,status:'connected',reconnect_url:null,keepalive_timeout_seconds:10,connected_at:new Date(wall).toISOString()}});
 const reconnect=()=>frame('session_reconnect',{session:{id:'socket-A',status:'reconnecting',keepalive_timeout_seconds:null,reconnect_url:'wss://eventsub.wss.twitch.tv?opaque=fixture',connected_at:new Date(wall).toISOString()}});
 const event=(text='!lights',id='chat-1',author='111',socket='socket-A')=>frame('notification',{subscription:{...sub,transport:{...sub.transport,session_id:socket}},event:{broadcaster_user_id:SELECT.broadcasterId,chatter_user_id:author,source_broadcaster_user_id:null,source_message_id:null,message_id:id,message:{text}}});
 return {a,manager,dc,http,sockets,timers,intervals,advance,advanceWall:ms=>{wall+=ms;},advanceElapsed:ms=>{elapsed+=ms;},welcome,reconnect,event,wallNow:()=>wall,confirms:()=>confirms,scope:()=>scoped,change:newScope=>{scoped={...scoped,...newScope};}};
}
const safe=v=>{const s=JSON.stringify(v);for(const p of [DEVICE,ACCESS,REFRESH])assert.equal(s.includes(p),false);};

export { fixture,safe,SELECT,ORG,DEVICE,CODE,ACCESS,REFRESH,authorize,granted,pending,auth,sub,json,flush,ACTIVATE,SCOPE,TYPE,VERSION };
