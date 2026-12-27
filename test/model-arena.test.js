'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{createHash}=require('node:crypto');
const {HarnessHub}=require('../src/harness/desktop'),{Harness}=require('../src/harness'),{Runner}=require('../src/harness/runner'),providers=require('../src/harness/providers');
const {arena}=require('../src/harness/model-arena');
const sha=x=>createHash('sha256').update(x,'utf8').digest('hex');
const settle=async r=>{for(let i=0;i<8;i++){await r.idle();await new Promise(res=>setImmediate(res));}};
async function fixture(t){
 const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'liminal-arena-')));
 let selected={id:'arena',root,paused:false},callbacks=0,transport=0,mutate=null;
 const hub=new HarnessHub({chat:async(config,request)=>{if(config.kind==='scripted')return providers.chat(config,request);transport++;return {text:'different fixture',toolCalls:[],model:'fixture:v1',usage:{input:10,output:3,estimated:true}};}});
 const api=hub.actions(()=>{callbacks++;mutate?.();return selected;});
 t.after(()=>{hub.closeAll();fs.rmSync(root,{recursive:true,force:true});});
 let {harness:h,runner:r}=hub.open(selected.id,root,{paused:false});
 const p=h.createProject({name:'Actual Arena'}),foreign=h.createProject({name:'Other project'});
 const mk=(name,provider)=>h.createAgent({name,provider});
 const a=mk('Alpha',{kind:'scripted',script:[{say:'exact answer'}]}),b=mk('Beta',{kind:'scripted',script:[{say:'not exact'}]}),c=mk('Fixture provider',{kind:'ollama',model:'fixture:v1'});
 const task=(agent,project=p,goal='Independent question')=>h.createTask({projectId:project.id,agentId:agent.id,title:'Question',goal});
 const tasks=[task(a),task(b),task(c)];await settle(r);
 assert(tasks.every(t=>h.task(t.id).status==='done'));assert.equal(transport,1);
 hub.close(selected.id);selected={...selected,paused:true};h=hub.open(selected.id,root,{paused:true}).harness;
 const call=input=>api.harnessModelArena(selected.id,input);
 const list=()=>call({operation:'list',projectId:p.id});
 const rows=list().rows;
 assert.equal(rows.length,3,JSON.stringify({list:list(),events:h.all('SELECT type,data FROM events WHERE task_id=?',tasks[0].id),messages:h.messages(tasks[0].id).map(x=>[x.role,x.role==='system'?null:x.content])}));
 const choices=rows.map(({taskId,agentId,revision})=>({taskId,agentId,revision}));
 const request=(expected='exact answer',candidates=choices)=>({operation:'compare',projectId:p.id,candidates,expected});
 const state=()=>JSON.stringify(['agents','tasks','messages','tool_calls','approvals','events','projects','settings'].map(table=>h.all('SELECT * FROM '+table+' ORDER BY rowid')));
 return {root,hub,h,api,p,foreign,rows,tasks,choices,call,request,list,state,setWorld:v=>selected=v,getWorld:()=>selected,callbacks:()=>callbacks,transport:()=>transport,mutate:fn=>mutate=fn};
}
test('actual Runner scripted and injected recorded answer evidence survives reopen, exact expected comparison is read-only',async t=>{
 const f=await fixture(t),before=f.state(),r=f.call(f.request()),found=name=>r.rows.find(x=>x.agentName===name);
 assert.equal(r.format,'liminal-model-answer-arena/1');assert.equal(r.executionAuthorized,false);assert.equal(r.expectedDigest,sha('exact answer'));
 assert.equal(found('Alpha').matches,true);assert.equal(found('Beta').matches,false);assert.equal(found('Fixture provider').matches,false);
 assert.equal(found('Alpha').model,null);assert.equal(found('Alpha').scripted,true);assert.deepEqual(found('Fixture provider').usage,{input:10,output:3,estimated:true,stepMs:found('Fixture provider').usage.stepMs});
 assert.equal(found('Fixture provider').model,'fixture:v1');assert.equal(found('Alpha').resultDigest,sha('exact answer'));
 assert.equal(f.call(f.request('not exact')).rows.find(x=>x.agentName==='Beta').matches,true);
 assert(f.call(f.request('exact answer\n')).rows.every(x=>!x.matches));
 assert.doesNotMatch(JSON.stringify(r),/Independent question|different fixture|not exact|exact answer/);
 assert.equal(f.state(),before);assert.equal(f.transport(),1);
 assert.deepEqual(f.call({operation:'projects'}).projects.map(x=>x.projectId).sort(),[f.p.id,f.foreign.id].sort());
 assert.equal(f.call({operation:'list',projectId:f.foreign.id}).rows.length,0);
 const saved=f.getWorld();f.setWorld({...saved,id:'foreign-world'});
 assert.throws(()=>f.api.harnessModelArena(saved.id,f.request()));assert.throws(()=>f.call(f.request()));f.setWorld(saved);
 assert.equal(f.state(),before);
});
test('strict snapshot, stale/foreign, malformed evidence and duplicate choices fail closed with no writes',async t=>{
 const f=await fixture(t),before=f.state(),hostile=[],getters={n:0},traps={n:0};
 const proxy=o=>new Proxy(o,{get(){traps.n++;throw Error();},getPrototypeOf(){traps.n++;throw Error();},ownKeys(){traps.n++;throw Error();},getOwnPropertyDescriptor(){traps.n++;throw Error();}});
 const get=(o,k)=>{Object.defineProperty(o,k,{get(){getters.n++;return 'bad';},enumerable:true});return o;};
 for(const k of ['expected','operation','projectId','candidates'])hostile.push(get(f.request(),k));
 hostile.push(proxy(f.request()),{...f.request(),candidates:proxy(f.choices)},{...f.request(),candidates:[proxy(f.choices[0]),f.choices[1]]});
 for(const k of ['agentId','taskId','revision'])hostile.push({...f.request(),candidates:[get({...f.choices[0]},k),f.choices[1]]});
 for(const k of [Symbol('x'),'hidden']){const q=f.request();Object.defineProperty(q,k,{value:1,enumerable:false});hostile.push(q);}
 hostile.push(f.request('a'.repeat(8193)),f.request('a\u0000b'),f.request('a\ud800b'),f.request('a\u202eb'),f.request('   '),f.request('x',[f.choices[0],f.choices[0]]),f.request('x',[f.choices[0],{...f.choices[1],agentId:f.choices[0].agentId}]),f.request('x',new Array(2)));
 for(const q of hostile){const start=f.callbacks();assert.throws(()=>f.call(q),/Invalid or changed/);assert.equal(f.callbacks(),start);assert.throws(()=>arena(f.h,q));assert.equal(f.h.db.isTransaction,false);}
 assert.equal(getters.n,0);assert.equal(traps.n,0);assert.equal(f.state(),before);
 const req=f.request();f.mutate(()=>{req.expected='changed';req.candidates=[];});assert.equal(f.call(req).expectedDigest,sha('exact answer'));f.mutate(null);
 assert.throws(()=>f.call({...f.request(),projectId:f.foreign.id}));
 assert.throws(()=>f.call(f.request('x',[{...f.choices[0],revision:'0'.repeat(64)},f.choices[1]])));
 // Existing stored answer altered after list: cannot quietly substitute it.
 const row=f.rows[0];f.h.run('UPDATE tasks SET result=? WHERE id=?','tampered',row.taskId);
 const changed=f.state();assert.throws(()=>f.call(f.request()));assert.equal(f.state(),changed);assert.equal(f.list().unavailable,1);
 assert.equal(f.transport(),1);
});

test('bounded retained receipt disagreements exclude exact old selections without exposing evidence or writing',async t=>{
 const f=await fixture(t),row=f.rows[0],tid=row.taskId,task=f.h.get('SELECT * FROM tasks WHERE id=?',tid),
 step=f.h.get("SELECT * FROM events WHERE task_id=? AND type='step.model'",tid),
 dispatch=f.h.get("SELECT * FROM events WHERE task_id=? AND type='step.dispatch'",tid),
 created=f.h.get("SELECT * FROM events WHERE task_id=? AND type='task.created'",tid),
 message=f.h.get('SELECT * FROM messages WHERE task_id=? AND seq=2',tid),user=f.h.get('SELECT * FROM messages WHERE task_id=? AND seq=1',tid);
 const done=f.h.get("SELECT * FROM events WHERE task_id=? AND type='task.state' AND json_extract(data,'$.status')='done'",tid);
 const run=f.h.run.bind(f.h),check=()=>{const changed=f.state();assert.throws(()=>f.call(f.request()));assert.equal(f.list().unavailable,1);assert.equal(f.state(),changed);assert.equal(f.h.db.isTransaction,false);};
 const alter=(sql,x,original,where)=>{run(sql,x,where);check();run(sql,original,where);assert.equal(f.list().rows.length,3);};
 alter('UPDATE tasks SET result=? WHERE id=?','x'.repeat(8193),task.result,tid);
 alter('UPDATE tasks SET usage=? WHERE id=?',JSON.stringify({...JSON.parse(task.usage),tokensOut:1}),task.usage,tid);
 alter('UPDATE events SET data=? WHERE id=?',JSON.stringify({...JSON.parse(step.data),toolCalls:1}),step.data,step.id);
 alter('UPDATE events SET data=? WHERE id=?',step.data.replace('"seq":1','"seq":1,"seq":1'),step.data,step.id);
 alter('UPDATE events SET data=? WHERE id=?',JSON.stringify({...JSON.parse(dispatch.data),ordinal:2}),dispatch.data,dispatch.id);
 alter('UPDATE events SET data=? WHERE id=?',JSON.stringify({...JSON.parse(created.data),title:'wrong'}),created.data,created.id);
 // Actual independent reproduction and producer ordering boundaries.
 alter('UPDATE events SET at=? WHERE id=?',0,done.at,done.id);
 alter('UPDATE events SET at=? WHERE id=?',task.created_at-1,created.at,created.id);
 alter('UPDATE events SET at=? WHERE id=?',dispatch.at-1,step.at,step.id);
 alter('UPDATE events SET at=? WHERE id=?',done.at+1,step.at,step.id);
 alter('UPDATE events SET at=? WHERE id=?',task.finished_at-1,done.at,done.id);
 alter('UPDATE tasks SET finished_at=? WHERE id=?',done.at+1,task.finished_at,tid);
 alter('UPDATE tasks SET finished_at=? WHERE id=?',step.at-1,task.finished_at,tid);
 alter('UPDATE messages SET body=? WHERE rowid=?',JSON.stringify({...JSON.parse(message.body),content:'unbound'}),message.body,f.h.get('SELECT rowid FROM messages WHERE task_id=? AND seq=2',tid).rowid);
 alter('UPDATE messages SET body=? WHERE rowid=?',JSON.stringify({...JSON.parse(user.body),content:'different goal'}),user.body,f.h.get('SELECT rowid FROM messages WHERE task_id=? AND seq=1',tid).rowid);
 // Forged additional/private event and context message cannot qualify.
 run("INSERT INTO messages VALUES(?,3,'user',?)",tid,JSON.stringify({role:'user',content:'private fixture'}));check();run('DELETE FROM messages WHERE task_id=? AND seq=3',tid);
 run("INSERT INTO events(at,type,agent_id,task_id,data) VALUES(?,?,?,?,?)",step.at,'memory.private-review',row.agentId,tid,'{}');check();run("DELETE FROM events WHERE task_id=? AND type='memory.private-review'",tid);
 assert.equal(f.list().rows.length,3);
 // Even a record whose goal and retained user message both change cannot
 // compare with a different challenge using a fresh exact revision.
 run('UPDATE tasks SET goal=? WHERE id=?','different goal',tid);run('UPDATE messages SET body=? WHERE task_id=? AND seq=1',JSON.stringify({role:'user',content:'different goal'}),tid);
 const fresh=f.list().rows.map(({taskId,agentId,revision})=>({taskId,agentId,revision})),before=f.state();
 assert.throws(()=>f.call(f.request('exact answer',fresh)));assert.equal(f.state(),before);assert.equal(f.transport(),1);
});


test('actual Runner equal wall-clock stamps and separately advancing producer clocks both qualify',async t=>{
 for(const advancing of [false,true]){
  const dir=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'liminal-arena-clock-')));
  let clock=1700000000000;
  const h=new Harness(dir,{now:()=>advancing?++clock:clock}),r=new Runner(h);
  try{
   const p=h.createProject({name:'Clock fixture'}),a=['one','two'].map((say,i)=>h.createAgent({name:'Clock '+i,provider:{kind:'scripted',script:[{say}]}}));
   const tasks=a.map(agent=>h.createTask({projectId:p.id,agentId:agent.id,title:'Question',goal:'Same goal'}));
   r.start();await settle(r);assert(tasks.every(t=>h.task(t.id).status==='done'));
   const rows=arena(h,{operation:'list',projectId:p.id}).rows;
   assert.equal(rows.length,2);
   for(const t of tasks){const task=h.task(t.id),ev=h.all("SELECT at,type FROM events WHERE task_id=? AND type IN ('task.created','task.state','step.dispatch','step.model') ORDER BY id",t.id);
    assert.equal(ev.length,5);assert(ev[0].at>=task.createdAt);assert(ev[3].at<=task.finishedAt&&task.finishedAt<=ev[4].at);
    if(advancing){assert(ev[0].at>task.createdAt);assert(ev[3].at<task.finishedAt&&task.finishedAt<ev[4].at);}
    else assert(ev.every(e=>e.at===task.createdAt&&e.at===task.finishedAt));
   }
   const result=arena(h,{operation:'compare',projectId:p.id,candidates:rows.map(({taskId,agentId,revision})=>({taskId,agentId,revision})),expected:'one'});
   assert.equal(result.rows.filter(x=>x.matches).length,1);
  }finally{r.close();h.close();fs.rmSync(dir,{recursive:true,force:true});}
 }
});
