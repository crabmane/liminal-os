// Unified calendar (spec §83): real, time-stamped records only. Categories with no source in this app
// (personal and public calendar events) are absent rather than invented. Weather comes from ./weather.
// Read-only: conflicts are reported, never resolved by moving anything.
const { nextRun } = require('./schedule');

const DAY = 86400e3;
const MAX_SPAN = 400 * DAY;
const MAX_PER_GOAL = 100; // occurrences of one repeating goal in a window
const OVERLAP = 30 * 60e3; // two scheduled runs on one project closer than this compete for its folder
const CATEGORIES = { milestone: 'Project milestones', workflow: 'Workflows', agent: 'Agent runs', maintenance: 'App maintenance', weather: 'Weather', alert: 'Weather alerts' };

function calendarEvents(k, { from, to, now = Date.now() }) {
  if (!Number.isInteger(from) || !Number.isInteger(to) || to <= from) throw new Error('Calendar range must be two times, the end after the start.');
  if (to - from > MAX_SPAN) throw new Error('Calendar range must be at most 400 days.');
  const names = new Map(k.listProjects().map((p) => [p.id, p.name]));
  const inRange = (t) => t != null && t >= from && t < to;
  const events = [], truncated = [];
  const add = (e) => events.push({ privacy: 'local', projectName: names.get(e.projectId) ?? null, ...e });

  const goals = k.goals.list();
  for (const g of goals) {
    if (inRange(g.deadline)) add({ id: `deadline-${g.id}`, at: g.deadline, kind: 'milestone', title: `Deadline: ${g.title}`, status: g.status === 'done' ? 'met' : g.deadline < now ? 'missed' : 'due', projectId: g.project_id, goalId: g.id });
    for (const h of g.history) if (h.entry === 'Success criteria verified' && inRange(h.at)) add({ id: `verified-${g.id}-${h.at}`, at: h.at, kind: 'milestone', title: `Goal verified: ${g.title}`, status: 'done', projectId: g.project_id, goalId: g.id });
    if (g.schedule && g.next_run_at != null && g.status !== 'cancelled') {
      let t = g.next_run_at, n = 0; // only future runs are scheduled; past ones appear as agent runs if they happened
      for (let guard = 0; t < from && guard < 20000; guard++) t = nextRun(g.schedule, t);
      while (t < to && n < MAX_PER_GOAL) {
        add({ id: `run-${g.id}-${t}`, at: t, kind: 'workflow', title: `Scheduled run: ${g.title}`, status: 'scheduled', projectId: g.project_id, goalId: g.id, deadline: g.deadline, goalStatus: g.status });
        t = nextRun(g.schedule, t); n++;
      }
      if (t < to) truncated.push({ goalId: g.id, title: g.title, shown: MAX_PER_GOAL });
    }
  }

  for (const t of k.db.prepare(`SELECT id, title, status, kind, project_id, started_at, finished_at FROM tasks
    WHERE started_at >= ? AND started_at < ? ORDER BY started_at LIMIT 500`).all(from, to)) {
    add({ id: `task-${t.id}`, at: t.started_at, end: t.finished_at ?? null, kind: 'agent', title: t.title, status: t.status, projectId: t.project_id, taskId: t.id });
  }
  for (const b of k.backups.list()) if (inRange(b.createdAt)) add({ id: `backup-${b.name}`, at: b.createdAt, kind: 'maintenance', title: `Backup ${b.name}`, status: 'done', projectId: null });

  for (const w of k.weather.events(from, to)) add(w);
  events.sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
  const wc = k.getSetting('weatherCache');
  const weather = { place: k.getSetting('weatherPlace')?.name ?? null, fetchedAt: wc?.fetchedAt ?? null, error: wc?.error ?? null, current: wc?.current ?? null,
    units: k.weather.units(), official: k.weather.activeOfficial(), officialError: wc?.officialError ?? null };
  return { from, to, events, conflicts: findConflicts(events), truncated, categories: CATEGORIES, weather };
}

// Reported for the user to decide; nothing is rescheduled. A clash that repeats with the schedule is one
// entry: `at` is its first occurrence, `count` how many times it happens in the range, `ids` every run involved.
function findConflicts(events) {
  const found = new Map();
  const note = (key, kind, at, ids, text) => {
    const c = found.get(key);
    if (c) { c.count++; c.ids.push(...ids); } else found.set(key, { kind, at, count: 1, ids: [...ids], text });
  };
  const name = (r) => r.title.replace('Scheduled run: ', '');
  const runs = events.filter((e) => e.kind === 'workflow');
  const byProject = new Map();
  for (const r of runs) byProject.set(r.projectId, [...(byProject.get(r.projectId) ?? []), r]);
  for (const list of byProject.values()) {
    for (let i = 1; i < list.length; i++) {
      const a = list[i - 1], b = list[i];
      if (a.goalId !== b.goalId && b.at - a.at < OVERLAP) note(`overlap-${a.goalId}-${b.goalId}`, 'overlap', b.at, [a.id, b.id], `"${name(a)}" and "${name(b)}" run within 30 minutes on ${a.projectName ?? 'the same project'}`);
    }
  }
  for (const r of runs) {
    if (r.deadline && r.at > r.deadline && r.goalStatus !== 'done') note(`late-${r.goalId}`, 'after-deadline', r.at, [r.id], `"${name(r)}" is scheduled after its deadline`);
  }
  return [...found.values()].sort((a, b) => a.at - b.at);
}

module.exports = { calendarEvents, findConflicts, CATEGORIES };
