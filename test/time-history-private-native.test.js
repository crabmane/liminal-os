'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),net=require('node:net');
const {tempDir}=require('./tempdir'),{Harness}=require('../src/harness');
const {createWorkforcePrivateNative}=require('../src/desktop/workforce-private-native');
const {changeTimeTracker,readTimeTracker,portableTimeTracker,KEY}=require('../src/harness/time-tracker');
const loopback=process.env.LIMINAL_TEST_LOOPBACK==='1';
const unavailable={state:'unavailable',cleanupPending:false,cleanupFailed:false};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function settled(c){
 for(let i=0;i<100&&c.observe().cleanupPending;i++)await wait(5);
 assert.equal(c.observe().cleanupPending,false);assert.equal(c.observe().cleanupFailed,false);
}
function wire(url,transform=x=>x){
 const u=new URL(url),request='GET '+u.pathname+' HTTP/1.1\r\nHost: '+u.host+'\r\nAccept: application/json\r\nConnection: close\r\n\r\n';
 return new Promise((resolve,reject)=>{
   let out='';const socket=net.createConnection({host:'127.0.0.1',port:Number(u.port)},()=>socket.write(transform(request)));
   socket.setTimeout(1500,()=>socket.destroy());socket.on('data',x=>out+=x.toString('ascii'));socket.on('error',reject);
   socket.on('end',()=>resolve(out));socket.on('close',()=>resolve(out));
 });
}
function fixture(opts={}){
 let wall=1000,mono=1000,clock=Date.UTC(2026,11,25,12),copied=null,detail=null,reviewDetail=null,currentHook=null;
 const h=new Harness(tempDir('private-time-history-'),{now:()=>clock});
 const p=h.createProject({name:'PRIVATE_PROJECT_NAME'});
 const a=h.createAgent({name:'PRIVATE_EMPLOYEE',profession:'Engineer',provider:{kind:'scripted',script:[{say:'fixture'}]}});
 const q={projectId:p.id,department:'all',employeeId:null};
 const s={organizationId:'PRIVATE_ORG',worldId:'PRIVATE_WORLD',scope:'PRIVATE_SCOPE',owner:{},instance:{},harness:h};
 let active=s;
 let v=readTimeTracker(h),r=changeTimeTracker(h,{op:'start',projectId:p.id,expectedRevision:v.revision});clock+=12345;
 v=changeTimeTracker(h,{op:'stop',id:r.active.id,expectedRevision:r.revision});
 const c=createWorkforcePrivateNative({current:()=>{currentHook?.();return active;},
  confirm:async(owner,d)=>{assert.equal(owner,s.owner);reviewDetail=d;return opts.confirm?opts.confirm(d):true;},
  reveal:async(owner,d)=>{assert.equal(owner,s.owner);detail=d;return opts.reveal?opts.reveal(d):true;},
  copy:url=>{copied=url;return opts.copy?.();},now:()=>wall,elapsed:()=>mono});
 const history=()=>readTimeTracker(h);
 const mutateStart=()=>{const old=history();return changeTimeTracker(h,{op:'start',projectId:p.id,expectedRevision:old.revision});};
 return {h,p,a,q,s,c,history,mutateStart,review:()=>c.reviewTimeHistory(s.worldId,s.scope,history().revision),
  workforce:()=>c.review(s.worldId,s.scope,q),copied:()=>copied,detail:()=>detail,reviewDetail:()=>reviewDetail,
  change:x=>active=x,advance:ms=>{wall+=ms;mono+=ms;},wallBack:()=>wall--,monoBack:()=>mono--,currentHook:fn=>{currentHook=fn;},
  close:()=>{c.clear();h.close();}};
}

test('one exact controller slot across workforce/history and distinct native ticket methods, no URL/body to caller',async()=>{
 const f=fixture();try{
  const a=await f.review();
  assert.deepEqual(Object.keys(a).sort(),['status','ticket']);assert.equal(a.status,'approved-awaiting-dispatch');
  assert.match(f.reviewDetail().detail,/"recordedWallMs":12345/);assert.doesNotMatch(f.reviewDetail().detail,/PRIVATE_|[a-f0-9]{8}-/);
  assert.match(f.reviewDetail().message,/Time Tracker history/);assert.equal(f.reviewDetail().defaultId,0);assert.equal(f.reviewDetail().cancelId,0);
  assert.equal(f.copied(),null);assert.equal(f.detail(),null);
  await assert.rejects(f.workforce());await assert.rejects(()=>f.c.dispatch(a.ticket));
  assert.deepEqual(await f.c.copyUrl(a.ticket),{status:'unavailable'});
  assert.deepEqual(f.c.statusFor(a.ticket),unavailable);assert.deepEqual(f.c.stop(a.ticket),unavailable);
  assert.deepEqual(f.c.stopTimeHistory(a.ticket,'extra'),unavailable);
  assert.equal(f.c.statusTimeHistory(a.ticket).state,'approved-awaiting-dispatch');
  assert.equal(f.c.stopTimeHistory(a.ticket).state,'stopped');
  assert.equal(f.c.statusTimeHistory(a.ticket).state,'stopped');
  const w=await f.workforce();assert.equal(w.status,'approved-awaiting-dispatch');
  await assert.rejects(f.review());await assert.rejects(()=>f.c.dispatchTimeHistory(w.ticket));
  assert.deepEqual(f.c.stopTimeHistory(w.ticket),unavailable);assert.deepEqual(f.c.statusTimeHistory(a.ticket),unavailable);
  assert.equal(f.c.statusFor(w.ticket).state,'approved-awaiting-dispatch');
  assert.equal(f.c.stop(w.ticket).state,'stopped');
 }finally{f.close();}
});

test('denied native approval, revoked scope, same historical counts with changed exact revision, late clear and malformed request',async()=>{
 let release;const f=fixture({confirm:()=>new Promise(r=>release=r)});
 try{
  let pending=f.review();release(false);assert.equal((await pending).status,'cancelled');
  pending=f.review();f.change({...f.s,instance:{}});release(true);assert.equal((await pending).status,'cancelled');f.change(f.s);
  pending=f.review();const before=portableTimeTracker(f.h,f.history().revision);f.mutateStart();
  const after=portableTimeTracker(f.h,f.history().revision);assert.equal(before,after,'active start changes revision, not counts');
  release(true);assert.equal((await pending).status,'cancelled');
  pending=f.review();f.c.clear();release(true);assert.equal((await pending).status,'cancelled');
  assert.equal(f.c.observe().ticket,null);assert.equal(f.copied(),null);
  for(const q of [{revision:f.history().revision},'not-revision',undefined,new Proxy({},{get(){throw Error('must not access');}})]){
   assert.equal((await f.c.reviewTimeHistory(f.s.worldId,f.s.scope,q)).status,'unavailable');
  }
  await assert.rejects(()=>f.c.reviewTimeHistory(f.s.worldId,f.s.scope,f.history().revision,'extra'));
  assert.equal((await f.c.reviewTimeHistory('foreign',f.s.scope,f.history().revision)).status,'unavailable');
 }finally{f.close();}
});

test('final trusted scope callback changes SQLite revision without changing historical bytes: no approval dispatch',async()=>{
 const f=fixture();try{
  const a=await f.review();let calls=0;const previous=f.history();
  f.currentHook(()=>{if(++calls===2)f.mutateStart();});
  await assert.rejects(()=>f.c.dispatchTimeHistory(a.ticket));
  assert.notEqual(f.history().revision,previous.revision);
  assert.equal(f.c.observe().ticket,null);assert.equal(f.copied(),null);
 }finally{f.close();}
});

test('actual local TCP history route exact profile and one-shot after explicit copy, reject early reveal/wrong path/token/headers',{skip:!loopback},async()=>{
 let release;const f=fixture({reveal:()=>new Promise(r=>release=r)});
 try{
  const before=f.h.get('SELECT value FROM settings WHERE key=?',KEY).value;
  const a=await f.review();await assert.rejects(()=>f.c.dispatchTimeHistory(a.ticket,'extra'));
  assert.deepEqual(await f.c.dispatchTimeHistory(a.ticket),{status:'listening',ticket:a.ticket});
  const waiting=f.c.copyTimeHistoryUrl(a.ticket);
  const url=f.detail().detail.split('\n')[0];
  assert.match(url,/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}\/private-time-history\/[A-Za-z0-9_-]{43}$/);
  assert.equal(f.copied(),null);assert.equal(await wire(url),'','native reveal alone is not copy authorization');
  release(true);assert.equal((await waiting).status,'copied');assert.equal(f.copied(),url);
  assert.equal((await f.c.copyTimeHistoryUrl(a.ticket)).status,'unavailable');
  assert.doesNotMatch(JSON.stringify(f.c.observe()),/127\.0\.0\.1|private-time-history|12345/);
  assert.equal(await wire(url,x=>x.replace('/private-time-history/','/private-workforce/')),'');
  assert.equal(await wire(url,x=>x.replace('/private-time-history/','/private-time-history/x')),'');
  assert.equal(await wire(url,x=>x.replace('Connection: close','Content-Length: 0\r\nConnection: close')),'');
  assert.equal(await wire(url,x=>x+'body'),'');
  const body=portableTimeTracker(f.h,f.history().revision);
  assert.equal(await wire(url),'HTTP/1.1 200 OK\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: '+Buffer.byteLength(body)+'\r\nConnection: close\r\nCache-Control: no-store, private, max-age=0\r\n\r\n'+body);
  await settled(f.c);assert.equal(f.c.statusTimeHistory(a.ticket).state,'consumed');
  assert.deepEqual(f.c.statusFor(a.ticket),unavailable);await assert.rejects(()=>wire(url));
  assert.equal(f.h.get('SELECT value FROM settings WHERE key=?',KEY).value,before);
 }finally{f.close();}
});

test('actual TCP stale exact revision including same body, expired or foreign scope refuses and closes',{skip:!loopback},async()=>{
 for(const mutate of ['revision','expiry','owner','world']){
  const f=fixture();try{
   const a=await f.review();await f.c.dispatchTimeHistory(a.ticket);await f.c.copyTimeHistoryUrl(a.ticket);
   const url=f.copied();assert.ok(url);
   if(mutate==='revision')f.mutateStart();
   if(mutate==='expiry')f.advance(30001);
   if(mutate==='owner')f.change({...f.s,owner:{}});
   if(mutate==='world')f.change({...f.s,worldId:'foreign'});
   assert.equal(await wire(url),'');await settled(f.c);
   await assert.rejects(()=>wire(url));
  }finally{f.close();}
 }
});

test('late copy approval after Stop, rollback, exact revision, and copy callback scope change never serves stale history',{skip:!loopback},async()=>{
 for(const mutate of ['stop','rollback','revision','copy']){
  let release,f;
  f=fixture({reveal:()=>new Promise(r=>release=r),copy:()=>{if(mutate==='copy')f.change({...f.s,owner:{}});}});
  try{
   const a=await f.review();await f.c.dispatchTimeHistory(a.ticket);
   const pending=f.c.copyTimeHistoryUrl(a.ticket),url=f.detail().detail.split('\n')[0];
   if(mutate==='stop')f.c.stopTimeHistory(a.ticket);
   if(mutate==='rollback')f.wallBack();
   if(mutate==='revision')f.mutateStart();
   release(true);assert.equal((await pending).status,'cancelled');
   if(mutate!=='copy')assert.equal(f.copied(),null);
   await settled(f.c);await assert.rejects(()=>wire(url));
  }finally{f.close();}
 }
});

test('unconfirmed asynchronous or throwing native copy closes history without serving',{skip:!loopback},async()=>{
 for(const copy of [()=>Promise.resolve(),()=>{throw Error('clipboard unavailable');}]){
  const f=fixture({copy});try{
   const a=await f.review();await f.c.dispatchTimeHistory(a.ticket);
   assert.equal((await f.c.copyTimeHistoryUrl(a.ticket)).status,'unavailable');
   const url=f.detail().detail.split('\n')[0];await settled(f.c);
   await assert.rejects(()=>wire(url));
  }finally{f.close();}
 }
});

test('reviewer actual final scope callback rolls wall or elapsed clock back before serving', {skip:!loopback}, async()=>{
 for(const rollback of ['wall','elapsed','expiry']){
  const f=fixture();try{
   const a=await f.review();await f.c.dispatchTimeHistory(a.ticket);await f.c.copyTimeHistoryUrl(a.ticket);
   let calls=0;f.currentHook(()=>{if(++calls===2){if(rollback==='wall')f.wallBack();else if(rollback==='elapsed')f.monoBack();else f.advance(30001);}});
   const out=await wire(f.copied());
   assert.equal(calls,2,'both trusted scope samples ran');
   assert.equal(out,'',rollback+' rollback in final trusted scope callback must not send body');
   await settled(f.c);await assert.rejects(()=>wire(f.copied()));
  }finally{f.close();}
 }
});

test('actual final SQLite snapshot also cannot move elapsed clock backward before body egress',{skip:!loopback},async()=>{
 const f=fixture();try{
  const a=await f.review();await f.c.dispatchTimeHistory(a.ticket);await f.c.copyTimeHistoryUrl(a.ticket);
  const original=f.h.get.bind(f.h);let snapshots=0;
  f.h.get=(sql,...args)=>{
   const row=original(sql,...args);
   if(sql.includes('FROM settings WHERE key=')&&args.at(-1)===KEY&&++snapshots===2)f.monoBack();
   return row;
  };
  assert.equal(await wire(f.copied()),'');
  assert.equal(snapshots,2,'both actual SQLite reads ran once');
  await settled(f.c);await assert.rejects(()=>wire(f.copied()));
 }finally{f.close();}
});
