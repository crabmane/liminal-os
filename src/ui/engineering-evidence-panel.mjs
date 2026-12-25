// Existing project/check records only. No check, Git operation or approval
// occurs here; the Engineering Lab retains its explicit execution controls.
const outcomes={'not-run':'Not run','record-invalid':'Invalid saved run',running:'Running',passed:'Recorded pass',failed:'Recorded failure',timeout:'Timed out',cancelled:'Stopped',error:'Could not run',interrupted:'Interrupted'};
const dates=v=>v===null?'Not recorded':new Date(v).toISOString();
const config={'unknown':'Definition relationship unknown','changed-since-run':'Definition changed since recorded run','recorded-definition-looks-unchanged':'Recorded command/name match; definition and source not independently verified'};
export function engineeringEvidencePanel({call,say,open,node,button,row,text,box,isCurrent=()=>true}){
  const section=node('section',null,{'aria-label':'Engineering Evidence'}),body=node('div');
  const load=button('Open Engineering Evidence',async()=>{
    load.disabled=true;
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
    const inventoryButton=button('Read safe workspace inventory',async()=>{
      if(busy||!active())return;
      const selected=project.value,epoch=++inventoryEpoch,current=()=>active()&&inventoryEpoch===epoch&&project.value===selected;
      busy=true;inventoryButton.disabled=true;load.disabled=true;refresh.disabled=true;project.disabled=true;
      inventory.replaceChildren(text('Reading bounded metadata only…',true));
      try{
        const r=await call('harnessWorkspaceInventory',v.worldId,v.scope,selected);
        if(!current())return;
        if(r?.version!==1||r.worldId!==v.worldId||r.scope!==v.scope||r.projectId!==selected||!Array.isArray(r.entries)||r.entries.length>200||
          !['omitted','truncated','depthLimited'].every(k=>typeof r[k]==='boolean'))throw Error('Invalid inventory.');
        const seen=new Set(),safeName=n=>/^[A-Za-z0-9][A-Za-z0-9_. -]{0,79}$/.test(n)&&!/[ .]$/.test(n)&&!/(secret|credential|password|passwd|token|private|auth|key|env|config|backup|wallet|cookie|session|node_modules|cache|vendor|dist|build)/i.test(n);
        for(const entry of r.entries){
          if(!entry||Object.keys(entry).length!==3||typeof entry.path!=='string'||entry.path.length>161||seen.has(entry.path)||
            entry.path.split('/').length>2||!entry.path.split('/').every(safeName)||
            !(entry.kind==='directory'&&entry.bytes===null||entry.kind==='file'&&Number.isSafeInteger(entry.bytes)&&entry.bytes>=0))throw Error('Invalid inventory.');
          seen.add(entry.path);
        }
        inventory.replaceChildren(text('Selected project · bounded metadata snapshot, not a complete file manager.',true),
          text((r.omitted?'Some entries excluded. ':'')+(r.truncated?'Entry review limit reached; more may exist. ':'')+(r.depthLimited?'Deeper directories not inspected. ':''),true));
        if(!r.entries.length)inventory.append(text('No eligible names found in the reviewed range.',true));
        else for(const entry of r.entries)inventory.append(box(text(entry.path+(entry.kind==='directory'?'/':'')+' · '+(entry.kind==='directory'?'Folder':entry.bytes+' bytes'),true)));
      }catch{if(current())inventory.replaceChildren(text('Safe workspace inventory unavailable. Unsupported platforms, changed paths or mount aliases are refused.',true));}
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
    project.addEventListener('change',()=>{inventoryEpoch++;inventory.replaceChildren(text('Project changed. Read inventory again.',true));report.replaceChildren(text('Project changed. Read evidence again.',true));});
    body.replaceChildren(text(v.omitted?'Project list capped at 100.':'Only the selected opened world is inspected.',true),row(project,refresh),report,node('h3','Workspace shelves · local metadata'),text('Explicit read of eligible visible source, document and asset names, up to 200 examined entries and two levels. Hidden, sensitive-looking, unsupported names, links and special files are omitted. Names may still be private; no file contents are read or displayed. Linux-only safe descriptor inventory; no public share, execution or file mutation.',true),inventoryButton,inventory);
  }
  return section;
}
