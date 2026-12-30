'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process'),{createHash}=require('node:crypto');
const {DatabaseSync}=require('node:sqlite');
const {Multiverse}=require('../src/core/multiverse');
const {StaffDesk}=require('../src/core/staff');
const {LayoutStore}=require('../src/core/layout');
const {Ecosystem}=require('../src/core/ecosystem');
const {Colony}=require('../src/core/colony');
const {previewShare,commitShare,listShares}=require('../src/core/world-share');
const {exportBackup,restoreBackup,inspectBackup}=require('../src/core/backup');

function setup(t){
  const parent=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'liminal-world-backup-test-')));
  const worlds=new Multiverse(path.join(parent,'source'));
  const cleanup=[];
  t.after(()=>{
    try{for(const close of cleanup.reverse())close();}
    finally{worlds.close();fs.rmSync(parent,{recursive:true,force:true});}
  });
  return {parent,worlds,mall:worlds.active,cleanup};
}
function stores(mall){
  const shared={project:id=>mall.project(id),receipt:id=>mall.receipt(id)};
  const staff=new StaffDesk(mall.root,shared),layout=new LayoutStore(mall.root),eco=new Ecosystem(mall.root,{
    projectFor:shared.project,receiptFor:shared.receipt,
  });
  const colony=new Colony(mall.root);
  return {staff,layout,eco,colony,close(){colony.close();eco.close();layout.close();staff.close();}};
}
function manifestEntry(bytes){
  return {bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};
}
function changeManifest(folder,edit){
  const manifest=path.join(folder,'manifest.json'),value=JSON.parse(fs.readFileSync(manifest,'utf8'));
  edit(value);
  fs.writeFileSync(manifest,JSON.stringify(value));
}
test('Maintenance backup and CLI restore retain WAL-backed state, but never copy another world or live grants',t=>{
  const {parent,worlds,mall:outside,cleanup}=setup(t),other=outside.claim('single'),outsideReceipt=outside.run(other.id,true);
  const selected=worlds.create('Backup desk');worlds.switch(selected.id);
  const mall=worlds.active,project=mall.claim('varied');
  mall.pause(false);
  const receipt=mall.run(project.id,true),original=stores(mall);
  cleanup.push(()=>original.close());
  fs.writeFileSync(path.join(mall.root,'not-approved.txt'),'not in the snapshot inventory');
  const preview=previewShare(worlds,'default',outsideReceipt.id,selected.id,project.id);
  commitShare(worlds,{sourceWorldId:'default',receiptId:outsideReceipt.id,destinationId:selected.id,
    projectId:project.id,fingerprint:preview.fingerprint,sourceApproved:true,destinationApproved:true});
  assert.equal(listShares(worlds,selected.id,project.id).length,1);
  const staff=original.staff.create(project.id,{label:'Archivist',role:'Reviewer'});
  const session=original.staff.assign(project.id,{staff,title:'M6 acceptance',scope:'Selected sample only',receipt:receipt.id});
  const housing=original.layout.seed('maintenance');
  const colony=original.colony.createFaction(project.id,original.staff.summary(project.id),{name:'Night Owls',color:'#334455'});
  const pack=original.eco.preview('sample:1.0.0');
  original.eco.install(pack.manifest,pack.digest,pack.manifest.permissions);
  const studio=original.eco.createStudio('documentation-release','Backup desk',project.id);
  original.eco.linkReceipt(studio.id,receipt.id);
  const evaluation=original.eco.evaluate(studio.id,receipt.id);
  original.eco.promote(studio.id,evaluation.id,true);
  mall.schedule(project.id,{due:Date.now()+60000,approved:true});
  const archive=exportBackup(mall,parent);
  const files=[...inspectBackup(archive.folder).data.keys()];
  assert.deepEqual(files.filter(f=>!/\//.test(f)).sort(),['colony.db','ecosystem.sqlite','housing.db','mall.db','staff.db']);
  assert.ok(files.every(f=>!f.startsWith(other.id)));
  const output=path.join(parent,'new-profile');
  const result=spawnSync(process.execPath,[path.resolve(__dirname,'../scripts/restore-backup.js'),archive.folder,output],
    {encoding:'utf8',timeout:10000});
  assert.equal(result.status,0,result.stderr);
  assert.match(result.stdout,/Restored and verified/);
  const recovered=new Multiverse(output),restored=stores(recovered.active);
  try{
    assert.equal(recovered.activeId,'default');
    assert.equal(recovered.list().worlds.length,1);
    assert.equal(recovered.active.summary().projects[0].id,project.id);
    assert.deepEqual(recovered.active.snapshot(project.id),mall.snapshot(project.id));
    assert.equal(recovered.active.receipt(receipt.id).patch,receipt.patch);
    assert.equal(recovered.active.isPaused(),true);
    assert.equal(recovered.active.jobs()[0].status,'cancelled');
    recovered.active.pause(false);recovered.tick();
    assert.equal(recovered.active.jobs()[0].status,'cancelled');
    assert.deepEqual(restored.staff.summary(project.id).sessions[0],original.staff.summary(project.id).sessions[0]);
    assert.equal(restored.staff.summary(project.id).sessions[0].id,session);
    assert.deepEqual(restored.layout.state(),housing);
    assert.deepEqual(restored.colony.view(project.id,restored.staff.summary(project.id)).factions,colony.factions);
    assert.equal(restored.layout.undo().canUndo,false);
    assert.equal(restored.eco.summary().packs[0].digest,pack.digest);
    assert.equal(restored.eco.summary().studios[0].activeEvaluation,evaluation.id);
    assert.equal(listShares(recovered,'default',project.id).length,0);
    assert.equal(fs.existsSync(path.join(output,'not-approved.txt')),false);
  }finally{restored.close();recovered.close();}
  assert.equal(mall.isPaused(),false);
  assert.equal(mall.jobs()[0].status,'queued');
});
test('a backup that does not read back as written is not reported saved, and is removed', (t) => {
  const { mall, parent } = setup(t);
  const write = fs.writeFileSync, before = fs.readdirSync(parent).sort();
  let damaged = false;
  if (!mall.summary().projects.length) mall.claim('single');
  // The disk "changes" one written file after its checksum was taken.
  t.mock.method(fs, 'writeFileSync', (file, data, options) => {
    write(file, data, options);
    if (!damaged && String(file).endsWith('README.md') && String(file).includes('liminal-world-backup-')) { damaged = true; fs.appendFileSync(file, 'x'); }
  });
  assert.throws(() => exportBackup(mall, parent), /verification|match|changed|checksum|corrupt/i);
  assert.equal(damaged, true);
  assert.deepEqual(fs.readdirSync(parent).sort(), before);
});

test('Version 1 workflow backups still restore, including a sample with an empty docs directory',t=>{
  const {parent,mall}=setup(t),project=mall.claim('single');
  for(const name of fs.readdirSync(path.join(mall.root,project.id,'docs')))fs.unlinkSync(path.join(mall.root,project.id,'docs',name));
  const source=exportBackup(mall,parent).folder;
  changeManifest(source,m=>{m.version=1;m.scope='workflows-and-samples';});
  const restored=new Multiverse(restoreBackup(source,path.join(parent,'legacy-restored')));
  try{
    assert.ok(restored.active.isPaused());
    assert.deepEqual(restored.active.snapshot(project.id).docs,{});
  }finally{restored.close();}
});
test('A malformed or misidentified side store and non-manifest paths cannot be restored',t=>{
  const {parent,mall,cleanup}=setup(t);
  const original=stores(mall);cleanup.push(()=>original.close());
  const source=exportBackup(mall,parent).folder,destination=path.join(parent,'denied');
  const initial=fs.readFileSync(path.join(source,'manifest.json'));
  changeManifest(source,m=>{m.entries[0].file='../outside.db';});
  assert.throws(()=>restoreBackup(source,destination),/entry path/);
  fs.writeFileSync(path.join(source,'manifest.json'),initial);
  const wrong=fs.readFileSync(path.join(source,'mall.db'));
  fs.writeFileSync(path.join(source,'housing.db'),wrong);
  changeManifest(source,m=>Object.assign(m.entries.find(row=>row.file==='housing.db'),manifestEntry(wrong)));
  assert.throws(()=>restoreBackup(source,destination),/did not pass verification: housing.db/);
  assert.equal(fs.existsSync(destination),false);
});
test('SQLite archive sidecars cannot affect verification or restore',t=>{
  const {parent,mall}=setup(t),p=mall.claim('single');
  const source=exportBackup(mall,parent).folder,file=path.join(source,'mall.db');
  const setupMode=new DatabaseSync(file);
  setupMode.exec('PRAGMA journal_mode=WAL;');
  setupMode.close();
  const main=fs.readFileSync(file);
  changeManifest(source,m=>Object.assign(m.entries.find(row=>row.file==='mall.db'),manifestEntry(main)));
  const tamper=new DatabaseSync(file);
  try{
    tamper.exec("PRAGMA wal_autocheckpoint=0; UPDATE projects SET label='Unlisted change';");
    assert.ok(fs.existsSync(file+'-wal'));
    assert.deepEqual(fs.readFileSync(file),main);
    const destination=restoreBackup(source,path.join(parent,'sidecar-isolated'));
    const restored=new Multiverse(destination);
    try{assert.equal(restored.active.project(p.id).label,p.label);}finally{restored.close();}
  }finally{tamper.close();}
});
