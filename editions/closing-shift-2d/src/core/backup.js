'use strict';
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const {DatabaseSync}=require('node:sqlite');
const MAX_BYTES=24*1024*1024, MAX_ENTRIES=340;
const FILE=/^(?:mall\.db|(?:[a-f0-9-]{36})\/(?:README\.md|docs\/[a-z][a-z0-9-]{0,60}\.md))$/;
const hash=(value)=>createHash('sha256').update(value).digest('hex');
function proper(file){
  const info=fs.lstatSync(file);
  if(!info.isFile() || info.isSymbolicLink() || info.nlink!==1 || info.size>MAX_BYTES) throw Error('Invalid backup file.');
  return fs.readFileSync(file);
}
function rootChecked(dir){
  const full=path.resolve(dir);
  if(fs.realpathSync(full)!==full)throw Error('Linked paths cannot be used as a backup root.');
  return full;
}
function child(root,relative) {
  if(!FILE.test(relative))throw Error('Invalid backup entry path.');
  const exact=path.join(root,relative);
  if(fs.realpathSync(exact)!==exact)throw Error('Backup entry is redirected.');
  return exact;
}
function verifyDatabase(file){
  const db=new DatabaseSync(file,{readOnly:true});
  try{
    const ok=db.prepare('PRAGMA quick_check').get()?.quick_check;
    if(ok!=='ok' || !db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='receipts'").get())throw Error('Backup database did not pass verification.');
  }finally{db.close();}
}
function exportBackup(mall,parent){
  const dir=rootChecked(parent);
  const target=fs.mkdtempSync(path.join(dir,'liminal-workflow-backup-'));
  const entries=[];
  let size=0;
  const record=(file,data)=>{
    size+=data.length;
    if(size>MAX_BYTES||entries.length>=MAX_ENTRIES)throw Error('Backup exceeds the verified size limit.');
    entries.push({file,bytes:data.length,sha256:hash(data)});
  };
  const put=(file,data)=>{
    record(file,data);
    const destination=path.join(target,file);
    fs.mkdirSync(path.dirname(destination),{recursive:true});
    fs.writeFileSync(destination,data,{flag:'wx'});
  };
  try{
    const exported=path.join(target,'mall.db');
    mall.db.prepare('VACUUM INTO ?').run(exported);
    record('mall.db',proper(exported));
    for(const p of mall.summary().projects){
      const sample=mall.snapshot(p.id);
      put(p.id+'/README.md',Buffer.from(sample.readme,'utf8'));
      for(const [name,value] of Object.entries(sample.docs))put(p.id+'/'+name,Buffer.from(value,'utf8'));
    }
    fs.writeFileSync(path.join(target,'manifest.json'),JSON.stringify({version:1,scope:'workflows-and-samples',entries},null,2),{flag:'wx'});
    inspectBackup(target);
    return {folder:target,files:entries.length,bytes:size};
  }catch(e){
    fs.rmSync(target,{recursive:true,force:true});throw e;
  }
}
function inspectBackup(dir) {
  const root=rootChecked(dir);
  const manifestPath=path.join(root,'manifest.json');
  if(fs.realpathSync(manifestPath)!==manifestPath || fs.lstatSync(manifestPath).size>65536)throw Error('Invalid backup manifest.');
  const m=JSON.parse(proper(manifestPath).toString('utf8'));
  if(m?.version!==1||m.scope!=='workflows-and-samples'||!Array.isArray(m.entries)||!m.entries.length||m.entries.length>MAX_ENTRIES)throw Error('Unsupported backup manifest.');
  const seen=new Set(), data=new Map();let size=0;
  for(const row of m.entries){
    if(!row || typeof row.file!=='string'||seen.has(row.file)||!Number.isSafeInteger(row.bytes)||row.bytes<0||row.bytes>MAX_BYTES)throw Error('Invalid backup entry.');
    size+=row.bytes;
    if(size>MAX_BYTES)throw Error('Backup exceeds the verified size limit.');
    seen.add(row.file);
    const material=proper(child(root,row.file));
    if(material.length!==row.bytes||hash(material)!==row.sha256)throw Error('Backup checksum did not match.');
    data.set(row.file,material);
  }
  if(!seen.has('mall.db'))throw Error('No database in backup.');
  verifyDatabase(child(root,'mall.db'));
  return {data,size};
}
function restoreBackup(from,newProfile){
  const {data}=inspectBackup(from);
  const destination=path.resolve(newProfile);
  const parent=rootChecked(path.dirname(destination));
  if(path.join(parent,path.basename(destination))!==destination)throw Error('Invalid restore destination.');
  fs.mkdirSync(destination,{recursive:false}); // fails if the selected profile already exists
  try{
    for(const [name,bytes] of data){
      const output=path.join(destination,name);
      fs.mkdirSync(path.dirname(output),{recursive:true});fs.writeFileSync(output,bytes,{flag:'wx'});
    }
    const db=new DatabaseSync(path.join(destination,'mall.db'));
    try{
      db.exec('BEGIN IMMEDIATE; UPDATE runtime SET paused=1 WHERE id=1;');
      if(db.prepare("SELECT 1 FROM sqlite_master WHERE name='night_jobs' AND type='table'").get()){
        db.prepare("UPDATE night_jobs SET status='cancelled',reason='Restored backup; re-authorize before scheduling.' WHERE status='queued'").run();
      }
      db.exec('COMMIT;');
    }finally{db.close();}
  }catch(e){fs.rmSync(destination,{recursive:true,force:true});throw e;}
  return destination;
}
module.exports={exportBackup,inspectBackup,restoreBackup};
