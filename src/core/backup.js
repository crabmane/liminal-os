'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{createHash}=require('node:crypto');
const {DatabaseSync}=require('node:sqlite');
const MAX_BYTES=24*1024*1024,MAX_ENTRIES=340,MAX_MANIFEST=96*1024;
const SIDECARS=['-wal','-shm','-journal'];
const STORES=Object.freeze({
  'mall.db':['runtime','projects','receipts','audit'],
  'staff.db':['staff_profiles','staff_sessions','staff_history'],
  'housing.db':['layout','history'],
  'colony.db':['colony_state','crew_needs','factions','faction_members','faction_relations','colony_events','colony_seen','crew_chat'],
  'ecosystem.sqlite':['pack_versions','pack_actions','studios','studio_receipts','evaluations','promotion_actions'],
});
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
      }finally{db.close();}
    }
  }finally{fs.rmSync(working,{recursive:true,force:true});}
  return projects;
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
function restoreBackup(from,newProfile){
  const {data}=inspectBackup(from);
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
  }catch(e){fs.rmSync(destination,{recursive:true,force:true});throw e;}
  return destination;
}
module.exports={exportBackup,inspectBackup,restoreBackup};
