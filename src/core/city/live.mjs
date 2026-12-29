// What the city shows of the app's real activity. Pure: the app's recorded state goes in, plain
// numbers and sentences come out. Nothing here invents activity. A value the state does not carry
// is null and is shown as "no reading"; a building with no live source keeps its scenery windows
// and says so.
import { typeOf } from './types.mjs';

const BUSY = Object.freeze(['planning', 'working', 'tool', 'collaborating', 'testing']);
const DONE = Object.freeze(['done', 'failed', 'cancelled']);
const count = (v) => (Array.isArray(v) ? v.length : Number.isInteger(v) && v >= 0 ? v : null);
const list = (v) => (Array.isArray(v) ? v : []);
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

// The app's state as the city reads it. state is the window's harnessState answer, machine its
// serverRoom answer; either may be null (not loaded, refused, another world).
export function pulseOf(state, machine = null) {
  if (!state || typeof state !== 'object') return null;
  const agents = list(state.agents), tasks = list(state.tasks);
  const by = (states) => agents.filter((a) => states.includes(a.state)).length;
  const sys = machine?.system ?? null, load = Array.isArray(sys?.load) ? num(sys.load[0]) : null, cpus = num(sys?.cpus);
  return {
    agents: { total: agents.length, working: by(BUSY), review: by(['approval']), held: by(['blocked', 'failed', 'dependencies']), scripted: agents.filter((a) => a.scripted).length },
    tasks: { open: tasks.filter((t) => !DONE.includes(t.status)).length, done: tasks.filter((t) => t.status === 'done').length, listed: tasks.length },
    approvals: (count(state.approvals) ?? 0) + (count(state.automation?.approvals) ?? 0) + (count(state.proposals) ?? 0),
    projects: count(state.projects), departments: count(state.departments), memories: count(state.memories),
    plugins: state.plugins ? { installed: count(state.plugins.installed), enabled: count(state.plugins.enabled), running: count(state.plugins.running) } : null,
    lab: state.lab ? { repos: count(state.lab.repos), checks: count(state.lab.checks), running: count(state.lab.running) } : null,
    workers: Array.isArray(state.workers) ? { enrolled: state.workers.length, online: state.workers.filter((w) => w.online).length } : null,
    relay: state.relay ? { listening: !!state.relay.listening } : null,
    machine: sys ? { cpus, load, loadShare: load !== null && cpus ? Math.min(1, load / cpus) : null,
      memoryShare: num(sys.totalMB) && num(sys.freeMB) !== null ? Math.min(1, Math.max(0, 1 - sys.freeMB / sys.totalMB)) : null,
      totalMB: num(sys.totalMB), appMB: num(machine.app?.memoryMB), uptimeHours: num(sys.uptimeHours), measuredAt: typeof machine.measuredAt === 'string' ? machine.measuredAt : null } : null,
  };
}
const many = (n, one, more = one + 's') => `${n} ${n === 1 ? one : more}`;
const R = (label, value, unit = '') => ({ label, value, unit });
// A reading of each source: { share, state, line, readings } or null when the pulse lacks it.
// share is the part of the building's windows that are lit, from 0 to 1.
const SOURCES = Object.freeze({
  agents(p) {
    const a = p.agents;
    if (!a.total) return { share: 0.02, state: 'quiet', line: 'No agent is on staff.', readings: [R('Agents', 0)] };
    return { share: 0.06 + 0.7 * a.working / a.total, state: a.held ? 'held' : a.working ? 'busy' : 'quiet',
      line: `${a.working} of ${many(a.total, 'agent')} working` + (a.review ? `, ${a.review} waiting for you` : '') + (a.held ? `, ${a.held} held` : '') + '.',
      readings: [R('Agents', a.total), R('Working', a.working), R('Waiting for you', a.review), R('Held', a.held)] };
  },
  tasks(p) {
    const t = p.tasks, a = p.agents;
    return { share: Math.min(0.8, 0.05 + 0.1 * t.open + (a.total ? 0.3 * a.working / a.total : 0)), state: p.approvals ? 'attention' : t.open ? 'busy' : 'quiet',
      line: `${many(t.open, 'open task')}, ${many(p.approvals, 'approval')} waiting for you.`, readings: [R('Open tasks', t.open), R('Approvals waiting', p.approvals), R('Agents working', a.working)] };
  },
  approvals(p) {
    return { share: p.approvals ? Math.min(0.9, 0.3 + 0.15 * p.approvals) : 0.04, state: p.approvals ? 'attention' : 'quiet',
      line: p.approvals ? `${many(p.approvals, 'approval')} waiting for you.` : 'Nothing is waiting for you.', readings: [R('Approvals waiting', p.approvals)] };
  },
  memory(p) {
    if (p.memories === null) return null;
    return { share: Math.min(0.6, 0.04 + p.memories / 400), state: 'quiet', line: `${many(p.memories, 'memory', 'memories')} kept.`, readings: [R('Memories', p.memories)] };
  },
  projects(p) {
    if (p.projects === null) return null;
    return { share: Math.min(0.6, 0.05 + 0.08 * p.projects), state: p.tasks.open ? 'busy' : 'quiet', line: `${many(p.projects, 'project')}, ${many(p.tasks.open, 'open task')}.`, readings: [R('Projects', p.projects), R('Open tasks', p.tasks.open)] };
  },
  lab(p) {
    if (!p.lab) return null;
    return { share: Math.min(0.8, 0.05 + 0.25 * (p.lab.running ?? 0) + 0.02 * (p.lab.repos ?? 0)), state: p.lab.running ? 'busy' : 'quiet',
      line: `${many(p.lab.running ?? 0, 'check')} running, ${many(p.lab.repos ?? 0, 'repository', 'repositories')} linked.`, readings: [R('Checks running', p.lab.running), R('Checks recorded', p.lab.checks), R('Repositories', p.lab.repos)] };
  },
  plugins(p) {
    if (!p.plugins) return null;
    return { share: Math.min(0.7, 0.06 + 0.08 * (p.plugins.enabled ?? 0)), state: p.plugins.running ? 'busy' : 'quiet',
      line: `${many(p.plugins.installed ?? 0, 'plugin')} installed, ${p.plugins.enabled ?? 0} switched on.`, readings: [R('Plugins installed', p.plugins.installed), R('Switched on', p.plugins.enabled), R('Running now', p.plugins.running)] };
  },
  relay(p) {
    if (!p.workers) return null;
    return { share: p.workers.enrolled ? 0.08 + 0.6 * p.workers.online / p.workers.enrolled : 0.03, state: p.workers.online ? 'busy' : 'quiet',
      line: p.workers.enrolled ? `${p.workers.online} of ${many(p.workers.enrolled, 'worker machine')} online.` : 'No worker machine is enrolled.' + (p.relay?.listening ? ' The relay is listening.' : ''),
      readings: [R('Worker machines', p.workers.enrolled), R('Online', p.workers.online)] };
  },
  machine(p) {
    const m = p.machine;
    if (!m) return null;
    const pct = (v) => (v === null ? null : Math.round(v * 100));
    return { share: m.loadShare !== null ? 0.08 + 0.8 * m.loadShare : m.memoryShare !== null ? 0.08 + 0.5 * m.memoryShare : null, state: m.loadShare !== null && m.loadShare > 0.85 ? 'attention' : 'busy',
      line: [m.loadShare !== null ? `Processor load ${pct(m.loadShare)}%` : 'Processor load is not reported on this system', m.memoryShare !== null ? `memory ${pct(m.memoryShare)}% in use` : null, m.appMB !== null ? `this app ${m.appMB} MB` : null].filter(Boolean).join(', ') + '.',
      readings: [R('Processor load', pct(m.loadShare), '%'), R('Memory in use', pct(m.memoryShare), '%'), R('Memory of this app', m.appMB, 'MB'), R('Processor cores', m.cpus), R('Up for', m.uptimeHours, 'hours')] };
  },
});
export const LIVE_SOURCES = Object.freeze(Object.keys(SOURCES));
// What one building shows right now: null when its type has no live source or nothing is known,
// which the view words as "No live reading" and draws with scenery windows.
export function liveOf(building, pulse) {
  const source = typeOf(building.type)?.live;
  if (!pulse || !source || !Object.hasOwn(SOURCES, source)) return null;
  const made = SOURCES[source](pulse);
  if (!made) return null;
  return { source, state: made.state, share: made.share === null ? null : Math.round(Math.min(1, Math.max(0, made.share)) * 100) / 100, line: made.line, readings: made.readings.filter((r) => r.value !== null) };
}
// A short text that changes exactly when what the city draws from the pulse changes.
export function pulseKey(pulse) {
  if (!pulse) return '';
  const m = pulse.machine;
  return JSON.stringify([pulse.agents, pulse.tasks, pulse.approvals, pulse.projects, pulse.memories, pulse.plugins, pulse.lab, pulse.workers, m ? [Math.round((m.loadShare ?? 0) * 10), Math.round((m.memoryShare ?? 0) * 10)] : null]);
}
