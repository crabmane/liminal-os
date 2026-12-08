// Agent and task lifecycle, plus the first agent workflow (Project Inspector).
// States: queued → running → verifying → done | failed | cancelled | interrupted,
// with waiting_approval when a step needs the user's yes.
const INSPECTOR = {
  name: 'Inspector',
  role: 'Project Inspector',
  description: 'Reads a project (file list, manifest, README, git status) and writes a short factual report. Rule-based: it uses no AI model, so every statement comes straight from a recorded tool result.',
  provider: 'none (rule-based, no AI model)',
  tools: ['fs.list', 'fs.read', 'git.status', 'fs.write'],
};
const { AGENT, runAgent } = require('./agent');
const { runAgentCli } = require('./claudecode');
const { ROLES } = require('./swarm');
const FINAL = new Set(['done', 'failed', 'cancelled', 'interrupted', 'skipped']); // skipped: a goal step whose condition was false
const REPORT_FILE = 'LIMINAL_REPORT.md';

class Cancelled extends Error {}

class Tasks {
  constructor(kernel) {
    this.k = kernel;
    this.cancelRequested = new Set();
    this.running = new Set();
    this.seedAgents();
    kernel.onEvent((e) => { if (e.type === 'approval.decided' && e.taskId) this.onApproval(e); });
  }

  get db() { return this.k.db; }

  seedAgents() {
    for (const a of [INSPECTOR, AGENT]) {
      this.db.prepare(`INSERT INTO agents (name, role, description, provider, model, tools) VALUES (?, ?, ?, ?, NULL, ?)
        ON CONFLICT(name) DO UPDATE SET role = excluded.role, description = excluded.description, provider = excluded.provider, tools = excluded.tools`)
        .run(a.name, a.role, a.description, a.provider, JSON.stringify(a.tools));
    }
  }

  listAgents() {
    return this.db.prepare('SELECT * FROM agents ORDER BY id').all().map((a) => ({ ...a, tools: JSON.parse(a.tools) }));
  }

  // Tasks that were mid-run when the app last closed are marked interrupted, never silently resumed.
  recover() {
    const stuck = this.db.prepare("SELECT id, project_id, agent_id FROM tasks WHERE status IN ('running','verifying')").all();
    for (const t of stuck) {
      this.db.prepare("UPDATE tasks SET status = 'interrupted', error = 'The app closed while this task was running.', finished_at = ? WHERE id = ?").run(Date.now(), t.id);
      this.k.emit('task.interrupted', { taskId: t.id, projectId: t.project_id, agentId: t.agent_id });
    }
    this.db.prepare("UPDATE agents SET status = 'idle'").run();
  }

  // goalId / dependsOn are set by the goals engine; a task whose dependencies are not all done
  // starts as 'blocked' and is released when they are.
  create({ kind, projectId, options = {}, goalId = null, dependsOn = [] }) {
    let opts, title, agentName;
    const project = this.k.getProject(projectId);
    if (kind === 'inspect') {
      opts = { saveReport: options.saveReport === true };
      title = `Inspect ${project.name}`;
      agentName = INSPECTOR.name;
    } else if (kind === 'agent') {
      const goal = typeof options.goal === 'string' ? options.goal.trim() : '';
      const chatId = Number.isInteger(options.chatId) ? options.chatId : null;
      const swarmId = Number.isInteger(options.swarmId) ? options.swarmId : null;
      // a chat turn carries the conversation so far; a swarm's coordinator carries its members' answers
      const max = goalId ? 8000 : chatId ? 24000 : swarmId ? 16000 : 2000;
      if (!goal || goal.length > max) throw new Error(`Give the agent a goal (up to ${max} characters).`);
      opts = { goal, ...(goalId ? { purpose: options.purpose ?? 'step' } : {}), ...(chatId ? { chatId } : {}), ...(swarmId ? { swarmId, swarmRole: String(options.swarmRole) } : {}) };
      const shown = (chatId || swarmId) && options.title ? String(options.title) : goal;
      title = goalId && options.title ? String(options.title).slice(0, 200) : `${project.name}: ${shown.length > 60 ? shown.slice(0, 57) + '…' : shown}`;
      agentName = swarmId && ROLES[options.swarmRole] ? ROLES[options.swarmRole].name : AGENT.name; // the coordinator is Claude itself
    } else throw new Error(`Unknown task kind: ${kind}`);
    const deps = dependsOn.map((d) => this.get(d));
    const status = deps.every((d) => d.status === 'done') ? 'queued' : 'blocked';
    const agent = this.db.prepare('SELECT id FROM agents WHERE name = ?').get(agentName);
    const { lastInsertRowid } = this.db.prepare(`INSERT INTO tasks (kind, title, project_id, agent_id, options, status, created_at, goal_id, depends_on)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(kind, title, projectId, agent.id, JSON.stringify(opts), status, Date.now(), goalId, JSON.stringify(deps.map((d) => d.id)));
    const id = Number(lastInsertRowid);
    this.k.emit('task.created', { taskId: id, projectId, agentId: agent.id, kind, goalId });
    this.schedule();
    return this.get(id);
  }

  release(id) {
    if (this.get(id).status !== 'blocked') return;
    this.setStatus(id, 'queued');
    this.schedule();
  }

  get(id) {
    const t = this.db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
    if (!t) throw new Error(`No task with id ${id}`);
    return parseTask(t);
  }

  list(limit = 100) {
    return this.db.prepare(`SELECT t.*, p.name AS project_name, a.name AS agent_name FROM tasks t
      LEFT JOIN projects p ON p.id = t.project_id LEFT JOIN agents a ON a.id = t.agent_id ORDER BY t.id DESC LIMIT ?`).all(limit)
      .map(parseTask);
  }

  setStatus(id, status, fields = {}) {
    const t = this.get(id);
    const sets = ['status = ?'], vals = [status];
    for (const [k, v] of Object.entries(fields)) { sets.push(`${k} = ?`); vals.push(v); }
    if (status === 'running' && !t.started_at) { sets.push('started_at = ?'); vals.push(Date.now()); }
    if (FINAL.has(status)) { sets.push('finished_at = ?'); vals.push(Date.now()); }
    this.db.prepare(`UPDATE tasks SET ${sets.join(', ')} WHERE id = ?`).run(...vals, id);
    this.k.emit(`task.${status}`, { taskId: id, projectId: t.project_id, agentId: t.agent_id });
    if (FINAL.has(status) && t.goal_id) this.k.goals.onTaskFinished(this.get(id));
  }

  setAgent(agentId, status) {
    this.db.prepare('UPDATE agents SET status = ?, last_activity_at = ? WHERE id = ?').run(status, Date.now(), agentId);
    this.k.emit('agent.status', { agentId, status });
  }

  cancel(id) {
    const t = this.get(id);
    if (t.status === 'queued' || t.status === 'blocked') this.setStatus(id, 'cancelled');
    else if (t.status === 'running' || t.status === 'verifying') this.cancelRequested.add(id);
    else if (t.status === 'waiting_approval') {
      for (const a of this.db.prepare("SELECT id FROM approvals WHERE task_id = ? AND status = 'pending'").all(id)) {
        this.db.prepare("UPDATE approvals SET status = 'cancelled', decided_at = ? WHERE id = ?").run(Date.now(), a.id);
      }
      this.setStatus(id, 'cancelled');
    } else throw new Error(`Task #${id} is already ${t.status}.`);
  }

  // Starts queued tasks up to the concurrency limit. A failing task never takes others down.
  schedule() {
    const max = this.k.getSetting('maxConcurrentTasks');
    while (this.running.size < max) {
      const next = this.db.prepare("SELECT id FROM tasks WHERE status = 'queued' ORDER BY id LIMIT 1").get();
      if (!next) break;
      this.running.add(next.id);
      this.setStatus(next.id, 'running');
      this.whenIdle = this.run(next.id).finally(() => { this.running.delete(next.id); this.schedule(); });
    }
  }

  // Resolves when nothing is running (for tests and orderly shutdown).
  async drain() {
    while (this.running.size) await this.whenIdle;
  }

  async run(id) {
    const task = this.get(id);
    this.setAgent(task.agent_id, 'working');
    try {
      const outcome = task.kind === 'agent'
        ? await (this.k.getSetting('provider') === 'claude-code' ? runAgentCli : runAgent)(this, task, () => this.checkCancel(id))
        : await this.inspect(task);
      this.setStatus(id, outcome.status, { result: JSON.stringify(outcome.result) });
    } catch (err) {
      if (err instanceof Cancelled) this.setStatus(id, 'cancelled');
      else this.setStatus(id, 'failed', { error: String(err.message || err).slice(0, 1000) });
    } finally {
      this.cancelRequested.delete(id);
      this.setAgent(task.agent_id, 'idle');
    }
  }

  checkCancel(id) { if (this.cancelRequested.has(id)) throw new Cancelled(); }

  // OBSERVE → PLAN → ACT → VERIFY → LEARN. Every fact in the report comes from a tool result.
  async inspect(task) {
    const ctx = { projectId: task.project_id, agentId: task.agent_id, taskId: task.id };
    const call = async (tool, args) => {
      this.checkCancel(task.id);
      const r = await this.k.broker.invoke(ctx, tool, args);
      if (!r.ok) throw new Error(`${tool} unexpectedly needs approval`);
      return r.result;
    };
    const project = this.k.getProject(task.project_id);

    // OBSERVE
    const entries = await call('fs.list', { path: '.' });
    const names = new Set(entries.map((e) => e.name));
    const pkg = names.has('package.json') ? await call('fs.read', { path: 'package.json' }) : null;
    const readmeName = entries.find((e) => e.type === 'file' && /^readme(\.md|\.txt)?$/i.test(e.name))?.name;
    const readme = readmeName ? await call('fs.read', { path: readmeName }) : null;
    const git = await call('git.status', {});
    this.k.emit('task.step', { ...ctx, step: 'observe', calls: 2 + (pkg ? 1 : 0) + (readme ? 1 : 0) });

    // PLAN / ACT: turn observations into findings.
    const stack = [];
    let pkgInfo = null;
    if (pkg) {
      try {
        const j = JSON.parse(pkg.text);
        pkgInfo = { name: j.name ?? null, scripts: Object.keys(j.scripts ?? {}), dependencies: Object.keys({ ...j.dependencies, ...j.devDependencies }).length };
        stack.push('Node.js');
      } catch { pkgInfo = { error: 'package.json is not valid JSON' }; }
    }
    const markers = [['pyproject.toml', 'Python'], ['requirements.txt', 'Python'], ['Cargo.toml', 'Rust'], ['go.mod', 'Go'], ['pom.xml', 'Java'], ['build.gradle', 'Java/Kotlin'], ['project.godot', 'Godot']];
    for (const [file, label] of markers) if (names.has(file) && !stack.includes(label)) stack.push(label);
    if (entries.some((e) => /\.(sln|csproj)$/i.test(e.name))) stack.push('.NET');
    const heading = readme?.text.split(/\r?\n/).find((l) => l.trim())?.replace(/^#+\s*/, '').trim() ?? null;
    const report = {
      project: project.name,
      path: project.path,
      inspectedAt: new Date().toISOString(),
      topLevel: { folders: entries.filter((e) => e.type === 'dir').length, files: entries.filter((e) => e.type === 'file').length },
      stack,
      package: pkgInfo,
      readme: readmeName ? { file: readmeName, firstLine: heading } : null,
      git,
    };

    // VERIFY: every tool call of this task must be in the audit trail and have succeeded.
    this.setStatus(task.id, 'verifying');
    this.checkCancel(task.id);
    const audit = this.k.broker.listAudit({ taskId: task.id });
    const failed = audit.filter((r) => r.outcome !== 'ok');
    if (!audit.length || failed.length) throw new Error(`Verification failed: ${failed.length} of ${audit.length} tool calls did not succeed.`);
    report.evidence = audit.map((r) => `#${r.id} ${r.tool} ${r.outcome}`);

    // LEARN
    this.db.prepare('UPDATE projects SET last_inspected_at = ? WHERE id = ?').run(Date.now(), project.id);

    if (!task.options.saveReport) return { status: 'done', result: { report, saved: false } };
    const r = await this.k.broker.invoke(ctx, 'fs.write', { path: REPORT_FILE, content: toMarkdown(report) });
    if (r.pending) return { status: 'waiting_approval', result: { report, saved: 'pending', approvalId: r.approvalId } };
    return { status: 'done', result: { report, saved: true, file: r.result.path } };
  }

  // A waiting task finishes once none of its approvals are still pending.
  onApproval(e) {
    const t = this.get(e.taskId);
    if (t.status !== 'waiting_approval') return;
    const result = { ...t.result };
    if (t.kind === 'inspect') {
      result.saved = !!(e.data.approved && e.data.result);
      result.file = e.data.result?.path;
      if (e.data.error) result.saveError = e.data.error;
    } else {
      result.decisions = [...(result.decisions ?? []), { approvalId: e.data.approvalId, approved: e.data.approved, ...(e.data.error ? { error: e.data.error } : {}) }];
    }
    const stillPending = this.db.prepare("SELECT 1 FROM approvals WHERE task_id = ? AND status = 'pending'").get(t.id);
    if (stillPending) this.db.prepare('UPDATE tasks SET result = ? WHERE id = ?').run(JSON.stringify(result), t.id);
    else this.setStatus(t.id, 'done', { result: JSON.stringify(result) });
  }
}

function parseTask(t) {
  return { ...t, options: JSON.parse(t.options), result: t.result ? JSON.parse(t.result) : null, depends_on: JSON.parse(t.depends_on ?? '[]') };
}

function toMarkdown(r) {
  const lines = [
    `# ${r.project} — inspection report`,
    '',
    `Written by LIMINAL OS (Inspector agent, rule-based) on ${r.inspectedAt}.`,
    '',
    `- Top level: ${r.topLevel.folders} folders, ${r.topLevel.files} files`,
    `- Stack detected: ${r.stack.length ? r.stack.join(', ') : 'none recognised'}`,
  ];
  if (r.package && !r.package.error) lines.push(`- package.json: ${r.package.dependencies} dependencies; scripts: ${r.package.scripts.join(', ') || 'none'}`);
  if (r.readme) lines.push(`- README (${r.readme.file}): ${r.readme.firstLine ?? '(empty)'}`);
  lines.push(r.git.isRepo ? `- Git: branch ${r.git.branch || '(unknown)'}, ${r.git.changed} changed files` : '- Git: not a repository');
  lines.push('', 'Evidence (audit log entries):', ...r.evidence.map((e) => `- ${e}`), '');
  return lines.join('\n');
}

module.exports = { Tasks, INSPECTOR, AGENT, REPORT_FILE, toMarkdown };
