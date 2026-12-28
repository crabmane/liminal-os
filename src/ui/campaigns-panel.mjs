// Campaign Desk: marketing campaigns and their pieces, read from the harness. Nothing on this
// screen publishes: a piece goes draft, review, approved, and "published" is your own record that
// you put it out. Your approval is for the exact wording; an agent's draft is a proposal.
import { nameAll } from './names.mjs';
const KIND={post:'Post',email:'E-mail',article:'Article',ad:'Advertisement',page:'Page',other:'Other'};
const STATE={draft:'Draft',review:'In review',approved:'Approved',published:'Published by you'};
const RUN={planned:'Planned',running:'Running',finished:'Finished'};
// Kept between draws: the open campaign, the piece being reworded, a removal waiting for a second press.
const ui={open:null,edit:null,confirm:null};

export async function campaignsPanel(ctx){
  const {call,act,say,open,node,button,row,text,box}=ctx;
  const desk=await call('harnessCampaigns'), state=await call('harnessState');
  let shown=null;
  if(ui.open){try{shown=await call('harnessCampaign',ui.open);}catch{ui.open=null;ui.edit=null;ui.confirm=null;}}
  const out=node('section',null,{class:'campaigns'});
  const field=(name,el)=>{const label=node('label');label.append(node('span',name),el);return label;};
  const select=(caption,items,value)=>{
    const s=node('select',null,{'aria-label':caption});
    for(const [v,label] of items)s.append(node('option',label,{value:v,...(v===(value??items[0]?.[0])?{selected:''}:{})}));
    return s;
  };
  const chosen=s=>[...s.querySelectorAll('option')].find(o=>o.selected)?.getAttribute('value')??s.value??'';
  const line=(caption,value,max,extra={})=>{const el=node('input',null,{type:'text',maxlength:String(max),'aria-label':caption,...extra});el.value=value??'';return el;};
  const area=(caption,value,rows=4)=>{const el=node('textarea',null,{rows:String(rows),'aria-label':caption});el.value=value??'';return el;};
  const day=at=>at==null?'':new Date(at).toISOString().slice(0,10);
  // A day the calendar does not have (2027-02-31) is not a date: it is never moved to another day.
  const date=v=>{const s=v.trim();if(s==='')return null;const at=/^\d{4}-\d{2}-\d{2}$/.test(s)?Date.parse(s+'T00:00:00Z'):NaN;return Number.isFinite(at)&&new Date(at).toISOString().slice(0,10)===s?at:NaN;};
  const kinds=desk.kinds.map(k=>[k,KIND[k]??k]);

  out.append(text('What the organization means to say, where and when. Nothing here publishes, mails or buys an advertisement: “published” is your own record that you put a piece out.'),
    text('Your approval is for the exact title and text. New wording after it goes back to draft. An agent’s draft is a proposal you use or drop; it approves nothing.',true));

  out.append(node('h3','Campaigns ('+desk.campaigns.length+')'));
  if(!desk.campaigns.length)out.append(text('None yet. Plan one below.',true));
  const named=nameAll(desk.campaigns,{label:c=>c.name,made:c=>c.createdAt,reserved:['new campaign','new piece']});
  for(const c of desk.campaigns){
    const name=named.get(c.id), parts=[node('strong',c.name),
      text([RUN[c.run],c.projectName?'project '+c.projectName:'',c.startsOn||c.endsOn?'from '+(day(c.startsOn)||'no day')+' to '+(day(c.endsOn)||'no day'):'',
        c.pieces+(c.pieces===1?' piece':' pieces')+(c.pieces?': '+desk.states.filter(s=>c.counts[s]).map(s=>STATE[s].toLowerCase()+' '+c.counts[s]).join(', '):'')].filter(Boolean).join(' · '),true)];
    if(ui.open!==c.id||!shown){parts.push(row(button('Open '+name,()=>act(async()=>{ui.open=c.id;ui.edit=null;ui.confirm=null;}))));out.append(box(...parts));continue;}
    const x=shown;
    if(x.goal)parts.push(text('Goal: '+x.goal));
    if(x.audience)parts.push(text('Audience: '+x.audience,true));
    const run=select('State of '+name,desk.runs.map(k=>[k,RUN[k]]),x.run);
    parts.push(row(field('Campaign is',run),button('Save state of '+name,()=>act(async()=>{const y=await call('harnessCampaignUpdate',x.id,{run:chosen(run)},x.revision);say(y.name+' is '+RUN[y.run].toLowerCase()+'.');}))));

    // Pieces: each keeps a control name of its own, by title, in the order they were made.
    const pieces=nameAll(x.list,{label:p=>p.title,made:p=>p.createdAt,reserved:['new piece']});
    parts.push(node('h4','Pieces ('+x.list.length+')'));
    if(!x.list.length)parts.push(text('None yet.',true));
    for(const p of x.list){
      const pn=pieces.get(p.id), writing=p.proposalTaskStatus&&!['done','failed','cancelled'].includes(p.proposalTaskStatus);
      const bits=[node('strong',p.title),text([KIND[p.kind],p.channel,p.dueDay!=null?'for '+day(p.dueDay):'no day',STATE[p.state],p.state==='approved'?(p.approvalHolds?'approved as worded':'the approval is not for this wording'):''].filter(Boolean).join(' · '),true)];
      if(p.note&&p.state==='draft')bits.push(text('Sent back: '+p.note,true));
      if(p.publishedUrl)bits.push(text('Where: '+p.publishedUrl,true));
      if(p.body){const pre=node('pre',null,{class:'campaigns-text'});pre.textContent=p.body;bits.push(pre);}
      else bits.push(text('No text yet.',true));
      if(writing)bits.push(text((p.proposalBy??'An agent')+' is writing a draft (task '+p.proposalTaskStatus+').',true));
      if(p.proposal){
        const pre=node('pre',null,{class:'campaigns-text campaigns-proposal'});pre.textContent=p.proposal;
        bits.push(text('Proposal by '+(p.proposalBy??'an agent')+'. It is not the piece until you use it:'),pre,
          ...(p.state==='draft'?[row(button('Use the proposal for '+pn,()=>act(async()=>{await call('harnessPieceUseProposal',p.id,p.revision);say('The proposal is now the text. It is still a draft.');}),true),
            button('Drop the proposal for '+pn,()=>act(async()=>{await call('harnessPieceDropProposal',p.id,p.revision);say('Proposal dropped.');})))]:[]));
      }
      if(ui.edit===p.id&&p.state!=='published'){
        const f={kind:select('Kind of '+pn,kinds,p.kind),channel:line('Channel of '+pn,p.channel,desk.limits.channel),title:line('Title of '+pn,p.title,desk.limits.title),body:area('Text of '+pn,p.body,6),due:line('Day of '+pn,day(p.dueDay),10,{placeholder:'YYYY-MM-DD'})};
        bits.push(box(...(p.state==='approved'||p.state==='review'?[text('New wording is a new thing to approve: the piece goes back to draft.',true)]:[]),
          field('Kind',f.kind),field('Channel',f.channel),field('Title',f.title),field('Text',f.body),field('Day',f.due),
          row(button('Save '+pn,()=>act(async()=>{const y=await call('harnessPieceUpdate',p.id,{kind:chosen(f.kind),channel:f.channel.value,title:f.title.value,body:f.body.value,dueDay:date(f.due.value)},p.revision);ui.edit=null;
            say(y.revision===p.revision?'Nothing changed.':y.state!==p.state?'Saved. It is a draft again: the approval was for the earlier wording.':'Saved.');}),true),
            button('Leave '+pn+' as it is',()=>act(async()=>{ui.edit=null;})))));
      }else{
        const acts=[];
        if(p.state==='draft')acts.push(button('Send '+pn+' for review',()=>act(async()=>{await call('harnessPieceSubmit',p.id,p.revision);say('In review.');})));
        if(p.state==='review'){
          const why=line('Reason to send back '+pn,'',desk.limits.note,{placeholder:'what to change'});
          acts.push(button('Approve '+pn+' as worded',()=>act(async()=>{await call('harnessPieceApprove',p.id,p.revision);say('Approved as it is worded now. Nothing was published.');}),true),why,
            button('Send '+pn+' back',()=>act(async()=>{await call('harnessPieceSendBack',p.id,{note:why.value},p.revision);say('A draft again.');})));
        }
        if(p.state==='approved'){
          const url=line('Where '+pn+' was published','',desk.limits.url,{placeholder:'https://… or leave empty'});
          acts.push(url,button('Record '+pn+' as published by me',()=>act(async()=>{await call('harnessPiecePublished',p.id,{url:url.value},p.revision);say('Recorded as published by you. The app published nothing.');})));
        }
        if(p.state!=='published')acts.push(button('Reword '+pn,()=>act(async()=>{ui.edit=p.id;ui.confirm=null;})));
        acts.push(...(ui.confirm===p.id?[button('Remove '+pn+' for good',()=>act(async()=>{await call('harnessPieceRemove',p.id,p.revision);ui.confirm=null;say('Piece removed.');})),button('Keep '+pn,()=>act(async()=>{ui.confirm=null;}))]
          :[button('Remove '+pn,()=>act(async()=>{ui.confirm=p.id;ui.edit=null;}))]));
        bits.push(row(...acts));
        if(p.state==='draft'&&!writing&&state.agents.length){
          const who=select('Agent to draft '+pn,state.agents.map(a=>[a.id,a.name])), ask=line('Request for the draft of '+pn,'',desk.limits.ask,{placeholder:'tone, length, what to stress'});
          const d=node('details',null,{class:'campaigns-draft'});
          d.append(node('summary','Ask an agent for a draft'),box(text('A real task in the campaign’s project. The agent is handed the campaign, this piece and your brand notes from headquarters as quoted data. Its report is shown here as a proposal.',true),
            field('Agent',who),field('What you ask for',ask),row(button('Ask for a draft of '+pn,()=>act(async()=>{await call('harnessPieceAskDraft',p.id,{agentId:chosen(who),ask:ask.value},p.revision);say('Asked. The draft is shown here as a proposal when the task ends.');}),true))));
          bits.push(d);
        }
      }
      parts.push(box(...bits));
    }
    const np={kind:select('New piece kind',kinds,'post'),channel:line('New piece channel','',desk.limits.channel,{placeholder:'newsletter, blog, a social account'}),title:line('New piece title','',desk.limits.title),body:area('New piece text','',4),due:line('New piece day','',10,{placeholder:'YYYY-MM-DD'})};
    const add=node('details',null,{class:'campaigns-add'});
    add.open=!x.list.length;
    add.append(node('summary','Add a piece'),box(field('Kind',np.kind),field('Channel',np.channel),field('Title',np.title),field('Text (may stay empty for now)',np.body),field('Day',np.due),
      row(button('Save new piece',()=>act(async()=>{const y=await call('harnessPieceAdd',x.id,{kind:chosen(np.kind),channel:np.channel.value,title:np.title.value,body:np.body.value,dueDay:date(np.due.value)});say('Added “'+y.title+'”, a draft.');}),true))));
    parts.push(add,row(button('Close '+name,()=>act(async()=>{ui.open=null;ui.edit=null;ui.confirm=null;})),
      ...(ui.confirm===x.id?[button('Remove '+name+' and its '+x.pieces+(x.pieces===1?' piece':' pieces')+' for good',()=>act(async()=>{await call('harnessCampaignRemove',x.id,x.revision);ui.open=null;ui.confirm=null;say('Campaign removed.');})),button('Keep '+name,()=>act(async()=>{ui.confirm=null;}))]
        :[button('Remove '+name,()=>act(async()=>{ui.confirm=x.id;ui.edit=null;}))])));
    out.append(box(...parts));
  }

  const nc={project:select('New campaign project',state.projects.map(p=>[p.id,p.name])),name:line('New campaign name','',desk.limits.name),goal:area('New campaign goal','',3),audience:area('New campaign audience','',2),
    from:line('New campaign first day','',10,{placeholder:'YYYY-MM-DD'}),to:line('New campaign last day','',10,{placeholder:'YYYY-MM-DD'})};
  const adder=node('details',null,{class:'campaigns-add'});
  adder.open=!desk.campaigns.length;
  if(!state.projects.length)adder.append(node('summary','Plan a campaign'),text('A campaign belongs to a project, so an agent’s draft has somewhere to be a task. Create a project first.',true));
  else adder.append(node('summary','Plan a campaign'),box(field('Project',nc.project),field('Name',nc.name),field('Goal',nc.goal),field('Audience',nc.audience),field('First day',nc.from),field('Last day',nc.to),
    row(button('Save new campaign',()=>act(async()=>{const y=await call('harnessCampaignCreate',{projectId:chosen(nc.project),name:nc.name.value,goal:nc.goal.value,audience:nc.audience.value,startsOn:date(nc.from.value),endsOn:date(nc.to.value)});ui.open=y.id;ui.edit=null;ui.confirm=null;say('Planned “'+y.name+'”.');}),true))));
  out.append(adder,row(button('Sales Floor',()=>open('crm')),button('Approval Office',()=>open('approvals')),button('Executive Headquarters',()=>open('hq'))));
  return out;
}
