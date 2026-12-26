import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {HarnessHub} from '../src/harness/desktop.js';
const DAY='2026-12-26',START=Date.parse(DAY+'T00:00:00Z'),END=START+86400000;
function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-time-bureau-'));for(const id of ['one','two'])fs.mkdirSync(path.join(root,id));
 let w='one';const hub=new HarnessHub({chat:async()=>assert.fail('No inference')});
 t.after(()=>{hub.closeAll();fs.rmSync(root,{recursive:true,force:true});});
 const api=hub.actions(()=>({id:w,root:path.join(root,w),paused:true}));
 function make(name){const project=api.harnessProjectCreate({name}),agent=api.harnessAgentCreate({name:name+' employee',provider:{kind:'scripted'}}),h=hub.worlds.get(w).harness;
  const task=api.harnessTaskCreate({projectId:project.id,agentId:agent.id,title:'PRIVATE_TITLE_'+name,goal:'PRIVATE_GOAL_'+name});
  return {project,task,h,at(at,state,reason){h.events.now=()=>at;h.setStatus(task.id,state,reason);return h.get("SELECT max(id) AS id FROM events WHERE task_id=? AND type='task.state'",task.id).id;}};
 }
 return {hub,api,make,world:()=>w,move:id=>{w=id;hub.clearAdvisory();},scope:()=>api.harnessArchivistMemoryScopes()};
}
test('explicit UTC day on actual SQLite event history: exact bounds, frozen pages, omission, no cross-project leakage, reopen',t=>{
 const f=fixture(t);assert.throws(()=>f.api.harnessCoreReplayDayBegin('one','wrong',{projectId:'no',day:DAY}));assert.equal(f.hub.worlds.size,0);
 const a=f.make('Chosen'),b=f.make('Other');
 a.at(START-1,'done','PRIVATE_PREVIOUS');a.at(END,'failed','PRIVATE_TOMORROW');
 const expected=[a.at(START,'running','PRIVATE_START')];
 for(let i=0;i<27;i++){expected.push(a.at(START+i+1,'waiting','PRIVATE_REASON_'+i));b.at(START+i+1,'done','PRIVATE_FOREIGN');}
 expected.push(a.at(END-1,'done','PRIVATE_LAST'));
 const bad=a.h.events.db.prepare("INSERT INTO events(at,type,task_id,data) VALUES(?, 'task.state', ?, ?)");bad.run(START,a.task.id,'{"status":"waiting","status":"waiting"}');
 const s=f.scope(),before=a.h.get('SELECT total_changes() n').n,request={projectId:a.project.id,day:DAY};
 const first=f.api.harnessCoreReplayDayBegin(s.worldId,s.scope,request);
 assert.equal(first.day,DAY);assert.deepEqual(first.events.map(e=>e.id),expected.slice(0,25));assert.equal(first.events[0].at,'2026-12-26T00:00:00.000Z');
 assert.equal(first.skipped,0);assert.notEqual(first.cursor,null);assert.doesNotMatch(JSON.stringify(first),/PRIVATE_|reason|data|provider/);
 assert.equal(a.h.get('SELECT total_changes() n').n,before);
 const newer=a.at(START+99,'queued','PRIVATE_LATER');const current=a.h.get('SELECT total_changes() n').n;
 const second=f.api.harnessCoreReplayNext(s.worldId,s.scope,first.cursor);assert.equal(second.day,DAY);assert.deepEqual(second.events.map(e=>e.id),expected.slice(25));assert.equal(second.events.at(-1).at,'2026-12-26T23:59:59.999Z');assert.equal(second.skipped,1);assert.equal(second.cursor,null);
 assert.equal(a.h.get('SELECT total_changes() n').n,current);assert.throws(()=>f.api.harnessCoreReplayNext(s.worldId,s.scope,first.cursor));
 const tomorrow=f.api.harnessCoreReplayDayBegin(s.worldId,s.scope,{projectId:a.project.id,day:'2026-12-27'});assert.deepEqual(tomorrow.events.map(e=>e.state),['failed']);
 const empty=f.api.harnessCoreReplayDayBegin(s.worldId,s.scope,{projectId:a.project.id,day:'2026-01-01'});assert.equal(empty.through,0);assert.deepEqual(empty.events,[]);
 const all=f.api.harnessCoreReplayBegin(s.worldId,s.scope,a.project.id);assert.equal(Object.hasOwn(all,'day'),false);assert.equal(all.events[0].state,'done');
 f.hub.close('one');assert.throws(()=>f.api.harnessCoreReplayNext(s.worldId,s.scope,all.cursor));
 f.hub.open('one',path.dirname(a.h.folder),{paused:true});const reopened=f.scope();assert.notEqual(reopened.scope,s.scope);
 let r=f.api.harnessCoreReplayDayBegin(reopened.worldId,reopened.scope,request),ids=r.events.map(e=>e.id);while(r.cursor){r=f.api.harnessCoreReplayNext(reopened.worldId,reopened.scope,r.cursor);ids.push(...r.events.map(e=>e.id));}
 assert.deepEqual(ids,[...expected,newer]);
});
test('daily replay strict shape, malformed dates, closed/changed worlds and project membership refusal',t=>{
 const f=fixture(t),a=f.make('Chosen');for(let i=0;i<26;i++)a.at(START+i,'waiting');const s=f.scope(),valid={projectId:a.project.id,day:DAY};
 const bad=[null,[],{...valid,path:'/etc/passwd'},Object.create(valid),{...valid,day:'2026-02-29'},{...valid,day:'2026-02-30'},
 { ...valid,day:'2026-12-26\n'},{...valid,day:'2026-12-26T00:00:00Z'},{...valid,day:'1969-12-31'},{...valid,day:Infinity},
 {...valid,day:'2026-12-26\u0000'},{...valid,projectId:'x'},new Proxy(valid,{get(){assert.fail('No getter');}}),
 Object.defineProperty({projectId:a.project.id},'day',{get(){assert.fail('No getter');}}),{...valid,[Symbol()]:true}];
 const n=a.h.get('SELECT total_changes() n').n;for(const input of bad)assert.throws(()=>f.api.harnessCoreReplayDayBegin(s.worldId,s.scope,input),/unavailable/);assert.equal(a.h.get('SELECT total_changes() n').n,n);
 let r=f.api.harnessCoreReplayDayBegin(s.worldId,s.scope,valid);f.move('two');const b=f.make('Other');assert.throws(()=>f.api.harnessCoreReplayDayBegin(s.worldId,s.scope,valid));assert.throws(()=>f.api.harnessCoreReplayDayBegin('two',f.scope().scope,valid));assert.throws(()=>f.api.harnessCoreReplayNext(s.worldId,s.scope,r.cursor));
 f.move('one');assert.throws(()=>f.api.harnessCoreReplayNext(s.worldId,s.scope,r.cursor));r=f.api.harnessCoreReplayDayBegin(s.worldId,s.scope,valid);
 const another=f.make('Another project');a.h.run('UPDATE tasks SET project_id=? WHERE id=?',another.project.id,a.task.id);
 assert.throws(()=>f.api.harnessCoreReplayNext(s.worldId,s.scope,r.cursor));
 assert.deepEqual(f.api.harnessCoreReplayDayBegin(s.worldId,s.scope,valid).events,[]);
});
test('actual Memory Archive UI uses daily read only on request and discards delayed old-date results',async t=>{
 keepGlobals(t,'window','document');const f=fixture(t),a=f.make('Chosen');a.at(START,'running','PRIVATE_REASON');a.at(START+1,'done');a.at(END,'failed');for(let i=0;i<25;i++)a.at(START+2+i,'waiting');
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 let held=false,release;const calls=[];
 const call=async(name,...args)=>{calls.push(name);if(name==='summary')return {worldId:f.world(),worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused:true};
  if(f.api[name]){const r=f.api[name](...args);if(held&&name==='harnessCoreReplayDayBegin')return new Promise(resolve=>release=()=>resolve(r));return r;}throw Error('Unavailable');};
 window.mall={call,scopedCall:(_world,...args)=>call(...args),onUpdate(){},onHarness(){}};
 await import('../src/ui/app.mjs?time-bureau-project-history');
 const panel=document.getElementById('panel'),btn=x=>[...panel.querySelectorAll('button')].find(v=>v.textContent===x),until=async fn=>{for(let i=0;i<400;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(panel.textContent);};
 document.getElementById('command-open').click();(await until(()=>btn('Open the memory archive (0)'))).click();
 (await until(()=>btn('Choose project replay'))).click();const pick=await until(()=>panel.querySelector('[aria-label="Project for CORE event replay"]'));
 const day=panel.querySelector('[aria-label="UTC date for Time Bureau"]');for(const opt of pick.options)opt.removeAttribute('selected');[...pick.options].find(o=>o.value===a.project.id).selected=true;pick.dispatchEvent(new window.Event('change'));
 const choose=v=>{day.value=v;day.dispatchEvent(new window.Event('input'));};choose(DAY);assert.equal(calls.filter(x=>x==='harnessCoreReplayDayBegin').length,0);
 btn('Start finite state replay').click();await until(()=>panel.textContent.includes('running: 1'));assert.match(panel.textContent,/UTC 2026-12-26.*done: 1.*failed: 0/);assert.doesNotMatch(panel.textContent,/PRIVATE_REASON|PRIVATE_TITLE/);
 held=true;btn('Start finite state replay').click();await until(()=>release);choose('2026-12-27');release();await new Promise(r=>setTimeout(r,20));assert.doesNotMatch(panel.textContent,/Recorded state receipts · through/);
 held=false;btn('Start finite state replay').click();await until(()=>panel.textContent.includes('failed: 1'));assert.match(panel.textContent,/UTC 2026-12-27/);
 // Establish a real next-page cursor, then prove detached old Start/Next and
 // project/date changes cannot send requests or clear the fresh picker's result.
 choose(DAY);btn('Start finite state replay').click();await until(()=>!btn('Next state receipt page').disabled);
 const oldStart=btn('Start finite state replay'),oldNext=btn('Next state receipt page'),oldDay=day,oldPick=pick;
 // Programmatic mismatch without input/change still must refuse a stale cursor.
 oldDay.value='2026-12-27';const noCursor=calls.length;oldNext.click();await new Promise(r=>setTimeout(r,20));assert.equal(calls.length,noCursor);
 oldDay.value=DAY;
 btn('Choose project replay').click();const freshPick=await until(()=>{const el=panel.querySelector('[aria-label="Project for CORE event replay"]');return el&&el!==oldPick&&el;});
 const freshDay=panel.querySelector('[aria-label="UTC date for Time Bureau"]');
 assert.equal(oldStart.isConnected,false);assert.equal(oldNext.isConnected,false);
 const initialCalls=calls.length;oldStart.click();oldNext.click();oldPick.dispatchEvent(new window.Event('change'));oldDay.dispatchEvent(new window.Event('input'));oldDay.dispatchEvent(new window.Event('change'));await new Promise(r=>setTimeout(r,20));
 assert.equal(calls.length,initialCalls);assert.doesNotMatch(panel.textContent,/Recorded state receipts · through/);
 for(const opt of freshPick.options)opt.removeAttribute('selected');[...freshPick.options].find(o=>o.value===a.project.id).selected=true;freshPick.dispatchEvent(new window.Event('change'));
 // Simulate an unfinished native HTML date field: Chromium reports an empty
 // value with badInput=true. It cannot silently choose the broader all-days path.
 Object.defineProperty(freshDay,'validity',{value:{badInput:true,valid:false},configurable:true});freshDay.value='';
 const noBadDate=calls.length;btn('Start finite state replay').click();await new Promise(r=>setTimeout(r,20));assert.equal(calls.length,noBadDate);
 freshDay.dispatchEvent(new window.Event('input'));assert.equal(btn('Start finite state replay').disabled,true);btn('Start finite state replay').click();await new Promise(r=>setTimeout(r,20));assert.equal(calls.length,noBadDate);
 Object.defineProperty(freshDay,'validity',{value:{badInput:false,valid:true},configurable:true});freshDay.value='2026-12-27';freshDay.dispatchEvent(new window.Event('input'));
 btn('Start finite state replay').click();await until(()=>panel.textContent.includes('failed: 1'));
 const beforeOld=calls.length;oldStart.click();oldNext.click();oldPick.dispatchEvent(new window.Event('change'));oldDay.dispatchEvent(new window.Event('input'));oldDay.dispatchEvent(new window.Event('change'));await new Promise(r=>setTimeout(r,20));
 assert.equal(calls.length,beforeOld);assert.match(panel.textContent,/UTC 2026-12-27.*failed: 1/);
 assert.match(panel.textContent,/No screen capture, OCR, microphone, keystrokes/);
});

test('actual registered IPC and preload accept exactly one scoped day request and refuse invalid sender/scope/arity',async t=>{
 const f=fixture(t),a=f.make('Chosen');a.at(START,'running','PRIVATE_REASON');const s=f.scope();
 const main=fs.readFileSync(new URL('../src/desktop/main.js',import.meta.url),'utf8');
 const head="  ipcMain.handle('liminal2d:call', async (event, name, args, scope) => {";
 const begin=main.indexOf(head),end=main.indexOf('\n  });',begin);assert.ok(begin>=0&&end>begin);
 const win={webContents:{mainFrame:{}}},event={sender:win.webContents,senderFrame:win.webContents.mainFrame},worlds={activeId:f.world()};
 let handler,bridge;
 vm.runInNewContext(main.slice(begin,end+6),{api:f.api,win,worlds,ipcMain:{handle:(channel,fn)=>{assert.equal(channel,'liminal2d:call');handler=fn;}}});
 vm.runInNewContext(fs.readFileSync(new URL('../src/desktop/preload.js',import.meta.url),'utf8'),{require:name=>{assert.equal(name,'electron');return {contextBridge:{exposeInMainWorld:(name,value)=>{assert.equal(name,'mall');bridge=value;}},ipcRenderer:{invoke:(channel,...args)=>{assert.equal(channel,'liminal2d:call');return handler(event,...args);}}};}});
 const request={projectId:a.project.id,day:DAY},args=[s.worldId,s.scope,request];
 const result=await bridge.scopedCall(s.worldId,'harnessCoreReplayDayBegin',...args);assert.equal(result.day,DAY);assert.equal(result.events.length,1);assert.doesNotMatch(JSON.stringify(result),/PRIVATE_/);
 await assert.rejects(bridge.scopedCall('wrong','harnessCoreReplayDayBegin',...args),/active world changed/);
 await assert.rejects(bridge.call('harnessCoreReplayDayBegin',...args),/active world changed/);
 await assert.rejects(bridge.scopedCall(s.worldId,'harnessCoreReplayDayBegin',...args,1),/Unknown operation/);
 await assert.rejects(bridge.scopedCall(s.worldId,'harnessCoreReplayDayBegin',s.worldId,s.scope,{...request,write:true}),/unavailable/);
 assert.equal((await handler({sender:win.webContents,senderFrame:{}},'harnessCoreReplayDayBegin',args,s.worldId)).error,'Invalid sender.');
});
