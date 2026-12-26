import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {createHash,randomUUID} from 'node:crypto';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {tempDir} from './tempdir.js';
import {HarnessHub} from '../src/harness/desktop.js';
import {FORMAT,MAX_EVENTS,MAX_BYTES,parse} from '../src/harness/audit-checkpoint.js';
const wait=async(fn,label)=>{for(let i=0;i<800;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(label);};
function fixture(t){
 const a={id:'default',root:fs.realpathSync(tempDir('audit-checkpoint-a-')),paused:true},b={id:randomUUID(),root:fs.realpathSync(tempDir('audit-checkpoint-b-')),paused:true};let active=a;
 const hub=new HarnessHub(),api=hub.actions(()=>active);t.after(()=>hub.closeAll());
 const open=()=>hub.open(active.id,active.root,{paused:true}).harness,h=open();
 const agent=api.harnessAgentCreate({name:'PRIVATE_EMPLOYEE',profession:'Engineer',provider:{kind:'scripted'}});
 const project=api.harnessProjectCreate({name:'PRIVATE_PROJECT'});
 const create=(title='PRIVATE_TASK')=>api.harnessTaskCreate({projectId:project.id,agentId:agent.id,title,goal:'PRIVATE_GOAL'});
 create();
 const read=(token=null)=>api.harnessAuditCheckpoint(active.id,token);
 return {a,b,hub,api,h,agent,project,create,open,read,active:()=>active,move:w=>active=w};
}
const digest=s=>createHash('sha256').update(s).digest('hex');
function oracle(f,through){
 const scope=digest(JSON.stringify([FORMAT,'scope',f.a.id,f.h.folder]));
 const lines=[JSON.stringify([FORMAT,'prefix',scope,through]),...f.h.all('SELECT id,at,type,agent_id,task_id,data FROM events WHERE id<=? ORDER BY id',through).map(r=>JSON.stringify([r.id,r.at,r.type,r.agent_id,r.task_id,r.data]))];
 return FORMAT+':'+scope+':'+through+':'+digest(lines.join('\n')+'\n');
}
function files(h){return Object.fromEntries(['harness.db','harness.db-wal'].filter(x=>fs.existsSync(path.join(h.folder,x))).map(n=>[n,fs.readFileSync(path.join(h.folder,n))]));}
test('actual persisted task/agent/project receipts canonical checkpoint, independent SHA-256 oracle, append and reopening, no SQLite changes or payload output',t=>{
 const f=fixture(t),h=f.h,changes=h.get('SELECT total_changes() n').n,before=files(h),c=f.read();
 assert.equal(c.status,'created');assert.equal(c.through,h.get('SELECT MAX(id) n FROM events').n);assert.equal(c.checkpoint,oracle(f,c.through));assert.equal(parse(c.checkpoint).end,c.through);
 assert.doesNotMatch(JSON.stringify(c),/PRIVATE_|harness\.db|audit-checkpoint-a|approval/);
 assert.deepEqual(f.read(c.checkpoint),{format:FORMAT,worldId:f.a.id,status:'match',through:c.through});assert.deepEqual(files(h),before);assert.equal(h.get('SELECT total_changes() n').n,changes);
 f.create('PRIVATE_SECOND_TASK');const later=f.read();assert.ok(later.through>c.through);assert.equal(f.read(c.checkpoint).status,'match');assert.notEqual(later.checkpoint,c.checkpoint);
 const token=later.checkpoint;f.hub.close(f.a.id);assert.throws(()=>f.read(token),/selection changed/);assert.equal(f.hub.worlds.has(f.a.id),false);
 f.open();assert.equal(f.read(token).status,'match');assert.equal(f.read(c.checkpoint).status,'match');
});
test('actual changed valid event payload, metadata and order mismatch, missing/corrupt history unavailable; exact restoration matches',t=>{
 const f=fixture(t),h=f.h,c=f.read(),previous=h.all('SELECT * FROM events ORDER BY id'),r=previous.find(x=>x.type==='task.created');
 assert.ok(r);const verify=()=>f.read(c.checkpoint);
 for(const [col,v] of [['at',r.at+1],['data',JSON.stringify({...JSON.parse(r.data),title:'Different retained title'})],['agent_id',randomUUID()],['task_id',randomUUID()]]){
   h.run('UPDATE events SET '+col+'=? WHERE id=?',v,r.id);assert.equal(verify().status,'different');h.run('UPDATE events SET '+col+'=? WHERE id=?',r[col],r.id);
 }
 const badData=[r.data.slice(0,-1)+',"title":"duplicate"}',' '+r.data,JSON.stringify({...JSON.parse(r.data),excess:'PRIVATE_SENTINEL'}),'{}',Buffer.from(r.data),'x'.repeat(24577)];
 for(const data of badData){h.run('UPDATE events SET data=? WHERE id=?',data,r.id);assert.throws(verify,/unavailable, incomplete or changed/);assert.throws(()=>f.read(),/unavailable, incomplete or changed/);h.run('UPDATE events SET data=? WHERE id=?',r.data,r.id);}
 h.run("UPDATE events SET data=CAST(X'ff' AS TEXT) WHERE id=?",r.id);assert.throws(verify,/unavailable/);h.run('UPDATE events SET data=? WHERE id=?',r.data,r.id);
 for(const [col,invalid] of [['type','unknown.effect'],['type','constructor'],['agent_id','PRIVATE_BAD_ID'],['task_id',Buffer.from(r.task_id)],['at',-1],['at','PRIVATE_TIME']]){
   h.run('UPDATE events SET '+col+'=? WHERE id=?',invalid,r.id);assert.throws(verify,/unavailable/);h.run('UPDATE events SET '+col+'=? WHERE id=?',r[col],r.id);
 }
 const two=previous.find(x=>x.id!==r.id&&x.id!==1);assert.ok(two);
 h.run('UPDATE events SET id=-1 WHERE id=?',r.id);h.run('UPDATE events SET id=? WHERE id=?',r.id,two.id);h.run('UPDATE events SET id=? WHERE id=-1',two.id);
 assert.equal(verify().status,'different');
 h.run('UPDATE events SET id=-1 WHERE id=?',two.id);h.run('UPDATE events SET id=? WHERE id=?',two.id,r.id);h.run('UPDATE events SET id=? WHERE id=-1',r.id);
 h.run('DELETE FROM events WHERE id=?',two.id);assert.throws(verify,/unavailable/);assert.throws(()=>f.read(),/unavailable/);
 h.run('INSERT INTO events(id,at,type,agent_id,task_id,data) VALUES(?,?,?,?,?,?)',two.id,two.at,two.type,two.agent_id,two.task_id,two.data);assert.equal(verify().status,'match');
 const tail=previous.at(-1);h.run('DELETE FROM events WHERE id=?',tail.id);assert.throws(verify,/unavailable/);assert.throws(()=>f.read(),/unavailable/);h.run('INSERT INTO events(id,at,type,agent_id,task_id,data) VALUES(?,?,?,?,?,?)',tail.id,tail.at,tail.type,tail.agent_id,tail.task_id,tail.data);
 assert.equal(verify().status,'match');const seq=h.get("SELECT seq FROM sqlite_sequence WHERE name='events'").seq;h.run("UPDATE sqlite_sequence SET seq='PRIVATE' WHERE name='events'");assert.throws(verify,/unavailable/);h.run("UPDATE sqlite_sequence SET seq=CAST(? AS INTEGER) WHERE name='events'",seq);assert.equal(verify().status,'match');
});
test('bounds: old checkpoint still reviews only its prefix after growth, creation refuses over event and byte limits; token syntax strict',t=>{
 const f=fixture(t),h=f.h,c=f.read();
 for(const v of [undefined,0,{},[],true,c.checkpoint+'\n',c.checkpoint.toUpperCase(),c.checkpoint.replace(':'+c.through+':',':0'+c.through+':'),c.checkpoint.replace(':'+c.through+':',':4097:'),'x'.repeat(10000)])assert.throws(()=>f.api.harnessAuditCheckpoint(f.a.id,v),/unavailable/);
 const raw=JSON.stringify({provider:'scripted',message:'é'.repeat(8100)});
 assert.ok(raw.length<8192&&Buffer.byteLength(raw)>16000);
 const n=Math.ceil(MAX_BYTES/Buffer.byteLength(raw))+1;
 h.run(`WITH RECURSIVE n(i) AS(SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<?) INSERT INTO events(at,type,data) SELECT 1,'provider.error',? FROM n`,n,raw);
 assert.throws(()=>f.read(),/unavailable/);assert.equal(f.read(c.checkpoint).status,'match');
 h.run(`WITH RECURSIVE n(i) AS(SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<?) INSERT INTO events(at,type,data) SELECT 1,'harness.stop','{"stopped":true}' FROM n`,MAX_EVENTS);
 assert.throws(()=>f.read(),/unavailable/);assert.equal(f.read(c.checkpoint).status,'match');
 h.db.exec('BEGIN');try{assert.throws(()=>f.read(c.checkpoint),/unavailable/);}finally{h.db.exec('ROLLBACK');}
});
test('current unique physically open world, foreign token before DB reads, moved root, aliases and mid-transaction drift; real IPC sender guards',async t=>{
 const f=fixture(t),h=f.h,c=f.read();
 assert.throws(()=>f.api.harnessAuditCheckpoint(f.a.id,c.checkpoint,true),/selection changed/);
 f.move(f.b);assert.throws(()=>f.read(c.checkpoint),/selection changed/);assert.equal(f.hub.worlds.has(f.b.id),false);assert.throws(()=>f.api.harnessAuditCheckpoint(f.a.id,c.checkpoint),/selection changed/);
 const foreign=f.open(),getForeign=foreign.get;let reads=0;foreign.get=function(...a){reads++;return getForeign.call(this,...a);};
 try{assert.throws(()=>f.read(c.checkpoint),/unavailable/);assert.equal(reads,0);}finally{foreign.get=getForeign;}
 f.move({...f.a,root:f.b.root});assert.throws(()=>f.read(c.checkpoint),/selection changed/);f.move(f.a);
 const get=h.get,alias=path.join(h.folder,'audit-alias');let ownReads=0;h.get=function(...a){ownReads++;return get.call(this,...a);};
 try{fs.linkSync(path.join(h.folder,'harness.db'),alias);}catch(e){if(!['EPERM','EACCES','ENOTSUP'].includes(e.code))throw e;}
 try{if(fs.existsSync(alias))assert.throws(()=>f.read(c.checkpoint),/retained read scope/);f.hub.worlds.set('alias-world',f.hub.worlds.get(f.a.id));try{assert.throws(()=>f.read(c.checkpoint),/retained read scope/);}finally{f.hub.worlds.delete('alias-world');}assert.equal(ownReads,0);}finally{h.get=get;if(fs.existsSync(alias))fs.unlinkSync(alias);}
 h.get=function(...args){const r=get.call(this,...args);f.move(f.b);return r;};try{assert.throws(()=>f.read(c.checkpoint),/selection changed/);}finally{h.get=get;f.move(f.a);}assert.equal(h.db.isTransaction,false);assert.equal(f.read(c.checkpoint).status,'match');
 const main=fs.readFileSync(new URL('../src/desktop/main.js',import.meta.url),'utf8'),start=main.indexOf("  ipcMain.handle('liminal2d:call', async (event, name, args, scope) => {"),end=main.indexOf('\n  });',start);assert.ok(start>=0&&end>start);
 const win={webContents:{mainFrame:{}}},event={sender:win.webContents,senderFrame:win.webContents.mainFrame},worlds={activeId:f.a.id};let handler,bridge;
 vm.runInNewContext(main.slice(start,end+6),{api:f.api,win,worlds,ipcMain:{handle:(_ch,fn)=>handler=fn}});
 vm.runInNewContext(fs.readFileSync(new URL('../src/desktop/preload.js',import.meta.url),'utf8'),{require:()=>({contextBridge:{exposeInMainWorld:(_name,v)=>bridge=v},ipcRenderer:{invoke:(_ch,...args)=>handler(event,...args)}})});
 assert.equal((await bridge.scopedCall(f.a.id,'harnessAuditCheckpoint',f.a.id,c.checkpoint)).status,'match');await assert.rejects(bridge.call('harnessAuditCheckpoint',f.a.id,c.checkpoint),/active world changed/);
 assert.equal((await handler({sender:win.webContents,senderFrame:{}},'harnessAuditCheckpoint',[f.a.id,c.checkpoint],f.a.id)).error,'Invalid sender.');
});
test('same world ID at a copied profile location is a different scope even with identical retained event bytes',t=>{
 const f=fixture(t),c=f.read();f.hub.close(f.a.id);
 const copy=fs.realpathSync(tempDir('audit-moved-'));fs.cpSync(f.a.root,copy,{recursive:true});f.move({...f.a,root:copy});const moved=f.open(),get=moved.get;let reads=0;
 moved.get=function(...args){reads++;return get.call(this,...args);};try{assert.throws(()=>f.read(c.checkpoint),/unavailable/);assert.equal(reads,0);}finally{moved.get=get;}
 const own=f.read();assert.notEqual(parse(own.checkpoint).scope,parse(c.checkpoint).scope);assert.equal(f.read(own.checkpoint).status,'match');
 f.hub.close(f.a.id);f.move(f.a);f.open();assert.equal(f.read(c.checkpoint).status,'match');
});
test('actual Station Security Bureau/launcher/Finder, no automatic reads; explicit token compare, malformed response, held route/Stop/Resume/world changes',async t=>{
 keepGlobals(t,'window','document');const f=fixture(t),{window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 const dialog=document.getElementById('finder-dialog');dialog.showModal=()=>{dialog.open=true;};dialog.close=()=>{dialog.open=false;};
 let update,hold=false,release,forge=null,pauseHold=false,pauseRelease;const calls=[];
 const call=async(name,...args)=>{
  calls.push(name);if(name==='summary')return {worldId:f.active().id,worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused:f.active().paused};
  if(name==='displayGet')return {prefs:{},gpu:{drawing:true}};
  if(name==='pause'){if(pauseHold)return new Promise(resolve=>pauseRelease=()=>{f.active().paused=args[0];resolve(true);});f.active().paused=args[0];return true;}
  const r=f.api[name](...args);if(name==='harnessAuditCheckpoint'&&forge)return {...r,...forge};if(name==='harnessAuditCheckpoint'&&hold)return new Promise(resolve=>release=()=>resolve(r));return r;
 };
 window.mall={call,scopedCall:(w,...args)=>{assert.equal(w,f.active().id);return call(...args);},onUpdate(fn){update=fn;},onHarness(){}};
 await import('../src/ui/app.mjs?audit-checkpoint-actual');
 const panel=document.getElementById('panel'),section=()=>panel.querySelector('[aria-label="Security Bureau audit checkpoint"]'),btn=(label,root=panel)=>[...root.querySelectorAll('button')].find(b=>b.textContent===label),reads=()=>calls.filter(x=>x==='harnessAuditCheckpoint').length;
 const input=s=>s.querySelector('[aria-label="Retained checkpoint to compare"]'),output=s=>s.querySelector('[aria-label="New private checkpoint to retain"]'),status=s=>s.querySelector('[role="status"]');
 function enter(s,v){input(s).value=v;input(s).dispatchEvent(new window.Event('input'));}
 function finder(){document.getElementById('finder-open').click();const q=document.getElementById('finder-query');q.value='>Audit checkpoint';q.dispatchEvent(new window.Event('input'));q.dispatchEvent(Object.assign(new window.Event('keydown',{bubbles:true,cancelable:true}),{key:'Enter'}));}
 async function launch(){document.getElementById('desktop-open').click();(await wait(()=>panel.querySelector('[data-launch-app="auditCheckpoint"]'),'launcher')).click();return wait(section,'audit desk');}
 await wait(()=>document.querySelector('#district-strip [data-district="midnight"]'),'map');document.querySelector('#district-strip [data-district="midnight"]').click();btn('Audit checkpoint').click();let s=await wait(section,'physical desk');assert.equal(reads(),0);
 btn('Create current audit checkpoint',s).click();await wait(()=>output(s).value,'real checkpoint');const token=output(s).value;assert.equal(token,f.read().checkpoint);assert.match(status(s).textContent,/No checkpoint is saved/);assert.doesNotMatch(s.textContent,/PRIVATE_/);
 await update();assert.equal(section(),s);assert.equal(reads(),1);
 enter(s,token);btn('Compare retained checkpoint',s).click();await wait(()=>status(s).textContent.startsWith('Match:'),'comparison');assert.equal(output(s).value,'');
 enter(s,token.slice(0,-1)+(token.endsWith('0')?'1':'0'));btn('Compare retained checkpoint',s).click();await wait(()=>status(s).textContent.startsWith('Different:'),'mismatch');
 enter(s,'PRIVATE_INVALID');assert.equal(btn('Compare retained checkpoint',s).disabled,true);const n=reads();btn('Compare retained checkpoint',s).dispatchEvent(new window.Event('click',{bubbles:true}));assert.equal(reads(),n);
 // An edit invalidates an already-started comparison even if the new token
 // is syntactically valid and the old IPC arrives later.
 enter(s,token);hold=true;release=null;btn('Compare retained checkpoint',s).click();await wait(()=>release,'held comparison');enter(s,token.slice(0,-1)+(token.endsWith('0')?'1':'0'));release();hold=false;await new Promise(r=>setTimeout(r,20));assert.doesNotMatch(status(s).textContent,/^Match:/);
 forge={through:9999};btn('Create current audit checkpoint',s).click();await wait(()=>status(s).textContent.startsWith('Unavailable:'),'bad response');assert.equal(output(s).value,'');forge=null;
 hold=true;release=null;btn('Create current audit checkpoint',s).click();await wait(()=>release,'held output');const old=s,oldButton=btn('Create current audit checkpoint',old);finder();s=await wait(()=>section()!==old&&section(),'fresh same route');release();hold=false;assert.equal(old.isConnected,false);assert.equal(output(old).value,'');const after=reads();oldButton.dispatchEvent(new window.Event('click',{bubbles:true}));assert.equal(reads(),after);assert.equal(output(s).value,'');
 // A direct map marker changes the route without the usual panel-open
 // handler. The selected-world checkpoint must be cleared, not left stale.
 const mapOther=await wait(()=>document.querySelector('#mall-map [data-district="nexus"]'),'map marker');
 enter(s,token);const mapOld=s,mapButton=btn('Compare retained checkpoint',mapOld),mapReads=reads();mapOther.dispatchEvent(new window.Event('click',{bubbles:true}));await wait(()=>!section(),'map route closed desk');assert.equal(input(mapOld).value,'');mapButton.dispatchEvent(new window.Event('click',{bubbles:true}));assert.equal(reads(),mapReads);
 s=await launch();enter(s,token);const modeOld=s;document.getElementById('map-toggle').click();await wait(()=>!section(),'view mode closed desk');assert.equal(input(modeOld).value,'');document.getElementById('map-toggle').click();s=await launch();
 // Opening Finder without routing scrubs token and blocks actual callback.
 enter(s,token);document.getElementById('finder-open').click();assert.equal(input(s).value,'');const held=reads();btn('Create current audit checkpoint',s).dispatchEvent(new window.Event('click',{bubbles:true}));assert.equal(reads(),held);dialog.close();dialog.dispatchEvent(new window.Event('close'));
 for(let i=0;i<2;i++){
   s=await launch();enter(s,token);pauseHold=true;pauseRelease=null;const stale=s,staleButton=btn('Compare retained checkpoint',stale);document.getElementById('stop').click();await wait(()=>pauseRelease,'held pause acknowledgement');
   assert.equal(input(stale).value,'');assert.equal(staleButton.disabled,true);const count=reads();staleButton.dispatchEvent(new window.Event('click',{bubbles:true}));assert.equal(reads(),count);pauseRelease();pauseHold=false;await wait(()=>document.getElementById('notice').textContent.includes(i?'Dispatch stopped':'Dispatch resumed'),'pause completed');staleButton.dispatchEvent(new window.Event('click',{bubbles:true}));assert.equal(reads(),count);
 }
 s=await launch();hold=true;release=null;btn('Create current audit checkpoint',s).click();await wait(()=>release,'held world read');f.move(f.b);await update();release();hold=false;await new Promise(r=>setTimeout(r,20));assert.equal(section(),null);assert.equal(output(s).value,'');
});
