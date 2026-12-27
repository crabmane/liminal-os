'use strict';
// Owner calendar only. No timer, automation event, provider, or tool capability.
const { randomUUID } = require('node:crypto');
const { redact } = require('./tools');
const KEY = 'living-hypernet.calendar.v1';
const MAX = 100, MAX_BYTES = 100000;
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const id = v => typeof v === 'string' && v.length === 36 && ID.test(v);
const keys = (o,k) => o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).length === k.length && k.every(x=>Object.hasOwn(o,x));
const time = v => Number.isSafeInteger(v) && v % 60000 === 0 && v >= Date.UTC(2000,0,1) && v < Date.UTC(2101,0,1);
const titleValid = v => typeof v === 'string' && v.length>=1 && v.length<=120 && v===v.trim() && !/[\x00-\x1f\x7f]/.test(v);
function validEvent(e,version=1) {
  return keys(e,version===3?['id','title','start','end','employeeId','taskId','taskProjectId']:version===2?['id','title','start','end','employeeId']:['id','title','start','end']) &&
    (version!==3||(e.taskId===null&&e.taskProjectId===null||id(e.taskId)&&id(e.taskProjectId)&&id(e.employeeId))) && (version===1||e.employeeId===null||id(e.employeeId)) && id(e.id) && titleValid(e.title) && redact(e.title)===e.title && time(e.start) && time(e.end) && e.end>e.start;
}
// Shared strict decoder for local settings and untrusted restored data. Copy
// only canonical fields rather than reusing the original JSON or object.
function decodeCalendar(value,{strict=false}={}) {
  if(typeof value!=='string'||Buffer.byteLength(value)>MAX_BYTES)return null;
  try {
    const o=strict?require('../core/mcp-resource-usage').parseStrict(Buffer.from(value,'utf8')):JSON.parse(value);
    if(!keys(o,['version','revision','events'])||![1,2,3].includes(o.version)||!id(o.revision)||!Array.isArray(o.events)||o.events.length>MAX||
       !o.events.every(e=>validEvent(e,o.version))||new Set(o.events.map(e=>e.id)).size!==o.events.length)return null;
    const project=({id,title,start,end,employeeId,taskId,taskProjectId})=>o.version===3?{id,title,start,end,employeeId,taskId,taskProjectId}:o.version===2?{id,title,start,end,employeeId}:{id,title,start,end};
    if(o.version>=2&&JSON.stringify({version:o.version,revision:o.revision,events:o.events.map(project)})!==value)return null;
    const events=o.events.map(project).sort((a,b)=>a.start-b.start||a.id.localeCompare(b.id));
    return {version:o.version,revision:o.revision,events};
  } catch {return null;}
}
function decodeBytes(bytes,options){
  if(!(bytes instanceof Uint8Array)||!bytes.length||bytes[0]===0xef&&bytes[1]===0xbb&&bytes[2]===0xbf)return null;
  try{return decodeCalendar(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes),options);}catch{return null;}
}
function linkedValid(calendar,lookup){
  return calendar.version===1||calendar.events.every(e=>e.employeeId===null||!!lookup(e.employeeId));
}
function readCalendar(h,options) {
  const row=h.get(`SELECT CASE WHEN typeof(value)='text' AND length(CAST(value AS BLOB))<=? THEN CAST(value AS BLOB) ELSE NULL END bytes FROM settings WHERE key=?`,MAX_BYTES,KEY);
  if(!row)return {version:1,revision:null,events:[]};
  const calendar=decodeBytes(row.bytes,options);
  if(!calendar||!linkedValid(calendar,employeeId=>h.get('SELECT 1 FROM agents WHERE id=?',employeeId)))throw Error('The saved calendar is invalid; it has not been replaced.');
  return calendar;
}
// Called only in the verified backup disarm transaction. Bound bytes in SQL,
// then revalidate the entire single record and issue a fresh revision so stale
// pre-restore drafts cannot commit. Appointments never trigger execution.
function calendarBackupRecord(db) {
  const row=db.prepare(`SELECT CAST(value AS BLOB) bytes FROM settings WHERE key=? AND typeof(value)='text'
    AND length(CAST(value AS BLOB))<=?`).get(KEY,MAX_BYTES);
  const calendar=row&&decodeBytes(row.bytes);
  if(!calendar||!linkedValid(calendar,employeeId=>db.prepare('SELECT 1 FROM agents WHERE id=?').get(employeeId)))return null;
  return {key:KEY,value:JSON.stringify({...calendar,revision:randomUUID()})};
}
function changeCalendar(h,input,{employeeLinks=false,taskLinks=false,validateScope=()=>{}}={}) {
  const {types:{isProxy}}=require('node:util');
  if(!input||typeof input!=='object'||isProxy(input)||![Object.prototype,null].includes(Object.getPrototypeOf(input)))throw Error('Invalid calendar operation.');
  const own=Reflect.ownKeys(input);if(own.length>7)throw Error('Invalid calendar operation.');
  const copy={};
  for(const key of own){
    const d=Object.getOwnPropertyDescriptor(input,key);
    if(typeof key!=='string'||!d||!Object.hasOwn(d,'value'))throw Error('Invalid calendar operation.');
    Object.defineProperty(copy,key,{value:d.value,enumerable:true});
  }
  input=copy;
  const op=input.op,explicitLink=Object.hasOwn(input,'employeeId'),explicitTask=Object.hasOwn(input,'taskLink');
  if(taskLinks!==explicitTask||explicitTask&&(employeeLinks||explicitLink||op==='remove'))throw Error('Choose an exact calendar task link explicitly.');
  const taskBinding=explicitTask&&input.taskLink!==null?require('./calendar-tasks').taskBinding(input.taskLink):null;
  if(employeeLinks&&!explicitLink)throw Error('Choose an employee link explicitly.');
  if(explicitLink&&(!employeeLinks||op==='remove'||!(input.employeeId===null||id(input.employeeId))))throw Error('Choose a current employee explicitly.');

  const fields=op==='create'?['op','expectedRevision','title','start','end']:op==='update'?['op','expectedRevision','id','title','start','end']:op==='remove'?['op','expectedRevision','id']:null;
  if(!fields||!keys(input,explicitLink?[...fields,'employeeId']:explicitTask?[...fields,'taskLink']:fields)||!(input.expectedRevision===null||id(input.expectedRevision))||
      (op!=='create'&&!id(input.id)))throw Error('Invalid calendar operation.');
  let item;
  if(op!=='remove'){
    item={id:op==='create'?randomUUID():input.id,title:typeof input.title==='string'?redact(input.title.trim()):null,start:input.start,end:input.end};
    if(!validEvent(item)||!titleValid(typeof input.title==='string'?input.title.trim():null))throw Error('Choose a title and a valid local start/end time (2000–2100).');
  }
  return h.events.transaction(()=>{
    const old=readCalendar(h,taskLinks?{strict:true}:undefined);
    if(old.revision!==input.expectedRevision)throw Error('The calendar changed. Reload it before saving.');
    if(op==='create'&&old.events.length>=MAX)throw Error('The calendar holds at most 100 appointments.');
    const i=old.events.findIndex(e=>e.id===input.id);
    if(op!=='create'&&i<0)throw Error('No such appointment in this world.');
    if(explicitLink&&input.employeeId!==null&&!h.get('SELECT 1 FROM agents WHERE id=? AND fired_at IS NULL',input.employeeId))throw Error('Choose a current employee; former or foreign employees cannot receive a new link.');
    if(explicitTask){
      if(taskBinding)require('./calendar-tasks').verifyTask(h,taskBinding);
      else if(op!=='update'||old.version!==3||!old.events[i].taskId)throw Error('Select an existing task-linked appointment to unlink.');
      if(old.version<3){old.events=old.events.map(e=>({...e,employeeId:e.employeeId??null,taskId:null,taskProjectId:null}));old.version=3;}
    }else if(old.version===1&&explicitLink&&input.employeeId!==null){old.version=2;old.events=old.events.map(e=>({...e,employeeId:null}));}
    const prior=op==='update'?old.events[i]:null;
    if(old.version>=2&&item)item.employeeId=taskBinding?taskBinding.employeeId:explicitLink?input.employeeId:prior?.employeeId??null;
    if(old.version===3&&item){
      if(!explicitTask&&prior?.taskId&&item.employeeId!==prior.employeeId)throw Error('Unlink the task explicitly before changing its employee association.');
      item.taskId=explicitTask?taskBinding?.id??null:prior?.taskId??null;
      item.taskProjectId=explicitTask?taskBinding?.projectId??null:prior?.taskProjectId??null;
    }
    if(taskLinks)validateScope();
    if(op==='create')old.events.push(item);
    else if(op==='update')old.events[i]=item;
    else old.events.splice(i,1);
    old.revision=randomUUID();
    h.run('INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',KEY,JSON.stringify(old));
    const result=readCalendar(h);if(taskLinks)validateScope();return result;
  });
}
// Explicit current owner read of the existing selected opened world. Only
// active roster choices and previously linked former employees are returned.
function calendarEmployees(h){
  h.db.exec('BEGIN');
  try{
    const calendar=readCalendar(h),linked=new Set(calendar.version>=2?calendar.events.map(e=>e.employeeId).filter(Boolean):[]);
    const rows=h.all(`SELECT CASE WHEN typeof(id)='text' AND length(CAST(id AS BLOB))=36 THEN id ELSE NULL END id,
      CASE WHEN typeof(name)='text' AND length(CAST(name AS BLOB))<=240 THEN name ELSE NULL END name,
      typeof(fired_at) kind,CASE WHEN typeof(fired_at)='integer' THEN fired_at ELSE NULL END fired_at
      FROM agents ORDER BY id LIMIT 501`);
    if(rows.length>500)throw Error('Calendar employee choices exceed the reviewed limit.');
    const choices=[],historical=[];
    for(const r of rows){
      if(!id(r.id)||typeof r.name!=='string'||!r.name.trim()||r.name.length>60||/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\uFFFD]/u.test(r.name)||
        !(r.kind==='null'||r.kind==='integer'&&Number.isSafeInteger(r.fired_at)&&r.fired_at>=0))throw Error('Calendar employee choices are invalid.');
      if(r.kind==='null')choices.push({id:r.id,name:redact(r.name)});
      else if(linked.has(r.id))historical.push({id:r.id,name:redact(r.name)});
    }
    h.db.exec('COMMIT');return {revision:calendar.revision,choices,historical};
  }catch(e){h.db.exec('ROLLBACK');throw e;}
}
module.exports={readCalendar,changeCalendar,calendarBackupRecord,calendarEmployees};
