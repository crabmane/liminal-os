// Campaign Desk: marketing campaigns and their pieces, read from the harness. Nothing on this
// screen publishes: a piece goes draft, review, approved, and "published" is your own record that
// you put it out. Your approval is for the exact wording; an agent's draft is a proposal.
import { nameAll } from './names.mjs';
const KIND={post:'Post',email:'E-mail',article:'Article',ad:'Advertisement',page:'Page',other:'Other'};
const STATE={draft:'Draft',review:'In review',approved:'Approved',published:'Published by you'};
const RUN={planned:'Planned',running:'Running',finished:'Finished'};
// Every name a control of this page can carry. The page writes its labels from these tables, and
// campaigns and pieces are named against them, so no two controls are ever called the same: not
// when a piece is titled like its campaign, like a fixed label, or like the button of another piece.
const FIXED={plan:'Plan a campaign',project:'New campaign project',name:'New campaign name',goal:'New campaign goal',audience:'New campaign audience',from:'New campaign first day',to:'New campaign last day',save:'Save new campaign',
  add:'Add a piece',kind:'New piece kind',channel:'New piece channel',title:'New piece title',text:'New piece text',day:'New piece day',savePiece:'Save new piece',crm:'Sales Floor',approvals:'Approval Office',hq:'Executive Headquarters'};
const CAMPAIGN={open:n=>'Open '+n,run:n=>'State of '+n,saveRun:n=>'Save state of '+n,close:n=>'Close '+n,remove:n=>'Remove '+n,keep:n=>'Keep '+n};
const removeAll=(n,k)=>'Remove '+n+' and its '+k+(k===1?' piece':' pieces')+' for good';
const PIECE={use:p=>'Use the proposal for '+p,drop:p=>'Drop the proposal for '+p,kind:p=>'Kind of '+p,channel:p=>'Channel of '+p,title:p=>'Title of '+p,text:p=>'Text of '+p,day:p=>'Day of '+p,
  save:p=>'Save '+p,leave:p=>'Leave '+p+' as it is',send:p=>'Send '+p+' for review',why:p=>'Reason to send back '+p,approve:p=>'Approve '+p+' as worded',back:p=>'Send '+p+' back',
  where:p=>'Where '+p+' was published',record:p=>'Record '+p+' as published by me',reword:p=>'Reword '+p,removeNow:p=>'Remove '+p+' for good',keep:p=>'Keep '+p,remove:p=>'Remove '+p,
  agent:p=>'Agent to draft '+p,ask:p=>'Request for the draft of '+p,draft:p=>'Ask for a draft of '+p,drafting:p=>'Ask an agent for a draft of '+p};
const every=table=>n=>Object.values(table).map(f=>f(n));
// A script's line always carries its label: it is not AI.
const SCRIPTED=' (scripted, not AI)';
// What removal says of the draft tasks it stopped.
const stopped=r=>r?.cancelled?' '+r.cancelled+(r.cancelled===1?' task that was writing a draft for it was':' tasks that were writing drafts for it were')+' cancelled.':'';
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
  const named=nameAll(desk.campaigns,{label:c=>c.name,made:c=>c.createdAt,reserved:['new campaign','new piece',...Object.values(FIXED)],forms:every(CAMPAIGN)});
  for(const c of desk.campaigns){
    const name=named.get(c.id), parts=[node('strong',c.name),
      text([RUN[c.run],c.projectName?'project '+c.projectName:'',c.startsOn||c.endsOn?'from '+(day(c.startsOn)||'no day')+' to '+(day(c.endsOn)||'no day'):'',
        c.pieces+(c.pieces===1?' piece':' pieces')+(c.pieces?': '+desk.states.filter(s=>c.counts[s]).map(s=>STATE[s].toLowerCase()+' '+c.counts[s]).join(', '):'')].filter(Boolean).join(' · '),true)];
    if(ui.open!==c.id||!shown){parts.push(row(button(CAMPAIGN.open(name),()=>act(async()=>{ui.open=c.id;ui.edit=null;ui.confirm=null;}))));out.append(box(...parts));continue;}
    const x=shown;
    if(x.goal)parts.push(text('Goal: '+x.goal));
    if(x.audience)parts.push(text('Audience: '+x.audience,true));
    const run=select(CAMPAIGN.run(name),desk.runs.map(k=>[k,RUN[k]]),x.run);
    parts.push(row(field('Campaign is',run),button(CAMPAIGN.saveRun(name),()=>act(async()=>{const y=await call('harnessCampaignUpdate',x.id,{run:chosen(run)},x.revision);say(y.name+' is '+RUN[y.run].toLowerCase()+'.');}))));

    // Pieces: each keeps a control name of its own, by title, in the order they were made, that
    // nothing else this page can show already carries: the fixed controls, every campaign's
    // "Open", and this campaign's own controls, with its removal at any number of pieces.
    const pieces=nameAll(x.list,{label:p=>p.title,made:p=>p.createdAt,forms:every(PIECE),reserved:['new piece',...Object.values(FIXED),...desk.campaigns.map(k=>CAMPAIGN.open(named.get(k.id))),
      ...every(CAMPAIGN)(name),...Array.from({length:Math.max(desk.limits.pieces,x.pieces)+1},(_,k)=>removeAll(name,k))]});
    parts.push(node('h4','Pieces ('+x.list.length+')'));
    if(!x.list.length)parts.push(text('None yet.',true));
    for(const p of x.list){
      const pn=pieces.get(p.id), scripted=p.proposalScripted?SCRIPTED:'', writing=p.proposalTaskStatus&&!['done','failed','cancelled'].includes(p.proposalTaskStatus);
      const bits=[node('strong',p.title),text([KIND[p.kind],p.channel,p.dueDay!=null?'for '+day(p.dueDay):'no day',STATE[p.state],p.state==='approved'?(p.approvalHolds?'approved as worded':'the approval is not for this wording'):''].filter(Boolean).join(' · '),true)];
      if(p.note&&p.state==='draft')bits.push(text('Sent back: '+p.note,true));
      // A published record kept from a restored backup says so itself.
      if(p.note&&p.state==='published')bits.push(text(p.note,true));
      if(p.publishedUrl)bits.push(text('Where: '+p.publishedUrl,true));
      if(p.body){const pre=node('pre',null,{class:'campaigns-text'});pre.textContent=p.body;bits.push(pre);}
      else bits.push(text('No text yet.',true));
      if(writing)bits.push(text((p.writingBy??'An agent')+(p.writingScripted?SCRIPTED:'')+' is writing a draft (task '+p.proposalTaskStatus+').'+(p.proposal?' The proposal below stays until that draft arrives.':''),true));
      if(p.proposal){
        const pre=node('pre',null,{class:'campaigns-text campaigns-proposal'});pre.textContent=p.proposal;
        bits.push(text('Proposal by '+(p.proposalBy??'an agent')+scripted+'. It is not the piece until you use it:'),pre,
          // Used only while the piece is a draft; dropped in any state, so none is left on a piece that moved on.
          row(...(p.state==='draft'?[button(PIECE.use(pn),()=>act(async()=>{await call('harnessPieceUseProposal',p.id,p.revision);say('The proposal is now the text. It is still a draft.');}),true)]:[]),
            button(PIECE.drop(pn),()=>act(async()=>{await call('harnessPieceDropProposal',p.id,p.revision);say('Proposal dropped.');}))));
      }
      if(ui.edit===p.id&&p.state!=='published'){
        const f={kind:select(PIECE.kind(pn),kinds,p.kind),channel:line(PIECE.channel(pn),p.channel,desk.limits.channel),title:line(PIECE.title(pn),p.title,desk.limits.title),body:area(PIECE.text(pn),p.body,6),due:line(PIECE.day(pn),day(p.dueDay),10,{placeholder:'YYYY-MM-DD'})};
        bits.push(box(...(p.state==='approved'||p.state==='review'?[text('New wording is a new thing to approve: the piece goes back to draft.',true)]:[]),
          field('Kind',f.kind),field('Channel',f.channel),field('Title',f.title),field('Text',f.body),field('Day',f.due),
          row(button(PIECE.save(pn),()=>act(async()=>{const y=await call('harnessPieceUpdate',p.id,{kind:chosen(f.kind),channel:f.channel.value,title:f.title.value,body:f.body.value,dueDay:date(f.due.value)},p.revision);ui.edit=null;
            say(y.revision===p.revision?'Nothing changed.':y.state!==p.state?'Saved. It is a draft again: the approval was for the earlier wording.':'Saved.');}),true),
            button(PIECE.leave(pn),()=>act(async()=>{ui.edit=null;})))));
      }else{
        const acts=[];
        if(p.state==='draft')acts.push(button(PIECE.send(pn),()=>act(async()=>{await call('harnessPieceSubmit',p.id,p.revision);say('In review.');})));
        if(p.state==='review'){
          const why=line(PIECE.why(pn),'',desk.limits.note,{placeholder:'what to change'});
          acts.push(button(PIECE.approve(pn),()=>act(async()=>{await call('harnessPieceApprove',p.id,p.revision);say('Approved as it is worded now. Nothing was published.');}),true),why,
            button(PIECE.back(pn),()=>act(async()=>{await call('harnessPieceSendBack',p.id,{note:why.value},p.revision);say('A draft again.');})));
        }
        if(p.state==='approved'){
          const url=line(PIECE.where(pn),'',desk.limits.url,{placeholder:'https://… or leave empty'});
          acts.push(url,button(PIECE.record(pn),()=>act(async()=>{await call('harnessPiecePublished',p.id,{url:url.value},p.revision);say('Recorded as published by you. The app published nothing.');})));
        }
        if(p.state!=='published')acts.push(button(PIECE.reword(pn),()=>act(async()=>{ui.edit=p.id;ui.confirm=null;})));
        acts.push(...(ui.confirm===p.id?[button(PIECE.removeNow(pn),()=>act(async()=>{const r=await call('harnessPieceRemove',p.id,p.revision);ui.confirm=null;say('Piece removed.'+stopped(r));})),button(PIECE.keep(pn),()=>act(async()=>{ui.confirm=null;}))]
          :[button(PIECE.remove(pn),()=>act(async()=>{ui.confirm=p.id;ui.edit=null;}))]));
        bits.push(row(...acts));
        if(p.state==='draft'&&!writing&&state.agents.length){
          const who=select(PIECE.agent(pn),state.agents.map(a=>[a.id,a.name+(a.scripted?SCRIPTED:'')])), ask=line(PIECE.ask(pn),'',desk.limits.ask,{placeholder:'tone, length, what to stress'});
          const d=node('details',null,{class:'campaigns-draft'});
          d.append(node('summary',PIECE.drafting(pn)),box(text('A real task in the campaign’s project. The agent is handed the campaign, this piece and your brand notes from headquarters as quoted data. Its report is shown here as a proposal.'+(p.proposal?' The proposal that waits now stays until the new one arrives.':''),true),
            field('Agent',who),field('What you ask for',ask),row(button(PIECE.draft(pn),()=>act(async()=>{await call('harnessPieceAskDraft',p.id,{agentId:chosen(who),ask:ask.value},p.revision);say('Asked. The draft is shown here as a proposal when the task ends.');}),true))));
          bits.push(d);
        }
      }
      parts.push(box(...bits));
    }
    const np={kind:select(FIXED.kind,kinds,'post'),channel:line(FIXED.channel,'',desk.limits.channel,{placeholder:'newsletter, blog, a social account'}),title:line(FIXED.title,'',desk.limits.title),body:area(FIXED.text,'',4),due:line(FIXED.day,'',10,{placeholder:'YYYY-MM-DD'})};
    const add=node('details',null,{class:'campaigns-add'});
    add.open=!x.list.length;
    add.append(node('summary',FIXED.add),box(field('Kind',np.kind),field('Channel',np.channel),field('Title',np.title),field('Text (may stay empty for now)',np.body),field('Day',np.due),
      row(button(FIXED.savePiece,()=>act(async()=>{const y=await call('harnessPieceAdd',x.id,{kind:chosen(np.kind),channel:np.channel.value,title:np.title.value,body:np.body.value,dueDay:date(np.due.value)});say('Added “'+y.title+'”, a draft.');}),true))));
    parts.push(add,row(button(CAMPAIGN.close(name),()=>act(async()=>{ui.open=null;ui.edit=null;ui.confirm=null;})),
      ...(ui.confirm===x.id?[button(removeAll(name,x.pieces),()=>act(async()=>{const r=await call('harnessCampaignRemove',x.id,x.revision);ui.open=null;ui.confirm=null;say('Campaign removed.'+stopped(r));})),button(CAMPAIGN.keep(name),()=>act(async()=>{ui.confirm=null;}))]
        :[button(CAMPAIGN.remove(name),()=>act(async()=>{ui.confirm=x.id;ui.edit=null;}))])));
    out.append(box(...parts));
  }

  const nc={project:select(FIXED.project,state.projects.map(p=>[p.id,p.name])),name:line(FIXED.name,'',desk.limits.name),goal:area(FIXED.goal,'',3),audience:area(FIXED.audience,'',2),
    from:line(FIXED.from,'',10,{placeholder:'YYYY-MM-DD'}),to:line(FIXED.to,'',10,{placeholder:'YYYY-MM-DD'})};
  const adder=node('details',null,{class:'campaigns-add'});
  adder.open=!desk.campaigns.length;
  if(!state.projects.length)adder.append(node('summary',FIXED.plan),text('A campaign belongs to a project, so an agent’s draft has somewhere to be a task. Create a project first.',true));
  else adder.append(node('summary',FIXED.plan),box(field('Project',nc.project),field('Name',nc.name),field('Goal',nc.goal),field('Audience',nc.audience),field('First day',nc.from),field('Last day',nc.to),
    row(button(FIXED.save,()=>act(async()=>{const y=await call('harnessCampaignCreate',{projectId:chosen(nc.project),name:nc.name.value,goal:nc.goal.value,audience:nc.audience.value,startsOn:date(nc.from.value),endsOn:date(nc.to.value)});ui.open=y.id;ui.edit=null;ui.confirm=null;say('Planned “'+y.name+'”.');}),true))));
  out.append(adder,row(button(FIXED.crm,()=>open('crm')),button(FIXED.approvals,()=>open('approvals')),button(FIXED.hq,()=>open('hq'))));
  return out;
}
