'use strict';
// Autonomy levels (Enterprise District, phase 2b). How far one agent may go, set by the owner and
// by nothing else: no tool an agent can call, no rank, no experience, no review and no text in a
// task, a memory or a policy changes a level.
//
// The levels only ever take away from what the harness already allowed. Level 5 is exactly what
// every agent could do before levels existed, so a world saved earlier behaves as it did. Each
// lower level removes one kind of action, and what remains keeps its own rule: a write still
// needs an approval bound to that exact call, a check still asks where the owner said it should.
//
// A suspended agent is given no new task and none of its queued tasks is started. What it already
// finished stays on file.
const LEVELS = Object.freeze([
  { level: 0, name: 'Read-only', allows: 'Reads the workspace, the repository and the memory it may see. Changes nothing.' },
  { level: 1, name: 'Research and recommendations', allows: 'Also saves notes to memory, each with your approval.' },
  { level: 2, name: 'Drafting and local preparation', allows: 'Also writes files in the project workspace, each with your approval.' },
  { level: 3, name: 'Approved, bounded execution', allows: 'Also commits, runs the checks you defined and uses plugin tools, each under its own approval rule.' },
  { level: 4, name: 'Scheduled execution', allows: 'Also takes steps in workflows that start on a schedule or a trigger you set.' },
  { level: 5, name: 'Delegation', allows: 'Also hands work to other agents, two levels deep and three at a time at most.' },
].map(Object.freeze));
const TOP = LEVELS.length - 1;
const SCHEDULED = 4;
const STALE = 'This file changed since you opened it. Reload and try again.';

// The lowest level at which a planned tool call may go ahead.
function needs(call) {
  if (call.risk === 'read') return 0;
  if (call.risk === 'delegate') return 5;
  if (call.risk === 'write') return call.tool === 'remember' ? 1 : call.tool === 'write_file' ? 2 : 3;
  return 3; // a check (command), a plugin tool, and any kind added later until it is placed here
}
function stale(have, expected) {
  if (!Number.isSafeInteger(expected) || expected !== have) throw Error(STALE);
}

class Autonomy {
  constructor(harness) { this.h = harness; }

  ladder() { return LEVELS.map((l) => ({ ...l })); }
  row(id) {
    const r = this.h.get('SELECT name, autonomy, suspended_at, file_revision FROM agents WHERE id=?', id);
    if (!r) throw Error('No such agent.');
    return r;
  }
  of(id) {
    const r = this.row(id);
    return { level: r.autonomy, name: LEVELS[r.autonomy].name, allows: LEVELS[r.autonomy].allows, suspended: r.suspended_at != null, suspendedAt: r.suspended_at, revision: r.file_revision };
  }

  // What the runner asks before it lets a planned call go on. Null means go on; a string is the
  // refusal the agent is told, and nothing is run and no approval is asked.
  refusal(agentId, call) {
    const r = this.row(agentId), need = needs(call);
    if (r.autonomy >= need) return null;
    return `Not allowed at your autonomy level (${r.autonomy}, ${LEVELS[r.autonomy].name.toLowerCase()}): ${call.tool} needs level ${need}. `
      + 'Do not try it again. Say in your answer what you would have done, so the user can decide.';
  }
  // The tools a model is offered: none above the agent's level, so it is not invited to try one.
  offered(agentId, definitions, riskOf) {
    const level = this.row(agentId).autonomy;
    return definitions.filter((d) => needs({ tool: d.function.name, risk: riskOf(d.function.name) }) <= level);
  }
  // Why an agent may not take a step in a run that a schedule or a trigger started, or null.
  scheduledRefusal(agentId) {
    const r = this.row(agentId);
    return r.autonomy >= SCHEDULED ? null : `${r.name} is at autonomy level ${r.autonomy} (${LEVELS[r.autonomy].name.toLowerCase()}); scheduled and triggered work needs level ${SCHEDULED}. Start this workflow by hand, or raise the level in HR.`;
  }
  // Why an agent takes no new task, or null.
  taskRefusal(agentId) {
    const r = this.row(agentId);
    return r.suspended_at == null ? null : `${r.name} is suspended. Reinstate them in HR first.`;
  }

  // The owner's decision, in either direction. `expected` is the file revision last read.
  set(id, level, expected) {
    if (!Number.isSafeInteger(level) || level < 0 || level > TOP) throw Error('Choose an autonomy level from 0 to 5.');
    const h = this.h;
    h.events.transaction(() => {
      const a = h.activeAgent(id), r = this.row(id);
      stale(r.file_revision, expected);
      if (r.autonomy === level) return;
      h.run('UPDATE agents SET autonomy=?, file_revision=file_revision+1, updated_at=? WHERE id=?', level, h.now(), id);
      h.events.append('hr.autonomy', { name: a.name, from: r.autonomy, to: level }, { agentId: id });
    });
    h.changed();
    return this.of(id);
  }

  suspend(id, expected, suspended = true) {
    if (typeof suspended !== 'boolean') throw Error('Invalid choice.');
    const h = this.h;
    h.events.transaction(() => {
      const a = h.activeAgent(id), r = this.row(id);
      stale(r.file_revision, expected);
      if ((r.suspended_at != null) === suspended) return;
      h.run('UPDATE agents SET suspended_at=?, file_revision=file_revision+1, updated_at=? WHERE id=?', suspended ? h.now() : null, h.now(), id);
      h.events.append('hr.suspended', { name: a.name, suspended }, { agentId: id });
    });
    h.changed();
    return this.of(id);
  }
}

// For a restored backup: a level outside the ladder becomes the lowest one, never the highest.
function restoreAutonomy(db) {
  db.exec(`UPDATE agents SET autonomy=0 WHERE typeof(autonomy)<>'integer' OR autonomy<0 OR autonomy>${TOP};
    UPDATE agents SET suspended_at=NULL WHERE suspended_at IS NOT NULL AND (typeof(suspended_at)<>'integer' OR suspended_at<0 OR suspended_at>${Number.MAX_SAFE_INTEGER});`);
}

module.exports = { Autonomy, restoreAutonomy, LEVELS, needs, SCHEDULED, STALE };
