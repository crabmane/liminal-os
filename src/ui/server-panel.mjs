// The Server Room: numbers measured on this device when the panel opens. Nothing is estimated
// except token counts a provider did not report, which the harness marks as estimated.
const pct=(used,total)=>total?Math.round(used/total*100)+'%':'?';
// What the last check found stays on screen until the next one; nothing is saved.
let fit=null, speeds=new Map();
const gb=(mb)=>(mb/1024).toFixed(1)+' GB';
const tokens=(n)=>n.toLocaleString('en-US')+' tokens';
const VERDICTS={graphics:'Fits in the graphics memory that is free now.',now:'Fits in the memory that is free now.',
  close:'Fits only after other programs close.',no:'Needs more memory than this computer has.',unknown:'Ollama did not report its size.'};
export function cardLine(c){
  const name=c.name??c.vendor+' graphics card';
  if(c.totalMB==null)return name+' · its driver reports no memory figure here';
  return name+' · '+(c.usedMB==null?gb(c.totalMB)+' of graphics memory':gb(c.usedMB)+' of '+gb(c.totalMB)+' of graphics memory in use')+(c.busy==null?'':' · '+c.busy+'% busy');
}
export function modelLines(m,loaded,speed){
  const lines=[[m.parameters&&m.parameters+' parameters',m.quantization,m.sizeMB!=null&&gb(m.sizeMB)+' on disk'].filter(Boolean).join(' · ')];
  if(loaded)lines.push('In memory now: '+gb(loaded.sizeMB)+(loaded.graphicsShare==null?'':', '+loaded.graphicsShare+'% of it in graphics memory')+(loaded.context?', '+tokens(loaded.context)+' of context':'')+'.');
  else{
    lines.push(VERDICTS[m.verdict]+(m.needMB==null?'':' Estimate: '+gb(m.needMB)+(m.context?' with '+tokens(m.context)+' of context.':' for the weights alone; its layout is not reported.')));
    if(m.contextNow)lines.push('Free memory leaves room for about '+tokens(m.contextNow)+' of context.');
  }
  if(speed)lines.push('Measured: '+speed.tokensPerSecond+' tokens a second over '+speed.tokens+' tokens'+(speed.loadSeconds?', after '+speed.loadSeconds+' s of loading':'')+
    (speed.graphicsShare==null?'':', '+speed.graphicsShare+'% in graphics memory')+' · '+new Date(speed.measuredAt).toLocaleTimeString()+'.');
  return lines.filter(Boolean);
}
function localModelsBox({call,act,say,node,button,row,text,box,paused}){
  const out=box(node('h3','Local models'),text('Reads the graphics card, the disk and Ollama on this computer. It downloads nothing and changes no setting.',true),
    row(button(fit?'Check again':'Check local models',()=>act(async()=>{fit=await call('modelFit');}))));
  if(!fit)return out;
  out.append(text('Checked '+new Date(fit.measuredAt).toLocaleTimeString()+'.',true));
  for(const c of fit.cards)out.append(text(cardLine(c)));
  if(!fit.cards.length)out.append(text('No graphics card was reported.'));
  out.append(text(fit.disk?'Disk that holds this app’s data: '+fit.disk.freeGB+' GB free of '+fit.disk.totalGB+' GB':'Disk space: not reported.'));
  if(fit.problem)out.append(text(fit.problem));
  else if(!fit.models.length)out.append(text('Ollama is running and has no local model installed.'));
  const list=node('ul');
  for(const m of fit.models){
    const item=node('li'),loaded=fit.loaded.find(l=>l.name===m.name);
    item.append(node('strong',m.name),...modelLines(m,loaded,speeds.get(m.name)).map(l=>text(l)));
    if(m.canChat!==false&&(loaded||m.verdict!=='no'))item.append(row(button('Measure the speed of '+m.name,()=>act(async()=>{
      say('Measuring '+m.name+'. Stop All ends it.');
      const speed=await call('modelSpeed',m.name,true);
      speeds.set(m.name,speed);fit=await call('modelFit');
    }),false,paused)));
    list.append(item);
  }
  if(fit.models.length)out.append(list,text('Other work slows a measurement down, so measure while no agent is running.',true));
  return out;
}
export async function serverPanel(ctx){
  const {call,act,node,button,row,text,box}=ctx;
  const v=await call('serverRoom');
  const s=v.system, out=node('div',null,{class:'server-room'});
  out.append(text('Measured '+new Date(v.measuredAt).toLocaleTimeString()+' on this device. Not a simulation.',true),
    row(button('Measure again',()=>act(async()=>{}))));
  out.append(box(node('h3','This machine'),
    text(s.platform+' · '+s.arch+' · '+s.cpus+' CPU threads · up '+s.uptimeHours+' h'),
    text('Memory in use: '+(s.totalMB-s.freeMB)+' of '+s.totalMB+' MB ('+pct(s.totalMB-s.freeMB,s.totalMB)+')'),
    text(s.load?'Load average (1, 5, 15 min): '+s.load.join(', '):'Load average: not reported on Windows.')));
  out.append(localModelsBox(ctx));
  const list=node('ul');
  for(const p of v.app.processes)list.append(node('li',p.type+' · '+p.cpu+'% CPU · '+p.memoryMB+' MB'));
  out.append(box(node('h3','This app'),text(v.app.processes.length+' processes · '+v.app.memoryMB+' MB working set'),list));
  const h=v.harness;
  out.append(box(node('h3','AI agents'),h?text(h.tasks+' tasks recorded · '+h.tokensIn+' tokens in · '+h.tokensOut+' tokens out'+
    (h.estimated?' (some estimated: a provider did not report usage)':'')+' · '+h.modelSeconds+' s waiting on models'):text('No agent data yet.')));
  return out;
}
