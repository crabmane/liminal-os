'use strict';
// The Station Board: five of the small station modules, fed only by what this world has recorded.
// Nothing here writes to the harness, runs anything or reads a clock of its own. What the record
// cannot answer stays unknown, and a scripted demo never counts as finished work.
const { createQuestBoard } = require('./quest-board');
const { createFocusCave } = require('./focus-cave');
const { createBlackBox } = require('./black-box');
const { createHeatmap } = require('./activity-heatmap');
const { createMallHours } = require('./mall-hours');

const DAY = 86400000;
const KINDS = Object.freeze({ check: 'A check passes', commit: 'A commit is made', task: 'A crew member finishes a task' });
const TOPICS = Object.freeze({ approvals: 'Someone needs your answer', finished: 'A task finished', trouble: 'Something failed', security: 'Security needs a look' });
// Which recorded events belong to which place. A place with no events of its own is not covered.
const PLACES = Object.freeze([
  ['crew', 'Crew floor', ['agent', 'task', 'step', 'crew', 'hr', 'office', 'department']],
  ['approvals', 'Approval desk', ['approval']],
  ['lab', 'Engineering Lab', ['check', 'git', 'project']],
  ['automation', 'Automation Plant', ['workflow']],
  ['archive', 'Memory Archive', ['memory']],
  ['plugins', 'Plugin Store', ['plugin']],
  ['relay', 'Relay Tower', ['worker']],
  ['other', 'Everything else', []],
  ['radio', 'Dream Radio', null],
]);
const PLACE_OF = new Map(PLACES.flatMap(([id, , groups]) => (groups ?? []).map((g) => [g, id])));
const PAGE = 2000, MOST_EVENTS = 20000;
const SCRIPTED = "SELECT task_id FROM events WHERE type='task.created' AND json_extract(data,'$.scripted')=1";

const namesOf = (h) => new Map(h.all('SELECT id,name FROM agents').map((r) => [r.id, r.name]));

// One recorded event as the quest board reads it, or null when no quest could be about it.
function questEvent(row, names, scripted) {
  const data = JSON.parse(row.data);
  const made = (kind, subject, verified = true) => ({ kind, subject, verified, at: row.at, ref: `event ${row.id}` });
  if (row.type === 'check.run') return data.status === 'passed' ? made('check', data.check) : null;
  if (row.type === 'git.commit') return made('commit', data.project);
  if (row.type === 'task.state') return data.status === 'done' ? made('task', names.get(row.agent_id) ?? '', !scripted.has(row.task_id)) : null;
  return null;
}

// saved: [{ id, title, kind, subject, after, done }]. `after` is the last event already looked at for an
// open quest, so an old event never finishes a new quest. Returns the same quests, moved forward.
function questBoard(h, saved) {
  const board = createQuestBoard(), at = new Map(), quests = saved.map((q) => ({ ...q }));
  const add = (q) => at.set(board.addQuest({ title: q.title, eventKind: q.kind, subject: q.subject ?? undefined }).id, q);
  for (const q of quests) if (q.done) { add(q); board.recordEvent({ kind: q.kind, verified: true, ...q.done }); }
  const waiting = quests.filter((q) => !q.done).sort((a, b) => a.after - b.after);
  if (waiting.length) {
    const names = namesOf(h), scripted = new Set(h.all(SCRIPTED).map((r) => r.task_id)), open = [...waiting];
    let last = waiting[0].after;
    for (;;) {
      const rows = h.all("SELECT id,at,type,agent_id,task_id,data FROM events WHERE id>? AND type IN ('check.run','git.commit','task.state') ORDER BY id LIMIT ?", last, PAGE);
      for (const row of rows) {
        while (waiting.length && waiting[0].after < row.id) add(waiting.shift());
        const event = questEvent(row, names, scripted);
        for (const c of event ? board.recordEvent(event).completed : [])
          at.get(c.id).done = { subject: c.evidence.subject || null, at: c.evidence.at, ref: c.evidence.ref };
        last = row.id;
      }
      if (rows.length < PAGE) break;
    }
    waiting.forEach(add);
    for (const q of open) if (!q.done) q.after = Math.max(q.after, last);
  }
  board.setBacklog(h.get("SELECT COUNT(*) AS n FROM tasks WHERE status NOT IN ('done','failed','cancelled')").n);
  const shown = new Map(board.list().map((v) => [at.get(v.id), v]));
  return { quests, view: quests.map((q) => ({ ...shown.get(q), id: q.id })), boss: board.boss() };
}

// saved: [{ goal, startedAt, after, endedAt, upTo, goalMet }]. A witness is a crew member whose model
// or tool step was recorded while the session ran. Scripted demo steps are not company.
function focusCave(h, saved) {
  const cave = createFocusCave(), names = namesOf(h);
  for (const s of saved) {
    const { id } = cave.start({ goal: s.goal, host: 'You', now: s.startedAt });
    const seen = h.all(`SELECT agent_id, MIN(at) AS at, COUNT(*) AS steps FROM events WHERE id>? AND id<=? AND at>=? AND agent_id IS NOT NULL
      AND type IN ('step.model','step.tool') AND (task_id IS NULL OR task_id NOT IN (${SCRIPTED})) GROUP BY agent_id ORDER BY at LIMIT 20`,
    s.after, s.upTo ?? Number.MAX_SAFE_INTEGER, s.startedAt);
    for (const r of seen) cave.checkIn(id, { who: names.get(r.agent_id) ?? 'A former crew member', now: r.at, note: `${r.steps} recorded step${r.steps === 1 ? '' : 's'}` });
    if (s.endedAt !== null) cave.end(id, { goalMet: s.goalMet, now: s.endedAt });
  }
  return { sessions: cave.list(), summary: cave.summary() };
}

// Checks have real exit codes. A crew member's tool step has none, so its outcome stays unknown
// to the box and the harness's own word for it stands beside it.
function blackBox(h, query, { limit = 200 } = {}) {
  const box = createBlackBox({ maxEntries: limit * 2 }), names = namesOf(h), said = new Map();
  const rows = [
    ...h.all("SELECT name,command,status,exit_code,started_at AS at FROM check_runs WHERE status<>'running' ORDER BY started_at DESC LIMIT ?", limit)
      .map((r) => ({ command: r.command, exitCode: r.exit_code, at: r.at, session: `Check ${r.name}`, said: r.status })),
    ...h.all("SELECT at,agent_id,data FROM events WHERE type='step.tool' ORDER BY id DESC LIMIT ?", limit).map((r) => {
      const d = JSON.parse(r.data);
      return { command: d.summary ? `${d.tool}: ${d.summary}` : d.tool, exitCode: null, at: r.at, session: names.get(r.agent_id) ?? 'A former crew member', said: d.outcome };
    }),
  ].sort((a, b) => a.at - b.at);
  const kept = rows.map((r) => { const e = box.record(r); said.set(e.id, r.said); return e; });
  const found = query ? box.search(query) : kept;
  const list = found.slice(-40).reverse();
  return { entries: list.map((e) => ({ ...e, command: e.command.slice(0, 400), said: said.get(e.id) })), summary: box.summary(), found: query ? found.length : null };
}

function heatmap(h, now) {
  const map = createHeatmap(), from = now - DAY;
  for (const [id, , groups] of PLACES) map.registerZone(id, { covered: groups !== null });
  const rows = h.all('SELECT type,at FROM events WHERE at>=? AND at<=? ORDER BY id DESC LIMIT ?', from, now, MOST_EVENTS);
  for (const r of rows) map.record(PLACE_OF.get(r.type.split('.')[0]) ?? 'other', r.at);
  const labels = new Map(PLACES.map(([id, label]) => [id, label]));
  return { hours: 24, capped: rows.length === MOST_EVENTS, zones: map.snapshot({ from, to: now + 1 }).zones.map((z) => ({ ...z, label: labels.get(z.zone) })) };
}

const cadence = (s) => (s.every ? `every ${s.every} minutes` : `daily at ${s.daily}`);
// Schedules are read from the same record the runner obeys. `running` is whether this app is the one
// running this world's schedules: null when another process holds them and this one cannot tell.
function hours(h, now, { running, workers }) {
  const mall = createMallHours(), extra = new Map();
  for (const w of h.all('SELECT id,name,schedule,enabled,next_run_at FROM workflows WHERE schedule IS NOT NULL ORDER BY name')) {
    const id = `workflow ${w.id}`, open = w.enabled ? running : false;
    mall.register(id, w.name);
    mall.report(id, { open, at: now, source: `Schedule, ${cadence(JSON.parse(w.schedule))}` });
    if (open) extra.set(id, w.next_run_at);
  }
  for (const w of workers.filter((x) => !x.revokedAt)) {
    const id = `worker ${w.id}`;
    mall.register(id, w.name);
    if (w.onlineSince) mall.report(id, { open: true, at: now, source: 'Relay link' });
    else if (w.lastSeenAt) mall.report(id, { open: false, at: w.lastSeenAt, source: 'Relay link' });
  }
  return mall.board(now).map((p) => ({ ...p, nextAt: extra.get(p.id) ?? null }));
}

// The post office's words for one event, or null. Names only: a notice can be read over a shoulder
// or on a locked screen, so it never carries a task's title, a tool's input or a file's name.
function letter(event, nameOf) {
  const who = nameOf(event.agentId) ?? 'A crew member', d = event.data;
  if (event.type === 'approval.requested') return { topic: 'approvals', body: `${who} is waiting for your answer.` };
  if (event.type === 'task.state' && d.status === 'done') return { topic: 'finished', body: `${who} finished a task.` };
  if (event.type === 'task.state' && d.status === 'failed') return { topic: 'trouble', body: `A task of ${who} failed.` };
  if (event.type === 'check.run' && ['failed', 'timeout', 'error'].includes(d.status)) return { topic: 'trouble', body: 'A check did not pass.' };
  if (event.type === 'workflow.run' && d.status === 'failed') return { topic: 'trouble', body: 'A workflow run failed.' };
  return null;
}

module.exports = { KINDS, TOPICS, PLACES, questBoard, focusCave, blackBox, heatmap, hours, letter };
