'use strict';
// A lead is an ordinary agent. Only agents explicitly hired through HR have an
// employment record. Their identity survives dismissal and cannot be reused.
const { isDeepStrictEqual } = require('node:util');
const { TERMINAL } = require('./events');
const { assignClass, CATALOG } = require('./classes');

class HumanResources {
  constructor(harness) { this.h = harness; }

  former() {
    return this.h.all('SELECT id FROM agents WHERE fired_at IS NOT NULL ORDER BY fired_at DESC').map(({ id }) => {
      const { name, profession, leadId, avatar, providerLabel, employmentVersion, firedAt } = this.h.agent(id);
      return { id, name, profession, leadId, avatar, providerLabel, employmentVersion, firedAt };
    });
  }

  hire(input, providerFor) {
    if (!input || typeof input !== 'object' || Array.isArray(input) || typeof input.leadId !== 'string'
        || Object.keys(input).some(key => !['leadId', 'name', 'profession', 'classId'].includes(key))) throw Error('Choose a lead, name and profession.');
    const classId = input.classId === undefined ? null : input.classId;
    if (classId !== null && !CATALOG.some(c => c.id === classId)) throw Error('Choose a listed professional class.');
    const h = this.h;
    return h.events.transaction(() => {
      const lead = h.activeAgent(input.leadId);
      if (lead.leadId) throw Error('A sub-agent cannot be a hiring lead.');
      if (!h.plugins.professions().some(p => p.name === input.profession)) throw Error('Choose a listed profession.');
      // Resolve the provider in the main process. No arbitrary renderer endpoint,
      // copied memory, department access, tools, approvals or task on hire.
      const a = h.createAgent({ name: input.name, profession: input.profession, provider: providerFor(lead.provider) });
      h.run('UPDATE agents SET lead_id=?, employment_version=1 WHERE id=?', lead.id, a.id);
      if (classId !== null) assignClass(h, { agentId: a.id, classId, expectedRevision: null });
      h.events.append('hr.hired', { name: a.name, leadId: lead.id, rehire: false }, { agentId: a.id });
      return h.agent(a.id);
    });
  }

  review(id) {
    if (typeof id !== 'string') throw Error('Select a sub-agent.');
    const h = this.h, a = h.activeAgent(id);
    if (!a.leadId) throw Error('HR can only fire sub-agents hired here.');
    const uses = s => s.kind === 'agent' && s.agentId === id;
    const workflows = h.automation.list().filter(w => w.enabled && w.steps.some(uses))
      .map(w => ({ id: w.id, name: w.name, version: w.version }));
    // A running definition is a snapshot. Its saved definition may already differ.
    const runs = [], affected = new Set();
    for (const row of h.all("SELECT id FROM workflow_runs WHERE status IN ('running','waiting') ORDER BY id")) {
      const r = h.automation.run(row.id);
      if (!r.steps.some(s => uses(s) && ['pending', 'running', 'waiting'].includes(s.status))) continue;
      runs.push({ id: r.id, name: r.workflow });
      for (const s of r.steps) if (s.status === 'running' && s.taskId) affected.add(s.taskId);
    }
    // Include other agents' parallel work and delegated descendants in both the
    // review and its stale-check. Parents always sort before their children.
    const tasks = [];
    const open = h.all(`SELECT t.id,t.title,t.agent_id,t.parent_id,a.name AS owner,
      (SELECT id FROM approvals WHERE task_id=t.id AND status='pending' LIMIT 1) AS approval
      FROM tasks t JOIN agents a ON a.id=t.agent_id
      WHERE t.status IN ('queued','running','approval','waiting') ORDER BY t.depth,t.id`);
    for (const t of open) {
      if (t.agent_id !== id && !affected.has(t.id) && !affected.has(t.parent_id)) continue;
      affected.add(t.id);
      tasks.push({ id: t.id, title: t.title, owner: t.owner, approval: t.approval });
    }
    return { id, name: a.name, version: a.employmentVersion, tasks, workflows, runs };
  }

  fire(review) {
    const h = this.h;
    const result = h.events.transaction(() => {
      const current = this.review(review?.id);
      if (!isDeepStrictEqual(current, review)) throw Error('Staffing or assignments changed. Review the dismissal again.');
      const { id, tasks, workflows, runs } = current;
      const { name, leadId } = h.agent(id);
      // Stop affected runs first, preventing retries or failure branches from
      // dispatching additional work. Rehiring never re-enables a schedule.
      for (const w of workflows) h.automation.update(w.id, { enabled: false });
      for (const r of runs) h.automation.cancel(r.id);
      for (const t of tasks) {
        if (!TERMINAL.includes(h.task(t.id).status)) h.cancelTask(t.id, 'HR ended this sub-agent’s appointment.');
      }
      const at = h.now();
      h.run('UPDATE agents SET fired_at=?, updated_at=?, employment_version=employment_version+1 WHERE id=?', at, at, id);
      h.agentState(id, 'offline');
      h.events.append('hr.fired', { name, leadId, cancelled: tasks.length, workflows: workflows.length }, { agentId: id });
      return { id, name };
    });
    // Runner.schedule aborts cancelled model and worker calls after commit.
    h.changed();
    return result;
  }

  rehire(id, version) {
    if (typeof id !== 'string' || !Number.isSafeInteger(version)) throw Error('Select a former sub-agent.');
    const h = this.h;
    const result = h.events.transaction(() => {
      const a = h.agent(id);
      if (!a.leadId || a.firedAt == null || a.employmentVersion !== version) throw Error('Review the current staff file first.');
      h.activeAgent(a.leadId);
      h.run('UPDATE agents SET fired_at=NULL, updated_at=?, employment_version=employment_version+1 WHERE id=?', h.now(), id);
      h.agentState(id, 'idle');
      h.events.append('hr.hired', { name: a.name, leadId: a.leadId, rehire: true }, { agentId: id });
      return h.agent(id);
    });
    h.changed();
    return result;
  }
}

module.exports = { HumanResources };
