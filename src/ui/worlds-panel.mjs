export function mountWorlds(container,{list,create,switchWorld,stopAll,archive,restore,onChange=()=>{}}){
  const doc=container.ownerDocument;
  const el=(name,text)=>{const node=doc.createElement(name);if(text!=null)node.textContent=text;return node;};
  const label=el('label','Current world ');
  const select=el('select');
  select.setAttribute('aria-label','Current world');
  label.append(select);
  const name=el('input');
  name.setAttribute('type','text');
  name.setAttribute('maxlength','48');
  name.setAttribute('placeholder','New world name');
  name.setAttribute('aria-label','New world name');
  const button=el('button','Create world');
  button.setAttribute('type','button');
  const stop=el('button','Stop all worlds');
  stop.setAttribute('type','button');
  const status=el('p');
  status.setAttribute('role','status');
  status.setAttribute('aria-live','polite');
  const info=el('p','Worlds have separate projects and receipts. Switching worlds does not cancel scheduled work. New worlds start paused.');
  const archives=el('section');
  archives.setAttribute('aria-label','World archive');
  if(typeof archive==='function'&&typeof restore==='function')container.replaceChildren(label,name,button,stop,info,archives,status);
  else container.replaceChildren(label,name,button,stop,info,status);
  let disposed=false,busy=false;
  function enabled(){
    for(const node of [select,name,button,stop,...archives.querySelectorAll('button')])node.disabled=busy;
  }
  const show=(state)=>{
    if(disposed)return;
    const available=state.worlds.filter(w=>!w.archived);
    const options=available.map((w)=>{
      const option=el('option',w.label+(w.legacy?' (original)':''));
      option.value=w.id;
      option.selected=w.id===state.activeId;
      return option;
    });
    select.replaceChildren(...options);
    // Browser selects value through the options; selectedIndex also works in DOM test doubles.
    select.selectedIndex=available.findIndex(w=>w.id===state.activeId);
    if(archives.parentNode){
      const rows=state.worlds.filter(w=>!w.legacy).map(w=>{
        const row=el('p');
        const control=el('button',w.archived?'Restore':'Archive');
        control.setAttribute('type','button');
        control.setAttribute('aria-label',(w.archived?'Restore ':'Archive ')+w.label);
        control.addEventListener('click',()=>action(async()=>{
          if(w.archived){await restore(w.id);return 'Restored '+w.label+'. It stays paused until you resume it.';}
          await archive(w.id);return 'Archived '+w.label+'. Its files and jobs are preserved. Access you gave to other programs has ended, and restoring the world does not bring it back.';
        }));
        row.append(el('span',w.label+(w.archived?' (archived) ': ' ')),control);
        return row;
      });
      archives.replaceChildren(...rows);
      enabled();
    }
  };
  async function refresh(){
    try{show(await list());}catch(error){if(!disposed)status.textContent=error?.message||'Could not load worlds.';}
  }
  async function action(fn){
    if(busy||disposed)return;
    busy=true;enabled();status.textContent='';
    try{
      const message=await fn();
      if(disposed)return;
      await refresh();
      if(disposed)return;
      await onChange();
      if(!disposed)status.textContent=message;
    }catch(error){
      if(!disposed){await refresh();status.textContent=error?.message||'World action could not finish.';}
    }finally{busy=false;if(!disposed)enabled();}
  }
  select.addEventListener('change',()=>{
    const id=select.value??select.options?.[select.selectedIndex]?.value;
    action(async()=>{await switchWorld(id);return 'Switched worlds.';});
  });
  button.addEventListener('click',()=>action(async()=>{
    const world=await create(name.value);
    name.value='';
    return 'Created '+world.label+' (paused). Use Current world to enter it.';
  }));
  stop.addEventListener('click',()=>action(async()=>{
    await stopAll();
    return 'All worlds paused. Queued jobs remain queued until resumed or their window closes.';
  }));
  enabled();
  return {refresh,destroy(){disposed=true;container.replaceChildren();}};
}
