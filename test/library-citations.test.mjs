import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';

const require = createRequire(import.meta.url);
const { HarnessHub } = require('../src/harness/desktop.js');
const { tempDir } = require('./tempdir.js');

const until = async (ok, label) => {
  for(let i=0;i<400;i++){const value=ok();if(value)return value;await new Promise(r=>setTimeout(r,5));}
  assert.fail(label);
};
const fingerprint=(id,v)=>createHash('sha256').update(JSON.stringify([id,v.version,v.title,v.body]),'utf8').digest('hex');
const expectedCitation=(memory,v,status,taskId=null)=>({
  format:'liminal-memory-citation/1',memoryId:memory.id,version:v.version,
  sha256:fingerprint(memory.id,v),origin:memory.source,status,taskId,
});

async function fixture(t) {
  const root=tempDir('liminal-library-');
  const hub=new HarnessHub();
  t.after(()=>hub.closeAll());
  const world={id:'library-world',root,paused:false};
  const api=hub.actions(()=>world);
  const employee=api.harnessAgentCreate({name:'Librarian',profession:'Archivist',provider:{kind:'scripted'}});
  const other=api.harnessAgentCreate({name:'Other',profession:'Engineer',provider:{kind:'scripted'}});
  const project=api.harnessProjectCreate({name:'Garden'});
  const secretProject=api.harnessProjectCreate({name:'Vault'});
  const task=api.harnessTaskCreate({agentId:employee.id,projectId:project.id,title:'Garden log',goal:'Write the colony log.'});
  const pending=await until(()=>api.harnessState().approvals.find(a=>a.taskId===task.id&&a.status==='pending'),'exact file approval');
  const file=path.join(root,'harness','workspaces',project.folder,'colony-log.md');
  assert.equal(fs.existsSync(file),false);
  api.harnessDecide(pending.id,'approved');
  await until(()=>api.harnessTask(task.id).task.status==='done','completed scripted task');
  assert.match(fs.readFileSync(file,'utf8'),/scripted demo \(not AI\)/);
  const memory=await until(()=>api.harnessMemories({scope:'project',ownerId:project.id}).memories.find(m=>m.taskId===task.id),'archived report');
  return {root,hub,world,api,employee,other,project,secretProject,task,memory,h:hub.open(world.id,root).harness};
}

test('citations distinguish exact archived revisions, edits and unverified sources without widening recall',async t=>{
  const {hub,world,api,employee,other,project,secretProject,task,memory,h}=await fixture(t);
  const original=api.harnessMemory(memory.id).history[0];
  assert.deepEqual(original.citation,expectedCitation(memory,original,'task-original-match',task.id));
  assert.match(original.body,/No model was used/);
  api.harnessMemoryUpdate(memory.id,{body:'Reviewed local draft, not the original.'});
  const latest=api.harnessMemory(memory.id).history;
  assert.deepEqual(latest[0].citation,expectedCitation(memory,latest[0],'task-edited',task.id));
  assert.deepEqual(latest[1],original);
  assert.notEqual(latest[0].citation.sha256,original.citation.sha256);
  const invalid=(overrides)=>h.memory.create({scope:'project',ownerId:project.id,title:'Forged local record',body:'Synthetic different text.',source:'task',agentId:employee.id,taskId:task.id,...overrides});
  const wrongProject=invalid({ownerId:secretProject.id}), wrongAgent=invalid({agentId:other.id}), orphan=invalid({taskId:'not-an-existing-task'});
  for(const bad of [wrongProject,wrongAgent,orphan]){
    const v=api.harnessMemory(bad.id).history[0];
    assert.deepEqual(v.citation,expectedCitation(bad,v,'task-unavailable'));
    assert.doesNotMatch(JSON.stringify(v.citation),new RegExp(task.id,'i'));
  }
  const different=invalid({});
  const mismatched=api.harnessMemory(different.id).history[0];
  assert.deepEqual(mismatched.citation,expectedCitation(different,mismatched,'task-mismatch',task.id));
  const note=h.memory.create({scope:'agent',ownerId:employee.id,title:'Personal note',body:'Evidence test.',source:'agent',agentId:employee.id,taskId:task.id});
  const agentRevision=api.harnessMemory(note.id).history[0];
  assert.deepEqual(agentRevision.citation,expectedCitation(note,agentRevision,'agent-task-linked',task.id));
  const wrongNote=h.memory.create({scope:'agent',ownerId:other.id,title:'Other note',body:'Evidence test.',source:'agent',agentId:employee.id,taskId:task.id});
  const wrongRevision=api.harnessMemory(wrongNote.id).history[0];
  assert.deepEqual(wrongRevision.citation,expectedCitation(wrongNote,wrongRevision,'agent-task-unverified'));
  const document=h.memory.ingest({scope:'project',ownerId:project.id,name:'Filed paper',text:'Evidence test.'}).ids[0];
  assert.equal(api.harnessMemory(document).history[0].citation.origin,'document');
  assert.equal(api.harnessMemory(document).history[0].citation.status,'recorded-origin');
  const user=api.harnessMemoryCreate({scope:'colony',title:'User note',body:'Evidence test.'});
  const userRevision=api.harnessMemory(user.id).history[0];
  assert.deepEqual(userRevision.citation,expectedCitation(user,userRevision,'recorded-origin'));

  const beforeRecall=h.memory.recall(other.id,secretProject.id,'reviewed personal', {limit:20});
  assert.ok(!beforeRecall.some(m=>m.id===memory.id||m.id===note.id));
  assert.ok(beforeRecall.every(m=>!Object.hasOwn(m,'citation')),'agent recall remains on the original scoped projection');
  assert.equal(api.harnessMemories({q:'Reviewed'}).memories[0].id,memory.id);
  assert.equal(api.harnessMemories({q:'Reviewed'}).memories.some(m=>Object.hasOwn(m,'citation')),false,'existing FTS list shape is unchanged');

  // Normal reopen preserves citation identity, and importing the same text into a different
  // world must not promote that import to verified local task provenance.
  hub.close(world.id);
  assert.deepEqual(api.harnessMemory(memory.id).history,latest);
  const importWorld={id:'import-world',root:tempDir('liminal-library-import-'),paused:true};
  const otherApi=hub.actions(()=>importWorld);
  otherApi.harnessProjectCreate({name:'Garden'});
  const imported=hub.open(importWorld.id,importWorld.root,{paused:true}).harness.memory;
  const exported=hub.open(world.id,world.root).harness.memory.export();
  assert.equal(imported.import({...exported,memories:exported.memories.filter(m=>m.id===memory.id)}).added,1);
  const importedRevision=otherApi.harnessMemory(memory.id).history;
  assert.ok(importedRevision.every(v=>v.citation.origin==='import'&&v.citation.status==='recorded-origin'&&v.citation.taskId===null));
  assert.equal(importedRevision[1].citation.sha256,original.citation.sha256,'the fingerprint identifies revision bytes, not provenance');
  api.harnessMemoryDelete(memory.id);
  assert.throws(()=>api.harnessMemory(memory.id),/No such memory/);
  assert.equal(api.harnessMemories({q:'Reviewed'}).total,0);
});

test('physical Archive provides copyable current and older version citations with no state change on reading',async t=>{
  keepGlobals(t,'window','document');
  const {hub,world,api,memory,task}=await fixture(t);
  const original=api.harnessMemory(memory.id).history[0];
  api.harnessMemoryUpdate(memory.id,{body:'<img src=x onerror=alert(1)> Revised report.'});
  const revisions=api.harnessMemory(memory.id).history;
  const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
  Object.assign(globalThis,{window,document:window.document});
  window.mall={
    call:async(name,...args)=>{
      if(name==='summary')return {worldId:world.id,worldLabel:'Library',projects:[],receipts:[],jobs:[],paused:false,events:[]};
      if(Object.hasOwn(api,name))return api[name](...args);
      throw Error('unexpected '+name);
    },
    onUpdate:()=>{},onHarness:()=>{},
  };
  await import('../src/ui/app.mjs?library-citations');
  const panel=document.getElementById('panel');
  const btn=(label,scope=panel)=>[...scope.querySelectorAll('button')].find(b=>b.textContent===label);
  await until(()=>document.querySelector('#district-strip [data-district="archive"]'),'physical Archive district');
  document.querySelector('#district-strip [data-district="archive"]').click();
  btn('Memory Archive').click();
  const row=await until(()=>panel.querySelector('[data-memory="'+memory.id+'"]'),'actual archive row');
  btn('View',row).click();
  const detail=await until(()=>panel.querySelector('[data-open-memory="'+memory.id+'"]'),'opened archive memory');
  const current=detail.querySelector('[data-citation-version="2"]');
  assert.match(current.textContent,/Edited revision of a linked completed task/);
  assert.match(current.textContent,new RegExp(task.id));
  assert.match(current.textContent,/not a signature or proof of factual truth/);
  const currentRef=current.querySelector('textarea');
  assert.ok(currentRef.hasAttribute('readonly'));
  assert.match(currentRef.value,new RegExp(revisions[0].citation.sha256));
  assert.match(detail.querySelector('.memory-body').textContent,/<img src=x onerror=alert\(1\)>/);
  assert.equal(detail.querySelectorAll('img').length,0,'quoted stored text cannot execute HTML');
  const before=api.harnessState(), eventCount=hub.open(world.id,world.root).harness.get('SELECT COUNT(*) n FROM events').n;
  btn('Read version 1',detail).click();
  const past=detail.querySelector('[data-history-reading]');
  assert.equal(past.querySelector('[data-history-body="1"]').textContent,original.body);
  const pastCitation=past.querySelector('[data-citation-version="1"]');
  assert.match(pastCitation.textContent,/Original revision matches the archived result and title of a completed local task/);
  assert.match(pastCitation.querySelector('textarea').value,new RegExp(original.citation.sha256));
  btn('Close earlier version',past).click();
  assert.equal(past.children.length,0);
  assert.equal(detail.querySelector('.memory-body').textContent,revisions[0].body);
  assert.deepEqual(api.harnessMemory(memory.id).history,revisions);
  assert.deepEqual(api.harnessState().tasks,before.tasks);
  assert.equal(hub.open(world.id,world.root).harness.get('SELECT COUNT(*) n FROM events').n,eventCount);
});
