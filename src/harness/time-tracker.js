'use strict';
// A private owner stopwatch, not a runner, task/employee evaluation or payroll log.
const {randomUUID}=require('node:crypto');
const {types:{isProxy}}=require('node:util');
const {redact}=require('./tools');
const KEY='living-hypernet.time-tracker.v1';
const LIMITS=Object.freeze({history:100,bytes:64000,maxElapsedMs:24*60*60*1000,projects:500});
const ID=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const id=v=>typeof v==='string'&&v.length===36&&ID.test(v);
const nullableId=v=>v===null||id(v);
const time=v=>Number.isSafeInteger(v)&&v>=Date.UTC(2000,0,1)&&v<Date.UTC(2101,0,1);
const keys=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const bad=()=>Error('The saved Time Tracker is invalid; it has not been replaced.');
const empty=()=>({version:1,revision:null,active:null,history:[]});
const activeCopy=({id,projectId,startedAt})=>({id,projectId,startedAt});
const rowCopy=({id,projectId,startedAt,endedAt,elapsedMs,outcome})=>({id,projectId,startedAt,endedAt,elapsedMs,outcome});
const validActive=v=>keys(v,['id','projectId','startedAt'])&&id(v.id)&&nullableId(v.projectId)&&time(v.startedAt);
function validRow(v){
  return keys(v,['id','projectId','startedAt','endedAt','elapsedMs','outcome'])&&id(v.id)&&nullableId(v.projectId)&&time(v.startedAt)&&
    (v.outcome==='interrupted'&&v.endedAt===null&&v.elapsedMs===null||
      v.outcome==='stopped'&&time(v.endedAt)&&v.endedAt>=v.startedAt&&v.elapsedMs===v.endedAt-v.startedAt&&v.elapsedMs<=LIMITS.maxElapsedMs);
}
function decodeTimeTracker(value){
  if(typeof value!=='string'||Buffer.byteLength(value)>LIMITS.bytes)return null;
  try{
    const x=JSON.parse(value);
    if(!keys(x,['version','revision','active','history'])||x.version!==1||!id(x.revision)||!(x.active===null||validActive(x.active))||
      !Array.isArray(x.history)||x.history.length>LIMITS.history||!x.history.every(validRow)||
      x.active&&x.history.length>=LIMITS.history)return null;
    const items=[...x.history,...(x.active?[x.active]:[])];
    if(new Set(items.map(v=>v.id)).size!==items.length)return null;
    for(let i=1;i<items.length;i++)if(items[i].startedAt<(items[i-1].endedAt??items[i-1].startedAt))return null;
    const canonical={version:1,revision:x.revision,active:x.active===null?null:activeCopy(x.active),history:x.history.map(rowCopy)};
    return JSON.stringify(canonical)===value?canonical:null;
  }catch{return null;}
}
function decodeBytes(bytes){
  if(!(bytes instanceof Uint8Array)||!bytes.length||bytes[0]===0xef&&bytes[1]===0xbb&&bytes[2]===0xbf)return null;
  try{return decodeTimeTracker(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes));}catch{return null;}
}
function readRecord(h){
  const row=h.get("SELECT CASE WHEN typeof(value)='text' AND length(CAST(value AS BLOB))<=? THEN CAST(value AS BLOB) ELSE NULL END bytes FROM settings WHERE key=?",LIMITS.bytes,KEY);
  if(!row)return empty();
  const record=decodeBytes(row.bytes);
  if(!record||!linksValid(record,id=>h.get('SELECT 1 FROM projects WHERE id=?',id)))throw bad();
  return record;
}
function linksValid(record,has){
  return [...record.history,...(record.active?[record.active]:[])].every(v=>v.projectId===null||!!has(v.projectId));
}
const latest=record=>record.history.at(-1)?.endedAt??record.history.at(-1)?.startedAt??null;
// Known observations are process-local and never represent device uptime or
// labor. A rollback actually observed in a running process remains sticky
// until the exact active timer is explicitly interrupted. Unobserved changes
// while the app was closed cannot be independently measured.
const observations=new WeakMap();
function sample(h,record){
  let now;try{now=h.now();}catch{}
  if(!record.active)return {status:time(now)&&(latest(record)===null||now>=latest(record))?'idle':'clock-refused',observedAt:time(now)?now:null,elapsedMs:null};
  const active=record.active;
  let seen=observations.get(h);
  if(!seen||seen.id!==active.id){seen={id:active.id,last:active.startedAt,fault:false};observations.set(h,seen);}
  if(!time(now)||now<seen.last||now<active.startedAt||now-active.startedAt>LIMITS.maxElapsedMs)seen.fault=true;
  if(time(now)&&now>seen.last)seen.last=now;
  return {status:seen.fault?'clock-refused':'running',observedAt:time(now)?now:null,elapsedMs:seen.fault?null:now-active.startedAt};
}
function projectChoices(h){
  const rows=h.all(`SELECT CASE WHEN typeof(id)='text' AND length(CAST(id AS BLOB))=36 THEN id ELSE NULL END id,
    CASE WHEN typeof(name)='text' AND length(CAST(name AS BLOB))<=240 THEN name ELSE NULL END name FROM projects ORDER BY id LIMIT ?`,LIMITS.projects+1);
  if(rows.length>LIMITS.projects)throw Error('Time Tracker project choices exceed the reviewed limit.');
  for(const row of rows)if(!id(row.id)||typeof row.name!=='string'||!row.name.trim()||row.name.length>120||/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\uFFFD]/u.test(row.name))throw Error('Time Tracker project choices are invalid.');
  return rows.map(({id,name})=>({id,name:redact(name)}));
}
function projection(h,record){
  return {...record,...sample(h,record),projects:projectChoices(h)};
}
function readTimeTracker(h){return projection(h,readRecord(h));}
function checkedInput(input){
  if(!input||typeof input!=='object'||isProxy(input)||![Object.prototype,null].includes(Object.getPrototypeOf(input)))throw Error('Invalid Time Tracker operation.');
  const own=Reflect.ownKeys(input);if(own.length!==3)throw Error('Invalid Time Tracker operation.');
  const copy=Object.create(null);
  for(const key of own){const d=Object.getOwnPropertyDescriptor(input,key);if(typeof key!=='string'||!d||!Object.hasOwn(d,'value'))throw Error('Invalid Time Tracker operation.');copy[key]=d.value;}
  if(!nullableId(copy.expectedRevision))throw Error('Invalid Time Tracker operation.');
  if(copy.op==='start'&&keys(copy,['op','expectedRevision','projectId'])&&nullableId(copy.projectId))return copy;
  if(['stop','interrupt'].includes(copy.op)&&keys(copy,['op','expectedRevision','id'])&&id(copy.id))return copy;
  throw Error('Invalid Time Tracker operation.');
}
function changeTimeTracker(h,input){
  const op=checkedInput(input);
  return h.events.transaction(()=>{
    const record=readRecord(h);
    if(record.revision!==op.expectedRevision)throw Error('The Time Tracker changed. Reload before editing.');
    const measured=sample(h,record);
    if(op.op==='start'){
      if(record.active)throw Error('Stop or interrupt the existing timer first.');
      if(record.history.length>=LIMITS.history)throw Error('Time Tracker history is full. No records were removed.');
      if(measured.status!=='idle')throw Error('The device clock is unavailable or earlier than recorded time.');
      if(op.projectId!==null&&!h.get('SELECT 1 FROM projects WHERE id=?',op.projectId))throw Error('Choose an existing project in this world.');
      record.active={id:randomUUID(),projectId:op.projectId,startedAt:measured.observedAt};
    }else{
      if(!record.active||record.active.id!==op.id)throw Error('Choose the exact current timer.');
      if(op.op==='stop'&&measured.status!=='running')throw Error('Clock reversal, unavailable time or 24-hour limit. Interrupt without a measured duration.');
      record.history.push({...record.active,endedAt:op.op==='stop'?measured.observedAt:null,elapsedMs:op.op==='stop'?measured.elapsedMs:null,outcome:op.op==='stop'?'stopped':'interrupted'});
      record.active=null;
    }
    record.revision=randomUUID();
    // Validate complete prospective value before any write.
    const value=JSON.stringify(record);if(!decodeTimeTracker(value))throw bad();
    const view=projection(h,record);
    h.run('INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',KEY,value);
    return view;
  });
}
function timeTrackerBackupRecord(db){
  const row=db.prepare("SELECT CASE WHEN typeof(value)='text' AND length(CAST(value AS BLOB))<=? THEN CAST(value AS BLOB) ELSE NULL END bytes FROM settings WHERE key=?").get(LIMITS.bytes,KEY);
  const record=row&&decodeBytes(row.bytes);
  if(!record||!linksValid(record,id=>db.prepare('SELECT 1 FROM projects WHERE id=?').get(id)))return null;
  if(record.active){
    record.history.push({...record.active,endedAt:null,elapsedMs:null,outcome:'interrupted'});
    record.active=null;
  }
  record.revision=randomUUID();
  const value=JSON.stringify(record);
  return decodeTimeTracker(value)?{key:KEY,value}:null;
}
// Explicit current-world historical export. Read only the exact saved record,
// not current elapsed time or a project/employee roster. Active timers and
// all identifiers, labels, time stamps and individual durations are excluded.
function portableTimeTracker(h,expectedRevision){
  if(!nullableId(expectedRevision))throw Error('Invalid Time Tracker snapshot request.');
  const record=readRecord(h);
  if(record.revision!==expectedRevision)throw Error('The Time Tracker changed. Reload before previewing counts.');
  let stopped=0,interrupted=0,recordedWallMs=0;
  for(const row of record.history){
    if(row.outcome==='stopped'){stopped++;recordedWallMs+=row.elapsedMs;}
    else interrupted++;
  }
  const total=record.history.length;
  if(total!==stopped+interrupted||total>LIMITS.history||!Number.isSafeInteger(recordedWallMs)||recordedWallMs<0||recordedWallMs>stopped*LIMITS.maxElapsedMs)throw bad();
  const body=JSON.stringify({format:'liminal-time-tracker-history/1',edition:'electron',scope:'selected-world-history',counts:{total,stopped,interrupted},recordedWallMs});
  if(!/^[\x20-\x7e]{1,256}$/.test(body))throw bad();
  return body;
}
module.exports={KEY,LIMITS,decodeTimeTracker,readTimeTracker,changeTimeTracker,timeTrackerBackupRecord,portableTimeTracker};
