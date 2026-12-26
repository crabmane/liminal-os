// Shared pure local civil-day and interval calculation used by native storage
// projection and renderer validation. No timer, calendar mutation or scheduling.
export const FORMAT='liminal-daily-agenda/1',MINUTE=60000,MAX=100;
export const id=v=>typeof v==='string'&&v.length===36&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v);
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const pad=n=>String(n).padStart(2,'0');
export const civilDate=ms=>{const d=new Date(ms);return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;};
const fail=()=>Error('Choose a valid local calendar day (2000–2100).');
const time=v=>Number.isSafeInteger(v)&&v%MINUTE===0&&v>=Date.UTC(2000,0,1)&&v<Date.UTC(2101,0,1);
export const titleValid=v=>typeof v==='string'&&v.length>=1&&v.length<=120&&v===v.trim()&&!/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\uFFFD]/u.test(v);
export function dayWindow(day){
 if(typeof day!=='string'||day.length!==10||!/^\d{4}-\d{2}-\d{2}$/.test(day))throw fail();
 const [y,m,d]=day.split('-').map(Number),utc=new Date(Date.UTC(y,m-1,d));
 if(y<2000||y>2100||utc.getUTCFullYear()!==y||utc.getUTCMonth()!==m-1||utc.getUTCDate()!==d)throw fail();
 const zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
 // Use the actual system time zone, never an arbitrary renderer zone.
 if(typeof zone!=='string'||zone.length<1||zone.length>96||!(/^[A-Za-z][A-Za-z0-9_+/-]*$/.test(zone)))throw fail();
 try{new Intl.DateTimeFormat('en',{timeZone:zone});}catch{throw fail();}
 // A compatible Date(y,m,d,0) can land *after* the first existing
 // clock minute if a skipped interval started the previous night. Search the
 // actual instant timeline at the calendar's one-minute precision instead.
 // The fixed 76-hour window covers UTC offsets within +/-26h; fail closed on
 // a skipped civil date, minute-offset incompatibility, a discontinuous
 // repeated date, or a window reaching either outer search boundary.
 const lo=+utc-26*60*MINUTE,hi=+utc+50*60*MINUTE;
 let start=null,end=null,finished=false;
 for(let at=lo;at<hi;at+=MINUTE){
  const local=new Date(at),match=local.getFullYear()===y&&local.getMonth()===m-1&&local.getDate()===d;
  if(match){if(finished||local.getSeconds()!==0||at===lo)throw fail();if(start===null)start=at;end=at+MINUTE;}
  else if(start!==null)finished=true;
 }
 if(start===null||end===null||end>=hi||end<=start||end-start>48*60*MINUTE)throw fail();
 return {day,zone,start,end};
}
const order=(a,b)=>a.start-b.start||(a.id<b.id?-1:a.id>b.id?1:0);
export function appointmentProjection(e,w){
 if(!id(e.id)||!titleValid(e.title)||!time(e.start)||!time(e.end)||e.end<=e.start)throw Error('Saved appointment is invalid for daily planning.');
 if(e.start>=w.end||e.end<=w.start)return null;
 return {id:e.id,title:e.title,start:e.start,end:e.end,clippedStart:Math.max(e.start,w.start),clippedEnd:Math.min(e.end,w.end),employeeLinked:e.employeeId!=null};
}
export const sortedAppointments=entries=>[...entries].sort(order);
export function coverage(entries,w){
 const changes=new Map([[w.start,0],[w.end,0]]);
 for(const {clippedStart:s,clippedEnd:e} of entries){changes.set(s,(changes.get(s)??0)+1);changes.set(e,(changes.get(e)??0)-1);}
 let prior=w.start,level=0,scheduled=0,overlap=0;const unbooked=[];
 for(const [at,delta] of [...changes].sort((a,b)=>a[0]-b[0])){
  if(at<prior||at>w.end||level<0)throw Error('Daily agenda interval invalid.');
  if(at>prior){const minutes=(at-prior)/MINUTE;if(level===0){const prev=unbooked.at(-1);if(prev?.end===prior)prev.end=at;else unbooked.push({start:prior,end:at});}else{scheduled+=minutes;if(level>1)overlap+=minutes;}}
  level+=delta;prior=at;
 }
 if(level!==0||prior!==w.end)throw Error('Daily agenda interval invalid.');
 return {scheduledMinutes:scheduled,overlapMinutes:overlap,unbooked};
}
export function validAgenda(v,worldId,day){
 try{
  if(!exact(v,['worldId','format','window','revision','appointments','scheduledMinutes','overlapMinutes','unbooked'])||v.worldId!==worldId||v.format!==FORMAT||!(v.revision===null||id(v.revision)))return false;
  const w=dayWindow(day),a=v.appointments;
  if(!exact(v.window,['day','zone','start','end'])||!Object.keys(w).every(k=>v.window[k]===w[k])||!Array.isArray(a)||a.length>MAX||Object.keys(a).length!==a.length||v.revision===null&&a.length)return false;
  // Reject sparse arrays; renderer accepts only the explicit data projection.
  const seen=new Set();for(let i=0;i<a.length;i++){
   const e=a[i];if(!Object.hasOwn(a,i)||!exact(e,['id','title','start','end','clippedStart','clippedEnd','employeeLinked'])||typeof e.employeeLinked!=='boolean'||seen.has(e.id))return false;
   const p=appointmentProjection({...e,employeeId:e.employeeLinked?'linked':null},w);
   if(!p||!Object.keys(p).every(k=>p[k]===e[k])||i&&order(a[i-1],e)>0)return false;seen.add(e.id);
  }
  const c=coverage(a,w);
  if(v.scheduledMinutes!==c.scheduledMinutes||v.overlapMinutes!==c.overlapMinutes||!Array.isArray(v.unbooked)||v.unbooked.length!==c.unbooked.length||Object.keys(v.unbooked).length!==v.unbooked.length)return false;
  for(let i=0;i<v.unbooked.length;i++){const g=v.unbooked[i];if(!Object.hasOwn(v.unbooked,i)||!exact(g,['start','end'])||g.start!==c.unbooked[i].start||g.end!==c.unbooked[i].end)return false;}
  return true;
 }catch{return false;}
}
