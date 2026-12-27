import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {randomUUID} from 'node:crypto';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {validateSecurityConditions} from '../src/ui/security-conditions-panel.mjs';
import {tempDir} from './tempdir.js';
import {HarnessHub} from '../src/harness/desktop.js';
import {createKnowledge,createKnowledgeReview,reviewInput} from '../src/harness/knowledge.js';
import {FORMAT,TIMELINE,WINDOW,MAX_BYTES,SAMPLES,CATEGORIES} from '../src/harness/security-conditions.js';
const wait=async(fn,label)=>{for(let i=0;i<800;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(label);};
const idle=async r=>{for(let i=0;i<3;i++){await r.idle();await new Promise(y=>setImmediate(y));}};
const write={tool:{name:'write_file',arguments:{path:'private-effect.txt',content:'PRIVATE_EFFECT'}}};
function fixture(t,{paused=true,empty=false}={}){
 const a={id:'default',root:fs.realpathSync(tempDir('security-conditions-a-')),paused},b={id:randomUUID(),root:fs.realpathSync(tempDir('security-conditions-b-')),paused:true};let active=a;
 const hub=new HarnessHub(),api=hub.actions(()=>active);t.after(()=>hub.closeAll());
 const open=()=>hub.open(active.id,active.root,{paused:active.paused}),w=open(),h=w.harness;
 const makeAgent=(name,...script)=>h.createAgent({name,profession:'Engineer',provider:{kind:'scripted',script}});
 const p=empty?null:h.createProject({name:'PRIVATE_PROJECT'}),agent=empty?null:makeAgent('PRIVATE_EMPLOYEE',write,{say:'PRIVATE_RESPONSE'});
 const task=(a=agent,title='PRIVATE_TASK')=>h.createTask({projectId:p.id,agentId:a.id,title,goal:'PRIVATE_GOAL'});
 const pause=()=>{hub.stopAll();a.paused=true;},resume=()=>{a.paused=false;hub.resume(a.id);};
 const restrict=ag=>api.harnessToolPolicyRestrict(a.id,api.harnessToolPolicyReview(a.id,{agentId:ag.id,employmentVersion:ag.employmentVersion}).ticket);
 const read=(...args)=>api.harnessSecurityConditions(active.id,...args);
 return {a,b,hub,api,h,w,p,agent,makeAgent,task,pause,resume,restrict,open,read,active:()=>active,move:x=>active=x};
}
const group=(v,code)=>v.groups.find(g=>g.code===code);
const files=h=>Object.fromEntries(['harness.db','harness.db-wal'].filter(x=>fs.existsSync(path.join(h.folder,x))).map(n=>[n,fs.readFileSync(path.join(h.folder,n))]));
function appendFixtures(f){
 // Deliberately typed retained fixtures for plugin outcomes and additional
 // event variants. They do not assert real plugin invocation or provider use.
 const {h,agent}=f,task=f.task();
 const scoped={agentId:agent.id,taskId:task.id};
 const plugin=(outcome,by='user')=>h.events.append('plugin.run',{plugin:'PRIVATE_PLUGIN',tool:'PRIVATE_TOOL',by,outcome,ms:4},by==='agent'?scoped:{});
 plugin('refused');plugin('error','agent');plugin('timeout');plugin('ok');plugin('stopped');
 h.events.append('approval.decided',{approvalId:randomUUID(),decision:'approved'},scoped);
 h.events.append('step.tool',{seq:1,callId:randomUUID(),tool:'PRIVATE_TOOL',risk:'read',outcome:'ok',summary:'PRIVATE_SUMMARY'},scoped);
 h.events.append('provider.error',{provider:'PRIVATE_PROVIDER',message:'PRIVATE_ERROR'},scoped);
 h.events.append('memory.private-review-refused',{reason:'protocol',toolCalls:0},scoped);
 return task;
}
test('actual owner denial, revoked approval, policy/private review refusal and revoked registered worker; no private payload or data writes from review',async t=>{
 const f=fixture(t,{paused:false}),{h,agent,w}=f;
 const one=f.task();await wait(()=>h.approvals().some(a=>a.taskId===one.id),'real write approval');h.decide(h.approvals().find(a=>a.taskId===one.id).id,'denied');await idle(w.runner);
 const two=f.task(agent,'PRIVATE_SECOND');await wait(()=>h.approvals().some(a=>a.taskId===two.id),'second real approval');f.pause();await idle(w.runner);f.restrict(agent);
 assert.equal(h.get("SELECT COUNT(*) n FROM approvals WHERE task_id=? AND status='void'",two.id).n,1);f.resume();await idle(w.runner);
 const three=f.task(agent,'PRIVATE_RESTRICTED');await idle(w.runner);assert.equal(h.task(three.id).status,'failed');
 const privateAgent=f.makeAgent('PRIVATE_REVIEW_AGENT',write,{say:'Never execute'});
 createKnowledge(h,{projectId:f.p.id,scope:'project',ownerId:f.p.id,kind:'brief',title:'Orchid reference',body:'Orchid authorized project reference PRIVATE_REFERENCE',approved:true});
 const input={projectId:f.p.id,agentId:privateAgent.id,goal:'Summarize orchid reference',approved:true};
 const privateTask=createKnowledgeReview(h,input,reviewInput(h,input));await idle(w.runner);assert.equal(h.task(privateTask.id).status,'failed');assert.match(h.task(privateTask.id).error,/returned a tool request/);
 f.pause();await idle(w.runner);
 // Actual enrollment/revocation persistence with disposable synthetic key
 // and platform/address fixture, no real listener or credential use.
 const W=h.workers,original=W.key;W.key=()=>Buffer.alloc(32);
 try{const rec=W.admit({name:'PRIVATE_WORKER',platform:{os:'linux',arch:'x64',release:'PRIVATE_RELEASE',cpus:2,memMB:512,node:'24'}},'PRIVATE_ADDRESS');W.revoke(rec.workerId);}
 finally{W.key=original;}
 const byType=(type,filter=()=>true)=>h.events.list({limit:1000}).filter(e=>e.type===type&&filter(e.data)).map(e=>e.id).reverse();
 const before=files(h),changes=h.get('SELECT total_changes() n').n,v=f.read(),timeline=f.read(TIMELINE);
 const {timeline:projection,...legacy}=timeline;assert.deepEqual(legacy,v);
 assert.equal(projection.format,TIMELINE);
 const expected=v.groups.flatMap(g=>g.eventIds.map(eventId=>({eventId,recordedAt:h.get('SELECT at FROM events WHERE id=?',eventId).at,category:g.code}))).sort((a,b)=>b.eventId-a.eventId);
 assert.deepEqual(projection.entries,expected);assert.ok(validateSecurityConditions(timeline,f.a.id,TIMELINE));
 assert.doesNotMatch(JSON.stringify(timeline),/PRIVATE_|private-effect|scripted|token|password|agentId|taskId/);assert.ok(!JSON.stringify(timeline).includes(agent.id));
 for(const [code,ids] of [
  ['approval-denied',byType('approval.decided',d=>d.decision==='denied')],
  ['approval-voided',byType('approval.decided',d=>d.decision==='void')],
  ['tool-denied',byType('step.tool',d=>d.outcome==='denied')],
  ['tool-refused',byType('step.tool',d=>d.outcome==='refused')],
  ['employee-policy-refusal',byType('agent.tool-refused')],
  ['private-review-refusal',byType('memory.private-review-refused')],
  ['worker-revoked',byType('worker.revoked')]
 ]){assert.ok(ids.length,code);assert.deepEqual(group(v,code),{code,count:ids.length,eventIds:ids.slice(0,SAMPLES)},code);}
 assert.equal(v.from,1);assert.equal(v.reviewed,v.through);assert.equal(v.olderOmitted,false);assert.deepEqual(files(h),before);assert.equal(h.get('SELECT total_changes() n').n,changes);
 assert.doesNotMatch(JSON.stringify(v),/PRIVATE_|private-effect|scripted|token|password/);assert.ok(!JSON.stringify(v).includes(agent.id));assert.equal(fs.existsSync(path.join(f.p.workspace,'private-effect.txt')),false);
 const prior=v.groups;f.hub.close(f.a.id);assert.throws(()=>f.read(),/selection changed/);assert.equal(f.hub.worlds.has(f.a.id),false);
 f.open();assert.deepEqual(f.read().groups,prior);assert.deepEqual(f.read(TIMELINE),timeline);
});
test('exact typed synthetic additional categories, capped newest ID examples and latest 256 window; unrelated events not counted',t=>{
 const f=fixture(t),h=f.h,task=appendFixtures(f),v=f.read();
 assert.equal(group(v,'plugin-refusal').count,1);assert.equal(group(v,'plugin-failure').count,2);assert.equal(group(v,'private-review-refusal').count,1);assert.equal(group(v,'approval-denied').count,0);
 assert.equal(v.groups.reduce((n,g)=>n+g.count,0),4);assert.doesNotMatch(JSON.stringify(v),/PRIVATE_|agentId|taskId/);
 for(let i=0;i<8;i++)h.events.append('approval.decided',{approvalId:randomUUID(),decision:'denied'},{agentId:f.agent.id,taskId:task.id});
 const q=f.read();assert.equal(group(q,'approval-denied').count,8);assert.deepEqual(group(q,'approval-denied').eventIds,h.events.list({limit:1000}).filter(e=>e.type==='approval.decided'&&e.data.decision==='denied').map(e=>e.id).reverse().slice(0,5));
 const projected=f.read(TIMELINE);assert.equal(projected.timeline.entries.filter(e=>e.category==='approval-denied').length,5);
 const old=q.through;for(let i=0;i<WINDOW;i++)h.events.append('harness.stop',{stopped:true});
 const after=f.read();assert.equal(after.from,old+1);assert.equal(after.through,old+WINDOW);assert.equal(after.reviewed,WINDOW);assert.equal(after.olderOmitted,true);assert.ok(after.groups.every(g=>g.count===0&&g.eventIds.length===0));assert.deepEqual(f.read(TIMELINE).timeline.entries,[]);
});
test('empty actual Harness is not a safety verdict; missing/corrupt nonmatching and selected event records fail closed, no partial output',t=>{
 const f=fixture(t,{empty:true}),h=f.h,empty=f.read();assert.deepEqual(empty,{format:FORMAT,worldId:f.a.id,status:'recorded',from:null,through:null,reviewed:0,olderOmitted:false,groups:CATEGORIES.map(code=>({code,count:0,eventIds:[]}))});
 assert.deepEqual(f.read(TIMELINE),{...empty,timeline:{format:TIMELINE,entries:[]}});
 h.events.append('harness.stop',{stopped:true});h.events.append('harness.stop',{stopped:false});
 const a=h.get('SELECT * FROM events ORDER BY id LIMIT 1'),last=h.get('SELECT * FROM events ORDER BY id DESC LIMIT 1');
 for(const [col,invalid] of [['type','unknown.future'],['type','constructor'],['type',Buffer.from('harness.stop')],['data','{}'],['data','{"stopped":true,"stopped":false}'],['data',' {"stopped":true}'],['data',Buffer.from(a.data)],['data','x'.repeat(24577)],['at',-1],['at','PRIVATE_TIME'],['agent_id','PRIVATE_ID']]){
  h.run('UPDATE events SET '+col+'=? WHERE id=?',invalid,a.id);assert.throws(()=>f.read(),/unavailable/);assert.throws(()=>f.read(TIMELINE),/unavailable/);h.run('UPDATE events SET '+col+'=? WHERE id=?',a[col],a.id);
 }
 h.run("UPDATE events SET data=CAST(X'ff' AS TEXT) WHERE id=?",a.id);assert.throws(()=>f.read(),/unavailable/);h.run('UPDATE events SET data=? WHERE id=?',a.data,a.id);
 h.run('INSERT INTO events(at,type,data) VALUES(?,?,?)',1,'approval.decided',JSON.stringify({approvalId:randomUUID(),decision:'approved'}));assert.throws(()=>f.read(),/unavailable/);
 h.run('DELETE FROM events WHERE id=(SELECT MAX(id) FROM events)');assert.throws(()=>f.read(),/unavailable/);
 h.run("UPDATE sqlite_sequence SET seq=CAST(? AS INTEGER) WHERE name='events'",last.id);assert.equal(f.read().reviewed,last.id);
 h.run('DELETE FROM events WHERE id=?',a.id);assert.throws(()=>f.read(),/unavailable/);
 h.run('INSERT INTO events(id,at,type,agent_id,task_id,data) VALUES(?,?,?,?,?,?)',a.id,a.at,a.type,a.agent_id,a.task_id,a.data);assert.equal(f.read().reviewed,last.id);
 h.db.exec('BEGIN');try{assert.throws(()=>f.read(),/unavailable/);}finally{h.db.exec('ROLLBACK');}
});
test('required selected-family linkage, older nonmatching outside range not reviewed, and raw byte cap refusal',t=>{
 const f=fixture(t),h=f.h,task=appendFixtures(f),r=h.get("SELECT * FROM events WHERE type='plugin.run' AND json_extract(data,'$.by')='user' LIMIT 1");
 h.run('UPDATE events SET agent_id=? WHERE id=?',f.agent.id,r.id);assert.throws(()=>f.read(),/unavailable/);h.run('UPDATE events SET agent_id=NULL WHERE id=?',r.id);
 const x=h.events.append('memory.private-review-refused',{reason:'tool-request',toolCalls:0},{agentId:f.agent.id,taskId:task.id});assert.throws(()=>f.read(),/unavailable/);
 for(let i=0;i<WINDOW;i++)h.events.append('harness.stop',{stopped:true});
 assert.equal(f.read().olderOmitted,true);assert.ok(f.read().from>x.id);
 const raw=JSON.stringify({provider:'scripted',message:'é'.repeat(8100)}),n=Math.ceil(MAX_BYTES/Buffer.byteLength(raw))+1;assert.ok(n<WINDOW);
 h.run(`WITH RECURSIVE n(i) AS(SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<?) INSERT INTO events(at,type,data) SELECT 1,'provider.error',? FROM n`,n,raw);
 assert.throws(()=>f.read(),/unavailable/);
});
test('actual scoped current open world, aliases and mid-read drift; production IPC handler/preload denies mismatched world/frame and malformed args',async t=>{
 const f=fixture(t),h=f.h;appendFixtures(f);const v=f.read();
 for(const args of [[],[f.a.id,{}],[f.a.id,'all'],[f.a.id,null],[f.a.id,true],[f.a.id,TIMELINE,123],[42]])assert.throws(()=>f.api.harnessSecurityConditions(...args),/selection changed/);
 f.move(f.b);assert.throws(()=>f.read(),/selection changed/);assert.throws(()=>f.read(TIMELINE),/selection changed/);assert.equal(f.hub.worlds.has(f.b.id),false);assert.throws(()=>f.api.harnessSecurityConditions(f.a.id),/selection changed/);
 f.open();assert.equal(f.read().groups.reduce((n,g)=>n+g.count,0),0);f.move({...f.a,root:f.b.root});assert.throws(()=>f.read(),/selection changed/);f.move(f.a);
 const get=h.get,alias=path.join(h.folder,'condition-alias');let reads=0;h.get=function(...args){reads++;return get.call(this,...args);};
 try{fs.linkSync(path.join(h.folder,'harness.db'),alias);}catch(e){if(!['EPERM','EACCES','ENOTSUP'].includes(e.code))throw e;}
 try{if(fs.existsSync(alias))assert.throws(()=>f.read(),/retained read scope/);f.hub.worlds.set('alias-world',f.hub.worlds.get(f.a.id));try{assert.throws(()=>f.read(),/retained read scope/);}finally{f.hub.worlds.delete('alias-world');}assert.equal(reads,0);}finally{h.get=get;if(fs.existsSync(alias))fs.unlinkSync(alias);}
 h.get=function(...args){const r=get.call(this,...args);f.move(f.b);return r;};try{assert.throws(()=>f.read(),/selection changed/);}finally{h.get=get;f.move(f.a);}assert.equal(h.db.isTransaction,false);assert.deepEqual(f.read(),v);
 const main=fs.readFileSync(new URL('../src/desktop/main.js',import.meta.url),'utf8'),start=main.indexOf("  ipcMain.handle('liminal2d:call', async (event, name, args, scope) => {"),end=main.indexOf('\n  });',start);assert.ok(start>=0&&end>start);
 const win={webContents:{mainFrame:{}}},event={sender:win.webContents,senderFrame:win.webContents.mainFrame},worlds={activeId:f.a.id};let handler,bridge;
 vm.runInNewContext(main.slice(start,end+6),{api:f.api,win,worlds,ipcMain:{handle:(_ch,fn)=>handler=fn}});
 vm.runInNewContext(fs.readFileSync(new URL('../src/desktop/preload.js',import.meta.url),'utf8'),{require:()=>({contextBridge:{exposeInMainWorld:(_name,v)=>bridge=v},ipcRenderer:{invoke:(_ch,...args)=>handler(event,...args)}})});
 assert.deepEqual(await bridge.scopedCall(f.a.id,'harnessSecurityConditions',f.a.id),v);assert.deepEqual(await bridge.scopedCall(f.a.id,'harnessSecurityConditions',f.a.id,TIMELINE),f.read(TIMELINE));await assert.rejects(bridge.call('harnessSecurityConditions',f.a.id),/active world changed/);
 assert.equal((await handler({sender:win.webContents,senderFrame:{}},'harnessSecurityConditions',[f.a.id],f.a.id)).error,'Invalid sender.');
});
test('actual Security Bureau mounted review independent of checkpoint, explicit read, malformed response, Finder/map/held Stop and Resume/world clear stale results',async t=>{
 keepGlobals(t,'window','document');const f=fixture(t),{window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};appendFixtures(f);
 const dialog=document.getElementById('finder-dialog');dialog.showModal=()=>{dialog.open=true;};dialog.close=()=>{dialog.open=false;};
 let update,hold=false,release,forge=null,pauseHold=false,pauseRelease;const calls=[];
 const call=async(name,...args)=>{
  calls.push(name);if(name==='summary')return {worldId:f.active().id,worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused:f.active().paused};
  if(name==='displayGet')return {prefs:{},gpu:{drawing:true}};
  if(name==='pause'){if(pauseHold)return new Promise(resolve=>pauseRelease=()=>{f.active().paused=args[0];resolve(true);});f.active().paused=args[0];return true;}
  const r=f.api[name](...args);if(name==='harnessSecurityConditions'&&forge)return {...r,...forge};if(name==='harnessSecurityConditions'&&hold)return new Promise(resolve=>release=()=>resolve(r));return r;
 };
 window.mall={call,scopedCall:(w,...args)=>{assert.equal(w,f.active().id);return call(...args);},onUpdate(fn){update=fn;},onHarness(){}};
 await import('../src/ui/app.mjs?security-conditions-actual');const panel=document.getElementById('panel'),section=()=>panel.querySelector('[aria-label="Recorded security conditions"]'),btn=(label,root=panel)=>[...root.querySelectorAll('button')].find(b=>b.textContent===label),reads=()=>calls.filter(x=>x==='harnessSecurityConditions').length,status=s=>s.querySelector('[role="status"]');
 const chronology=s=>s.querySelector('[aria-label="Recorded investigation timeline"]');
 const timelineButton='Review recorded investigation timeline';
 const output=()=>panel.querySelector('[aria-label="New private checkpoint to retain"]');
 function finder(){document.getElementById('finder-open').click();const q=document.getElementById('finder-query');q.value='>Audit checkpoint';q.dispatchEvent(new window.Event('input'));q.dispatchEvent(Object.assign(new window.Event('keydown',{bubbles:true,cancelable:true}),{key:'Enter'}));}
 async function launch(){document.getElementById('desktop-open').click();(await wait(()=>panel.querySelector('[data-launch-app="auditCheckpoint"]'),'launcher')).click();return wait(section,'security review');}
 await wait(()=>document.querySelector('#district-strip [data-district="midnight"]'),'map');document.querySelector('#district-strip [data-district="midnight"]').click();btn('Audit checkpoint').click();let s=await wait(section,'physical review');assert.equal(reads(),0);
 btn('Create current audit checkpoint').click();await wait(()=>output()?.value,'independent token');const token=output().value;
 btn('Review recorded security conditions',s).click();await wait(()=>status(s).textContent.includes('4 selected condition events'),'actual conditions');assert.match(s.textContent,/Plugin run error or timeout: 2/);assert.match(s.textContent,/Plugin execution refused: 1/);assert.match(s.textContent,/Approval recorded as denied: 0/);assert.match(s.textContent,/Employee tool policy refusal \(restricted or stale\): 0/);assert.doesNotMatch(s.textContent,/denied by the owner/);assert.equal(output().value,token);assert.doesNotMatch(s.textContent,/PRIVATE_/);await update();assert.equal(section(),s);assert.equal(reads(),1);
 assert.equal(chronology(s),null);
 const timeline=f.read(TIMELINE);
 btn(timelineButton,s).click();await wait(()=>chronology(s),'actual timeline');assert.equal(chronology(s).querySelectorAll('li').length,4);
 timeline.timeline.entries.forEach((e,i)=>{const row=chronology(s).querySelectorAll('li')[i].textContent;assert.ok(row.startsWith('#'+e.eventId+' · '+new Date(e.recordedAt).toISOString()+' · '));});
 assert.doesNotMatch(chronology(s).textContent,/PRIVATE_/);assert.equal(output().value,token);
 btn('Clear security review',s).click();assert.equal(chronology(s),null);assert.equal(output().value,token);assert.match(status(s).textContent,/No security conditions read/);
 btn('Review recorded security conditions',s).click();await wait(()=>status(s).textContent.includes('4 selected'),'reread');btn('Clear checkpoint fields').click();assert.match(s.textContent,/Plugin run error or timeout: 2/);assert.equal(output().value,'');
 for(const patch of [{worldId:f.b.id},{through:99999},{groups:[]},{groups:f.read().groups.map((g,i)=>i===0?{...g,code:'PRIVATE_INJECTION'}:g)},{groups:f.read().groups.map((g,i)=>i===0?{...g,count:1,eventIds:[99999]}:g)}]){
  forge=patch;btn('Review recorded security conditions',s).click();await wait(()=>status(s).textContent.startsWith('Unavailable:'),'invalid response');assert.doesNotMatch(s.textContent,/Plugin run error or timeout: 2|PRIVATE_INJECTION/);
 }forge=null;
 for(const patch of [{timeline:undefined},{timeline:{...timeline.timeline,format:'unknown'}},{timeline:{...timeline.timeline,entries:timeline.timeline.entries.slice(1)}},{timeline:{...timeline.timeline,entries:[...timeline.timeline.entries].reverse()}},
 {timeline:{...timeline.timeline,entries:timeline.timeline.entries.map((e,i)=>i?e:{...e,recordedAt:-1})}},{timeline:{...timeline.timeline,entries:timeline.timeline.entries.map((e,i)=>i?e:{...e,recordedAt:'0'})}},{timeline:{...timeline.timeline,entries:timeline.timeline.entries.map((e,i)=>i?e:{...e,recordedAt:8640000000000001})}},
 {timeline:{...timeline.timeline,entries:timeline.timeline.entries.map((e,i)=>i?e:{...e,category:'PRIVATE_INJECTION'})}},{timeline:{...timeline.timeline,entries:timeline.timeline.entries.map((e,i)=>i?e:{...e,agentId:'PRIVATE_INJECTION'})}}]){
  forge=patch;btn(timelineButton,s).click();await wait(()=>status(s).textContent.startsWith('Unavailable:'),'invalid timeline');assert.equal(chronology(s),null);assert.doesNotMatch(s.textContent,/Plugin run error or timeout: 2|PRIVATE_INJECTION/);
 }forge=null;
 const holdRead=async s=>{hold=true;release=null;btn(timelineButton,s).click();await wait(()=>release,'held read');};
 await holdRead(s);const old=s,oldButton=btn(timelineButton,old);finder();s=await wait(()=>section()&&section()!==old&&section(),'fresh same route');release();hold=false;assert.equal(old.isConnected,false);assert.doesNotMatch(old.textContent,/selected condition events/);assert.equal(chronology(old),null);const n=reads();oldButton.dispatchEvent(new window.Event('click',{bubbles:true}));assert.equal(reads(),n);
 await holdRead(s);const mapOld=s,mapButton=btn(timelineButton,mapOld),mapReads=reads();document.querySelector('#mall-map [data-district="nexus"]').dispatchEvent(new window.Event('click',{bubbles:true}));await wait(()=>!section(),'direct map route');release();hold=false;assert.doesNotMatch(mapOld.textContent,/selected condition events/);mapButton.dispatchEvent(new window.Event('click',{bubbles:true}));assert.equal(reads(),mapReads);
 s=await launch();btn(timelineButton,s).click();await wait(()=>chronology(s),'fresh after map');document.getElementById('finder-open').click();assert.equal(chronology(s),null);assert.match(status(s).textContent,/No security conditions read/);const modalReads=reads();btn(timelineButton,s).dispatchEvent(new window.Event('click',{bubbles:true}));assert.equal(reads(),modalReads);dialog.close();dialog.dispatchEvent(new window.Event('close'));
 for(let i=0;i<2;i++){
  s=await launch();btn(timelineButton,s).click();await wait(()=>chronology(s),'completed timeline before pause');await holdRead(s);pauseHold=true;pauseRelease=null;const stale=s,staleButton=btn(timelineButton,stale);document.getElementById('stop').click();await wait(()=>pauseRelease,'held native acknowledgement');release();hold=false;assert.equal(staleButton.disabled,true);assert.doesNotMatch(stale.textContent,/selected condition events/);assert.equal(chronology(stale),null);const count=reads();staleButton.dispatchEvent(new window.Event('click',{bubbles:true}));assert.equal(reads(),count);pauseRelease();pauseHold=false;await wait(()=>document.getElementById('notice').textContent.includes(i?'Dispatch stopped':'Dispatch resumed'),'acknowledged');staleButton.dispatchEvent(new window.Event('click',{bubbles:true}));assert.equal(reads(),count);
 }
 s=await launch();await holdRead(s);f.move(f.b);await update();release();hold=false;await new Promise(r=>setTimeout(r,20));assert.equal(section(),null);assert.doesNotMatch(s.textContent,/selected condition events/);assert.equal(chronology(s),null);
 f.open();s=await launch();btn(timelineButton,s).click();await wait(()=>chronology(s),'empty mounted timeline');assert.match(chronology(s).textContent,/No selected condition samples.*not an all-clear/);assert.equal(chronology(s).querySelectorAll('li').length,0);
});

test('timeline cap is 45 newest ID samples, exact recorded UTC bounds and noncausal order',t=>{
 const f=fixture(t),h=f.h,task=f.task(),scope={agentId:f.agent.id,taskId:task.id};
 const append=(type,data,meta=scope)=>h.events.append(type,data,meta);
 for(let i=0;i<6;i++){
  append('approval.decided',{approvalId:randomUUID(),decision:'denied'});
  append('approval.decided',{approvalId:randomUUID(),decision:'void'});
  for(const outcome of ['denied','refused'])append('step.tool',{seq:1,callId:randomUUID(),tool:'PRIVATE_TOOL',risk:'read',outcome});
  append('agent.tool-refused',{reason:'restricted-or-stale',toolCalls:1});
  append('memory.private-review-refused',{reason:'protocol',toolCalls:0});
  for(const outcome of ['refused','timeout'])append('plugin.run',{plugin:'PRIVATE_PLUGIN',tool:'PRIVATE_TOOL',by:'user',outcome,ms:4},{});
  append('worker.revoked',{worker:randomUUID(),name:'PRIVATE_WORKER'},{});
 }
 const a=f.read(TIMELINE);assert.equal(a.timeline.entries.length,45);
 assert.ok(a.groups.every(g=>g.count===6&&g.eventIds.length===5));
 const [first,second]=a.timeline.entries;h.run('UPDATE events SET at=? WHERE id=?',0,first.eventId);h.run('UPDATE events SET at=? WHERE id=?',8640000000000000,second.eventId);
 const b=f.read(TIMELINE);assert.equal(b.timeline.entries[0].recordedAt,0);assert.equal(b.timeline.entries[1].recordedAt,8640000000000000);assert.ok(validateSecurityConditions(b,f.a.id,TIMELINE));assert.deepEqual(b.timeline.entries.map(e=>e.eventId),a.timeline.entries.map(e=>e.eventId));
 const bad=structuredClone(b);bad.timeline.entries[0].eventId=bad.timeline.entries[1].eventId;assert.equal(validateSecurityConditions(bad,f.a.id,TIMELINE),false);
 assert.equal(validateSecurityConditions(b,f.a.id),false);assert.equal(validateSecurityConditions(f.read(),f.a.id,TIMELINE),false);
});
