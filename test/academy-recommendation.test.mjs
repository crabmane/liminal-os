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
import {recommend} from '../src/harness/academy-recommendation.js';
import {LIMITS} from '../src/harness/department-performance.js';
const wait=async(fn,label)=>{for(let i=0;i<800;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(label);};
const script=(...steps)=>({kind:'scripted',script:steps});
function fixture(t){
 const a={id:'owner-world',root:tempDir('academy-rec-a-'),paused:false},b={id:'other-world',root:tempDir('academy-rec-b-'),paused:true};let active=a;
 const hub=new HarnessHub();t.after(()=>hub.closeAll());const api=hub.actions(()=>active);
 const open=()=>hub.open(active.id,active.root,{paused:active.paused}).harness;
 const h=open(),p=h.createProject({name:'PRIVATE_PROJECT'}),foreign=h.createProject({name:'FOREIGN_PROJECT'});
 const lead=h.createAgent({name:'Lead',profession:'Engineer',provider:script({say:'PRIVATE_LEAD_TEXT'})});
 const employee=h.hr.hire({leadId:lead.id,name:'Employee',profession:'Engineer'},()=>script({tool:{name:'run_check',arguments:{name:'local-check'}}},{say:'PRIVATE_RESULT'}));
 const former=h.hr.hire({leadId:lead.id,name:'Former',profession:'Engineer'},()=>script({say:'PRIVATE_FORMER_RESULT'}));
 const task=(who,project=p)=>h.createTask({agentId:who.id,projectId:project.id,title:'PRIVATE_TASK',goal:'PRIVATE_GOAL'});
 const read=(id=employee.id)=>api.harnessAcademyRecommendation(a.id,id);
 return {hub,api,h,a,b,p,foreign,lead,employee,former,open,task,read,active:()=>active,move:v=>{active=v;}};
}
async function acceptance(f){
 const {h}=f;h.dev.saveCheck(null,{projectId:f.p.id,name:'local-check',program:'node',args:['-e',"console.log('PRIVATE_CHECK_OUTPUT')"],ask:true});
 const task=f.task(f.employee);const approval=await wait(()=>h.approvals().find(a=>a.taskId===task.id&&a.tool==='run_check'),'actual check approval');h.decide(approval.id,'approved');
 await wait(()=>h.task(task.id).status==='done','checked task done');assert.equal(f.read().reason,'no-validated-acceptance');
 const c=performanceView(h,f.employee.id).candidates[0];assert.equal(c.taskId,task.id);const accepted=acceptPerformance(h,{agentId:c.agentId,taskId:c.taskId,checkRunId:c.checkRunId,fingerprint:c.fingerprint});
 f.hub.worlds.get(f.a.id).runner.paused=true;f.a.paused=true;
 return {task,c,accepted};
}
test('actual checked task owner acceptance: specific evidence, scripted label, bounded canonical validation, duplicate and foreign exclusion, reopened persistence',async t=>{
 const f=fixture(t),h=f.h;assert.equal(f.read().reason,'no-validated-acceptance');
 const {task,c,accepted}=await acceptance(f);const count=h.get('SELECT total_changes() n').n,agent=h.agent(f.employee.id),r=f.read();
 assert.equal(r.status,'recommended');assert.equal(r.worldId,f.a.id);assert.equal(r.agentId,f.employee.id);assert.deepEqual(r.practice,{id:'quality-assurance-engineer',title:'Prepare acceptance checks'});
 assert.deepEqual(r.evidence,{acceptanceEventId:accepted.eventId,taskId:task.id,projectId:f.p.id,checkRunId:c.checkRunId,checkEventId:c.checkEventId,scripted:true});
 assert.deepEqual(h.agent(f.employee.id),agent);assert.equal(h.get('SELECT total_changes() n').n,count);assert.doesNotMatch(JSON.stringify(r),/PRIVATE_|FOREIGN_PROJECT/);
 const original=h.get("SELECT * FROM events WHERE type='performance.accepted'");
 h.events.append('performance.accepted',JSON.parse(original.data),{agentId:f.employee.id,taskId:task.id});assert.deepEqual(f.read(),r,'duplicate cannot become latest receipt');
 const other=f.task(f.lead,f.foreign);h.finish(other.id,'done',{result:'FOREIGN_RESULT'});h.events.append('performance.accepted',JSON.parse(original.data),{agentId:f.employee.id,taskId:other.id});assert.deepEqual(f.read(),r);
 assert.equal(f.read(f.lead.id).reason,'no-validated-acceptance');h.hr.fire(h.hr.review(f.former.id));assert.throws(()=>f.read(f.former.id),/current employee/);
 const args=h.get('SELECT args FROM tool_calls WHERE id=?',c.callId).args;h.run('UPDATE tool_calls SET args=? WHERE id=?','{"name":"other","name":"local-check"}',c.callId);assert.equal(f.read().reason,'no-validated-acceptance');h.run('UPDATE tool_calls SET args=? WHERE id=?',args,c.callId);assert.deepEqual(f.read(),r);
 const linked=h.get("SELECT id,data FROM events WHERE task_id=? AND type='step.tool' ORDER BY id DESC LIMIT 1",task.id);h.run('UPDATE events SET data=? WHERE id=?',linked.data.slice(0,-1)+',"outcome":"ok"}',linked.id);assert.equal(f.read().reason,'no-validated-acceptance');h.run('UPDATE events SET data=? WHERE id=?',linked.data,linked.id);
 const source=h.get('SELECT result FROM tasks WHERE id=?',task.id).result;h.run('UPDATE tasks SET result=? WHERE id=?','x'.repeat(LIMITS.bytes+1),task.id);assert.equal(f.read().reason,'evidence-limit');h.run('UPDATE tasks SET result=? WHERE id=?',source,task.id);
 for(let i=0;i<LIMITS.acceptances;i++)h.events.append('performance.accepted',JSON.parse(original.data),{agentId:f.employee.id,taskId:task.id});assert.equal(f.read().reason,'record-limit');h.run("DELETE FROM events WHERE type='performance.accepted' AND id>?",original.id);assert.deepEqual(f.read(),r);
 // A pruned check cache cannot invalidate the retained linked typed proof.
 h.run('DELETE FROM check_runs WHERE id=?',c.checkRunId);assert.deepEqual(f.read(),r);
 f.hub.close(f.a.id);assert.throws(()=>f.read(),/selection changed/);assert.equal(f.hub.worlds.has(f.a.id),false);f.open();assert.deepEqual(f.read(),r);
});
test('strict employee/world/native physical scope, alias and malformed requests refused without opening a runtime',async t=>{
 const f=fixture(t),h=f.h,{accepted}=await acceptance(f);
 for(const malformed of [null,[],{},f.employee.id+'\n',f.employee.id.toUpperCase(),'foreign',new Proxy({}, {get(){throw Error('trap');}})])assert.throws(()=>f.read(malformed),/current employee|selection changed/);
 assert.throws(()=>f.api.harnessAcademyRecommendation(f.a.id,f.employee.id,true),/selection changed/);
 f.move(f.b);assert.throws(()=>f.read(),/selection changed/);assert.equal(f.hub.worlds.has(f.b.id),false);assert.throws(()=>f.api.harnessAcademyRecommendation(f.b.id,f.employee.id),/selection changed/);assert.equal(f.hub.worlds.has(f.b.id),false);
 f.move({...f.a,root:f.b.root});assert.throws(()=>f.read(),/selection changed/);f.move(f.a);
 const dbPath=path.join(h.folder,'harness.db'),alias=path.join(h.folder,'alias-test');try{fs.linkSync(dbPath,alias);}catch(e){if(!['EPERM','EACCES','ENOTSUP'].includes(e.code))throw e;}
 if(fs.existsSync(alias)){try{assert.throws(()=>f.read(),/retained read scope/);}finally{fs.unlinkSync(alias);}}
 f.hub.worlds.set('alias-world',f.hub.worlds.get(f.a.id));try{assert.throws(()=>f.read(),/retained read scope/);}finally{f.hub.worlds.delete('alias-world');}
 assert.equal(f.read().evidence.acceptanceEventId,accepted.eventId);
 // Real native action dispatcher and preload, not a custom mock scope gate.
 const main=fs.readFileSync(new URL('../src/desktop/main.js',import.meta.url),'utf8'),start=main.indexOf("  ipcMain.handle('liminal2d:call', async (event, name, args, scope) => {"),end=main.indexOf('\n  });',start);assert.ok(start>=0&&end>start);
 const win={webContents:{mainFrame:{}}},event={sender:win.webContents,senderFrame:win.webContents.mainFrame},worlds={activeId:f.a.id};let handler,bridge;
 vm.runInNewContext(main.slice(start,end+6),{api:f.api,win,worlds,ipcMain:{handle:(_ch,fn)=>handler=fn}});
 vm.runInNewContext(fs.readFileSync(new URL('../src/desktop/preload.js',import.meta.url),'utf8'),{require:()=>({contextBridge:{exposeInMainWorld:(_name,value)=>bridge=value},ipcRenderer:{invoke:(_ch,...args)=>handler(event,...args)}})});
 const args=[f.a.id,f.employee.id];assert.deepEqual(await bridge.scopedCall(f.a.id,'harnessAcademyRecommendation',...args),f.read());
 await assert.rejects(bridge.call('harnessAcademyRecommendation',...args),/active world changed/);await assert.rejects(bridge.scopedCall(f.b.id,'harnessAcademyRecommendation',...args),/active world changed/);
 assert.equal((await handler({sender:win.webContents,senderFrame:{}},'harnessAcademyRecommendation',args,f.a.id)).error,'Invalid sender.');
});
test('actual mounted Station HR, explicit read only, exact stored IDs and static guidance, malformed and stale/inert controls refused',async t=>{
 keepGlobals(t,'window','document');const f=fixture(t);const {task,accepted}=await acceptance(f);const before=f.h.get('SELECT total_changes() n').n;
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};const dialog=document.getElementById('finder-dialog');dialog.showModal=()=>{dialog.open=true;};dialog.close=()=>{dialog.open=false;};
 let update,hold=false,release,forge=null;const calls=[];
 const call=async(name,...args)=>{calls.push(name);if(name==='summary')return {worldId:f.active().id,worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused:f.active().paused};
  if(name==='pause'){f.active().paused=args[0];return true;}
  const r=f.api[name](...args);if(name==='harnessAcademyRecommendation'&&forge)return {...r,...forge};if(name==='harnessAcademyRecommendation'&&hold)return new Promise(resolve=>release=()=>resolve(r));return r;};
 window.mall={call,scopedCall:(_w,...args)=>call(...args),onUpdate(fn){update=fn;},onHarness(){}};
 await import('../src/ui/app.mjs?academy-recommendation');const panel=document.getElementById('panel'),section=()=>panel.querySelector('[data-recommendation-agent="'+f.employee.id+'"]'),btn=(x,scope=panel)=>[...scope.querySelectorAll('button')].find(v=>v.textContent===x),read=()=>btn('Recommend follow-up practice',section());
 await wait(()=>document.querySelector('#district-strip [data-district="residential"]'),'district');document.querySelector('#district-strip [data-district="residential"]').click();btn('HR Department').click();await wait(section,'HR Academy recommendation');assert.equal(calls.filter(x=>x==='harnessAcademyRecommendation').length,0);
 read().click();await wait(()=>section().textContent.includes('Acceptance event #'+accepted.eventId),'actual recommendation');assert.match(section().textContent,/Suggested practice: Prepare acceptance checks/);assert.ok(section().textContent.includes(task.id));assert.match(section().textContent,/scripted steps \(not AI\)/);assert.doesNotMatch(section().textContent,/PRIVATE_/);
 for(const patched of [{agentId:f.lead.id},{worldId:f.b.id},{practice:{id:'quality-assurance-engineer',title:'PRIVATE_INJECTED'}},{evidence:{...f.read().evidence,checkEventId:accepted.eventId}},{text:'PRIVATE_INJECTED'}]){forge=patched;read().click();await wait(()=>section().textContent.includes('unavailable or changed'),'forged response refused');assert.doesNotMatch(section().textContent,/PRIVATE_INJECTED|Suggested practice/);}forge=null;
 const old=read(),oldSection=section();hold=true;old.click();await wait(()=>release,'held request');
 // Same route reopen immediately removes the pending section before reloading.
 document.getElementById('finder-open').click();const query=document.getElementById('finder-query');query.value='>HR Department';query.dispatchEvent(new window.Event('input'));query.dispatchEvent(Object.assign(new window.Event('keydown',{bubbles:true,cancelable:true}),{key:'Enter'}));await wait(()=>section()&&section()!==oldSection,'fresh HR section');release();await new Promise(r=>setTimeout(r,20));assert.equal(old.isConnected,false);assert.doesNotMatch(section().textContent,/Suggested practice/);const n=calls.filter(x=>x==='harnessAcademyRecommendation').length;old.click();assert.equal(calls.filter(x=>x==='harnessAcademyRecommendation').length,n);hold=false;
 read().click();await wait(()=>section().textContent.includes('Suggested practice'),'fresh response');assert.equal(f.h.get('SELECT total_changes() n').n,before);
 const heldSection=section(),holder=heldSection.closest('.hr-department')?.parentElement;assert.ok(holder);holder.setAttribute('inert','');const k=calls.filter(x=>x==='harnessAcademyRecommendation').length;read().click();assert.equal(calls.filter(x=>x==='harnessAcademyRecommendation').length,k);holder.removeAttribute('inert');
 hold=true;release=null;read().click();await wait(()=>release,'held Stop/Resume request');document.getElementById('stop').click();assert.equal(heldSection.isConnected,false);release();hold=false;await wait(()=>f.a.paused===false&&document.getElementById('notice').textContent.includes('Dispatch resumed'),'resumed');
 // Resume may close the panel; reopen it by direct route.
 document.getElementById('finder-open').click();const q2=document.getElementById('finder-query');q2.value='>HR Department';q2.dispatchEvent(new window.Event('input'));q2.dispatchEvent(Object.assign(new window.Event('keydown',{bubbles:true,cancelable:true}),{key:'Enter'}));await wait(section,'fresh after Resume');
 hold=true;release=null;read().click();await wait(()=>release,'held world request');f.move(f.b);await update();release();await new Promise(r=>setTimeout(r,20));assert.doesNotMatch(panel.textContent,/Suggested practice|Acceptance event #/);assert.throws(()=>f.api.harnessAcademyRecommendation(f.b.id,f.employee.id),/current employee|selection changed/);
});
