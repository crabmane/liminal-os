import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {tempDir} from './tempdir.js';
import {HarnessHub} from '../src/harness/desktop.js';
import {performanceView,acceptPerformance} from '../src/harness/performance.js';
import {departmentPerformance,LIMITS} from '../src/harness/department-performance.js';
const wait=async(fn,label)=>{for(let i=0;i<800;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(label);};
const script=(...steps)=>({kind:'scripted',script:steps});
function fixture(t,paused=true){
 const a={id:'owner-world',root:tempDir('dept-a-'),paused},b={id:'other-world',root:tempDir('dept-b-'),paused:true};let active=a;
 const hub=new HarnessHub();t.after(()=>hub.closeAll());const api=hub.actions(()=>active);
 const open=()=>hub.open(active.id,active.root,{paused:active.paused}).harness;
 const h=open(),dep=h.createDepartment({name:'Engineering'}),other=h.createDepartment({name:'PRIVATE_OTHER_DEPT'}),p=h.createProject({name:'PRIVATE_PROJECT'}),foreign=h.createProject({name:'PRIVATE_OTHER_PROJECT'});
 const make=(name,provider=script({say:'PRIVATE_TEXT'}))=>h.createAgent({name,profession:'Engineer',provider});
 const lead=make('PRIVATE_LEAD'),staff=h.hr.hire({leadId:lead.id,name:'PRIVATE_EMPLOYEE',profession:'Engineer'},()=>script({tool:{name:'run_check',arguments:{name:'local-check'}}},{say:'PRIVATE_RESULT'}));
 const outside=make('PRIVATE_OUTSIDE'),former=h.hr.hire({leadId:lead.id,name:'PRIVATE_FORMER',profession:'Engineer'},()=>script({say:'PRIVATE_TEXT'}));
 h.assignDepartment(lead.id,dep.id);h.assignDepartment(staff.id,dep.id);h.assignDepartment(former.id,dep.id);h.assignDepartment(outside.id,other.id);
 const task=(a,project=p)=>h.createTask({agentId:a.id,projectId:project.id,title:'PRIVATE_TASK',goal:'PRIVATE_GOAL'});
 return {hub,api,h,a,b,dep,other,p,foreign,lead,staff,outside,former,task,open,active:()=>active,move:v=>{active=v;}};
}
const read=f=>{const r=f.api.harnessDepartmentPerformanceRoster();return f.api.harnessDepartmentPerformance(r.worldId,r.scope,f.dep.id);};
test('real approved checked task, text only, failed/cancelled/foreign/former and current department transfer: counts-only snapshot, restart, duplicate and bounds',async t=>{
 const f=fixture(t,false),h=f.h;
 h.dev.saveCheck(null,{projectId:f.p.id,name:'local-check',program:'node',args:['-e',"console.log('PRIVATE_CHECK_OUTPUT')"],ask:true});
 const checked=f.task(f.staff),plain=f.task(f.lead,f.foreign),outside=f.task(f.outside),departed=f.task(f.former);
 const approval=await wait(()=>h.approvals().find(a=>a.taskId===checked.id&&a.tool==='run_check'),'actual local check approval');h.decide(approval.id,'approved');
 await wait(()=>[checked,plain,outside,departed].every(x=>h.task(x.id).status==='done'),'actual scripted tasks finish');
 h.hr.fire(h.hr.review(f.former.id));
 // The runner is now paused; add status fixtures without executing new work.
 f.hub.worlds.get(f.a.id).runner.paused=true;f.a.paused=true;const failed=f.task(f.lead),cancelled=f.task(f.staff),queued=f.task(f.staff);h.finish(failed.id,'failed',{error:'PRIVATE_ERROR'});h.cancelTask(cancelled.id);
 const candidate=performanceView(h,f.staff.id).candidates[0];assert.equal(candidate.taskId,checked.id);assert.equal(candidate.scripted,true);
 let r=read(f);assert.deepEqual(r.recorded,{total:5,terminal:4,states:{queued:1,running:0,approval:0,waiting:0,done:2,failed:1,cancelled:1}});assert.equal(r.activeMembers,2);assert.equal(r.accepted.unique,0,'done and passed check do not automatically imply owner acceptance');
 acceptPerformance(h,{agentId:candidate.agentId,taskId:candidate.taskId,checkRunId:candidate.checkRunId,fingerprint:candidate.fingerprint});
 const before=h.get('SELECT total_changes() n').n;r=read(f);assert.equal(h.get('SELECT total_changes() n').n,before);assert.deepEqual(r.accepted,{status:'revalidated',reason:null,records:1,unique:1,scripted:1,other:0,invalid:0});
 const serialized=JSON.stringify(r);assert.doesNotMatch(serialized,/PRIVATE_/);for(const hidden of [f.lead.id,f.staff.id,f.former.id,f.outside.id,f.p.id,f.foreign.id,checked.id,candidate.checkRunId,approval.id])assert.ok(!serialized.includes(hidden));
 const original=h.get("SELECT * FROM events WHERE type='performance.accepted'");
 const originalArgs=h.get('SELECT args FROM tool_calls WHERE id=?',candidate.callId).args;
 h.run('UPDATE tool_calls SET args=? WHERE id=?','{"name":"unreviewed","name":"local-check"}',candidate.callId);assert.equal(read(f).accepted.unique,0);assert.equal(read(f).accepted.invalid,1);
 h.run('UPDATE tool_calls SET args=? WHERE id=?',originalArgs,candidate.callId);assert.equal(read(f).accepted.unique,1);
 // Duplicate/forged records never count twice or verify a foreign task.
 h.events.append('performance.accepted',JSON.parse(original.data),{agentId:f.staff.id,taskId:checked.id});
 h.events.append('performance.accepted',JSON.parse(original.data),{agentId:f.staff.id,taskId:outside.id});
 assert.deepEqual(read(f).accepted,{status:'revalidated',reason:null,records:3,unique:1,scripted:1,other:0,invalid:2});
 // Original bytes of accepted and linked typed evidence matter. Duplicate
 // JSON keys must not become apparently valid owner-accepted evidence.
 const bad=h.run("INSERT INTO events(at,type,agent_id,task_id,data) VALUES(?, 'performance.accepted', ?, ?, ?)",original.at,f.staff.id,checked.id,original.data.slice(0,-1)+',"scripted":true}');
 assert.equal(read(f).accepted.invalid,3);assert.equal(read(f).accepted.unique,1);h.run('DELETE FROM events WHERE id=?',Number(bad.lastInsertRowid));
 const linked=h.get("SELECT id,data FROM events WHERE agent_id=? AND task_id=? AND type='step.tool' ORDER BY id DESC LIMIT 1",f.staff.id,checked.id);
 h.run('UPDATE events SET data=? WHERE id=?',linked.data.slice(0,-1)+',"outcome":"ok"}',linked.id);assert.equal(read(f).accepted.unique,0);assert.equal(read(f).accepted.invalid,3);h.run('UPDATE events SET data=? WHERE id=?',linked.data,linked.id);assert.equal(read(f).accepted.unique,1);
 // Current assignment applies to all retained history, not a false historical department attribution.
 h.assignDepartment(f.staff.id,f.other.id);r=read(f);assert.equal(r.activeMembers,1);assert.equal(r.recorded.total,2);assert.equal(r.accepted.unique,0);
 h.assignDepartment(f.staff.id,f.dep.id);assert.equal(read(f).accepted.unique,1);
 const old=f.api.harnessDepartmentPerformanceRoster();f.hub.close(f.a.id);assert.throws(()=>f.api.harnessDepartmentPerformance(old.worldId,old.scope,f.dep.id),/scope changed/);const reopened=f.open();const restored=read(f);assert.deepEqual(restored.accepted,{status:'revalidated',reason:null,records:3,unique:1,scripted:1,other:0,invalid:2});assert.deepEqual(restored.recorded,{total:5,terminal:4,states:{queued:1,running:0,approval:0,waiting:0,done:2,failed:1,cancelled:1}});
 // Scope, malformed IDs, and wrong arity cannot open a foreign world or mutate it.
 const s=f.api.harnessDepartmentPerformanceRoster();f.move(f.b);assert.throws(()=>f.api.harnessDepartmentPerformance(s.worldId,s.scope,f.dep.id),/scope changed/);assert.match(f.api.harnessDepartmentPerformanceRoster().reason,/No runtime was started/);assert.equal(f.hub.worlds.has(f.b.id),false);f.move({...f.a,root:f.b.root});assert.throws(()=>f.api.harnessDepartmentPerformance(s.worldId,s.scope,f.dep.id),/scope changed/);assert.match(f.api.harnessDepartmentPerformanceRoster().reason,/No runtime was started/);f.move(f.a);
 for(const bad of [null,[],{},f.dep.id+'\0','all','unassigned',f.dep.id.toUpperCase()])assert.throws(()=>f.api.harnessDepartmentPerformance(s.worldId,s.scope,bad),/listed department/);
 assert.throws(()=>f.api.harnessDepartmentPerformance(s.worldId,s.scope,f.dep.id,'extra'),/explicit/);assert.throws(()=>f.api.harnessDepartmentPerformanceRoster('other'));
 // Evidence payload limits are explicit unknowns, never fabricated zeros or partial totals.
 const eventId=original.id;const taskPayload=reopened.get('SELECT result FROM tasks WHERE id=?',checked.id).result;
 reopened.run('UPDATE tasks SET result=? WHERE id=?','x'.repeat(LIMITS.bytes+1),checked.id);assert.deepEqual(read(f).accepted,{status:'unavailable',reason:'evidence-limit',records:null,unique:null,scripted:null,other:null,invalid:null});reopened.run('UPDATE tasks SET result=? WHERE id=?',taskPayload,checked.id);
 // SQLite INTEGER affinity permits oversized TEXT/BLOB values. Check every
 // formerly omitted numeric column, including projected and nonprojected ones.
 const huge='x'.repeat(LIMITS.bytes+4096),oversizedBytes=Buffer.from(huge);
 for(const [table,id,columns] of [['projects',f.p.id,['created_at']],['tasks',checked.id,['depth','priority','created_at','updated_at','finished_at']],['tool_calls',candidate.callId,['seq','created_at','updated_at']],['approvals',approval.id,['created_at','decided_at']],['check_runs',candidate.checkRunId,['pid','started_at','finished_at','exit_code']]]){
  for(const [index,col] of columns.entries()){
   const originalValue=reopened.get('SELECT '+col+' v FROM '+table+' WHERE id=?',id).v;
   reopened.run('UPDATE '+table+' SET '+col+'=? WHERE id=?',index%2?oversizedBytes:huge,id);
   assert.equal(read(f).accepted.reason,'evidence-limit',table+'.'+col);assert.equal(read(f).accepted.unique,null);
   reopened.run('UPDATE '+table+' SET '+col+'=? WHERE id=?',originalValue,id);
  }
 }assert.equal(read(f).accepted.unique,1);
 for(let i=0;i<LIMITS.acceptances;i++)reopened.events.append('performance.accepted',JSON.parse(original.data),{agentId:f.staff.id,taskId:checked.id});
 assert.equal(read(f).accepted.reason,'record-limit');assert.equal(read(f).accepted.unique,null);assert.equal(read(f).recorded.total,5);
 reopened.run("DELETE FROM events WHERE type='performance.accepted' AND id>?",eventId);assert.equal(read(f).accepted.unique,1);
 // Unknown stored task status in selected pool must refuse an apparently exact report.
 reopened.run("UPDATE tasks SET status='invented' WHERE id=?",queued.id);assert.throws(()=>read(f),/status is unknown/);
});

test('actual Station HR report is explicit, aggregate-only, stale controls and foreign replies refused; native scoped action bridge',async t=>{
 keepGlobals(t,'window','document');const f=fixture(t),h=f.h;h.hr.fire(h.hr.review(f.former.id));const task=f.task(f.staff);h.finish(task.id,'done',{result:'PRIVATE_RESULT'});const btask=f.task(f.outside);h.finish(btask.id,'failed',{error:'PRIVATE_FAILURE'});
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 let hold=false,release,forge=null,update;const calls=[];
 const call=async(name,...args)=>{calls.push(name);if(name==='summary')return {worldId:f.active().id,worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused:true};
  const r=f.api[name](...args);if(name==='harnessDepartmentPerformance'&&forge)return {...r,...forge};if(name==='harnessDepartmentPerformance'&&hold)return new Promise(resolve=>release=()=>resolve(r));return r;};
 window.mall={call,scopedCall:(_w,...args)=>call(...args),onUpdate(fn){update=fn;},onHarness(){}};
 await import('../src/ui/app.mjs?department-performance');const panel=document.getElementById('panel'),section=()=>panel.querySelector('[aria-label="Department performance reports"]'),btn=(x,scope=panel)=>[...scope.querySelectorAll('button')].find(v=>v.textContent===x);
 await wait(()=>document.querySelector('#district-strip [data-district="residential"]'),'district');document.querySelector('#district-strip [data-district="residential"]').click();btn('HR Department').click();await wait(()=>section(),'HR report');
 assert.equal(calls.filter(x=>x.startsWith('harnessDepartmentPerformance')).length,0);btn('Review department performance',section()).click();const select=await wait(()=>section().querySelector('[aria-label="Performance department"]'),'department selection');
 const choose=(el,id)=>{for(const opt of el.options)opt.removeAttribute('selected');[...el.options].find(x=>x.value===id).selected=true;el.dispatchEvent(new window.Event('change'));};
 choose(select,f.dep.id);btn('Read department report',section()).click();await wait(()=>section().textContent.includes('Recorded department outcomes · Engineering'),'actual report');assert.match(section().textContent,/2 current active member\(s\) · 1 retained task/);assert.match(section().textContent,/done \/ terminal task records \(including cancellations\): 1\/1/);assert.doesNotMatch(section().textContent,/PRIVATE_RESULT|PRIVATE_EMPLOYEE|PRIVATE_TASK|PRIVATE_PROJECT/);
 for(const forged of [{departmentId:f.other.id},{recorded:{total:9,terminal:0,states:{queued:0,running:0,approval:0,waiting:0,done:0,failed:0,cancelled:0}}},{privateText:'PRIVATE_INJECTION'}]){forge=forged;btn('Read department report',section()).click();await wait(()=>section().textContent.includes('Department report unavailable or scope changed'),'forged response refused');assert.doesNotMatch(section().textContent,/PRIVATE_INJECTION|Recorded department outcomes/);}forge=null;
 hold=true;btn('Read department report',section()).click();await wait(()=>release,'held request');choose(select,f.other.id);release();await wait(()=>!btn('Read department report',section()).disabled,'settled old selection');assert.doesNotMatch(section().textContent,/Recorded department outcomes/);hold=false;
 const oldRead=btn('Read department report',section());btn('Review department performance',section()).click();const fresh=await wait(()=>{const x=section().querySelector('[aria-label="Performance department"]');return x&&x!==select&&x;},'fresh picker');assert.equal(oldRead.isConnected,false);choose(fresh,f.dep.id);btn('Read department report',section()).click();await wait(()=>section().textContent.includes('Recorded department outcomes · Engineering'),'fresh report');const readCount=calls.filter(x=>x==='harnessDepartmentPerformance').length;oldRead.click();choose(select,f.other.id);await new Promise(r=>setTimeout(r,20));assert.equal(calls.filter(x=>x==='harnessDepartmentPerformance').length,readCount);assert.match(section().textContent,/Recorded department outcomes · Engineering/);
 hold=true;release=null;btn('Read department report',section()).click();await wait(()=>release,'held world read');f.move(f.b);await update();release();await new Promise(r=>setTimeout(r,20));assert.doesNotMatch(panel.textContent,/Recorded department outcomes · Engineering/);f.move(f.a);
 // Native IPC handler + preload executed from actual source, lexical deps only.
 const main=fs.readFileSync(new URL('../src/desktop/main.js',import.meta.url),'utf8'),start=main.indexOf("  ipcMain.handle('liminal2d:call', async (event, name, args, scope) => {"),end=main.indexOf('\n  });',start);assert.ok(start>=0&&end>start);
 const win={webContents:{mainFrame:{}}},event={sender:win.webContents,senderFrame:win.webContents.mainFrame},worlds={activeId:f.a.id};let handler,bridge;
 vm.runInNewContext(main.slice(start,end+6),{api:f.api,win,worlds,ipcMain:{handle:(ch,fn)=>{assert.equal(ch,'liminal2d:call');handler=fn;}}});
 vm.runInNewContext(fs.readFileSync(new URL('../src/desktop/preload.js',import.meta.url),'utf8'),{require:m=>{assert.equal(m,'electron');return {contextBridge:{exposeInMainWorld:(name,value)=>{assert.equal(name,'mall');bridge=value;}},ipcRenderer:{invoke:(ch,...args)=>handler(event,...args)}};}});
 const scope=await bridge.scopedCall(f.a.id,'harnessDepartmentPerformanceRoster'),args=[scope.worldId,scope.scope,f.dep.id];assert.equal((await bridge.scopedCall(f.a.id,'harnessDepartmentPerformance',...args)).recorded.total,1);
 await assert.rejects(bridge.call('harnessDepartmentPerformance',...args),/active world changed/);await assert.rejects(bridge.scopedCall('wrong','harnessDepartmentPerformance',...args),/active world changed/);await assert.rejects(bridge.scopedCall(f.a.id,'harnessDepartmentPerformance',...args,1),/Unknown operation/);
 assert.equal((await handler({sender:win.webContents,senderFrame:{}},'harnessDepartmentPerformance',args,f.a.id)).error,'Invalid sender.');
});
