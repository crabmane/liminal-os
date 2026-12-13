'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {DatabaseSync}=require('node:sqlite');

const STATUSES=new Set(['review','choice','blocked']);
const CHECKS_MAX=2048;
const MAX_IMPORTS=500;
const sameId=(value)=>typeof value==='string'&&/^(default|[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/.test(value);
const count=(list)=>{
  if(list===null)return null;
  if(!Array.isArray(list)||list.length>CHECKS_MAX||list.some(x=>typeof x?.exists!=='boolean'))throw Error('Receipt has unsupported evidence counts.');
  return {checked:list.length,broken:list.filter(x=>!x.exists).length};
};
function sourceAndTarget(worlds,sourceWorldId,receiptId,destinationId,projectId){
  if(!sameId(sourceWorldId)||!sameId(destinationId)||sourceWorldId===destinationId||
      !Number.isSafeInteger(receiptId)||receiptId<1||!sameId(projectId)||projectId==='default')throw Error('Choose distinct worlds and a specific receipt and destination project.');
  const source=worlds.get(sourceWorldId);
  const destination=worlds.get(destinationId);
  destination.project(projectId);
  const receipt=source.receipt(receiptId);
  source.project(receipt.project);
  if(!STATUSES.has(receipt.status)||!Number.isSafeInteger(receipt.created)||receipt.created<0) throw Error('Unsupported receipt.');
  const summary={
    version:1,
    sourceWorldId,
    sourceReceiptId:receiptId,
    destinationWorldId:destinationId,
    destinationProjectId:projectId,
    status:receipt.status,
    checkedAt:receipt.created,
    before:count(receipt.before),
    after:count(receipt.after),
  };
  // Bind the whole allowlisted summary and both scopes, never the source content.
  const fingerprint=createHash('sha256').update(JSON.stringify(summary)).digest('hex');
  return {destination,record:{fingerprint,summary}};
}
function previewShare(worlds,sourceWorldId,receiptId,destinationId,projectId){
  return sourceAndTarget(worlds,sourceWorldId,receiptId,destinationId,projectId).record;
}
function fileAllowed(file){
  let info;
  try{info=fs.lstatSync(file);}catch(error){if(error.code==='ENOENT')return false;throw error;}
  if(!info.isFile()||info.nlink!==1||fs.realpathSync(file)!==file)throw Error('World-share storage was redirected.');
  return true;
}
function dbFor(mall,{readonly=false}={}){
  const file=path.join(mall.root,'world-shares.db');
  const existed=fileAllowed(file);
  if(readonly&&!existed)return null;
  for(const side of ['-journal','-wal','-shm'])fileAllowed(file+side);
  if(!existed){
    const fd=fs.openSync(file,'wx',0o600);
    fs.closeSync(fd);
  }
  const db=new DatabaseSync(file,{readOnly:readonly});
  try{
    db.exec('PRAGMA busy_timeout=1500');
    if(!readonly)db.exec(`CREATE TABLE IF NOT EXISTS summaries (
      fingerprint TEXT PRIMARY KEY, project TEXT NOT NULL, source_world TEXT NOT NULL, source_receipt INTEGER NOT NULL,
      summary TEXT NOT NULL, UNIQUE(project,source_world,source_receipt)
    );`);
  }catch(err){db.close();throw err;}
  return db;
}
function commitShare(worlds,{sourceWorldId,receiptId,destinationId,projectId,fingerprint,sourceApproved,destinationApproved}={}){
  if(sourceApproved!==true||destinationApproved!==true) throw Error('Confirm both the source world and the destination project.');
  if(typeof fingerprint!=='string'||!/^[a-f0-9]{64}$/.test(fingerprint)) throw Error('Preview the exact receipt summary first.');
  const {destination,record}=sourceAndTarget(worlds,sourceWorldId,receiptId,destinationId,projectId);
  if(record.fingerprint!==fingerprint)throw Error('Receipt summary or destination changed. Preview it again.');
  const db=dbFor(destination);
  try{
    db.exec('BEGIN IMMEDIATE');
    try{
      const prev=db.prepare('SELECT fingerprint,summary FROM summaries WHERE project=? AND source_world=? AND source_receipt=?')
        .get(projectId,sourceWorldId,receiptId);
      if(prev){
        if(prev.fingerprint!==fingerprint||prev.summary!==JSON.stringify(record.summary)) throw Error('An immutable summary already exists for this receipt and project.');
      }else{
        if(db.prepare('SELECT COUNT(*) n FROM summaries').get().n>=MAX_IMPORTS)throw Error('This world has 500 imported summaries.');
        db.prepare('INSERT INTO summaries(fingerprint,project,source_world,source_receipt,summary) VALUES(?,?,?,?,?)')
          .run(fingerprint,projectId,sourceWorldId,receiptId,JSON.stringify(record.summary));
      }
      db.exec('COMMIT');
    }catch(err){db.exec('ROLLBACK');throw err;}
  }finally{db.close();}
  return record;
}
function validateStored(summary,destinationId,projectId){
  const keys=['version','sourceWorldId','sourceReceiptId','destinationWorldId','destinationProjectId','status','checkedAt','before','after'];
  if(!summary||Object.keys(summary).length!==keys.length||!keys.every(k=>Object.hasOwn(summary,k))||
     summary.version!==1||!sameId(summary.sourceWorldId)||summary.sourceWorldId===destinationId||
     !Number.isSafeInteger(summary.sourceReceiptId)||summary.sourceReceiptId<1||
     summary.destinationWorldId!==destinationId||summary.destinationProjectId!==projectId||
     !STATUSES.has(summary.status)||!Number.isSafeInteger(summary.checkedAt)||summary.checkedAt<0)
    throw Error('A stored summary did not match its allowed scope or schema.');
  for(const category of ['before','after']){
    const evidence=summary[category];
    if(evidence===null)continue;
    if(!evidence||Object.keys(evidence).length!==2||!Number.isSafeInteger(evidence.checked)||
       !Number.isSafeInteger(evidence.broken)||evidence.checked<0||evidence.checked>CHECKS_MAX||
       evidence.broken<0||evidence.broken>evidence.checked) throw Error('Invalid stored summary counts.');
  }
}
function listShares(worlds,destinationId,projectId){
  const mall=worlds.get(destinationId);
  mall.project(projectId);
  const db=dbFor(mall,{readonly:true});
  if(!db)return [];
  try{
    return db.prepare('SELECT fingerprint,summary FROM summaries WHERE project=? ORDER BY rowid DESC LIMIT 100')
      .all(projectId).map(r=>{
        const summary=JSON.parse(r.summary);
        validateStored(summary,destinationId,projectId);
        const hash=createHash('sha256').update(JSON.stringify(summary)).digest('hex');
        if(hash!==r.fingerprint)throw Error('A stored summary did not match its fingerprint.');
        return {fingerprint:r.fingerprint,summary};
      });
  }finally{db.close();}
}
module.exports={previewShare,commitShare,listShares};
