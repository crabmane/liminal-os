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
// “Not known” covers both a file that was read and held something else and one nobody has read since a restore.
export const NOW={as_registered:'as registered, by its size and date',moved_on:'not known to be the registered file',missing:'not there now'};
// A path as it is shown: a character that hides itself or turns the reading direction round would make one name look like another.
export const place=s=>String(s).replace(/[\p{Default_Ignorable_Code_Point}\p{Cc}\u2028\u2029\u2800\ufff9-\ufffb]/gu,'?');
export const kindWord=k=>KIND[k]??k;
export const typeWord=t=>TYPE[t]??t;
// The characters of a text that show nothing or turn its reading direction round, each written as its
// code, and how many there are. What writing needs is left alone: joiners and variation signs inside an
// emoji, a joiner after a letter of a script that joins, a direction mark in a line of right-to-left words.
const HIDDEN=/[\p{Default_Ignorable_Code_Point}\u2028\u2029\u2800\ufff9-\ufffb]|(?![\t\n\r])\p{Cc}|\r(?!\n)/gu;
const JOINS=/[\p{Script=Arabic}\p{Script=Syriac}\p{Script=Nko}\p{Script=Mongolian}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Gurmukhi}\p{Script=Gujarati}\p{Script=Oriya}\p{Script=Tamil}\p{Script=Telugu}\p{Script=Kannada}\p{Script=Malayalam}\p{Script=Sinhala}\p{Script=Khmer}\p{Script=Myanmar}]$/u;
const RIGHT=/[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u;
const FLAG=/\u{1f3f4}[\u{e0020}-\u{e007e}]*$/u;
const needed=(c,before,after,line)=>/[\u200c\u200d]/.test(c)&&JOINS.test(before)
  ||c==='\u200d'&&/\p{Extended_Pictographic}[\ufe0f\p{Emoji_Modifier}]*$/u.test(before)&&/^\p{Extended_Pictographic}/u.test(after)
  ||/[\ufe0e\ufe0f]/.test(c)&&(/\p{Extended_Pictographic}$/u.test(before)||/[0-9#*]$/.test(before)&&after.startsWith('\u20e3'))
  ||/[\u200e\u200f\u061c]/.test(c)&&RIGHT.test(line())&&!/[\u200e\u200f\u061c]$/.test(before)
  ||/[\ufe00-\ufe02\u{e0100}-\u{e01ef}]/u.test(c)&&/\p{Unified_Ideograph}$/u.test(before)
  ||/[\u{e0020}-\u{e007f}]/u.test(c)&&FLAG.test(before)&&/^[\u{e0020}-\u{e007e}]*\u{e007f}/u.test(c+after);
export function visible(s){
  let hidden=0;
  const shown=String(s).replace(HIDDEN,(c,at,all)=>{
    const line=()=>all.slice(all.lastIndexOf('\n',at)+1,all.indexOf('\n',at)<0?all.length:all.indexOf('\n',at));
    if(needed(c,all.slice(Math.max(0,at-40),at),all.slice(at+c.length,at+40),line))return c;
    hidden++;return '\\u{'+c.codePointAt(0).toString(16)+'}';
  });
  return {shown,hidden};
}
// Said under such a text, and again where it is approved. Null when there is nothing to say.
export const hiddenWord=(s,approving=false)=>{
  const {hidden:n}=visible(s), one=n===1;
  return !n?null:n+(one?' character':' characters')+' in this text cannot be seen or '+(one?'changes':'change')+' its direction. '+(one?'It is':'Each is')+' written above as a code that begins with \\u.'+(approving?' Your approval is for the text with '+(one?'it':'them')+' in it.':'');
};
// Said over a form whose record says something else than when the writing began, by the slots it is about.
export const movedOn=(what,asks)=>'The saved '+what.join(' and ')+' changed after you began to write here. '
  +(asks?'Compare it with what stands below. The first save is refused, so that nothing is lost unseen; a second one puts what stands below in its place.':'Saving puts what stands below in its place.');
// Which model an agent has off this computer, by the same facts the Sales Floor and the Model Lab show.
// A setting this build refuses cannot be placed, so it counts too.
export const offDevice=routes=>new Map(routes.map(r=>[r.agentId,[r.primary,...r.fallbacks].find(p=>p.where!=='here'||p.problem)??null]));
export const agentWord=(a,off)=>a.name+(a.scripted?SCRIPTED:'')+(!off?'':off.problem?' (a model setting this build refuses)':' (a model off this computer)');
export const goesWord=(off,handed)=>!off?'':off.problem?'This agent has a model setting this build refuses, so where it runs cannot be told. Fix it in the Model Lab before you ask.'
  :'This agent has a model '+off.place+' ('+off.label+'). When that model is used, '+handed+' are sent there.';
// Who wrote the proposal that waits. A writer the record does not name is counted as a script.
export const writerWord=r=>r.proposalBy==null?'a writer the record does not name (counted as scripted, not AI)':r.proposalBy+(r.proposalScripted?SCRIPTED:'');
// What is known of a draft that was asked for, by the state of its task: only a running one is being written.
export const drafting=r=>!!r.proposalTaskStatus&&!['done','failed','cancelled'].includes(r.proposalTaskStatus);
export const draftWord=r=>{
  const who=(r.writingBy??'An agent')+(r.writingScripted?SCRIPTED:''), waits=who+'’s task for a draft waits for ';
  return {queued:who+' is asked for a draft, and the task waits for its turn',running:who+' is writing a draft',approval:waits+'your approval of a step',waiting:waits+'other work to end'}[r.proposalTaskStatus]??who+' is asked for a draft (task '+r.proposalTaskStatus+')';
};
export const draftLine=r=>draftWord(r)+'.'+(r.state!=='draft'?' It is taken only if this is a draft when the task ends.':r.proposal?' The proposal below stays until that draft arrives.':'');
// The name each production's controls carry, given over ALL productions, so that a list of some of them
// (the files a campaign piece can take) calls each one what the studio calls it.
export const productionNames=list=>nameAll(list,{label:p=>p.name,made:p=>p.createdAt,reserved:['new production',...Object.values(FIXED)],forms:every(ITEM)});

// What was typed or picked and how each box was left, kept between draws for a page that is drawn again
// under the owner: under a record's id and the control's part on the page (never its name, which moves
// when the record is renamed), and put back on the next draw. With what was typed is kept what the
// record said when the typing began, so a text is never put over one its writer did not see.
const key=(scope,slot)=>scope+'\u0000'+slot;
export function keeper(){
  const typed=new Map(), folds=new Map();
  const drop=gone=>{for(const m of [typed,folds])for(const k of [...m.keys()])if(gone(k.slice(0,k.indexOf('\u0000'))))m.delete(k);};
  return {
    dropAll:scope=>drop(s=>s===scope),
    // What was kept for a record that is not there any more goes with it, so a later one of the same name starts clean.
    only:live=>drop(s=>!live(s)),
    // The controls of one scope: a record at this revision, or the form for a new one.
    controls(node,scope,revision=0){
      const says=new Map(), of=slot=>typed.get(key(scope,slot));
      const hold=(slot,el,event,now)=>{
        const t=of(slot);says.set(slot,now);
        if(t?.told){t.told=false;t.seen=now;}
        el.addEventListener(event,()=>{const k=of(slot);typed.set(key(scope,slot),{...(k??{base:now,revision}),value:el.value});});
        return el;
      };
      const put=(slot,el,value)=>{const now=String(value??'');el.value=of(slot)?.value??now;return hold(slot,el,'input',now);};
      const newer=(...slots)=>slots.filter(s=>{const t=of(s);return !!t&&t.base!==says.get(s)&&t.value!==says.get(s);});
      return {
        // The slots whose record says something else than when the typing in them began.
        newer,
        // The revision a save names: the one the oldest such text was typed against, until its writer was
        // told what the record says now. The harness refuses that one, and nothing is lost on either side.
        against:(...slots)=>Math.min(revision,...newer(...slots).filter(s=>of(s).seen!==says.get(s)).map(s=>of(s).revision)),
        // The writer was told that the record moved on. What the next draw shows is what they have then seen.
        told:(...slots)=>{for(const s of slots){const t=of(s);if(t)t.told=true;}},
        forget:(...slots)=>{for(const s of slots)typed.delete(key(scope,s));},
        select:(slot,caption,items,value)=>{
          const s=node('select',null,{'aria-label':caption}), had=of(slot)?.value, now=String(value??items[0]?.[0]??''), pick=items.some(([v])=>String(v)===had)?had:now;
          for(const [v,label] of items)s.append(node('option',label,{value:String(v),...(String(v)===pick?{selected:''}:{})}));
          return hold(slot,s,'change',now);
        },
        line:(slot,caption,value,max,extra={})=>put(slot,node('input',null,{type:'text',maxlength:String(max),'aria-label':caption,...extra}),value),
        area:(slot,caption,value,rows=4)=>put(slot,node('textarea',null,{rows:String(rows),'aria-label':caption}),value),
        // A box that folds stays as the owner left it, open or shut. Until they touch it, it is as the page thinks best.
        fold:(slot,cls,caption,open=false)=>{
          const d=node('details',null,{class:cls}), k=key(scope,slot);
          d.open=folds.has(k)?folds.get(k):open;
          d.addEventListener('toggle',()=>folds.set(k,d.open));
          d.append(node('summary',caption));
          return d;
        },
        unfold:slot=>folds.delete(key(scope,slot)),
      };
    },
  };
}
// A press on a page that keeps what was typed. A refusal draws it again as well, for it is often the page
// that is out of date, and then the harness' “Reload” is no advice here: the page has just done it.
const OLD=/^This changed since you opened it\./;
export const MOVED='Nothing was done: this changed after the page was drawn. The page now shows it as it is, and what you typed or picked is kept. Look at it, then press again if you still want to.';
export const COMPARE='Nothing was saved: this changed after you began to write. The page now shows what is saved, and your words are kept in the form. Compare them, then save again to put yours in its place.';
export const presser=act=>(fn,{old=MOVED,told}={})=>act(async()=>{
  try{await fn();}catch(e){if(!OLD.test(e?.message))throw e;told?.();throw Error(old);}
},{redraw:true});
// Kept between draws: the open production, the one being changed, a removal
// waiting for a second press, the files found for one production (looked for when asked, not on every
// draw), and what was typed or picked: this page is drawn again on every live event.
const ui={open:null,edit:null,confirm:null,found:null}, kept=keeper();
const NEW='new';
const show=id=>{ui.open=id;ui.edit=null;ui.confirm=null;ui.found=null;};

export async function studioPanel(ctx){
  const {call,say,open,node,button,row,text,box}=ctx, act=presser(ctx.act);
  const desk=await call('harnessMedia'), state=await call('harnessState'), tools=await call('harnessMediaTools'), off=offDevice((await call('harnessModels')).routes);
  const live=new Set([NEW,...desk.productions.map(p=>p.id)]);
  kept.only(s=>live.has(s));
  let shown=null;
  if(ui.open){try{shown=await call('harnessMediaItem',ui.open);}catch{show(null);}}
  const out=node('section',null,{class:'studio'});
  const field=(name,el)=>{const label=node('label');label.append(node('span',name),el);return label;};
  const chosen=s=>[...s.querySelectorAll('option')].find(o=>o.selected)?.getAttribute('value')??s.value??'';
  const size=n=>n<1024?n+' bytes':n<1048576?(n/1024).toFixed(1)+' KB':n<1073741824?(n/1048576).toFixed(1)+' MB':(n/1073741824).toFixed(2)+' GB';
  const when=at=>new Date(at).toLocaleString();
  const count=(n,one,many)=>n+' '+(n===1?one:many);
  const words=(cls,s)=>{const pre=node('pre',null,{class:cls}), note=hiddenWord(s);pre.textContent=visible(s).shown;return note?[pre,text(note)]:[pre];};
  const isFile=k=>desk.kinds.file.includes(k);

  out.append(text('Scripts, storyboards, subtitles, carousel copy and voice scripts are written here. The app makes no image, no video and no voice itself: you make the file with another program and register it here. Nothing here is published.'),
    text('Your approval is for exactly one text or one file, known by its hash. Another text, or other contents in the file, is another thing to approve. An agent’s draft is a proposal you use or drop; it approves nothing.',true));

  out.append(node('h3','Productions ('+desk.productions.length+')'));
  if(!desk.productions.length)out.append(text('None yet. Start one below.',true));
  const named=productionNames(desk.productions);
  for(const p of desk.productions){
    const name=named.get(p.id), isOpen=ui.open===p.id&&!!shown, file=isFile(p.kind);
    // A row knows what the record says. Whether an approved file is still that file takes a look at it, which opening the production does.
    const stateWord=p.state!=='approved'?STATE[p.state]:isOpen?(shown.approvalHolds?'Approved':shown.assets.some(a=>a.approved&&a.now==='missing')?'Approved, but the file is not there now':'Approved, but what is at the file’s place is not known to be the approved file'):file?'Approved (open it to see whether the file is still the approved one)':'Approved';
    const parts=[node('strong',p.name),text([kindWord(p.kind),stateWord,p.projectName?'project '+p.projectName:'',file?(p.versions?count(p.versions,'version','versions'):'no file yet'):p.written?'':'no text yet',
      p.attached?'attached to a campaign piece':'',drafting(p)?draftWord(p):'',p.proposalWaits?'a proposal waits for you':''].filter(Boolean).join(' · '),true)];
    if(!isOpen){parts.push(row(button(ITEM.open(name),()=>act(async()=>show(p.id)))));out.append(box(...parts));continue;}
    const x=shown, c=kept.controls(node,x.id,x.revision), newest=x.assets[0]??null, approved=x.assets.find(a=>a.approved)??null, full=x.assets.length>=desk.limits.assets;
    if(x.brief)parts.push(text('Brief:',true),...words('studio-text',x.brief));
    if(x.note&&x.state==='draft')parts.push(text('Sent back: '+x.note,true));

    if(!file){
      parts.push(node('h4','The text'));
      parts.push(...(x.body?words('studio-text',x.body):[text('No text yet.',true)]));
      if(x.state==='approved')parts.push(text('Approved '+when(x.approvedAt)+', for exactly this text. A new text ends the approval.'));
      if(x.state==='review')parts.push(text('Approving is for exactly the text above, character for character.',true));
      if(x.kind==='subtitles')parts.push(text('Subtitles are read when you send them for review and again when you approve them: every cue needs times that can be read. SRT and WebVTT are taken.',true));
    }else{
      // Facts about each file, in words and numbers that were read. The file itself is never put on the page: not even a picture.
      parts.push(node('h4','The file'),text('There is no preview: the app does not show or play a file. It tells you the type by its first bytes, the size, the date and a hash of the whole contents. It does not know a length, a picture size or a sound level.',true));
      // Another thing than the registered file is at its place. What is said to do is what the harness would take.
      const other=(y,a)=>{
        const at=place(y.path), mine=a.approved?' Your approval is not for it.':'', same=y.found&&x.assets.find(b=>b.sha256===y.found.sha256);
        if(!y.found)return 'What is at '+at+' now was not read: it is a folder, a link, an empty file or one that is too large. It is not version '+y.version+'.'+mine+' Put the registered file back'+(full?'.':', or register another one.');
        if(same)return 'Read whole: '+at+' holds what was registered as version '+same.version+', not version '+y.version+'.'+mine+(same===newest?' Version '+same.version+' is the newest.':full?' Put the file of version '+y.version+' back.':' The newest is version '+newest.version+'. Put its file back, or register this one to make it the newest again.');
        return 'Read whole: '+at+' does not hold what was registered as version '+y.version+'.'+mine
          +(full?' Put the registered file back: this production keeps no more versions.':y.canRegister?' Register it to make it a new version.':' What is there now is not a file this production takes. Put the registered file back, or register another one.');
      };
      const about=a=>{
        const hash=node('code',null,{class:'studio-hash'}), p=node('p',null,{class:'muted'});
        hash.textContent=a.sha256;p.append('Hash of version '+a.version+': ',hash);
        return box(node('strong','Version '+a.version),
          text([typeWord(a.type),size(a.bytes),place(a.path),'registered '+when(a.registeredAt),a.approved?'the approved version':'',a.attached?'attached to '+count(a.attached,'campaign piece','campaign pieces'):''].filter(Boolean).join(' · '),true),
          text(a.now==='as_registered'?'The file is '+NOW.as_registered+'. That is a comparison, not a proof: Verify reads the whole file.'
            :a.now==='missing'?'The file is '+NOW.missing+'.':'The file is '+NOW.moved_on+': its size or date is another one, nobody has read it since a backup was restored, or reading it found other contents. Verify reads the whole file and tells which.',a.now==='as_registered'),
          p,row(button(verify(name,a.version),()=>act(async()=>{
            const y=await call('harnessMediaVerify',a.id);
            say(y.state==='same'?'Read whole: '+place(y.path)+' holds exactly what was registered as version '+y.version+'.':y.state==='missing'?'There is no file at '+place(y.path)+' now.':other(y,a));}))));
      };
      if(!newest)parts.push(text('No file yet.'));
      else parts.push(about(newest));
      if(x.assets.length>1){const d=c.fold('older','studio-older',ITEM.older(name));d.append(...x.assets.slice(1).map(about));parts.push(d);}
      if(x.state==='approved')parts.push(text(x.approvalHolds?'Approved '+when(x.approvedAt)+', for exactly version '+approved.version+'. The file is read again whenever the approval is used.'
        :approved?.now==='missing'?'The approval was for version '+approved.version+', and that file is not there now. Put it back'+(full?'.':', or register another file and have it approved.')
        :'The approval was for version '+(approved?.version??'?')+', and the file is '+NOW.moved_on+'. Verify it: if it holds other contents, the approval is not for them.'));

      // A file comes from the project's workspace, or is copied into it from the system's own dialog.
      parts.push(node('h4','Another file'));
      if(full)parts.push(text('This production has '+x.assets.length+' versions, which is as many as it keeps. Start another production for the next file.'));
      else{
        parts.push(text('Look for files the project’s folder already holds, or bring one in from anywhere on this computer: it is copied into the folder media/ of the project, and the file you pick stays where it is.'
          +(x.state==='draft'?'':' Other contents make this a draft again'+(x.state==='approved'?', and end the approval':'')+'.')+(newest?.attached?' A campaign piece keeps the version it has.':''),true));
        parts.push(row(button(ITEM.look(name),()=>act(async()=>{ui.found={id:x.id,...await call('harnessMediaCandidates',x.id)};say(ui.found.files.length?count(ui.found.files.length,'file','files')+' found.':none(ui.found)+'.');})),
          button(ITEM.bring(name),()=>act(async()=>{const y=await call('harnessMediaBringIn',x.id,x.revision);if(!y){say('Nothing was brought in.');return;}ui.found=null;c.forget('pick');say(registered(y));}))));
        if(ui.found?.id===x.id){
          const list=ui.found.files;
          if(!list.length)parts.push(text(none(ui.found)+' in the project’s folder. A file is known by its first bytes, not by its name.'));
          else{
            const pick=c.select('pick',ITEM.pick(name),list.map(f=>[f.rel,place(f.rel)+' · '+typeWord(f.type)+' · '+size(f.bytes)+' · '+when(f.mtimeMs)]));
            parts.push(row(field('Found in the project’s folder, newest first',pick),button(ITEM.register(name),()=>act(async()=>{
              const y=await call('harnessMediaRegister',x.id,{path:chosen(pick)},x.revision);ui.found=null;c.forget('pick');say(registered(y));}),true)));
          }
          // Counted by the harness and never listed: they are there, and they could not be registered from where they are.
          if(ui.found.leftOut)parts.push(text(count(ui.found.leftOut,FOUND[x.kind]+' is','files of this kind are')+' in the folder under a name, or in a folder with a name, that this app cannot use. Rename what has it, or bring the file in: the copy gets a name that works.'));
          if(ui.found.tooLarge)parts.push(text(count(ui.found.tooLarge,FOUND[x.kind]+' is','files of this kind are')+' in the folder and too large to register. Make a smaller one.'));
          if(ui.found.more)parts.push(text('The folder holds more than was looked through or is listed. A file that is not here can be brought in.',true));
        }
      }
      function none(f){return 'No '+FOUND[x.kind]+(f.leftOut||f.tooLarge?' that can be registered':'')+' was found';}
      // What registering did, by what the harness answers: the same contents are never listed twice. The place
      // named is the recorded one: a file that is brought in is a copy with a path of its own.
      function registered(y){
        const r=y.registered, again=x.state==='draft'?'':' It is a draft again'+(x.state==='approved'?': the approval was for another file':'')+'.';
        if(r.result==='registered')return 'Registered as version '+r.version+'.'+again;
        if(r.result==='again')return 'These contents were registered here before. They are the newest again, as version '+r.version+'.'+again;
        return 'These contents are registered here already, as version '+r.version+'.'+(r.result==='moved'?' Its place is now '+place(y.assets.find(a=>a.id===r.assetId).path)+'.':'');
      }
    }

    // The agent's part: a real task whose report waits as a proposal. Only a text can be asked for.
    if(!file){
      if(drafting(x))parts.push(text(draftLine(x),true));
      else if(['failed','cancelled'].includes(x.proposalTaskStatus))parts.push(text('The last task for a draft '+(x.proposalTaskStatus==='failed'?'failed':'was cancelled')+' and left nothing to use.',true));
      if(x.proposal)parts.push(text('Proposal by '+writerWord(x)+'. It is not the text until you use it'+(x.body&&x.state==='draft'?', and then it takes the place of the text above':'')+':'),...words('studio-text studio-proposal',x.proposal),
        // Used only while the production is a draft; dropped in any state, so none is left on one that moved on.
        row(...(x.state==='draft'?[button(ITEM.use(name),()=>act(async()=>{await call('harnessMediaUseProposal',x.id,x.revision);say('The proposal is now the text. It is still a draft.');}),true)]:[]),
          button(ITEM.drop(name),()=>act(async()=>{await call('harnessMediaDropProposal',x.id,x.revision);say('Proposal dropped.');}))));
      if(x.state==='draft'&&!drafting(x)){
        if(!state.agents.length)parts.push(text('There is no agent to ask for a draft yet.',true));
        else{
          const agent=c.select('agent',ITEM.agent(name),state.agents.map(a=>[a.id,agentWord(a,off.get(a.id))])), goes=text(''), ask=c.line('ask',ITEM.ask(name),'',desk.limits.ask,{placeholder:'tone, length, what to stress'});
          // Said before the owner asks: a model that runs elsewhere is handed the owner's own words.
          const tell=()=>{goes.textContent=goesWord(off.get(chosen(agent)),'the brief, the text so far, your brand notes and what you ask for');};
          agent.addEventListener('change',tell);tell();
          const d=c.fold('asking','studio-ask',ITEM.drafting(name));
          d.append(box(text('A real task in the production’s project. The agent is handed the brief, the text so far and your three newest active brand notes from headquarters, each shortened if it is long, as quoted data. Its report is shown here as a proposal. No picture, video or sound is made.'+(x.proposal?' The proposal that waits now stays until the new one arrives.':''),true),
            field('Agent',agent),field('What you ask for',ask),goes,row(button(ITEM.draft(name),()=>act(async()=>{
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
      const newer=c.newer(...slots).map(s=>s==='body'?'text':s);
      parts.push(box(...(newer.length?[text(movedOn(newer,c.against(...slots)<x.revision))]:[]),
        ...(!file&&x.state!=='draft'?[text('A new text is a new thing to approve: this becomes a draft again. A new name or brief does not change that.',true)]:[]),
        field('Name',f.name),field('Brief: what it is for and what it must say or show',f.brief),...(file?[]:[field('Text',f.body)]),
        row(button(ITEM.save(name),()=>act(async()=>{
          const y=await call('harnessMediaUpdate',x.id,Object.fromEntries(slots.map(s=>[s,f[s].value])),c.against(...slots));ui.edit=null;c.forget(...slots);
          say(y.revision===x.revision?'Nothing changed.':y.state!==x.state?'Saved. It is a draft again: '+(x.state==='approved'?'the approval was for the earlier text.':'the review was of the earlier text.'):'Saved.');},{old:COMPARE,told:()=>c.told(...slots)}),true),
          button(ITEM.leave(name),()=>act(async()=>{ui.edit=null;c.forget(...slots);})))));
    }else{
      const acts=[], ready=file?newest?.now==='as_registered':!!x.body;
      // Offered when the harness would take it. What stands in the way is said instead.
      const missing=!file?'Write the text first: there is nothing to look at yet.':!newest?'Register a file first: there is nothing to look at yet.':newest.now==='missing'?'The newest file is not there now. Put it back'+(full?'':', or register another one')+' before going on.'
        :'The newest file is '+NOW.moved_on+'. Verify it first. If it holds other contents, '+(full?'':'register them, or ')+'put the file of version '+newest.version+' back.';
      if(x.state==='draft'){
        if(ready)acts.push(button(ITEM.send(name),()=>act(async()=>{await call('harnessMediaSubmit',x.id,{sha:x.sha},x.revision);say(file?'In review, for version '+newest.version+' as it is now.':'In review, for the text as it is now.');})));
        else parts.push(text(missing,true));
        if(ready&&drafting(x))parts.push(text('An agent’s task for a draft is still open. Its draft is taken only if this is a draft when the task ends.',true));
      }
      if(x.state==='review'){
        const seen=file?null:hiddenWord(x.body,true), why=c.line('why',ITEM.why(name),'',desk.limits.note,{placeholder:'what to change'});
        if(ready)acts.push(button((file?ITEM.file:ITEM.text)(name),()=>act(async()=>{await call('harnessMediaApprove',x.id,{sha:x.sha},x.revision);say(file?'Approved, for exactly this file: it was read whole just now. Nothing was published.':'Approved, for exactly this text. Nothing was published.');}),true));
        else parts.push(text(missing,true));
        if(seen)parts.push(text(seen));
        acts.push(why,button(ITEM.back(name),()=>act(async()=>{await call('harnessMediaSendBack',x.id,{note:why.value},x.revision);c.forget('why');say('A draft again.');})));
      }
      if(x.state==='approved')acts.push(button(ITEM.back(name),()=>act(async()=>{await call('harnessMediaSendBack',x.id,{},x.revision);say('A draft again. The approval has ended.');})));
      acts.push(button(ITEM.edit(name),()=>act(async()=>{ui.edit=x.id;ui.confirm=null;})));
      parts.push(row(...acts));
    }
    if(x.attached){
      // A piece recorded as published keeps its files as they went out: there is no Detach for it.
      const out=x.published, held=x.attached-out, piece=n=>n===1?'a campaign piece':n+' campaign pieces';
      if(held)parts.push(text('A file of this production is attached to '+piece(held)+', so it cannot be removed. Detach it at the Campaign Desk first.',true));
      if(out)parts.push(text('A file of this production is '+(held?'also ':'')+'part of '+piece(out)+' recorded as published, and stays there as it went out. The production can be removed only after '+(out===1?'that piece is':'those pieces are')+' removed at the Campaign Desk.',true));
    }
    parts.push(row(button(ITEM.close(name),()=>act(async()=>show(null))),
      ...(x.attached?[]:ui.confirm===x.id?[button(ITEM.removeNow(name),()=>act(async()=>{const r=await call('harnessMediaRemove',x.id,x.revision);show(null);
        say('Production removed'+(file?'. Its files were left where they are.':', with its text.')+(r.cancelled?' '+count(r.cancelled,'task that was writing a draft for it was','tasks that were writing drafts for it were')+' cancelled.':''));})),button(ITEM.keep(name),()=>act(async()=>{ui.confirm=null;}))]
        :[button(ITEM.remove(name),()=>act(async()=>{ui.confirm=x.id;ui.edit=null;}))])));
    out.append(box(...parts));
  }

  const n=kept.controls(node,NEW), kinds=[...desk.kinds.text.map(k=>[k,kindWord(k)+': a text, written here']),...desk.kinds.file.map(k=>[k,kindWord(k)+': a file you make elsewhere'])];
  const adder=n.fold('add','studio-add',FIXED.add,!desk.productions.length);
  if(!state.projects.length)adder.append(text('A production belongs to a project, whose folder holds its files. Create a project first.',true));
  else if(desk.productions.length>=desk.limits.productions)adder.append(text('The studio keeps up to '+desk.limits.productions+' productions. Remove one first.',true));
  else{
    const ns={project:n.select('project',FIXED.project,state.projects.map(p=>[p.id,p.name])),kind:n.select('kind',FIXED.kind,kinds),name:n.line('name',FIXED.name,'',desk.limits.name),brief:n.area('brief',FIXED.brief,'',4)};
    adder.append(box(field('Project',ns.project),field('Kind',ns.kind),field('Name',ns.name),field('Brief: what it is for and what it must say or show',ns.brief),
      row(button(FIXED.save,()=>act(async()=>{const y=await call('harnessMediaCreate',{projectId:chosen(ns.project),kind:chosen(ns.kind),name:ns.name.value,brief:ns.brief.value});show(y.id);kept.dropAll(NEW);say('Started “'+y.name+'”, a draft.');}),true))));
  }
  out.append(adder);

  // What it would take to make a file here, as the harness says it. A program that was found is only found: nothing here runs it.
  out.append(node('h3','Making images, video and voices'),...Object.entries(tools.generation).map(([k,g])=>text((MAKING[k]??k)+': '+(g.state==='not_configured'?'not configured':g.state)+'. '+(g.needs?'What it needs: '+g.needs:''))),
    text('Looked for by name on this computer: '+tools.programs.map(p=>p.name+(p.found?' was found':' was not found')).join(', ')+'. This screen runs none of them.',true),
    row(button(FIXED.campaigns,()=>open('campaigns')),button(FIXED.hq,()=>open('hq'))));
  return out;
}
