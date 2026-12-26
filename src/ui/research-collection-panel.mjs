// Manual curation from one opened project; no saved selection, live sources,
// clipboard access, provider, archive import or automatic filing.
const LIST='liminal-research-collection-page/1',FORMAT='liminal-research-collection/1',PAGE=12,MAX=6,LIMIT=128*1024;
const id=v=>typeof v==='string'&&v.length===36&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v);
const digest=v=>typeof v==='string'&&v.length===64&&/^[a-f0-9]{64}$/.test(v);
const ver=v=>Number.isSafeInteger(v)&&v>=1;
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const origins=['user','agent','document','task','import'];
const plain=(s,n,multi=false)=>typeof s==='string'&&s.length<=n&&s.trim()&&!/[\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(s)&&!(multi?/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/u:/[\p{Cc}]/u).test(s);
const sha=async value=>Array.from(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value))))).map(x=>x.toString(16).padStart(2,'0')).join('');
function pageValid(v,s,p,o){
 return exact(v,['format','worldId','scope','projectId','offset','ticket','entries','more'])&&v.format===LIST&&v.worldId===s.worldId&&v.scope===s.scope&&v.projectId===p&&v.offset===o&&id(v.ticket)&&typeof v.more==='boolean'&&
 Array.isArray(v.entries)&&v.entries.length<=PAGE&&(!v.more||v.entries.length===PAGE)&&new Set(v.entries.map(e=>e?.memoryId)).size===v.entries.length&&v.entries.every(e=>exact(e,['memoryId','version','origin','title','sha256','recordDigest'])&&id(e.memoryId)&&ver(e.version)&&origins.includes(e.origin)&&plain(e.title,120)&&digest(e.sha256)&&digest(e.recordDigest));
}
async function checkPacket(v,s,p,entries){
 const packet=v?.packet;
 if(!exact(v,['worldId','scope','packet'])||v.worldId!==s.worldId||v.scope!==s.scope||!exact(packet,['format','projectId','records','sha256'])||packet.format!==FORMAT||packet.projectId!==p||!digest(packet.sha256)||!Array.isArray(packet.records)||packet.records.length!==entries.length)throw Error();
 for(let i=0;i<entries.length;i++){
  const e=entries[i],r=packet.records[i];
  if(!exact(r,['memoryId','version','origin','storedAt','title','body','sha256'])||r.memoryId!==e.memoryId||r.version!==e.version||r.origin!==e.origin||r.title!==e.title||r.sha256!==e.sha256||!plain(r.body,8000,true)||!Number.isSafeInteger(r.storedAt)||r.storedAt<0||r.storedAt>8640000000000000)throw Error();
  if(await sha([r.memoryId,r.version,r.title,r.body])!==r.sha256||await sha(r)!==e.recordDigest)throw Error();
 }
 if(await sha({format:packet.format,projectId:packet.projectId,records:packet.records})!==packet.sha256)throw Error();
 const json=JSON.stringify(packet,null,2);if(new TextEncoder().encode(json).byteLength>LIMIT)throw Error();return json;
}
export function researchCollectionPanel({call,node,button,row,text,isCurrent}){
 const root=node('section',null,{'aria-label':'Offline research collection'}),controls=node('div'),result=node('div',null,{role:'status','aria-live':'polite'});
 let generation=0,turn=0,busy=false;
 const active=()=>root.isConnected&&isCurrent();
 const begin=button('Choose research project',async()=>{
  if(!active()||busy)return;const g=++generation,n=++turn;busy=true;begin.disabled=true;controls.replaceChildren();result.replaceChildren();
  try{
   const scope=await call('harnessArchivistMemoryScopes');if(!active()||g!==generation||n!==turn)return;
   if(typeof scope?.worldId!=='string'||!id(scope.scope)||!Array.isArray(scope.projects)||scope.projects.length>100||scope.projects.some(p=>!exact(p,['id','name'])||!id(p.id)||!plain(p.name,120)))throw Error();
   const pick=node('select',null,{'aria-label':'Project for offline research collection'}),pageHost=node('div');pick.append(node('option','Choose an existing project',{value:''}));for(const p of scope.projects)pick.append(node('option',p.name,{value:p.id}));
   let page=null;
   const owns=()=>active()&&g===generation&&controls.contains(pick)&&controls.contains(pageHost)&&controls.contains(load)&&controls.contains(next);
   const invalidate=()=>{page=null;pageHost.replaceChildren();result.replaceChildren();};
   function sync(){if(!owns())return;const valid=scope.projects.some(p=>p.id===pick.value);load.disabled=busy||!valid;next.disabled=busy||!page?.more||page.projectId!==pick.value;begin.disabled=busy;}
   async function read(offset){
    if(!owns()||busy||!scope.projects.some(p=>p.id===pick.value)||offset!==0&&(!page?.more||page.projectId!==pick.value||offset!==page.offset+PAGE))return;
    const p=pick.value,mine=++turn;invalidate();busy=true;sync();
    const matches=()=>owns()&&mine===turn&&pick.value===p;
    try{
     const v=await call('harnessResearchCollectionPage',scope.worldId,scope.scope,{projectId:p,offset});if(!matches())return;
     if(!pageValid(v,scope,p,offset))throw Error();page=v;
     const list=node('div'),approval=node('input',null,{type:'checkbox','aria-label':'Approve exact private research collection'}),label=node('label');label.append(approval,node('span','I approve copying only these selected saved versions into a private, plain JSON collection.'));
     const checks=v.entries.map(e=>{const input=node('input',null,{type:'checkbox','aria-label':'Include '+e.title+' · version '+e.version});const line=node('label');line.append(input,node('span',`${e.title} · record ${e.memoryId} · version ${e.version} · ${e.origin} · SHA-256 ${e.sha256}`));list.append(node('div',null));list.lastChild.append(line);return {input,e};});
     const chosen=()=>checks.filter(c=>c.input.checked).map(c=>c.e),mounted=()=>matches()&&page===v&&pageHost.contains(approval)&&pageHost.contains(build)&&pageHost.contains(list)&&checks.every(c=>list.contains(c.input));let used=false,building=false,selectionEpoch=0;
     const controlsChanged=()=>{if(!mounted())return;const count=chosen().length;build.disabled=used||building||!approval.checked||count<1||count>MAX;};
     const build=button('Build private offline collection',async()=>{
      if(!mounted()||used||building||!approval.checked)return;const entries=chosen();if(entries.length<1||entries.length>MAX)return;
      const ids=entries.map(e=>e.memoryId),selectedEpoch=selectionEpoch,same=()=>mounted()&&selectedEpoch===selectionEpoch&&approval.checked&&JSON.stringify(chosen().map(e=>e.memoryId))===JSON.stringify(ids);
      used=true;building=true;controlsChanged();result.replaceChildren(text('Reading selected saved revisions only…',true));
      try{
       const response=await call('harnessResearchCollectionBuild',scope.worldId,scope.scope,{projectId:p,ticket:v.ticket,memoryIds:ids,approved:true});if(!same())return;
       const json=await checkPacket(response,scope,p,entries);if(!same())return;
       const out=node('textarea',null,{rows:'14',readonly:'','aria-label':'Private offline research collection JSON'});out.value=json;
       result.replaceChildren(node('h4','Private collection prepared · '+entries.length+' saved revision(s)'),text('Copy this plain JSON deliberately and keep it private. It is unsigned, unencrypted, not an import or backup, and does not establish source truth. No file or clipboard was written automatically.',true),out,text('Collection SHA-256: '+response.packet.sha256,true));
      }catch{if(same())result.replaceChildren(text('Collection unavailable or changed. Reload the project records and select again.',true));}
      finally{building=false;controlsChanged();}
     },false,true);
     for(const c of checks)c.input.addEventListener('change',()=>{if(mounted()){selectionEpoch++;approval.checked=false;result.replaceChildren();controlsChanged();}});
     approval.addEventListener('change',()=>{if(mounted()){selectionEpoch++;result.replaceChildren();controlsChanged();}});
     pageHost.replaceChildren(text('Saved project revisions on this page: '+v.entries.length+' · select up to '+MAX+' and review exact fingerprints.',true),list,label,build);controlsChanged();
    }catch{if(matches()){invalidate();result.append(text('Project records unavailable. No collection was prepared.',true));}}
    finally{if(owns()){busy=false;sync();}else if(g===generation)busy=false;}
   }
   const load=button('Load research records',()=>read(0)),next=button('Next research records page',()=>{if(page)void read(page.offset+PAGE);});
   pick.addEventListener('change',()=>{if(!owns())return;turn++;invalidate();sync();});
   controls.replaceChildren(row(pick,load,next),pageHost);busy=false;sync();
  }catch{if(active()&&g===generation&&n===turn)result.append(text('Research project selection unavailable.',true));}
  finally{if(g===generation){busy=false;if(active())begin.disabled=false;}}
 });
 root.append(node('h3','Research Institute · offline collection'),text('Curate up to six current saved revisions from one project page. Only your explicit selection is copied into a bounded local JSON snapshot. Recorded origins and title/body fingerprints identify retained text, not verified truth. Nothing reads a website, current file, agent task or model.',true),row(begin),controls,result);return root;
}
