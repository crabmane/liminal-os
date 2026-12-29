// Web Studio: websites as folders of files in a project, read from the harness. Nothing on this
// screen publishes or uploads. A page is checked by named static rules and drawn as a picture in a
// hidden window with scripts off and no network; your approval is for exactly the files as they are.
import { nameAll } from './names.mjs';
const STATE={draft:'Draft',review:'In review',approved:'Approved'};
const GROUP={accessibility:'Accessibility',seo:'Search',safety:'Loads and scripts'};
// Every name a control of this page can carry: the fixed ones, and one set per site.
const FIXED={add:'Start a site',project:'New site project',name:'New site name',folder:'New site folder',brief:'New site brief',save:'Save new site',
  approvals:'Approval Office',lab:'Engineering Lab',campaigns:'Campaign Desk',hide:'Put the picture away'};
const SITE={open:n=>'Open '+n,close:n=>'Close '+n,check:n=>'Check the pages of '+n,page:n=>'Page of '+n+' to draw',width:n=>'Width to draw '+n+' at',draw:n=>'Draw '+n,
  agent:n=>'Agent to write '+n,ask:n=>'Request for the pages of '+n,write:n=>'Ask for the pages of '+n,asking:n=>'Ask an agent to write '+n,starter:n=>'Add starter pages to '+n,
  send:n=>'Send '+n+' for review',approve:n=>'Approve '+n+' as these files',why:n=>'Reason to send back '+n,back:n=>'Send '+n+' back to draft',copy:n=>'Copy '+n+' to a folder',
  rename:n=>'Name of '+n,brief:n=>'Brief of '+n,edit:n=>'Change '+n,save:n=>'Save '+n,leave:n=>'Leave '+n+' as it is',remove:n=>'Remove the record of '+n,removeNow:n=>'Remove the record of '+n+' for good',keep:n=>'Keep '+n};
const show=(n,page,width)=>'Show '+n+', '+page+' at '+width;
const every=table=>n=>Object.values(table).map(f=>f(n));
const SCRIPTED=' (scripted, not AI)';
// Kept between draws: the open site, the one being changed, a removal waiting for a second press, the picture
// on show, and that picture's bytes, so a page that is drawn again on every live event reads them once.
// This page is drawn again on every live event, so what was typed or picked and which boxes were
// unfolded are kept here by the control's own name, and put back on the next draw.
const ui={open:null,edit:null,confirm:null,picture:null,held:null,typed:new Map(),unfolded:new Set()};

export async function sitesPanel(ctx){
  const {call,act,say,open,node,button,row,text,box}=ctx;
  const desk=await call('harnessSites'), state=await call('harnessState');
  let shown=null, picture=null;
  if(ui.open){try{shown=await call('harnessSite',ui.open);}catch{ui.open=null;ui.edit=null;ui.confirm=null;ui.picture=null;}}
  if(ui.picture&&shown?.previews.some(p=>p.id===ui.picture)){
    if(ui.held?.id!==ui.picture){try{ui.held={id:ui.picture,data:(await call('harnessSitePicture',ui.picture)).data};}catch(e){ui.held={id:ui.picture,problem:e.message};}}
    picture=ui.held;
  }else{ui.picture=null;ui.held=null;}
  const out=node('section',null,{class:'sites'});
  const field=(name,el)=>{const label=node('label');label.append(node('span',name),el);return label;};
  const kept=(caption,el,event)=>{el.addEventListener(event,()=>ui.typed.set(caption,el.value));return el;};
  const forget=(...captions)=>{for(const c of captions)ui.typed.delete(c);};
  const select=(caption,items,value)=>{
    const s=node('select',null,{'aria-label':caption}), had=ui.typed.get(caption), pick=items.some(([v])=>String(v)===had)?had:value??items[0]?.[0];
    for(const [v,label] of items)s.append(node('option',label,{value:String(v),...(String(v)===String(pick)?{selected:''}:{})}));
    return kept(caption,s,'change');
  };
  // A box that folds: it stays as the owner left it across draws.
  const fold=(cls,caption,open=false)=>{
    const d=node('details',null,{class:cls});
    d.open=ui.unfolded.has(caption)||open;
    d.addEventListener('toggle',()=>{if(d.open)ui.unfolded.add(caption);else ui.unfolded.delete(caption);});
    d.append(node('summary',caption));
    return d;
  };
  const chosen=s=>[...s.querySelectorAll('option')].find(o=>o.selected)?.getAttribute('value')??s.value??'';
  const line=(caption,value,max,extra={})=>{const el=node('input',null,{type:'text',maxlength:String(max),'aria-label':caption,...extra});el.value=ui.typed.get(caption)??value??'';return kept(caption,el,'input');};
  const area=(caption,value,rows=4)=>{const el=node('textarea',null,{rows:String(rows),'aria-label':caption});el.value=ui.typed.get(caption)??value??'';return kept(caption,el,'input');};
  const size=n=>n<1024?n+' bytes':n<1048576?(n/1024).toFixed(1)+' KB':(n/1048576).toFixed(1)+' MB';
  const when=at=>new Date(at).toLocaleString();
  const who=t=>(t.agentName??'An agent')+(t.scripted?SCRIPTED:'');

  out.append(text('A website here is a folder of files in a project. An agent writes the pages as a real task, and every file it writes waits for your approval. Nothing here publishes or uploads: the app has no hosting.'),
    text('Your approval is for exactly the files as they are now, known by one hash over every file. A file that changes afterwards ends it. '+desk.rules.says,true));

  out.append(node('h3','Sites ('+desk.sites.length+')'));
  if(!desk.sites.length)out.append(text('None yet. Start one below.',true));
  const named=nameAll(desk.sites,{label:s=>s.name,made:s=>s.createdAt,reserved:['new site',...Object.values(FIXED)],forms:every(SITE)});
  for(const s of desk.sites){
    const name=named.get(s.id), parts=[node('strong',s.name),text([STATE[s.state],s.projectName?'project '+s.projectName:'','folder '+s.folder+'/',s.task?.open?who(s.task)+' is working on it':''].filter(Boolean).join(' · '),true)];
    if(ui.open!==s.id||!shown){parts.push(row(button(SITE.open(name),()=>act(async()=>{ui.open=s.id;ui.edit=null;ui.confirm=null;ui.picture=null;}))));out.append(box(...parts));continue;}
    const x=shown, now=x.now;
    if(x.brief){const pre=node('pre',null,{class:'sites-text'});pre.textContent=x.brief;parts.push(text('Brief:',true),pre);}
    if(x.note)parts.push(text('Sent back: '+x.note,true));

    // The files as they are now: what every check, picture and approval below is compared with.
    parts.push(node('h4','The files now'));
    if(now.problem)parts.push(text(now.problem));
    else{
      parts.push(text(now.files.length+(now.files.length===1?' file, ':' files, ')+size(now.bytes)+'. Pages: '+(now.pages.join(', ')||'none yet (a page is a file that ends in .html)')+'.'));
      const hash=node('code',null,{class:'sites-hash'});hash.textContent=now.sha;
      const p=node('p',null,{class:'muted'});p.append('Hash of these files: ',hash);parts.push(p);
      for(const k of now.skipped)parts.push(text('Not part of the site: '+k.rel+' ('+k.why+').',true));
    }
    if(x.state==='approved')parts.push(text(x.approvalHolds?'Approved '+when(x.approvedAt)+', for these files.':'The files changed after the approval, so these files are not approved. Send the site back to draft and approve them as they are.'));

    // Checks: findings of the named rules, with the files they were read from.
    parts.push(node('h4','Checks'));
    if(!x.check)parts.push(text('Not checked yet.',true));
    else{
      parts.push(text('Checked '+when(x.check.at)+' with rules version '+x.check.rulesVersion+': '+x.check.findings+(x.check.findings===1?' finding':' findings')+' on '+x.check.pages.length+(x.check.pages.length===1?' page.':' pages.')
        +(x.check.current?'':' That was for other files: check again.'),!x.check.current));
      for(const p of x.check.pages){
        const total=p.findings.length+p.more;
        const d=fold('sites-findings',p.page+': '+total+(total===1?' finding, ':' findings, ')+p.passed.length+(p.passed.length===1?' rule':' rules')+' with none',x.check.current&&total>0);
        const list=node('ul');
        for(const f of p.findings){const li=node('li');li.textContent='Line '+f.line+' · '+(GROUP[f.group]??f.group)+' · '+f.rule+': '+f.text;list.append(li);}
        if(p.more){const li=node('li');li.textContent='And '+p.more+' more that are not listed.';list.append(li);}
        for(const l of p.limits){const li=node('li');li.textContent=l;list.append(li);}
        if(list.children.length)d.append(list);
        parts.push(d);
      }
    }
    if(!now.problem&&now.pages.length)parts.push(row(button(SITE.check(name),()=>act(async()=>{const y=await call('harnessSiteCheck',x.id);say('Checked: '+y.check.findings+(y.check.findings===1?' finding.':' findings.'));}),!x.check?.current)));

    // Pictures: one page at one width, drawn by a hidden window with scripts off and no network.
    parts.push(node('h4','Pictures'),text('A page is drawn in a hidden window with scripts off and no network: what a script would change, and anything loaded from another address, is not in the picture.',true));
    if(!now.problem&&now.pages.length){
      const page=select(SITE.page(name),now.pages.map(p=>[p,p])), width=select(SITE.width(name),desk.viewports.map(v=>[v.width,v.width+' wide ('+(v.width<500?'phone':v.width<1000?'tablet':'desk')+')']));
      parts.push(row(field('Page',page),field('Width',width),button(SITE.draw(name),()=>act(async()=>{
        const y=await call('harnessSitePreview',x.id,{page:chosen(page),width:Number(chosen(width))});ui.picture=y.id;
        say(y.blank?'The picture came out with one colour only. The page may be empty, or this computer could not draw it.':'Drawn. '+y.blocked+(y.blocked===1?' request was':' requests were')+' refused while it was drawn.');}))));
    }
    for(const p of x.previews){
      parts.push(row(text(p.page+' at '+p.width+' wide, drawn '+when(p.at)+(p.current?', of these files':', of other files: draw it again')+(p.blank?', one colour only':'')+'. '+p.blocked+(p.blocked===1?' request':' requests')+' refused.',!p.current),
        ui.picture===p.id?button(FIXED.hide,()=>act(async()=>{ui.picture=null;})):button(show(name,p.page,p.width),()=>act(async()=>{ui.picture=p.id;}))));
      if(ui.picture===p.id&&picture){
        if(picture.problem)parts.push(text(picture.problem));
        else parts.push(node('img',null,{class:'sites-picture',src:'data:image/png;base64,'+picture.data,width:String(p.width),alt:'Picture of '+p.page+' at '+p.width+' wide'+(p.current?'':', drawn from other files than the ones there now')}));
      }
    }

    // The agent's part: a real task whose writes each wait for the owner.
    if(x.task)parts.push(text('Page task: '+who(x.task)+', '+x.task.status+'.'+(x.task.open?' Each file it writes waits in the Approval Office.':''),true));
    if(x.state==='draft'&&!x.task?.open&&state.agents.length){
      const agent=select(SITE.agent(name),state.agents.map(a=>[a.id,a.name+(a.scripted?SCRIPTED:'')])), ask=line(SITE.ask(name),'',desk.limits.ask,{placeholder:'what the pages should say and hold'});
      const d=fold('sites-ask',SITE.asking(name));
      d.append(box(text('A real task in the site’s project. The agent is handed the brief and your brand notes from headquarters as quoted data, and writes files into '+x.folder+'/. Each write waits for your approval, and the agent needs autonomy level 2 to write at all.',true),
        field('Agent',agent),field('What you ask for',ask),row(button(SITE.write(name),()=>act(async()=>{await call('harnessSiteAsk',x.id,{agentId:chosen(agent),ask:ask.value},x.revision);forget(SITE.ask(name),SITE.agent(name));ui.unfolded.delete(SITE.asking(name));say('Asked. Each file the agent writes waits in the Approval Office.');}),true))));
      parts.push(d);
    }

    if(ui.edit===x.id){
      const f={name:line(SITE.rename(name),x.name,desk.limits.name),brief:area(SITE.brief(name),x.brief,5)};
      parts.push(box(field('Name',f.name),field('Brief',f.brief),row(button(SITE.save(name),()=>act(async()=>{const y=await call('harnessSiteUpdate',x.id,{name:f.name.value,brief:f.brief.value},x.revision);ui.edit=null;forget(SITE.rename(name),SITE.brief(name));say(y.revision===x.revision?'Nothing changed.':'Saved.');}),true),
        button(SITE.leave(name),()=>act(async()=>{ui.edit=null;forget(SITE.rename(name),SITE.brief(name));})))));
    }else{
      const acts=[];
      if(x.state==='draft'){
        acts.push(button(SITE.starter(name),()=>act(async()=>{const y=await call('harnessSiteStarter',x.id,x.revision);say((y.written.length?'Starter pages written: '+y.written.join(', ')+'. Every word in them is a placeholder.':'Nothing was written.')+(y.kept.length?' Already there and left alone: '+y.kept.join(', ')+'.':''));})));
        if(now.sha&&now.pages.length)acts.push(button(SITE.send(name),()=>act(async()=>{await call('harnessSiteSubmit',x.id,{sha:now.sha},x.revision);say('In review, for the files as they are now.');})));
      }
      if(x.state==='review'){
        const why=line(SITE.why(name),'',desk.limits.note,{placeholder:'what to change'});
        if(now.sha)acts.push(button(SITE.approve(name),()=>act(async()=>{await call('harnessSiteApprove',x.id,{sha:now.sha},x.revision);say('Approved, for exactly these files. Nothing was published or copied.');}),true));
        acts.push(why,button(SITE.back(name),()=>act(async()=>{await call('harnessSiteSendBack',x.id,{note:why.value},x.revision);forget(SITE.why(name));say('A draft again.');})));
      }
      if(x.state==='approved'){
        if(x.approvalHolds)acts.push(button(SITE.copy(name),()=>act(async()=>{const r=await call('harnessSiteExport',x.id,x.revision);say(r?'Copied '+r.files+(r.files===1?' file':' files')+' to the folder you picked. The copy was read back and matches the approved files. Nothing was uploaded.':'Nothing was copied.');}),true));
        acts.push(button(SITE.back(name),()=>act(async()=>{await call('harnessSiteSendBack',x.id,{},x.revision);say('A draft again. The approval has ended.');})));
      }
      acts.push(button(SITE.edit(name),()=>act(async()=>{ui.edit=x.id;ui.confirm=null;})));
      parts.push(row(...acts));
    }
    parts.push(text('Hosting: not built. A copy of an approved site to a folder on this computer is the only thing that leaves the workspace.',true));
    parts.push(row(button(SITE.close(name),()=>act(async()=>{ui.open=null;ui.edit=null;ui.confirm=null;ui.picture=null;})),
      ...(ui.confirm===x.id?[button(SITE.removeNow(name),()=>act(async()=>{const r=await call('harnessSiteRemove',x.id,x.revision);ui.open=null;ui.confirm=null;ui.picture=null;
        say('Record removed. The files in '+x.folder+'/ were left where they are.'+(r.cancelled?' '+r.cancelled+(r.cancelled===1?' task that was working on it was':' tasks that were working on it were')+' cancelled.':''));})),button(SITE.keep(name),()=>act(async()=>{ui.confirm=null;}))]
        :[button(SITE.remove(name),()=>act(async()=>{ui.confirm=x.id;ui.edit=null;}))])));
    out.append(box(...parts));
  }

  const ns={project:select(FIXED.project,state.projects.map(p=>[p.id,p.name])),name:line(FIXED.name,'',desk.limits.name),folder:line(FIXED.folder,'site',180,{placeholder:'site'}),brief:area(FIXED.brief,'',4)};
  const adder=fold('sites-add',FIXED.add,!desk.sites.length);
  if(!state.projects.length)adder.append(text('A site is a folder in a project’s workspace. Create a project first.',true));
  else adder.append(box(field('Project',ns.project),field('Name',ns.name),field('Folder in the project’s workspace',ns.folder),field('Brief: what the site is for and what it must say',ns.brief),
    row(button(FIXED.save,()=>act(async()=>{const y=await call('harnessSiteCreate',{projectId:chosen(ns.project),name:ns.name.value,folder:ns.folder.value,brief:ns.brief.value});ui.open=y.id;ui.edit=null;ui.confirm=null;ui.picture=null;forget(...Object.values(FIXED));ui.unfolded.delete(FIXED.add);say('Started “'+y.name+'”. Its files go in '+y.folder+'/.');}),true))));
  out.append(adder,row(button(FIXED.approvals,()=>open('approvals')),button(FIXED.lab,()=>open('lab')),button(FIXED.campaigns,()=>open('campaigns'))));
  return out;
}
