import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import os from 'node:os';
import {createHash} from 'node:crypto';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {tempDir} from './tempdir.js';
import {HarnessHub} from '../src/harness/desktop.js';
import {databaseAllocation,allocationCounters,MAX_PAGES} from '../src/harness/database-allocation.js';
import {profileStorageAction} from '../src/core/profile-storage.js';
import {machineTelemetry} from '../src/core/telemetry.js';

const action='harnessDatabaseAllocation';
const until=async(fn,label)=>{for(let i=0;i<600;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(label);};
function fixture(t){
 const a={id:'allocation-a',root:tempDir('allocation-a-'),paused:true},b={id:'allocation-b',root:tempDir('allocation-b-'),paused:true};let active=a,resolve=()=>active;
 const hub=new HarnessHub({chat:()=>assert.fail('no inference')});t.after(()=>hub.closeAll());const api=hub.actions(()=>resolve());
 const h=hub.open(a.id,a.root,{paused:true}).harness;
 return {a,b,h,hub,api,active:()=>active,move:x=>active=x,resolver:x=>resolve=x};
}
const read=f=>f.api[action](f.active().id);
const hash=p=>fs.existsSync(p)?createHash('sha256').update(fs.readFileSync(p)).digest('hex'):null;
function bytes(h){return ['', '-wal'].map(s=>hash(path.join(h.folder,'harness.db'+s)));}
const native=h=>({pageSize:h.get('PRAGMA main.page_size').page_size,pageCount:h.get('PRAGMA main.page_count').page_count,freePages:h.get('PRAGMA main.freelist_count').freelist_count});

test('actual SQLite logical page allocation and reusable freelist, growth and reopen, no content query or mutation',t=>{
 const f=fixture(t),{h,hub,a}=f,initial=read(f);
 assert.equal(initial.format,'liminal-agent-db-allocation/1');assert.equal(initial.worldId,a.id);assert.deepEqual(allocationCounters(...Object.values(native(h))),Object.fromEntries(Object.entries(initial).filter(([k])=>['pageSize','pageCount','freePages','logicalBytes','reusableBytes'].includes(k))));
 // A disposable fixture table exercises real SQLite page growth and release;
 // test setup only, not any operation exposed by the measured action.
 h.db.exec('CREATE TABLE allocation_fixture(data BLOB NOT NULL)');
 h.run('INSERT INTO allocation_fixture VALUES(?)',Buffer.alloc(1024*1024,42));
 const larger=read(f);assert.ok(larger.pageCount>initial.pageCount);assert.ok(BigInt(larger.logicalBytes)>BigInt(initial.logicalBytes));
 h.db.exec('DROP TABLE allocation_fixture');const freed=read(f);assert.ok(freed.freePages>larger.freePages);assert.ok(BigInt(freed.reusableBytes)>0n);
 const privateMemory=h.memory.create({scope:'colony',title:'PRIVATE_MEMORY_TITLE',body:'PRIVATE_MEMORY_BODY'});
 const changes=h.get('SELECT total_changes() n').n,events=h.events.list({limit:1000}),before=bytes(h),expected=native(h),queries=[];
 const get=h.get.bind(h);h.get=(sql,...args)=>{queries.push([sql,args,h.db.isTransaction]);return get(sql,...args);};
 let r;try{r=read(f);}finally{h.get=get;}
 assert.deepEqual(queries,[['PRAGMA main.page_size',[],true],['PRAGMA main.page_count',[],true],['PRAGMA main.freelist_count',[],true]]);
 assert.deepEqual(Object.fromEntries(Object.entries(r).filter(([k])=>Object.hasOwn(expected,k))),expected);assert.equal(r.logicalBytes,String(BigInt(expected.pageSize)*BigInt(expected.pageCount)));assert.equal(r.reusableBytes,String(BigInt(expected.pageSize)*BigInt(expected.freePages)));
 assert.doesNotMatch(JSON.stringify(r),/PRIVATE_|harness\.db|wal|path/);assert.ok(!JSON.stringify(r).includes(privateMemory.id));assert.ok(!JSON.stringify(r).includes(a.root));
 assert.equal(h.get('SELECT total_changes() n').n,changes);assert.deepEqual(h.events.list({limit:1000}),events);assert.deepEqual(bytes(h),before);assert.equal(h.db.isTransaction,false);
 hub.close(a.id);assert.throws(()=>read(f),/selection changed/);assert.equal(hub.worlds.has(a.id),false);
 const reopened=hub.open(a.id,a.root,{paused:true}).harness,after=read(f);assert.deepEqual(Object.fromEntries(Object.entries(after).filter(([k])=>Object.hasOwn(expected,k))),native(reopened));
});
test('counter bounds, exact arithmetic, invalid values and read errors roll back without a false measurement',t=>{
 const f=fixture(t),{h}=f;assert.deepEqual(allocationCounters(4096,10,0),{pageSize:4096,pageCount:10,freePages:0,logicalBytes:'40960',reusableBytes:'0'});
 const highest=allocationCounters(65536,MAX_PAGES,MAX_PAGES-1);assert.equal(highest.logicalBytes,(65536n*BigInt(MAX_PAGES)).toString());
 for(const x of [[0,1,0],[511,1,0],[513,1,0],[65537,1,0],[4096,0,0],[4096,MAX_PAGES+1,0],[4096,2,2],[4096,2,-1],[4096,1,0.5],['4096',2,0],[4096,2n,0],[4096,Infinity,0],[4096,2,null]])assert.throws(()=>allocationCounters(...x),/unavailable/);
 const get=h.get.bind(h);for(const [field,sql,bad] of [['page_size','PRAGMA main.page_size',2047],['page_count','PRAGMA main.page_count',0],['freelist_count','PRAGMA main.freelist_count',-1],['page_count','PRAGMA main.page_count',Buffer.alloc(10000)]]){
  h.get=(q,...args)=>q===sql?{[field]:bad}:get(q,...args);try{assert.throws(()=>read(f),/unavailable/);assert.equal(h.db.isTransaction,false);}finally{h.get=get;}
 }
 h.get=(q,...args)=>{if(q==='PRAGMA main.page_count')throw Error('PRIVATE_SQLITE_ERROR');return get(q,...args);};
 try{assert.throws(()=>read(f),e=>e.message==='The agent database allocation is unavailable.');assert.equal(h.db.isTransaction,false);}finally{h.get=get;}
 h.db.exec('BEGIN');try{assert.throws(()=>databaseAllocation(h),/unavailable/);assert.equal(h.db.isTransaction,true);}finally{h.db.exec('ROLLBACK');}
 assert.equal(read(f).format,'liminal-agent-db-allocation/1');
});
test('strict current world/root/physical identity before SQL, post-read drift, exact main-frame scope and no implicit open',async t=>{
 const f=fixture(t),{h,a,b,hub}=f;
 for(const args of [[],[null],[{}],[new Proxy({},{get(){assert.fail('proxy');}})],[a.id,'PRAGMA page_count'],[b.id]])assert.throws(()=>f.api[action](...args),/selection changed/);
 f.move(b);assert.throws(()=>read(f),/selection changed/);assert.equal(hub.worlds.has(b.id),false);f.move({...a,root:b.root});assert.throws(()=>read(f),/selection changed/);f.move(a);
 const get=h.get.bind(h);let queries=0;h.get=(...args)=>{queries++;return get(...args);};
 try{hub.worlds.set('alias',hub.worlds.get(a.id));assert.throws(()=>read(f),/retained read scope/);assert.equal(queries,0);}finally{hub.worlds.delete('alias');h.get=get;}
 const second=hub.open(b.id,b.root,{paused:true}).harness;let alternate=0;const secondGet=second.get.bind(second);second.get=(...args)=>{alternate++;return secondGet(...args);};
 // Drift between the two initial native resolver samples must read neither DB.
 let n=0;f.resolver(()=>n++===0?a:b);assert.throws(()=>read({active:()=>a,api:f.api}),/selection changed/);assert.equal(alternate,0);f.resolver(()=>a);second.get=secondGet;
 h.get=(...args)=>{const r=get(...args);if(args[0]==='PRAGMA main.freelist_count')f.resolver(()=>b);return r;};try{assert.throws(()=>read(f),/selection changed/);assert.equal(h.db.isTransaction,false);}finally{h.get=get;f.resolver(()=>a);}
 const main=fs.readFileSync(new URL('../src/desktop/main.js',import.meta.url),'utf8'),start=main.indexOf("  ipcMain.handle('liminal2d:call', async (event, name, args, scope) => {"),end=main.indexOf('\n  });',start);assert.ok(start>=0&&end>start);
 const win={webContents:{mainFrame:{}}},event={sender:win.webContents,senderFrame:win.webContents.mainFrame},worlds={activeId:a.id};let handler,bridge;
 vm.runInNewContext(main.slice(start,end+6),{api:f.api,win,worlds,ipcMain:{handle:(_ch,fn)=>handler=fn}});
 vm.runInNewContext(fs.readFileSync(new URL('../src/desktop/preload.js',import.meta.url),'utf8'),{require:()=>({contextBridge:{exposeInMainWorld:(_name,v)=>bridge=v},ipcRenderer:{invoke:(_ch,...args)=>handler(event,...args)}})});
 assert.equal((await bridge.scopedCall(a.id,action,a.id)).pageCount,native(h).pageCount);
 await assert.rejects(bridge.call(action,a.id),/active world changed/);await assert.rejects(bridge.scopedCall(b.id,action,a.id));await assert.rejects(bridge.scopedCall(a.id,action,b.id));await assert.rejects(bridge.scopedCall(a.id,action,a.id,true));
 assert.equal((await handler({sender:win.webContents,senderFrame:{}},action,[a.id],a.id)).error,'Invalid sender.');
});

test('actual mounted Server Room: explicit allocation only, original volume reading, strict result, modal/reopen and held failed Stop/Resume/world invalidation',async t=>{
 keepGlobals(t,'window','document');const f=fixture(t),{window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
 Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 let update,hold=false,release,forge,fail=false,holdPause=false,pauseDone,holdRefresh=false,refreshDone;
 const calls=[];
 const call=async(name,...args)=>{
  calls.push([name,...args]);
  if(name==='summary')return {worldId:f.active().id,worldLabel:'Local',projects:[],receipts:[],jobs:[],events:[],paused:f.active().paused};
  if(name==='displayGet')return {prefs:{},gpu:{drawing:true}};
  if(name==='serverRoom')return machineTelemetry({os});
  if(name==='serverRoomStorage')return profileStorageAction(()=>f.active().root)();
  if(name==='pause'){
   if(holdPause)return new Promise((resolve,reject)=>pauseDone=ok=>{if(ok){f.active().paused=args[0];resolve(true);}else reject(Error('PRIVATE_PAUSE_ERROR'));});
   f.active().paused=args[0];return true;
  }
  if(name==='harnessState'&&holdRefresh)return new Promise(resolve=>refreshDone=()=>resolve(f.api[name](...args)));
  if(!f.api[name])throw Error('Unavailable fixture operation');
  if(name===action&&fail)throw Error('PRIVATE_SQLITE_ERROR');
  const r=f.api[name](...args);
  if(name===action&&forge)return forge(r);
  if(name===action&&hold)return new Promise(resolve=>release=()=>resolve(r));
  return r;
 };
 window.mall={call,scopedCall:(w,...args)=>{assert.equal(w,f.active().id);return call(...args);},onUpdate(fn){update=fn;},onHarness(){}};
 await import('../src/ui/app.mjs?database-allocation');
 const panel=document.getElementById('panel'),section=()=>panel.querySelector('[aria-label="Agent database allocation"]'),report=()=>section()?.querySelector('[aria-label="Measured logical database allocation"]'),btn=(name,root=panel)=>[...root.querySelectorAll('button')].find(b=>b.textContent===name),reads=()=>calls.filter(c=>c[0]===action).length;
 const finder=document.getElementById('finder-dialog'),query=document.getElementById('finder-query');finder.showModal=()=>{finder.open=true;};finder.close=()=>{finder.open=false;};
 const launch=async()=>{document.getElementById('desktop-open').click();(await until(()=>panel.querySelector('[data-launch-app="server"]'),'direct desktop')).click();return until(section,'Server Room allocation');};
 const find=async()=>{const old=section();document.getElementById('finder-open').click();query.value='>SRV';query.dispatchEvent(new window.Event('input'));query.dispatchEvent(Object.assign(new window.Event('keydown',{bubbles:true,cancelable:true}),{key:'Enter'}));return until(()=>section()&&section()!==old&&section(),'Finder Server Room reopen');};
 const load=async()=>{btn('Measure agent database allocation').click();return until(report,'actual allocation');};
 const held=async()=>{hold=true;release=null;btn('Measure agent database allocation').click();await until(()=>release,'held allocation');};
 const s=await launch();assert.equal(reads(),0);assert.equal(calls.filter(c=>c[0]==='serverRoomStorage').length,0);
 const before=f.h.get('SELECT total_changes() n').n,expected=native(f.h);
 let r=await load();assert.match(r.textContent,/Logical main-database allocation:/);assert.match(r.textContent,new RegExp(expected.pageCount.toLocaleString()+' logical pages'));assert.match(r.textContent,/Reusable SQLite pages:/);assert.doesNotMatch(r.textContent,/PRIVATE_|harness\.db/);
 assert.equal(reads(),1);assert.equal(f.h.get('SELECT total_changes() n').n,before);await update();assert.equal(section(),s);assert.equal(report(),r);assert.equal(reads(),1);
 btn('Measure profile storage').click();await until(()=>panel.textContent.includes('Available to ordinary writes:'),'original actual volume');assert.equal(reads(),1);assert.equal(report(),r);
 for(const make of [v=>({...v,worldId:'foreign'}),v=>({...v,logicalBytes:'0000'}),v=>({...v,logicalBytes:'0'}),v=>({...v,freePages:v.pageCount}),v=>({...v,pageCount:4294967295}),v=>({...v,pageSize:513}),v=>({...v,reusableBytes:'1'}),v=>({...v,path:'PRIVATE_PATH'}),v=>({...v,measuredAt:'unavailable'})]){
  forge=make;btn('Measure agent database allocation').click();await until(()=>section().textContent.includes('allocation unavailable'),'invalid result refused');assert.equal(report(),null);assert.doesNotMatch(section().textContent,/PRIVATE_PATH/);
 }
 forge=null;fail=true;btn('Measure agent database allocation').click();await until(()=>section().textContent.includes('allocation unavailable'),'generic error');assert.doesNotMatch(section().textContent,/PRIVATE_SQLITE_ERROR/);fail=false;
 await held();const oldRead=btn('Measure agent database allocation'),old=section(),count=reads();oldRead.click();assert.equal(reads(),count);await find();release();hold=false;await new Promise(r=>setTimeout(r,20));oldRead.click();assert.equal(reads(),count);assert.equal(old.isConnected,false);assert.equal(report(),null);
 const current=section();current.inert=true;btn('Measure agent database allocation').click();assert.equal(reads(),count);current.inert=false;
 await held();document.getElementById('finder-open').click();release();hold=false;await new Promise(r=>setTimeout(r,20));assert.equal(report(),null);finder.close();assert.equal(btn('Measure agent database allocation').disabled,false);
 await load();holdPause=true;const stop=document.getElementById('stop');
 const press=async(ok)=>{
  const old=section(),saved=report(),retained=btn('Measure agent database allocation'),count=reads();pauseDone=null;stop.click();
  assert.equal(section(),null);assert.equal(saved.isConnected,false);assert.equal(old.isConnected,false);
  await until(()=>pauseDone,'held pause acknowledgement');retained.click();assert.equal(reads(),count);assert.equal(section(),null);
  pauseDone(ok);await new Promise(r=>setTimeout(r,30));if(ok)await until(section,'new Server Room after acknowledgement');else assert.equal(section(),null);
 };
 // Read-only measurement is allowed while dispatch is stopped. Neither a
 // held failed Resume nor a held failed Stop can retain the previous report.
 await press(false);assert.equal(f.a.paused,true);assert.ok(btn('Measure profile storage'));await find();await load();await press(true);assert.equal(f.a.paused,false);
 await load();await press(false);assert.equal(f.a.paused,false);await find();await load();await press(true);assert.equal(f.a.paused,true);holdPause=false;
 await load();const priorPause=section();f.a.paused=false;holdRefresh=true;refreshDone=null;const pending=update();await until(()=>refreshDone,'held later harness refresh');assert.equal(section(),null);assert.equal(priorPause.isConnected,false);
 holdRefresh=false;refreshDone();await pending;await until(section,'fresh accepted pause state');
 await held();const priorWorld=section();f.move(f.b);await update();release();hold=false;await new Promise(r=>setTimeout(r,20));assert.equal(section(),null);assert.equal(priorWorld.isConnected,false);assert.doesNotMatch(panel.textContent,/Logical main-database allocation:/);
 assert.ok(calls.every(c=>!['harnessQueue','harnessDecide','harnessWorkflowRun','harnessWorkflowDecide'].includes(c[0])));
});
