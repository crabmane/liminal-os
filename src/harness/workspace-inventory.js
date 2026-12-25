'use strict';
// Owner-only metadata snapshot, not an agent tool. No file contents are opened
// for reading. Linux O_PATH descriptors anchor every inspected component and
// fdinfo mount IDs reject mount aliases, including same-device bind mounts.
const fs=require('node:fs'),path=require('node:path');
const {redact}=require('./tools');
const {roster}=require('./engineering-evidence');
const LIMIT=200,DEPTH=2;
const identity=require('./workspace-identity');
const {supported,stat,fstat,same,mount,fdPath,openMetadata}=identity;
const EXT=new Set(['md','txt','html','htm','css','js','mjs','cjs','ts','tsx','jsx','py','gd','tscn','tres','json','csv','svg','png','jpg','jpeg','webp','glb','gltf','obj','blend','wav','ogg','mp3','mp4','webm']);
const uuid=v=>typeof v==='string'&&v.length===36&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const fail=()=>Error('Safe project file inventory unavailable. Links, mounts, changing paths and unsupported platforms are refused.');
function safeName(name){
 // Deliberately conservative ASCII display names, not a proof of absence of
 // secrets. Never emit hidden, known sensitive or credential-looking names.
 return typeof name==='string'&&/^[A-Za-z0-9][A-Za-z0-9_. -]{0,79}$/.test(name)&&!/[ .]$/.test(name)&&
 !/^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i.test(name)&&
 !/(secret|credential|password|passwd|token|private|auth|key|env|config|backup|wallet|cookie|session|node_modules|cache|vendor|dist|build)/i.test(name)&&redact(name)===name;
}
const fileSame=(a,b)=>same(a,b)&&a.isFile()&&b.isFile()&&a.nlink===1n&&b.nlink===1n&&a.size===b.size&&a.mtimeNs===b.mtimeNs&&a.ctimeNs===b.ctimeNs;
function workspaceInventory(h,projectId){
 if(!supported()||!uuid(projectId)||!h.db.isOpen)throw fail();
 const project=roster(h).projects.find(p=>p.id===projectId);
 if(!project)throw fail();
 let root,trusted;
 try{trusted=identity.trusted(h,projectId);root=trusted.project.abs;}catch{throw fail();}
 const chain=[h.folder,h.workspaces,root],held=[],observed=[],rows=[];
 let omitted=false,truncated=false,depthLimited=false,examined=0,rootMount;
 function verifyDirs(dirs){
  identity.trusted(h,projectId);
  for(const d of dirs){
   const now=stat(d.abs),fdNow=fstat(d.fd);
   if(!now.isDirectory()||!fdNow.isDirectory()||!same(d.before,now)||!same(now,fdNow)||fs.realpathSync(d.abs)!==d.abs||mount(d.fd)!==rootMount)throw fail();
  }
 }
 function directory(abs,target,parentMount){
  const before=stat(target);
  if(!before.isDirectory()||before.isSymbolicLink()||fs.realpathSync(abs)!==abs)throw fail();
  const fd=openMetadata(target,true);
  try{
   const got=fstat(fd),mid=mount(fd);
   if(!got.isDirectory()||!same(before,got)||!same(got,stat(abs))||parentMount!==undefined&&mid!==parentMount)throw fail();
   return {abs,fd,before,mid};
  }catch(e){fs.closeSync(fd);throw e;}
 }
 function walk(dirs,parts){
  verifyDirs(dirs);
  const dir=dirs.at(-1),handle=fs.opendirSync(fdPath(dir.fd),{encoding:'utf8',bufferSize:16});
  try{
   for(;;){
    if(examined>=LIMIT){truncated=true;break;}
    const e=handle.readSync();if(e===null)break;
    examined++;
    if(!safeName(e.name)){omitted=true;continue;}
    const rel=[...parts,e.name].join('/'),abs=path.join(dir.abs,e.name),target=path.join(fdPath(dir.fd),e.name);
    if(rel.length>161){omitted=true;continue;}
    const before=stat(target);
    if(before.isSymbolicLink()||!before.isDirectory()&&!before.isFile()){omitted=true;continue;}
    if(before.isDirectory()){
     const child=directory(abs,target,rootMount);
     observed.push({kind:'directory',...child});
     verifyDirs([...dirs,child]);rows.push({path:rel,kind:'directory',bytes:null});
     if(parts.length+1<DEPTH)walk([...dirs,child],[...parts,e.name]);else depthLimited=true;
     verifyDirs([...dirs,child]);
    }else{
     if(before.nlink!==1n||!EXT.has(e.name.split('.').at(-1).toLowerCase())||!e.name.includes('.')||before.size<0n||before.size>BigInt(Number.MAX_SAFE_INTEGER)){omitted=true;continue;}
     const fd=openMetadata(target);
     try{const actual=fstat(fd);
      if(!fileSame(before,actual)||mount(fd)!==rootMount||!fileSame(actual,stat(abs))||fs.realpathSync(abs)!==abs)throw fail();
      verifyDirs(dirs);
      observed.push({kind:'file',abs,fd,before:actual});rows.push({path:rel,kind:'file',bytes:Number(actual.size)});
     }catch(e){fs.closeSync(fd);throw e;}
    }
   }
  }finally{handle.closeSync();}
  verifyDirs(dirs);
 }
 try{
  for(const [i,abs] of chain.entries()){
   if(!path.isAbsolute(abs)||i&&path.dirname(abs)!==chain[i-1])throw fail();
   const d=directory(abs,i?path.join(fdPath(held.at(-1).fd),path.basename(abs)):abs,rootMount);
   held.push(d);if(i===0)rootMount=d.mid;
   const original=[trusted.root,trusted.workspaces,trusted.project][i];
   if(!same(d.before,original.before)||d.mid!==original.mid)throw fail();
  }
  walk(held,[]);
  if(h.project(projectId).workspace!==root)throw fail();
  verifyDirs(held);
  // Hold at most LIMIT metadata descriptors until the final review, so an
  // earlier emitted path renamed or replaced during the walk is refused.
  for(const item of observed){
   if(item.kind==='directory')verifyDirs([item]);
   else if(!fileSame(item.before,fstat(item.fd))||!fileSame(item.before,stat(item.abs))||mount(item.fd)!==rootMount||fs.realpathSync(item.abs)!==item.abs)throw fail();
  }
  verifyDirs(held);
  rows.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
  return {version:1,projectId,entries:rows,omitted,truncated,depthLimited};
 }catch{throw fail();}
 finally{for(const d of [...observed,...held].reverse())fs.closeSync(d.fd);}
}
module.exports={workspaceInventory,supported};
