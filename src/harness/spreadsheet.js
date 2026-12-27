'use strict';
const {randomUUID}=require('node:crypto');
const {types:{isProxy}}=require('node:util');
const KEY='living-hypernet.spreadsheet.v1', ROWS=6,COLS=5,MAX=32768;
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(v)&&v.length===36;
const cell=v=>typeof v==='string'&&v.length<=120&&Buffer.byteLength(v)<=240&&!/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\uFFFD]/u.test(v);
const empty=()=>Array.from({length:ROWS},()=>Array(COLS).fill(''));
function dense(a,n,copy){
  if(isProxy(a)||!Array.isArray(a)||a.length!==n||Reflect.ownKeys(a).length!==n+1)throw Error('Invalid spreadsheet grid.');
  return Array.from({length:n},(_,i)=>{
    const d=Object.getOwnPropertyDescriptor(a,String(i));
    if(!d||!Object.hasOwn(d,'value'))throw Error('Invalid spreadsheet grid.');
    return copy(d.value);
  });
}
const grid=a=>dense(a,ROWS,r=>dense(r,COLS,c=>{if(!cell(c))throw Error('Invalid spreadsheet cell. Use bounded single-line text.');return c;}));
function decode(bytes){
  if(!(bytes instanceof Uint8Array)||bytes.length>MAX)return null;
  try{
    const raw=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes),x=JSON.parse(raw);
    if(x?.version!==1||!uuid(x.revision))return null;
    const rec={version:1,revision:x.revision,cells:grid(x.cells)};
    return JSON.stringify(rec)===raw?rec:null;
  }catch{return null;}
}
const SQL="SELECT CASE WHEN typeof(value)='text' AND length(CAST(value AS BLOB))<=? THEN CAST(value AS BLOB) ELSE NULL END bytes FROM settings WHERE key=?";
function readSpreadsheet(h){
  const row=h.get(SQL,MAX,KEY);
  if(!row)return {version:1,revision:null,cells:empty()};
  const x=decode(row.bytes);if(!x)throw Error('Saved spreadsheet is invalid; not replaced.');return x;
}
function spreadsheetSavePayload(input){
  const bad=()=>Error('Invalid spreadsheet save.');
  if(!input||typeof input!=='object'||isProxy(input)||![Object.prototype,null].includes(Object.getPrototypeOf(input)))throw bad();
  const keys=Reflect.ownKeys(input);
  if(keys.length!==2||!keys.includes('revision')||!keys.includes('cells'))throw bad();
  const revision=Object.getOwnPropertyDescriptor(input,'revision'),cells=Object.getOwnPropertyDescriptor(input,'cells');
  if(!Object.hasOwn(revision,'value')||!Object.hasOwn(cells,'value'))throw bad();
  return {revision:revision.value,cells:cells.value};
}
function saveSpreadsheet(h,revision,cells){
  if(!(revision===null||uuid(revision)))throw Error('Invalid spreadsheet revision.');
  const copy=grid(cells);
  return h.events.transaction(()=>{
    if(readSpreadsheet(h).revision!==revision)throw Error('Spreadsheet changed. Reload before saving.');
    const x={version:1,revision:randomUUID(),cells:copy};
    h.run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',KEY,JSON.stringify(x));
    return x;
  });
}
function spreadsheetBackupRecord(db){
  const x=decode(db.prepare(SQL).get(MAX,KEY)?.bytes);
  return x?{key:KEY,value:JSON.stringify({...x,revision:randomUUID()})}:null;
}
module.exports={KEY,readSpreadsheet,saveSpreadsheet,spreadsheetBackupRecord,spreadsheetSavePayload};
