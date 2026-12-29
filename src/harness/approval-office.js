'use strict';
// The Approval Office (Enterprise District, phase 4b). One queue of everything that waits for the
// owner: an agent's tool call that needs approval, a workflow step that waits for a go-ahead, and
// what an outside client proposes. It only reads records that already exist. It decides nothing and
// holds no rule of its own: a decision still goes through harness.decide, automation.decide or
// comms.decide, bound to that exact call, step or proposal, as if this screen did not exist.
const HISTORY_MAX = 200;
const { SUMMARY_MAX } = require('./tools');

class ApprovalOffice {
  constructor(harness) { this.h = harness; }

  // Everything waiting now, longest wait first.
  queue() {
    const h = this.h, now = h.now();
    const calls = h.all(`SELECT a.id, a.summary, a.created_at, c.tool, c.risk, c.args, t.id AS task_id, t.title AS task, t.agent_id, g.name AS agent, g.autonomy, p.name AS project
      FROM approvals a JOIN tool_calls c ON c.id=a.call_id JOIN tasks t ON t.id=a.task_id JOIN agents g ON g.id=t.agent_id JOIN projects p ON p.id=t.project_id
      WHERE a.status='pending' ORDER BY a.created_at, a.id`).map((r) => {
      const step = h.get('SELECT s.seq, pl.id, pl.title FROM plan_steps s JOIN plans pl ON pl.id=s.plan_id WHERE s.task_id=?', r.task_id);
      return { kind: 'call', id: r.id, at: r.created_at, waitingMs: Math.max(0, now - r.created_at), tool: r.tool, risk: r.risk, summary: r.summary, more: this.length(r) > SUMMARY_MAX,
        agentId: r.agent_id, agentName: r.agent, scripted: h.scriptedTask(r.task_id), level: r.autonomy, taskId: r.task_id, taskTitle: r.task, projectName: r.project,
        plan: step ? { id: step.id, title: step.title, seq: step.seq } : null };
    });
    const steps = h.automation.waiting().map((w) => {
      const at = h.get('SELECT started_at FROM workflow_steps WHERE run_id=? AND step_id=?', w.runId, w.step)?.started_at ?? null;
      return { kind: 'step', id: `${w.runId}:${w.step}`, runId: w.runId, stepId: w.step, at, waitingMs: at == null ? null : Math.max(0, now - at),
        workflow: w.workflow, title: w.title, stepKind: w.kind, summary: w.prompt ?? '' };
    });
    // Proposals of outside clients, whole, as comms.js shows them: hidden characters are codes.
    const requests = h.comms.requests().map((r) => ({ kind: 'mcp', waitingMs: Math.max(0, now - r.at), ...r }));
    const items = [...calls, ...steps, ...requests].sort((a, b) => (a.at ?? 0) - (b.at ?? 0) || (a.id < b.id ? -1 : 1));
    return { items, calls: calls.length, steps: steps.length, requests: requests.length };
  }
  // Tool calls that were decided, newest first. "used" is an approved call that then ran; "void"
  // is one whose task ended, or whose agent's level changed, before anyone decided.
  history(limit = 30) {
    const n = Math.max(1, Math.min(HISTORY_MAX, Number.isInteger(limit) ? limit : 30));
    return this.h.all(`SELECT a.id, a.status, a.summary, a.created_at, a.decided_at, c.tool, c.risk, t.id AS task_id, t.title AS task, g.name AS agent
      FROM approvals a JOIN tool_calls c ON c.id=a.call_id JOIN tasks t ON t.id=a.task_id JOIN agents g ON g.id=t.agent_id
      WHERE a.status<>'pending' ORDER BY COALESCE(a.decided_at, a.created_at) DESC, a.id LIMIT ?`, n)
      .map((r) => ({ id: r.id, status: r.status, tool: r.tool, risk: r.risk, summary: r.summary, agentName: r.agent, scripted: this.h.scriptedTask(r.task_id), taskId: r.task_id, taskTitle: r.task, at: r.decided_at ?? r.created_at }));
  }
  view() { return { ...this.queue(), history: this.history(), proposals: this.h.comms.requests({ status: 'decided' }), clients: this.h.comms.grants().map((g) => ({ id: g.id, name: g.name, createdAt: g.createdAt })) }; }
  // How many characters a file write would write, or 0 for any other call.
  length(r) {
    if (r.tool !== 'write_file') return 0;
    try { return Array.from(String(JSON.parse(r.args).content ?? '')).length; } catch { return 0; }
  }
  // The whole of what one file write would write, exactly as the call holds it. The summary shows
  // its first characters; an owner who approves a page can read all of it first. Reading decides nothing.
  whole(approvalId) {
    const r = typeof approvalId === 'string' ? this.h.get('SELECT a.id, a.status, c.tool, c.args FROM approvals a JOIN tool_calls c ON c.id=a.call_id WHERE a.id=?', approvalId) : null;
    if (!r) throw Error('Unknown approval.');
    if (r.tool !== 'write_file') throw Error('Only a file write has more text to read.');
    let args;
    try { args = JSON.parse(r.args); } catch { throw Error('This call cannot be read.'); }
    const content = String(args.content ?? '');
    return { id: r.id, status: r.status, path: String(args.path ?? ''), content, characters: Array.from(content).length, bytes: Buffer.byteLength(content, 'utf8') };
  }
}

module.exports = { ApprovalOffice };
