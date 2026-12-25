import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {HarnessHub} from '../src/harness/desktop.js';
function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'archivist-state-'));
 const hub=new HarnessHub({chat:async()=>assert.fail('No inference')});
 t.after(()=>{hub.closeAll();fs.rmSync(root,{recursive:true,force:true});});
 let world='one';for(const id of ['one','two'])fs.mkdirSync(path.join(root,id));
 const api=hub.actions(()=>({id:world,root:path.join(root,world),paused:true}));
 function create(name){
  const project=api.harnessProjectCreate({name}),agent=api.harnessAgentCreate({name:name+' employee',provider:{kind:'scripted'}});
  const h=hub.worlds.get(world).harness;
  const task=(title,status)=>{const x=api.harnessTaskCreate({projectId:project.id,agentId:agent.id,title,goal:'private fixture goal'});if(status)h.setStatus(x.id,status,'private fixture reason');return x;};
  return {project,agent,h,task};
 }
 return {hub,api,create,world:()=>world,move:id=>{world=id;}};
}
test('actual SQLite status receipts are exact latest canonical evidence, not completion; malformed, transfer, stale scope and paused read only',t=>{
 const f=fixture(t);assert.match(f.api.harnessArchivistMemoryScopes().reason,/No runtime was started/);assert.throws(()=>f.api.harnessArchivistStateReceipts('one','fake','fake'));assert.equal(f.hub.worlds.size,0);
 const a=f.create('Project A'),b=f.create('Project B'),h=a.h;
 const agree=a.task('Agrees','done'),diff=a.task('Differs','failed'),missing=a.task('No state yet'),corrupt=a.task('Corrupt','waiting'),unknown=a.task('Unknown','running'),moved=b.task('Moved from B','approval');
 h.run('UPDATE tasks SET status=? WHERE id=?','waiting',diff.id);
 h.run('INSERT INTO events(at,type,task_id,data) VALUES(?,?,?,?)',1,'task.state',corrupt.id,'{"status":"waiting","status":"waiting"}');
 h.run('UPDATE tasks SET status=? WHERE id=?','bad raw status',unknown.id);
 h.run('UPDATE tasks SET project_id=? WHERE id=?',a.project.id,moved.id);
 const sibling=b.task('Sibling private title','running');
 const scope=f.api.harnessArchivistMemoryScopes(),read=p=>f.api.harnessArchivistStateReceipts(scope.worldId,scope.scope,p.id);
 const count=h.get('SELECT total_changes() n').n,events=h.events.list({limit:1000});
 const r=read(a.project),by=id=>r.tasks.find(x=>x.id===id);
 assert.equal(r.tasks.length,6);
 assert.equal(by(agree.id).classification,'states-agree');assert.equal(by(agree.id).receipt.state,'done');
 assert.equal(by(agree.id).receipt.id,h.get("SELECT id FROM events WHERE task_id=? AND type='task.state' ORDER BY id DESC LIMIT 1",agree.id).id);
 assert.equal(by(diff.id).classification,'states-differ');assert.equal(by(diff.id).state,'waiting');assert.equal(by(diff.id).receipt.state,'failed');
 assert.equal(by(missing.id).classification,'no-state-receipt');assert.equal(by(missing.id).receipt,null);
 assert.equal(by(corrupt.id).classification,'invalid-receipt');assert.equal(by(corrupt.id).receipt,null);
 assert.equal(by(unknown.id).classification,'row-state-unavailable');assert.equal(by(unknown.id).state,null);
 assert.equal(by(moved.id).classification,'states-agree');assert.ok(!read(b.project).tasks.some(x=>x.id===moved.id));
 assert.deepEqual(read(b.project).tasks.map(x=>x.id),[sibling.id]);assert.doesNotMatch(JSON.stringify(r),/private fixture|bad raw status|Sibling private title/);
 assert.equal(h.get('SELECT total_changes() n').n,count);assert.deepEqual(h.events.list({limit:1000}),events);
 f.move('two');const other=f.create('Other');assert.throws(()=>read(a.project));
 const next=f.api.harnessArchivistMemoryScopes();assert.throws(()=>f.api.harnessArchivistStateReceipts(next.worldId,next.scope,a.project.id));
 f.hub.close('two');assert.throws(()=>f.api.harnessArchivistStateReceipts(next.worldId,next.scope,other.project.id));
});
test('SQL caps task rows and rejects malformed receipt bytes without falling back to earlier valid receipt',t=>{
 const f=fixture(t),a=f.create('Bounded'),h=a.h;
 for(let i=0;i<51;i++)a.task('Row '+i,'waiting');
 const s=f.api.harnessArchivistMemoryScopes(),r=f.api.harnessArchivistStateReceipts(s.worldId,s.scope,a.project.id);
 assert.equal(r.tasks.length,50);assert.equal(r.capped,true);
 const id=r.tasks[0].id;h.run('INSERT INTO events(at,type,task_id,data) VALUES(?,?,?,?)',1,'task.state',id,'{"status":"waiting"}\0tail');
 const after=f.api.harnessArchivistStateReceipts(s.worldId,s.scope,a.project.id).tasks[0];
 assert.equal(after.id,id);assert.equal(after.classification,'invalid-receipt');assert.equal(after.receipt,null);
});
test('actual Curtain Archive route requires explicit project selection, shows receipt IDs, clears on transfer/delayed world switch',async t=>{
 keepGlobals(t,'window','document');const f=fixture(t),a=f.create('Project A'),b=f.create('Project B'),task=a.task('Selected task','approval');
 const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 let update,delay=false,release,holdRefresh=false,releaseRefresh,paused=true;const calls=[];
 const call=async(name,...args)=>{
  calls.push(name);if(name==='summary')return {worldId:f.world(),worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused};
  if(name==='harnessState'){if(holdRefresh)return new Promise(resolve=>releaseRefresh=()=>resolve({agents:[],tasks:[]}));return {agents:[],tasks:[]};}
  if(f.api[name]){const r=f.api[name](...args);if(delay&&name==='harnessArchivistStateReceipts')return new Promise(resolve=>release=()=>resolve(r));return r;}
  throw Error('Unavailable');
 };
 window.mall={call,scopedCall:(_w,...args)=>call(...args),onUpdate(fn){update=fn;},onHarness(){}};
 await import('../src/ui/app.mjs?archivist-state-receipts');
 const panel=document.getElementById('panel'),btn=label=>[...panel.querySelectorAll('button')].find(b=>b.textContent===label);
 const until=async fn=>{for(let i=0;i<400;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(panel.textContent);};
 (await until(()=>btn('Curtain Archive'))).click();await until(()=>btn('Choose project state receipts'));
 assert.equal(calls.includes('harnessArchivistStateReceipts'),false);btn('Choose project state receipts').click();const pick=await until(()=>panel.querySelector('[aria-label="Project for state receipt comparison"]'));
 assert.equal(btn('Compare stored states and receipts').disabled,true);
 const choose=id=>{for(const opt of pick.options)opt.removeAttribute('selected');[...pick.options].find(opt=>opt.value===id).selected=true;pick.dispatchEvent(new window.Event('change'));};
 choose(a.project.id);btn('Compare stored states and receipts').click();await until(()=>panel.textContent.includes('Selected task'));
 assert.match(panel.textContent,/Recorded states agree/);assert.match(panel.textContent,/Receipt #\d+/);assert.doesNotMatch(panel.textContent,/private fixture/);
 a.h.run('UPDATE tasks SET project_id=? WHERE id=?',b.project.id,task.id);btn('Compare stored states and receipts').click();await until(()=>panel.textContent.includes('No task rows in this bounded view.'));assert.doesNotMatch(panel.textContent,/Selected task/);
 choose(b.project.id);btn('Compare stored states and receipts').click();await until(()=>panel.textContent.includes('Selected task'));
 // A pause change accepts its summary before the next harnessState resolves.
 // Existing private title and receipt must be physically absent at that point.
 paused=false;holdRefresh=true;const pauseUpdate=update();await until(()=>releaseRefresh);
 assert.doesNotMatch(panel.textContent,/Selected task|Receipt #/);assert.equal(panel.querySelector('[aria-label="Archivist project state receipts"]'),null);
 holdRefresh=false;releaseRefresh();await pauseUpdate;releaseRefresh=null;
 (await until(()=>btn('Choose project state receipts'))).click();const freshPick=await until(()=>panel.querySelector('[aria-label="Project for state receipt comparison"]'));
 for(const opt of freshPick.options)opt.removeAttribute('selected');[...freshPick.options].find(opt=>opt.value===b.project.id).selected=true;freshPick.dispatchEvent(new window.Event('change'));
 btn('Compare stored states and receipts').click();await until(()=>panel.textContent.includes('Selected task'));
 // Actual held refresh after authoritative world switch, old result visible
 // before it starts. No new world is opened while the later promise waits.
 f.move('two');holdRefresh=true;const worldUpdate=update();await until(()=>releaseRefresh);
 assert.doesNotMatch(panel.textContent,/Selected task|Receipt #/);assert.equal(panel.querySelector('[aria-label="Archivist project state receipts"]'),null);
 holdRefresh=false;releaseRefresh();await worldUpdate;assert.equal(f.hub.worlds.size,1);
 // Late result from a previous world remains blocked as well.
 f.move('one');await update();(await until(()=>btn('Curtain Archive'))).click();(await until(()=>btn('Choose project state receipts'))).click();
 const latePick=await until(()=>panel.querySelector('[aria-label="Project for state receipt comparison"]'));
 for(const opt of latePick.options)opt.removeAttribute('selected');[...latePick.options].find(opt=>opt.value===b.project.id).selected=true;latePick.dispatchEvent(new window.Event('change'));
 delay=true;btn('Compare stored states and receipts').click();await until(()=>release);
 f.move('two');await update();release();await new Promise(r=>setTimeout(r,20));assert.doesNotMatch(panel.textContent,/Selected task/);assert.equal(f.hub.worlds.size,1);
});
test('actual SQLite original UTF-8 bytes: malformed and BOM rejected, canonical multibyte and genuine replacement char valid',t=>{
 const f=fixture(t),a=f.create('Byte evidence'),h=a.h;
 const bad=a.task('Invalid UTF8','waiting'),bom=a.task('BOM','waiting'),multi=a.task('Multibyte','waiting'),replacement=a.task('Genuine replacement','waiting');
 const insert=(row,bytes)=>h.run("INSERT INTO events(at,type,task_id,data) VALUES(?,? ,?,CAST(? AS TEXT))",1,'task.state',row.id,bytes);
 insert(bad,Buffer.concat([Buffer.from('{"status":"waiting","reason":"'),Buffer.from([0xff]),Buffer.from('"}')]));
 insert(bom,Buffer.concat([Buffer.from([0xef,0xbb,0xbf]),Buffer.from('{"status":"waiting"}')]));
 insert(multi,Buffer.from('{"status":"waiting","reason":"界é🌙"}','utf8'));
 insert(replacement,Buffer.from('{"status":"waiting","reason":"\ufffd"}','utf8'));
 const scope=f.api.harnessArchivistMemoryScopes(),n=h.get('SELECT total_changes() n').n;
 const r=f.api.harnessArchivistStateReceipts(scope.worldId,scope.scope,a.project.id);
 const by=id=>r.tasks.find(x=>x.id===id);
 for(const x of [bad,bom]){assert.equal(by(x.id).classification,'invalid-receipt');assert.equal(by(x.id).receipt,null);}
 for(const x of [multi,replacement]){assert.equal(by(x.id).classification,'states-agree');assert.equal(by(x.id).receipt.state,'waiting');}
 assert.doesNotMatch(JSON.stringify(r),/界|🌙|\ufffd|reason/);assert.equal(h.get('SELECT total_changes() n').n,n);
});
