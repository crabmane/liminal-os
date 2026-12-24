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
function validEvent(e) {
  return keys(e,['id','title','start','end']) && id(e.id) && titleValid(e.title) && redact(e.title)===e.title && time(e.start) && time(e.end) && e.end>e.start;
}
// Shared strict decoder for local settings and untrusted restored data. Copy
// only canonical fields rather than reusing the original JSON or object.
function decodeCalendar(value) {
  if(typeof value!=='string'||Buffer.byteLength(value)>MAX_BYTES)return null;
  try {
    const o=JSON.parse(value);
    if(!keys(o,['version','revision','events'])||o.version!==1||!id(o.revision)||!Array.isArray(o.events)||o.events.length>MAX||
       !o.events.every(validEvent)||new Set(o.events.map(e=>e.id)).size!==o.events.length)return null;
    const events=o.events.map(({id,title,start,end})=>({id,title,start,end})).sort((a,b)=>a.start-b.start||a.id.localeCompare(b.id));
    return {version:1,revision:o.revision,events};
  } catch {return null;}
}
function readCalendar(h) {
  const row = h.get('SELECT value FROM settings WHERE key=?',KEY);
  if(!row)return {version:1,revision:null,events:[]};
  const calendar=decodeCalendar(row.value);
  if(!calendar)throw Error('The saved calendar is invalid; it has not been replaced.');
  return calendar;
}
// Called only in the verified backup disarm transaction. Bound bytes in SQL,
// then revalidate the entire single record and issue a fresh revision so stale
// pre-restore drafts cannot commit. Appointments never trigger execution.
function calendarBackupRecord(db) {
  const row=db.prepare(`SELECT value FROM settings WHERE key=? AND typeof(value)='text'
    AND length(CAST(value AS BLOB))<=?`).get(KEY,MAX_BYTES);
  const calendar=row&&decodeCalendar(row.value);
  if(!calendar)return null;
  return {key:KEY,value:JSON.stringify({...calendar,revision:randomUUID()})};
}
function changeCalendar(h,input) {
  const op=input?.op;
  const fields=op==='create'?['op','expectedRevision','title','start','end']:op==='update'?['op','expectedRevision','id','title','start','end']:op==='remove'?['op','expectedRevision','id']:null;
  if(!fields||!keys(input,fields)||!(input.expectedRevision===null||id(input.expectedRevision))||
      (op!=='create'&&!id(input.id)))throw Error('Invalid calendar operation.');
  let item;
  if(op!=='remove'){
    item={id:op==='create'?randomUUID():input.id,title:typeof input.title==='string'?redact(input.title.trim()):null,start:input.start,end:input.end};
    if(!validEvent(item)||!titleValid(typeof input.title==='string'?input.title.trim():null))throw Error('Choose a title and a valid local start/end time (2000–2100).');
  }
  return h.events.transaction(()=>{
    const old=readCalendar(h);
    if(old.revision!==input.expectedRevision)throw Error('The calendar changed. Reload it before saving.');
    if(op==='create'&&old.events.length>=MAX)throw Error('The calendar holds at most 100 appointments.');
    const i=old.events.findIndex(e=>e.id===input.id);
    if(op!=='create'&&i<0)throw Error('No such appointment in this world.');
    if(op==='create')old.events.push(item);
    else if(op==='update')old.events[i]=item;
    else old.events.splice(i,1);
    old.revision=randomUUID();
    h.run('INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',KEY,JSON.stringify(old));
    return readCalendar(h);
  });
}
module.exports={readCalendar,changeCalendar,calendarBackupRecord};
