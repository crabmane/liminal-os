'use strict';
// Ephemeral owner-local selection over existing housing.db history only.
const path=require('node:path');
const {uniqueLayoutReadScope}=require('../harness/read-scope');
const {randomUUID}=require('node:crypto');
const {types:{isProxy}}=require('node:util');
const FORMAT='liminal-layout-profile/1',LEASE=60_000_000_000n;
const fail=()=>Error('The retained workspace profile selection is unavailable or changed. Read it again.');
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v);
const validId=v=>Number.isSafeInteger(v)&&v>0;
function pick(value){
 if(!value||typeof value!=='object'||isProxy(value)||![null,Object.prototype].includes(Object.getPrototypeOf(value)))throw fail();
 const keys=Reflect.ownKeys(value);if(keys.length!==2||!keys.includes('ticket')||!keys.includes('id'))throw fail();
 const t=Object.getOwnPropertyDescriptor(value,'ticket'),i=Object.getOwnPropertyDescriptor(value,'id');
 if(!t||!i||!Object.hasOwn(t,'value')||!Object.hasOwn(i,'value')||!uuid(t.value)||!validId(i.value))throw fail();return {ticket:t.value,id:i.value};
}
const same=(a,b)=>!!a&&!!b&&a.worldId===b.worldId&&a.organizationId===b.organizationId&&a.instance===b.instance&&a.owner===b.owner&&a.layout===b.layout&&a.identity===b.identity&&a.paused===b.paused;
function createLayoutProfileSession({current}){
 let generation=0,held=null;
 const clear=()=>{generation++;held=null;};
 const scope=(worldId)=>{const s=current();if(typeof worldId!=='string'||!s||s.worldId!==worldId||!s.identity||s.layout.closed||!s.layout.db.isOpen)throw fail();return s;};
 const clock=()=>process.hrtime.bigint();
 // A consumed stage's deadline remains binding throughout the next actual
 // preview or restore. Check both sides of scope acquisition and both sides
 // of the SQL operation; an in-transaction failure rolls back all writes.
 const check=lease=>{const now=clock();if(lease&&(now<lease.last||now>=lease.deadline))throw fail();if(lease)lease.last=now;return now;};
 const guard=(s,g,lease)=>()=>{check(lease);if(g!==generation||!same(s,current()))throw fail();check(lease);};
 const make=(stage,s,snapshot,id,lease)=>{const key=randomUUID(),started=check(lease);held={stage,s,snapshot,id,ticket:key,started,deadline:started+LEASE,g:generation};return key;};
 const take=(stage,worldId,value)=>{const p=pick(value),h=held;if(!h||h.ticket!==p.ticket)throw fail();held=null;
  const lease={last:h.started,deadline:h.deadline};check(lease);const s=scope(worldId);check(lease);
  if(h.stage!==stage||h.g!==generation||!same(h.s,s)||!h.snapshot.rows.some(r=>r.id===p.id)||stage==='preview'&&h.id!==p.id)throw fail();return {h,p,s,lease};};
 const read=(s,g,lease)=>{try{const bound=guard(s,g,lease),v=s.layout.profileSnapshot(bound);bound();return v;}catch{throw fail();}};
 function list(...args){clear();if(args.length!==1)throw fail();const s=scope(args[0]),g=generation,snapshot=read(s,g);return {format:FORMAT,worldId:s.worldId,current:snapshot.current,rows:snapshot.rows.map(r=>({id:r.id,seed:r.layout.seed})),ticket:make('list',s,snapshot)};}
 function preview(...args){if(args.length!==2)throw fail();const {h,p,s,lease}=take('list',args[0],args[1]),snapshot=read(s,h.g,lease);if(JSON.stringify(snapshot)!==JSON.stringify(h.snapshot))throw fail();const selected=snapshot.rows.find(r=>r.id===p.id);if(JSON.stringify(selected.layout)===JSON.stringify(snapshot.current))throw fail();return {format:FORMAT,worldId:s.worldId,id:p.id,current:snapshot.current,selected:selected.layout,ticket:make('preview',s,snapshot,p.id,lease)};}
 function restore(...args){if(args.length!==2)throw fail();const {h,p,s,lease}=take('preview',args[0],args[1]);let layout;try{layout=s.layout.restoreProfile(h.snapshot,p.id,guard(s,h.g,lease));}catch{throw fail();}return {format:FORMAT,worldId:s.worldId,id:p.id,layout};}
 function swapInput(value,apply){
  const fields=apply?['first','second','expected','ticket']:['first','second','expected'];
  if(!value||typeof value!=='object'||isProxy(value)||![null,Object.prototype].includes(Object.getPrototypeOf(value))||
   Reflect.ownKeys(value).length!==fields.length||!fields.every(k=>Object.hasOwn(value,k)))throw fail();
  const data=fields.map(k=>Object.getOwnPropertyDescriptor(value,k));
  if(data.some(d=>!d||!Object.hasOwn(d,'value')))throw fail();
  const [first,second,expected,ticket]=data.map(d=>d.value);
  if(!['a','b','c','d'].includes(first)||!['a','b','c','d'].includes(second)||first===second||typeof expected!=='string'||Buffer.byteLength(expected,'utf8')>2048||apply&&!uuid(ticket))throw fail();
  return {first,second,expected,...(apply?{ticket}:{})};
 }
 const swapGuard=(s,g,lease)=>()=>{guard(s,g,lease)();if(g!==generation)throw fail();};
 function swapPreview(...args){
  if(args.length!==2)throw fail();
  const [worldId,value]=args,pair=swapInput(value,false);
  clear();const g=generation,s=scope(worldId),snapshot=read(s,g);
  if(JSON.stringify(snapshot.current)!==pair.expected||snapshot.current.rooms[pair.first]===snapshot.current.rooms[pair.second])throw fail();
  const ticket=make('swap',s,snapshot,pair);
  try{swapGuard(s,g)();if(held?.ticket!==ticket)throw fail();}catch{if(held?.ticket===ticket)held=null;throw fail();}
  return {format:FORMAT,worldId:s.worldId,first:pair.first,second:pair.second,current:snapshot.current,ticket};
 }
 function swap(...args){
  if(args.length!==2)throw fail();
  const [worldId,value]=args,pair=swapInput(value,true),h=held;
  if(!h||h.ticket!==pair.ticket)throw fail();held=null;
  const lease={last:h.started,deadline:h.deadline};check(lease);const s=scope(worldId);check(lease);
  if(h.stage!=='swap'||h.g!==generation||!same(h.s,s)||h.id.first!==pair.first||h.id.second!==pair.second||h.id.expected!==pair.expected)throw fail();
  let layout;try{layout=s.layout.swapFurnishings(pair.first,pair.second,pair.expected,h.snapshot,swapGuard(s,h.g,lease));}catch{throw fail();}
  return {format:FORMAT,worldId:s.worldId,layout};
 }
 return Object.freeze({list,preview,restore,swapPreview,swap,clear});
}
function layoutProfileScope(modules,s){
 if(!s||!s.instance||typeof s.instance.root!=='string'||typeof s.paused!=='boolean'||modules.size>12)return null;
 const layout=modules.get(s.worldId)?.layout;if(!layout?.db?.isOpen)return null;
 const stores=new Map([...modules].map(([id,w])=>[id,{harness:w.layout}]));
 const identity=uniqueLayoutReadScope(stores,s.worldId,layout,path.resolve(s.instance.root));
 return {...s,layout,identity};
}
module.exports={createLayoutProfileSession,layoutProfileScope,FORMAT};
