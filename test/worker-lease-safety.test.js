'use strict';
// Worker-link lifecycle fixtures only. No TLS socket or model provider runs.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {EventEmitter}=require('node:events');
const {randomUUID}=require('node:crypto');
const {WorkerNode,MAX_LINK_LEASES}=require('../src/harness/worker');
const {PROTOCOL}=require('../src/harness/workers');
const {tempDir}=require('./tempdir');
const CAPS={needs:['model:scripted'],models:[]};
class FakeSocket extends EventEmitter {
  constructor(){super();this.writable=true;this.destroyed=false;this.sent=[];}
  setTimeout(){} setNoDelay(){} setEncoding(){}
  write(line){this.sent.push(JSON.parse(line));return true;}
  receive(frame){this.emit('data',Buffer.from(JSON.stringify(frame)+'\n','utf8'));}
  destroy(){if(this.destroyed)return;this.destroyed=true;this.writable=false;this.emit('close');}
  results(){return this.sent.filter(f=>f.t==='result');}
}
function defer(){let resolve,reject;const promise=new Promise((y,n)=>{resolve=y;reject=n;});return {promise,resolve,reject};}
const flush=()=>new Promise(r=>setImmediate(r));
async function until(fn){for(let i=0;i<100;i++){if(fn())return;await new Promise(r=>setTimeout(r,5));}throw Error('Fixture did not progress');}
function fixture(t,{concurrency=2,discover=async()=>CAPS}={}){
  const dir=tempDir('worker-lease-fixture-'),workerId=randomUUID();
  fs.writeFileSync(path.join(dir,'worker.json'),JSON.stringify({v:1,host:'127.0.0.1',port:47820,workerId,key:'0'.repeat(64),name:'fixture'}),{mode:0o600});
  const sockets=[],calls=[];
  const node=new WorkerNode({dir,concurrency,discover,backoffMs:1,
    connect:()=>{const socket=new FakeSocket();sockets.push(socket);return socket;},
    execute:(payload,{signal})=>{const pending=defer();calls.push({payload,signal,...pending});return pending.promise;}});
  t.after(async()=>{node.stop();for(const c of calls)c.resolve({text:'fixture settlement'});await flush();});
  const welcome=socket=>{socket.emit('secureConnect');socket.receive({t:'welcome',v:PROTOCOL,workerId,name:'fixture'});};
  return {node,sockets,calls,welcome,workerId};
}
const job=(id=randomUUID(),lease=randomUUID())=>({t:'job',id,lease,kind:'model',payload:{provider:{kind:'scripted'},messages:[{role:'user',content:'fixture'}],tools:[]},timeoutMs:5000});
const cancel=(socket,f)=>socket.receive({t:'cancel',id:f.id,lease:f.lease});

test('single-link duplicate and busy leases never overwrite an active abort controller or replay after settlement',async t=>{
  const {node,sockets,calls,welcome}=fixture(t);node.start();await until(()=>sockets.length===1);const s=sockets[0];welcome(s);
  const a=job(),b=job(a.id);s.receive(a);s.receive(a);
  assert.equal(calls.length,1);assert.equal(node.running.size,1);
  s.receive(b);s.receive(b);assert.equal(calls.length,1);assert.equal(s.results().length,1);assert.equal(s.results()[0].retry,true);
  cancel(s,b);assert.equal(calls[0].signal.aborted,false);
  cancel(s,a);assert.equal(calls[0].signal.aborted,true);assert.equal(node.running.size,1);
  // Ignore the abort until actual settlement; a distinct job can occupy the second slot.
  const other=job();s.receive(other);assert.equal(calls.length,2);assert.equal(node.running.size,2);
  s.receive(job());assert.equal(calls.length,2);
  calls[0].resolve({text:'late'});await flush();assert.equal(node.running.size,1);assert.equal(s.results().some(x=>x.lease===a.lease),false);
  s.receive(a);s.receive(b);assert.equal(calls.length,2);
  const fresh=job(a.id);s.receive(fresh);assert.equal(calls.length,3);assert.equal(node.running.size,2);
  calls[2].resolve({text:'fresh'});await flush();assert.equal(s.results().find(x=>x.lease===fresh.lease).reply.text,'fresh');
  s.receive(fresh);assert.equal(calls.length,3);
});

test('disconnect and Stop retain ignored-abort slots until settlement; old socket cannot cancel or execute new lease',async t=>{
  const {node,sockets,calls,welcome}=fixture(t,{concurrency:1});node.start();await until(()=>sockets.length===1);const old=sockets[0];welcome(old);
  const a=job();old.receive(a);assert.equal(calls.length,1);old.destroy();assert.equal(calls[0].signal.aborted,true);assert.equal(node.running.size,1);
  await until(()=>sockets.length===2);const current=sockets[1];welcome(current);
  const retry=job(a.id);current.receive(retry);assert.equal(calls.length,1);assert.equal(current.results()[0].retry,true);
  const unrelated=job();current.receive(unrelated);assert.equal(calls.length,1);assert.equal(current.results().length,2);
  old.receive(job());old.emit('close');assert.equal(calls.length,1);assert.equal(node.online,true);
  calls[0].resolve({text:'old late reply'});await flush();assert.equal(node.running.size,0);assert.equal(old.results().length,0);
  current.receive(retry);current.receive(unrelated);assert.equal(calls.length,1,'rejected leases cannot be replayed as new');
  const next=job(a.id);current.receive(next);assert.equal(calls.length,2);
  cancel(old,next);old.emit('close');assert.equal(calls[1].signal.aborted,false);assert.equal(node.online,true);
  node.stop();assert.equal(calls[1].signal.aborted,true);assert.equal(node.running.size,1);node.start();await until(()=>sockets.length===3);const resumed=sockets[2];welcome(resumed);
  resumed.receive(job());assert.equal(calls.length,2);assert.equal(resumed.results()[0].retry,true);
  calls[1].resolve({text:'old link late'});await flush();assert.equal(node.running.size,0);assert.equal(current.results().length,2);
  resumed.receive(job(a.id));assert.equal(calls.length,3);assert.equal(node.running.size,1);
});

test('start is idempotent and obsolete discovery cannot attach a new socket after restart',async t=>{
  const discoveries=[];const {node,sockets,welcome,calls}=fixture(t,{discover:()=>{const d=defer();discoveries.push(d);return d.promise;}});
  node.start();node.start();assert.equal(discoveries.length,1);node.stop();node.start();assert.equal(discoveries.length,2);
  discoveries[1].resolve(CAPS);await until(()=>sockets.length===1);welcome(sockets[0]);
  discoveries[0].resolve(CAPS);await flush();assert.equal(sockets.length,1);assert.equal(node.online,true);
  sockets[0].receive(job());assert.equal(calls.length,1);
});

test('current authenticated welcome must precede jobs and malformed IDs cannot enter executor',async t=>{
  const {node,sockets,calls,welcome,workerId}=fixture(t);node.start();await until(()=>sockets.length===1);const a=sockets[0];
  a.receive(job());assert.equal(calls.length,0);a.emit('secureConnect');a.receive(job());assert.equal(calls.length,0);assert.equal(a.destroyed,true);
  await until(()=>sockets.length===2);const b=sockets[1];b.emit('secureConnect');b.receive({t:'welcome',v:PROTOCOL,workerId:randomUUID(),name:'wrong'});
  assert.equal(b.destroyed,true);assert.equal(calls.length,0);
  await until(()=>sockets.length===3);const c=sockets[2];welcome(c);const f=job();c.receive({...f,id:[f.id]});assert.equal(c.destroyed,true);assert.equal(calls.length,0);
  await until(()=>sockets.length===4);const d=sockets[3];welcome(d);d.receive({...f,lease:[f.lease]});assert.equal(d.destroyed,true);assert.equal(calls.length,0);
  await until(()=>sockets.length===5);const e=sockets[4];e.emit('secureConnect');e.receive({t:'welcome',v:PROTOCOL,workerId,name:'fixture'});e.receive(f);assert.equal(calls.length,1);
});

test('per-link replay evidence has a fixed cap and exhaustion rotates rather than evicting a lease',async t=>{
  const {node,sockets,calls,welcome}=fixture(t,{concurrency:1});node.start();await until(()=>sockets.length===1);const s=sockets[0];welcome(s);
  const first=job();s.receive(first);const link=node.link;
  for(let i=1;i<MAX_LINK_LEASES;i++)s.receive(job());
  assert.equal(link.seen.size,MAX_LINK_LEASES);assert.equal(calls.length,1);
  s.receive(first);assert.equal(s.destroyed,false);assert.equal(calls.length,1);
  s.receive(job());assert.equal(s.destroyed,true);assert.equal(link.seen.size,MAX_LINK_LEASES);assert.equal(calls.length,1);
  assert.equal(calls[0].signal.aborted,true);assert.equal(node.running.size,1);
});

test('active lease identity survives reconnect even if stale lease is paired with a different job ID',async t=>{
  const {node,sockets,calls,welcome}=fixture(t,{concurrency:2});node.start();await until(()=>sockets.length===1);const old=sockets[0];welcome(old);
  const first=job();old.receive(first);old.destroy();assert.equal(calls[0].signal.aborted,true);assert.equal(node.running.size,1);
  await until(()=>sockets.length===2);const current=sockets[1];welcome(current);
  const stale=job(randomUUID(),first.lease);current.receive(stale);
  assert.equal(calls.length,1);assert.equal(node.running.size,1);assert.equal(current.results().length,0);
  const fresh=job(stale.id);current.receive(fresh);assert.equal(calls.length,2);assert.equal(node.running.size,2);
  calls[0].resolve({text:'old settlement'});await flush();assert.equal(node.running.size,1);assert.equal(node.running.get(fresh.id).lease,fresh.lease);
  current.receive(stale);assert.equal(calls.length,2);assert.equal(calls[1].signal.aborted,false);
  calls[1].resolve({text:'accepted'});await flush();assert.equal(node.running.size,0);assert.equal(current.results()[0].reply.text,'accepted');
  current.receive(job(first.id));assert.equal(calls.length,3);
});
