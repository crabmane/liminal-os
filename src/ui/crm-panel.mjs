// Sales Floor: the organization's own record of the people and companies it deals with, kept on
// this computer. Everything shown is read from the harness. Nothing on this screen sends anything
// to a contact: a draft is text an agent wrote for you to read, and a "message" entry is your own
// note of something said outside the app.
import { nameAll } from './names.mjs';
const SCRIPTED=' (scripted, not AI)';
const STAGE={lead:'Lead',contacted:'Contacted',qualified:'Qualified',proposal:'Proposal',won:'Won',lost:'Lost'};
const CONSENT={unknown:'not recorded',granted:'granted',refused:'refused'};
const KIND={note:'Note',call:'Call',meeting:'Meeting',message:'Message (said outside the app)',stage:'Stage',consent:'Consent',draft:'Draft'};
// Kept between draws: the open contact, a deletion that waits for a second press, and the filter.
const ui={open:null,confirm:null,stage:'',q:'',away:false};

export async function crmPanel(ctx){
  const {call,act,say,open,node,button,row,text,box}=ctx;
  const book=await call('harnessCrm',{...(ui.stage?{stage:ui.stage}:{}),...(ui.q?{q:ui.q}:{}),...(ui.away?{archived:true}:{})});
  const state=await call('harnessState'), routes=(await call('harnessModels')).routes;
  let shown=null;
  if(ui.open){try{shown=await call('harnessCrmContact',ui.open);}catch{ui.open=null;ui.confirm=null;}}
  const out=node('section',null,{class:'crm'});
  const field=(name,el)=>{const label=node('label');label.append(node('span',name),el);return label;};
  const select=(caption,items,value)=>{
    const s=node('select',null,{'aria-label':caption});
    for(const [v,label] of items)s.append(node('option',label,{value:v,...(v===(value??items[0]?.[0])?{selected:''}:{})}));
    return s;
  };
  const chosen=s=>[...s.querySelectorAll('option')].find(o=>o.selected)?.getAttribute('value')??s.value??'';
  const line=(caption,value,max,extra={})=>{const el=node('input',null,{type:'text',maxlength:String(max),'aria-label':caption,...extra});el.value=value??'';return el;};
  const area=(caption,value,rows=3)=>{const el=node('textarea',null,{rows:String(rows),'aria-label':caption});el.value=value??'';return el;};
  const tick=caption=>node('input',null,{type:'checkbox','aria-label':caption});
  const count=n=>Number(n).toLocaleString('en-US');
  const day=at=>at==null?'':new Date(at).toISOString().slice(0,10);
  // A day the calendar does not have (2027-02-31) is not a date: it is never moved to another day.
  const date=v=>{const s=v.trim();if(s==='')return null;const at=/^\d{4}-\d{2}-\d{2}$/.test(s)?Date.parse(s+'T00:00:00Z'):NaN;return Number.isFinite(at)&&new Date(at).toISOString().slice(0,10)===s?at:NaN;};
  const whole=v=>v.trim()===''?null:/^\d+$/.test(v.trim())?Number(v.trim()):NaN;
  const tags=v=>v.split(/[,;]/).map(x=>x.trim()).filter(Boolean);
  const stages=book.stages.map(s=>[s,STAGE[s]??s]);
  const staff=state.agents, projects=state.projects;
  // An agent with any model off this computer: a draft would send the contact's record there.
  // A setting this build refuses cannot be placed, so it counts as off this computer too: that
  // is the rule the harness applies when the draft is asked.
  const off=new Map(routes.map(r=>[r.agentId,[r.primary,...r.fallbacks].find(p=>p.where!=='here'||p.problem)??null]));
  const s=book.summary;

  out.append(text('Contacts of this organization, kept on this computer. Nothing here sends anything to a contact: a draft is text an agent wrote for you to read, and a “message” entry is your own note of something said outside the app.'),
    text('An agent is given a contact’s record only when you ask it for a draft, and never the e-mail address or the phone number. The draft is filed here and not in shared memory. Consent is your own record of what the person agreed to.',true));
  out.append(node('h3','In the record'),
    text(count(s.total)+(s.total===1?' contact':' contacts')+' · '+count(s.open)+' open · '+count(s.due)+' to follow up now · '+count(s.archived)+' put away'),
    text(book.stages.map(k=>(STAGE[k]??k)+' '+count(s.byStage[k])).join(' · ')+' · consent granted '+count(s.byConsent.granted)+', refused '+count(s.byConsent.refused)+', not recorded '+count(s.byConsent.unknown),true));
  for(const v of s.value)out.append(text('Value in '+(v.currency||'no currency')+': open '+count(v.open)+', won '+count(v.won)+' (your own figures, in whole units)',true));

  const fStage=select('Show stage',[['','Every stage'],...stages],ui.stage), fQ=line('Search contacts',ui.q,100,{placeholder:'name, company, e-mail or tag'});
  out.append(row(field('Stage',fStage),field('Search',fQ),
    button('Apply filter',()=>act(async()=>{ui.stage=chosen(fStage);ui.q=fQ.value.trim();})),
    button(ui.away?'Show contacts in use':'Show contacts put away',()=>act(async()=>{ui.away=!ui.away;ui.open=null;ui.confirm=null;}))));

  out.append(node('h3',(ui.away?'Put away':'Contacts')+' ('+book.contacts.length+(book.total>book.contacts.length?' of '+book.total:'')+')'));
  if(!book.contacts.length)out.append(text(ui.stage||ui.q?'No contact matches the filter.':ui.away?'None put away.':'None yet. Add one below.',true));
  // Two contacts may share a name. Each keeps a control name of its own.
  const named=nameAll(book.contacts,{label:c=>c.name,made:c=>c.createdAt,reserved:['new contact']});
  for(const c of book.contacts){
    const name=named.get(c.id), parts=[node('strong',c.name+(c.company?' · '+c.company:'')),
      text([(STAGE[c.stage]??c.stage),'consent '+CONSENT[c.consent],c.value!=null?count(c.value)+' '+c.currency:'',c.followUpAt?'follow up '+day(c.followUpAt)+(c.due?' (due)':''):'',c.ownerName?'looked after by '+c.ownerName:'',c.tags.length?'tags: '+c.tags.join(', '):''].filter(Boolean).join(' · '),true)];
    if(ui.open!==c.id||!shown){parts.push(row(button('Open '+name,()=>act(async()=>{ui.open=c.id;ui.confirm=null;}))));out.append(box(...parts));continue;}
    const x=shown;
    if(x.email||x.phone)parts.push(text([x.email,x.phone].filter(Boolean).join(' · ')));
    if(x.consentNote)parts.push(text('Consent note: '+x.consentNote,true));
    if(x.notes){const pre=node('pre',null,{class:'crm-text'});pre.textContent=x.notes;parts.push(pre);}

    if(!x.archivedAt){
      const to=select('Stage for '+name,stages,x.stage);
      parts.push(row(field('Stage',to),button('Move '+name,()=>act(async()=>{const y=await call('harnessCrmMove',x.id,chosen(to),x.revision);say(y.name+' is now '+(STAGE[y.stage]??y.stage).toLowerCase()+'.');}))));
    }
    const cs=select('Consent for '+name,book.consents.map(k=>[k,CONSENT[k]]),x.consent), cn=line('Consent note for '+name,x.consentNote,book.limits.note,{placeholder:'how and when they said so'});
    parts.push(row(field('Consent to be contacted',cs),field('Note',cn),button('Record consent for '+name,()=>act(async()=>{
      const y=await call('harnessCrmConsent',x.id,{state:chosen(cs),note:cn.value},x.revision);say('Consent recorded as '+CONSENT[y.consent]+'. Nothing was sent.');}))));

    const e={name:line('Name of '+name,x.name,book.limits.name),company:line('Company of '+name,x.company,book.limits.company),email:line('E-mail address of '+name,x.email,book.limits.email),
      phone:line('Phone number of '+name,x.phone,book.limits.phone),value:line('Value of '+name,x.value==null?'':String(x.value),13,{inputmode:'numeric'}),currency:line('Currency of '+name,x.currency,3,{placeholder:'EUR'}),
      tags:line('Tags of '+name,x.tags.join('; '),400),follow:line('Follow-up date of '+name,day(x.followUpAt),10,{placeholder:'YYYY-MM-DD'}),
      owner:select('Looked after by, for '+name,[['','No one'],...staff.map(a=>[a.id,a.name]),...(x.ownerAgentId&&!staff.some(a=>a.id===x.ownerAgentId)?[[x.ownerAgentId,(x.ownerName??'an agent')+' (no longer on staff)']]:[])],x.ownerAgentId??''),notes:area('Notes on '+name,x.notes,4)};
    const edit=node('details',null,{class:'crm-edit'});
    edit.append(node('summary','Change the record'),box(field('Name',e.name),field('Company',e.company),field('E-mail address',e.email),field('Phone number',e.phone),
      field('Value, a whole number',e.value),field('Currency',e.currency),field('Tags, separated by ;',e.tags),field('Follow up on',e.follow),field('Looked after by',e.owner),field('Notes',e.notes),
      row(button('Save '+name,()=>act(async()=>{
        const y=await call('harnessCrmUpdate',x.id,{name:e.name.value,company:e.company.value,email:e.email.value,phone:e.phone.value,value:whole(e.value.value),currency:e.currency.value.trim().toUpperCase(),
          tags:tags(e.tags.value),followUpAt:date(e.follow.value),ownerAgentId:chosen(e.owner)||null,notes:e.notes.value},x.revision);
        say(y.revision===x.revision?'Nothing changed.':'Saved '+y.name+'.');
      }),true))));
    parts.push(edit);

    if(!x.archivedAt){
      const lk=select('Kind of entry for '+name,book.logs.map(k=>[k,KIND[k]]),'note'), lb=area('Entry for '+name,'');
      const log=node('details',null,{class:'crm-log'});
      log.append(node('summary','Add to the history'),box(field('Kind',lk),field('What happened',lb),row(button('Add entry for '+name,()=>act(async()=>{await call('harnessCrmLog',x.id,{kind:chosen(lk),body:lb.value});say('Entry added. Nothing was sent.');}),true))));
      parts.push(log);

      const draft=node('details',null,{class:'crm-draft'});
      if(x.consent==='refused')draft.append(node('summary','Ask an agent for a draft'),text('This contact refused to be contacted. No draft is written.',true));
      else if(!staff.length||!projects.length)draft.append(node('summary','Ask an agent for a draft'),text('A draft is a task: it needs an agent on staff and a project to belong to.',true));
      else{
        const da=select('Agent for the draft for '+name,staff.map(a=>[a.id,a.name+(a.scripted?SCRIPTED:'')+(!off.get(a.id)?'':off.get(a.id).problem?' (a model setting this build refuses)':' (a model off this computer)')])), dp=select('Project for the draft for '+name,projects.map(p=>[p.id,p.name]));
        const dq=area('Request for the draft for '+name,''), allow=tick('Allow this contact’s record to be sent off this computer for this draft');
        const warn=text('',true);
        const tell=()=>{const p=off.get(chosen(da));warn.textContent=!p?'This agent’s models run on this computer.':p.problem?'This agent has a model setting this build refuses, so where it runs cannot be told. Fix it in the Model Lab, or tick the box to allow a model off this computer for this one request.':'This agent has a model '+p.place+' ('+p.label+'). The record would be sent there. Tick the box to allow it for this one request.';allow.disabled=!p;if(!p)allow.checked=false;};
        da.addEventListener('change',tell);tell();
        draft.append(node('summary','Ask an agent for a draft'),box(
          text('The agent is handed the name, company, stage, consent, notes and the newest entries: not the e-mail address or the phone number. Its report is filed in this history. '+(x.consent==='granted'?'':'Consent is not recorded for this contact; the draft says so.'),true),
          field('Agent',da),field('Project',dp),field('What the draft is for',dq),warn,field('Allow off this computer',allow),
          row(button('Ask for a draft for '+name,()=>act(async()=>{
            const r=await call('harnessCrmDraft',x.id,{agentId:chosen(da),projectId:chosen(dp),ask:dq.value,...(allow.checked?{allowOffDevice:true}:{})});
            say('Asked. The draft is filed here when the task ends. Nothing is sent to the contact.');void r;
          }),true))));
      }
      parts.push(draft);
    }

    parts.push(node('h4','History ('+x.entryCount+')'));
    if(!x.entries.length)parts.push(text('Nothing yet.',true));
    const list=node('ol',null,{class:'crm-history'});
    for(const h of x.entries){
      const li=node('li');
      li.append(node('strong',day(h.at)+' · '+(KIND[h.kind]??h.kind)+(h.kind==='draft'?' by '+(h.agentName??'an agent')+(h.scripted?SCRIPTED:'')+' · task '+(h.taskStatus??'no longer on record'):'')));
      if(h.body){const pre=node('pre',null,{class:'crm-text'});pre.textContent=h.body;li.append(pre);}
      else if(h.kind==='draft')li.append(text(h.taskStatus==='approval'?'Not written yet: the task waits for your approval.':['queued','running','waiting'].includes(h.taskStatus)?'Not written yet: the task is '+h.taskStatus+'.':'The task ended without a report.',true));
      list.append(li);
    }
    if(x.entries.length)parts.push(list);
    if(x.entryCount>x.entries.length)parts.push(text('The newest '+x.entries.length+' are shown.',true));

    parts.push(row(button('Close '+name,()=>act(async()=>{ui.open=null;ui.confirm=null;})),
      x.archivedAt?button('Bring back '+name,()=>act(async()=>{await call('harnessCrmRestore',x.id,x.revision);ui.open=null;say('Back in use.');}))
        :button('Put away '+name,()=>act(async()=>{await call('harnessCrmArchive',x.id,x.revision);ui.open=null;say('Put away. Nothing was deleted.');})),
      ...(ui.confirm===x.id
        ?[button('Delete '+name+' and its history for good',()=>act(async()=>{
            const r=await call('harnessCrmRemove',x.id,x.revision);ui.open=null;ui.confirm=null;
            say('Deleted.'+(r.cancelled.length?' '+r.cancelled.length+(r.cancelled.length===1?' task for it that had not ended was':' tasks for it that had not ended were')+' cancelled.':'')+(r.tasks.length?' '+r.tasks.length+(r.tasks.length===1?' task written for it keeps':' tasks written for it keep')+' its own record in Command Mode.':''));})),
          button('Keep '+name,()=>act(async()=>{ui.confirm=null;}))]
        :[button('Delete '+name,()=>act(async()=>{ui.confirm=x.id;}))])));
    out.append(box(...parts));
  }

  const n={name:line('New contact name','',book.limits.name),company:line('New contact company','',book.limits.company),email:line('New contact e-mail address','',book.limits.email),
    phone:line('New contact phone number','',book.limits.phone),stage:select('New contact stage',stages,'lead'),consent:select('New contact consent',book.consents.map(k=>[k,CONSENT[k]]),'unknown'),
    note:line('New contact consent note','',book.limits.note),value:line('New contact value','',13,{inputmode:'numeric'}),currency:line('New contact currency','',3,{placeholder:'EUR'}),
    tags:line('New contact tags','',400),follow:line('New contact follow-up date','',10,{placeholder:'YYYY-MM-DD'}),notes:area('New contact notes','',3)};
  const adder=node('details',null,{class:'crm-add'});
  adder.open=!book.contacts.length&&!ui.away&&!ui.stage&&!ui.q;
  adder.append(node('summary','Add a contact'),box(field('Name',n.name),field('Company',n.company),field('E-mail address',n.email),field('Phone number',n.phone),field('Stage',n.stage),
    field('Consent to be contacted',n.consent),field('Consent note',n.note),field('Value, a whole number',n.value),field('Currency',n.currency),field('Tags, separated by ;',n.tags),field('Follow up on',n.follow),field('Notes',n.notes),
    row(button('Save new contact',()=>act(async()=>{
      const y=await call('harnessCrmAdd',{name:n.name.value,company:n.company.value,email:n.email.value,phone:n.phone.value,stage:chosen(n.stage),consent:chosen(n.consent),consentNote:n.note.value,
        value:whole(n.value.value),currency:n.currency.value.trim().toUpperCase(),tags:tags(n.tags.value),followUpAt:date(n.follow.value),notes:n.notes.value});
      ui.open=y.id;ui.confirm=null;say('Added '+y.name+'.');
    }),true))));
  out.append(adder);

  out.append(node('h3','Files'),text('Contacts as a CSV file of your own. An import adds every row or none, and leaves out a row whose e-mail address is already on file. Up to '+count(book.limits.contacts)+' contacts.',true),
    row(button('Export contacts…',()=>act(async()=>{const r=await call('harnessCrmExport');say(r?r.count+(r.count===1?' contact':' contacts')+' exported.':'Export cancelled.');})),
      button('Import contacts…',()=>act(async()=>{const r=await call('harnessCrmImport');say(r?r.added+' added, '+r.skipped+' left out.'+(r.ignored.length?' Columns not read: '+r.ignored.join(', ')+'.':''):'Import cancelled.');}))));
  out.append(row(button('Command Mode',()=>open('command')),button('Approval Office',()=>open('approvals')),button('Executive Headquarters',()=>open('hq'))));
  return out;
}
