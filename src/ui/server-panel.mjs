// The Server Room: numbers measured on this device when the panel opens. Nothing is estimated
// except token counts a provider did not report, which the harness marks as estimated.
const pct=(used,total)=>total?Math.round(used/total*100)+'%':'?';
// IPC counts are exact decimal strings, formatted without a floating-point roundtrip.
const maxBytes=(1n<<64n)-1n;
const count=value=>{
  if(typeof value!=='string'||!/^(0|[1-9]\d{0,19})$/.test(value))throw Error('Invalid storage reading');
  const n=BigInt(value);if(n>maxBytes)throw Error('Invalid storage reading');
  return n;
};
const bytes=n=>{
  const unit=1073741824n,tenths=n*10n/unit;
  return `${tenths/10n}.${tenths%10n} GiB (${n.toLocaleString()} bytes)`;
};
export async function serverPanel({call,act,node,button,row,text,box}){
  const v=await call('serverRoom');
  const s=v.system, out=node('div',null,{class:'server-room'});
  out.append(text('Measured '+new Date(v.measuredAt).toLocaleTimeString()+' on this device. Not a simulation.',true),
    row(button('Measure again',()=>act(async()=>{}))));
  out.append(box(node('h3','This machine'),
    text(s.platform+' · '+s.arch+' · '+s.cpus+' CPU threads · up '+s.uptimeHours+' h'),
    text('Memory in use: '+(s.totalMB-s.freeMB)+' of '+s.totalMB+' MB ('+pct(s.totalMB-s.freeMB,s.totalMB)+')'),
    text(s.load?'Load average (1, 5, 15 min): '+s.load.join(', '):'Load average: not reported on Windows.')));
  const storage=node('div',null,{'aria-live':'polite'});
  storage.append(text('Not measured. This checks only the filesystem containing this world’s local profile.',true));
  const measure=button('Measure profile storage',async()=>{
    if(measure.disabled||!storage.isConnected)return;
    measure.disabled=true;storage.replaceChildren(text('Measuring local filesystem…'));
    try{
      const r=await call('serverRoomStorage');
      if(!storage.isConnected)return;
      if(r?.status!=='measured')throw Error('Unavailable');
      if(typeof r.measuredAt!=='string'||!Number.isFinite(Date.parse(r.measuredAt)))throw Error('Invalid reading');
      const total=count(r.totalBytes),free=count(r.freeBytes),available=count(r.availableBytes);
      if(total===0n||free>total||available>free)throw Error('Invalid reading');
      storage.replaceChildren(text('Measured '+new Date(r.measuredAt).toLocaleTimeString()+' on this device.'),
        text('Filesystem capacity: '+bytes(total)),text('Free space: '+bytes(free)),
        text('Available to ordinary writes: '+bytes(available)));
    }catch{if(storage.isConnected)storage.replaceChildren(text('Storage measurement unavailable. No reading was inferred.',true));}
    finally{measure.disabled=false;}
  });
  out.append(box(node('h3','Local profile storage'),text('Volume totals, not the size of the profile or a physical disk inventory. Free and available space may differ due to reservations.',true),row(measure),storage));
  const list=node('ul');
  for(const p of v.app.processes)list.append(node('li',p.type+' · '+p.cpu+'% CPU · '+p.memoryMB+' MB'));
  out.append(box(node('h3','This app'),text(v.app.processes.length+' processes · '+v.app.memoryMB+' MB working set'),list));
  const h=v.harness;
  out.append(box(node('h3','AI agents'),h?text(h.tasks+' tasks recorded · '+h.tokensIn+' tokens in · '+h.tokensOut+' tokens out'+
    (h.estimated?' (some estimated: a provider did not report usage)':'')+' · '+h.modelSeconds+' s waiting on models'):text('No agent data yet.')));
  return out;
}
