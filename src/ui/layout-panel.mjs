const FURNITURE = {
  empty: 'Empty', sofa: 'Settee', plant: 'Fern', terminal: 'CRT terminal', lamp: 'Reading lamp',
};
const SLOT_NAMES = {
  a: 'Entry alcove A', b: 'Lounge alcove B', c: 'Window alcove C', d: 'Back room alcove D',
};
const WINGS = {
  garden: {
    title: 'Greenhouse',
    subtitle: '05 / Humid air, rain on the glass',
    copy: 'An indoor garden on the west edge of the atrium. The covered aisle returns to the fountain.',
    note: 'A walkable destination, not a botanical simulation.',
  },
  archive: {
    title: 'Archive',
    subtitle: '06 / Records after closing',
    copy: 'The amber file stacks sit behind the storefront, where the north aisle opens back onto the atrium.',
    note: 'The cabinets are scenery. Project and work receipts remain in Customer Service.',
  },
  transit: {
    title: 'Transit',
    subtitle: '07 / The blue gate is still lit',
    copy: 'A passenger gate at the far end of the arcade. Follow the blue-tiled walkway back to the atrium.',
    note: 'There is no multiplayer, public travel or network connection at this terminal.',
  },
};

export function layoutPanel({call,act,say,node,button,row,text,box,room,isCurrent=()=>true,worldId}) {
  const wing = WINGS[room];
  if (wing) {
    return box(node('h2',wing.title,{tabindex:-1}), node('h3',wing.subtitle),
      text(wing.copy), text(wing.note,true),...(typeof worldId==='string'?[retainedProfiles({call,act,say,node,button,row,text,box,isCurrent,worldId})]:[]));
  }
  const panel=box(node('h2','Residences',{tabindex:-1}),
    text('Four local housing alcoves. Furniture appears on the mall map; it never blocks the hallway.',
      true));
  const stateBlock=node('div',null,{'aria-live':'polite'});
  stateBlock.append(text('Loading local housing layout…',true));
  panel.append(stateBlock);
  if(typeof worldId==='string')panel.append(retainedProfiles({call,act,say,node,button,row,text,box,isCurrent,worldId}));

  function render(state) {
    const label=node('p',null);
    label.append(node('strong','Current seed: '),node('span',state.seed));
    const list=node('div',null,{class:'readout'});
    list.append(node('h3','Furniture'));
    for (const [key,name] of Object.entries(SLOT_NAMES)) {
      const select=node('select',null,{'aria-label':name});
      for (const [id,display] of Object.entries(FURNITURE)) {
        const option=node('option',display,{value:id});
        if (id===state.rooms[key]) option.setAttribute('selected','');
        select.append(option);
      }
      const edit=button('Save '+key.toUpperCase(),()=>act(async()=>{
        await call('layoutSet',key,select.value);
      }));
      list.append(row(node('label',name+' ',{for:'finish-'+key}),select,edit));
      select.setAttribute('id','finish-'+key);
    }

    const seed=node('input',null,{type:'text',id:'layout-seed',maxlength:32,value:state.seed,autocomplete:'off',spellcheck:'false'});
    const generation=box(node('h3','Seeded furnishing'),node('label','Layout seed',{for:'layout-seed'}),seed,
      text('The same seed recreates the same furniture. Applying a seed replaces all four slots.',true),
      row(button('Apply seed and replace furniture',()=>act(async()=>{await call('layoutSeed',seed.value);})),
        button('Undo layout change',()=>act(async()=>{await call('layoutUndo');}),false,!state.canUndo)));

    const field=node('textarea',null,{id:'layout-transfer',rows:6,maxlength:2048,spellcheck:'false',
      placeholder:'Paste an exported housing layout here…'});
    const transfer=node('details',null);
    transfer.append(node('summary','Export or import layout'),
      text('Layouts are text only. This does not read or write a checkout or upload anything.',true),
      node('label','Housing layout JSON',{for:'layout-transfer'}),field,
      row(button('Show export JSON',async()=>{
        try { field.value=await call('layoutExport');field.focus();field.select?.(); }
        catch(err){say(err.message);}
      }),button('Import and replace layout',()=>act(async()=>{await call('layoutImport',field.value);}))));
    stateBlock.replaceChildren(label,list,generation,transfer,...(typeof worldId==='string'&&validLayout({version:state.version,seed:state.seed,rooms:state.rooms})?[apartmentSwap({state,call,act,say,node,button,row,text,box,isCurrent,worldId})]:[]));
  }
  Promise.resolve().then(()=>isCurrent()?call('layoutState'):null).then(state=>{if(state&&isCurrent())render(state);}).catch((err)=>{
    if(isCurrent())stateBlock.replaceChildren(text(err?.message||'The local housing layout could not load.'));
  });
  return panel;
}

const PROFILE_FORMAT='liminal-layout-profile/1',keys=(v,k)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const seedValid=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9 _-]{0,31}$/.test(v)&&v.trim()===v;
const validLayout=v=>keys(v,['version','seed','rooms'])&&v.version===1&&seedValid(v.seed)&&keys(v.rooms,['a','b','c','d'])&&Object.values(v.rooms).every(x=>typeof x==='string'&&Object.hasOwn(FURNITURE,x));
const validTicket=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v);
const idValid=v=>Number.isSafeInteger(v)&&v>0;
const sameLayout=(a,b)=>validLayout(a)&&validLayout(b)&&a.seed===b.seed&&Object.keys(SLOT_NAMES).every(k=>a.rooms[k]===b.rooms[k]);
// One owner-local apartment floorplan, using the same four reserved
// furnishing slots shown on the mall map. Reviews do not change the layout.
function apartmentSwap({state,call,act,say,node,button,row,text,box,isCurrent,worldId}){
 const snapshot={version:state.version,seed:state.seed,rooms:Object.fromEntries(Object.keys(SLOT_NAMES).map(k=>[k,state.rooms[k]]))};
 const expected=JSON.stringify(snapshot),host=node('section',null,{'aria-label':'Personal apartment floorplan'});
 const preview=node('div',null,{'aria-live':'polite'}),plan=node('div',null,{class:'readout','aria-label':'Saved apartment furnishings'});
 const live=(el=host)=>{
  if(!host.isConnected||!el.isConnected||!host.contains(el)||!isCurrent())return false;
  for(let p=el;p;p=p.parentElement)if(p.inert||p.hasAttribute('inert'))return false;
  return true;
 };
 const pick=(label,selected)=>{
  const sel=node('select',null,{'aria-label':label});
  for(const [k,name] of Object.entries(SLOT_NAMES)){const option=node('option',name,{value:k});if(k===selected)option.setAttribute('selected','');sel.append(option);}
  return sel;
 };
 const first=pick('First apartment alcove','a'),second=pick('Second apartment alcove','b');
 let turn=0,busy=false;
 for(const [k,name] of Object.entries(SLOT_NAMES))plan.append(row(node('strong',name),text(FURNITURE[snapshot.rooms[k]],true)));
 const reset=()=>{if(!live()||busy)return;turn++;preview.replaceChildren(text('Choose two different furnishings, then review the exchange.',true));};
 for(const sel of [first,second])sel.addEventListener('change',()=>{if(live(sel))reset();});
 const review=button('Review furniture swap',async()=>{
  if(!live(review)||busy)return;
  const a=first.value,b=second.value,g=++turn;
  if(!Object.hasOwn(SLOT_NAMES,a)||!Object.hasOwn(SLOT_NAMES,b)||a===b||snapshot.rooms[a]===snapshot.rooms[b]){preview.replaceChildren(text('Choose two different alcoves holding different furnishings.'));return;}
  const exact=()=>live()&&turn===g&&first.value===a&&second.value===b;
  preview.replaceChildren(text('Checking the saved apartment layout…'));
  let v;try{
   v=await call('layoutSwapPreview',worldId,{first:a,second:b,expected});
   if(!exact())return;
   if(!keys(v,['format','worldId','first','second','current','ticket'])||v.format!==PROFILE_FORMAT||v.worldId!==worldId||v.first!==a||v.second!==b||
    !sameLayout(v.current,snapshot)||!validTicket(v.ticket))throw Error();
  }catch{if(exact())preview.replaceChildren(text('The apartment layout could not be reviewed or is no longer current. Reopen it to review again.'));return;}
  const from=FURNITURE[v.current.rooms[a]],to=FURNITURE[v.current.rooms[b]];
  const apply=button('Apply reviewed furniture swap',()=>{
   if(!live(apply)||!exact()||busy)return;
   busy=true;apply.disabled=true;review.disabled=true;first.disabled=true;second.disabled=true;
   let entered=false;
   const pending=act(async()=>{
    if(!exact()||!live(apply))return;
    entered=true;
    try{
     const result=await call('layoutSwapFurnishings',worldId,{first:a,second:b,expected,ticket:v.ticket});
     if(!exact()||!live(apply))return;
     const next={...snapshot,rooms:{...snapshot.rooms,[a]:snapshot.rooms[b],[b]:snapshot.rooms[a]}};
     if(!keys(result,['format','worldId','layout'])||result.format!==PROFILE_FORMAT||result.worldId!==worldId||
      !keys(result.layout,['version','seed','rooms','canUndo'])||result.layout.canUndo!==true||
      !sameLayout({version:result.layout.version,seed:result.layout.seed,rooms:result.layout.rooms},next))throw Error();
     say('Apartment furnishings exchanged. One Undo layout change restores both.');
     preview.replaceChildren(text('Saved. Reopen the floorplan to review the current furnishings.'));
    }catch{if(exact()&&live(apply))preview.replaceChildren(text('The apartment layout could not be changed or is no longer current. Reopen it to review again.'));}
   });
   // An already busy owner action did not submit this exchange.
   void Promise.resolve(pending).finally(()=>{if(!entered&&exact()&&live(apply)){busy=false;apply.disabled=false;review.disabled=false;first.disabled=false;second.disabled=false;}});
  },true);
  const cancel=button('Cancel furniture swap',()=>{if(exact()&&live(cancel))reset();});
  preview.replaceChildren(text(SLOT_NAMES[a]+': '+from+' → '+to),text(SLOT_NAMES[b]+': '+to+' → '+from),text('Review only, expires after one minute. Applying exchanges these two saved furnishings in one change; no movement or checkout.',true),row(apply,cancel));
 });
 host.append(node('h3','Personal apartment floorplan'),text('The four local housing alcoves in Residences, not assigned employee homes. These same furnishings appear on the mall map.',true),plan,row(first,second,review),preview);
 preview.append(text('Choose two different furnishings, then review the exchange.',true));
 return host;
}
function retainedProfiles({call,act,say,node,button,row,text,box,isCurrent,worldId}){
 const host=node('section',null,{'aria-label':'Retained workspace profiles'}),out=node('div',null,{'aria-live':'polite'});let generation=0;
 const live=()=>isCurrent()&&host.isConnected,active=g=>live()&&generation===g,unavailable=()=>text('Workspace profiles unavailable or changed. Read again.');
 const summary=(label,layout)=>box(node('h4',label),text('Passage seed: '+layout.seed),...Object.keys(SLOT_NAMES).map(k=>text(SLOT_NAMES[k]+': '+FURNITURE[layout.rooms[k]])));
 const read=button('Read retained workspace profiles',async()=>{
  if(!live())return;const g=++generation;out.replaceChildren(text('Reading existing retained housing layouts…'));
  try{
   const page=await call('layoutProfilesList',worldId);if(!active(g))return;
   if(!keys(page,['format','worldId','current','rows','ticket'])||page.format!==PROFILE_FORMAT||page.worldId!==worldId||!validLayout(page.current)||!validTicket(page.ticket)||!Array.isArray(page.rows)||page.rows.length>12||page.rows.some((r,i)=>!keys(r,['id','seed'])||!idValid(r.id)||!seedValid(r.seed)||i>0&&r.id>=page.rows[i-1].id))throw Error();
   if(!page.rows.length){out.replaceChildren(text('No retained layouts yet. Make a housing change to retain its previous profile.'));return;}
   out.replaceChildren(summary('Current workspace layout',page.current),text('Select a retained profile to compare. No change has been made.'));
   for(const item of page.rows){const pickButton=button('Preview retained profile #'+item.id+' · '+item.seed,async()=>{
    if(!active(g))return;const p=++generation;out.replaceChildren(text('Reviewing selected profile…'));
    try{
     const v=await call('layoutProfilePreview',worldId,{ticket:page.ticket,id:item.id});if(!active(p))return;
     if(!keys(v,['format','worldId','id','current','selected','ticket'])||v.format!==PROFILE_FORMAT||v.worldId!==worldId||v.id!==item.id||!sameLayout(v.current,page.current)||!validLayout(v.selected)||v.selected.seed!==item.seed||sameLayout(v.current,v.selected)||!validTicket(v.ticket))throw Error();
     const apply=button('Restore this workspace layout',()=>{
      if(!active(p))return;const r=++generation;out.replaceChildren(text('Applying reviewed local housing layout…'));
      void act(async()=>{
       if(!active(r))return;
       try{const result=await call('layoutProfileRestore',worldId,{ticket:v.ticket,id:item.id});if(!active(r))return;
        if(!keys(result,['format','worldId','id','layout'])||result.format!==PROFILE_FORMAT||result.worldId!==worldId||result.id!==item.id||!keys(result.layout,['version','seed','rooms','canUndo'])||result.layout.canUndo!==true||!sameLayout({version:result.layout.version,seed:result.layout.seed,rooms:result.layout.rooms},v.selected))throw Error();
        say('Reviewed workspace layout restored. Undo layout change returns the previous layout.');out.replaceChildren(text('Restored. Read again to review retained profiles.'));
       }catch{if(active(r))out.replaceChildren(unavailable());}
      });
     });
     out.replaceChildren(summary('Current workspace layout',v.current),summary('Selected retained workspace profile',v.selected),text('Restoring replaces the four housing alcoves and passage seed. Other wing furnishings, projects, files, tasks and permissions are not changed. A changed seed may return you to the Passage Gate. The previous layout remains undoable.'),row(apply));
    }catch{if(active(p))out.replaceChildren(unavailable());}
   });out.append(row(pickButton));}
  }catch{if(active(g))out.replaceChildren(unavailable());}
 });
 host.append(node('h3','Retained workspace profiles'),text('Review and restore up to twelve prior housing layouts in this world. This is a local floor profile, not an organization or agent profile. Selections expire after one minute and never apply automatically.',true),read,out);return host;
}
