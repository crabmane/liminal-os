'use strict';
// Optional real local TCP only: no OBS, public server or provider.
const test=require('node:test'),assert=require('node:assert/strict'),http=require('node:http'),net=require('node:net'),{createHash}=require('node:crypto');
const {createObsOverlay,VERSION,LIMITS}=require('../src/core/obs-overlay');
function fixture(t){
 let area={organizationId:'private-org',worldId:'private-world',instance:{},owner:{}},now=1000;
 const overlay=createObsOverlay({enabled:true},{scope:()=>area,now:()=>now});
 t.after(()=>overlay.clear());return {overlay,advance:x=>now+=x,change:()=>{area={...area,instance:{}};}};
}
function get(url,opts={}){return new Promise((resolve,reject)=>{
 const q=http.request(url,{agent:false,timeout:3000,...opts},r=>{let body='';r.setEncoding('utf8');r.on('data',x=>body+=x);r.on('end',()=>resolve({status:r.statusCode,headers:r.headers,body}));});
 q.on('timeout',()=>q.destroy(Error('local timeout')));q.on('error',reject);q.end();
});}
function raw(url,request){return new Promise((resolve,reject)=>{
 const u=new URL(url),s=net.connect({host:'127.0.0.1',port:Number(u.port)});let result='';
 s.setTimeout(3000,()=>{s.destroy();reject(Error('local timeout'));});
 s.on('data',x=>result+=x);s.on('error',e=>e.code==='ECONNRESET'?resolve(result):reject(e));s.on('close',()=>resolve(result));s.on('connect',()=>s.end(request));
});}
async function settled(o){for(let i=0;i<200;i++){const s=o.status();if(!s.cleanupPending){assert.equal(s.closeConfirmed,true);assert.equal(s.listenerOpen,false);assert.equal(s.bindingPending,false);assert.equal(s.trackedSockets,0);assert.equal(s.cleanupFailed,false);return;}await new Promise(r=>setTimeout(r,5));}assert.fail('native closure not confirmed');}
test('actual local HTML, strict exact JSON, CSP hashes, freshness and scoped teardown',async t=>{
 const f=fixture(t),{url}=await f.overlay.start({approved:true,providers:['twitch','youtube']});
 const p=new URL(url);assert.equal(p.hostname,'127.0.0.1');assert.match(p.pathname,/^\/overlay\/[A-Za-z0-9_-]{43}$/);
 const page=await get(url);assert.equal(page.status,200);assert.match(page.body,/LIMINAL OS · Broadcast/);assert.match(page.body,/not channel broadcast status/);
 assert.doesNotMatch(page.body,/private-org|private-world|https?:\/\//);assert.equal(page.headers['cache-control'],'no-store, max-age=0');assert.equal(page.headers['referrer-policy'],'no-referrer');assert.equal(page.headers['access-control-allow-origin'],undefined);
 for(const tag of ['script','style']){const content=new RegExp('<'+tag+'>([^]*?)</'+tag+'>').exec(page.body)[1];assert.ok(page.headers['content-security-policy'].includes("'sha256-"+createHash('sha256').update(content).digest('base64')+"'"));}
 const stateUrl=url+'/state',unknown={version:VERSION,providers:{twitch:'unknown',youtube:'unknown'}};
 assert.deepEqual(JSON.parse((await get(stateUrl)).body),unknown);
 const good={version:VERSION,providers:{twitch:'live',youtube:'disconnected'}};f.overlay.update(good);
 assert.deepEqual(JSON.parse((await get(stateUrl)).body),good);
 f.advance(LIMITS.freshMs+1);assert.deepEqual(JSON.parse((await get(stateUrl)).body),unknown);
 f.overlay.update(good);assert.throws(()=>f.overlay.update({...good,title:'<script>secret</script>'}));assert.deepEqual(JSON.parse((await get(stateUrl)).body),unknown);
 f.change();await assert.rejects(get(stateUrl));await settled(f.overlay);
 await assert.rejects(get(url));
});
test('real requests reject foreign Host/path, origin, credentials, framing, duplicate headers and unsupported methods',async t=>{
 const f=fixture(t),{url}=await f.overlay.start({approved:true,providers:['kick']});const p=new URL(url);
 for(const [target,opts] of [[url+'?x=1',{}],[url+'/other',{}],[url,{method:'POST'}],[url,{headers:{Host:'localhost:'+p.port}}],[url,{headers:{Origin:'https://evil.invalid'}}],[url,{headers:{Referer:'http://127.0.0.1/'}}],[url,{headers:{Cookie:'private'}}],[url,{headers:{Authorization:'private'}}],[url,{headers:{'Sec-Fetch-Site':'cross-site'}}]]){
   const r=await get(target,opts);assert.equal(r.status,400);assert.equal(r.body,'');
 }
 for(const headers of ['Host: '+p.host+'\r\nHost: '+p.host,'Host: '+p.host+'\r\nExpect: 100-continue','Host: '+p.host+'\r\nTransfer-Encoding: chunked','Host: '+p.host+'\r\nContent-Length: 1']){
   const result=await raw(url,'GET '+p.pathname+' HTTP/1.1\r\n'+headers+'\r\nConnection: close\r\n\r\n');
   assert.doesNotMatch(result,/HTTP\/1\.1 (200|100)|LIMINAL OS/);
 }
 f.overlay.stop();await settled(f.overlay);
});
test('native same-turn stop during bind waits for actual close and invalidates secret path',async t=>{
 const f=fixture(t),start=f.overlay.start({approved:true,providers:['twitch']});const s=f.overlay.stop();assert.equal(s.bindingPending,true);assert.equal(s.cleanupPending,true);await assert.rejects(start);await settled(f.overlay);
});
test('served browser script renders only fixed provider labels and clears on stale network failure',async t=>{
 const {parseHTML}=require('linkedom'),vm=require('node:vm');
 const f=fixture(t),{url}=await f.overlay.start({approved:true,providers:['twitch','youtube']});
 f.overlay.update({version:VERSION,providers:{twitch:'live',youtube:'disconnected'}});
 const page=await get(url),{document,window}=parseHTML(page.body),location={pathname:new URL(url).pathname};
 const tick=()=>new Promise(r=>setTimeout(r,10));let refresh,inFlight,fail=false;
 vm.runInNewContext(document.querySelector('script').textContent,{document,window,location,AbortController,Uint8Array,TextDecoder,setTimeout,clearTimeout,clearInterval:()=>{},setInterval:(fn,ms)=>{assert.equal(ms,LIMITS.refreshMs);refresh=fn;},
  fetch:(path,opts)=>{assert.equal(path,location.pathname+'/state');assert.equal(opts.credentials,'omit');assert.equal(opts.referrerPolicy,'no-referrer');inFlight=fail?Promise.reject(Error('synthetic unavailable')):get(new URL(path,url)).then(r=>new Response(r.body,{status:r.status,headers:r.headers}));return inFlight;}});
 await inFlight;await tick();
 assert.equal(document.querySelector('#rows').textContent,'Twitch: ConnectedYouTube: Disconnected');
 f.advance(LIMITS.freshMs+1);await refresh();assert.equal(document.querySelector('#rows').textContent,'Twitch: UnknownYouTube: Unknown');
 fail=true;await refresh();assert.equal(document.querySelector('#rows').textContent,'');assert.match(document.querySelector('#note').textContent,/unavailable/);
 f.overlay.stop();await settled(f.overlay);
});
test('pagehide aborts pending browser fetch, clears interval and refuses late repaint; malformed/oversized responses stop polling',async t=>{
 const {parseHTML}=require('linkedom'),vm=require('node:vm');
 const f=fixture(t),{url}=await f.overlay.start({approved:true,providers:['twitch']});
 const page=await get(url),tick=()=>new Promise(r=>setImmediate(r));
 function load(fetcher){
   const {document,window}=parseHTML(page.body);let refresh,cleared=0,calls=0,signal;
   vm.runInNewContext(document.querySelector('script').textContent,{document,window,location:{pathname:new URL(url).pathname},AbortController,Uint8Array,TextDecoder,setTimeout,clearTimeout,
     setInterval:fn=>{refresh=fn;return 42;},clearInterval:id=>{assert.equal(id,42);cleared++;},
     fetch:(_path,opts)=>{calls++;signal=opts.signal;return fetcher();}});
   return {document,window,calls:()=>calls,cleared:()=>cleared,signal:()=>signal,refresh:()=>refresh()};
 }
 const value={version:VERSION,providers:{twitch:'live'}};
 const headers={'content-type':'application/json; charset=utf-8'};
 let release;const late=load(()=>new Promise(r=>release=r));
 late.window.dispatchEvent(new late.window.Event('pagehide'));assert.equal(late.signal().aborted,true);assert.equal(late.cleared(),1);
 release(new Response(JSON.stringify(value),{headers}));await tick();await late.refresh();assert.equal(late.calls(),1);assert.equal(late.document.querySelector('#rows').textContent,'');
 let pendingRead,readerCancelled=0;
 const pending=load(async()=>({ok:true,headers:new Headers(headers),body:{getReader:()=>({read:()=>new Promise(r=>pendingRead=r),cancel:()=>{readerCancelled++;}})}}));
 await tick();pending.window.dispatchEvent(new pending.window.Event('pagehide'));assert.equal(readerCancelled,1);
 pendingRead({done:false,value:new TextEncoder().encode(JSON.stringify(value))});await tick();await pending.refresh();assert.equal(pending.calls(),1);assert.equal(pending.document.querySelector('#rows').textContent,'');
 let cancelled=0,reads=0,textCalls=0;
 const oversized=load(async()=>({ok:true,headers:new Headers(headers),text:()=>{textCalls++;return '';},body:{getReader:()=>({read:async()=>{reads++;return {done:false,value:new Uint8Array(257)};},cancel:()=>{cancelled++;}})}}));
 await tick();assert.equal(reads,1);assert.equal(cancelled,1);assert.equal(textCalls,0);assert.equal(oversized.cleared(),1);await oversized.refresh();assert.equal(oversized.calls(),1);
 for(const response of [new Response('bad',{status:400,headers}),new Response('x',{headers:{...headers,'content-length':'257'}}),{ok:true,headers:new Headers(headers),text(){assert.fail('unbounded text read');}},new Response(JSON.stringify({...value,extra:'private'}),{headers}),new Response(new Uint8Array([0xff]),{headers})]){
   const invalid=load(async()=>response);await tick();assert.equal(invalid.cleared(),1);await invalid.refresh();assert.equal(invalid.calls(),1);assert.equal(invalid.document.querySelector('#rows').textContent,'');
 }
 f.overlay.stop();await settled(f.overlay);
});
