import { SPRITES, CREW_SPRITES } from './sprites.mjs';
import { nameAll, heardAs } from './names.mjs';
const roles=['Coordinator','Builder','Reviewer','Researcher'];
const providers=[['claude','Claude Code'],['codex','Codex']];
const stageNames={queued:'Queued',active:'Active',blocked:'Blocked',review:'Review',done:'Done',handoff:'Hand off'};
export async function staffPanel({call,act,say,projectId,node,button,row,text,box}){
  const out=node('div',null,{class:'staff-desk'});
  out.append(text('The desk records scoped human assignments. It does not launch AI, terminal commands, or background workers.',true));
  const detector=text('CLI discovery has not been checked.',true);
  const diagActions=row();
  out.append(box(node('h3','Local tool discovery'),detector,button('Check for Claude Code and Codex',async()=>{
    try {
      const entries=await call('staffDiscover');
      detector.textContent=entries.map(e=>e.name+': '+(e.diagnostic?'eligible native candidate':e.found?'found on PATH (not run or authenticated)':'not found on PATH')).join(' · ');
      diagActions.replaceChildren(...entries.filter(e=>e.diagnostic).map(e=>button('Review '+e.name+' --version',()=>{
        const command=e.name+' --version';
        diagActions.replaceChildren(text('Run exactly '+command+'? This starts the native tool, but does not connect an account or run a task.',true),
          button('Approve and run '+command,async()=>{
            diagActions.replaceChildren(text('Running the version diagnostic…',true));
            try{
              const result=await call('staffDiagnose',e.name,true);
              diagActions.replaceChildren(text(result.version?e.name+' reports '+result.version+'. No authentication checked.':e.name+' diagnostic: '+result.status+'.',true));
            }catch(err){diagActions.replaceChildren(text('Diagnostic not completed.',true));say(err.message);}
          },true),
          button('Cancel',()=>diagActions.replaceChildren(text('Diagnostic cancelled. Nothing ran.',true))));
      })));
    } catch(e){say(e.message);}
  }),diagActions));
  const preview=node('div');
  function traceSummary(r){
    const provider=r.format==='claude-stream-jsonl'?'Claude Code':'Codex';
    const counts=Object.entries(r.events).map(([event,count])=>event+': '+count).join(' · ');
    const range=r.timestampCount?text(r.firstTimestamp+' to '+r.lastTimestamp+' ('+r.timestampCount+' timestamped records)',true):text('No supported UTC timestamps in this capture.',true);
    const details=[text(provider+' · '+r.totalEvents+' records · '+r.unknownEvents+' unrecognized',true),text(counts),range];
    if(r.format==='claude-stream-jsonl')details.push(text(r.successfulResults+' successful result record(s) · '+r.errorResults+' error result record(s)',true));
    return box(...details);
  }
  out.append(box(node('h3','Supervised CLI transcript import'),text('Choose a local stdout capture to see aggregate counts only. This does not launch or connect to either CLI. Raw prompts, IDs, paths, tool activity and results are not shown or saved.',true),
    row(...providers.map(([id,label])=>button('Approve and preview '+label+' capture…',async()=>{
      try{
        const r=await call('staffImportTranscript',id,true);
        if(!r){say('Transcript selection cancelled.');return;}
        preview.replaceChildren(traceSummary(r));
        say('Read-only transcript summary loaded. It has not been attached.');
      }catch(e){say(e.message);}
    }))),preview));
  if(!projectId){out.append(text('Claim a storefront to set up its staff desk.'));return out;}
  const {profiles,sessions,receipts=[]}=await call('staffSummary',projectId);
  const names=new Map(profiles.map(p=>[p.id,p.label]));
  const action=(name,build)=>act(async()=>{await call(name,projectId,build());});
  const field=(caption,control)=>{const el=node('label');el.append(node('span',caption),control);return el;};
  const select=(entries)=>{const s=node('select');for(const [id,label,disabled] of entries){s.append(node('option',label,{value:id,disabled}));}return s;};
  const input=(placeholder,max)=>node('input',null,{type:'text',placeholder,maxlength:max});
  const name=input('e.g. Stockroom reviewer',44);
  const role=select(roles.map(r=>[r,r]));
  out.append(box(node('h3','Staff profiles'),
    profiles.length?crewList(node,profiles):text('No profiles recorded yet.',true),
    row(field('Profile name',name),field('Role',role)),
    button('Create staff profile',()=>action('staffCreate',()=>({label:name.value,role:role.value})),true)));

  const who=select(profiles.map(p=>[p.id,p.label]));
  const evidenceField=(optional)=>receipts.length
    ? select([...(optional?[['','Keep current evidence']]:[]),...receipts.map(r=>[r.id,'Receipt #'+r.id+(r.status?' · '+r.status:'')])])
    : node('input',null,{type:'number',min:1,max:9007199254740991,placeholder:optional?'Keep current evidence':'Same-project receipt number'});
  const receipt=evidenceField(false);
  const task=input('e.g. Review selected docs change',72);
  const scope=input('e.g. Review patch only; no file edits',240);
  out.append(box(node('h3','Assign a scoped session'),
    !profiles.length?text('Create a profile before assigning a session.',true):text('Use a real receipt from this storefront. The session records the work boundary.',true),
    row(field('Assigned to',who),field('Evidence receipt',receipt)),
    row(field('Task title',task),field('Scope',scope)),
    button('Assign session',()=>action('staffAssign',()=>({staff:who.value,title:task.value,scope:scope.value,receipt:Number(receipt.value)})),true,!profiles.length)));
  if(!sessions.length){out.append(text('No sessions assigned. Run Arcade QA to create evidence, then assign work.',true));return out;}
  // Sessions may share a title, and each has the same controls, so they are heard with a title of its own.
  const titles=nameAll(sessions);
  for(const s of sessions){
    const about=titles.get(s.id), forIt=control=>heardAs(control,(control.getAttribute('aria-label')??control.textContent)+' for '+about);
    const status=text(`${stageNames[s.status]} · ${names.get(s.staff)??'Unknown profile'} · Evidence #${s.receipt}`);
    const section=box(node('h3',s.title),status,text('Scope: '+s.scope,true));
    const details=node('details');
    details.append(forIt(node('summary','Session history ('+s.history.length+(s.history.length===60?' most recent':'')+')')));
    const history=node('ol');
    for(const h of s.history){
      const label=h.kind==='handoff'?'Handoff from '+names.get(h.prior)+' to '+names.get(h.staff):stageNames[h.status]+' · '+names.get(h.staff);
      const when=new Date(h.at).toLocaleString();
      history.append(node('li',when+' · '+label+' · Receipt #'+h.receipt+' · '+h.note));
    }
    details.append(history); section.append(details);
    const traces=node('details');
    traces.append(forIt(node('summary','CLI trace summaries ('+(s.traces?.length??0)+')')),
      text('These are user-selected file summaries, not verified run evidence. Attachment does not change staff status or the Outbox receipt.',true));
    for(const trace of s.traces??[])traces.append(text('Attached '+new Date(trace.at).toLocaleString()+' · Staff history entry #'+trace.revision,true),traceSummary(trace.summary));
    traces.append(row(...providers.map(([id,label])=>forIt(button('Approve and attach '+label+' capture…',()=>act(async()=>{
      const r=await call('staffAttachTranscript',projectId,{session:s.id,expected:s.version},{provider:id,approved:true});
      say(r?'Local trace summary attached. Raw transcript was not saved.':'Transcript selection cancelled.');
    })),false,(s.traces?.length??0)>=12))));
    section.append(traces);
    if(s.status!=='done'){
      const note=input('What changed, or what should the next person do?',240);
      const to=select([...s.next.map(a=>[a,stageNames[a]]),...(profiles.length>1?[['handoff','Hand off']]:[])]);
      const other=select(profiles.filter(p=>p.id!==s.staff).map(p=>[p.id,p.label]));
      const handoffField=field('New assignee (handoff only)',other);
      handoffField.hidden=true;
      to.addEventListener('change',()=>{handoffField.hidden=to.value!=='handoff';});
      const nextReceipt=evidenceField(true);
      for(const [control,caption] of [[to,'Next action'],[other,'New assignee (handoff only)'],[nextReceipt,'Evidence receipt'],[note,'Handoff or status note']])heardAs(control,caption+' for '+about);
      section.append(row(field('Next action',to),handoffField,field('Evidence receipt',nextReceipt)),
        row(field('Handoff or status note',note),forIt(button('Record session update',()=>action('staffTransition',()=>({
          session:s.id,expected:s.version,next:to.value,note:note.value,staff:to.value==='handoff'?other.value:null,
          receipt:nextReceipt.value?Number(nextReceipt.value):null
        }))))));
    }
    out.append(section);
  }
  return out;
}

// A small pixel portrait per profile, the same figure that stands at its post in the mall.
// Drawn on a canvas so the panel never builds markup from data.
// role picks a Staff Tower sprite; built is a ready sprite (a Dream Colony avatar) and wins.
export function avatar(document,role,built=null){
  const sprite=built??SPRITES[CREW_SPRITES[role]??'coordinator'], icon=document.createElement('canvas');
  icon.width=28;icon.height=sprite.rows.length*2;icon.setAttribute('aria-hidden','true');icon.setAttribute('class','crew-avatar');
  const ctx=icon.getContext?.('2d');
  if(ctx)sprite.rows.forEach((row,y)=>[...row].forEach((glyph,x)=>{
    const fill=sprite.colors[glyph];
    if(fill){ctx.fillStyle=fill;ctx.fillRect(x*2,y*2,2,2);}
  }));
  return icon;
}
function crewList(node,profiles){
  const list=node('ul',null,{class:'crew-list'});
  for(const p of profiles){const item=node('li');item.append(avatar(list.ownerDocument,p.role),node('span',p.label+' · '+p.role));list.append(item);}
  return list;
}
