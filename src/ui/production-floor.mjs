import { nameAll } from './names.mjs';
// Pure projection of one immutable run or an unstarted blueprint. The Harness owns routing.
// Two stations may share a title, as two added approvals do: each is called by a name of its own.
export function nameStations(steps) { return nameAll(steps, {mark:s => s.id}); }
export function lineStats(runs) {
  const done = runs.filter(r => r.status === 'done');
  const timed = done.filter(r => Number.isFinite(r.finishedAt) && Number.isFinite(r.startedAt) && r.finishedAt >= r.startedAt);
  return {
    total: runs.length, done: done.length,
    failed: runs.filter(r => r.status === 'failed').length,
    cancelled: runs.filter(r => r.status === 'cancelled').length,
    averageMs: timed.length ? Math.round(timed.reduce((n,r) => n + r.finishedAt - r.startedAt, 0) / timed.length) : null,
  };
}

export function stationState(s) {
  if (s.status === 'pending' && s.retryAt != null) return 'retry';
  if (s.status === 'running' && s.kind === 'agent') {
    return s.attempts?.find(a => a.id === s.taskId)?.status ?? 'active';
  }
  return s.status ?? 'idle';
}

const glyph = {
  agent:'M-8 -4h16v10h-16z M0 -4v-5 M-4 0v3 M4 0v3',
  approval:'M-8 0l5 5 11-11',
  archive:'M-9 -6h18v13h-18z M-9 -2h18 M-3 2h6',
  check:'M-8 -6h16v12h-16z M-5 -3l3 3-3 3 M1 3h4',
  condition:'M0 8v-7l-7-7 M0 1l7-7 M-7 0v-6h6 M1 -6h6v6',
  commit:'M-9 0h5a4 4 0 1 1 8 0a4 4 0 1 1-8 0 M4 0h5',
};
function svg(tag, attrs, label) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k,v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  if (label != null) el.textContent = label;
  return el;
}
function drawBelts(line, inspect) {
  const rows = Array.from({length: 1 + Math.max(...Object.values(line.layers))}, () => []);
  for (const s of line.steps) rows[line.layers[s.id]].push(s);
  const width = Math.max(300, ...rows.map(row => row.length * 132 + 40));
  const height = rows.length * 94 + 6;
  const floor = svg('svg', {viewBox:'0 0 '+width+' '+height, width, height, class:'plant-map',
    role:'group', 'aria-label':'Conveyor routes. Choose a machine to inspect its inputs and status.'});
  const positions = new Map();
  rows.forEach((row,i) => row.forEach((s,j) =>
    positions.set(s.id, {x:width/2 + (j-(row.length-1)/2)*132, y:45+i*94})));
  // Long dependencies bypass intervening machines along the outer service rail.
  for (const s of line.steps) {
    const b = positions.get(s.id);
    for (const id of s.after) {
      const a = positions.get(id);
      const path = b.y-a.y > 94
        ? 'M'+a.x+' '+(a.y+30)+' v15 H12 V'+(b.y-47)+' H'+b.x+' v15'
        : 'M'+a.x+' '+(a.y+30)+' v15 H'+b.x+' V'+(b.y-32);
      const from = line.steps.find(x => x.id === id);
      const moving = from.status === 'done' && stationState(s) === 'running';
      const belt = svg('g', {'data-from':id, 'data-to':s.id, class:moving?'belt moving':'belt'});
      belt.append(svg('path',{d:path, class:'rail'}), svg('path',{d:path, class:'treads'}),
        svg('path',{d:'M'+b.x+' '+(b.y-31)+'l-6 -7h12z', fill:'#bccbc6'}));
      floor.append(belt);
    }
  }
  // Machines of one title are heard with their step id, as their stations are.
  const names = nameAll(line.steps, {mark: (s) => s.id});
  for (const s of line.steps) {
    const {x,y} = positions.get(s.id), status = stationState(s);
    const g = svg('g', {transform:'translate('+x+' '+y+')', class:'plant-machine', 'data-machine':s.id,
      'data-phase':status, tabindex:0, role:'button', 'aria-label':names.get(s.id)+' · '+s.kind+' · '+status});
    g.append(svg('title',{},s.title+' · '+status),
      svg('path',{d:'M-57 -30H50L58 -22V30H-57Z',class:'housing'}),
      svg('path',{d:'M-52 -25h21v22h-21z M-52 22h104',fill:'#0c1821',stroke:'currentColor'}),
      svg('path',{transform:'translate(-42 -14)', d:glyph[s.kind],fill:'none',stroke:'currentColor','stroke-width':2}),
      svg('text',{x:-24,y:-10,fill:'currentColor'},status.toUpperCase()),
      svg('text',{x:0,y:14,'text-anchor':'middle',fill:'#f0efdd'},s.title.length>14?s.title.slice(0,13)+'…':s.title));
    g.addEventListener('click', () => inspect(s));
    g.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {e.stopPropagation(); e.preventDefault(); inspect(s);}
    });
    floor.append(g);
  }
  return floor;
}

export function productionFloor({node, text, w, run, runs, agents}) {
  const line = run ?? w;
  const section = node('section',null,{class:'production-floor','data-revision':line.version});
  section.append(node('h4', (run?'Run · '+run.status:'Blueprint')+' / v'+line.version));
  if (run && run.version !== w.version) section.append(text('Saved run layout. Station edits below apply to v'+w.version+' only.'));
  if (runs.length) {
    const stats = lineStats(runs);
    section.append(text('Last '+stats.total+' runs · '+stats.done+' done · '+stats.failed+' failed · '+stats.cancelled+' cancelled'+
      (stats.averageMs == null?'':' · mean completed time '+(stats.averageMs/1000).toFixed(1)+' s (includes waits)'),true));
  }
  if (run) {
    const attempts = run.steps.flatMap(s => s.attempts ?? []);
    const count = key => attempts.reduce((n,a) => n+a[key],0);
    section.append(text(run.steps.filter(s => s.status === 'done').length+'/'+run.steps.length+' stations done · '+
      run.steps.filter(s => s.status === 'pending').length+' pending · '+run.steps.filter(s => s.status === 'waiting').length+' at gates'));
    if (attempts.length) section.append(text('Direct task attempts '+attempts.length+' · '+count('steps')+' model steps · '+
      count('tokensIn')+' in / '+count('tokensOut')+' out ('+(attempts.some(a => a.estimated)?'includes estimates':'recorded tokens')+') · cost unknown',true));
  }
  const scroll = node('div',null,{class:'plant-scroll'});
  const readout = node('div',null,{class:'plant-inspector','aria-live':'polite'});
  function inspect(s) {
    const state = stationState(s);
    const names = ids => ids.map(id => line.steps.find(x => x.id===id).title).join(', ');
    const next = line.steps.filter(x => x.after.includes(s.id));
    const agent = agents.find(a => a.id === s.agentId);
    readout.replaceChildren(node('strong',s.title+' · '+state),
      text('From '+(names(s.after)||'intake')+' → '+(names(next.map(x => x.id))||'end of line'),true));
    if (s.when) readout.append(text('Only when '+names([s.when.step])+' is '+s.when.is));
    if (s.kind === 'agent') readout.append(text(agent?agent.name+' · '+agent.providerLabel:'Agent unavailable'));
    if (s.status === 'pending' && s.retryAt != null) readout.append(text('Retry after '+new Date(s.retryAt).toLocaleString()));
    if (s.status === 'waiting' && s.prompt) readout.append(text(s.prompt));
    if (s.startedAt != null && s.finishedAt >= s.startedAt && s.finishedAt != null)
      readout.append(text('Station elapsed '+(s.finishedAt-s.startedAt)+' ms (includes waits)',true));
    for (const a of s.attempts ?? []) readout.append(text('Task '+a.id+' · '+a.status+' · '+a.ms+' ms model time',true));
    if (s.error) readout.append(text(s.error));
    if (s.output) readout.append(node('pre',s.output));
  }
  scroll.append(drawBelts(line, inspect));
  inspect(line.steps.find(s => s.status === 'waiting') ?? line.steps.find(s => s.status === 'running') ?? line.steps[0]);
  section.append(text('Select a machine to trace its route. Belts show dependencies. Edit connections under Stations.',true),scroll,readout);
  return section;
}
