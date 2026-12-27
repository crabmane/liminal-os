import {storyboardComparisonPanel} from './storyboard-comparison-panel.mjs';
// Manual production storyboard planning; no rendering or automatic canon changes.
export function storyboardPanel({call,say,node,button,row,text,box,storyboardComparisonCall,storyboardComparisonCurrent}){
  const section=node('section',null,{'aria-label':'Media storyboard studio'}),body=node('div');
  const open=button('Open Storyboard Studio',async()=>{
    open.disabled=true;
    try{const v=await call('harnessStoryboardList');if(section.isConnected)mount(v);}
    catch(e){if(section.isConnected)say(e.message);}
    finally{open.disabled=false;}
  });
  section.append(node('h3','Media Production Studio · Storyboard'),
    text('Prepare a timed scene plan from your own story. Exports planning JSON only, not rendered media, approved canon or AI-generated content.',true),open,body);
  function mount(v){
    if(v.reason){body.replaceChildren(text(v.reason,true));return;}
    if(!v.projects.length){body.replaceChildren(text('No existing project. Create one from Command Mode first.',true));return;}
    const project=node('select',null,{'aria-label':'Storyboard project'});
    for(const [i,p] of v.projects.entries())project.append(node('option',p.name,{value:p.id,selected:i===0}));
    const title=node('input',null,{maxlength:120,'aria-label':'Episode title'}),list=node('div'),output=node('div',null,{role:'status','aria-live':'polite'}),content=node('div');
    let busy=false,draft=null,next=0,scenes=[],comparison=null;
    const active=()=>section.isConnected&&body.contains(project);
    const label=(s,x)=>{const l=node('label');l.append(node('span',s),x);return l;};
    function clear(){comparison?.clear();draft=null;content.replaceChildren();output.replaceChildren();sync();}
    function sync(){
      if(!active())return;
      open.disabled=busy;project.disabled=busy;title.disabled=busy;add.disabled=busy||scenes.length>=50;preview.disabled=busy;save.disabled=busy||!draft;
      for(const c of scenes){for(const field of [c.duration,c.shot,c.action,c.sound])field.disabled=busy;c.remove.disabled=busy||scenes.length===1;}
    }
    function insert(){
      if(busy||scenes.length>=50)return;
      const n=++next,field=(name,max)=>node('input',null,{maxlength:max,'aria-label':'Scene '+n+' '+name});
      const duration=node('input',null,{type:'text',inputmode:'numeric',maxlength:8,'aria-label':'Scene '+n+' duration ms'});
      const shot=field('shot',120),action=field('action',600),sound=field('sound note',240);
      const remove=button('Remove scene '+n,()=>{if(busy||scenes.length===1)return;scenes=scenes.filter(x=>x.id!==n);card.remove();clear();});
      const card=box(node('h4','Scene '+n),label('Duration in milliseconds',duration),label('Shot label',shot),label('Action / dialogue',action),label('Sound note (optional)',sound),remove);
      for(const x of [duration,shot,action,sound])x.addEventListener('input',clear);
      scenes.push({id:n,duration,shot,action,sound,remove});list.append(card);clear();
    }
    const add=button('Add storyboard scene',insert);
    const currentInput=()=>{
      const raw=scenes.map(c=>({durationMs:c.duration.value,shot:c.shot.value,action:c.action.value,sound:c.sound.value}));
      if(raw.some(c=>!/^[1-9]\d{0,7}$/.test(c.durationMs)))throw Error('Invalid scene duration');
      return {projectId:project.value,title:title.value,scenes:raw.map(c=>({...c,durationMs:Number(c.durationMs)}))};
    };
    if(storyboardComparisonCall&&storyboardComparisonCurrent)comparison=storyboardComparisonPanel({node,button,text,comparisonCall:storyboardComparisonCall,comparisonCurrent:storyboardComparisonCurrent,view:v,getInput:currentInput,editorCurrent:()=>active()&&!busy});

    const preview=button('Preview exact storyboard',async()=>{
      if(busy||!active())return;
      clear();
      const raw=scenes.map(c=>({durationMs:c.duration.value,shot:c.shot.value,action:c.action.value,sound:c.sound.value}));
      if(raw.some(c=>!/^[1-9]\d{0,7}$/.test(c.durationMs))){output.replaceChildren(text('Enter positive whole millisecond durations.',true));return;}
      busy=true;sync();
      try{
        const p=await call('harnessStoryboardPreview',v.worldId,v.scope,{projectId:project.value,title:title.value,scenes:raw.map(c=>({...c,durationMs:Number(c.durationMs)}))});
        if(!active())return;
        draft=p;output.replaceChildren(text('Exact local storyboard · '+p.scenes+' scenes · '+p.durationMs+' ms · '+p.bytes+' bytes · SHA-256 '+p.sha256),
          text('New '+p.file+' in '+p.projectName+'. No footage or canon has been generated or approved.',true));
        content.replaceChildren(node('pre',p.text,{tabindex:0,'aria-label':'Exact storyboard preview',style:'white-space:pre-wrap;overflow-wrap:anywhere;max-height:24rem;overflow:auto'}));
      }catch(e){if(active())output.replaceChildren(text(e.message,true));}
      finally{busy=false;sync();}
    });
    const save=button('Create new storyboard file…',async()=>{
      if(busy||!draft||!active())return;
      comparison?.clear();const ticket=draft.ticket;busy=true;sync();
      try{
        const r=await call('harnessStoryboardSave',v.worldId,v.scope,ticket);
        if(!active())return;
        draft=null;content.replaceChildren();
        output.replaceChildren(text(r?'Saved verified '+r.file+' · '+r.scenes+' scenes · '+r.durationMs+' ms · '+r.bytes+' bytes · SHA-256 '+r.sha256+'. Local project workspace only.':'Storyboard export cancelled. No file created.',true));
        if(r)say('Verified local storyboard file created.');
      }catch(e){if(active()){draft=null;content.replaceChildren();output.replaceChildren(text(e.message,true));}}
      finally{busy=false;sync();}
    },true,true);
    project.addEventListener('change',clear);title.addEventListener('input',clear);
    body.replaceChildren(text((v.omitted?'Project list capped at 100. ':'')+'Up to 50 ordered scenes; cumulative timing is calculated from your durations, not inferred from footage. Plain text only; do not enter credentials or private data. The fixed new storyboard.json never overwrites.',true),
      label('Storyboard project',project),label('Episode title',title),list,row(add,preview,save),output,content);
    if(comparison)body.append(comparison.section);
    insert();sync();
  }
  return section;
}
