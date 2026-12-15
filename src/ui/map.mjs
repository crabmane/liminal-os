import { SPRITES, CREW_SPRITES, PX, snap, stamp, avatarSprite } from './sprites.mjs';
import { SIZE, NOOK, GOLD } from './expedition.mjs';
import { iso, openWorld, cameraFor, wingsInView, tileOf, FOOTPRINT, inFootprint } from './world.mjs';
import { HOOD, inHood, hoodTile, hoodKind, hoodOpen, HOMES, HANGOUTS, ROLE_JOB, SIGNS, BANNER, NAMES } from './neighborhood.mjs';
export const ROOMS = {
  atrium: { label: 'Atrium', code: '01', at: [5, 8], tag: [4, 10], color: '#ffd69f' },
  shop: { label: 'Storefront', code: '02', at: [3, 4], tag: [1, 4], color: '#fd9cdc' },
  arcade: { label: 'Arcade QA', code: '03', at: [8, 4], tag: [9, 2], color: '#d8b4ff' },
  outbox: { label: 'Customer Service', code: '04', at: [8, 8], tag: [10, 8], color: '#b6deff' },
  garden: { label: 'Greenhouse', code: '05', at: [1, 6], tag: [1, 7], color: '#baf4d1' },
  archive: { label: 'Archive', code: '06', at: [5, 2], tag: [5, 1], color: '#ffc996' },
  transit: { label: 'Transit', code: '07', at: [11, 3], tag: [11, 4], color: '#a9e9f9' },
  residence: { label: 'Residences', code: '08', at: [8, 11], tag: [6, 11], color: '#ffb4be' },
  passage: { label: 'Passage Gate', code: '09', at: [11, 8], tag: [11, 9], offset: [84,16], color: '#ffcf8d' },
};
const N = 12;
const objects = [
  [1,1,35,'#53756d','wall'],[1,2,35,'#53756d','wall'],[1,3,35,'#53756d','wall'],
  [2,1,35,'#53756d','wall'],[3,1,35,'#53756d','wall'],[4,1,35,'#53756d','wall'],
  [2,2,18,'#7ca595','shelf'],[2,3,20,'#8bb6a8','monitor'],[4,2,17,'#7ca595','shelf'],
  [7,1,35,'#445067','wall'],[8,1,35,'#445067','wall'],[9,1,35,'#445067','wall'],[10,1,35,'#445067','wall'],
  [9,2,26,'#5771ac','monitor'],[10,2,26,'#4f697d','monitor'],[10,3,26,'#5771ac','monitor'],
  [9,7,24,'#987650','monitor'],[10,7,24,'#967755','shelf'],[10,8,22,'#967755','shelf'],
  [1,8,18,'#62806a','plant'],[1,9,15,'#638778','plant'],[2,10,15,'#638778','plant'],[10,10,17,'#638778','plant'],
  [5,6,10,'#639e99','pool'],[6,6,10,'#639e99','pool'],[5,7,10,'#639e99','pool'],[6,7,10,'#639e99','pool'],
  [4,6,20,'#5a719a','blossom'],[7,7,20,'#5a719a','blossom'],[11,5,58,'#769cc5','lift'],[3,8,14,'#796d9c','escalator'],[3,9,14,'#796d9c','escalator'],
  [2,6,10,'#9b805f','shelf'],[3,6,10,'#9b805f','shelf'],[8,10,12,'#9b805f','shelf'],
  [0,6,13,'#6a9888','plant'],[0,7,15,'#527577','plant'],
  [5,0,23,'#495461','archive'],[6,0,25,'#5b5d76','archive'],[6,1,22,'#495264','archive'],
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
// The atrium and the generated wings around it share one walking surface.
export const stationWorld=(seed,worldId,building)=>openWorld({seed,worldId,atrium:accessible,building});
// Mix two #rrggbb colours so block sides take their hue from the top face and the dusk.
export function mix(a,b,t){
  const n=(h)=>[1,3,5].map((i)=>parseInt(h.slice(i,i+2),16));
  const [p,q]=[n(a),n(b)];
  return '#'+p.map((v,i)=>Math.round(v+(q[i]-v)*t).toString(16).padStart(2,'0')).join('');
}
const DUSK='#0c1226';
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
// name is a sprite from SPRITES, or a built sprite object (a Dream Colony avatar).
function pixels(g, name, x, y, options){
  const built=typeof name==='object';
  const piece=svg('g',{class:'pixel-sprite','data-sprite':built?'avatar':name,'shape-rendering':'crispEdges'});
  for(const data of stamp(built?name:SPRITES[name],x,y,options))piece.append(svg('path',data));
  g.append(piece);
  return piece;
}
function square(g,x,y,w,h,fill){g.append(svg('rect',{x:snap(x),y:snap(y),width:snap(w),height:snap(h),fill,'shape-rendering':'crispEdges'}));}
function shimmer(g,x,y,blue=false){
  const ink=blue?'#c6f5ff':'#84aee7';
  square(g,x,y,2,2,ink);
  square(g,x+4,y-2,4,2,ink);
  square(g,x+8,y-4,2,2,ink);
}
const line = (a,b,stroke,width=1) => svg('line',{x1:a[0],y1:a[1],x2:b[0],y2:b[1],stroke,'stroke-width':width});
function box(g,x,y,w,h,fill,extra={}){
  g.append(svg('rect',{x,y,width:w,height:h,fill,...extra}));
}
function foliage(g,x,y,seed,max=8){
  for(let i=0;i<max;i++){
    const dx=((i*7+seed)%9)-4, yy=y+4*i;
    square(g,x+dx,yy,i%3===0?8:4,4,i%3===0?'#81926b':i%3===1?'#56755b':'#40594e');
    if(i%3===0)square(g,x+dx+6,yy+2,2,2,'#d2ac93');
  }
}
function backdrop(){
  const g=svg('g',{'aria-hidden':'true',class:'architecture','pointer-events':'none'});
  // A stepped barrel roof, layers of glass and rose dusk behind the atrium.
  const vault=[[16,185],[36,130],[76,81],[135,47],[216,25],[289,17],[431,17],[504,25],[585,47],[644,81],[684,130],[704,185]];
  const defs=svg('defs'), clip=svg('clipPath',{id:'dream-vault-cut'});
  clip.append(poly('#fff',...vault,[700,206],[20,206]));
  defs.append(clip);g.append(defs);
  const sky=svg('g',{'data-scenery':'rose-glass-vault','clip-path':'url(#dream-vault-cut)'});
  const bands=['#060a1c','#091026','#0c1530','#0f1b3b','#132247','#172a53','#1c335f','#223c6b'];
  bands.forEach((color,i)=>box(sky,14,12+i*24,692,26,color));
  const cloud=(x,y,w,c)=>sky.append(poly(c,[x,y+16],[x+10,y+16],[x+10,y+10],[x+24,y+10],
    [x+24,y+4],[x+w-24,y+4],[x+w-24,y],[x+w-10,y],[x+w-10,y+6],
    [x+w,y+6],[x+w,y+20],[x,y+20]));
  // Faint nebula drifts instead of cloud.
  cloud(73,44,112,'#1b2b5a');cloud(155,62,128,'#26346b');cloud(439,32,126,'#2a2560');cloud(538,68,98,'#1f3d6b');
  cloud(26,86,107,'#213565');cloud(601,101,89,'#2c3a72');
  // An amber ringed planet hangs outside the dome; the ring is pixel squares, not a stroke.
  sky.append(poly('#e9a35f',[568,46],[578,42],[586,42],[594,50],[596,58],[590,68],[580,70],[570,66],[564,56]),
    poly('#ffcf8a',[572,48],[580,45],[586,46],[590,52],[582,54],[574,54]));
  for(let i=0;i<9;i++)square(sky,552+i*6,62-Math.round(i*1.4),6,2,i%2?'#7fe6f2':'#bff6ff');
  for(const x of [90,150,213,277,335,385,443,507,570,630]){
    const inner=360+(x-360)*.38;
    sky.append(svg('path',{d:`M${x},15 Q${x},79 ${inner},182`,fill:'none',stroke:'#16223c','stroke-width':4,opacity:.78}));
    sky.append(svg('path',{d:`M${x+3},15 Q${x+3},78 ${inner+3},182`,fill:'none',stroke:'#5ff0e6','stroke-width':1,opacity:.42}));
  }
  for(const [y,raise] of [[49,20],[78,23],[104,23],[129,20],[153,17],[174,13]]){
    sky.append(svg('path',{d:`M16,${y+raise} Q360,${y-raise} 704,${y+raise}`,fill:'none',stroke:'#1c2c4c','stroke-width':3}));
  }
  for(let i=0;i<34;i++){
    const x=34+((i*137)%656), y=24+((i*59)%144);
    sky.append(svg('rect',{x:snap(x),y:snap(y),width:2,height:4,fill:i%3===0?'#ffffff':'#9fe8ff',class:'star s'+(i%3),'shape-rendering':'crispEdges'}));
  }
  g.append(sky,svg('path',{d:stairOutline([...vault,[700,206],[20,206]]),fill:'none',stroke:'#6d7e96','stroke-width':4}));
  // Raised galleries are scenic and intentionally cannot receive clicks.
  const arcade=svg('g',{'data-scenery':'upper-gallery'});
  for(const origin of [30,530]){
    const left=origin<200, edge=left?234:484, x=origin;
    arcade.append(poly('#404c57',[x,92],[x+160,92],[left?edge:x+160,123],[left?edge:x,155],[x,170]));
    box(arcade,x,110,160,52,'#434c5a');
    box(arcade,x,141,160,21,'#4c5771');
    box(arcade,x,159,160,4,'#6c73be');
    for(let c=0;c<5;c++){
      const v=x+8+30*c;
      box(arcade,v,116,22,27,c%2===0?'#3e4c61':'#3d4b53');
      box(arcade,v,116,22,3,'#737fd0');
      box(arcade,v+3,121,14,13,c%2===0?'#5b70a7':'#748998',{opacity:'.62'});
      box(arcade,v+7,123,2,13,'#8395e4');
      box(arcade,v,148,20,2,'#2a3940');
      box(arcade,v+2,142,2,15,'#2e3a43');
      box(arcade,v+16,142,2,15,'#2e3a43');
    }
    foliage(arcade,x+29,150,4,8);foliage(arcade,x+132,149,2,6);
    for(const p of [x+2,x+152]){
      box(arcade,p,94,8,72,'#636e85');
      box(arcade,p+2,94,2,70,'#707eb0');
    }
  }
  g.append(arcade);
  const banner=svg('g',{'data-scenery':'dreamworld-banner'});
  banner.append(poly('#1d2d38',[266,43],[454,43],[451,121],[428,127],[361,136],[287,128],[269,123]),
    poly('#3a4c5d',[270,46],[450,46],[445,116],[420,121],[361,130],[292,121],[274,116]));
  box(banner,274,44,172,4,'#698191');
  for(const [x,y,w] of [[282,105,36],[298,110,26],[412,105,29],[396,113,30],[323,120,20]]){
    square(banner,x,y,w,2,'#586f9f');square(banner,x+8,y-2,w-12,2,'#6279b0');
  }
  banner.append(svg('text',{x:348,y:69,fill:'#ffe7a8','text-anchor':'middle',class:'dream-banner-title','font-family':'monospace','font-size':14},'LIMINAL STATION'));
  // Stairway and doorway are original small pixel marks, not a pasted image.
  const emblem=svg('g',{transform:'translate(70 -34)'});
  emblem.append(poly('#718be9',[350,108],[350,89],[354,83],[366,83],[370,89],[370,108]),
    poly('#ffd1bf',[354,106],[354,90],[357,87],[363,87],[366,90],[366,106]));
  for(let i=0;i<4;i++)square(emblem,350-i*4,105+i*3,20+i*8,2,i%2?'#6681bc':'#7a8fe0');
  banner.append(emblem);
  g.append(banner);
  return g;
}
function directoryKiosk(){
  const g=svg('g',{class:'prop fountain','data-scenery':'directory-kiosk'});
  const [x,y]=iso(6,7);
  const oct=(cx,cy,w,h)=>[[cx-w,cy-4],[cx-w+16,cy-h],[cx+w-16,cy-h],[cx+w,cy-4],
    [cx+w,cy+6],[cx+w-16,cy+h],[cx-w+16,cy+h],[cx-w,cy+6]];
  const layer=(fill,dy,w,h)=>g.append(poly(fill,...oct(x,y+dy,w,h)));
  layer('#2b3743',11,64,24);layer('#6474af',6,62,20);layer('#556286',-7,61,20);
  layer('#30393f',-10,56,17);layer('#616f83',-12,51,14);layer('#3a4651',-13,46,12);
  g.append(poly('#f9c7a4',[x-56,y+6],[x-40,y+15],[x+40,y+15],[x+56,y+6],[x+56,y+8],[x+40,y+18],[x-40,y+18],[x-56,y+8]));
  for(const v of [-37,-19,18,36])square(g,x+v,y+16,2,10,'#3f4a5a');
  // Rose canopy and three dim, readable glass displays.
  for(const dx of [-40,40]){square(g,x+dx-2,y-37,4,28,'#7f88da');square(g,x+dx,y-37,2,28,'#576684');}
  for(const [dx,dy,w] of [[-35,-26,20],[0,-35,31],[35,-26,20]]){
    g.append(poly('#2e3f46',[x+dx-w/2-3,y+dy-6],[x+dx+w/2+3,y+dy-6],[x+dx+w/2+3,y+dy+13],[x+dx-w/2-3,y+dy+13]));
    box(g,x+dx-w/2,y+dy-4,w,15,'#385c65',{stroke:'#a1e8d9','stroke-width':1});
    square(g,x+dx-4,y+dy,8,2,'#b6ede5');
    square(g,x+dx-6,y+dy+5,12,2,'#78b7b7');
    if(dx===0){square(g,x-1,y+dy-2,2,10,'#65a1d0');square(g,x-8,y+dy+7,16,2,'#7ccef9');}
  }
  layer('#394555',-51,58,16);layer('#566890',-55,52,14);layer('#7180b7',-58,40,10);
  g.append(poly('#ffcaa5',[x-56,y-53],[x-41,y-43],[x+41,y-43],[x+56,y-53],[x+56,y-50],[x+42,y-40],[x-42,y-40],[x-56,y-50]));
  box(g,x-14,y-79,28,22,'#313d4b',{stroke:'#687bc5','stroke-width':2});
  g.append(svg('text',{x,y:y-63,'text-anchor':'middle',fill:'#ffd1b4','font-family':'monospace','font-weight':700,'font-size':16,class:'kiosk-sign'},'i'));
  foliage(g,x-49,y-5,2,5);foliage(g,x+46,y-4,6,5);
  return g;
}
function threshold(){
  const g=svg('g',{class:'prop','data-scenery':'passage-arch'});
  const [x,y]=iso(11.5,8.5);
  const outline=[[x-19,y-17],[x-19,y-44],[x-12,y-53],[x-5,y-57],[x+5,y-57],[x+12,y-53],
    [x+19,y-44],[x+19,y-17]];
  g.append(poly('#2a3640',...outline,[x+13,y-17],[x-13,y-17]),
    svg('path',{d:'M'+outline.map(p=>p.join(',')).join(' L'),fill:'none',stroke:'#7990df','stroke-width':3}));
  square(g,x-1,y-36,2,10,'#d1f1e7');
  square(g,x-5,y-32,10,2,'#d1f1e7');
  return g;
}
// Soft pools of light where screens, lamps and the kiosk would spill onto polished tile.
const LIGHTS=[
  [6.1,7.2,120,'warm'],[2.5,3.5,44,'cyan'],[9.6,2.6,70,'cyan'],[9.5,7.5,48,'cyan'],
  [11.5,5.5,54,'blue'],[11.6,8.6,52,'amber'],[5.9,1.2,50,'amber'],[4.5,6.5,36,'rose'],[7.5,7.5,36,'rose'],
];
const GLOW={warm:'#ffcf9e',cyan:'#7fe6f2',blue:'#8fb8ff',amber:'#ffc070',rose:'#6592ff'};
function nightLights(){
  const g=svg('g',{'data-scenery':'night-light','pointer-events':'none','aria-hidden':'true'});
  const defs=svg('defs');
  for(const [id,color] of Object.entries(GLOW)){
    const grad=svg('radialGradient',{id:'glow-'+id});
    grad.append(svg('stop',{offset:'0','stop-color':color,'stop-opacity':'.9'}),
      svg('stop',{offset:'.5','stop-color':color,'stop-opacity':'.32'}),
      svg('stop',{offset:'1','stop-color':color,'stop-opacity':'0'}));
    defs.append(grad);
  }
  g.append(defs);
  LIGHTS.forEach(([x,y,r,tone],i)=>{
    const [cx,cy]=iso(x,y);
    g.append(svg('ellipse',{cx,cy,rx:r,ry:r/2,fill:`url(#glow-${tone})`,class:'pool-light'+(i%3===1?' flicker':'')}));
  });
  return g;
}
function dustMotes(){
  const g=svg('g',{'data-scenery':'dust-motes','pointer-events':'none','aria-hidden':'true'});
  for(let i=0;i<14;i++){
    const x=250+((i*83)%230), y=150+((i*47)%170);
    g.append(svg('rect',{x:snap(x),y:snap(y),width:2,height:2,fill:i%2?'#ffe2ca':'#82a5ef',class:'mote m'+(i%4)}));
  }
  return g;
}
function vignette(){
  const g=svg('g',{'data-scenery':'vignette','pointer-events':'none','aria-hidden':'true'});
  const grad=svg('radialGradient',{id:'dusk-vignette',cx:'.5',cy:'.55',r:'.68'});
  grad.append(svg('stop',{offset:'.55','stop-color':'#050916','stop-opacity':'0'}),
    svg('stop',{offset:'1','stop-color':'#050916','stop-opacity':'.55'}));
  const defs=svg('defs');defs.append(grad);
  g.append(defs,svg('rect',{x:0,y:0,width:720,height:460,fill:'url(#dusk-vignette)'}));
  return g;
}
function block(x,y,h,color,kind) {
  const a=[x+.06,y+.06], b=[x+.94,y+.06], c=[x+.94,y+.94], d=[x+.06,y+.94];
  const g=svg('g',{class: 'prop ' + kind});
  g.append(poly(mix(color,DUSK,.52),iso(...d,h),iso(...c,h),iso(...c),iso(...d)),
    poly(mix(color,DUSK,.7),iso(...b,h),iso(...c,h),iso(...c),iso(...b)),
    poly(color,iso(...a,h),iso(...b,h),iso(...c,h),iso(...d)),
    line(iso(...d,h),iso(...c,h),mix(color,'#ffe6d2',.45),1.5),
    line(iso(...d,h),iso(...d),mix(color,'#ffe6d2',.25),1));
  const [cx,cy] = iso(x+.54,y+.54,h);
  if(kind==='wall'){
    g.append(poly('#40496c',iso(...d,h-4),iso(...c,h-4),iso(...c,7),iso(...d,7)));
    g.append(line(iso(...d,h-7),iso(...c,h-7),'#71cdff',2.25),line(iso(...d,12),iso(...c,12),'#e2a989',1.4));
    g.append(poly('#5a6c95',iso(x+.2,y+.95,h-11),iso(x+.8,y+.95,h-11),iso(x+.8,y+.95,15),iso(x+.2,y+.95,15)));
    for(const f of [.18,.52,.82])g.append(line(iso(x+f,y+.96,h-10),iso(x+f,y+.96,12),'#92a0d6',.8));
  }
  if(kind==='lift'){
    g.append(svg('rect',{x:cx-15,y:cy-5,width:30,height:64,rx:9,fill:'#527eb0',stroke:'#d3eaff','stroke-width':1.5,opacity:.88}));
    for(const dz of [8,22,36,50])g.append(svg('ellipse',{cx,cy:cy+dz,rx:14,ry:4,fill:'none',stroke:'#b5d8ff','stroke-width':1}));
    g.append(svg('rect',{x:cx-3,y:cy+14,width:5,height:39,fill:'#e2c393'}));
  }
  if(kind==='blossom') pixels(g,'blossom',cx-20,cy-33);
  if(kind==='escalator'){
    for(const t of [.24,.41,.58,.75])g.append(line(iso(x+.16,y+t,h+1),iso(x+.88,y+t,h+1),'#95bed4',1.7));
    g.append(line(iso(x+.1,y+.1,h+3),iso(x+.1,y+.9,h+3),'#91b7ee',2.1));
  }
  if(kind==='archive') pixels(g,'filecase',cx-14,cy-21);
  if(kind==='gate'){
    g.append(svg('rect',{x:cx-17,y:cy-5,width:34,height:42,rx:2,fill:'#38436e',stroke:'#a8d6ea','stroke-width':2}));
    for(const p of [cx-10,cx,cx+10])square(g,p-1,cy+8,2,21,'#85bad1');
    square(g,cx-11,cy-2,22,2,'#7378e2');
  }
  if(kind==='monitor') pixels(g,'cabinet',cx-16,cy-23);
  if(kind==='plant') pixels(g,'fern',cx-14,cy-24);
  if(kind==='shelf') g.append(svg('rect',{x:cx-10,y:cy-2,width:20,height:3,fill:'#d0a475'}));
  return g;
}
function floorColor(x,y) {
  const light = (x+y)%2===0;
  // Deck plating: each district keeps its own tint so buildings read at a glance.
  if(x===ROOMS.passage.at[0]&&y===ROOMS.passage.at[1]) return '#c98a3a';
  if((x===5||x===6)&&y<3) return light?'#7c7257':'#635b47';
  if(x<2&&y>=5&&y<=7) return light?'#4f8a73':'#3f705e';
  if(x>=10&&y>=2&&y<=6) return light?'#3f7fa6':'#336a8c';
  if(y>=10&&x>=6) return light?'#80668c':'#6a5476';
  if(y<5 && x<5) return light?'#9a5f86':'#7d4c6e';
  if(y<5 && x>6) return light?'#6a5aa8':'#55488a';
  if(y>6 && x>7) return light?'#3f8f8f':'#337676';
  return light?'#5f7193':'#4b5b7b';
}
function pawn(x,y,{flip=false,step=0}={}) {
  const [a,b]=iso(x+.5,y+.5);
  const g=svg('g',{id:'walker','aria-hidden':'true'});
  square(g,a-8,b+2,16,4,'#292741');
  square(g,a-5,b,14,3,'#292741');
  pixels(g,'actor',a-14,b-30,{flip,step});
  return g;
}
// Ease the actor across one tile instead of snapping; long jumps (directory travel) still cut.
export const STEP_MS=84;
const still=()=>!!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const adjacent=(from,to)=>!!from&&Math.abs(from[0]-to[0])+Math.abs(from[1]-to[1])===1;
function glide(el,from,to){
  if(!adjacent(from,to)||typeof el.animate!=='function'||still())return;
  const [a,b]=iso(...from),[c,d]=iso(...to);
  el.animate([{transform:`translate(${a-c}px,${b-d}px)`},{transform:'translate(0,0)'}],{duration:STEP_MS,easing:'linear'});
}
const scenes = new WeakMap();
function buildScene(root){
  const floor=svg('g'), props=svg('g'), signs=svg('g'), roof=backdrop();
  // Everything that scrolls with the camera sits in one group; the vignette stays on the glass.
  const stage=svg('g',{'data-layer':'station'}), under=svg('g',{'pointer-events':'none','aria-hidden':'true'});
  const decks=svg('g'), names=svg('g',{'pointer-events':'none','aria-hidden':'true'});
  // Only the east face drops away; the Crew Neighborhood meets the atrium's south edge.
  floor.append(poly('#232240',iso(12,0),iso(12,12),iso(12,12,-14),iso(12,0,-14)));
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){
    const tile=poly(floorColor(x,y),iso(x,y),iso(x+1,y),iso(x+1,y+1),iso(x,y+1));
    tile.setAttribute('class',accessible(x,y)?'tile walkable':'tile');
    tile.setAttribute('data-tile',key(x,y));
    if(accessible(x,y))tile.addEventListener('click',()=>scenes.get(root).onTile([x,y],x===ROOMS.passage.at[0]&&y===ROOMS.passage.at[1] ? 'passage' : undefined));
    floor.append(tile);
    const details=svg('g',{'pointer-events':'none'});
    const [a,b]=iso(x+.50,y+.50);
    const shade=y<5?'#6d829a':y>6&&x>7?'#83a1be':'#a4a1bd';
    square(details,a-12,b-2,2,2,shade);square(details,a+10,b,2,2,shade);
    if((x*9+y*7)%3===0) shimmer(details,a-6,b+3,y>4);
    // Pixel strips suggest polished tile catching the kiosk and overhead lights.
    const seam=(x*5+y*3)%7;
    if(seam===1||seam===4){
      const tone=(x+y)%3===0?'#ffcaac':(x%3===0?'#b7e4e3':'#789aeb');
      const streak=svg('g',{'data-scenery':'floor-glint',opacity:seam===1?'.58':'.33'});
      square(streak,a-12,b-2,14,2,tone);square(streak,a-6,b,18,2,tone);square(streak,a+2,b+2,6,2,tone);
      details.append(streak);
    }
    if((x+y)%2===0){square(details,a-4,b-6,2,2,shade);square(details,a+4,b+6,2,2,shade);}
    floor.append(details);
  }
  const ordered=objects.filter((p)=>p[4]!=='pool').map(([x,y,h,c,k])=>[x+y,x,block(x,y,h,c,k)]);
  ordered.push([12.9,6,directoryKiosk()],[18.9,11,threshold()]);
  ordered.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  for(const row of ordered)props.append(row[2]);
  stage.append(roof,under,floor,decks,nightLights(),props,dustMotes(),names,signs);
  const mini=svg('g',{'data-layer':'minimap','aria-hidden':'true'});
  root.replaceChildren(stage,vignette(),mini);
  return {props,signs,base:ordered,ordered,player:null,previous:null,flip:false,current:null,key:null,furniture:null,placed:[],crew:[],crewKey:null,
    stage,under,decks,names,wings:new Map(),decor:[],nooks:[],nookKey:'',world:null,own:null,camera:[0,0],pan:null,
    crewAt:new Map(),walks:new Map(),walkTimer:null,homes:[],homeKey:'',mini,miniKey:null,miniDots:new Map(),miniPlayer:null};
}
// Generated wings are open decks: a tile either exists or is empty space, so nothing tall
// hides the walker and one wing costs a few dozen nodes. Border tiles other than the four
// gates stay empty, which leaves a plaza per wing joined to its neighbours by short bridges.
const RIM=8;
const floored=(wing,x,y)=>x>=0&&y>=0&&x<SIZE&&y<SIZE&&(wing.grid[y][x]||(x>0&&y>0&&x<SIZE-1&&y<SIZE-1));
function wingArt(root,world,cx,cy){
  const wing=world.wing(cx,cy), theme=wing.theme, [x0,y0]=tileOf(cx,cy), id=key(cx,cy);
  const deck=svg('g',{'data-wing':id}), rim=svg('g',{'data-wing':id}), props=[], foot=[];
  let left='', right='';
  for(let ly=0;ly<SIZE;ly++)for(let lx=0;lx<SIZE;lx++){
    if(!floored(wing,lx,ly))continue;
    const x=x0+lx, y=y0+ly, open=wing.grid[ly][lx], gate=lx===0||ly===0||lx===SIZE-1||ly===SIZE-1;
    const base=(x+y)%2===0?theme.a:theme.b;
    const tile=poly(mix(gate?mix(base,GOLD,.45):base,DUSK,open?.3:.5),iso(x,y),iso(x+1,y),iso(x+1,y+1),iso(x,y+1));
    tile.setAttribute('class',open?'wing-tile walkable':'wing-tile');
    tile.setAttribute('data-world-tile',key(x,y));
    if(open)tile.addEventListener('click',()=>scenes.get(root).onTile([x,y]));
    deck.append(tile);
    if(!floored(wing,lx,ly+1))left+=stairOutline([iso(x,y+1),iso(x+1,y+1),iso(x+1,y+1,-RIM),iso(x,y+1,-RIM)]);
    if(!floored(wing,lx+1,ly))right+=stairOutline([iso(x+1,y),iso(x+1,y+1),iso(x+1,y+1,-RIM),iso(x+1,y,-RIM)]);
    if(!open){
      const pick=(Math.imul(x,73856093)^Math.imul(y,19349663))>>>0;
      props.push([x+y,x,pick%3===0?block(x,y,8,mix(theme.wall,'#2f4a44',.5),'blossom'):block(x,y,pick%3===1?14:22,theme.wall,'crate')]);
      if(inFootprint(lx,ly))foot.push(props.at(-1)[2]);
    }
  }
  rim.append(svg('path',{d:left,fill:mix(theme.wall,DUSK,.3),'shape-rendering':'crispEdges'}),
    svg('path',{d:right,fill:mix(theme.wall,DUSK,.55),'shape-rendering':'crispEdges'}));
  if(!wing.hub){
    const [nx,ny]=[x0+NOOK[0],y0+NOOK[1]];
    deck.append(svg('path',{d:stairOutline([iso(nx+.18,ny+.18),iso(nx+.82,ny+.18),iso(nx+.82,ny+.82),iso(nx+.18,ny+.82)]),
      fill:'none',stroke:GOLD,'stroke-width':2,'pointer-events':'none','data-nook':id}));
  }
  const [sx,sy]=iso(x0+1,y0+1,10);
  const sign=svg('text',{x:sx,y:sy,'text-anchor':'middle',class:'wing-sign',fill:theme.lamp},
    (wing.hub?'Passage hub':theme.name+' '+cx+','+cy).toUpperCase());
  return {cx,cy,hub:wing.hub,deck,rim,sign,props,foot};
}
// The Crew Neighborhood is drawn from its plan instead of a seed: streets, paving, lawns and
// porches, low hedges along the atrium edge, homes in their owners' colours and the places
// idle crew go. Its slots stream in and out like any wing.
const GROUND={street:['#4c5272','#464b69'],paving:['#8a8299','#7e778f'],grass:['#4d7c60','#457257'],porch:['#a07b5b','#936f52'],soil:['#6b5443','#5f4b3c']};
const groundOf=(k)=>k==='='?'street':'ehfT,'.includes(k)?'grass':k==='p'?'porch':k==='g'?'soil':'paving';
const ROOF={Coordinator:'#c98a5a',Builder:'#5a86c9',Reviewer:'#b85a7a',Researcher:'#5aa87a'};
function slab(g,x,y,w,d,h,color){
  const a=[x+.06,y+.06], b=[x+w-.06,y+.06], c=[x+w-.06,y+d-.06], e=[x+.06,y+d-.06];
  g.append(poly(mix(color,DUSK,.5),iso(...e,h),iso(...c,h),iso(...c),iso(...e)),
    poly(mix(color,DUSK,.68),iso(...b,h),iso(...c,h),iso(...c),iso(...b)),
    poly(color,iso(...a,h),iso(...b,h),iso(...c,h),iso(...e,h)));
}
// Buildings the owner put up in a wing. Each look is original pixel geometry; the click opens
// the real tool the building stands for.
const BUILDING_LOOK={
  command_office:{h:44,color:'#6b7fb8',glass:'#9ff3ff'},
  approval_desk:{h:22,color:'#c9a25a',glass:'#fff1b8'},
  project_lab:{h:26,color:'#5aa87a',glass:'#c1f6c2'},
  server_room:{h:24,color:'#3f5a73',glass:'#7cf3ff'},
  workflow_hall:{h:30,color:'#8a5ab8',glass:'#ffd1ff'},
  automation_plant:{h:28,color:'#6b7d3a',glass:'#e8ff8a'},
  commons:{h:18,color:'#c98a5a',glass:'#ffd88a'},
};
function buildingArt(cx,cy,b){
  const look=BUILDING_LOOK[b.kind], [x,y]=tileOf(cx,cy,FOOTPRINT[0],FOOTPRINT[1]), n=FOOTPRINT[2], h=look.h;
  const g=svg('g',{class:'prop wing-building','data-building':b.kind,'data-wing':key(cx,cy),tabindex:'0',role:'button',
    'aria-label':'Open '+b.label+(b.status?' · '+b.status:'')});
  slab(g,x,y,n,n,h,look.color);
  for(let i=0;i<3;i++){
    const t=x+.3+i*.55, u=y+.3+i*.55, lit=b.alert&&i===1?'#ff6b6b':look.glass;
    g.append(poly(lit,iso(t,y+n-.06,h-8),iso(t+.3,y+n-.06,h-8),iso(t+.3,y+n-.06,h-16),iso(t,y+n-.06,h-16)),
      poly(mix(lit,DUSK,.35),iso(x+n-.06,u,h-8),iso(x+n-.06,u+.3,h-8),iso(x+n-.06,u+.3,h-16),iso(x+n-.06,u,h-16)));
  }
  g.append(poly(mix(look.color,'#ffffff',.25),iso(x+.3,y+.3,h+4),iso(x+n-.3,y+.3,h+4),iso(x+n-.3,y+n-.3,h+4),iso(x+.3,y+n-.3,h+4)));
  const [sx,sy]=iso(x+n/2,y+n/2,h+14);
  g.append(svg('text',{x:sx,y:sy,'text-anchor':'middle',class:'building-sign',fill:look.glass},b.label.toUpperCase()),
    svg('title',{},b.label+(b.status?' · '+b.status:'')+' · click to open'));
  return g;
}
function house(g,x,y,home,porch){
  const h=18, roof=home?.color??'#59607e', lit=!!home?.lit;
  slab(g,x,y,1,1,h,'#cdb89c');
  const south=porch[1]>y, door='#5a3f33', glass=lit?'#ffd88a':'#2f3a55';
  if(south)g.append(poly(door,iso(x+.42,y+.94,12),iso(x+.62,y+.94,12),iso(x+.62,y+.94),iso(x+.42,y+.94)),
    poly(glass,iso(x+.94,y+.32,13),iso(x+.94,y+.6,13),iso(x+.94,y+.6,7),iso(x+.94,y+.32,7)));
  else g.append(poly(door,iso(x+.94,y+.42,12),iso(x+.94,y+.62,12),iso(x+.94,y+.62),iso(x+.94,y+.42)),
    poly(glass,iso(x+.32,y+.94,13),iso(x+.6,y+.94,13),iso(x+.6,y+.94,7),iso(x+.32,y+.94,7)));
  // A hip roof in the owner's colour: the far faces first, then the two in view.
  const top=iso(x+.5,y+.5,h+16), A=[x,y], B=[x+1,y], C=[x+1,y+1], D=[x,y+1];
  g.append(poly(mix(roof,DUSK,.55),iso(...A,h),iso(...D,h),top),poly(mix(roof,DUSK,.35),iso(...A,h),iso(...B,h),top),
    poly(mix(roof,'#ffffff',.1),iso(...D,h),iso(...C,h),top),poly(mix(roof,DUSK,.3),iso(...B,h),iso(...C,h),top));
  const [cx,cy]=iso(x+.7,y+.3,h+10);square(g,cx-2,cy-6,4,8,'#6b5a5a');
  g.append(svg('title',{},home?'Home of '+home.label+(lit?' · resting (simulation)':''):'Empty home'));
}
function hoodProp(scene,x,y,k){
  const g=svg('g',{class:'prop hood-'+k}), [cx,cy]=iso(x+.5,y+.5);
  if(k==='h'){
    const i=HOMES.findIndex(([at])=>at[0]===x&&at[1]===y);
    g.setAttribute('class','prop hood-home');g.setAttribute('data-home',String(i));
    house(g,x,y,scene.homes[i],HOMES[i][1]);
  }else if(k==='T'){
    square(g,cx-2,cy-14,4,14,'#5b4636');
    g.append(poly('#2f5a45',[cx-14,cy-12],[cx-8,cy-24],[cx+8,cy-24],[cx+14,cy-12],[cx+8,cy-6],[cx-8,cy-6]),
      poly('#3f7556',[cx-10,cy-24],[cx-4,cy-34],[cx+6,cy-34],[cx+10,cy-24],[cx+4,cy-18],[cx-6,cy-18]));
    square(g,cx-4,cy-30,4,2,'#7fb38a');square(g,cx+2,cy-22,2,2,'#7fb38a');
  }else if(k==='e'){slab(g,x,y,1,1,8,'#3f6b50');square(g,cx-6,cy-12,4,2,'#5f9070');square(g,cx+4,cy-10,2,2,'#5f9070');}
  else if(k==='f'){slab(g,x,y,1,1,3,'#4a7a57');for(const [dx,dy,c] of [[-8,-4,'#ff9cc8'],[2,-6,'#ffe27a'],[8,-2,'#ff9cc8'],[-2,0,'#c8b4ff']])square(g,cx+dx,cy+dy,2,2,c);}
  else if(k==='l')pixels(g,'lamp',cx-15,cy-26);
  else if(k==='t'){square(g,cx-1,cy-8,2,8,'#6b4f3a');g.append(svg('ellipse',{cx,cy:cy-9,rx:9,ry:4,fill:'#c9a27a'}));square(g,cx+2,cy-12,2,2,'#f4f0e6');}
  else if(k==='b'){slab(g,x+.15,y+.3,.7,.4,5,'#8a6a4a');}
  else if(k==='F'){
    slab(g,x,y,1,1,7,'#7d8aa6');
    g.append(poly('#5fb4d8',iso(x+.18,y+.18,7),iso(x+.82,y+.18,7),iso(x+.82,y+.82,7),iso(x+.18,y+.82,7)));
    if(hoodKind(x-1,y)==='F'&&hoodKind(x,y-1)==='F'){const [sx,sy]=iso(x,y,7);square(g,sx-2,sy-18,4,18,'#bfe9f7');shimmer(g,sx-8,sy-20,true);}
  }else if(k==='g'){slab(g,x,y,1,1,5,'#5f4b3c');for(const dx of [-8,0,8])square(g,cx+dx-1,cy-10,2,4,'#7fd08a');
    g.append(poly('#9fe8d8',iso(x+.12,y+.12,18),iso(x+.88,y+.12,18),iso(x+.88,y+.88,18),iso(x+.12,y+.88,18)));
    g.lastChild.setAttribute('opacity','.22');
  }else if(k==='C'){
    if(hoodKind(x-1,y)==='C')return null;
    let w=1;while(hoodKind(x+w,y)==='C')w++;
    slab(g,x,y,w,1,28,'#9b5f6c');
    for(let t=.1,i=0;t<w-.05;t+=.25,i++){const [ax,ay]=iso(x+t,y+.94,25);square(g,ax-3,ay,6,4,i%2?'#ffe9d6':'#d9576a');}
    for(let t=.5;t<w;t++){const [wx,wy]=iso(x+t,y+.94,15);square(g,wx-5,wy,10,6,'#ffd88a');}
  }else if(k==='L'){slab(g,x,y,1,1,26,'#7a5f8a');for(const [t,c] of [[.3,'#e4a55f'],[.55,'#8fc7e0'],[.75,'#d17c7c']]){const [bx,by]=iso(x+t,y+.94,16);square(g,bx-2,by,4,8,c);}}
  else if(k==='W'){slab(g,x,y,1,1,22,'#5f6f86');g.append(poly('#9aa6b8',iso(x+.22,y+.94,14),iso(x+.78,y+.94,14),iso(x+.78,y+.94),iso(x+.22,y+.94)));
    for(const z of [4,8,12]){const [lx,ly]=iso(x+.22,y+.94,z);square(g,lx,ly-1,14,2,'#6b7790');}}
  else if(k==='P'){slab(g,x,y,1,1,18,'#3f5f7a');const [px,py]=iso(x+.5,y+.94,12);
    for(const [dx,dy] of [[2,-6],[0,-4],[-2,-2],[0,0],[2,2]])square(g,px+dx,py+dy,4,2,'#ffe27a');}
  else return null;
  if(NAMES[k]&&k!=='h')g.append(svg('title',{},NAMES[k]));
  return g;
}
function hoodArt(root,scene,cx,cy){
  const [x0,y0]=tileOf(cx,cy), id=key(cx,cy);
  const deck=svg('g',{'data-wing':id,'data-hood':id}), rim=svg('g',{'data-wing':id}), marks=svg('g',{'pointer-events':'none'}), props=[];
  let left='', right='';
  for(let ly=0;ly<SIZE;ly++)for(let lx=0;lx<SIZE;lx++){
    const x=x0+lx, y=y0+ly, k=hoodKind(x,y), open=hoodOpen(x,y), [p,q]=GROUND[groundOf(k)];
    // Street ends at the district's edge are gates, gold like the wings' gates.
    const gate=k==='='&&(!hoodTile(x-1,y)||!hoodTile(x+1,y)||!hoodTile(x,y-1)||!hoodTile(x,y+1));
    const base=(x+y)%2===0?p:q;
    const tile=poly(mix(gate?mix(base,GOLD,.45):base,DUSK,.22),iso(x,y),iso(x+1,y),iso(x+1,y+1),iso(x,y+1));
    tile.setAttribute('class',open?'wing-tile walkable':'wing-tile');
    tile.setAttribute('data-world-tile',key(x,y));
    if(open)tile.addEventListener('click',()=>scenes.get(root).onTile([x,y]));
    deck.append(tile);
    const [a,b]=iso(x+.5,y+.5);
    if(k==='='&&!gate&&(x+y)%2===0)square(marks,a-3,b-1,6,2,'#8d90ac');
    if(k==='l')marks.append(svg('ellipse',{cx:a,cy:b,rx:30,ry:15,fill:'#ffe0a8',opacity:'.16'}));
    if(!hoodTile(x,y+1))left+=stairOutline([iso(x,y+1),iso(x+1,y+1),iso(x+1,y+1,-RIM),iso(x,y+1,-RIM)]);
    if(!hoodTile(x+1,y))right+=stairOutline([iso(x+1,y),iso(x+1,y+1),iso(x+1,y+1,-RIM),iso(x+1,y,-RIM)]);
    if(!open){const g=hoodProp(scene,x,y,k);if(g)props.push([x+y,x,g]);}
  }
  deck.append(marks);
  if(left)rim.append(svg('path',{d:left,fill:'#2d3a3a','shape-rendering':'crispEdges'}));
  if(right)rim.append(svg('path',{d:right,fill:'#1f2a2c','shape-rendering':'crispEdges'}));
  const sign=svg('g',{'data-hood-signs':id});
  const here=([x,y])=>Math.floor(x)>=x0&&Math.floor(x)<x0+SIZE&&Math.floor(y)>=y0&&Math.floor(y)<y0+SIZE;
  for(const [label,at,ink] of SIGNS)if(here(at)){
    const [sx,sy]=iso(at[0]+.5,at[1]+.5,label==='PARK'?24:42);
    sign.append(svg('text',{x:sx,y:sy,'text-anchor':'middle',class:'wing-sign hood-sign',fill:ink},label));
  }
  if(here(BANNER[1])){const [bx,by]=iso(BANNER[1][0]+.5,BANNER[1][1]+.5,12);
    sign.append(svg('text',{x:bx,y:by,'text-anchor':'middle',class:'wing-sign',fill:BANNER[2]},BANNER[0]));}
  return {cx,cy,hub:false,hood:true,deck,rim,sign,props};
}
function dropWing(w){w.deck.remove();w.rim.remove();w.sign.remove();for(const row of w.props)row[2].remove();}
// Keep only the wings near the camera in the document, then move the camera.
const NEAR=48, FAR=150;
function streamWorld(root,scene,open,world,location,stepped){
  let changed=false;
  if(scene.world!==world){
    for(const w of scene.wings.values())dropWing(w);
    scene.wings.clear();scene.world=world;scene.camera=[0,0];scene.nookKey=null;scene.buildKey=null;changed=true;stepped=false;
  }
  const camera=cameraFor(...location,scene.camera);
  const keep=new Set(wingsInView(camera,FAR).map((c)=>key(...c)));
  for(const [id,w] of scene.wings)if(!keep.has(id)){dropWing(w);scene.wings.delete(id);changed=true;}
  for(const [cx,cy] of wingsInView(camera,NEAR)){
    if(scene.wings.has(key(cx,cy)))continue;
    const w=inHood(cx,cy)?hoodArt(root,scene,cx,cy):wingArt(root,world,cx,cy);
    scene.under.append(w.rim);scene.decks.append(w.deck);scene.names.append(w.sign);
    scene.wings.set(key(cx,cy),w);changed=true;
  }
  // A nook shows its furnishing once the wing has been visited and read from storage.
  const shown=[...scene.wings.values()].map((w)=>[w,open?.nooks?.get(key(w.cx,w.cy))])
    .filter(([w,item])=>!w.hub&&!w.hood&&Object.hasOwn(furnishingSprites,item??''));
  const nookKey=shown.map(([w,item])=>key(w.cx,w.cy)+'='+item).join('|');
  if(nookKey!==scene.nookKey){
    for(const row of scene.nooks)row[2].remove();
    scene.nooks=shown.map(([w,item])=>{
      const [x,y]=tileOf(w.cx,w.cy,...NOOK), [a,b]=iso(x+.5,y+.5), icon=furnishingSprites[item];
      const group=svg('g',{class:'prop wing-nook','data-wing-nook':item,'data-wing':key(w.cx,w.cy)});
      pixels(group,icon,a-(icon==='sofa'?19:15),b-26);
      return [x+y,x,group];
    });
    scene.nookKey=nookKey;changed=true;
  }
  // A building hides the scenery on its plot and stands over it.
  const built=[...scene.wings.values()].map((w)=>[w,open?.buildings?.get(key(w.cx,w.cy))])
    .filter(([w,b])=>!w.hub&&!w.hood&&Object.hasOwn(BUILDING_LOOK,b?.kind??''));
  const buildKey=built.map(([w,b])=>key(w.cx,w.cy)+'='+b.kind+'/'+(b.status??'')+(b.alert?'!':'')).join('|');
  if(buildKey!==(scene.buildKey??'')){
    for(const row of scene.built??[])row[2].remove();
    for(const w of scene.wings.values())for(const p of w.foot??[])p.removeAttribute('display');
    scene.built=built.map(([w,b])=>{
      for(const p of w.foot??[])p.setAttribute('display','none');
      const g=buildingArt(w.cx,w.cy,b), [x,y]=tileOf(w.cx,w.cy,...FOOTPRINT);
      const go=()=>scene.onBuilding?.(w.cx,w.cy);
      g.addEventListener('click',go);
      g.addEventListener('keydown',(e)=>{if(e.key==='Enter'||e.key===' '){e.preventDefault?.();go();}});
      return [x+y+2,x+1,g];
    });
    scene.buildKey=buildKey;changed=true;
  }
  if(changed){scene.decor=[...scene.wings.values()].flatMap((w)=>w.props).concat(scene.nooks,scene.built??[]);reorder(scene);}
  const [fx,fy]=scene.camera, [tx,ty]=camera;
  if(fx===tx&&fy===ty)return;
  scene.camera=camera;
  if(tx||ty)scene.stage.setAttribute('transform',`translate(${-tx},${-ty})`);else scene.stage.removeAttribute('transform');
  scene.pan?.cancel?.();scene.pan=null;
  if(!stepped||typeof scene.stage.animate!=='function'||still())return;
  // One tile of scroll keeps pace with the walker's glide; a bigger reframe eases in.
  const far=Math.hypot(tx-fx,ty-fy), slow=far>40;
  scene.pan=scene.stage.animate([{transform:`translate(${-fx}px,${-fy}px)`},{transform:`translate(${-tx}px,${-ty}px)`}],
    {duration:slow?Math.min(360,far*2.4):STEP_MS,easing:slow?'ease-out':'linear'});
}
// Each role keeps a post near the room where its work happens. Agents never block walking.
const POSTS={
  Coordinator:[[6,9],[7,8],[4,9],[5,10],[7,9]],
  Builder:[[3,3],[4,3],[2,4],[4,4],[3,5]],
  Reviewer:[[8,3],[9,4],[8,2],[10,4],[9,5]],
  Researcher:[[4,0],[7,2],[4,2],[7,3],[6,3]],
};
const roomTiles=new Set(Object.values(ROOMS).map((r)=>key(...r.at)));
// Every open neighborhood tile, as a last resort when a big crew fills the named spots.
let hoodTiles=null;
const allHood=()=>hoodTiles??=[...Array(HOOD.w*HOOD.h).keys()].map((i)=>[HOOD.x+i%HOOD.w,HOOD.y+Math.floor(i/HOOD.w)]).filter((p)=>hoodOpen(...p));
const jobOf=(m)=>m.job&&m.job!=='auto'&&m.job!=='overflow'&&Object.hasOwn(HANGOUTS,m.job)?m.job:ROLE_JOB[m.role]??'archive';
// Where an idle crew member spends the simulated duty: home, the café, the park or the job site.
function hoodSpots(member,i){
  const porch=HOMES[i%HOMES.length][1], duty=member.duty;
  const first=duty==='socialize'?HANGOUTS.socialize:duty==='wander'?HANGOUTS.wander:duty==='job'?HANGOUTS[jobOf(member)]:[porch];
  return [...first,porch,...HANGOUTS.overflow,...allHood()];
}
// Crew with an open session hold their role posts in the atrium. Crew with none (idle) go to
// the Crew Neighborhood, and their colony duty (a labelled simulation) picks the spot there.
export function crewSpots(crew){
  const used=new Set(), spots=[];
  const ring=[...Array(N*N).keys()].map((i)=>[i%N,Math.floor(i/N)]).filter((p)=>Math.abs(p[0]-5.5)+Math.abs(p[1]-8)<4);
  crew.forEach((member,i)=>{
    const idle=member.status==='idle';
    const fits=idle?(p)=>hoodOpen(...p):(p)=>accessible(...p)&&!roomTiles.has(key(...p));
    const spot=(idle?hoodSpots(member,i):[...(POSTS[member.role]??[]),...ring]).find((p)=>fits(p)&&!used.has(key(...p)));
    if(!spot)return;
    used.add(key(...spot));spots.push([member,spot]);
  });
  return spots;
}
const BADGES={active:'#9ff0b8',blocked:'#ff8f8f',review:'#ffd69f',queued:'#b9b2d6'};
function badge(g,x,y,status){
  const ink=BADGES[status];
  if(!ink)return;
  square(g,x-6,y-12,12,12,'#211937');
  if(status==='blocked'){square(g,x-1,y-10,2,5,ink);square(g,x-1,y-4,2,2,ink);}
  else if(status==='review'){square(g,x-3,y-10,6,2,ink);square(g,x+1,y-8,2,2,ink);square(g,x-1,y-6,2,2,ink);square(g,x-1,y-3,2,2,ink);}
  else if(status==='queued'){square(g,x-3,y-9,6,2,ink);square(g,x-1,y-7,2,2,ink);square(g,x-3,y-5,6,2,ink);}
  else {square(g,x-3,y-8,6,6,ink);square(g,x-1,y-6,2,2,'#e9fff1');}
}
const colourOf=(m)=>/^#[0-9a-f]{6}$/i.test(m.color??'')?m.color:null;
// Crew are drawn once at tile (0,0) and moved by translation, so a walk costs one attribute
// and one DOM move per step. The inner group carries the glide between tiles.
const offset=(x,y)=>[28*(x-y),14*(x+y)];
function placeCrew(scene,row,[x,y],from){
  row[0]=x+y;row[1]=x;
  const [dx,dy]=offset(x,y), group=row[2];
  group.setAttribute('transform',`translate(${dx} ${dy})`);
  group.setAttribute('data-at',key(x,y));
  scene.crewAt.set(row.id,[x,y]);
  const body=group.firstChild;
  if(from&&typeof body?.animate==='function'&&!still()){
    const [fx,fy]=offset(...from);
    body.animate([{transform:`translate(${fx-dx}px,${fy-dy}px)`},{transform:'translate(0,0)'}],{duration:CREW_STEP_MS,easing:'linear'});
  }
  const dot=scene.miniDots.get(row.id);
  if(dot)moveDot(scene,dot,[x,y]);
}
// One step: re-file the row among the depth-sorted props and move only its node.
function stepRow(scene,row,to){
  const from=scene.crewAt.get(row.id), list=scene.ordered, at=list.indexOf(row);
  placeCrew(scene,row,to,from);
  if(at<0)return;
  list.splice(at,1);
  let i=list.findIndex(([d,x])=>d>row[0]||(d===row[0]&&x>row[1]));
  if(i<0)i=list.length;
  list.splice(i,0,row);
  scene.props.insertBefore(row[2],list[i+1]?.[2]??null);
}
export const CREW_STEP_MS=260;
// Advance every walking crew member one tile. Returns how many are still on their way.
function stepCrew(scene){
  for(const [id,walk] of scene.walks){
    const next=walk.path.shift();
    if(next)stepRow(scene,walk.row,next);
    if(!walk.path.length)scene.walks.delete(id);
  }
  return scene.walks.size;
}
function startWalking(scene){
  if(scene.walkTimer||!scene.walks.size)return;
  scene.walkTimer=setInterval(()=>{if(!stepCrew(scene)){clearInterval(scene.walkTimer);scene.walkTimer=null;}},CREW_STEP_MS);
  scene.walkTimer?.unref?.();
}
// Test hook: walk the crew of a drawn map `steps` tiles without waiting on the timer.
export function walkCrew(root,steps=1){
  const scene=scenes.get(root);
  if(!scene)return 0;
  for(let i=0;i<steps&&scene.walks.size;i++)stepCrew(scene);
  return scene.walks.size;
}
function updateCrew(scene,crew=[],world){
  const signature=JSON.stringify(crew.map((c)=>[c.id,c.role,c.status,c.label,c.duty??null,c.job??null,c.color??null,c.factionName??null,c.avatar??null,c.state??null]));
  if(signature===scene.crewKey)return false;
  scene.crewKey=signature;
  for(const row of scene.crew)row[2].remove();
  const spots=crewSpots(crew), here=new Set(spots.map(([m])=>m.id));
  for(const id of [...scene.crewAt.keys()])if(!here.has(id)){scene.crewAt.delete(id);scene.walks.delete(id);}
  scene.crew=spots.map(([member,target],i)=>{
    const sprite=member.avatar?avatarSprite(member.avatar):CREW_SPRITES[member.role]??'coordinator';
    const group=svg('g',{class:'prop crew','data-crew':member.id,'data-role':member.role,'data-status':member.status,'data-duty':member.duty??'','aria-hidden':'true'});
    if(member.agent)group.setAttribute('data-agent-state',member.state);
    const body=svg('g');group.append(body);
    const [a,b]=iso(.5,.5);
    square(body,a-7,b+1,14,4,colourOf(member)??'#1b1730');
    pixels(body,sprite,a-14,b-(member.avatar?34:32),{flip:i%2===1}).classList?.add('c'+(i%3));
    badge(body,a,b-(member.avatar?36:34),member.status);
    const sim=member.factionName?' · '+member.factionName+(member.duty&&member.duty!=='work'?' (sim: '+member.duty+')':''):'';
    const where=member.status!=='idle'?'':' · Crew Neighborhood'+(member.factionName||!member.duty?'':' (sim: '+member.duty+')');
    const doing=member.agent?' · '+member.state+(member.scripted?' (scripted, not AI)':''):member.status==='idle'?'':' · '+member.status;
    group.append(svg('title',{},member.label+' · '+(member.agent?member.profession:member.role)+doing+sim+where+(member.agent?' · click for Command Mode':' · click to talk')));
    group.addEventListener('click',()=>scene.onCrew?.(member.id));
    const row=[0,0,group];row.id=member.id;
    const from=scene.crewAt.get(member.id), path=from&&!still()?world.path(from,target):[];
    placeCrew(scene,row,path.length?from:target);
    if(path.length)scene.walks.set(member.id,{row,path});else scene.walks.delete(member.id);
    return row;
  });
  // Homes follow crew order; a lit window means its owner is home resting (simulation).
  const homes=HOMES.map((_,i)=>{
    const m=crew[i];
    return m?{id:m.id,label:m.label,color:colourOf(m)??ROOF[m.role]??'#8a7fb0',lit:m.status==='idle'&&(m.duty==='rest'||!m.duty)}:null;
  });
  const homeKey=JSON.stringify(homes);
  if(homeKey!==scene.homeKey){
    scene.homes=homes;scene.homeKey=homeKey;
    for(const [id,w] of scene.wings)if(w.hood){dropWing(w);scene.wings.delete(id);}
    scene.decor=[...scene.wings.values()].flatMap((w)=>w.props).concat(scene.nooks);
  }
  startWalking(scene);
  return true;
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
    else{square(group,a-4,b-2,8,2,'#869be9');square(group,a-1,b-5,2,8,'#869be9');}
    return [x+y,x,group];
  });
  reorder(scene);
}
function reorder(scene){
  scene.ordered=[...scene.base,...scene.placed,...scene.crew,...scene.decor].sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  for(const [, ,g] of scene.ordered)scene.props.append(g);
  scene.key=null;
}
// A small top-down map in the corner: the atrium, the Crew Neighborhood and the wings around
// the walker, with a dot per crew member (lit = a real session is open; click to talk).
// It is redrawn only when the walker crosses into another block of wings.
const MINI=Object.freeze({x:10,y:10,w:132,h:96,cell:2});
const miniWindow=([x,y])=>[Math.floor((x-24)/SIZE)*SIZE+5,Math.floor((y-16)/SIZE)*SIZE+5];
function miniPoint(scene,[x,y]){
  const [ox,oy]=scene.miniOrigin;
  return [MINI.x+4+(x-ox)*MINI.cell,MINI.y+14+(y-oy)*MINI.cell];
}
function miniInside(scene,p){
  const [a,b]=miniPoint(scene,p);
  return a>=MINI.x+2&&b>=MINI.y+12&&a<=MINI.x+MINI.w-4&&b<=MINI.y+MINI.h-4;
}
function moveDot(scene,dot,tile){
  const [a,b]=miniPoint(scene,tile);
  dot.setAttribute('x',a-1);dot.setAttribute('y',b-1);
  dot.setAttribute('visibility',miniInside(scene,tile)?'visible':'hidden');
}
function drawMini(scene,world){
  const g=scene.mini, cols=(MINI.w-8)/MINI.cell, rows=(MINI.h-18)/MINI.cell, [ox,oy]=scene.miniOrigin;
  g.replaceChildren(svg('rect',{x:MINI.x,y:MINI.y,width:MINI.w,height:MINI.h,rx:3,fill:'#0b1124',opacity:'.86',stroke:'#3a4a7a','stroke-width':1}),
    svg('text',{x:MINI.x+6,y:MINI.y+10,class:'mini-title',fill:'#9fb3e8'},'STATION MAP · M'));
  const plates=svg('g',{'pointer-events':'none'});
  const clip=(x,y,w,h)=>{
    const [a,b]=miniPoint(scene,[Math.max(x,ox),Math.max(y,oy)]);
    const r=Math.min(x+w,ox+cols), d=Math.min(y+h,oy+rows), W=(r-Math.max(x,ox))*MINI.cell, H=(d-Math.max(y,oy))*MINI.cell;
    return W>0&&H>0?{x:a,y:b,width:W,height:H}:null;
  };
  const plate=(x,y,w,h,fill,extra={})=>{const r=clip(x,y,w,h);if(r)plates.append(svg('rect',{...r,fill,...extra}));};
  for(let cy=Math.floor((oy-5)/SIZE)-1;cy<=Math.ceil((oy+rows-5)/SIZE);cy++)for(let cx=Math.floor((ox-12)/SIZE)-1;cx<=Math.ceil((ox+cols-12)/SIZE);cx++){
    if(inHood(cx,cy)||!(cx>=0||cy>=1))continue;
    const [x,y]=tileOf(cx,cy);
    plate(x+1,y+1,SIZE-2,SIZE-2,mix(world.wing(cx,cy).theme.a,DUSK,.45));
    plate(x,y+3,SIZE,1,'#3a4466');plate(x+3,y,1,SIZE,'#3a4466');
  }
  plate(0,0,N,N,'#5f7193');
  plate(HOOD.x,HOOD.y,HOOD.w,HOOD.h,'#3f6a52');
  for(const y of [HOOD.y+3,HOOD.y+10])plate(HOOD.x,y,HOOD.w,1,'#8d90ac');
  for(const x of [HOOD.x+3,HOOD.x+10])plate(x,HOOD.y,1,HOOD.h,'#8d90ac');
  for(const [at] of HOMES)plate(at[0],at[1],1,1,'#e8d2b0');
  g.append(plates);
  const label=(text,x,y,ink)=>{if(miniInside(scene,[x,y])){const [a,b]=miniPoint(scene,[x,y]);g.append(svg('text',{x:a,y:b,class:'mini-label',fill:ink,'text-anchor':'middle','pointer-events':'none'},text));}};
  label('ATRIUM',6,6,'#ffe7a8');label('HOMES',5,19,'#baf4d1');
  scene.miniPlayer=svg('rect',{width:4,height:4,fill:'#ffe7a8',stroke:'#211937','stroke-width':1,'pointer-events':'none'});
  scene.miniDots.clear();
  g.append(scene.miniPlayer);
}
function updateMini(scene,location,crew=[]){
  const world=scene.world, origin=miniWindow(location), keyNow=origin.join(':')+'|'+(scene.miniHidden?'h':'');
  scene.miniAt=location;scene.miniRoster=crew;
  showMini(scene);
  if(scene.miniHidden)return;
  if(keyNow!==scene.miniKey){scene.miniOrigin=origin;scene.miniKey=keyNow;scene.miniCrew=null;drawMini(scene,world);}
  moveDot(scene,scene.miniPlayer,location);
  const crewKey=scene.crewKey;
  if(crewKey!==scene.miniCrew){
    scene.miniCrew=crewKey;
    for(const dot of scene.miniDots.values())dot.remove();
    scene.miniDots.clear();
    for(const row of scene.crew){
      const member=crew.find((m)=>m.id===row.id);
      if(!member)continue;
      const working=member.status!=='idle';
      const dot=svg('rect',{width:4,height:4,class:'crew-dot','data-crew-dot':member.id,fill:working?'#9ff0b8':colourOf(member)??'#b9b2d6',stroke:working?'#e9fff1':'#211937','stroke-width':1});
      dot.append(svg('title',{},member.label+(working?' · '+(member.agent?member.state:member.status):' · Crew Neighborhood')+(member.agent?' · click for Command Mode':' · click to talk')));
      dot.addEventListener('click',()=>scene.onCrew?.(member.id));
      scene.miniDots.set(member.id,dot);
      scene.mini.insertBefore(dot,scene.miniPlayer);
      moveDot(scene,dot,scene.crewAt.get(member.id));
    }
  }
}
// `display` rather than `visibility`: a dot that sets its own visibility would show through a hidden group.
function showMini(scene){
  if(scene.miniHidden)scene.mini.setAttribute('display','none');
  else scene.mini.removeAttribute('display');
}
// Show or hide the corner map (the M key). Answers whether it is now shown. Showing it redraws it
// for where the walker and crew are now, since nothing updates it while hidden.
export function toggleMinimap(root){
  const scene=scenes.get(root);
  if(!scene)return false;
  scene.miniHidden=!scene.miniHidden;scene.miniKey=null;
  if(scene.miniHidden||!scene.miniAt)showMini(scene);
  else updateMini(scene,scene.miniAt,scene.miniRoster);
  return !scene.miniHidden;
}
// `open` carries the app's world ({world, nooks}); without it the default seed is drawn.
export function drawMap(root, location, room, markers, onTile, layout, crew, open) {
  let scene=scenes.get(root);
  if(!scene){scene=buildScene(root);scenes.set(root,scene);}
  scene.onTile=onTile;scene.onCrew=open?.onCrew;scene.onBuilding=open?.onBuilding;
  updateHousing(scene,layout);
  const world=open?.world??(scene.own??=stationWorld());
  if(updateCrew(scene,crew,world))reorder(scene);
  streamWorld(root,scene,open,world,location,adjacent(scene.previous,location));
  updateMini(scene,location,crew);
  const positionKey=location.join(':');
  if(scene.key!==positionKey){
    if(scene.previous){
      const [x,y]=location,[oldX,oldY]=scene.previous;
      if(x-oldX!==y-oldY) scene.flip=x-oldX<y-oldY;
    }
    scene.player?.remove();
    scene.player=pawn(...location,{flip:scene.flip,step:scene.previous?(location[0]+location[1])%2:0});
    glide(scene.player,scene.previous,location);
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
    const [labelX,labelY]=iso(r.tag[0]+.55,r.tag[1]+.5,40);
    const [dx,dy]=r.offset??[0,0], rawX=labelX+dx, y=labelY+dy;
    const w=r.label.length*6.55+24;
    const x=Math.max(w/2+8,Math.min(712-w/2,rawX));
    const g=svg('g',{class:'map-label'+(room===id?' current':'')});
    g.append(svg('rect',{x:x-w/2,y:y-14,width:w,height:23,rx:3,fill:'#211937',stroke:markers[id]?'#ffdeb0':r.color}),
      svg('text',{x,y:y+1,fill:r.color,'text-anchor':'middle'},r.label.toUpperCase()));
    g.addEventListener('click',()=>scene.onTile(r.at,id));
    signs.append(g);
  }
}
