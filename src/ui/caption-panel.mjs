// Owner-authored SRT text preparation. No audio, video, voice or AI generation.
export function captionPanel({call,say,node,button,row,text,box}){
  const section=node('section',null,{'aria-label':'Media Production Studio'}),body=node('div');
  const open=button('Open Media Production Studio',async()=>{
    open.disabled=true;
    try{const v=await call('harnessCaptionList');if(section.isConnected)mount(v);}
    catch(e){if(section.isConnected)say(e.message);}
    finally{open.disabled=false;}
  });
  section.append(node('h3','Media Production Studio · Manual captions'),
    text('Prepare a real SRT subtitle file from your own text and timestamps. No audio transcription, media generation, automatic timing, inference or publishing.',true),open,body);
  function mount(v){
    if(v.reason){body.replaceChildren(text(v.reason,true));return;}
    if(!v.projects.length){body.replaceChildren(text('No existing project. Create one from Command Mode first.',true));return;}
    const project=node('select',null,{'aria-label':'Caption project'});
    for(const [i,p] of v.projects.entries())project.append(node('option',p.name,{value:p.id,selected:i===0}));
    const list=node('div'),output=node('div',null,{role:'status','aria-live':'polite'}),content=node('div');
    let busy=false,draft=null,next=0,cues=[];
    const active=()=>section.isConnected&&body.contains(project);
    const label=(s,x)=>{const l=node('label');l.append(node('span',s),x);return l;};
    function clear(){draft=null;content.replaceChildren();output.replaceChildren();sync();}
    function sync(){
      if(!active())return;
      open.disabled=busy;project.disabled=busy;add.disabled=busy||cues.length>=100;preview.disabled=busy;
      save.disabled=busy||!draft;
      for(const c of cues){c.start.disabled=busy;c.end.disabled=busy;c.caption.disabled=busy;c.remove.disabled=busy||cues.length===1;}
    }
    function insert(){
      if(busy||cues.length>=100)return;
      const n=++next;
      const start=node('input',null,{type:'text',inputmode:'numeric',maxlength:8,'aria-label':'Cue '+n+' start ms'}),end=node('input',null,{type:'text',inputmode:'numeric',maxlength:8,'aria-label':'Cue '+n+' end ms'}),
        caption=node('input',null,{maxlength:400,'aria-label':'Cue '+n+' caption text'});
      const remove=button('Remove cue '+n,()=>{if(busy||cues.length===1)return;cues=cues.filter(x=>x.id!==n);card.remove();clear();});
      const card=box(node('h4','Cue '+n),label('Start in milliseconds',start),label('End in milliseconds',end),label('Caption text (single line)',caption),remove);
      for(const x of [start,end,caption])x.addEventListener('input',clear);
      cues.push({id:n,start,end,caption,remove});list.append(card);clear();
    }
    const add=button('Add caption cue',insert);
    const preview=button('Preview exact SRT',async()=>{
      if(busy||!active())return;
      clear();
      const raw=cues.map(c=>({start:c.start.value,end:c.end.value,text:c.caption.value}));
      if(raw.some(c=>![c.start,c.end].every(x=>/^(0|[1-9]\d{0,7})$/.test(x)))){output.replaceChildren(text('Enter whole nonnegative millisecond timestamps.',true));return;}
      busy=true;sync();
      try{
        const p=await call('harnessCaptionPreview',v.worldId,v.scope,{projectId:project.value,cues:raw.map(c=>({start:Number(c.start),end:Number(c.end),text:c.text}))});
        if(!active())return;
        draft=p;output.replaceChildren(text('Exact local SRT · '+p.cues+' cues · '+p.bytes+' bytes · SHA-256 '+p.sha256),
          text('New '+p.file+' in '+p.projectName+'. No media has been rendered or verified.',true));
        content.replaceChildren(node('pre',p.text,{tabindex:0,'aria-label':'Exact SRT preview',style:'white-space:pre-wrap;overflow-wrap:anywhere;max-height:24rem;overflow:auto'}));
      }catch(e){if(active())output.replaceChildren(text(e.message,true));}
      finally{busy=false;sync();}
    });
    const save=button('Create new SRT file…',async()=>{
      if(busy||!draft||!active())return;
      const ticket=draft.ticket;busy=true;sync();
      try{
        const r=await call('harnessCaptionSave',v.worldId,v.scope,ticket);
        if(!active())return;
        draft=null;content.replaceChildren();
        output.replaceChildren(text(r?'Saved verified '+r.file+' · '+r.cues+' cues · '+r.bytes+' bytes · SHA-256 '+r.sha256+'. Local project workspace only.':'Caption export cancelled. No file created.',true));
        if(r)say('Verified local caption file created.');
      }catch(e){if(active()){draft=null;content.replaceChildren();output.replaceChildren(text(e.message,true));}}
      finally{busy=false;sync();}
    },true,true);
    project.addEventListener('change',clear);
    body.replaceChildren(text((v.omitted?'Project list capped at 100. ':'')+'Enter at most 100 ordered cues, without overlaps, within 24 hours. Plain-text subtitles only; avoid private or credential information. Export uses the fixed new project file captions.srt and never overwrites an existing file.',true),
      label('Caption project',project),list,row(add,preview,save),output,content);
    insert();sync();
  }
  return section;
}
