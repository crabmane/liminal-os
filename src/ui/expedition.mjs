// Seeded wing generation for the open station. Pure data: no DOM, no walking rules.
export const SIZE = 7;
export const DIRECTIONS = Object.freeze({ north:[0,-1], east:[1,0], south:[0,1], west:[-1,0] });
const MAX_CHUNK = 4096;
export const GOLD = '#ffc999';
export const ITEMS = Object.freeze({empty:'Empty',sofa:'Settee',plant:'Fern',terminal:'CRT terminal',lamp:'Reading lamp'});
export const NOOK = Object.freeze([3,2]); // Always open, not a gate; decoration never alters the grid.
// Districts from the Dream Colony spec. Each wing gets one from its own seed; the walkable
// grid does not depend on it. Hidden zones only turn up five or more wings out from the hub.
export const DISTRICTS = Object.freeze([
  { id:'corridor',name:'Commercial Corridor',a:'#ad849a',b:'#876583',wall:'#593e67',lamp:'#ffbcd4'},
  { id:'tower',name:'Office Tower',a:'#8394b4',b:'#636786',wall:'#3c426f',lamp:'#acd5f9'},
  { id:'subway',name:'Subway Station',a:'#8a8f8a',b:'#6e746f',wall:'#3e4a48',lamp:'#ffe08a'},
  { id:'servers',name:'Server Annex',a:'#5f7a8f',b:'#4d6578',wall:'#24364a',lamp:'#7cf3ff'},
  { id:'pool',name:'Swimming Pool',a:'#7bb2b8',b:'#5f98a3',wall:'#2f5866',lamp:'#c8fbff'},
  { id:'glasshouse',name:'Glasshouse Wing',a:'#799c87',b:'#587b70',wall:'#344f58',lamp:'#c1f6c2'},
  { id:'store',name:'Abandoned Department Store',a:'#9a8a7a',b:'#7e6f63',wall:'#4a3c3a',lamp:'#f2c6a0'},
  { id:'apartments',name:'Apartments',a:'#b58e83',b:'#916c78',wall:'#553651',lamp:'#ffd49d'},
  { id:'plaza',name:'Plaza',a:'#a3a07e',b:'#878463',wall:'#4f4c3a',lamp:'#fff1b8'},
  { id:'brutalist',name:'Brutalist Research Facility',a:'#8e8e94',b:'#74747b',wall:'#3a3a42',lamp:'#d6e0ff'},
]);
export const HIDDEN = Object.freeze({ id:'hidden',name:'Hidden Zone',a:'#4e4a6e',b:'#3e3a5c',wall:'#1d1b33',lamp:'#ff9df2'});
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
  const pick=sample(world^0x5bd1e995), far=Math.max(Math.abs(cx),Math.abs(cy))>=5;
  const theme=far&&pick%31===0?HIDDEN:DISTRICTS[pick%DISTRICTS.length];
  return {cx,cy,grid,theme,district:theme.id, hub:cx===0&&cy===0};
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
