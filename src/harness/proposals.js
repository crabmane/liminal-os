'use strict';
// Proposals (the Communications Tower): work another program suggests. A proposal is a row and
// nothing else until the owner approves it. Approving it runs the same code as the owner's own
// action, with that code's own refusals, once. No tool in this file decides anything: a client can
// suggest and ask what became of its own suggestions, and that is all.
//
// What a client sends is text written by a stranger. It is shown to the owner whole, with every
// character that does not show printed as a code, and what is made of it carries the client's name.
const fs = require('node:fs');
const { createHash, randomUUID } = require('node:crypto');
const tools = require('./tools');
const { FROM_CLIENT } = require('./memory');
const { say, clean, oneLine, whole, NO_PROJECT, HIDDEN } = require('./comms-text');
const { refusedWrite } = require('./db');

const MAX_WAITING = 20, ARGS_MAX = 32 * 1024, DECIDED_MAX = 50;
const TASK_TITLE = 40, TASK_GOAL = 3700, NAME_SHORT = 24; // with the client's name in front they fit a task's own limits
const NO_AGENT = 'There is no such agent here.', NO_WORKFLOW = 'There is no such workflow here.', NO_PROPOSAL = 'There is no such proposal here.';
const ALTERED = 'This is not what the client sent. It was changed in the records after that, so it cannot be approved.';
const MOVED = 'This is not what you were shown any more, so nothing was decided. Read it again as it is now.';
const ENDED = 'This access has ended or was revoked, so what it proposed can no longer be approved.';
// Not over: nothing is decided for the owner because the clock is wrong (see state() in comms.js).
const CLOCK = 'This access is refused for now, because this computer’s clock was set back to before it was given or last tried. What it proposed can be approved when the clock is right again.';
const THEN = 'The owner decides. Nothing is changed before that.';
const UUIDISH = { type: 'string', maxLength: 64 };
const WHERE = { ...UUIDISH, description: 'The id of the project, from list_projects. Left out, the project of this access; an access to all projects has to name one.' };

// Everything a screen or a terminal would hide, obey or show as something else, as a code: control
// and format characters, marks that turn the direction of text, spaces that are not the usual one,
// fillers, half characters and characters nobody has assigned. A new line and a tab stay.
const UNSEEN = /(?![\n\t])[\p{Cc}\p{Cf}\p{Cn}\p{Co}\p{Cs}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u2800]|(?! )\p{Zs}/gu;
const shown = (text) => String(text ?? '').replace(UNSEEN, (c) => `\\u{${c.codePointAt(0).toString(16)}}`);
const line = (text) => shown(text).replace(/[\n\t]/g, (c) => (c === '\n' ? '\\u{a}' : '\\u{9}'));
const unseen = (text) => (String(text ?? '').match(UNSEEN) ?? []).length;
const short = (text, max) => { const s = shown(text); return s.length > max ? whole(s, max - 1) + '…' : s; };

// A title and a path are what the owner tells one thing from another by, so they hold nothing unseen.
function plainLine(name, text) {
  if (!text.trim() || shown(text) !== text || /[\n\t]/.test(text)) throw say(`"${name}" is one line of characters that all show.`);
  return text.trim();
}
// A task and a memory hold no control characters: one is refused by the code that makes it, the
// other would be kept without them, and then what is kept is not what the owner approved.
function words(name, text) {
  if (!text.trim()) throw say(`"${name}" is empty.`);
  if (/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text)) throw say(`"${name}" holds control characters. Take them out and propose it again.`);
  return text;
}
const workflow = (h, id) => h.get('SELECT id, name, project_id, version, definition FROM workflows WHERE id=?', id);
const covers = (g, projectId) => g.projectId === null || g.projectId === projectId;
// A task and a file belong to one project. An access to one project need not say which.
function oneProject(c, g, id) {
  const project = c.project(g, id);
  if (project === null) throw say('This tool needs "project_id".');
  return project;
}

// What a client may suggest. `run` checks and settles what is asked, so that the owner reads names
// and not blanks, and the approval is for exactly that.
const PROPOSALS = Object.freeze({
  propose_task: { can: 'propose', what: 'a new task', description: `Suggest a task for an agent. ${THEN}`,
    args: { project_id: WHERE, title: { type: 'string', minLength: 1, maxLength: TASK_TITLE }, goal: { type: 'string', minLength: 1, maxLength: TASK_GOAL, description: 'What should be done.' },
      agent_id: { ...UUIDISH, description: 'The id of the agent who should do it, from list_agents. Left out, an agent is chosen and the owner sees which.' } }, need: ['title', 'goal'],
    run(c, g, a) {
      const project_id = oneProject(c, g, a.project_id), title = plainLine('title', a.title);
      return keep(c, g, 'propose_task', { project_id, agent_id: agentFor(c, g, a.agent_id, project_id), title, goal: words('goal', a.goal) }, title);
    } },
  propose_memory: { can: 'propose', what: 'a new memory', description: `Suggest something to remember. ${THEN}`,
    args: { project_id: { ...UUIDISH, description: 'The project it is about. Left out, the project of this access, or the shared memory when it covers all projects.' }, title: { type: 'string', minLength: 1, maxLength: 120 }, text: { type: 'string', minLength: 1, maxLength: 8000 } }, need: ['title', 'text'],
    run(c, g, a) {
      const project_id = c.project(g, a.project_id), title = plainLine('title', a.title);
      return keep(c, g, 'propose_memory', { project_id, title, text: words('text', a.text) }, title);
    } },
  propose_file: { can: 'propose', what: 'a file to write', description: `Suggest a text file in a project folder. A file with that name is replaced. ${THEN}`,
    args: { project_id: WHERE, path: { type: 'string', minLength: 1, maxLength: 300, description: 'Where, inside the project folder.' }, content: { type: 'string', maxLength: ARGS_MAX } }, need: ['path', 'content'],
    run(c, g, a) {
      const project_id = oneProject(c, g, a.project_id), file = plainLine('path', a.path);
      // Only the shape of the path is judged here. What is on the disk is looked at when it is approved, and never told to the client.
      if (/^[\\/]|^[a-zA-Z]:/.test(file) || file.split(/[\\/]/).some((p) => p === '..' || tools.repoFolder(p))) throw say('"path" is a place inside the project folder.');
      return keep(c, g, 'propose_file', { project_id, path: file, content: a.content }, file);
    } },
  propose_workflow_run: { can: 'propose', what: 'a workflow to start', description: `Suggest that a workflow is started. ${THEN}`,
    args: { workflow_id: { ...UUIDISH, description: 'The id of the workflow, from list_workflows.' } }, need: ['workflow_id'],
    run(c, g, a) {
      const w = workflow(c.h, a.workflow_id);
      if (!w || !covers(g, w.project_id)) throw say(NO_WORKFLOW);
      return keep(c, g, 'propose_workflow_run', { workflow_id: w.id, version: w.version, project_id: w.project_id }, w.name);
    } },
  proposal_status: { can: 'propose', what: null, description: 'What became of a proposal of this access.', args: { id: { ...UUIDISH, description: 'The id the proposal was answered with.' } }, need: ['id'],
    run(c, g, a) {
      const r = c.h.get('SELECT * FROM mcp_requests WHERE id=? AND grant_id=?', a.id, g.id);
      if (!r) throw say(NO_PROPOSAL);
      // The reason of a refusal is the owner's: it can name an agent, a path or a rule the client was never told.
      // What was made is told as made. Whether a task or a workflow has run since is not looked up, so it is not said.
      const made = { propose_task: `a task was made from it. Whether that task has run is not said here. Task: ${r.result_ref}`, propose_workflow_run: 'the workflow was started. Whether it has finished is not said here.' };
      return { pending: 'Waiting for the owner. Nothing has been changed.', denied: 'The owner did not approve it. Nothing was changed.', void: 'It was set aside without being carried out. Nothing was changed.',
        approved: 'The owner approved it. It is not known here whether it was carried out.', failed: 'The owner approved it, but it could not be carried out.', done: `The owner approved it, and ${made[r.tool] ?? 'it was carried out.'}` }[r.status];
    } },
});

// Who gets a suggested task. An agent is named only by an access that may read who there is, and
// the refusal is the same whether that agent is unknown, gone, or not for this access to name.
// Left out, it is the agent who last worked in the project, else the one hired first. A task that no
// road may show counts for nothing here, or the answer would tell who was given a contact's record.
function agentFor(c, g, id, projectId) {
  const h = c.h, free = 'a.fired_at IS NULL AND a.suspended_at IS NULL';
  if (id !== undefined) {
    if (!g.capabilities.includes('agents.read') || !h.get(`SELECT 1 FROM agents a WHERE a.id=? AND ${free}`, id)) throw say(NO_AGENT);
    return id;
  }
  const r = h.get(`${HIDDEN} SELECT a.id FROM agents a LEFT JOIN tasks t ON t.agent_id=a.id AND t.project_id=? AND t.id NOT IN (SELECT id FROM hidden) WHERE ${free} GROUP BY a.id ORDER BY MAX(t.created_at) IS NULL, MAX(t.created_at) DESC, a.created_at, a.rowid LIMIT 1`, projectId);
  if (!r) throw say('There is no agent to give it to.');
  return r.id;
}
const seal = (grantId, tool, args) => tools.digest(tool, { grantId, args });
function record(c, r, status) { c.h.events.append('mcp.request', { requestId: r.id, grantId: r.grant_id, tool: r.tool, state: status }); }

function keep(c, g, tool, args, about) {
  const raw = JSON.stringify(args), texts = Object.values(args).filter((v) => typeof v === 'string');
  if (Buffer.byteLength(raw) > ARGS_MAX) throw say('A proposal holds at most 32 KB.');
  if (texts.some((v) => !v.isWellFormed())) throw say('This holds half a character, so it could not be kept as you sent it.');
  // Nothing secret goes into a record, and the owner must be able to approve exactly what was sent.
  if (texts.some((v) => clean(v) !== v)) throw say('This holds what looks like a key or a password. Take it out and propose it again.');
  const r = { id: randomUUID(), grant_id: g.id, tool };
  c.h.events.transaction(() => {
    c.check(g.id, 'propose', args.project_id); // again under the lock: an access that was revoked meanwhile leaves nothing waiting
    if (c.h.get("SELECT COUNT(*) n FROM mcp_requests WHERE grant_id=? AND status='pending'", g.id).n >= MAX_WAITING) throw say(`${MAX_WAITING} proposals are waiting. The owner decides on those first.`);
    c.h.run("INSERT INTO mcp_requests(id,grant_id,tool,args,digest,summary,status,created_at) VALUES(?,?,?,?,?,?,'pending',?)", r.id, g.id, tool, raw, seal(g.id, tool, args), whole(`${PROPOSALS[tool].what}: ${oneLine(about)}`, 300), c.h.now());
    record(c, r, 'pending');
  });
  return `Waiting for the owner. Nothing has been changed.\nProposal: ${r.id}`;
}

// ---- the owner's side ----
// What keep() writes for each kind, name by name. A row from a restored backup can hold anything and
// still have the digest that fits it, so a row that is not this shape counts as changed.
const TEXT = (v) => typeof v === 'string';
const KEPT = { propose_task: { project_id: TEXT, agent_id: TEXT, title: TEXT, goal: TEXT }, propose_memory: { project_id: (v) => v === null || TEXT(v), title: TEXT, text: TEXT },
  propose_file: { project_id: TEXT, path: TEXT, content: TEXT }, propose_workflow_run: { workflow_id: TEXT, version: Number.isSafeInteger, project_id: TEXT } };
function parsed(r) {
  try {
    const args = JSON.parse(r.args), kept = Object.hasOwn(KEPT, r.tool) ? Object.entries(KEPT[r.tool]) : null;
    return kept && seal(r.grant_id, r.tool, args) === r.digest && Object.keys(args).length === kept.length
      && kept.every(([name, fits]) => Object.hasOwn(args, name) && fits(args[name])) ? args : null;
  } catch { return null; }
}
// Names for the owner, and the client's text whole. Only what is marked `long` may be more than one
// line: a line end anywhere else is a code too, so no text can pass for a line of the screen's own.
function fields(c, r, a, client) {
  const h = c.h, name = (table, id) => shown(h.get(`SELECT name FROM ${table} WHERE id=?`, id)?.name ?? '(gone)'), F = (label, text, long = false) => ({ label, text: long ? shown(text) : line(text), long });
  const project = a.project_id == null ? null : F('Project', name('projects', a.project_id));
  if (r.tool === 'propose_task') return [project, F('For', name('agents', a.agent_id) + (h.get('SELECT 1 FROM agents WHERE id=?', a.agent_id) && h.agent(a.agent_id).scripted ? ', scripted (not AI)' : '')), F('Title', a.title), F('Goal', a.goal, true)];
  if (r.tool === 'propose_memory') return [F('Kept in', a.project_id == null ? 'the shared memory, for every project' : `the memory of the project ${name('projects', a.project_id)}`), F('Recorded as', `imported from ${client}, not as your words`), F('Title', a.title), F('Text', a.text, true)];
  if (r.tool === 'propose_file') return [project, F('File', a.path), F('There now', thereNow(h, a)), F('Would hold', a.content, true)];
  const w = workflow(h, a.workflow_id);
  let steps = [];
  try { steps = JSON.parse(w.definition).steps.map((s) => s.title); } catch {}
  return [F('Workflow', w?.name ?? '(gone)'), project, F('Steps', steps.join('\n') || '(none)', true)].filter(Boolean);
}
function thereNow(h, a) {
  try {
    const st = fs.lstatSync(tools.inside(h.project(a.project_id).workspace, a.path).abs, { throwIfNoEntry: false });
    if (st?.isFile() && st.nlink > 1) return 'A file that has another name (a hard link). It cannot be written over.';
    return !st ? 'Nothing. This would be a new file.' : st.isFile() ? `A file of ${st.size.toLocaleString('en-US')} bytes. It would be replaced.` : 'A folder. No file can be written over it.';
  } catch (e) { return `It cannot be written: ${e.code ? 'the place could not be looked at.' : e.message}`; }
}
// How it ended, in words, for the window and the terminal alike. Null while it waits. It says what
// was done then: a task may have run or been cancelled since.
function ending(r) {
  const did = { propose_task: 'A task was made from it.', propose_memory: 'The memory was saved, as imported from that client.', propose_file: 'The file was written.', propose_workflow_run: 'The workflow was started.' };
  return { pending: null, denied: 'Denied. Nothing was changed.', void: `Set aside. Nothing was changed.${r.error === null ? '' : ' ' + line(r.error)}`, approved: 'Approved, but it is not known whether it was carried out. It is not tried again.',
    done: `Approved. ${did[r.tool] ?? 'It was carried out.'}`, failed: `Not carried out. ${line(r.error)}` }[r.status];
}
function view(c, r) {
  const g = c.h.get('SELECT * FROM mcp_grants WHERE id=?', r.grant_id), a = parsed(r), state = g ? c.state(g) : 'revoked', client = `“${line(g?.name ?? '(gone)')}”`;
  const why = r.status !== 'pending' ? null : state === 'clock' ? CLOCK : state !== 'open' ? ENDED : !a ? ALTERED : null;
  const x = { id: r.id, grantId: r.grant_id, client, tool: r.tool, what: Object.hasOwn(PROPOSALS, r.tool) ? PROPOSALS[r.tool].what ?? 'something else' : 'something else', status: r.status, summary: line(r.summary), at: r.created_at, decidedAt: r.decided_at,
    resultRef: r.result_ref, error: r.error === null ? null : line(r.error), ending: ending(r), fields: a ? fields(c, r, a, client) : [], hidden: a ? Object.values(a).reduce((n, v) => n + (typeof v === 'string' ? unseen(v) : 0), 0) : 0, canApprove: r.status === 'pending' && !why, why };
  // One mark for all of what is shown here. A screen gives it back with the decision (see decide).
  return { ...x, mark: createHash('sha256').update(JSON.stringify([x.id, x.grantId, client, x.what, x.fields, x.hidden, why])).digest('hex') };
}
// Longest wait first; or the newest that were decided.
function requests(c, { status = 'pending' } = {}) {
  if (!['pending', 'decided'].includes(status)) throw Error('Ask for what is pending or for what was decided.');
  return (status === 'pending' ? c.h.all("SELECT * FROM mcp_requests WHERE status='pending' ORDER BY created_at, rowid")
    : c.h.all("SELECT * FROM mcp_requests WHERE status<>'pending' ORDER BY COALESCE(decided_at, created_at) DESC, rowid DESC LIMIT ?", DECIDED_MAX)).map((r) => view(c, r));
}
// How many wait: the one count that every screen adds to what waits for the owner.
const waiting = (c) => c.h.get("SELECT COUNT(*) AS n FROM mcp_requests WHERE status='pending'").n;
const row = (c, id) => {
  const r = typeof id === 'string' ? c.h.get('SELECT * FROM mcp_requests WHERE id=?', id) : null;
  if (!r) throw Error('No such proposal.');
  return r;
};

// Each approved proposal, through the code the owner's own action goes through. The client's name is
// put in front of a task's title and goal, so that it is there wherever that text is shown or sent.
const DO = {
  propose_task: (h, a, name) => h.createTask({ projectId: a.project_id, agentId: a.agent_id, title: `From client ${short(name, NAME_SHORT)}: ${a.title}`,
    goal: `Suggested by an outside client, “${short(name, 60)}”, and approved by the owner. The client wrote what follows.\n\n${a.goal}` }).id,
  propose_memory: (h, a, name) => h.memory.create({ ...(a.project_id === null ? { scope: 'colony' } : { scope: 'project', ownerId: a.project_id }), title: a.title, body: a.text, source: 'import', sourceRef: FROM_CLIENT + name }).id,
  propose_file: (h, a) => { tools.run('write_file', { path: a.path, content: a.content }, h.project(a.project_id).workspace); return a.path; },
  propose_workflow_run: (h, a) => {
    const w = workflow(h, a.workflow_id);
    if (!w || w.version !== a.version || w.project_id !== a.project_id) throw Error('This workflow was changed after the client proposed to start it. Start it yourself if you still want it.');
    return h.automation.start(w.id).id;
  },
};
const reason = (e) => (/^E[A-Z]+$/.test(e?.code ?? '') ? `The file could not be written (${e.code}).` : whole(clean(e?.message ?? e), 400));

// No code on this error: the window would show the code in place of the words.
const saved = (work) => { try { return work(); } catch (e) { if (!refusedWrite(e)) throw e; throw Object.assign(Error('The database was busy or could not be written, so nothing was decided. Try again.'), { errcode: e.errcode }); } };

// The owner's decision, once. The claim is made under the write lock, so of two processes that decide
// at the same moment one is told it was already decided. A record is made in the same piece as the claim: a
// database that is busy or full, or a process that dies, leaves the proposal waiting and nothing made. A
// file is written after it. If the process dies in between, the row stays "approved": it is never carried
// out twice, and it never says "done" when it is not known.
// `mark` is what the owner was shown. When it is given and the proposal, or what it is about, reads
// differently now (the file is there after all, the workflow has other steps), nothing is decided.
function decide(c, id, decision, mark) {
  if (decision !== 'approve' && decision !== 'deny') throw Error('Approve or deny.');
  const h = c.h, end = (r, from, status, ref = null, error = null) => {
    if (h.run('UPDATE mcp_requests SET status=?, result_ref=?, error=?, decided_at=? WHERE id=? AND status=?', status, ref, error, h.now(), r.id, from).changes !== 1) throw Error('That proposal was already decided.');
    record(c, r, status);
  };
  const job = saved(() => h.events.transaction(() => {
    const r = row(c, id);
    if (r.status !== 'pending') throw Error(`That proposal was already decided: ${r.status}.`);
    if (mark !== undefined && mark !== view(c, r).mark) throw Error(MOVED);
    if (decision === 'deny') { end(r, 'pending', 'denied'); return null; }
    const g = c.live(r.grant_id), a = parsed(r);
    if (!g && c.state(c.h.get('SELECT * FROM mcp_grants WHERE id=?', r.grant_id) ?? {}) === 'clock') throw Error(CLOCK);
    if (!g || !g.capabilities.includes('propose')) { end(r, 'pending', 'void', null, ENDED); return null; }
    if (!a) { end(r, 'pending', 'failed', null, ALTERED); return null; }
    if (a.project_id === null ? g.projectId !== null : !covers(g, a.project_id)) { end(r, 'pending', 'failed', null, NO_PROJECT); return null; }
    end(r, 'pending', 'approved');
    const work = () => DO[r.tool](h, a, g.name);
    if (r.tool === 'propose_file') return { r, work };
    try { h.events.attempt(() => end(r, 'approved', 'done', work())); }
    catch (e) { if (refusedWrite(e)) throw e; end(r, 'approved', 'failed', null, reason(e)); }
    return null;
  }));
  if (job) {
    const { r, work } = job;
    let ref, failed = null;
    try { ref = work(); } catch (e) { failed = reason(e); }
    h.events.transaction(() => (failed === null ? end(r, 'approved', 'done', ref) : end(r, 'approved', 'failed', null, failed)));
  }
  h.changed();
  return view(c, row(c, id));
}
// What waited under an access that is over. Called where the access is revoked, in that transaction.
function setAside(c, grantId) {
  for (const r of c.h.all("SELECT * FROM mcp_requests WHERE grant_id=? AND status='pending'", grantId)) {
    c.h.run("UPDATE mcp_requests SET status='void', decided_at=? WHERE id=?", c.h.now(), r.id);
    record(c, r, 'void');
  }
}

module.exports = { PROPOSALS, requests, waiting, decide, setAside, shown, unseen, MAX_WAITING, ARGS_MAX };
