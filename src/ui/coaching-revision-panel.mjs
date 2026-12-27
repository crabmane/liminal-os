// Exact retained correction comparison, not automatic prompt activation.
const PAGE='liminal-coaching-revisions/1',REPORT='liminal-coaching-comparison/1',LIMIT=12;
const id=x=>typeof x==='string'&&x.length===36&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(x);
const ver=x=>Number.isSafeInteger(x)&&x>=1;
const timestamp=x=>Number.isSafeInteger(x)&&x>=0&&x<=8640000000000000;
const hash=x=>typeof x==='string'&&x.length===64&&/^[a-f0-9]{64}$/.test(x);
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const safeText=(s,max,multi)=>typeof s==='string'&&s.trim()&&s.length<=max&&!/[\p{Cs}\p{Cf}\p{Zl}\p{Zp}]/u.test(s)&&!(multi?/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/u:/[\p{Cc}]/u).test(s);
const sha=async v=>Array.from(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(v))))).map(x=>x.toString(16).padStart(2,'0')).join('');
const selectionKeys=['agentId','projectId','memoryId','currentVersion'];
const selected=(v,s)=>selectionKeys.every(k=>v[k]===s[k]);
function validPage(v,s){return exact(v,['format','worldId','scope','ticket',...selectionKeys,'entries','capped'])&&v.format===PAGE&&typeof v.worldId==='string'&&id(v.scope)&&id(v.ticket)&&selected(v,s)&&typeof v.capped==='boolean'&&Array.isArray(v.entries)&&v.entries.length>=1&&v.entries.length<=LIMIT&&(!v.capped||v.entries.length===LIMIT)&&v.entries[0]?.version===s.currentVersion&&
 v.entries.every((e,i)=>exact(e,['version','storedAt','sha256','recordDigest'])&&ver(e.version)&&timestamp(e.storedAt)&&hash(e.sha256)&&hash(e.recordDigest)&&(i===0||e.version<v.entries[i-1].version));}
async function validReport(v,s,p,from,to){
 if(!exact(v,['format','worldId','scope',...selectionKeys,'records','titleChanged','bodyChanged'])||v.format!==REPORT||v.worldId!==p.worldId||v.scope!==p.scope||!selected(v,s)||!Array.isArray(v.records)||v.records.length!==2||typeof v.titleChanged!=='boolean'||typeof v.bodyChanged!=='boolean')return false;
 for(let i=0;i<2;i++){
  const e=p.entries.find(e=>e.version===[from,to][i]),r=v.records[i];if(!e||!exact(r,['version','storedAt','title','body','sha256'])||r.version!==e.version||r.storedAt!==e.storedAt||r.sha256!==e.sha256||!safeText(r.title,120,false)||!safeText(r.body,8000,true)||await sha([s.memoryId,r.version,r.title,r.body])!==r.sha256||await sha(r)!==e.recordDigest)return false;
 }
 return v.titleChanged===(v.records[0].title!==v.records[1].title)&&v.bodyChanged===(v.records[0].body!==v.records[1].body);
}
export function coachingRevisionPanel({call,node,button,row,text,active,selection,activate}){
 const root=node('section',null,{'aria-label':'Coaching revision comparison'}),area=node('div'),out=node('div',null,{role:'status','aria-live':'polite'});
 let generation=0,busy=false;
 const current=()=>root.isConnected&&active();
 const clear=()=>{generation++;area.replaceChildren();out.replaceChildren();busy=false;load.disabled=false;};
 const load=button('Review saved coaching versions',async()=>{
  if(!current()||busy)return;activate(clear);const g=++generation;busy=true;load.disabled=true;area.replaceChildren();out.replaceChildren();
  const valid=()=>current()&&g===generation;
  try{
   const p=await call('harnessCoachingRevisionPage',selection);if(!valid())return;if(!validPage(p,selection))throw Error();
   if(p.entries.length===1){out.replaceChildren(text('Only one retained revision is available; nothing to compare.',true));return;}
   const from=node('select',null,{'aria-label':'Earlier coaching revision'}),to=node('select',null,{'aria-label':'Later coaching revision'});
   for(const [field,label] of [[from,'Choose an earlier version'],[to,'Choose a later version']]){
    field.append(node('option',label,{value:'',selected:true}));for(const e of p.entries)field.append(node('option',`Version ${e.version} · ${new Date(e.storedAt).toISOString()} · ${e.sha256}`,{value:String(e.version)}));
   }
   const approval=node('input',null,{type:'checkbox','aria-label':'Approve exact retained coaching comparison'}),label=node('label');label.append(approval,node('span','Read only these two retained versions. Do not apply a correction or change any prompt.'));
   let used=false,reading=false,selectionEpoch=0;
   const mounted=()=>valid()&&area.contains(from)&&area.contains(to)&&area.contains(approval)&&area.contains(compare);
   const chosen=f=>p.entries.find(e=>String(e.version)===f.value)?.version;
   const ready=()=>ver(chosen(from))&&ver(chosen(to))&&chosen(from)<chosen(to);
   const sync=()=>{if(mounted())compare.disabled=used||reading||!approval.checked||!ready();};
   const changed=()=>{if(mounted()){selectionEpoch++;approval.checked=false;out.replaceChildren();sync();}};
   from.addEventListener('change',changed);to.addEventListener('change',changed);approval.addEventListener('change',()=>{if(mounted()){selectionEpoch++;out.replaceChildren();sync();}});
   const compare=button('Compare retained coaching versions',async()=>{
    if(!mounted()||used||reading||!ready()||!approval.checked)return;
    const a=chosen(from),b=chosen(to),epoch=selectionEpoch,same=()=>mounted()&&epoch===selectionEpoch&&approval.checked&&chosen(from)===a&&chosen(to)===b;
    used=true;reading=true;sync();out.replaceChildren(text('Checking exact stored versions…',true));
    try{
     const r=await call('harnessCoachingRevisionCompare',p.worldId,p.scope,{ticket:p.ticket,...selection,fromVersion:a,toVersion:b,approved:true});if(!same())return;
     if(!await validReport(r,selection,p,a,b))throw Error();if(!same())return;
     const cards=r.records.map(v=>{const card=node('section'),copy=node('textarea',null,{rows:6,readonly:'','aria-label':'Retained coaching text version '+v.version});copy.value=v.body;card.append(node('h4','Version '+v.version+(v.version===selection.currentVersion?' · current at review':' · historical')),text(v.title),text('Recorded stored time: '+new Date(v.storedAt).toISOString(),true),text('Archive citation SHA-256: '+v.sha256,true),copy);return card;});
     out.replaceChildren(node('h4','Comparison: '+(r.titleChanged?'title changed':'same title')+' · '+(r.bodyChanged?'body changed':'same body')), ...cards, text('Owner-reviewed coaching record marker, retained versions only. Individual edit approval and prompt execution are not proven. Nothing was restored, applied, dispatched or saved.',true));
    }catch{if(same())out.replaceChildren(text('Retained comparison unavailable or changed. Reload the saved feedback and versions.',true));}
    finally{reading=false;sync();}
   },false,true);
   area.replaceChildren(text('Recent retained versions: '+p.entries.length+(p.capped?' · older versions not listed on this bounded page.':'.'),true),row(from,to),label,compare);sync();
  }catch{if(valid())out.replaceChildren(text('Saved coaching history unavailable or changed. Reload the selected employee feedback.',true));}
  finally{if(valid()){busy=false;load.disabled=false;}}
 });
 root.append(load,area,out);return root;
}
