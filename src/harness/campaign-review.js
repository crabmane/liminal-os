'use strict';
// Owner-only fixed local artifact review, not workflow acceptance or publication.
const {randomUUID}=require('node:crypto');
const {redact}=require('./tools');
const {readLocalArtifact}=require('./local-artifact-read');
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
function fileSnapshot(h,projectId,file){
  if(!uuid(projectId)||!FILES.includes(file))throw Error('Choose a listed project and fixed draft filename.');
  const {identity,...snap}=readLocalArtifact(h,projectId,file);
  return snap;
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
