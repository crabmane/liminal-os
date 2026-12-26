import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {HarnessHub} from '../src/harness/desktop.js';
import {tempDir} from './tempdir.js';

test('Station Curtain Archive opens existing journal storage; explicit scoped save, stale and cross-world refusal, real reopen', async t=>{
  keepGlobals(t,'window','document');
  const worlds=[tempDir('curtain-journal-main-'),tempDir('curtain-journal-other-')]
    .map((root,i)=>({id:'journal-world-'+i,root,paused:true}));
  let active=worlds[0],hub=new HarnessHub({chat:async()=>assert.fail('No inference')});
  let api=hub.actions(()=>active);
  t.after(()=>hub.closeAll());
  const p=api.harnessProjectCreate({name:'Garden records'}),q=api.harnessProjectCreate({name:'Separate project'});
  const agent=api.harnessAgentCreate({name:'Caretaker',provider:{kind:'scripted'}});
  const ordinary=api.harnessNoteCreate({scope:'colony',title:'Ordinary colony note',body:'Unchanged colony text'});
  const foreign=api.harnessNoteCreate({scope:'project',projectId:q.id,title:'Other scope note',body:'Other scope text'});
  const current=()=>hub.open(active.id,active.root,{paused:true}).harness;
  const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
  Object.assign(globalThis,{window,document:window.document});
  window.Element.prototype.focus=function(){focused=this;};
  let passive, failList=false, wrongList=false, wrongNote=false, delayName=null, release=null;
  let focused=null;
  const calls=[];
  const call=async(name,...args)=>{
    calls.push({world:active.id,name,args});
    if(name==='summary')return {worldId:active.id,worldLabel:'Local',projects:[],receipts:[],jobs:[],events:[],paused:true};
    if(name==='harnessNotes'&&failList)throw Error('Notebook temporarily unavailable.');
    if(name==='harnessNotes'&&wrongList)return {memories:[foreign],total:1};
    if(name==='harnessNote'&&wrongNote)return foreign;
    if(Object.hasOwn(api,name)){
      const result=api[name](...args);
      if(name===delayName){delayName=null;return new Promise(resolve=>{release=()=>resolve(result);});}
      return result;
    }
    throw Error('Unexpected fixture call '+name);
  };
  window.mall={call,scopedCall:async(worldId,name,...args)=>{
    assert.equal(worldId,active.id);return call(name,...args);
  },onUpdate(fn){passive=fn;},onHarness(){}};
  await import('../src/ui/app.mjs?curtain-journal-ui');
  const panel=document.getElementById('panel');
  const btn=label=>[...panel.querySelectorAll('button')].find(b=>b.textContent===label);
  const field=label=>panel.querySelector('[aria-label="'+label+'"]');
  const set=(label,value)=>{const input=field(label);input.value=value;input.dispatchEvent(new window.Event('input'));};
  const until=async (ok,label)=>{for(let i=0;i<400;i++){const result=ok();if(result)return result;await new Promise(r=>setTimeout(r,5));}assert.fail(label+'\n'+panel.textContent);};
  const choose=key=>{
    const select=field('Notebook');
    for(const opt of select.options)opt.removeAttribute('selected');
    [...select.options].find(opt=>opt.value===key).selected=true;
    select.dispatchEvent(new window.Event('change'));
  };
  const journal=async()=>{
    const curtain=await until(()=>btn('Curtain Archive'),'Station tools shows Curtain Archive');
    curtain.click();
    const entry=await until(()=>btn('Open Dream Journal'),'Curtain journal entry visible');
    assert.match(panel.textContent,/not a separate or private diary/);
    assert.match(panel.textContent,/not verified task evidence/);
    assert.match(panel.textContent,/agents with that scope may recall/);
    entry.click();
    await until(()=>panel.querySelector('.dream-notes')&&!btn('New note').disabled,'Dream Journal opens the existing DreamNotes editor');
  };
  const noteButton=id=>panel.querySelector('[data-note-id="'+id+'"]');
  const count=()=>current().events.list({limit:500}).length;
  const before=count();
  await journal();
  assert.equal(count(),before,'route opening alone writes nothing');
  assert.ok(noteButton(ordinary.id),'ordinary notes remain visible');
  assert.ok(!noteButton(foreign.id));
  const oldCard=noteButton(ordinary.id);
  failList=true;choose(p.id);
  await until(()=>panel.textContent.includes('Notebook temporarily unavailable.'),'failed switch is visible');
  assert.equal(noteButton(ordinary.id),null,'old notebook list cleared on failure');
  const firstCalls=calls.length;
  oldCard.click();
  assert.equal(calls.length,firstCalls,'detached card cannot read a former scope');
  assert.equal(field('Note body').value,'');
  failList=false;
  wrongList=true;btn('Refresh list').click();
  await until(()=>panel.textContent.includes('outside this notebook'),'foreign-scope list rejected');
  assert.equal(noteButton(foreign.id),null);
  wrongList=false;btn('Refresh list').click();
  await until(()=>panel.textContent.includes('No handwritten notes in this notebook yet.'),'project scope selected');
  set('Note title','Owner dream journal');
  set('Note body','A dream of the dusk garden. My own reflection.');
  assert.equal(api.harnessNotes({scope:'project',projectId:p.id}).total,0);
  btn('Save note').click();
  await until(()=>panel.textContent.includes('Saved version 1')&&!btn('New note').disabled,'explicit save');
  const note=api.harnessNotes({scope:'project',projectId:p.id}).memories[0];
  assert.equal(note.source,'user');
  assert.equal(note.ownerId,p.id);
  assert.equal(note.body,'A dream of the dusk garden. My own reflection.');
  assert.equal(api.harnessNote(ordinary.id).body,'Unchanged colony text');
  assert.equal(api.harnessNote(foreign.id).body,'Other scope text');
  assert.equal(current().memory.recall(agent.id,p.id,'dusk garden').some(n=>n.id===note.id),true);
  assert.equal(current().memory.recall(agent.id,q.id,'dusk garden').some(n=>n.id===note.id),false);

  // Even a malformed note response must not replace the current project's editor.
  wrongNote=true;noteButton(note.id).click();
  await until(()=>panel.textContent.includes('outside this notebook'),'cross-scope note rejected');
  assert.equal(field('Note body').value,note.body);
  wrongNote=false;
  set('Note body','Draft not silently overwritten.');
  api.harnessMemoryUpdate(note.id,{body:'An ordinary Archive edit won first.'});
  const afterOtherEdit=count();btn('Save note').click();
  await until(()=>panel.textContent.includes('The saved note has changed'),'stale revision rejected');
  assert.equal(count(),afterOtherEdit);
  assert.equal(field('Note body').value,'Draft not silently overwritten.');
  btn('Discard unsaved edits').click();btn('Reload saved version').click();
  await until(()=>field('Note body').value==='An ordinary Archive edit won first.','fresh version loaded');
  set('Note body','Owner journal revision after review.');
  btn('Save note').click();
  await until(()=>panel.textContent.includes('Saved version 3')&&!btn('New note').disabled,'revision saved once');
  assert.equal(api.harnessMemory(note.id).history.length,3);

  // Leave the old editor, close and re-open the underlying SQLite world.
  [...panel.querySelectorAll('button')].find(x=>x.textContent.startsWith('Back to ')).click();
  hub.closeAll();hub=new HarnessHub({chat:async()=>assert.fail('No inference')});api=hub.actions(()=>active);
  // Return to the same Curtain route after a fresh world update.
  active=worlds[1];await passive();active=worlds[0];await passive();
  await journal();choose(p.id);
  await until(()=>noteButton(note.id),'journal persisted through database reopen');
  noteButton(note.id).click();
  await until(()=>field('Note body').value==='Owner journal revision after review.','persisted revision reopened');
  assert.deepEqual(api.harnessMemory(note.id).history.map(x=>x.version),[3,2,1]);

  // The accepted world changes before dependent refresh awaits complete.
  // Remove the old private editor immediately; its retained navigation must be inert.
  const oldEditor=panel.querySelector('.dream-notes');
  const oldArchive=btn('Read versions in Memory Archive');
  assert.equal(oldArchive.disabled,false);
  delayName='harnessState';release=null;active=worlds[1];
  const changing=passive();
  await until(()=>release,'refresh paused after selecting other world');
  try {
    assert.equal(panel.querySelector('.dream-notes'),null,'old editor must be removed before remaining refresh awaits');
    assert.equal(oldEditor.isConnected,false);assert.equal(oldArchive.isConnected,false);
    assert.doesNotMatch(panel.textContent,/Owner journal revision after review|Saved version 3/);
    const beforeArchive=calls.length;oldArchive.click();
    assert.equal(calls.length,beforeArchive);
    assert.equal(panel.querySelector('.dream-notes'),null);
    assert.equal(panel.querySelector('.memory-archive'),null,'old callback did not redirect to Archive');
  } finally {release();await changing;release=null;}
  assert.equal(panel.querySelector('.dream-notes'),null);
  const afterDetach=calls.length;oldArchive.click();
  assert.equal(calls.length,afterDetach,'detached Archive callback is also inert');
  assert.equal(panel.querySelector('.memory-archive'),null);

  active=worlds[0];await passive();await journal();choose(p.id);
  await until(()=>noteButton(note.id),'project journal reopened');
  // Hold a real selected read, close this notebook, and reopen the same route in the
  // same world. The late result must not repaint or focus either editor.
  const abandoned=panel.querySelector('.dream-notes'),abandonedBody=field('Note body');
  delayName='harnessNote';release=null;noteButton(note.id).click();
  await until(()=>release,'selected read pending');
  [...panel.querySelectorAll('button')].find(x=>x.textContent.startsWith('Back to ')).click();
  await journal();
  assert.notEqual(panel.querySelector('.dream-notes'),abandoned);
  const currentFocus=focused, afterNewPane=calls.length;
  release();release=null;await new Promise(r=>setTimeout(r,10));
  assert.equal(calls.length,afterNewPane,'late read caused no follow-on IPC');
  assert.equal(focused,currentFocus,'late read did not focus a detached field');
  assert.equal(abandonedBody.value,'','late read did not fill detached editor');

  choose(p.id);await until(()=>noteButton(note.id),'reopened project journal');
  noteButton(note.id).click();await until(()=>field('Note body').value==='Owner journal revision after review.','revision reopened');
  // A save can have committed before the UI leaves. Return its delayed acknowledgement
  // after a new world is active; it must not issue another list request or focus anything.
  set('Note body','Explicitly committed before leaving.');
  delayName='harnessNoteUpdate';release=null;btn('Save note').click();
  await until(()=>release,'committed acknowledgement pending');
  assert.equal(api.harnessNote(note.id).version,4);
  active=worlds[1];await passive();
  const afterWorld=calls.length, worldFocus=focused;
  release();release=null;await new Promise(r=>setTimeout(r,10));
  assert.equal(calls.length,afterWorld,'late acknowledgement caused no follow-on IPC');
  assert.equal(focused,worldFocus);
  assert.equal(panel.querySelector('.dream-notes'),null);

  active=worlds[0];await passive();await journal();choose(p.id);
  await until(()=>noteButton(note.id),'saved project note listed again');
  noteButton(note.id).click();await until(()=>field('Note body').value==='Explicitly committed before leaving.','last committed revision reopened');
  set('Note body','Old world draft must remain unsaved.');
  const staleSave=btn('Save note');
  active=worlds[1];await passive();staleSave.click();
  assert.equal(api.harnessNotes({scope:'colony'}).total,0);
  assert.throws(()=>api.harnessNote(note.id),/No such memory/);
  assert.equal(api.harnessState().tasks.length,0);
  assert.equal(api.harnessState().approvals.length,0);
  active=worlds[0];await passive();
  assert.equal(api.harnessNote(note.id).body,'Explicitly committed before leaving.');
  assert.equal(api.harnessNote(note.id).version,4);
  assert.equal(api.harnessNotes({scope:'project',projectId:p.id}).total,1);
  assert.equal(api.harnessState().tasks.length,0);
  assert.equal(api.harnessState().approvals.length,0);
  assert.equal(calls.filter(c=>c.name==='harnessNoteCreate').length,1);
});
