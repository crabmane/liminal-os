'use strict';
// Chromium's feature report for this running Electron process, not an
// adapter inventory or hardware benchmark. Read only on explicit request.
const {types}=require('node:util');
const FIELDS=Object.freeze(['2d_canvas','gpu_compositing','rasterization','webgl','webgl2','video_decode','video_encode']);
const STATES=Object.freeze(['disabled_software','disabled_off','disabled_off_ok','unavailable_software','unavailable_off','unavailable_off_ok','enabled_readback','enabled_force','enabled','enabled_on','enabled_force_on']);
const unavailable=()=>({status:'unavailable'});
const reference=v=>v!==null&&(typeof v==='object'||typeof v==='function');
const valid=s=>s&&typeof s.organizationId==='string'&&s.organizationId.length>0&&typeof s.worldId==='string'&&s.worldId.length>0&&reference(s.owner)&&reference(s.instance);
const same=(a,b)=>valid(a)&&valid(b)&&a.organizationId===b.organizationId&&a.worldId===b.worldId&&a.owner===b.owner&&a.instance===b.instance;
const stamp=n=>Number.isSafeInteger(n)&&n>=0&&n<=8640000000000000;
function createGraphicsCapabilityAction({app,current,wall=Date.now}){
  let ready=false,reading=false,epoch=null;
  // Electron docs mark getGPUFeatureStatus usable only after this event.
  // Do not request anything in the event callback, or retain device data.
  function readyEvent(){ready=true;epoch={};}
  function clear(){epoch={};}
  function lostEvent(){ready=false;clear();}
  function read(...args){
    if(args.length)throw Error('Graphics capability report accepts no arguments.');
    if(!ready||reading)return unavailable();
    reading=true;const token=epoch;
    try{
      const selected=current();
      if(!valid(selected)||epoch!==token)return unavailable();
      const scope={organizationId:selected.organizationId,worldId:selected.worldId,owner:selected.owner,instance:selected.instance};
      const raw=app.getGPUFeatureStatus();
      if(!raw||typeof raw!=='object'||types.isProxy(raw)||Array.isArray(raw))return unavailable();
      const features=Object.fromEntries(FIELDS.map(key=>{
        const d=Object.getOwnPropertyDescriptor(raw,key),value=d&&'value' in d?d.value:null;
        return [key,STATES.includes(value)?value:null];
      }));
      const now=wall();
      if(!Object.values(features).some(v=>v!==null)||!stamp(now)||!same(scope,current())||epoch!==token)return unavailable();
      return {status:'reported',reportedAt:new Date(now).toISOString(),features};
    }catch{return unavailable();}
    finally{reading=false;}
  }
  return Object.freeze({read,readyEvent,lostEvent,clear});
}
module.exports={createGraphicsCapabilityAction,FIELDS,STATES};
