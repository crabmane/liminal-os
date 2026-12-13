// Agent swarms: one request handed to several Claude agents at once, each with its own role. Every
// member runs as an ordinary agent task, so the broker (autonomy levels, approvals, audit, budget)
// applies unchanged, and members run side by side up to the concurrent-task setting. When all of them
// have ended, a coordinator task (the Claude agent) combines their answers into one reply.
const ROLES = {
  researcher: {
    name: 'Researcher',
    brief: 'Find what in the project bears on the request: the relevant files, how they work, and anything that could get in the way. Read and search only; change nothing.',
  },
  implementer: {
    name: 'Implementer',
    brief: 'Make the change the request asks for, writing files as the autonomy level allows. Keep to what the request needs.',
  },
  reviewer: {
    name: 'Reviewer',
    brief: 'Look for problems the request could cause or should fix: bugs, missing cases, risky spots. Name the file and line. Read and search only; change nothing.',
  },
  tester: {
    name: 'Tester',
    brief: 'Find or write the tests that show whether the request is met, and run the project\'s tests if that is allowed. Say what passed and what failed.',
  },
};
const AGENT_TOOLS = ['fs.list', 'fs.read', 'fs.search', 'git.status', 'git.diff', 'fs.write', 'tests.run'];
const MAX_REQUEST = 4000;
const MAX_ANSWER = 3000; // of each member's answer, in the coordinator's goal
const LIVE = new Set(['queued', 'blocked', 'running', 'verifying']);
const USABLE = new Set(['done', 'waiting_approval']);
const ENDED = new Set(['done', 'failed', 'cancelled', 'interrupted', 'waiting_approval']);
const FINAL = new Set(['done', 'failed', 'cancelled', 'interrupted']);

class Swarms {
  constructor(k) {
    this.k = k;
    k.onEvent((e) => this.onEvent(e));
  }

  get db() { return this.k.db; }

  // One agent row per role, created the first time a swarm runs, so each member has its own figure.
  ensureAgents() {
    for (const [key, r] of Object.entries(ROLES)) {
      this.db.prepare(`INSERT INTO agents (name, role, description, provider, model, tools) VALUES (?, ?, ?, 'anthropic', NULL, ?)
        ON CONFLICT(name) DO UPDATE SET role = excluded.role, description = excluded.description`)
        .run(r.name, `Swarm ${key} (Claude)`, r.brief, JSON.stringify(AGENT_TOOLS));
    }
  }

  start({ projectId, request, roles }) {
    const text = String(request ?? '').trim();
    if (!text || text.length > MAX_REQUEST) throw new Error(`Describe what the swarm should do (up to ${MAX_REQUEST} characters).`);
    const picked = [...new Set(Array.isArray(roles) ? roles : [])];
    if (picked.length < 2 || picked.some((r) => !ROLES[r])) throw new Error(`Pick at least two roles: ${Object.keys(ROLES).join(', ')}.`);
    const project = this.k.getProject(projectId);
    if (project.missing) throw new Error(`The folder of ${project.name} is missing.`);
    this.ensureAgents();
    const id = Number(this.db.prepare("INSERT INTO swarms (project_id, request, status, created_at) VALUES (?, ?, 'running', ?)")
      .run(projectId, text, Date.now()).lastInsertRowid);
    const members = [];
    for (const role of picked) {
      const t = this.k.tasks.create({ kind: 'agent', projectId, options: { goal: this.memberGoal(role, picked, text), swarmId: id, swarmRole: role, title: `${ROLES[role].name}: ${text}` } });
      members.push({ role, taskId: t.id });
      this.db.prepare('UPDATE swarms SET members = ? WHERE id = ?').run(JSON.stringify(members), id);
    }
    this.k.emit('swarm.updated', { projectId, swarmId: id });
    return this.get(id);
  }

  memberGoal(role, roles, request) {
    const others = roles.filter((r) => r !== role).map((r) => ROLES[r].name.toLowerCase()).join(', ');
    return `You are the ${ROLES[role].name.toLowerCase()} in a swarm of ${roles.length} Claude agents working on one request at the same time (the others: ${others}). ${ROLES[role].brief} `
      + `Do only your part. A coordinator will combine everyone's answers, so end with a short, factual summary of what you found or did.\n\nThe request:\n${request}`;
  }

  coordinatorGoal(s, tasks) {
    const parts = tasks.map((t) => {
      const head = `--- ${ROLES[t.options.swarmRole].name} (${t.status.replace('_', ' ')}${t.result?.pendingApprovals?.length ? `; changes waiting for approval ${t.result.pendingApprovals.map((a) => `#${a}`).join(', ')}` : ''}) ---`;
      const body = USABLE.has(t.status) ? String(t.result?.answer || '(no answer)') : `It did not finish: ${t.error ?? t.status}`;
      return `${head}\n${body.length > MAX_ANSWER ? `${body.slice(0, MAX_ANSWER)}… (cut)` : body}`;
    });
    return `You coordinate a swarm of Claude agents that worked on one request at the same time. Combine their answers into one reply for the user: what was found, what was changed, what still needs the user (such as changes waiting for approval), and where the agents disagree. Where they disagree, check the project before you say who is right. Do not redo their work.\n\nThe request:\n${s.request}\n\n${parts.join('\n\n')}`;
  }

  onEvent(e) {
    if (!e.type.startsWith('task.') || !ENDED.has(e.type.slice(5))) return;
    const t = this.k.tasks.get(e.taskId);
    if (Number.isInteger(t.options.swarmId)) this.advance(t.options.swarmId);
  }

  advance(id) {
    const s = this.row(id);
    if (!s) return;
    if (s.status === 'running') {
      const tasks = JSON.parse(s.members).map((m) => this.k.tasks.get(m.taskId));
      if (tasks.some((t) => LIVE.has(t.status))) return this.k.emit('swarm.updated', { projectId: s.project_id, swarmId: id });
      if (!tasks.some((t) => USABLE.has(t.status))) {
        return this.finish(s, 'failed', { error: `No agent finished: ${tasks.map((t) => `${ROLES[t.options.swarmRole].name} ${t.status}`).join(', ')}.` });
      }
      const c = this.k.tasks.create({ kind: 'agent', projectId: s.project_id, options: { goal: this.coordinatorGoal(s, tasks), swarmId: id, swarmRole: 'coordinator', title: `Combine: ${s.request}` } });
      this.db.prepare("UPDATE swarms SET status = 'combining', coordinator_task_id = ? WHERE id = ?").run(c.id, id);
      return this.k.emit('swarm.updated', { projectId: s.project_id, swarmId: id });
    }
    if (s.status === 'combining') {
      const c = this.k.tasks.get(s.coordinator_task_id);
      if (LIVE.has(c.status)) return;
      if (USABLE.has(c.status)) return this.finish(s, 'done', { answer: String(c.result?.answer || '(no answer)') });
      return this.finish(s, c.status === 'cancelled' || c.status === 'interrupted' ? c.status : 'failed', { error: `The coordinator did not finish: ${c.error ?? c.status}` });
    }
    this.k.emit('swarm.updated', { projectId: s.project_id, swarmId: id }); // e.g. an approval decided after the swarm ended
  }

  finish(s, status, { answer = null, error = null }) {
    this.db.prepare('UPDATE swarms SET status = ?, answer = ?, error = ?, finished_at = ? WHERE id = ?').run(status, answer, error, Date.now(), s.id);
    this.k.emit('swarm.updated', { projectId: s.project_id, swarmId: s.id, status });
  }

  // Stops every agent of the swarm that has not ended, and cancels the changes they left waiting.
  cancel(id) {
    const s = this.row(id);
    if (!s) throw new Error(`No swarm with id ${id}`);
    if (FINAL.has(s.status)) throw new Error(`Swarm #${id} is already ${s.status}.`);
    this.finish(s, 'cancelled', {});
    const ids = [...JSON.parse(s.members).map((m) => m.taskId), ...(s.coordinator_task_id ? [s.coordinator_task_id] : [])];
    for (const tid of ids) {
      const st = this.k.tasks.get(tid).status;
      if (LIVE.has(st) || st === 'waiting_approval') this.k.tasks.cancel(tid);
    }
    return true;
  }

  roles() { return Object.entries(ROLES).map(([key, r]) => ({ key, name: r.name, brief: r.brief })); }

  row(id) { return this.db.prepare('SELECT * FROM swarms WHERE id = ?').get(id); }

  // What a member is doing right now: its last tool and the path or search term, never file contents.
  view(t, role) {
    let doing = null;
    if (t.status === 'running') {
      const l = this.db.prepare('SELECT tool, args FROM execution_logs WHERE task_id = ? ORDER BY id DESC LIMIT 1').get(t.id);
      let a = {};
      try { a = JSON.parse(l?.args ?? '{}') ?? {}; } catch { /* unreadable args */ }
      if (l) doing = `${l.tool} ${String(a.path ?? a.query ?? '').slice(0, 80)}`.trim();
    }
    return { role, name: role === 'coordinator' ? 'Coordinator (Claude)' : ROLES[role].name, taskId: t.id, status: t.status, doing, answer: t.result?.answer ?? null, error: t.error, pendingApprovals: t.result?.pendingApprovals ?? [] };
  }

  get(id) {
    const s = this.row(id);
    if (!s) throw new Error(`No swarm with id ${id}`);
    const members = JSON.parse(s.members).map((m) => this.view(this.k.tasks.get(m.taskId), m.role));
    const coordinator = s.coordinator_task_id ? this.view(this.k.tasks.get(s.coordinator_task_id), 'coordinator') : null;
    return { id: s.id, projectId: s.project_id, request: s.request, status: s.status, answer: s.answer, error: s.error, createdAt: s.created_at, finishedAt: s.finished_at, members, coordinator };
  }

  list(projectId = null) {
    const rows = this.db.prepare(`SELECT id FROM swarms ${projectId == null ? '' : 'WHERE project_id = ?'} ORDER BY id DESC LIMIT 20`).all(...(projectId == null ? [] : [projectId]));
    return rows.map((r) => this.get(r.id));
  }
}

module.exports = { Swarms, ROLES, MAX_REQUEST };
