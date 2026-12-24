import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import { createRequire } from 'node:module';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';
const require = createRequire(import.meta.url);
const { HarnessHub } = require('../src/harness/desktop.js');
const {exportNoteRevision}=require('../src/desktop/note-export');
const display = require('../src/core/display.js');
const { tempDir } = require('./tempdir.js');
const until=async(ok,label)=>{for(let i=0;i<400;i++){const v=ok();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(label);};

test('DreamNotes is a bounded, user-only Archive projection; exact versions reject stale edits and history stays authoritative after reopen', t=>{
  const root=tempDir('dream-notes-db-');
  let hub=new HarnessHub(), world={id:'notes-world',root,paused:true};
  t.after(()=>hub.closeAll());
  let api=hub.actions(()=>world);
  const h=hub.open(world.id,root,{paused:true}).harness, m=h.memory;
  const project=api.harnessProjectCreate({name:'Garden'}), other=api.harnessProjectCreate({name:'Elsewhere'});
  const agent=api.harnessAgentCreate({name:'Ava',profession:'Archivist',provider:{kind:'scripted'}});
  const mine=api.harnessNoteCreate({scope:'project',projectId:project.id,title:'Garden notes',body:'tomatoes need water'});
  const colony=api.harnessNoteCreate({scope:'colony',title:'Colony note',body:'tomatoes everywhere'});
  api.harnessNoteCreate({scope:'project',projectId:other.id,title:'Other note',body:'tomatoes elsewhere'});
  const exclusions=[
    m.create({scope:'project',ownerId:project.id,title:'Filed',body:'tomatoes',source:'document',sourceRef:'test'}),
    m.create({scope:'project',ownerId:project.id,title:'Task report',body:'tomatoes',source:'task',agentId:agent.id}),
    m.create({scope:'project',ownerId:project.id,title:'Agent record',body:'tomatoes',source:'agent',agentId:agent.id}),
    m.create({scope:'project',ownerId:project.id,title:'Imported',body:'tomatoes',source:'import'}),
    m.create({scope:'agent',ownerId:agent.id,title:'Agent notes by user',body:'tomatoes'}),
  ];
  const ids=q=>api.harnessNotes(q).memories.map(n=>n.id);
  assert.deepEqual(ids({scope:'colony',q:'tomatoes'}),[colony.id]);
  assert.deepEqual(ids({scope:'project',projectId:project.id,q:'tomatoes'}),[mine.id]);
  assert.equal(m.list({scope:'project',ownerId:project.id,q:'tomatoes'}).total,5,'Archive still has the excluded sources');
  for(const x of exclusions){
    assert.throws(()=>api.harnessNote(x.id),/not an editable/);
    assert.throws(()=>api.harnessNoteUpdate(x.id,{expectedVersion:1,title:'No',body:'No'}),/not an editable/);
    assert.equal(m.get(x.id).body,'tomatoes');
  }
  const queries=[{scope:'agent',projectId:agent.id},{scope:'project'},{scope:'colony',projectId:project.id},{scope:'project',projectId:'not an ID'},{limit:51},{offset:-1},{q:'x'.repeat(201)},{source:'agent'}];
  for(const q of queries)assert.throws(()=>api.harnessNotes(q));
  for(const change of [{expectedVersion:1,body:'x',title:'x',scope:'colony'},{expectedVersion:1.2,body:'x',title:'x'},{title:'x',body:'x'},{expectedVersion:1,title:'x',body:'x'.repeat(8001)}])
    assert.throws(()=>api.harnessNoteUpdate(mine.id,change));
  assert.throws(()=>api.harnessNoteCreate({scope:'project',projectId:project.id,title:'Fake',body:'x',source:'task'}),/Invalid/);
  for(let i=0;i<13;i++)api.harnessNoteCreate({scope:'project',projectId:project.id,title:'Note '+i,body:'other text'});
  const page1=api.harnessNotes({scope:'project',projectId:project.id,limit:12}),page2=api.harnessNotes({scope:'project',projectId:project.id,limit:12,offset:12});
  assert.equal(page1.total,14);assert.equal(page1.memories.length,12);assert.equal(page2.memories.length,2);
  assert.equal(new Set([...page1.memories,...page2.memories].map(x=>x.id)).size,14);
  const v2=api.harnessNoteUpdate(mine.id,{expectedVersion:1,title:'Garden notes',body:'now watered'});
  assert.equal(v2.version,2);
  api.harnessMemoryUpdate(mine.id,{body:'changed in the full Archive'});
  const eventCount=h.events.list({limit:500}).length;
  assert.throws(()=>api.harnessNoteUpdate(mine.id,{expectedVersion:2,title:'Stale',body:'stale'}),/saved note has changed/);
  assert.equal(h.events.list({limit:500}).length,eventCount,'stale edit records no event');
  assert.equal(m.get(mine.id).body,'changed in the full Archive');
  const secret='sk-'+'a1B2c3D4e5F6g7H8i9J0k1L2m3';
  const v4=api.harnessNoteUpdate(mine.id,{expectedVersion:3,title:'Garden notes',body:'Do not store '+secret});
  assert.ok(!v4.body.includes(secret));
  assert.equal(api.harnessMemory(mine.id).history.length,4);
  assert.equal(m.recall(agent.id,project.id,'garden notes').some(n=>n.id===mine.id),true);
  assert.equal(m.recall(agent.id,other.id,'garden notes').some(n=>n.id===mine.id),false);
  assert.equal(api.harnessState().tasks.length,0);
  assert.equal(api.harnessState().approvals.length,0);
  hub.closeAll();hub=new HarnessHub();api=hub.actions(()=>world);
  assert.equal(api.harnessNote(mine.id).version,4);
  assert.equal(api.harnessNote(mine.id).body,v4.body);
  const result=api.harnessMemory(mine.id);
  assert.deepEqual(result.history.map(v=>v.version),[4,3,2,1]);
  assert.equal(result.history[0].citation.origin,'user');
  assert.match(result.history[0].citation.sha256,/^[a-f0-9]{64}$/);
  const elsewhere=hub.actions(()=>({id:'other-world',root:tempDir('other-notes-'),paused:true}));
  assert.throws(()=>elsewhere.harnessNote(mine.id),/No such memory/);
  assert.equal(elsewhere.harnessNotes({scope:'colony'}).total,0);
});


test('one exact private note revision exports via the native-dialog writer, not an archive or other scope',async t=>{
  const root=tempDir('note-export-'),hub=new HarnessHub(),world={id:'note-export',root,paused:true};
  t.after(()=>hub.closeAll());
  const api=hub.actions(()=>world);
  const p=api.harnessProjectCreate({name:'My notebook'}),q=api.harnessProjectCreate({name:'Private other'});
  const secret='sk-'+'a1B2c3D4e5F6g7H8i9J0k1L2m3';
  const note=api.harnessNoteCreate({scope:'project',projectId:p.id,title:'Initial title',body:'water the plants '+secret});
  api.harnessNoteUpdate(note.id,{expectedVersion:1,title:'New title',body:'latest text'});
  api.harnessNoteCreate({scope:'project',projectId:q.id,title:'Other note',body:'other private text'});
  const archive=api.harnessMemory(note.id),rev=archive.history.find(v=>v.version===1);
  const selection={id:note.id,scope:'project',projectId:p.id,version:1,sha256:rev.citation.sha256};
  const m=hub.open(world.id,root,{paused:true}).harness.memory;
  const doc=m.create({scope:'project',ownerId:p.id,title:'Doc',body:'no export',source:'document'});
  for(const bad of [{...selection,projectId:q.id},{...selection,scope:'colony',projectId:null},{...selection,version:2},
    {...selection,sha256:'a'.repeat(64)},{...selection,path:'/tmp/unsafe'},{...selection,id:doc.id,sha256:m.history(doc.id)[0].citation.sha256}])
    assert.throws(()=>api.harnessNoteExportData(bad));
  const file=path.join(root,'version.json'),otherFile=path.join(root,'should-not-exist.json');
  let current=world.id;
  const read=s=>api.harnessNoteExportData(s),events=hub.open(world.id,root).harness.events.list({limit:500});
  const options={world:()=>current,read,pick:async()=>({filePath:file})};
  assert.deepEqual(await exportNoteRevision(selection,options),{version:1,sha256:rev.citation.sha256});
  const data=JSON.parse(fs.readFileSync(file,'utf8'));
  assert.equal(data.format,'liminal-note-revision-export/1');
  assert.equal(data.title,rev.title);assert.equal(data.body,rev.body);
  assert.equal(data.citation.sha256,createHash('sha256').update(JSON.stringify([note.id,1,data.title,data.body])).digest('hex'));
  assert.equal(data.ownerId,p.id);assert.equal(data.scope,'project');
  assert.doesNotMatch(JSON.stringify(data),/latest text|other private text/);
  assert.ok(!data.body.includes(secret));
  assert.throws(()=>m.import(data));
  await assert.rejects(exportNoteRevision(selection,options),/nothing was overwritten/);
  assert.equal(await exportNoteRevision(selection,{...options,pick:async()=>({canceled:true,filePath:otherFile})}),null);
  await assert.rejects(exportNoteRevision(selection,{...options,pick:async()=>{current='other';return {filePath:otherFile};}}),/active world changed/);
  current=world.id;
  assert.deepEqual(hub.open(world.id,root).harness.events.list({limit:500}),events,'export and refusal do not change persisted events');
  // A legacy/corrupt stored revision with newly recognizable secrets must not
  // be silently exported under a citation for different bytes.
  hub.open(world.id,root).harness.run('UPDATE memory_versions SET body=? WHERE memory_id=? AND version=1',secret,note.id);
  const unsafe={...selection,sha256:m.history(note.id).find(v=>v.version===1).citation.sha256};
  assert.throws(()=>api.harnessNoteExportData(unsafe),/needs redaction/);
  hub.open(world.id,root).harness.run('UPDATE memory_versions SET body=? WHERE memory_id=? AND version=1',rev.body,note.id);
  await assert.rejects(exportNoteRevision(selection,{...options,pick:async()=>{api.harnessMemoryDelete(note.id);return {filePath:otherFile};}}),/No such memory/);
  assert.equal(fs.existsSync(otherFile),false);
  assert.equal(api.harnessState().tasks.length,0);assert.equal(api.harnessState().approvals.length,0);
});

test('DreamNotes from the physical Archive and desktop saves real notes, preserves a stale draft, links the exact Archive version and closes on a world switch',async t=>{
  keepGlobals(t,'window','document');
  const roots=[tempDir('notes-ui-main-'),tempDir('notes-ui-other-')];
  const worlds=roots.map((root,i)=>({id:'notes-ui-'+i,root,paused:true}));
  let active=worlds[0],hub=new HarnessHub();
  let api=hub.actions(()=>active);
  t.after(()=>hub.closeAll());
  const project=api.harnessProjectCreate({name:'Project notebook'});
  const imported=hub.open(active.id,active.root,{paused:true}).harness.memory.create({scope:'colony',title:'Non-note document',body:'document input',source:'document'});
  const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
  Object.assign(globalThis,{window,document:window.document});
  let focused=null,passive;
  window.Element.prototype.focus=function(){focused=this;};
  Object.defineProperty(window.document,'activeElement',{configurable:true,get:()=>focused});
  let exported=null;
  const call=async(name,...args)=>{
    if(name==='harnessNoteExport'){exported=api.harnessNoteExportData(args[0]);return {version:exported.version,sha256:exported.citation.sha256};}
    if(name==='summary')return {worldId:active.id,worldLabel:'Local',projects:[],receipts:[],jobs:[],paused:true,events:[]};
    if(name==='displayGet')return {prefs:display.normalize(),gpu:{drawing:true}};
    if(Object.hasOwn(api,name))return api[name](...args);
    throw Error('unexpected '+name);
  };
  window.mall={call,scopedCall:async (scope,name,...args)=>{
    if(scope!==active.id)throw Error('The active world changed.');
    return call(name,...args);
  },onUpdate:fn=>{passive=fn;},onHarness:()=>{}};
  await import('../src/ui/app.mjs?dream-notes');
  const panel=document.getElementById('panel');
  const btn=label=>[...panel.querySelectorAll('button')].find(b=>b.textContent===label);
  const field=(label,value)=>{const e=panel.querySelector('[aria-label="'+label+'"]');e.value=value;e.dispatchEvent(new window.Event('input'));};
  const choose=(value)=>{
    const e=panel.querySelector('[aria-label="Notebook"]');
    e.querySelector('option[selected]')?.removeAttribute('selected');
    e.querySelector('option[value="'+value+'"]').selected=true;
    e.dispatchEvent(new window.Event('change'));
  };
  const clickNote=async id=>{
    await until(()=>panel.querySelector('[data-note-id="'+id+'"]'),'saved note listed');
    panel.querySelector('[data-note-id="'+id+'"]').click();
    await until(()=>panel.querySelector('.dream-notes-selection')?.textContent.includes('Editing saved version')&&!btn('New note').disabled,'saved note opened');
  };
  document.getElementById('district-strip').querySelector('[data-district="archive"]').click();
  btn('DreamNotes').click();
  await until(()=>panel.querySelector('.dream-notes'),'physical Archive opens DreamNotes');
  assert.doesNotMatch(panel.querySelector('.dream-notes-list').textContent,/Non-note document/);
  assert.equal(btn('Save note').disabled,true);
  assert.match(panel.textContent,/agents in any project may recall/);
  choose(project.id);
  await until(()=>!btn('New note').disabled,'project notebook opened');
  field('Note title','Actual project note');
  field('Note body','Initial project text.');
  // A passive refresh cannot remount this editor or discard its draft.
  const editor=panel.querySelector('.dream-notes');
  await passive();
  assert.equal(panel.querySelector('.dream-notes'),editor);
  assert.equal(panel.querySelector('[aria-label="Note body"]').value,'Initial project text.');
  assert.match(panel.textContent,/Unsaved edits/);
  // A scope change asks the user to save or discard instead of silently crossing projects.
  choose('colony');
  assert.match(panel.textContent,/Save your edits or discard/);
  assert.equal(panel.querySelector('[aria-label="Notebook"]').value,project.id);
  btn('Save note').click();
  await until(()=>panel.textContent.includes('Saved version 1')&&!btn('New note').disabled,'saved version 1');
  const note=api.harnessNotes({scope:'project',projectId:project.id}).memories[0];
  assert.equal(note.title,'Actual project note');assert.equal(note.body,'Initial project text.');
  assert.equal(api.harnessNotes({scope:'colony'}).total,0);
  assert.equal(api.harnessMemory(imported.id).source,'document');

  field('Note body','Draft that must not be lost.');
  api.harnessMemoryUpdate(note.id,{body:'Archive edited first.'});
  btn('Save note').click();
  await until(()=>panel.textContent.includes('The saved note has changed'),'stale save rejected');
  assert.equal(panel.querySelector('[aria-label="Note body"]').value,'Draft that must not be lost.');
  assert.equal(api.harnessNote(note.id).body,'Archive edited first.');
  btn('Discard unsaved edits').click();btn('Reload saved version').click();
  await until(()=>panel.querySelector('[aria-label="Note body"]')?.value==='Archive edited first.','reloaded current version');
  field('Note body','Final accepted edit.');
  btn('Save note').click();
  await until(()=>panel.textContent.includes('Saved version 3')&&!btn('New note').disabled,'version 3 saved');
  assert.equal(api.harnessMemory(note.id).history.length,3);
  btn('Read versions in Memory Archive').click();
  await until(()=>panel.querySelector('[data-open-memory="'+note.id+'"]'),'exact note opened in Archive');
  assert.match(panel.querySelector('[data-open-memory="'+note.id+'"]').textContent,/Final accepted edit/);
  assert.match(panel.textContent,/Earlier versions/);
  btn('Read version 1').click();
  btn('Export stored version 1…').click();
  await until(()=>panel.textContent.includes('Exported stored version 1'),'exact historical export action');
  assert.equal(exported.body,'Initial project text.');assert.equal(exported.memoryId,note.id);assert.equal(exported.ownerId,project.id);

  document.getElementById('desktop-open').click();
  await until(()=>panel.querySelector('[data-launch-app="notes"]'),'desktop contains DreamNotes');
  panel.querySelector('[data-launch-app="notes"]').click();
  await until(()=>panel.querySelector('.dream-notes'),'desktop opens actual notebook');
  assert.equal(panel.querySelector('[aria-label="Note body"]').value,'');
  choose(project.id);
  await until(()=>!btn('New note').disabled,'project notebook reopened');
  await clickNote(note.id);
  assert.equal(panel.querySelector('[aria-label="Note body"]').value,'Final accepted edit.');
  field('Search DreamNotes','unmatched text');
  btn('Search').click();
  await until(()=>panel.textContent.includes('No notes match this search'),'search filters actual notes');
  assert.equal(panel.querySelector('[aria-label="Note body"]').value,'Final accepted edit.');
  // A draft in an old world cannot be saved in a newly active world.
  btn('New note').click();field('Note title','Must stay local');field('Note body','Never transfer this draft.');
  const oldSave=btn('Save note');
  active=worlds[1];
  await passive();
  oldSave.click();
  assert.equal(panel.querySelector('.dream-notes'),null,'old-world editor closes');
  assert.equal(api.harnessNotes({scope:'colony'}).total,0);
  assert.equal(api.harnessState().tasks.length,0);
  assert.equal(api.harnessState().approvals.length,0);
  active=worlds[0];await passive();
  assert.equal(api.harnessNote(note.id).body,'Final accepted edit.');
  assert.equal(api.harnessNotes({scope:'project',projectId:project.id}).total,1,'no stale draft created a record');
  assert.equal(api.harnessState().tasks.length,0);
  assert.equal(api.harnessState().approvals.length,0);
});
