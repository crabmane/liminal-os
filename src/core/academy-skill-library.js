'use strict';
// The Academy's Skill Library reads existing immutable, installed data packs.
// It does not install a second registry, approve capabilities or stamp runs.
const {randomUUID}=require('node:crypto');
const {types:{isProxy}}=require('node:util');
const {createSkillRegistry}=require('./skill-registry');
const {parseStrict}=require('./mcp-resource-usage');
const {redact}=require('../harness/tools');
const PAGE_FORMAT='liminal-academy-skill-page/1',REPORT_FORMAT='liminal-academy-skill-review/1';
const PAGE=12,MAX_OFFSET=128,MAX_MANIFEST=32768,MAX_ASSET=4096,MAX_FINDINGS=64,LEASE=60000000000n;
const slug=x=>typeof x==='string'&&x.length<=50&&/^[a-z][a-z0-9-]*$/.test(x)&&!/[\p{Cc}\p{Cf}\p{Cs}]/u.test(x);
const version=x=>typeof x==='string'&&x.length<=20&&/^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/.test(x)&&!/[\p{Cc}\p{Cf}\p{Cs}]/u.test(x);
const path=x=>typeof x==='string'&&x.length<=44&&/^[a-z][a-z0-9-]{0,39}\.(txt|md)$/.test(x)&&!/[\p{Cc}\p{Cf}\p{Cs}]/u.test(x);
const digest=x=>typeof x==='string'&&x.length===64&&/^[a-f0-9]{64}$/.test(x);
const ticketId=x=>typeof x==='string'&&x.length===36&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(x);
const changed=()=>Error('Choose an exact current Skill Library reference page again.');
const unavailable=()=>Error('The selected saved skill reference is unavailable, invalid or changed.');
function fields(o,keys){
 if(!o||typeof o!=='object'||isProxy(o)||![Object.prototype,null].includes(Object.getPrototypeOf(o)))throw changed();const names=Reflect.ownKeys(o);
 if(names.length!==keys.length||!keys.every(k=>names.includes(k)))throw changed();const out=Object.create(null);
 for(const k of keys){const d=Object.getOwnPropertyDescriptor(o,k);if(!d||!Object.hasOwn(d,'value'))throw changed();out[k]=d.value;}return out;
}
const bytes=(col,n)=>`CASE WHEN typeof(${col})='text' AND length(CAST(${col} AS BLOB))<=${n} THEN CAST(${col} AS BLOB) END`;
const projection=`${bytes('pack',50)} pack,${bytes('version',20)} version,${bytes('digest',64)} digest,${bytes('manifest',MAX_MANIFEST)} manifest`;
function decode(v,n){if(!(v instanceof Uint8Array)||v.byteLength>n)throw unavailable();try{return new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(v);}catch{throw unavailable();}}
function readRow(eco,row){
 if(!row)throw unavailable();const packId=decode(row.pack,50),v=decode(row.version,20),d=decode(row.digest,64),raw=decode(row.manifest,MAX_MANIFEST);
 if(!slug(packId)||!version(v)||!digest(d)||redact(packId)!==packId)throw unavailable();
 let m;try{m=eco.preview(parseStrict(Buffer.from(raw,'utf8')),d).manifest;}catch{throw unavailable();}
 if(m.id!==packId||m.version!==v||JSON.stringify(m)!==raw||m.assets.some(a=>!path(a.path)||redact(a.path)!==a.path||!a.text.isWellFormed()||Buffer.byteLength(a.text,'utf8')>MAX_ASSET))throw unavailable();
 return {packId,version:v,manifestDigest:d,assets:m.assets};
}
function snapshot(eco,fn){if(!eco?.db?.isOpen||eco.db.isTransaction)throw unavailable();eco.db.exec('BEGIN');try{const value=fn();eco.db.exec('COMMIT');return value;}catch{try{eco.db.exec('ROLLBACK');}catch{}throw unavailable();}}
const same=(a,b)=>!!a&&!!b&&a.worldId===b.worldId&&a.organizationId===b.organizationId&&a.instance===b.instance&&a.owner===b.owner&&a.eco===b.eco&&a.eco.db.isOpen;
function review(registry,record,asset){
 const body=record.assets.find(a=>a.path===asset)?.text;if(typeof body!=='string')throw unavailable();
 const r=registry.publish({name:record.packId+'/'+asset,version:record.version,text:body,author:'local-reference-pack'});
 const unsafe=redact(body)!==body||/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(body);
 const withheld=unsafe||r.findings.length>0;
 // Never return scanner messages/hostnames, matched content, or a flagged text/hash.
 return {version:record.version,manifestDigest:record.manifestDigest,status:withheld?'withheld':'no-findings',
  procedureSha256:withheld?null:r.hash,text:withheld?null:r.text,safetyRefusal:unsafe,
  findings:r.findings.slice(0,MAX_FINDINGS).map(({kind,pattern,severity,line})=>({kind,pattern,severity,line})),findingCount:r.findings.length};
}
function createAcademySkillLibrary({current}){
 let held=null,epoch=0;
 const clear=()=>{epoch++;held=null;};
 function list(...args){
  clear();if(args.length!==1||!Number.isSafeInteger(args[0])||args[0]<0||args[0]>MAX_OFFSET)throw changed();const offset=args[0],c=current(),generation=epoch;
  if(!c?.eco?.db?.isOpen)throw changed();
  const data=snapshot(c.eco,()=>{
   const rows=c.eco.db.prepare(`SELECT ${projection} FROM pack_versions ORDER BY pack COLLATE BINARY,version COLLATE BINARY LIMIT ? OFFSET ?`).all(PAGE+1,offset);
   const entries=rows.slice(0,PAGE).map(row=>{const r=readRow(c.eco,row);return {packId:r.packId,version:r.version,manifestDigest:r.manifestDigest,assets:r.assets.map(a=>a.path)};});
   return {entries,more:rows.length>PAGE&&offset+PAGE<=MAX_OFFSET};
  });
  if(generation!==epoch||!same(c,current()))throw changed();const ticket=randomUUID(),started=process.hrtime.bigint();
  held={binding:c,generation,ticket,started,deadline:started+LEASE,entries:data.entries.map(e=>({...e,assets:[...e.assets]}))};
  return {worldId:c.worldId,format:PAGE_FORMAT,ticket,offset,...data};
 }
 function inspect(...args){
  if(args.length!==1)throw changed();const v=fields(args[0],['ticket','packId','version','asset','compareVersion','approved']),s=held;
  if(!s||!ticketId(v.ticket)||v.ticket!==s.ticket)throw changed();held=null;
  const c=current(),now=process.hrtime.bigint();if(v.approved!==true||!slug(v.packId)||!version(v.version)||!path(v.asset)||!(v.compareVersion===null||version(v.compareVersion)&&v.compareVersion!==v.version)||
     s.generation!==epoch||!same(s.binding,c)||now<s.started||now>=s.deadline)throw changed();
  const wanted=[v.version,...(v.compareVersion===null?[]:[v.compareVersion])],entries=wanted.map(ver=>s.entries.find(e=>e.packId===v.packId&&e.version===ver&&e.assets.includes(v.asset)));
  if(entries.some(e=>!e))throw changed();
  const report=snapshot(c.eco,()=>{
   const registry=createSkillRegistry({allowlist:[]}); // zero permitted URL hosts; no requests are made
   const records=entries.map(e=>{const r=readRow(c.eco,c.eco.db.prepare(`SELECT ${projection} FROM pack_versions WHERE pack=? AND version=?`).get(e.packId,e.version));if(r.manifestDigest!==e.manifestDigest)throw unavailable();return review(registry,r,v.asset);});
   let diff=null;if(records.length===2&&records.every(r=>r.status==='no-findings')){
    const d=registry.diff(v.packId+'/'+v.asset,v.version,v.compareVersion);diff={addedCount:d.addedCount,removedCount:d.removedCount,added:d.added,removed:d.removed};
   }
   return {format:REPORT_FORMAT,packId:v.packId,asset:v.asset,records,diff};
  });
  const done=process.hrtime.bigint();if(s.generation!==epoch||!same(s.binding,current())||done<now||done>=s.deadline)throw changed();
  return {worldId:c.worldId,...report};
 }
 return Object.freeze({list,inspect,clear});
}
module.exports={createAcademySkillLibrary,PAGE_FORMAT,REPORT_FORMAT,PAGE,MAX_ASSET};
