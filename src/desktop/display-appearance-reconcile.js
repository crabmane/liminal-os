'use strict';
// One short-lived reconciliation in the existing display.json. Reuse the
// existing bounded pinned physical snapshot inspection; no new state store.
const {types:{isProxy}}=require('node:util');
const {randomUUID}=require('node:crypto');
const display=require('../core/display');
const {reconcileAppearance}=require('../core/appearance-reconcile.mjs');
const {inspectDisplaySnapshot,TTL}=require('./display-power-profile');
const fail=()=>Error('Appearance reconciliation unavailable or changed. Preview again.');
const uuid=v=>typeof v==='string'&&v.length===36&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v);
function snapshot(input){
 if(!input||typeof input!=='object'||isProxy(input)||![Object.prototype,null].includes(Object.getPrototypeOf(input))||Reflect.ownKeys(input).length!==2)throw fail();
 const out={};for(const key of ['base','incoming']){
  const d=Object.getOwnPropertyDescriptor(input,key);if(!d?.enumerable||!Object.hasOwn(d,'value'))throw fail();
  try{out[key]=display.parseAppearance(d.value).canonical;}catch{throw fail();}
 }
 return Object.freeze(out);
}
function createAppearanceReconcileReview({root,prefs,scope,publish,write=(next,beforeReplace)=>display.save(root,next,beforeReplace),now=process.hrtime.bigint}){
 let held=null,captured=null,generation=0,running=false;
 try{captured=display.captureDisplayRoot(root);}catch{/* existing display remains available */}
 function clear(){generation++;held=null;}
 const clock=()=>{const n=now();if(typeof n!=='bigint'||n<0n)throw fail();return n;};
 const plan=(q,current)=>reconcileAppearance(q.base,display.appearanceText(current),q.incoming,display.AESTHETIC_DISTRICTS,display.CHOICES.aesthetic);
 function review(input){
  if(running)throw fail();clear();running=true;const turn=generation;
  try{
   const q=snapshot(input),selected=scope(),started=clock();
   if(typeof selected!=='string'||!selected||generation!==turn)throw fail();
   const current=prefs(),fingerprint=inspectDisplaySnapshot(captured,current,true),v=plan(q,current);
   const latest=clock();if(latest<started||latest-started>=TTL||scope()!==selected||generation!==turn||inspectDisplaySnapshot(captured,prefs(),true)!==fingerprint||generation!==turn)throw fail();
   if(v.merged===null||v.merged===v.local)return {...v,ticket:null};
   const ticket=randomUUID();held={ticket,q,selected,fingerprint,plan:JSON.stringify(v),started,deadline:started+TTL};return {...v,ticket};
  }finally{running=false;}
 }
 function cancel(ticket){if(!uuid(ticket)||held?.ticket!==ticket)return false;clear();return true;}
 function apply(ticket){
  if(running||!uuid(ticket)||held?.ticket!==ticket)throw fail();
  const saved=held;clear();const turn=generation;running=true;
  try{
   const time=clock();if(time<saved.started||time>=saved.deadline||scope()!==saved.selected||generation!==turn)throw fail();
   const current=prefs(),v=plan(saved.q,current);
   if(v.merged===null||v.merged===v.local||JSON.stringify(v)!==saved.plan)throw fail();
   const {profile}=display.parseAppearance(v.merged),next=display.normalize({...current,aesthetic:profile.aesthetic,districtAesthetics:profile.districtAesthetics},current);
   const finalTime=clock();if(finalTime<time||finalTime>=saved.deadline||scope()!==saved.selected||generation!==turn)throw fail();
   // Exact synchronous file and live state check before existing atomic
   // writer. No claim of cross-process transaction or same-user sandbox.
   if(JSON.stringify(prefs())!==JSON.stringify(current)||inspectDisplaySnapshot(captured,current,true)!==saved.fingerprint||generation!==turn)throw fail();
   write(next,()=>{
    const n=clock();
    return n>=finalTime&&n<saved.deadline&&scope()===saved.selected&&generation===turn&&
      JSON.stringify(prefs())===JSON.stringify(current)&&inspectDisplaySnapshot(captured,current,true)===saved.fingerprint&&generation===turn;
   });
   if(scope()!==saved.selected||generation!==turn)throw fail();
   inspectDisplaySnapshot(captured,next,true);
   if(generation!==turn)throw fail();
   return publish(next);
  }finally{running=false;}
 }
 return {review,apply,cancel,clear};
}
module.exports={createAppearanceReconcileReview,snapshot};
