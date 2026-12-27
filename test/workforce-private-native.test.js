'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),net=require('node:net');
const {tempDir}=require('./tempdir'),{Harness}=require('../src/harness');
const {createWorkforcePrivateNative}=require('../src/desktop/workforce-private-native');
const {workforceView}=require('../src/harness/workforce');
const {portable}=require('../src/harness/workforce-portable');
const loopback=process.env.LIMINAL_TEST_LOOPBACK==='1';
function fixture(opts={}){
 const h=new Harness(tempDir('workforce-private-'));
 const p=h.createProject({name:'PRIVATE_PROJECT'});
 const a=h.createAgent({name:'PRIVATE_EMPLOYEE',profession:'Engineer',provider:{kind:'scripted',script:[{say:'fixture'}]}});
 const t=h.createTask({agentId:a.id,projectId:p.id,title:'PRIVATE_TITLE',goal:'PRIVATE_GOAL'});
 const q={projectId:p.id,department:'all',employeeId:null},s={organizationId:'org',worldId:'world',scope:'scope',owner:{},instance:{},harness:h};
 let copied=null,detail=null,reviewDetail=null,active=s,wall=10,mono=10;
 const c=createWorkforcePrivateNative({current:()=>active,confirm:async(owner,d)=>{assert.equal(owner,s.owner);reviewDetail=d;return opts.confirm?opts.confirm(d):true;},
 reveal:async(owner,d)=>{assert.equal(owner,s.owner);detail=d;return opts.reveal?opts.reveal(d):true;},copy:url=>{copied=url;},now:()=>wall,elapsed:()=>mono});
 return {h,p,a,t,q,s,c,review:()=>c.review('world','scope',q),copied:()=>copied,detail:()=>detail,reviewDetail:()=>reviewDetail,
 change:x=>active=x,advance:ms=>{wall+=ms;mono+=ms;},close:()=>{c.clear();h.close();}};
}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function settled(c){for(let i=0;i<100&&c.observe().cleanupPending;i++)await wait(5);assert.equal(c.observe().cleanupPending,false);assert.equal(c.observe().cleanupFailed,false);}
function wire(url,transform=x=>x){
 const u=new URL(url),request='GET '+u.pathname+' HTTP/1.1\r\nHost: '+u.host+'\r\nAccept: application/json\r\nConnection: close\r\n\r\n';
 return new Promise((res,rej)=>{
  let out='';const socket=net.createConnection({host:'127.0.0.1',port:Number(u.port)},()=>socket.write(transform(request)));
  socket.setTimeout(1500,()=>socket.destroy());socket.on('data',x=>out+=x.toString('ascii'));socket.on('error',rej);socket.on('end',()=>res(out));socket.on('close',()=>res(out));
 });
}
test('actual SQLite count projection byte-for-byte matches existing UI export, no identity or task prose',async()=>{
 const f=fixture();try{
 const {portableWorkforceCounts}=await import('../src/ui/workforce-panel.mjs');
 const out=portable(f.h,f.q);assert.equal(out,portableWorkforceCounts(workforceView(f.h,f.q),f.q));
 assert.doesNotMatch(out,/PRIVATE|scopeTicket|[a-f0-9]{8}-/);assert.equal(JSON.parse(out).tasks.queued,1);
 }finally{f.close();}
});
test('denial, stale scope, reentrant/late review cancel and exact current report changes never dispatch',async()=>{
 let release;const f=fixture({confirm:()=>new Promise(r=>release=r)});
 try{
 const pending=f.review();assert.equal(f.c.observe().state,'confirming');f.c.clear();release(true);assert.deepEqual(await pending,{status:'cancelled'});assert.equal(f.c.observe().ticket,null);
 assert.equal(f.copied(),null);
 const changed=f.review();f.change({...f.s,instance:{}});release(true);assert.equal((await changed).status,'cancelled');
 f.change(f.s);const denied=f.review();release(false);assert.equal((await denied).status,'cancelled');
 const stale=f.review();f.h.cancelTask(f.t.id);release(true);assert.equal((await stale).status,'cancelled');
 assert.equal(f.reviewDetail().defaultId,0);assert.equal(f.reviewDetail().cancelId,0);
 assert.equal((await f.c.review('world','scope',new Proxy(f.q,{ownKeys(){throw Error('must not invoke');}}))).status,'unavailable');
 }finally{f.close();}
});
test('exact disposable IPv4 response, wrong token/headers/body refused; explicit copy only, one use and observed close',{skip:!loopback},async()=>{
 const f=fixture();
 try{
 const a=await f.review();assert.equal(a.status,'approved-awaiting-dispatch');assert.equal(f.copied(),null);assert.equal(f.detail(),null);
 const d=await f.c.dispatch(a.ticket);assert.deepEqual(d,{status:'listening',ticket:a.ticket});assert.equal(f.copied(),null);
 await assert.rejects(()=>f.c.dispatch(a.ticket));assert.equal((await f.c.copyUrl(a.ticket)).status,'copied');
 const url=f.copied();assert.match(url,/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}\/private-workforce\/[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/);assert.doesNotMatch(JSON.stringify(f.c.observe()),/127\.0\.0\.1|private-workforce/);
 assert.equal((await f.c.copyUrl(a.ticket)).status,'unavailable');
 assert.equal(await wire(url,x=>x.replace('/private-workforce/','/private-wrong/')),'');
 assert.equal(await wire(url,x=>x.replace('Connection: close','Content-Length: 0\r\nConnection: close')),'');
 assert.equal(await wire(url,x=>x+'body'),'');
 const expected=portable(f.h,f.q);assert.equal(await wire(url),'HTTP/1.1 200 OK\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: '+Buffer.byteLength(expected)+'\r\nConnection: close\r\nCache-Control: no-store, private, max-age=0\r\n\r\n'+expected);
 await settled(f.c);assert.equal(f.c.observe().state,'consumed');await assert.rejects(()=>wire(url));
 }finally{f.close();}
});
test('actual local listener invalidates late native copy after scope or report change and dual age expiry',{skip:!loopback},async()=>{
 let release;const f=fixture({reveal:()=>new Promise(r=>release=r)});
 try{
 let a=await f.review();await f.c.dispatch(a.ticket);
 const pending=f.c.copyUrl(a.ticket);f.c.clear();release(true);assert.equal((await pending).status,'cancelled');assert.equal(f.copied(),null);await settled(f.c);
 a=await f.review();await f.c.dispatch(a.ticket);const late=f.c.copyUrl(a.ticket);f.advance(30001);release(true);assert.equal((await late).status,'cancelled');assert.equal(f.copied(),null);f.c.clear();await settled(f.c);
 a=await f.review();await f.c.dispatch(a.ticket);const changed=f.c.copyUrl(a.ticket);f.h.cancelTask(f.t.id);release(true);assert.equal((await changed).status,'cancelled');assert.equal(f.copied(),null);f.c.clear();await settled(f.c);
 }finally{f.close();}
});
test('changed source after copied capability refuses actual request, no stale count disclosure',{skip:!loopback},async()=>{
 const f=fixture();try{
 const a=await f.review();await f.c.dispatch(a.ticket);await f.c.copyUrl(a.ticket);
 f.h.cancelTask(f.t.id);assert.equal(await wire(f.copied()),'');await settled(f.c);
 }finally{f.close();}
});
test('exact ticket terminal status is scoped to one cohort, never leaked to old, forged or foreign ticket',{skip:!loopback},async()=>{
 const f=fixture(),unavailable={state:'unavailable',cleanupPending:false,cleanupFailed:false};
 try{
  const first=await f.review();assert.equal(f.c.stop(first.ticket).state,'stopped');
  assert.equal(f.c.statusFor(first.ticket).state,'stopped');
  const second=await f.review();assert.deepEqual(f.c.statusFor(first.ticket),unavailable);
  await f.c.dispatch(second.ticket);assert.deepEqual(f.c.stop(first.ticket),unavailable);
  assert.deepEqual(f.c.statusFor('00000000-0000-4000-8000-000000000000'),unavailable);
  await f.c.copyUrl(second.ticket);assert.match(await wire(f.copied()),/^HTTP\/1.1 200 OK/);
  await settled(f.c);
  assert.equal(f.c.statusFor(second.ticket).state,'consumed');
  assert.deepEqual(f.c.statusFor(first.ticket),unavailable);
  assert.deepEqual(f.c.stop(first.ticket),unavailable);
  assert.deepEqual(f.c.stop('00000000-0000-4000-8000-000000000000'),unavailable);
  f.change({...f.s,owner:{}});assert.deepEqual(f.c.statusFor(second.ticket),unavailable);
  f.change(f.s);assert.deepEqual(f.c.statusFor(second.ticket),unavailable);f.c.clear();
 }finally{f.close();}
});
