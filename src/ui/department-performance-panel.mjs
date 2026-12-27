// Read-only owner review of actual recorded local task outcomes and checked
// acceptance evidence. No worker, permission, progress or state writes.
const FORMAT='liminal-department-performance/1',STATES=['queued','running','approval','waiting','done','failed','cancelled'];
const id=x=>typeof x==='string'&&x.length===36&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(x);
const exact=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===k.length&&k.every(a=>Object.hasOwn(x,a));
const integer=(x,max)=>Number.isSafeInteger(x)&&x>=0&&x<=max;
function validRoster(v){return typeof v?.worldId==='string'&&id(v.scope)&&Array.isArray(v.departments)&&v.departments.length<=500&&v.departments.every(d=>exact(d,['id','name'])&&id(d.id)&&typeof d.name==='string'&&d.name.length<=240&&!/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(d.name))&&new Set(v.departments.map(d=>d.id)).size===v.departments.length;}
export function validDepartmentPerformance(r,scope,departmentId){
 if(!exact(r,['worldId','scope','format','departmentId','activeMembers','recorded','accepted'])||r.worldId!==scope.worldId||r.scope!==scope.scope||r.format!==FORMAT||r.departmentId!==departmentId||!integer(r.activeMembers,500))return false;
 const count=r.recorded,checked=r.accepted;
 if(!exact(count,['total','terminal','states'])||!exact(count.states,STATES)||!integer(count.total,1000000)||!integer(count.terminal,1000000)||!STATES.every(s=>integer(count.states[s],1000000))||Object.values(count.states).reduce((a,b)=>a+b,0)!==count.total||count.states.done+count.states.failed+count.states.cancelled!==count.terminal||(!r.activeMembers&&count.total))return false;
 if(!exact(checked,['status','reason','records','unique','scripted','other','invalid']))return false;
 if(checked.status==='unavailable')return ['record-limit','evidence-limit'].includes(checked.reason)&&['records','unique','scripted','other','invalid'].every(k=>checked[k]===null);
 return checked.status==='revalidated'&&checked.reason===null&&['records','unique','scripted','other','invalid'].every(k=>integer(checked[k],32))&&checked.unique+checked.invalid===checked.records&&checked.scripted+checked.other===checked.unique&&checked.unique<=count.states.done&&(r.activeMembers>0||checked.records===0);
}
export function departmentPerformancePanel({call,isCurrent=()=>true,node,button,row,text}){
 const section=node('section',null,{'aria-label':'Department performance reports'}),body=node('div'),result=node('div',null,{role:'status','aria-live':'polite'});
 let picker=0,turn=0,busy=false;
 const current=()=>section.isConnected&&isCurrent();
 const choose=button('Review department performance',async()=>{
  if(!current()||busy)return;busy=true;choose.disabled=true;const generation=++picker;turn++;body.replaceChildren();result.replaceChildren(text('Reading department choices…',true));
  const loaded=()=>current()&&picker===generation;
  try{
   const scope=await call('harnessDepartmentPerformanceRoster');if(!loaded())return;
   result.replaceChildren();if(scope?.reason){result.append(text('Department report unavailable. No runtime started.',true));return;}
   if(!validRoster(scope))throw Error();
   if(!scope.departments.length){result.append(text('No departments in this opened world.',true));return;}
   const select=node('select',null,{'aria-label':'Performance department'});select.append(node('option','Choose a department',{value:'',selected:true}));
   for(const d of scope.departments)select.append(node('option',d.name,{value:d.id}));
   const owns=()=>loaded()&&body.contains(select)&&body.contains(read);
   const sync=()=>{if(owns()){read.disabled=busy||!scope.departments.some(d=>d.id===select.value);choose.disabled=busy;}};
   const read=button('Read department report',async()=>{
    if(!owns()||busy)return;const dep=scope.departments.find(d=>d.id===select.value);if(!dep)return;
    const n=++turn;busy=true;sync();result.replaceChildren(text('Reading stored task and checked evidence…',true));
    const valid=()=>owns()&&n===turn&&select.value===dep.id;
    try{
     const r=await call('harnessDepartmentPerformance',scope.worldId,scope.scope,dep.id);if(!valid())return;
     if(!validDepartmentPerformance(r,scope,dep.id))throw Error();
     const v=r.recorded,s=v.states,c=r.accepted;
     const ratio=(n,d)=>d?`${n}/${d}`:'unavailable (no denominator)';
     result.replaceChildren(node('h4','Recorded department outcomes · '+dep.name),text(r.activeMembers+' current active member(s) · '+v.total+' retained task(s)'),
       text(STATES.map(k=>s[k]+' '+k).join(' · ')),text('Recorded done / terminal task records (including cancellations): '+ratio(s.done,v.terminal),true),
       ...(c.status==='unavailable'?[text('Owner-accepted checked evidence unavailable: '+(c.reason==='record-limit'?'review record cap reached.':'retained evidence exceeds reviewed bounds.')+' No estimated count.',true)]:[
       text('Owner-accepted checked tasks / recorded done: '+ratio(c.unique,s.done)),text(c.scripted+' include scripted steps (not AI) · '+c.other+' have no scripted marker in revalidated evidence (not proof of live model use).',true),
       text(c.records+' stored acceptance record(s); '+c.invalid+' invalid or duplicate record(s) excluded.',true)]),
       text('Historical records grouped by current membership; not the department at execution time. Former staff excluded. No employee rating, utilization, actual work hours, cost or verified live model activity.',true));
    }catch{if(valid())result.replaceChildren(text('Department report unavailable or scope changed. Choose the department again.',true));}
    finally{if(loaded()){busy=false;sync();}}
   });
   select.addEventListener('change',()=>{if(!owns())return;turn++;result.replaceChildren(text('Selection changed. Read a new report.',true));sync();});
   body.replaceChildren(row(select,read));busy=false;sync();
  }catch{if(loaded())result.replaceChildren(text('Department choices unavailable.',true));}
  finally{if(loaded()){busy=false;choose.disabled=false;}}
 });
 section.append(node('h3','Department performance · recorded outcomes'),text('Select one department in this open world. Counts are grouped by current active membership and stored task statuses; checked acceptance is separately revalidated where bounded. No recording, provider request, export or changes.',true),choose,body,result);
 return section;
}
