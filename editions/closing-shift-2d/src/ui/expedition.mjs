import { SPRITES, stamp } from './sprites.mjs';

export const SIZE = 7;
export const HUB = Object.freeze([0,0,3,3]);
export const DIRECTIONS = Object.freeze({ north:[0,-1], east:[1,0], south:[0,1], west:[-1,0] });
const MAX_CHUNK = 4096;
const GOLD = '#ffc999';
const ITEMS = Object.freeze({empty:'Empty',sofa:'Settee',plant:'Fern',terminal:'CRT terminal',lamp:'Reading lamp'});
const ITEM_SPRITES = Object.freeze({sofa:'sofa',plant:'fern',terminal:'cabinet',lamp:'lamp'});
const NOOK = Object.freeze([3,2]); // Always open, not a gate; decoration never alters the grid.
const THEMES = [
  { name:'Marigold Arcade',a:'#ad849a',b:'#876583',wall:'#593e67',lamp:'#ffbcd4'},
  { name:'Rain Annex',a:'#7b9d9d',b:'#638497',wall:'#35496a',lamp:'#b8eaff'},
  { name:'Cobalt Service Hall',a:'#8394b4',b:'#636786',wall:'#3c426f',lamp:'#acd5f9'},
  { name:'Moss Atrium',a:'#799c87',b:'#587b70',wall:'#344f58',lamp:'#c1f6c2'},
  { name:'Sunset Food Court',a:'#b58e83',b:'#916c78',wall:'#553651',lamp:'#ffd49d'},
];
const inside = (x,y)=>x>=0&&x<SIZE&&y>=0&&y<SIZE;
const chunkCoord = (n)=>Number.isSafeInteger(n)&&Math.abs(n)<=MAX_CHUNK;
function hash(value) {
  let n=0x811c9dc5;
  for(const c of value)n=Math.imul(n^c.charCodeAt(0),0x01000193);
  return n>>>0;
}
function sample(n){
  n=Math.imul(n^(n>>>16),0x7feb352d);
  n=Math.imul(n^(n>>>15),0x846ca68b);
  return (n^(n>>>16))>>>0;
}
export function createChunk(seed='after-hours', cx=0, cy=0, worldId='local') {
  if(!chunkCoord(cx)||!chunkCoord(cy))throw RangeError('Expedition chunk is outside the supported map.');
  const world=hash(JSON.stringify([String(worldId).slice(0,80),String(seed).slice(0,80),cx,cy]));
  const intended=(x,y)=>(x===3||y===3)||
    (x>0&&x<SIZE-1&&y>0&&y<SIZE-1&&sample(world+Math.imul(x+y*SIZE,0x9e3779b1))%10>2);
  const grid=Array.from({length:SIZE},()=>Array(SIZE).fill(false));
  const q=[[3,3]];
  grid[3][3]=true;
  for(let i=0;i<q.length;i++){
    const [x,y]=q[i];
    for(const [dx,dy] of Object.values(DIRECTIONS)){
      const a=x+dx,b=y+dy;
      if(inside(a,b)&&!grid[b][a]&&intended(a,b)){grid[b][a]=true;q.push([a,b]);}
    }
  }
  const theme=THEMES[world%THEMES.length];
  return {cx,cy,grid,theme, hub:cx===0&&cy===0};
}

export function routeInChunk(chunk,from,to){
  const [fx,fy]=from,[tx,ty]=to;
  if(!chunk.grid[fy]?.[fx]||!chunk.grid[ty]?.[tx])return [];
  const q=[[fx,fy,[]]], seen=new Set([fy*SIZE+fx]);
  for(let i=0;i<q.length;i++){
    const [x,y,trail]=q[i];
    if(x===tx&&y===ty)return trail;
    for(const [dx,dy] of Object.values(DIRECTIONS)){
      const a=x+dx,b=y+dy,k=b*SIZE+a;
      if(inside(a,b)&&chunk.grid[b][a]&&!seen.has(k)){seen.add(k);q.push([a,b,[...trail,[a,b]]]);}
    }
  }
  return [];
}
export function expeditionStep(seed, worldId, position, direction, current) {
  if(!Object.hasOwn(DIRECTIONS,direction))return position;
  let [cx,cy,x,y]=position;
  const [dx,dy]=DIRECTIONS[direction];
  x+=dx;y+=dy;
  if(x<0){cx--;x=SIZE-1;}else if(x>=SIZE){cx++;x=0;}
  if(y<0){cy--;y=SIZE-1;}else if(y>=SIZE){cy++;y=0;}
  if(!chunkCoord(cx)||!chunkCoord(cy))return position;
  const chunk=current?.cx===cx&&current?.cy===cy?current:createChunk(seed,cx,cy,worldId);
  return chunk.grid[y]?.[x]?[cx,cy,x,y]:position;
}

export function expeditionPanel({node,button,row,text,box,seed='after-hours',worldId='local',mapHost,onExit,loadFurnishing,saveFurnishing}) {
  let position=[...HUB], chunk=createChunk(seed,0,0,worldId);
  let decoration='empty', revision=0;
  const editorStatus=node('p',null,{'aria-live':'polite'});
  const select=node('select',null,{id:'expedition-prop','aria-label':'Wing nook furnishing'});
  for(const [id,label] of Object.entries(ITEMS))select.append(node('option',label,{value:id}));
  const setOptions=(value)=>{for(const option of select.children)option.selected=option.value===value;};
  const save=button('Save wing nook',async()=>{
    if(chunk.hub||save.disabled||!Object.hasOwn(ITEMS,select.value))return;
    const started=revision;
    save.disabled=true;select.disabled=true;
    try{
      const next=await saveFurnishing(seed,[chunk.cx,chunk.cy],select.value);
      if(started!==revision)return;
      decoration=Object.hasOwn(ITEMS,next)?next:'empty';setOptions(decoration);
      editorStatus.textContent='Saved in this world and seed.';draw();
    }catch(error){if(started===revision)editorStatus.textContent=error.message;}
    finally{if(started===revision){save.disabled=false;select.disabled=false;}}
  });
  const editor=box(node('h3','Wing nook'),
    text('One marked nook per wing. Furnishings are local and do not block paths.',true),
    node('label','Furnishing',{for:'expedition-prop'}),row(select,save),editorStatus);
  editor.hidden=true;
  async function loadNook(){
    const started=++revision;
    decoration='empty';
    editor.hidden=chunk.hub||!loadFurnishing||!saveFurnishing;
    if(editor.hidden)return;
    save.disabled=true;select.disabled=true;setOptions('empty');
    editorStatus.textContent='Loading wing nook…';
    try{
      const item=await loadFurnishing(seed,[chunk.cx,chunk.cy]);
      if(started!==revision)return;
      decoration=Object.hasOwn(ITEMS,item)?item:'empty';setOptions(decoration);
      editorStatus.textContent='Current furnishing: '+ITEMS[decoration]+'.';
      save.disabled=false;select.disabled=false;draw();
    }catch(error){if(started===revision)editorStatus.textContent=error.message;}
  }
  const heading=node('h3','After-hours passage');
  const status=node('p',null,{'aria-live':'polite'});
  const map=document.createElementNS('http://www.w3.org/2000/svg','svg');
  const attrs=(e,v)=>{for(const [k,a] of Object.entries(v))e.setAttribute(k,String(a));return e;};
  const s=(kind,v)=>attrs(document.createElementNS('http://www.w3.org/2000/svg',kind),v);
  attrs(map,{viewBox:'0 0 280 198',width:'100%',tabindex:'0',role:'group',
    'aria-label':'Expedition map. WASD or arrow keys move. At the passage hub, press E to return to the atrium.'});
  if(mapHost)mapHost.replaceChildren(map);
  const exit=onExit?button('Step through Passage Gate to atrium',()=>{if(position.join(':')===HUB.join(':'))onExit();}):null;
  const focusMap=()=>map.focus?.();
  const visual=s('g',{'aria-hidden':'true'});
  map.appendChild(visual);
  const iso=(x,y,z=0)=>[140+18*(x-y),22+10*(x+y)-z];
  const poly=(fill,...pts)=>s('polygon',{points:pts.map(p=>p.join(',')).join(' '),fill});
  function draw(){
    const [cx,cy,x,y]=position;
    if(chunk.cx!==cx||chunk.cy!==cy){chunk=createChunk(seed,cx,cy,worldId);void loadNook();}
    if(exit)exit.disabled=position.join(':')!==HUB.join(':');
    const {name,a,b,wall,lamp}=chunk.theme;
    status.textContent=chunk.hub ? 'Atrium passage hub. Tile '+(x+1)+', '+(y+1)+'.'
      : name+' · wing '+cx+', '+cy+' · tile '+(x+1)+', '+(y+1)+'.';
    const tiles=[];
    for(let iy=0;iy<SIZE;iy++)for(let ix=0;ix<SIZE;ix++){
      const open=chunk.grid[iy][ix];
      const gate=open&&((ix===3&&(iy===0||iy===SIZE-1))||(iy===3&&(ix===0||ix===SIZE-1)));
      const same=ix===x&&iy===y;
      const isNook=!chunk.hub&&ix===NOOK[0]&&iy===NOOK[1];
      const portal=chunk.hub&&ix===HUB[2]&&iy===HUB[3];
      let g=s('g',{'data-tile':ix+':'+iy,'data-position':same?'player':gate?'gate':open?'floor':'wall'});
      const p=(u,v,z=0)=>iso(ix+u,iy+v,z);
      g.appendChild(poly(open?(gate?GOLD:(ix+iy)%2?a:b):wall,p(0,0),p(1,0),p(1,1),p(0,1)));
      const [px,py]=p(.5,.5);
      if(portal){
        g.setAttribute('data-atrium-portal','');
        g.appendChild(poly('#ffd08a',p(.2,.2),p(.8,.2),p(.8,.8),p(.2,.8)));
      }
      if(isNook){
        g.setAttribute('data-wing-nook',decoration);
        g.appendChild(poly('#59465f',p(.14,.14),p(.86,.14),p(.86,.86),p(.14,.86)));
        if(Object.hasOwn(ITEM_SPRITES,decoration)){
          const sprite=SPRITES[ITEM_SPRITES[decoration]];
          const furnishing=s('g',{'pointer-events':'none',transform:`translate(${px},${py}) scale(.52)`});
          for(const d of stamp(sprite,-15,-28))furnishing.appendChild(s('path',d));
          g.appendChild(furnishing);
        }
      }
      if(!open){
        g.appendChild(poly('#2a2947',p(0,1,16),p(1,1,16),p(1,1),p(0,1)));
        g.appendChild(poly(wall,p(0,0,16),p(1,0,16),p(1,1,16),p(0,1,16)));
        g.appendChild(s('rect',{x:px-4,y:py-17,width:8,height:2,fill:lamp}));
      } else {
        g.appendChild(s('rect',{x:px-4,y:py-1,width:2,height:2,fill:lamp}));
        if(gate)g.appendChild(s('rect',{x:px-3,y:py-3,width:6,height:5,fill:'#225a6a'}));
        g.addEventListener('click',()=>{
          if(portal&&same&&onExit){onExit();return;}
          if(routeInChunk(chunk,[x,y],[ix,iy]).length){position=[cx,cy,ix,iy];draw();focusMap();}
        });
      }
      if(same){
        g.appendChild(s('rect',{x:px-4,y:py-11,width:8,height:10,fill:'#293457'}));
        g.appendChild(s('rect',{x:px-3,y:py-16,width:6,height:6,fill:'#ffce9c'}));
        g.appendChild(s('rect',{x:px-2,y:py-10,width:4,height:5,fill:'#b7c0fb'}));
      }
      tiles.push([ix+iy,ix,g]);
    }
    visual.replaceChildren(...tiles.sort((a,b)=>a[0]-b[0]||a[1]-b[1]).map(x=>x[2]));
  }
  function move(dir){ position=expeditionStep(seed,worldId,position,dir,chunk);draw(); }
  const keys={ArrowUp:'north',ArrowRight:'east',ArrowDown:'south',ArrowLeft:'west',w:'north',d:'east',s:'south',a:'west'};
  map.addEventListener('keydown',(event)=>{
    if(event.altKey||event.ctrlKey||event.metaKey)return;
    const key=event.key?.length===1?event.key.toLowerCase():event.key;
    if(key==='e'&&onExit&&position.join(':')===HUB.join(':')){
      event.preventDefault();event.stopPropagation();onExit();return;
    }
    if(!Object.hasOwn(keys,key))return;
    event.preventDefault();event.stopPropagation();move(keys[key]);
  });
  const controls=row(...Object.keys(DIRECTIONS).map(dir=>button(dir[0].toUpperCase()+dir.slice(1),()=>move(dir))));
  const home=button('Return to passage hub',()=>{position=[...HUB];draw();focusMap();});
  draw();
  return box(heading,text('Walk to a gold edge gate, then use its direction again to enter a seeded wing. Return to the hub and step through the center gate to reach the main mall.',true),
    ...(!mapHost?[map]:[]),status,controls,row(home,...(exit?[exit]:[])),editor);
}
