// Station DOM to production privileged session, with synthetic provider wire fixtures.
// No Electron process, native dialog, live credentials or network is used.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {EventEmitter} from 'node:events';
import {createRequire} from 'node:module';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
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

test('Station Broadcast explicit consent, real manager and synthetic wire lifecycle stay bound to exact world and ticket',async t=>{
  keepGlobals(t,'window','document');
  const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
  Object.assign(globalThis,{window,document:window.document});
  window.Element.prototype.focus=function(){};
  let activeWorld='world-one',update,approve=false,confirmWait=null;
  const f=fixture({
    // This substitutes for the native confirm only. Production manager must ask it.
    confirm:()=>confirmWait?new Promise(resolve=>{confirmWait.resolve=resolve;}):approve,
    deviceResponses:[json(200,authorize),json(400,pending),json(200,granted),json(200,authorize)]
  });
  f.change({worldId:activeWorld});
  t.after(()=>f.manager.clear());
  const calls=[],results=[];
  const call=async(name,...args)=>{
    calls.push({name,args,world:activeWorld});
    if(name==='summary')return {worldId:activeWorld,worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused:true};
    if(name==='displayGet')return {prefs:{desktopPins:[]},gpu:{drawing:true}};
    if(name==='harnessState')return {agents:[],tasks:[],projects:[],approvals:[],plugins:{}};
    if(Object.hasOwn(f.a,name)){
      const result=await f.a[name](...args);
      safe(result);results.push(result);return result;
    }
    throw Error('Unavailable fixture capability: '+name);
  };
  window.mall={call,scopedCall:async(worldId,...args)=>{
    assert.equal(worldId,activeWorld);return call(...args);
  },onUpdate(fn){update=fn;},onHarness(){}};
  await import('../src/ui/app.mjs?broadcast-bridge-e2e');
  const panel=document.getElementById('panel');
  const btn=label=>[...panel.querySelectorAll('button')].find(b=>b.textContent===label);
  const field=label=>panel.querySelector('[aria-label="'+label+'"]');
  const until=async fn=>{
    for(let i=0;i<400;i++){const value=fn();if(value)return value;await new Promise(r=>setTimeout(r,5));}
    assert.fail(panel.textContent);
  };
  const back=()=>[...panel.querySelectorAll('button')].find(x=>x.textContent.startsWith('Back to ')).click();
  const broadcasts=()=>calls.filter(x=>x.name.startsWith('broadcastTwitch'));
  const fill=()=>{
    for(const [label,value] of [['Public Twitch client ID',SELECT.clientId],['Twitch broadcaster numeric ID',SELECT.broadcasterId],['Twitch read-as numeric user ID',SELECT.readAsUserId]]){
      const input=field(label);input.value=value;input.dispatchEvent(new window.Event('input'));
    }
    const consent=field('Request read-only Twitch device authorization');consent.checked=true;consent.dispatchEvent(new window.Event('change'));
  };
  const open=async()=>{(await until(()=>btn('Broadcast District'))).click();await until(()=>field('Broadcast District'));};
  const cleanDom=()=>{for(const secret of [DEVICE,ACCESS,REFRESH])assert.equal(panel.outerHTML.includes(secret),false);};
  await open();
  assert.equal(broadcasts().length,0);assert.equal(f.confirms(),0);assert.equal(f.dc.calls.length,0);
  assert.equal(btn('Request Twitch device authorization').disabled,true);
  fill();assert.equal(f.dc.calls.length,0);assert.equal(f.confirms(),0);
  btn('Request Twitch device authorization').click();await until(()=>panel.textContent.includes('Authorization cancelled'));
  assert.equal(f.confirms(),1);assert.equal(f.dc.calls.length,0);assert.equal(f.sockets.length,0);
  approve=true;fill();btn('Request Twitch device authorization').click();
  await until(()=>panel.textContent.includes('User code: '+CODE));
  const ticket=f.a.broadcastTwitchStatus().ticket;
  assert.match(panel.textContent,/https:\/\/www\.twitch\.tv\/activate/);
  assert.equal(panel.querySelector('a'),null);cleanDom();
  assert.equal(f.dc.calls.length,1);assert.equal(f.http.calls.length,0);assert.equal(f.sockets.length,0);
  btn('Check authorization').click();await until(()=>!btn('Check authorization').disabled);
  assert.equal(f.dc.calls.length,1);
  f.advance(5000);btn('Check authorization').click();await until(()=>!btn('Check authorization').disabled);
  assert.equal(f.dc.calls.length,2);
  f.advance(5000);btn('Check authorization').click();await until(()=>f.sockets.length===1);
  await until(()=>!btn('Refresh connection status').disabled);
  assert.equal(f.http.calls[0].options.path,'/oauth2/validate');
  f.sockets[0].emit('message',f.welcome(),false);await flush();
  assert.equal(f.a.broadcastTwitchStatus().state,'receiving');
  btn('Refresh connection status').click();await until(()=>panel.textContent.includes('Receiving Twitch chat'));
  assert.doesNotMatch(panel.textContent,new RegExp(CODE));cleanDom();
  f.sockets[0].emit('message',f.event('<img src=x onerror=alert(1)> !lights'),false);
  assert.equal(f.a.broadcastTwitchStatus().queuedEvents,1);
  assert.doesNotMatch(panel.textContent,/<img src=x/);
  btn('Read buffered Twitch messages').click();await until(()=>panel.textContent.includes('<img src=x onerror=alert(1)> !lights'));
  assert.equal(field('Twitch received text').querySelector('img'),null);cleanDom();
  assert.equal(f.a.broadcastTwitchStatus().queuedEvents,0);
  assert.deepEqual(broadcasts().filter(x=>['broadcastTwitchPoll','broadcastTwitchDrain'].includes(x.name)).map(x=>x.args),[[ticket],[ticket],[ticket],[ticket]]);
  btn('Stop Twitch session').click();await until(()=>panel.textContent.includes('Stopped.'));
  assert.equal(f.sockets[0].closed,1);assert.equal(f.intervals.size,0);assert.doesNotMatch(panel.textContent,/<img src=x/);
  assert.deepEqual(broadcasts().filter(x=>x.name==='broadcastTwitchStop').map(x=>x.args),[[ticket]]);
  // A pending native-consent substitute in the old world may resolve after
  // navigation. Its generation is invalidated before that reply can start work.
  back();await open();fill();confirmWait={};
  btn('Request Twitch device authorization').click();await until(()=>confirmWait.resolve);
  const stale=f.a.broadcastTwitchStatus().ticket;assert.notEqual(stale,ticket);
  activeWorld='world-two';f.change({worldId:activeWorld,instance:{}});
  f.manager.clear();await update();confirmWait.resolve(true);await flush();
  assert.equal(f.a.broadcastTwitchStatus().state,'idle');assert.equal(f.dc.calls.length,3);
  assert.equal(field('Broadcast District'),null);assert.doesNotMatch(panel.textContent,new RegExp(CODE));
  assert.ok(!broadcasts().some(x=>x.world==='world-two'));
  confirmWait=null;await open();fill();btn('Request Twitch device authorization').click();
  await until(()=>panel.textContent.includes('User code: '+CODE));
  const fresh=f.a.broadcastTwitchStatus().ticket;assert.notEqual(fresh,stale);
  assert.throws(()=>f.a.broadcastTwitchStop(stale));assert.throws(()=>f.a.broadcastTwitchDrain(stale));
  assert.equal(f.a.broadcastTwitchStatus().ticket,fresh);
  back();await until(()=>f.a.broadcastTwitchStatus().state==='stopped');
  assert.deepEqual(broadcasts().filter(x=>x.world==='world-two'&&x.name==='broadcastTwitchStop').map(x=>x.args),[[fresh]]);
  cleanDom();safe(calls);safe(results);
  assert.equal(f.sockets.length,1);assert.equal(f.dc.calls.length,4);
});
