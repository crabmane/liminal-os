'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {createTwitchHttps,LIMITS}=require('../src/core/twitch-https-reader');
const {SUBSCRIBE,SCOPE,TYPE,VERSION,createTwitchReader}=require('../src/core/twitch-eventsub-reader');
const config={enabled:true,clientId:'LocalFixtureClient123',broadcasterId:'12345',readAsUserId:'67890'};
const TOKEN='fixture-token-not-a-real-secret-123456789';
const NOW=Date.parse('2026-12-25T10:00:00Z'),validateData={client_id:config.clientId,user_id:config.readAsUserId,scopes:[SCOPE,'extra-scope'],expires_in:3600,extra:'ignored'};
const body={type:TYPE,version:VERSION,condition:{broadcaster_user_id:config.broadcasterId,user_id:config.readAsUserId},transport:{method:'websocket',session_id:'socket-A'}};
const input={generation:1,url:SUBSCRIBE,method:'POST',requiredScope:SCOPE,body};
const subData={data:[{id:'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',status:'enabled',...body,privateExtra:'ignored'}]};
const json=(status,data,headers={})=>({status,headers:{'content-type':'application/json',...headers},chunks:[Buffer.from(JSON.stringify(data))]});
// Synthetic request recorder: no actual DNS/socket/API. It behaves like a
// chunked HTTPS response with delayed callbacks and cancellation.
function fixture(responses,deps={}){
 const calls=[],requests=[],streams=[];
 const request=(options,onResponse)=>{
   const req=new EventEmitter();requests.push(req);req.destroyed=false;
   req.destroy=()=>{req.destroyed=true;queueMicrotask(()=>req.emit('error',Error('private transport failure')));};
   req.end=payload=>{
     calls.push({options,payload});const spec=responses.shift();
     if(!spec||spec.hold)return;
     queueMicrotask(()=>{
       const r=new EventEmitter();r.statusCode=spec.status;r.headers=spec.headers;r.destroyed=false;r.destroy=()=>{r.destroyed=true;};streams.push(r);
       onResponse(r);
       for(const chunk of spec.chunks??[]){if(r.destroyed)break;r.emit('data',chunk);}
       if(!r.destroyed)r.emit(spec.abort?'aborted':'end');
     });
   };
   return req;
 };
 const helper=createTwitchHttps(config,{request,now:()=>NOW,...deps});
 return {helper,calls,requests,streams};
}
test('default disabled, invalid config/token never contacts injected transport',async()=>{
 let called=0;const helper=createTwitchHttps({enabled:false},{request:()=>called++});
 await assert.rejects(helper.validate(TOKEN));await assert.rejects(helper.subscribe(TOKEN,input));assert.equal(called,0);
 for(const c of [{...config,clientId:'x\n'},{...config,readAsUserId:'../user'},{...config,token:TOKEN}])assert.throws(()=>createTwitchHttps(c));
 const f=fixture([]);for(const token of ['',null,'x'.repeat(2049),'Authorization: Bearer '+TOKEN,TOKEN+'\r\n'])await assert.rejects(f.helper.validate(token));assert.equal(f.calls.length,0);
});
test('fixed official validation request binds expected client ID and user ID and projects only read scope; no credentials or extra response',async()=>{
 const f=fixture([json(200,validateData)]),a=await f.helper.validate(TOKEN);
 assert.deepEqual(a,{kind:'validated-user-token',userId:config.readAsUserId,scopes:[SCOPE],validatedAtMs:NOW,expiresAtMs:NOW+3600000});
 const r=f.calls[0];assert.equal(r.options.hostname,'id.twitch.tv');assert.equal(r.options.path,'/oauth2/validate');assert.equal(r.options.method,'GET');assert.equal(r.options.headers.Authorization,'OAuth '+TOKEN);assert.equal(r.payload,undefined);
 assert.equal(r.options.rejectUnauthorized,true);assert.equal(r.options.agent,false);assert.equal(r.options.maxHeaderSize,LIMITS.headerBytes);assert.equal(JSON.stringify(a).includes(TOKEN),false);
});
test('token validation wrong client/user/scope/expiry/refusal cannot POST',async()=>{
 for(const data of [{...validateData,client_id:'other'},{...validateData,user_id:'999'},{...validateData,scopes:['user:write:chat']},{...validateData,expires_in:0},{...validateData,expires_in:1.25},{...validateData,expires_in:31536001}]){
   const f=fixture([json(200,data)]);await assert.rejects(f.helper.subscribe(TOKEN,input));assert.equal(f.calls.length,1);
 }
 const f=fixture([json(401,{message:TOKEN})]);await assert.rejects(f.helper.validate(TOKEN),e=>!e.message.includes(TOKEN));
});
test('fixed Helix POST first validates same supplied token; projects only matching subscription; controller accepts projection',async()=>{
 const f=fixture([json(200,validateData),json(202,subData)]),r=await f.helper.subscribe(TOKEN,input);
 assert.equal(f.calls.length,2);assert.equal(f.calls[0].options.headers.Authorization,'OAuth '+TOKEN);
 const post=f.calls[1];assert.equal(post.options.hostname,'api.twitch.tv');assert.equal(post.options.path,'/helix/eventsub/subscriptions');assert.equal(post.options.method,'POST');
 assert.equal(post.options.headers.Authorization,'Bearer '+TOKEN);assert.equal(post.options.headers['Client-Id'],config.clientId);assert.deepEqual(JSON.parse(post.payload.toString()),body);
 assert.equal(r.generation,1);assert.equal(r.httpStatus,202);assert.equal(r.body.includes('privateExtra'),false);assert.equal(r.body.includes(TOKEN),false);
 let actual;const reader=createTwitchReader({enabled:true,broadcasterId:config.broadcasterId,readAsUserId:config.readAsUserId,localSessionId:'local-fixture'},{open(){},subscribe:x=>actual=x,close(){}},{wallNow:()=>NOW,elapsedNow:()=>1000});
 reader.start({kind:'validated-user-token',userId:config.readAsUserId,scopes:[SCOPE],validatedAtMs:NOW,expiresAtMs:NOW+3600000});
 reader.receive(1,JSON.stringify({metadata:{message_id:'welcome-1',message_type:'session_welcome',message_timestamp:new Date(NOW).toISOString()},payload:{session:{id:'socket-A',status:'connected',reconnect_url:null,keepalive_timeout_seconds:10,connected_at:new Date(NOW).toISOString()}}}));
 assert.deepEqual(actual,input);assert.equal(reader.subscriptionResult(r.generation,r.httpStatus,r.body).status,'receiving');
});
test('arbitrary endpoint, method, scope, body/identity/transport or token in session are refused before any request',async()=>{
 for(const x of [{...input,url:'https://evil.test'},{...input,method:'GET'},{...input,requiredScope:'user:write:chat'},{...input,authorization:TOKEN},{...input,body:{...body,type:'channel.chat.notification'}},{...input,body:{...body,condition:{...body.condition,user_id:'999'}}},{...input,body:{...body,transport:{method:'websocket',session_id:TOKEN}}},{...input,body:{...body,transport:{method:'webhook',callback:'https://evil.test'}}}]){
   const f=fixture([]);await assert.rejects(f.helper.subscribe(TOKEN,x));assert.equal(f.calls.length,0);
 }
});
test('redirect, encoded/oversize/invalid UTF8 and aborted responses fail without redirect or credential leakage',async()=>{
 for(const x of [json(302,{}, {location:'https://evil.test'}),json(200,validateData,{'content-encoding':'gzip'}),json(200,validateData,{'content-length':String(LIMITS.responseBytes+1)}),{status:200,headers:{'content-type':'application/json'},chunks:[Buffer.alloc(LIMITS.responseBytes),Buffer.from('x')]},{status:200,headers:{'content-type':'application/json'},chunks:[Buffer.from([0xff])]},{...json(200,validateData),abort:true},json(200,validateData,{'content-length':'1'})]){
   const f=fixture([x]);await assert.rejects(f.helper.validate(TOKEN),e=>!e.message.includes(TOKEN));assert.equal(f.calls.length,1);
 }
});
test('foreign successful subscription refused, non-success safe fixed response and no raw data',async()=>{
 for(const s of [{...subData.data[0],id:'not-uuid'},{...subData.data[0],condition:{...body.condition,broadcaster_user_id:'999'}},{...subData.data[0],transport:{method:'websocket',session_id:'foreign'}}]){
   const f=fixture([json(200,validateData),json(202,{data:[s]})]);await assert.rejects(f.helper.subscribe(TOKEN,input));
 }
 const f=fixture([json(200,validateData),json(403,{message:TOKEN})]);assert.deepEqual(await f.helper.subscribe(TOKEN,input),{generation:1,httpStatus:403,body:'{}'});
});
test('single flight and terminal stop cancel active request and refuse later work',async()=>{
 const f=fixture([{hold:true}]),pending=f.helper.validate(TOKEN);
 assert.equal(f.helper.status().busy,true);await assert.rejects(f.helper.subscribe(TOKEN,input));f.helper.stop();await assert.rejects(pending);assert.equal(f.requests[0].destroyed,true);assert.equal(f.helper.status().stopped,true);assert.equal(f.helper.status().busy,false);await assert.rejects(f.helper.validate(TOKEN));assert.equal(f.calls.length,1);
});

test('one absolute operation deadline covers both validation and subscription; timeout destroys active request',async()=>{
 let fire,scheduled=0,cleared=0;const f=fixture([json(200,validateData),{hold:true}],{setTimer(fn,ms){scheduled++;assert.equal(ms,LIMITS.timeoutMs);fire=fn;return 1;},clearTimer(handle){assert.equal(handle,1);cleared++;}});
 const p=f.helper.subscribe(TOKEN,input);while(f.calls.length<2)await new Promise(r=>setImmediate(r));assert.equal(scheduled,1);fire();await assert.rejects(p);assert.equal(f.requests[1].destroyed,true);assert.equal(cleared,1);assert.equal(f.helper.status().busy,false);
});

test('credential correlation in selected identifiers or derived same-token session refuses before any HTTPS request',async()=>{
 let calls=0;const clientToken='FixtureClientToken1234567890';const correlated=createTwitchHttps({...config,clientId:clientToken},{request:()=>{calls++;}});await assert.rejects(correlated.validate(clientToken));assert.equal(calls,0);
 const numeric='1234567890123456';const channel=createTwitchHttps({...config,broadcasterId:numeric},{request:()=>{calls++;}});await assert.rejects(channel.validate(numeric));assert.equal(calls,0);
 const fixedUrlToken='api.twitch.tv';const f=fixture([]);await assert.rejects(f.helper.validate(fixedUrlToken));assert.equal(f.calls.length,0);
});
