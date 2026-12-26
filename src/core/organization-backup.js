'use strict';
// A v1 organization envelope contains ONLY the current company's business
// profile and one existing selected-world backup. The latter remains a
// bounded verified snapshot; there is no live DB, token or workspace copy.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const {businessFields}=require('./organizations');
const {exportBackup,inspectBackup}=require('./backup');
const FILE='organization.json', LIMIT=64*1024;
const SCOPE='organization-selected-world';
const hash=value=>createHash('sha256').update(value).digest('hex');
const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
function folder(root,registry){
  const dir=path.resolve(root), stat=fs.lstatSync(dir);
  if(!stat.isDirectory()||stat.isSymbolicLink()||fs.realpathSync(dir)!==dir)throw Error('Backup folder is redirected.');
  // The installation base contains all organization profiles, including
  // legacy. Never read a backup or write an export into any live profile.
  const base=fs.realpathSync(registry.base),rel=path.relative(base,dir);
  if(rel===''||(!path.isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+path.sep)))
    throw Error('Choose a backup folder outside all organization profiles.');
  return dir;
}
function cleanWorldLabel(value){
  if(typeof value!=='string'||!value||value!==value.trim()||[...value].length>48||/[\p{Cc}\p{Cf}]/u.test(value))throw Error('Invalid backup world label.');
  return value;
}
function envelope(root){
  const filename=path.join(root,FILE),before=fs.lstatSync(filename);
  if(!before.isFile()||before.isSymbolicLink()||before.nlink!==1||before.size>LIMIT||fs.realpathSync(filename)!==filename)
    throw Error('Organization backup envelope is not a bounded private regular file.');
  const fd=fs.openSync(filename,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW??0)|(fs.constants.O_NONBLOCK??0));
  let raw;
  try{
    const st=fs.fstatSync(fd);
    if(!st.isFile()||st.nlink!==1||st.dev!==before.dev||st.ino!==before.ino||st.size>LIMIT)throw Error('Organization backup envelope changed.');
    const buf=Buffer.alloc(LIMIT+1);
    let count=0,n;
    while(count<buf.length&&(n=fs.readSync(fd,buf,count,buf.length-count,null))>0)count+=n;
    if(count!==st.size||count>LIMIT)throw Error('Organization backup envelope changed.');
    raw=buf.subarray(0,count);
  }finally{fs.closeSync(fd);}
  let m;
  try{m=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));}catch{throw Error('Invalid organization backup envelope.');}
  if(!exact(m,['version','scope','business','sourceWorld','manifestSha256'])||m.version!==1||m.scope!==SCOPE||
     typeof m.manifestSha256!=='string'||!/^[a-f0-9]{64}$/.test(m.manifestSha256))throw Error('Invalid organization backup envelope.');
  const clean=businessFields(m.business);
  if(!exact(m.business,Object.keys(clean))||Object.keys(clean).some(k=>clean[k]!==m.business[k]))throw Error('Noncanonical backup business profile.');
  cleanWorldLabel(m.sourceWorld);
  return {business:clean,sourceWorld:m.sourceWorld,manifestSha256:m.manifestSha256,envelopeSha256:hash(raw)};
}
function exportOrganizationBackup(registry,activeId,worlds,parent){
  const base=fs.realpathSync(registry.profileFor(activeId));
  const world=worlds.list().worlds.find(w=>w.id===worlds.activeId&&!w.archived);
  if(worlds.root!==base||!world)throw Error('Current world is outside the active organization.');
  const expected=world.id==='default'?base:path.join(base,'.multiverse',world.id);
  if(worlds.active.root!==expected)throw Error('Current world is outside the active organization.');
  const record=registry.list().organizations.find(org=>org.id===activeId);
  const {id,legacy,...business}=record;
  const metadata=businessFields(business);
  const destination=folder(parent,registry);
  const label=cleanWorldLabel(world.label);
  const backup=exportBackup(worlds.active,destination,{strict:true});
  // No arbitrary destination deletion. If publishing the envelope itself
  // fails, the already verified ordinary world snapshot remains usable.
  const data={version:1,scope:SCOPE,business:metadata,sourceWorld:label,manifestSha256:backup.manifestSha256};
  try{fs.writeFileSync(path.join(backup.folder,FILE),JSON.stringify(data,null,2)+'\n',{flag:'wx',mode:0o600});}
  catch{throw Error('World snapshot saved but organization envelope could not finish. Use Maintenance for world recovery.');}
  return {folderLabel:path.basename(backup.folder),files:backup.files,bytes:backup.bytes};
}
function inspectOrganizationBackup(registry,root,newName){
  const dir=folder(root,registry),meta=envelope(dir);
  const business=businessFields({...meta.business,name:newName});
  if(registry.list().organizations.some(org=>org.name.toLowerCase()===business.name.toLowerCase()))throw Error('An organization already has that name.');
  const verified=inspectBackup(dir,{expectedManifest:meta.manifestSha256,strict:true});
  return {name:business.name,sourceName:meta.business.name,sourceWorld:meta.sourceWorld,files:verified.data.size,bytes:verified.size,
    envelopeSha256:meta.envelopeSha256};
}
function restoreOrganizationBackup(registry,root,newName,expectedEnvelope){
  const dir=folder(root,registry),meta=envelope(dir);
  if(typeof expectedEnvelope!=='string'||meta.envelopeSha256!==expectedEnvelope)throw Error('Organization backup changed after review.');
  const business=businessFields({...meta.business,name:newName});
  // Fail on a replaced file before creating even the first legacy catalogue.
  // The existing restore also checks the pinned manifest and bytes again.
  inspectBackup(dir,{expectedManifest:meta.manifestSha256,strict:true});
  // Registry restore verifies the reviewed manifest again as well as every
  // listed byte, disarms execution, validates the new root, then publishes
  // the new organization. It never selects it or opens a live runtime.
  return registry.restore(business,dir,meta.manifestSha256);
}
module.exports={exportOrganizationBackup,inspectOrganizationBackup,restoreOrganizationBackup};
