// Preview only; native confirmation must approve the exact recomputed draft.
export function launchPlanPanel({call,say,open,node,button,row,text,box}){
  const section=node('section'),form=node('div');
  const toggle=button('Open Product Launch Planner',async()=>{
    if(!section.isConnected)return;
    toggle.disabled=true;
    try{const v=await call('harnessKnowledgeState');if(section.isConnected)mount(v);}
    catch(e){if(section.isConnected)say(e.message);}
    finally{toggle.disabled=false;}
  });
  section.append(node('h3','Operations Center · Product Launch Planner'),text('A deterministic starter plan, not AI-generated work or a launch. Save it disabled after review; manually run it from Automation when ready.',true),toggle,form);
  function mount(v){
    const inputs={};
    const field=(key,label,items,max)=>{
      const el=node(items?'select':'input',null,{'aria-label':label,maxlength:max});
      if(items)el.append(node('option','Choose…',{value:'',selected:true}),...items.map(x=>node('option',x.name,{value:x.id})));
      inputs[key]=el;const wrap=node('label');wrap.append(node('span',label),el);return wrap;
    };
    const controls=[field('projectId','Launch project',v.projects),field('name','Launch workflow name',null,60),field('objective','Launch objective',null,1000),
      ...[['research','Research employee'],['campaign','Campaign employee'],['website','Website employee'],['review','Review employee']].map(([k,l])=>field(k,l,v.agents))];
    const result=node('div',null,{'aria-live':'polite'}); let draft=null,busy=false;
    const current=()=>section.isConnected&&form.isConnected;
    const read=()=>Object.fromEntries(Object.entries(inputs).map(([k,x])=>[k,x.value]));
    const review=button('Preview launch plan',async()=>{
      if(busy||!current())return;draft=null;busy=true;sync();
      const input=read();
      try{const p=await call('harnessLaunchPreview',v.worldId,input);
        if(!current())return;
        draft={input,fingerprint:p.fingerprint};
        result.replaceChildren(text('Project: '+p.projectName),text('Objective: '+p.objective),
          ...p.definition.steps.map(s=>box(node('strong',s.title),text('After: '+(s.after.join(', ')||'none')),text(s.goal||s.prompt,true))),
          ...p.assigned.map(a=>text(a.title+' → '+a.name+' ('+a.provider+')',true)),text('Disabled · no schedule · no trigger. Nothing has run.',true));
      }catch(e){if(current())say(e.message);}
      finally{busy=false;sync();}
    });
    const save=button('Save reviewed launch plan…',async()=>{
      if(busy||!current()||!draft)return;busy=true;sync();
      try{const saved=await call('harnessLaunchSave',v.worldId,draft.input,draft.fingerprint);
        if(!current())return;
        if(saved){draft=null;result.replaceChildren(text('Saved disabled workflow '+saved.name+' ('+saved.id+'). No work started.',true));say('Launch plan saved.');}
        else say('Launch plan cancelled. Nothing saved.');
      }catch(e){if(current()){draft=null;say(e.message);}}
      finally{busy=false;sync();}
    },true,true);
    function sync(){if(!current())return;for(const x of Object.values(inputs))x.disabled=busy;review.disabled=busy||Object.values(inputs).some(x=>!x.value?.trim());save.disabled=busy||!draft;toggle.disabled=busy;}
    for(const x of Object.values(inputs))x.addEventListener(x.tagName==='SELECT'?'change':'input',()=>{draft=null;result.replaceChildren();sync();});
    form.replaceChildren(...controls,row(review,save,button('Open Automation Plant',()=>open('automation'))),result);sync();
  }
  return section;
}
