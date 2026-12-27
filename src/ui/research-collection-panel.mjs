import {REPORT,renderResearchBriefing} from '../core/retained-research-briefing.mjs';
// Manual curation from one opened project; no saved selection, live sources,
// clipboard access, provider, archive import or automatic filing.
const LIST='liminal-research-collection-page/1',FORMAT='liminal-research-collection/1',PROVENANCE='liminal-research-provenance/1',GRAPH='liminal-research-links/1',PAGE=12,MAX=6,LIMIT=128*1024;
const id=v=>typeof v==='string'&&v.length===36&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v);
const digest=v=>typeof v==='string'&&v.length===64&&/^[a-f0-9]{64}$/.test(v);
const ver=v=>Number.isSafeInteger(v)&&v>=1;
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v))&&Reflect.ownKeys(v).length===k.length&&k.every(x=>{const d=Object.getOwnPropertyDescriptor(v,x);return d?.enumerable&&Object.hasOwn(d,'value');});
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
const coverageStates=['recorded','not-recorded','unavailable'];
function checkProvenance(v,s,p,entries){
 if(!exact(v,['format','worldId','scope','projectId','records'])||v.format!==PROVENANCE||v.worldId!==s.worldId||v.scope!==s.scope||v.projectId!==p||
   !Array.isArray(v.records)||Object.getPrototypeOf(v.records)!==Array.prototype||v.records.length!==entries.length||Reflect.ownKeys(v.records).length!==entries.length+1||entries.some((_,i)=>{const d=Object.getOwnPropertyDescriptor(v.records,String(i));return !d?.enumerable||!Object.hasOwn(d,'value');}))throw Error();
 const keys=['memoryId','version','origin','sha256','retained','revision','sourceReference','agentLink','taskLink','externalAuthor','credibility'];
 return v.records.map((r,i)=>{
  const e=entries[i];
  if(!exact(r,keys)||r.memoryId!==e.memoryId||r.version!==e.version||r.origin!==e.origin||r.sha256!==e.sha256||
   r.retained!=='match-current'||r.revision!==(e.version===1?'initial':'revised')||
   !['sourceReference','agentLink','taskLink'].every(k=>coverageStates.includes(r[k]))||r.externalAuthor!=='not-verified'||r.credibility!=='not-assessed')throw Error();
  return r;
 });
}
async function checkBriefing(v,s,p,entries){
 const packet=v?.packet;
 if(!exact(v,['worldId','scope','packet'])||v.worldId!==s.worldId||v.scope!==s.scope||!exact(packet,['format','projectId','records','sha256'])||packet.format!==REPORT||packet.projectId!==p||!digest(packet.sha256)||!denseArray(packet.records,MAX)||packet.records.length!==entries.length)throw Error();
 for(let i=0;i<entries.length;i++){
  const e=entries[i],r=packet.records[i];
  if(!exact(r,['memoryId','version','origin','storedAt','title','body','sha256','retained','revision','sourceReference','agentLink','taskLink','externalAuthor','credibility'])||
   r.memoryId!==e.memoryId||r.version!==e.version||r.origin!==e.origin||r.title!==e.title||r.sha256!==e.sha256||!plain(r.body,8000,true)||!Number.isSafeInteger(r.storedAt)||r.storedAt<0||r.storedAt>8640000000000000||
   r.retained!=='match-current'||r.revision!==(e.version===1?'initial':'revised')||!['sourceReference','agentLink','taskLink'].every(k=>coverageStates.includes(r[k]))||r.externalAuthor!=='not-verified'||r.credibility!=='not-assessed')throw Error();
  const record={memoryId:r.memoryId,version:r.version,origin:r.origin,storedAt:r.storedAt,title:r.title,body:r.body,sha256:r.sha256};
  if(await sha([r.memoryId,r.version,r.title,r.body])!==r.sha256||await sha(record)!==e.recordDigest)throw Error();
 }
 if(await sha({format:packet.format,projectId:packet.projectId,records:packet.records})!==packet.sha256||new TextEncoder().encode(JSON.stringify(packet,null,2)).byteLength>LIMIT)throw Error();
 const report=renderResearchBriefing(packet);
 if(new TextEncoder().encode(report).byteLength>LIMIT)throw Error();return report;
}
const relations=['same-recorded-source-reference','same-recorded-agent-identifier','same-recorded-task-identifier'];
const relationLabels=['Same recorded source reference','Same recorded agent identifier','Same recorded task identifier'];
const denseArray=(v,max)=>Array.isArray(v)&&Object.getPrototypeOf(v)===Array.prototype&&v.length<=max&&Reflect.ownKeys(v).length===v.length+1&&Array.from({length:v.length},(_,i)=>Object.getOwnPropertyDescriptor(v,String(i))).every(d=>d?.enumerable&&Object.hasOwn(d,'value'));
function checkGraph(v,s,p,entries){
 if(!exact(v,['format','worldId','scope','projectId','nodes','edges'])||v.format!==GRAPH||v.worldId!==s.worldId||v.scope!==s.scope||v.projectId!==p||
  !denseArray(v.nodes,MAX)||v.nodes.length!==entries.length||!denseArray(v.edges,45))throw Error();
 for(let i=0;i<entries.length;i++){
  const n=v.nodes[i],e=entries[i];
  if(!exact(n,['memoryId','version','sha256'])||n.memoryId!==e.memoryId||n.version!==e.version||n.sha256!==e.sha256)throw Error();
 }
 let prior=-1;
 for(const edge of v.edges){
  if(!exact(edge,['from','to','relation']))throw Error();
  const i=entries.findIndex(e=>e.memoryId===edge.from),j=entries.findIndex(e=>e.memoryId===edge.to),k=relations.indexOf(edge.relation),order=(i*MAX+j)*relations.length+k;
  if(i<0||j<=i||k<0||order<=prior)throw Error();
  prior=order;
 }
 return v.edges;
}
export function researchCollectionPanel({call,node,button,row,text,isCurrent,reportCurrent=()=>false}){
 const root=node('section',null,{'aria-label':'Offline research collection'}),controls=node('div'),result=node('div',null,{role:'status','aria-live':'polite'});
 let generation=0,turn=0,busy=false,scrubReport=()=>{};
 const clearResult=()=>{const field=result.querySelector('[aria-label="Private offline research briefing text"]');if(field)field.value='';result.replaceChildren();};
 root.addEventListener('liminal-research-briefing-clear',()=>scrubReport());
 const active=()=>{if(!root.isConnected||!isCurrent())return false;for(let el=root;el;el=el.parentElement)if(el.inert||el.hasAttribute('inert'))return false;return true;};
 const begin=button('Choose research project',async()=>{
  if(!active()||busy)return;const g=++generation,n=++turn;busy=true;begin.disabled=true;scrubReport();controls.replaceChildren();clearResult();
  try{
   const scope=await call('harnessArchivistMemoryScopes');if(!active()||g!==generation||n!==turn)return;
   if(typeof scope?.worldId!=='string'||!id(scope.scope)||!Array.isArray(scope.projects)||scope.projects.length>100||scope.projects.some(p=>!exact(p,['id','name'])||!id(p.id)||!plain(p.name,120)))throw Error();
   const pick=node('select',null,{'aria-label':'Project for offline research collection'}),pageHost=node('div');pick.append(node('option','Choose an existing project',{value:''}));for(const p of scope.projects)pick.append(node('option',p.name,{value:p.id}));
   let page=null;
   const owns=()=>active()&&g===generation&&controls.contains(pick)&&controls.contains(pageHost)&&controls.contains(load)&&controls.contains(next);
   const invalidate=()=>{scrubReport();page=null;pageHost.replaceChildren();clearResult();};
   function sync(){if(!owns())return;const valid=scope.projects.some(p=>p.id===pick.value);load.disabled=busy||!valid;next.disabled=busy||!page?.more||page.projectId!==pick.value;begin.disabled=busy;}
   async function read(offset){
    if(!owns()||busy||!scope.projects.some(p=>p.id===pick.value)||offset!==0&&(!page?.more||page.projectId!==pick.value||offset!==page.offset+PAGE))return;
    const p=pick.value,mine=++turn;invalidate();busy=true;sync();
    const matches=()=>owns()&&mine===turn&&pick.value===p;
    try{
     const v=await call('harnessResearchCollectionPage',scope.worldId,scope.scope,{projectId:p,offset});if(!matches())return;
     if(!pageValid(v,scope,p,offset))throw Error();page=v;
     const list=node('div'),approval=node('input',null,{type:'checkbox','aria-label':'Approve exact private research collection'}),label=node('label');label.append(approval,node('span','I approve copying only these selected saved versions into a private, plain JSON collection.'));
     const reportApproval=node('input',null,{type:'checkbox','aria-label':'Approve selected private research briefing'}),reportLabel=node('label');
     reportLabel.append(reportApproval,node('span','I approve viewing these selected saved titles and bodies in a private local plain-text research briefing.'));
     const checks=v.entries.map(e=>{const input=node('input',null,{type:'checkbox','aria-label':'Include '+e.title+' · version '+e.version});const line=node('label');line.append(input,node('span',`${e.title} · record ${e.memoryId} · version ${e.version} · ${e.origin} · SHA-256 ${e.sha256}`));list.append(node('div',null));list.lastChild.append(line);return {input,e};});
     const chosen=()=>checks.filter(c=>c.input.checked).map(c=>c.e),mounted=()=>matches()&&page===v&&pageHost.contains(approval)&&pageHost.contains(build)&&pageHost.contains(assess)&&pageHost.contains(graph)&&pageHost.contains(report)&&pageHost.contains(reportApproval)&&pageHost.contains(list)&&checks.every(c=>list.contains(c.input));let used=false,building=false,selectionEpoch=0,briefingActive=false;
     const controlsChanged=()=>{if(!mounted())return;const count=chosen().length,unavailable=used||building||count<1||count>MAX;
      build.disabled=unavailable||!approval.checked;assess.disabled=unavailable;graph.disabled=unavailable||count<2;report.disabled=unavailable||!reportApproval.checked||!reportCurrent();};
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
     const assess=button('Assess source provenance',async()=>{
      if(!mounted()||used||building)return;const entries=chosen();if(entries.length<1||entries.length>MAX)return;
      const ids=entries.map(e=>e.memoryId),selectedEpoch=selectionEpoch,same=()=>mounted()&&selectedEpoch===selectionEpoch&&JSON.stringify(chosen().map(e=>e.memoryId))===JSON.stringify(ids);
      used=true;building=true;controlsChanged();result.replaceChildren(text('Checking exact retained records and metadata coverage only…',true));
      try{
       const response=await call('harnessResearchProvenanceAssess',scope.worldId,scope.scope,{projectId:p,ticket:v.ticket,memoryIds:ids});if(!same())return;
       const records=checkProvenance(response,scope,p,entries),report=node('section',null,{'aria-label':'Retained source provenance assessment'});
       if(!same())return;
       report.append(node('h4','Retained source provenance · '+records.length+' selected revision(s)'),
        text('All '+records.length+' exact saved fingerprints match this reviewed page. This checks retained text only, not external source accuracy.',true));
       for(const [field,labelText] of [['sourceReference','Source reference'],['agentLink','Agent attribution identifier'],['taskLink','Task attribution identifier']]){
        const count=Object.fromEntries(coverageStates.map(state=>[state,records.filter(r=>r[field]===state).length]));
        report.append(text(labelText+': '+count.recorded+' recorded · '+count['not-recorded']+' not recorded · '+count.unavailable+' unavailable.'));
       }
       report.append(text('Origin categories: '+origins.filter(o=>records.some(r=>r.origin===o)).map(o=>o+' '+records.filter(r=>r.origin===o).length).join(' · ')));
       const list=node('ul');for(let i=0;i<records.length;i++){
        const r=records[i],entry=entries[i];list.append(node('li',entry.title+' · version '+r.version+' ('+r.revision+') · '+r.origin+
         ' · source reference '+r.sourceReference+' · agent identifier '+r.agentLink+' · task identifier '+r.taskLink));
       }
       report.append(list,text('Metadata is from the current retained record, not a historical per-version author record. A recorded identifier is not a verified link or external author. Missing or unavailable metadata identifies a gap, not low reliability. External author/source truth: not verified. Factual credibility: not assessed. No source was opened, no body or raw link value was returned, no model ran.',true));
       result.replaceChildren(report);
      }catch{if(same())result.replaceChildren(text('Source provenance unavailable or changed. Reload the project records and select again.',true));}
      finally{building=false;controlsChanged();}
     },false,true);
     const graph=button('Map retained research links',async()=>{
      if(!mounted()||used||building)return;const entries=chosen();if(entries.length<2||entries.length>MAX)return;
      const ids=entries.map(e=>e.memoryId),selectedEpoch=selectionEpoch,same=()=>mounted()&&selectedEpoch===selectionEpoch&&JSON.stringify(chosen().map(e=>e.memoryId))===JSON.stringify(ids);
      used=true;building=true;controlsChanged();result.replaceChildren(text('Checking recorded relationships between selected revisions only…',true));
      try{
       const response=await call('harnessResearchLinks',scope.worldId,scope.scope,{projectId:p,ticket:v.ticket,memoryIds:ids});if(!same())return;
       const edges=checkGraph(response,scope,p,entries),report=node('section',null,{'aria-label':'Retained research links graph'});
       if(!same())return;
       report.append(node('h4','Retained research links · '+entries.length+' revisions · '+edges.length+' recorded matches'),
        text('Exact reviewed revisions only. A link means two current saved records carry the same bounded recorded value; not that the actual source, agent or task is verified. No source or linked record was opened.',true));
       const nodes=node('ol',null,{'aria-label':'Selected research nodes'}),links=node('ul',null,{'aria-label':'Recorded research edges'});
       entries.forEach((e,i)=>{const degree=edges.filter(x=>x.from===e.memoryId||x.to===e.memoryId).length;
        nodes.append(node('li',e.title+' · version '+e.version+' · '+degree+' recorded match(es)'+(degree?'':' · isolated in this selection')));
       });
       for(const edge of edges){
        const a=ids.indexOf(edge.from),b=ids.indexOf(edge.to);
        links.append(node('li','Record '+(a+1)+' ↔ Record '+(b+1)+' · '+relationLabels[relations.indexOf(edge.relation)]));
       }
       report.append(nodes,node('h5','Recorded edges'),links);
       if(!edges.length)report.append(text('No exact recorded matches among these selected records.',true));
       report.append(text('Absent, malformed, unsafe or unavailable values cannot create edges. An isolated node means no recorded equality within this selection, not no relationship in the project. No inferred semantic, factual, agreement or contradiction relationship. No raw reference or identifier, body, model or task output returned.',true));
       result.replaceChildren(report);
      }catch{if(same())result.replaceChildren(text('Research links unavailable or changed. Reload the project records and select again.',true));}
      finally{building=false;controlsChanged();}
     },false,true);
     const report=button('Prepare private research briefing',async()=>{
      if(!mounted()||used||building||!reportApproval.checked||!reportCurrent())return;
      const entries=chosen();if(entries.length<1||entries.length>MAX)return;
      const ids=entries.map(e=>e.memoryId),chosenEpoch=selectionEpoch,same=()=>mounted()&&reportCurrent()&&chosenEpoch===selectionEpoch&&reportApproval.checked&&JSON.stringify(chosen().map(e=>e.memoryId))===JSON.stringify(ids);
      used=true;building=true;briefingActive=true;controlsChanged();clearResult();result.append(text('Preparing a private briefing from the explicitly selected saved revisions only…',true));
      try{
       const response=await call('harnessResearchBriefing',scope.worldId,scope.scope,{projectId:p,ticket:v.ticket,memoryIds:ids,approved:true});if(!same())return;
       const reportText=await checkBriefing(response,scope,p,entries);if(!same())return;
       const section=node('section',null,{'aria-label':'Private offline research briefing'}),out=node('textarea',null,{rows:'18',readonly:'','aria-label':'Private offline research briefing text'});out.value=reportText;
       section.append(node('h4','Private offline evidence briefing · '+entries.length+' selected revision(s)'),text('Numbered citations identify exact retained text. Quoted statements and recorded user notes are not verified facts. Review the listed provenance gaps; credibility, authorship and contradictions remain unassessed. Keep the report private and copy it only deliberately.',true),out);
       result.replaceChildren(section);
      }catch{if(same())result.replaceChildren(text('Research briefing unavailable or changed. Reload the project records and select again.',true));}
      finally{building=false;controlsChanged();}
     },false,true);
     scrubReport=()=>{
      reportApproval.checked=false;report.disabled=true;
      if(briefingActive){selectionEpoch++;briefingActive=false;clearResult();}
      controlsChanged();
     };
     for(const c of checks)c.input.addEventListener('change',()=>{if(mounted()){selectionEpoch++;approval.checked=false;reportApproval.checked=false;briefingActive=false;clearResult();controlsChanged();}});
     approval.addEventListener('change',()=>{if(mounted()){selectionEpoch++;reportApproval.checked=false;briefingActive=false;clearResult();controlsChanged();}});
     reportApproval.addEventListener('change',()=>{if(mounted()){selectionEpoch++;approval.checked=false;briefingActive=false;clearResult();controlsChanged();}});
     pageHost.replaceChildren(text('Saved project revisions on this page: '+v.entries.length+' · select up to '+MAX+' and review exact fingerprints. Choose a metadata-only provenance assessment, map two or more retained research links, or separately approve the private JSON collection or private readable evidence briefing. Reload the page before another operation.',true),list,assess,graph,label,build,reportLabel,report);controlsChanged();
    }catch{if(matches()){invalidate();result.append(text('Project records unavailable. No collection was prepared.',true));}}
    finally{if(owns()){busy=false;sync();}else if(g===generation)busy=false;}
   }
   const load=button('Load research records',()=>read(0)),next=button('Next research records page',()=>{if(page)void read(page.offset+PAGE);});
   pick.addEventListener('change',()=>{if(!owns())return;turn++;invalidate();sync();});
   controls.replaceChildren(row(pick,load,next),pageHost);busy=false;sync();
  }catch{if(active()&&g===generation&&n===turn)result.append(text('Research project selection unavailable.',true));}
  finally{if(g===generation){busy=false;if(active())begin.disabled=false;}}
 });
 root.append(node('h3','Research Institute · offline collection'),text('Curate up to six current saved revisions from one project page. Assess recorded provenance or map matching recorded relationships without copying bodies, or explicitly approve a bounded local JSON snapshot or readable private evidence briefing. Recorded origins and title/body fingerprints identify retained text, not verified truth. Nothing reads a website, current file, agent task or model.',true),row(begin),controls,result);return root;
}
