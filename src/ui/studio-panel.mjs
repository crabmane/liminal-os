// Media Studio: scripts, subtitles and other texts written here, and images, videos and sounds made
// with another program, read from the harness. Nothing on this screen makes, shows, plays or
// publishes a picture, a video or a voice: a file is told by facts about it, and your approval is for
// exactly one text or one file.
import { nameAll } from './names.mjs';
const STATE={draft:'Draft',review:'In review',approved:'Approved'};
const KIND={script:'Script',storyboard:'Storyboard',subtitles:'Subtitles',carousel:'Carousel copy',voice_script:'Voice script',image:'Image',thumbnail:'Thumbnail',video:'Video',audio:'Sound file'};
const FOUND={image:'image',thumbnail:'image',video:'video',audio:'sound file'};
const TYPE={png:'PNG image',jpeg:'JPEG image',gif:'GIF image',webp:'WebP image',svg:'SVG image',mp4:'MP4 video',webm:'WebM video',mp3:'MP3 sound',wav:'WAV sound'};
const MAKING={image:'Images',video:'Video',voice:'A voice from text'};
// Every name a control of this page can carry: the fixed ones, and one set per production.
const FIXED={add:'Start a production',project:'New production project',kind:'New production kind',name:'New production name',brief:'New production brief',save:'Save new production',
  campaigns:'Campaign Desk',hq:'Executive Headquarters'};
const ITEM={open:n=>'Open '+n,close:n=>'Close '+n,edit:n=>'Change '+n,rename:n=>'Name of '+n,brief:n=>'Brief of '+n,body:n=>'Text of '+n,save:n=>'Save '+n,leave:n=>'Leave '+n+' as it is',
  send:n=>'Send '+n+' for review',text:n=>'Approve '+n+' as this text',file:n=>'Approve '+n+' as this file',why:n=>'Reason to send back '+n,back:n=>'Send '+n+' back to draft',
  use:n=>'Use the proposal for '+n,drop:n=>'Drop the proposal for '+n,agent:n=>'Agent to draft '+n,ask:n=>'Request for the draft of '+n,draft:n=>'Ask for a draft of '+n,drafting:n=>'Ask an agent for a draft of '+n,
  look:n=>'Look for files for '+n,pick:n=>'File to register for '+n,register:n=>'Register the picked file for '+n,bring:n=>'Bring in a file for '+n,older:n=>'Earlier versions of '+n,
  remove:n=>'Remove '+n,removeNow:n=>'Remove '+n+' for good',keep:n=>'Keep '+n};
// The one name that also carries a number. No other control begins with “Verify”, so it is never heard like one.
const verify=(n,version)=>'Verify '+n+', version '+version;
const every=table=>n=>Object.values(table).map(f=>f(n));
// A script's line always carries its label: it is not AI.
const SCRIPTED=' (scripted, not AI)';
// What is at a registered file's place, as far as its size and date tell. Reading it whole is another question.
export const NOW={as_registered:'as registered, by its size and date',moved_on:'not as registered',missing:'not there now'};
// A path as it is shown: a character that hides itself or turns the reading direction round would make one name look like another.
export const place=s=>String(s).replace(/[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g,'?');
export const kindWord=k=>KIND[k]??k;
export const typeWord=t=>TYPE[t]??t;
// Kept between draws: the open production, the one being changed and what it said then, a removal
// waiting for a second press, and the files found for one production (looked for when asked, not on
// every draw). This page is drawn again on every live event, so what was typed or picked and how each
// box was left are kept here too, under the production's own id and the control's part on the page
// (never its name, which moves when a production is renamed), and put back on the next draw. A
// production's entries go when its record goes, so a later one with the same name starts clean.
const ui={open:null,edit:null,base:null,confirm:null,found:null,typed:new Map(),folds:new Map()};
const NEW='new';
const key=(scope,slot)=>scope+'\u0000'+slot;
const dropAll=scope=>{for(const m of [ui.typed,ui.folds])for(const k of [...m.keys()])if(k.startsWith(scope+'\u0000'))m.delete(k);};
const show=id=>{ui.open=id;ui.edit=null;ui.base=null;ui.confirm=null;ui.found=null;};

export async function studioPanel(ctx){
  const {call,act,say,open,node,button,row,text,box}=ctx;
  const desk=await call('harnessMedia'), state=await call('harnessState'), tools=await call('harnessMediaTools');
  // What was kept for a production that is not there any more is dropped.
  const live=new Set([NEW,...desk.productions.map(p=>p.id)]);
  for(const m of [ui.typed,ui.folds])for(const k of [...m.keys()])if(!live.has(k.slice(0,k.indexOf('\u0000'))))m.delete(k);
  let shown=null;
  if(ui.open){try{shown=await call('harnessMediaItem',ui.open);}catch{show(null);}}
  const out=node('section',null,{class:'studio'});
  const field=(name,el)=>{const label=node('label');label.append(node('span',name),el);return label;};
  // The controls of one scope: a production's id, or the form for a new one.
  const controls=scope=>{
    const kept=(slot,el,event)=>{el.addEventListener(event,()=>ui.typed.set(key(scope,slot),el.value));return el;};
    return {
      typed:slot=>ui.typed.has(key(scope,slot)),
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
  const size=n=>n<1024?n+' bytes':n<1048576?(n/1024).toFixed(1)+' KB':n<1073741824?(n/1048576).toFixed(1)+' MB':(n/1073741824).toFixed(2)+' GB';
  const when=at=>new Date(at).toLocaleString();
  const count=(n,one,many)=>n+' '+(n===1?one:many);
  const words=(cls,s)=>{const pre=node('pre',null,{class:cls});pre.textContent=s;return pre;};
  const isFile=k=>desk.kinds.file.includes(k);
  const writing=p=>!!p.proposalTaskStatus&&!['done','failed','cancelled'].includes(p.proposalTaskStatus);

  out.append(text('Scripts, storyboards, subtitles, carousel copy and voice scripts are written here. The app makes no image, no video and no voice itself: you make the file with another program and register it here. Nothing here is published or sent.'),
    text('Your approval is for exactly one text or one file, known by its hash. Another text, or other contents in the file, is another thing to approve. An agent’s draft is a proposal you use or drop; it approves nothing.',true));

  out.append(node('h3','Productions ('+desk.productions.length+')'));
  if(!desk.productions.length)out.append(text('None yet. Start one below.',true));
  const named=nameAll(desk.productions,{label:p=>p.name,made:p=>p.createdAt,reserved:['new production',...Object.values(FIXED)],forms:every(ITEM)});
  for(const p of desk.productions){
    const name=named.get(p.id), isOpen=ui.open===p.id&&!!shown, file=isFile(p.kind);
    // A row knows what the record says. Whether an approved file is still that file takes a look at it, which opening the production does.
    const stateWord=p.state!=='approved'?STATE[p.state]:isOpen?(shown.approvalHolds?'Approved':'Approved, but not for what is at the file’s place now'):file?'Approved (open it to see whether the file is still the approved one)':'Approved';
    const parts=[node('strong',p.name),text([kindWord(p.kind),stateWord,p.projectName?'project '+p.projectName:'',file?(p.versions?count(p.versions,'version','versions'):'no file yet'):p.written?'':'no text yet',
      p.attached?'attached to a campaign piece':'',writing(p)?(p.writingBy??'An agent')+(p.writingScripted?SCRIPTED:'')+' is writing a draft':'',p.proposalWaits?'a proposal waits for you':''].filter(Boolean).join(' · '),true)];
    if(!isOpen){parts.push(row(button(ITEM.open(name),()=>act(async()=>show(p.id)))));out.append(box(...parts));continue;}
    const x=shown, c=controls(x.id), newest=x.assets[0]??null, approved=x.assets.find(a=>a.approved)??null;
    if(x.brief)parts.push(text('Brief:',true),words('studio-text',x.brief));
    if(x.note&&x.state==='draft')parts.push(text('Sent back: '+x.note,true));

    if(!file){
      parts.push(node('h4','The text'));
      parts.push(x.body?words('studio-text',x.body):text('No text yet.',true));
      if(x.state==='approved')parts.push(text('Approved '+when(x.approvedAt)+', for exactly this text. A new text ends the approval.'));
      if(x.state==='review')parts.push(text('Approving is for exactly the text above, character for character.',true));
      if(x.kind==='subtitles')parts.push(text('Subtitles are read when you send them for review and again when you approve them: every cue needs times that can be read. SRT and WebVTT are taken.',true));
    }else{
      // Facts about each file, in words and numbers that were read. The file itself is never put on the page: not even a picture.
      parts.push(node('h4','The file'),text('There is no preview: the app does not show or play a file. It tells you the type by its first bytes, the size, the date and a hash of the whole contents. It does not know a length, a picture size or a sound level.',true));
      const about=a=>{
        const hash=node('code',null,{class:'studio-hash'}), p=node('p',null,{class:'muted'});
        hash.textContent=a.sha256;p.append('Hash of version '+a.version+': ',hash);
        return box(node('strong','Version '+a.version),
          text([typeWord(a.type),size(a.bytes),place(a.path),'registered '+when(a.registeredAt),a.approved?'the approved version':'',a.attached?'attached to '+count(a.attached,'campaign piece','campaign pieces'):''].filter(Boolean).join(' · '),true),
          text(a.now==='as_registered'?'The file is '+NOW.as_registered+'. That is a comparison, not a proof: Verify reads the whole file.'
            :a.now==='missing'?'The file is '+NOW.missing+'.':'The file is '+NOW.moved_on+': its size or date is another one, or reading it found other contents. Verify reads the whole file and tells which.',a.now==='as_registered'),
          p,row(button(verify(name,a.version),()=>act(async()=>{
            const y=await call('harnessMediaVerify',a.id);
            say(y.state==='same'?'Read whole: '+place(y.path)+' holds exactly what was registered as version '+y.version+'.'
              :y.state==='missing'?'There is no file at '+place(y.path)+' now.'
              :'Read whole: '+place(y.path)+' does not hold what was registered as version '+y.version+'.'+(a.approved?' Your approval is not for it.':'')+' Register it to make it a new version.');}))));
      };
      if(!newest)parts.push(text('No file yet.'));
      else parts.push(about(newest));
      if(x.assets.length>1){const d=c.fold('older','studio-older',ITEM.older(name));d.append(...x.assets.slice(1).map(about));parts.push(d);}
      if(x.state==='approved')parts.push(text(x.approvalHolds?'Approved '+when(x.approvedAt)+', for exactly version '+approved.version+'. The file is read again whenever the approval is used.'
        :approved?.now==='missing'?'The approval was for version '+approved.version+', and that file is not there now. Put it back, or register another file and have it approved.'
        :'The approval was for version '+(approved?.version??'?')+', and the file is '+NOW.moved_on+'. Verify it: if it holds other contents, the approval is not for them.'));

      // A file comes from the project's workspace, or is copied into it from the system's own dialog.
      parts.push(node('h4','Another file'));
      if(x.assets.length>=desk.limits.assets)parts.push(text('This production has '+x.assets.length+' versions, which is as many as it keeps. Start another production for the next file.'));
      else{
        parts.push(text('Look for files the project’s folder already holds, or bring one in from anywhere on this computer: it is copied into the folder media/ of the project, and the file you pick stays where it is.'
          +(x.state==='draft'?'':' Other contents make this a draft again'+(x.state==='approved'?', and end the approval':'')+'.')+(newest?.attached?' A campaign piece keeps the version it has.':''),true));
        parts.push(row(button(ITEM.look(name),()=>act(async()=>{ui.found={id:x.id,...await call('harnessMediaCandidates',x.id)};say(ui.found.files.length?count(ui.found.files.length,'file','files')+' found.':'No '+FOUND[x.kind]+' was found.');})),
          button(ITEM.bring(name),()=>act(async()=>{const y=await call('harnessMediaBringIn',x.id,x.revision);if(!y){say('Nothing was brought in.');return;}ui.found=null;c.forget('pick');say(registered(y));}))));
        if(ui.found?.id===x.id){
          const list=ui.found.files;
          if(!list.length)parts.push(text('No '+FOUND[x.kind]+' was found in the project’s folder. A file is known by its first bytes, not by its name.'));
          else{
            const pick=c.select('pick',ITEM.pick(name),list.map(f=>[f.rel,place(f.rel)+' · '+typeWord(f.type)+' · '+size(f.bytes)+' · '+when(f.mtimeMs)]));
            parts.push(row(field('Found in the project’s folder, newest first',pick),button(ITEM.register(name),()=>act(async()=>{
              const y=await call('harnessMediaRegister',x.id,{path:chosen(pick)},x.revision);ui.found=null;c.forget('pick');say(registered(y));}),true)));
          }
          if(ui.found.more)parts.push(text('The folder holds more than was looked through or is listed. A file that is not here can be brought in.',true));
        }
      }
      // What registering did, by what the harness answers: the same contents are never a new version.
      function registered(y){
        const r=y.registered, top=y.assets[0]?.version;
        if(r.result==='registered')return 'Registered as version '+r.version+'.'+(x.state==='draft'?'':' It is a draft again'+(x.state==='approved'?': the approval was for another file':'')+'.');
        return 'These contents are registered here already, as version '+r.version+'.'+(r.result==='moved'?' Its place is now the one you picked.':'')+(r.version===top?'':' The newest version is still version '+top+'.');
      }
    }

    // The agent's part: a real task whose report waits as a proposal. Only a text can be asked for.
    if(!file){
      if(writing(x))parts.push(text((x.writingBy??'An agent')+(x.writingScripted?SCRIPTED:'')+' is writing a draft (task '+x.proposalTaskStatus+').'+(x.proposal?' The proposal below stays until that draft arrives.':''),true));
      else if(['failed','cancelled'].includes(x.proposalTaskStatus))parts.push(text('The last task for a draft '+(x.proposalTaskStatus==='failed'?'failed':'was cancelled')+' and left nothing to use.',true));
      if(x.proposal)parts.push(text('Proposal by '+(x.proposalBy??'an agent')+(x.proposalScripted?SCRIPTED:'')+'. It is not the text until you use it'+(x.body&&x.state==='draft'?', and then it takes the place of the text above':'')+':'),words('studio-text studio-proposal',x.proposal),
        // Used only while the production is a draft; dropped in any state, so none is left on one that moved on.
        row(...(x.state==='draft'?[button(ITEM.use(name),()=>act(async()=>{await call('harnessMediaUseProposal',x.id,x.revision);say('The proposal is now the text. It is still a draft.');}),true)]:[]),
          button(ITEM.drop(name),()=>act(async()=>{await call('harnessMediaDropProposal',x.id,x.revision);say('Proposal dropped.');}))));
      if(x.state==='draft'&&!writing(x)){
        if(!state.agents.length)parts.push(text('There is no agent to ask for a draft yet.',true));
        else{
          const agent=c.select('agent',ITEM.agent(name),state.agents.map(a=>[a.id,a.name+(a.scripted?SCRIPTED:'')])), ask=c.line('ask',ITEM.ask(name),'',desk.limits.ask,{placeholder:'tone, length, what to stress'});
          const d=c.fold('asking','studio-ask',ITEM.drafting(name));
          d.append(box(text('A real task in the production’s project. The agent is handed the brief, the text so far and your brand notes from headquarters as quoted data. Its report is shown here as a proposal. No picture, video or sound is made.'+(x.proposal?' The proposal that waits now stays until the new one arrives.':''),true),
            field('Agent',agent),field('What you ask for',ask),row(button(ITEM.draft(name),()=>act(async()=>{
              const y=await call('harnessMediaAskDraft',x.id,{agentId:chosen(agent),ask:ask.value},x.revision), h=y.handed;c.forget('agent','ask');c.unfold('asking');
              // What a task's goal has no room for is left out, and the owner is told how much.
              const left=!h?[]:[h.brief<h.briefOf?'the first '+h.brief+' of '+h.briefOf+' characters of the brief':'',h.draft<h.draftOf?(h.draft?'the first '+h.draft+' of '+h.draftOf+' characters of the text so far':'none of the text so far'):'',
                h.notes<h.notesOf?(h.notes?h.notes+' of '+count(h.notesOf,'brand note','brand notes'):'no brand notes'):''].filter(Boolean);
              say('Asked. The draft is shown here as a proposal when the task ends.'+(left.length?' There was not room for everything: the agent was handed '+left.join(', and ')+'.':''));}),true))));
          parts.push(d);
        }
      }
    }else parts.push(text('No agent can make this file: nothing that makes '+(x.kind==='audio'?'a sound':x.kind==='video'?'a video':'an image')+' is connected to this app.',true));

    if(ui.edit===x.id){
      const slots=file?['name','brief']:['name','brief','body'], f={name:c.line('name',ITEM.rename(name),x.name,desk.limits.name),brief:c.area('brief',ITEM.brief(name),x.brief,4)};
      if(!file)f.body=c.area('body',ITEM.body(name),x.body,10);
      // What is typed here was begun from what the record said then. If the record says something else now, saving would undo that without a word.
      const newer=slots.filter(s=>c.typed(s)&&ui.base&&ui.base[s]!==x[s]).map(s=>s==='body'?'text':s);
      parts.push(box(...(newer.length?[text('The saved '+newer.join(' and ')+' changed after you began to write here. Saving puts what stands below in its place.')]:[]),
        ...(!file&&x.state!=='draft'?[text('A new text is a new thing to approve: this becomes a draft again. A new name or brief does not change that.',true)]:[]),
        field('Name',f.name),field('Brief: what it is for and what it must say or show',f.brief),...(file?[]:[field('Text',f.body)]),
        row(button(ITEM.save(name),()=>act(async()=>{
          const y=await call('harnessMediaUpdate',x.id,Object.fromEntries(slots.map(s=>[s,f[s].value])),x.revision);ui.edit=null;ui.base=null;c.forget(...slots);
          say(y.revision===x.revision?'Nothing changed.':y.state!==x.state?'Saved. It is a draft again: '+(x.state==='approved'?'the approval was for the earlier text.':'the review was of the earlier text.'):'Saved.');}),true),
          button(ITEM.leave(name),()=>act(async()=>{ui.edit=null;ui.base=null;c.forget(...slots);})))));
    }else{
      const acts=[], ready=file?newest?.now==='as_registered':!!x.body;
      // Offered when the harness would take it. What stands in the way is said instead.
      const missing=!file?'Write the text first: there is nothing to look at yet.':!newest?'Register a file first: there is nothing to look at yet.':newest.now==='missing'?'The newest file is not there now. Put it back, or register another one, before going on.'
        :'The newest file is not as it was registered. Verify it, or register it again, before going on.';
      if(x.state==='draft'){
        if(ready)acts.push(button(ITEM.send(name),()=>act(async()=>{await call('harnessMediaSubmit',x.id,{sha:x.sha},x.revision);say(file?'In review, for version '+newest.version+' as it is now.':'In review, for the text as it is now.');})));
        else parts.push(text(missing,true));
        if(ready&&writing(x))parts.push(text('An agent is still writing. If you send this for review now, that draft is not shown here when it arrives.',true));
      }
      if(x.state==='review'){
        const why=c.line('why',ITEM.why(name),'',desk.limits.note,{placeholder:'what to change'});
        if(ready)acts.push(button((file?ITEM.file:ITEM.text)(name),()=>act(async()=>{await call('harnessMediaApprove',x.id,{sha:x.sha},x.revision);say(file?'Approved, for exactly this file: it was read whole just now. Nothing was published.':'Approved, for exactly this text. Nothing was published.');}),true));
        else parts.push(text(missing,true));
        acts.push(why,button(ITEM.back(name),()=>act(async()=>{await call('harnessMediaSendBack',x.id,{note:why.value},x.revision);c.forget('why');say('A draft again.');})));
      }
      if(x.state==='approved')acts.push(button(ITEM.back(name),()=>act(async()=>{await call('harnessMediaSendBack',x.id,{},x.revision);say('A draft again. The approval has ended.');})));
      acts.push(button(ITEM.edit(name),()=>act(async()=>{ui.edit=x.id;ui.base={name:x.name,brief:x.brief,body:x.body};ui.confirm=null;})));
      parts.push(row(...acts));
    }
    if(x.attached)parts.push(text('A file of this production is attached to a campaign piece, so it cannot be removed. Detach it at the Campaign Desk first.',true));
    parts.push(row(button(ITEM.close(name),()=>act(async()=>show(null))),
      ...(x.attached?[]:ui.confirm===x.id?[button(ITEM.removeNow(name),()=>act(async()=>{const r=await call('harnessMediaRemove',x.id,x.revision);show(null);
        say('Production removed'+(file?'. Its files were left where they are.':', with its text.')+(r.cancelled?' '+count(r.cancelled,'task that was writing a draft for it was','tasks that were writing drafts for it were')+' cancelled.':''));})),button(ITEM.keep(name),()=>act(async()=>{ui.confirm=null;}))]
        :[button(ITEM.remove(name),()=>act(async()=>{ui.confirm=x.id;ui.edit=null;ui.base=null;}))])));
    out.append(box(...parts));
  }

  const n=controls(NEW), kinds=[...desk.kinds.text.map(k=>[k,kindWord(k)+': a text, written here']),...desk.kinds.file.map(k=>[k,kindWord(k)+': a file you make elsewhere'])];
  const adder=n.fold('add','studio-add',FIXED.add,!desk.productions.length);
  if(!state.projects.length)adder.append(text('A production belongs to a project, whose folder holds its files. Create a project first.',true));
  else if(desk.productions.length>=desk.limits.productions)adder.append(text('The studio keeps up to '+desk.limits.productions+' productions. Remove one first.',true));
  else{
    const ns={project:n.select('project',FIXED.project,state.projects.map(p=>[p.id,p.name])),kind:n.select('kind',FIXED.kind,kinds),name:n.line('name',FIXED.name,'',desk.limits.name),brief:n.area('brief',FIXED.brief,'',4)};
    adder.append(box(field('Project',ns.project),field('Kind',ns.kind),field('Name',ns.name),field('Brief: what it is for and what it must say or show',ns.brief),
      row(button(FIXED.save,()=>act(async()=>{const y=await call('harnessMediaCreate',{projectId:chosen(ns.project),kind:chosen(ns.kind),name:ns.name.value,brief:ns.brief.value});show(y.id);dropAll(NEW);say('Started “'+y.name+'”, a draft.');}),true))));
  }
  out.append(adder);

  // What it would take to make a file here, as the harness says it. A program that was found is only found: nothing here runs it.
  out.append(node('h3','Making images, video and voices'),...Object.entries(tools.generation).map(([k,g])=>text((MAKING[k]??k)+': '+(g.state==='not_configured'?'not configured':g.state)+'. '+(g.needs?'What it needs: '+g.needs:''))),
    text('Looked for by name on this computer: '+tools.programs.map(p=>p.name+(p.found?' was found':' was not found')).join(', ')+'. This screen runs none of them.',true),
    row(button(FIXED.campaigns,()=>open('campaigns')),button(FIXED.hq,()=>open('hq'))));
  return out;
}
