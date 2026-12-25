import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {HarnessHub} from '../src/harness/desktop.js';
import {supported,captureWorkspaceInventory} from '../src/harness/workspace-inventory.js';
import {tempDir} from './tempdir.js';
const content='# Literal test\n<img src=x onerror="not executed">\n';
function fixture(){
 const world={id:'A',root:tempDir('workspace-preview-'),paused:true},hub=new HarnessHub(),api=hub.actions(()=>world);
 const p=api.harnessProjectCreate({name:'Selected fixture'}),q=api.harnessProjectCreate({name:'Other fixture'}),h=hub.worlds.get(world.id).harness;
 const root=h.project(p.id).workspace,other=h.project(q.id).workspace;
 const write=(name,data)=>fs.writeFileSync(path.join(root,name),data);
 write('README.md',content);write('notes.txt','local notes');write('other.html','never preview');write('oversize.md','x'.repeat(32769));
 write('credential.txt','password: not for display');write('bad.txt',Buffer.from([0xff]));write('bom.txt',Buffer.from([0xef,0xbb,0xbf,0x78]));
 write('zero-byte.txt',Buffer.from([0x61,0,0x62]));write('unsafe.txt','password=synthetic-hidden');write('direction.txt','a\u202eb');
 fs.mkdirSync(path.join(root,'docs'));write('docs/guide.md','nested actual document');
 fs.writeFileSync(path.join(other,'FOREIGN.md'),'private other project');
 const scope=()=>api.harnessEngineeringEvidenceList();
 const read=(id=p.id)=>{const s=scope();return api.harnessWorkspaceInventory(s.worldId,s.scope,id);};
 const preview=(r,name)=>api.harnessWorkspacePreview(r.worldId,r.scope,{ticket:r.previewTicket,index:r.entries.findIndex(e=>e.path===name)});
 return {world,hub,api,p,q,h,root,other,write,read,preview,close:()=>hub.closeAll()};
}
test('actual one-use selected file preview: no content opens on inventory, exact visible index, bounded literal text',{skip:!supported()},()=>{
 const f=fixture();try{
  const original=fs.openSync,opens=[];fs.openSync=function(p,flags,...args){if(/^\/proc\/self\/fd\/\d+$/.test(String(p)))opens.push(flags);return original.call(fs,p,flags,...args);};
  let r;
  try{r=f.read();assert.equal(opens.length,0,'metadata inventory no content open');
   assert.ok(r.previewable.includes(r.entries.findIndex(e=>e.path==='README.md')));
   for(const name of ['credential.txt','other.html','oversize.md'])assert.ok(!r.previewable.includes(r.entries.findIndex(e=>e.path===name)));
   assert.throws(()=>f.api.harnessWorkspacePreview(r.worldId,r.scope,{ticket:r.previewTicket,index:0,path:'../outside'}));
   const out=f.preview(r,'README.md');assert.equal(out.text,content);assert.equal(out.bytes,Buffer.byteLength(content));assert.equal(out.path,'README.md');assert.equal(opens.length,1);assert.equal(opens[0]&0o10000000,0);
   assert.throws(()=>f.preview(r,'notes.txt'),'one use');
  }finally{fs.openSync=original;}
  const newR=f.read();assert.throws(()=>f.preview(r,'README.md'));assert.equal(f.preview(newR,'docs/guide.md').text,'nested actual document');
  for(const name of ['bad.txt','bom.txt','zero-byte.txt','unsafe.txt','direction.txt']){const r=f.read();assert.throws(()=>f.preview(r,name),/preview unavailable/);assert.throws(()=>f.preview(r,'README.md'));}
  const wrong=f.read();assert.throws(()=>f.preview(wrong,'other.html'));assert.throws(()=>f.preview(wrong,'README.md'));
  assert.equal(f.h.tasks().length,0);assert.equal(f.h.approvals().length,0);
 }finally{f.close();}
});
test('actual selected identity changed before or during read, links and foreign workspace root refuse; no credential disclosure',{skip:!supported()},()=>{
 const f=fixture();try{
  let r=f.read();const file=path.join(f.root,'README.md');
  fs.renameSync(file,file+'.old');f.write('README.md','changed');assert.throws(()=>f.preview(r,'README.md'),/preview unavailable/);
  fs.unlinkSync(file);fs.renameSync(file+'.old',file);
  r=f.read();fs.renameSync(file,file+'.old');fs.symlinkSync(path.join(f.other,'FOREIGN.md'),file);assert.throws(()=>f.preview(r,'README.md'));fs.unlinkSync(file);fs.renameSync(file+'.old',file);
  r=f.read();fs.linkSync(file,path.join(f.root,'linked.md'));assert.throws(()=>f.preview(r,'README.md'));fs.unlinkSync(path.join(f.root,'linked.md'));
  r=f.read();f.write('README.md',content.replace('test','edit'));assert.throws(()=>f.preview(r,'README.md'));f.write('README.md',content);
  r=f.read();const originalOpen=fs.openSync,originalRead=fs.readSync;let selectedFd=null,changed=false;
  fs.openSync=function(p,flags,...args){const fd=originalOpen.call(fs,p,flags,...args);if(/^\/proc\/self\/fd\/\d+$/.test(String(p))&&(flags&0o10000000)===0)selectedFd=fd;return fd;};
  fs.readSync=function(fd,...args){const n=originalRead.call(fs,fd,...args);if(fd===selectedFd&&!changed){changed=true;f.write('README.md',content.replace('test','edit'));}return n;};
  try{assert.throws(()=>f.preview(r,'README.md'));assert.equal(changed,true);}finally{fs.openSync=originalOpen;fs.readSync=originalRead;}
  f.write('README.md',content);r=f.read();
  const old=f.root+'-prior';fs.renameSync(f.root,old);fs.renameSync(f.other,f.root);
  try{assert.throws(()=>f.preview(r,'README.md'));}finally{fs.renameSync(f.root,f.other);fs.renameSync(old,f.root);}
 }finally{f.close();}
});
test('scope/cancel/clear, native elapsed deadline and actual Harness close revoke exact metadata lease',{skip:!supported()},()=>{
 const f=fixture();try{
  let r=f.read();assert.throws(()=>f.api.harnessWorkspacePreview('B',r.scope,{ticket:r.previewTicket,index:r.previewable[0]}));
  assert.equal(f.api.harnessWorkspacePreviewCancel(r.worldId,r.scope,'00000000-0000-4000-8000-000000000000'),false);
  assert.equal(f.api.harnessWorkspacePreviewCancel(r.worldId,r.scope,r.previewTicket),true);assert.throws(()=>f.preview(r,'README.md'));
  r=f.read();f.hub.clearAdvisory();assert.throws(()=>f.preview(r,'README.md'));
  r=f.read();const clock=process.hrtime.bigint;const before=clock();process.hrtime.bigint=()=>before+31000000000n;
  try{assert.throws(()=>f.preview(r,'README.md'));}finally{process.hrtime.bigint=clock;}
  assert.throws(()=>f.preview(r,'README.md'));
  // Direct trusted source lease cannot survive ordinary Harness close either.
  const originalOpen=fs.openSync,fds=[];fs.openSync=function(target,flags,...args){const fd=originalOpen.call(fs,target,flags,...args);if(typeof flags==='number'&&(flags&0o10000000))fds.push(fd);return fd;};
  let captured;try{captured=captureWorkspaceInventory(f.h,f.p.id);}finally{fs.openSync=originalOpen;}
  assert.ok(captured.lease);const retained=fds.filter(fd=>{try{fs.fstatSync(fd);return true;}catch{return false;}});
  assert.ok(retained.length>0);f.hub.close(f.world.id);assert.throws(()=>captured.lease.read(captured.lease.indices[0],()=>true));captured.lease.close();
  for(const fd of retained)assert.throws(()=>fs.fstatSync(fd),e=>e.code==='EBADF');

 }finally{f.close();}
});
test('bounded process preview leases and synthetic native expiry callback release metadata descriptors without content',{skip:!supported()},()=>{
 const f=fixture(),leases=[];try{
  for(let i=0;i<4;i++){const r=captureWorkspaceInventory(f.h,f.p.id);assert.ok(r.lease);leases.push(r.lease);}
  assert.equal(captureWorkspaceInventory(f.h,f.p.id).lease,null,'fifth concurrent lease is metadata only');
  leases.shift().close();
  const originalTimer=globalThis.setTimeout;let expire;
  globalThis.setTimeout=(fn,ms,...args)=>{if(ms===30000){expire=fn;return {unref(){}};}return originalTimer(fn,ms,...args);};
  let timed;try{timed=captureWorkspaceInventory(f.h,f.p.id);}finally{globalThis.setTimeout=originalTimer;}
  assert.ok(timed.lease);assert.equal(typeof expire,'function');expire();
  assert.throws(()=>timed.lease.read(timed.lease.indices[0],()=>true));timed.lease.close();
  const next=captureWorkspaceInventory(f.h,f.p.id);assert.ok(next.lease);next.lease.close();
 }finally{for(const l of leases)l.close();f.close();}
});
test('obsolete HarnessHub actions cannot issue a workspace lease after actions are reinitialized',{skip:!supported()},()=>{
 const f=fixture();try{
  const r=f.read(),fresh=f.hub.actions(()=>f.world),scope=fresh.harnessEngineeringEvidenceList();
  const current=fresh.harnessWorkspaceInventory(scope.worldId,scope.scope,f.p.id);
  assert.throws(()=>f.api.harnessWorkspaceInventory(r.worldId,r.scope,f.p.id),'obsolete action cannot issue a new lease');
  assert.throws(()=>f.api.harnessWorkspacePreviewCancel(r.worldId,r.scope,r.previewTicket));
  assert.throws(()=>f.preview(r,'README.md'));
  const out=fresh.harnessWorkspacePreview(current.worldId,current.scope,{ticket:current.previewTicket,index:current.entries.findIndex(e=>e.path==='README.md')});
  assert.equal(out.text,content);
 }finally{f.close();}
});
test('actual Station explicit literal text, no automatic read, held project ABA/route and Stop clear',{skip:!supported()},async t=>{
 keepGlobals(t,'window','document');const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 const f=fixture();t.after(()=>f.close());let reads=0,hold=false,release,cancels=0,lastInventory=null,holdInventory=false,releaseInventory=null;
 window.mall={call:async(name,...args)=>{
  if(name==='summary')return {worldId:f.world.id,worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused:f.world.paused};
  if(name==='pause'){f.world.paused=args[0];if(args[0])f.hub.stopAll();return true;}
  if(name==='harnessWorkspaceInventory'){const r=f.api[name](...args);lastInventory=r;if(holdInventory)return new Promise(resolve=>releaseInventory=()=>resolve(r));return r;}
  if(name==='harnessWorkspacePreviewCancel'){cancels++;return f.api[name](...args);}
  if(name==='harnessWorkspacePreview'){reads++;const r=f.api[name](...args);if(hold)return new Promise(resolve=>release=()=>resolve(r));return r;}
  return f.api[name](...args);
 },scopedCall:async(scope,name,...args)=>{assert.equal(scope,f.world.id);return window.mall.call(name,...args);},onUpdate(){},onHarness(){}};
 f.world.paused=false;
 await import('../src/ui/app.mjs?workspace-preview-actual');
 const panel=document.getElementById('panel'),btn=name=>[...panel.querySelectorAll('button')].find(b=>b.textContent===name),literal=()=>panel.querySelector('[aria-label="Literal file text"]');
 const until=async(pred,msg)=>{for(let i=0;i<400;i++){if(pred())return;await new Promise(r=>setTimeout(r,5));}assert.fail(msg+' '+panel.textContent);};
 async function open(){
  await until(()=>document.querySelector('[data-district="engineering"]'),'map');
  document.querySelector('#district-strip [data-district="engineering"]').click();btn('Engineering Evidence').click();
  await until(()=>btn('Open Engineering Evidence'),'panel');btn('Open Engineering Evidence').click();await until(()=>btn('Read safe workspace inventory'),'roster');
 }
 function choose(id){const select=panel.querySelector('[aria-label="Engineering evidence project"]');select.querySelector('option[selected]')?.removeAttribute('selected');select.querySelector('option[value="'+id+'"]').selected=true;select.dispatchEvent(new window.Event('change'));}
 async function scan(){choose(f.p.id);btn('Read safe workspace inventory').click();await until(()=>btn('Preview README.md as text')&&!btn('Preview README.md as text').disabled,'eligible selected row');}
 await open();await scan();assert.equal(reads,0);assert.equal(literal(),null);assert.equal(btn('Preview other.html as text'),undefined);
 btn('Preview README.md as text').click();await until(()=>literal(),'literal actual');assert.equal(literal().textContent,content);assert.equal(literal().querySelector('img'),null);assert.equal(reads,1);
 btn('Clear text preview').click();assert.equal(literal(),null);
 await scan();hold=true;release=null;btn('Preview README.md as text').click();await until(()=>release,'held preview');
 choose(f.q.id);choose(f.p.id);release();await until(()=>!btn('Read safe workspace inventory').disabled,'retired ABA');assert.equal(literal(),null);
 await scan();release=null;btn('Preview README.md as text').click();await until(()=>release,'held route preview');
 document.getElementById('desktop-open').click();await until(()=>panel.textContent.includes('Station desktop'),'detached');release();await new Promise(r=>setTimeout(r,20));assert.equal(literal(),null);
 hold=false;await open();await scan();
 const unconsumed=lastInventory,priorCancels=cancels;
 document.getElementById('desktop-open').click();
 await until(()=>panel.textContent.includes('Station desktop'),'normal unconsumed route departure');
 assert.equal(cancels,priorCancels+1,'ordinary route departure must cancel exact unconsumed ticket');
 assert.throws(()=>f.preview(unconsumed,'README.md'),'old detached inventory cannot be consumed');
 // An inventory response itself can be held after backend allocates the
 // lease. Detached post-IPC guard must cancel the precise returned ticket.
 await open();holdInventory=true;releaseInventory=null;choose(f.p.id);btn('Read safe workspace inventory').click();
 await until(()=>releaseInventory,'held inventory response');const heldInventory=lastInventory,beforeHeldCancel=cancels;
 document.getElementById('desktop-open').click();releaseInventory();
 await until(()=>cancels===beforeHeldCancel+1,'held stale inventory ticket cancelled');
 assert.throws(()=>f.preview(heldInventory,'README.md'),'held detached inventory cannot be consumed');
 // Old delayed ticket cancellation must not cancel a newer scan in a new
 // mounted Engineering pane of the same world.
 await open();releaseInventory=null;choose(f.p.id);btn('Read safe workspace inventory').click();
 await until(()=>releaseInventory,'second held inventory');const late=releaseInventory,oldRecord=lastInventory;
 document.getElementById('desktop-open').click();holdInventory=false;await open();await scan();
 const fresh=lastInventory,beforeLateCancel=cancels;assert.notEqual(fresh.previewTicket,oldRecord.previewTicket);
 late();await until(()=>cancels===beforeLateCancel+1,'old exact ticket cancelled only');
 btn('Preview README.md as text').click();await until(()=>literal(),'newer ticket unaffected by old cancellation');assert.equal(literal().textContent,content);
 btn('Clear text preview').click();
 await open();await scan();btn('Preview README.md as text').click();await until(()=>literal(),'rendered preview before route');
 const priorPre=literal(),priorView=panel.querySelector('[aria-label="Selected literal text preview"]');
 document.getElementById('desktop-open').click();assert.equal(priorPre.textContent,'','detached former text node is scrubbed immediately');assert.doesNotMatch(priorView.textContent,/README.md/);
 await open();await scan();btn('Preview README.md as text').click();await until(()=>literal(),'explicit preview before Stop');
 document.getElementById('stop').click();assert.equal(literal(),null);assert.equal(reads,6);
});
