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

export function layoutPanel({call,act,say,node,button,row,text,box,room}) {
  const wing = WINGS[room];
  if (wing) {
    return box(node('h2',wing.title,{tabindex:-1}), node('h3',wing.subtitle),
      text(wing.copy), text(wing.note,true));
  }
  const panel=box(node('h2','Residences',{tabindex:-1}),
    text('Four local housing alcoves. Furniture appears on the mall map; it never blocks the hallway.',
      true));
  const stateBlock=node('div',null,{'aria-live':'polite'});
  stateBlock.append(text('Loading local housing layout…',true));
  panel.append(stateBlock);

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
    stateBlock.replaceChildren(label,list,generation,transfer);
  }
  Promise.resolve().then(()=>call('layoutState')).then(render).catch((err)=>{
    stateBlock.replaceChildren(text(err?.message||'The local housing layout could not load.'));
  });
  return panel;
}
