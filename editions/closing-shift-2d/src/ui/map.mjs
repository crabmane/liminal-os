export const ROOMS = {
  atrium: { label: 'Atrium', code: '01', at: [5, 8], tag: [4, 10], color: '#ffd69f' },
  shop: { label: 'Storefront', code: '02', at: [3, 4], tag: [1, 4], color: '#fd9cdc' },
  arcade: { label: 'Arcade QA', code: '03', at: [8, 4], tag: [9, 2], color: '#d8b4ff' },
  outbox: { label: 'Customer Service', code: '04', at: [8, 8], tag: [10, 8], color: '#b6deff' },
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
];
const key = (x, y) => x + ':' + y;
const blocked = new Set(objects.map(([x,y]) => key(x,y)));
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
const points = (...p) => p.map((t) => t.join(',')).join(' ');
function svg(tag, attrs = {}, label = '') {
  const el = document.createElementNS('http://www.w3.org/2000/svg',tag);
  Object.entries(attrs).forEach(([k,v]) => el.setAttribute(k,v));
  if (label) el.textContent = label;
  return el;
}
const poly = (fill, ...args) => svg('polygon', {points:points(...args), fill});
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
  for(const d of [-24,-15,-8,0,8,15,24]){
    g.append(svg('path',{d:`M ${x+d} ${y-7} Q ${x+d} ${y-27-Math.abs(d)/3} ${x+d/2} ${y-37}`,
      fill:'none',stroke:'#ddf9ff','stroke-width':1.2,opacity:.75,class:'jet'}));
  }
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
  if(kind==='blossom'){
    g.append(svg('rect',{x:cx-2,y:cy-17,width:5,height:18,fill:'#6f4e58'}));
    for(const [dx,dy,fill] of [[-17,-22,'#9a487a'],[-10,-29,'#d67ca9'],[0,-34,'#e993c3'],[11,-29,'#d87ca7'],[20,-23,'#c3739f'],[0,-19,'#f0a7d1'],[10,-15,'#9c4a7c']]){
      g.append(svg('rect',{x:cx+dx-7,y:cy+dy-5,width:14,height:10,fill}));
    }
  }
  if(kind==='escalator'){
    for(const t of [.24,.41,.58,.75])g.append(line(iso(x+.16,y+t,h+1),iso(x+.88,y+t,h+1),'#d1c0e4',1.7));
    g.append(line(iso(x+.1,y+.1,h+3),iso(x+.1,y+.9,h+3),'#91b7ee',2.1));
  }
  if(kind==='monitor') g.append(svg('rect',{x:cx-10,y:cy-8,width:20,height:10,fill:'#1a3234'}),svg('rect',{x:cx-8,y:cy-7,width:16,height:6,fill:'#afe8c0'}));
  if(kind==='plant') g.append(svg('rect',{x:cx-6,y:cy-12,width:12,height:11,fill:'#40695b'}),svg('rect',{x:cx-3,y:cy-20,width:7,height:13,fill:'#85b084'}));
  if(kind==='shelf') g.append(svg('rect',{x:cx-10,y:cy-2,width:20,height:3,fill:'#d0a475'}));
  return g;
}
function floorColor(x,y) {
  const light = (x+y)%2===0;
  if(y<5 && x<5) return light?'#805d83':'#655173';
  if(y<5 && x>6) return light?'#695991':'#534879';
  if(y>6 && x>7) return light?'#607da1':'#536d91';
  return light?'#8a8caa':'#747897';
}
function pawn(x,y) {
  const [a,b]=iso(x+.5,y+.5);
  const g=svg('g',{id:'walker','aria-hidden':'true'});
  g.append(svg('ellipse',{cx:a,cy:b+1,rx:11,ry:4,fill:'#192126',opacity:'.8'}),
    svg('rect',{x:a-5,y:b-11,width:10,height:9,fill:'#1b3137'}),
    svg('rect',{x:a-7,y:b-20,width:14,height:12,fill:'#d9aa78'}),
    svg('rect',{x:a-4,y:b-28,width:9,height:9,fill:'#eac6a2'}),
    svg('rect',{x:a-4,y:b-29,width:9,height:3,fill:'#344248'}),
    svg('rect',{x:a+2,y:b-25,width:2,height:2,fill:'#344248'}));
  return g;
}
export function drawMap(root, location, room, markers, onTile) {
  const floor=svg('g'), props=svg('g'), signs=svg('g');
  floor.append(poly('#2b3839', iso(0,12),iso(12,12),iso(12,12,-14),iso(0,12,-14)),
    poly('#1e2b2e',iso(12,0),iso(12,12),iso(12,12,-14),iso(12,0,-14)));
  for(let y=0;y<N;y++) for(let x=0;x<N;x++){
    const tile=poly(floorColor(x,y),iso(x,y),iso(x+1,y),iso(x+1,y+1),iso(x,y+1));
    tile.setAttribute('class',accessible(x,y)?'tile walkable':'tile');
    tile.setAttribute('data-tile',key(x,y));
    if(accessible(x,y)) tile.addEventListener('click',()=>onTile([x,y]));
    floor.append(tile);
    if((x*9+y*7)%4===0) floor.append(svg('line',{
      x1:iso(x+.18,y+.25)[0],y1:iso(x+.18,y+.25)[1],x2:iso(x+.68,y+.25)[0],y2:iso(x+.68,y+.25)[1],
      stroke:y<5?'#f4abd9':'#d4e6ff',opacity:.45,'stroke-width':.7,'pointer-events':'none'
    }));
  }
  const ordered=objects.filter((p)=>p[4]!=='pool').map(([x,y,h,c,k])=>[x+y,x,block(x,y,h,c,k)]);
  ordered.push([12.9,6,fountain()]);
  ordered.push([location[0]+location[1],location[0],pawn(...location)]);
  ordered.sort((a,b)=>a[0]-b[0]||a[1]-b[1]).forEach((item)=>props.append(item[2]));
  for(const [id,r] of Object.entries(ROOMS)){
    const [x,y]=iso(r.tag[0]+.55,r.tag[1]+.5,40);
    const w=r.label.length*6.55+24;
    const g=svg('g',{class:'map-label'+(room===id?' current':'')});
    g.append(svg('rect',{x:x-w/2,y:y-14,width:w,height:23,rx:3,fill:'#211937',stroke:markers[id]?'#ffdeb0':r.color}),
      svg('text',{x,y:y+1,fill:r.color,'text-anchor':'middle'},r.label.toUpperCase()));
    g.addEventListener('click',()=>onTile(r.at,id));
    signs.append(g);
  }
  root.replaceChildren(backdrop(),floor,props,signs);
}
