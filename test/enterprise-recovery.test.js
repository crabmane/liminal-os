'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{createHash}=require('node:crypto');
const {DatabaseSync}=require('node:sqlite');
const {OrganizationRegistry}=require('../src/core/organizations');
const {Multiverse}=require('../src/core/multiverse');
const {Harness}=require('../src/harness');
const {StaffDesk}=require('../src/core/staff');
const {LayoutStore}=require('../src/core/layout');
const {Colony}=require('../src/core/colony');
const {Ecosystem}=require('../src/core/ecosystem');
const {organizationRecoveryApi}=require('../src/desktop/organization-recovery-api');
const {exportOrganizationBackup,inspectOrganizationBackup,restoreOrganizationBackup}=require('../src/core/organization-backup');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const setup=t=>{
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'liminal-enterprise-recovery-')));
  const registry=new OrganizationRegistry(path.join(root,'base'));
  const source=registry.create({name:'Orchid works',mission:'Owner mission'});
  const other=registry.create({name:'Unrelated works',mission:'Other company only'});
  registry.select(source.id);
  const worlds=new Multiverse(registry.profileFor(source.id)),elsewhere=new Multiverse(registry.profileFor(other.id));
  const outside=elsewhere.active.claim('two'),original=worlds.active.claim('single');
  const active=worlds.create('Annex');worlds.switch(active.id);
  const project=worlds.active.claim('varied');
  const h=new Harness(path.join(worlds.active.root,'harness'));
  t.after(()=>{h.close();worlds.close();elsewhere.close();fs.rmSync(root,{recursive:true,force:true});});
  const staff=h.createAgent({name:'Historian',provider:{kind:'scripted',script:[{say:'offline fixture'}]}});
  const work=h.createProject({name:'Orchid project'});
  fs.writeFileSync(path.join(work.workspace,'secret-workspace.txt'),'not in backups');
  const task=h.createTask({projectId:work.id,agentId:staff.id,title:'Queued work',goal:'Never dispatch'});
  const wf=h.automation.fromTemplate({templateId:'daily-digest',projectId:work.id,agentId:staff.id});
  h.run('UPDATE workflows SET enabled=1,next_run_at=? WHERE id=?',Date.now()+60000,wf.id);
  h.run("INSERT INTO workers(id,name,status,platform,capabilities,enrolled_at) VALUES('6f1c8f5e-1d2a-4b3c-9d8e-7f6a5b4c3d2e','pi','active','linux-arm64','[]',?)",Date.now());
  h.run("INSERT INTO settings VALUES('workers.listen','{}')");
  h.dev.saveCheck(null,{projectId:work.id,name:'test',program:'node',args:['-e','1']});
  const memory=h.memory.create({scope:'agent',ownerId:staff.id,title:'Local note',body:'Owner datum'});
  const allStores=[new StaffDesk(worlds.active.root),new LayoutStore(worlds.active.root),new Colony(worlds.active.root),new Ecosystem(worlds.active.root)];
  allStores.forEach(s=>s.close());
  worlds.active.pause(false);
  worlds.active.schedule(project.id,{due:Date.now()+60000,approved:true});
  // The next normal launch choice is not the currently open organization.
  registry.select(other.id);
  const dest=path.join(root,'exports');fs.mkdirSync(dest);
  return {root,registry,source,other,worlds,elsewhere,project,original,outside,h,staff,work,task,memory,dest};
};
function saved(f){return path.join(f.dest,fs.readdirSync(f.dest)[0]);}
function make(f){exportOrganizationBackup(f.registry,f.source.id,f.worlds,f.dest);return saved(f);}
test('selected-world organization backup through actual chooser/confirmation boundary preserves history in a new paused isolated org',async t=>{
  const f=setup(t);let allow=false;let choices=0;let review;
  const api=organizationRecoveryApi({registry:f.registry,activeId:f.source.id,worlds:()=>f.worlds,
    chooseExport:async()=>{choices++;return f.dest;},chooseImport:async()=>saved(f),
    confirm:async r=>{review=r;return allow;}});
  assert.equal(await api.organizationsExport(true,'/ignored'),null);assert.equal(choices,1);assert.deepEqual(fs.readdirSync(f.dest),[]);
  allow=true;
  const result=await api.organizationsExport(false,'/ignored');assert.ok(result.files>5);assert.equal(review.kind,'export');
  const folder=saved(f),env=JSON.parse(fs.readFileSync(path.join(folder,'organization.json'),'utf8'));
  assert.equal(env.business.mission,'Owner mission');assert.equal(env.sourceWorld,'Annex');
  assert.ok(!JSON.stringify(env).includes('Other company only'));
  assert.equal(fs.existsSync(path.join(folder,'.enterprise')),false);
  assert.equal(fs.existsSync(path.join(folder,'harness','workspaces')),false);
  assert.equal(fs.existsSync(path.join(folder,'harness','harness-token')),false);
  allow=false;
  assert.equal(await api.organizationsRecover('Recovered works',true),null);
  assert.equal(review.sourceName,'Orchid works');assert.equal(review.sourceWorld,'Annex');
  assert.equal(f.registry.list().organizations.length,3);
  allow=true;
  const recovered=await api.organizationsRecover('Recovered works',false);
  assert.notEqual(recovered.id,f.source.id);
  const reopened=new OrganizationRegistry(f.registry.base);
  assert.equal(reopened.selectedId,f.other.id,'never switches current or next launch choice');
  assert.equal(reopened.list().organizations.find(o=>o.id===recovered.id).mission,'Owner mission');
  const worlds=new Multiverse(reopened.profileFor(recovered.id)),h=new Harness(path.join(worlds.active.root,'harness'));
  try{
    assert.equal(worlds.activeId,'default');assert.equal(worlds.list().worlds.length,1);
    assert.deepEqual(worlds.active.summary().projects.map(p=>p.id),[f.project.id]);
    assert.ok(worlds.active.isPaused());assert.equal(worlds.active.jobs()[0].status,'cancelled');
    assert.equal(h.task(f.task.id).status,'cancelled');assert.equal(h.agent(f.staff.id).name,'Historian');
    const recoveredRoutine=h.automation.list()[0];
    assert.equal(recoveredRoutine.enabled,false);
    // Recovery intentionally keeps stable workflow IDs. Even the identical
    // reviewed row cannot carry an arm fingerprint between profile scopes.
    const reviewedRow=h.automation.row(recoveredRoutine.id);
    assert.equal(f.h.automation.get(recoveredRoutine.id).id,recoveredRoutine.id);
    const foreignToken=f.h.automation.reviewToken(reviewedRow);
    assert.notEqual(foreignToken,recoveredRoutine.reviewToken);
    assert.throws(()=>h.automation.update(recoveredRoutine.id,{enabled:true,reviewToken:foreignToken}),/review fingerprint missing or changed/);
    assert.equal(h.automation.get(recoveredRoutine.id).enabled,false);
    assert.equal(h.get('SELECT status FROM workers').status,'revoked');
    assert.equal(h.get('SELECT COUNT(*) n FROM settings').n,0);assert.equal(h.dev.checks().length,0);
    assert.equal(h.memory.get(f.memory.id).body,'Owner datum');
    assert.deepEqual(fs.readdirSync(h.project(f.work.id).workspace),[]);
  }finally{h.close();worlds.close();}
  assert.equal(f.worlds.active.jobs()[0].status,'queued');
  assert.equal(f.h.task(f.task.id).status,'queued');
  assert.equal(f.h.automation.list()[0].enabled,true);assert.equal(f.h.get('SELECT status FROM workers').status,'active');
  assert.equal(fs.readFileSync(path.join(f.work.workspace,'secret-workspace.txt'),'utf8'),'not in backups');
  assert.equal(f.elsewhere.active.summary().projects[0].id,f.outside.id);
});
test('scope mismatches, profile-internal destination, linked envelope and duplicate names refuse',t=>{
  const f=setup(t);
  assert.throws(()=>exportOrganizationBackup(f.registry,f.other.id,f.worlds,f.dest),/outside the active organization/);
  assert.throws(()=>exportOrganizationBackup(f.registry,f.source.id,f.worlds,f.registry.profileFor(f.other.id)),/outside all/);
  const folder=make(f),envelope=path.join(folder,'organization.json');
  assert.throws(()=>inspectOrganizationBackup(f.registry,folder,'Unrelated works'),/already has that name/);
  const linked=path.join(f.root,'linked-envelope.json');
  fs.linkSync(envelope,linked);
  assert.throws(()=>inspectOrganizationBackup(f.registry,folder,'Restore'),/bounded private regular/);
  fs.unlinkSync(linked);
  assert.throws(()=>inspectOrganizationBackup(f.registry,f.registry.profileFor(f.other.id),'Restore'),/outside all/);
  assert.equal(f.registry.list().organizations.length,3);
});
test('review pins exact envelope and manifest, refuses changed contents and hostile recomputed database schema',t=>{
  const f=setup(t),folder=make(f);
  const manifest=path.join(folder,'manifest.json'),envelope=path.join(folder,'organization.json');
  const originalManifest=fs.readFileSync(manifest),originalEnvelope=fs.readFileSync(envelope);
  const reviewed=inspectOrganizationBackup(f.registry,folder,'Recovered');
  fs.appendFileSync(envelope,' ');
  assert.throws(()=>restoreOrganizationBackup(f.registry,folder,'Recovered',reviewed.envelopeSha256),/changed after review/);
  fs.writeFileSync(envelope,originalEnvelope);
  fs.appendFileSync(manifest,' ');
  assert.throws(()=>restoreOrganizationBackup(f.registry,folder,'Recovered',reviewed.envelopeSha256),/manifest changed/);
  fs.writeFileSync(manifest,originalManifest);
  const file=path.join(folder,'staff.db'),db=new DatabaseSync(file);
  db.exec('CREATE TRIGGER bad AFTER UPDATE ON staff_profiles BEGIN DELETE FROM staff_history; END;');db.close();
  const m=JSON.parse(originalManifest),bytes=fs.readFileSync(file);
  Object.assign(m.entries.find(e=>e.file==='staff.db'),{bytes:bytes.length,sha256:sha(bytes)});
  fs.writeFileSync(manifest,JSON.stringify(m));
  const e=JSON.parse(originalEnvelope);e.manifestSha256=sha(fs.readFileSync(manifest));fs.writeFileSync(envelope,JSON.stringify(e));
  assert.throws(()=>inspectOrganizationBackup(f.registry,folder,'Recovered'),/side-store schema differs/);
  assert.equal(f.registry.list().organizations.length,3);assert.equal(f.registry.selectedId,f.other.id);
});
test('native single-flight, switched world and cancelled chooser cannot cause export or recovery',async t=>{
  const f=setup(t);let resolve, confirmations=0;
  const api=organizationRecoveryApi({registry:f.registry,activeId:f.source.id,worlds:()=>f.worlds,
    chooseExport:()=>new Promise(r=>resolve=r),chooseImport:async()=>null,confirm:async()=>{confirmations++;return true;}});
  const pending=api.organizationsExport();
  await assert.rejects(api.organizationsRecover('Recover'),/choice is open/);
  f.worlds.switch('default');resolve(f.dest);
  await assert.rejects(pending,/Current world changed/);
  assert.equal(await api.organizationsRecover('Recover'),null);assert.equal(confirmations,0);
  assert.deepEqual(fs.readdirSync(f.dest),[]);
});
test('strict envelope rejects unknown fields and source data cannot publish on interrupted catalogue update',t=>{
  const f=setup(t),folder=make(f),file=path.join(folder,'organization.json'),original=fs.readFileSync(file);
  const originalRecord=JSON.parse(original);
  for(const bad of [{...originalRecord,sourcePath:'../profile'},
    {...originalRecord,business:{...originalRecord.business,apiKey:'hidden'}},
    {...originalRecord,scope:'all-worlds'},
    {...originalRecord,sourceWorld:'invisible\u0000'}]){
    fs.writeFileSync(file,JSON.stringify(bad));assert.throws(()=>inspectOrganizationBackup(f.registry,folder,'Restore'));
  }
  fs.writeFileSync(file,original);
  const review=inspectOrganizationBackup(f.registry,folder,'Restore'),catalogue=f.registry.catalogue,before=fs.readFileSync(catalogue),rename=fs.renameSync;
  fs.renameSync=(from,to)=>{if(to===catalogue)throw Error('publication fixture failure');return rename(from,to);};
  try{assert.throws(()=>restoreOrganizationBackup(f.registry,folder,'Restore',review.envelopeSha256),/publication fixture failure/);}
  finally{fs.renameSync=rename;}
  assert.deepEqual(fs.readFileSync(catalogue),before);
  const again=new OrganizationRegistry(f.registry.base);
  assert.equal(again.selectedId,f.other.id);assert.equal(again.list().organizations.length,3);
});

test('a nested snapshot replaced during native confirmation cannot publish a new organization',async t=>{
  const f=setup(t),archive=make(f),snapshot=path.join(archive,'harness','harness.db');
  const before=fs.readFileSync(f.registry.catalogue);
  const api=organizationRecoveryApi({registry:f.registry,activeId:f.source.id,worlds:()=>f.worlds,
    chooseExport:async()=>null,chooseImport:async()=>archive,confirm:async review=>{
      assert.equal(review.kind,'recover');fs.appendFileSync(snapshot,'forged');return true;
    }});
  await assert.rejects(api.organizationsRecover('Not created'),/checksum did not match/);
  assert.deepEqual(fs.readFileSync(f.registry.catalogue),before);
  assert.equal(new OrganizationRegistry(f.registry.base).list().organizations.length,3);
  assert.equal(f.registry.selectedId,f.other.id);
});
