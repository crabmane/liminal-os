'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {EventEmitter}=require('node:events'),{Readable,PassThrough}=require('node:stream'),{generateKeyPairSync,sign,constants}=require('node:crypto');
const http=require('node:http');
const {performance}=require('node:perf_hooks');
const {createKickSession}=require('../src/desktop/kick-session');
const {createKickReaderCoordinator}=require('../src/core/kick-reader-coordinator');
const {SCHEMA}=require('../src/desktop/kick-config');
const AT=Date.parse('2026-12-25T09:00:00Z'),ID='01JXXXXXXXXXXXXXXXXXXXXXXX',APP='01JAAAAAAAAAAAAAAAAAAAAAAA',SUB='01JYYYYYYYYYYYYYYYYYYYYYYY',SECRET='fixture-local-secret-123456789',BEARER='fixture-app-token-abcdefghijklmnopqrstuvwxyz';
const input={broadcasterId:'42',channelSlug:'chosen-channel',routeId:'relay-1'};
const pair=generateKeyPairSync('rsa',{modulusLength:2048}),pem=pair.publicKey.export({format:'pem',type:'spki'});
const token={access_token:BEARER,token_type:'Bearer',expires_in:3600};
const attest={data:{active:true,client_id:ID,token_type:'app',scope:'',exp:Math.floor(AT/1000)+3600},message:'OK'};
const row={id:SUB,app_id:APP,broadcaster_user_id:42,event:'chat.message.sent',method:'webhook',version:1};
const listed=(rows=[])=>({data:rows,message:'OK'});
const created={data:[{name:'chat.message.sent',version:1,subscription_id:SUB}],message:'OK'};
const response=(data,status=200)=>({status,bytes:data===undefined?Buffer.alloc(0):Buffer.from(JSON.stringify(data))});
const createPlans=()=>[response(attest),response(listed()),response(created),response(listed([row]))];
const cleanupPlans=()=>[response(attest),response(listed([row])),response(undefined,204)];
function wire(plans){
 const calls=[],requests=[];
 function request(options,callback){
   const req=new EventEmitter();requests.push(req);req.destroyed=false;req.destroy=()=>{req.destroyed=true;queueMicrotask(()=>req.emit('error',Error(SECRET)));};
   req.deliver=p=>queueMicrotask(()=>{const bytes=p.bytes,res=Readable.from(bytes.length?[bytes.subarray(0,9),bytes.subarray(9)]:[]);res.statusCode=p.status;res.rawHeaders=['Content-Type','application/json','Content-Length',String(bytes.length)];callback(res);});
   req.end=body=>{calls.push({options,body:body?Buffer.from(body):null});const p=plans.shift();assert.ok(p,'Unexpected request');if(!p.hold)req.deliver(p);};return req;
 }return {calls,requests,request};
}
class FakeSocket extends EventEmitter{
 constructor(){super();Object.assign(this,{remoteAddress:'127.0.0.1',localAddress:'127.0.0.1',localPort:49152,destroyed:false});}
 destroy(){if(!this.destroyed){this.destroyed=true;this.emit('close');}}
 end(_v,cb){cb?.();}
}
class FakeServer extends EventEmitter{
 constructor(o,receive){super();this.opts=o;this.receive=receive;this.listening=false;this.closes=0;}
 listen(o){this.bound=o;queueMicrotask(()=>{this.listening=true;this.emit('listening');});}
 address(){return this.listening?{address:'127.0.0.1',port:49152,family:'IPv4'}:null;}
 close(cb){this.closes++;this.listening=false;cb?.();}
}
function fixture(t,options={}){
 const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'kick-session-fixture-')));
 const dir=options.longPath?path.join(root,...Array.from({length:6},(_,i)=>('nested-'+i+'-').padEnd(100,'x'))):root;fs.mkdirSync(dir,{recursive:true});
 const file=path.join(dir,options.fileName??'registered.json');
 fs.writeFileSync(file,JSON.stringify({schema:SCHEMA,client_id:ID,app_id:APP,client_secret:options.clientSecret??SECRET}),{mode:0o600});
 let current={organizationId:'owner-org',worldId:'world-one',instance:{},owner:{}},server,wireNow=AT,wireMono=1000,privateTicket;
 const auth=wire(options.auth??[response(token),response(attest)]),key=wire(options.key??[response({data:{public_key:pem},message:'OK'})]),subscriptions=wire(options.subs??[...createPlans(),...cleanupPlans()]);
 const confirms=[],chooses=[],forwards=[],configs=[];
 const manager=createKickSession({scope:()=>current,canProceed:options.canProceed??(()=>true),confirmPrepare:async selected=>{confirms.push(selected);return options.confirm?options.confirm():true;},
   selectConfig:async()=>{chooses.push(true);return options.choose?options.choose(file):file;},
   confirmForwarding:async selected=>{forwards.push(selected);return options.forward?options.forward(selected):{forwardingConfirmed:true,cleanupApproved:true};},
   coordinatorFactory:cfg=>{configs.push({...cfg,clientSecret:'[fixture only]'});const c=createKickReaderCoordinator(cfg,{now:()=>wireNow,monotonic:()=>wireMono,authDeps:{request:auth.request},keyDeps:{request:key.request},subscriptionDeps:{request:subscriptions.request},relayDeps:options.real?{}:{serverFactory:(o,r)=>{server=new FakeServer(o,r);if(options.holdBind)server.listen=()=>{};return server;}}});return {...c,prepare:async a=>{const r=await c.prepare(a);privateTicket=r.ticket;return r;}};}});
 t.after(()=>{manager.clear();fs.rmSync(root,{recursive:true,force:true});});
 return {manager,a:manager.actions,auth,key,subscriptions,confirms,chooses,forwards,configs,file,get privateTicket(){return privateTicket;},get server(){return server;},change:p=>{current={...current,...p};},tick:ms=>{wireNow+=ms;wireMono+=ms;}};
}
const safe=(v,file)=>{const s=JSON.stringify(v);for(const x of [SECRET,BEARER,ID,APP,SUB,file,'http://127.0.0.1:'])assert.ok(!s.includes(x));};
async function until(fn){for(let i=0;i<300;i++){if(fn())return;await new Promise(r=>setTimeout(r,2));}assert.fail('fixture timeout');}
function event(port,n=1,text='verified fixture chat'){
 const delivery='01J'+String(n).padStart(23,'0'),stamp=new Date(AT).toISOString();
 const raw=Buffer.from(JSON.stringify({message_id:'msg-'+n,broadcaster:{user_id:42,channel_slug:'chosen-channel'},sender:{user_id:7,is_anonymous:false},content:text,created_at:stamp}));
 const signature=sign('sha256',Buffer.concat([Buffer.from(delivery+'.'+stamp+'.'),raw]),{key:pair.privateKey,padding:constants.RSA_PKCS1_PADDING}).toString('base64');
 return {raw,headers:['Host','127.0.0.1:'+port,'Content-Type','application/json','Content-Length',String(raw.length),'Kick-Event-Message-Id',delivery,'Kick-Event-Subscription-Id',SUB,'Kick-Event-Signature',signature,'Kick-Event-Message-Timestamp',stamp,'Kick-Event-Type','chat.message.sent','Kick-Event-Version','1']};
}
function fakeRequest(server,d){
 const socket=new FakeSocket();server.emit('connection',socket);const req=new PassThrough(),res=new EventEmitter();
 Object.assign(req,{socket,method:'POST',url:'/kick/relay-1',httpVersion:'1.1',rawHeaders:d.headers,rawTrailers:[],complete:false});
 let resolve;const done=new Promise(r=>resolve=r);Object.assign(res,{socket,destroyed:false,writableEnded:false,setHeader(){},end(value){assert.equal(value,undefined);this.writableEnded=true;resolve(this.statusCode);socket.destroy();}});
 server.receive(req,res);req.complete=true;req.end(d.raw);return done;
}
test('manager actual production coordinator, exact native prepare/chooser/forwarding consent, opaque ticket and literal signed owner drain',async t=>{
 let approve=false;const f=fixture(t,{forward:()=>approve?{forwardingConfirmed:true,cleanupApproved:true}:{forwardingConfirmed:false,cleanupApproved:true}}),a=f.a;
 assert.equal(a.broadcastKickStatus().state,'idle');assert.equal(f.manager.observeConnection(),'disconnected');assert.equal(f.auth.calls.length,0);
 for(const bad of [{...input,clientSecret:SECRET},{...input,broadcasterId:42},{...input,broadcasterId:'090'},{...input,broadcasterId:'9999999999999999'},{...input,routeId:'../../bad'}])await assert.rejects(a.broadcastKickBegin(bad));
 assert.throws(()=>a.broadcastKickStatus('extra'));
 const p=await a.broadcastKickBegin(input);assert.equal(p.state,'prepared');assert.equal(f.manager.observeConnection(),'unknown');assert.deepEqual(f.confirms,[input]);assert.equal(f.chooses.length,1);
 assert.equal(f.auth.calls.length,2);assert.equal(f.key.calls.length,1);assert.equal(f.subscriptions.calls.length,0);safe(p,f.file);
 assert.equal(await fakeRequest(f.server,event(49152)),400);
 const no=await a.broadcastKickSubscribe(p.ticket);assert.equal(no.state,'prepared');assert.equal(no.busy,false);assert.equal(no.reason,'forwarding-not-confirmed');safe(no,f.file);
 assert.deepEqual(f.forwards,[{...input,localUrl:'http://127.0.0.1:49152/kick/relay-1'}]);assert.equal(f.subscriptions.calls.length,0);
 assert.throws(()=>a.broadcastKickSubscribe(p.ticket,{approved:true}));approve=true;
 const connected=await a.broadcastKickSubscribe(p.ticket);assert.equal(connected.state,'awaiting-delivery');assert.equal(f.manager.observeConnection(),'unknown');assert.equal(connected.queuedEvents,null);safe(connected,f.file);
 assert.equal(f.subscriptions.calls.length,4);assert.equal(await fakeRequest(f.server,event(49152,2,'literal <img src=x> !lights')),204);
 const drained=a.broadcastKickDrain(p.ticket);assert.deepEqual(drained.events,[{text:'literal <img src=x> !lights',receivedAtMs:AT}]);assert.equal(drained.view.state,'receiving');assert.equal(f.manager.observeConnection(),'live');safe(drained,f.file);
 assert.throws(()=>a.broadcastKickDrain('wrong-ticket'));const stopped=a.broadcastKickStop(p.ticket);assert.ok(['cleanup-pending','stopped'].includes(stopped.state));safe(stopped,f.file);
 await until(()=>!a.broadcastKickStatus().cleanupPending);assert.equal(a.broadcastKickStatus().state,'stopped');assert.equal(f.subscriptions.calls.filter(x=>x.options.method==='DELETE').length,1);
 assert.deepEqual(a.broadcastKickDrain(p.ticket).events,[]);
});
test('cancel default native prepare or chooser and bad file selection never issue provider request',async t=>{
 for(const opts of [{confirm:()=>false},{choose:()=>null},{choose:()=>'/forbidden/not-selected.json'}]){
   const f=fixture(t,opts),v=await f.a.broadcastKickBegin(input);assert.ok(['cancelled','failed'].includes(v.state));assert.equal(f.auth.calls.length,0);assert.equal(f.subscriptions.calls.length,0);safe(v,f.file);
   if(opts.confirm)assert.equal(f.chooses.length,0);
 }
});
test('late consent/chooser/prepare/bind across organization/world/instance/owner replacement cannot start or revive',async t=>{
 for(const [where,change] of [['confirm','organizationId'],['choose','worldId'],['auth','instance'],['bind','owner']]){
   let release;const held=()=>new Promise(r=>release=r);
   const opts=where==='confirm'?{confirm:held}:where==='choose'?{choose:held}:where==='auth'?{auth:[{hold:true}]}:{holdBind:true};
   const f=fixture(t,opts),pending=f.a.broadcastKickBegin(input);
   await until(()=>where==='confirm'||where==='choose'?!!release:where==='auth'?f.auth.calls.length===1:!!f.server);
   const old=f.a.broadcastKickStatus().ticket;
   f.change({[change]:['organizationId','worldId'].includes(change)?'new-scope':{}});
   const state=f.a.broadcastKickStatus();assert.equal(state.ticket,null);assert.throws(()=>f.a.broadcastKickStop(old));
   if(where==='confirm')release(true);if(where==='choose')release(f.file);
   if(where==='auth')f.auth.requests[0].deliver(response(token));
   if(where==='bind'){f.server.listening=true;f.server.emit('listening');}
   const late=await pending;safe(late,f.file);assert.equal(late.ticket,null);await until(()=>!f.a.broadcastKickStatus().cleanupPending);
   assert.equal(f.subscriptions.calls.length,0);if(where==='confirm'||where==='choose')assert.equal(f.auth.calls.length,0);
 }
});
test('late forwarding confirmation and stop during ambiguous subscription are scope-safe and cleanup-blocked',async t=>{
 let release;const f=fixture(t,{forward:()=>new Promise(r=>release=r)}),p=await f.a.broadcastKickBegin(input),pending=f.a.broadcastKickSubscribe(p.ticket);
 await until(()=>release);f.manager.clear();release({forwardingConfirmed:true,cleanupApproved:true});
 assert.equal((await pending).ticket,null);assert.equal(f.subscriptions.calls.length,0);await until(()=>!f.a.broadcastKickStatus().cleanupPending);
 const g=fixture(t,{subs:[response(attest),response(listed()),{hold:true}]}),q=await g.a.broadcastKickBegin(input),sub=g.a.broadcastKickSubscribe(q.ticket);
 await until(()=>g.subscriptions.calls.length===3);g.change({worldId:'foreign'});g.a.broadcastKickStatus();
 await sub;g.subscriptions.requests[2].deliver(response(created));await until(()=>!g.a.broadcastKickStatus().cleanupPending);
 const blocked=g.a.broadcastKickStatus();assert.equal(blocked.state,'cleanup-blocked');assert.equal(blocked.ticket,null);assert.equal(blocked.cleanupFailed,true);safe(blocked,g.file);
 assert.equal(g.subscriptions.calls.filter(x=>x.options.method==='DELETE').length,0);await assert.rejects(g.a.broadcastKickBegin(input));
});
test('retiring remote cleanup blocks replacement; exact successful delete unblocks but failed cleanup is sticky across worlds',async t=>{
 for(const success of [true,false]){
   const f=fixture(t,{subs:[...createPlans(),response(attest),response(listed([row])),{hold:true}]}),p=await f.a.broadcastKickBegin(input);
   await f.a.broadcastKickSubscribe(p.ticket);f.manager.clear();await until(()=>f.subscriptions.calls.length===7);
   const pending=f.a.broadcastKickStatus();assert.equal(pending.state,'cleanup-pending');assert.equal(pending.remoteCleanupPending,true);assert.equal(pending.ticket,null);await assert.rejects(f.a.broadcastKickBegin(input));
   f.subscriptions.requests[6].deliver(response(undefined,success?204:500));await until(()=>!f.a.broadcastKickStatus().cleanupPending);
   f.change({worldId:'world-two'});assert.equal(f.a.broadcastKickStatus().state,success?'idle':'cleanup-blocked');
   if(!success)await assert.rejects(f.a.broadcastKickBegin(input));assert.equal(f.subscriptions.calls.filter(x=>x.options.method==='DELETE').length,1);
 }
});
test('provider credential/config identifiers cannot be reflected through literal chat or a correlated manager ticket',async t=>{
 const f=fixture(t),p=await f.a.broadcastKickBegin(input);await f.a.broadcastKickSubscribe(p.ticket);
 assert.equal(await fakeRequest(f.server,event(49152,10,'fixture '+APP)),204);
 const rejected=f.a.broadcastKickDrain(p.ticket);assert.deepEqual(rejected.events,[]);safe(rejected,f.file);
 await until(()=>!f.a.broadcastKickStatus().cleanupPending);assert.equal(f.a.broadcastKickStatus().state,'failed');
 let release;const g=fixture(t,{choose:()=>new Promise(r=>release=r)}),running=g.a.broadcastKickBegin(input);await until(()=>release);
 const chosen=g.a.broadcastKickStatus().ticket;fs.writeFileSync(g.file,JSON.stringify({schema:SCHEMA,client_id:ID,app_id:APP,client_secret:chosen}));
 release(g.file);const result=await running;assert.equal(result.state,'failed');assert.equal(result.ticket,null);assert.ok(!JSON.stringify(result).includes(chosen));assert.equal(g.auth.calls.length,0);
});
test('public failure label correlated with native app secret is refused before any provider request',async t=>{
 const f=fixture(t,{clientSecret:'subscribe-failed'}),p=await f.a.broadcastKickBegin(input);
 assert.equal(p.state,'failed');assert.equal(p.reason,'config-refused');assert.equal(f.auth.calls.length,0);assert.ok(!JSON.stringify(p).includes('subscribe-failed'));
});
for(const kind of ['path-raw','unicode-path-percent','path-double','url-raw','url-selective','ticket-raw','ticket-double','subscription-raw','subscription-double']){
 test('native-only reference reflection blocked: '+kind,async t=>{
   const f=fixture(t,{fileName:kind==='unicode-path-percent'?'registered-é.json':'registered.json'}),p=await f.a.broadcastKickBegin(input);
   await f.a.broadcastKickSubscribe(p.ticket);
   const url=f.forwards[0].localUrl,privateTicket=f.privateTicket;
   const reflected={
     'path-raw':f.file,'unicode-path-percent':f.file.replace('é','%c3%A9'),'path-double':f.file.replaceAll('/','%252f'),
     'url-raw':url,'url-selective':url.replace(':','%3a').replace('/','%2F'),
     'ticket-raw':privateTicket,'ticket-double':'%25'+privateTicket.charCodeAt(0).toString(16)+privateTicket.slice(1),
     'subscription-raw':SUB,'subscription-double':SUB.replace('Y','%2559')
   }[kind];
   assert.equal(await fakeRequest(f.server,event(49152,30,'fixture '+reflected)),204);
   const d=f.a.broadcastKickDrain(p.ticket);assert.deepEqual(d.events,[]);assert.ok(!JSON.stringify(d).includes(reflected));
   if(d.view.state==='awaiting-delivery'){assert.equal(await fakeRequest(f.server,event(49152,31,'benign literal !lights')),204);assert.deepEqual(f.a.broadcastKickDrain(p.ticket).events,[{text:'benign literal !lights',receivedAtMs:AT}]);}
   f.a.broadcastKickStop(p.ticket);await until(()=>!f.a.broadcastKickStatus().cleanupPending);assert.equal(f.subscriptions.calls.filter(x=>x.options.method==='DELETE').length,1);
 });
}
test('long canonical selected path exceeding event length cannot accidentally suppress ordinary literal text',async t=>{
 const f=fixture(t,{longPath:true}),p=await f.a.broadcastKickBegin(input);assert.ok(f.file.length>500);assert.equal(p.state,'prepared');
 await f.a.broadcastKickSubscribe(p.ticket);assert.equal(await fakeRequest(f.server,event(49152,90,'ordinary literal <img> !lights')),204);
 assert.deepEqual(f.a.broadcastKickDrain(p.ticket).events,[{text:'ordinary literal <img> !lights',receivedAtMs:AT}]);
});
test('full 128 signed ordinary rows retain literal content through both privileged guards with bounded work',async t=>{
 const f=fixture(t),p=await f.a.broadcastKickBegin(input);await f.a.broadcastKickSubscribe(p.ticket);
 const text='ordinary literal signed '.repeat(22).slice(0,496);
 for(let i=0;i<128;i++)assert.equal(await fakeRequest(f.server,event(49152,2400+i,text)),204);
 const start=performance.now(),d=f.a.broadcastKickDrain(p.ticket),elapsed=performance.now()-start;
 assert.equal(d.events.length,128);assert.ok(d.events.every(r=>r.text===text));t.diagnostic('manager + coordinator 128 x 496-char signed rows drain: '+elapsed.toFixed(2)+' ms');
});
test('Kick cross-provider observation is pure, pending cleanup blocks, and late guard changes refuse requests',async t=>{
 let blocked=false,release;
 const f=fixture(t,{canProceed:()=>!blocked,confirm:()=>new Promise(r=>release=r)}),begin=f.a.broadcastKickBegin(input);
 await until(()=>release);blocked=true;release(true);assert.equal((await begin).state,'cancelled');assert.equal(f.auth.calls.length,0);
 blocked=false;release=null;const g=fixture(t,{canProceed:()=>!blocked,choose:()=>new Promise(r=>release=r)}),choosing=g.a.broadcastKickBegin(input);await until(()=>release);blocked=true;release(g.file);assert.equal((await choosing).state,'cancelled');assert.equal(g.auth.calls.length,0);
 blocked=false;const h=fixture(t,{canProceed:()=>!blocked,forward:()=>new Promise(r=>release=r)}),p=await h.a.broadcastKickBegin(input);
 release=null;const pending=h.a.broadcastKickSubscribe(p.ticket);await until(()=>release);blocked=true;release({forwardingConfirmed:true,cleanupApproved:true});
 await pending;await until(()=>!h.a.broadcastKickStatus().cleanupPending);assert.equal(h.a.broadcastKickStatus().state,'failed');assert.equal(h.subscriptions.calls.length,0);
 const k=fixture(t),q=await k.a.broadcastKickBegin(input);await k.a.broadcastKickSubscribe(q.ticket);
 k.tick(900001);assert.equal(k.manager.coexistenceBlocked(),true);assert.equal(k.subscriptions.calls.length,4);assert.equal(k.server.listening,true,'pure observation did not expire or close reader');
 assert.equal(k.a.broadcastKickStatus().state,'cleanup-pending');await until(()=>!k.a.broadcastKickStatus().cleanupPending);assert.equal(k.manager.coexistenceBlocked(),false);assert.equal(k.subscriptions.calls.length,7);
});
test('actual Station DOM to Kick manager and production coordinator, explicit native-only route, signed literal text and no automatic requests',async t=>{
 const {parseHTML}=await import('linkedom'),{keepGlobals}=await import('./dom.mjs');keepGlobals(t,'window','document');
 const {window}=parseHTML(fs.readFileSync(path.join(__dirname,'../src/ui/index.html'),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 let activeWorld='world-one',update,approve=false,release;
 const f=fixture(t,{real:process.env.LIMINAL_TEST_LOOPBACK==='1',forward:()=>new Promise(r=>release=r)}),calls=[],results=[];
 const call=async(name,...args)=>{
   calls.push({name,args,world:activeWorld});
   if(name==='summary')return {worldId:activeWorld,worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused:true};
   if(name==='displayGet')return {prefs:{desktopPins:[]},gpu:{drawing:true}};
   if(name==='harnessState')return {agents:[],tasks:[],projects:[],approvals:[],plugins:{}};
   if(Object.hasOwn(f.a,name)){const r=await f.a[name](...args);safe(r,f.file);results.push(r);return r;}
   throw Error('Unknown fixture action');
 };
 window.mall={call,scopedCall:async(worldId,...args)=>{assert.equal(worldId,activeWorld);return call(...args);},onUpdate(fn){update=fn;},onHarness(){}};
 await import('../src/ui/app.mjs?kick-native-manager-bridge');
 const panel=document.getElementById('panel'),btn=label=>[...panel.querySelectorAll('button')].find(b=>b.textContent===label),field=label=>panel.querySelector('[aria-label="'+label+'"]');
 await until(()=>btn('Broadcast District'));btn('Broadcast District').click();await until(()=>btn('Kick'));btn('Kick').click();
 await until(()=>field('Kick read-only panel'));assert.equal(calls.filter(c=>c.name.startsWith('broadcastKick')).length,0);assert.equal(btn('Prepare Kick relay').disabled,true);
 const fill=()=>{
   for(const [label,value] of [['Kick broadcaster numeric ID',input.broadcasterId],['Kick channel slug',input.channelSlug],['Kick local route ID',input.routeId]]){
     const el=field(label);el.value=value;el.dispatchEvent(new window.Event('input'));
   }
   const checkbox=field('Request read-only Kick preparation');checkbox.checked=true;checkbox.dispatchEvent(new window.Event('change'));
 };
 fill();assert.equal(f.auth.calls.length,0);btn('Prepare Kick relay').click();await until(()=>panel.textContent.includes('Local relay prepared'));
 assert.equal(f.subscriptions.calls.length,0);assert.equal(panel.textContent.includes('127.0.0.1'),false);assert.equal(panel.outerHTML.includes(f.file),false);
 btn('Confirm forwarding and subscribe').click();await until(()=>release);assert.equal(f.subscriptions.calls.length,0);
 const port=Number(new URL(f.forwards[0].localUrl).port),d=event(port,100,'literal <img src=x onerror=alert(1)> !lights');
 const send=()=>f.server?fakeRequest(f.server,d):new Promise((resolve,reject)=>{const req=http.request({host:'127.0.0.1',port,path:'/kick/relay-1',method:'POST',headers:d.headers,agent:false},res=>{res.resume();res.on('end',()=>resolve(res.statusCode));});req.on('error',reject);req.end(d.raw);});
 assert.equal(await send(),400);release({forwardingConfirmed:true,cleanupApproved:true});await until(()=>panel.textContent.includes('waiting for a verified signed delivery'));
 assert.equal(await send(),204);assert.equal(panel.textContent.includes('<img src=x'),false);btn('Read buffered Kick messages').click();await until(()=>panel.textContent.includes('<img src=x onerror=alert(1)> !lights'));
 assert.equal(field('Kick received text').querySelector('img'),null);assert.equal(panel.textContent.includes('127.0.0.1'),false);safe(calls,f.file);safe(results,f.file);
 const query=field('Search retained Kick messages'),priorCalls=calls.length;
 query.value='does not match';query.dispatchEvent(new window.Event('input'));assert.equal(field('Kick received text').children.length,0);
 query.value='<IMG';query.dispatchEvent(new window.Event('input'));assert.equal(field('Kick received text').children.length,1);assert.equal(calls.length,priorCalls);assert.equal(field('Kick received text').querySelector('img'),null);
 btn('Stop Kick session').click();await until(()=>!f.a.broadcastKickStatus().cleanupPending);btn('Refresh Kick status').click();await until(()=>panel.textContent.includes('Stopped'));
 assert.equal(f.subscriptions.calls.filter(x=>x.options.method==='DELETE').length,1);assert.equal(panel.textContent.includes('<img src=x'),false);assert.equal(query.value,'');assert.equal(query.disabled,true);
 activeWorld='world-two';f.change({worldId:activeWorld});f.manager.clear();await update();assert.equal(field('Kick read-only panel'),null);
});
test('optional actual local TCP uses same manager path, inert before explicit subscription, owner-only drain and native closure',{skip:process.env.LIMINAL_TEST_LOOPBACK!=='1'},async t=>{
 let approve;const f=fixture(t,{real:true,forward:()=>new Promise(r=>approve=r)}),p=await f.a.broadcastKickBegin(input);const pending=f.a.broadcastKickSubscribe(p.ticket);
 await until(()=>approve);const port=Number(new URL(f.forwards[0].localUrl).port),d=event(port,9);
 const send=()=>new Promise((resolve,reject)=>{const req=http.request({host:'127.0.0.1',port,path:'/kick/relay-1',method:'POST',headers:d.headers,agent:false},res=>{res.resume();res.on('end',()=>resolve(res.statusCode));});req.on('error',reject);req.end(d.raw);});
 assert.equal(await send(),400);assert.equal(f.subscriptions.calls.length,0);approve({forwardingConfirmed:true,cleanupApproved:true});await pending;
 assert.equal(await send(),204);assert.equal(await send(),400);assert.equal(f.a.broadcastKickDrain(p.ticket).events.length,1);f.a.broadcastKickStop(p.ticket);
 await until(()=>!f.a.broadcastKickStatus().cleanupPending);assert.equal(f.a.broadcastKickStatus().localListenerOpen,false);assert.equal(f.a.broadcastKickStatus().cleanupFailed,false);
});
