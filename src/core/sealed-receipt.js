'use strict';
const fs=require('node:fs');
const {createCipheriv,createDecipheriv,createHash,randomBytes,randomUUID}=require('node:crypto');

const MAGIC=Buffer.from('LIMINAL-RECEIPT-1\n','ascii');
const MAX_BYTES=2048, NONCE=12, TAG=16, MAX_IMPORTS=500;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const KEY=/^[A-Za-z0-9_-]{43}$/;
const STATUSES=new Set(['review','choice','blocked']);
const exact=(obj,keys)=>obj!==null&&typeof obj==='object'&&!Array.isArray(obj)&&
  Object.keys(obj).length===keys.length&&keys.every(k=>Object.hasOwn(obj,k));
const hash=(obj)=>createHash('sha256').update(JSON.stringify(obj)).digest('hex');
const counts=(list)=>{
  if(list===null)return null;
  if(!Array.isArray(list)||list.length>2048||list.some(x=>typeof x?.exists!=='boolean'))throw Error('Unsupported evidence counts.');
  return {checked:list.length,broken:list.filter(x=>!x.exists).length};
};
function normalize(v){
  if(!exact(v,['id','receipt','status','checkedAt','before','after'])||typeof v.id!=='string'||!UUID.test(v.id)||
    !Number.isSafeInteger(v.receipt)||v.receipt<1||!STATUSES.has(v.status)||
    !Number.isSafeInteger(v.checkedAt)||v.checkedAt<0||v.checkedAt>8640000000000000)
    throw Error('Unsupported receipt summary.');
  const count=(x)=>{
    if(x===null)return null;
    if(!exact(x,['checked','broken'])||!Number.isSafeInteger(x.checked)||x.checked<0||x.checked>2048||
      !Number.isSafeInteger(x.broken)||x.broken<0||x.broken>x.checked)throw Error('Unsupported receipt counts.');
    return {checked:x.checked,broken:x.broken};
  };
  return {id:v.id,receipt:v.receipt,status:v.status,checkedAt:v.checkedAt,before:count(v.before),after:count(v.after)};
}
function source(mall,receiptId){
  if(!Number.isSafeInteger(receiptId)||receiptId<1)throw Error('Choose a receipt.');
  const r=mall.receipt(receiptId);
  mall.project(r.project);
  return {receipt:r.id,status:r.status,checkedAt:r.created,before:counts(r.before),after:counts(r.after)};
}
function sealReceipt(mall,{receiptId,approved}={}){
  if(approved!==true)throw Error('Approve exporting this receipt summary first.');
  const summary=normalize({id:randomUUID(),...source(mall,receiptId)});
  const key=randomBytes(32);
  try{
    const nonce=randomBytes(NONCE);
    const cipher=createCipheriv('aes-256-gcm',key,nonce,{authTagLength:TAG});
    cipher.setAAD(MAGIC);
    const ciphertext=Buffer.concat([cipher.update(JSON.stringify(summary),'utf8'),cipher.final()]);
    return {file:Buffer.concat([MAGIC,nonce,cipher.getAuthTag(),ciphertext]),code:key.toString('base64url')};
  }finally{key.fill(0);}
}
function openReceipt(file,code){
  const end=MAGIC.length+NONCE+TAG;
  if(!Buffer.isBuffer(file)||file.length<=end||file.length>MAX_BYTES||!file.subarray(0,MAGIC.length).equals(MAGIC))
    throw Error('Choose a supported encrypted receipt file (at most 2 KiB).');
  if(typeof code!=='string'||!KEY.test(code))throw Error('Enter the 43-character receipt code.');
  const key=Buffer.from(code,'base64url');
  let plaintext;
  try{
    if(key.length!==32||key.toString('base64url')!==code)throw Error('Invalid code.');
    const decipher=createDecipheriv('aes-256-gcm',key,file.subarray(MAGIC.length,MAGIC.length+NONCE),{authTagLength:TAG});
    decipher.setAAD(MAGIC);
    decipher.setAuthTag(file.subarray(MAGIC.length+NONCE,end));
    plaintext=Buffer.concat([decipher.update(file.subarray(end)),decipher.final()]);
    return normalize(JSON.parse(plaintext.toString('utf8')));
  }catch{throw Error('The receipt file or code did not authenticate as a supported summary.');}
  finally{key.fill(0);plaintext?.fill(0);}
}
function readReceiptFile(filePath){
  // The picker is the only source of paths. A regular-file check before
  // opening avoids blocking on pipes; a second descriptor check gates reads.
  const flags=fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW??0)|(fs.constants.O_NONBLOCK??0);
  const allowed=s=>s.isFile()&&s.nlink===1&&s.size>0&&s.size<=MAX_BYTES;
  try{
    const stat=fs.lstatSync(filePath);
    if(!allowed(stat))throw Error('Unsupported file.');
    const fd=fs.openSync(filePath,flags);
    try{
      const opened=fs.fstatSync(fd);
      if(!allowed(opened)||opened.dev!==stat.dev||opened.ino!==stat.ino)throw Error('File changed.');
      const bytes=Buffer.alloc(MAX_BYTES+1);
      const length=fs.readSync(fd,bytes,0,bytes.length,0);
      if(length!==opened.size)throw Error('File changed.');
      return bytes.subarray(0,length);
    }finally{fs.closeSync(fd);}
  }catch{throw Error('Choose a regular encrypted receipt file of at most 2 KiB.');}
}
function known(mall){
  return !!mall.db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='sealed_receipts'").get();
}
function listSealedReceipts(mall,project){
  mall.project(project);
  if(!known(mall))return [];
  return mall.db.prepare('SELECT summary,fingerprint FROM sealed_receipts WHERE project=? ORDER BY rowid DESC LIMIT 25').all(project).map(r=>{
    const summary=normalize(JSON.parse(r.summary));
    if(r.fingerprint!==hash({project,summary}))throw Error('An imported summary failed its fingerprint check.');
    return {summary,fingerprint:r.fingerprint};
  });
}
class ReceiptInbox{
  #pending=new Map();
  constructor(now=Date.now){this.now=now;}
  clear(){this.#pending.clear();}
  #sweep(){
    for(const [token,p] of this.#pending)if(p.expires<=this.now())this.#pending.delete(token);
  }
  preview(mall,project,{file,code,approved}={}){
    if(approved!==true)throw Error('Approve opening the selected receipt summary first.');
    mall.project(project);
    this.#sweep();
    if(this.#pending.size>=8)throw Error('Too many waiting previews. Cancel one or restart the app.');
    const summary=openReceipt(file,code);
    const fingerprint=hash({project,summary}),token=randomUUID();
    this.#pending.set(token,{mall,project,summary,fingerprint,expires:this.now()+5*60000});
    return {token,fingerprint,summary:structuredClone(summary)};
  }
  #lookup(mall,project,token){
    this.#sweep();
    const pending=this.#pending.get(token);
    if(!pending||pending.mall!==mall||pending.project!==project)
      throw Error('Receipt preview expired or belongs to another project.');
    return pending;
  }
  discard(mall,project,token){
    this.#lookup(mall,project,token);
    return this.#pending.delete(token);
  }
  import(mall,project,{token,fingerprint,approved}={}){
    if(approved!==true)throw Error('Approve importing the preview into this project.');
    mall.project(project);
    const pending=this.#lookup(mall,project,token);
    if(pending.fingerprint!==fingerprint)throw Error('Preview the exact receipt for this project again.');
    const {summary}=pending;
    const added=mall.transaction(()=>{
      mall.db.exec(`CREATE TABLE IF NOT EXISTS sealed_receipts(
        id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id), fingerprint TEXT NOT NULL,
        summary TEXT NOT NULL
      )`);
      const previous=mall.db.prepare('SELECT project,summary,fingerprint FROM sealed_receipts WHERE id=?').get(summary.id);
      if(previous){
        if(previous.project!==project||previous.fingerprint!==fingerprint||previous.summary!==JSON.stringify(summary))
          throw Error('This package already belongs to a different import in this world.');
        return false;
      }
      if(mall.db.prepare('SELECT COUNT(*) n FROM sealed_receipts').get().n>=MAX_IMPORTS)
        throw Error('This world reached the encrypted summary import limit.');
      mall.db.prepare('INSERT INTO sealed_receipts(id,project,fingerprint,summary) VALUES(?,?,?,?)')
        .run(summary.id,project,fingerprint,JSON.stringify(summary));
      mall.audit('sealed-receipt.imported',project);
      return true;
    });
    this.#pending.delete(token);
    return {alreadyImported:!added};
  }
}
module.exports={sealReceipt,readReceiptFile,ReceiptInbox,listSealedReceipts};
