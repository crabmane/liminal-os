import {reconcileAppearance} from '../core/appearance-reconcile.mjs';
const uuid=v=>typeof v==='string'&&v.length===36&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v);
const normalizeText=v=>v.replace(/\r\n/g,'\n').trim();
export function validAppearanceReconcileApplied(view,plan,districts,presets){
 try{
  const x=JSON.stringify({schema:1,aesthetic:view.prefs.aesthetic,districtAesthetics:Object.fromEntries(districts.filter(k=>Object.hasOwn(view.prefs.districtAesthetics,k)).map(k=>[k,view.prefs.districtAesthetics[k]]))},null,2);
  return view.appearance===plan.merged&&x===plan.merged&&reconcileAppearance(x,x,x,districts,presets).merged===x;
 }catch{return false;}
}
export function appearanceReconcilePanel({node,button,row,text,call,current,getView,epoch,apply,districts,presets}){
 const section=node('fieldset',null,{'aria-label':'Appearance reconciliation'});
 const base=node('textarea',null,{id:'appearance-reconcile-base','aria-label':'Common appearance baseline',rows:4,maxlength:4096});
 const incoming=node('textarea',null,{id:'appearance-reconcile-incoming','aria-label':'Other device appearance',rows:4,maxlength:4096});
 const status=node('p','No reconciliation reviewed.',{role:'status','aria-live':'polite'}),report=node('div');
 let reviewed=null,generation=0,busy=false,applying=false,closed=false;
 const active=(el=section)=>{if(closed||!section.isConnected||!el.isConnected||!section.contains(el)||!current())return false;for(let p=el;p;p=p.parentElement)if(p.inert||p.hasAttribute('inert'))return false;return true;};
 const cancel=t=>{if(uuid(t)){try{void Promise.resolve(call('displayAppearanceReconcileCancel',t)).catch(()=>{});}catch{}}};
 function sync(){preview.disabled=closed||busy||applying||getView().confirmed!==true;confirm.disabled=preview.disabled||!reviewed||reviewed.sequence!==epoch();clear.disabled=closed||applying;}
 function invalidate(message='No reconciliation reviewed.',erase=false,close=false){
  generation++;busy=false;closed=closed||close;if(reviewed)cancel(reviewed.plan.ticket);reviewed=null;report.replaceChildren();
  if(erase){base.value='';incoming.value='';}
  status.textContent=message;sync();
 }
 const preview=button('Preview appearance reconciliation',async()=>{
  if(!active(preview)||busy||applying||getView().confirmed!==true)return;
  invalidate();const turn=generation,sequence=epoch(),before=base.value,other=incoming.value,local=getView().appearance;
  busy=true;sync();status.textContent='Reviewing saved appearance…';
  let response;const owns=()=>active(preview)&&turn===generation&&sequence===epoch()&&base.value===before&&incoming.value===other&&getView().appearance===local;
  try{
   if(before.length>4096||other.length>4096)throw Error();
   const expected=reconcileAppearance(normalizeText(before),local,normalizeText(other),districts,presets);
   response=await call('displayAppearanceReconcilePreview',{base:before,incoming:other});
   if(!owns()){cancel(response?.ticket);return;}
   const {ticket,...plan}=response;
   const hasChange=expected.merged!==null&&expected.merged!==local;
   if(JSON.stringify(plan)!==JSON.stringify(expected)||(hasChange?!uuid(ticket):ticket!==null)){cancel(ticket);throw Error();}
   const value=v=>v===null?'Inherit':v;
   const list=node('ul');for(const r of expected.rows)list.append(node('li',r.field+': base '+value(r.base)+' · local '+value(r.local)+' · incoming '+value(r.incoming)+' · '+(r.conflict?'Conflict (no merge)': 'merged '+value(r.merged))));
   report.replaceChildren(list);
   if(expected.merged===null)status.textContent='Conflict. Nothing merged or saved. Resolve the differing choices on the devices and export again.';
   else if(!hasChange)status.textContent='Already reconciled with this incoming export. Nothing saved.';
   else{reviewed={plan:response,sequence,before,other};status.textContent='Review only. Confirm only if these are the choices you want on this device.';}
  }catch{if(owns())status.textContent='Appearance reconciliation unavailable or invalid. Preview exact saved exports again.';}
  finally{if(turn===generation&&active()){busy=false;sync();}}
 });
 const confirm=button('Apply reviewed appearance reconciliation',async()=>{
  if(!active(confirm)||busy||applying||!reviewed||getView().confirmed!==true)return;
  const {plan,sequence,before,other}=reviewed;
  if(sequence!==epoch()||base.value!==before||incoming.value!==other||getView().appearance!==plan.local){invalidate('Selection changed. Preview again.');return;}
  reviewed=null;const turn=++generation;applying=true;sync();report.replaceChildren();status.textContent='Applying exact reviewed appearance…';
  try{
   const ok=await apply(plan);
   if(active()&&turn===generation)status.textContent=ok?'Appearance reconciliation saved on this device. Export the resulting appearance to reconcile your other profile.':'Apply not confirmed. Reopen and check saved choices.';
  }catch{if(active()&&turn===generation)status.textContent='Apply not confirmed. Reopen and check saved choices.';}
  finally{cancel(plan.ticket);applying=false;if(active())sync();}
 });
 const clear=button('Clear appearance reconciliation',()=>{if(active(clear))invalidate('Selection cleared.',true);});
 for(const field of [base,incoming])field.addEventListener('input',()=>{if(active(field))invalidate('Text changed. Preview again.');});
 section.addEventListener('liminal-appearance-reconcile-clear',()=>invalidate('Selection cleared. Preview again.',true));
 section.addEventListener('liminal-appearance-reconcile-close',()=>invalidate('Selection closed.',true,true));
 section.append(node('legend','Manual appearance reconciliation'),text('Keep one common exported appearance baseline before editing either profile. Paste that baseline and the other profile’s current export. Reconcile only the built-in palettes; no automatic device connection, transfer, or other preference change. The common baseline is supplied by you, not independently authenticated.',true),
  node('label','Common baseline export',{for:base.id}),base,node('label','Other profile export',{for:incoming.id}),incoming,row(preview,confirm,clear),status,report);
 sync();
 return {section,invalidate,syncFromSaved:()=>{if(!applying)invalidate('Saved choices refreshed. Preview again.');}};
}
