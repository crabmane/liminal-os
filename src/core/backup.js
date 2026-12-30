'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{createHash,randomBytes}=require('node:crypto');
const {DatabaseSync}=require('node:sqlite');
const {migrate,MIGRATIONS,SCHEMA}=require('../harness/db');
const {check:eventData}=require('../harness/events');
const {officeBackupRecord}=require('../harness/office');
const {restoreClasses}=require('../harness/classes');
const {restoreOrganization}=require('../harness/org');
const {restorePersonnel}=require('../harness/personnel');
const {restoreAutonomy}=require('../harness/autonomy');
const {restoreAcademy}=require('../harness/academy');
const {restoreTreasury}=require('../harness/treasury');
const {restoreLibrary}=require('../harness/library');
const {restoreMemoryBank}=require('../harness/memory');
const {restorePlanning}=require('../harness/planning');
const {restoreModels}=require('../harness/models');
const {restoreLedger}=require('../harness/ledger');
const {restoreCampaigns}=require('../harness/campaigns');
const {restoreSites}=require('../harness/web-studio');
const {restoreMedia}=require('../harness/media');
const {restoreWatches}=require('../harness/watch');
const {restoreComms}=require('../harness/comms');
const {writeVault,readVault,checkPassphrase,validName,fold,DAMAGED}=require('./vault');
const MAX_BYTES=64*1024*1024,MAX_ENTRIES=340,MAX_MANIFEST=96*1024;
const SIDECARS=['-wal','-shm','-journal'];
// Version 3 is one streamed file (src/core/vault.js) that also holds the projects' workspace files.
const DB_MAX=2*1024**3,LIMIT=20*1024**3,FILE_MAX=2*1024**3,SPARE=200*1024*1024,BUFFERED=8*1024*1024,NAMED=50;
const SUMMARY='backup.json',WORKSPACES='harness/workspaces/';
const FILES_NOTE='Project files are included. Git repositories are not: a restored project has its files and no history, and branches that were never merged are not in the backup.';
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
function checkOptional(file,limit) {
  try{checkFile(file,limit);return true;}catch(e){if(e.code==='ENOENT')return false;throw e;}
}
function proper(file,limit=MAX_BYTES){
  checkFile(file,limit);
  // Read one bounded snapshot, not a buffer sized by the file after validation.
  const fd=fs.openSync(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW??0));
  try{
    const info=fs.fstatSync(fd),size=info.size;
    if(!info.isFile()||info.nlink!==1||size>limit)throw Error('Invalid backup file.');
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
function verifyDatabases(data){
  const working=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'liminal-backup-verify-'));
  try{
    // Verify the exact captured bytes in a fresh directory, never opening archive
    // SQLite sidecars (which might exist without being listed in the manifest).
    for(const [name,bytes] of data)if(Object.hasOwn(STORES,name))writePrivate(path.join(working,name),bytes);
    return verifyIn(working,[...data.keys()]);
  }finally{fs.rmSync(working,{recursive:true,force:true});}
}
function verifyIn(working,names){
  let projects;
  for(const name of names){
    if(!Object.hasOwn(STORES,name))continue;
    const file=path.join(working,name);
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
    }finally{db.close();}
  }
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
// data-only employee desk may survive the settings wipe; it grants no authority.
function disarmHarness(file,now=Date.now()){
  const db=new DatabaseSync(file);
  const counts={tasks:0,approvals:0,checks:0,workflows:0,plugins:0,workers:0,agents:0};
  let folders=[];
  try{
    db.exec('PRAGMA trusted_schema=OFF; PRAGMA foreign_keys=OFF; BEGIN IMMEDIATE;');
    const has=(t)=>!!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t);
    const run=(sql,...args)=>Number(db.prepare(sql).run(...args).changes);
    const why='Restored from a backup; start it again if you still want it.';
    run('DELETE FROM events WHERE NOT json_valid(data)'); // every page reads the log, and one entry it cannot read would close them all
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
    // The organization's own written record carries no grant; rows this build would not have written are dropped.
    if(schema>=11)restoreOrganization(db);
    // Titles, ranks and reviews are names and words on a file. They grant nothing, and are kept only in the shape this build writes.
    if(schema>=12)restorePersonnel(db);
    // An autonomy level only narrows what an agent may do, so it is kept; one outside the ladder becomes the lowest.
    if(schema>=13)restoreAutonomy(db);
    // Standing instructions are words put in front of a model, so each comes back switched off for the person to read first.
    if(schema>=14)restoreAcademy(db);
    // A spending limit only holds work back, so valid ones are kept.
    if(schema>=15)restoreTreasury(db);
    if(schema>=16)restoreLibrary(db);
    if(schema>=17)restoreMemoryBank(db);
    if(schema>=18)restorePlanning(db);
    if(schema>=19)restoreModels(db);
    // The Ledger reads its rows whole: a row it could not read, or would not have written, is dropped so the page still opens.
    if(schema>=21)restoreLedger(db);
    // An approval of a campaign piece is the owner's decision in this app: it is asked again, and rows the desk would not have written are dropped.
    if(schema>=22)restoreCampaigns(db);
    // A backup holds no workspace files and no pictures: a site is a draft again, and its checks and pictures are made again here.
    if(schema>=23)restoreSites(db);
    // Media files stay in the project folders, which a backup does not hold: no production stands approved and no file stays attached until its file is read here.
    if(schema>=24)restoreMedia(db);
    // What a workflow watched is not in a backup, and a webhook secret made in another world opens nothing here.
    if(schema>=25)restoreWatches(db);
    // An access another program had to the other world opens nothing here, and what it had proposed is void.
    if(schema>=26)restoreComms(db);
    if(has('checks')){counts.checks=run('DELETE FROM checks');run("UPDATE check_runs SET status='interrupted',finished_at=COALESCE(finished_at,?) WHERE status='running'",now);}
    if(has('workflows')){
      counts.workflows=run('UPDATE workflows SET enabled=0,next_run_at=NULL WHERE enabled<>0 OR next_run_at IS NOT NULL');
      run("UPDATE workflow_runs SET status='cancelled' WHERE status IN ('running','waiting')");
      run("UPDATE workflow_steps SET status='cancelled' WHERE status IN ('pending','running','waiting')");
    }
    if(has('plugins')){
      const office=employment?officeBackupRecord(db):null;
      // Keeping the sandbox on only narrows what a check can do, so a restore never turns it off.
      const boxed=db.prepare("SELECT key,value FROM settings WHERE key='checks.sandbox' AND value='on'").get();
      counts.plugins=run('DELETE FROM plugins');run('DELETE FROM plugin_versions');run('DELETE FROM settings');
      for(const kept of [office,boxed])if(kept)run('INSERT INTO settings(key,value) VALUES(?,?)',kept.key,kept.value);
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
function exportBackup(mall,parent){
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
    inspectBackup(target);
    return {folder:target,files:entries.length,bytes:size};
  }catch(e){
    fs.rmSync(target,{recursive:true,force:true});throw e;
  }
}
function inspectBackup(dir) {
  const root=rootChecked(dir);
  const m=JSON.parse(proper(path.join(root,'manifest.json'),MAX_MANIFEST).toString('utf8'));
  if(![1,2].includes(m?.version)||m.scope!==SCOPES[m.version]||
    !Array.isArray(m.entries)||!m.entries.length||m.entries.length>MAX_ENTRIES)throw Error('Unsupported backup manifest.');
  const data=new Map();let size=0;
  for(const row of m.entries){
    if(!row||typeof row.file!=='string'||data.has(row.file)||!Number.isSafeInteger(row.bytes)||row.bytes<0||
      row.bytes>MAX_BYTES||typeof row.sha256!=='string'||!HASH.test(row.sha256))throw Error('Invalid backup entry.');
    const sample=SAMPLE.exec(row.file);
    if(!(row.file==='mall.db'||(m.version===2&&Object.hasOwn(STORES,row.file))||(sample&&ID.test(sample[1]))))
      throw Error('Invalid backup entry path.');
    size+=row.bytes;
    if(size>MAX_BYTES)throw Error('Backup exceeds the verified size limit.');
    const entryPath=path.join(root,row.file);
    if(checkFile(entryPath).size!==row.bytes)throw Error('Backup checksum did not match.');
    const material=proper(entryPath,row.bytes);
    if(material.length!==row.bytes||hash(material)!==row.sha256)throw Error('Backup checksum did not match.');
    data.set(row.file,material);
  }
  if(!data.has('mall.db'))throw Error('No database in backup.');
  const projects=verifyDatabases(data);
  for(const id of projects)if(!data.has(id+'/README.md'))throw Error('Backup sample is missing its README.');
  for(const name of data.keys()){
    const entry=SAMPLE.exec(name);
    if(entry&&!projects.has(entry[1]))throw Error('Backup sample belongs to another project.');
  }
  return {data,size};
}
// What every restore does after its files are in place, so that nothing in them can start by itself.
function settle(destination,names){
  // A valid snapshot may have a project with no matching guide files.
  for(const name of names){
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
  if(names.includes(HARNESS)){
    const {folders}=disarmHarness(path.join(destination,HARNESS));
    // Workspace files are not in a backup; each project gets an empty folder to work in.
    for(const folder of folders){
      if(!FOLDER.test(folder))throw Error('Invalid project folder in backup.');
      fs.mkdirSync(path.join(destination,'harness','workspaces',folder),{recursive:true,mode:0o700});
    }
  }
}
// A restore is built in a private folder beside its destination and renamed into place only once it is
// whole and disarmed, so a crash leaves nothing that could be opened and start work. The marker says
// this code made the folder; only such a folder is swept once it is a day old.
const STAGING=/^\.restoring-[a-f0-9]{16}$/,MARKER='.liminal-restore',MARK='LIMINAL restore staging\n',STALE=86400000;
function sweepStaging(parent){
  let names;
  try{names=fs.readdirSync(parent);}catch{return;}
  for(const name of names){
    if(!STAGING.test(name))continue;
    const dir=path.join(parent,name),marker=path.join(dir,MARKER);
    try{
      const info=fs.lstatSync(marker);
      if(fs.lstatSync(dir).isDirectory()&&info.isFile()&&info.size===MARK.length&&Date.now()-info.mtimeMs>STALE&&fs.readFileSync(marker,'utf8')===MARK)removeFolder(dir);
    }catch{/* not one of ours, or already gone */}
  }
}
function staged(folder){
  const destination=path.resolve(folder);
  const parent=rootChecked(path.dirname(destination));
  if(path.join(parent,path.basename(destination))!==destination)throw Error('Invalid restore destination.');
  const free=()=>{
    if(fs.lstatSync(destination,{throwIfNoEntry:false}))throw Object.assign(Error('EEXIST: choose a new folder. Nothing was overwritten.'),{code:'EEXIST'});
  };
  free();
  sweepStaging(parent);
  const dir=path.join(parent,'.restoring-'+randomBytes(8).toString('hex'));
  fs.mkdirSync(dir,{mode:0o700});
  fs.writeFileSync(path.join(dir,MARKER),MARK,{flag:'wx',mode:0o600});
  const publish=()=>{
    fs.rmSync(path.join(dir,MARKER));
    free();
    // Windows refuses for a moment while a scanner still holds a file that was just written.
    for(let attempt=0;;attempt++){
      try{fs.renameSync(dir,destination);return destination;}catch(e){
        if(attempt>=20||!['EPERM','EACCES','EBUSY'].includes(e.code))throw e;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,100);
      }
    }
  };
  return {dir,publish,discard:()=>removeFolder(dir)};
}
function restoreBackup(from,newProfile){
  const {data}=inspectBackup(from);
  const stage=staged(newProfile);
  try{
    for(const [name,bytes] of data)writePrivate(path.join(stage.dir,name),bytes);
    settle(stage.dir,[...data.keys()]);
    return stage.publish();
  }catch(e){stage.discard();throw e;}
}
// Git's own idea of a repository folder: `.git` in any case, its NTFS short name, and either with the
// characters HFS+ ignores. PR 273 adds `repoFolder` to src/harness/tools.js; use that one once it is on main.
const HFS_IGNORED=/[\u200c-\u200f\u202a-\u202e\u206a-\u206f\ufeff]/g;
const repoFolder=(name)=>/^(\.git|git~\d+)[. ]*(:.*)?$/i.test(name.replace(HFS_IGNORED,''));
// A name a restore could not write on every system this app runs on.
const unwritable=(name)=>/^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³]|conin\$|conout\$)\s*(\..*)?$/i.test(name)||
  /[<>:"|?*\\\x00-\x1f\x7f]/.test(name)||/[. ]$/.test(name);
const mb=(n)=>Math.ceil(n/1048576)+' MB';
const privateFolder=(what)=>fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'liminal-backup-'+what+'-'));
const removeFolder=(dir)=>fs.rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:100});

// The files of one project that can be backed up, in a fixed order, and a count of what cannot.
// Gone or replaced is "changed"; refused or locked is "unreadable". Anything else stops the backup.
const gone=(e)=>['ENOENT','ENOTDIR','ELOOP'].includes(e.code),refused=(e)=>['EACCES','EPERM','EBUSY'].includes(e.code);
function skipped(left,e,project,at){
  if(!gone(e)&&!refused(e))throw e;
  (gone(e)?left.changed:left.unreadable).push({project,path:at});
}
function leftName(left,project,at){
  left.names++;
  if(left.named.length<NAMED)left.named.push({project,path:short(at,400)});
}
function walkWorkspace(top,prefix,project,perFile,left){
  const files=[];
  const visit=(dir,rel)=>{
    let names;
    try{
      if(fs.realpathSync(dir)!==dir){left.links++;return;}
      names=fs.readdirSync(dir).sort();
    }catch(e){skipped(left,e,project,rel||'.');return;}
    const seen=new Set();
    for(const name of names){
      if(repoFolder(name)){left.repositories++;continue;}
      const at=rel?rel+'/'+name:name,abs=path.join(dir,name);
      if(unwritable(name)||seen.has(fold(name))||!validName(prefix+at)){leftName(left,project,at);continue;}
      let info;
      try{info=fs.lstatSync(abs);}catch(e){
        // A name that is not valid text cannot be opened again by the name it was listed under.
        if(e.code==='ENOENT'&&name.includes('\ufffd'))leftName(left,project,at);else skipped(left,e,project,at);
        continue;
      }
      seen.add(fold(name));
      if(info.isDirectory())visit(abs,at);
      else if(!info.isFile()||info.nlink!==1)left.links++;
      else if(info.size>perFile)left.tooBig.push({project,path:at,size:info.size});
      else files.push({abs,name:prefix+at,path:at,project,size:info.size});
    }
  };
  let info;
  try{info=fs.lstatSync(top);}catch(e){if(e.code!=='ENOENT')skipped(left,e,project,'.');return files;}
  if(info.isDirectory())visit(top,'');else left.links++;
  return files;
}
// One unchanging copy of a file, in memory if small and in `stage` if not. A file that changes while
// it is read is read once more, and then given up.
async function steadyCopy(file,stage,perFile,afterRead,signal,beforeStage){
  for(let attempt=0;attempt<2;attempt++){
    let handle,out;
    try{
      if(fs.realpathSync(path.dirname(file.abs))!==path.dirname(file.abs))return null;
      handle=await fs.promises.open(file.abs,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW??0)|(fs.constants.O_NONBLOCK??0));
      const before=await handle.stat();
      if(!before.isFile()||before.nlink!==1)return null;
      if(before.size>perFile)return {tooBig:before.size};
      const small=before.size<=BUFFERED,buffer=Buffer.alloc(small?before.size:1048576);
      if(!small){beforeStage(before.size);out=await fs.promises.open(stage,'w',0o600);}
      let got=0;
      while(got<before.size){
        signal?.throwIfAborted();
        const at=small?got:0;
        const {bytesRead}=await handle.read(buffer,at,Math.min(buffer.length-at,before.size-got),got);
        if(!bytesRead)break;
        if(out)await out.writeFile(buffer.subarray(0,bytesRead));
        got+=bytesRead;
      }
      await afterRead?.(file.abs);
      const after=await handle.stat();
      if(got===before.size&&after.size===before.size&&after.mtimeMs===before.mtimeMs&&after.ctimeMs===before.ctimeMs)
        return {size:got,x:(before.mode&0o100)!==0,open:small?()=>buffer:()=>fs.createReadStream(stage)};
    }catch(e){
      if(refused(e))return {unreadable:true};
      if(!gone(e))throw e;
    }finally{await handle?.close();await out?.close();}
  }
  return null;
}
// Writes the world as one backup file, then reads it back before saying it was made.
// `afterRead` and `statfs` are for tests.
async function exportWorld(mall,file,{passphrase=null,label='World',limitBytes=LIMIT,fileLimit=FILE_MAX,databaseLimit=DB_MAX,afterRead=null,statfs=fs.statfsSync,signal=null,onProgress=null}={}){
  if(passphrase!==null&&passphrase!==undefined)checkPassphrase(passphrase);
  const source=rootChecked(mall.root),target=path.resolve(file);
  const parent=rootChecked(path.dirname(target));
  if(fs.existsSync(target))throw Error('Choose a new name. Nothing was overwritten.');
  signal?.throwIfAborted();
  const work=privateFolder('export');
  try{
    const databases=[],samples=[],files=[],projects=[];
    const left={links:0,repositories:0,names:0,named:[],tooBig:[],changed:[],unreadable:[]};
    for(const name of Object.keys(STORES)){
      const liveFile=path.join(source,name);
      // Said apart from the redirect check, so that a big database is not reported as tampering.
      const sized=(file,what)=>{
        const size=fs.lstatSync(file,{throwIfNoEntry:false})?.size??0;
        if(size>databaseLimit)throw Error(`The database ${what} is ${mb(size)}, and a database in a backup may be at most ${mb(databaseLimit)}. No backup was made.`);
      };
      sized(liveFile,name);
      if(!checkOptional(liveFile,databaseLimit))continue;
      for(const sidecar of SIDECARS){sized(liveFile+sidecar,name+sidecar);checkOptional(liveFile+sidecar,databaseLimit);}
      signal?.throwIfAborted();
      const snapshot=path.join(work,name);
      fs.mkdirSync(path.dirname(snapshot),{recursive:true,mode:0o700});
      if(name==='mall.db')mall.db.prepare('VACUUM INTO ?').run(snapshot);
      else{
        const db=new DatabaseSync(liveFile,{readOnly:true});
        try{db.exec('PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=1500;');db.prepare('VACUUM INTO ?').run(snapshot);}finally{db.close();}
      }
      fs.chmodSync(snapshot,0o600);
      sized(snapshot,name);
      databases.push({name,size:checkFile(snapshot,databaseLimit).size,open:()=>fs.createReadStream(snapshot)});
    }
    const sample=(name,text)=>{const data=Buffer.from(text,'utf8');samples.push({name,size:data.length,open:()=>data});};
    for(const p of mall.summary().projects){
      const found=mall.snapshot(p.id);
      sample(p.id+'/README.md',found.readme);
      for(const [name,value] of Object.entries(found.docs))sample(p.id+'/'+name,value);
    }
    if(databases.some(d=>d.name===HARNESS)){
      const db=new DatabaseSync(path.join(work,HARNESS),{readOnly:true});
      try{
        for(const {name,folder} of db.prepare('SELECT name,folder FROM projects ORDER BY created_at').all()){
          if(!FOLDER.test(folder))throw Error('A project has a folder name that is not allowed, so no backup was made.');
          projects.push({name,folder,files:0,bytes:0});
        }
      }finally{db.close();}
    }
    for(const p of projects){
      const top=path.join(source,'harness','workspaces',p.folder);
      for(const found of walkWorkspace(top,WORKSPACES+p.folder+'/',p.name,fileLimit,left))files.push({...found,into:p});
    }
    // Refused before writing, with the room it would take: the content, plus what the container adds.
    const content=[...databases,...samples,...files].reduce((n,e)=>n+e.size,0);
    let need=content+Math.ceil(content/1048576)*32+(databases.length+samples.length+files.length+1)*600+65536;
    const disk=statfs(parent),room=Math.max(0,disk.bavail*disk.bsize-SPARE);
    // A large file is staged in the temp folder before it is written, and the check afterwards
    // extracts every database there: on the backup's own disk the larger of those two copies needs
    // room as well. It is no part of the backup's size.
    const shared=fs.statSync(work).dev===fs.statSync(parent).dev;
    const extracted=databases.reduce((n,d)=>n+d.size,0);
    let staging=shared?files.reduce((n,f)=>f.size>BUFFERED?Math.max(n,f.size):n,extracted):0;
    const fits=()=>{
      if(need>limitBytes)throw Error(`This backup needs about ${mb(need)}, and a backup may be at most ${mb(limitBytes)}.`);
      if(need+staging>room)throw Error(`This backup needs about ${mb(need+staging)}${staging?' with its temporary copy':''}, and that disk has ${mb(room)} free for it (${mb(SPARE)} is always left free). Free some room or choose another disk.`);
    };
    fits();

    let count=0,total=content,done=0,told=-Infinity;
    const onPiece=onProgress&&((length)=>{
      done+=length;
      const now=performance.now();
      if(now-told<100)return;
      told=now;
      onProgress({bytes:Math.min(done,total),total});
    });
    async function* entries(){
      for(const entry of [...databases,...samples]){count++;yield entry;}
      const stage=path.join(work,'stage');
      for(const found of files){
        signal?.throwIfAborted();
        const copy=await steadyCopy(found,stage,fileLimit,afterRead,signal,(size)=>{
          if(shared&&size>staging){staging=size;fits();}
        }),where={project:found.project,path:found.path};
        if(!copy||copy.size===undefined){
          total-=found.size;
          if(!copy)left.changed.push(where);
          else if(copy.unreadable)left.unreadable.push(where);
          else left.tooBig.push({...where,size:copy.tooBig});
        }else{
          // A file may have grown since it was measured: the room has to be checked again.
          need+=copy.size-found.size;total+=copy.size-found.size;
          fits();
          found.into.files++;found.into.bytes+=copy.size;count++;
          yield {name:found.name,size:copy.size,x:copy.x,open:copy.open};
        }
        fs.rmSync(stage,{force:true});
      }
      // Last, so that it can say what happened to every file.
      const data=Buffer.from(JSON.stringify({world:String(label).slice(0,80),projects,left}));
      yield {name:SUMMARY,size:data.length,open:()=>data};
    }
    const written=await writeVault(target,entries(),{passphrase,limitBytes,signal,onPiece,meta:{made:new Date().toISOString(),app:require('../../package.json').version}});
    try{await (await openWorld(target,{passphrase,limitBytes,signal})).vault.close();signal?.throwIfAborted();}
    catch(e){fs.rmSync(target,{force:true});throw e;}
    return {file:target,bytes:written.bytes,sha256:written.sha256,files:count,projects,left,note:FILES_NOTE};
  }finally{removeFolder(work);}
}
async function writeOut(vault,name,destination){
  const handle=await fs.promises.open(destination,fs.constants.O_WRONLY|fs.constants.O_CREAT|fs.constants.O_EXCL|(fs.constants.O_NOFOLLOW??0),0o600);
  try{for await(const piece of vault.pieces(name))await handle.writeFile(piece);}finally{await handle.close();}
}
// A workspace entry as [folder, path parts], if it passes the rules the export wrote it under.
function workspaceParts(name){
  const [folder,...parts]=name.slice(WORKSPACES.length).split('/');
  if(!FOLDER.test(folder)||!parts.length||parts.some(p=>repoFolder(p)||unwritable(p)))throw Error('Invalid backup entry path.');
  return [folder,parts];
}
const count=(value)=>Number.isSafeInteger(value)&&value>=0?value:0;
const short=(value,max)=>typeof value==='string'?value.replace(/[\x00-\x1f\x7f]/g,' ').slice(0,max):'';
// The backup's own note of what it left out, kept only in the shapes this file writes.
function leftOut(value){
  const list=(rows,size)=>(Array.isArray(rows)?rows:[]).slice(0,1000).map(r=>({project:short(r?.project,200),path:short(r?.path,400),...(size?{size:count(r?.size)}:{})}));
  return {links:count(value?.links),repositories:count(value?.repositories),names:count(value?.names),named:list(value?.named,false).slice(0,NAMED),
    tooBig:list(value?.tooBig,true),changed:list(value?.changed,false),unreadable:list(value?.unreadable,false)};
}
// Checks the whole file and everything in it. Returns the open vault, for a restore, and the preview.
async function openWorld(file,{passphrase=null,limitBytes=LIMIT,signal=null}={}){
  const vault=await readVault(file,{passphrase,limitBytes,signal});
  const work=privateFolder('verify');
  try{
    const names=[],workspace=[];
    let summary=null;
    for(const {name,size,x} of vault.entries){
      const sample=SAMPLE.exec(name);
      if(Object.hasOwn(STORES,name)){if(size>DB_MAX)throw Error('A database in this backup is too large.');names.push(name);}
      else if(sample&&ID.test(sample[1]))names.push(name);
      else if(name===SUMMARY&&size<=64*1024*1024)summary=name;
      else if(name.startsWith(WORKSPACES))workspace.push({name,size,x});
      else throw Error('Invalid backup entry path.');
    }
    if(!names.includes('mall.db')||!summary)throw Error('No database in backup.');
    const stores=names.filter(n=>Object.hasOwn(STORES,n));
    for(const name of stores){
      fs.mkdirSync(path.dirname(path.join(work,name)),{recursive:true,mode:0o700});
      await writeOut(vault,name,path.join(work,name));
    }
    const ids=verifyIn(work,stores);
    for(const id of ids)if(!names.includes(id+'/README.md'))throw Error('Backup sample is missing its README.');
    for(const name of names){
      const entry=SAMPLE.exec(name);
      if(entry&&!ids.has(entry[1]))throw Error('Backup sample belongs to another project.');
    }
    const counts={projects:0,agents:0,tasks:0,memories:0,documents:0,workflows:0,pluginsRemoved:0,checksRemoved:0};
    const projects=new Map();
    if(stores.includes(HARNESS)){
      const db=new DatabaseSync(path.join(work,HARNESS),{readOnly:true});
      try{
        db.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON;');
        const rows=(table)=>db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table)?db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n:0;
        Object.assign(counts,{agents:rows('agents'),tasks:rows('tasks'),memories:rows('memories'),documents:rows('library_documents'),
          workflows:rows('workflows'),pluginsRemoved:rows('plugins'),checksRemoved:rows('checks')});
        for(const {name,folder} of db.prepare('SELECT name,folder FROM projects ORDER BY created_at').all())
          projects.set(folder,{name:short(name,200),folder,files:0,bytes:0});
      }finally{db.close();}
    }
    counts.projects=projects.size;
    // A folder has one spelling and is never also a file, or two entries would land in one place.
    const places=new Map();
    for(const {name,size} of workspace){
      const [folder,parts]=workspaceParts(name),project=projects.get(folder);
      if(!project)throw Error('A file in this backup belongs to no project in it.');
      project.files++;project.bytes+=size;
      let at=folder;
      parts.forEach((part,i)=>{
        at+='/'+part;
        const file=i===parts.length-1,before=places.get(fold(at));
        if(before&&(before.file||file||before.at!==at))throw Error('Invalid backup entry path.');
        places.set(fold(at),{at,file});
      });
    }
    let told;
    try{told=JSON.parse((await vault.extract(summary)).toString('utf8'));}catch{throw Error(DAMAGED);}
    const preview={made:short(vault.meta.made,40)||null,app:short(vault.meta.app,40)||null,sealed:vault.sealed,world:short(told?.world,80),counts,
      projects:[...projects.values()],left:leftOut(told?.left),note:FILES_NOTE};
    return {vault,preview,names,workspace,folders:[...projects.keys()]};
  }catch(e){await vault.close();throw e;}
  finally{removeFolder(work);}
}
async function inspectWorld(file,options){
  const {vault,preview}=await openWorld(file,options);
  await vault.close();
  return preview;
}
// The same open file is checked and then restored, so it cannot be swapped in between.
async function restoreWorld(file,folder,options){
  const {vault,names,workspace}=await openWorld(file,options);
  try{
    const stage=staged(folder),destination=stage.dir;
    try{
      for(const name of names){
        const out=path.join(destination,name);
        fs.mkdirSync(path.dirname(out),{recursive:true,mode:0o700});
        await writeOut(vault,name,out);
      }
      settle(destination,names);
      for(const {name,x} of workspace){
        const [project,parts]=workspaceParts(name);
        let dir=path.join(destination,'harness','workspaces',project);
        for(const part of parts.slice(0,-1)){
          dir=path.join(dir,part);
          try{fs.mkdirSync(dir,{mode:0o700});}catch(e){if(e.code!=='EEXIST')throw e;}
          if(!fs.lstatSync(dir).isDirectory())throw Error('Invalid restore destination.');
        }
        const out=path.join(dir,parts.at(-1));
        await writeOut(vault,name,out);
        if(x)fs.chmodSync(out,0o700);
      }
      return stage.publish();
    }catch(e){stage.discard();throw e;}
  }finally{await vault.close();}
}
module.exports={exportBackup,inspectBackup,restoreBackup,exportWorld,inspectWorld,restoreWorld,FILES_NOTE};
