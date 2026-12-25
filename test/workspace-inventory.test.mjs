import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {HarnessHub} from '../src/harness/desktop.js';
import {workspaceInventory,supported} from '../src/harness/workspace-inventory.js';
import {tempDir} from './tempdir.js';
function fixture(){
 const world={id:'A',root:tempDir('inventory-world-'),paused:true},hub=new HarnessHub(),api=hub.actions(()=>world);
 const p=api.harnessProjectCreate({name:'Selected fixture'}),q=api.harnessProjectCreate({name:'Other fixture'}),h=hub.worlds.get(world.id).harness;
 const root=h.project(p.id).workspace,other=h.project(q.id).workspace;
 fs.writeFileSync(path.join(root,'README.md'),'PRIVATE_CONTENT_DO_NOT_READ');fs.mkdirSync(path.join(root,'docs'));fs.writeFileSync(path.join(root,'docs','guide.md'),'private body');
 fs.mkdirSync(path.join(root,'docs','deep'));fs.writeFileSync(path.join(root,'docs','deep','never.md'),'no');
 fs.writeFileSync(path.join(root,'.env'),'secret');fs.writeFileSync(path.join(root,'credentials.json'),'secret');fs.writeFileSync(path.join(root,'unsupported.bin'),'data');
 fs.writeFileSync(path.join(other,'OTHER.md'),'private other project');
 return {world,hub,api,p,q,h,root,other,close:()=>hub.closeAll()};
}
test('actual Linux anchored metadata only, selected project, hidden/credential/symlink/hardlink/special and deep files excluded',{skip:!supported()},()=>{
 const f=fixture();try{
  fs.symlinkSync(path.join(f.other,'OTHER.md'),path.join(f.root,'alias.md'));fs.symlinkSync(f.other,path.join(f.root,'otherfolder'));
  fs.linkSync(path.join(f.other,'OTHER.md'),path.join(f.root,'hard.md'));
  execFileSync('mkfifo',[path.join(f.root,'pipe.md')]);
  const originalOpen=fs.openSync,originalRead=fs.readSync;let reads=0;
  const info=new Set();
  fs.openSync=function(target,flags,...args){
   const name=String(target),fd=originalOpen.call(fs,target,flags,...args);
   if(name.startsWith('/proc/self/fdinfo/'))info.add(fd);
   else if(name.startsWith('/proc/self/fd/')||name===f.h.folder)assert.ok((flags&0o10000000)!==0,'workspace metadata descriptor only');
   return fd;
  };
  fs.readSync=function(fd,...args){assert.ok(info.has(fd),'only own fdinfo metadata read');reads++;return originalRead.call(fs,fd,...args);};
  let r;
  try{r=workspaceInventory(f.h,f.p.id);}finally{fs.openSync=originalOpen;fs.readSync=originalRead;}
  assert.ok(reads>0);assert.deepEqual(r.entries,[{path:'README.md',kind:'file',bytes:Buffer.byteLength('PRIVATE_CONTENT_DO_NOT_READ')},{path:'docs',kind:'directory',bytes:null},{path:'docs/deep',kind:'directory',bytes:null},{path:'docs/guide.md',kind:'file',bytes:Buffer.byteLength('private body')}]);
  assert.equal(r.omitted,true);assert.equal(r.depthLimited,true);assert.doesNotMatch(JSON.stringify(r),/PRIVATE_CONTENT|OTHER|alias|hard\.md|credentials|pipe.md|\.env|never|\/workspace\//);
  const roster=f.api.harnessEngineeringEvidenceList(),result=f.api.harnessWorkspaceInventory(roster.worldId,roster.scope,f.p.id);assert.deepEqual(result.entries,r.entries);
  assert.throws(()=>f.api.harnessWorkspaceInventory('B',roster.scope,f.p.id));assert.throws(()=>f.api.harnessWorkspaceInventory(roster.worldId,roster.scope,'../outside'));
  assert.equal(f.h.tasks().length,0);assert.equal(f.h.approvals().length,0);
  f.hub.close(f.world.id);assert.throws(()=>f.api.harnessWorkspaceInventory(roster.worldId,roster.scope,f.p.id));assert.equal(f.hub.worlds.size,0);
 }finally{f.close();}
});
test('bounded stream examination includes excluded names; root/child symlink replacement and changed file refuse safely',{skip:!supported()},()=>{
 const f=fixture();try{
  for(let i=0;i<230;i++)fs.writeFileSync(path.join(f.root,'report-'+i+'.md'),'x');
  const bounded=workspaceInventory(f.h,f.p.id);assert.equal(bounded.truncated,true);assert.ok(bounded.entries.length<=200);
  // A separate small project ensures deterministic race-target selection.
  fs.writeFileSync(path.join(f.other,'race.md'),'first');
  const original=fs.openSync;let swapped=false;
  fs.openSync=function(target,flags,...args){
   if(!swapped&&String(target).endsWith('/race.md')){
    swapped=true;fs.renameSync(path.join(f.other,'race.md'),path.join(f.other,'prior.md'));fs.writeFileSync(path.join(f.other,'race.md'),'changed');
   }
   return original.call(fs,target,flags,...args);
  };
  try{assert.throws(()=>workspaceInventory(f.h,f.q.id),/inventory unavailable/);assert.equal(swapped,true);}finally{fs.openSync=original;}
  const originalDir=fs.opendirSync;let late=false;
  fs.opendirSync=function(...args){const dir=originalDir.apply(fs,args),close=dir.closeSync.bind(dir);dir.closeSync=()=>{close();if(!late){late=true;fs.renameSync(path.join(f.other,'race.md'),path.join(f.other,'late.md'));}};return dir;};
  try{assert.throws(()=>workspaceInventory(f.h,f.q.id),/inventory unavailable/);assert.equal(late,true);}finally{fs.opendirSync=originalDir;}
  const old=f.root+'-old';fs.renameSync(f.root,old);fs.symlinkSync(f.other,f.root);
  assert.throws(()=>workspaceInventory(f.h,f.p.id),/inventory unavailable/);
 }finally{f.close();}
});
test('simulated changed mount ID refuses exact metadata descriptor with no disclosure',{skip:!supported()},()=>{
 const f=fixture();try{
  const originalRead=fs.readSync,originalOpen=fs.openSync,info=new Set();let changed=false;
  fs.openSync=function(target,...args){const fd=originalOpen.call(fs,target,...args);if(String(target).startsWith('/proc/self/fdinfo/'))info.add(fd);return fd;};
  fs.readSync=function(fd,buffer,...args){const n=originalRead.call(fs,fd,buffer,...args);
   if(info.has(fd)&&!changed&&buffer.subarray(0,n).toString().includes('mnt_id:')){changed=true;const text=buffer.subarray(0,n).toString().replace(/mnt_id:\s*\d+/,'mnt_id: 999999');buffer.fill(0);buffer.write(text);return Buffer.byteLength(text);}
   return n;
  };
  try{assert.throws(()=>workspaceInventory(f.h,f.p.id),/inventory unavailable/);assert.equal(changed,true);}finally{fs.openSync=originalOpen;fs.readSync=originalRead;}
 }finally{f.close();}
});
test('actual Station Engineering project shelves explicit read, selected project, held selection and detached route refusal',{skip:!supported()},async t=>{
 keepGlobals(t,'window','document');const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 const f=fixture();t.after(()=>f.close());let reads=0,hold=false,release;
 window.mall={call:async(name,...args)=>{
  if(name==='summary')return {worldId:f.world.id,worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused:true};
  if(name==='harnessWorkspaceInventory'){reads++;const r=f.api[name](...args);if(hold)return new Promise(resolve=>release=()=>resolve(r));return r;}
  return f.api[name](...args);
 },onUpdate(){},onHarness(){}};
 await import('../src/ui/app.mjs?actual-workspace-inventory');
 const panel=document.getElementById('panel'),btn=name=>[...panel.querySelectorAll('button')].find(b=>b.textContent===name);
 const until=async(pred,msg)=>{for(let i=0;i<400;i++){if(pred())return;await new Promise(r=>setTimeout(r,5));}assert.fail(msg+' '+panel.textContent);};
 await until(()=>document.querySelector('[data-district="engineering"]'),'physical engineering');document.querySelector('#district-strip [data-district="engineering"]').click();btn('Engineering Evidence').click();
 await until(()=>btn('Open Engineering Evidence'),'evidence');assert.equal(reads,0);btn('Open Engineering Evidence').click();await until(()=>btn('Read safe workspace inventory'),'project roster');assert.equal(reads,0);
 const select=panel.querySelector('[aria-label="Engineering evidence project"]'),choose=id=>{select.querySelector('option[selected]')?.removeAttribute('selected');select.querySelector('option[value="'+id+'"]').selected=true;select.dispatchEvent(new window.Event('change'));};
 choose(f.p.id);btn('Read safe workspace inventory').click();await until(()=>panel.textContent.includes('README.md'),'actual inventory');
 assert.doesNotMatch(panel.textContent,/PRIVATE_CONTENT|OTHER.md|credentials.json|\.env|never.md/);
 hold=true;release=null;btn('Read safe workspace inventory').click();await until(()=>release,'held selection read');
 choose(f.q.id);release();await until(()=>!btn('Read safe workspace inventory').disabled,'selection retired');assert.doesNotMatch(panel.textContent,/README.md/);
 release=null;btn('Read safe workspace inventory').click();await until(()=>release,'held route read');document.getElementById('desktop-open').click();await until(()=>panel.textContent.includes('Station desktop'),'detached');release();await new Promise(r=>setTimeout(r,20));assert.doesNotMatch(panel.textContent,/OTHER.md/);assert.equal(reads,3);
});
test('pre-read foreign regular Harness root, workspace root or same-slug project swap never discloses foreign path',{skip:!supported()},()=>{
 for(const level of ['harness','workspaces','project']){
  const f=fixture(),foreignWorld={id:'foreign',root:tempDir('inventory-foreign-'),paused:true},foreignHub=new HarnessHub(),foreignApi=foreignHub.actions(()=>foreignWorld);
  try{
   const q=foreignApi.harnessProjectCreate({name:'Selected fixture'}),foreign=foreignHub.worlds.get(foreignWorld.id).harness;
   fs.writeFileSync(path.join(foreign.project(q.id).workspace,'FOREIGN_WORLD.md'),'foreign');
   // Both real DBs opened, same slug, then the foreign regular directory is
   // installed at the original selected path before inventory begins.
   const [old,replacement]=level==='harness'?[f.h.folder,foreign.folder]:level==='workspaces'?[f.h.workspaces,foreign.workspaces]:[f.root,foreign.project(q.id).workspace];
   fs.renameSync(old,old+'-prior');fs.renameSync(replacement,old);
   assert.throws(()=>workspaceInventory(f.h,f.p.id),/inventory unavailable/,level);
  }finally{
   // Restore disposable paths before SQLite shutdown; no actual user data.
   const foreign=foreignHub.worlds.get(foreignWorld.id)?.harness;
   const [old,replacement]=level==='harness'?[f.h.folder,foreign.folder]:level==='workspaces'?[f.h.workspaces,foreign.workspaces]:[f.root,foreign?.project(foreign.projects()[0].id).workspace];
   if(fs.existsSync(old+'-prior')){fs.renameSync(old,replacement);fs.renameSync(old+'-prior',old);}
   foreignHub.closeAll();f.close();
  }
 }
});
test('actual opened DB pathname substitution is refused and trusted descriptor lifetime closes with Harness',{skip:!supported()},async()=>{
 const f=fixture(),{trusted}=await import('../src/harness/workspace-identity.js');
 const anchor=trusted(f.h,f.p.id),fds=[anchor.root.fd,anchor.db.fd,anchor.workspaces.fd,anchor.project.fd];
 const foreignWorld={id:'foreign-db',root:tempDir('inventory-foreign-db-'),paused:true},foreignHub=new HarnessHub(),foreignApi=foreignHub.actions(()=>foreignWorld);
 try{
  foreignApi.harnessProjectCreate({name:'Selected fixture'});const foreign=foreignHub.worlds.get(foreignWorld.id).harness;
  const db=path.join(f.h.folder,'harness.db'),other=path.join(foreign.folder,'harness.db');
  fs.renameSync(db,db+'-prior');fs.renameSync(other,db);
  try{assert.throws(()=>workspaceInventory(f.h,f.p.id),/inventory unavailable/);}finally{fs.renameSync(db,other);fs.renameSync(db+'-prior',db);}
 }finally{foreignHub.closeAll();f.close();}
 for(const fd of fds)assert.throws(()=>fs.fstatSync(fd),e=>e.code==='EBADF','retained anchor closed');
});
test('actual Harness failed constructor releases optional pre-open metadata anchors',{skip:!supported()},async()=>{
 const {Harness}=await import('../src/harness/index.js');
 const root=tempDir('inventory-invalid-db-');fs.writeFileSync(path.join(root,'harness.db'),'not a database');
 const original=fs.openSync,fds=[];
 fs.openSync=function(p,flags,...args){const fd=original.call(fs,p,flags,...args);if(typeof flags==='number'&&(flags&0o10000000))fds.push(fd);return fd;};
 try{assert.throws(()=>new Harness(root));}finally{fs.openSync=original;}
 assert.ok(fds.length>=2);for(const fd of fds)assert.throws(()=>fs.fstatSync(fd),e=>e.code==='EBADF','failed constructor released anchor');
});
test('process-wide optional anchor cap refuses unpinned projects without changing normal Harness creation/reopen',{skip:!supported()},async()=>{
 const {Harness}=await import('../src/harness/index.js'),{trusted}=await import('../src/harness/workspace-identity.js');
 const hs=[];try{
  const roots=Array.from({length:3},()=>tempDir('inventory-anchor-budget-'));
  for(const root of roots)hs.push(new Harness(root));
  const projects=hs.map(h=>Array.from({length:100},(_,i)=>h.createProject({name:'Project '+i})));
  assert.equal(hs[2].projects().length,100,'ordinary creation unaffected by anchor limit');
  assert.throws(()=>trusted(hs[2],projects[2].at(-1).id));
  const last=projects[2].at(-1);assert.throws(()=>workspaceInventory(hs[2],last.id),/inventory unavailable/);
  hs[0].close();hs[0]=null;
  assert.throws(()=>workspaceInventory(hs[2],last.id),/inventory unavailable/,'no late on-read recapture');
  hs[2].close();hs[2]=new Harness(roots[2]);assert.equal(hs[2].projects().length,100);
  assert.deepEqual(workspaceInventory(hs[2],last.id).entries,[],'actual trusted reopen may pin the current canonical project');
 }finally{for(const h of hs)h?.close();}
});
