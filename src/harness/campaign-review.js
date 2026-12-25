'use strict';
// Owner-only fixed local artifact review, not workflow acceptance or publication.
const fs=require('node:fs'),path=require('node:path');
const {createHash,randomUUID}=require('node:crypto');
const {TextDecoder}=require('node:util');
const {inside,redact}=require('./tools');
const FILES=Object.freeze(['research.md','campaign.md','review.md']);
const DECISIONS=['accepted-for-draft','revisions-requested'];
const KEY='enterprise.campaign-review.v1',MAX_FILE=65536,MAX_RECORDS=300,MAX_BYTES=131072;
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const keys=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const validReceipt=x=>keys(x,['projectId','file','sha256','bytes','decision'])&&uuid(x.projectId)&&FILES.includes(x.file)&&digest(x.sha256)&&Number.isInteger(x.bytes)&&x.bytes>0&&x.bytes<=MAX_FILE&&DECISIONS.includes(x.decision);
const receiptKey=x=>x.projectId+':'+x.file;
function state(h){
  const row=h.get("SELECT CASE WHEN typeof(value)='text' AND length(CAST(value AS BLOB))<=? THEN value ELSE NULL END value FROM settings WHERE key=?",MAX_BYTES,KEY);
  if(!row)return {version:1,revision:null,receipts:[]};
  let x;
  try{ x=JSON.parse(row.value); }catch{}
  if(!keys(x,['version','revision','receipts'])||x.version!==1||!uuid(x.revision)||!Array.isArray(x.receipts)||x.receipts.length>MAX_RECORDS||!x.receipts.every(validReceipt)||new Set(x.receipts.map(receiptKey)).size!==x.receipts.length)
    throw Error('Saved campaign review data are invalid. Nothing was replaced.');
  return x;
}
function roster(h){
  const rows=h.all('SELECT id,name FROM projects ORDER BY created_at,id LIMIT 101');
  const projects=rows.slice(0,100).filter(r=>uuid(r.id)).map(r=>({id:r.id,name:typeof r.name==='string'&&r.name.length<=120&&redact(r.name)===r.name&&!/[\p{Cc}\p{Cf}]/u.test(r.name)?r.name:'Project label unavailable'}));
  return {projects,omitted:rows.length>100,files:FILES};
}
const stat=p=>fs.lstatSync(p,{bigint:true}),fstat=fd=>fs.fstatSync(fd,{bigint:true});
const same=(a,b)=>a.dev===b.dev&&a.ino===b.ino;
const sameFile=(a,b)=>same(a,b)&&a.size===b.size&&a.mtimeNs===b.mtimeNs&&a.ctimeNs===b.ctimeNs&&b.isFile()&&b.nlink===1n;
const flags=fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0)|(fs.constants.O_NONBLOCK||0);
function fileSnapshot(h,projectId,file){
  if(!uuid(projectId)||!FILES.includes(file))throw Error('Choose a listed project and fixed draft filename.');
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
    if(!before.isFile()||before.isSymbolicLink()||before.nlink!==1n||before.size<1n||before.size>BigInt(MAX_FILE))throw Error('Not a bounded ordinary nonempty file.');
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
    return {projectId,file,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),text};
  }catch{
    // Do not expose host paths, contents, platform errors or credentials.
    throw Error('Draft unavailable: a nonempty regular UTF-8 file of at most 64 KiB is required. Links, unsafe text, unreadable or changing files are refused.');
  }finally{
    if(openedFile!==undefined)fs.closeSync(openedFile);
    for(const fd of fds.reverse())fs.closeSync(fd);
  }
}
function preview(h,input){
  if(!keys(input,['projectId','file'])||!roster(h).projects.some(p=>p.id===input.projectId))throw Error('Choose a listed project and fixed draft filename.');
  const s=state(h),snap=fileSnapshot(h,input.projectId,input.file);
  const old=s.receipts.find(r=>receiptKey(r)===receiptKey(snap))??null;
  const previous=old?{...old,current:old.sha256===snap.sha256&&old.bytes===snap.bytes}:null;
  return {...snap,revision:s.revision,previous};
}
function save(h,held,decision){
  if(!DECISIONS.includes(decision))throw Error('Choose a draft-only review decision.');
  return h.events.transaction(()=>{
    const s=state(h);
    if(s.revision!==held.revision)throw Error('Review decisions changed. Preview the file again.');
    const fresh=fileSnapshot(h,held.projectId,held.file);
    if(fresh.sha256!==held.sha256||fresh.bytes!==held.bytes)throw Error('Draft bytes changed. Preview the file again.');
    const r={projectId:fresh.projectId,file:fresh.file,sha256:fresh.sha256,bytes:fresh.bytes,decision};
    const i=s.receipts.findIndex(x=>receiptKey(x)===receiptKey(r));
    if(i<0){if(s.receipts.length>=MAX_RECORDS)throw Error('The draft review register is full.');s.receipts.push(r);}
    else s.receipts[i]=r;
    s.revision=randomUUID();
    h.run('INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',KEY,JSON.stringify(s));
    return r;
  });
}
module.exports={roster,preview,save};
