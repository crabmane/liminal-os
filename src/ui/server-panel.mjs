// The Server Room: numbers measured on this device when the panel opens. Nothing is estimated
// except token counts a provider did not report, which the harness marks as estimated.
const pct=(used,total)=>total?Math.round(used/total*100)+'%':'?';
export async function serverPanel({call,act,node,button,row,text,box,open}){
  const v=await call('serverRoom');
  const s=v.system, out=node('div',null,{class:'server-room'});
  if(open)out.append(row(button('Local AI Setup',()=>open('localai'))));
  out.append(text('Measured '+new Date(v.measuredAt).toLocaleTimeString()+' on this device. Not a simulation.',true),
    row(button('Measure again',()=>act(async()=>{}))));
  out.append(box(node('h3','This machine'),
    text(s.platform+' · '+s.arch+' · '+s.cpus+' CPU threads · up '+s.uptimeHours+' h'),
    text('Memory in use: '+(s.totalMB-s.freeMB)+' of '+s.totalMB+' MB ('+pct(s.totalMB-s.freeMB,s.totalMB)+')'),
    text(s.load?'Load average (1, 5, 15 min): '+s.load.join(', '):'Load average: not reported on Windows.')));
  const list=node('ul');
  for(const p of v.app.processes)list.append(node('li',p.type+' · '+p.cpu+'% CPU · '+p.memoryMB+' MB'));
  out.append(box(node('h3','This app'),text(v.app.processes.length+' processes · '+v.app.memoryMB+' MB working set'),list));
  const h=v.harness;
  out.append(box(node('h3','AI agents'),h?text(h.tasks+' tasks recorded · '+h.tokensIn+' tokens in · '+h.tokensOut+' tokens out'+
    (h.estimated?' (some estimated: a provider did not report usage)':'')+' · '+h.modelSeconds+' s waiting on models'):text('No agent data yet.')));
  return out;
}
