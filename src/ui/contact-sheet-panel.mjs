// Safe DOM shot-card approximation. The generated HTML is never executed.
export function contactSheetPanel({call,say,node,button,row,text,box}){
  const section=node('section',null,{'aria-label':'Storyboard contact sheet'}),body=node('div');
  const open=button('Open Contact Sheet Desk',async()=>{
    open.disabled=true;
    try{const v=await call('harnessContactSheetList');if(section.isConnected)mount(v);}
    catch(e){if(section.isConnected)say(e.message);}
    finally{open.disabled=false;}
  });
  section.append(node('h3','Media Production Studio · Contact sheet'),
    text('Turn an existing canonical storyboard.json into printable shot cards. No footage or images are rendered; nothing is published.',true),open,body);
  function mount(v){
    if(v.reason){body.replaceChildren(text(v.reason,true));return;}
    if(!v.projects.length){body.replaceChildren(text('No existing project. Create one from Command Mode first.',true));return;}
    const project=node('select',null,{'aria-label':'Contact sheet project'});
    for(const [i,p] of v.projects.entries())project.append(node('option',p.name,{value:p.id,selected:i===0}));
    const output=node('div',null,{role:'status','aria-live':'polite'}),content=node('div');
    let busy=false,draft=null;
    const active=()=>section.isConnected&&body.contains(project);
    const sync=()=>{if(!active())return;open.disabled=busy;project.disabled=busy;preview.disabled=busy;save.disabled=busy||!draft;};
    const clear=()=>{draft=null;content.replaceChildren();output.replaceChildren();sync();};
    const preview=button('Preview contact sheet',async()=>{
      if(busy||!active())return;
      clear();busy=true;sync();
      try{
        const p=await call('harnessContactSheetPreview',v.worldId,v.scope,{projectId:project.value});
        if(!active())return;
        draft=p;
        output.replaceChildren(text('Source storyboard.json · '+p.sourceBytes+' bytes · SHA-256 '+p.sourceSha256),text('Exact new '+p.file+' · '+p.bytes+' bytes · SHA-256 '+p.sha256));
        const visual=node('div',null,{'aria-label':'Contact sheet visual preview',style:'background:#f0f4f2;color:#203b3a;padding:1rem;border-radius:.5rem;overflow-wrap:anywhere'});
        visual.append(node('h4',p.plan.title),node('p',p.plan.scenes.length+' shots · '+p.plan.durationMs+' ms total · planning only'));
        for(const s of p.plan.scenes){
          const card=node('article',null,{style:'background:#fff;color:#203b3a;padding:1rem;border:1px solid #759291;margin:.5rem 0;border-radius:.5rem'});
          card.append(node('p','SHOT '+String(s.number).padStart(2,'0')+' · '+s.startMs+'–'+s.endMs+' ms'),
            node('p','PLANNING FRAME · NO FOOTAGE',{style:'font-size:small'}),node('h4',s.shot,{style:'background:#dce7e2;padding:1rem;text-align:center'}),
            node('p','Action / dialogue: '+s.action),node('p','Sound note: '+(s.sound||'Not specified')));
          visual.append(card);
        }
        const details=node('details');details.append(node('summary','Inspect exact HTML source'),node('pre',p.text,{tabindex:0,'aria-label':'Exact contact sheet HTML',style:'white-space:pre-wrap;overflow-wrap:anywhere;max-height:20rem;overflow:auto'}));
        content.replaceChildren(visual,details);
      }catch(e){if(active())output.replaceChildren(text(e.message,true));}
      finally{busy=false;sync();}
    });
    const save=button('Create new contact sheet…',async()=>{
      if(busy||!draft||!active())return;
      const ticket=draft.ticket;busy=true;sync();
      try{
        const r=await call('harnessContactSheetSave',v.worldId,v.scope,ticket);
        if(!active())return;
        draft=null;content.replaceChildren();output.replaceChildren(text(r?'Saved verified '+r.file+' · '+r.scenes+' shots · '+r.bytes+' bytes · SHA-256 '+r.sha256+'. Local project workspace only.':'Contact sheet export cancelled. No file created.',true));
        if(r)say('Verified local contact sheet created.');
      }catch(e){if(active()){clear();output.replaceChildren(text(e.message,true));}}
      finally{busy=false;sync();}
    },true,true);
    project.addEventListener('change',clear);
    const label=node('label');label.append(node('span','Contact sheet project'),project);
    body.replaceChildren(text((v.omitted?'Project list capped at 100. ':'')+'Read the existing owner-authored storyboard in this project and preview shot cards. The source must still match after confirmation. New storyboard-contact-sheet.html only; no overwrite.',true),label,row(preview,save),output,content);
    sync();
  }
  return section;
}
