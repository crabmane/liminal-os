// The colony map: the whole Dream Colony seen from above. Twelve districts float over a cloud sea
// around the Nexus, joined by skybridges. It is a way in and a status board, not a second source of
// truth: every district opens a tool or a room that already exists, and every number on it is
// handed in from recorded state by the caller. All art here is original pixel-style SVG.
import { currentDisplay } from './comfort.mjs';
import { mix } from './map.mjs';

const freeze=Object.freeze;
// The world design's directory, word for word from docs/dream-colony/WORLD_DESIGN.md ("Directory and
// building plan"): [landmark and placement, what the founder can do, first bay to fit out]. It is the
// plan for a district, not a list of working features. What works today is the district's tool and rooms.
const PLAN=freeze({
  nexus:['Central glass rotunda with the floating cube','Choose a project, assign a crew, inspect dependencies, approve or stop a run','Briefing room for project handoffs'],
  mall:['Southeast fountain and dolphin billboard','Lease fictional storefronts for projects, compare agent templates and inspect tool permissions','A pop-up studio for the next project'],
  engineering:['Blue lab above the east bridge','Turn a plan into a change in an isolated workspace, compare revisions and request review','Pair-programming bench'],
  archive:['Northwest stacks behind the luminous book','Collect approved sources, inspect citations, save decisions and remove outdated memories','Reading room with a project index'],
  observatory:['Northeast telescope and midnight sky','Compare runs by time, cost and quality using measured data. Mark unavailable readings as unknown','Benchmark lab with repeatable test sets'],
  industrial:['East loading docks under copper pipes','Connect triggers, queues, checks, retries and approval steps. Set concurrency and cost limits','Conveyor desk for reusable workflows'],
  residential:['Western pool courtyard and apartments','Customize avatars and homes, choose mentors, pair reviewers and record team preferences','Shared kitchen for shift-change conversations'],
  botanical:['Southwest glasshouses and indoor rain','Create quiet rooms, plan the water loop and route scenic walks through a conservatory','Rain garden with a station lookout'],
  midnight:['West neon cinema and rain-dark arcade','Inspect genuine failures and review requested access at the incident desk. Follow fictional leads at the ticket booth','Screening room for replaying a run'],
  dreamscape:['North stairway above the pink clouds','Branch an idea, compare alternative plans and sketch a room before placing it','Scale-model gallery for proposed wings'],
  backrooms:['Northwest yellow service maze','Test candidate tools on disposable data in an isolated environment. Inspect results before adoption','A reversible trial room'],
  hypernet:['Southern station and violet train hall','Change lines, add platforms, inspect authorized workers and route jobs by capacity','Dispatch room for local and remote workers'],
});
const D=(id,n,name,short,at,r,color,ground,role,o={})=>freeze({id,n,name,short,at:freeze(at),r,color,ground,role,
  landmark:PLAN[id][0],plan:PLAN[id][1],bay:PLAN[id][2],tool:null,more:freeze([]),enter:freeze([]),...o});
// tool: [label, panel] opened by the district's main button. more: other panels that live there.
// enter: [label, room] rooms of the local map; 'hood' is the Crew Neighborhood south of the atrium.
export const DISTRICTS=freeze([
  D('nexus','01','The Nexus','THE NEXUS',[0,8],6,'#7fe9ff','#4b447f','Colony administration: AI agents, projects, tasks, approvals and settings.',
    {tool:freeze(['Command Mode','command']),more:freeze([freeze(['Station desktop','desktop']),freeze(['Workday review','workdayReview']),freeze(['Approval attention inbox','approvalAttention']),freeze(['Task triage inbox','taskTriage']),freeze(['Calculator','calculator']),freeze(['Spreadsheet','spreadsheet']),freeze(['Time Tracker','timeTracker']),freeze(['Conference planning board','conference']),freeze(['Calendar','calendar']),freeze(['Comfort and display','settings']),freeze(['Executive Headquarters','enterprise']),freeze(['Curtain Archive','curtainArchive']),freeze(['Dream Council','curtainCouncil']),freeze(['Advisory-only Council','curtainAdvisory']),freeze(['Broadcast District','broadcast'])]),enter:freeze([freeze(['Atrium','atrium'])])}),
  D('mall','02','Infinite Mall','INFINITE MALL',[165,162],4.5,'#ffb86b','#8d84b6','Plugin stores, themes, sample storefronts and the receipt counter.',
    {tool:freeze(['Plugin Store','market']),more:freeze([freeze(['Ecosystem Wing','ecosystem']),freeze(['Review portable Retail layout','retailLayout']),freeze(['Dream Radio 88.7','dreamRadio'])]),enter:freeze([freeze(['Storefront','shop']),freeze(['Customer Service','outbox'])])}),
  D('engineering','03','Engineering District','ENGINEERING',[130,-85],4.2,'#6fb0ff','#39456b','Developer offices: repositories, checks and the offline test bench.',
    {tool:freeze(['Engineering Lab','lab']),more:freeze([freeze(['Employee Office','office']),freeze(['Engineering Evidence','engineeringEvidence']),freeze(['Website Studio','websiteStudio'])]),enter:freeze([freeze(['Arcade QA','arcade'])])}),
  D('archive','04','The Archive','ARCHIVE',[-130,-85],4.2,'#c7a6ff','#58507f','Colony memory and documents: search, edit, export.',
    {tool:freeze(['Memory Archive','memory']),more:freeze([freeze(['DreamNotes','notes'])]),enter:freeze([freeze(['Archive','archive'])])}),
  D('observatory','05','The Observatory','OBSERVATORY',[250,-180],4.2,'#bcd0ff','#3b4468','System resources on this device, model usage and costs.',
    {tool:freeze(['Server Room','server']),more:freeze([freeze(['Worker capacity preview','workerCapacity']),freeze(['Research Lab','research']),freeze(['Local AI Setup','localai']),freeze(['Scout tools','scout'])])}),
  D('industrial','06','Industrial District','INDUSTRIAL',[240,52],4.5,'#ff9c5a','#50443f','Automation pipelines: agent workflows, schedules and workflow graphs.',
    {tool:freeze(['Automation Plant','automation']),more:freeze([freeze(['Workflows','workflows']),freeze(['Workflow Graph','graphs'])])}),
  D('residential','07','Residential District','RESIDENTIAL',[-240,52],4.5,'#ffd27a','#4c6a5c','Crew homes and profiles. Crew with nothing open are drawn here unless an off-duty routine has them elsewhere.',
    {tool:freeze(['Staff Tower','staff']),more:freeze([freeze(['HR Department','hr']),freeze(['Crew chat','chat']),freeze(['Crew Quarters','crew'])]),enter:freeze([freeze(['Residences','residence']),freeze(['Crew Neighborhood','hood'])])}),
  D('botanical','08','Botanical District','BOTANICAL',[-165,162],4.5,'#8ff0b0','#47825c','Gardens and the colony simulation: stock, moods and factions.',
    {tool:freeze(['Colony simulation','colony']),enter:freeze([freeze(['Greenhouse','garden'])])}),
  D('midnight','09','Midnight District','MIDNIGHT',[-335,-60],4,'#ff6fd8','#262240','After-hours work and diagnostics: Night Shift and verified backups.',
    {tool:freeze(['Maintenance','maintenance']),more:freeze([freeze(['Audit checkpoint','auditCheckpoint']),freeze(['Midnight Bureau · fiction','case']),freeze(['System Update Center','updates'])]),enter:freeze([freeze(['Night Shift desk','arcade'])])}),
  D('dreamscape','10','The Dreamscape','DREAMSCAPE',[0,-195],4.5,'#ffa6e8','#b88fd0','Experiments and worldbuilding: furnish and theme the colony.',
    {tool:freeze(['Layout Studio','layout'])}),
  D('backrooms','11','Backrooms Sandbox','BACKROOMS',[-250,-180],4.2,'#f2d36b','#b39638','The sandbox: generated wings, nooks and construction past the Passage Gate.',
    {enter:freeze([freeze(['Passage Gate','passage'])])}),
  D('hypernet','12','Hypernet Transit Hub','HYPERNET HUB',[0,218],4.5,'#8fb8ff','#36466a','Links to other machines and other worlds.',
    {tool:freeze(['Relay Tower','relay']),more:freeze([freeze(['World Directory','worlds']),freeze(['Casebook','case'])]),enter:freeze([freeze(['Transit','transit'])])}),
]);
export const district=(id)=>DISTRICTS.find((d)=>d.id===id)??null;
const byNumber=(n)=>DISTRICTS[n-1];
// The route plan from docs/dream-colony/WORLD_DESIGN.md, by district number. Each list is a path
// whose neighbours are joined both ways; a repeated first number closes a loop.
export const ROUTES=freeze({
  walk:freeze([[12,8,7,9,4,10,3,6,2,12],[9,11,4],[6,5,3],[12,1,10],[4,1,2],[3,1,7],[9,1,6],[1,8]].map(freeze)),
  rail:freeze([[12,8,7,9,4,10,3,6,2,12],[11,4,1,3,5]].map(freeze)),
  lift:freeze([[12,1]].map(freeze)),
  gates:freeze({N:10,E:6,S:12,W:9}),
});
export const RAIL_LINES=freeze([freeze({id:'violet',name:'Violet Loop',color:'#b98cff'}),freeze({id:'glass',name:'Glass Shuttle',color:'#d9f6ff'})]);
// Everything a founder can board: the two rail lines and the south lift, each with its stops in order.
// A loop ends where it began, so its last stop is joined to its first.
const stopsOf=(path)=>{const loop=path.length>2&&path[0]===path[path.length-1];return {loop,stops:freeze((loop?path.slice(0,-1):path).map((n)=>byNumber(n).id))};};
export const SERVICES=freeze([
  ...RAIL_LINES.map((line,i)=>freeze({...line,kind:'rail',...stopsOf(ROUTES.rail[i])})),
  freeze({id:'lift',name:'South lift',color:'#ffd27a',kind:'lift',...stopsOf(ROUTES.lift[0])}),
]);
export const servicesAt=(id)=>SERVICES.filter((s)=>s.stops.includes(id));
// An interchange is a stop where two services meet.
export const isInterchange=(id)=>servicesAt(id).length>1;
const nextStops=(s,id)=>{
  const i=s.stops.indexOf(id), n=s.stops.length, out=[];
  if(i<0)return out;
  if(i+1<n)out.push(s.stops[i+1]);else if(s.loop)out.push(s.stops[0]);
  if(i>0)out.push(s.stops[i-1]);else if(s.loop)out.push(s.stops[n-1]);
  return out.filter((x,k,a)=>x!==id&&a.indexOf(x)===k);
};
// The stops a train would reach after going from a to b on a service, in order, until the line ends
// or the loop comes back round.
function onward(s,a,b){
  const n=s.stops.length, ia=s.stops.indexOf(a), ib=s.stops.indexOf(b), out=[];
  const step=ib===(ia+1)%n&&(s.loop||ib>ia)?1:-1;
  for(let i=ib+step,k=0;k<n-2;i+=step,k++){
    if(!s.loop&&(i<0||i>=n))break;
    out.push(s.stops[((i%n)+n)%n]);
  }
  return out;
}
// The ride between two districts with the fewest stops, and among those the fewest changes. Every
// district is a public stop. Returns null for no ride (the same district, or one that is not a stop).
// legs: [{service, stops:[boarding stop ... last stop on that service]}]. interchange: the first
// interchange after boarding: {id, where:'change'|'pass'|'arrive'|'beyond', to, after} or null when the
// line ends first.
export function planRide(from,to){
  if(from===to||!district(from)||!district(to))return null;
  const key=(id,s)=>id+'|'+s.id, best=new Map(), queue=[];
  for(const s of servicesAt(from)){best.set(key(from,s),{cost:0,prev:null,id:from,s});queue.push(key(from,s));}
  while(queue.length){
    queue.sort((a,b)=>best.get(a).cost-best.get(b).cost);
    const k=queue.shift(), at=best.get(k), moves=[];
    for(const next of nextStops(at.s,at.id))moves.push([next,at.s,100]);
    for(const s of servicesAt(at.id))if(s!==at.s)moves.push([at.id,s,1]);
    for(const [id,s,cost] of moves){
      const nk=key(id,s), old=best.get(nk);
      if(old&&old.cost<=at.cost+cost)continue;
      best.set(nk,{cost:at.cost+cost,prev:k,id,s});
      if(!queue.includes(nk))queue.push(nk);
    }
  }
  const ends=servicesAt(to).map((s)=>best.get(key(to,s))).filter(Boolean).sort((a,b)=>a.cost-b.cost);
  if(!ends.length)return null;
  const trail=[];
  for(let at=ends[0];at;at=at.prev?best.get(at.prev):null)trail.unshift(at);
  const legs=[];
  for(const step of trail){
    const leg=legs[legs.length-1];
    if(leg&&leg.service===step.s){if(leg.stops[leg.stops.length-1]!==step.id)leg.stops.push(step.id);}
    else legs.push({service:step.s,stops:[step.id]});
  }
  const ridden=legs.filter((l)=>l.stops.length>1).map((l)=>freeze({service:l.service,stops:freeze(l.stops)}));
  const path=[from];
  for(const l of ridden)path.push(...l.stops.slice(1));
  let interchange=null;
  for(let i=1;i<path.length&&!interchange;i++){
    if(!isInterchange(path[i]))continue;
    const leg=ridden.find((l)=>l.stops[l.stops.length-1]===path[i]), next=leg?ridden[ridden.indexOf(leg)+1]:null;
    interchange={id:path[i],where:i===path.length-1?'arrive':next?'change':'pass',to:next?.service??null,after:0};
  }
  if(!interchange){
    const last=ridden[ridden.length-1], n=last.stops.length;
    onward(last.service,last.stops[n-2],last.stops[n-1]).some((id,i)=>isInterchange(id)&&(interchange={id,where:'beyond',to:null,after:i+1}));
  }
  return freeze({from,to,legs:freeze(ridden),path:freeze(path),stops:path.length-1,changes:ridden.length-1,interchange:interchange&&freeze(interchange)});
}
const stopName=(id)=>{const d=district(id);return d.n+' '+d.name;};
const plural=(n,word)=>n+' '+word+(n===1?'':'s');
// What the boarding card says before anyone boards: where the ride ends, each leg of it, and the
// next interchange. Plain strings, so the window and the tests read the same words.
export function rideCard(plan){
  if(!plan)return null;
  const legs=plan.legs.map((l)=>{
    const n=l.stops.length-1, mid=l.stops.slice(1,-1);
    return l.service.name+' from '+stopName(l.stops[0])+' to '+stopName(l.stops[n])+' ('+plural(n,'stop')+(mid.length?', passing '+mid.map(stopName).join(', '):'')+')';
  });
  const x=plan.interchange, first=plan.legs[0].service, lastLeg=plan.legs[plan.legs.length-1];
  let interchange;
  if(!x)interchange='No interchange ahead: '+stopName(plan.to)+' is the end of the '+lastLeg.service.name+'.';
  else{
    const riding=x.where==='change'?plan.legs.find((l)=>l.stops[l.stops.length-1]===x.id).service:x.where==='pass'?plan.legs.find((l)=>l.stops.slice(1,-1).includes(x.id)).service:lastLeg.service;
    const others=servicesAt(x.id).filter((s)=>s!==riding).map((s)=>'the '+s.name).join(' and ');
    interchange='Next interchange: '+stopName(x.id)+(
      x.where==='change'?', where you change to the '+x.to.name+'.':
      x.where==='arrive'?', your stop. You can change there for '+others+'.':
      x.where==='pass'?', which this ride passes. You could change there for '+others+'.':
      ', '+plural(x.after,'stop')+' after yours on the '+riding.name+'.');
  }
  return freeze({destination:'Destination: '+stopName(plan.to),first:'Board the '+first.name+' at '+stopName(plan.from)+'.',legs:freeze(legs),interchange,
    total:plural(plan.stops,'stop')+', '+(plan.changes?plural(plan.changes,'change'):'no changes')+'.'});
}
// The distinct two-way links of a list of paths, as pairs of district ids.
export function links(paths){
  const seen=new Set(), out=[];
  for(const path of paths)for(let i=0;i+1<path.length;i++){
    const a=Math.min(path[i],path[i+1]), b=Math.max(path[i],path[i+1]), key=a+'-'+b;
    if(a===b||seen.has(key))continue;
    seen.add(key);out.push(freeze([byNumber(a).id,byNumber(b).id]));
  }
  return out;
}
// The concourse (L1): every walking link is a skybridge.
export const BRIDGES=freeze(links(ROUTES.walk));
// Every district reachable from one over the given links, with how many links away it is.
// closed is an optional [a,b] link to leave out.
export function reach(from,pairs=BRIDGES,closed=null){
  const shut=(a,b)=>closed&&((a===closed[0]&&b===closed[1])||(a===closed[1]&&b===closed[0]));
  const seen=new Map([[from,0]]), queue=[from];
  while(queue.length){
    const at=queue.shift();
    for(const [a,b] of pairs){
      const next=a===at?b:b===at?a:null;
      if(!next||seen.has(next)||shut(a,b))continue;
      seen.set(next,seen.get(at)+1);queue.push(next);
    }
  }
  return seen;
}
// What leaves a district: its walking links, the rail lines that stop there with their next stops,
// the lift, and its expansion gate if it has one.
export function routesFrom(id){
  const next=(paths)=>links(paths).filter(([a,b])=>a===id||b===id).map(([a,b])=>a===id?b:a);
  return {walk:next(ROUTES.walk),rail:ROUTES.rail.map((path,i)=>({line:RAIL_LINES[i],stops:next([path])})).filter((r)=>r.stops.length),
    lift:next(ROUTES.lift),gate:GATES.find((g)=>g.from===id)??null};
}
// Four procedural entrances. Gate destinations stay outside the fixed district graph.
export const GATES=freeze([
  freeze({side:'N',panel:'expansion',from:byNumber(ROUTES.gates.N).id,name:'Skylight Galleries',at:freeze([0,-268])}),
  freeze({side:'E',panel:'expansion',from:byNumber(ROUTES.gates.E).id,name:'Freight Annex',at:freeze([348,52])}),
  freeze({side:'S',panel:'expansion',from:byNumber(ROUTES.gates.S).id,name:'Lower Concourse',at:freeze([100,266])}),
  freeze({side:'W',panel:'expansion',from:byNumber(ROUTES.gates.W).id,name:'After Hours',at:freeze([-402,-60])}),
]);
// Wide enough for the west gate's sign, which hangs past the Midnight District.
export const BOUNDS=freeze({x0:-464,x1:414,y0:-300,y1:300});
export const COLONY_ZOOM=freeze({min:.7,max:3.2});
// The world design's four system layers. Each is a group in the drawing that the app can switch off.
export const LAYERS=freeze([
  freeze({id:'concourse',n:'L1',name:'Public concourse',note:'The walkways between districts.'}),
  freeze({id:'transit',n:'L2',name:'Transit',note:'The Violet Loop, the Glass Shuttle and the south lift.'}),
  freeze({id:'service',n:'L3',name:'Service deck',note:'Water pipes and power conduits under the walkways. Scenery only: they limit no real work.'}),
  freeze({id:'hidden',n:'L4',name:'Hidden rooms',note:'Rooms off the public map, each behind its own door.'}),
]);
// The hidden rooms that exist today. Each door belongs to a district and says what is really behind it.
export const HIDDEN_DOORS=freeze([
  freeze({id:'dream',in:'dreamscape',name:'Dream door',at:freeze([96,-236]),color:'#ff9ad5',note:'Sketch a layout in the Layout Studio before anything is placed.'}),
  freeze({id:'sandbox',in:'backrooms',name:'Sandbox door',at:freeze([-342,-216]),color:'#ffe27a',note:'The Passage Gate opens generated wings you can walk out of at any time.'}),
]);

// Where a crew member is drawn. A drawing convention over recorded state: someone with nothing open
// is at home; an agent waiting for an approval waits at the Nexus, where approvals are answered;
// anyone else stands in the district that matches their profession or role.
const WORKPLACE={Coordinator:'nexus',Builder:'engineering',Reviewer:'midnight',Researcher:'archive'};
const AGENT_PLACE={Architect:'nexus',Engineer:'engineering',Oracle:'observatory',Sentinel:'midnight',Archivist:'archive',Caretaker:'botanical'};
export function districtOf(member){
  // Nothing open: at home, or wherever the off-duty routine (a simulation) has them.
  if(!member||!member.status||member.status==='idle')return DISTRICTS.some((d)=>d.id===member?.offDuty?.district)?member.offDuty.district:'residential';
  if(member.agent)return member.status==='review'?'nexus':AGENT_PLACE[member.profession]??WORKPLACE[member.role]??'nexus';
  return WORKPLACE[member.role]??'nexus';
}
// The district an arrow key moves the selection to: the nearest one mostly in that direction.
export function neighbour(id,dx,dy){
  const from=district(id);if(!from)return DISTRICTS[0].id;
  let best=null,score=Infinity;
  for(const d of DISTRICTS){
    if(d===from)continue;
    const x=d.at[0]-from.at[0], y=d.at[1]-from.at[1], along=x*dx+y*dy, across=Math.abs(x*dy-y*dx);
    if(along<=12)continue;
    const s=along+across*1.9;
    if(s<score){score=s;best=d;}
  }
  return (best??from).id;
}

const NS='http://www.w3.org/2000/svg', U=7, CRISP={'shape-rendering':'crispEdges'};
const n1=(n)=>Math.round(n*10)/10;
function el(tag,attrs={},label=''){
  const e=document.createElementNS(NS,tag);
  for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));
  if(label)e.textContent=label;
  return e;
}
const pt=(d,u,v,z=0)=>[d.at[0]+(u-v)*U,d.at[1]+(u+v)*U/2-z];
const poly=(pts)=>'M'+pts.map(([x,y])=>n1(x)+','+n1(y)).join('L')+'Z';
const face=(g,pts,fill,extra={})=>{const p=el('path',{d:poly(pts),fill,...CRISP,...extra});g.append(p);return p;};
const rect=(g,x,y,w,h,fill,extra={})=>{const r=el('rect',{x:n1(x),y:n1(y),width:w,height:h,fill,...CRISP,...extra});g.append(r);return r;};
const oval=(g,cx,cy,rx,ry,fill,extra={})=>{const o=el('ellipse',{cx:n1(cx),cy:n1(cy),rx,ry,fill,...CRISP,...extra});g.append(o);return o;};
const stroke=(g,a,b,color,width=1,extra={})=>{const l=el('line',{x1:n1(a[0]),y1:n1(a[1]),x2:n1(b[0]),y2:n1(b[1]),stroke:color,'stroke-width':width,...extra});g.append(l);return l;};
const dark=(c,t)=>mix(c,'#080514',t), light=(c,t)=>mix(c,'#ffffff',t);
const lerp=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
// A box standing on the island: footprint [u,u+w] x [v,v+l], h pixels tall, raised z pixels.
// Returns the base corners that carry its two visible walls (west->south, south->east).
function prism(g,d,u,v,w,l,h,color,z=0,roof=null){
  const a=pt(d,u,v,z), b=pt(d,u+w,v,z), c=pt(d,u+w,v+l,z), e=pt(d,u,v+l,z), up=([x,y])=>[x,y-h];
  face(g,[e,c,up(c),up(e)],dark(color,.16));
  face(g,[c,b,up(b),up(c)],dark(color,.36));
  face(g,[up(a),up(b),up(c),up(e)],roof??light(color,.1));
  return {w:e,s:c,e:b,h,top:pt(d,u+w/2,v+l/2,z+h)};
}
// Lit windows on the wall whose foot runs a -> b.
function lights(g,a,b,h,cols,rows,color,skip=0){
  for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){
    if(skip&&(r*3+c*5+skip)%4===0)continue;
    const [x,y]=lerp(a,b,(c+.5)/cols);
    rect(g,x-1,y-(r+.55)*h/rows-1.5,2,3,color);
  }
}
function dome(g,[cx,cy],r,fill,rim,opacity=.34){
  oval(g,cx,cy,r,r/2,dark(fill,.55),{opacity:.55});
  g.append(el('path',{d:`M${n1(cx-r)},${n1(cy)}A${r},${n1(r*1.08)} 0 0 1 ${n1(cx+r)},${n1(cy)}A${r},${n1(r/2)} 0 0 1 ${n1(cx-r)},${n1(cy)}Z`,fill,opacity,...CRISP}));
  g.append(el('path',{d:`M${n1(cx-r)},${n1(cy)}A${r},${n1(r*1.08)} 0 0 1 ${n1(cx+r)},${n1(cy)}`,fill:'none',stroke:rim,'stroke-width':1.2,...CRISP}));
  g.append(el('path',{d:`M${n1(cx-r*.62)},${n1(cy-r*.42)}A${n1(r*.8)},${n1(r*.9)} 0 0 1 ${n1(cx-r*.1)},${n1(cy-r*.98)}`,fill:'none',stroke:'#ffffff','stroke-width':1.4,opacity:.55,...CRISP}));
}
function tree(g,[x,y],leaf='#3f9a62',size=1){
  rect(g,x-1,y-6*size,2,6*size,'#5a3f33');
  oval(g,x,y-9*size,6*size,5*size,dark(leaf,.18));
  oval(g,x-1,y-11*size,4.5*size,3.6*size,leaf);
  rect(g,x-3*size,y-13*size,2,2,light(leaf,.35));
}
function palm(g,[x,y]){
  rect(g,x-1,y-13,2,13,'#7a5a3f');
  for(const [dx,dy,w] of [[-8,-15,8],[1,-16,8],[-6,-18,5],[2,-19,5],[-2,-20,4]])rect(g,x+dx,y+dy,w,2,dx<0?'#4fae6c':'#3f9a5c');
}
function lamp(g,[x,y],color,h=11){
  oval(g,x,y,7,3.5,color,{opacity:.2});
  rect(g,x-.5,y-h,1,h,'#8a90b8');
  rect(g,x-1.5,y-h-2,3,2,color,{class:'colony-glow'});
}

// One function per district draws its buildings, back to front, on the island already laid down.
const ART={
  nexus(g,d){
    prism(g,d,-4.4,-4.4,8.8,8.8,6,'#5d5599',0,'#6c64a8');
    for(const [u,v] of [[-4.7,-4.7],[4.1,-4.7],[-4.7,4.1]]){const p=prism(g,d,u,v,.6,.6,18,'#9a92d2',6);rect(g,p.top[0]-1.5,p.top[1]-3,3,3,'#7fe9ff',{class:'colony-glow'});}
    const c=pt(d,0,0,6);
    oval(g,c[0],c[1],36,18,'#2b2658');
    oval(g,c[0],c[1],36,18,'none',{stroke:'#7fe9ff','stroke-width':1.2,opacity:.8});
    const cube=el('g',{class:'colony-float'});
    oval(cube,c[0],c[1]-2,12,5,'#7fe9ff',{opacity:.28});
    prism(cube,d,-1.3,-1.3,2.6,2.6,17,'#8ff3ff',15,'#e3fdff');
    g.append(cube);
    dome(g,c,32,'#9fdcff','#d8f6ff',.26);
    const p=prism(g,d,4.1,4.1,.6,.6,18,'#9a92d2',6);rect(g,p.top[0]-1.5,p.top[1]-3,3,3,'#7fe9ff',{class:'colony-glow'});
    for(const t of [.2,.5,.8]){const [x,y]=lerp(pt(d,-4.4,4.4),pt(d,4.4,4.4),t);rect(g,x-1,y-4,2,2,'#7fe9ff');}
  },
  mall(g,d){
    const a=prism(g,d,-3.6,-3.6,7.2,3,15,'#d2c9ec');
    lights(g,a.w,a.s,15,8,2,'#ffe7a3',3);
    const sign=lerp(a.w,a.s,.5);rect(g,sign[0]-9,sign[1]-21,18,5,'#ff7fc8',{class:'colony-neon'});
    prism(g,d,-3.2,-3.3,6.4,2.4,3,'#63d2c8',15,'#8fe9df');
    dome(g,pt(d,0,-2.1,18),13,'#8fe9df','#e2fffb',.4);
    palm(g,pt(d,-3.3,1.2));palm(g,pt(d,3.2,.4));
    const f=pt(d,.2,1.9);
    oval(g,f[0],f[1],11,5.5,'#c9c0e6');oval(g,f[0],f[1],8.5,4,'#4f9fe0');oval(g,f[0],f[1]-.5,4,2,'#aeeaff');
    rect(g,f[0]-1,f[1]-9,2,8,'#e8fbff',{opacity:.9});
    const k=prism(g,d,2,2.2,1.6,1.2,6,'#ffb86b');lights(g,k.w,k.s,6,2,1,'#fff3c9');
  },
  engineering(g,d){
    const a=prism(g,d,-3.3,-3.3,3,3,34,'#5878be');
    lights(g,a.w,a.s,34,3,6,'#cfeaff',1);lights(g,a.s,a.e,34,3,6,'#8fc4ff',2);
    stroke(g,a.top,[a.top[0],a.top[1]-13],'#aab6e0',1);rect(g,a.top[0]-1,a.top[1]-15,2,2,'#ff6b6b',{class:'colony-glow'});
    const b=prism(g,d,.4,-2.9,2.8,3,22,'#4a62a3');
    lights(g,b.w,b.s,22,3,4,'#bfe3ff',2);lights(g,b.s,b.e,22,3,4,'#8fc4ff',1);
    const c=prism(g,d,-2.9,.5,3.6,2.4,11,'#6f89c9');
    lights(g,c.w,c.s,11,4,2,'#fff0b8',3);
    const r=prism(g,d,1.9,1.5,1.2,1.6,8,'#2f3a5e');lights(g,r.w,r.s,8,1,3,'#7dffb0');
    const s=pt(d,.4,2.9);
    rect(g,s[0]-.5,s[1]-12,1,12,'#8a90b8');rect(g,s[0]-11,s[1]-22,22,11,'#141a36',{stroke:'#6fb0ff','stroke-width':1});
    g.append(el('text',{x:n1(s[0]),y:n1(s[1]-14),class:'isle-sign',fill:'#9fd4ff','text-anchor':'middle'},'</>'));
  },
  archive(g,d){
    prism(g,d,-3.6,-3.4,6.8,5,3,'#8d83b3');
    const a=prism(g,d,-3.1,-3,5.8,3.6,16,'#aca1d0',3);
    for(let i=0;i<7;i++){const [x,y]=lerp(a.w,a.s,(i+.5)/7);rect(g,x-1,y-14,2,13,'#efe8ff');}
    const door=lerp(a.w,a.s,.5);rect(g,door[0]-2,door[1]-9,4,8,'#2b2350');
    lights(g,a.s,a.e,16,3,2,'#ffe7a3',1);
    prism(g,d,-3.4,-3.3,6.4,4.2,3,'#6f6699',19,'#7d74a8');
    prism(g,d,-2.2,-2.3,4,2.2,4,'#8a80b6',22,'#a59bd0');
    for(const [u,v,h] of [[-2.9,2.6,9],[-1.7,3.2,7],[-.5,2.7,11]]){
      const [x,y]=pt(d,u,v);
      face(g,[[x,y-h],[x+3,y-h/2],[x,y],[x-3,y-h/2]],'#9ff0ff',{opacity:.9,class:'colony-glow'});
      face(g,[[x,y-h],[x+3,y-h/2],[x,y]],'#e2fdff',{opacity:.7});
    }
    const s=pt(d,2.7,2.2);
    rect(g,s[0]-.5,s[1]-12,1,12,'#8a90b8');rect(g,s[0]-6,s[1]-19,5,7,'#fff2cf');rect(g,s[0]+1,s[1]-19,5,7,'#ffe3a1');rect(g,s[0]-1,s[1]-19,2,7,'#7a5a3f');
  },
  observatory(g,d){
    const a=prism(g,d,-2.3,-2.3,4.6,4.6,17,'#8492bb');
    lights(g,a.w,a.s,17,4,2,'#ffe7a3',1);lights(g,a.s,a.e,17,4,2,'#ffd27a',2);
    const c=pt(d,0,0,17);
    dome(g,c,23,'#e3eaf8','#ffffff',.92);
    face(g,[[c[0]+2,c[1]-24],[c[0]+7,c[1]-22],[c[0]+12,c[1]-2],[c[0]+5,c[1]-2]],'#1c2140');
    stroke(g,[c[0]+7,c[1]-12],[c[0]+25,c[1]-33],'#4a5278',4);stroke(g,[c[0]+7,c[1]-12],[c[0]+25,c[1]-33],'#9aa6d0',1.4);
    rect(g,c[0]+23,c[1]-36,4,4,'#bfe8ff',{class:'colony-glow'});
    const b=prism(g,d,2.5,1.3,1.6,1.6,7,'#6a789f');lights(g,b.w,b.s,7,1,1,'#7dffb0');
    const s=pt(d,-3.3,2);
    rect(g,s[0]-.5,s[1]-9,1,9,'#8a90b8');oval(g,s[0]-1,s[1]-11,6,3.5,'#cfd8ee');oval(g,s[0]-1,s[1]-11,3,1.6,'#8a96b8');
  },
  industrial(g,d){
    for(const [u,v,h] of [[-3.7,-3.7,36],[-1.9,-3.9,29]]){
      const p=prism(g,d,u,v,1,1,h,'#7d6a68');
      rect(g,p.top[0]-5,p.top[1]+5,10,2,'#d9534f',{opacity:.9});
      for(let i=0;i<3;i++)oval(g,p.top[0]+3+i*5,p.top[1]-5-i*7,4+i*1.6,3+i,'#b9b3c4',{opacity:.5-.12*i,class:'colony-smoke'});
    }
    const a=prism(g,d,-3.5,-2.2,6.2,3.8,13,'#8a6f5d');
    lights(g,a.w,a.s,13,7,1,'#ffb25a');lights(g,a.s,a.e,13,4,1,'#ff9440');
    for(let i=0;i<3;i++)prism(g,d,-3.5+i*2.1,-2.2,1.3,3.8,4,'#a3856f',13,'#b89a82');
    const t=prism(g,d,2.1,2,1.8,1.8,10,'#9aa3ad');oval(g,t.top[0],t.top[1],8.5,4.2,'#c4ccd4');
    stroke(g,[t.w[0]+3,t.w[1]-6],lerp(a.s,a.e,.2),'#c9783f',2);
    prism(g,d,-2.8,2.5,1.2,1.2,6,'#c98a4a');prism(g,d,-1.4,2.9,1,1,4,'#a8703a');
  },
  residential(g,d){
    const house=(u,v,wall,roof,h=8)=>{
      const p=prism(g,d,u,v,1.9,1.9,h,wall);
      prism(g,d,u-.2,v-.2,2.3,2.3,2,roof,h);prism(g,d,u+.4,v+.4,1.1,1.1,3,light(roof,.12),h+2);
      const [x,y]=lerp(p.w,p.s,.5);rect(g,x-1,y-6,2,3,'#ffe7a3');
      const q=lerp(p.s,p.e,.5);rect(g,q[0]-1,q[1]-5,2,4,'#3a2f4a');
    };
    house(-3.7,-3.7,'#d7c7b3','#c9665a');
    const a=prism(g,d,1.4,-3.6,2.3,2.3,22,'#b98f7a');lights(g,a.w,a.s,22,2,4,'#ffe7a3',1);lights(g,a.s,a.e,22,2,4,'#ffd27a',3);
    house(-.9,-3.6,'#cfd6e8','#5a86c9');house(-3.7,-.8,'#e2d2b0','#5aa87a');
    const plaza=pt(d,.2,.2);oval(g,plaza[0],plaza[1],13,6.5,'#6b8577');lamp(g,plaza,'#ffe7a3');
    house(1.8,.2,'#e6c9c0','#b85a7a');house(-3.3,2.1,'#d9d2e8','#c98a5a');
    tree(g,pt(d,3.6,-1.2));tree(g,pt(d,-.2,3.4),'#4fae6c',.9);tree(g,pt(d,2.8,3.2),'#3f9a62',.8);
  },
  botanical(g,d){
    const big=pt(d,-1,-1.7);
    tree(g,[big[0]-6,big[1]+2],'#3f9a62',1.1);tree(g,[big[0]+7,big[1]+3],'#58b874',1);
    dome(g,big,22,'#c8f7d6','#eafff0',.32);
    const small=pt(d,2.6,-2.6);tree(g,[small[0],small[1]+2],'#58b874',.8);dome(g,small,12,'#c8f7d6','#eafff0',.34);
    const pond=pt(d,-1.4,2.6);
    oval(g,pond[0],pond[1],14,6.5,'#3f8fc7');oval(g,pond[0]-2,pond[1]-1,8,3,'#8fd8ff');
    const lip=lerp(pt(d,-4.5,4.5),pt(d,4.5,4.5),.26);
    face(g,[[pond[0]-9,pond[1]+3],[pond[0]-2,pond[1]+5],[lip[0]+4,lip[1]],[lip[0]-3,lip[1]]],'#6fc3f2');
    rect(g,lip[0]-3,lip[1],7,38,'#a9e4ff',{opacity:.85,class:'colony-fall'});rect(g,lip[0]-1,lip[1],2,38,'#eafaff',{opacity:.8});
    oval(g,lip[0],lip[1]+39,9,3.5,'#eafaff',{opacity:.55});
    const cherry=pt(d,2.9,1.5);
    rect(g,cherry[0]-1,cherry[1]-9,2,9,'#5a3f33');oval(g,cherry[0],cherry[1]-13,9,7,'#f08fbd');oval(g,cherry[0]-2,cherry[1]-15,6,4.5,'#ffbfdc');
    for(const [dx,dy] of [[-8,-6],[6,-3],[9,-9]])rect(g,cherry[0]+dx,cherry[1]+dy,2,2,'#ffd3e8');
    tree(g,pt(d,-3.6,.6),'#3f9a62',.9);tree(g,pt(d,.9,3.4),'#58b874',.8);
    for(let i=0;i<3;i++){const [x,y]=pt(d,.6+i*.9,.3+i*.2);rect(g,x-4,y-2,8,2,'#7ad08f');rect(g,x-2,y-4,2,2,'#ffe08a');}
  },
  midnight(g,d){
    const a=prism(g,d,-3.1,-3.1,2.5,2.5,32,'#2f2950');
    lights(g,a.w,a.s,32,3,6,'#7fe9ff',1);lights(g,a.s,a.e,32,3,6,'#ff6fd8',2);
    rect(g,a.top[0]-1,a.top[1]-8,2,8,'#8a90b8');rect(g,a.top[0]-1.5,a.top[1]-10,3,2,'#ff6fd8',{class:'colony-glow'});
    const b=prism(g,d,.1,-3,2.8,2.3,19,'#352e5a');
    lights(g,b.s,b.e,19,2,4,'#ffd27a',3);
    const v=lerp(b.w,b.s,.3);rect(g,v[0]-2,v[1]-17,4,13,'#ff6fd8',{class:'colony-neon'});rect(g,v[0]-1,v[1]-16,2,11,'#ffd3f3');
    const c=prism(g,d,-3.1,.3,3.3,2.4,10,'#3a3160');
    const s=lerp(c.w,c.s,.5);
    rect(g,s[0]-9,s[1]-9,18,6,'none',{stroke:'#7fe9ff','stroke-width':1.2,class:'colony-neon'});
    for(let i=0;i<3;i++)rect(g,s[0]-6+i*5,s[1]-7,3,2,'#7fe9ff');
    const door=lerp(c.s,c.e,.5);rect(g,door[0]-1.5,door[1]-7,3,6,'#ffb86b');
    const k=prism(g,d,1.2,1.1,1.6,1.6,7,'#40376b');rect(g,k.top[0]-3,k.top[1]-1,6,2,'#7fe9ff',{class:'colony-glow'});
    lamp(g,pt(d,-.4,3),'#7fe9ff',12);lamp(g,pt(d,3,-.2),'#ff6fd8',12);
  },
  dreamscape(g,d){
    const puff=(u,v,s=1)=>{const [x,y]=pt(d,u,v);oval(g,x,y-3,10*s,4.5*s,'#ffd9f3');oval(g,x-5*s,y-6,6*s,4*s,'#fff0fb');oval(g,x+5*s,y-5,5*s,3.5*s,'#ffe6f8');};
    puff(-2.9,-2.9);puff(2.8,-1.6,.8);
    const moon=pt(d,3.4,-3.4,46);
    g.append(el('path',{d:`M${n1(moon[0])},${n1(moon[1]-9)}A9,9 0 1 0 ${n1(moon[0]+8)},${n1(moon[1]+5)}A7,7 0 1 1 ${n1(moon[0])},${n1(moon[1]-9)}Z`,fill:'#fff3c4',class:'colony-glow',...CRISP}));
    for(let i=0;i<3;i++)prism(g,d,-1.4+i*.3,.4+i*.7,2.8-i*.6,.7,2,'#e9c9f2',i*-2+4);
    const base=pt(d,0,-.9);
    oval(g,base[0],base[1],13,6,'#8f6fb0');
    oval(g,base[0],base[1]-22,13,21,'#7fe9ff',{opacity:.34,class:'colony-portal'});
    oval(g,base[0],base[1]-22,13,21,'none',{stroke:'#fff0fb','stroke-width':3});
    oval(g,base[0],base[1]-22,9,15,'none',{stroke:'#ffa6e8','stroke-width':1.4,opacity:.9});
    const shards=el('g',{class:'colony-float'});
    prism(shards,d,2.4,1.5,.9,.9,7,'#9fe8ff',16);prism(shards,d,-3.3,.8,.8,.8,6,'#ffe08a',22);prism(shards,d,-2,-3.4,.7,.7,5,'#c7a6ff',34);
    g.append(shards);
    puff(-2.4,2.6,.9);
  },
  backrooms(g,d){
    const wall='#e4ca60';
    prism(g,d,-3.5,-3.5,7,.4,10,wall);prism(g,d,-3.5,-3.5,.4,7,10,wall);
    prism(g,d,-1.3,-3.1,.4,3.8,10,wall);prism(g,d,-3.1,-.7,2.6,.4,10,wall);
    for(const [u,v] of [[-2.6,-2.4],[.3,-2.6],[-2.4,1.2],[1.6,.8]]){
      const p=prism(g,d,u,v,1.1,1.1,1,'#fffbe0',17,'#ffffff');oval(g,p.top[0],p.top[1]+18,9,4.5,'#fff3a8',{opacity:.22});
    }
    prism(g,d,1.1,-3.1,.4,4.6,10,wall);prism(g,d,-1.3,1.4,2.6,.4,10,wall);
    prism(g,d,1.1,1.9,2.4,.4,10,wall);prism(g,d,2.9,-1,.4,3.2,10,wall);
    const exit=pt(d,2.2,1.9,7);rect(g,exit[0]-4,exit[1]-4,8,4,'#3fd07f',{class:'colony-glow'});
    const door=pt(d,-.1,1.6);rect(g,door[0]-2,door[1]-8,4,8,'#6b5a1f');
  },
  hypernet(g,d){
    const st=prism(g,d,-3.4,-3.4,6.6,2.2,10,'#55679a');
    lights(g,st.w,st.s,10,7,1,'#ffe7a3',3);
    prism(g,d,-3.7,-3.7,7.2,3,2,'#8fb8ff',12,'#b6d2ff');
    const ring=pt(d,-5.6,.9,10);
    oval(g,ring[0],ring[1],6,12,'#7fe9ff',{opacity:.22,class:'colony-portal'});oval(g,ring[0],ring[1],6,12,'none',{stroke:'#bfe8ff','stroke-width':2});
    for(const v of [.5,1.3]){
      stroke(g,pt(d,-8,v,1),pt(d,8,v,1),'#1d2748',3);stroke(g,pt(d,-8,v,1),pt(d,8,v,1),'#9fb6ea',1,{class:'colony-flow','stroke-dasharray':'3 4'});
    }
    const t=prism(g,d,-3,.3,5.4,1.2,7,'#e6ecff',2,'#ffffff');
    lights(g,t.w,t.s,7,7,1,'#4fc8ff');
    const stripe=[t.w[0],t.w[1]-1.5], end=[t.s[0],t.s[1]-1.5];stroke(g,stripe,end,'#5f7fe0',1.5);
    prism(g,d,2.4,.3,1,1.2,5,'#c5d3ff',2,'#e6ecff');
    prism(g,d,-3.5,2,6.6,1.2,2,'#6b7aa6');
    const far=pt(d,5.6,.9,10);
    oval(g,far[0],far[1],6,12,'#7fe9ff',{opacity:.22,class:'colony-portal'});oval(g,far[0],far[1],6,12,'none',{stroke:'#bfe8ff','stroke-width':2});
    const sig=pt(d,3.4,2.9);rect(g,sig[0]-.5,sig[1]-11,1,11,'#8a90b8');rect(g,sig[0]-1.5,sig[1]-14,3,3,'#7dffb0',{class:'colony-glow'});
  },
};

const corners=(d,r=d.r)=>[pt(d,-r,-r),pt(d,r,-r),pt(d,r,r),pt(d,-r,r)]; // north, east, south, west
const depthOf=(d)=>d.r*9;
function rock(g,d,i){
  const [, e,s,w]=corners(d), depth=depthOf(d), tip=[d.at[0]+((i*37)%19-9),s[1]+depth];
  const base=mix(d.ground,'#4a3a78',.55);
  oval(g,d.at[0],s[1]+depth*.55,d.r*U*2.3,d.r*U*.85,d.color,{opacity:.07,'shape-rendering':'auto'});
  const kneeL=[lerp(w,s,.42)[0],lerp(w,s,.42)[1]+depth*.52], kneeR=[lerp(s,e,.6)[0],lerp(s,e,.6)[1]+depth*.46];
  face(g,[w,s,[s[0],s[1]+depth*.2],tip,kneeL],dark(base,.08));
  face(g,[s,e,kneeR,tip,[s[0],s[1]+depth*.2]],dark(base,.36));
  face(g,[w,s,[s[0],s[1]+5],[w[0],w[1]+5]],mix(d.ground,'#1a1430',.3));
  face(g,[s,e,[e[0],e[1]+5],[s[0],s[1]+5]],mix(d.ground,'#1a1430',.5));
  for(const [t,drop] of [[.22,9],[.7,12]]){const [x,y]=lerp(w,s,t);face(g,[[x-4,y+5],[x+4,y+7],[x,y+7+drop]],dark(base,.3));}
  const [x,y]=lerp(s,e,.45);face(g,[[x-4,y+6],[x+4,y+4],[x+1,y+17]],dark(base,.5));
}
function top(g,d){
  const c=corners(d), r=d.r;
  face(g,c,d.ground,{class:'isle-top'});
  let grid='';
  for(let i=Math.ceil(-r)+1;i<r;i+=2){
    const [a,b]=[pt(d,i,-r),pt(d,i,r)], [p,q]=[pt(d,-r,i),pt(d,r,i)];
    grid+=`M${n1(a[0])},${n1(a[1])}L${n1(b[0])},${n1(b[1])}M${n1(p[0])},${n1(p[1])}L${n1(q[0])},${n1(q[1])}`;
  }
  g.append(el('path',{d:grid,fill:'none',stroke:light(d.ground,.5),'stroke-width':.6,opacity:.28,'pointer-events':'none'}));
  g.append(el('path',{d:poly(c),fill:'none',stroke:light(d.ground,.45),'stroke-width':1.2,'pointer-events':'none',...CRISP}));
  g.append(el('path',{d:poly(corners(d,r+.55)),class:'district-ring',fill:'none',stroke:'#ffe7a8','stroke-width':2.4,'pointer-events':'none'}));
}
// A deterministic scatter, so the sky is the same picture every launch.
function scatter(seed){let s=seed>>>0;return ()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};}
function sky(defs){
  const grad=el('linearGradient',{id:'colony-sky',gradientUnits:'userSpaceOnUse',x1:0,y1:-140,x2:0,y2:620});
  for(const [o,c] of [[0,'#090720'],[.42,'#1d1444'],[.78,'#43215f'],[1,'#6a2f73']])grad.append(el('stop',{offset:o,'stop-color':c}));
  defs.append(grad);
  return el('rect',{x:-4000,y:-4000,width:8000,height:8000,fill:'url(#colony-sky)','data-colony':'sky'});
}
function heavens(){
  const g=el('g',{'data-colony':'stars','pointer-events':'none','aria-hidden':'true'}), rnd=scatter(41);
  for(let i=0;i<90;i++){
    const x=Math.round((rnd()*2-1)*900), y=Math.round((rnd()*2-1)*560), big=rnd()>.86;
    rect(g,x,y,big?3:2,big?3:2,['#ffffff','#cfe3ff','#ffd9f3','#fff3c4'][i%4],{opacity:n1(.35+rnd()*.55),class:i%5===0?'colony-star':''});
  }
  return g;
}
function cloud(g,x,y,s,fill,opacity){
  for(const [dx,dy,w,h] of [[-18,-9,34,5],[-30,-4,62,5],[-40,1,80,6],[-27,7,52,4]])rect(g,x+dx*s,y+dy*s,Math.round(w*s),Math.max(2,Math.round(h*s)),fill,{opacity});
}
function sea(){
  const g=el('g',{'data-colony':'clouds','pointer-events':'none','aria-hidden':'true'}), rnd=scatter(7);
  for(const [x,y,rx,ry,c,o] of [[0,250,620,170,'#7a3f96',.22],[-330,120,330,120,'#5b3a8f',.2],[340,130,340,120,'#6a3a92',.2],[0,-170,520,130,'#3b2a78',.22],[0,40,380,150,'#8a4fa8',.1]])
    oval(g,x,y,rx,ry,c,{opacity:o,'shape-rendering':'auto'});
  const tones=['#3b2a6b','#4a3380','#6a3f8f','#8a4fa0','#b86fbd'];
  for(let i=0;i<34;i++){
    const x=Math.round((rnd()*2-1)*640), y=Math.round(-250+rnd()*640), s=n1(.7+rnd()*1.3), t=Math.min(4,Math.floor(rnd()*3+(y>120?2:0)));
    cloud(g,x,y,s,tones[t],n1(.16+rnd()*.2));
  }
  return g;
}
const edge=(a,b)=>[district(a).at,district(b).at];
function concourse(){
  const g=el('g',{'data-colony':'bridges','data-system-layer':'concourse','pointer-events':'none','aria-hidden':'true'});
  for(const [a,b] of BRIDGES){
    const [p,q]=edge(a,b);
    stroke(g,p,q,'#120e2c',8,{opacity:.85});stroke(g,p,q,'#3a3273',5.5);stroke(g,p,q,'#5a50a0',1,{opacity:.7});
    stroke(g,p,q,'#7fe9ff',1.4,{class:'colony-flow','stroke-dasharray':'3 7','data-bridge':a+':'+b});
  }
  return g;
}
// The service deck hangs under each walkway: a pipe or a conduit, two hangers and a junction box.
function service(){
  const g=el('g',{'data-colony':'service','data-system-layer':'service','pointer-events':'none','aria-hidden':'true'});
  BRIDGES.forEach(([a,b],i)=>{
    const [p,q]=edge(a,b), low=([x,y])=>[x,y+7], tone=i%2?'#ff9d5c':'#5ce0c6';
    for(const t of [.3,.7]){const h=lerp(p,q,t);stroke(g,h,low(h),'#2a2350',1.2);}
    stroke(g,low(p),low(q),'#0d0a22',3.2,{opacity:.85});
    stroke(g,low(p),low(q),tone,1.3,{'data-conduit':a+':'+b,'stroke-dasharray':'9 2'});
    const [x,y]=low(lerp(p,q,.5));
    rect(g,x-2.5,y-2,5,4,'#1c1740',{stroke:tone,'stroke-width':.8});
  });
  return g;
}
// A hidden room floats off the public map: a dashed outline, a door, and a thread back to its district.
// The door takes the pointer (its tooltip says what is behind it; a click selects its district).
function hidden(){
  const g=el('g',{'data-colony':'hidden','data-system-layer':'hidden','pointer-events':'none','aria-hidden':'true'});
  for(const door of HIDDEN_DOORS){
    const room={at:door.at,r:2}, from=district(door.in), [x,y]=door.at, part=el('g',{class:'hidden-door','data-hidden-door':door.id,'data-in':door.in,'pointer-events':'all'});
    part.append(el('title',{},door.name+'. '+door.note));
    stroke(part,from.at,door.at,door.color,1,{'stroke-dasharray':'1.5 4',opacity:.6,'pointer-events':'none'});
    part.append(el('path',{d:poly(corners(room)),fill:door.color,'fill-opacity':.12,stroke:door.color,'stroke-width':1.1,'stroke-dasharray':'3 3',opacity:.9}));
    rect(part,x-4,y-13,8,13,'#140f2c',{stroke:door.color,'stroke-width':1.2});
    rect(part,x-2,y-11,4,9,door.color,{opacity:.55,class:'colony-door'});
    rect(part,x+1,y-7,1,1,'#140f2c');
    part.append(el('text',{x:n1(x),y:n1(y+22),class:'colony-plot','text-anchor':'middle',fill:door.color},door.name.toUpperCase()));
    g.append(part);
  }
  return g;
}
// Rail runs beside the bridge it shares, so both stay readable.
function beside([p,q],off){
  const dx=q[0]-p[0], dy=q[1]-p[1], n=Math.hypot(dx,dy)||1, ox=-dy/n*off, oy=dx/n*off;
  return [[p[0]+ox,p[1]+oy],[q[0]+ox,q[1]+oy]];
}
function transit(){
  const g=el('g',{'data-colony':'transit','data-system-layer':'transit','pointer-events':'none','aria-hidden':'true'});
  ROUTES.rail.forEach((path,i)=>{
    const line=RAIL_LINES[i];
    for(const [a,b] of links([path])){
      const [p,q]=beside(edge(a,b),4.6);
      stroke(g,p,q,'#0d0a22',4,{opacity:.9});
      stroke(g,p,q,line.color,2,{'data-rail':line.id,'data-link':a+':'+b,'stroke-dasharray':i?'7 3':''});
    }
  });
  for(const [a,b] of links(ROUTES.lift)){
    const [p,q]=beside(edge(a,b),-4.6);
    stroke(g,p,q,'#0d0a22',3.4,{opacity:.9});
    stroke(g,p,q,'#ffd27a',1.5,{'data-lift':a+':'+b,'stroke-dasharray':'1.5 3'});
  }
  return g;
}
// The optional case's one mark on the map, beside the 08-12 link. It is story scenery: it adds no
// stop, no route and no door, and the direct train runs past it whichever ending was chosen.
export const CASE_AT=freeze(lerp(...beside(edge('botanical','hypernet'),-13),.5).map(n1));
function caseArt(g,mark){
  g.replaceChildren();
  for(const a of ['data-case-mark','data-system-layer'])g.removeAttribute(a);
  if(!mark)return;
  g.setAttribute('data-case-mark',mark);
  const d={at:CASE_AT,r:1.7}, [x,y]=CASE_AT;
  if(mark==='silver'){
    // The blank strip of the directory, turned silver once the ticket is laid over it.
    const [p,q]=beside(edge('botanical','hypernet'),-11), a=lerp(p,q,.4), b=lerp(p,q,.6);
    stroke(g,a,b,'#0d0a22',5.5,{opacity:.9});stroke(g,a,b,'#dfe6f5',3.5,{class:'colony-glow'});stroke(g,a,b,'#ffffff',1,{opacity:.85});
    return;
  }
  const slab=corners(d);
  face(g,slab.map(([px,py])=>[px,py+3]),'#0d0a22',{opacity:.75});
  if(mark==='market'){
    // Restored as a night market: on the public transit map.
    g.setAttribute('data-system-layer','transit');
    face(g,slab,'#3a3152');face(g,corners(d,1.35),'#544a78');
    for(const [u,v,color] of [[-1.2,-.6,'#ff6fd8'],[-.2,-1.2,'#ffd27a'],[.4,.1,'#7fe9ff']]){
      const stall=prism(g,d,u,v,.8,.8,5,'#2c2547',0,color);
      rect(g,stall.top[0]-1,stall.top[1]+2,2,2,color,{class:'colony-glow'});
    }
    lamp(g,pt(d,-.9,1),'#ffd27a',9);
    g.append(el('text',{x:n1(x-8),y:n1(y-17),class:'colony-plot','text-anchor':'start',fill:'#ffe7a8'},'13 · NIGHT MARKET'));
  }else{
    // Kept as a quiet garden: off the public map, so it shows with the hidden rooms.
    g.setAttribute('data-system-layer','hidden');
    g.append(el('path',{d:poly(slab),fill:'#3f9a62','fill-opacity':.3,stroke:'#9fe0b4','stroke-width':1,'stroke-dasharray':'3 3',...CRISP}));
    tree(g,pt(d,-.7,-.1),'#3f9a62',.75);tree(g,pt(d,.6,-.5),'#58b27a',.6);
    const [bx,by]=pt(d,.2,.9);
    rect(g,bx-4,by-3,8,2,'#b9a58a');rect(g,bx-4,by-1,1,2,'#7a6a55');rect(g,bx+3,by-1,1,2,'#7a6a55');
    g.append(el('text',{x:n1(x-8),y:n1(y-17),class:'colony-plot','text-anchor':'start',fill:'#c8f5d6'},'PLATFORM 13 · GARDEN'));
  }
}
// The car a ride is drawn as. Its windows take the colour of the district ahead, as the world design asks.
function trainArt(g,service,ahead){
  const glass=district(ahead).color;
  g.replaceChildren();
  if(service.kind==='lift'){
    oval(g,0,6,5,2,'#05030f',{opacity:.45});
    rect(g,-4,-8,8,13,'#0d0a22');rect(g,-3,-7,6,11,'#3a3152');rect(g,-3,-7,6,2,service.color);
    rect(g,-2,-4,4,5,glass,{class:'colony-glow','data-train-window':ahead});
  }else{
    oval(g,0,6,11,2.4,'#05030f',{opacity:.45});
    rect(g,-11,-6,22,11,'#0d0a22');rect(g,-10,-5,20,9,'#2c2547');rect(g,-10,-5,20,2,service.color);
    for(const x of [-8,-2,4])rect(g,x,-2,4,3,glass,{class:'colony-glow','data-train-window':ahead});
    rect(g,-10,3,20,1,dark(service.color,.35));
  }
}
// Show a ride's car between two neighbouring stops of a service: p runs from 0 at `from` to 1 at `to`,
// and `ahead` is the district whose colour the windows take. Pass null to put the car away. The car is
// part of the transit layer, and it is a drawing of the map's own selection: it carries no real work.
export function moveTrain(root,ride){
  const scene=scenes.get(root);
  if(!scene)return null;
  const g=scene.train;
  if(!ride){
    g.setAttribute('display','none');scene.trainKey=null;
    for(const a of ['data-service','data-from','data-to','data-ahead'])g.removeAttribute(a);
    return g;
  }
  const {service,from,to}=ride, ahead=ride.ahead??to, key=service.id+'|'+ahead;
  if(key!==scene.trainKey){scene.trainKey=key;trainArt(g,service,ahead);}
  const up=DISTRICTS.indexOf(district(from))<DISTRICTS.indexOf(district(to));
  const [p,q]=beside(up?edge(from,to):edge(to,from),service.kind==='lift'?-4.6:4.6);
  const [x,y]=lerp(up?p:q,up?q:p,Math.max(0,Math.min(1,ride.p??0)));
  g.setAttribute('transform',`translate(${n1(x)},${n1(y)}) scale(1.25)`);
  g.removeAttribute('display');
  g.setAttribute('data-service',service.id);g.setAttribute('data-from',from);g.setAttribute('data-to',to);g.setAttribute('data-ahead',ahead);
  return g;
}
function plots(){
  const g=el('g',{'data-colony':'expansion','data-system-layer':'expansion','pointer-events':'none','aria-hidden':'true'});
  for(const gate of GATES){
    const d={at:gate.at,r:2.6}, from=district(gate.from);
    stroke(g,from.at,gate.at,'#b6a8f0',1.2,{'stroke-dasharray':'2 5',opacity:.55});
    g.append(el('path',{d:poly(corners(d)),fill:'#8f7fd0','fill-opacity':.1,stroke:'#b6a8f0','stroke-width':1.2,'stroke-dasharray':'5 4',opacity:.8,'data-gate':gate.side}));
  }
  return g;
}
const CHIP_H=21;
function chip(d){
  const g=el('g',{class:'district-label','data-district-label':d.id});
  g.append(el('rect',{y:0,height:CHIP_H,rx:3,fill:'#140f2c','fill-opacity':.94,stroke:d.color,'stroke-width':1.1,class:'chip-box'}));
  g.append(el('rect',{y:2.5,width:16,height:CHIP_H-5,rx:2,fill:d.color,class:'chip-badge'}));
  g.append(el('text',{y:13.6,class:'chip-num','text-anchor':'middle',fill:'#140f2c'},d.n));
  g.append(el('text',{y:9.4,class:'chip-name',fill:'#f3eeff'},d.short));
  g.append(el('text',{y:17.4,class:'chip-status',fill:d.color},''));
  g.append(el('circle',{cy:1,r:3.4,class:'chip-alert',fill:'#ffcc66',stroke:'#140f2c','stroke-width':1,display:'none'}));
  size(g,d.short,'');
  return g;
}
// Monospace text, so the box can be sized from the character counts.
function size(g,name,status){
  const w=Math.max(name.length*4.5,status.length*3.45)+31, x=-w/2;
  const set=(sel,k,v)=>g.querySelector(sel).setAttribute(k,n1(v));
  set('.chip-box','x',x);set('.chip-box','width',w);set('.chip-badge','x',x+2.5);
  set('.chip-num','x',x+10.5);set('.chip-name','x',x+22);set('.chip-status','x',x+22);set('.chip-alert','cx',-x-1);
}
function gateChip(gate){
  const text=gate.side+' GATE · '+gate.name.toUpperCase(), w=text.length*3.3+10, g=el('g',{class:'gate-label','data-gate-label':gate.side,'pointer-events':'none'});
  g.append(el('title',{},gate.name+': an expansion plot. Nothing is built here yet.'));
  g.append(el('rect',{x:n1(-w/2),y:0,width:n1(w),height:11,rx:2,fill:'#140f2c','fill-opacity':.8,stroke:'#b6a8f0','stroke-width':.8,'stroke-dasharray':'3 2'}));
  g.append(el('text',{x:0,y:7.6,class:'colony-plot','text-anchor':'middle',fill:'#d8cffa'},text));
  return g;
}
const PAWN_TONE={Coordinator:'#c98a5a',Builder:'#5a86c9',Reviewer:'#b85a7a',Researcher:'#5aa87a'};
const PAWN_BADGE={active:'#9ff0b8',blocked:'#ff8f8f',review:'#ffd69f',queued:'#b9b2d6'};
const PAWN_MAX=6;
function pawn(member,[x,y],picked){
  const g=el('g',{class:'colony-pawn'+(picked?' picked':''),'data-colony-crew':member.id});
  const title=el('title',{},member.label+(member.agent?' · AI agent':'')+' · '+(member.status||'idle'));
  const tone=/^#[0-9a-f]{6}$/i.test(member.color??'')?member.color:PAWN_TONE[member.role]??'#8f86c9';
  g.append(title);
  oval(g,x,y,5,2.2,'#05030f',{opacity:.5});
  if(picked)oval(g,x,y,7,3.2,'none',{stroke:'#ffe7a8','stroke-width':1.4,class:'pick-ring'});
  rect(g,x-2,y-4,2,4,'#2a2440');rect(g,x,y-4,2,4,'#1d1830');
  rect(g,x-3,y-10,6,6,tone);rect(g,x-3,y-10,6,2,light(tone,.25));
  rect(g,x-2,y-14,4,4,'#f2c9a0');rect(g,x-2,y-15,4,2,dark(tone,.45));
  if(PAWN_BADGE[member.status])rect(g,x-1.5,y-20,3,3,PAWN_BADGE[member.status],{class:'colony-glow'});
  rect(g,x-6,y-21,12,22,'#000000',{'fill-opacity':0,class:'pawn-hit'});
  g.setAttribute('transform',`translate(${n1(x)},${n1(y)}) scale(1.35) translate(${n1(-x)},${n1(-y)})`);
  return g;
}

const scenes=new WeakMap();
function build(root){
  const layer=el('g',{'data-layer':'colony'}), defs=el('defs'), stage=el('g',{'data-colony':'stage'});
  const rocks=el('g',{'data-colony':'rocks','pointer-events':'none','aria-hidden':'true'}), isles=el('g',{'data-colony':'districts'});
  const pawns=el('g',{'data-colony':'pawns'}), labels=el('g',{'data-colony':'labels'});
  const story=el('g',{'data-colony':'case','pointer-events':'none','aria-hidden':'true'});
  const train=el('g',{'data-colony':'train','data-system-layer':'transit','pointer-events':'none','aria-hidden':'true',display:'none'});
  const scene={layer,stage,isles:new Map(),labels:new Map(),gates:new Map(),pawns,train,story,trainKey:null,crewKey:null,caseKey:null,onDistrict:null,onCrew:null,k:1};
  const order=[...DISTRICTS].sort((a,b)=>a.at[1]-b.at[1]);
  order.forEach((d,i)=>rock(rocks,d,i));
  for(const d of order){
    const g=el('g',{class:'district','data-district':d.id});
    g.append(el('title',{},d.n+' '+d.name+'. '+d.role));
    top(g,d);
    const art=el('g',{'pointer-events':'none','aria-hidden':'true'});
    ART[d.id](art,d);
    g.append(art);
    g.addEventListener('click',()=>scene.onDistrict?.(d.id));
    isles.append(g);scene.isles.set(d.id,g);
    const label=chip(d);
    label.addEventListener('click',()=>scene.onDistrict?.(d.id));
    labels.append(label);scene.labels.set(d.id,label);
  }
  for(const gate of GATES){const label=gateChip(gate);labels.append(label);scene.gates.set(gate.side,label);}
  const secret=hidden();
  for(const door of secret.querySelectorAll('[data-hidden-door]'))door.addEventListener('click',()=>scene.onDistrict?.(door.getAttribute('data-in')));
  // Unlike the adjustable Low effects setting, this mode lasts until exit.
  if(!currentDisplay().lowPower)stage.append(heavens(),sea());
  stage.append(plots(),secret,rocks,service(),concourse(),transit(),story,isles,train,pawns,labels);
  layer.append(defs,sky(defs),stage);
  root.append(layer);
  return scene;
}
const labelSpot=(d)=>[d.at[0],d.at[1]+d.r*U+7];
function place(scene){
  const s=n1(Math.max(.75,Math.min(1.5,1/scene.k))*100)/100;
  for(const d of DISTRICTS){const [x,y]=labelSpot(d);scene.labels.get(d.id).setAttribute('transform',`translate(${n1(x)},${n1(y)}) scale(${s})`);}
  for(const gate of GATES)scene.gates.get(gate.side).setAttribute('transform',`translate(${n1(gate.at[0])},${n1(gate.at[1]+21)}) scale(${s})`);
}
// state: {selected, status:{[id]:{short,alert}}, crew, picked, caseMark, onDistrict(id), onCrew(id)}.
// caseMark is the optional case's mark beside the 08-12 link: null, 'silver', 'market' or 'garden'.
export function drawColony(root,state={}){
  let scene=scenes.get(root);
  if(!scene||!scene.layer.parentNode){scene=build(root);scenes.set(root,scene);place(scene);}
  scene.onDistrict=state.onDistrict??null;scene.onCrew=state.onCrew??null;
  for(const d of DISTRICTS){
    const isle=scene.isles.get(d.id), label=scene.labels.get(d.id), s=state.status?.[d.id]??{}, on=state.selected===d.id;
    isle.setAttribute('class','district'+(on?' selected':''));
    label.setAttribute('class','district-label'+(on?' current':'')+(s.alert?' alert':''));
    const text=label.querySelector('.chip-status'), short=String(s.short??'').toUpperCase().slice(0,26);
    if(text.textContent!==short){text.textContent=short;size(label,d.short,short);}
    const dot=label.querySelector('.chip-alert');
    if(s.alert)dot.removeAttribute('display');else dot.setAttribute('display','none');
  }
  const mark=['silver','market','garden'].includes(state.caseMark)?state.caseMark:null;
  if(mark!==scene.caseKey){scene.caseKey=mark;caseArt(scene.story,mark);}
  const crew=state.crew??[], key=crew.map((m)=>[m.id,districtOf(m),m.status,m.color??'',m.id===state.picked?1:0].join('~')).join('|');
  if(key!==scene.crewKey){
    scene.crewKey=key;
    scene.pawns.replaceChildren();
    const at=new Map();
    for(const m of crew){const id=districtOf(m);if(!at.has(id))at.set(id,[]);at.get(id).push(m);}
    for(const [id,list] of at){
      const d=district(id), shown=list.slice(0,PAWN_MAX), base=pt(d,d.r-1.3,d.r-1.3);
      shown.forEach((m,i)=>{
        const g=pawn(m,[base[0]+(i-(shown.length-1)/2)*10,base[1]-(i%2)*5],m.id===state.picked);
        g.setAttribute('data-in',id);
        g.addEventListener('click',(e)=>{e.stopPropagation?.();scene.onCrew?.(m.id);});
        scene.pawns.append(g);
      });
      if(list.length>shown.length)scene.pawns.append(el('text',{x:n1(base[0]+shown.length*5+8),y:n1(base[1]-4),class:'colony-more',fill:'#f3eeff','data-colony-more':id},'+'+(list.length-shown.length)));
    }
  }
  return scene.layer;
}
// Fit the colony into the part of the picture no window covers (area, in viewBox units) and apply
// the camera: view.x and view.y pan in viewBox units, view.zoom multiplies the fitted size.
export function viewColony(root,view={x:0,y:0,zoom:1},area=null){
  const scene=scenes.get(root);
  if(!scene)return null;
  const a=area??{x0:0,x1:720,y0:0,y1:460}, w=Math.max(120,a.x1-a.x0), h=Math.max(90,a.y1-a.y0);
  const fit=Math.max(.3,Math.min(1.7,w/(BOUNDS.x1-BOUNDS.x0),h/(BOUNDS.y1-BOUNDS.y0)));
  const zoom=Math.max(COLONY_ZOOM.min,Math.min(COLONY_ZOOM.max,view.zoom??1)), k=fit*zoom;
  const reach=(span)=>Math.max(0,span*k/2);
  const x=Math.max(-reach(BOUNDS.x1-BOUNDS.x0),Math.min(reach(BOUNDS.x1-BOUNDS.x0),view.x??0));
  const y=Math.max(-reach(BOUNDS.y1-BOUNDS.y0),Math.min(reach(BOUNDS.y1-BOUNDS.y0),view.y??0));
  const cx=(a.x0+a.x1)/2+x, cy=(a.y0+a.y1)/2+y, bx=(BOUNDS.x0+BOUNDS.x1)/2, by=(BOUNDS.y0+BOUNDS.y1)/2;
  scene.stage.setAttribute('transform',`translate(${n1(cx)},${n1(cy)}) scale(${Math.round(k*1000)/1000}) translate(${-bx},${-by})`);
  scene.k=k;place(scene);
  return {x,y,zoom,k,cx:(a.x0+a.x1)/2,cy:(a.y0+a.y1)/2};
}
