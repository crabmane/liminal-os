'use strict';
/**
 * Activity Heatmap Overlay — real telemetry bucketed by zone.
 * Honest-state rules: a zone with no coverage (never registered, or
 * registered but reporting no data source) has intensity null (unknown),
 * never 0; a covered zone with zero events in the window is a real 0.
 * Events outside the window are excluded and counted, not silently kept.
 */
function reqStr(v,f){if(typeof v!=='string'||v.trim()==='')throw new TypeError(`${f} must be a non-empty string`);return v;}
function createHeatmap(){
  const zones=new Map(); // id -> {covered:boolean, events:number[]}
  function registerZone(id,options={}){
    reqStr(id,'registerZone: id');
    if(!zones.has(id))zones.set(id,{covered:options.covered===true,events:[]});
    else if(options.covered!==undefined)zones.get(id).covered=options.covered===true;
    return zoneView(id,null,null);
  }
  function record(id,at){
    reqStr(id,'record: id');
    if(typeof at!=='number'||!Number.isFinite(at))throw new TypeError('record: at (ms) is required; event time is never fabricated');
    if(!zones.has(id))zones.set(id,{covered:false,events:[]});
    zones.get(id).events.push(at);
    return {zone:id,covered:zones.get(id).covered};
  }
  function zoneView(id,from,to){
    const z=zones.get(id);
    if(!z)return {zone:id,covered:false,count:null,intensity:null,state:'unknown'};
    const inWindow=z.events.filter(t=>(from===null||t>=from)&&(to===null||t<to));
    if(!z.covered)return {zone:id,covered:false,count:null,intensity:null,state:'unknown',uncoveredEvents:inWindow.length};
    return {zone:id,covered:true,count:inWindow.length,intensity:null,state:'measured'};
  }
  function snapshot(input={}){
    const from=input.from===undefined?null:input.from;
    const to=input.to===undefined?null:input.to;
    if(from!==null&&to!==null&&to<=from)throw new RangeError('snapshot: to must be after from');
    const views=[...zones.keys()].map(id=>zoneView(id,from,to));
    const max=Math.max(0,...views.map(v=>v.count??0));
    for(const v of views)if(v.state==='measured')v.intensity=max===0?0:v.count/max;
    const excluded=[...zones.values()].reduce((n,z)=>n+z.events.filter(t=>(from!==null&&t<from)||(to!==null&&t>=to)).length,0);
    return {from,to,zones:views,excludedOutsideWindow:excluded};
  }
  return {registerZone,record,snapshot};
}
module.exports={createHeatmap};
