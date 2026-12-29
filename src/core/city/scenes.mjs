// The city at work. A scene is what a building shows for something the app recorded: two agents
// with tasks running in one project, a project with open tasks, a task that failed, the memories kept, the tokens the
// listed tasks used. Pure, like live.mjs: the window's recorded state goes in, and words, numbers
// and an on-or-off come out. A scene is on only while the record says so, it says in words what it
// stands for, and nothing here is made to look busy. A value the state does not carry is left out.
import { typeOf } from './types.mjs';
import { liveOf } from './live.mjs';

const BUSY = Object.freeze(['planning', 'working', 'tool', 'collaborating', 'testing']);
const DONE = Object.freeze(['done', 'failed', 'cancelled']);
const DAY = 86400000;
const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
const whole = (v) => (Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
const clean = (v, n = 40) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, n) : '');
const when = (v) => (typeof v === 'number' ? v : typeof v === 'string' ? Date.parse(v) : NaN);
const many = (n, one, more = one + 's') => `${n} ${n === 1 ? one : more}`;
// 12400 as "12,400", the same on every system.
export const grouped = (n) => String(whole(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const listed = (names, max = 3) => (names.length <= max ? names : [...names.slice(0, max), `${names.length - max} more`]).reduce((out, n, i, all) => out + (i === 0 ? '' : i === all.length - 1 ? ' and ' : ', ') + n, '');

export const SCENE_KINDS = Object.freeze(['meeting', 'office', 'alert', 'archive', 'budget', 'board']);
// The building types each kind of scene shows at. A board shows wherever agents work.
export const SCENE_HOMES = Object.freeze({ meeting: ['planning_rooms'], office: ['research_lab', 'research_terminals'], alert: ['network_operations', 'operations_center'], archive: ['archive_warehouse', 'memory_bank'], budget: ['treasury'] });

// What the record says, counted once. state is the window's harnessState answer; now is the time
// in milliseconds a failed task is "recent" against. Returns null when nothing is recorded.
export function scenesOf(state, now = Date.now()) {
  if (!state || typeof state !== 'object') return null;
  const agents = list(state.agents), tasks = list(state.tasks), projects = list(state.projects);
  const project = new Map(projects.filter((p) => typeof p.id === 'string').map((p) => [p.id, clean(p.name) || 'A project']));
  const agent = new Map(agents.filter((a) => typeof a.id === 'string').map((a) => [a.id, clean(a.name) || 'Unnamed agent']));
  const busy = new Set(agents.filter((a) => BUSY.includes(a.state)).map((a) => a.id));
  const open = tasks.filter((t) => !DONE.includes(t.status) && project.has(t.projectId));
  // A meeting: two or more agents whose recorded state is a working one, each with a task running
  // in the same project. A task that is queued, or waits for an approval or for a sub-task, is open
  // but nobody is working on it: an agent busy on another project is not in this one's meeting.
  const together = new Map(), openBy = new Map();
  for (const t of open) {
    openBy.set(t.projectId, (openBy.get(t.projectId) ?? 0) + 1);
    if (t.status === 'running' && busy.has(t.agentId)) together.set(t.projectId, (together.get(t.projectId) ?? new Set()).add(t.agentId));
  }
  const meetings = [...together].filter(([, who]) => who.size >= 2).map(([id, who]) => ({ projectId: id, project: project.get(id), agents: [...who].map((a) => agent.get(a)) }));
  const offices = [...openBy].map(([id, n]) => ({ projectId: id, project: project.get(id), open: n, agentIds: [...new Set(open.filter((t) => t.projectId === id && agent.has(t.agentId)).map((t) => t.agentId))] }));
  // An alert: a task whose recorded status is failed, finished within the last day.
  const failed = tasks.filter((t) => { const at = when(t.finishedAt ?? t.updatedAt); return t.status === 'failed' && Number.isFinite(at) && now - at >= 0 && now - at < DAY; })
    .sort((a, b) => when(b.finishedAt ?? b.updatedAt) - when(a.finishedAt ?? a.updatedAt));
  // Usage: the tokens the listed tasks recorded, by agent. An estimate is said to be one.
  const byAgent = new Map();
  let tokensIn = 0, tokensOut = 0, estimated = false, counted = 0;
  for (const t of tasks) {
    const i = whole(t.usage?.tokensIn), o = whole(t.usage?.tokensOut);
    if (!i && !o) continue;
    tokensIn += i; tokensOut += o; counted++; estimated ||= t.usage.estimated === true;
    if (agent.has(t.agentId)) { const row = byAgent.get(t.agentId) ?? { id: t.agentId, name: agent.get(t.agentId), tokens: 0, tasks: 0 }; row.tokens += i + o; row.tasks++; byAgent.set(t.agentId, row); }
  }
  return { meetings, offices, alerts: { count: failed.length, latest: failed.length ? clean(failed[0].title, 60) || 'An untitled task' : null },
    memories: Number.isInteger(state.memories) && state.memories >= 0 ? state.memories : null,
    usage: { tokens: tokensIn + tokensOut, tokensIn, tokensOut, estimated, tasks: counted, byAgent: [...byAgent.values()].sort((a, b) => b.tokens - a.tokens || (a.name < b.name ? -1 : 1)) }, listed: tasks.length };
}

// The scenes one building shows: [{ kind, on, short, line }]. short goes on the building's sign
// while the scene is on; line is the whole sentence, for the card and for a screen reader.
// people is peopleOf(...): who works where.
export function scenesAt(building, scenes, people = []) {
  if (!scenes || !building) return [];
  const type = building.type, out = [], at = (kind) => SCENE_HOMES[kind].includes(type);
  if (at('meeting')) {
    const m = scenes.meetings;
    out.push({ kind: 'meeting', on: m.length > 0, short: m.length ? 'meeting: ' + m[0].project + (m.length > 1 ? ` and ${m.length - 1} more` : '') : null,
      line: m.length ? m.map((x) => `${listed(x.agents)} are working on ${x.project}.`).join(' ') : 'No two agents are working on the same project right now.' });
  }
  if (at('office')) {
    const o = scenes.offices;
    out.push({ kind: 'office', on: o.length > 0, short: o.length ? 'open: ' + many(o.length, 'project') : null,
      line: o.length ? 'Open tasks: ' + listed(o.map((x) => `${x.project} (${x.open})`), 4) + '.' : 'No project has an open task.' });
  }
  if (at('alert')) {
    const a = scenes.alerts;
    out.push({ kind: 'alert', on: a.count > 0, short: a.count ? many(a.count, 'failed task') : null,
      line: a.count ? `${many(a.count, 'task')} failed in the last day. The latest: “${a.latest}”.` : 'No task failed in the last day.' });
  }
  if (at('archive') && scenes.memories !== null) out.push({ kind: 'archive', on: scenes.memories > 0, short: scenes.memories ? grouped(scenes.memories) + (scenes.memories === 1 ? ' memory' : ' memories') : null, line: `${grouped(scenes.memories)} ${scenes.memories === 1 ? 'memory' : 'memories'} kept.` });
  if (at('budget')) {
    const u = scenes.usage;
    out.push({ kind: 'budget', on: u.tokens > 0, short: u.tokens ? grouped(u.tokens) + ' tokens' : null,
      line: u.tokens ? `The last ${many(scenes.listed, 'task')} used ${grouped(u.tokens)} tokens (${grouped(u.tokensIn)} in, ${grouped(u.tokensOut)} out)${u.estimated ? '. Some of these counts are estimates' : ''}.` : `No token use is recorded in the last ${many(scenes.listed, 'task')}.` });
  }
  // The board of a workplace: what each agent who works here used, in the listed tasks.
  const here = people.filter((p) => p.workId === building.id);
  if (here.length) {
    const rows = here.map((p) => scenes.usage.byAgent.find((r) => r.id === p.id) ?? { id: p.id, name: p.name, tokens: 0, tasks: 0 });
    const used = rows.filter((r) => r.tokens > 0);
    out.push({ kind: 'board', on: used.length > 0, short: null, rows,
      line: used.length ? 'On the board: ' + listed(rows.map((r) => (r.tokens ? `${r.name} ${grouped(r.tokens)} tokens in ${many(r.tasks, 'task')}` : `${r.name} nothing recorded`)), 6) + '.' : 'On the board: no token use is recorded for anyone who works here.' });
  }
  return out;
}

// ---- the map's overlays ---------------------------------------------------------------------------
// One question asked of the whole city at once, answered in colour on the map with a legend in
// words. Each is read from the same recorded state as the scenes; a building the question does
// not concern keeps its own colour.
export const OVERLAYS = Object.freeze(['none', 'projects', 'infrastructure', 'usage']);
export const OVERLAY_WORDS = Object.freeze({ none: 'No overlay', projects: 'Projects', infrastructure: 'Infrastructure', usage: 'Usage' });
const PROJECT_COLORS = Object.freeze(['#7fe9ff', '#ffd166', '#ff8fa3', '#9bf6a5', '#c9a7ff', '#ffb37a', '#8fb8ff', '#f4f1e6']);
const INFRA = Object.freeze({ quiet: ['#6f8fb3', 'Quiet'], busy: ['#5ad17a', 'Busy'], attention: ['#ffb454', 'Needs a look'], none: ['#59606b', 'No reading right now'] });
const INFRA_SOURCES = Object.freeze(['machine', 'graphics', 'inference', 'relay', 'plugins', 'lab']);
const USAGE_STEPS = Object.freeze(['#6b5a2a', '#a3842f', '#d9ae3a', '#ffd95a']);

// { kind, title, entries: Map(buildingId -> { color, line }), legend: [{ color, label }] }, or null for no overlay.
export function overlayOf(kind, { scenes = null, pulse = null, people = [], buildings = [] } = {}) {
  if (!OVERLAYS.includes(kind) || kind === 'none') return null;
  const entries = new Map(), legend = [], workOf = new Map(people.map((p) => [p.id, p.workId]));
  if (kind === 'projects') {
    const offices = scenes?.offices ?? [];
    offices.forEach((o, i) => {
      const color = PROJECT_COLORS[i % PROJECT_COLORS.length], homes = [...new Set(o.agentIds.map((a) => workOf.get(a)).filter(Boolean))];
      legend.push({ color, label: `${o.project} · ${many(o.open, 'open task')}` + (homes.length ? '' : ' · nobody on staff is on it') });
      for (const id of homes) { const had = entries.get(id); entries.set(id, had ? { color: had.color, line: had.line + ' ' + `Also ${o.project}.` } : { color, line: `Agents who work here have open tasks in ${o.project}.` }); }
    });
    if (!offices.length) legend.push({ color: null, label: scenes ? 'No project has an open task.' : 'Nothing is recorded yet.' });
    return { kind, title: 'Projects with open tasks, by where their agents work', entries, legend };
  }
  if (kind === 'infrastructure') {
    for (const b of buildings) {
      if (!INFRA_SOURCES.includes(typeOf(b.type)?.live)) continue;
      const reading = liveOf(b, pulse), state = !reading || reading.state === null ? 'none' : INFRA[reading.state] ? reading.state : 'busy';
      entries.set(b.id, { color: INFRA[state][0], line: reading ? reading.line : 'No live reading right now.' });
    }
    for (const [color, label] of Object.values(INFRA)) legend.push({ color, label });
    return { kind, title: 'This computer, model use, the relay, plugins and checks', entries, legend };
  }
  const rows = scenes?.usage.byAgent ?? [], per = new Map();
  for (const r of rows) { const id = workOf.get(r.id); if (id) per.set(id, [...(per.get(id) ?? []), r]); }
  const sums = [...per].map(([id, list]) => [id, list.reduce((n, r) => n + r.tokens, 0), list]), top = Math.max(0, ...sums.map(([, n]) => n));
  for (const [id, n, list] of sums) { const step = Math.min(3, Math.floor((n / top) * 4 - 1e-9)); entries.set(id, { color: USAGE_STEPS[Math.max(0, step)], line: `${grouped(n)} tokens: ` + listed(list.map((r) => `${r.name} ${grouped(r.tokens)}`), 5) + '.' }); }
  if (top) USAGE_STEPS.forEach((color, i) => legend.push({ color, label: i === 3 ? `Up to ${grouped(top)} tokens` : `Up to ${grouped(Math.round(top * (i + 1) / 4))}` }));
  else legend.push({ color: null, label: scenes ? `No token use is recorded in the last ${many(scenes.listed, 'task')}.` : 'Nothing is recorded yet.' });
  return { kind, title: 'Tokens the listed tasks used, by where the agents work', entries, legend };
}
