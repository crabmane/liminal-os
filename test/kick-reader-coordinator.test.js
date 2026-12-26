'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {Readable,PassThrough}=require('node:stream'),{generateKeyPairSync,sign,constants}=require('node:crypto');
const http=require('node:http');
const {performance}=require('node:perf_hooks');
const {createKickReaderCoordinator}=require('../src/core/kick-reader-coordinator');
const {HOST}=require('../src/core/kick-relay-http');
const AT=Date.parse('2026-12-25T09:00:00Z'),ID='01JXXXXXXXXXXXXXXXXXXXXXXX',APP='01JAAAAAAAAAAAAAAAAAAAAAAA',SUB='01JYYYYYYYYYYYYYYYYYYYYYYY',BEARER='fixture-app-token-abcdefghijklmnopqrstuvwxyz',SECRET='fixture-registered-secret-0123456789';
const config={enabled:true,ownerId:'local-owner',routeId:'relay-1',clientId:ID,clientSecret:SECRET,appId:APP,broadcasterId:42,channelSlug:'chosen-channel',sessionId:'local-session'};
const pair=generateKeyPairSync('rsa',{modulusLength:2048}),pem=pair.publicKey.export({format:'pem',type:'spki'});
const token={access_token:BEARER,token_type:'Bearer',expires_in:3600};
const attestation=(extra={})=>({data:{active:true,client_id:ID,token_type:'app',scope:'',exp:Math.floor(AT/1000)+3600,...extra},message:'OK'});
const row={id:SUB,app_id:APP,broadcaster_user_id:42,event:'chat.message.sent',method:'webhook',version:1};
const listed=(rows=[])=>({data:rows,message:'OK'});
const created={data:[{name:'chat.message.sent',version:1,subscription_id:SUB}],message:'OK'};
const response=(data,status=200)=>({status,bytes:data===undefined?Buffer.alloc(0):Buffer.from(JSON.stringify(data))});
function wire(plans){
 const calls=[],requests=[];
 function request(options,callback){
   const req=new EventEmitter();requests.push(req);req.destroyed=false;req.destroy=()=>{req.destroyed=true;queueMicrotask(()=>req.emit('error',Error(SECRET)));};
   req.deliver=p=>queueMicrotask(()=>{
     const bytes=p.bytes,res=Readable.from(bytes.length?[bytes.subarray(0,9),bytes.subarray(9)]:[]);
     res.statusCode=p.status;res.rawHeaders=['Content-Type','application/json','Content-Length',String(bytes.length)];callback(res);
   });
   req.end=body=>{calls.push({options,body:body?Buffer.from(body):null});const p=plans.shift();assert.ok(p,'Unexpected request');if(!p.hold)req.deliver(p);};
   return req;
 }return {calls,requests,request};
}
class FakeSocket extends EventEmitter{
 constructor(){super();Object.assign(this,{remoteAddress:HOST,localAddress:HOST,localPort:49152,destroyed:false});}
 destroy(){if(!this.destroyed){this.destroyed=true;this.emit('close');}}
 end(_v,cb){cb?.();}
}
class FakeServer extends EventEmitter{
 constructor(o,receive){super();this.opts=o;this.receive=receive;this.listening=false;this.closes=0;}
 listen(o){this.bound=o;queueMicrotask(()=>{this.listening=true;this.emit('listening');});}
 address(){return this.listening?{address:HOST,port:49152,family:'IPv4'}:null;}
 close(cb){this.closes++;this.listening=false;cb?.();}
}
const createPlans=()=>[response(attestation()),response(listed()),response(created),response(listed([row]))];
const cleanupPlans=()=>[response(attestation()),response(listed([row])),response(undefined,204)];
function fixture(options={}){
 let now=AT,mono=1000,server;
 const auth=wire(options.auth??[response(token),response(attestation())]),key=wire(options.key??[response({data:{public_key:pem},message:'OK'})]),subscriptions=wire(options.subs??[...createPlans(),...cleanupPlans()]);
 const relayDeps=options.real?{}:{serverFactory:(o,r)=>{server=new FakeServer(o,r);if(options.holdBind)server.listen=()=>{};return server;}};
 const helper=createKickReaderCoordinator(options.config??config,{now:()=>now,monotonic:()=>mono,sessionMs:options.sessionMs??900000,authDeps:{request:auth.request},keyDeps:{request:key.request},subscriptionDeps:{request:subscriptions.request},relayDeps});
 return {helper,auth,key,subscriptions,get server(){return server;},tick(ms){now+=ms;mono+=ms;}};
}
const prepare=f=>f.helper.prepare({approved:true});
const consent=p=>({approved:true,ticket:p.ticket,localUrl:p.localUrl,forwardingConfirmed:true,cleanupApproved:true});
const fail=e=>e.message==='Kick reader operation failed or was refused.';
const safe=v=>{const s=JSON.stringify(v);for(const x of [BEARER,SECRET,ID,APP,SUB])assert.ok(!s.includes(x));};
async function until(fn){for(let i=0;i<300;i++){if(fn())return;await new Promise(r=>setTimeout(r,2));}assert.fail('fixture timeout');}
function event(port,n=1,text='verified fixture chat',subscription=SUB){
 const delivery='01J'+String(n).padStart(23,'0'),stamp=new Date(AT).toISOString();
 const raw=Buffer.from(JSON.stringify({message_id:'msg-'+n,broadcaster:{user_id:42,channel_slug:'chosen-channel'},sender:{user_id:7,is_anonymous:false},content:text,created_at:stamp}));
 const signature=sign('sha256',Buffer.concat([Buffer.from(delivery+'.'+stamp+'.'),raw]),{key:pair.privateKey,padding:constants.RSA_PKCS1_PADDING}).toString('base64');
 return {raw,headers:['Host',HOST+':'+port,'Content-Type','application/json','Content-Length',String(raw.length),'Kick-Event-Message-Id',delivery,'Kick-Event-Subscription-Id',subscription,'Kick-Event-Signature',signature,'Kick-Event-Message-Timestamp',stamp,'Kick-Event-Type','chat.message.sent','Kick-Event-Version','1']};
}
function fakeRequest(server,d,{socket=new FakeSocket(),connect=true,url='/kick/relay-1'}={}){
 if(connect)server.emit('connection',socket);const req=new PassThrough(),res=new EventEmitter();
 Object.assign(req,{socket,method:'POST',url,httpVersion:'1.1',rawHeaders:d.headers,rawTrailers:[],complete:false});
 let resolve;const done=new Promise(r=>resolve=r);
 Object.assign(res,{socket,destroyed:socket.destroyed,writableEnded:false,setHeader(){},end(value){assert.equal(value,undefined);this.writableEnded=true;resolve(this.statusCode);socket.destroy();}});
 server.receive(req,res);req.complete=true;req.end(d.raw);
 return {done,socket};
}
test('disabled and exact separate forwarding/cleanup consent: preparation only binds inert loopback and uses no subscription operation',async()=>{
 const off=createKickReaderCoordinator();await assert.rejects(off.prepare({approved:true}),fail);assert.deepEqual(off.drain('local-owner'),[]);
 assert.throws(()=>createKickReaderCoordinator({...config,clientSecret:'remoteCleanupFailed'}),fail);
 const f=fixture();await assert.rejects(f.helper.prepare({}),fail);assert.equal(f.auth.calls.length,0);
 const p=await prepare(f);assert.equal(p.status,'prepared');assert.match(p.localUrl,/^http:\/\/127\.0\.0\.1:49152\/kick\/relay-1$/);safe(p);
 assert.equal(f.auth.calls.length,2);assert.equal(f.key.calls.length,1);assert.equal(f.subscriptions.calls.length,0);safe(f.helper.status());
 assert.equal(f.helper.status().state,'prepared');assert.equal(await fakeRequest(f.server,event(49152)).done,400);assert.deepEqual(f.helper.drain('local-owner'),[]);
 for(const bad of [{...consent(p),ticket:'wrong'},{...consent(p),localUrl:'http://0.0.0.0:49152/kick/relay-1'},{...consent(p),forwardingConfirmed:false},{...consent(p),cleanupApproved:false},{...consent(p),publicUrl:'https://external.invalid'}])await assert.rejects(f.helper.subscribe(bad),fail);
 assert.equal(f.subscriptions.calls.length,0);await f.helper.stop();assert.equal(f.helper.status().localListenerOpen,false);await assert.rejects(f.helper.subscribe(consent(p)),fail);
});
test('verified exact subscription activates once; no pre-activation connection can revive; actual signed events only and exact cleanup',async()=>{
 const f=fixture(),p=await prepare(f),old=new FakeSocket();f.server.emit('connection',old);
 assert.deepEqual(await f.helper.subscribe(consent(p)),{status:'awaiting-delivery'});assert.equal(old.destroyed,true);
 assert.equal(f.subscriptions.calls.length,4);assert.deepEqual(JSON.parse(f.subscriptions.calls[2].body),{broadcaster_user_id:42,events:[{name:'chat.message.sent',version:1}],method:'webhook'});
 assert.equal(f.helper.status().state,'awaiting-delivery');await assert.rejects(f.helper.subscribe(consent(p)),fail);
 assert.equal(await fakeRequest(f.server,event(49152,2,'foreign','01JZZZZZZZZZZZZZZZZZZZZZZZ')).done,400);
 assert.equal(await fakeRequest(f.server,event(49152,3,'!lights '+BEARER)).done,204);
 assert.equal(await fakeRequest(f.server,event(49152,4,'encoded '+Array.from(SECRET,x=>'%25'+x.charCodeAt(0).toString(16)).join(''))).done,204);
 assert.deepEqual(f.helper.drain('local-owner'),[]);assert.equal(f.helper.status().state,'awaiting-delivery');
 const d=event(49152,5);assert.equal(await fakeRequest(f.server,d).done,204);assert.equal(await fakeRequest(f.server,d).done,400);
 assert.deepEqual(f.helper.drain('other-owner'),[]);assert.deepEqual(f.helper.drain('local-owner'),[{platform:'kick',receivedAtMs:AT,text:'verified fixture chat'}]);
 assert.equal(f.helper.status().state,'receiving');safe(f.helper.status());
 const stopped=await f.helper.stop();assert.deepEqual(stopped,{state:'stopped',localListenerOpen:false,localCleanupPending:false,localCleanupFailed:false,remoteCleanupPending:false,remoteCleanupFailed:false});
 assert.equal(f.subscriptions.calls.length,7);assert.equal(f.subscriptions.calls[6].options.method,'DELETE');assert.equal(f.subscriptions.calls[6].options.path,'/public/v1/events/subscriptions?id='+SUB);
 assert.deepEqual(f.helper.drain('local-owner'),[]);await f.helper.stop();assert.equal(f.subscriptions.calls.length,7);
});
test('stop during auth/key/bind cancels local preparation; no late revival or provider subscription',async()=>{
 for(const opts of [{auth:[{hold:true}]},{key:[{hold:true}]},{holdBind:true}]){
   const f=fixture(opts),running=prepare(f);
   await until(()=>opts.auth?f.auth.calls.length:opts.key?f.key.calls.length:!!f.server);
   await f.helper.stop();await assert.rejects(running,fail);
   if(opts.auth)f.auth.requests[0].deliver(response(token));
   if(opts.key)f.key.requests[0].deliver(response({data:{public_key:pem}}));
   if(opts.holdBind){assert.equal(f.helper.status().localCleanupPending,true);f.server.listening=true;f.server.emit('listening');}
   await new Promise(r=>setImmediate(r));assert.equal(f.helper.status().state,'stopped');assert.equal(f.helper.status().localCleanupPending,false);assert.equal(f.subscriptions.calls.length,0);
   await assert.rejects(prepare(f),fail);
 }
});
test('stop during subscription preflight never mutates; stop after ambiguous creation is sticky and never retries/guesses cleanup',async()=>{
 const pre=fixture({subs:[{hold:true}]}),a=await prepare(pre),waiting=pre.helper.subscribe(consent(a));
 await until(()=>pre.subscriptions.calls.length===1);await pre.helper.stop();await assert.rejects(waiting,fail);
 pre.subscriptions.requests[0].deliver(response(attestation()));assert.equal(pre.helper.status().remoteCleanupFailed,false);assert.equal(pre.subscriptions.calls.length,1);
 const pending=fixture({subs:[response(attestation()),response(listed()),{hold:true}]}),b=await prepare(pending),mutating=pending.helper.subscribe(consent(b));
 await until(()=>pending.subscriptions.calls.length===3);await pending.helper.stop();await assert.rejects(mutating,fail);
 pending.subscriptions.requests[2].deliver(response(created));await new Promise(r=>setImmediate(r));
 assert.equal(pending.helper.status().remoteCleanupFailed,true);assert.equal(pending.helper.status().localListenerOpen,false);assert.equal(pending.subscriptions.calls.length,3);assert.deepEqual(pending.helper.drain('local-owner'),[]);
 await pending.helper.stop();assert.equal(pending.subscriptions.calls.length,3);
});
test('unknown verification, failed deletion and expired token are truthful sticky manual cleanup, local disabled',async()=>{
 const cases=[
   {plans:[response(attestation()),response(listed()),response(created),response(listed())],subscribeFails:true},
   {plans:[...createPlans(),response(attestation()),response(listed([row])),response(undefined,500)]},
   {plans:createPlans(),expire:true}
 ];
 for(const c of cases){const f=fixture({subs:c.plans}),p=await prepare(f);if(c.subscribeFails)await assert.rejects(f.helper.subscribe(consent(p)),fail);
   else{await f.helper.subscribe(consent(p));if(c.expire){f.tick(3600001);assert.equal(f.helper.status().state,'expired');}await f.helper.stop();}
   const status=f.helper.status();assert.equal(status.remoteCleanupFailed,true);assert.equal(status.localListenerOpen,false);safe(status);assert.deepEqual(f.helper.drain('local-owner'),[]);
   const n=f.subscriptions.calls.length;await f.helper.stop();assert.equal(f.subscriptions.calls.length,n);if(c.expire||c.subscribeFails)assert.ok(!f.subscriptions.calls.some(r=>r.options.method==='DELETE'));
 }
});
test('local shutdown failure remains sticky even if approved remote cleanup succeeds; session timeout uses only the still-valid original token',async()=>{
 const f=fixture(),p=await prepare(f);await f.helper.subscribe(consent(p));
 f.server.close=()=>{throw Error(SECRET);};
 const ended=await f.helper.stop();assert.equal(ended.localCleanupFailed,true);assert.equal(ended.localCleanupPending,true);assert.equal(ended.localListenerOpen,true);assert.equal(ended.remoteCleanupFailed,false);safe(ended);
 assert.deepEqual(f.helper.drain('local-owner'),[]);assert.equal(f.subscriptions.calls.length,7);
 const g=fixture({sessionMs:30000}),q=await prepare(g);await g.helper.subscribe(consent(q));g.tick(30001);
 assert.equal(g.helper.status().state,'expired');const expired=await g.helper.stop();assert.equal(expired.remoteCleanupFailed,false);assert.equal(expired.remoteCleanupPending,false);assert.equal(g.subscriptions.calls.length,7);
 const h=fixture(),r=await prepare(h);await h.helper.subscribe(consent(r));h.server.listening=false;
 assert.equal(h.helper.status().state,'failed');assert.deepEqual(h.helper.drain('local-owner'),[]);await h.helper.stop();
});
test('full 128-row signed maximum-size queue drains all ordinary text; measure actual guard path',async t=>{
 const f=fixture(),p=await prepare(f);await f.helper.subscribe(consent(p));t.after(()=>f.helper.stop());
 const long='ordinary signed fixture '.repeat(21).slice(0,496);assert.equal(long.length,496);
 for(let i=0;i<128;i++)assert.equal(await fakeRequest(f.server,event(49152,1000+i,long)).done,204);
 const started=performance.now(),rows=f.helper.drain('local-owner'),elapsed=performance.now()-started;
 assert.equal(rows.length,128);assert.ok(rows.every(r=>r.text===long));t.diagnostic('full 128 x 496-char signed rows drain: '+elapsed.toFixed(2)+' ms');
});
test('exact raw/mixed/double reflection and cross-queue collision budget fail closed without suppressing noncandidate text',async t=>{
 const f=fixture(),p=await prepare(f);await f.helper.subscribe(consent(p));t.after(()=>f.helper.stop());
 for(const [i,text] of [SECRET,SECRET.replace('-','%2d').replace('s','%73'),SECRET.replace('-','%2D'),SECRET.replace('f','%2566')].entries())
   assert.equal(await fakeRequest(f.server,event(49152,1500+i,text)).done,204);
 assert.deepEqual(f.helper.drain('local-owner'),[]);
 // The BASE=257 polynomial collides for AB and @ + (B+257). Each
 // synthetic signed row is below the per-message length bound; one
 // confirmation budget must cover the complete 128-row drain.
 const raw='AB'+'x'.repeat(14),collision='@'+String.fromCharCode(66+257)+'x'.repeat(14);
 const g=fixture({config:{...config,clientSecret:raw}}),q=await prepare(g);await g.helper.subscribe(consent(q));t.after(()=>g.helper.stop());
 for(let i=0;i<126;i++)assert.equal(await fakeRequest(g.server,event(49152,1600+i,'collision '+i+' '+collision)).done,204);
 assert.equal(await fakeRequest(g.server,event(49152,1800,raw)).done,204);
 assert.equal(await fakeRequest(g.server,event(49152,1801,'ordinary noncandidate')).done,204);
 const started=performance.now(),rows=g.helper.drain('local-owner');t.diagnostic('128-row collision-heavy signed queue drain: '+(performance.now()-started).toFixed(2)+' ms');assert.equal(rows.length,65);assert.equal(rows.at(-1).text,'ordinary noncandidate');assert.ok(!rows.some(r=>r.text.includes(raw)));
 assert.equal(rows.filter(r=>r.text.includes(collision)).length,64);
 await g.helper.stop();assert.deepEqual(g.helper.drain('local-owner'),[]);
});
test('private subscription ID and staged route/ticket never pass privileged event drain as reflected text',async t=>{
 const f=fixture(),p=await prepare(f);await f.helper.subscribe(consent(p));t.after(()=>f.helper.stop());
 const encodedId=SUB.replace('Y','%2559'),encodedUrl=p.localUrl.replace(':','%3a'),encodedTicket='%25'+p.ticket.charCodeAt(0).toString(16)+p.ticket.slice(1);
 for(const [i,text] of [SUB,encodedId,p.localUrl,encodedUrl,p.ticket,encodedTicket].entries())
   assert.equal(await fakeRequest(f.server,event(49152,2200+i,'fixture '+text)).done,204);
 assert.deepEqual(f.helper.drain('local-owner'),[]);assert.equal(f.helper.status().state,'awaiting-delivery');
 assert.equal(await fakeRequest(f.server,event(49152,2210,'ordinary literal')).done,204);
 assert.deepEqual(f.helper.drain('local-owner'),[{platform:'kick',receivedAtMs:AT,text:'ordinary literal'}]);
});
test('optional actual local TCP staged path: rejects signed message before activation, accepts only after verified receipt, shuts down cleanly',{skip:process.env.LIMINAL_TEST_LOOPBACK!=='1'},async t=>{
 const f=fixture({real:true});t.after(()=>f.helper.stop());const p=await prepare(f),port=Number(new URL(p.localUrl).port),d=event(port,7);
 const send=d=>new Promise((resolve,reject)=>{const req=http.request({host:HOST,port,path:'/kick/relay-1',method:'POST',headers:d.headers,agent:false},res=>{const chunks=[];res.on('data',x=>chunks.push(x));res.on('end',()=>{assert.equal(Buffer.concat(chunks).length,0);resolve(res.statusCode);});});req.on('error',reject);req.end(d.raw);});
 assert.equal(await send(d),400);assert.deepEqual(f.helper.drain('local-owner'),[]);
 await f.helper.subscribe(consent(p));assert.equal(await send(d),204);assert.equal(await send(d),400);assert.equal(f.helper.drain('local-owner').length,1);
 await f.helper.stop();await until(()=>!f.helper.status().localCleanupPending);const s=f.helper.status();assert.equal(s.localListenerOpen,false);assert.equal(s.localCleanupFailed,false);assert.equal(s.remoteCleanupFailed,false);
});
