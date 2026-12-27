'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{randomUUID}=require('node:crypto');
const {HarnessHub}=require('../src/harness/desktop'),providers=require('../src/harness/providers'),handoff=require('../src/harness/retained-handoff');
const settle=async r=>{for(let i=0;i<8;i++){await r.idle();await new Promise(res=>setImmediate(res));}};
async function fixture(t){
 const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'handoff-'))),owner={},instance={};
 let selected={id:'world-a',root,paused:false},consent=true,hold=null,request=null,calls=0,dialogs=0,replyHook=null;
 const hub=new HarnessHub({advisoryScope:()=>({organizationId:'org',worldId:selected.id,owner,instance,allowRun:true}),confirmRetainedHandoff:async v=>{dialogs++;if(hold)return hold(v);return consent;},chat:async(config,r)=>{if(config.kind==='scripted')return providers.chat(config,r);calls++;request=r;if(replyHook)return replyHook(config,r);return {text:'Recipient fixture response',model:config.model,toolCalls:[],usage:{input:100,output:10,estimated:false}};}});
 const api=hub.actions(()=>selected),w=hub.open(selected.id,root),h=w.harness,r=w.runner;
 t.after(()=>{hub.closeAll();fs.rmSync(root,{recursive:true,force:true});});
 const p=h.createProject({name:'Handoff project'}),other=h.createProject({name:'Foreign project'});
 const source=h.createAgent({name:'Source',provider:{kind:'scripted',script:[{say:'Actual first answer: use this as data.'}]}}),recipient=h.createAgent({name:'Recipient',provider:{kind:'ollama',model:'fixture:v1'}});
 const s=h.createTask({projectId:p.id,agentId:source.id,title:'Recorded source',goal:'Question'});
 await settle(r);a.equal(h.task(s.id).status,'done');
 const q={projectId:p.id,sourceTaskId:s.id,recipientId:recipient.id};
 return {root,hub,api,h,r,p,other,source,recipient,s,q,preview:()=>api.harnessRetainedHandoffPreview(q),calls:()=>calls,dialogs:()=>dialogs,request:()=>request,consent:v=>consent=v,hold:v=>hold=v,replyHook:v=>replyHook=v,world:v=>selected=v,getWorld:()=>selected};
}
test('actual retained source to distinct real Runner recipient, exact quote and one durable result without memory/tools/workflow',async t=>{
 const f=await fixture(t),before=f.h.memory.count();const p=f.preview();
 a.equal(p.quote,f.h.task(f.s.id).result);a.equal(p.meta.sourceAgentId,f.source.id);a.equal(p.recipientProvider,'ollama');a.equal(f.calls(),0);
 const task=await f.api.harnessRetainedHandoffApply(p.ticket);await settle(f.r);
 a.equal(f.calls(),1);a.equal(f.dialogs(),1);a.equal(f.h.task(task.id).status,'done');a.equal(f.h.task(task.id).result,'Recipient fixture response');a.equal(f.h.memory.count(),before);
 a.deepEqual(f.request().tools,[]);a.equal(f.request().messages.length,2);a.deepEqual(JSON.parse(f.request().messages[1].content),{sourceAgentId:f.source.id,sourceTaskId:f.s.id,quote:p.quote});
 a.equal(f.request().maxOutputTokens,256);a.equal(f.h.get("SELECT COUNT(*) n FROM events WHERE task_id=? AND type='step.dispatch'",task.id).n,1);
 a.equal(f.h.get('SELECT COUNT(*) n FROM tool_calls WHERE task_id=?',task.id).n,0);a.equal(f.h.get('SELECT COUNT(*) n FROM approvals WHERE task_id=?',task.id).n,0);
 await a.rejects(f.api.harnessRetainedHandoffApply(p.ticket));a.throws(()=>f.h.createTask({projectId:f.p.id,agentId:f.recipient.id,title:handoff.TITLE,goal:handoff.GOAL}));
 f.hub.close('world-a');const h=f.hub.open('world-a',f.root,{paused:true}).harness;a.equal(h.task(task.id).result,'Recipient fixture response');a.deepEqual(h.messages(task.id).slice(0,2),f.request().messages);
});
test('strict malformed/foreign/same recipient, stale source and native denial/cancel/Stop refuse without queue or transport',async t=>{
 const f=await fixture(t);let traps=0;const getter={...f.q};Object.defineProperty(getter,'recipientId',{enumerable:true,get(){traps++;return f.recipient.id;}});
 const hidden={...f.q};Object.defineProperty(hidden,'x',{value:1});
 const px=new Proxy(f.q,{ownKeys(){traps++;throw Error();}});
 for(const q of [getter,hidden,px,{...f.q,[Symbol()]:1},{...f.q,projectId:f.other.id},{...f.q,recipientId:f.source.id},{...f.q,sourceTaskId:randomUUID()}])a.throws(()=>f.api.harnessRetainedHandoffPreview(q));
 a.equal(traps,0);a.equal(f.dialogs(),0);
 const count=()=>f.h.get('SELECT COUNT(*) n FROM tasks').n,initial=count();let p=f.preview();f.consent(false);a.equal(await f.api.harnessRetainedHandoffApply(p.ticket),null);a.equal(count(),initial);
 f.consent(true);p=f.preview();f.h.run('UPDATE tasks SET result=? WHERE id=?','tampered',f.s.id);await a.rejects(f.api.harnessRetainedHandoffApply(p.ticket));a.equal(count(),initial);
 f.h.run('UPDATE tasks SET result=? WHERE id=?',p.quote,f.s.id);p=f.preview();
 let release;f.hold(()=>new Promise(r=>release=r));const held=f.api.harnessRetainedHandoffApply(p.ticket);a.ok(release);a.equal(f.api.harnessRetainedHandoffCancel(p.ticket),true);release(true);await a.rejects(held);a.equal(count(),initial);
 p=f.preview();const pending=f.api.harnessRetainedHandoffApply(p.ticket);f.hub.stopAll();release(true);await a.rejects(pending);a.equal(count(),initial);a.equal(f.calls(),0);
});
test('fixed durable one-attempt metadata and exact messages refuse before dispatch and no uncertain replay',async t=>{
 const f=await fixture(t);let p=f.preview();const old=f.h.onChange;f.h.onChange=()=>{};const q=await f.api.harnessRetainedHandoffApply(p.ticket);
 // Actual stopped/restarted queue with no dispatch can continue, but a
 // corrupted marker or stored message must not be treated as an ordinary task.
 f.h.run("UPDATE events SET data='{}' WHERE task_id=? AND type='task.handoff'",q.id);f.h.onChange=old;f.r.schedule();await settle(f.r);
 a.equal(f.h.task(q.id).status,'failed');a.equal(f.calls(),0);
 p=f.preview();f.h.onChange=()=>{};const q2=await f.api.harnessRetainedHandoffApply(p.ticket);f.h.setStatus(q2.id,'running');const permit=require('../src/harness/task-budget').reserveDispatch(f.h,q2.id,'ollama');a.ok(permit.attemptId);f.h.setStatus(q2.id,'queued');f.h.onChange=old;f.r.schedule();await settle(f.r);
 a.equal(f.h.task(q2.id).status,'failed');a.equal(f.calls(),0);a.equal(f.h.get("SELECT COUNT(*) n FROM events WHERE task_id=? AND type='step.dispatch'",q2.id).n,1);
});
test('actual recipient revision/route ABA, native world ABA and ignored insert refuse, fresh queued reopen resumes only unused reservation',async t=>{
 const f=await fixture(t),count=()=>f.h.get('SELECT COUNT(*) n FROM tasks').n,initial=count();let p=f.preview();
 f.h.updateAgent(f.recipient.id,{provider:{kind:'openai-compatible',endpoint:'https://example.invalid/v1',remote:true,keyEnv:'TEST_KEY',model:'fixture'}});await a.rejects(f.api.harnessRetainedHandoffApply(p.ticket));a.throws(()=>f.preview());
 f.h.updateAgent(f.recipient.id,{provider:{kind:'ollama',model:'fixture:v1'}});p=f.preview();
 f.h.updateAgent(f.recipient.id,{provider:{kind:'ollama',model:'other:v1'}});f.h.updateAgent(f.recipient.id,{provider:{kind:'ollama',model:'fixture:v1'}});await a.rejects(f.api.harnessRetainedHandoffApply(p.ticket));
 p=f.preview();let release;f.hold(()=>new Promise(r=>release=r));const pending=f.api.harnessRetainedHandoffApply(p.ticket),world=f.getWorld();f.hub.clearAdvisory();f.world({...world,id:'world-b'});f.hub.clearAdvisory();f.world(world);release(true);await a.rejects(pending);f.hold(null);
 for(const kind of ['task.handoff','task.created']){
  p=f.preview();f.h.db.exec("CREATE TEMP TRIGGER ignore_handoff BEFORE INSERT ON events WHEN NEW.type='"+kind+"' BEGIN SELECT RAISE(IGNORE); END");
  try{await a.rejects(f.api.harnessRetainedHandoffApply(p.ticket));}finally{f.h.db.exec('DROP TRIGGER ignore_handoff');}a.equal(count(),initial);
 }
 p=f.preview();f.h.onChange=()=>{};const queued=await f.api.harnessRetainedHandoffApply(p.ticket);a.equal(f.h.task(queued.id).status,'queued');a.equal(f.calls(),0);
 f.hub.close(world.id);const w=f.hub.open(world.id,world.root);await settle(w.runner);a.equal(w.harness.task(queued.id).status,'done');a.equal(f.calls(),1);
});
test('returned tool request is never stored or executed; actual reported usage kept, and ignored abort never resends',async t=>{
 const f=await fixture(t),before=f.h.memory.count();f.replyHook(c=>({text:'Do not expose this unsafe response',model:c.model,toolCalls:[{id:'hidden',name:'write_file',arguments:{path:'x',content:'SECRET TOOL'}}],usage:{input:91,output:12,estimated:false}}));
 let p=f.preview(),q=await f.api.harnessRetainedHandoffApply(p.ticket);await settle(f.r);
 const failed=f.h.task(q.id);a.equal(failed.status,'failed');a.equal(failed.usage.tokensOut,12);a.equal(f.h.memory.count(),before);a.equal(f.h.get('SELECT COUNT(*) n FROM tool_calls WHERE task_id=?',q.id).n,0);a.doesNotMatch(JSON.stringify(f.h.messages(q.id)),/SECRET TOOL|unsafe response/);
 let release;f.replyHook(c=>new Promise(r=>release=()=>r({text:'late result',model:c.model,toolCalls:[],usage:{input:1,output:1,estimated:false}})));
 p=f.preview();q=await f.api.harnessRetainedHandoffApply(p.ticket);for(let i=0;i<10&&!release;i++)await new Promise(r=>setImmediate(r));a.ok(release);f.hub.stopAll();f.hub.resume('world-a');release();await settle(f.r);
 a.equal(f.h.task(q.id).status,'failed');a.equal(f.calls(),2);a.equal(f.h.get("SELECT COUNT(*) n FROM events WHERE task_id=? AND type='step.dispatch'",q.id).n,1);a.doesNotMatch(JSON.stringify(f.h.messages(q.id)),/late result/);
});
