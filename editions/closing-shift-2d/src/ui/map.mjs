import { SPRITES, PX, snap, stamp } from './sprites.mjs';
export const ROOMS = {
  atrium: { label: 'Atrium', code: '01', at: [5, 8], tag: [4, 10], color: '#ffd69f' },
  shop: { label: 'Storefront', code: '02', at: [3, 4], tag: [1, 4], color: '#fd9cdc' },
  arcade: { label: 'Arcade QA', code: '03', at: [8, 4], tag: [9, 2], color: '#d8b4ff' },
  outbox: { label: 'Customer Service', code: '04', at: [8, 8], tag: [10, 8], color: '#b6deff' },
  garden: { label: 'Greenhouse', code: '05', at: [1, 6], tag: [1, 7], color: '#baf4d1' },
  archive: { label: 'Archive', code: '06', at: [5, 2], tag: [5, 1], color: '#ffc996' },
  transit: { label: 'Transit', code: '07', at: [11, 3], tag: [11, 4], color: '#a9e9f9' },
  residence: { label: 'Residences', code: '08', at: [8, 11], tag: [6, 11], color: '#ffb4be' },
  passage: { label: 'Passage Gate', code: '09', at: [11, 8], tag: [11, 9], color: '#ffcf8d' },
};
const N = 12;
const objects = [
  [1,1,35,'#53756d','wall'],[1,2,35,'#53756d','wall'],[1,3,35,'#53756d','wall'],
  [2,1,35,'#53756d','wall'],[3,1,35,'#53756d','wall'],[4,1,35,'#53756d','wall'],
  [2,2,18,'#7ca595','shelf'],[2,3,20,'#8bb6a8','monitor'],[4,2,17,'#7ca595','shelf'],
  [7,1,35,'#775069','wall'],[8,1,35,'#775069','wall'],[9,1,35,'#775069','wall'],[10,1,35,'#775069','wall'],
  [9,2,26,'#b87599','monitor'],[10,2,26,'#815d90','monitor'],[10,3,26,'#b87599','monitor'],
  [9,7,24,'#987650','monitor'],[10,7,24,'#967755','shelf'],[10,8,22,'#967755','shelf'],
  [1,8,18,'#62806a','plant'],[1,9,15,'#638778','plant'],[2,10,15,'#638778','plant'],[10,10,17,'#638778','plant'],
  [5,6,10,'#639e99','pool'],[6,6,10,'#639e99','pool'],[5,7,10,'#639e99','pool'],[6,7,10,'#639e99','pool'],
  [4,6,20,'#aa719a','blossom'],[7,7,20,'#aa719a','blossom'],[11,5,58,'#769cc5','lift'],[3,8,14,'#796d9c','escalator'],[3,9,14,'#796d9c','escalator'],
  [2,6,10,'#9b805f','shelf'],[3,6,10,'#9b805f','shelf'],[8,10,12,'#9b805f','shelf'],
  [0,6,13,'#6a9888','plant'],[0,7,15,'#527577','plant'],
  [5,0,23,'#70556f','archive'],[6,0,25,'#886b6a','archive'],[6,1,22,'#745668','archive'],
  [11,2,42,'#738eb3','gate'],[11,6,20,'#606585','monitor'],
];
const key = (x, y) => x + ':' + y;
export const HOUSING_SLOTS=Object.freeze({ a:Object.freeze([7,10]), b:Object.freeze([9,10]), c:Object.freeze([10,11]), d:Object.freeze([11,10]) });
const blocked = new Set([...objects,...Object.values(HOUSING_SLOTS)].map(([x,y]) => key(x,y)));
export const accessible = (x,y) => Number.isInteger(x) && Number.isInteger(y) &&
  x >= 0 && x < N && y >= 0 && y < N && !blocked.has(key(x,y));
export function walkPath(from, to) {
  if (!accessible(...from) || !accessible(...to)) return [];
  const want = key(...to);
  const queue = [[from, []]], seen = new Set([key(...from)]);
  for (let i=0; i<queue.length; i++) {
    const [[x,y], trail] = queue[i];
    if (key(x,y) === want) return trail;
    for (const q of [[x-1,y],[x+1,y],[x,y-1],[x,y+1]]) {
      if (!accessible(...q) || seen.has(key(...q))) continue;
      queue.push([q, [...trail,q]]); seen.add(key(...q));
    }
  }
  return [];
}
const iso = (x,y,z=0) => [360+28*(x-y), 74+14*(x+y)-z];
function stairOutline(vertices) {
  const p=vertices.map(([x,y])=>[snap(x)/PX,snap(y)/PX]);
  let d=`M${p[0][0]*PX},${p[0][1]*PX}`;
  for(let i=1;i<=p.length;i++){
    const [ax,ay]=p[i-1], [bx,by]=p[i%p.length], delta=by-ay, n=Math.abs(delta);
    if(!n || ax===bx){d+=`L${bx*PX},${by*PX}`;continue;}
    for(let j=1;j<=n;j++){
      const prev=ax+(bx-ax)*(j-.5)/n;
      d+=`H${Math.round(prev)*PX}V${(ay+Math.sign(delta)*j)*PX}`;
    }
    d+=`H${bx*PX}`;
  }
  return d+'Z';
}
function svg(tag, attrs = {}, label = '') {
  const el = document.createElementNS('http://www.w3.org/2000/svg',tag);
  Object.entries(attrs).forEach(([k,v]) => el.setAttribute(k,v));
  if (label) el.textContent = label;
  return el;
}
const poly = (fill, ...args) => svg('path', {d:stairOutline(args), fill, 'shape-rendering':'crispEdges'});
function pixels(g, name, x, y, options){
  const piece=svg('g',{class:'pixel-sprite','data-sprite':name,'shape-rendering':'crispEdges'});
  for(const data of stamp(SPRITES[name],x,y,options))piece.append(svg('path',data));
  g.append(piece);
  return piece;
}
function square(g,x,y,w,h,fill){g.append(svg('rect',{x:snap(x),y:snap(y),width:snap(w),height:snap(h),fill,'shape-rendering':'crispEdges'}));}
function shimmer(g,x,y,blue=false){
  const ink=blue?'#c6f5ff':'#efb7e9';
  square(g,x,y,2,2,ink);
  square(g,x+4,y-2,4,2,ink);
  square(g,x+8,y-4,2,2,ink);
}
const line = (a,b,stroke,width=1) => svg('line',{x1:a[0],y1:a[1],x2:b[0],y2:b[1],stroke,'stroke-width':width});
function backdrop(){
  const g=svg('g',{'aria-hidden':'true',class:'architecture'});
  const defs=svg('defs');
  const grad=svg('linearGradient',{id:'glass-sky',x1:'0%',x2:'0%',y1:'0%',y2:'100%'});
  grad.append(svg('stop',{offset:'0%','stop-color':'#17254b'}),svg('stop',{offset:'100%','stop-color':'#445487'}));
  defs.append(grad);g.append(defs);
  g.append(poly('url(#glass-sky)',[21,170],[97,53],[222,17],[498,17],[623,53],[699,170],[535,151],[185,151]));
  for(const x of [98,151,222,290,360,430,498,569,622]){
    g.append(line([x, x<=151||x>=569?42:17],[360+(x-360)*1.24,163],'#6676a1',2));
  }
  for(const [a,b,y] of [[109,611,48],[82,638,70],[63,657,95],[40,680,126]]){
    g.append(line([a,y],[b,y],'#576993',1.35));
  }
  for(let i=0;i<34;i++){
    const x=90+((i*137)%535), y=52+((i*59)%85);
    g.append(svg('line',{x1:x,y1:y,x2:x-2,y2:y+9,stroke:'#c0dbff',opacity:.31,'stroke-width':.65,class:'rain-streak'}));
  }
  g.append(svg('rect',{x:291,y:32,width:138,height:26,rx:3,fill:'#2b2249',stroke:'#bea1fa'}));
  g.append(svg('text',{x:360,y:49,fill:'#ebceff','text-anchor':'middle',class:'atrium-marquee'},'CENTRAL ATRIUM'));
  return g;
}
function fountain(){
  const g=svg('g',{class:'prop fountain'});
  const [x,y]=iso(6,7);
  g.append(svg('ellipse',{cx:x,cy:y+2,rx:59,ry:23,fill:'#232a46',stroke:'#8d91bc','stroke-width':3}),
    svg('ellipse',{cx:x,cy:y-2,rx:54,ry:18,fill:'#325981',stroke:'#bae9fb','stroke-width':2}),
    svg('ellipse',{cx:x,cy:y-3,rx:39,ry:12,fill:'#438bbd',stroke:'#8ddbf0','stroke-width':2}),
    svg('ellipse',{cx:x,cy:y-6,rx:19,ry:7,fill:'#81b8d9',stroke:'#b5f2fb','stroke-width':1}));
  pixels(g,'spark',x-16,y-33);
  pixels(g,'spark',x-35,y-26);
  pixels(g,'spark',x+1,y-26,{flip:true});
  shimmer(g,x-36,y-1,true); shimmer(g,x+19,y-6,true); shimmer(g,x-15,y+8,true);
  g.append(poly('#dca8fd',[x,y-61],[x+16,y-50],[x,y-39],[x-16,y-50]));
  g.append(poly('#9269d1',[x-16,y-50],[x,y-39],[x,y-29],[x-16,y-40]));
  g.append(poly('#6f81d4',[x,y-39],[x+16,y-50],[x+16,y-40],[x,y-29]));
  return g;
}
function block(x,y,h,color,kind) {
  const a=[x+.06,y+.06], b=[x+.94,y+.06], c=[x+.94,y+.94], d=[x+.06,y+.94];
  const g=svg('g',{class: 'prop ' + kind});
  g.append(poly('#243236',iso(...d,h),iso(...c,h),iso(...c),iso(...d)),
    poly('#192429',iso(...b,h),iso(...c,h),iso(...c),iso(...b)),
    poly(color,iso(...a,h),iso(...b,h),iso(...c,h),iso(...d)));
  const [cx,cy] = iso(x+.54,y+.54,h);
  if(kind==='wall'){
    g.append(poly('#40496c',iso(...d,h-4),iso(...c,h-4),iso(...c,7),iso(...d,7)));
    g.append(line(iso(...d,h-7),iso(...c,h-7),'#d4affd',2.25),line(iso(...d,12),iso(...c,12),'#e2a989',1.4));
    g.append(poly('#a66f8d',iso(x+.2,y+.95,h-11),iso(x+.8,y+.95,h-11),iso(x+.8,y+.95,15),iso(x+.2,y+.95,15)));
    for(const f of [.18,.52,.82])g.append(line(iso(x+f,y+.96,h-10),iso(x+f,y+.96,12),'#e5bec8',.8));
  }
  if(kind==='lift'){
    g.append(svg('rect',{x:cx-15,y:cy-5,width:30,height:64,rx:9,fill:'#527eb0',stroke:'#d3eaff','stroke-width':1.5,opacity:.88}));
    for(const dz of [8,22,36,50])g.append(svg('ellipse',{cx,cy:cy+dz,rx:14,ry:4,fill:'none',stroke:'#b5d8ff','stroke-width':1}));
    g.append(svg('rect',{x:cx-3,y:cy+14,width:5,height:39,fill:'#e2c393'}));
  }
  if(kind==='blossom') pixels(g,'blossom',cx-20,cy-33);
  if(kind==='escalator'){
    for(const t of [.24,.41,.58,.75])g.append(line(iso(x+.16,y+t,h+1),iso(x+.88,y+t,h+1),'#d1c0e4',1.7));
    g.append(line(iso(x+.1,y+.1,h+3),iso(x+.1,y+.9,h+3),'#91b7ee',2.1));
  }
  if(kind==='archive') pixels(g,'filecase',cx-14,cy-21);
  if(kind==='gate'){
    g.append(svg('rect',{x:cx-17,y:cy-5,width:34,height:42,rx:2,fill:'#38436e',stroke:'#a8d6ea','stroke-width':2}));
    for(const p of [cx-10,cx,cx+10])square(g,p-1,cy+8,2,21,'#85bad1');
    square(g,cx-11,cy-2,22,2,'#eab1a3');
  }
  if(kind==='monitor') pixels(g,'cabinet',cx-16,cy-23);
  if(kind==='plant') pixels(g,'fern',cx-14,cy-24);
  if(kind==='shelf') g.append(svg('rect',{x:cx-10,y:cy-2,width:20,height:3,fill:'#d0a475'}));
  return g;
}
function floorColor(x,y) {
  const light = (x+y)%2===0;
  if(x===ROOMS.passage.at[0]&&y===ROOMS.passage.at[1]) return '#ba854e';
  if((x===5||x===6)&&y<3) return light?'#ad8e96':'#89778b';
  if(x<2&&y>=5&&y<=7) return light?'#779e8d':'#608678';
  if(x>=10&&y>=2&&y<=6) return light?'#7898b3':'#64809f';
  if(y>=10&&x>=6) return light?'#a97d90':'#946682';
  if(y<5 && x<5) return light?'#805d83':'#655173';
  if(y<5 && x>6) return light?'#695991':'#534879';
  if(y>6 && x>7) return light?'#607da1':'#536d91';
  return light?'#8a8caa':'#747897';
}
function pawn(x,y,{flip=false,step=0}={}) {
  const [a,b]=iso(x+.5,y+.5);
  const g=svg('g',{id:'walker','aria-hidden':'true'});
  square(g,a-8,b+2,16,4,'#292741');
  square(g,a-5,b,14,3,'#292741');
  pixels(g,'actor',a-14,b-30,{flip,step});
  return g;
}
const scenes = new WeakMap();
function buildScene(root){
  const floor=svg('g'), props=svg('g'), signs=svg('g'), roof=backdrop();
  floor.append(poly('#32304f', iso(0,12),iso(12,12),iso(12,12,-14),iso(0,12,-14)),
    poly('#232240',iso(12,0),iso(12,12),iso(12,12,-14),iso(12,0,-14)));
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){
    const tile=poly(floorColor(x,y),iso(x,y),iso(x+1,y),iso(x+1,y+1),iso(x,y+1));
    tile.setAttribute('class',accessible(x,y)?'tile walkable':'tile');
    tile.setAttribute('data-tile',key(x,y));
    if(accessible(x,y))tile.addEventListener('click',()=>scenes.get(root).onTile([x,y],x===ROOMS.passage.at[0]&&y===ROOMS.passage.at[1] ? 'passage' : undefined));
    floor.append(tile);
    const details=svg('g',{'pointer-events':'none'});
    const [a,b]=iso(x+.50,y+.50);
    const shade=y<5?'#ab87aa':y>6&&x>7?'#83a1be':'#a4a1bd';
    square(details,a-12,b-2,2,2,shade);square(details,a+10,b,2,2,shade);
    if((x*9+y*7)%3===0) shimmer(details,a-6,b+3,y>4);
    if((x+y)%2===0){square(details,a-4,b-6,2,2,shade);square(details,a+4,b+6,2,2,shade);}
    floor.append(details);
  }
  const ordered=objects.filter((p)=>p[4]!=='pool').map(([x,y,h,c,k])=>[x+y,x,block(x,y,h,c,k)]);
  ordered.push([12.9,6,fountain()]);
  ordered.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  for(const row of ordered)props.append(row[2]);
  root.replaceChildren(roof,floor,props,signs);
  return {props,signs,base:ordered,ordered,player:null,previous:null,flip:false,current:null,key:null,furniture:null,placed:[]};
}
const furnishingSprites={sofa:'sofa',plant:'fern',terminal:'cabinet',lamp:'lamp'};
function updateHousing(scene, layout) {
  const slots=Object.keys(HOUSING_SLOTS).map((id)=>layout?.rooms?.[id] ?? 'empty');
  const signature=slots.join(':');
  if(signature===scene.furniture)return;
  scene.furniture=signature;
  for(const row of scene.placed)row[2].remove();
  scene.placed=Object.entries(HOUSING_SLOTS).map(([id,[x,y]],i)=>{
    const group=svg('g',{class:'prop housing-furnishing','data-slot':id,'data-furnishing':slots[i]});
    const [a,b]=iso(x+.5,y+.5);
    group.append(poly('#4e455f',iso(x+.16,y+.16),iso(x+.84,y+.16),iso(x+.84,y+.84),iso(x+.16,y+.84)));
    const icon=Object.hasOwn(furnishingSprites,slots[i]) ? furnishingSprites[slots[i]] : null;
    if(icon)pixels(group,icon,a-(icon==='sofa'?19:15),b-26);
    else{square(group,a-4,b-2,8,2,'#f1bac9');square(group,a-1,b-5,2,8,'#f1bac9');}
    return [x+y,x,group];
  });
  scene.ordered=[...scene.base,...scene.placed].sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  for(const [, ,g] of scene.ordered)scene.props.append(g);
  scene.key=null;
}
export function drawMap(root, location, room, markers, onTile, layout) {
  let scene=scenes.get(root);
  if(!scene){scene=buildScene(root);scenes.set(root,scene);}
  scene.onTile=onTile;
  updateHousing(scene,layout);
  const positionKey=location.join(':');
  if(scene.key!==positionKey){
    if(scene.previous){
      const [x,y]=location,[oldX,oldY]=scene.previous;
      if(x-oldX!==y-oldY) scene.flip=x-oldX<y-oldY;
    }
    scene.player?.remove();
    scene.player=pawn(...location,{flip:scene.flip,step:scene.previous?(location[0]+location[1])%2:0});
    const next=scene.ordered.find(([depth,x])=>depth>location[0]+location[1]||
      (depth===location[0]+location[1] && x>location[0]));
    scene.props.insertBefore(scene.player,next?.[2]??null);
    scene.key=positionKey;scene.previous=[...location];
  }
  const signature=room+JSON.stringify(markers);
  if(signature===scene.current)return;
  scene.current=signature;
  const signs=scene.signs;
  signs.replaceChildren();
  for(const [id,r] of Object.entries(ROOMS)){
    const [rawX,y]=iso(r.tag[0]+.55,r.tag[1]+.5,40);
    const w=r.label.length*6.55+24;
    const x=Math.max(w/2+8,Math.min(712-w/2,rawX));
    const g=svg('g',{class:'map-label'+(room===id?' current':'')});
    g.append(svg('rect',{x:x-w/2,y:y-14,width:w,height:23,rx:3,fill:'#211937',stroke:markers[id]?'#ffdeb0':r.color}),
      svg('text',{x,y:y+1,fill:r.color,'text-anchor':'middle'},r.label.toUpperCase()));
    g.addEventListener('click',()=>scene.onTile(r.at,id));
    signs.append(g);
  }
}
