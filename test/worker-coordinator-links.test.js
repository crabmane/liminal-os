'use strict';
// Actual local TLS/PSK fixtures with disposable enrollment and manually
// scripted replies. No live provider or remote worker is contacted.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const tls=require('node:tls');
const {EventEmitter}=require('node:events');
const {Harness}=require('../src/harness');
const providers=require('../src/harness/providers');
const {join,readState}=require('../src/harness/worker');
const {TLS_OPTIONS,PROTOCOL}=require('../src/harness/workers');
const {tempDir}=require('./tempdir');

const hello=arch=>({t:'hello',v:PROTOCOL,caps:{needs:['model:scripted'],models:[]},platform:{os:'linux',arch,release:'fixture',cpus:1,memMB:100,node:'24'},concurrency:1});
const cfg=providers.validate({kind:'worker',worker:null,provider:{kind:'scripted',script:[{say:'fixture only'}]}});
const result=(job,text)=>({t:'result',id:job.id,lease:job.lease,ok:true,reply:{text,model:'scripted',usage:{input:0,output:0}}});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,ms=5000){const end=Date.now()+ms;let value;while(!(value=fn())){if(Date.now()>end)throw Error('Local fixture timed out.');await wait(5);}return value;}
async function fixture(t){
  const h=new Harness(tempDir('coordinator-world-')),sockets=[];
  await h.workers.listen({host:'127.0.0.1',port:0});
  t.after(async()=>{for(const s of sockets)s.destroy();await h.workers.unlisten();h.close();});
  async function enrolled(name){const dir=tempDir('coordinator-worker-');await join(h.workers.enroll().code,{dir,name});return readState(path.join(dir,'worker.json'));}
  async function connect(state){
    const socket=tls.connect({host:'127.0.0.1',port:h.workers.where.port,...TLS_OPTIONS,checkServerIdentity:()=>undefined,
      pskCallback:()=>({identity:'w:'+state.workerId,psk:Buffer.from(state.key,'hex')})});
    sockets.push(socket);socket.frames=[];let buf='';
    socket.setEncoding('utf8');socket.on('data',chunk=>{buf+=chunk;for(let i;(i=buf.indexOf('\n'))>=0;){const line=buf.slice(0,i);buf=buf.slice(i+1);socket.frames.push(JSON.parse(line));}});
    socket.on('error',()=>{});await new Promise((resolve,reject)=>{socket.once('secureConnect',resolve);socket.once('error',reject);});
    socket.transmit=f=>{if(socket.destroyed)return false;try{socket.write(JSON.stringify(f)+'\n');return true;}catch{return false;}};
    return socket;
  }
  const start=()=>{const p=h.workers.chat(cfg,{messages:[{role:'user',content:'local fixture'}],tools:[],timeoutMs:3000});p.catch(()=>{});return p;};
  return {h,W:h.workers,enrolled,connect,start};
}
const latestJob=(socket,except)=>socket.frames.find(x=>x.t==='job'&&x.lease!==except);

test('later valid hello retires only earlier pending sockets of its own identity, even before those send hello',async t=>{
  const {h,W,enrolled,connect,start}=await fixture(t),state=await enrolled('same-worker'),other=await enrolled('other-worker');
  const older=await connect(state),unrelated=await connect(other),newer=await connect(state),later=await connect(state);
  await until(()=>W.workerHellos.size===4);newer.transmit(hello('newer'));
  await until(()=>newer.frames.some(x=>x.t==='welcome'));await until(()=>older.destroyed);
  assert.equal(unrelated.destroyed,false);assert.equal(later.destroyed,false);assert.equal(W.workerHellos.size,2);
  const current=W.live.get(state.workerId);const row=W.row(state.workerId);
  const p=start(),job=await until(()=>latestJob(newer));older.transmit(hello('delayed-old'));
  // Process current traffic after the delayed attempt; the old connection
  // cannot replace the valid current registration or trigger a retry.
  newer.transmit({t:'beat'});await until(()=>newer.frames.some(x=>x.t==='beat-ok'));
  assert.equal(W.live.get(state.workerId),current);assert.equal(W.row(state.workerId).platform,row.platform);assert.equal(W.recent()[0].attempts,1);
  newer.transmit(result(job,'healthy result'));assert.equal((await p).text,'healthy result');
  // A later pending connection is not retired by an earlier successful hello.
  later.transmit(hello('later'));await until(()=>later.frames.some(x=>x.t==='welcome'));await until(()=>newer.destroyed);
  assert.equal(W.list().find(w=>w.id===state.workerId).platform.arch,'later');assert.equal(unrelated.destroyed,false);assert.equal(W.workerHellos.size,1);
  unrelated.destroy();await until(()=>W.workerHellos.size===0);
});

test('newer incomplete, malformed and unsaved hello leave the healthy registration and exact running lease unchanged',async t=>{
  const {h,W,enrolled,connect,start}=await fixture(t),state=await enrolled('healthy-worker');
  const healthy=await connect(state);healthy.transmit(hello('healthy'));await until(()=>healthy.frames.some(x=>x.t==='welcome'));
  const link=W.live.get(state.workerId),before=W.row(state.workerId),p=start(),wire=await until(()=>latestJob(healthy)),job=W.jobs.get(wire.id);
  const pending=await connect(state);await until(()=>W.workerHellos.size===1);
  function unchanged(){assert.equal(W.live.get(state.workerId),link);assert.deepEqual(W.row(state.workerId),before);assert.equal(W.jobs.get(wire.id),job);assert.equal(link.running.get(wire.id),job);assert.equal(job.lease,wire.lease);assert.equal(job.attempts,1);assert.equal(W.recent()[0].status,'leased');assert.equal(healthy.destroyed,false);assert.equal(pending.destroyed,false);}
  unchanged();
  const malformed=await connect(state);malformed.transmit({...hello('malformed'),platform:null});await until(()=>malformed.destroyed);await until(()=>W.workerHellos.size===1);unchanged();
  // A real SQLite statement failure, not a stubbed successful registration.
  h.db.exec("CREATE TRIGGER fixture_registration_failure BEFORE UPDATE OF platform ON workers WHEN json_extract(NEW.platform,'$.arch')='store-fail' BEGIN SELECT RAISE(ABORT,'fixture registration refused'); END;");
  const unsaved=await connect(state);unsaved.transmit(hello('store-fail'));await until(()=>unsaved.destroyed);await until(()=>W.workerHellos.size===1);unchanged();h.db.exec('DROP TRIGGER fixture_registration_failure');
  // The earlier pending link stays eligible because neither newer attempt
  // successfully attached. Its valid hello legitimately requeues this job.
  pending.transmit(hello('fresh'));await until(()=>pending.frames.some(x=>x.t==='welcome'));await until(()=>healthy.destroyed);
  const fresh=await until(()=>latestJob(pending));assert.equal(fresh.id,wire.id);assert.notEqual(fresh.lease,wire.lease);assert.equal(W.recent()[0].attempts,2);assert.equal(W.workerHellos.size,0);assert.equal(link.running.size,0);
  const live=W.live.get(state.workerId);assert.equal(W.list()[0].platform.arch,'fresh');assert.equal(live.running.get(fresh.id),job);
  // Defense in depth: exact worker ID and fresh lease are insufficient if
  // the internal object is the retired link or the current running map does
  // not contain the actual job. This is not a remotely reachable stale-wire claim.
  W.result(link,result(fresh,'retired record'));assert.equal(W.jobs.get(fresh.id),job);assert.equal(live.running.get(fresh.id),job);
  live.running.set(fresh.id,{...job});W.result(live,result(fresh,'substituted record'));assert.equal(W.jobs.get(fresh.id),job);live.running.set(fresh.id,job);
  healthy.transmit(result(fresh,'stale wire'));pending.transmit(result(wire,'old lease'));pending.transmit({t:'beat'});await until(()=>pending.frames.some(x=>x.t==='beat-ok'));assert.equal(W.recent()[0].status,'leased');
  pending.transmit(result(fresh,'fresh result'));assert.equal((await p).text,'fresh result');assert.equal(W.recent()[0].status,'done');assert.equal(W.recent()[0].attempts,2);assert.equal(live.running.size,0);
});

test('ordinary retry on the current authenticated link still receives and settles a fresh lease',async t=>{
  const {W,enrolled,connect,start}=await fixture(t),state=await enrolled('retry-worker');
  const socket=await connect(state);socket.transmit(hello('retry'));await until(()=>socket.frames.some(x=>x.t==='welcome'));
  const link=W.live.get(state.workerId),p=start(),one=await until(()=>latestJob(socket));
  socket.transmit({t:'result',id:one.id,lease:one.lease,ok:false,retry:true,error:'Busy fixture'});
  const two=await until(()=>latestJob(socket,one.lease));assert.equal(two.id,one.id);assert.notEqual(two.lease,one.lease);assert.equal(W.live.get(state.workerId),link);assert.equal(W.recent()[0].attempts,2);
  socket.transmit(result(one,'stale retry result'));socket.transmit({t:'beat'});await until(()=>socket.frames.some(x=>x.t==='beat-ok'));assert.equal(W.recent()[0].status,'leased');
  socket.transmit(result(two,'current retry result'));assert.equal((await p).text,'current retry result');assert.equal(W.recent()[0].status,'done');assert.equal(link.running.size,0);
});

test('pending hello bookkeeping has the listener socket ceiling and is cleaned on close/off',async t=>{
  const {W,enrolled}=await fixture(t),state=await enrolled('bounded');
  class Pending extends EventEmitter{constructor(){super();this.liminal={worker:state.workerId};this.destroyed=false;this.writable=true;}setNoDelay(){}write(){}end(){this.writable=false;}destroy(){if(this.destroyed)return;this.destroyed=true;this.writable=false;this.emit('close');}}
  const pending=[];try{
    assert.equal(W.server.maxConnections,32);
    for(let i=0;i<32;i++){const socket=new Pending();pending.push(socket);W.accept(socket);assert.equal(socket.destroyed,false);}
    assert.equal(W.workerHellos.size,32);
    const excess=new Pending();pending.push(excess);W.accept(excess);assert.equal(excess.destroyed,true);assert.equal(W.workerHellos.size,32);
    pending[0].destroy();assert.equal(W.workerHellos.size,31);
    const replacement=new Pending();pending.push(replacement);W.accept(replacement);assert.equal(replacement.destroyed,false);assert.equal(W.workerHellos.size,32);
    await W.unlisten();assert.equal(W.workerHellos.size,0);
    replacement.emit('data',Buffer.from(JSON.stringify(hello('post-off'))+'\n'));assert.equal(replacement.destroyed,true);assert.equal(W.live.size,0);
  }finally{for(const p of pending)p.destroy();}
});
