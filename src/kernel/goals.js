// Goals (spec §7): a goal is planned into a graph of agent tasks. Steps start only when the steps
// they depend on are done; steps with the same dependencies may run in parallel. When every step is
// done, a separate verify task checks the success criteria with tools. The goal is done only if that
// check says the criteria are met AND it is backed by at least one successful tool call: an agent's
// word alone never completes a goal.
const STATUSES = ['draft', 'planning', 'active', 'verifying', 'done', 'blocked', 'cancelled'];
const MAX_STEPS = 10;

const text = (v, name, max, { required = false } = {}) => {
  const s = typeof v === 'string' ? v.trim() : '';
  if (required && !s) throw new Error(`${name} is required.`);
  if (s.length > max) throw new Error(`${name} must be at most ${max} characters.`);
  return s;
};

// First {...} block in a model answer (it may be wrapped in prose or a code fence).
function extractJson(answer) {
  const s = String(answer ?? '');
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(s.slice(a, b + 1)); } catch { return null; }
}

// Accepts [{title, instruction, dependsOn:[earlier indexes]}]; dependencies must point backwards.
function validateSteps(steps) {
  if (!Array.isArray(steps) || !steps.length || steps.length > MAX_STEPS) throw new Error(`A plan needs 1–${MAX_STEPS} steps.`);
  return steps.map((s, i) => {
    const deps = Array.isArray(s.dependsOn) ? [...new Set(s.dependsOn)] : [];
    if (!deps.every((d) => Number.isInteger(d) && d >= 0 && d < i)) throw new Error(`Step ${i + 1} depends on a step that does not come before it.`);
    return { title: text(s.title, 'Step title', 120, { required: true }), instruction: text(s.instruction || s.title, 'Step instruction', 1500, { required: true }), dependsOn: deps };
  });
}

class Goals {
  constructor(kernel) { this.k = kernel; }
  get db() { return this.k.db; }

  create({ title, outcome = '', criteria = '', priority = 3, deadline = null, projectId }) {
    const project = this.k.getProject(projectId);
    if (!Number.isInteger(priority) || priority < 1 || priority > 5) throw new Error('Priority must be 1 (highest) to 5.');
    if (deadline != null && !(Number.isInteger(deadline) && deadline > 0)) throw new Error('Deadline must be a date.');
    const now = Date.now();
    const { lastInsertRowid } = this.db.prepare(`INSERT INTO goals (title, outcome, criteria, priority, deadline, project_id, status, history, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 'draft', '[]', ?, ?)`).run(text(title, 'Title', 200, { required: true }), text(outcome, 'Desired outcome', 1000),
      text(criteria, 'Success criteria', 1000), priority, deadline, project.id, now, now);
    const id = Number(lastInsertRowid);
    this.log(id, 'created');
    this.k.emit('goal.created', { projectId: project.id, goalId: id });
    return this.get(id);
  }

  get(id) {
    const g = this.db.prepare('SELECT * FROM goals WHERE id = ?').get(id);
    if (!g) throw new Error(`No goal with id ${id}`);
    return { ...g, plan: g.plan ? JSON.parse(g.plan) : null, history: JSON.parse(g.history), evidence: g.evidence ? JSON.parse(g.evidence) : null, tasks: this.tasksOf(id) };
  }

  list() {
    return this.db.prepare(`SELECT g.id FROM goals g ORDER BY CASE g.status WHEN 'done' THEN 1 WHEN 'cancelled' THEN 1 ELSE 0 END, g.priority, g.id DESC`).all().map((r) => this.get(r.id));
  }

  tasksOf(goalId) {
    return this.db.prepare('SELECT id, title, status, options, depends_on FROM tasks WHERE goal_id = ? ORDER BY id').all(goalId)
      .map((t) => ({ id: t.id, title: t.title, status: t.status, purpose: JSON.parse(t.options).purpose ?? 'step', dependsOn: JSON.parse(t.depends_on) }));
  }

  log(id, entry, status) {
    const g = this.db.prepare('SELECT history, project_id FROM goals WHERE id = ?').get(id);
    const history = [...JSON.parse(g.history), { at: Date.now(), entry }].slice(-100);
    if (status) {
      if (!STATUSES.includes(status)) throw new Error(`bad goal status ${status}`);
      this.db.prepare('UPDATE goals SET history = ?, status = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(history), status, Date.now(), id);
      this.k.emit(`goal.${status}`, { projectId: g.project_id, goalId: id, entry });
    } else {
      this.db.prepare('UPDATE goals SET history = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(history), Date.now(), id);
    }
  }

  context(g) {
    return `Goal: ${g.title}${g.outcome ? `\nDesired outcome: ${g.outcome}` : ''}${g.criteria ? `\nSuccess criteria: ${g.criteria}` : ''}`;
  }

  // Plans the goal: from steps the user typed (run in order), or by asking the Claude agent.
  plan(id, { steps } = {}) {
    const g = this.get(id);
    if (['planning', 'active', 'verifying'].includes(g.status)) throw new Error(`Goal #${id} is already ${g.status}; cancel or wait for it first.`);
    if (g.status === 'done' || g.status === 'cancelled') throw new Error(`Goal #${id} is ${g.status}.`);
    if (Array.isArray(steps)) {
      const typed = steps.map((s) => String(s).trim()).filter(Boolean)
        .map((s, i) => ({ title: s.slice(0, 120), instruction: s, dependsOn: i ? [i - 1] : [] }));
      this.start(g, validateSteps(typed), 'Plan written by you');
      return this.get(id);
    }
    const done = g.tasks.filter((t) => t.status === 'done' && t.purpose === 'step').map((t) => `- done: ${t.title}`);
    const prompt = `${this.context(g)}
${done.length ? `\nAlready completed earlier:\n${done.join('\n')}\n` : ''}
Plan this goal for the project. Look at the project with the read-only tools as much as you need; do not write files or run tests while planning.
Then answer with only this JSON: {"steps":[{"title":"short name","instruction":"what the agent doing this step must do","dependsOn":[indexes of earlier steps it needs]}]}
Use 1–${MAX_STEPS} steps. Steps with no dependency on each other can run in parallel. Each step is done by an agent with the same tools, so make every instruction self-contained.`;
    this.k.tasks.create({ kind: 'agent', projectId: g.project_id, goalId: id, options: { goal: prompt, purpose: 'plan', title: `Plan: ${g.title}` } });
    this.log(id, 'Planning with the Claude agent', 'planning');
    return this.get(id);
  }

  start(g, steps, how) {
    const ids = [];
    steps.forEach((s, i) => {
      const deps = s.dependsOn.map((d) => ids[d]);
      const t = this.k.tasks.create({ kind: 'agent', projectId: g.project_id, goalId: g.id, dependsOn: deps, options: {
        purpose: 'step', title: `${g.title} · ${i + 1}. ${s.title}`,
        goal: `${this.context(g)}\n\nYou are doing step ${i + 1} of ${steps.length}: ${s.title}\n${s.instruction}\n\nDo only this step. End with what you did and the evidence (file paths, tool results).`,
      } });
      ids.push(t.id);
    });
    this.db.prepare('UPDATE goals SET plan = ? WHERE id = ?').run(JSON.stringify(steps.map((s, i) => ({ ...s, taskId: ids[i] }))), g.id);
    this.log(g.id, `${how}: ${steps.length} steps`, 'active');
  }

  cancel(id) {
    const g = this.get(id);
    this.log(id, 'Cancelled by you', 'cancelled'); // first, so the task cancellations below don't block it
    for (const t of g.tasks) if (['queued', 'blocked', 'running', 'verifying', 'waiting_approval'].includes(t.status)) this.k.tasks.cancel(t.id);
  }

  // Called by the task runner whenever a task of a goal reaches a final state.
  onTaskFinished(task) {
    const g = this.get(task.goal_id);
    if (g.status === 'cancelled' || g.status === 'done') return;
    const purpose = task.options.purpose ?? 'step';
    if (g.status === 'blocked') { this.log(g.id, `"${task.title}" ${task.status} after the goal was blocked`); return; }
    if (task.status !== 'done') {
      this.log(g.id, `${purpose === 'step' ? 'Step' : purpose} "${task.title}" ${task.status}${task.error ? `: ${task.error}` : ''}. Replan or cancel.`, 'blocked');
      for (const t of g.tasks) if (t.status === 'blocked') this.k.tasks.cancel(t.id);
      return;
    }
    const answer = task.result?.answer;
    if (purpose === 'plan') {
      let steps;
      try { steps = validateSteps(extractJson(answer)?.steps); } catch (err) {
        this.log(g.id, `The plan could not be used: ${err.message}`, 'blocked');
        return;
      }
      this.start(g, steps, 'Plan written by the Claude agent');
      return;
    }
    if (purpose === 'verify') {
      const v = extractJson(answer);
      const backed = this.k.broker.listAudit({ taskId: task.id }).some((r) => r.tool !== 'model.call' && r.outcome === 'ok');
      if (v?.met === true && backed) {
        this.db.prepare('UPDATE goals SET evidence = ? WHERE id = ?').run(JSON.stringify({ verifyTaskId: task.id, evidence: (v.evidence ?? []).slice(0, 20).map(String), audit: task.result.evidence }), g.id);
        this.log(g.id, 'Success criteria verified', 'done');
      } else {
        this.log(g.id, `Not verified: ${!backed ? 'the check made no successful tool call' : String(v?.missing ?? 'criteria not met').slice(0, 300)}. Replan to continue.`, 'blocked');
      }
      return;
    }
    // A step finished: release the steps waiting on it, or verify when all are done.
    this.log(g.id, `Step done: ${task.title}`);
    const tasks = this.tasksOf(g.id).filter((t) => t.purpose === 'step');
    const byId = new Map(tasks.map((t) => [t.id, t]));
    for (const t of tasks) {
      if (t.status === 'blocked' && t.dependsOn.every((d) => byId.get(d)?.status === 'done')) this.k.tasks.release(t.id);
    }
    const plan = (g.plan ?? []).map((s) => s.taskId);
    if (plan.length && plan.every((tid) => byId.get(tid)?.status === 'done')) {
      this.k.tasks.create({ kind: 'agent', projectId: g.project_id, goalId: g.id, options: {
        purpose: 'verify', title: `Verify: ${g.title}`,
        goal: `${this.context(g)}\n\nAll planned steps are reported done. Check independently whether the ${g.criteria ? 'success criteria are' : 'desired outcome is'} actually met: inspect the files, and run the tests if that helps. Do not change any files.
Answer with only this JSON: {"met": true or false, "evidence": ["what you checked and saw, with file paths"], "missing": "what is not met, if anything"}`,
      } });
      this.log(g.id, 'All steps done; verifying', 'verifying');
    }
  }
}

module.exports = { Goals, validateSteps, extractJson, STATUSES };
