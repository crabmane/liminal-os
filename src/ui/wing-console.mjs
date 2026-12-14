// The Passage Gate console. The station map draws the open world; this panel says where
// the walker stands, offers four step buttons and a way home, and edits the one nook that
// each generated wing keeps: one at a time, or a whole block of wings in one change.
import { ITEMS } from './expedition.mjs';
import { locate, wingExists } from './world.mjs';
import { inHood } from './neighborhood.mjs';

const STEPS = Object.freeze({ North:[0,-1], East:[1,0], South:[0,1], West:[-1,0] });
const known = (item) => Object.hasOwn(ITEMS, item) ? item : 'empty';
const nooks = (n) => n + ' nook' + (n === 1 ? '' : 's');
// Every wing within `reach` of wing (cx, cy) that exists and keeps a nook; the hub and the
// Crew Neighborhood keep none.
const around = (cx, cy, reach) => {
  const list = [];
  for (let y = cy - reach; y <= cy + reach; y++) for (let x = cx - reach; x <= cx + reach; x++) {
    if ((x || y) && wingExists(x, y) && !inHood(x, y)) list.push([x, y]);
  }
  return list;
};

// `step(dx, dy)` walks one tile, `home()` returns to the atrium, and `onNook(cx, cy, item)`
// reports a furnishing read from or saved to storage so the map can show it. The bulk calls
// (`furnishMany`, `clearSeed`, `undoBulk`) answer {changed:[[cx, cy, item]], here, total, limit, undo};
// `loadOverview` answers the counts alone, and `onNooks(changed)` reports a whole bulk change at once.
export function wingConsole({node,button,row,text,box,world,step,home,loadFurnishing,saveFurnishing,onNook,
  loadOverview,furnishMany,clearSeed,undoBulk,onNooks}) {
  let wing=null, revision=0;  // the furnished wing the walker stands in; one storage read per visit
  let overview=null, counted=false, working=false;  // bulk editing: last counts, first count asked, change in flight
  const status=node('p',null,{'aria-live':'polite'});
  const editorStatus=node('p',null,{'aria-live':'polite'});
  const select=node('select',null,{id:'expedition-prop','aria-label':'Wing nook furnishing'});
  for(const [id,label] of Object.entries(ITEMS))select.append(node('option',label,{value:id}));
  // Selecting one option deselects the rest; never assign false, which some DOMs treat as a reset.
  const choose=(value)=>{for(const option of select.children)if(option.value===value)option.selected=true;};
  const save=button('Save wing nook',async()=>{
    if(!wing||save.disabled||!Object.hasOwn(ITEMS,select.value))return;
    const started=revision, at=wing;
    lock(true);
    try{
      const item=known(await saveFurnishing(world.seed,[at.cx,at.cy],select.value));
      onNook?.(at.cx,at.cy,item);
      void count();
      if(started!==revision)return;
      choose(item);editorStatus.textContent='Saved in this world and seed.';
    }catch(error){if(started===revision)editorStatus.textContent=error.message;}
    finally{if(started===revision)lock(false);}
  });
  const lock=(on)=>{save.disabled=on;select.disabled=on;sync();};
  const editor=box(node('h3','Wing nook'),
    text('One gold-ringed nook per wing. Furnishings are local and do not block paths.',true),
    node('label','Furnishing',{for:'expedition-prop'}),row(select,save),editorStatus);
  editor.hidden=true;

  // Many nooks at once. A block is centred on the wing the walker stands in.
  const reach=node('select',null,{id:'nook-reach','aria-label':'Block of wings to furnish'});
  reach.append(node('option','3 × 3 wings',{value:'1'}),node('option','5 × 5 wings',{value:'2'}));
  reach.children[0].selected=true;
  const counts=node('p'), bulkStatus=node('p',null,{'aria-live':'polite'});
  const tell=(next)=>{
    overview=next;
    counts.textContent='Furnished nooks: '+next.here+' in this seed, '+next.total+' in this world. One world holds '+next.limit+'.';
    sync();
  };
  async function count(){
    if(!loadOverview)return;
    try{tell(await loadOverview(world.seed));}
    catch(error){bulkStatus.textContent=error.message;}
  }
  // One bulk change at a time: all three buttons are off while one runs. Its result goes to the map
  // whole, and to this wing's own editor if it is part of it.
  async function change(run,report){
    working=true;sync();
    try{
      const result=await run();
      onNooks?.(result.changed);
      const mine=wing&&result.changed.find(([x,y])=>x===wing.cx&&y===wing.cy);
      if(mine){choose(known(mine[2]));editorStatus.textContent='Current furnishing: '+ITEMS[known(mine[2])]+'.';}
      tell(result);
      bulkStatus.textContent=report(result);
    }catch(error){bulkStatus.textContent=error.message;}
    finally{working=false;sync();}
  }
  const fill=button('Furnish the block',()=>{
    if(fill.disabled||!wing||!Object.hasOwn(ITEMS,select.value))return;
    const item=select.value, list=around(wing.cx,wing.cy,reach.value==='2'?2:1);
    return change(()=>furnishMany(world.seed,list,item),({changed})=>
      !changed.length ? (item==='empty'?'Every nook in this block is already empty.':'Every nook in this block already holds '+ITEMS[item]+'.')
      : item==='empty' ? 'Emptied '+nooks(changed.length)+' in this block.'
      : 'Furnished '+nooks(changed.length)+' with '+ITEMS[item]+'.');
  });
  const clear=button('Clear every nook in this seed',()=>{
    if(clear.disabled)return;
    return change(()=>clearSeed(world.seed),({changed})=>
      changed.length?'Cleared '+nooks(changed.length)+' in this seed.':'This seed has no furnished nooks.');
  });
  const undo=button('Undo last bulk change',()=>{
    if(undo.disabled)return;
    return change(()=>undoBulk(world.seed),({changed,skipped=0})=>
      (changed.length?'Undid the last bulk change: '+nooks(changed.length)+' put back.':'Nothing was put back.')+
      (skipped?' '+skipped+' edited since '+(skipped===1?'was':'were')+' left alone.':''));
  });
  function sync(){
    fill.disabled=working||save.disabled;
    reach.disabled=working;
    clear.disabled=working||!overview?.here;
    undo.disabled=working||!overview?.undo;
  }
  const many=box(node('h3','Many nooks at once'),
    text('Puts the furnishing chosen above in every nook of the block; Empty empties them. A bulk change happens whole or not at all, and the newest one can be undone, even after a restart.',true),
    node('label','Block around this wing',{for:'nook-reach'}),row(reach,fill),row(clear,undo),counts,bulkStatus);
  many.id='nook-bulk';many.hidden=true;
  sync();
  async function read(at){
    const started=++revision;
    lock(true);choose('empty');editorStatus.textContent='Loading wing nook…';
    try{
      const item=known(await loadFurnishing(world.seed,[at.cx,at.cy]));
      onNook?.(at.cx,at.cy,item);
      if(started!==revision)return;
      choose(item);editorStatus.textContent='Current furnishing: '+ITEMS[item]+'.';lock(false);
    }catch(error){if(started===revision){editorStatus.textContent=error.message;lock(false);}}
  }
  function update([x,y]){
    const at=locate(x,y);
    const line=!at ? 'Atrium · tile '+(x+1)+', '+(y+1)+'. The wings open off the east and south sides.'
      : at.hub ? 'Passage hub · tile '+(at.x+1)+', '+(at.y+1)+'.'
      : at.hood ? 'Crew Neighborhood · tile '+(at.x+1)+', '+(at.y+1)+'. Idle crew come home here; their duties are a simulation.'
      : world.wing(at.cx,at.cy).theme.name+' · wing '+at.cx+', '+at.cy+' · tile '+(at.x+1)+', '+(at.y+1)+'.';
    if(status.textContent!==line)status.textContent=line;
    const next=at&&!at.hub&&!at.hood?at:null;
    if(next?.cx===wing?.cx&&next?.cy===wing?.cy)return;
    wing=next;editor.hidden=!wing;many.hidden=!wing;
    // Leaving the wings drops any read or save still in flight, so nothing is left to unlock the editor.
    if(wing)void read(wing);else{revision++;lock(false);}
    if(wing&&!counted){counted=true;void count();}
  }
  const element=box(node('h3','After-hours passage'),
    text('The wings are part of the same floor. Walk out through the Passage Gate or any doorway on the east and south sides and keep going: gold tiles are the gates between wings.',true),
    status,row(...Object.entries(STEPS).map(([label,[dx,dy]])=>button(label,()=>step(dx,dy)))),
    row(button('Return to the Atrium',home)),editor,many);
  return {element,update};
}
