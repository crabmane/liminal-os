// App presentation presets only, no operating-system or hardware power changes.
const FORMAT='liminal-low-power-presentation/1',FIELDS=['motion','effects','idleMinutes'];
const CHOICES={motion:['system','reduce','full'],effects:['full','balanced','low'],idleMinutes:[0,1,3,5,10,15,30]};
const PRESET={motion:'reduce',effects:'low',idleMinutes:0};
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const uuid=v=>typeof v==='string'&&v.length===36&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v);
const validTuple=v=>exact(v,FIELDS)&&FIELDS.every(k=>CHOICES[k].includes(v[k]));
const tuple=p=>Object.fromEntries(FIELDS.map(k=>[k,p?.[k]]));
const same=(a,b)=>validTuple(a)&&validTuple(b)&&FIELDS.every(k=>a[k]===b[k]);
function snapshot(v){if(v===null||v===undefined)return null;if(!exact(v,['version','previous'])||v.version!==1||!validTuple(v.previous))return 'unavailable';return v.previous;}
export function validPowerProfilePlan(v,op,prefs){
 const saved=snapshot(prefs?.powerProfile),current=tuple(prefs);
 return exact(v,['format','op','ticket','current','previous','target'])&&v.format===FORMAT&&v.op===op&&uuid(v.ticket)&&same(v.current,current)&&
   (op==='apply'?saved===null&&same(v.previous,current)&&same(v.target,PRESET):['restore','keep'].includes(op)&&saved!==null&&saved!=='unavailable'&&same(v.previous,saved)&&same(v.target,op==='restore'?saved:current));
}
export function validPowerProfileApplied(view,plan){
 const saved=snapshot(view?.prefs?.powerProfile);return same(tuple(view?.prefs),plan.target)&&
   (plan.op==='apply'?saved!==null&&saved!=='unavailable'&&same(saved,plan.previous):saved===null);
}
const describe=v=>'Motion: '+v.motion+' · Effects: '+v.effects+' · Automatic idle: '+(v.idleMinutes===0?'off':v.idleMinutes+' min');
export function powerProfilePanel({node,row,text,button,call,current,getView,epoch,apply}){
 const section=node('fieldset',null,{'aria-label':'Low-power presentation profile','data-setting':'power-profile'}),summary=node('p'),status=node('p','No display change reviewed.',{role:'status','aria-live':'polite'}),report=node('div');
 let reviewed=null,generation=0,busy=false,applying=false,closed=false;
 const active=()=>section.isConnected&&!closed&&current();
 const cancel=ticket=>{if(uuid(ticket)){try{void Promise.resolve(call('displayPowerProfileCancel',ticket)).catch(()=>{});}catch{}}};
 function sync(){
  const v=getView(),saved=snapshot(v?.prefs?.powerProfile),confirmed=v?.confirmed===true&&validTuple(tuple(v?.prefs));
  const disabled=closed||busy||applying||!confirmed||saved==='unavailable';
  start.disabled=disabled||saved!==null;restore.disabled=disabled||saved===null;keep.disabled=disabled||saved===null;
  confirm.disabled=closed||busy||applying||!confirmed||!reviewed||reviewed.epoch!==epoch();
  clear.disabled=closed||applying||!reviewed&&!busy;
  summary.textContent=!confirmed?'Saved settings could not be confirmed. Reopen Comfort and display.':saved==='unavailable'?'Saved restoration metadata is invalid. No original choices can safely be restored.':saved===null?'No original presentation tuple is stored.':
    (same(tuple(v.prefs),PRESET)?'Low-power presentation values are selected. ':'Current presentation values were edited; the original tuple remains saved. ')+'Original: '+describe(saved)+'.';
 }
 function invalidate(message='No display change reviewed.',close=false){
  generation++;busy=false;closed=closed||close;if(reviewed)cancel(reviewed.plan.ticket);reviewed=null;report.replaceChildren();status.textContent=message;sync();
 }
 async function review(op){
  if(!active()||busy||applying||getView()?.confirmed!==true)return;
  invalidate();const turn=generation,sequence=epoch();busy=true;sync();status.textContent='Reviewing the saved presentation choices…';
  let v;const owns=()=>active()&&generation===turn&&epoch()===sequence;
  try{
   v=await call('displayPowerProfilePreview',op);
   if(!owns()){cancel(v?.ticket);return;}
   if(!validPowerProfilePlan(v,op,getView().prefs)){cancel(v?.ticket);throw Error();}
   reviewed={plan:v,epoch:sequence};
   report.replaceChildren(text('Current: '+describe(v.current)+'.'),text('After confirmation: '+describe(v.target)+'.'),
    text(op==='apply'?'Store this original tuple: '+describe(v.previous)+'.':op==='restore'?'Restore only the previous tuple, then remove its snapshot.':'Keep the current tuple and discard the saved restoration snapshot. No other preference changes.',true));
   status.textContent='Review only. No display preferences changed.';
  }catch{if(owns())status.textContent='Presentation review unavailable or changed. Reopen Comfort and display.';}
  finally{if(generation===turn&&active()){busy=false;sync();}}
 }
 async function confirmReview(){
  if(!active()||busy||applying||!reviewed||reviewed.epoch!==epoch()||getView()?.confirmed!==true)return;
  const {plan}=reviewed;reviewed=null;const turn=++generation;applying=true;sync();report.replaceChildren();status.textContent='Applying the exact reviewed display change…';
  try{
   const ok=await apply(plan);
   if(active()&&turn===generation)status.textContent=ok?'Reviewed presentation change saved.':'Change could not be confirmed. Review saved choices again.';
  }catch{if(active()&&turn===generation)status.textContent='Change could not be confirmed. Review saved choices again.';}
  finally{cancel(plan.ticket);applying=false;if(active())sync();}
 }
 const start=button('Preview low-power profile',()=>void review('apply')),restore=button('Preview original presentation restore',()=>void review('restore')),
   keep=button('Preview keep current presentation',()=>void review('keep')),confirm=button('Confirm reviewed presentation change',()=>void confirmReview()),clear=button('Cancel presentation review',()=>{if(active())invalidate();});
 section.addEventListener('liminal-power-profile-clear',()=>invalidate('Presentation review cleared. Preview again.'));
 section.addEventListener('liminal-power-profile-close',()=>invalidate('Presentation selection changed. Reopen Comfort and display.',true));
 section.append(node('legend','Low-power presentation profile'),text('Optional presentation preset for this organization’s local display profile across its worlds. Reduce motion, use Low effects, and turn off automatic Palm Court screensaver playback; you can still open its manual preview (a still view with these settings). Only these three choices change, with your original tuple retained for explicit restore. It does not change hardware, operating-system power settings, GPU preference, audio, accessibility size, aesthetics or task dispatch. No power or energy saving is measured.',true),
  summary,row(start,restore,keep),report,row(confirm,clear),status);sync();
 return {section,invalidate,syncFromSaved:()=>{if(applying){sync();return;}invalidate(getView()?.confirmed?'Saved choices refreshed. Preview any further change.':'Saved choices unconfirmed. Reopen Comfort and display.');}};
}
