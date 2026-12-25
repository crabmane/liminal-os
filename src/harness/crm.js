'use strict';
// Owner-only notes. Never add these records to event, task or memory retrieval.
const {randomUUID}=require('node:crypto');
const {redact}=require('./tools');
const KEY='enterprise.crm.v1',MAX=100,MAX_BYTES=1024*1024;
const STAGES=Object.freeze(['lead','qualified','proposal','won','lost']);
const keys=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const id=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const plain=(s,min,max,multiline=false)=>typeof s==='string'&&s.length>=min&&s.length<=max&&s===s.trim()&&!(multiline?/[\x00-\x09\x0b-\x1f\x7f]/:/[\x00-\x1f\x7f]/).test(s)&&redact(s)===s;
function date(v){
  if(v===null)return true;
  if(typeof v!=='string'||! /^(?:20\d{2}|2100)-\d{2}-\d{2}$/.test(v))return false;
  const n=Date.parse(v+'T00:00:00Z');
  return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===v;
}
const valid=r=>keys(r,['id','company','stage','contact','followup','notes','archived'])&&id(r.id)&&plain(r.company,1,120)&&STAGES.includes(r.stage)&&plain(r.contact,0,240,true)&&date(r.followup)&&plain(r.notes,0,1000,true)&&typeof r.archived==='boolean';
function decode(v){
  if(typeof v!=='string'||Buffer.byteLength(v)>MAX_BYTES)return null;
  try{
    const x=JSON.parse(v);
    if(!keys(x,['version','revision','leads'])||x.version!==1||!id(x.revision)||!Array.isArray(x.leads)||x.leads.length>MAX||!x.leads.every(valid)||new Set(x.leads.map(r=>r.id)).size!==x.leads.length)return null;
    return {version:1,revision:x.revision,leads:x.leads.map(({id,company,stage,contact,followup,notes,archived})=>({id,company,stage,contact,followup,notes,archived}))};
  }catch{return null;}
}
function readCRM(h){
  // Bound bytes before pulling the setting into JS; distinguish absence from malformed.
  const row=h.get('SELECT CASE WHEN typeof(value)=\'text\' AND length(CAST(value AS BLOB))<=? THEN value ELSE NULL END AS value FROM settings WHERE key=?',MAX_BYTES,KEY);
  if(!row)return {version:1,revision:null,leads:[]};
  const state=decode(row.value);
  if(!state)throw Error('The saved sales pipeline is invalid; it has not been replaced.');
  return state;
}
function viewCRM(h){
  const state=readCRM(h),counts={lead:0,qualified:0,proposal:0,won:0,lost:0,archived:0};
  for(const r of state.leads)counts[r.archived?'archived':r.stage]++;
  return {...state,counts,capacity:MAX};
}
function changeCRM(h,input){
  const op=input?.op;
  const fields=['op','expectedRevision'];
  const edit=['company','stage','contact','followup','notes'];
  const allowed=op==='create'?[...fields,...edit]:op==='update'?[...fields,'id',...edit]:op==='archive'||op==='reopen'?[...fields,'id']:null;
  if(!allowed||!keys(input,allowed)||!(input.expectedRevision===null||id(input.expectedRevision))||(op!=='create'&&!id(input.id)))throw Error('Invalid sales pipeline operation.');
  let row;
  if(op==='create'||op==='update'){
    // Reject oversized inputs before trim/regex/redaction, avoid accidentally retaining secrets.
    const bounded=(s,n)=>typeof s==='string'&&s.length<=n?s.trim():null;
    row={id:op==='create'?randomUUID():input.id,company:bounded(input.company,120),stage:input.stage,contact:bounded(input.contact,240),followup:input.followup,notes:bounded(input.notes,1000),archived:false};
    if(!valid(row))throw Error('Enter valid bounded sales notes, a stage and an optional date (2000–2100). Do not enter credentials.');
  }
  return h.events.transaction(()=>{
    const state=readCRM(h);
    if(state.revision!==input.expectedRevision)throw Error('The sales pipeline changed. Reload before saving.');
    const i=state.leads.findIndex(r=>r.id===input.id);
    if(op==='create'){
      if(state.leads.length>=MAX)throw Error('The sales pipeline holds at most 100 records, including archived ones.');
      state.leads.push(row);
    }else{
      if(i<0)throw Error('No such lead in this world.');
      const old=state.leads[i];
      if(old.archived!==(op==='reopen'))throw Error('Reload the lead; its archive state has changed.');
      state.leads[i]=op==='update'?row:{...old,archived:op==='archive'};
    }
    state.revision=randomUUID();
    h.run('INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',KEY,JSON.stringify(state));
    return viewCRM(h);
  });
}
function crmBackupRecord(db){
  const row=db.prepare("SELECT value FROM settings WHERE key=? AND typeof(value)='text' AND length(CAST(value AS BLOB))<=?").get(KEY,MAX_BYTES);
  const state=row&&decode(row.value);
  return state?{key:KEY,value:JSON.stringify({...state,revision:randomUUID()})}:null;
}
module.exports={viewCRM,changeCRM,crmBackupRecord};
