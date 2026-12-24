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
function readCalendar(h) {
  const row = h.get('SELECT value FROM settings WHERE key=?',KEY);
  if(!row)return {version:1,revision:null,events:[]};
  try {
    if(typeof row.value!=='string'||Buffer.byteLength(row.value)>MAX_BYTES)throw Error();
    const o=JSON.parse(row.value);
    if(!keys(o,['version','revision','events'])||o.version!==1||!id(o.revision)||!Array.isArray(o.events)||o.events.length>MAX||
       !o.events.every(validEvent)||new Set(o.events.map(e=>e.id)).size!==o.events.length)throw Error();
    return {...o,events:o.events.sort((a,b)=>a.start-b.start||a.id.localeCompare(b.id))};
  } catch {throw Error('The saved calendar is invalid; it has not been replaced.');}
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
module.exports={readCalendar,changeCalendar};
