// Owner-only plaintext inspection of fixed draft files. No browser or task execution.
export function campaignReviewPanel({call,say,node,button,row,text,box}){
  const section=node('section',null,{'aria-label':'Campaign Draft Review'}),body=node('div');
  const load=button('Open Campaign Draft Review',async()=>{
    load.disabled=true;
    try{const v=await call('harnessCampaignList');if(section.isConnected)mount(v);}
    catch(e){if(section.isConnected)say(e.message);}
    finally{load.disabled=false;}
  });
  section.append(node('h3','Marketing Department · Campaign Draft Review'),
    text('Inspect actual local project drafts. Plain text only; no link, HTML or script execution. File names alone establish neither authorship nor research accuracy. A decision records review of exact bytes, not workflow approval or permission to publish.',true),load,body);
  function mount(v){
    if(v.reason){body.replaceChildren(text(v.reason,true));return;}
    if(!v.projects.length){body.replaceChildren(text('No existing project in this world. Create one from Command Mode first.',true));return;}
    const project=node('select',null,{'aria-label':'Draft project'}),file=node('select',null,{'aria-label':'Draft filename'});
    for(const [i,p] of v.projects.entries())project.append(node('option',p.name,{value:p.id,selected:i===0}));
    for(const [i,f] of v.files.entries())file.append(node('option',f,{value:f,selected:i===0}));
    const label=(s,x)=>{const l=node('label');l.append(node('span',s),x);return l;};
    const output=node('div',null,{role:'status','aria-live':'polite'}),content=node('div');
    let busy=false,previewed=null;
    const current=()=>section.isConnected&&body.contains(project);
    const lock=b=>{busy=b;load.disabled=b;project.disabled=b;file.disabled=b;inspect.disabled=b;for(const x of content.querySelectorAll('button'))x.disabled=b;};
    const clear=()=>{previewed=null;content.replaceChildren();output.replaceChildren();};
    const inspect=button('Inspect selected draft',async()=>{
      if(busy||!current())return;
      clear();lock(true);
      try{
        const p=await call('harnessCampaignPreview',v.worldId,v.scope,{projectId:project.value,file:file.value});
        if(!current())return;
        previewed=p;
        output.replaceChildren(text('Actual file bytes read: '+p.bytes+' · SHA-256 '+p.sha256),
          text(p.previous?(p.previous.current?'Saved draft-only decision for these bytes: '+p.previous.decision:'Previous review is stale: the file has different bytes.'):'No saved review decision. File provenance and contents are unverified.',true));
        const literal=node('pre',p.text,{tabindex:0,'aria-label':'Draft file contents',style:'white-space:pre-wrap;overflow-wrap:anywhere;max-height:24rem;overflow:auto'});
        content.replaceChildren(literal,row(button('Accept these bytes for draft only',()=>save('accepted-for-draft'),true),button('Request revisions to these bytes',()=>save('revisions-requested'))));
      }catch(e){if(current())output.replaceChildren(text(e.message,true));}
      finally{lock(false);}
    });
    async function save(decision){
      if(busy||!current()||!previewed)return;
      const p=previewed;lock(true);
      try{
        const r=await call('harnessCampaignReview',v.worldId,v.scope,{ticket:p.ticket,decision});
        if(current()){
          clear();
          output.replaceChildren(text('Saved '+r.decision+' for SHA-256 '+r.sha256+'. Inspect again to verify the current file. No task approval, agent work, or publication occurred.',true));
        }
      }catch(e){
        if(current()){clear();output.replaceChildren(text(e.message,true));}
      }finally{lock(false);}
    }
    project.addEventListener('change',clear);file.addEventListener('change',clear);
    body.replaceChildren(text((v.omitted?'Project list capped at 100. ':'')+'Only research.md, campaign.md and review.md in the selected project are supported. Missing, linked, unsafe or oversized files cannot be reviewed. Review markers are removed on backup restoration because workspace files are excluded.',true),
      label('Draft project',project),label('Draft filename',file),inspect,output,content);
  }
  return section;
}
