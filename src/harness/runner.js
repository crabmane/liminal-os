'use strict';
// Drives queued tasks through the harness: one task per agent at a time, a few at once,
// every step stored before it is acted on. Cancel aborts the provider call in flight; Stop All
// aborts everything and keeps the tasks queued until Resume. Only one runner per harness.db
// executes (it holds an OS file lock; a small file names its pid); any other opens it for watching.
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const providers = require('./providers');
const tools = require('./tools');
const { TERMINAL } = require('./events');
const { departmentSnapshot } = require('./economy');
const { where } = require('./models');
const { TICK_MS } = require('./watch');

const MEMORY_TOOLS = ['recall', 'remember'];
const GIT_TOOLS = ['git_status', 'git_diff', 'git_log', 'git_commit'];

const LOCK = 'harness.lock'; // the owner's pid, for messages only
const MUTEX = 'harness.mutex'; // the lock itself
const LOCK_WAIT_MS = 2000; // the OS may take a moment to drop a dead owner's lock

// The most room for which a reply cap is sent to the model.
const REPLY_CAP_FROM = 4096;

class Runner {
  constructor(harness, { concurrency = 2, chat = providers.chat, claudeExecutable, launch, env = process.env } = {}) {
    this.h = harness;
    this.concurrency = Math.max(1, Math.min(8, concurrency | 0));
    this.chat = chat;
    this.callOptions = { claudeExecutable, launch, env };
    this.running = new Map();
    this.paused = false;
    this.active = false;
    this.waiters = [];
    this.retry = null; // the timer of the wait after a write that failed
    this.problem = null; // that failure in words, until a try goes through
    this.onProblem = () => {};
    harness.onChange = () => this.schedule();
  }

  // Takes the execution lock. Returns false when another live process already runs this world.
  // The lock is a write lock SQLite takes on a file of its own, so the operating system drops it
  // when the owner ends, however it ends. A pid alone was not enough: Windows soon gives a dead
  // runner's pid to another process, and the world then stayed read-only for as long as that ran.
  start() {
    const file = path.join(this.h.folder, LOCK);
    const mutex = path.join(this.h.folder, MUTEX);
    // Create it only when missing: on POSIX, closing any handle to the file drops this process's lock.
    try { fs.closeSync(fs.openSync(mutex, 'wx', 0o600)); } catch (e) { if (e.code !== 'EEXIST') throw e; }
    const db = new DatabaseSync(mutex);
    try { db.exec(`PRAGMA busy_timeout=${LOCK_WAIT_MS}`); db.exec('BEGIN IMMEDIATE'); }
    catch (e) {
      db.close();
      if (e.errcode !== 5) throw e; // SQLITE_BUSY: another runner holds it
      let other = null;
      try { other = JSON.parse(fs.readFileSync(file, 'utf8')).pid; } catch {}
      this.active = false; this.owner = Number.isSafeInteger(other) ? other : null;
      return false;
    }
    this.mutex = db;
    fs.writeFileSync(file, JSON.stringify({ pid: process.pid }), { mode: 0o600 });
    this.lockFile = file; this.active = true;
    // Other processes (the CLI, the API) may queue, decide or cancel work in the same harness.db.
    this.timer = setInterval(() => this.schedule(), TICK_MS);
    this.timer.unref();
    this.schedule();
    return true;
  }
  close() {
    clearInterval(this.timer); clearTimeout(this.retry);
    this.retry = null; this.problem = null;
    this.stopAll({ quiet: true });
    if (this.lockFile) { try { if (JSON.parse(fs.readFileSync(this.lockFile, 'utf8')).pid === process.pid) fs.rmSync(this.lockFile); } catch {} }
    // The mutex file stays: deleting it could let two processes lock two different files.
    if (this.mutex) { try { this.mutex.close(); } catch {} this.mutex = null; }
    this.lockFile = null; this.active = false;
  }

  status() { return { active: this.active, paused: this.paused, running: [...this.running.keys()], owner: this.owner || null, problem: this.problem }; }

  stopAll({ quiet = false } = {}) {
    this.paused = true;
    for (const r of this.running.values()) r.ctl.abort('stop');
    this.h.dev.stopChecks(); // workflow checks too; an agent's check also stops with its task
    this.h.plugins.stop(); // plugin tools someone is trying in the Plugin Store
    if (!quiet) this.h.events.append('harness.stop', { stopped: true });
  }
  resume() {
    this.paused = false;
    this.h.events.append('harness.stop', { stopped: false });
    this.schedule();
  }
  cancel(taskId) {
    const ids = this.h.cancelTask(taskId);
    for (const id of ids) this.running.get(id)?.ctl.abort('cancel');
    return ids;
  }

  schedule() {
    for (const [id, r] of this.running) { // cancelled elsewhere: stop its call in flight
      if (TERMINAL.includes(this.h.get('SELECT status FROM tasks WHERE id=?', id)?.status)) r.ctl.abort('cancel');
    }
    if (this.active && !this.retry) {
      // A world opened with attach is cleaned up first: no one else runs it now, so what looks running was cut off.
      try { this.h.settle(); if (!this.paused) this.pick(); } catch (e) { if (e.code !== 'ERR_SQLITE_ERROR') throw e; this.refused(e); }
    }
    if (!this.running.size && !this.retry && !this.h.dev.live.size) for (const w of this.waiters.splice(0)) w();
  }
  // Starts what can start now.
  pick() {
    this.h.automation.tick(); // due schedules and retries; nothing automatic fires while stopped
    this.h.automation.startChecks(); // workflow check steps run only in the process that executes
    const busy = new Set([...this.running.values()].map(r => r.agentId)), held = new Map();
    // A suspended agent's queued tasks wait where they are until the owner reinstates the agent.
    for (const t of this.h.all("SELECT t.id, t.agent_id FROM tasks t JOIN agents a ON a.id=t.agent_id WHERE t.status='queued' AND a.suspended_at IS NULL ORDER BY t.priority DESC, t.created_at, t.rowid")) {
      if (this.running.size >= this.concurrency) break;
      if (busy.has(t.agent_id) || this.running.has(t.id)) continue;
      // A spending limit the owner set holds a model's task in the queue; a script uses no tokens.
      if (!held.has(t.agent_id)) held.set(t.agent_id, this.h.agent(t.agent_id).scripted ? null : this.h.treasury.gate(t.agent_id));
      const stop = held.get(t.agent_id);
      // Shown blocked, with the reason, and recorded once: the state does not change again while it holds.
      if (stop) { this.h.agentState(t.agent_id, 'blocked', t.id, stop.reason); continue; }
      busy.add(t.agent_id);
      const ctl = new AbortController();
      this.running.set(t.id, { agentId: t.agent_id, ctl });
      this.loop(t.id, ctl.signal).catch((e) => this.refused(e)).finally(() => { this.running.delete(t.id); this.schedule(); });
    }
  }
  // The database did not take a write (most often the disk is full), so what was about to start has
  // not started. Trying again at once would go on for ever and let no timer, call or signal through:
  // everything waits one tick. The words are kept here, for the storage cannot hold them, and are
  // told once. They go when a try goes through: whatever was refused is tried again each time.
  refused(e) {
    if (!this.active) return; // closing: the database may be closed already
    const told = this.problem;
    const why = e?.code === 'ERR_SQLITE_ERROR' ? `This world could not save to its database (${e.errstr}).` : 'A task could not go on because of an unexpected error.';
    this.problem = `${why} What was about to start waits, and is tried again every few seconds.`;
    if (!told) this.onProblem(this.problem);
    this.retry ??= setTimeout(() => {
      this.retry = null;
      this.schedule();
      setImmediate(() => { if (!this.retry) this.problem = null; });
    }, TICK_MS);
  }
  // Resolves once nothing is running (everything left is done, waiting on a person, or stopped).
  idle() { return new Promise(r => setImmediate(() => (this.running.size || this.retry || this.h.dev.live.size ? this.waiters.push(r) : r()))); }

  async loop(id, signal) {
    const h = this.h;
    let t = h.task(id);
    if (t.status !== 'queued') return;
    h.events.transaction(() => { h.setStatus(id, 'running'); h.agentState(t.agentId, 'planning', id); });
    try {
      let last = null;
      for (;;) {
        if (signal.aborted) throw Object.assign(Error('Stopped.'), { aborted: true });
        t = h.task(id);
        if (TERMINAL.includes(t.status)) return;
        const call = h.nextCall(id);
        if (call) {
          // Every handled call must leave its state; if one does not, fail the task instead of spinning.
          if (last === call.id + call.state) throw Error(`Tool call ${call.seq} did not advance from "${call.state}".`);
          last = call.id + call.state;
          if (await this.handle(t, call, signal)) return;
          continue;
        }
        last = null;
        // The owner's spending limits, checked before every model call. At one, the task goes back to
        // the queue as it stands and is picked up again when the limit lets go.
        const paused = h.agent(t.agentId).scripted ? null : h.treasury.gate(t.agentId);
        if (paused) {
          h.events.transaction(() => { h.setStatus(id, 'queued', paused.reason); h.agentState(t.agentId, 'blocked', id, paused.reason); });
          return;
        }
        const over = this.overBudget(t);
        if (over) {
          h.events.append('task.budget', over.event, { agentId: t.agentId, taskId: id });
          h.finish(id, 'failed', { error: over.message });
          return;
        }
        const agent = h.agent(t.agentId);
        h.agentState(agent.id, 'working', id);
        const department = departmentSnapshot(h, agent.id);
        const started = Date.now();
        // A task that was handed a contact's record (a Sales Floor draft, or a sub-task of one).
        const held = h.crm.holds(id);
        // It saves nothing to memory, and neither does any other task that writes a draft for the owner.
        const forgets = !!h.private(id);
        const offered = h.autonomy.offered(agent.id, [...tools.definitions(), ...h.plugins.definitions()], name => tools.TOOLS[name]?.risk ?? 'plugin');
        const request = { messages: h.messages(id), tools: forgets ? offered.filter(d => d.function.name !== 'remember') : offered, signal, timeoutMs: t.budget.callTimeoutMs };
        // The token budget is checked before the call too: what is left after this input is the
        // most the reply may use. The input size is an estimate. A script costs nothing.
        if (!providers.isScripted(agent.provider)) {
          const { used, max, left } = h.tokenBudget(id);
          const input = providers.estimate(request.messages) + providers.estimate(request.tools);
          const room = left - input;
          if (room < 1) {
            h.events.append('task.budget', { limit: 'tokens', used, max }, { agentId: t.agentId, taskId: id });
            h.finish(id, 'failed', { error: `Stopped at the token budget (${used} of ${max} used): the next call needs about ${input} for its input alone.` });
            return;
          }
          // Sent only near the end of the budget: some endpoints refuse a cap above their model's own.
          if (room <= REPLY_CAP_FROM) request.maxOutputTokens = room;
        }
        // The agent's own model first, then the fallbacks the owner put on its route, in order.
        // A script has none. Which one answered is what the step records.
        const whole = providers.isScripted(agent.provider) ? [agent.provider] : [agent.provider, ...h.models.fallbacks(agent.id)];
        // A record handed over for models on this computer only goes to no other model, whatever
        // the route says now: a model elsewhere, or a setting this build cannot place, is left out.
        const here = (c) => { try { return where(providers.validate(c)) === 'here'; } catch { return false; } };
        const route = held && !held.offDevice ? whole.filter(here) : whole;
        if (!route.length) {
          h.finish(id, 'failed', { error: `This task was handed a contact's record for models on this computer only, and ${agent.name} has no model here.` });
          return;
        }
        const named = (c) => { if (c === agent.provider) return agent.providerLabel; try { return providers.label(providers.validate(c)); } catch { return 'a setting this build refuses'; } };
        let reply, answered = agent.provider;
        for (let i = 0; ; i++) {
          try {
            // A worker provider is answered by another machine through the Relay Tower.
            // Checked again on every turn, not only when the agent was saved: a stored setting
            // (say, from a restored backup) never reaches a model this app would refuse to set up.
            const provider = providers.validate(route[i]);
            reply = provider.kind === 'worker' ? await h.workers.chat(provider, { ...request, taskId: id, agentId: agent.id })
              : await this.chat(provider, { ...request, ...this.callOptions });
            answered = route[i];
            break;
          } catch (e) {
            if (signal.aborted || e.aborted) throw e;
            const message = String(e.message || e).slice(0, 500);
            h.events.append('provider.error', { provider: named(route[i]), message }, { agentId: agent.id, taskId: id });
            // Only a model that could not be reached is stood in for. A model that answered with a
            // refusal or a bad reply fails the task with its reason: the task's text goes nowhere else.
            if (i + 1 >= route.length || e.unreachable !== true) throw e;
            h.events.append('route.fallback', { from: named(route[i]), to: named(route[i + 1]), reason: message.slice(0, 300) }, { agentId: agent.id, taskId: id });
          }
        }
        if (signal.aborted) throw Object.assign(Error('Stopped.'), { aborted: true }); // a late reply is not kept
        if (TERMINAL.includes(h.task(id).status)) return; // cancelled by another process meanwhile
        // A reply cut off by our cap is incomplete: count it, but act on none of it.
        const cut = reply.truncated && reply.usage?.output >= request.maxOutputTokens;
        h.recordStep(id, answered === agent.provider ? agent : { ...agent, provider: answered }, cut ? { ...reply, toolCalls: [], protocolError: undefined } : reply, Date.now() - started, department);
        if (cut) {
          const { used, max } = h.tokenBudget(id);
          h.events.append('task.budget', { limit: 'tokens', used, max }, { agentId: t.agentId, taskId: id });
          h.finish(id, 'failed', { error: `The reply was cut off at the token budget (${used} of ${max}), so none of its actions were run.` });
          return;
        }
        if (!reply.toolCalls.length && !reply.protocolError) { h.finish(id, 'done', { result: String(reply.text || '').slice(0, 20000) }); return; }
      }
    } catch (e) {
      if (signal.reason === 'cancel') return;
      if (signal.reason === 'stop') {
        if (h.task(id).status === 'running') h.events.transaction(() => { h.setStatus(id, 'queued', 'Stopped with Stop All.'); h.agentState(t.agentId, 'idle', id); });
        return;
      }
      h.finish(id, 'failed', { error: String(e.message || e).slice(0, 1000) });
    }
  }

  overBudget(t) {
    const { budget: b, usage: u } = t;
    const tokens = this.h.tokenBudget(t.id);
    if (u.steps >= b.maxSteps) return { message: `Stopped at the step limit (${b.maxSteps} model steps).`, event: { limit: 'steps', used: u.steps, max: b.maxSteps } };
    if (tokens.left <= 0) return { message: `Stopped at the token budget (${tokens.used} of ${tokens.max}${u.estimated ? ', partly estimated' : ''}).`, event: { limit: 'tokens', used: tokens.used, max: tokens.max } };
    if (u.ms >= b.maxMs) return { message: `Stopped at the time limit (${Math.round(b.maxMs / 1000)} s of work).`, event: { limit: 'time', used: u.ms, max: b.maxMs } };
    return null;
  }

  // Handles the next open tool call. Resolves true when the task must wait (approval, sub-task).
  async handle(t, call, signal) {
    const h = this.h;
    if (call.state === 'invalid') { h.completeCall(call, 'error', call.output || 'Invalid tool call.', 'refused'); return false; }
    if (call.state === 'denied') { h.completeCall(call, 'rejected', 'The user did not approve this action. Do not try it again unless the user asks.', 'denied'); return false; }
    if (call.state === 'pending') { h.requestApproval(call); return true; }
    if (call.state === 'waiting') return this.collect(t, call);
    // The owner's autonomy level for this agent decides first. A call above it is refused before any
    // approval is asked, and one approved earlier is refused too if the level was lowered since.
    if (call.state === 'planned' || call.state === 'approved') {
      const refusal = h.autonomy.refusal(t.agentId, call);
      if (refusal) {
        h.events.transaction(() => {
          for (const a of h.all("SELECT id FROM approvals WHERE call_id=? AND status='approved'", call.id)) {
            h.run("UPDATE approvals SET status='void', decided_at=COALESCE(decided_at,?) WHERE id=?", h.now(), a.id);
            h.events.append('approval.decided', { approvalId: a.id, decision: 'void' }, { agentId: t.agentId, taskId: t.id });
          }
        });
        h.completeCall(call, 'error', refusal, 'refused');
        return false;
      }
    }
    // A task that was handed a contact's record saves nothing to memory, where later tasks would
    // be handed it: its report is filed on the contact. The same for a draft of a campaign piece or
    // of a production, which the owner may drop. Refused before any approval is asked.
    const draft = call.tool === 'remember' && (call.state === 'planned' || call.state === 'approved') ? h.private(t.id) : null;
    if (draft) {
      h.completeCall(call, 'error', draft.contact ? "This task was handed a contact's record, so it saves nothing to memory. Put what matters in your reply: it is filed on the contact."
        : 'This task writes a draft for the owner, so it saves nothing to memory. Put what matters in your reply: the owner reads it as a proposal.', 'refused');
      return false;
    }
    if ((call.risk === 'write' || call.risk === 'plugin') && call.state === 'planned') { h.requestApproval(call); return true; }
    if (call.risk === 'delegate' && call.state === 'planned') return this.delegate(t, call);
    // A check waits for the user unless the user turned asking off for that check.
    if (call.risk === 'command' && call.state === 'planned') {
      if (h.dev.asks(t.projectId, call.args)) { h.requestApproval(call); return true; }
      return this.command(t, call, signal);
    }
    if (call.risk === 'write' || call.risk === 'plugin' || (call.risk === 'command' && call.state === 'approved')) {
      // Approved: the approval must be bound to exactly this call's tool and arguments (and, for a
      // plugin tool, to the plugin version that was on when the approval was asked).
      const a = h.get("SELECT digest, status FROM approvals WHERE call_id=?", call.id);
      const now = call.risk === 'plugin' ? h.plugins.digestFor(call.tool, call.args) : tools.digest(call.tool, call.args);
      if (!a || a.status !== 'approved' || a.digest !== call.digest || now !== call.digest) {
        const what = { write: 'write', command: 'check', plugin: 'plugin call' }[call.risk];
        h.completeCall(call, 'error', `This ${what} did not match its approval${call.risk === 'plugin' ? ' (the plugin changed or was turned off since)' : ''}, so it was not run.`, 'refused');
        return false;
      }
    }
    if (call.risk === 'plugin') return this.plugin(t, call, signal);
    return call.risk === 'command' ? this.command(t, call, signal) : this.execute(t, call);
  }

  // Runs a check the user defined. The task holds its slot while the check runs; cancelling the
  // task or Stop All stops the check's whole process tree.
  async command(t, call, signal) {
    const h = this.h;
    h.events.transaction(() => {
      if (call.state === 'approved') h.run("UPDATE approvals SET status='used', decided_at=COALESCE(decided_at,?) WHERE call_id=?", Date.now(), call.id); // single use
      h.callState(call.id, 'running');
      h.agentState(t.agentId, 'testing', t.id);
    });
    const started = Date.now();
    let out, ran = false;
    try { const r = await h.dev.runForAgent(t, call, signal); out = r.text; ran = r.ran; }
    catch (e) { out = 'Error: ' + (e.message || e); }
    if (!h.db.isOpen) return true;
    h.events.transaction(() => {
      h.addUsage(t.id, { ms: Date.now() - started });
      h.completeCall(call, ran ? 'done' : 'error', out, ran ? 'ok' : 'error');
    });
    return false;
  }

  // Runs an approved plugin tool in its isolated host process; cancel and Stop All kill it.
  async plugin(t, call, signal) {
    const h = this.h;
    h.events.transaction(() => {
      h.run("UPDATE approvals SET status='used', decided_at=COALESCE(decided_at,?) WHERE call_id=?", Date.now(), call.id); // single use
      h.callState(call.id, 'running');
      h.agentState(t.agentId, 'tool', t.id);
    });
    const started = Date.now();
    let out, ran = false;
    try { const r = await h.plugins.runForAgent(t, call, signal); out = r.text; ran = r.ran; }
    catch (e) { out = 'Error: ' + (e.message || e); } // stopped too: the call gets its result, the loop then sees the abort
    if (!h.db.isOpen) return true;
    h.events.transaction(() => {
      h.addUsage(t.id, { ms: Date.now() - started });
      h.completeCall(call, ran ? 'done' : 'error', out, ran ? 'ok' : 'error');
    });
    return false;
  }

  execute(t, call) {
    const h = this.h;
    h.events.transaction(() => {
      if (call.risk === 'write') h.run("UPDATE approvals SET status='used', decided_at=COALESCE(decided_at,?) WHERE call_id=?", Date.now(), call.id); // single use
      h.callState(call.id, 'running');
      h.agentState(t.agentId, 'tool', t.id);
    });
    const started = Date.now();
    let out, ok = true;
    try {
      out = MEMORY_TOOLS.includes(call.tool) ? h.memory.tool(call.tool, call.args, t)
        : GIT_TOOLS.includes(call.tool) ? h.dev.tool(call.tool, call.args, t)
        : tools.run(call.tool, call.args, h.project(t.projectId).workspace, { was: call.risk === 'write' ? h.askedState(call) : null });
    }
    catch (e) { ok = false; out = 'Error: ' + (e.message || e); }
    h.events.transaction(() => {
      h.addUsage(t.id, { ms: Date.now() - started });
      h.completeCall(call, ok ? 'done' : 'error', out, ok ? 'ok' : 'error');
    });
    return false;
  }

  delegate(t, call) {
    const h = this.h;
    const target = h.get('SELECT id FROM agents WHERE lower(name)=lower(?) AND fired_at IS NULL', call.args.agent.trim());
    let child;
    try {
      if (!target) throw Error(`There is no agent named "${call.args.agent.slice(0, 40)}".`);
      if (target.id === t.agentId) throw Error('Do this part yourself instead of delegating it to yourself.');
      // Work a schedule or a trigger started may only reach agents cleared for it, however it gets to them.
      const held = this.unattended(t) ? h.autonomy.scheduledRefusal(target.id) : null;
      if (held) throw Error(held);
      h.events.transaction(() => {
        h.agentState(t.agentId, 'collaborating', t.id);
        child = h.createTask({ projectId: t.projectId, agentId: target.id, parentId: t.id, title: call.args.title, goal: call.args.goal, budget: t.budget });
        h.callState(call.id, 'waiting', { childId: child.id });
        h.setStatus(t.id, 'waiting', 'Waiting for a sub-task.');
        h.agentState(t.agentId, 'dependencies', t.id);
      });
    } catch (e) {
      h.completeCall(call, 'error', 'Could not delegate: ' + e.message, 'error');
      return false;
    }
    return true;
  }

  // True when this task, or a task it was delegated from, belongs to a workflow run that a schedule
  // or a trigger started rather than the owner by hand.
  unattended(t) {
    const h = this.h;
    for (let cur = t, hops = 0; cur && hops < 8; hops++) {
      const run = h.get('SELECT r.trigger FROM workflow_tasks w JOIN workflow_runs r ON r.id=w.run_id WHERE w.task_id=?', cur.id);
      if (run) return run.trigger !== 'manual';
      cur = cur.parentId ? h.task(cur.parentId) : null;
    }
    return false;
  }

  // A delegated sub-task's result becomes the delegate call's output once the sub-task ends.
  collect(t, call) {
    const h = this.h;
    const child = h.task(call.childId);
    if (!TERMINAL.includes(child.status)) {
      if (t.status !== 'waiting') h.events.transaction(() => { h.setStatus(t.id, 'waiting', 'Waiting for a sub-task.'); h.agentState(t.agentId, 'dependencies', t.id); });
      return true;
    }
    const who = h.agent(child.agentId).name;
    const out = child.status === 'done' ? `${who} finished "${child.title}":\n${child.result || ''}` : `${who}'s sub-task "${child.title}" ${child.status}: ${child.error || ''}`;
    h.completeCall(call, child.status === 'done' ? 'done' : 'error', out, child.status === 'done' ? 'ok' : 'error');
    return false;
  }
}

module.exports = { Runner, LOCK, MUTEX };
