import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {tempDir} from './tempdir.js';
import {HarnessHub} from '../src/harness/desktop.js';
import {dailyAgenda} from '../src/harness/daily-agenda.js';
import {dayWindow,validAgenda,MINUTE} from '../src/core/daily-agenda-model.mjs';
const day='2027-01-15',KEY='living-hypernet.calendar.v1';
const wait=async(fn,label)=>{for(let i=0;i<800;i++){const r=fn();if(r)return r;await new Promise(r=>setTimeout(r,5));}assert.fail(label);};
function zone(t,z){const previous=process.env.TZ;process.env.TZ=z;t.after(()=>{if(previous===undefined)delete process.env.TZ;else process.env.TZ=previous;});}
function fixture(t){
 const a={id:'one-world',root:tempDir('daily-agenda-a-'),paused:true},b={id:'other-world',root:tempDir('daily-agenda-b-'),paused:true};let active=a;
 const hub=new HarnessHub();t.after(()=>hub.closeAll());const api=hub.actions(()=>active),open=()=>hub.open(active.id,active.root,{paused:true}).harness,h=open();
 const calendar=()=>api.harnessCalendar(),read=(d=day)=>api.harnessDailyAgenda(a.id,d);
 function save(title,start,end,employeeId){const input={op:'create',expectedRevision:calendar().revision,title,start,end};if(employeeId===undefined)return api.harnessCalendarChange(input);const r=api.harnessCalendarEmployeeRoster();return api.harnessCalendarEmployeeChange(r.worldId,r.scope,{...input,employeeId});}
 return {a,b,hub,api,h,open,calendar,read,save,active:()=>active,move:v=>{active=v;}};
}
function populate(f){const w=dayWindow(day),s=w.start,e=w.end,m=MINUTE;
 f.save('PRIVATE_PREVIOUS',s-120*m,s);f.save('Overnight arrival',s-60*m,s+30*m);f.save('Morning meeting',s+30*m,s+60*m);const employee=f.api.harnessAgentCreate({name:'PRIVATE_EMPLOYEE',profession:'Engineer',provider:{kind:'scripted'}});f.save('Project appointment',s+45*m,s+90*m,employee.id);f.save('Triple overlap',s+50*m,s+55*m);f.save('Late appointment',e-10*m,e+10*m);f.save('PRIVATE_TOMORROW',e,e+20*m);return w;
}
test('actual DST civil day uses contiguous instant minutes, 23/25h and non-hour change, midnight gap and skipped dates refused',t=>{
 zone(t,'America/New_York');const spring=dayWindow('2027-03-14'),fall=dayWindow('2027-11-07');assert.equal(spring.start,Date.UTC(2027,2,14,5));assert.equal(spring.end,Date.UTC(2027,2,15,4));assert.equal((spring.end-spring.start)/MINUTE,1380);assert.equal(fall.start,Date.UTC(2027,10,7,4));assert.equal(fall.end,Date.UTC(2027,10,8,5));assert.equal((fall.end-fall.start)/MINUTE,1500);
 const f=fixture(t);f.save('Spring gap spans',spring.start,spring.end);const a=f.read(spring.day);assert.equal(a.scheduledMinutes,1380);assert.deepEqual(a.unbooked,[]);assert.equal(a.overlapMinutes,0);
 f.save('Fall repeated hour span',Date.UTC(2027,10,7,5),Date.UTC(2027,10,7,7));const b=f.read(fall.day);assert.equal(b.scheduledMinutes,120);assert.equal(b.unbooked.reduce((n,g)=>n+(g.end-g.start)/MINUTE,0),1380);
 for(const bad of [null,'2027-02-29','2027-02-30','2027-13-01','1999-12-31','2101-01-01','2027-01-01\n','2027-1-1','2027-01-01T00:00','2027-01-00'])assert.throws(()=>dayWindow(bad),/valid local calendar day/);
 assert.equal(dayWindow('2028-02-29').day,'2028-02-29');
 process.env.TZ='Australia/Lord_Howe';const half=dayWindow('2027-10-03');assert.equal((half.end-half.start)/MINUTE,1410);
 process.env.TZ='America/Sao_Paulo';const midnightGap=dayWindow('2018-11-04');assert.equal(midnightGap.start,Date.UTC(2018,10,4,3));assert.equal((midnightGap.end-midnightGap.start)/MINUTE,1380);
 process.env.TZ='Pacific/Apia';assert.throws(()=>dayWindow('2011-12-30'),/valid local calendar day/);
});
test('actual stored appointments clipped to selected day, adjacent and triple overlap union, no other-day titles or identities, strict saved data and persistence',t=>{
 zone(t,'America/New_York');const f=fixture(t),empty=f.read();assert.equal(empty.revision,null);assert.equal(empty.scheduledMinutes,0);assert.deepEqual(empty.unbooked,[{start:empty.window.start,end:empty.window.end}]);
 const w=populate(f),before=f.h.get('SELECT total_changes() n').n,settings=f.h.get('SELECT value FROM settings WHERE key=?',KEY).value,r=f.read();assert.equal(r.revision,f.calendar().revision);assert.equal(r.appointments.length,5);assert.equal(r.scheduledMinutes,100);assert.equal(r.overlapMinutes,15);assert.deepEqual(r.unbooked,[{start:w.start+90*MINUTE,end:w.end-10*MINUTE}]);assert.equal(r.appointments[0].clippedStart,w.start);assert.equal(r.appointments.at(-1).clippedEnd,w.end);assert.equal(r.appointments.filter(e=>e.employeeLinked).length,1);assert.doesNotMatch(JSON.stringify(r),/PRIVATE_|employeeId/);assert.ok(validAgenda(r,f.a.id,day));assert.equal(f.h.get('SELECT total_changes() n').n,before);assert.equal(f.h.get('SELECT value FROM settings WHERE key=?',KEY).value,settings);
 for(const change of [{scheduledMinutes:101},{overlapMinutes:0},{worldId:f.b.id},{window:{...r.window,zone:'UTC'}},{unbooked:[{start:w.start,end:w.end}]},{appointments:[...r.appointments,r.appointments[0]]},{appointments:r.appointments.map(e=>({...e,extra:'PRIVATE'}))}])assert.equal(validAgenda({...r,...change},f.a.id,day),false);
 // A duplicate v1 JSON key used to be semantically decoded by the ordinary
 // editor; the new strict daily projection refuses ambiguous saved bytes.
 const old=JSON.parse(settings),legacy={version:1,revision:old.revision,events:old.events.map(({id,title,start,end})=>({id,title,start,end}))};const duplicate=JSON.stringify(legacy).replace('"title":"Overnight arrival"','"title":"FORGED","title":"Overnight arrival"');
 for(const bad of [duplicate,Buffer.from(settings),settings.slice(0,-1),'x'.repeat(100001),JSON.stringify({...old,events:old.events.map(e=>e.title==='Overnight arrival'?{...e,title:'hidden\u202e title'}:e)})]){
  f.h.run('UPDATE settings SET value=? WHERE key=?',bad,KEY);assert.throws(()=>f.read(),/invalid/);
 }
 f.h.run('UPDATE settings SET value=? WHERE key=?',settings,KEY);assert.deepEqual(f.read(),r);
 f.hub.close(f.a.id);assert.throws(()=>f.read(),/selection changed/);assert.equal(f.hub.worlds.has(f.a.id),false);f.open();assert.deepEqual(f.read(),r);
});
test('native exact world/physical scope and malformed arguments denied; remote or aliased store never read',async t=>{
 zone(t,'UTC');const f=fixture(t);populate(f);const r=f.read();
 for(const bad of [null,{},[],new Proxy({},{get(){throw Error('trap');}}),'2027-12-01\n'])assert.throws(()=>f.read(bad),/selection changed|valid local calendar day/);assert.throws(()=>f.api.harnessDailyAgenda(f.a.id,day,true),/selection changed/);
 f.move(f.b);assert.throws(()=>f.read(),/selection changed/);assert.throws(()=>f.api.harnessDailyAgenda(f.b.id,day),/selection changed/);assert.equal(f.hub.worlds.has(f.b.id),false);f.move({...f.a,root:f.b.root});assert.throws(()=>f.read(),/selection changed/);f.move(f.a);
 const alias=path.join(f.h.folder,'daily-alias');try{fs.linkSync(path.join(f.h.folder,'harness.db'),alias);}catch(e){if(!['EPERM','EACCES','ENOTSUP'].includes(e.code))throw e;}
 const original=f.h.get;let reads=0;f.h.get=function(...args){reads++;return original.call(this,...args);};
 try{if(fs.existsSync(alias))assert.throws(()=>f.read(),/retained read scope/);f.hub.worlds.set('alias-world',f.hub.worlds.get(f.a.id));try{assert.throws(()=>f.read(),/retained read scope/);}finally{f.hub.worlds.delete('alias-world');}assert.equal(reads,0);}finally{if(fs.existsSync(alias))fs.unlinkSync(alias);f.h.get=original;}
 assert.deepEqual(f.read(),r);
 // Selection can drift after the legitimate read; its result must never escape.
 f.h.get=function(...args){const v=original.call(this,...args);if(String(args[0]).includes('FROM settings'))f.move(f.b);return v;};
 try{assert.throws(()=>f.read(),/selection changed/);}finally{f.h.get=original;f.move(f.a);}assert.deepEqual(f.read(),r);
 const main=fs.readFileSync(new URL('../src/desktop/main.js',import.meta.url),'utf8'),start=main.indexOf("  ipcMain.handle('liminal2d:call', async (event, name, args, scope) => {"),end=main.indexOf('\n  });',start);assert.ok(start>=0&&end>start);
 const win={webContents:{mainFrame:{}}},event={sender:win.webContents,senderFrame:win.webContents.mainFrame},worlds={activeId:f.a.id};let handler,bridge;
 vm.runInNewContext(main.slice(start,end+6),{api:f.api,win,worlds,ipcMain:{handle:(_ch,fn)=>handler=fn}});
 vm.runInNewContext(fs.readFileSync(new URL('../src/desktop/preload.js',import.meta.url),'utf8'),{require:()=>({contextBridge:{exposeInMainWorld:(_name,v)=>bridge=v},ipcRenderer:{invoke:(_ch,...args)=>handler(event,...args)}})});
 assert.deepEqual(await bridge.scopedCall(f.a.id,'harnessDailyAgenda',f.a.id,day),r);await assert.rejects(bridge.call('harnessDailyAgenda',f.a.id,day),/active world changed/);await assert.rejects(bridge.scopedCall(f.b.id,'harnessDailyAgenda',f.a.id,day),/active world changed/);
 assert.equal((await handler({sender:win.webContents,senderFrame:{}},'harnessDailyAgenda',[f.a.id,day],f.a.id)).error,'Invalid sender.');
});
test('actual mounted desktop Calendar explicit day read, safe display, draft preservation, revision and stale route/date/Stop/world responses refused',async t=>{
 zone(t,'UTC');keepGlobals(t,'window','document');const f=fixture(t);populate(f);const before=f.h.get('SELECT total_changes() n').n;
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};const dialog=document.getElementById('finder-dialog');dialog.showModal=()=>{dialog.open=true;};dialog.close=()=>{dialog.open=false;};
 let update,hold=false,release,forge=null;const calls=[];
 async function call(name,...args){calls.push(name);if(name==='summary')return {worldId:f.active().id,worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused:f.active().paused};if(name==='pause'){f.active().paused=args[0];return true;}
  const r=f.api[name](...args);if(name==='harnessDailyAgenda'&&forge)return {...r,...forge};if(name==='harnessDailyAgenda'&&hold)return new Promise(resolve=>release=()=>resolve(r));return r;}
 window.mall={call,scopedCall:(_w,...args)=>call(...args),onUpdate(fn){update=fn;},onHarness(){}};
 await import('../src/ui/app.mjs?daily-agenda');const panel=document.getElementById('panel'),section=()=>panel.querySelector('[aria-label="Saved daily agenda"]'),btn=()=>[...section().querySelectorAll('button')].find(b=>b.textContent==='Read daily agenda'),date=()=>section().querySelector('[aria-label="Agenda local date"]'),choose=day=>{date().value=day;date().dispatchEvent(new window.Event('input'));};
 await wait(()=>document.getElementById('desktop-open'),'desktop');document.getElementById('desktop-open').click();await wait(()=>panel.querySelector('[data-launch-app="calendar"]'),'launcher');panel.querySelector('[data-launch-app="calendar"]').click();await wait(section,'calendar');assert.equal(calls.filter(x=>x==='harnessDailyAgenda').length,0);
 choose(day);btn().click();await wait(()=>section().textContent.includes('Saved day · '+day),'actual day');assert.match(section().textContent,/100 min covered · 15 min with overlapping/);assert.match(section().textContent,/Overnight arrival/);assert.match(section().textContent,/continues after this day/);assert.doesNotMatch(section().textContent,/PRIVATE_/);assert.equal(f.h.get('SELECT total_changes() n').n,before);
 const input=panel.querySelector('[aria-label="Appointment title"]');input.value='Unsaved local draft';
 const current=f.read();for(const fake of [{worldId:f.b.id},{revision:null},{scheduledMinutes:0},{appointments:current.appointments.map(e=>({...e,title:'FORGED_LITERAL'}))}]){forge=fake;btn().click();await wait(()=>section().textContent.includes('unavailable or saved calendar changed'),'invalid');assert.doesNotMatch(section().textContent,/Saved day ·|FORGED_LITERAL/);}forge=null;
 const holdRead=async()=>{hold=true;release=null;btn().click();await wait(()=>release,'held request');};
 await holdRead();choose('2027-01-16');release();hold=false;assert.doesNotMatch(section().textContent,/Saved day ·/);choose(day);
 await holdRead();const oldSection=section();document.getElementById('finder-open').click();const q=document.getElementById('finder-query');q.value='>Calendar';q.dispatchEvent(new window.Event('input'));q.dispatchEvent(Object.assign(new window.Event('keydown',{bubbles:true,cancelable:true}),{key:'Enter'}));release();hold=false;await new Promise(r=>setTimeout(r,20));assert.equal(section(),oldSection);assert.equal(input.value,'Unsaved local draft');assert.doesNotMatch(section().textContent,/Saved day ·/);
 btn().click();await wait(()=>section().textContent.includes('Saved day ·'),'fresh request');
 // Another owner edit changes the retained revision, so no stale editor view
 // may present a purported current report until the existing explicit reload.
 const w=dayWindow(day);f.save('Additional saved appointment',w.start+120*MINUTE,w.start+150*MINUTE);btn().click();await wait(()=>section().textContent.includes('unavailable or saved calendar changed'),'changed revision');assert.doesNotMatch(section().textContent,/Additional saved appointment|Saved day ·/);
 const reload=()=>[...panel.querySelectorAll('button')].find(b=>b.textContent==='Reload calendar (discard draft)');await holdRead();reload().click();await wait(()=>panel.textContent.includes('Calendar reloaded.'),'calendar reloaded');release();hold=false;assert.doesNotMatch(section().textContent,/Saved day ·/);btn().click();await wait(()=>section().textContent.includes('Additional saved appointment'),'fresh revision');assert.match(section().textContent,/130 min covered/);
 await holdRead();document.getElementById('stop').click();release();hold=false;await wait(()=>f.a.paused===false&&document.getElementById('notice').textContent.includes('Dispatch resumed'),'resumed');assert.doesNotMatch(section().textContent,/Saved day ·/);
 await holdRead();document.getElementById('stop').click();release();hold=false;await wait(()=>f.a.paused===true&&document.getElementById('notice').textContent.includes('Dispatch stopped'),'stopped');assert.doesNotMatch(section().textContent,/Saved day ·/);
 await holdRead();f.move(f.b);await update();release();hold=false;await new Promise(r=>setTimeout(r,20));assert.equal(section(),null);assert.doesNotMatch(panel.textContent,/Saved day ·|Overnight arrival/);
});
