import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {randomUUID} from 'node:crypto';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {tempDir} from './tempdir.js';
import {HarnessHub} from '../src/harness/desktop.js';
import {DEAD_MS,MAX_WORKERS} from '../src/harness/workers.js';
const until=async(fn,label)=>{for(let i=0;i<600;i++){const r=fn();if(r)return r;await new Promise(r=>setTimeout(r,5));}assert.fail(label);};
function fixture(t){
  const a={id:'capacity-a',root:tempDir('capacity-a-'),paused:true},b={id:'capacity-b',root:tempDir('capacity-b-'),paused:true};let active=a,stamp=Date.parse('2026-12-25T00:00:00Z');
  const hub=new HarnessHub(),api=hub.actions(()=>active);t.after(()=>hub.closeAll());
  const h=hub.open(a.id,a.root,{paused:true}).harness;h.now=()=>stamp;
  const W=h.workers,platform={os:'linux',arch:'x64',release:'PRIVATE_RELEASE',cpus:8,memMB:4096,node:'24'};
  // Real existing registration and hello persistence logic, but no actual
  // credentials, listener, transport or dispatch: disposable in-process
  // socket/key fixtures only. The full worker regression separately
  // exercises encrypted local scripted transport; this view never does.
  W.key=()=>Buffer.alloc(32);W.server={listening:true,close(fn){fn();}};
  const socket=()=>({destroyed:false,writable:true,remoteAddress:'PRIVATE_ADDRESS',write(){},end(){this.writable=false;},destroy(){this.destroyed=true;}});
  function registered(name,needs,models,concurrency,running=0){
    const {workerId}=W.admit({name,platform},'PRIVATE_ADDRESS');
    const caps={needs,models},w=W.attach(workerId,socket(),{caps,platform,concurrency});
    for(let i=0;i<running;i++)w.running.set('fixture-reservation-'+i,{id:'fixture-reservation-'+i});
    return {id:workerId,w};
  }
  const one=registered('PRIVATE_ONE',['model:ollama','model:scripted'],['private-model:one'],3,2);
  const two=registered('PRIVATE_TWO',['model:ollama'],['private-model:two'],2,2);
  const stale=registered('PRIVATE_STALE',['model:ollama'],['private-model:stale'],4);
  stale.w.heardAt=stamp-DEAD_MS-1;
  const offline=registered('PRIVATE_OFFLINE',['model:ollama'],['private-model:offline'],2);W.detach(offline.w,'Synthetic disconnect');
  const empty=registered('PRIVATE_EMPTY',['model:ollama'],[],1);
  const claude=registered('PRIVATE_CLAUDE',['model:claude-code'],[],1);
  const revoked=registered('PRIVATE_REVOKED',['model:ollama'],['private-model:revoked'],4);
  // Simulate revocation from a different process before the existing sweep.
  h.run("UPDATE workers SET status='revoked',revoked_at=? WHERE id=?",stamp,revoked.id);
  return {a,b,hub,api,h,W,stamp,one,two,stale,offline,empty,claude,revoked,active:()=>active,move:v=>active=v,clock:v=>stamp=v};
}
const read=(f,filter='ollama')=>f.api.harnessWorkerCapacity(f.active().id,filter);
test('actual registered capability records plus existing process slot state, freshness and external revocation, bounded read-only without network/credentials',t=>{
  const f=fixture(t),{h,W,a,b,hub}=f;
  // If the new operation calls any existing mutating/network-facing method,
  // the test fails. We intentionally do not stub the native SQLite query.
  const forbidden=['dispatch','sweep','enroll','listen','key','chat','status','list'];
  const saved=Object.fromEntries(forbidden.map(k=>[k,W[k]]));
  for(const name of forbidden)W[name]=()=>assert.fail('Forbidden worker operation: '+name);
  try{
    const changes=h.get('SELECT total_changes() n').n,r=read(f);
    assert.deepEqual(r,{format:'liminal-worker-capacity/1',filter:'ollama',worldId:a.id,status:'recorded',takenAt:f.stamp,linkOpen:true,
      active:6,advertised:5,withoutModel:1,notConnected:1,uncertain:1,fresh:2,withFreeSlots:1,slots:5,reserved:4,free:1});
    assert.equal(h.get('SELECT total_changes() n').n,changes);
    assert.equal(W.live.has(f.revoked.id),true,'preview must not sweep or revoke');
    assert.equal(h.get('SELECT COUNT(*) n FROM worker_jobs').n,0);
    assert.doesNotMatch(JSON.stringify(r),/PRIVATE_|private-model|fixture-reservation/);
    for(const x of [f.one,f.two,f.stale,f.offline,f.empty,f.claude,f.revoked])assert(!JSON.stringify(r).includes(x.id));
    const s=read(f,'scripted'),c=read(f,'claude-code');
    assert.deepEqual([s.fresh,s.slots,s.reserved,s.free,s.withoutModel],[1,3,2,1,0]);
    assert.deepEqual([c.fresh,c.slots,c.reserved,c.free,c.withoutModel],[1,1,0,1,0]);
    // Exact boundary mirrors existing sweep's greater-than predicate.
    f.stale.w.heardAt=f.stamp-DEAD_MS;assert.equal(read(f).fresh,3);
    f.stale.w.heardAt=f.stamp+1;assert.equal(read(f).uncertain,1);
    f.two.w.socket.destroyed=true;assert.equal(read(f).fresh,1);assert.equal(read(f).uncertain,2);f.two.w.socket.destroyed=false;
    f.one.w.concurrency=4;assert.equal(read(f).fresh,1);f.one.w.concurrency=3;
    f.one.w.running.set('extra',{});f.one.w.running.set('over',{});assert.equal(read(f).uncertain,2);
    f.one.w.running.delete('extra');f.one.w.running.delete('over');
    W.server.listening=false;const noLink=read(f);assert.equal(noLink.fresh,0);assert.equal(noLink.slots,0);assert.equal(noLink.uncertain,3);W.server.listening=true;
  }finally{for(const name of forbidden)W[name]=saved[name];}
  hub.close(a.id);
  assert.equal(read(f).reason,'not-open');assert.equal(hub.worlds.has(a.id),false);
  hub.open(a.id,a.root,{paused:true});
  const restored=read(f);assert.equal(restored.active,6);assert.equal(restored.advertised,5);assert.equal(restored.notConnected,4);assert.equal(restored.withoutModel,1);assert.equal(restored.fresh,0);assert.equal(restored.linkOpen,false);
  f.move(b);assert.equal(read(f).reason,'not-open');assert.equal(hub.worlds.has(b.id),false);assert.throws(()=>f.api.harnessWorkerCapacity(a.id,'ollama'),/selection changed/);
  f.move({...a,root:b.root});assert.equal(read(f).reason,'not-open');
  for(const args of [[],[a.id],[a.id,'all'],[a.id,'ollama','extra'],[a.id,{}],[a.id,'openai-compatible']])assert.throws(()=>f.api.harnessWorkerCapacity(...args),/selection changed/);
});
test('bounded active roster and malformed affinity/capability rows fail closed; inconsistent live metadata excluded, no raw model names',t=>{
  const f=fixture(t),{h,W,one}=f;
  const original=h.get('SELECT capabilities FROM workers WHERE id=?',one.id).capabilities;
  for(const bad of ['x'.repeat(20000),Buffer.alloc(20000),'{"needs":["model:ollama"],"needs":["model:scripted"],"models":[]}','{"models":[],"needs":["model:ollama"]}','{"needs":["unknown"],"models":[]}','{"needs":["model:ollama"],"models":["bad\\name"]}','{"needs":[],"models":[],"excess":"PRIVATE"}']){
    h.run('UPDATE workers SET capabilities=? WHERE id=?',bad,one.id);assert.equal(read(f).reason,'invalid-metadata');
  }
  h.run("UPDATE workers SET capabilities=CAST(X'ff' AS TEXT) WHERE id=?",one.id);assert.equal(read(f).reason,'invalid-metadata');
  h.run('UPDATE workers SET capabilities=? WHERE id=?',original,one.id);
  h.run('UPDATE workers SET concurrency=? WHERE id=?',-1,one.id);assert.equal(read(f).reason,'invalid-metadata');h.run('UPDATE workers SET concurrency=? WHERE id=?',3,one.id);
  const caps=one.w.caps;one.w.caps={needs:['model:scripted'],models:[]};const mismatch=read(f);assert.equal(mismatch.uncertain,2);assert.equal(mismatch.fresh,1);one.w.caps=caps;
  for(const clock of [-1,NaN,Infinity]){f.clock(clock);assert.equal(read(f).reason,'invalid-metadata');}f.clock(f.stamp);
  // A corrupted roster with too many active rows cannot turn into a partial
  // capacity count. These synthetic additions never create a worker key/link.
  const n=h.get("SELECT COUNT(*) n FROM workers WHERE status='active'").n;
  for(let i=n;i<=MAX_WORKERS;i++)h.run(`INSERT INTO workers(id,name,status,platform,capabilities,concurrency,enrolled_at)
      VALUES(?,'fixture','active','{}','{"needs":[],"models":[]}',1,?)`,randomUUID(),f.stamp);
  const before=h.get('SELECT total_changes() n').n;assert.equal(read(f).reason,'record-limit');assert.equal(h.get('SELECT total_changes() n').n,before);
  h.db.exec('BEGIN');try{assert.throws(()=>read(f),/unavailable/);}finally{h.db.exec('ROLLBACK');}
});
test('actual Station worker capacity independently reads only its fixed action, filters and discards stale response; no Relay link operations',async t=>{
  keepGlobals(t,'window','document');const f=fixture(t),{window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
  Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
  let passive,hold=null,release=null,forge=null,fail=false;
  const calls=[];
  const call=async(name,...args)=>{
    calls.push([f.active().id,name,...args]);
    if(name==='summary')return {worldId:f.active().id,worldLabel:f.active().id,projects:[],receipts:[],jobs:[],events:[],paused:true};
    if(name==='displayGet')return {prefs:{},gpu:{drawing:true}};
    if(!Object.hasOwn(f.api,name))throw Error('Unavailable fixture action');
    if(name==='harnessWorkerCapacity'&&fail)throw Error('PRIVATE_RAW_ERROR');
    const r=f.api[name](...args);
    if(name==='harnessWorkerCapacity'&&forge)return {...r,...forge};
    if(name==='harnessWorkerCapacity'&&hold)return new Promise(resolve=>release=()=>resolve(r));
    return r;
  };
  // A normal shell refresh may read harnessState; capacity itself must not
  // access Relay Tower's legacy address-enumerating harnessWorkers action.
  window.mall={call,scopedCall:(w,...args)=>{assert.equal(w,f.active().id);return call(...args);},onUpdate(fn){passive=fn;},onHarness(){}};
  await import('../src/ui/app.mjs?worker-capacity-actual');
  const panel=document.getElementById('panel'),section=()=>panel.querySelector('[aria-label="Worker capacity preview"]'),btn=(label,root=panel)=>[...root.querySelectorAll('button')].find(b=>b.textContent===label),reads=()=>calls.filter(c=>c[1]==='harnessWorkerCapacity').length;
  async function launch(){
    document.getElementById('desktop-open').click();
    (await until(()=>panel.querySelector('[data-launch-app="workerCapacity"]'),'direct launcher')).click();
    return until(section,'capacity panel');
  }
  const select=(s,value)=>{const el=s.querySelector('select');for(const option of el.options)option.removeAttribute('selected');[...el.options].find(o=>o.value===value).selected=true;el.dispatchEvent(new window.Event('change'));};
  const s=await launch();assert.equal(reads(),0);assert.match(s.textContent,/Not read yet/);
  const n=f.h.get('SELECT total_changes() n').n;
  btn('Read registered worker capacity',s).click();await until(()=>s.textContent.includes('1 unreserved of 5 configured slots'),'real pool snapshot');
  assert.match(s.textContent,/2 matching fresh live links/);assert.match(s.textContent,/Dispatch is stopped/);assert.doesNotMatch(s.textContent,/PRIVATE_|private-model/);
  assert.equal(f.h.get('SELECT total_changes() n').n,n);
  await passive();assert.equal(section(),s);assert.equal(reads(),1);
  select(s,'scripted');assert.doesNotMatch(s.textContent,/1 unreserved of 5/);assert.equal(reads(),1);
  btn('Read registered worker capacity',s).click();await until(()=>s.textContent.includes('1 unreserved of 3 configured slots'),'scripted pool');assert.match(s.textContent,/Scripted demo \(not AI\)/);
  hold={};btn('Read registered worker capacity',s).click();await until(()=>release,'held scripted read');select(s,'claude-code');release();hold=null;await until(()=>btn('Read registered worker capacity',s).getAttribute('aria-disabled')===null,'held read finished');
  assert.doesNotMatch(s.textContent,/1 unreserved of 3/);
  btn('Read registered worker capacity',s).click();await until(()=>s.textContent.includes('1 unreserved of 1 configured slots'),'Claude class');
  for(const bad of [{worldId:'other'},{filter:'ollama'},{free:2},{fresh:5},{withFreeSlots:0},{withoutModel:1},{linkOpen:false},{private:'PRIVATE_INJECTION'}]){
    forge=bad;btn('Read registered worker capacity',s).click();await until(()=>btn('Read registered worker capacity',s).getAttribute('aria-disabled')===null,'bad reply');
    assert.match(s.textContent,/could not be read/);assert.doesNotMatch(s.textContent,/unreserved of|PRIVATE_INJECTION/);
  }
  forge=null;fail=true;btn('Read registered worker capacity',s).click();await until(()=>btn('Read registered worker capacity',s).getAttribute('aria-disabled')===null,'source error');
  assert.match(s.textContent,/could not be read/);assert.doesNotMatch(s.textContent,/PRIVATE_RAW_ERROR/);fail=false;
  const oldRead=btn('Read registered worker capacity',s),oldNavigate=btn('Open Relay Tower separately',s);
  const fresh=await launch();assert.equal(s.isConnected,false);const earlier=reads();oldRead.click();oldNavigate.click();assert.equal(reads(),earlier);
  hold={};release=null;btn('Read registered worker capacity',fresh).click();await until(()=>release,'held cross-world read');
  f.move(f.b);await passive();assert.equal(fresh.isConnected,false);release();hold=null;await new Promise(r=>setTimeout(r,20));assert(!panel.textContent.includes('1 unreserved of 5'));
  const other=await launch();btn('Read registered worker capacity',other).click();await until(()=>other.textContent.includes('0 active registrations'),'second world isolated');
  assert(calls.every(c=>!['harnessWorkers','harnessWorkersListen','harnessWorkersListenNetwork','harnessWorkerEnroll','harnessWorkerRevoke','harnessWorkersOff','harnessTaskCreate','pause'].includes(c[1])));
});
test('actual main IPC/preload world and frame gates reject foreign scope and arbitrary class',async t=>{
  const f=fixture(t),a=f.a;
  const main=fs.readFileSync(new URL('../src/desktop/main.js',import.meta.url),'utf8'),start=main.indexOf("  ipcMain.handle('liminal2d:call', async (event, name, args, scope) => {"),end=main.indexOf('\n  });',start);assert(start>=0&&end>start);
  const win={webContents:{mainFrame:{}}},event={sender:win.webContents,senderFrame:win.webContents.mainFrame},worlds={activeId:a.id};let handler,bridge;
  vm.runInNewContext(main.slice(start,end+6),{api:f.api,win,worlds,ipcMain:{handle:(ch,fn)=>{assert.equal(ch,'liminal2d:call');handler=fn;}}});
  vm.runInNewContext(fs.readFileSync(new URL('../src/desktop/preload.js',import.meta.url),'utf8'),{require:m=>{assert.equal(m,'electron');return {contextBridge:{exposeInMainWorld:(name,value)=>{assert.equal(name,'mall');bridge=value;}},ipcRenderer:{invoke:(ch,...args)=>handler(event,...args)}};}});
  assert.equal((await bridge.scopedCall(a.id,'harnessWorkerCapacity',a.id,'ollama')).free,1);
  await assert.rejects(bridge.call('harnessWorkerCapacity',a.id,'ollama'),/active world changed/);
  await assert.rejects(bridge.scopedCall('other','harnessWorkerCapacity',a.id,'ollama'),/active world changed/);
  await assert.rejects(bridge.scopedCall(a.id,'harnessWorkerCapacity','other','ollama'),/selection changed/);
  await assert.rejects(bridge.scopedCall(a.id,'harnessWorkerCapacity',a.id,'all'),/selection changed/);
  assert.equal((await handler({sender:win.webContents,senderFrame:{}},'harnessWorkerCapacity',[a.id,'ollama'],a.id)).error,'Invalid sender.');
});

test('two genuinely open worlds: changing resolver cannot read or disclose a different handle even on same-root alias',t=>{
  const f=fixture(t),{a,b,hub,h}=f;
  const second=hub.open(b.id,b.root,{paused:true}).harness;
  second.run(`INSERT INTO workers(id,name,status,platform,capabilities,concurrency,enrolled_at)
    VALUES(?,'PRIVATE_FOREIGN','active','{}','{"needs":["model:scripted"],"models":[]}',4,?)`,randomUUID(),f.stamp);
  const counts=[0,0],original=[h.all,second.all];
  // Count the actual native bounded SQL invocation, not merely a displayed
  // result. A stale caller must not even read the foreign open Harness.
  h.all=function(sql,...args){counts[0]++;return original[0].call(this,sql,...args);};
  second.all=function(sql,...args){counts[1]++;return original[1].call(this,sql,...args);};
  const action=sequence=>{
    let calls=0;
    const api=hub.actions(()=>sequence[Math.min(calls++,sequence.length-1)]);
    calls=0;
    return api;
  };
  try{
    for(const mismatch of [[a,b],[a,{...b,root:a.root}],[{...a,root:b.root},a],[a,{...a,root:b.root}]]){
      const api=action(mismatch);
      assert.throws(()=>api.harnessWorkerCapacity(a.id,'scripted'),/selection changed/);
      assert.deepEqual(counts,[0,0], 'mismatch must refuse before any capacity query');
    }
    const stale=action([a,a,b]);
    assert.throws(()=>stale.harnessWorkerCapacity(a.id,'scripted'),/selection changed/);
    assert.deepEqual(counts,[1,0], 'only original snapshot may be read before changed post-check, no foreign result');
    const valid=action([a,a,a]);
    assert.equal(valid.harnessWorkerCapacity(a.id,'scripted').worldId,a.id);
    assert.deepEqual(counts,[2,0]);
  }finally{h.all=original[0];second.all=original[1];}
});
