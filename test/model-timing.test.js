'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {HarnessHub}=require('../src/harness/desktop'),{retainedModelTiming}=require('../src/harness/model-lab'),providers=require('../src/harness/providers');
const step=(ms,extra={})=>({seq:1,provider:'ollama',model:'fixture:v1',tokensIn:10,tokensOut:3,estimated:true,ms,toolCalls:0,...extra});
const settle=async r=>{for(let i=0;i<8;i++){await r.idle();await new Promise(resolve=>setImmediate(resolve));}};
async function fixture(t){
 const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'liminal-model-timing-'))),other=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-timing-foreign-'));
 let world={id:'timing',root,paused:false},transport=0,callbacks=0,mutate=null;
 const hub=new HarnessHub({chat:async(config,request)=>{if(config.kind==='scripted')return providers.chat(config,request);transport++;
  return {text:'PRIVATE_ANSWER',model:'fixture:v1',usage:{input:10,output:3,estimated:true},toolCalls:[]};}});
 const api=hub.actions(()=>{callbacks++;mutate?.();return world;});
 t.after(()=>{hub.closeAll();fs.rmSync(root,{recursive:true,force:true});fs.rmSync(other,{recursive:true,force:true});});
 let {harness:h,runner:r}=hub.open(world.id,root,{paused:false});
 const project=h.createProject({name:'PRIVATE_PROJECT'}),agent=h.createAgent({name:'Fixture',provider:{kind:'ollama',model:'fixture:v1'}});
 const script=h.createAgent({name:'Offline',provider:{kind:'scripted',script:[{say:'PRIVATE_SCRIPT'}]}});
 const remote=h.createAgent({name:'Remote',provider:{kind:'openai-compatible',model:'other',endpoint:'https://private.example.invalid/v1',remote:true,keyEnv:'PRIVATE_ENV'}});
 const tasks=[agent,script].map(x=>h.createTask({projectId:project.id,agentId:x.id,title:'PRIVATE_TITLE',goal:'PRIVATE_GOAL'}));
 await settle(r);a(tasks.every(t=>h.task(t.id).status==='done'));a.equal(transport,1);
 const actualMs=JSON.parse(h.get("SELECT data FROM events WHERE type='step.model' AND task_id=?",tasks[0].id).data).ms;
 hub.close(world.id);world={...world,paused:true};h=hub.open(world.id,root,{paused:true}).harness;
 const selection=x=>{const v=api.harnessModelLab().candidates.find(c=>c.id===x.id);return {agentId:v.id,configRevision:v.configRevision};};
 const req=selection(agent),state=()=>JSON.stringify(['agents','tasks','messages','approvals','tool_calls','events','settings'].map(table=>h.all('SELECT * FROM '+table+' ORDER BY rowid')));
 return {h,hub,api,world:()=>world,setWorld:v=>world=v,other,req,agent,script,remote,selection,actualMs,transport:()=>transport,callbacks:()=>callbacks,mutate:fn=>mutate=fn,state,read:()=>api.harnessModelTiming('timing',req)};
}
test('actual retained Runner elapsed measurement after SQLite reopen and synthetic distribution are exact, read-only and private',async t=>{
 const f=await fixture(t),before=f.state(),one=f.read();
 a.deepEqual(one.counts,{matching:1,other:0,scripted:1,worker:0,unknown:0});
 a.deepEqual(one.timing,{minMs:f.actualMs,p50Ms:f.actualMs,p95Ms:f.actualMs,maxMs:f.actualMs});
 a.equal(one.inspected,2);a.equal(one.olderHistoryOmitted,false);a.equal(one.executionAuthorized,false);a.equal(f.state(),before);a.equal(f.transport(),1);
 // Explicitly synthetic typed historical row fixtures exercise distributions and denial categories.
 for(const d of [step(1),step(100),step(200),step(300),step(7,{model:'different'}),step(8,{worker:'PRIVATE_WORKER'}),step(9,{provider:'worker'}),step(10,{model:'sk-abcdefghijklmnopqrstuvwxyz'}),step(86400001),step(11,{provider:'unknown'}),step(12,{seq:0})])f.h.events.append('step.model',d);
 f.h.run("INSERT INTO events(at,type,data) VALUES(?,?,?)",Date.now(),'step.model',JSON.stringify(step(42)).replace('"seq":1','"seq":1,"seq":1'));
 f.h.run("INSERT INTO events(at,type,data) VALUES(?,? ,CAST(? AS TEXT))",Date.now(),'step.model',Buffer.from([0xff]));
 f.h.run("INSERT INTO events(at,type,data) VALUES(?,?,?)",Date.now(),'step.model','X'.repeat(8193));
 const changed=f.state(),r=f.read(),values=[f.actualMs,1,100,200,300].sort((a,b)=>a-b);
 a.deepEqual(r.counts,{matching:5,other:1,scripted:1,worker:2,unknown:7});
 a.deepEqual(r.timing,{minMs:values[0],p50Ms:values[2],p95Ms:values[4],maxMs:values[4]});
 a.equal(r.inspected,16);a.equal(r.format,'liminal-retained-model-timing/1');
 a.doesNotMatch(JSON.stringify(r),/PRIVATE_|fixture:v1|private.example|sk-abcdefghijklmnopqrstuvwxyz|different/);
 const none=f.api.harnessModelTiming('timing',f.selection(f.remote));a.equal(none.counts.matching,0);a.equal(none.timing,null);
 a.equal(f.state(),changed);a.equal(f.transport(),1);
});
test('strict request, stale agent revision, changed world and physical alias or Stop reject without new model work',async t=>{
 const f=await fixture(t),before=f.state();let getters=0,traps=0;
 const proxy=new Proxy(f.req,{get(){traps++;throw Error();},getPrototypeOf(){traps++;throw Error();},ownKeys(){traps++;throw Error();}});
 const getter={...f.req};Object.defineProperty(getter,'configRevision',{enumerable:true,get(){getters++;return f.req.configRevision;}});
 for(const q of [proxy,getter,{...f.req,extra:1},{...f.req,agentId:f.req.agentId+'\n'},{...f.req,configRevision:'x'.repeat(64)},null]){
  const c=f.callbacks();a.throws(()=>f.api.harnessModelTiming('timing',q));a.equal(f.callbacks(),c);
 }
 a.equal(getters,0);a.equal(traps,0);
 a.throws(()=>f.api.harnessModelTiming('timing',f.req,1));
 const old=f.world();f.setWorld({id:'another',root:f.other,paused:true});a.throws(()=>f.read());a.throws(()=>f.api.harnessModelTiming('another',f.req));a(!fs.existsSync(path.join(f.other,'harness')));f.setWorld(old);
 a.throws(()=>f.api.harnessModelTiming('timing',f.selection(f.script)));
 const req={...f.req},expected=f.read();f.mutate(()=>{req.agentId='changed';req.configRevision='changed';});a.deepEqual(f.api.harnessModelTiming('timing',req),expected);f.mutate(null);
 const alias=path.join(f.other,'alias.db');fs.linkSync(path.join(f.h.folder,'harness.db'),alias);
 try{a.throws(()=>f.read());}finally{fs.unlinkSync(alias);}
 const all=f.h.all.bind(f.h);f.h.all=(sql,...args)=>{const r=all(sql,...args);if(sql.includes("type='step.model'"))f.hub.clearAdvisory();return r;};
 try{a.throws(()=>f.read());}finally{f.h.all=all;}
 a.equal(f.h.db.isTransaction,false);a.equal(f.state(),before);
 f.h.db.exec('BEGIN');try{a.throws(()=>retainedModelTiming(f.h,f.req));}finally{f.h.db.exec('ROLLBACK');}
 f.h.updateAgent(f.agent.id,{provider:{kind:'ollama',model:'changed:v1'}});const changed=f.state();
 a.throws(()=>f.read());a.equal(f.state(),changed);a.equal(f.transport(),1);
});
test('latest 1000 returned records and latest 10000 event IDs are both bounded, never fill missing time',async t=>{
 const f=await fixture(t);
 f.h.events.transaction(()=>{for(let i=0;i<1001;i++)f.h.events.append('step.model',step(i));});
 let r=f.read();a.equal(r.inspected,1000);a.equal(r.olderHistoryOmitted,true);a.equal(r.counts.matching,1000);
 a.deepEqual(r.timing,{minMs:1,p50Ms:500,p95Ms:950,maxMs:1000});
 f.h.events.transaction(()=>{for(let i=0;i<10000;i++)f.h.events.append('harness.stop',{stopped:true});});
 r=f.read();a.equal(r.inspected,0);a.equal(r.olderHistoryOmitted,true);a.equal(r.timing,null);a.equal(r.counts.matching,0);a.equal(f.transport(),1);
});
