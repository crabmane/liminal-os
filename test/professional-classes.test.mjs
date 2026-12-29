import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';
const require=createRequire(import.meta.url);
const { tempDir }=require('./tempdir.js');
const { HarnessHub,desktopProvider }=require('../src/harness/desktop.js');
const { Harness }=require('../src/harness');
const { classView,assignClass }=require('../src/harness/classes');
const { Multiverse }=require('../src/core/multiverse');
const { exportBackup,restoreBackup }=require('../src/core/backup');
const allNames=['Software Engineer','Systems Architect','Researcher','Security Analyst','Data Scientist','Creative Designer','Video Producer','World Builder','Archivist','Project Manager','Infrastructure Engineer','Automation Specialist','Quality Assurance Engineer','Financial Analyst','Executive Coordinator','Paranormal Investigator'];
const byId=(view,agentId)=>view.members.find(m=>m.agentId===agentId);
const get=(h,id)=>byId(classView(h),id);
const chooseClass=(h,id,classId)=>assignClass(h,{agentId:id,classId,expectedRevision:get(h,id).revision});

test('sixteen explicit classes are separate from custom professions, providers, permissions and existing task behavior',t=>{
  const root=tempDir('liminal-classes-'), h=new Harness(root);
  t.after(()=>h.close());
  // This was a valid custom profession before the registry existed. Never infer a class
  // from it, change its name or alter the existing instructions or provider.
  const a=h.createAgent({name:'Rae',profession:'Software Engineer',provider:desktopProvider({kind:'scripted'})});
  const p=h.createProject({name:'Local notes'});
  const initial=h.agent(a.id), prompt=h.systemPrompt(initial,p), registry=classView(h);
  assert.deepEqual(registry.catalog.map(c=>c.name),allNames);
  assert.equal(new Set(registry.catalog.map(c=>c.id)).size,16);
  assert.equal(new Set(registry.catalog.map(c=>c.goal)).size,16);
  assert.deepEqual(get(h,a.id),{agentId:a.id,classId:null,revision:null,invalid:false});
  for(const c of registry.catalog){
    assert.ok(c.title.length>4&&c.goal.length>20);
    const saved=chooseClass(h,a.id,c.id);
    assert.equal(saved.classId,c.id);
    assert.equal(get(h,a.id).classId,c.id);
    assert.deepEqual(h.agent(a.id),initial,'agent identity, provider and profession untouched');
    assert.equal(h.systemPrompt(h.agent(a.id),p),prompt,'class cannot add provider instructions or tool authority');
    assert.equal(h.tasks().length,0);
    assert.equal(h.approvals().length,0);
  }
  const events=h.events.list({limit:1000}).filter(e=>e.type==='agent.class');
  assert.deepEqual(events.map(e=>e.data.classId),registry.catalog.map(c=>c.id));
  assert.ok(events.every(e=>e.agentId===a.id&&e.taskId===null));
  const old=get(h,a.id);
  chooseClass(h,a.id,'researcher');
  chooseClass(h,a.id,old.classId);
  assert.throws(()=>assignClass(h,{agentId:a.id,classId:'archivist',expectedRevision:old.revision}),/professional class has changed/i);
  for(const bad of [{agentId:a.id,classId:'__proto__',expectedRevision:get(h,a.id).revision},
    {agentId:a.id,classId:'unknown',expectedRevision:get(h,a.id).revision},
    {agentId:a.id,classId:'archivist',expectedRevision:get(h,a.id).revision,permissions:['shell']},
    {agentId:a.id,classId:'archivist',expectedRevision:'bad'}])
    assert.throws(()=>assignClass(h,bad),/choose a professional class/i);
  assert.equal(get(h,a.id).classId,old.classId);
  chooseClass(h,a.id,null);
  assert.equal(get(h,a.id).classId,null);
  assert.throws(()=>assignClass(h,{agentId:a.id,classId:'archivist',expectedRevision:null}),/professional class has changed/i);
  assert.throws(()=>assignClass(h,{agentId:'00000000-0000-0000-0000-000000000000',classId:'archivist',expectedRevision:null}),/No such agent/);
});

test('actual HR desk saves class for hired and lead staff, previews and prepares an editable task without dispatch, and preserves class through dismissal and reopen',async t=>{
  keepGlobals(t,'window','document');
  const root=tempDir('liminal-classes-ui-');
  const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
  Object.assign(globalThis,{window,document:window.document});
  window.Element.prototype.focus=function(){};
  const hub=new HarnessHub();
  t.after(()=>hub.closeAll());
  const world={id:'test-classes',root,paused:true};
  const api=hub.actions(()=>world);
  window.mall={
    call:async(name,...args)=>name==='summary'?{worldId:world.id,worldLabel:'Mall',projects:[],receipts:[],jobs:[],paused:true,events:[]}:api[name](...args),
    onUpdate(){},onHarness(){},
  };
  const lead=api.harnessAgentCreate({name:'Atlas',profession:'Architect',provider:{kind:'scripted'}});
  const ren=api.harnessHire({leadId:lead.id,name:'Ren',profession:'Oracle'});
  const project=api.harnessProjectCreate({name:'Research notes'});
  await import('../src/ui/app.mjs?professional-classes');
  const panel=document.getElementById('panel');
  const until=async(fn,label)=>{for(let i=0;i<350;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(label+' '+panel.textContent);};
  const button=name=>[...panel.querySelectorAll('button')].find(b=>b.textContent===name);
  const named=label=>panel.querySelector('button[aria-label="'+label+'"]');
  const choose=(label,value)=>{
    const el=panel.querySelector('[aria-label="'+label+'"]');
    el.querySelector('option[selected]')?.removeAttribute('selected');
    el.querySelector('option[value="'+value+'"]').selected=true;
    el.dispatchEvent(new window.Event('change'));
  };
  await until(()=>document.querySelector('#district-strip [data-district="residential"]'),'map');
  document.querySelector('#district-strip [data-district="residential"]').click();
  button('HR Department').click();
  await until(()=>named('Save class for Ren'),'sub-agent class controls');
  assert.equal(panel.querySelector('[aria-label="Professional class for Ren"]').children.length,17);
  choose('Professional class for Atlas','systems-architect');
  named('Save class for Atlas').click();
  await until(()=>panel.querySelector('[data-employee-class="'+lead.id+'"]')?.textContent.includes('Professional class: Systems Architect'),'lead class saved');
  choose('Professional class for Ren','researcher');
  assert.match(panel.querySelector('[data-employee-class="'+ren.id+'"]').textContent,/Compare local research sources/);
  assert.equal(named('Prepare class task for Ren').disabled,true,'save explicit class before preparing');
  named('Save class for Ren').click();
  await until(()=>panel.querySelector('[data-employee-class="'+ren.id+'"]')?.textContent.includes('Professional class: Researcher'),'Ren class saved');
  assert.equal(byId(api.harnessClasses(),ren.id).classId,'researcher');
  assert.equal(api.harnessState().agents.find(a=>a.id===ren.id).profession,'Oracle');
  assert.deepEqual(api.harnessState().tasks,[]);
  named('Prepare class task for Ren').click();
  await until(()=>panel.querySelector('[aria-label="Task goal"]'),'Command Mode prefill');
  const c=api.harnessClasses().catalog.find(c=>c.id==='researcher');
  assert.equal(panel.querySelector('[aria-label="Task agent"]').value,ren.id);
  assert.equal(panel.querySelector('[aria-label="Task project"]').value,project.id);
  assert.equal(panel.querySelector('[aria-label="Task title"]').value,c.title);
  assert.equal(panel.querySelector('[aria-label="Task goal"]').value,c.goal);
  assert.deepEqual(api.harnessState().tasks,[],'preparation is not dispatch');
  button('Queue task').click();
  const task=await until(()=>api.harnessState().tasks.find(t=>t.title===c.title),'explicit task queue');
  assert.equal(task.agentId,ren.id);
  assert.equal(task.goal,c.goal);
  assert.equal(task.status,'queued','paused runner does not start');
  await until(()=>button('HR Department'),'command actions');
  button('HR Department').click();
  await until(()=>button('Fire Ren'),'HR roster again');
  button('Fire Ren').click();
  await until(()=>button('Confirm firing'),'HR review');
  button('Confirm firing').click();
  await until(()=>button('Rehire Ren'),'former file');
  assert.equal(byId(api.harnessClasses(),ren.id).classId,'researcher');
  assert.match(panel.querySelector('[data-employee-class="'+ren.id+'"]').textContent,/Professional class: Researcher/);
  assert.equal(named('Save class for Ren'),null,'former employee class read-only');
  assert.equal(api.harnessTask(task.id).task.status,'cancelled');
  const saved=byId(api.harnessClasses(),ren.id);
  // A creative class prepares the same editable draft: the words ask for a plan, and nothing is run or made.
  for(const id of ['creative-designer','video-producer','world-builder']){
    const creative=api.harnessClasses().catalog.find(c=>c.id===id);
    choose('Professional class for Atlas',id);
    named('Save class for Atlas').click();
    await until(()=>panel.querySelector('[data-employee-class="'+lead.id+'"]')?.textContent.includes('Professional class: '+creative.name),creative.name+' saved');
    const count=api.harnessState().tasks.length;
    named('Prepare class task for Atlas').click();
    const goal=await until(()=>{const g=panel.querySelector('[aria-label="Task goal"]');return g?.value===creative.goal&&g;},creative.name+' draft');
    assert.equal(goal.disabled,false);
    // With the one sentence that forbids it set aside, no creative goal speaks of work as made.
    assert.doesNotMatch(creative.goal.replace(/Do not claim[^.]*\./g,''),/\b(render(ed)?|generated|produced|finished artwork|built)\b/i,creative.name);
    if(id==='video-producer')assert.match(goal.value,/Do not claim rendered media/);
    goal.value=goal.value+' Keep it short.';goal.dispatchEvent(new window.Event('input'));
    assert.match(goal.value,/Keep it short\.$/,'the draft is the owner’s to change');
    assert.equal(api.harnessState().tasks.length,count,'preparation is not dispatch');
    button('HR Department').click();
    await until(()=>named('Save class for Atlas'),'back at HR');
  }
  hub.closeAll();
  assert.deepEqual(byId(api.harnessClasses(),ren.id),saved,'actual reopened database retains former class');
  assert.throws(()=>api.harnessClassAssign({agentId:ren.id,classId:'archivist',expectedRevision:saved.revision}),/no longer on staff/);
  const version=api.harnessState().formerAgents.find(a=>a.id===ren.id).employmentVersion;
  api.harnessRehire(ren.id,version);
  assert.deepEqual(byId(api.harnessClasses(),ren.id),saved);
  assert.equal(api.harnessTask(task.id).task.status,'cancelled','rehiring does not restart old work');
});

test('class metadata in actual checksummed backups preserves valid active/former selections, discards malformed IDs, and never changes authority',t=>{
  const root=tempDir('liminal-class-restore-'), worlds=new Multiverse(path.join(root,'source'));
  const h=new Harness(path.join(worlds.active.root,'harness'));
  t.after(()=>{h.close();worlds.close();});
  const lead=h.createAgent({name:'Lead',profession:'Architect',provider:desktopProvider({kind:'scripted'})});
  const former=h.hr.hire({leadId:lead.id,name:'Former',profession:'Archivist'},desktopProvider);
  const badId=h.createAgent({name:'Unknown',profession:'Researcher',provider:desktopProvider({kind:'scripted'})});
  const badRevision=h.createAgent({name:'Invalid revision',profession:'Custom role',provider:desktopProvider({kind:'scripted'})});
  const malformed=h.createAgent({name:'Malformed identity',profession:'Custom role',provider:desktopProvider({kind:'scripted'})});
  const revoked=h.createAgent({name:'Cleared',profession:'Software Engineer',provider:desktopProvider({kind:'scripted'})});
  const valid=chooseClass(h,lead.id,'executive-coordinator');
  const history=chooseClass(h,former.id,'archivist');
  h.hr.fire(h.hr.review(former.id));
  const cleared=chooseClass(h,revoked.id,'data-scientist');
  const vacant=chooseClass(h,revoked.id,null);
  assert.notEqual(cleared.revision,vacant.revision);
  // Simulate an untrusted saved row with a valid DB schema but invalid object data.
  h.run('UPDATE agents SET class_id=?,class_revision=? WHERE id=?','__proto__',valid.revision,badId.id);
  h.run('UPDATE agents SET class_id=?,class_revision=? WHERE id=?','researcher','arbitrary',badRevision.id);
  h.run('UPDATE agents SET id=?,class_id=?,class_revision=? WHERE id=?','not-a-uuid','researcher',valid.revision,malformed.id);
  assert.equal(get(h,badId.id).invalid,true);
  assert.equal(get(h,badRevision.id).invalid,true);
  assert.equal(get(h,'not-a-uuid').invalid,true);
  assert.throws(()=>chooseClass(h,badId.id,'researcher'),/saved professional class is invalid/i);
  h.run('INSERT INTO settings VALUES(?,?)','workers.listen','{"host":"0.0.0.0","port":47820}');
  const before=classView(h), archive=exportBackup(worlds.active,root);
  const file=path.join(archive.folder,'harness','harness.db'), bytes=fs.readFileSync(file);
  const restored=restoreBackup(archive.folder,path.join(root,'restored'));
  const next=new Harness(path.join(restored,'harness'));t.after(()=>next.close());
  assert.deepEqual(fs.readFileSync(file),bytes,'backup bytes unchanged');
  assert.deepEqual(classView(h),before,'source records unchanged');
  for(const [a,c] of [[lead,valid],[former,history],[revoked,vacant]]){
    assert.equal(get(next,a.id).classId,c.classId);
    assert.notEqual(get(next,a.id).revision,c.revision);
    assert.equal(next.agent(a.id).profession,a.profession);
    assert.deepEqual(next.agent(a.id).provider,a.provider);
  }
  for(const a of [badId,badRevision]){
    assert.deepEqual(get(next,a.id),{agentId:a.id,classId:null,revision:null,invalid:false});
    assert.equal(next.agent(a.id).profession,a.profession);
  }
  assert.deepEqual(get(next,'not-a-uuid'),{agentId:'not-a-uuid',classId:null,revision:null,invalid:false});
  assert.equal(next.agent(former.id).state,'offline');
  assert.throws(()=>chooseClass(next,former.id,'researcher'),/no longer on staff/);
  assert.throws(()=>assignClass(next,{agentId:lead.id,classId:'researcher',expectedRevision:valid.revision}),/professional class has changed/i);
  assert.equal(next.get('SELECT COUNT(*) n FROM settings').n,0);
  assert.equal(next.tasks().length,0);
  assert.equal(next.approvals().length,0);
});
