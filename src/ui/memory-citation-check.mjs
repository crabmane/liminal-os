// Explicit local comparison of a pasted reference to the visible project
// revision. Nothing reads the clipboard automatically or egresses a memory.
const FORMAT='liminal-memory-citation-check/1',id=x=>typeof x==='string'&&x.length===36&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(x);
const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const provenance={
 'workspace-original-body-match':'The original saved body also matches its recorded workspace-body digest. The current file and original source bytes were not read.',
 'workspace-edited':'This is an edited revision of an owner-reviewed workspace document, not the original captured source.',
 'workspace-mismatch':'The saved original body does not match its recorded workspace-body digest.',
 'workspace-unavailable':'Stored workspace provenance is unavailable or malformed.',
 'webpage-original-text-match':'Original saved body matches its recorded owner-supplied webpage text digest. No website was fetched or authenticated.',
 'webpage-edited':'This is an edited revision, not the original supplied webpage text or current webpage.',
 'webpage-mismatch':'Stored original text differs from its recorded supplied snapshot digest.',
 'webpage-unavailable':'Supplied webpage snapshot provenance is unavailable or malformed.',
 'not-workspace-proof':'No workspace-source fingerprint was established by this comparison.'
};
function validResponse(result,scope){
 if(!exact(result,['worldId','scope','format','status','workspaceEvidence'])||result.worldId!==scope.worldId||result.scope!==scope.scope||result.format!==FORMAT)return false;
 if(result.status==='match-current'||result.status==='match-historical')return typeof result.workspaceEvidence==='string'&&Object.hasOwn(provenance,result.workspaceEvidence);
 return ['mismatch','unavailable'].includes(result.status)&&result.workspaceEvidence===null;
}
export function memoryCitationCheck({call,node,button,text,active,projectId,memoryId,version}){
 const root=node('section',null,{'aria-label':'Verify stored project citation'});
 const pasted=node('textarea',null,{'aria-label':'Paste citation reference for version '+version,rows:3,maxlength:256,placeholder:'Paste the copied liminal-memory-citation/1 reference'}),status=node('div',null,{role:'status','aria-live':'polite'});
 let turn=0,busy=false;
 const owns=()=>root.isConnected&&active()&&root.contains(pasted)&&root.contains(check);
 const admissible=()=>typeof pasted.value==='string'&&pasted.value.length>0&&pasted.value.length<=256;
 const sync=()=>{if(owns())check.disabled=busy||!admissible();};
 const check=button('Check pasted citation',async()=>{
  if(!owns()||busy||!admissible())return;
  const reference=pasted.value,n=++turn;busy=true;sync();status.replaceChildren(text('Comparing the selected retained local revision…',true));
  const current=()=>owns()&&n===turn&&pasted.value===reference;
  try{
   const scope=await call('harnessMemoryCitationScope',{projectId,memoryId,version});if(!current())return;
   if(!exact(scope,['worldId','scope','ticket'])||typeof scope.worldId!=='string'||!id(scope.scope)||!id(scope.ticket))throw Error();
   const result=await call('harnessVerifyMemoryCitation',scope.worldId,scope.scope,{projectId,memoryId,version,reference,ticket:scope.ticket});
   if(!current())return;
   if(!validResponse(result,scope))throw Error();
   if(result.status==='match-current'||result.status==='match-historical')status.replaceChildren(
     text(result.status==='match-current'?'Reference matches the current stored revision.':'Reference matches a retained historical revision.'),text(provenance[result.workspaceEvidence],true));
   else if(result.status==='mismatch')status.replaceChildren(text('Reference does not match the selected retained revision.',true));
   else status.replaceChildren(text('The selected retained revision cannot be checked.',true));
  }catch{if(current())status.replaceChildren(text('Citation check unavailable. Paste the exact reference for this selected revision and try again.',true));}
  finally{if(owns()){busy=false;sync();}}
 },false,true);
 pasted.addEventListener('input',()=>{if(!owns())return;turn++;status.replaceChildren();sync();});
 root.append(text('Paste an exact copied citation for this project revision. Compare stored text only: not a signature, factual verification or current file/website check. No external lookup or save.',true),pasted,check,status);
 return root;
}
