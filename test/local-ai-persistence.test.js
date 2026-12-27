'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {Mall}=require('../src/core/shift');
const {StaffDesk}=require('../src/core/staff');
const {LocalAISetupStore,normalizeRecord}=require('../src/core/local-ai-persistence');
const {exportBackup,restoreBackup}=require('../src/core/backup');
const record=(changes={})=>({version:1,model:'small:3b',digest:'a'.repeat(64),task:'coding',preference:'balanced',gaming:false,context:2048,concurrency:1,evidenceVersion:1,...changes});
function fixture(t){
  const base=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-setup-store-'));
  let mall,desk;
  const open=(dir=base)=>{
    mall=new Mall(dir);
    desk=new StaffDesk(dir,{project:id=>mall.summary().projects.find(p=>p.id===id),receipt:id=>mall.receipt(id),receipts:id=>mall.summary().receipts.filter(r=>r.project===id)});
    return {mall,desk};
  };
  const close=()=>{desk?.close();desk=null;mall?.close();mall=null;};
  t.after(()=>{close();fs.rmSync(base,{recursive:true,force:true});});
  return {base,open,close};
}
const empty={revision:null,value:null,previous:null,canRestore:false,status:'disabled'};
test('existing StaffDesk data survives additive one-row/member migration and restart; no authority is assigned',t=>{
  const f=fixture(t);let {mall,desk}=f.open();
  const project=mall.claim('single').id;
  const rivet=desk.create(project,{label:'Rivet',role:'Builder'}),other=desk.create(project,{label:'Aster',role:'Reviewer'});
  const receipt=mall.run(project,true).id;
  desk.assign(project,{staff:rivet,title:'Read checks',scope:'Only inspect this receipt',receipt});
  const before=desk.summary(project),audit=mall.events(),files=fs.readdirSync(f.base).sort();
  assert.equal(desk.db.prepare("SELECT 1 FROM sqlite_master WHERE name='staff_local_ai_setup'").get(),undefined);
  let store=new LocalAISetupStore(desk);
  assert.deepEqual(store.read(project,rivet),empty);assert.deepEqual(store.read(project,other),empty);
  const first=store.apply(project,rivet,null,record());
  assert.equal(first.status,'revalidation-required');assert.equal(first.canRestore,true);
  assert.equal(first.previous,null);assert.deepEqual(first.value,record());
  assert.deepEqual(desk.summary(project),before);assert.deepEqual(mall.events(),audit);
  assert.deepEqual(fs.readdirSync(f.base).sort(),files,'no competing database or new file');
  assert.equal(desk.db.prepare('SELECT count(*) AS n FROM staff_local_ai_setup').get().n,1);
  f.close();({mall,desk}=f.open());store=new LocalAISetupStore(desk);
  assert.deepEqual(store.read(project,rivet),first);assert.deepEqual(store.read(project,other),empty);
  assert.deepEqual(desk.summary(project),before);
});
test('project and member scope enforced through authoritative StaffDesk; separate worlds do not share choices',t=>{
  const a=fixture(t),b=fixture(t);
  const {mall,desk}=a.open(),other=b.open();
  const project=mall.claim('single').id,foreign=mall.claim('single').id;
  const crew=desk.create(project,{label:'Rivet',role:'Builder'}),stranger=desk.create(foreign,{label:'Rivet',role:'Builder'});
  const worldProject=other.mall.claim('single').id,worldCrew=other.desk.create(worldProject,{label:'Rivet',role:'Builder'});
  const store=new LocalAISetupStore(desk),worldStore=new LocalAISetupStore(other.desk);
  store.apply(project,crew,null,record());
  for(const operation of [()=>store.read(foreign,crew),()=>store.apply(project,stranger,null,record()),()=>store.clear(foreign,crew,null),()=>store.disable(randomUUID(),crew,null),()=>worldStore.read(project,crew)])assert.throws(operation,/project/);
  assert.deepEqual(store.read(foreign,stranger),empty);
  assert.deepEqual(worldStore.read(worldProject,worldCrew),empty);
  assert.throws(()=>store.read(project,randomUUID()),/profile/);
  // Removing a standalone member through the existing staff DB removes only
  // its advisory preference. No permission/history row is rewritten by us.
  desk.db.prepare('DELETE FROM staff_profiles WHERE id=?').run(crew);
  assert.equal(desk.db.prepare('SELECT count(*) AS n FROM staff_local_ai_setup').get().n,0);
  assert.throws(()=>store.read(project,crew),/profile/);
  assert.deepEqual(store.read(foreign,stranger),empty);
});
test('exact compare-and-swap, bounded restore, disable and clear remove both logical slots including stale revisions',t=>{
  const f=fixture(t),{mall,desk}=f.open();
  const project=mall.claim('single').id,crew=desk.create(project,{label:'Rivet',role:'Builder'});
  const store=new LocalAISetupStore(desk),first=store.apply(project,crew,null,record());
  assert.throws(()=>store.apply(project,crew,null,record()),/changed/);
  assert.deepEqual(store.apply(project,crew,first.revision,record()),first);
  const second=store.apply(project,crew,first.revision,record({model:'alternative:1b',digest:'b'.repeat(64),gaming:true}));
  assert.equal(second.previous.model,'small:3b');
  assert.equal(second.value.model,'alternative:1b');
  assert.throws(()=>store.disable(project,crew,first.revision),/changed/);
  const disabled=store.disable(project,crew,second.revision);
  assert.equal(disabled.value,null);assert.equal(disabled.status,'disabled');assert.equal(disabled.previous.model,'alternative:1b');
  const restored=store.restore(project,crew,disabled.revision);
  assert.equal(restored.value.model,'alternative:1b');assert.equal(restored.previous,null);assert.equal(restored.canRestore,true);
  const back=store.restore(project,crew,restored.revision);assert.equal(back.value,null);
  const cleared=store.clear(project,crew,back.revision);
  assert.equal(cleared.status,'disabled');assert.equal(cleared.canRestore,false);assert.equal(cleared.previous,null);assert.equal(cleared.value,null);
  assert.deepEqual({...desk.db.prepare('SELECT value,previous FROM staff_local_ai_setup WHERE staff=?').get(crew)},{value:null,previous:null});
  assert.throws(()=>store.restore(project,crew,cleared.revision),/no previous/);
  assert.throws(()=>store.apply(project,crew,null,record()),/changed/,'tombstone refuses stale absent review');
  assert.throws(()=>store.clear(project,crew,back.revision),/changed/);
  assert.ok(store.apply(project,crew,cleared.revision,record()).value);
});
test('first apply can be undone to disabled; strict records refuse unknown version, cloud route, raw content or broader settings',t=>{
  const f=fixture(t),{mall,desk}=f.open();
  const project=mall.claim('single').id,crew=desk.create(project,{label:'Rivet',role:'Builder'}),store=new LocalAISetupStore(desk);
  const invalid=[record({version:2}),record({evidenceVersion:2}),record({model:'remote:cloud'}),record({model:'http://example.com/small:3b'}),record({model:'x'.repeat(500)+':1b'}),record({digest:['a'.repeat(64)]}),record({digest:'z'.repeat(64)}),record({task:'agents'}),record({gaming:'false'}),record({preference:'fast'}),record({context:4096}),record({concurrency:2}),record({route:'cloud'}),record({approved:true}),record({prompt:'PRIVATE TEXT'}),record({gpu:'private-id'}),record({permissions:['shell']})];
  for(const value of invalid)assert.throws(()=>store.apply(project,crew,null,value),/local setup record/);
  let called=false;const getter=record();Object.defineProperty(getter,'digest',{get(){called=true;return 'a'.repeat(64);}});
  assert.throws(()=>normalizeRecord(getter),/Invalid/);assert.equal(called,false);
  assert.throws(()=>normalizeRecord({...record(),[Symbol()]:1}),/Invalid/);
  assert.throws(()=>normalizeRecord(Object.create(record())),/Invalid/);
  const proxy=new Proxy(record(),{getPrototypeOf(){called=true;throw Error('unexpected trap');}});
  assert.throws(()=>normalizeRecord(proxy),/Invalid/);assert.equal(called,false);
  assert.deepEqual(store.read(project,crew),empty);
  const applied=store.apply(project,crew,null,record({digest:'A'.repeat(64)}));
  assert.equal(applied.value.digest,'a'.repeat(64));
  const restored=store.restore(project,crew,applied.revision);
  assert.equal(restored.value,null);assert.equal(restored.status,'disabled');
});
test('missing model, digest and settings are stale; matching observation never authorizes dispatch',t=>{
  const f=fixture(t),{mall,desk}=f.open();
  const project=mall.claim('single').id,crew=desk.create(project,{label:'Rivet',role:'Builder'}),store=new LocalAISetupStore(desk);
  const saved=store.apply(project,crew,null,record());
  const status=observation=>store.assess(project,crew,observation).status;
  assert.equal(status(undefined),'revalidation-required');assert.equal(status(null),'model-unavailable');
  assert.equal(status(record()),'revalidation-required');assert.equal(status(record({digest:'b'.repeat(64)})),'stale-digest');
  assert.equal(status(record({model:'other:3b'})),'stale-model');
  for(const changes of [{task:'summary'},{gaming:true},{preference:'quality'},{context:4096},{version:2},{evidenceVersion:2}])assert.equal(status(record(changes)),'stale-configuration');
  assert.deepEqual(store.read(project,crew),saved,'inspection does not mutate state or evidence');
});
test('corrupted/noncanonical/unsupported saved record fails closed without reflecting data and can only be explicitly cleared',t=>{
  const f=fixture(t),{mall,desk}=f.open();
  const project=mall.claim('single').id,crew=desk.create(project,{label:'Rivet',role:'Builder'}),store=new LocalAISetupStore(desk);
  let saved=store.apply(project,crew,null,record());
  const corruptions=[JSON.stringify(record({version:2})),JSON.stringify({...record(),raw:'PRIVATE_SENTINEL'}),'{"version":1,'+JSON.stringify(record()).slice(1),'{bad json'];
  for(const raw of corruptions){
    desk.db.prepare('UPDATE staff_local_ai_setup SET value=? WHERE staff=?').run(raw,crew);
    const invalid=store.read(project,crew);
    assert.equal(invalid.status,'invalid');assert.equal(invalid.value,null);assert.equal(invalid.previous,null);assert.equal(invalid.canRestore,false);
    assert.ok(!JSON.stringify(invalid).includes('PRIVATE_SENTINEL'));
    assert.throws(()=>store.apply(project,crew,saved.revision,record()),/invalid/);
    assert.throws(()=>store.restore(project,crew,saved.revision),/invalid/);
    assert.throws(()=>store.disable(project,crew,saved.revision),/invalid/);
    const cleared=store.clear(project,crew,saved.revision);
    saved=store.apply(project,crew,cleared.revision,record());
  }
  assert.throws(()=>desk.db.prepare('UPDATE staff_local_ai_setup SET value=? WHERE staff=?').run('x'.repeat(513),crew),/CHECK constraint/);
  // Simulate an out-of-band interrupted/corrupt import; the read must not
  // parse unbounded oversized input or a BLOB as if it were text.
  desk.db.exec('PRAGMA ignore_check_constraints=ON;');
  for(const raw of ['x'.repeat(60000),Buffer.from('PRIVATE_SENTINEL')]){
    desk.db.prepare('UPDATE staff_local_ai_setup SET value=? WHERE staff=?').run(raw,crew);
    assert.equal(store.read(project,crew).status,'invalid');
  }
  desk.db.exec('PRAGMA ignore_check_constraints=OFF;');
  assert.equal(store.clear(project,crew,saved.revision).status,'disabled');
});
test('different table schema is refused before reading or writing setup preferences',t=>{
  const f=fixture(t),{desk}=f.open();
  desk.db.exec('CREATE TABLE staff_local_ai_setup(staff TEXT PRIMARY KEY,revision TEXT,unexpected TEXT);');
  assert.throws(()=>new LocalAISetupStore(desk),/Unsupported local setup storage schema/);
});
test('same-column/FK schema missing CHECKs is rejected with or without a trigger',t=>{
  const f=fixture(t),{desk}=f.open();
  desk.db.exec(`CREATE TABLE staff_local_ai_setup(staff TEXT PRIMARY KEY NOT NULL REFERENCES staff_profiles(id) ON DELETE CASCADE,
    project TEXT NOT NULL, revision TEXT NOT NULL, value TEXT, previous TEXT);`);
  assert.throws(()=>new LocalAISetupStore(desk),/Unsupported/);
  desk.db.exec("CREATE TRIGGER unexpected AFTER INSERT ON staff_local_ai_setup BEGIN UPDATE staff_profiles SET role='Reviewer'; END;");
  assert.throws(()=>new LocalAISetupStore(desk),/Unsupported/);
  assert.ok(desk.db.prepare("SELECT 1 FROM sqlite_master WHERE name='unexpected'").get(),'no unrelated schema modification');
});
test('same valid schema with a TEMP shadow or extra index is rejected; unrelated triggers are preserved',t=>{
  const f=fixture(t),{mall,desk}=f.open();
  const project=mall.claim('single').id,crew=desk.create(project,{label:'Rivet',role:'Builder'});
  desk.db.exec("CREATE TRIGGER unrelated AFTER INSERT ON staff_profiles BEGIN SELECT 1; END;");
  const store=new LocalAISetupStore(desk);
  assert.deepEqual(store.read(project,crew),empty);
  desk.db.exec('CREATE INDEX unexpected_index ON staff_local_ai_setup(project);');
  assert.throws(()=>store.apply(project,crew,null,record()),/Unsupported/);
  desk.db.exec('DROP INDEX unexpected_index; CREATE TEMP TABLE staff_local_ai_setup(staff TEXT);');
  assert.throws(()=>store.read(project,crew),/Unsupported/);
  assert.throws(()=>store.apply(project,crew,null,record()),/Unsupported/);
  desk.db.exec('DROP TABLE temp.staff_local_ai_setup;');
  assert.ok(desk.db.prepare("SELECT 1 FROM sqlite_master WHERE name='unrelated'").get());
  assert.deepEqual(store.read(project,crew),empty);
});
test('unexpected setup table trigger cannot mutate unrelated existing staff records',t=>{
  const f=fixture(t),{mall,desk}=f.open();
  const project=mall.claim('single').id,crew=desk.create(project,{label:'Rivet',role:'Builder'});
  const before=desk.summary(project),store=new LocalAISetupStore(desk);
  desk.db.exec("CREATE TRIGGER unexpected AFTER INSERT ON staff_local_ai_setup BEGIN UPDATE staff_profiles SET role='Reviewer'; END;");
  assert.throws(()=>store.apply(project,crew,null,record()),/Unsupported local setup storage schema/);
  assert.throws(()=>new LocalAISetupStore(desk),/Unsupported local setup storage schema/);
  assert.deepEqual(desk.summary(project),before);assert.throws(()=>store.read(project,crew),/Unsupported/);
  assert.equal(desk.db.prepare('SELECT count(*) AS n FROM staff_local_ai_setup').get().n,0);
});
test('existing selected-world backup preserves advisory settings but restored profile remains paused and needs revalidation',t=>{
  const f=fixture(t),{mall,desk}=f.open();
  const project=mall.claim('single').id,crew=desk.create(project,{label:'Rivet',role:'Builder'}),store=new LocalAISetupStore(desk);
  const saved=store.apply(project,crew,null,record());
  const parent=path.join(f.base,'backup-parent');fs.mkdirSync(parent);
  const archive=exportBackup(mall,parent);
  const destination=path.join(parent,'restored');restoreBackup(archive.folder,destination);
  f.close();const next=f.open(destination);const newStore=new LocalAISetupStore(next.desk);
  assert.deepEqual(newStore.read(project,crew),saved);assert.equal(next.mall.isPaused(),true);
  assert.equal(newStore.assess(project,crew,record()).status,'revalidation-required');
});
