'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{createHash}=require('node:crypto');
const {DatabaseSync}=require('node:sqlite');
const {migrate,MIGRATIONS,SCHEMA}=require('../harness/db');
const {check:eventData}=require('../harness/events');
const {officeBackupRecord}=require('../harness/office');
const {calendarBackupRecord}=require('../harness/calendar');
const {spreadsheetBackupRecord}=require('../harness/spreadsheet');
const {timeTrackerBackupRecord}=require('../harness/time-tracker');
const {crmBackupRecord}=require('../harness/crm');
const {conferenceBackupRecords}=require('../harness/conference');
const {restoreClasses}=require('../harness/classes');
const MAX_BYTES=64*1024*1024,MAX_ENTRIES=340,MAX_MANIFEST=96*1024;
const SIDECARS=['-wal','-shm','-journal'];
// The tables a database must hold to be taken for that store: the ones its first version made. A table
// added later is not listed, because a copy written before it is still good and its store adds it on opening.
const STORES=Object.freeze({
  'mall.db':['runtime','projects','receipts','audit'],
  'staff.db':['staff_profiles','staff_sessions','staff_history'],
  'housing.db':['layout','history'],
  'colony.db':['colony_state','crew_needs','factions','faction_members','faction_relations','colony_events','colony_seen'],
  'ecosystem.sqlite':['pack_versions','pack_actions','studios','studio_receipts','evaluations','promotion_actions'],
  'harness/harness.db':['events','agents','projects','tasks','tool_calls','approvals'],
});
const HARNESS='harness/harness.db';
// A project's workspace folder name, as Harness.createProject makes it (slug, maybe -2, -3...).
const FOLDER=/^[a-z0-9][a-z0-9-]{0,59}$/;
const SCOPES={1:'workflows-and-samples',2:'selected-world'};
const ID=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const SAMPLE=/^([a-f0-9-]{36})\/(README\.md|docs\/[a-z][a-z0-9-]{0,60}\.md)$/;
const HASH=/^[a-f0-9]{64}$/;
const hash=(value)=>createHash('sha256').update(value).digest('hex');
function checkFile(file,limit=MAX_BYTES){
  const info=fs.lstatSync(file);
  if(!info.isFile()||info.nlink!==1||info.size>limit||fs.realpathSync(file)!==file)throw Error('Invalid or redirected backup file.');
  return info;
}
function checkOptional(file) {
  try{checkFile(file);return true;}catch(e){if(e.code==='ENOENT')return false;throw e;}
}
function proper(file,limit=MAX_BYTES){
  const before=checkFile(file,limit);
  // Read one bounded snapshot, not a buffer sized by the file after validation.
  const fd=fs.openSync(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW??0)|(fs.constants.O_NONBLOCK??0));
  try{
    const info=fs.fstatSync(fd),size=info.size;
    if(!info.isFile()||info.nlink!==1||size>limit||info.dev!==before.dev||info.ino!==before.ino||size!==before.size)throw Error('Invalid or replaced backup file.');
    const bytes=Buffer.alloc(size+1);
    let received=0;
    while(received<bytes.length){
      const n=fs.readSync(fd,bytes,received,bytes.length-received,null);
      if(!n)break;
      received+=n;
    }
    if(received!==size)throw Error('Backup input changed while reading.');
    return bytes.subarray(0,size);
  }finally{fs.closeSync(fd);}
}
function rootChecked(dir){
  const full=path.resolve(dir);
  if(!fs.lstatSync(full).isDirectory()||fs.realpathSync(full)!==full)throw Error('Linked paths cannot be used as a backup root.');
  return full;
}
function writePrivate(destination,bytes){
  fs.mkdirSync(path.dirname(destination),{recursive:true,mode:0o700});
  fs.writeFileSync(destination,bytes,{flag:'wx',mode:0o600});
}
// The new enterprise envelope accepts only databases with the exact current
// built-in side-store schemas. Legacy world-only backup compatibility stays
// unchanged. A historically migrated side store with a different schema
// must be handled through the existing recovery procedure, not silently opened.
function strictSideStore(db,name,folder){
  const constructors={
    'mall.db':()=>new (require('./shift').Mall)(folder),
    'staff.db':()=>new (require('./staff').StaffDesk)(folder),
    'housing.db':()=>new (require('./layout').LayoutStore)(folder),
    'colony.db':()=>new (require('./colony').Colony)(folder),
    'ecosystem.sqlite':()=>new (require('./ecosystem').Ecosystem)(folder),
  };
  const expected=constructors[name]();
  const shape=d=>JSON.stringify(d.prepare("SELECT type,name,tbl_name,sql FROM sqlite_master ORDER BY type,name").all());
  try{if(shape(db)!==shape(expected.db))throw Error('Enterprise backup side-store schema differs from this version: '+name);}
  finally{expected.close();}
}
function verifyDatabases(data,{strict=false}={}){
  const working=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'liminal-backup-verify-'));
  let projects;
  try{
    // Verify the exact captured bytes in a fresh directory, never opening archive
    // SQLite sidecars (which might exist without being listed in the manifest).
    for(const [name,bytes] of data){
      if(!Object.hasOwn(STORES,name))continue;
      const file=path.join(working,name);
      writePrivate(file,bytes);
      const db=new DatabaseSync(file,{readOnly:true});
      try{
        db.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON;');
        const ok=db.prepare('PRAGMA quick_check(1)').get()?.quick_check;
        const table=db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?");
        if(ok!=='ok'||STORES[name].some(required=>!table.get(required)))throw Error('Backup database did not pass verification: '+name);
        if(name==='mall.db'){
          const invalid=db.prepare("SELECT 1 FROM sqlite_master WHERE type='trigger' AND tbl_name IN ('runtime','night_jobs') LIMIT 1").get();
          if(invalid||!db.prepare('SELECT paused FROM runtime WHERE id=1').get())throw Error('Backup dispatch state is not supported.');
          const ids=db.prepare('SELECT id FROM projects LIMIT 13').all().map(row=>row.id);
          if(ids.length>12||ids.some(id=>typeof id!=='string'||!ID.test(id)))throw Error('Invalid project references in backup.');
          projects=new Set(ids);
        }
        if(name===HARNESS)verifyHarness(db);
        else if(strict)strictSideStore(db,name,path.join(working,'reference'));
      }finally{db.close();}
    }
  }finally{fs.rmSync(working,{recursive:true,force:true});}
  return projects;
}
// A backup is untrusted. Its harness.db must have exactly the schema this app would make at the
// same version: no extra trigger, view or table that could act when the app later writes to it.
// Its project folders must be plain names, never a path out of the workspaces folder.
function verifyHarness(db){
  const version=db.prepare('PRAGMA user_version').get().user_version;
  if(!Number.isSafeInteger(version)||version<1||version>SCHEMA)throw Error('Backup harness database has an unsupported schema.');
  const shape=(d)=>JSON.stringify(d.prepare("SELECT type,name,tbl_name,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_stat%' ORDER BY type,name").all());
  const reference=new DatabaseSync(':memory:');
  let expected;
  try{migrate(reference,MIGRATIONS.slice(0,version));expected=shape(reference);}finally{reference.close();}
  if(shape(db)!==expected)throw Error('Backup harness database has a changed schema (an extra trigger, view or table).');
  for(const row of db.prepare('SELECT folder FROM projects').all())
    if(typeof row.folder!=='string'||!FOLDER.test(row.folder))throw Error('Backup harness database names a project folder that is not a plain name.');
}
// A restored harness starts with nothing armed: work in flight is cancelled, every grant and
// pending approval is void, checks (each confirmed in a native dialog) and plugins (their files are
// not in a backup) are removed, schedules are off, workers are revoked and the worker link stays off.
// Remote model endpoints have to be switched on again by the person. Only a schema-validated
// data-only employee desk, owner calendar/time tracker, scoped conference notes and private CRM records may survive the
// settings wipe; neither grants authority or schedules work.
function disarmHarness(file,now=Date.now()){
  const db=new DatabaseSync(file);
  const counts={tasks:0,approvals:0,checks:0,workflows:0,plugins:0,workers:0,agents:0};
  let folders=[];
  try{
    db.exec('PRAGMA trusted_schema=OFF; PRAGMA foreign_keys=OFF; BEGIN IMMEDIATE;');
    const has=(t)=>!!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t);
    const run=(sql,...args)=>Number(db.prepare(sql).run(...args).changes);
    const why='Restored from a backup; start it again if you still want it.';
    counts.tasks=run("UPDATE tasks SET status='cancelled',error=?,finished_at=COALESCE(finished_at,?),updated_at=? WHERE status NOT IN ('done','failed','cancelled')",why,now,now);
    run("UPDATE tool_calls SET state='error',output=?,updated_at=? WHERE state IN ('planned','invalid','pending','approved','denied','waiting','running')",why,now);
    counts.approvals=run("UPDATE approvals SET status='void',decided_at=COALESCE(decided_at,?) WHERE status IN ('pending','approved')",now);
    const schema=db.prepare('PRAGMA user_version').get().user_version,employment=schema>=9;
    if(employment)run("UPDATE agents SET state=CASE WHEN fired_at IS NULL THEN 'idle' ELSE 'offline' END,updated_at=? WHERE state<>CASE WHEN fired_at IS NULL THEN 'idle' ELSE 'offline' END",now);
    else run("UPDATE agents SET state='idle',updated_at=? WHERE state<>'idle'",now);
    for(const a of db.prepare('SELECT id,provider FROM agents').all()){
      let p;try{p=JSON.parse(a.provider);}catch{p=null;}
      if(p?.kind==='openai-compatible'&&p.remote!==false){p.remote=false;run('UPDATE agents SET provider=?,updated_at=? WHERE id=?',JSON.stringify(p),now,a.id);counts.agents++;}
    }
    if(schema>=10)restoreClasses(db);
    if(has('checks')){counts.checks=run('DELETE FROM checks');run("UPDATE check_runs SET status='interrupted',finished_at=COALESCE(finished_at,?) WHERE status='running'",now);}
    if(has('workflows')){
      counts.workflows=run('UPDATE workflows SET enabled=0,next_run_at=NULL WHERE enabled<>0 OR next_run_at IS NOT NULL');
      run("UPDATE workflow_runs SET status='cancelled' WHERE status IN ('running','waiting')");
      run("UPDATE workflow_steps SET status='cancelled' WHERE status IN ('pending','running','waiting')");
    }
    if(has('plugins')){
      const office=employment?officeBackupRecord(db):null;
      const calendar=schema>=10?calendarBackupRecord(db):null;
      const spreadsheet=schema>=10?spreadsheetBackupRecord(db):null;
      const timeTracker=schema>=10?timeTrackerBackupRecord(db):null;
      const conference=schema>=10?conferenceBackupRecords(db):[];
      const crm=schema>=10?crmBackupRecord(db):null;
      counts.plugins=run('DELETE FROM plugins');run('DELETE FROM plugin_versions');run('DELETE FROM settings');
      if(office)run('INSERT INTO settings(key,value) VALUES(?,?)',office.key,office.value);
      if(calendar)run('INSERT INTO settings(key,value) VALUES(?,?)',calendar.key,calendar.value);
      if(spreadsheet)run('INSERT INTO settings(key,value) VALUES(?,?)',spreadsheet.key,spreadsheet.value);
      if(timeTracker)run('INSERT INTO settings(key,value) VALUES(?,?)',timeTracker.key,timeTracker.value);
      if(crm)run('INSERT INTO settings(key,value) VALUES(?,?)',crm.key,crm.value);
      for(const record of conference)run('INSERT INTO settings(key,value) VALUES(?,?)',record.key,record.value);
    }
    if(has('workers')){counts.workers=run("UPDATE workers SET status='revoked',revoked_at=COALESCE(revoked_at,?) WHERE status='active'",now);
      run("UPDATE worker_jobs SET status='cancelled',finished_at=COALESCE(finished_at,?) WHERE status IN ('queued','leased')",now);}
    db.prepare("INSERT INTO events(at,type,agent_id,task_id,data) VALUES(?,'harness.restored',NULL,NULL,?)").run(now,eventData('harness.restored',counts));
    folders=db.prepare('SELECT folder FROM projects').all().map(r=>r.folder);
    db.exec('COMMIT;');
  }catch(e){try{db.exec('ROLLBACK;');}catch{}throw e;}
  finally{db.close();}
  return {counts,folders};
}
function exportBackup(mall,parent,{strict=false}={}){
  const dir=rootChecked(parent),source=rootChecked(mall.root);
  const target=fs.mkdtempSync(path.join(dir,'liminal-world-backup-'));
  const entries=[];
  let size=0;
  const record=(file,data)=>{
    size+=data.length;
    if(size>MAX_BYTES||entries.length>=MAX_ENTRIES)throw Error('Backup exceeds the verified size limit.');
    entries.push({file,bytes:data.length,sha256:hash(data)});
  };
  const store=(name,db)=>{
    const snapshot=path.join(target,name);
    fs.mkdirSync(path.dirname(snapshot),{recursive:true,mode:0o700});
    db.prepare('VACUUM INTO ?').run(snapshot);
    fs.chmodSync(snapshot,0o600);
    record(name,proper(snapshot));
  };
  const put=(file,data)=>{
    record(file,data);
    writePrivate(path.join(target,file),data);
  };
  try{
    for(const name of Object.keys(STORES)){
      const liveFile=path.join(source,name);
      if(!checkOptional(liveFile))continue;
      for(const sidecar of SIDECARS)checkOptional(liveFile+sidecar);
      if(name==='mall.db'){store(name,mall.db);continue;}
      const db=new DatabaseSync(liveFile,{readOnly:true});
      try{db.exec('PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=1500;');store(name,db);}finally{db.close();}
    }
    for(const p of mall.summary().projects){
      const sample=mall.snapshot(p.id);
      put(p.id+'/README.md',Buffer.from(sample.readme,'utf8'));
      for(const [name,value] of Object.entries(sample.docs))put(p.id+'/'+name,Buffer.from(value,'utf8'));
    }
    writePrivate(path.join(target,'manifest.json'),JSON.stringify({version:2,scope:SCOPES[2],entries},null,2));
    const verified=inspectBackup(target,{strict});
    return {folder:target,files:entries.length,bytes:size,...(strict?{manifestSha256:verified.manifestSha256}:{})};
  }catch(e){
    fs.rmSync(target,{recursive:true,force:true});throw e;
  }
}
function inspectBackup(dir,{expectedManifest=null,strict=false}={}) {
  const root=rootChecked(dir);
  const raw=proper(path.join(root,'manifest.json'),MAX_MANIFEST);
  if(expectedManifest!==null&&hash(raw)!==expectedManifest)throw Error('Backup manifest changed after review.');
  const m=JSON.parse(strict?new TextDecoder('utf-8',{fatal:true}).decode(raw):raw.toString('utf8'));
  const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
  if(![1,2].includes(m?.version)||m.scope!==SCOPES[m.version]||
    !Array.isArray(m.entries)||!m.entries.length||m.entries.length>MAX_ENTRIES)throw Error('Unsupported backup manifest.');
  if(strict&&(m.version!==2||!exact(m,['version','scope','entries'])))throw Error('Invalid enterprise world manifest.');
  const data=new Map();let size=0;
  for(const row of m.entries){
    if(!row||typeof row.file!=='string'||data.has(row.file)||!Number.isSafeInteger(row.bytes)||row.bytes<0||
      row.bytes>MAX_BYTES||typeof row.sha256!=='string'||!HASH.test(row.sha256))throw Error('Invalid backup entry.');
    if(strict&&!exact(row,['file','bytes','sha256']))throw Error('Invalid enterprise world manifest entry.');
    const sample=SAMPLE.exec(row.file);
    if(!(row.file==='mall.db'||(m.version===2&&Object.hasOwn(STORES,row.file))||(sample&&ID.test(sample[1]))))
      throw Error('Invalid backup entry path.');
    size+=row.bytes;
    if(size>MAX_BYTES)throw Error('Backup exceeds the verified size limit.');
    const entryPath=path.join(root,row.file);
    if(checkFile(entryPath).size!==row.bytes)throw Error('Backup checksum did not match.');
    const material=proper(entryPath,row.bytes);
    if(material.length!==row.bytes||hash(material)!==row.sha256)throw Error('Backup checksum did not match.');
    if(strict&&sample){
      if(material.length>16384)throw Error('Enterprise snapshot sample exceeds its size limit.');
      new TextDecoder('utf-8',{fatal:true}).decode(material);
    }
    data.set(row.file,material);
  }
  if(!data.has('mall.db'))throw Error('No database in backup.');
  const projects=verifyDatabases(data,{strict});
  for(const id of projects)if(!data.has(id+'/README.md'))throw Error('Backup sample is missing its README.');
  for(const name of data.keys()){
    const entry=SAMPLE.exec(name);
    if(entry&&!projects.has(entry[1]))throw Error('Backup sample belongs to another project.');
  }
  return {data,size,manifestSha256:hash(raw)};
}
function restoreBackup(from,newProfile,options){
  const {data}=inspectBackup(from,options);
  const destination=path.resolve(newProfile);
  const parent=rootChecked(path.dirname(destination));
  if(path.join(parent,path.basename(destination))!==destination)throw Error('Invalid restore destination.');
  fs.mkdirSync(destination,{recursive:false,mode:0o700}); // refuses any existing profile
  try{
    for(const [name,bytes] of data)writePrivate(path.join(destination,name),bytes);
    // A valid snapshot may have a project with no matching guide files.
    for(const name of data.keys()){
      const entry=SAMPLE.exec(name);
      if(entry?.[2]==='README.md')fs.mkdirSync(path.join(destination,entry[1],'docs'),{recursive:true,mode:0o700});
    }
    const db=new DatabaseSync(path.join(destination,'mall.db'));
    try{
      db.exec('PRAGMA trusted_schema=OFF; BEGIN IMMEDIATE; UPDATE runtime SET paused=1 WHERE id=1;');
      if(db.prepare("SELECT 1 FROM sqlite_master WHERE name='night_jobs' AND type='table'").get()){
        db.prepare("UPDATE night_jobs SET status='cancelled',reason='Restored backup; re-authorize before scheduling.' WHERE status='queued'").run();
      }
      db.exec('COMMIT;');
    }finally{db.close();}
    if(data.has(HARNESS)){
      const {folders}=disarmHarness(path.join(destination,HARNESS));
      // Workspace files are not in a backup; each project gets an empty folder to work in.
      for(const folder of folders){
        if(!FOLDER.test(folder))throw Error('Invalid project folder in backup.');
        fs.mkdirSync(path.join(destination,'harness','workspaces',folder),{recursive:true,mode:0o700});
      }
    }
  }catch(e){fs.rmSync(destination,{recursive:true,force:true});throw e;}
  return destination;
}
module.exports={exportBackup,inspectBackup,restoreBackup};
