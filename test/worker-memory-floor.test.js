'use strict';
// Dedicated authenticated loopback fixture; no real Ollama or remote worker.
const test=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path'),tls=require('node:tls');
const {Harness}=require('../src/harness');
const {Runner}=require('../src/harness/runner');
const {main}=require('../src/harness/cli');
const {desktopProvider}=require('../src/harness/desktop');
const providers=require('../src/harness/providers');
const {join,readState}=require('../src/harness/worker');
const {TLS_OPTIONS,PROTOCOL,MEMORY_BEAT_NS}=require('../src/harness/workers');
const {tempDir}=require('./tempdir');
const agentToolPolicy=require('../src/harness/agent-tool-policy');
const {Multiverse}=require('../src/core/multiverse');
const {exportBackup,restoreBackup}=require('../src/core/backup');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,ms=5000){const end=Date.now()+ms;let v;while(!(v=fn())){if(Date.now()>end)throw Error('Loopback fixture timed out.');await wait(5);}return v;}
const platform={os:'linux',arch:'x64',release:'fixture',cpus:4,memMB:8192,node:'24'};
const config=(target=null,min=undefined)=>providers.validate({kind:'worker',worker:target,provider:{kind:'ollama',model:'fixture:1b'},...(min===undefined?{}:{minFreeMiB:min})});
const jobs=s=>s.frames.filter(x=>x.t==='job');
const result=(job,text='fixture reply')=>({t:'result',id:job.id,lease:job.lease,ok:true,reply:{text,model:'fixture:1b',usage:{input:1,output:1}}});
async function fixture(t){
 const h=new Harness(tempDir('worker-memory-floor-')),W=h.workers,sockets=[],runners=[];
 await W.listen({host:'127.0.0.1',port:0});
 t.after(async()=>{for(const r of runners)r.close();for(const s of sockets)s.destroy();await W.unlisten();h.close();});
 async function enrolled(name){
  const dir=tempDir('worker-memory-peer-');await join(W.enroll().code,{dir,name});return readState(path.join(dir,'worker.json'));
 }
 async function connect(state,{concurrency=2,models=['fixture:1b'],machine=platform}={}){
  const socket=tls.connect({host:'127.0.0.1',port:W.where.port,...TLS_OPTIONS,checkServerIdentity:()=>undefined,pskCallback:()=>({identity:'w:'+state.workerId,psk:Buffer.from(state.key,'hex')})});
  sockets.push(socket);socket.frames=[];let buf='';socket.setEncoding('utf8');socket.on('error',()=>{});
  socket.on('data',chunk=>{buf+=chunk;for(let i;(i=buf.indexOf('\n'))>=0;){const line=buf.slice(0,i);buf=buf.slice(i+1);socket.frames.push(JSON.parse(line));}});
  socket.tx=f=>{if(!socket.destroyed)socket.write(JSON.stringify(f)+'\n');};
  await new Promise((resolve,reject)=>{socket.once('secureConnect',resolve);socket.once('error',reject);});
  socket.tx({t:'hello',v:PROTOCOL,caps:{needs:['model:ollama'],models},platform:machine,concurrency});
  await until(()=>socket.frames.some(x=>x.t==='welcome'));return socket;
 }
 async function beat(s,value){
  const before=s.frames.filter(x=>x.t==='beat-ok').length;
  s.tx({t:'beat',freeMB:value,load:0});
  await until(()=>s.frames.filter(x=>x.t==='beat-ok').length===before+1);await wait(5);
 }
 function start(cfg,{signal,timeoutMs=3000,taskId=null,agentId=null,beforeLease}={}){
  const promise=W.chat(cfg,{messages:[{role:'user',content:'synthetic fixture'}],tools:[],signal,timeoutMs,taskId,agentId,beforeLease});promise.catch(()=>{});return promise;
 }
 return {h,W,enrolled,connect,beat,start,runner:()=>{const r=new Runner(h,{chat:()=>assert.fail('No local or live provider')});runners.push(r);return r;}};
}
test('validated canonical optional memory floor is not silently stripped, and persists through CLI and profile reopen',async t=>{
 const base={kind:'worker',worker:null,provider:{kind:'ollama',model:'fixture:1b'}};
 assert.deepEqual(config(),providers.validate(base));assert(!('minFreeMiB' in config()));
 for(const value of [null,undefined,0,-1,1.5,'1024',true,NaN,Infinity,16777217,{}]){
  assert.throws(()=>providers.validate({...base,minFreeMiB:value}),/whole number/);
  assert.throws(()=>desktopProvider({...base,minFreeMiB:value}),/whole number/);
 }
 for(const value of [1,1024,16777216]){
  assert.equal(providers.validate({...base,minFreeMiB:value}).minFreeMiB,value);
  assert.equal(desktopProvider({...base,minFreeMiB:value}).minFreeMiB,value);
  assert.match(providers.label(config(null,value)),new RegExp('minimum '+value+' MiB'));
 }
 for(const provider of [{kind:'scripted',script:[{say:'x'}]},{kind:'claude-code',model:'sonnet'}])assert.throws(()=>providers.validate({...base,provider,minFreeMiB:1}),/worker Ollama/);
 assert.throws(()=>desktopProvider({kind:'scripted',minFreeMiB:1}),/only for Ollama/);
 assert.throws(()=>providers.validate({...base.provider,minFreeMiB:1}),/no "minFreeMiB"/);
 const getter=Object.defineProperty({...base},'minFreeMiB',{enumerable:true,get(){assert.fail('getter');}});
 assert.throws(()=>providers.validate(getter),/whole number/);
 const dir=tempDir('worker-memory-cli-'),out=[];
 assert.equal(await main(['agent','add','--dir',dir,'--name','RAM worker','--provider','ollama','--model','fixture:1b','--on-worker','any','--min-worker-free-mib','2048'],s=>out.push(s)),0);
 let h=new Harness(dir);assert.equal(h.agents()[0].provider.minFreeMiB,2048);assert.equal(h.agents()[0].provider.worker,null);h.close();h=new Harness(dir);assert.equal(h.agents()[0].provider.minFreeMiB,2048);h.close();
 await assert.rejects(main(['agent','add','--dir',dir,'--name','bad','--provider','ollama','--model','fixture:1b','--min-worker-free-mib','2048']),/requires --on-worker/);
});
test('real TLS admission waits for qualifying exact model and pinned/any scope, one fresh report per newly leased job',async t=>{
 const {W,enrolled,connect,beat,start}=await fixture(t);
 const s1=await enrolled('low-worker'),s2=await enrolled('high-worker'),s3=await enrolled('wrong-model');
 const low=await connect(s1),high=await connect(s2),wrong=await connect(s3,{models:['other:1b']});
 assert.equal(W.list().find(w=>w.id===s1.workerId).freeMB,null);
 const p=start(config(null,4096));assert.equal(W.recent()[0].status,'queued');assert.equal(jobs(low).length+jobs(high).length,0);
 for(const val of [0,4095,undefined,null,'8192',1.5,-1,8193,16777217]){
  await beat(low,val);assert.equal(jobs(low).length,0);
 }
 await beat(wrong,8192);assert.equal(jobs(wrong).length,0);
 await beat(high,4096);const j=await until(()=>jobs(high)[0]);assert.equal(j.payload.provider.model,'fixture:1b');
 assert(!Object.hasOwn(j.payload,'minFreeMiB')&&!Object.hasOwn(j.payload.provider,'minFreeMiB'));assert.equal(W.recent()[0].attempts,1);
 const p2=start(config(s2.workerId,4096));await wait(20);assert.equal(jobs(high).length,1,'same report cannot admit a second lease');
 high.tx(result(j));assert.equal((await p).text,'fixture reply');await wait(20);assert.equal(jobs(high).length,1,'settlement is not a new memory report');
 await beat(high,8192);const j2=await until(()=>jobs(high)[1]);high.tx(result(j2));await p2;
 // High memory elsewhere never retargets a pinned low-memory worker.
 await beat(high,8192);const pinned=start(config(s1.workerId,4096));await beat(low,4095);assert.equal(jobs(high).length,2);assert.equal(jobs(low).length,0);
 await beat(low,4096);const j3=await until(()=>jobs(low)[0]);low.tx(result(j3));await pinned;
 assert.equal(W.recent().filter(x=>x.status==='done').length,3);
});
test('stale, invalidated, replaced, rolled-back and revoked samples refuse; cancellation and default behavior remain intact',async t=>{
 const {h,W,enrolled,connect,beat,start}=await fixture(t),state=await enrolled('fixture-worker');
 let s=await connect(state),link=W.live.get(state.workerId);
 await beat(s,4096);link.memoryBeat={...link.memoryBeat,receivedNs:process.hrtime.bigint()-MEMORY_BEAT_NS-1n};
 let p=start(config(state.workerId,1024));await wait(20);assert.equal(jobs(s).length,0);
 await beat(s,4096);let j=await until(()=>jobs(s)[0]);s.tx(result(j));await p;
 await beat(s,4096);await beat(s,'invalid');assert.equal(W.list()[0].freeMB,null);
 const c=new AbortController();p=start(config(state.workerId,1),{signal:c.signal});c.abort();await assert.rejects(p,/Stopped/);await beat(s,4096);assert.equal(jobs(s).length,1);
 // A sample in the future (monotonic rollback fixture) is not usable.
 link.memoryBeat={...link.memoryBeat,receivedNs:process.hrtime.bigint()+10000000000n};
 p=start(config(state.workerId,1));await wait(20);assert.equal(jobs(s).length,1);
 const prev=s;s=await connect(state);await until(()=>prev.destroyed);assert.equal(W.live.get(state.workerId).memoryBeat,null);
 await wait(20);assert.equal(jobs(s).length,0);await beat(s,4096);j=await until(()=>jobs(s)[0]);s.tx(result(j));await p;
 // Default provider can lease immediately without a separate sample.
 p=start(config(state.workerId));j=await until(()=>jobs(s)[1]);s.tx(result(j));await p;
 const cancelled=new AbortController();p=start(config(state.workerId,1024),{signal:cancelled.signal});
 h.run("UPDATE workers SET status='revoked',revoked_at=? WHERE id=?",h.now(),state.workerId);
 s.tx({t:'beat',freeMB:8192,load:0});await until(()=>s.destroyed);assert.equal(jobs(s).length,2);cancelled.abort();await assert.rejects(p,/Stopped/);
});
test('actual runner gated worker task completes from qualifying synthetic reply; Stop and externally cancelled tasks never send',async t=>{
 const {h,W,enrolled,connect,beat,runner}=await fixture(t),state=await enrolled('task-worker'),s=await connect(state),r=runner();
 const project=h.createProject({name:'Local project'}),agent=h.createAgent({name:'RAM constrained',provider:config(state.workerId,2048)});
 assert(r.start());const make=title=>h.createTask({agentId:agent.id,projectId:project.id,title,goal:'Synthetic local fixture'});
 const first=make('First');await until(()=>W.queue.some(j=>j.taskId===first.id));assert.equal(jobs(s).length,0);
 await beat(s,2048);const j=await until(()=>jobs(s)[0]);s.tx(result(j));await until(()=>h.task(first.id).status==='done');
 const second=make('Stop pending');await until(()=>W.queue.some(j=>j.taskId===second.id));r.stopAll();await until(()=>!W.queue.some(j=>j.taskId===second.id));await beat(s,4096);assert.equal(jobs(s).length,1);
 // Explicit cancel clears existing task; no heartbeat is a permission source.
 r.cancel(second.id);await beat(s,undefined);r.resume();const third=make('Externally cancelled');await until(()=>W.queue.some(j=>j.taskId===third.id));
 h.cancelTask(third.id);await beat(s,4096);assert.equal(jobs(s).length,1);r.stopAll();await until(()=>!W.queue.some(j=>j.taskId===third.id));
 assert.equal(h.task(third.id).status,'cancelled');
 // A separate local process changes the reviewed tool policy after the
 // earlier request context was built. A heartbeat cannot send that context.
 await beat(s,undefined);r.resume();const fourth=make('Policy changed');
 await until(()=>W.queue.some(j=>j.taskId===fourth.id));
 const review=agentToolPolicy.review(h,{agentId:agent.id,employmentVersion:agent.employmentVersion});
 agentToolPolicy.change(h,review,'text-only');await beat(s,8192);assert.equal(jobs(s).length,1);
 r.stopAll();await until(()=>!W.queue.some(j=>j.taskId===fourth.id));r.cancel(fourth.id);
});


test('world backup retains the inert worker RAM minimum and restores with no armed connection or job',async t=>{
 const parent=tempDir('worker-memory-backup-'),worlds=new Multiverse(path.join(parent,'source'));t.after(()=>worlds.close());
 const h=new Harness(path.join(worlds.active.root,'harness'));let restored;
 t.after(()=>{restored?.close();h.close();});
 const agent=h.createAgent({name:'Constrained employee',provider:config(null,2048)});
 const archive=exportBackup(worlds.active,parent),out=path.join(parent,'restored');restoreBackup(archive.folder,out);
 restored=new Harness(path.join(out,'harness'));assert.deepEqual(restored.agent(agent.id).provider,agent.provider);
 assert.equal(restored.workers.server,null);assert.equal(restored.workers.jobs.size,0);assert.equal(restored.workers.live.size,0);
 await assert.rejects(restored.workers.chat(restored.agent(agent.id).provider,{messages:[],tools:[]}),/worker link is off/);
});


test('actual authenticated callback and lease-write cancellation cannot overwrite terminal state or send a payload',async t=>{
 const {h,W,enrolled,connect,beat,start}=await fixture(t),state=await enrolled('race-worker'),s=await connect(state);
 const cfg=config(state.workerId,1024),project=h.createProject({name:'Race project'}),agent=h.createAgent({name:'Race employee',provider:cfg});
 const make=title=>{const t=h.createTask({agentId:agent.id,projectId:project.id,title,goal:'Synthetic fixture'});h.setStatus(t.id,'running');return t;};
 const unrelatedController=new AbortController(),unrelated=start(config(state.workerId,8192),{signal:unrelatedController.signal});
 const unrelatedJob=W.queue[0];assert(unrelatedJob);
 for(const abortOn of [1,2]){
  await beat(s,4096);const task=make('Callback '+abortOn),ctrl=new AbortController();let calls=0;
  const promise=start(cfg,{signal:ctrl.signal,taskId:task.id,agentId:agent.id,beforeLease:()=>{if(++calls===abortOn)ctrl.abort();return true;}});
  await assert.rejects(promise,/Stopped/);await wait(20);
  assert.equal(jobs(s).length,0);assert.equal(s.frames.filter(x=>x.t==='cancel').length,0);
  assert.equal(W.recent().find(j=>j.taskId===task.id).status,'cancelled');
  assert.equal(W.live.get(state.workerId).running.size,0);assert(W.queue.includes(unrelatedJob));
 }
 // Abort inside the actual SQL write, before that write executes. The
 // conditional queued->leased update must not overwrite the cancel row.
 await beat(s,4096);const ctrl=new AbortController(),rowTask=make('Lease store abort'),original=h.run;let acted=false;
 h.run=function(sql,...args){if(sql.startsWith("UPDATE worker_jobs SET status='leased'")&&!acted){acted=true;ctrl.abort();}return original.call(this,sql,...args);};
 try{await assert.rejects(start(cfg,{signal:ctrl.signal,taskId:rowTask.id,agentId:agent.id,beforeLease:()=>true}),/Stopped/);}
 finally{h.run=original;}
 assert(acted);await wait(20);assert.equal(jobs(s).length,0);assert.equal(W.recent().find(j=>j.taskId===rowTask.id).status,'cancelled');assert(W.queue.includes(unrelatedJob));
 // An authority callback can replace the observation/reenter or consume
 // the deadline without cancelling. The final check always runs AFTER it.
 await beat(s,4096);const task=make('Reentered');let first=true;
 const promise=start(cfg,{taskId:task.id,agentId:agent.id,beforeLease:()=>{if(first){first=false;W.live.get(state.workerId).memoryBeat=null;W.dispatch();}return true;}});
 await wait(20);assert.equal(jobs(s).length,0);assert(W.queue.some(j=>j.taskId===task.id));
 await beat(s,4096);const j=await until(()=>jobs(s)[0]);assert.equal(W.recent().find(j=>j.taskId===task.id).attempts,1);s.tx(result(j));await promise;
 await beat(s,4096);const expired=make('Post-store deadline');let written=false;
 h.run=function(sql,...args){const value=original.call(this,sql,...args);if(sql.startsWith("UPDATE worker_jobs SET status='leased'")&&!written){written=true;for(const job of W.jobs.values())if(job.taskId===expired.id)job.memoryDeadlineNs=process.hrtime.bigint()-1n;}return value;};
 try{await assert.rejects(start(cfg,{taskId:expired.id,agentId:agent.id,beforeLease:()=>true}),/no model request was sent/);}
 finally{h.run=original;}
 assert(written);await wait(20);assert.equal(jobs(s).length,1);assert.equal(W.recent().find(j=>j.taskId===expired.id).status,'failed');assert(W.queue.includes(unrelatedJob));
 // Serialization can run user-controlled JS in a hostile in-process test.
 // If it cancels before the socket write, no frame or terminal overwrite.
 await beat(s,4096);const serialize=make('Serialize abort'),serCtrl=new AbortController();
 await assert.rejects(W.chat(cfg,{messages:[{role:'user',toJSON(){serCtrl.abort();return {role:'user',content:'synthetic'};}}],tools:[],signal:serCtrl.signal,taskId:serialize.id,agentId:agent.id,beforeLease:()=>true}),/Stopped/);
 await wait(20);assert.equal(jobs(s).length,1);assert.equal(W.recent().find(j=>j.taskId===serialize.id).status,'cancelled');
 unrelatedController.abort();await assert.rejects(unrelated,/Stopped/);assert.equal(W.live.get(state.workerId).running.size,0);
});


test('persisted abandoned or substituted lease is never sent or overwritten, even after an authority callback',async t=>{
 const {h,W,enrolled,connect,beat,start}=await fixture(t),state=await enrolled('persisted-race-worker'),s=await connect(state),cfg=config(state.workerId,1024);
 await beat(s,4096);let calls=0;
 await assert.rejects(start(cfg,{beforeLease:()=>{if(++calls===2)W.recover();return true;}}),/no model request was sent/);
 await wait(20);assert.equal(jobs(s).length,0);assert.equal(W.recent()[0].status,'abandoned');assert.equal(W.live.get(state.workerId).running.size,0);
 await beat(s,4096);calls=0;
 // Alter only the persisted lease worker ID (synthetic external-state drift).
 const other=await enrolled('unused-host');const otherId=other.workerId;
 await assert.rejects(start(cfg,{beforeLease:()=>{if(++calls===2){const job=[...W.jobs.values()][0];h.run("UPDATE worker_jobs SET worker_id=? WHERE id=?",otherId,job.id);}return true;}}),/no model request was sent/);
 await wait(20);assert.equal(jobs(s).length,0);const row=W.recent()[0];assert.equal(row.status,'leased');assert.equal(row.workerId,otherId);assert.equal(W.live.get(state.workerId).running.size,0);
});


test('a guarded reply whose persisted lease was abandoned or whose terminal commit loses its exact row is not accepted',async t=>{
 const {h,W,enrolled,connect,beat,start}=await fixture(t),state=await enrolled('receipt-worker'),s=await connect(state),cfg=config(state.workerId,1024);
 for(const mode of ['before-result','before-terminal-update']){
  await beat(s,4096);const p=start(cfg);const frame=await until(()=>jobs(s)[mode==='before-result'?0:1]);
  let intercepted=false;const original=h.run;
  if(mode==='before-result')W.recover();
  else h.run=function(sql,...args){if(sql.startsWith('UPDATE worker_jobs SET status=?, error=?, finished_at=')&&args[0]==='done'&&!intercepted){intercepted=true;W.recover();}return original.call(this,sql,...args);};
  try{s.tx(result(frame,'fixture stale result'));await assert.rejects(p,/reply was not accepted/);}
  finally{h.run=original;}
  if(mode==='before-terminal-update')assert(intercepted);
  const row=W.recent().find(j=>j.id===frame.id);assert.equal(row.status,'abandoned');assert.equal(W.live.get(state.workerId).running.size,0);
  const recorded=h.events.list({limit:100}).filter(e=>e.type==='worker.job'&&e.data.jobId===frame.id);
  assert(recorded.some(e=>e.data.outcome==='failed'));assert(!recorded.some(e=>e.data.outcome==='done'));
 }
});


test('a lost persisted reservation records failure, not a fabricated retry event',async t=>{
 const {h,W,enrolled,connect,beat,start}=await fixture(t),state=await enrolled('retry-receipt-worker'),s=await connect(state),cfg=config(state.workerId,1024);
 await beat(s,4096);const p=start(cfg),frame=await until(()=>jobs(s)[0]),original=h.run;let intercepted=false;
 h.run=function(sql,...args){if(sql.startsWith("UPDATE worker_jobs SET status='queued', worker_id=NULL")&&!intercepted){intercepted=true;W.recover();}return original.call(this,sql,...args);};
 try{s.tx({t:'result',id:frame.id,lease:frame.lease,ok:false,retry:true,error:'fixture retry'});await assert.rejects(p,/no retry was sent/);}finally{h.run=original;}
 assert(intercepted);await beat(s,4096);assert.equal(jobs(s).length,1);
 assert.equal(W.recent().find(j=>j.id===frame.id).status,'abandoned');
 const recorded=h.events.list({limit:100}).filter(e=>e.type==='worker.job'&&e.data.jobId===frame.id);
 assert(recorded.some(e=>e.data.outcome==='failed'));assert(!recorded.some(e=>e.data.outcome==='requeued'||e.data.outcome==='done'));
});
