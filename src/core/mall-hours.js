'use strict';
/**
 * Mall Hours — NPC/room schedules bound to real cron/calendar state.
 * Honest-state rules: presence is derived only from schedule state the
 * caller actually supplies. A schedule whose state was never reported is
 * 'unknown', never assumed open; a stale report (older than maxAgeMs) is
 * 'stale', whatever it last said. No clock is read internally.
 */
function reqStr(v,f){if(typeof v!=='string'||v.trim()==='')throw new TypeError(`${f} must be a non-empty string`);return v;}
function createMallHours(options={}){
  const maxAgeMs=options.maxAgeMs===undefined?15*60*1000:options.maxAgeMs;
  if(typeof maxAgeMs!=='number'||!(maxAgeMs>0))throw new TypeError('maxAgeMs must be a positive number');
  const places=new Map(); // id -> {label, report:{open,at,source}|null}
  function register(id,label){
    reqStr(id,'register: id');
    if(!places.has(id))places.set(id,{label:typeof label==='string'?label:id,report:null});
    return view(id,null);
  }
  function report(id,input={}){
    reqStr(id,'report: id');
    if(input.open!==true&&input.open!==false&&input.open!==null)
      throw new TypeError('report: open must be true, false, or null (unknown)');
    if(typeof input.at!=='number'||!Number.isFinite(input.at))
      throw new TypeError('report: at (ms) is required; report time is never fabricated');
    if(!places.has(id))register(id);
    places.get(id).report={open:input.open,at:input.at,source:typeof input.source==='string'?input.source:null};
    return view(id,input.at);
  }
  function view(id,now){
    const p=places.get(id);
    if(!p)return {id,state:'unknown',open:null,reportedAt:null,source:null};
    if(!p.report)return {id,label:p.label,state:'unknown',open:null,reportedAt:null,source:null};
    const stale=typeof now==='number'&&(now-p.report.at>maxAgeMs);
    return {id,label:p.label,
      state:stale?'stale':p.report.open===null?'unknown':p.report.open?'open':'closed',
      open:stale?null:p.report.open,reportedAt:p.report.at,source:p.report.source};
  }
  function board(now){
    if(typeof now!=='number'||!Number.isFinite(now))throw new TypeError('board: now (ms) is required');
    return [...places.keys()].map(id=>view(id,now));
  }
  return {register,report,view,board};
}
module.exports={createMallHours};
