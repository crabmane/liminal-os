// Existing project/check records only. No check, Git operation or approval
// occurs here; the Engineering Lab retains its explicit execution controls.
const outcomes={'not-run':'Not run','record-invalid':'Invalid saved run',running:'Running',passed:'Recorded pass',failed:'Recorded failure',timeout:'Timed out',cancelled:'Stopped',error:'Could not run',interrupted:'Interrupted'};
const dates=v=>v===null?'Not recorded':new Date(v).toISOString();
const config={'unknown':'Definition relationship unknown','changed-since-run':'Definition changed since recorded run','recorded-definition-looks-unchanged':'Recorded command/name match; definition and source not independently verified'};
export function engineeringEvidencePanel({call,say,open,node,button,row,text,box,isCurrent=()=>true,registerCleanup=()=>{}}){
  const section=node('section',null,{'aria-label':'Engineering Evidence'}),body=node('div');
  let disposeInventory=()=>{};registerCleanup(()=>disposeInventory());
  const load=button('Open Engineering Evidence',async()=>{
    disposeInventory();load.disabled=true;
    try{const v=await call('harnessEngineeringEvidenceList');if(section.isConnected&&isCurrent())mount(v);}
    catch(e){if(section.isConnected)say(e.message);}
    finally{load.disabled=false;}
  });
  section.append(node('h3','Engineering Department · Evidence board'),
    text('Read-only project handoff. Historical results are not a verified check of current source, a release sign-off or approval to deploy.',true),
    row(load,button('Open Engineering Lab',()=>open('lab'))),body);
  function mount(v){
    if(v.reason){body.replaceChildren(text(v.reason,true));return;}
    if(!v.projects.length){body.replaceChildren(text('No projects in this opened world.',true));return;}
    const project=node('select',null,{'aria-label':'Engineering evidence project'}),report=node('div',null,{role:'status','aria-live':'polite'});
    for(const [i,p] of v.projects.entries())project.append(node('option',p.name,{value:p.id,selected:i===0}));
    let busy=false,inventoryEpoch=0;
    const active=()=>section.isConnected&&isCurrent()&&body.contains(project);
    const inventory=node('div',null,{'role':'status','aria-live':'polite'});
    const previewView=node('div',null,{'aria-label':'Selected literal text preview','role':'status'});
    let previewTicket=null,pendingTicket=null,previewButtons=[],previewTimer=null,memoryDraft=null;
    const opaque=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x);
    const cancel=id=>{if(opaque(id))try{void Promise.resolve(call('harnessWorkspacePreviewCancel',v.worldId,v.scope,id)).catch(()=>{});}catch{}};
    const scrub=el=>{for(const child of [...el.querySelectorAll('*')].reverse())child.textContent='';el.replaceChildren();};
    function clearPreview(){
      inventoryEpoch++;clearTimeout(previewTimer);previewTimer=null;
      const d=memoryDraft,ids=new Set([previewTicket,pendingTicket,d?.ticket]);previewTicket=pendingTicket=null;memoryDraft=null;
      if(d){d.phase='retired';d.ticket=d.receipt=d.body=d.sourceSha256=d.bodySha256=d.path=null;
        if(d.button)d.button.disabled=true;if(d.saveButton)d.saveButton.disabled=true;}
      for(const id of ids)cancel(id);for(const b of previewButtons){b.disabled=true;b.textContent='';b.remove();}previewButtons=[];
      scrub(previewView);previewView.replaceChildren(text('Literal text preview cleared. Read a fresh inventory for another eligible file.',true));
    }
    disposeInventory=()=>{clearPreview();scrub(inventory);};
    const clearButton=button('Clear text preview',clearPreview);
    const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
    const setBusy=value=>{busy=value;inventoryButton.disabled=value;load.disabled=value;refresh.disabled=value;project.disabled=value;};
    async function reviewMemory(d,epoch,control){
      const current=()=>active()&&inventoryEpoch===epoch&&memoryDraft===d&&project.value===d.projectId&&d.button===control&&control.isConnected&&previewView.contains(control);
      if(busy||d.phase!=='previewed'||control.disabled||!current())return;
      d.phase='reviewing';setBusy(true);control.disabled=true;
      try{
        const r=await call('harnessWorkspaceMemoryReview',v.worldId,v.scope,d.ticket);
        if(!current())return;
        if(r?.worldId!==v.worldId||r.scope!==v.scope||r.projectId!==d.projectId||r.saveTicket!==d.ticket||!opaque(r.receipt)||r.path!==d.path||r.bytes!==d.bytes||
          r.sourceSha256!==d.sourceSha256||!hash(r.bodySha256)||r.body!==d.body||r.normalized!==true||typeof r.title!=='string'||!r.title.trim()||r.title.length>120||/[\p{Cc}\p{Cf}]/u.test(r.title))throw Error('Invalid Memory review.');
        d.receipt=r.receipt;d.bodySha256=r.bodySha256;d.phase='reviewed';
        const review=node('section',null,{'aria-label':'Confirm reviewed document Memory save'});
        const receipt=r.receipt,saveControl=button('Save reviewed text to project Memory',()=>saveMemory(d,epoch,saveControl,receipt));
        d.saveButton=saveControl;
        review.append(text('Review exact local project Memory record. Save rechecks the original file without modifying it; the saved body uses LF and trims outer whitespace. This saved Memory record is owner-only Archive text, excluded from agent recall; that does not change access to the original workspace file. Independently authorized workspace tools or user copies and ordinary ingestion may still read or share its text. This is not content-wide data-loss prevention or verification of factual claims.',true),
          text('Title: '+r.title,true),text('Original file SHA-256: '+r.sourceSha256,true),text('Saved body SHA-256: '+r.bodySha256,true),
          node('pre',r.body,{tabindex:0,'aria-label':'Exact reviewed Memory body'}),
          saveControl);
        previewView.append(review);
      }catch{if(current()){clearPreview();previewView.replaceChildren(text('Memory review unavailable. Read and preview again.',true));}}
      finally{setBusy(false);}
    }
    async function saveMemory(d,epoch,control,receipt){
      const current=()=>active()&&inventoryEpoch===epoch&&memoryDraft===d&&project.value===d.projectId&&d.saveButton===control&&control.isConnected&&previewView.contains(control);
      if(busy||d.phase!=='reviewed'||!opaque(receipt)||d.receipt!==receipt||control.disabled||!current())return;
      d.receipt=null;d.phase='saving';setBusy(true);control.disabled=true;
      try{
        const r=await call('harnessWorkspaceMemorySave',v.worldId,v.scope,{saveTicket:d.ticket,receipt});
        if(!current())return;
        if(r?.worldId!==v.worldId||r.scope!==v.scope||r.projectId!==d.projectId||r.saveTicket!==d.ticket||r.status!=='saved'||!opaque(r.memoryId)||r.version!==1||r.sourceSha256!==d.sourceSha256||r.bodySha256!==d.bodySha256)throw Error('Memory save outcome unavailable.');
        clearPreview();previewView.replaceChildren(text('Saved one reviewed document to the selected project Memory Archive. Receipt '+r.memoryId+' · version 1. Saved record excluded from agent recall; original workspace file permissions are unchanged. No external action.',true));
      }catch{if(current()){clearPreview();previewView.replaceChildren(text('Memory save not confirmed. Source or scope may have changed. Check the project Archive before trying again.',true));}}
      finally{setBusy(false);}
    }
    async function preview(entry,index,selected,id,creationEpoch,control){
      if(busy||!active()||project.value!==selected||previewTicket!==id||!opaque(id)||inventoryEpoch!==creationEpoch||control.disabled||!control.isConnected||!inventory.contains(control)||!previewButtons.includes(control))return;
      const epoch=++inventoryEpoch,current=()=>active()&&inventoryEpoch===epoch&&project.value===selected;
      previewTicket=null;pendingTicket=id;busy=true;for(const b of previewButtons)b.disabled=true;inventoryButton.disabled=true;load.disabled=true;refresh.disabled=true;project.disabled=true;
      previewView.replaceChildren(text('Reading the one selected small local text file…',true));
      try{
        const r=await call('harnessWorkspacePreview',v.worldId,v.scope,{ticket:id,index});
        if(!current())return;
        if(r?.version!==1||r.worldId!==v.worldId||r.scope!==v.scope||r.ticket!==id||r.projectId!==selected||r.index!==index||r.path!==entry.path||r.bytes!==entry.bytes||
          typeof r.text!=='string'||r.text.length>32768||new TextEncoder().encode(r.text).byteLength!==r.bytes||!hash(r.sourceSha256)||!(r.saveTicket===null||opaque(r.saveTicket))||
          /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(r.text)||/\r(?!\n)/.test(r.text))throw Error('Invalid literal preview.');
        previewView.replaceChildren(text('One selected local file · '+entry.path+' · untrusted literal text only. Nothing is executed, sent, saved or interpreted.',true),
          node('pre',r.text,{tabindex:0,'aria-label':'Literal file text'}));
        const body=r.text.replace(/\r\n/g,'\n').trim();
        if(r.saveTicket!==null){
          if(!body||body.length>8000){cancel(r.saveTicket);throw Error('Invalid Memory save eligibility.');}
          const d={ticket:r.saveTicket,projectId:selected,path:r.path,bytes:r.bytes,sourceSha256:r.sourceSha256,body,phase:'previewed',button:null,saveButton:null};
          const b=button('Review saving this text to project Memory',()=>reviewMemory(d,epoch,b));d.button=b;memoryDraft=d;
          previewView.append(text('Optional owner-only local Memory save: review the normalized body, then separately save within 30 seconds of preview.',true),b);
        }
        previewTimer=setTimeout(()=>{if(current())clearPreview();},30000);previewTimer?.unref?.();
      }catch{cancel(id);if(current()){clearPreview();previewView.replaceChildren(text('Selected text preview unavailable. Read a fresh inventory; changed, sensitive-looking or invalid text is refused.',true));}}
      finally{if(pendingTicket===id)pendingTicket=null;busy=false;inventoryButton.disabled=false;load.disabled=false;refresh.disabled=false;project.disabled=false;}
    }
    const inventoryButton=button('Read safe workspace inventory',async()=>{
      if(busy||!active())return;
      clearPreview();const selected=project.value,epoch=++inventoryEpoch,current=()=>active()&&inventoryEpoch===epoch&&project.value===selected;
      busy=true;inventoryButton.disabled=true;load.disabled=true;refresh.disabled=true;project.disabled=true;
      inventory.replaceChildren(text('Reading bounded metadata only…',true));
      let receivedTicket=null;
      try{
        const r=await call('harnessWorkspaceInventory',v.worldId,v.scope,selected);receivedTicket=r?.previewTicket;
        if(!current()){cancel(r?.previewTicket);return;}
        if(r?.version!==1||r.worldId!==v.worldId||r.scope!==v.scope||r.projectId!==selected||!Array.isArray(r.entries)||r.entries.length>200||
          !['omitted','truncated','depthLimited'].every(k=>typeof r[k]==='boolean'))throw Error('Invalid inventory.');
        const seen=new Set(),safeName=n=>/^[A-Za-z0-9][A-Za-z0-9_. -]{0,79}$/.test(n)&&!/[ .]$/.test(n)&&!/(secret|credential|password|passwd|token|private|auth|key|env|config|backup|wallet|cookie|session|node_modules|cache|vendor|dist|build)/i.test(n);
        for(const entry of r.entries){
          if(!entry||Object.keys(entry).length!==3||typeof entry.path!=='string'||entry.path.length>161||seen.has(entry.path)||
            entry.path.split('/').length>2||!entry.path.split('/').every(safeName)||
            !(entry.kind==='directory'&&entry.bytes===null||entry.kind==='file'&&Number.isSafeInteger(entry.bytes)&&entry.bytes>=0))throw Error('Invalid inventory.');
          seen.add(entry.path);
        }
        if(!Array.isArray(r.previewable)||r.previewable.length>16||new Set(r.previewable).size!==r.previewable.length||
          (r.previewable.length?!opaque(r.previewTicket):r.previewTicket!==null)||
          r.previewable.some(i=>!Number.isInteger(i)||i<0||i>=r.entries.length||r.entries[i].kind!=='file'||r.entries[i].bytes>32768||!/[.](md|txt)$/i.test(r.entries[i].path))) {cancel(r.previewTicket);throw Error('Invalid preview choices.');}
        previewTicket=r.previewTicket;
        inventory.replaceChildren(text('Selected project · bounded metadata snapshot, not a complete file manager.',true),
          text((r.omitted?'Some entries excluded. ':'')+(r.truncated?'Entry review limit reached; more may exist. ':'')+(r.depthLimited?'Deeper directories not inspected. ':''),true));
        if(!r.entries.length)inventory.append(text('No eligible names found in the reviewed range.',true));
        else for(const [index,entry] of r.entries.entries()){
          const card=box(text(entry.path+(entry.kind==='directory'?'/':'')+' · '+(entry.kind==='directory'?'Folder':entry.bytes+' bytes'),true));
          if(r.previewable.includes(index)){const b=button('Preview '+entry.path+' as text',()=>preview(entry,index,selected,r.previewTicket,epoch,b));previewButtons.push(b);card.append(b);}
          inventory.append(card);
        }
        previewView.replaceChildren(text(r.previewable.length?'Optional: explicitly preview one eligible small text/Markdown file within 30 seconds. Local text may still be private.':'No eligible text preview in this snapshot.',true));
      }catch{cancel(receivedTicket);if(current())inventory.replaceChildren(text('Safe workspace inventory unavailable. Unsupported platforms, changed paths or mount aliases are refused.',true));}
      finally{busy=false;inventoryButton.disabled=false;load.disabled=false;refresh.disabled=false;project.disabled=false;}
    });
    const refresh=button('Read recorded engineering evidence',async()=>{
      if(busy||!active())return;busy=true;refresh.disabled=true;inventoryButton.disabled=true;load.disabled=true;project.disabled=true;
      report.replaceChildren(text('Reading stored evidence…',true));
      try{
        const r=await call('harnessEngineeringEvidence',v.worldId,v.scope,project.value);
        if(!active())return;
        const cards=r.checks.map(c=>box(node('strong',c.name),text(outcomes[c.outcome]??'Unknown',true),
          text(config[c.configuration]??config.unknown,true),
          text('Started: '+dates(c.startedAt)+' · Finished: '+dates(c.finishedAt)+(c.by?' · By '+c.by:'')+(c.exitCode!==null?' · Exit '+c.exitCode:''),true)));
        report.replaceChildren(node('h4',r.project.name),text('Recorded task statuses: '+Object.entries(r.counts).map(([k,n])=>k+': '+n).join(' · ')),
          text('Pending tool approvals: '+r.pendingApprovals),
          text('Current source revision: unverified. Release readiness: not established.',true),
          text((r.omitted?'Current check list capped. ':'')+(r.invalid?r.invalid+' invalid checks omitted. ':''),true),
          ...(cards.length?cards:[text('No current named checks.',true)]));
      }catch(e){if(active())report.replaceChildren(text(e.message,true));}
      finally{busy=false;refresh.disabled=false;inventoryButton.disabled=false;load.disabled=false;project.disabled=false;}
    });
    project.addEventListener('change',()=>{clearPreview();inventory.replaceChildren(text('Project changed. Read inventory again.',true));report.replaceChildren(text('Project changed. Read evidence again.',true));});
    body.replaceChildren(text(v.omitted?'Project list capped at 100.':'Only the selected opened world is inspected.',true),row(project,refresh),report,node('h3','Workspace shelves · local metadata'),text('Explicit read of eligible visible source, document and asset names, up to 200 examined entries and two levels. Hidden, sensitive-looking, unsupported names, links and special files are omitted. Names may still be private; the inventory reads no contents. Optionally preview one small eligible text/Markdown file separately. Linux-only safe descriptor inventory; no public share, execution or file mutation.',true),inventoryButton,inventory,clearButton,previewView);
  }
  return section;
}
