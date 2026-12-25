// Actual Station DOM -> production privileged YouTube session -> production
// OAuth coordinator/reader. Native choices, OS browser and provider wire
// transport are synthetic; no Electron process, real listener or account.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {EventEmitter} from 'node:events';
import {createRequire} from 'node:module';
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
function fixture(t,{confirmation=async()=>true,picker,holdBind=false,holdExchange=false,holdPoll=false,openBrowser,malformedUrl=false,cleanupFailure=false,holdClose=false,canProceed=()=>true}={}){
 const folder=dir(t),file=path.join(folder,'client.json');fs.writeFileSync(file,encoded(config));
 let area={organizationId:'fixture-org',worldId:'world-one',instance:{},owner:{}},wall=BASE,elapsed=1000,server,handler,bind,reply,openUrl,heldResponse,heldPoll,privateUrl,closeCallback,confirms=0,chooses=0,opens=0,readerCount=0;
 const tokenCalls=[],fetchCalls=[],timers=new Map();let timerId=0;
 const schedule=(fn,ms)=>{const id=++timerId;timers.set(id,{fn,ms});return id;},clear=id=>timers.delete(id);
 const clocks={wallNow:()=>wall,elapsedNow:()=>elapsed};
 const createServer=(_opts,cb)=>{
   handler=cb;server=new EventEmitter();server.listening=false;
   server.address=()=>({address:'127.0.0.1',family:'IPv4',port:PORT});
   server.listen=opts=>{assert.deepEqual(opts,{host:'127.0.0.1',port:0,exclusive:true});bind=()=>{server.listening=true;server.emit('listening');};if(!holdBind)queueMicrotask(bind);};
   server.close=cb=>{if(server.listening){server.listening=false;if(holdClose)closeCallback=cb;else cb?.();}else cb?.(Object.assign(Error('not running'),{code:'ERR_SERVER_NOT_RUNNING'}));};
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
 const manager=createYouTubeSession({scope:()=>area,canProceed,confirm:async input=>{assert.deepEqual(input,selected);confirms++;return confirmation();},
   selectConfig:async()=>{chooses++;return picker?picker():file;},openBrowser:async url=>{opens++;openUrl=new URL(url);if(openBrowser)await openBrowser(url);},
   coordinatorFactory:(cfg,deps)=>{
     const actual=createYouTubeLoopbackCoordinator(cfg,{...deps,...clocks,createServer,request,setTimer:schedule,clearTimer:clear});
     return {...actual,stop:()=>{const result=actual.stop();if(cleanupFailure)throw Error(SECRET);return result;},start:async approval=>{const result=await actual.start(approval);if(result.authorizationUrl)privateUrl=new URL(result.authorizationUrl);return malformedUrl?{...result,authorizationUrl:'https://evil.test/'+SECRET}:result;}};
   },
   readerFactory:(cfg,deps)=>{readerCount++;return createYouTubeReader(cfg,{...deps,...clocks,fetch:fetcher});},now:()=>wall,elapsedNow:()=>elapsed,setTimer:schedule,clearTimer:clear});
 function callback(aUrl=openUrl){
   const socket=new EventEmitter();Object.assign(socket,{remoteAddress:'127.0.0.1',localAddress:'127.0.0.1',localPort:PORT,destroyed:false,destroy(){if(!this.destroyed){this.destroyed=true;this.emit('close');}}});
   server.emit('connection',socket);const req=new EventEmitter();Object.assign(req,{socket,method:'GET',rawHeaders:['Host','127.0.0.1:'+PORT],complete:true,url:'/?'+new URLSearchParams({code:CODE,state:aUrl.searchParams.get('state')})});
   const res=new EventEmitter();res.writeHead=(status,headers)=>{res.status=status;res.headers=headers;};res.end=(body,cb)=>{res.body=body;cb?.();};reply=res;
   handler(req,res);req.emit('end');return {socket,res};
 }
 t.after(()=>manager.clear());
 return {file,folder,a:manager.actions,manager,tokenCalls,fetchCalls,timers,releaseClose:err=>closeCallback?.(err),closePending:()=>typeof closeCallback==='function',server:()=>server,bind:()=>bind(),openUrl:()=>openUrl,privateUrl:()=>privateUrl,callback,
   confirms:()=>confirms,chooses:()=>chooses,opens:()=>opens,readers:()=>readerCount,change:changes=>{area={...area,...changes};},
   advance:ms=>{wall+=ms;elapsed+=ms;},advanceWall:ms=>{wall+=ms;},advanceElapsed:ms=>{elapsed+=ms;},rows:x=>{rows=x;},page:x=>{nextPage=x;},releaseExchange:()=>heldResponse?.(),releasePoll:()=>heldPoll?.()};
}

export { fixture,safe,ID,SECRET,CODE,ACCESS,REFRESH,PORT,BASE,CHAT,selected,config,encoded,tick,dir,AUTH,TOKEN,SCOPE,ENDPOINT };
