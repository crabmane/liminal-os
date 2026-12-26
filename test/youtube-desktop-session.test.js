'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{EventEmitter}=require('node:events');
const {createYouTubeSession}=require('../src/desktop/youtube-session');
const {readConfig,parseConfig}=require('../src/desktop/youtube-config');
const {createYouTubeLoopbackCoordinator}=require('../src/core/youtube-loopback-coordinator');
const {createYouTubeReader,ENDPOINT}=require('../src/core/youtube-live-reader');
const {AUTH,TOKEN,SCOPE}=require('../src/core/youtube-desktop-oauth');
const {credentialFingerprintGuard}=require('../src/core/credential-reflection');
const ID='123456789012-fixture.apps.googleusercontent.com',SECRET='fixture-secret-F5dW3rP9a',CODE='4/fixture-code-K7mT3pQ9',ACCESS='ya29.fixture-bearer-5KpN8dG3',REFRESH='fixture-refresh-Q2mL7hA9';
const PORT=49152,BASE=1800000000000,CHAT='fixture-chat-A';
const selected={liveChatId:CHAT};
const config={installed:{client_id:ID,project_id:'fixture-project',auth_uri:'https://accounts.google.com/o/oauth2/auth',token_uri:TOKEN,auth_provider_x509_cert_url:'https://www.googleapis.com/oauth2/v1/certs',client_secret:SECRET,redirect_uris:['http://localhost']}};
const encoded=v=>Buffer.from(JSON.stringify(v));
const tick=()=>new Promise(r=>setImmediate(r));
const safe=v=>{const s=JSON.stringify(v);for(const p of [ID,SECRET,CODE,ACCESS,REFRESH,AUTH,'authorizationUrl','clientSecret'])assert.equal(s.includes(p),false);};
function dir(t){const folder=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'liminal-youtube-')));t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));return folder;}
test('read only canonical native-selected Desktop configuration, strict bytes, duplicate and unknown fields, no credential error',t=>{
 const folder=dir(t),file=path.join(folder,'client.json');fs.writeFileSync(file,encoded(config));assert.deepEqual(readConfig(file),{clientId:ID,clientSecret:SECRET});
 assert.equal(fs.readFileSync(file,'utf8'),JSON.stringify(config));
 for(const bad of [
   encoded({web:config.installed}),encoded({...config,extra:true}),encoded({installed:{...config.installed,unknown:'x'}}),
   encoded({installed:{...config.installed,token_uri:'https://evil.test/'+SECRET}}),
   encoded({installed:{...config.installed,redirect_uris:['https://evil.test']}}),
   Buffer.from(JSON.stringify(config).replace('"client_id":','"client_id":"duplicate","client_\\u0069d":')),
   Buffer.from([0xff]),Buffer.concat([Buffer.from([0xef,0xbb,0xbf]),encoded(config)]),Buffer.alloc(16385,32)
 ]){
   assert.throws(()=>parseConfig(bad),e=>{safe({error:e.message});return true;});
 }
 if(process.platform!=='win32'){const outside=path.join(folder,'link.json');fs.symlinkSync(file,outside);assert.throws(()=>readConfig(outside));}
 const hard=path.join(folder,'hard.json');fs.linkSync(file,hard);assert.throws(()=>readConfig(file));fs.unlinkSync(hard);
 if(process.platform!=='win32'){const linkDir=path.join(folder,'linkdir');fs.symlinkSync(folder,linkDir,'dir');assert.throws(()=>readConfig(path.join(linkDir,'client.json')));}
 assert.throws(()=>readConfig(path.join(folder,'missing.json')));
});
function fixture(t,{confirmation=async()=>true,picker,holdBind=false,holdExchange=false,holdPoll=false,openBrowser,malformedUrl=false,cleanupFailure=false}={}){
 const folder=dir(t),file=path.join(folder,'client.json');fs.writeFileSync(file,encoded(config));
 let area={organizationId:'fixture-org',worldId:'world-one',instance:{},owner:{}},wall=BASE,elapsed=1000,server,handler,bind,reply,openUrl,heldResponse,heldPoll,privateUrl,confirms=0,chooses=0,opens=0,readerCount=0;
 const tokenCalls=[],fetchCalls=[],timers=new Map();let timerId=0;
 const schedule=(fn,ms)=>{const id=++timerId;timers.set(id,{fn,ms});return id;},clear=id=>timers.delete(id);
 const clocks={wallNow:()=>wall,elapsedNow:()=>elapsed};
 const createServer=(_opts,cb)=>{
   handler=cb;server=new EventEmitter();server.listening=false;
   server.address=()=>({address:'127.0.0.1',family:'IPv4',port:PORT});
   server.listen=opts=>{assert.deepEqual(opts,{host:'127.0.0.1',port:0,exclusive:true});bind=()=>{server.listening=true;server.emit('listening');};if(!holdBind)queueMicrotask(bind);};
   server.close=cb=>{if(server.listening){server.listening=false;cb?.();}else cb?.(Object.assign(Error('not running'),{code:'ERR_SERVER_NOT_RUNNING'}));};
   return server;
 };
 const request=(opts,onResponse)=>{
   const req=new EventEmitter();req.destroyed=false;req.destroy=()=>{req.destroyed=true;queueMicrotask(()=>req.emit('error',Error(ACCESS)));};
   req.end=payload=>{
     tokenCalls.push({opts,payload,req});
     const deliver=()=>{const r=new EventEmitter();r.statusCode=200;r.headers={'content-type':'application/json'};r.destroy=()=>{};
       onResponse(r);r.emit('data',encoded({access_token:ACCESS,expires_in:3600,scope:SCOPE,token_type:'Bearer',refresh_token:REFRESH}));r.emit('end');};
     if(holdExchange)heldResponse=deliver;else queueMicrotask(deliver);
   };return req;
 };
 let rows=['<img src=x onerror=alert(1)> !lights'],page=0,nextPage=null;
 const fetcher=(url,opts)=>{
   fetchCalls.push({url,opts});assert.equal(new URL(url).origin+new URL(url).pathname,ENDPOINT);assert.equal(opts.headers.Authorization,'Bearer '+ACCESS);
   const deliver=()=>{
     const result=new Response(JSON.stringify({kind:'youtube#liveChatMessageListResponse',nextPageToken:nextPage??'page-'+(++page),pollingIntervalMillis:1000,
       items:rows.map((text,i)=>({kind:'youtube#liveChatMessage',id:'message-'+page+'-'+i,snippet:{liveChatId:CHAT,publishedAt:new Date(wall).toISOString(),type:'textMessageEvent',textMessageDetails:{messageText:text}}}))}),{headers:{'content-type':'application/json'}});
     Object.defineProperty(result,'url',{value:url});return result;
   };
   if(holdPoll)return new Promise(resolve=>{heldPoll=()=>resolve(deliver());});
   return Promise.resolve(deliver());
 };
 const manager=createYouTubeSession({scope:()=>area,confirm:async input=>{assert.deepEqual(input,selected);confirms++;return confirmation();},
   selectConfig:async()=>{chooses++;return picker?picker():file;},openBrowser:async url=>{opens++;openUrl=new URL(url);if(openBrowser)await openBrowser(url);},
   coordinatorFactory:(cfg,deps)=>{
     const actual=createYouTubeLoopbackCoordinator(cfg,{...deps,...clocks,createServer,request,setTimer:schedule,clearTimer:clear});
     return {...actual,stop:()=>{const result=actual.stop();if(cleanupFailure)throw Error(SECRET);return result;},start:async approval=>{const result=await actual.start(approval);if(result.authorizationUrl)privateUrl=new URL(result.authorizationUrl);return malformedUrl?{...result,authorizationUrl:'https://evil.test/'+SECRET}:result;}};
   },
   readerFactory:(cfg,deps)=>{readerCount++;return createYouTubeReader(cfg,{...deps,...clocks,fetch:fetcher});},now:()=>wall,setTimer:schedule,clearTimer:clear});
 function callback(aUrl=openUrl){
   const socket=new EventEmitter();Object.assign(socket,{remoteAddress:'127.0.0.1',localAddress:'127.0.0.1',localPort:PORT,destroyed:false,destroy(){if(!this.destroyed){this.destroyed=true;this.emit('close');}}});
   server.emit('connection',socket);const req=new EventEmitter();Object.assign(req,{socket,method:'GET',rawHeaders:['Host','127.0.0.1:'+PORT],complete:true,url:'/?'+new URLSearchParams({code:CODE,state:aUrl.searchParams.get('state')})});
   const res=new EventEmitter();res.writeHead=(status,headers)=>{res.status=status;res.headers=headers;};res.end=(body,cb)=>{res.body=body;cb?.();};reply=res;
   handler(req,res);req.emit('end');return {socket,res};
 }
 t.after(()=>manager.clear());
 return {a:manager.actions,manager,tokenCalls,fetchCalls,timers,server:()=>server,bind:()=>bind(),openUrl:()=>openUrl,privateUrl:()=>privateUrl,callback,
   confirms:()=>confirms,chooses:()=>chooses,opens:()=>opens,readers:()=>readerCount,change:changes=>{area={...area,...changes};},
   advance:ms=>{wall+=ms;elapsed+=ms;},rows:x=>{rows=x;},page:x=>{nextPage=x;},releaseExchange:()=>heldResponse?.(),releasePoll:()=>heldPoll?.()};
}
test('explicit native approval/config then independent browser open; actual helper/callback/reader; bounded manual literal projection',async t=>{
 const f=fixture(t),a=f.a;
 assert.deepEqual(a.broadcastYouTubeStatus(),{state:'idle',ticket:null,busy:false,queuedEvents:0,gap:false,reason:null});
 await assert.rejects(a.broadcastYouTubeBegin({...selected,secret:SECRET}));await assert.rejects(a.broadcastYouTubeOpen(null));
 const b=await a.broadcastYouTubeBegin(selected);safe(b);assert.equal(b.state,'awaiting-browser');assert.equal(f.confirms(),1);assert.equal(f.chooses(),1);
 assert.equal(f.opens(),0);assert.equal(f.tokenCalls.length,0);assert.equal(f.fetchCalls.length,0);
 const ticket=b.ticket;await a.broadcastYouTubePoll(ticket);assert.equal(f.fetchCalls.length,0);
 const opened=await a.broadcastYouTubeOpen(ticket);safe(opened);assert.equal(opened.state,'awaiting-authorization');assert.equal(f.opens(),1);
 const url=f.openUrl();assert.equal(url.origin+url.pathname,AUTH);assert.equal(url.searchParams.get('scope'),SCOPE);assert.equal(url.href.includes(SECRET),false);
 await a.broadcastYouTubeOpen(ticket);assert.equal(f.opens(),1);
 const c=f.callback();await tick();assert.equal(c.res.status,200);assert.equal(f.readers(),1);assert.equal(f.tokenCalls.length,1);assert.equal(f.fetchCalls.length,0);
 assert.equal(a.broadcastYouTubeStatus().state,'reading');safe(a.broadcastYouTubeStatus());
 await a.broadcastYouTubePoll(ticket);assert.equal(f.fetchCalls.length,1);
 const drained=a.broadcastYouTubeDrain(ticket);assert.deepEqual(drained.events,[{text:'<img src=x onerror=alert(1)> !lights',receivedAtMs:BASE}]);safe(drained);
 assert.deepEqual(a.broadcastYouTubeDrain(ticket).events,[]);await a.broadcastYouTubePoll(ticket);assert.equal(f.fetchCalls.length,1);
 f.advance(1000);f.rows(Array.from({length:101},(_,i)=>'message '+i));await a.broadcastYouTubePoll(ticket);
 const bounded=a.broadcastYouTubeDrain(ticket);assert.equal(bounded.events.length,100);assert.equal(bounded.events[0].text,'message 1');assert.equal(bounded.view.gap,true);safe(bounded);
 assert.equal(a.broadcastYouTubeStop(ticket).state,'stopped');assert.equal(f.timers.size,0);assert.equal(f.server().listening,false);
 await a.broadcastYouTubePoll(ticket);assert.equal(f.fetchCalls.length,2);
});
test('cancelled confirmation/picker, malformed official URL and browser open failure are fail closed',async t=>{
 for(const options of [{confirmation:async()=>false},{picker:async()=>null},{malformedUrl:true}]){
   const f=fixture(t,options),v=await f.a.broadcastYouTubeBegin(selected);safe(v);
   assert.ok(['cancelled','failed'].includes(v.state));assert.equal(f.opens(),0);assert.equal(f.tokenCalls.length,0);assert.equal(f.fetchCalls.length,0);
   if(!options.malformedUrl)assert.equal(f.server(),undefined);
 }
 const f=fixture(t,{openBrowser:async()=>{throw Error(SECRET);}}),v=await f.a.broadcastYouTubeBegin(selected);
 const end=await f.a.broadcastYouTubeOpen(v.ticket);assert.equal(end.state,'failed');safe(end);assert.equal(f.server().listening,false);
});
test('even a correct synthetic private nonce before explicit browser action cannot exchange a token',async t=>{
 const f=fixture(t),b=await f.a.broadcastYouTubeBegin(selected);
 assert.equal(b.state,'awaiting-browser');const c=f.callback(f.privateUrl());await tick();
 assert.equal(c.res.status,400);assert.equal(f.tokenCalls.length,0);assert.equal(f.readers(),0);assert.equal(f.opens(),0);
 assert.equal(f.a.broadcastYouTubeStatus().state,'failed');
});
test('world switch before chooser resolves, during bind and during token exchange invalidates exact ticket and late work',async t=>{
 let resolve;const f=fixture(t,{picker:()=>new Promise(r=>resolve=r)}),start=f.a.broadcastYouTubeBegin(selected);await tick();const old=f.a.broadcastYouTubeStatus().ticket;
 f.change({worldId:'world-two',instance:{}});assert.equal(f.a.broadcastYouTubeStatus().state,'idle');resolve('/unread/stale.json');assert.equal((await start).state,'idle');assert.equal(f.server(),undefined);assert.throws(()=>f.a.broadcastYouTubeStop(old));
 const g=fixture(t,{holdBind:true}),begin=g.a.broadcastYouTubeBegin(selected);await tick();const prior=g.a.broadcastYouTubeStatus().ticket;
 g.manager.clear();g.bind();assert.equal((await begin).state,'idle');assert.equal(g.server().listening,false);await assert.rejects(g.a.broadcastYouTubeOpen(prior));
 const h=fixture(t,{holdExchange:true}),b=await h.a.broadcastYouTubeBegin(selected);await h.a.broadcastYouTubeOpen(b.ticket);const c=h.callback();assert.equal(h.tokenCalls.length,1);
 h.change({owner:{}});assert.equal(h.a.broadcastYouTubeStatus().state,'idle');h.releaseExchange();await tick();assert.equal(h.readers(),0);assert.equal(c.socket.destroyed,true);assert.equal(h.fetchCalls.length,0);
});
test('stop aborts real injected reader request, secret reflection fails closed and queued text cannot cross scopes',async t=>{
 const f=fixture(t,{holdPoll:true}),b=await f.a.broadcastYouTubeBegin(selected);await f.a.broadcastYouTubeOpen(b.ticket);f.callback();await tick();
 const poll=f.a.broadcastYouTubePoll(b.ticket);await tick();assert.equal(f.fetchCalls.length,1);
 f.manager.clear();assert.equal(f.fetchCalls[0].opts.signal.aborted,true);f.releasePoll();safe(await poll);assert.equal(f.a.broadcastYouTubeStatus().state,'idle');assert.throws(()=>f.a.broadcastYouTubeDrain(b.ticket));
 const h=fixture(t),a=h.a,v=await a.broadcastYouTubeBegin(selected);await a.broadcastYouTubeOpen(v.ticket);h.callback();await tick();
 h.rows([SECRET.replace('f','%2566')]);const end=await a.broadcastYouTubePoll(v.ticket);assert.equal(end.state,'stopped');safe(end);assert.deepEqual(a.broadcastYouTubeDrain(v.ticket).events,[]);
});
test('native client secret never becomes a page token in a second provider URL (raw, selectively escaped, mixed and double)',async t=>{
 for(const token of [SECRET,SECRET.replace('f','%66'),SECRET.replace('F','%46'),SECRET.replace('f','%2566')]){
   const f=fixture(t),a=f.a,b=await a.broadcastYouTubeBegin(selected);await a.broadcastYouTubeOpen(b.ticket);f.callback();await tick();
   f.page(token);const end=await a.broadcastYouTubePoll(b.ticket);assert.equal(end.state,'stopped');safe(end);
   f.advance(1000);await a.broadcastYouTubePoll(b.ticket);assert.equal(f.fetchCalls.length,1);
   assert.equal(f.fetchCalls[0].url.includes(SECRET),false);assert.deepEqual(a.broadcastYouTubeDrain(b.ticket).events,[]);
 }
});
test('consumed OAuth code/verifier/state and unused refresh material are refused as data without retaining raw values in the session guard',async t=>{
 const pin=credentialFingerprintGuard([SECRET,CODE,REFRESH]);
 for(const value of [SECRET,'before '+SECRET+' after',SECRET.replace('f','%66'),SECRET.replace('f','%2566')])assert.equal(pin(value),true);
 assert.equal(pin('ordinary literal text'),false);assert.equal(pin('x'.repeat(8193)),true);
 // Deliberately collide the rolling hash without matching SHA-256. One
 // collision is harmless, but repeated collisions exhaust the shared budget.
 const collision='@'+String.fromCharCode(66+257)+'x'.repeat(14),collisionGuard=credentialFingerprintGuard(['AB'+'x'.repeat(14)]);
 assert.equal(collisionGuard(collision),false);assert.equal(collisionGuard((collision+' ').repeat(65)),true);
 for(const kind of ['code','verifier','state','refresh']){
   const f=fixture(t),a=f.a,b=await a.broadcastYouTubeBegin(selected);await a.broadcastYouTubeOpen(b.ticket);f.callback();await tick();
   const form=new URLSearchParams(f.tokenCalls[0].payload.toString()),value={code:CODE,verifier:form.get('code_verifier'),state:f.openUrl().searchParams.get('state'),refresh:REFRESH}[kind];
   f.page(value);const end=await a.broadcastYouTubePoll(b.ticket);assert.equal(end.state,'stopped');safe(end);
   f.advance(1000);await a.broadcastYouTubePoll(b.ticket);assert.equal(f.fetchCalls.length,1);assert.equal(f.fetchCalls[0].url.includes(value),false);assert.deepEqual(a.broadcastYouTubeDrain(b.ticket).events,[]);
 }
});
test('expiry without polling stops the reader and cleanup failure blocks another session',async t=>{
 const f=fixture(t),v=await f.a.broadcastYouTubeBegin(selected);await f.a.broadcastYouTubeOpen(v.ticket);f.callback();await tick();
 assert.equal(f.a.broadcastYouTubeStatus().state,'reading');
 const deadline=[...f.timers.values()].find(x=>x.ms===1800000);assert.ok(deadline);deadline.fn();
 assert.equal(f.a.broadcastYouTubeStatus().state,'expired');assert.equal(f.fetchCalls.length,0);assert.equal(f.timers.size,0);
 const g=fixture(t,{cleanupFailure:true}),b=await g.a.broadcastYouTubeBegin(selected);const stopped=g.a.broadcastYouTubeStop(b.ticket);
 assert.equal(stopped.state,'cleanup-blocked');assert.equal(stopped.reason,'cleanup-failed');safe(stopped);
 await assert.rejects(g.a.broadcastYouTubeBegin(selected));g.change({instance:{}});assert.equal(g.a.broadcastYouTubeStatus().state,'cleanup-blocked');
});
test('main-only native picker and exact browser input, world-scoped IPC and all lifecycle stops preserve existing Twitch',()=>{
 const src=fs.readFileSync(path.resolve(__dirname,'../src/desktop/main.js'),'utf8');
 assert.match(src,/\.\.\.youtube\.actions/);assert.match(src,/buttons:\['Cancel','Choose local Desktop OAuth configuration'\],defaultId:0,cancelId:0/);
 assert.match(src,/showOpenDialog\(owner,\{title:'Choose your registered Google Desktop OAuth JSON'/);
 assert.match(src,/openBrowser:url=>broadcastGuard\.open\('youtube',\(\)=>shell\.openExternal\(url\)\)/);
 assert.match(src,/worldsSwitch:\(id\)=>\{[^\n]*clearBroadcast\(\)/);
 assert.match(src,/worldsArchive:\(id\)=>\{\s*[^\n]*clearBroadcast\(\)/);
 assert.match(src,/if\(value\)\{[^\n]*clearBroadcast\(\)[^\n]*hub\.stopAll\(\)/);
 for(const event of ['closed','render-process-gone','did-start-navigation'])assert.ok(src.includes("'"+event+"',()=>{clearBroadcast();}"));
 assert.match(src,/for\(const provider of \[obs,broadcast,youtube,kick\]\)try\{provider\.clear\(\);\}/);assert.match(src,/app\.on\('before-quit',event=>broadcastShutdown\.beforeQuit\(event\)\)/);
 assert.equal(src.match(/const rootActions=\[([^\]]*)\]/)[1].includes('broadcastYouTube'),false);
});
