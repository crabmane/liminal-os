'use strict';
// Owner-local capacity preview from the existing registration store and
// in-process worker links. Does not invoke dispatch, sweep, network
// discovery, enrollment, credentials or provider calls.
const {types}=require('node:util');
const {NEEDS,DEAD_MS,MAX_CONCURRENCY,MAX_WORKERS}=require('./workers');
const FORMAT='liminal-worker-capacity/1', CAP_BYTES=16384, MAX_TIME=8640000000000000;
const FILTERS=Object.freeze(NEEDS.map(n=>n.slice('model:'.length)));
const ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MODEL=/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/;
const time=v=>Number.isSafeInteger(v)&&v>=0&&v<=MAX_TIME;
const decoder=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
const mapSize=Object.getOwnPropertyDescriptor(Map.prototype,'size').get;
const size=m=>types.isMap(m)?Reflect.apply(mapSize,m,[]):null;
const unknown=(filter,reason)=>({format:FORMAT,filter,status:'unavailable',reason});
function array(v,max,valid){
  if(!Array.isArray(v)||types.isProxy(v)||v.length>max||Object.keys(v).length!==v.length)throw Error('Invalid worker capability metadata.');
  const out=[],seen=new Set();
  for(let i=0;i<v.length;i++){
    const d=Object.getOwnPropertyDescriptor(v,String(i));
    if(!d||!Object.hasOwn(d,'value')||!valid(d.value)||seen.has(d.value))throw Error('Invalid worker capability metadata.');
    out.push(d.value);seen.add(d.value);
  }
  return out;
}
function normalizedCaps(c){
  if(!c||typeof c!=='object'||types.isProxy(c)||Array.isArray(c)||Object.keys(c).length!==2)throw Error('Invalid worker capability metadata.');
  const n=Object.getOwnPropertyDescriptor(c,'needs'),m=Object.getOwnPropertyDescriptor(c,'models');
  if(!n||!m||!Object.hasOwn(n,'value')||!Object.hasOwn(m,'value'))throw Error('Invalid worker capability metadata.');
  return {needs:array(n.value,NEEDS.length,x=>NEEDS.includes(x)),
    models:array(m.value,64,x=>typeof x==='string'&&x.length<=128&&MODEL.test(x)&&!/[\r\n]/.test(x))};
}
function retainedCaps(bytes){
  if(!(bytes instanceof Uint8Array)||bytes.byteLength<1||bytes.byteLength>CAP_BYTES)throw Error('Invalid worker capability metadata.');
  const raw=decoder.decode(bytes),caps=normalizedCaps(JSON.parse(raw));
  // Production admit/attach writes exactly this form. Ambiguous duplicate
  // keys, extra fields, malformed UTF-8 and noncanonical rows are refused.
  if(JSON.stringify(caps)!==raw)throw Error('Invalid worker capability metadata.');
  return caps;
}
function identifiers(bytes){
  if(!(bytes instanceof Uint8Array)||bytes.byteLength!==36)throw Error('Invalid worker registration.');
  const v=decoder.decode(bytes);if(v.length!==36||!ID.test(v))throw Error('Invalid worker registration.');return v;
}
function capacity(h,filter){
  if(!FILTERS.includes(filter))throw Error('Choose one worker provider class.');
  if(!h?.db?.isOpen||h.db.isTransaction)throw Error('Worker capacity preview unavailable.');
  h.db.exec('BEGIN');
  try{
    const rows=h.all(`SELECT
      CASE WHEN typeof(id)='text' AND length(CAST(id AS BLOB))=36 THEN CAST(id AS BLOB) END id,
      CASE WHEN typeof(capabilities)='text' AND length(CAST(capabilities AS BLOB)) BETWEEN 1 AND ${CAP_BYTES} THEN CAST(capabilities AS BLOB) END caps,
      CASE WHEN typeof(concurrency)='integer' AND concurrency BETWEEN 1 AND ${MAX_CONCURRENCY} THEN concurrency END concurrency
      FROM workers WHERE status='active' LIMIT ?`,MAX_WORKERS+1);
    let result;
    if(rows.length>MAX_WORKERS)result=unknown(filter,'record-limit');
    else try{
      const W=h.workers,live=W.live,liveSize=size(live),takenAt=h.now();
      if(liveSize===null||liveSize>MAX_WORKERS||!time(takenAt))throw Error('Invalid worker state.');
      const linkOpen=W.server?.listening===true,seen=new Set(),need='model:'+filter;
      let advertised=0,withoutModel=0,notConnected=0,uncertain=0,fresh=0,withFreeSlots=0,slots=0,reserved=0;
      for(const r of rows){
        const id=identifiers(r.id),caps=retainedCaps(r.caps);
        if(seen.has(id)||!Number.isInteger(r.concurrency)||r.concurrency<1||r.concurrency>MAX_CONCURRENCY)throw Error('Invalid worker registration.');
        seen.add(id);if(!caps.needs.includes(need))continue;advertised++;
        if(filter==='ollama'&&caps.models.length===0){withoutModel++;continue;}
        const w=Map.prototype.get.call(live,id);
        if(!w){notConnected++;continue;}
        // Never sweep/detach stale links here: just leave them out of
        // observed capacity. A revoked retained row is not in this pool.
        let running;
        try{
          if(!linkOpen||w.id!==id||w.concurrency!==r.concurrency||!time(w.heardAt)||takenAt<w.heardAt||takenAt-w.heardAt>DEAD_MS||
             w.socket?.destroyed!==false||w.socket?.writable!==true||
             JSON.stringify(normalizedCaps(w.caps))!==JSON.stringify(caps))throw Error('Uncertain link.');
          running=size(w.running);
          if(running===null||running>r.concurrency)throw Error('Invalid reserved slots.');
        }catch{uncertain++;continue;}
        fresh++;slots+=r.concurrency;reserved+=running;
        if(running<r.concurrency)withFreeSlots++;
      }
      result={format:FORMAT,filter,status:'recorded',takenAt,linkOpen,active:rows.length,advertised,withoutModel,notConnected,uncertain,fresh,withFreeSlots,slots,reserved,free:slots-reserved};
    }catch{result=unknown(filter,'invalid-metadata');}
    h.db.exec('COMMIT');return result;
  }catch(e){try{h.db.exec('ROLLBACK');}catch{}throw e;}
}
module.exports={capacity,FORMAT,FILTERS};
