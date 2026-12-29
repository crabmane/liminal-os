// Web Studio: websites as folders of files in a project, read from the harness. Nothing on this
// screen publishes or uploads. A page is checked by named static rules and drawn as a picture in a
// hidden window with scripts off and no network; your approval is for exactly the files as they are.
import { nameAll } from './names.mjs';
const STATE={draft:'Draft',review:'In review',approved:'Approved'};
const GROUP={accessibility:'Accessibility',seo:'Search',safety:'Loads and scripts'};
const KIND={stylesheet:'stylesheet',image:'SVG image'};
// Every name a control of this page can carry: the fixed ones, and one set per site.
const FIXED={add:'Start a site',project:'New site project',name:'New site name',folder:'New site folder',brief:'New site brief',save:'Save new site',
  approvals:'Approval Office',lab:'Engineering Lab',campaigns:'Campaign Desk',hide:'Put the picture away'};
const SITE={open:n=>'Open '+n,close:n=>'Close '+n,check:n=>'Check the pages of '+n,page:n=>'Page of '+n+' to draw',width:n=>'Width to draw '+n+' at',draw:n=>'Draw '+n,
  agent:n=>'Agent to write '+n,ask:n=>'Request for the pages of '+n,write:n=>'Ask for the pages of '+n,asking:n=>'Ask an agent to write '+n,starter:n=>'Add starter pages to '+n,
  send:n=>'Send '+n+' for review',approve:n=>'Approve '+n+' as these files',why:n=>'Reason to send back '+n,back:n=>'Send '+n+' back to draft',copy:n=>'Copy '+n+' to a folder',
  rename:n=>'Name of '+n,brief:n=>'Brief of '+n,edit:n=>'Change '+n,save:n=>'Save '+n,leave:n=>'Leave '+n+' as it is',remove:n=>'Remove the record of '+n,removeNow:n=>'Remove the record of '+n+' for good',keep:n=>'Keep '+n};
// A file's own controls. The file is named apart from every other file on the page: two names that
// differ only in letter case, or in how Unicode writes a letter, are heard the same.
const show=(n,file,width)=>'Show '+n+', '+file+' at '+width;
const findingsOf=(n,file)=>'Findings of '+n+', '+file;
const every=table=>n=>Object.values(table).map(f=>f(n));
const SCRIPTED=' (scripted, not AI)';
// Kept between draws: the open site, the one being changed, a removal waiting for a second press,
// the picture on show and its bytes (read once, not on every draw). This page is drawn again on
// every live event, so what was typed or picked and how each box was left are kept here too, under
// the site's own id and the control's part on the page (never its name, which moves when a site is
// renamed), and put back on the next draw. A site's entries go when its record goes, so a later
// site with the same name starts clean.
const ui={open:null,edit:null,confirm:null,picture:null,held:null,typed:new Map(),folds:new Map()};
const NEW='new';
const key=(scope,slot)=>scope+'\u0000'+slot;
const dropAll=scope=>{for(const m of [ui.typed,ui.folds])for(const k of [...m.keys()])if(k.startsWith(scope+'\u0000'))m.delete(k);};

export async function sitesPanel(ctx){
  const {call,act,say,open,node,button,row,text,box}=ctx;
  const desk=await call('harnessSites'), state=await call('harnessState');
  // What was kept for a site that is not there any more is dropped.
  const live=new Set([NEW,...desk.sites.map(s=>s.id)]);
  for(const m of [ui.typed,ui.folds])for(const k of [...m.keys()])if(!live.has(k.slice(0,k.indexOf('\u0000'))))m.delete(k);
  let shown=null, picture=null;
  if(ui.open){try{shown=await call('harnessSite',ui.open);}catch{ui.open=null;ui.edit=null;ui.confirm=null;ui.picture=null;}}
  if(ui.picture&&shown?.previews.some(p=>p.id===ui.picture)){
    if(ui.held?.id!==ui.picture){try{ui.held={id:ui.picture,data:(await call('harnessSitePicture',ui.picture)).data};}catch(e){ui.held={id:ui.picture,problem:e.message};}}
    picture=ui.held;
  }else{ui.picture=null;ui.held=null;}
  const out=node('section',null,{class:'sites'});
  const field=(name,el)=>{const label=node('label');label.append(node('span',name),el);return label;};
  // The controls of one scope: a site's id, or the form for a new site.
  const controls=scope=>{
    const kept=(slot,el,event)=>{el.addEventListener(event,()=>ui.typed.set(key(scope,slot),el.value));return el;};
    return {
      forget:(...slots)=>{for(const c of slots)ui.typed.delete(key(scope,c));},
      select:(slot,caption,items,value)=>{
        const s=node('select',null,{'aria-label':caption}), had=ui.typed.get(key(scope,slot)), pick=items.some(([v])=>String(v)===had)?had:value??items[0]?.[0];
        for(const [v,label] of items)s.append(node('option',label,{value:String(v),...(String(v)===String(pick)?{selected:''}:{})}));
        return kept(slot,s,'change');
      },
      line:(slot,caption,value,max,extra={})=>{const el=node('input',null,{type:'text',maxlength:String(max),'aria-label':caption,...extra});el.value=ui.typed.get(key(scope,slot))??value??'';return kept(slot,el,'input');},
      area:(slot,caption,value,rows=4)=>{const el=node('textarea',null,{rows:String(rows),'aria-label':caption});el.value=ui.typed.get(key(scope,slot))??value??'';return kept(slot,el,'input');},
      // A box that folds stays as the owner left it, open or shut. Until they touch it, it is as the page thinks best.
      fold:(slot,cls,caption,open=false)=>{
        const d=node('details',null,{class:cls}), k=key(scope,slot);
        d.open=ui.folds.has(k)?ui.folds.get(k):open;
        d.addEventListener('toggle',()=>ui.folds.set(k,d.open));
        d.append(node('summary',caption));
        return d;
      },
      unfold:slot=>ui.folds.delete(key(scope,slot)),
    };
  };
  const chosen=s=>[...s.querySelectorAll('option')].find(o=>o.selected)?.getAttribute('value')??s.value??'';
  const size=n=>n<1024?n+' bytes':n<1048576?(n/1024).toFixed(1)+' KB':(n/1048576).toFixed(1)+' MB';
  const when=at=>new Date(at).toLocaleString();
  const who=t=>(t.agentName??'An agent')+(t.scripted?SCRIPTED:'');
  const count=(n,one,many)=>n+' '+(n===1?one:many);

  out.append(text('A website here is a folder of files in a project. An agent writes the pages as a real task, and every file it writes waits for your approval. Nothing here publishes or uploads: the app has no hosting.'),
    text('Your approval is for exactly the files as they are now, known by one hash over every file. A file that changes afterwards ends it. '+desk.rules.says,true));

  out.append(node('h3','Sites ('+desk.sites.length+')'));
  if(!desk.sites.length)out.append(text('None yet. Start one below.',true));
  const named=nameAll(desk.sites,{label:s=>s.name,made:s=>s.createdAt,reserved:['new site',...Object.values(FIXED)],forms:every(SITE)});
  for(const s of desk.sites){
    const name=named.get(s.id), isOpen=ui.open===s.id&&!!shown;
    // A row knows what the record says. Whether an approval still holds takes a read of the files, which opening the site does.
    const stateWord=s.state!=='approved'?STATE[s.state]:!isOpen?'Approved (open it to see whether the files are still the approved ones)':shown.approvalHolds?'Approved':'Approved for other files: these files changed since';
    const parts=[node('strong',s.name),text([stateWord,s.projectName?'project '+s.projectName:'','folder '+s.folder+'/',s.task?.open?who(s.task)+' is working on it':''].filter(Boolean).join(' · '),true)];
    if(!isOpen){parts.push(row(button(SITE.open(name),()=>act(async()=>{ui.open=s.id;ui.edit=null;ui.confirm=null;ui.picture=null;}))));out.append(box(...parts));continue;}
    const x=shown, now=x.now, c=controls(x.id);
    if(x.brief){const pre=node('pre',null,{class:'sites-text'});pre.textContent=x.brief;parts.push(text('Brief:',true),pre);}
    if(x.note)parts.push(text('Sent back: '+x.note,true));
    // Every file a control of this site can name, each with a name of its own on this page.
    const files=[...new Set([...now.pages,...(x.check?.pages.map(p=>p.page)??[]),...x.previews.map(p=>p.page)])];
    const fileName=nameAll(files.map((f,i)=>({id:f,at:i})),{label:f=>f.id,made:f=>f.at});

    // The files as they are now: what every check, picture and approval below is compared with.
    parts.push(node('h4','The files now'));
    if(now.problem)parts.push(text(now.problem));
    else{
      parts.push(text(count(now.files.length,'file','files')+', '+size(now.bytes)+'. Pages: '+(now.pages.join(', ')||'none yet (a page is a file that ends in .html)')+'.'));
      const hash=node('code',null,{class:'sites-hash'});hash.textContent=now.sha;
      const p=node('p',null,{class:'muted'});p.append('Hash of these files: ',hash);parts.push(p);
      for(const k of now.skipped)parts.push(text('Not part of the site: '+k.rel+' ('+k.why+').',true));
    }
    if(x.state==='approved')parts.push(text(x.approvalHolds?'Approved '+when(x.approvedAt)+', for these files.':'The files changed after the approval, so these files are not approved. Send the site back to draft and approve them as they are.'));

    // Checks: findings of the named rules, with the files they were read from.
    parts.push(node('h4','Checks'));
    if(!x.check)parts.push(text('Not checked yet.',true));
    else{
      parts.push(text('Checked '+when(x.check.at)+' with rules version '+x.check.rulesVersion+': '+count(x.check.findings,'finding','findings')+' in '+count(x.check.pages.length,'file','files')+'.'
        +(x.check.current?'':' That was for other files: check again.'),!x.check.current));
      for(const p of x.check.pages){
        const total=p.findings.length+(p.more??0), page=!p.kind||p.kind==='page', limits=p.limits??[], passed=(p.passed??[]).length, notRead=(p.notRead??[]).length;
        // What a page too long to read whole could not be judged by is said in its line, not behind a fold:
        // a rule that could fail in the part not read has not passed.
        parts.push(text(p.page+(page?'':' ('+(KIND[p.kind]??p.kind)+', read for what it loads or runs)')+': '+count(total,'finding','findings')
          +(!page?'':p.cut?'. Not read whole: '+count(notRead,'rule','rules')+' could not be judged, '+passed+' with none':', '+count(passed,'rule','rules')+' with none')+'.'));
        const list=node('ul');
        for(const f of p.findings){const li=node('li');li.textContent='Line '+f.line+' · '+(GROUP[f.group]??f.group)+' · '+f.rule+': '+f.text;list.append(li);}
        if(p.more){const li=node('li');li.textContent='And '+p.more+' more that are not listed.';list.append(li);}
        for(const l of limits){const li=node('li');li.textContent=l;list.append(li);}
        if(!list.children.length)continue;
        const d=c.fold('findings of '+p.page,'sites-findings',findingsOf(name,fileName.get(p.page)),x.check.current);
        d.append(list);parts.push(d);
      }
    }
    if(!now.problem&&now.pages.length)parts.push(row(button(SITE.check(name),()=>act(async()=>{const y=await call('harnessSiteCheck',x.id);say('Checked: '+count(y.check.findings,'finding','findings')+'.');}),!now.checked)));

    // Pictures: one page at one width, drawn by a hidden window with scripts off and no network.
    parts.push(node('h4','Pictures'),text('A page is drawn in a hidden window with scripts off and no network: what a script would change, and anything loaded from another address, is not in the picture. '
      +'The number with a picture counts the requests and the jumps to another page that reached the window’s own filter and were refused there. A load the page’s own policy stops earlier is not counted; the check names those.',true));
    if(!now.problem&&now.pages.length){
      const page=c.select('page',SITE.page(name),now.pages.map(p=>[p,p])), width=c.select('width',SITE.width(name),desk.viewports.map(v=>[v.width,v.width+' wide ('+(v.width<500?'phone':v.width<1000?'tablet':'desk')+')']));
      parts.push(row(field('Page',page),field('Width',width),button(SITE.draw(name),()=>act(async()=>{
        const y=await call('harnessSitePreview',x.id,{page:chosen(page),width:Number(chosen(width))});ui.picture=y.id;
        say(y.blank?'The picture came out with one colour only. The page may be empty, or this computer could not draw it.':'Drawn. The window’s filter refused '+count(y.blocked,'request or jump','requests or jumps')+'.');}))));
    }
    for(const p of x.previews){
      parts.push(row(text(p.page+' at '+p.width+' wide, drawn '+when(p.at)+(p.current?', of these files':', of other files: draw it again')+(p.blank?', one colour only':'')+'. Refused by the filter: '+p.blocked+'.',!p.current),
        ui.picture===p.id?button(FIXED.hide,()=>act(async()=>{ui.picture=null;})):button(show(name,fileName.get(p.page),p.width),()=>act(async()=>{ui.picture=p.id;}))));
      if(ui.picture===p.id&&picture){
        if(picture.problem)parts.push(text(picture.problem));
        else parts.push(node('img',null,{class:'sites-picture',src:'data:image/png;base64,'+picture.data,width:String(p.width),alt:'Picture of '+p.page+' at '+p.width+' wide'+(p.current?'':', drawn from other files than the ones there now')}));
      }
    }

    // The agent's part: a real task whose writes each wait for the owner.
    if(x.task)parts.push(text('Page task: '+who(x.task)+', '+x.task.status+'.'+(x.task.open?' Each file it writes waits in the Approval Office.':''),true));
    if(x.state==='draft'&&!x.task?.open&&state.agents.length){
      const agent=c.select('agent',SITE.agent(name),state.agents.map(a=>[a.id,a.name+(a.scripted?SCRIPTED:'')])), ask=c.line('ask',SITE.ask(name),'',desk.limits.ask,{placeholder:'what the pages should say and hold'});
      const d=c.fold('asking','sites-ask',SITE.asking(name));
      d.append(box(text('A real task in the site’s project. The agent is handed the brief and your three newest active brand notes from headquarters, each shortened if it is long, as quoted data, and writes files into '+x.folder+'/. Each write waits for your approval, and the agent needs autonomy level 2 to write at all.',true),
        field('Agent',agent),field('What you ask for',ask),row(button(SITE.write(name),()=>act(async()=>{
          const y=await call('harnessSiteAsk',x.id,{agentId:chosen(agent),ask:ask.value},x.revision);c.forget('ask','agent');c.unfold('asking');
          // A brief longer than a task's goal holds is handed in part, and the owner is told how much.
          const h=y.handed;
          say('Asked. Each file the agent writes waits in the Approval Office.'+(!h?'':h.brief<h.briefOf?' The brief is longer than a task’s goal holds: the agent was handed its first '+h.brief+' of '+h.briefOf+' characters, and no brand notes.'
            :h.notes<h.notesOf?' To hand the brief over whole, '+h.notes+' of '+count(h.notesOf,'brand note was','brand notes were')+' handed with it.':''));}),true))));
      parts.push(d);
    }

    if(ui.edit===x.id){
      const f={name:c.line('rename',SITE.rename(name),x.name,desk.limits.name),brief:c.area('brief',SITE.brief(name),x.brief,5)};
      parts.push(box(field('Name',f.name),field('Brief',f.brief),row(button(SITE.save(name),()=>act(async()=>{const y=await call('harnessSiteUpdate',x.id,{name:f.name.value,brief:f.brief.value},x.revision);ui.edit=null;c.forget('rename','brief');say(y.revision===x.revision?'Nothing changed.':'Saved.');}),true),
        button(SITE.leave(name),()=>act(async()=>{ui.edit=null;c.forget('rename','brief');})))));
    }else{
      const acts=[], ready=!!now.sha&&now.pages.length>0;
      if(x.state==='draft'){
        acts.push(button(SITE.starter(name),()=>act(async()=>{const y=await call('harnessSiteStarter',x.id,x.revision);say((y.written.length?'Starter pages written: '+y.written.join(', ')+'. Every word in them is a placeholder.':'Nothing was written.')+(y.kept.length?' Already there and left alone: '+y.kept.join(', ')+'.':''));})));
        // Offered when the harness would take it: these files were checked, and no agent is still writing.
        if(ready&&now.checked&&!x.task?.open)acts.push(button(SITE.send(name),()=>act(async()=>{await call('harnessSiteSubmit',x.id,{sha:now.sha},x.revision);say('In review, for the files as they are now.');})));
        else if(ready)parts.push(text(x.task?.open?'An agent is still working on this site. It can be sent for review when that task has ended.':'Check the pages before sending them for review: the files as they are now have not been checked.',true));
      }
      if(x.state==='review'){
        const why=c.line('why',SITE.why(name),'',desk.limits.note,{placeholder:'what to change'});
        if(ready&&now.checked)acts.push(button(SITE.approve(name),()=>act(async()=>{await call('harnessSiteApprove',x.id,{sha:now.sha},x.revision);say('Approved, for exactly these files. Nothing was published or copied.');}),true));
        else if(ready)parts.push(text('The files changed since they were checked. Check them again; then they can be approved.',true));
        acts.push(why,button(SITE.back(name),()=>act(async()=>{await call('harnessSiteSendBack',x.id,{note:why.value},x.revision);c.forget('why');say('A draft again.');})));
      }
      if(x.state==='approved'){
        if(x.approvalHolds)acts.push(button(SITE.copy(name),()=>act(async()=>{const r=await call('harnessSiteExport',x.id,x.revision);say(r?'Copied '+count(r.files,'file','files')+' to the folder you picked. The copy was read back and matches the approved files. Nothing was uploaded.':'Nothing was copied.');}),true));
        acts.push(button(SITE.back(name),()=>act(async()=>{await call('harnessSiteSendBack',x.id,{},x.revision);say('A draft again. The approval has ended.');})));
      }
      acts.push(button(SITE.edit(name),()=>act(async()=>{ui.edit=x.id;ui.confirm=null;})));
      parts.push(row(...acts));
    }
    parts.push(text('Hosting: not built. A copy of an approved site to a folder on this computer is the only thing that leaves the workspace.',true));
    parts.push(row(button(SITE.close(name),()=>act(async()=>{ui.open=null;ui.edit=null;ui.confirm=null;ui.picture=null;})),
      ...(ui.confirm===x.id?[button(SITE.removeNow(name),()=>act(async()=>{const r=await call('harnessSiteRemove',x.id,x.revision);ui.open=null;ui.confirm=null;ui.picture=null;
        say('Record removed. The files in '+x.folder+'/ were left where they are.'+(r.cancelled?' '+count(r.cancelled,'task that was working on it was','tasks that were working on it were')+' cancelled.':''));})),button(SITE.keep(name),()=>act(async()=>{ui.confirm=null;}))]
        :[button(SITE.remove(name),()=>act(async()=>{ui.confirm=x.id;ui.edit=null;}))])));
    out.append(box(...parts));
  }

  const n=controls(NEW);
  const ns={project:n.select('project',FIXED.project,state.projects.map(p=>[p.id,p.name])),name:n.line('name',FIXED.name,'',desk.limits.name),folder:n.line('folder',FIXED.folder,'site',180,{placeholder:'site'}),brief:n.area('brief',FIXED.brief,'',4)};
  const adder=n.fold('add','sites-add',FIXED.add,!desk.sites.length);
  if(!state.projects.length)adder.append(text('A site is a folder in a project’s workspace. Create a project first.',true));
  else adder.append(box(field('Project',ns.project),field('Name',ns.name),field('Folder in the project’s workspace',ns.folder),field('Brief: what the site is for and what it must say',ns.brief),
    row(button(FIXED.save,()=>act(async()=>{const y=await call('harnessSiteCreate',{projectId:chosen(ns.project),name:ns.name.value,folder:ns.folder.value,brief:ns.brief.value});ui.open=y.id;ui.edit=null;ui.confirm=null;ui.picture=null;dropAll(NEW);say('Started “'+y.name+'”. Its files go in '+y.folder+'/.');}),true))));
  out.append(adder,row(button(FIXED.approvals,()=>open('approvals')),button(FIXED.lab,()=>open('lab')),button(FIXED.campaigns,()=>open('campaigns'))));
  return out;
}
