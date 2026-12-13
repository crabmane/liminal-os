// The Passage Gate console. The station map draws the open world; this panel says where
// the walker stands, offers four step buttons and a way home, and edits the one nook that
// each generated wing keeps.
import { ITEMS } from './expedition.mjs';
import { locate } from './world.mjs';

const STEPS = Object.freeze({ North:[0,-1], East:[1,0], South:[0,1], West:[-1,0] });
const known = (item) => Object.hasOwn(ITEMS, item) ? item : 'empty';

// `step(dx, dy)` walks one tile, `home()` returns to the atrium, and `onNook(cx, cy, item)`
// reports a furnishing read from or saved to storage so the map can show it.
export function wingConsole({node,button,row,text,box,world,step,home,loadFurnishing,saveFurnishing,onNook}) {
  let wing=null, revision=0;  // the furnished wing the walker stands in; one storage read per visit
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
      if(started!==revision)return;
      choose(item);editorStatus.textContent='Saved in this world and seed.';
    }catch(error){if(started===revision)editorStatus.textContent=error.message;}
    finally{if(started===revision)lock(false);}
  });
  const lock=(on)=>{save.disabled=on;select.disabled=on;};
  const editor=box(node('h3','Wing nook'),
    text('One gold-ringed nook per wing. Furnishings are local and do not block paths.',true),
    node('label','Furnishing',{for:'expedition-prop'}),row(select,save),editorStatus);
  editor.hidden=true;
  async function read(at){
    const started=++revision;
    lock(true);choose('empty');editorStatus.textContent='Loading wing nook…';
    try{
      const item=known(await loadFurnishing(world.seed,[at.cx,at.cy]));
      onNook?.(at.cx,at.cy,item);
      if(started!==revision)return;
      choose(item);editorStatus.textContent='Current furnishing: '+ITEMS[item]+'.';lock(false);
    }catch(error){if(started===revision)editorStatus.textContent=error.message;}
  }
  function update([x,y]){
    const at=locate(x,y);
    const line=!at ? 'Atrium · tile '+(x+1)+', '+(y+1)+'. The wings open off the east and south sides.'
      : at.hub ? 'Passage hub · tile '+(at.x+1)+', '+(at.y+1)+'.'
      : world.wing(at.cx,at.cy).theme.name+' · wing '+at.cx+', '+at.cy+' · tile '+(at.x+1)+', '+(at.y+1)+'.';
    if(status.textContent!==line)status.textContent=line;
    const next=at&&!at.hub?at:null;
    if(next?.cx===wing?.cx&&next?.cy===wing?.cy)return;
    wing=next;editor.hidden=!wing;
    if(wing)void read(wing);else revision++;
  }
  const element=box(node('h3','After-hours passage'),
    text('The wings are part of the same floor. Walk out through the Passage Gate or any doorway on the east and south sides and keep going: gold tiles are the gates between wings.',true),
    status,row(...Object.entries(STEPS).map(([label,[dx,dy]])=>button(label,()=>step(dx,dy)))),
    row(button('Return to the Atrium',home)),editor);
  return {element,update};
}
