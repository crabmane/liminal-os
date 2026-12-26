'use strict';
// Privileged fixed-name local artifact reader, shared by draft review and storyboard.
const fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const {TextDecoder}=require('node:util');
const {inside,redact}=require('./tools');
const LIMITS=Object.freeze({'research.md':65536,'campaign.md':65536,'review.md':65536,'storyboard.json':131072});
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const stat=p=>fs.lstatSync(p,{bigint:true}),fstat=fd=>fs.fstatSync(fd,{bigint:true});
const same=(a,b)=>a.dev===b.dev&&a.ino===b.ino;
const sameFile=(a,b)=>same(a,b)&&a.size===b.size&&a.mtimeNs===b.mtimeNs&&a.ctimeNs===b.ctimeNs&&b.isFile()&&b.nlink===1n;
const flags=fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0)|(fs.constants.O_NONBLOCK||0);
function readLocalArtifact(h,projectId,file){
  if(!uuid(projectId)||!Object.hasOwn(LIMITS,file))throw Error('Choose a listed project and fixed draft filename.');
  const max=LIMITS[file];
  let project;
  try{project=h.project(projectId);}catch{throw Error('The selected project is unavailable.');}
  const dirs=[h.folder,h.workspaces,project.workspace];
  const fds=[];
  let openedFile;
  try{
    // Reject links in the workspace's entire relative directory chain. On Linux,
    // open each next component via its held parent descriptor. On other systems
    // use portable before/after directory and descriptor identity checks.
    const anchored=process.platform==='linux'&&fs.existsSync('/proc/self/fd');
    const dirStats=[];
    for(let i=0;i<dirs.length;i++){
      const dir=dirs[i],before=stat(dir);
      if(!before.isDirectory()||before.isSymbolicLink()||fs.realpathSync(dir)!==dir)throw Error('Unsafe project workspace.');
      dirStats.push(before);
      if(anchored){
        const target=i===0?dir:path.join('/proc/self/fd',String(fds[i-1]),path.basename(dir));
        const fd=fs.openSync(target,flags|(fs.constants.O_DIRECTORY||0));fds.push(fd);
        const held=fstat(fd);
        if(!held.isDirectory()||!same(before,held))throw Error('Workspace changed.');
      }
    }
    const {abs}=inside(project.workspace,file);
    const verifyDirs=()=>{
      for(let i=0;i<dirs.length;i++){
        const s=stat(dirs[i]);
        if(!s.isDirectory()||s.isSymbolicLink()||!same(s,dirStats[i])||fs.realpathSync(dirs[i])!==dirs[i])throw Error('Workspace changed.');
        if(anchored&&!same(s,fstat(fds[i])))throw Error('Workspace changed.');
      }
    };
    verifyDirs();
    const before=stat(abs);
    if(!before.isFile()||before.isSymbolicLink()||before.nlink!==1n||before.size<1n||before.size>BigInt(max))throw Error('Not a bounded ordinary nonempty file.');
    const target=anchored?path.join('/proc/self/fd',String(fds.at(-1)),file):abs;
    openedFile=fs.openSync(target,flags);
    const held=fstat(openedFile);
    if(!sameFile(before,held)||!sameFile(held,stat(abs)))throw Error('Draft changed.');
    verifyDirs();
    const bytes=Buffer.alloc(Number(held.size));let total=0;
    while(total<bytes.length){
      const n=fs.readSync(openedFile,bytes,total,bytes.length-total,total);
      if(n===0)throw Error('Draft changed.');
      total+=n;
    }
    if(!sameFile(held,fstat(openedFile))||!sameFile(held,stat(abs)))throw Error('Draft changed.');
    verifyDirs();
    const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
    if(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text)||redact(text)!==text)throw Error('Not safe review text.');
    return {projectId,file,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),text,identity:{dev:String(held.dev),ino:String(held.ino),mtimeNs:String(held.mtimeNs),ctimeNs:String(held.ctimeNs)}};
  }catch{
    // Do not expose host paths, contents, platform errors or credentials.
    throw Error('Draft unavailable: a nonempty regular UTF-8 file of at most '+(max/1024)+' KiB is required. Links, unsafe text, unreadable or changing files are refused.');
  }finally{
    if(openedFile!==undefined)fs.closeSync(openedFile);
    for(const fd of fds.reverse())fs.closeSync(fd);
  }
}
module.exports={readLocalArtifact};
