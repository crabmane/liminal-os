// Actual Station DOM -> production privileged YouTube session -> production
// OAuth coordinator/reader. Native choices, OS browser and provider wire
// transport are synthetic; no Electron process, real listener or account.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {EventEmitter} from 'node:events';
import {createRequire} from 'node:module';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
const require=createRequire(import.meta.url);
const {createYouTubeSession}=require('../src/desktop/youtube-session');
const {createYouTubeLoopbackCoordinator}=require('../src/core/youtube-loopback-coordinator');
const {createYouTubeReader,ENDPOINT}=require('../src/core/youtube-live-reader');
const {AUTH,TOKEN,SCOPE}=require('../src/core/youtube-desktop-oauth');
const ID='123456789012-fixture.apps.googleusercontent.com',SECRET='fixture-secret-F5dW3rP9a',CODE='4/fixture-code-K7mT3pQ9',ACCESS='ya29.fixture-bearer-5KpN8dG3',REFRESH='fixture-refresh-Q2mL7hA9';
const PORT=49152,BASE=1800000000000,CHAT='fixture-chat-A';
const selected={liveChatId:CHAT};
const config={installed:{client_id:ID,project_id:'fixture-project',auth_uri:'https://accounts.google.com/o/oauth2/auth',token_uri:TOKEN,auth_provider_x509_cert_url:'https://www.googleapis.com/oauth2/v1/certs',client_secret:SECRET,redirect_uris:['http://localhost']}};
const encoded=v=>Buffer.from(JSON.stringify(v));
const tick=()=>new Promise(r=>setImmediate(r));
const safe=v=>{const s=JSON.stringify(v);for(const p of [ID,SECRET,CODE,ACCESS,REFRESH,AUTH,'authorizationUrl','clientSecret'])assert.equal(s.includes(p),false);};
function dir(t){const folder=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'liminal-youtube-')));t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));return folder;}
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
 return {file,folder,a:manager.actions,manager,tokenCalls,fetchCalls,timers,server:()=>server,bind:()=>bind(),openUrl:()=>openUrl,privateUrl:()=>privateUrl,callback,
   confirms:()=>confirms,chooses:()=>chooses,opens:()=>opens,readers:()=>readerCount,change:changes=>{area={...area,...changes};},
   advance:ms=>{wall+=ms;elapsed+=ms;},rows:x=>{rows=x;},page:x=>{nextPage=x;},releaseExchange:()=>heldResponse?.(),releasePoll:()=>heldPoll?.()};
}

test('Station YouTube route uses actual scoped manager with explicit Open, bounded literal text and exact provider/world cleanup',async t=>{
  keepGlobals(t,'window','document');
  const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
  Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
  let world='world-one',update,approve=false,waitConfirm=null;
  // Native approval and picker are fixture substitutes; the real privileged
  // manager must ask them and actually parse the selected regular JSON.
  const f=fixture(t,{confirmation:()=>waitConfirm?new Promise(resolve=>{waitConfirm.resolve=resolve;}):Promise.resolve(approve)});
  const calls=[],results=[];
  const call=async(name,...args)=>{
    calls.push({name,args,world});
    if(name==='summary')return {worldId:world,worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused:true};
    if(name==='displayGet')return {prefs:{desktopPins:[]},gpu:{drawing:true}};
    if(name==='cinematicGet'){assert.equal(args.length,0);return {opening:false,openingSeen:true,tutorial:false,tutorialChapter:0,tutorialCompleted:false,shortened:true};}
    if(name==='harnessState')return {agents:[],tasks:[],projects:[],approvals:[],plugins:{}};
    if(name==='caseBook')return null;
    if(['researchList','buildings'].includes(name))return [];
    if(Object.hasOwn(f.a,name)){
      const result=await f.a[name](...args);safe(result);results.push(result);return result;
    }
    throw Error('Unavailable fixture operation: '+name);
  };
  window.mall={call,scopedCall:async(id,...args)=>{assert.equal(id,world);return call(...args);},onUpdate(fn){update=fn;},onHarness(){}};
  await import('../src/ui/app.mjs?youtube-bridge-e2e');
  const panel=document.getElementById('panel');
  const btn=label=>[...panel.querySelectorAll('button')].find(b=>b.textContent===label);
  const field=label=>panel.querySelector('[aria-label="'+label+'"]');
  const until=async fn=>{for(let i=0;i<400;i++){const value=fn();if(value)return value;await new Promise(r=>setTimeout(r,5));}assert.fail(panel.textContent);};
  const broadcast=()=>calls.filter(c=>c.name.startsWith('broadcast'));
  const cleanDom=()=>{
    for(const secret of [ID,SECRET,CODE,ACCESS,REFRESH,AUTH,f.file])assert.equal(panel.outerHTML.includes(secret),false);
    assert.equal(panel.querySelector('a'),null);assert.equal(panel.querySelector('input[type=password]'),null);
  };
  const fill=()=>{
    const fieldId=field('Public YouTube live chat ID');fieldId.value=CHAT;fieldId.dispatchEvent(new window.Event('input'));
    const consent=field('Request read-only YouTube authorization');consent.checked=true;consent.dispatchEvent(new window.Event('change'));
  };
  const begin=()=>btn('Choose Desktop configuration and request authorization');
  const openPanel=async()=>{
    (await until(()=>btn('Broadcast District'))).click();await until(()=>field('Twitch read-only panel'));
    btn('YouTube').click();await until(()=>field('YouTube read-only panel'));
  };
  await openPanel();cleanDom();assert.equal(broadcast().length,0);
  assert.equal(begin().disabled,true);assert.equal(btn('Open official Google authorization').disabled,true);
  fill();assert.equal(f.confirms(),0);assert.equal(f.chooses(),0);
  begin().click();await until(()=>panel.textContent.includes('Authorization cancelled'));
  assert.equal(f.confirms(),1);assert.equal(f.chooses(),0);assert.equal(f.server(),undefined);assert.equal(f.opens(),0);
  approve=true;fill();begin().click();await until(()=>panel.textContent.includes('Ready to open official Google authorization'));
  const earlyTicket=f.a.broadcastYouTubeStatus().ticket;cleanDom();
  assert.equal(f.opens(),0);assert.equal(f.tokenCalls.length,0);assert.equal(f.fetchCalls.length,0);
  // A synthetic provider that knows the private nonce still cannot exchange
  // before the user's independent Open click.
  const early=f.callback(f.privateUrl());await tick();assert.equal(early.res.status,400);
  assert.equal(f.tokenCalls.length,0);assert.equal(f.readers(),0);
  btn('Refresh YouTube status').click();await until(()=>panel.textContent.includes('Connection failed'));
  assert.equal(btn('Open official Google authorization').disabled,true);cleanDom();
  fill();begin().click();await until(()=>panel.textContent.includes('Ready to open official Google authorization'));
  const ticket=f.a.broadcastYouTubeStatus().ticket;assert.notEqual(ticket,earlyTicket);
  assert.equal(f.confirms(),3);assert.equal(f.chooses(),2);
  assert.equal(f.fetchCalls.length,0);assert.equal(f.opens(),0);cleanDom();
  btn('Open official Google authorization').click();await until(()=>panel.textContent.includes('Waiting for your Google authorization'));
  const url=f.openUrl();assert.equal(url.origin+url.pathname,AUTH);assert.equal(url.searchParams.get('client_id'),ID);assert.equal(url.searchParams.get('scope'),SCOPE);
  assert.equal(f.opens(),1);assert.equal(f.tokenCalls.length,0);assert.equal(btn('Poll YouTube live chat').disabled,true);cleanDom();
  const callback=f.callback();await tick();assert.equal(callback.res.status,200);assert.equal(f.readers(),1);assert.equal(f.tokenCalls.length,1);
  assert.equal(f.fetchCalls.length,0);assert.equal(f.a.broadcastYouTubeStatus().state,'reading');
  btn('Refresh YouTube status').click();await until(()=>panel.textContent.includes('YouTube read-only session ready'));
  f.rows([...Array.from({length:100},(_,i)=>'fixture '+i),'<img src=x onerror=alert(1)> !dance']);
  btn('Poll YouTube live chat').click();await until(()=>panel.textContent.includes('Buffered local messages: 100'));
  assert.equal(f.fetchCalls.length,1);assert.equal(new URL(f.fetchCalls[0].url).searchParams.get('liveChatId'),CHAT);
  assert.equal(field('YouTube received text').children.length,0);assert.doesNotMatch(panel.textContent,/<img src=x/);
  btn('Read buffered YouTube messages').click();await until(()=>panel.textContent.includes('<img src=x onerror=alert(1)> !dance'));
  const history=field('YouTube received text');assert.equal(history.children.length,50);assert.equal(history.querySelector('img'),null);
  assert.match(history.textContent,new RegExp(new Date(BASE).toISOString().replace('.','\.')));assert.match(panel.textContent,/gap was reported/);
  cleanDom();assert.equal(f.a.broadcastYouTubeStatus().queuedEvents,0);
  assert.deepEqual(broadcast().filter(c=>['broadcastYouTubeOpen','broadcastYouTubePoll','broadcastYouTubeDrain'].includes(c.name)).map(c=>c.args),[[ticket],[ticket],[ticket]]);
  // Switching provider is cleanup of exactly the owned session, not an
  // automatic Twitch connection or another chat request.
  btn('Twitch').click();await until(()=>f.a.broadcastYouTubeStatus().state==='stopped');
  assert.equal(field('YouTube read-only panel'),null);assert.doesNotMatch(panel.textContent,/onerror=alert/);
  assert.equal(f.timers.size,0);assert.deepEqual(broadcast().filter(c=>c.name==='broadcastYouTubeStop').map(c=>c.args),[[ticket]]);
  assert.ok(!broadcast().some(c=>c.name.startsWith('broadcastTwitch')));
  // A late Begin after switching tabs must stop that exact returned ticket.
  btn('YouTube').click();await until(()=>field('YouTube read-only panel'));fill();waitConfirm={};
  begin().click();await until(()=>waitConfirm.resolve);
  const late=f.a.broadcastYouTubeStatus().ticket;assert.notEqual(late,ticket);
  btn('Twitch').click();waitConfirm.resolve(true);
  await until(()=>broadcast().some(c=>c.name==='broadcastYouTubeStop'&&c.args[0]===late));
  await until(()=>f.a.broadcastYouTubeStatus().state==='stopped');assert.equal(f.server().listening,false);
  assert.equal(f.opens(),1);assert.equal(f.tokenCalls.length,1);assert.equal(f.fetchCalls.length,1);
  // World change invalidates a pending approval before the native picker or
  // listener can run. Explicit main lifecycle cleanup is simulated here.
  btn('YouTube').click();await until(()=>field('YouTube read-only panel'));fill();waitConfirm={};
  begin().click();await until(()=>waitConfirm.resolve);
  const stale=f.a.broadcastYouTubeStatus().ticket,chooses=f.chooses();
  world='world-two';f.change({worldId:world,instance:{}});f.manager.clear();await update();waitConfirm.resolve(true);await tick();
  assert.equal(f.a.broadcastYouTubeStatus().state,'idle');assert.equal(f.chooses(),chooses);assert.ok(!broadcast().some(c=>c.world==='world-two'));
  assert.equal(field('Broadcast District'),null);
  waitConfirm=null;await openPanel();fill();begin().click();await until(()=>panel.textContent.includes('Ready to open official Google authorization'));
  const fresh=f.a.broadcastYouTubeStatus().ticket;assert.notEqual(fresh,stale);assert.notEqual(fresh,late);
  await assert.rejects(f.a.broadcastYouTubeOpen(stale));assert.throws(()=>f.a.broadcastYouTubeDrain(stale));assert.throws(()=>f.a.broadcastYouTubeStop(stale));
  assert.equal(f.a.broadcastYouTubeStatus().ticket,fresh);
  btn('Twitch').click();await until(()=>f.a.broadcastYouTubeStatus().state==='stopped');
  assert.deepEqual(broadcast().filter(c=>c.world==='world-two'&&c.name==='broadcastYouTubeStop').map(c=>c.args),[[fresh]]);
  assert.equal(f.tokenCalls.length,1);assert.equal(f.fetchCalls.length,1);assert.equal(f.opens(),1);
  safe(calls);safe(results);cleanDom();
  const wire=new URLSearchParams(f.tokenCalls[0].payload.toString()),rendererEvidence=JSON.stringify({calls,results,dom:panel.outerHTML});
  for(const secret of [f.file,url.searchParams.get('state'),url.searchParams.get('code_challenge'),wire.get('code_verifier')]){
    assert.ok(secret);assert.equal(rendererEvidence.includes(secret),false);
  }
  assert.deepEqual(fs.readdirSync(f.folder),['client.json']);assert.equal(fs.readFileSync(f.file,'utf8'),JSON.stringify(config));
  assert.deepEqual([...new Set(calls.map(c=>c.name))].filter(name=>!['summary','displayGet','cinematicGet','harnessState','caseBook','researchList','buildings','broadcastYouTubeBegin','broadcastYouTubeOpen','broadcastYouTubeStatus','broadcastYouTubePoll','broadcastYouTubeDrain','broadcastYouTubeStop'].includes(name)),[]);
});
