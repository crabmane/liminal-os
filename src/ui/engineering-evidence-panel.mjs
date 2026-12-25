// Existing project/check records only. No check, Git operation or approval
// occurs here; the Engineering Lab retains its explicit execution controls.
const outcomes={'not-run':'Not run','record-invalid':'Invalid saved run',running:'Running',passed:'Recorded pass',failed:'Recorded failure',timeout:'Timed out',cancelled:'Stopped',error:'Could not run',interrupted:'Interrupted'};
const dates=v=>v===null?'Not recorded':new Date(v).toISOString();
const config={'unknown':'Definition relationship unknown','changed-since-run':'Definition changed since recorded run','recorded-definition-looks-unchanged':'Recorded command/name match; definition and source not independently verified'};
export function engineeringEvidencePanel({call,say,open,node,button,row,text,box}){
  const section=node('section',null,{'aria-label':'Engineering Evidence'}),body=node('div');
  const load=button('Open Engineering Evidence',async()=>{
    load.disabled=true;
    try{const v=await call('harnessEngineeringEvidenceList');if(section.isConnected)mount(v);}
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
    let busy=false;
    const active=()=>section.isConnected&&body.contains(project);
    const refresh=button('Read recorded engineering evidence',async()=>{
      if(busy||!active())return;busy=true;refresh.disabled=true;load.disabled=true;project.disabled=true;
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
      finally{busy=false;refresh.disabled=false;load.disabled=false;project.disabled=false;}
    });
    project.addEventListener('change',()=>report.replaceChildren(text('Project changed. Read evidence again.',true)));
    body.replaceChildren(text(v.omitted?'Project list capped at 100.':'Only the selected opened world is inspected.',true),row(project,refresh),report);
  }
  return section;
}
