const labels={check:'Check links',verify:'Verify evidence',inspect:'Inspect scope',review:'Owner review',draft:'Draft handoff',collect:'Collect artifacts'};
export {labels};

const CARD_MIME='application/x-liminal-recipe-card';
const STEP_ID=/^[a-z][a-z0-9-]{0,35}(?![\s\S])/;
let dragSequence=0;
const exact=(value,keys)=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&
  Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
// A move is deliberately narrower than the main editor's repair tools:
// it accepts only an already valid, topologically ordered draft, so the
// native DFS normalizer will preserve the selected order on explicit save.
export function reorderableSteps(data){
  if(!exact(data,['name','steps'])||typeof data.name!=='string'||!data.name.trim()||
     data.name.length>90||/[\p{Cc}\p{Cf}]/u.test(data.name)||!Array.isArray(data.steps)||data.steps.length<5||data.steps.length>12)return false;
  const ancestors=new Map(),byId=new Map(),counts=new Map();
  for(const s of data.steps){
    if(!exact(s,['id','kind','after'])||typeof s.id!=='string'||!STEP_ID.test(s.id)||byId.has(s.id)||
       typeof s.kind!=='string'||!Object.hasOwn(labels,s.kind)||!Array.isArray(s.after)||s.after.length>8||
       new Set(s.after).size!==s.after.length||s.after.some(id=>typeof id!=='string'||!ancestors.has(id)))return false;
    const upstream=new Set();
    for(const id of s.after){upstream.add(id);for(const parent of ancestors.get(id))upstream.add(parent);}
    ancestors.set(s.id,upstream);byId.set(s.id,s);counts.set(s.kind,(counts.get(s.kind)??0)+1);
  }
  if(['check','review','collect'].some(k=>counts.get(k)!==1)||!counts.get('verify')||!counts.get('draft'))return false;
  const roots=data.steps.filter(s=>s.after.length===0);
  const terminals=data.steps.filter(s=>!data.steps.some(t=>t.after.includes(s.id)));
  if(roots.length!==1||roots[0].kind!=='check'||terminals.length!==1||terminals[0].kind!=='collect')return false;
  const has=(s,k)=>[...ancestors.get(s.id)].some(id=>byId.get(id).kind===k);
  return data.steps.every(s=>!(s.kind==='review'&&!has(s,'verify')||s.kind==='draft'&&!has(s,'review')||
    s.kind==='collect'&&ancestors.get(s.id).size!==data.steps.length-1));
}
// Insert into the original target position. Never rewrite ID/kind/after
// arrays, add a new step or change a gate. Null means no permitted move.
export function moveStepOrder(data,source,target){
  if(!reorderableSteps(data)||source===target)return null;
  const from=data.steps.findIndex(s=>s.id===source),to=data.steps.findIndex(s=>s.id===target);
  if(from<0||to<0)return null;
  const steps=[...data.steps];steps.splice(from,1);steps.splice(to,0,data.steps[from]);
  return reorderableSteps({...data,steps})?steps:null;
}


// This editor only changes the declarative JSON. The main-process validator
// remains the authority for accepted actions, dependencies and approval.
export function visualGraphEditor({node,button,text,editor,isCurrent}){
  const host=node('section',null,{'aria-label':'Visual recipe editor',class:'graph-builder'});
  const controls=node('div');
  const notice=node('p',null,{role:'status'});
  host.append(controls,notice);
  const known=(s)=>s&&typeof s.id==='string'&&typeof s.kind==='string'&&Object.hasOwn(labels,s.kind)&&
    Array.isArray(s.after)&&s.after.every(x=>typeof x==='string');
  const message=(value)=>{notice.textContent=value;};
  let writeInPlace=false,generation=0,disposed=false,drag=null;
  const live=()=>!disposed&&host.isConnected!==false&&editor.isConnected!==false&&
    (typeof isCurrent!=='function'||isCurrent());
  function redraw(){
    drag=null;
    const ticket=++generation;
    let expected=editor.value;
    controls.replaceChildren();
    let data;
    try{if(typeof expected==='string'&&expected.length<=8192&&new TextEncoder().encode(expected).length<=8192)data=JSON.parse(expected);}catch{}
    const current=()=>live()&&ticket===generation&&editor.value===expected;
    if(typeof data?.name!=='string'||!Array.isArray(data.steps)||data.steps.length>12||
      data.steps.some(s=>!known(s))||new Set(data.steps.map(s=>s.id)).size!==data.steps.length){
      controls.append(text('Fix the advanced JSON to restore visual controls.'));
      return;
    }
    const write=(focus)=>{
      if(!current())return false;
      drag=null;
      expected=editor.value=JSON.stringify(data,null,2);
      editor.dispatchEvent(new editor.ownerDocument.defaultView.Event('input'));
      if(focus)[...controls.querySelectorAll('[aria-label]')].find(e=>e.getAttribute('aria-label')===focus)?.focus();
      return true;
    };
    const name=node('input',null,{type:'text',maxlength:'90','aria-label':'Recipe name'});
    name.value=data.name;
    name.addEventListener('input',()=>{
      if(!current())return;
      data.name=name.value;
      writeInPlace=true;
      try{write();refreshOrderControls();}finally{writeInPlace=false;}
    });
    const nameLabel=node('label','Recipe name');nameLabel.append(name);controls.append(nameLabel);
    const hint=text('',true);
    const cards=node('div',null,{class:'graph-cards'});controls.append(hint,cards);
    const orderControls=[];
    function refreshOrderControls(){
      const enabled=reorderableSteps(data);
      hint.textContent=enabled?'Drag a card onto another card, or use Move earlier/later. Dependencies and approval gates stay fixed. Save and preview the revised order before running.':
        'Card moving is unavailable until the draft is valid and its dependencies appear earlier. Fix the draft or save it for validation first.';
      for(const item of orderControls){
        const earlier=!!moveStepOrder(data,item.id,item.prev),later=!!moveStepOrder(data,item.id,item.next);
        item.earlier.disabled=!earlier;item.later.disabled=!later;
        // A drag may move across multiple independent cards even when an
        // adjacent move is blocked only if its proposed final order is valid.
        const movable=enabled&&data.steps.some(other=>moveStepOrder(data,item.id,other.id));
        item.handle.setAttribute?.('draggable',movable?'true':'false');
      }
    }
    const move=(source,target)=>{
      if(!current())return false;
      const steps=moveStepOrder(data,source,target);
      if(!steps){message('Card order unchanged. Every dependency must stay before its dependents.');return false;}
      data.steps=steps;
      if(write('Step '+source)){message('Moved '+source+' locally. Dependencies unchanged. Save and preview the new revision.');return true;}
      return false;
    };
    const internalDrag=(event)=>{
      if(!current()||!drag||drag.ticket!==ticket||drag.draft!==expected||!event.dataTransfer)return false;
      try{
        const types=Array.from(event.dataTransfer.types??[]);
        return types.length===1&&types[0]===CARD_MIME;
      }catch{return false;}
    };
    const isUpstream=(id,target,seen=new Set())=>{
      if(id===target)return true;
      if(seen.has(id))return false;
      seen.add(id);
      return (data.steps.find(x=>x.id===id)?.after??[]).some(dep=>isUpstream(dep,target,seen));
    };
    for(const s of data.steps){
      const card=node('section',null,{class:'graph-card','aria-label':'Step '+s.id,tabindex:'-1'});
      card.append(node('h4',labels[s.kind]),text(s.id,true));
      const at=data.steps.indexOf(s),prev=data.steps[at-1]?.id,next=data.steps[at+1]?.id;
      const handle=node('span','Drag card',{class:'graph-drag-handle',draggable:'false','aria-hidden':'true'});
      const earlier=button('Move earlier',()=>move(s.id,prev),false,true);
      const later=button('Move later',()=>move(s.id,next),false,true);
      earlier.setAttribute?.('aria-label','Move '+s.id+' earlier');later.setAttribute?.('aria-label','Move '+s.id+' later');
      const moves=node('div',null,{class:'graph-order'});moves.append(handle,earlier,later);card.append(moves);
      orderControls.push({id:s.id,prev,next,handle,earlier,later});
      handle.addEventListener('dragstart',event=>{
        if(!current()){event.preventDefault?.();return;}
        drag=null;
        if(!event.dataTransfer||!data.steps.some(candidate=>moveStepOrder(data,s.id,candidate.id))){event.preventDefault?.();return;}
        const token='recipe-card-'+(++dragSequence);
        try{
          event.dataTransfer.clearData();
          event.dataTransfer.setData(CARD_MIME,token);
          event.dataTransfer.effectAllowed='move';
          drag={ticket,draft:expected,source:s.id,token};
        }catch{event.preventDefault?.();drag=null;}
      });
      handle.addEventListener('dragend',()=>{if(drag?.ticket===ticket&&drag.source===s.id)drag=null;});
      card.addEventListener('dragover',event=>{
        // Ignore foreign text/files. Only an active local handle may
        // propose a move; the payload is never interpreted as an ID.
        event.preventDefault?.();
        try{if(event.dataTransfer)event.dataTransfer.dropEffect=internalDrag(event)&&moveStepOrder(data,drag.source,s.id)?'move':'none';}catch{}
      });
      card.addEventListener('drop',event=>{
        event.preventDefault?.();event.stopPropagation?.();
        if(!internalDrag(event))return;
        const active=drag;drag=null;
        try{if(event.dataTransfer.getData(CARD_MIME)!==active.token)return;}catch{return;}
        move(active.source,s.id);
      });
      if(s.kind==='check'){card.append(text('Starting step.',true));cards.append(card);continue;}
      const group=node('fieldset');group.append(node('legend','Wait for'));
      for(const candidate of data.steps){
        if(candidate.id===s.id||candidate.kind==='collect')continue;
        const linked=s.after.includes(candidate.id);
        if(!linked&&isUpstream(candidate.id,s.id))continue;
        const caption=s.id+' after '+candidate.id;
        const tick=node('input',null,{type:'checkbox','aria-label':caption});tick.checked=linked;
        tick.addEventListener('change',()=>{
          if(!current())return;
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
            if(!current())return;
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
      if(!current())return;
      const kind=kinds.value??'inspect';
      if(!['inspect','verify','draft'].includes(kind))return;
      const start=data.steps.find(s=>s.kind===(kind==='draft'?'review':'check'));
      const target=data.steps.find(s=>s.kind===(kind==='draft'?'collect':'review'));
      if(!start||!target||data.steps.length>=12||target.after.length>=8){
        message('No room for another step on this branch. The recipe allows 12 steps and eight dependencies per step.');return;
      }
      let id=kind,n=2;while(data.steps.some(s=>s.id===id))id=kind+'-'+n++;
      data.steps.push({id,kind,after:[start.id]});target.after.push(id);
      write('New step type');message('Added '+id+' before '+target.id+'.');
    });
    controls.append(kinds,add);refreshOrderControls();
  }
  editor.addEventListener('input',()=>{if(!writeInPlace&&live())redraw();});
  redraw();
  return {host,redraw,dispose:()=>{disposed=true;drag=null;generation++;}};
}
