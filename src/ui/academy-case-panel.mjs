// Owner-authored practice case, separate from sealed Academy studio evidence.
const FORMAT='liminal-academy-evaluation-case/1',REPORT='liminal-academy-practice-report/1',LIMIT=32768;
const digest=x=>typeof x==='string'&&x.length===64&&/^[a-f0-9]{64}$/.test(x);
const id=x=>typeof x==='string'&&x.length===36&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(x);
const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const labels={expectedDisposition:'Expected disposition',expectedMissingCount:'Expected missing-link count',exactOutput:'Exact expected staged output / no patch',noBrokenReplacement:'Expected ordered replacement targets / no after-list'};
const blank=()=>JSON.stringify({format:FORMAT,id:'',readme:'',docs:[],expected:{disposition:'',missingCount:null,output:null,targets:null}},null,2);
function validPreview(r,raw){
 if(!exact(r,['format','worldId','ticket','fixtureDigest','caseJSON'])||r.format!==FORMAT||typeof r.worldId!=='string'||!id(r.ticket)||!digest(r.fixtureDigest)||typeof r.caseJSON!=='string'||r.caseJSON.length>LIMIT)return false;
 try{
  // Preview may normalize property order and sort virtual files only. Every
  // input and independently supplied expectation must still be the draft's.
  const p=JSON.parse(raw);
  if(!exact(p,['format','id','readme','docs','expected'])||p.format!==FORMAT||typeof p.id!=='string'||!Array.isArray(p.docs)||!exact(p.expected,['disposition','missingCount','output','targets'])||p.docs.some(d=>!exact(d,['path','text'])||typeof d.path!=='string'||typeof d.text!=='string'))return false;
  const docs=p.docs.map(d=>({path:d.path,text:d.text})).sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0),e=p.expected;
  return r.caseJSON===JSON.stringify({format:p.format,id:p.id,readme:p.readme,docs,expected:{disposition:e.disposition,missingCount:e.missingCount,output:e.output,targets:e.targets}},null,2);
 }catch{return false;}
}
function validReport(r,preview){
 if(!exact(r,['worldId','format','fixtureDigest','id','sourceDigest','status','verdict','checks','actualMissingCount','proposedDigest'])||r.worldId!==preview.worldId||r.format!==REPORT||r.fixtureDigest!==preview.fixtureDigest||r.id!==JSON.parse(preview.caseJSON).id||!digest(r.sourceDigest)||
   !['review','choice','blocked'].includes(r.status)||!['pass','fail'].includes(r.verdict)||!Number.isSafeInteger(r.actualMissingCount)||r.actualMissingCount<0||r.actualMissingCount>512||!(r.proposedDigest===null||digest(r.proposedDigest))||
   !exact(r.checks,Object.keys(labels))||Object.values(r.checks).some(v=>typeof v!=='boolean'))return false;
 return r.verdict===(Object.values(r.checks).every(Boolean)?'pass':'fail')&&(r.status==='review'?r.proposedDigest!==null:r.proposedDigest===null);
}
export function academyCasePanel({call,node,button,row,text,isCurrent,paused=false}){
 const host=node('section',null,{'aria-label':'Academy practice evaluation case'}),previewArea=node('div'),notice=node('div',null,{'role':'status','aria-live':'polite'});
 const draft=node('textarea',null,{rows:12,maxlength:LIMIT,'aria-label':'Practice evaluation case JSON',placeholder:'Enter one versioned data-only case JSON with your independent expected outcome'});
 let generation=0,busy=false;
 const active=()=>host.isConnected&&isCurrent();
 const eligible=()=>typeof draft.value==='string'&&draft.value.length>0&&draft.value.length<=LIMIT;
 const sync=()=>{if(active())preview.disabled=busy||!eligible();};
 const reset=()=>{generation++;previewArea.replaceChildren();notice.replaceChildren();sync();};
 const preview=button('Review practice case',async()=>{
  if(!active()||busy||!eligible())return;
  const raw=draft.value,n=++generation;busy=true;sync();previewArea.replaceChildren();notice.replaceChildren(text('Validating the case without running the checker…',true));
  const current=()=>active()&&n===generation&&draft.value===raw;
  try{
   const r=await call('ecosystem.academyCasePreview',raw);if(!current())return;
   if(!validPreview(r,raw))throw Error();
   const canonical=node('textarea',null,{rows:10,readonly:true,'aria-label':'Reviewed practice case JSON'});canonical.value=r.caseJSON;
   const approval=node('input',null,{type:'checkbox','aria-label':'Approve exact practice case'}),label=node('label');label.append(approval,node('span','I supplied the expected outcome independently and approve running this exact deterministic local case.'));
   const result=node('div');let used=false,runBusy=false;
   const mounted=()=>current()&&previewArea.contains(canonical)&&previewArea.contains(approval)&&previewArea.contains(run)&&previewArea.contains(result)&&canonical.value===r.caseJSON;
   const run=button('Run reviewed practice case',async()=>{
    if(!mounted()||used||runBusy||paused||!approval.checked)return;used=true;runBusy=true;run.disabled=true;approval.disabled=true;
    result.replaceChildren(text('Running the existing documentation checker on this case only…',true));
    try{
     const report=await call('ecosystem.academyCaseRun',r.ticket,r.fixtureDigest,true);if(!mounted())return;
     if(!validReport(report,r))throw Error();
     const copy=node('textarea',null,{rows:7,readonly:true,'aria-label':'Practice evaluation report JSON'});copy.value=JSON.stringify(report,null,2);
     const list=node('ul');for(const [key,label] of Object.entries(labels))list.append(node('li',`${label}: ${report.checks[key]?'Pass':'Fail'}`));
     result.replaceChildren(node('h4','Practice result: '+report.verdict.toUpperCase()),text('Actual disposition: '+report.status+' · Actual missing-link count: '+report.actualMissingCount),
       text('Fixture SHA-256: '+report.fixtureDigest,true),text('Source SHA-256: '+report.sourceDigest,true),text('Actual proposed-output SHA-256: '+(report.proposedDigest??'No staged output'),true),list,
       text('This practice comparison is session-only and cannot promote a studio or evaluate a person/model. Copy this data-only report deliberately if desired.',true),copy);
    }catch{if(mounted())result.replaceChildren(text('Practice case run unavailable or changed. Review the fixture again; nothing was saved.',true));}
    finally{runBusy=false;}
   },false,true);
   approval.addEventListener('change',()=>{if(mounted())run.disabled=used||runBusy||paused||!approval.checked;});
   notice.replaceChildren(text('Case validated; checker has not run. Review the exact normalized JSON and SHA-256 before approving.',true));
   previewArea.replaceChildren(text('Fixture SHA-256: '+r.fixtureDigest,true),canonical,label,run,...(paused?[text('Dispatch is stopped; resume before running a practice case.',true)]:[]),result);
  }catch{if(current())notice.replaceChildren(text('Invalid practice case or scope changed. Use the documented schema, bounded plain text and independent expected values.',true));}
  finally{if(active()){busy=false;sync();}}
 },false,true);
 const template=button('Start empty practice case template',()=>{if(!active()||busy)return;draft.value=blank();reset();});
 const clear=button('Clear practice case',()=>{if(!active())return;draft.value='';reset();});
 draft.addEventListener('input',()=>{if(active())reset();});
 host.append(node('h3','Practice evaluation · one local case'),text('Use an invented README and up to eight virtual docs/guide.md files as data only. Enter your own expected disposition (review, choice, blocked), missing count, exact staged README or null, and ordered targets or null. The empty template has no expected answers. No real files are opened, no model runs, nothing is saved or used for promotion.',true),
  text('Case JSON must have format liminal-academy-evaluation-case/1, id, readme (LF-terminated), docs array of {path,text}, expected {disposition,missingCount,output,targets}. Limit: 32 KiB JSON, each text 4 KiB. Do not paste private credentials or live project data.',true),row(template,clear),draft,preview,notice,previewArea);
 return host;
}
