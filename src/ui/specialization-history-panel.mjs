// Descriptive, presently saved class history; not a capability or permission.
const FORMAT='liminal-specialization-history/1',LIMIT=32;
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const id=v=>typeof v==='string'&&v.length===36&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v);
const count=v=>Number.isSafeInteger(v)&&v>=0;
export const RESET='liminal-specialization-history-reset',STALE='liminal-specialization-history-stale';
export function validSpecializationHistory(v,worldId,saved,employmentVersion,classes){
 if(!exact(v,['format','worldId','agentId','revision','employmentVersion','classId','windowLimited','status','reason','records'])||v.format!==FORMAT||v.worldId!==worldId||v.agentId!==saved.agentId||!id(v.agentId)||
  v.revision!==saved.revision||!(v.revision===null||id(v.revision))||v.employmentVersion!==employmentVersion||!count(v.employmentVersion)||v.classId!==saved.classId||!(v.classId===null||classes.has(v.classId))||v.classId!==null&&v.revision===null||typeof v.windowLimited!=='boolean')return false;
 if(v.status==='unavailable')return v.reason==='record-limit'&&v.records===null;
 if(v.status!=='recorded'||v.reason!==null||!Array.isArray(v.records)||v.records.length>LIMIT||Object.keys(v.records).length!==v.records.length||v.records.length&&v.revision===null)return false;
 const validClass=c=>c===null||classes.has(c);let last=null;
 for(let i=0;i<v.records.length;i++){
  const e=v.records[i];if(!Object.hasOwn(v.records,i)||!exact(e,['eventId','at','previousId','classId'])||!count(e.eventId)||e.eventId<1||!count(e.at)||e.at>8640000000000000||
    !validClass(e.previousId)||!validClass(e.classId)||e.previousId===e.classId||last&&(last.eventId>=e.eventId||last.classId!==e.previousId))return false;last=e;
 }
 return !last||last.classId===v.classId;
}
export function specializationHistoryPanel({node,row,text,button,worldId,classHistoryBindingCurrent=()=>false,classHistoryCurrent=()=>false,classHistoryCall},a,saved,registry,selectedSaved){
 const section=node('section',null,{'aria-label':'Saved specialization history','data-specialization-agent':a.id}),out=node('div',null,{role:'status','aria-live':'polite'});
 const classes=new Map(registry.catalog.map(c=>[c.id,c.name])),label=id=>id===null?'No class selected':classes.get(id);
 const scope=Object.freeze({agentId:a.id,revision:saved.revision,employmentVersion:a.employmentVersion});let turn=0,busy=false,obsolete=false;
 const active=()=>section.isConnected&&classHistoryCurrent();
 const ready=()=>active()&&!obsolete&&selectedSaved();
 function sync(){load.disabled=busy||obsolete||!selectedSaved()||!classHistoryBindingCurrent();}
 function reset(stale=false){turn++;busy=false;obsolete=obsolete||stale;out.replaceChildren(text(obsolete?'Saved employee or class changed. Reopen HR before reading history.':'No history loaded. Review the currently saved class only.',true));sync();}
 const load=button('Review specialization history',async()=>{
  if(!ready()||busy||!section.contains(load))return;const n=++turn;busy=true;sync();out.replaceChildren(text('Reading retained class changes…',true));
  const owns=()=>ready()&&n===turn&&section.contains(load);
  try{
   const v=await classHistoryCall(scope);if(!owns())return;
   if(!validSpecializationHistory(v,worldId,saved,a.employmentVersion,classes))throw Error();
   const bits=[node('h4','Saved specialization · '+label(v.classId))];
   if(v.status==='unavailable')bits.push(text('Retained class changes exceed the reviewed limit. No partial history shown.',true));
   else{
    if(!v.records.length)bits.push(text('No retained class change in the reviewed event window. This does not mean no earlier assignment existed.',true));
    for(const e of v.records)bits.push(text('Recorded event #'+e.eventId+' · '+new Date(e.at).toISOString()+' · '+label(e.previousId)+' → '+label(e.classId)));
   }
   if(v.windowLimited)bits.push(text('Review covers only the latest 10,000 event IDs; earlier events were not examined.',true));
   bits.push(text('Retained selection records in event order, not a signed or complete history. Timestamps are recorded UTC values. The class label does not certify skills, imply actual work, alter employment or grant permissions.',true));out.replaceChildren(...bits);
  }catch{if(owns())out.replaceChildren(text('Specialization history unavailable or changed. Reopen HR.',true));}
  finally{if(n===turn&&active()){busy=false;sync();}}
 });
 load.setAttribute('aria-label','Review specialization history for '+a.name);
 section.addEventListener(RESET,()=>reset());section.addEventListener(STALE,()=>reset(true));
 section.append(node('strong','AI University · retained specialization'),text('Read only the selected employee’s existing saved class changes, not a skill assessment or authorization.',true),row(load),out);reset();return {section,reset};
}
