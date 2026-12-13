import { SPRITES, CREW_SPRITES, PX, snap, stamp } from './sprites.mjs';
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
const iso = (x,y,z=0) => [360+28*(x-y), 74+14*(x+y)-z];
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
function pixels(g, name, x, y, options){
  const piece=svg('g',{class:'pixel-sprite','data-sprite':name,'shape-rendering':'crispEdges'});
  for(const data of stamp(SPRITES[name],x,y,options))piece.append(svg('path',data));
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
function glide(el,from,to){
  if(!from||Math.abs(from[0]-to[0])+Math.abs(from[1]-to[1])!==1||typeof el.animate!=='function')return;
  if(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return;
  const [a,b]=iso(...from),[c,d]=iso(...to);
  el.animate([{transform:`translate(${a-c}px,${b-d}px)`},{transform:'translate(0,0)'}],{duration:STEP_MS,easing:'linear'});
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
  root.replaceChildren(roof,floor,nightLights(),props,dustMotes(),vignette(),signs);
  return {props,signs,base:ordered,ordered,player:null,previous:null,flip:false,current:null,key:null,furniture:null,placed:[],crew:[],crewKey:null};
}
// Each role keeps a post near the room where its work happens. Agents never block walking.
const POSTS={
  Coordinator:[[6,9],[7,8],[4,9],[5,10],[7,9]],
  Builder:[[3,3],[4,3],[2,4],[4,4],[3,5]],
  Reviewer:[[8,3],[9,4],[8,2],[10,4],[9,5]],
  Researcher:[[4,0],[7,2],[4,2],[7,3],[6,3]],
};
const roomTiles=new Set(Object.values(ROOMS).map((r)=>key(...r.at)));
export function crewSpots(crew){
  const used=new Set(), spots=[];
  const ring=[...Array(N*N).keys()].map((i)=>[i%N,Math.floor(i/N)]).filter((p)=>Math.abs(p[0]-5.5)+Math.abs(p[1]-8)<4);
  for(const member of crew){
    const spot=[...(POSTS[member.role]??[]),...ring].find((p)=>accessible(...p)&&!roomTiles.has(key(...p))&&!used.has(key(...p)));
    if(!spot)break;
    used.add(key(...spot));spots.push([member,spot]);
  }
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
function updateCrew(scene,crew=[]){
  const signature=JSON.stringify(crew.map((c)=>[c.id,c.role,c.status,c.label]));
  if(signature===scene.crewKey)return false;
  scene.crewKey=signature;
  for(const row of scene.crew)row[2].remove();
  scene.crew=crewSpots(crew).map(([member,[x,y]],i)=>{
    const sprite=CREW_SPRITES[member.role]??'coordinator';
    const group=svg('g',{class:'prop crew','data-crew':member.id,'data-role':member.role,'data-status':member.status,'aria-hidden':'true'});
    const [a,b]=iso(x+.5,y+.5);
    square(group,a-7,b+1,14,4,'#1b1730');
    const body=pixels(group,sprite,a-14,b-32,{flip:i%2===1});
    body.classList?.add('c'+(i%3));
    badge(group,a,b-34,member.status);
    group.append(svg('title',{},member.label+' · '+member.role+(member.status==='idle'?'':' · '+member.status)));
    return [x+y,x,group];
  });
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
  scene.ordered=[...scene.base,...scene.placed,...scene.crew].sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  for(const [, ,g] of scene.ordered)scene.props.append(g);
  scene.key=null;
}
export function drawMap(root, location, room, markers, onTile, layout, crew) {
  let scene=scenes.get(root);
  if(!scene){scene=buildScene(root);scenes.set(root,scene);}
  scene.onTile=onTile;
  updateHousing(scene,layout);
  if(updateCrew(scene,crew))reorder(scene);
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
