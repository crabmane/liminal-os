'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {createTwitchDeviceOAuth,DEVICE,TOKEN,SCOPE,GRANT,ACTIVATE,LIMITS}=require('../src/core/twitch-device-oauth');
const CLIENT='FixtureClientLocal1234',DEVICE_CODE='fake-local-device-code-12345678',USER_CODE='ABCDEF12',ACCESS='fake-local-bearer-65432100',REFRESH='fake-local-refresh-01020304';
const config={enabled:true,clientId:CLIENT};
const authorize={device_code:DEVICE_CODE,expires_in:1800,interval:5,user_code:USER_CODE,verification_uri:ACTIVATE+'?public=true&device-code='+USER_CODE};
const token={access_token:ACCESS,refresh_token:REFRESH,expires_in:14820,scope:[SCOPE],token_type:'bearer'};
const pending={status:400,message:'authorization_pending'};
const json=(status,data,headers={})=>({status,headers:{'content-type':'application/json',...headers},chunks:[Buffer.from(JSON.stringify(data))]});
function fixture(responses,deps={}){
 let wall=1800000000000,elapsed=1000;const calls=[],requests=[],accepted=[],streams=[];
 const request=(options,onResponse)=>{
  const req=new EventEmitter();req.destroyed=false;requests.push(req);
  req.destroy=()=>{req.destroyed=true;queueMicrotask(()=>req.emit('error',Error('private transport '+ACCESS)));};
  req.end=payload=>{calls.push({options,payload});const spec=responses.shift();if(!spec||spec.hold)return;
    queueMicrotask(()=>{const r=new EventEmitter();r.statusCode=spec.status;r.headers=spec.headers;r.destroyed=false;r.destroy=()=>{r.destroyed=true;};streams.push(r);onResponse(r);
      for(const chunk of spec.chunks??[]){if(r.destroyed)break;r.emit('data',chunk);}if(!r.destroyed)r.emit(spec.abort?'aborted':'end');});
  };return req;
 };
 const helper=createTwitchDeviceOAuth(config,{request,wallNow:()=>wall,elapsedNow:()=>elapsed,onToken:x=>accepted.push(x),...deps});
 return {helper,calls,requests,accepted,streams,tick(ms,both=true){elapsed+=ms;if(both)wall+=ms;},now:()=>wall};
}
const params=r=>Object.fromEntries(new URLSearchParams(r.payload.toString()));
const privateFailure=e=>e.message==='Twitch device authorization failed or was refused.'&&!e.message.includes(ACCESS);
test('disabled, explicit public client ID, no secret or arbitrary scope or URL',async()=>{
 let calls=0;const off=createTwitchDeviceOAuth({enabled:false},{request:()=>calls++});
 await assert.rejects(off.begin(),privateFailure);await assert.rejects(off.poll(),privateFailure);assert.equal(calls,0);
 for(const c of [{...config,clientSecret:'x'},{...config,scope:'user:write:chat'},{...config,url:'https://evil.invalid'},{...config,clientId:'x\n'}])assert.throws(()=>createTwitchDeviceOAuth(c,{onToken(){}}));
 assert.throws(()=>createTwitchDeviceOAuth(config));
});
test('real form request path, minimum interval, pending then privileged one-time bearer receipt',async()=>{
 const f=fixture([json(200,authorize),json(400,pending),json(200,token)]);
 assert.deepEqual(await f.helper.begin(),{status:'awaiting-authorization',verificationUri:ACTIVATE,userCode:USER_CODE});
 const d=f.calls[0];assert.deepEqual(params(d),{client_id:CLIENT,scopes:SCOPE});
 assert.equal(d.options.protocol,'https:');assert.equal(d.options.hostname,'id.twitch.tv');assert.equal(d.options.path,DEVICE);
 assert.equal(d.options.method,'POST');assert.equal(d.options.rejectUnauthorized,true);assert.equal(d.options.agent,false);
 assert.equal(d.options.headers['Content-Type'],'application/x-www-form-urlencoded');
 assert.deepEqual(await f.helper.poll(),{status:'awaiting-authorization'});assert.equal(f.calls.length,1);
 f.tick(4999);await f.helper.poll();assert.equal(f.calls.length,1);
 f.tick(1);assert.deepEqual(await f.helper.poll(),{status:'awaiting-authorization'});
 assert.equal(f.calls[1].options.path,TOKEN);assert.deepEqual(params(f.calls[1]),{client_id:CLIENT,scopes:SCOPE,device_code:DEVICE_CODE,grant_type:GRANT});
 f.tick(4999);await f.helper.poll();assert.equal(f.calls.length,2);
 f.tick(1);assert.deepEqual(await f.helper.poll(),{status:'authorized'});
 assert.deepEqual(f.accepted,[{accessToken:ACCESS,scope:SCOPE,expiresAtMs:f.now()+token.expires_in*1000}]);
 assert.deepEqual(f.helper.status(),{state:'authorized',busy:false});
 await assert.rejects(f.helper.poll());await assert.rejects(f.helper.begin());assert.equal(f.calls.length,3);
 assert.doesNotMatch(JSON.stringify(f.helper.status()),/fake-local|FixtureClient|ABCDEF12/);
});
test('URI, time, user-code and secret reflection rejected rather than displayed',async()=>{
 for(const data of [
   {...authorize,verification_uri:'https://www.twitch.tv.evil.invalid/activate'},
   {...authorize,verification_uri:'https://www.twitch.tv/activate#'+DEVICE_CODE},
   {...authorize,verification_uri:ACTIVATE+'?public=true&device-code=DIFFERENT'},
   {...authorize,verification_uri:ACTIVATE+'?public=true&device-code='+USER_CODE+'&extra=x'},
   {...authorize,verification_uri:'http://www.twitch.tv/activate'},
   {...authorize,user_code:'<script>'},{...authorize,device_code:DEVICE_CODE+USER_CODE},{...authorize,device_code:DEVICE_CODE+CLIENT},
   {...authorize,expires_in:0},{...authorize,expires_in:1801},{...authorize,interval:0},{...authorize,interval:121},
   {...authorize,access_token:ACCESS}
 ]){const f=fixture([json(200,data)]);await assert.rejects(f.helper.begin(),privateFailure);assert.equal(f.helper.status().state,'failed');assert.deepEqual(f.accepted,[]);}
});
test('broader scopes, wrong token kind, malformed expiry or credential reflection never reach trusted callback',async()=>{
 for(const data of [
   {...token,scope:[SCOPE,'user:write:chat']},{...token,scope:[]},{...token,scope:SCOPE},
   {...token,token_type:'mac'},{...token,expires_in:0},{...token,expires_in:LIMITS.tokenSeconds+1},
   {...token,access_token:DEVICE_CODE},{...token,access_token:ACCESS+CLIENT},{...token,access_token:ACCESS+USER_CODE},
   {...token,refresh_token:ACCESS},{...token,refresh_token:REFRESH+DEVICE_CODE},
   {...token,access_token:ACCESS+'\n'},{...token,username:'private'}
 ]){const f=fixture([json(200,authorize),json(200,data)]);await f.helper.begin();f.tick(5000);await assert.rejects(f.helper.poll(),privateFailure);assert.deepEqual(f.accepted,[]);}
 const f=fixture([json(200,authorize),json(400,{status:400,message:'invalid device code'})]);await f.helper.begin();f.tick(5000);await assert.rejects(f.helper.poll(),privateFailure);assert.equal(f.helper.status().state,'failed');
});
test('strict bounded streamed replies, no redirects, compressed bodies, duplicate JSON keys or reflected errors',async()=>{
 for(const reply of [
  json(302,authorize,{location:'https://evil.invalid'}),json(429,{message:ACCESS}),json(200,authorize,{'content-encoding':'gzip'}),
  json(200,authorize,{'content-length':'1'}),json(200,authorize,{'content-length':String(LIMITS.responseBytes+1)}),
  {status:200,headers:{'content-type':'application/json'},chunks:[Buffer.alloc(LIMITS.responseBytes),Buffer.from('x')]},
  {status:200,headers:{'content-type':'application/json'},chunks:[Buffer.from([0xff])]},
  {status:200,headers:{'content-type':'application/json'},chunks:[Buffer.from(JSON.stringify(authorize).replace(/"interval":5/,'"interval":5,"inter\\u0076al":6'))]},
  {...json(200,authorize),abort:true},json(400,{message:ACCESS})
 ]){const f=fixture([reply]);await assert.rejects(f.helper.begin(),privateFailure);assert.equal(f.calls.length,1);assert.deepEqual(f.accepted,[]);}
});
test('monotonic expiry despite frozen wall clock, conservative interval floor and rollback refusal',async()=>{
 const f=fixture([json(200,{...authorize,expires_in:10,interval:1}),json(400,pending)]);
 await f.helper.begin();f.tick(1000,false);await f.helper.poll();assert.equal(f.calls.length,1);
 f.tick(4000,false);await f.helper.poll();assert.equal(f.calls.length,2);
 f.tick(5000,false);assert.deepEqual(await f.helper.poll(),{status:'expired'});assert.equal(f.calls.length,2);
 const bad=fixture([json(200,authorize)]);await bad.helper.begin();bad.tick(-1);await assert.rejects(bad.helper.poll(),privateFailure);
});
test('single flight, timeout and stop cancel in-flight stream and refuse late replies',async()=>{
 let fire,cleared=0;
 const f=fixture([{hold:true}],{setTimer(fn,ms){fire=fn;assert.equal(ms,LIMITS.timeoutMs);return 1;},clearTimer(){cleared++;}});
 const task=f.helper.begin();assert.equal(f.helper.status().busy,true);await assert.rejects(f.helper.begin(),privateFailure);fire();
 await assert.rejects(task,privateFailure);assert.equal(cleared,1);assert.equal(f.requests[0].destroyed,true);
 const g=fixture([json(200,authorize),{hold:true}]);await g.helper.begin();g.tick(5000);const poll=g.helper.poll();await assert.rejects(g.helper.poll(),privateFailure);
 g.helper.stop();await assert.rejects(poll,privateFailure);assert.equal(g.requests[1].destroyed,true);assert.deepEqual(g.accepted,[]);assert.equal(g.helper.status().state,'stopped');
});

test('expiry timer clears an abandoned authorization and destroys a pending request',async()=>{
  const timers=new Map();let id=0;
  const f=fixture([json(200,{...authorize,expires_in:20}),{hold:true}],{
    setTimer(fn,ms){const key=++id;timers.set(key,{fn,ms});return key;},
    clearTimer(key){timers.delete(key);},
  });
  await f.helper.begin();const expires=[...timers.values()].find(x=>x.ms===20000);
  assert.ok(expires);f.tick(5000,false);const running=f.helper.poll();
  f.tick(15000,false);expires.fn();assert.deepEqual(await running,{status:'expired'});
  assert.equal(f.requests[1].destroyed,true);assert.equal(timers.size,0);
  assert.deepEqual(f.accepted,[]);await assert.rejects(f.helper.poll(),privateFailure);
});
