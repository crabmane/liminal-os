const labels={check:'Check links',verify:'Verify evidence',inspect:'Inspect scope',review:'Owner review',draft:'Draft handoff',collect:'Collect artifacts'};
export {labels};

// This editor only changes the declarative JSON. The main-process validator
// remains the authority for accepted actions, dependencies and approval.
export function visualGraphEditor({node,button,text,editor}){
  const host=node('section',null,{'aria-label':'Visual recipe editor',class:'graph-builder'});
  const controls=node('div');
  const notice=node('p',null,{role:'status'});
  host.append(controls,notice);
  const known=(s)=>s&&typeof s.id==='string'&&Object.hasOwn(labels,s.kind)&&
    Array.isArray(s.after)&&s.after.every(x=>typeof x==='string');
  const message=(value)=>{notice.textContent=value;};
  let writeInPlace=false;
  function redraw(){
    controls.replaceChildren();
    let data;
    try{data=JSON.parse(editor.value);}catch{}
    if(typeof data?.name!=='string'||!Array.isArray(data.steps)||data.steps.length>12||
      data.steps.some(s=>!known(s))||new Set(data.steps.map(s=>s.id)).size!==data.steps.length){
      controls.append(text('Fix the advanced JSON to restore visual controls.'));
      return;
    }
    const write=(focus)=>{
      editor.value=JSON.stringify(data,null,2);
      editor.dispatchEvent(new editor.ownerDocument.defaultView.Event('input'));
      if(focus)[...controls.querySelectorAll('[aria-label]')].find(e=>e.getAttribute('aria-label')===focus)?.focus();
    };
    const name=node('input',null,{type:'text',maxlength:'90','aria-label':'Recipe name'});
    name.value=data.name;
    name.addEventListener('input',()=>{
      data.name=name.value;
      writeInPlace=true;
      try{write();}finally{writeInPlace=false;}
    });
    const nameLabel=node('label','Recipe name');nameLabel.append(name);controls.append(nameLabel);
    const cards=node('div',null,{class:'graph-cards'});controls.append(cards);
    const isUpstream=(id,target,seen=new Set())=>{
      if(id===target)return true;
      if(seen.has(id))return false;
      seen.add(id);
      return (data.steps.find(x=>x.id===id)?.after??[]).some(dep=>isUpstream(dep,target,seen));
    };
    for(const s of data.steps){
      const card=node('section',null,{class:'graph-card','aria-label':'Step '+s.id});
      card.append(node('h4',labels[s.kind]),text(s.id,true));
      if(s.kind==='check'){card.append(text('Starting step.',true));cards.append(card);continue;}
      const group=node('fieldset');group.append(node('legend','Wait for'));
      for(const candidate of data.steps){
        if(candidate.id===s.id||candidate.kind==='collect')continue;
        const linked=s.after.includes(candidate.id);
        if(!linked&&isUpstream(candidate.id,s.id))continue;
        const caption=s.id+' after '+candidate.id;
        const tick=node('input',null,{type:'checkbox','aria-label':caption});tick.checked=linked;
        tick.addEventListener('change',()=>{
          if(tick.checked&&s.after.length>=8){tick.checked=false;message('A step can wait for at most eight steps.');return;}
          s.after=tick.checked?[...s.after,candidate.id]:s.after.filter(x=>x!==candidate.id);
          write(caption);message('Dependency updated locally. Save to validate the recipe.');
        });
        const label=node('label');label.append(tick,node('span',candidate.id));group.append(label);
      }
      card.append(group);
      if(['verify','inspect','draft'].includes(s.kind)){
        const next=new Map();
        for(const other of data.steps.filter(x=>x.id!==s.id&&x.after.includes(s.id))){
          const replacement=[...new Set(other.after.flatMap(dep=>dep===s.id?s.after:[dep]))];
          next.set(other.id,replacement);
        }
        if(data.steps.length>5&&[...next.values()].every(x=>x.length<=8)&&
          (s.kind==='inspect'||data.steps.some(x=>x!==s&&x.kind===s.kind))){
          card.append(button('Remove '+s.id,()=>{
            data.steps=data.steps.filter(x=>x!==s);
            for(const other of data.steps)if(next.has(other.id))other.after=next.get(other.id);
            write('New step type');message('Removed '+s.id+' and reconnected its dependents.');
          }));
        }
      }
      cards.append(card);
    }
    const kinds=node('select',null,{'aria-label':'New step type'});
    for(const id of ['inspect','verify','draft'])kinds.append(node('option',labels[id],{value:id}));
    const add=button('Add step',()=>{
      const kind=kinds.value??'inspect';
      const start=data.steps.find(s=>s.kind===(kind==='draft'?'review':'check'));
      const target=data.steps.find(s=>s.kind===(kind==='draft'?'collect':'review'));
      if(!start||!target||data.steps.length>=12||target.after.length>=8){
        message('No room for another step on this branch. The recipe allows 12 steps and eight dependencies per step.');return;
      }
      let id=kind,n=2;while(data.steps.some(s=>s.id===id))id=kind+'-'+n++;
      data.steps.push({id,kind,after:[start.id]});target.after.push(id);
      write('New step type');message('Added '+id+' before '+target.id+'.');
    });
    controls.append(kinds,add);
  }
  editor.addEventListener('input',()=>{if(!writeInPlace)redraw();});
  redraw();
  return {host,redraw};
}
