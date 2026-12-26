// Fixed provider-class planning snapshot, not worker discovery/dispatch.
const FORMAT='liminal-worker-capacity/1', MAX_WORKERS=32, MAX_SLOTS=128, MAX_TIME=8640000000000000;
const FILTERS=Object.freeze({ollama:'Ollama (exact model not checked)','claude-code':'Claude Code (worker sign-in)','scripted':'Scripted demo (not AI)'});
const NAMES=['active','advertised','withoutModel','notConnected','uncertain','fresh','withFreeSlots','slots','reserved','free'];
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const count=(n,limit)=>Number.isSafeInteger(n)&&n>=0&&n<=limit;
function valid(r,world,filter){
  return exact(r,['format','worldId','filter','status','takenAt','linkOpen',...NAMES])&&r.format===FORMAT&&r.worldId===world&&r.filter===filter&&
    r.status==='recorded'&&count(r.takenAt,MAX_TIME)&&typeof r.linkOpen==='boolean'&&
    NAMES.every(k=>count(r[k],['slots','reserved','free'].includes(k)?MAX_SLOTS:MAX_WORKERS))&&
    r.advertised<=r.active&&(filter==='ollama'||r.withoutModel===0)&&r.advertised===r.withoutModel+r.notConnected+r.uncertain+r.fresh&&
    (r.linkOpen||r.fresh===0)&&r.withFreeSlots<=r.fresh&&r.slots>=r.fresh&&r.slots<=4*r.fresh&&r.reserved<=r.slots&&
    r.reserved>=r.fresh-r.withFreeSlots&&r.free===r.slots-r.reserved&&r.free>=r.withFreeSlots&&r.free<=4*r.withFreeSlots;
}
export function workerCapacityPanel({call,isCurrent,worldId,open,node,button,row,text,box,paused}){
  const out=node('section',null,{'aria-label':'Worker capacity preview'});
  const status=node('p','Not read yet.',{role:'status','aria-live':'polite'}),result=node('div');
  const select=node('select',null,{'aria-label':'Worker provider class'});
  for(const [value,label] of Object.entries(FILTERS))select.append(node('option',label,{value,selected:value==='ollama'}));
  let filter='ollama',generation=0,busy=false;
  const current=()=>out.isConnected&&isCurrent();
  const read=button('Read registered worker capacity',async()=>{
    if(busy||!current())return;
    const chosen=filter,token=++generation,now=()=>current()&&token===generation&&chosen===filter;
    busy=true;read.setAttribute('aria-disabled','true');result.replaceChildren();status.textContent='Reading existing local worker records…';
    try{
      const r=await call('harnessWorkerCapacity',worldId,chosen);if(!now())return;
      if(exact(r,['format','worldId','filter','status','reason'])&&r.format===FORMAT&&r.worldId===worldId&&r.filter===chosen&&r.status==='unavailable'&&['not-open','record-limit','invalid-metadata'].includes(r.reason)){
        status.textContent=r.reason==='not-open'?'No open Harness in this world. This preview did not start a runtime.':
          r.reason==='record-limit'?'Unavailable: active registration limit exceeded. No truncated count is shown.':'Unavailable: stored worker metadata or local clock is invalid.';
        return;
      }
      if(!valid(r,worldId,chosen))throw Error();
      status.textContent='Local snapshot read '+new Date(r.takenAt).toISOString()+'. Read again for current records.';
      result.append(box(node('h3',FILTERS[chosen]),text(r.active+' active registrations · '+r.advertised+' advertise this class'),
        text(r.fresh+' matching fresh live links · '+r.withFreeSlots+' with unreserved slots · '+r.notConnected+' matching not connected · '+r.uncertain+' matching uncertain'),
        ...(chosen==='ollama'?[text(r.withoutModel+' advertise Ollama without a saved model list; excluded. Exact model compatibility is not checked.')]:[]),
        text(r.linkOpen?'Existing listener reports open.':'Existing listener does not report open.')));
      result.append(box(node('h3','Observed worker slots'),
        r.fresh?text(r.free+' unreserved of '+r.slots+' configured slots · '+r.reserved+' reserved in this observed pool.'):text('No verified fresh matching capacity was observed.'),
        text(paused?'Dispatch is stopped. This view cannot resume it.':!r.fresh?'Review the registered workers before considering a worker-backed task.':
          r.free===0?'All observed slots are reserved. Consider waiting or reviewing another configured provider.':
          'Some observed slots are unreserved. Check exact provider/model, permissions and budget separately before deciding where to run work.',true)));
    }catch{if(now())status.textContent='Worker capacity could not be read. No current capacity is available.';}
    finally{busy=false;read.removeAttribute('aria-disabled');}
  });
  select.addEventListener('change',()=>{
    if(!current()||!Object.hasOwn(FILTERS,select.value))return;
    filter=select.value;generation++;result.replaceChildren();status.textContent='Provider class changed. Read again to review it.';
  });
  out.append(text('Inspect recorded enrollment capabilities and fresh links already known by the current local Harness. Slots are configured worker concurrency minus locally recorded reservations, not processor/GPU availability or a promise an inference will run. No device search, link opening, worker contact, credential lookup, model call or allocation happens here.',true),
    row(select,read),row(button('Open Relay Tower separately',()=>{if(current())open('relay');})),status,result);
  return out;
}
