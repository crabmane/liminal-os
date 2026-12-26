import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {HarnessHub} from '../src/harness/desktop.js';
import {Harness} from '../src/harness/index.js';
import {supported} from '../src/harness/workspace-inventory.js';
import {search,selectedSnippets} from '../src/harness/curtain-retrieval.js';
import {Multiverse} from '../src/core/multiverse.js';
import {exportBackup,restoreBackup} from '../src/core/backup.js';
import {tempDir} from './tempdir.js';
const source='  zephyrunique literal reviewed document.\r\nSecond line.\r\n',body='zephyrunique literal reviewed document.\nSecond line.';
const digest=t=>createHash('sha256').update(t,'utf8').digest('hex');
function fixture(root=tempDir('workspace-memory-')){
 const world={id:'A',root,paused:true},hub=new HarnessHub(),api=hub.actions(()=>world);
 const p=api.harnessProjectCreate({name:'Selected'}),q=api.harnessProjectCreate({name:'Other'}),a=api.harnessAgentCreate({name:'Reviewer',profession:'Archivist',provider:{kind:'scripted'}});
 const h=hub.worlds.get(world.id).harness,file=path.join(h.project(p.id).workspace,'README.md');fs.writeFileSync(file,source);
 const scope=()=>api.harnessEngineeringEvidenceList();
 const preview=()=>{const s=scope(),r=api.harnessWorkspaceInventory(s.worldId,s.scope,p.id);return api.harnessWorkspacePreview(s.worldId,s.scope,{ticket:r.previewTicket,index:r.entries.findIndex(e=>e.path==='README.md')});};
 const review=v=>api.harnessWorkspaceMemoryReview(v.worldId,v.scope,v.saveTicket);
 const save=r=>api.harnessWorkspaceMemorySave(r.worldId,r.scope,{saveTicket:r.saveTicket,receipt:r.receipt});
 return {world,hub,api,p,q,a,h,file,preview,review,save,close:()=>hub.closeAll()};
}
test('actual explicit preview→review→one local Memory save, exact raw/stored digest and all agent/semantic retrieval excluded',{skip:!supported()},()=>{
 const f=fixture();try{
  const v=f.preview();assert.equal(v.text,source);assert.equal(v.sourceSha256,digest(source));assert.ok(v.saveTicket);
  assert.equal(f.h.memory.count(),0);
  assert.throws(()=>f.api.harnessWorkspaceMemorySave(v.worldId,v.scope,{saveTicket:v.saveTicket,receipt:randomUUID()}));
  const review=f.review(v);assert.equal(review.body,body);assert.equal(review.sourceSha256,digest(source));assert.equal(review.bodySha256,digest(body));assert.equal(f.h.memory.count(),0);
  assert.throws(()=>f.api.harnessWorkspaceMemorySave(v.worldId,v.scope,{saveTicket:v.saveTicket,receipt:review.receipt,body:'tampered'}));
  const saved=f.save(review);assert.equal(saved.status,'saved');assert.equal(f.h.memory.count(),1);assert.throws(()=>f.save(review));
  const m=f.h.memory.get(saved.memoryId);assert.equal(m.scope,'project');assert.equal(m.ownerId,f.p.id);assert.equal(m.body,body);assert.equal(m.source,'document');assert.match(m.sourceRef,new RegExp(digest(source)+'/'+digest(body)+'/README.md$'));
  assert.equal(f.h.memory.history(m.id)[0].citation.status,'workspace-original-body-match');
  assert.deepEqual(f.h.memory.recall(f.a.id,f.p.id,'zephyrunique'),[]);
  assert.equal(f.h.memory.context(f.a.id,f.p.id,'zephyrunique'),null);
  assert.equal(f.h.memory.tool('recall',{query:'zephyrunique'},{agentId:f.a.id,projectId:f.p.id}),'No memory you can see matches that.');
  assert.equal(f.h.memory.enterpriseContext(f.a.id,f.p.id,'zephyrunique'),null);
  assert.deepEqual(f.h.memory.enterpriseRecall(f.a.id,f.p.id,'zephyrunique',{privateReview:true}),[]);
  assert.deepEqual(search(f.h,{projectId:f.p.id,query:'zephyrunique'}).records,[]);
  const citation=f.h.memory.history(m.id)[0].citation;
  assert.throws(()=>selectedSnippets(f.h,{projectId:f.p.id,query:'zephyrunique'},[{id:m.id,version:1,sha256:citation.sha256}]));
  assert.throws(()=>f.h.memory.create({scope:'project',ownerId:f.p.id,title:'Forgery',body,source:'document',sourceRef:m.sourceRef}),/owner review/);
  assert.throws(()=>f.h.memory.ingest({scope:'project',ownerId:f.p.id,name:'workspace-reviewed/forged',text:body}),/owner review/);
  const imported=f.h.memory.import({format:'liminal-memory/1',memories:[{id:randomUUID(),scope:'project',ownerName:'Selected',title:'Imported',body,source:'document',sourceRef:m.sourceRef,version:1}]});
  assert.equal(imported.added,1);const rows=f.h.memory.list({scope:'project',ownerId:f.p.id,q:'zephyrunique'}).memories;
  // Actual owner-visible list/search is retained, but an imported reference
  // cannot claim verified local preview or enter the agent/semantic paths.
  assert.equal(rows.length,2);assert.equal(rows.find(x=>x.source==='import').sourceRef,'workspace-reviewed/imported');
  assert.deepEqual(f.h.memory.recall(f.a.id,f.p.id,'zephyrunique'),[]);assert.deepEqual(search(f.h,{projectId:f.p.id,query:'zephyrunique'}).records,[]);
  assert.equal(f.h.memory.consolidate().removed,0);
  f.h.memory.update(m.id,{body:'zephyrunique edited'});assert.equal(f.h.memory.history(m.id)[0].citation.status,'workspace-edited');assert.equal(f.h.memory.history(m.id)[1].citation.status,'workspace-original-body-match');
  assert.deepEqual(f.h.memory.recall(f.a.id,f.p.id,'zephyrunique'),[]);assert.equal(f.h.tasks().length,0);assert.equal(f.h.approvals().length,0);
 }finally{f.close();}
});
test('actual save changed source, stale/retry/foreign scope and post-create mutation roll back exact Memory write',{skip:!supported()},()=>{
 const f=fixture();try{
  let r=f.review(f.preview());fs.writeFileSync(f.file,source.replace('literal','altered'));assert.throws(()=>f.save(r));assert.equal(f.h.memory.count(),0);assert.throws(()=>f.save(r));fs.writeFileSync(f.file,source);
  r=f.review(f.preview());assert.throws(()=>f.api.harnessWorkspaceMemorySave('B',r.scope,{saveTicket:r.saveTicket,receipt:r.receipt}));f.hub.clearAdvisory();assert.throws(()=>f.save(r));assert.equal(f.h.memory.count(),0);
  r=f.review(f.preview());const original=f.h.memory.create;let called=false;
  f.h.memory.create=function(...args){const result=original.apply(this,args);called=true;fs.writeFileSync(f.file,source.replace('literal','altered'));return result;};
  try{assert.throws(()=>f.save(r));assert.equal(called,true);assert.equal(f.h.memory.count(),0);}finally{f.h.memory.create=original;}
  fs.writeFileSync(f.file,source);r=f.review(f.preview());f.hub.actions(()=>f.world);assert.throws(()=>f.save(r));assert.equal(f.h.memory.count(),0);
 }finally{f.close();}
});
test('actual verified backup restore keeps recorded provenance and owner-only quarantine, no workspace file truth claim',{skip:!supported()},()=>{
 const parent=tempDir('workspace-memory-backup-'),worlds=new Multiverse(path.join(parent,'source')),f=fixture(worlds.active.root);
 try{
  const saved=f.save(f.review(f.preview())),original=f.h.memory.get(saved.memoryId);
  const backup=exportBackup(worlds.active,parent),file=path.join(backup.folder,'harness','harness.db'),bytes=fs.readFileSync(file);
  const restored=new Harness(path.join(restoreBackup(backup.folder,path.join(parent,'restored')),'harness'));
  try{
   const m=restored.memory.get(saved.memoryId);assert.equal(m.body,original.body);assert.equal(m.sourceRef,original.sourceRef);assert.equal(restored.memory.history(m.id)[0].citation.status,'workspace-original-body-match');
   assert.deepEqual(restored.memory.recall(f.a.id,f.p.id,'zephyrunique'),[]);assert.deepEqual(search(restored,{projectId:f.p.id,query:'zephyrunique'}).records,[]);
   assert.equal(restored.tasks().length,0);assert.equal(fs.existsSync(path.join(restored.project(f.p.id).workspace,'README.md')),false);
  }finally{restored.close();}
  assert.deepEqual(fs.readFileSync(file),bytes);
 }finally{f.close();worlds.close();}
});
