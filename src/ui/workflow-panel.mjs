const drafts=new Map();
export async function workflowPanel({call,act,say,node,button,row,text,box,projectId}){
  const items=node('section');
  items.append(node('h3','Workflows and project notes'));
  if(!projectId){items.append(text('Claim a storefront to use these tools.'));return items;}
  const data=await call('workflowSummary',projectId);
  const saved=drafts.get(projectId)||{id:data.recipes[0]?.id??null,preview:null,result:null,matches:null};
  drafts.set(projectId,saved);
  const name=node('input',null,{'aria-label':'Workflow name',placeholder:'Workflow name',maxlength:90});
  const criterion=node('input',null,{'aria-label':'Review criterion',placeholder:'Review criterion',maxlength:250});
  items.append(text('Build a versioned, offline documentation recipe. It has no shell, model or network access.',true));
  const versions=node('select',null,{'aria-label':'Workflow version'});
  for(const r of data.recipes)versions.append(node('option',r.name+' · v'+r.version,{value:r.id,selected:r.id===saved.id}));
  versions.addEventListener('change',()=>{saved.id=Number(versions.value);saved.preview=null;});
  if(data.recipes.length)items.append(versions);
  const submit=(revision)=>()=>act(async()=>{
    const r=await call('workflowSave',{name:name.value,criterion:criterion.value,previous:revision?saved.id:null});
    saved.id=r.id;saved.preview=null;say('Workflow version saved.');
  });
  items.append(row(name,criterion),row(button('Save new workflow',submit(false)),button('Save revision',submit(true),false,!saved.id)));
  if(saved.id){
    items.append(button('Preview approved scope',()=>act(async()=>{
      saved.preview=await call('workflowDry',projectId,saved.id);
      say('Preview only; no work was started.');
    })));
    if(saved.preview?.project===projectId && saved.preview?.recipe===saved.id){
      const reviewed=saved.preview;
      items.append(box(text(saved.preview.steps.join(' → ')),text('Human review criterion: '+saved.preview.criterion,true),
        button('Approve offline workflow',()=>act(async()=>{
          if(saved.preview!==reviewed||saved.id!==reviewed.recipe)throw Error('Preview this version before approving it.');
          const r=await call('workflowRun',projectId,{id:reviewed.recipe,approved:true});saved.result=r;say('Receipt #'+r.receipt.id+' saved in Outbox.');
        }),true)));
    }
    if(saved.result)items.append(text('Most recent run: #'+saved.result.runId+' · receipt #'+saved.result.receipt.id,true));
  }
  for(const r of data.runs.slice(0,5))items.append(row(button('Replay run #'+r.id,()=>act(async()=>{
    const evidence=await call('workflowReplay',projectId,r.id);saved.replay=evidence;
    say('Read-only replay: no commands or checks were run.');
  }))));
  if(saved.replay)items.append(box(text('Replay #'+saved.replay.run.id+' · '+saved.replay.receipt.status),
    node('pre',saved.replay.receipt.patch||'No patch in this receipt.')));
  items.append(node('h3','Project notes'),text('Search is limited to notes for this project.',true));
  const note=node('textarea',null,{'aria-label':'Project note',maxlength:4000,rows:3});
  const query=node('input',null,{'aria-label':'Search project notes',maxlength:120});
  items.append(note,row(button('Save project note',()=>act(async()=>{await call('workflowNote',projectId,note.value);saved.matches=null;say('Project note saved.');}))),
    row(query,button('Find in this project',()=>act(async()=>{saved.matches=await call('workflowSearch',projectId,query.value);say(saved.matches.length+' matching notes.');}))));
  for(const n of (saved.matches??data.notes).slice(0,10))items.append(box(text(n.text)));
  items.append(node('h3','Studio · local release draft'));
  items.append(text('Paste notes and link a verified documentation receipt. Claims flagged by simple rules still need human review. Nothing is published.',true));
  const source=node('textarea',null,{'aria-label':'Release notes',maxlength:4000,rows:4});
  const evidence=node('input',null,{'aria-label':'Release evidence receipt ID',type:'number',min:1,placeholder:'Receipt ID'});
  items.append(source,row(evidence,button('Approve local release draft',()=>act(async()=>{
    const receiptId=Number(evidence.value);
    saved.release=await call('releaseDraft',projectId,{notes:source.value,receiptId,approved:true});
    say('Local release draft saved.');
  }),true)));
  for(const d of data.drafts.slice(0,4))items.append(row(button('Open draft #'+d.id,()=>act(async()=>{saved.release=await call('releaseRead',projectId,d.id);}))));
  if(saved.release) items.append(box(node('pre',saved.release.markdown),button('Export release draft…',()=>act(async()=>{
    if(await call('releaseExport',projectId,saved.release.id))say('Draft exported.');
  }))));
  return items;
}
