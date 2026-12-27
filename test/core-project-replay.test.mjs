import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {HarnessHub} from '../src/harness/desktop.js';
import replay from '../src/harness/core-project-replay.js';
const {FORMAT,LIMITS,createProjectStateReplay}=replay;
function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'core-replay-'));for(const id of ['one','two'])fs.mkdirSync(path.join(root,id));
 let w='one';const hub=new HarnessHub({chat:async()=>assert.fail('No inference')});t.after(()=>{hub.closeAll();fs.rmSync(root,{recursive:true,force:true});});
 const api=hub.actions(()=>({id:w,root:path.join(root,w),paused:true}));
 function make(name){const project=api.harnessProjectCreate({name}),agent=api.harnessAgentCreate({name:name+' employee',provider:{kind:'scripted'}}),h=hub.worlds.get(w).harness;
  const task=(title)=>api.harnessTaskCreate({projectId:project.id,agentId:agent.id,title,goal:'PRIVATE_GOAL'});
  return {project,h,task};}
 return {hub,api,make,world:()=>w,move:id=>{w=id;hub.clearAdvisory();},scope:()=>api.harnessArchivistMemoryScopes()};
}
test('actual SQLite immutable high-water page boundary, monotonic cursor, original canonical bytes, no foreign raw data or writes',t=>{
 const f=fixture(t);assert.match(f.scope().reason,/No runtime was started/);assert.throws(()=>f.api.harnessCoreReplayBegin('one','fake','fake'));assert.equal(f.hub.worlds.size,0);
 const a=f.make('Chosen'),b=f.make('Other'),task=a.task('PRIVATE_TITLE'),foreign=b.task('PRIVATE_FOREIGN');
 const expected=[];for(let i=0;i<58;i++){
  a.h.setStatus(task.id,i%2?'waiting':'queued','PRIVATE_REASON_'+i);
  expected.push(a.h.get("SELECT max(id) id FROM events WHERE task_id=? AND type='task.state'",task.id).id);
  if(i%4===0)a.h.setStatus(foreign.id,'running','PRIVATE_FOREIGN_REASON');
 }
 const s=f.scope(),n=a.h.get('SELECT total_changes() n').n;
 const first=f.api.harnessCoreReplayBegin(s.worldId,s.scope,a.project.id);
 assert.equal(first.format,FORMAT);assert.equal(first.events.length,LIMITS.page);assert.deepEqual(first.events.map(e=>e.id),expected.slice(0,25));assert.equal(first.through,expected.at(-1));assert.notEqual(first.cursor,null);
 assert.doesNotMatch(JSON.stringify(first),/PRIVATE_|reason|data|provider/);assert.equal(a.h.get('SELECT total_changes() n').n,n);
 a.h.setStatus(task.id,'done','LATER'); // Not admitted into the frozen replay.
 const count=a.h.get('SELECT total_changes() n').n;
 assert.throws(()=>f.api.harnessCoreReplayNext(s.worldId,s.scope,'00000000-0000-0000-0000-000000000000'));
 const second=f.api.harnessCoreReplayNext(s.worldId,s.scope,first.cursor);
 assert.deepEqual(second.events.map(e=>e.id),expected.slice(25,50));
 assert.throws(()=>f.api.harnessCoreReplayNext(s.worldId,s.scope,first.cursor)); // No replay.
 const final=f.api.harnessCoreReplayNext(s.worldId,s.scope,second.cursor);
 assert.deepEqual(final.events.map(e=>e.id),expected.slice(50));assert.equal(final.cursor,null);assert.equal(final.truncated,false);
 assert.equal(a.h.get('SELECT total_changes() n').n,count);
 // Original byte validation, no replacement-character laundering, no BOM.
 const insert=bytes=>a.h.run("INSERT INTO events(at,type,task_id,data) VALUES(?, ?, ?,CAST(? AS TEXT))",1,'task.state',task.id,bytes);
 insert(Buffer.concat([Buffer.from('{"status":"waiting","reason":"'),Buffer.from([0xff]),Buffer.from('"}')]));
 insert(Buffer.from('\ufeff{"status":"waiting"}'));
 insert(Buffer.from('{"status":"waiting","status":"waiting"}'));
 insert(Buffer.from('{"status":"waiting","reason":"界é\ufffd"}'));
 let r=f.api.harnessCoreReplayBegin(s.worldId,s.scope,a.project.id),omitted=r.skipped,events=[...r.events];
 while(r.cursor){r=f.api.harnessCoreReplayNext(s.worldId,s.scope,r.cursor);omitted+=r.skipped;events.push(...r.events);}
 assert.equal(omitted,3);assert.equal(events.length,60);assert.equal(events.at(-1).state,'waiting');assert.doesNotMatch(JSON.stringify(events),/界|é|\ufffd/);
});
test('scope revocation, transfer/new membership, restart and page cursor limits',t=>{
 const f=fixture(t),a=f.make('Chosen'),b=f.make('Other'),task=a.task('task');
 for(let i=0;i<27;i++)a.h.setStatus(task.id,'waiting');
 let s=f.scope(),first=f.api.harnessCoreReplayBegin(s.worldId,s.scope,a.project.id);
 a.h.run('UPDATE tasks SET project_id=? WHERE id=?',b.project.id,task.id);
 assert.throws(()=>f.api.harnessCoreReplayNext(s.worldId,s.scope,first.cursor));
 assert.equal(f.api.harnessCoreReplayBegin(s.worldId,s.scope,a.project.id).events.length,0);
 a.h.run('UPDATE tasks SET project_id=? WHERE id=?',a.project.id,task.id);
 first=f.api.harnessCoreReplayBegin(s.worldId,s.scope,a.project.id);
 const old=first.cursor;a.task('new membership');assert.throws(()=>f.api.harnessCoreReplayNext(s.worldId,s.scope,old));
 first=f.api.harnessCoreReplayBegin(s.worldId,s.scope,a.project.id);
 f.move('two');const other=f.make('Other world');assert.throws(()=>f.api.harnessCoreReplayNext(s.worldId,s.scope,first.cursor));
 f.move('one');assert.throws(()=>f.api.harnessCoreReplayNext(s.worldId,s.scope,first.cursor));
 first=f.api.harnessCoreReplayBegin(s.worldId,s.scope,a.project.id);
 f.hub.close('one');assert.throws(()=>f.api.harnessCoreReplayNext(s.worldId,s.scope,first.cursor));
 f.hub.open('one',path.dirname(a.h.folder),{paused:true}); // Reopen exact existing profile.
 s=f.scope();const reopened=f.api.harnessCoreReplayBegin(s.worldId,s.scope,a.project.id);assert.deepEqual(reopened.events,first.events);assert.notEqual(reopened.cursor,first.cursor);
 assert.throws(()=>f.api.harnessCoreReplayNext(s.worldId,s.scope,first.cursor));
 // Reentrant trusted revocation must not resurrect the cursor.
 let controller,called=0;const binding={h:f.hub.worlds.get('one').harness,worldId:s.worldId,scope:s.scope};
 controller=createProjectStateReplay({current:()=>{if(++called===2)controller.clear();return binding;}});
 assert.throws(()=>controller.begin(s.worldId,s.scope,a.project.id));
});
test('actual Curtain project replay is manually paged, selection change and delayed foreign-world response cannot paint',async t=>{
 keepGlobals(t,'window','document');
 const f=fixture(t),a=f.make('Chosen'),b=f.make('Other'),task=a.task('PRIVATE_TITLE');
 for(let i=0;i<27;i++)a.h.setStatus(task.id,'waiting','PRIVATE_REASON');
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 let update,held=false,release;const calls=[];
 const call=async(name,...args)=>{
  calls.push(name);
  if(name==='summary')return {worldId:f.world(),worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused:true};
  if(name==='harnessState')return {agents:[],tasks:[],projects:[]};
  if(f.api[name]){const r=f.api[name](...args);if(held&&name==='harnessCoreReplayNext')return new Promise(resolve=>release=()=>resolve(r));return r;}
  throw Error('Unavailable');
 };
 window.mall={call,scopedCall:(_w,...args)=>call(...args),onUpdate(fn){update=fn;},onHarness(){}};
 await import('../src/ui/app.mjs?core-project-replay');
 const panel=document.getElementById('panel'),btn=x=>[...panel.querySelectorAll('button')].find(v=>v.textContent===x);
 const until=async fn=>{for(let i=0;i<400;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(panel.textContent);};
 (await until(()=>btn('Curtain Archive'))).click();(await until(()=>btn('Choose project replay'))).click();
 const pick=await until(()=>panel.querySelector('[aria-label="Project for CORE event replay"]'));
 assert.equal(btn('Start finite state replay').disabled,true);
 const choose=id=>{for(const opt of pick.options)opt.removeAttribute('selected');[...pick.options].find(o=>o.value===id).selected=true;pick.dispatchEvent(new window.Event('change'));};
 choose(a.project.id);btn('Start finite state replay').click();await until(()=>!btn('Next state receipt page').disabled);
 assert.equal(calls.filter(n=>n==='harnessCoreReplayNext').length,0);assert.doesNotMatch(panel.textContent,/PRIVATE_TITLE|PRIVATE_REASON/);
 btn('Next state receipt page').click();await until(()=>panel.textContent.includes('No further records returned.'));
 assert.equal(btn('Next state receipt page').disabled,true);
 btn('Start finite state replay').click();await until(()=>!btn('Next state receipt page').disabled);
 held=true;btn('Next state receipt page').click();await until(()=>release);choose(b.project.id);release();await new Promise(r=>setTimeout(r,20));assert.doesNotMatch(panel.textContent,/Recorded state receipts · through/);
 held=false;choose(a.project.id);btn('Start finite state replay').click();await until(()=>!btn('Next state receipt page').disabled);
 held=true;release=null;btn('Next state receipt page').click();await until(()=>release);f.move('two');await update();release();await new Promise(r=>setTimeout(r,20));assert.doesNotMatch(panel.textContent,/Recorded state receipts · through/);assert.equal(f.hub.worlds.size,1);
});
test('actual SQLite page cap does not silently claim completeness and project membership cap refuses',t=>{
 const f=fixture(t),a=f.make('Bounded'),task=a.task('task'),h=a.h;
 const insert=h.db.prepare("INSERT INTO events(at,type,task_id,data) VALUES(1,'task.state',?,'{\"status\":\"waiting\"}')");
 h.db.exec('BEGIN');try{for(let i=0;i<LIMITS.page*LIMITS.pages+1;i++)insert.run(task.id);h.db.exec('COMMIT');}catch(e){h.db.exec('ROLLBACK');throw e;}
 const s=f.scope();let r=f.api.harnessCoreReplayBegin(s.worldId,s.scope,a.project.id),count=r.events.length,pages=1;
 while(r.cursor){r=f.api.harnessCoreReplayNext(s.worldId,s.scope,r.cursor);count+=r.events.length;pages++;}
 assert.equal(pages,LIMITS.pages);assert.equal(count,LIMITS.page*LIMITS.pages);assert.equal(r.truncated,true);assert.ok(r.after<r.through);
 // Direct disposable SQL fixture only, never creates/runs real work.
 const copy=h.db.prepare(`INSERT INTO tasks(id,project_id,agent_id,title,goal,status,budget,usage,created_at,updated_at)
 SELECT ?,project_id,agent_id,'fixture','fixture','queued',budget,usage,0,0 FROM tasks WHERE id=?`);
 h.db.exec('BEGIN');try{for(let i=1;i<=LIMITS.tasks;i++)copy.run('00000000-0000-0000-0000-'+i.toString(16).padStart(12,'0'),task.id);h.db.exec('COMMIT');}catch(e){h.db.exec('ROLLBACK');throw e;}
 assert.throws(()=>f.api.harnessCoreReplayBegin(s.worldId,s.scope,a.project.id),/unavailable/);
});
test('cursor absolute monotonic deadline and rollback refusal using synthetic native clock values',t=>{
 const f=fixture(t),a=f.make('Clock'),task=a.task('task');for(let i=0;i<26;i++)a.h.setStatus(task.id,'waiting');
 const s=f.scope(),h=a.h,controller=createProjectStateReplay({current:()=>({h,worldId:s.worldId,scope:s.scope})});
 const real=process.hrtime.bigint;let stamp=real();process.hrtime.bigint=()=>stamp;
 try{
  const first=controller.begin(s.worldId,s.scope,a.project.id);stamp+=BigInt(LIMITS.ttlMs)*1000000n;
  assert.throws(()=>controller.next(s.worldId,s.scope,first.cursor));assert.throws(()=>controller.next(s.worldId,s.scope,first.cursor));
  const second=controller.begin(s.worldId,s.scope,a.project.id);stamp-=1n;
  assert.throws(()=>controller.next(s.worldId,s.scope,second.cursor));
 }finally{process.hrtime.bigint=real;}
});
