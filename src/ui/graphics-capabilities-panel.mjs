// Only Electron's documented closed status enums cross the bridge. Labels
// intentionally distinguish an enabled feature from proven hardware support.
const FEATURES=Object.freeze({
  '2d_canvas':'2D canvas',gpu_compositing:'GPU compositing',rasterization:'Rasterization',
  webgl:'WebGL',webgl2:'WebGL 2',video_decode:'Video decoding',video_encode:'Video encoding'
});
const STATUS=Object.freeze({
  disabled_software:'Software only (acceleration disabled)',disabled_off:'Disabled',disabled_off_ok:'Disabled',
  unavailable_software:'Software only (acceleration unavailable)',unavailable_off:'Unavailable',unavailable_off_ok:'Unavailable',
  enabled_readback:'Reported hardware acceleration (reduced performance)',enabled_force:'Reported hardware acceleration (forced)',
  enabled:'Reported hardware acceleration',enabled_on:'Enabled (acceleration unspecified)',enabled_force_on:'Force enabled (acceleration unspecified)'
});
export function graphicsCapabilitiesPanel({call,node,button,row,text,box,registerCleanup,isCurrent,paused}){
  const result=node('div',null,{'aria-live':'polite'});
  let generation=0;
  const current=()=>result.isConnected&&(typeof isCurrent!=='function'||isCurrent());
  result.append(text(paused?'Dispatch stopped. Graphics capability reading is paused.':'Not read. Choose Read to inspect the graphics feature status already reported to this app.',true));
  const read=button('Read graphics capabilities',async()=>{
    if(paused||read.disabled||!current())return;
    const id=++generation;read.disabled=true;result.replaceChildren(text('Reading reported graphics capabilities…'));
    try{
      const r=await call('serverRoomGraphicsCapabilities');
      if(!current()||id!==generation)return;
      if(!r||Object.keys(r).length!==3||r.status!=='reported'||typeof r.reportedAt!=='string'||new Date(r.reportedAt).toISOString()!==r.reportedAt||
        !r.features||typeof r.features!=='object'||Array.isArray(r.features)||Object.keys(r.features).length!==Object.keys(FEATURES).length||
        !Object.keys(FEATURES).every(k=>Object.hasOwn(r.features,k)&&(r.features[k]===null||typeof r.features[k]==='string'&&Object.hasOwn(STATUS,r.features[k])))||
        !Object.values(r.features).some(v=>v!==null))throw Error('Unavailable');
      const list=node('ul');
      for(const [key,label] of Object.entries(FEATURES))list.append(node('li',label+': '+(r.features[key]===null?'Not reported':STATUS[r.features[key]])));
      result.replaceChildren(text('Reported '+new Date(r.reportedAt).toLocaleTimeString()+' by the current Electron/Chromium process; not a benchmark.',true),list);
    }catch{if(current()&&id===generation)result.replaceChildren(text('Graphics capability report unavailable. No support was inferred.',true));}
    finally{if(id===generation)read.disabled=false;}
  },false,paused);
  registerCleanup?.(()=>{generation++;result.replaceChildren();read.disabled=true;});
  return box(node('h3','App graphics capabilities'),text('Current renderer feature availability, including software fallback and disabled features. This does not identify the GPU, prove physical acceleration, measure frame rate, detect AI accelerators, or change any setting.',true),row(read),result);
}
