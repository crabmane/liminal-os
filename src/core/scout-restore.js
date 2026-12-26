'use strict';
// Bounded plain-data snapshot input. Never invoke accessor/coercion hooks.
const {types:{isProxy}}=require('node:util');
const MAX_SNAPSHOT_BYTES=4*1024*1024;
function snapshotInput(source){
  const bad=()=>new TypeError('Invalid or oversized plain-data snapshot.');
  if(typeof source==='string'){
    if(source.length>MAX_SNAPSHOT_BYTES||Buffer.byteLength(source)>MAX_SNAPSHOT_BYTES)throw bad();
    source=JSON.parse(source);
  }
  let nodes=0,bytes=0;
  const active=new Set();
  const walk=(value,depth)=>{
    if(++nodes>100000||depth>16)throw bad();
    if(value===null||typeof value==='boolean')return value;
    if(typeof value==='number'){if(!Number.isFinite(value))throw bad();return value;}
    if(typeof value==='string'){if(!value.isWellFormed())throw bad();bytes+=Buffer.byteLength(value);if(bytes>MAX_SNAPSHOT_BYTES)throw bad();return value;}
    if(typeof value!=='object'||isProxy(value)||active.has(value))throw bad();
    const proto=Object.getPrototypeOf(value),keys=Reflect.ownKeys(value);
    if(keys.length>100000)throw bad();
    active.add(value);
    try{
      if(Array.isArray(value)){
        if(proto!==Array.prototype||value.length>10000||keys.length!==value.length+1)throw bad();
        return Array.from({length:value.length},(_,i)=>{
          const d=Object.getOwnPropertyDescriptor(value,String(i));
          if(!d||!Object.hasOwn(d,'value'))throw bad();
          return walk(d.value,depth+1);
        });
      }
      if(proto!==Object.prototype&&proto!==null)throw bad();
      const entries=keys.map(key=>{
        if(typeof key!=='string'||!key.isWellFormed()||['__proto__','prototype','constructor'].includes(key))throw bad();
        const d=Object.getOwnPropertyDescriptor(value,key);
        if(!d||!Object.hasOwn(d,'value')||!d.enumerable)throw bad();
        bytes+=Buffer.byteLength(key);if(bytes>MAX_SNAPSHOT_BYTES)throw bad();
        return [key,walk(d.value,depth+1)];
      });
      return Object.fromEntries(entries);
    }finally{active.delete(value);}
  };
  const result=walk(source,0);
  if(Buffer.byteLength(JSON.stringify(result))>MAX_SNAPSHOT_BYTES)throw bad();
  return result;
}

// Live state contains only internal plain records. Measure proposed snapshots
// before mutation using the same node, byte and depth limits as restore.
// Reusing unchanged immutable records makes the check linear only in row
// count, not repeated serialization of large strings on every append.
function createSnapshotBudget(){
  const cache=new WeakMap();
  const bad=()=>new RangeError('Snapshot retention budget exceeded.');
  const str=s=>{if(!s.isWellFormed())throw bad();return Buffer.byteLength(JSON.stringify(s));};
  function record(value,depth){
    if(depth>16)throw bad();
    const cached=value&&typeof value==='object'&&cache.get(value);
    if(cached){if(depth+cached.depth>16)throw bad();return cached;}
    let bytes=0,nodes=1,max=0;
    if(typeof value==='string')bytes=str(value);
    else if(value===null||typeof value==='boolean'||typeof value==='number')bytes=Buffer.byteLength(JSON.stringify(value));
    else if(Array.isArray(value)){
      if(value.length>10000)throw bad();
      bytes=2+Math.max(0,value.length-1);
      for(const child of value){const x=record(child,depth+1);bytes+=x.bytes;nodes+=x.nodes;max=Math.max(max,1+x.depth);}
    }else if(value&&typeof value==='object'){
      const keys=Object.keys(value);bytes=2+Math.max(0,keys.length-1);
      for(const key of keys){const x=record(value[key],depth+1);bytes+=str(key)+1+x.bytes;nodes+=x.nodes;max=Math.max(max,1+x.depth);}
    }else throw bad();
    const result={bytes,nodes,depth:max};
    // Only frozen records can outlive this prospective snapshot unchanged.
    // Their nested values are known internal scanner/flat trace records.
    if(value&&typeof value==='object'&&Object.isFrozen(value))cache.set(value,result);
    if(bytes>MAX_SNAPSHOT_BYTES||nodes>100000||depth+max>16)throw bad();
    return result;
  }
  return (value,reserveBytes=0)=>{
    if(!Number.isSafeInteger(reserveBytes)||reserveBytes<0||record(value,0).bytes+reserveBytes>MAX_SNAPSHOT_BYTES)throw bad();
  };
}
// Public store entrypoints are synchronous transactions. User-supplied
// clocks, getters and coercions can execute arbitrary callbacks before a
// prospective snapshot is committed; disallow reentry on this same store
// until the outer operation finishes (including on failure).
function guardStoreOperations(operations){
  let active=false;
  return Object.fromEntries(Object.entries(operations).map(([name,operation])=>[name,(...args)=>{
    if(active){
      const error=new Error('Reentrant store operation refused.');
      error.code='REENTRANT_STORE_OPERATION';
      throw error;
    }
    active=true;
    try{return operation(...args);}
    finally{active=false;}
  }]));
}
const exact=(o,keys)=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const text=(v,max)=>typeof v==='string'&&v.isWellFormed()&&v.length<=max&&v.trim().length>0&&!v.includes('\0');
const positive=v=>Number.isSafeInteger(v)&&v>0;
const time=v=>Number.isSafeInteger(v)&&Math.abs(v)<=8640000000000000;
const iso=v=>v===null||typeof v==='string'&&v.length<=32&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
module.exports={snapshotInput,createSnapshotBudget,guardStoreOperations,exact,text,positive,time,iso};
