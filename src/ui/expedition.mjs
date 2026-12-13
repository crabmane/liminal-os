// Seeded wing generation for the open station. Pure data: no DOM, no walking rules.
export const SIZE = 7;
export const DIRECTIONS = Object.freeze({ north:[0,-1], east:[1,0], south:[0,1], west:[-1,0] });
const MAX_CHUNK = 4096;
export const GOLD = '#ffc999';
export const ITEMS = Object.freeze({empty:'Empty',sofa:'Settee',plant:'Fern',terminal:'CRT terminal',lamp:'Reading lamp'});
export const NOOK = Object.freeze([3,2]); // Always open, not a gate; decoration never alters the grid.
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
