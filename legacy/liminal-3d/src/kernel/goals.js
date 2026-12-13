// Goals (spec §7): a goal is planned into a graph of agent tasks. Steps start only when the steps
// they depend on are done; steps with the same dependencies may run in parallel. When every step is
// done, a separate verify task checks the success criteria with tools. The goal is done only if that
// check says the criteria are met AND it is backed by at least one successful tool call: an agent's
// word alone never completes a goal.
const { validateSchedule, nextRun, describeSchedule } = require('./schedule');
const STATUSES = ['draft', 'planning', 'active', 'verifying', 'done', 'blocked', 'cancelled'];
const MAX_STEPS = 10;
const DAY = 24 * 3600e3;
const OK = new Set(['done', 'skipped']); // a skipped step satisfies the steps that depend on it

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
    const out = { title: text(s.title, 'Step title', 120, { required: true }), instruction: text(s.instruction || s.title, 'Step instruction', 1500, { required: true }), dependsOn: deps };
    if (s.runIf != null) {
      const { step, contains } = s.runIf;
      if (!Number.isInteger(step) || !deps.includes(step)) throw new Error(`Step ${i + 1}'s condition must name a step it depends on.`);
      out.runIf = { step, contains: text(contains, 'Condition text', 200, { required: true }) };
    }
    return out;
  });
}

class Goals {
  constructor(kernel) { this.k = kernel; }
  get db() { return this.k.db; }

  create({ title, outcome = '', criteria = '', priority = 3, deadline = null, schedule = null, projectId }) {
    const project = this.k.getProject(projectId);
    if (!Number.isInteger(priority) || priority < 1 || priority > 5) throw new Error('Priority must be 1 (highest) to 5.');
    if (deadline != null && !(Number.isInteger(deadline) && deadline > 0)) throw new Error('Deadline must be a date.');
    const now = Date.now();
    const sched = validateSchedule(schedule);
    const { lastInsertRowid } = this.db.prepare(`INSERT INTO goals (title, outcome, criteria, priority, deadline, schedule, next_run_at, project_id, status, history, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'draft', '[]', ?, ?)`).run(text(title, 'Title', 200, { required: true }), text(outcome, 'Desired outcome', 1000),
      text(criteria, 'Success criteria', 1000), priority, deadline, sched && JSON.stringify(sched), sched && nextRun(sched, now), project.id, now, now);
    const id = Number(lastInsertRowid);
    this.log(id, 'created');
    this.k.emit('goal.created', { projectId: project.id, goalId: id });
    return this.get(id);
  }

  get(id) {
    const g = this.db.prepare('SELECT * FROM goals WHERE id = ?').get(id);
    if (!g) throw new Error(`No goal with id ${id}`);
    const schedule = g.schedule ? JSON.parse(g.schedule) : null;
    return { ...g, schedule, scheduleText: describeSchedule(schedule), plan: g.plan ? JSON.parse(g.plan) : null, history: JSON.parse(g.history), evidence: g.evidence ? JSON.parse(g.evidence) : null, tasks: this.tasksOf(id) };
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
      const typed = steps.map((s) => String(s).trim()).filter(Boolean).map((s, i) => {
        const c = /^if\s+(?:step\s+)?(\d+)\s+(?:says|contains)\s+"([^"]+)"\s*:\s*(.+)$/i.exec(s);
        const body = c ? c[3] : s;
        const step = { title: body.slice(0, 120), instruction: body, dependsOn: i ? [i - 1] : [] };
        if (c) { const n = Number(c[1]) - 1; step.dependsOn = [...new Set([...step.dependsOn, n])]; step.runIf = { step: n, contains: c[2] }; }
        return step;
      });
      this.start(g, validateSteps(typed), 'Plan written by you');
      return this.get(id);
    }
    const done = g.tasks.filter((t) => t.status === 'done' && t.purpose === 'step').map((t) => `- done: ${t.title}`);
    const prompt = `${this.context(g)}
${done.length ? `\nAlready completed earlier:\n${done.join('\n')}\n` : ''}
Plan this goal for the project. Look at the project with the read-only tools as much as you need; do not write files or run tests while planning.
Then answer with only this JSON: {"steps":[{"title":"short name","instruction":"what the agent doing this step must do","dependsOn":[indexes of earlier steps it needs]}]}
Use 1–${MAX_STEPS} steps. Steps with no dependency on each other can run in parallel. Each step is done by an agent with the same tools, so make every instruction self-contained.
A step may run only when an earlier step it depends on reports something: add "runIf":{"step":index,"contains":"text"}. If that step's answer does not contain the text, the step is skipped.`;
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
    if (!OK.has(task.status)) {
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
    if (task.status === 'done') this.log(g.id, `Step done: ${task.title}`);
    this.advance(g.id);
  }

  // Releases every step whose dependencies are satisfied, skips those whose condition is false,
  // and starts verification once every planned step is done or skipped.
  advance(id) {
    for (let pass = 0; pass <= MAX_STEPS; pass++) {
      const g = this.get(id);
      if (g.status !== 'active') return; // a nested call may already have moved it on
      const steps = g.tasks.filter((t) => t.purpose === 'step');
      const byId = new Map(steps.map((t) => [t.id, t]));
      const ok = (tid) => OK.has(byId.get(tid)?.status);
      const plan = g.plan ?? [];
      const ready = steps.find((t) => t.status === 'blocked' && t.dependsOn.every(ok));
      if (ready) {
        const step = plan.find((s) => s.taskId === ready.id);
        if (step?.runIf && !this.conditionHolds(plan[step.runIf.step]?.taskId, step.runIf.contains)) {
          this.log(id, `Step skipped (step ${step.runIf.step + 1} did not report "${step.runIf.contains}"): ${ready.title}`);
          this.k.tasks.setStatus(ready.id, 'skipped'); // re-enters onTaskFinished, which carries on advancing
          return;
        }
        this.k.tasks.release(ready.id);
        continue;
      }
      if (plan.length && plan.every((s) => ok(s.taskId))) this.verify(g);
      return;
    }
  }

  conditionHolds(taskId, needle) {
    const row = taskId && this.db.prepare('SELECT status, result FROM tasks WHERE id = ?').get(taskId);
    if (row?.status !== 'done') return false;
    let answer = '';
    try { answer = String(JSON.parse(row.result)?.answer ?? ''); } catch { /* no result */ }
    return answer.toLowerCase().includes(needle.toLowerCase());
  }

  verify(g) {
    this.k.tasks.create({ kind: 'agent', projectId: g.project_id, goalId: g.id, options: {
        purpose: 'verify', title: `Verify: ${g.title}`,
        goal: `${this.context(g)}\n\nAll planned steps are reported done (or were skipped because their condition was false). Check independently whether the ${g.criteria ? 'success criteria are' : 'desired outcome is'} actually met: inspect the files, and run the tests if that helps. Do not change any files.
Answer with only this JSON: {"met": true or false, "evidence": ["what you checked and saw, with file paths"], "missing": "what is not met, if anything"}`,
    } });
    this.log(g.id, 'All steps done; verifying', 'verifying');
  }

  setSchedule(id, schedule) {
    const g = this.get(id);
    const s = validateSchedule(schedule);
    this.db.prepare('UPDATE goals SET schedule = ?, next_run_at = ? WHERE id = ?').run(s && JSON.stringify(s), s && nextRun(s, Date.now()), id);
    this.log(id, s ? `Repeats ${describeSchedule(s)}` : 'No longer repeats');
    this.k.emit('goal.updated', { projectId: g.project_id, goalId: id });
    return this.get(id);
  }

  // Called about once a minute by the app (real system time, never the world clock), and by tests with a fixed clock.
  tick(now = Date.now()) {
    const level = this.k.getSetting('autonomyLevel');
    for (const { id } of this.db.prepare("SELECT id FROM goals WHERE status != 'cancelled' AND (next_run_at <= ? OR (deadline IS NOT NULL AND reminded < 2))").all(now)) {
      const g = this.get(id);
      if (g.schedule && g.next_run_at != null && g.next_run_at <= now) this.runScheduled(g, now, level);
      if (g.deadline && g.status !== 'done') this.remind(g, now);
    }
  }

  runScheduled(g, now, level) {
    this.db.prepare('UPDATE goals SET next_run_at = ? WHERE id = ?').run(nextRun(g.schedule, now), g.id); // one run per slot, never a backlog
    if (['planning', 'active', 'verifying'].includes(g.status)) return this.log(g.id, 'Scheduled run skipped: the previous run is still going');
    if (g.status === 'blocked') return this.log(g.id, 'Scheduled run skipped: the goal is blocked; replan it first');
    if (level < 4) {
      this.log(g.id, 'Scheduled run due but not started: unattended runs need autonomy level 4');
      this.k.emit('goal.held', { projectId: g.project_id, goalId: g.id });
      return;
    }
    if (g.plan?.length) this.start(g, g.plan.map(({ taskId, ...s }) => s), 'Scheduled run');
    else this.plan(g.id);
  }

  remind(g, now) {
    const stage = now >= g.deadline ? 2 : now >= g.deadline - DAY ? 1 : 0;
    if (stage <= g.reminded) return;
    this.db.prepare('UPDATE goals SET reminded = ? WHERE id = ?').run(stage, g.id);
    this.log(g.id, stage === 2 ? 'Deadline passed' : 'Deadline is less than 24 hours away');
    this.k.emit('goal.deadline', { projectId: g.project_id, goalId: g.id, stage: stage === 2 ? 'overdue' : 'soon' });
  }
}

module.exports = { Goals, validateSteps, extractJson, STATUSES };
