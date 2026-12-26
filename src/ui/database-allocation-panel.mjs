const FORMAT='liminal-agent-db-allocation/1',MAX_PAGES=4294967294;
const exact=(v,keys)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v))&&Reflect.ownKeys(v).length===keys.length&&keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return d?.enumerable&&Object.hasOwn(d,'value');});
function valid(v,worldId){
 try{
  if(!exact(v,['format','worldId','measuredAt','pageSize','pageCount','freePages','logicalBytes','reusableBytes'])||v.format!==FORMAT||v.worldId!==worldId||
    typeof v.measuredAt!=='string'||new Date(v.measuredAt).toISOString()!==v.measuredAt||Date.parse(v.measuredAt)<0||
    !Number.isSafeInteger(v.pageSize)||v.pageSize<512||v.pageSize>65536||(v.pageSize&(v.pageSize-1))!==0||
    !Number.isSafeInteger(v.pageCount)||v.pageCount<1||v.pageCount>MAX_PAGES||
    !Number.isSafeInteger(v.freePages)||v.freePages<0||v.freePages>=v.pageCount)return false;
  return v.logicalBytes===(BigInt(v.pageSize)*BigInt(v.pageCount)).toString()&&v.reusableBytes===(BigInt(v.pageSize)*BigInt(v.freePages)).toString();
 }catch{return false;}
}
const bytes=n=>{const b=BigInt(n),unit=1048576n,tenths=b*10n/unit;return tenths/10n+'.'+tenths%10n+' MiB ('+b.toLocaleString()+' bytes)';};
export function databaseAllocationPanel({node,button,row,text,box,worldId,allocationCurrent=()=>false,allocationCall,registerCleanup}){
 const section=node('section',null,{'aria-label':'Agent database allocation'}),result=node('div',null,{role:'status','aria-live':'polite'});
 let turn=0,busy=false;
 const active=()=>{if(!section.isConnected||!allocationCurrent())return false;for(let el=section;el;el=el.parentElement)if(el.inert||el.hasAttribute('inert'))return false;return true;};
 const read=button('Measure agent database allocation',async()=>{
  if(!active()||busy||!section.contains(read))return;
  const n=++turn;busy=true;read.disabled=true;result.replaceChildren(text('Reading local SQLite page counters…',true));
  const owns=()=>active()&&n===turn&&section.contains(read)&&section.contains(result);
  try{
   const v=await allocationCall();if(!owns())return;
   if(!valid(v,worldId))throw Error();
   const report=node('section',null,{'aria-label':'Measured logical database allocation'});
   report.append(text('Measured '+new Date(v.measuredAt).toLocaleTimeString()+' on this device.'),
    text('Logical main-database allocation: '+bytes(v.logicalBytes)),
    text('Reusable SQLite pages: '+v.freePages.toLocaleString()+' ('+bytes(v.reusableBytes)+')'),
    text(v.pageCount.toLocaleString()+' logical pages · '+v.pageSize.toLocaleString()+' bytes per page.'),
    text('Reusable pages are internal to this database, not guaranteed reclaimable filesystem bytes. Storage health and physical disk usage are not measured.',true));
   result.replaceChildren(report);
  }catch{if(owns())result.replaceChildren(text('Agent database allocation unavailable. No reading was inferred.',true));}
  finally{if(n===turn){busy=false;read.disabled=false;if(!active()&&section.isConnected)result.replaceChildren(text('Selection changed. Read again when the desk is available.',true));}}
 });
 registerCleanup?.(()=>{turn++;busy=false;result.replaceChildren();read.disabled=true;});
 section.append(box(node('h3','Agent database allocation'),text('Logical SQLite main-database page count and reusable freelist pages, not physical disk usage, WAL or journal size, fragmentation, profile size or drive health. Nothing is written or repaired.',true),row(read),result));
 result.append(text('Not measured. Choose Measure for one read of the current already-open agent database.',true));
 return section;
}
