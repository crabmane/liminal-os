import {databaseAllocationPanel} from './database-allocation-panel.mjs';
import {graphicsCapabilitiesPanel} from './graphics-capabilities-panel.mjs';
import {dockerInventoryPanel} from './docker-inventory-panel.mjs';
import {homeAssistantPanel} from './home-assistant-panel.mjs';
import {resourceMcpPanel} from './resource-mcp-panel.mjs';
import {ollamaVersionPanel} from './ollama-version-panel.mjs';
import {lmStudioInventoryPanel} from './lm-studio-inventory-panel.mjs';
// The Server Room: local readings when the panel opens, including labeled OS/runtime estimates.
// Provider usage may also be estimated; the harness marks unreported token counts accordingly.
const valid=(n)=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=Number.MAX_SAFE_INTEGER;
const whole=n=>valid(n)&&Number.isSafeInteger(n);
const name=value=>typeof value==='string'&&value.trim()&&value.length<=40&&!/[\x00-\x1f\x7f]/.test(value)?value:null;
const shown=(n,suffix='')=>valid(n)?n+suffix:'unavailable';
const pct=(used,total)=>Math.round(used/total*100)+'%';
// IPC counts are exact decimal strings, formatted without a floating-point roundtrip.
const maxBytes=(1n<<64n)-1n;
const count=value=>{
  if(typeof value!=='string'||!/^(0|[1-9]\d{0,19})(?![\s\S])/.test(value))throw Error('Invalid storage reading');
  const n=BigInt(value);if(n>maxBytes)throw Error('Invalid storage reading');
  return n;
};
const bytes=n=>{
  const unit=1073741824n,tenths=n*10n/unit;
  return `${tenths/10n}.${tenths%10n} GiB (${n.toLocaleString()} bytes)`;
};
export async function serverPanel({call,act,node,button,row,text,box,registerCleanup,isCurrent,paused,say,worldId,allocationCurrent,allocationCall,open}){
  const v=await call('serverRoom');
  const s=v?.system??{}, out=node('div',null,{class:'server-room'});
  if(open)out.append(row(button('Local AI Setup',()=>{if(out.isConnected&&(typeof isCurrent!=='function'||isCurrent()))open('localai');})));
  const stamp=typeof v?.measuredAt==='string'&&Number.isFinite(Date.parse(v.measuredAt));
  out.append(text(stamp?'Measured '+new Date(v.measuredAt).toLocaleTimeString()+' on this device. Not a simulation.':'Measurement time unavailable. No missing readings were inferred.',true),
    row(button('Measure again',()=>act(async()=>{}))));
  const machineMemory=whole(s.totalMB)&&s.totalMB>0&&whole(s.freeMB)&&s.freeMB<=s.totalMB;
  const load=Array.isArray(s.load)&&s.load.length===3&&Array.from(s.load).every(valid);
  out.append(box(node('h3','This machine'),
    text((name(s.platform)??'Platform unavailable')+' · '+(name(s.arch)??'Architecture unavailable')+' · '+(whole(s.cpus)&&s.cpus>0&&s.cpus<=10000?s.cpus+' CPU threads':'CPU thread count unavailable')+' · up '+shown(s.uptimeHours,' h')),
    text('Estimated parallelism available to this process: '+(whole(s.availableParallelism)&&s.availableParallelism>0?s.availableParallelism:'unavailable')+'. OS estimate, not physical CPU count, CPU quota, model concurrency or guaranteed capacity.',true),
    text(machineMemory?'Memory in use: '+(s.totalMB-s.freeMB)+' of '+s.totalMB+' MB ('+pct(s.totalMB-s.freeMB,s.totalMB)+')':'Memory in use: unavailable'),
    text('Runtime-reported memory available to the main process (estimate): '+(whole(s.runtimeAvailableBytes)&&s.runtimeAvailableBytes>0?bytes(BigInt(s.runtimeAvailableBytes)):'unavailable')+'. May differ from OS free RAM; not a guaranteed allocation, memory limit or model budget.',true),
    text(load?'Load average (1, 5, 15 min): '+s.load.join(', '):s.platform==='win32'?'Load average: not reported on Windows.':'Load average: unavailable')));
  // Optional host CPU sample: only the explicit button makes two counter
  // reads. Do not repaint a detached, paused or replaced world/panel.
  const cleanup=[];
  const register=fn=>cleanup.push(fn);
  const cpu=node('div',null,{'aria-live':'polite'});
  let generation=0;
  const cpuCurrent=()=>cpu.isConnected&&(typeof isCurrent!=='function'||isCurrent());
  cpu.append(text(paused?'Dispatch stopped. CPU sampling is paused.':'Not measured. Choose Measure to take two local CPU counter readings.',true));
  const cpuRead=button('Measure local CPU utilization',async()=>{
    if(paused||cpuRead.disabled||!cpuCurrent())return;
    const ticket=++generation;
    cpuRead.disabled=true;cpu.replaceChildren(text('Measuring local CPU counters once…'));
    try{
      const r=await call('serverRoomCpu');
      if(!cpuCurrent()||ticket!==generation)return;
      if(!r||Object.keys(r).length!==4||r.status!=='measured'||!whole(r.busyTenths)||r.busyTenths>1000||
        !whole(r.intervalMs)||r.intervalMs<200||r.intervalMs>2000||typeof r.measuredAt!=='string'||
        new Date(r.measuredAt).toISOString()!==r.measuredAt)throw Error('Unavailable');
      cpu.replaceChildren(text('CPU utilization: '+(r.busyTenths/10).toFixed(1)+'% busy'),
        text('Measured on this device over '+r.intervalMs+' ms at '+new Date(r.measuredAt).toLocaleTimeString()+'. Not continuous telemetry.',true));
    }catch{if(cpuCurrent()&&ticket===generation)cpu.replaceChildren(text('CPU utilization unavailable. No reading was inferred.',true));}
    finally{if(ticket===generation)cpuRead.disabled=false;}
  },false,paused);
  register(()=>{generation++;cpu.replaceChildren();cpuRead.disabled=true;});
  out.append(box(node('h3','Local CPU utilization'),
    text('Aggregate busy share of OS-reported logical CPU time, not processor frequency, load average, per-process utilization or physical hardware inventory.',true),row(cpuRead),cpu));
  out.append(graphicsCapabilitiesPanel({call,node,button,row,text,box,registerCleanup:register,isCurrent,paused}));
  const gpu=node('div',null,{'aria-live':'polite'});
  const gpuSupported=s.platform==='linux';
  let gpuGeneration=0;
  const gpuCurrent=()=>gpu.isConnected&&(typeof isCurrent!=='function'||isCurrent());
  gpu.append(text(!gpuSupported?'AMDGPU utilization unavailable on this platform.':paused?'Dispatch stopped. GPU sampling is paused.':'Not measured. Choose Measure for one local AMDGPU snapshot.',true));
  const gpuRead=button('Measure AMDGPU utilization',async()=>{
    if(!gpuSupported||paused||gpuRead.disabled||!gpuCurrent())return;
    const ticket=++gpuGeneration;
    gpuRead.disabled=true;gpu.replaceChildren(text('Reading local AMDGPU activity once…'));
    try{
      const r=await call('serverRoomGpu');
      if(!gpuCurrent()||ticket!==gpuGeneration)return;
      if(!r||Object.keys(r).length!==3||r.status!=='measured'||typeof r.measuredAt!=='string'||
         new Date(r.measuredAt).toISOString()!==r.measuredAt||!Array.isArray(r.readings)||r.readings.length<1||r.readings.length>8||
         !Array.from(r.readings).every(n=>whole(n)&&n<=100))throw Error('Unavailable');
      gpu.replaceChildren(text('Measured '+new Date(r.measuredAt).toLocaleTimeString()+' on this device. Individual supported AMDGPU readings; not all GPUs or continuous telemetry.',true),
        ...r.readings.map((n,i)=>text('Supported GPU reading '+(i+1)+': '+n+'% busy')));
    }catch{if(gpuCurrent()&&ticket===gpuGeneration)gpu.replaceChildren(text('AMDGPU utilization unavailable. No reading was inferred.',true));}
    finally{if(ticket===gpuGeneration)gpuRead.disabled=false;}
  },false,paused||!gpuSupported);
  register(()=>{gpuGeneration++;gpu.replaceChildren();gpuRead.disabled=true;});
  out.append(box(node('h3','Local AMDGPU utilization'),
    text('Linux-only driver-reported busy percentages from supported visible devices. No identities, GPU inventory, aggregate across devices, temperature, capacity or control actions.',true),row(gpuRead),gpu));
  const vram=node('div',null,{'aria-live':'polite'});
  let vramGeneration=0;
  const vramCurrent=()=>vram.isConnected&&(typeof isCurrent!=='function'||isCurrent());
  vram.append(text(!gpuSupported?'AMDGPU VRAM unavailable on this platform.':paused?'Dispatch stopped. VRAM sampling is paused.':'Not measured. Choose Measure for one local AMDGPU VRAM snapshot.',true));
  const vramRead=button('Measure AMDGPU VRAM',async()=>{
    if(!gpuSupported||paused||vramRead.disabled||!vramCurrent())return;
    const ticket=++vramGeneration;
    vramRead.disabled=true;vram.replaceChildren(text('Reading local AMDGPU VRAM once…'));
    try{
      const r=await call('serverRoomVram');
      if(!vramCurrent()||ticket!==vramGeneration)return;
      if(!r||Object.keys(r).length!==3||r.status!=='measured'||typeof r.measuredAt!=='string'||
         new Date(r.measuredAt).toISOString()!==r.measuredAt||!Array.isArray(r.readings)||r.readings.length<1||r.readings.length>8)
        throw Error('Unavailable');
      const lines=Array.from(r.readings,(reading,index)=>{
        if(!reading||Object.keys(reading).length!==2||!Object.hasOwn(reading,'totalBytes')||!Object.hasOwn(reading,'usedBytes'))throw Error('Unavailable');
        const total=count(reading.totalBytes),used=count(reading.usedBytes);
        if(total===0n||used>total)throw Error('Unavailable');
        return text('Supported VRAM reading '+(index+1)+': '+bytes(used)+' used of '+bytes(total));
      });
      vram.replaceChildren(text('Measured '+new Date(r.measuredAt).toLocaleTimeString()+' on this device. Separate driver counter reads; not continuous telemetry.',true),...lines);
    }catch{if(vramCurrent()&&ticket===vramGeneration)vram.replaceChildren(text('AMDGPU VRAM unavailable. No reading was inferred.',true));}
    finally{if(ticket===vramGeneration)vramRead.disabled=false;}
  },false,paused||!gpuSupported);
  register(()=>{vramGeneration++;vram.replaceChildren();vramRead.disabled=true;});
  out.append(box(node('h3','Local AMDGPU VRAM'),
    text('Linux-only driver-reported total and used VRAM. Supported visible devices only; not a hardware inventory, simultaneous sample or control action.'),
    row(vramRead),vram));
  const network=node('div',null,{'aria-live':'polite'});
  const networkSupported=s.platform==='linux';
  let networkGeneration=0;
  const networkCurrent=()=>network.isConnected&&(typeof isCurrent!=='function'||isCurrent());
  network.append(text(!networkSupported?'Local network counters unavailable on this platform.':paused?'Dispatch stopped. Network sampling is paused.':'Not measured. Choose Measure for one local network-counter snapshot.',true));
  const networkRead=button('Measure local network counters',async()=>{
    if(!networkSupported||paused||networkRead.disabled||!networkCurrent())return;
    const ticket=++networkGeneration;
    networkRead.disabled=true;network.replaceChildren(text('Reading local network counters once…'));
    try{
      const r=await call('serverRoomNetwork');
      if(!networkCurrent()||ticket!==networkGeneration)return;
      if(!r||Object.keys(r).length!==4||r.status!=='measured'||typeof r.measuredAt!=='string'||
         new Date(r.measuredAt).toISOString()!==r.measuredAt||!Object.hasOwn(r,'receivedBytes')||!Object.hasOwn(r,'transmittedBytes'))throw Error('Unavailable');
      // Aggregate of up to 128 u64 counters: preserve exact decimal
      // bytes even when the sum exceeds one interface's range.
      const aggregate=value=>{
        if(typeof value!=='string'||!/^(?:0|[1-9][0-9]{0,21})(?![\s\S])/.test(value))throw Error('Unavailable');
        const n=BigInt(value);if(n>maxBytes*128n)throw Error('Unavailable');return n;
      };
      const received=aggregate(r.receivedBytes),transmitted=aggregate(r.transmittedBytes);
      network.replaceChildren(text('Received: '+bytes(received)),text('Transmitted: '+bytes(transmitted)),
        text('Measured '+new Date(r.measuredAt).toLocaleTimeString()+' on this device. Cumulative counters, not a rate.',true));
    }catch{if(networkCurrent()&&ticket===networkGeneration)network.replaceChildren(text('Local network counters unavailable. No reading was inferred.',true));}
    finally{if(ticket===networkGeneration)networkRead.disabled=false;}
  },false,paused||!networkSupported);
  register(()=>{networkGeneration++;network.replaceChildren();networkRead.disabled=true;});
  out.append(box(node('h3','Local network counters'),
    text('Linux-only sum of visible network-namespace interface counters, including loopback and virtual links. Traffic may be counted more than once; counters can reset. Not Internet-only, per-app usage, network discovery or speed.',true),
    row(networkRead),network));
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
  if(typeof allocationCall==='function')out.append(databaseAllocationPanel({node,button,row,text,box,worldId,allocationCurrent,allocationCall,registerCleanup:register}));
  const list=node('ul');
  const processes=Array.isArray(v?.app?.processes)&&v.app.processes.length<=10000?v.app.processes:null;
  let sum=processes===null?null:0;
  if(processes) for(const p of processes){
    list.append(node('li',(name(p?.type)??'?')+' · '+(valid(p?.cpu)&&p.cpu<=1000000?p.cpu+'% CPU':'CPU unavailable')+' · '+(whole(p?.memoryMB)?p.memoryMB+' MB':'Working set unavailable')));
    if(sum===null||!whole(p?.memoryMB)||sum>Number.MAX_SAFE_INTEGER-p.memoryMB)sum=null;
    else sum+=p.memoryMB;
  }
  const total=sum!==null&&whole(v?.app?.memoryMB)&&v.app.memoryMB===sum?sum:null;
  out.append(box(node('h3','This app'),text((processes===null?'Process count unavailable':processes.length+' processes')+' · '+(total===null?'Total working set unavailable':total+' MB working set')),list));
  const h=v?.harness;
  out.append(box(node('h3','AI agents'),h?text(h.tasks+' tasks recorded · '+h.tokensIn+' tokens in · '+h.tokensOut+' tokens out'+
    (h.estimated?' (some estimated: a provider did not report usage)':'')+' · '+h.modelSeconds+' s waiting on models'):text('No agent data yet.')));
  // All optional native reviews must be revoked on the same panel detach.
  out.append(dockerInventoryPanel({call,node,button,row,text,box,registerCleanup:register,isCurrent,platform:s.platform,paused,say}),
    resourceMcpPanel({call,node,button,row,text,registerCleanup:register,isCurrent,paused}),
    homeAssistantPanel({call,node,button,row,text,registerCleanup:register,isCurrent,paused}),
    ollamaVersionPanel({call,node,button,row,text,registerCleanup:register,isCurrent,paused}),
    lmStudioInventoryPanel({call,node,button,row,text,registerCleanup:register,isCurrent,paused}));
  registerCleanup?.(()=>{for(const fn of cleanup)try{fn();}catch{/* The other native review still needs cancellation. */}});
  return out;
}
