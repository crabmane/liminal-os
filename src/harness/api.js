'use strict';
// Routes of the headless API over one world's Harness and Runner. server.js serves them on
// loopback with the world's token; this file only maps requests onto harness calls.
const { dispatchBudget } = require('./task-budget');
const ID = '([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})';
const PID = '([a-z][a-z0-9-]{1,29})';
const at = (p) => new RegExp('^/v1/' + p.replace(/:id/g, ID).replace(/:pid/g, PID) + '$');

function object(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw Error('Send a JSON object.');
  return body;
}
function int(raw, fallback) {
  if (raw == null || raw === '') return fallback;
  if (!/^\d{1,15}$/.test(raw)) throw Error('Numbers in the query must be whole numbers.');
  return Number(raw);
}

// Edition-neutral summary of stored task states, not telemetry or a control API.
function coreSummary(h, runner) {
  const tasks = { queued: 0, running: 0, waiting: 0, done: 0, failed: 0, cancelled: 0, other: 0 };
  for (const { status, count } of h.all('SELECT status, COUNT(*) AS count FROM tasks GROUP BY status')) {
    const state = status === 'approval' ? 'waiting' : status;
    tasks[Object.hasOwn(tasks, state) ? state : 'other'] += count;
  }
  return { version: 1, operation: 'core_summary', edition: 'electron',
    available: true, dispatch_paused: runner.paused === true, tasks };
}

const localState = (s) => s === 'approval' ? 'waiting' :
  ['queued', 'running', 'waiting', 'done', 'failed', 'cancelled'].includes(s) ? s : 'other';

function taskTrace(h, id) {
  const task = h.get('SELECT status FROM tasks WHERE id=?', id);
  const report = { version: 1, operation: 'task_trace', edition: 'electron',
    available: !!task, state: null, recent: [] };
  if (!task) return report;
  report.state = localState(task.status);
  // Select only bounded enum data, never the event body, reason or task identifiers.
  report.recent = h.all(`SELECT type, CASE WHEN json_valid(data) THEN
    json_extract(data, '$.status') END AS status
    FROM events WHERE task_id=? AND type IN ('task.created','task.state')
    ORDER BY id DESC LIMIT 16`, id).reverse()
    .map(e => e.type === 'task.created' ? 'queued' : localState(e.status));
  return report;
}

// A separately authenticated observer sees only aggregate counts. No task IDs, names,
// content, provider config, memory, events, or write routes belong on this listener.
function observerRoutes(h, runner) {
  return [{ method: 'GET', path: at('core-summary'), run: () => coreSummary(h, runner) }];
}

// Independent capability: one explicitly selected active identity, no arbitrary ID queries.
// Only aggregate task counts and the bound identity are returned, no titles or credentials.
function crewObserverScope(h, agentId) {
  if (!new RegExp('^' + ID + '$').test(agentId)) throw Error('Choose one exact agent UUID.');
  const agent = h.get('SELECT employment_version FROM agents WHERE id=? AND fired_at IS NULL', agentId);
  if (!agent || !Number.isSafeInteger(agent.employment_version) || agent.employment_version < 0)
    throw Error('Choose an active agent.');
  const version = agent.employment_version;
  return { tokenName: 'crew-observer-token-' + agentId + '-v' + version, routes: [{ method: 'GET', path: at('crew-summary'), run: () => {
    const report = { version: 1, operation: 'crew_summary', edition: 'electron',
      agent_id: agentId, available: false, tasks: null };
    if (!h.get('SELECT id FROM agents WHERE id=? AND fired_at IS NULL AND employment_version=?', agentId, version)) return report;
    const tasks = { queued: 0, running: 0, waiting: 0, done: 0, failed: 0, cancelled: 0, other: 0 };
    for (const { status, count } of h.all('SELECT status, COUNT(*) AS count FROM tasks WHERE agent_id=? GROUP BY status', agentId))
      tasks[localState(status)] += count;
    return { ...report, available: true, tasks };
  } }] };
}

function routes(h, runner) {
  return [
    ...observerRoutes(h, runner),
    { method: 'GET', path: at('task-trace/:id'), run: (m) => taskTrace(h, m[1]) },
    { method: 'GET', path: at('state'), run: () => ({ ...h.state(), runner: runner.status() }) },
    { method: 'GET', path: at('events'), run: (m, b, url) => h.events.list({ after: int(url.searchParams.get('after'), 0), limit: int(url.searchParams.get('limit'), 200), taskId: url.searchParams.get('task') || null }) },
    { method: 'POST', path: at('agents'), run: (m, b) => h.createAgent(object(b)) },
    { method: 'POST', path: at('agents/:id'), run: (m, b) => h.updateAgent(m[1], object(b)) },
    { method: 'POST', path: at('projects'), run: (m, b) => h.createProject(object(b)) },
    { method: 'POST', path: at('tasks'), run: (m, b) => {
      const input = object(b);
      if ('parentId' in input) throw Error('Sub-tasks are made by agents with the delegate tool.');
      return h.createTask(input);
    } },
    { method: 'GET', path: at('tasks/:id'), run: (m) => { const task=h.task(m[1]); return { ...task, dispatchBudget: dispatchBudget(h,task), messages: h.messages(m[1]) }; } },
    { method: 'POST', path: at('tasks/:id/cancel'), run: (m) => ({ cancelled: runner.cancel(m[1]) }) },
    { method: 'POST', path: at('approvals/:id'), run: (m, b) => h.decide(m[1], object(b).decision) },
    { method: 'POST', path: at('tasks/:id/priority'), run: (m, b) => h.setPriority(m[1], object(b).priority) },
    { method: 'GET', path: at('departments'), run: () => h.departments() },
    { method: 'POST', path: at('departments'), run: (m, b) => h.createDepartment(object(b)) },
    { method: 'POST', path: at('departments/:id/remove'), run: (m) => { h.removeDepartment(m[1]); return { removed: m[1] }; } },
    { method: 'POST', path: at('agents/:id/department'), run: (m, b) => h.assignDepartment(m[1], object(b).departmentId ?? null) },
    { method: 'GET', path: at('board'), run: (m, b, url) => h.board({ projectId: url.searchParams.get('project') || null, departmentId: url.searchParams.get('department') || null }) },
    { method: 'GET', path: at('usage'), run: () => h.usage() },
    { method: 'GET', path: at('memories'), run: (m, b, url) => h.memory.list({ scope: url.searchParams.get('layer') || null, ownerId: url.searchParams.get('owner') || null,
      q: url.searchParams.get('q') || '', limit: int(url.searchParams.get('limit'), 50), offset: int(url.searchParams.get('offset'), 0) }) },
    { method: 'POST', path: at('memories'), run: (m, b) => { const i = object(b); return h.memory.create({ scope: i.scope, ownerId: i.ownerId ?? null, title: i.title, body: i.body }); } },
    { method: 'POST', path: at('memories/ingest'), run: (m, b) => { const i = object(b); return h.memory.ingest({ scope: i.scope, ownerId: i.ownerId ?? null, name: i.name, text: i.text }); } },
    { method: 'POST', path: at('memories/consolidate'), run: () => h.memory.consolidate() },
    { method: 'GET', path: at('memories/export'), run: () => h.memory.export() },
    { method: 'POST', path: at('memories/import'), run: (m, b) => h.memory.import(object(b)) },
    { method: 'GET', path: at('memories/:id'), run: (m) => ({ ...h.memory.get(m[1]), history: h.memory.history(m[1]) }) },
    { method: 'POST', path: at('memories/:id'), run: (m, b) => h.memory.update(m[1], object(b)) },
    { method: 'POST', path: at('memories/:id/delete'), run: (m) => h.memory.remove(m[1]) },
    { method: 'GET', path: at('workflow-templates'), run: () => h.automation.templates() },
    { method: 'GET', path: at('workflows'), run: () => h.automation.list() },
    { method: 'POST', path: at('workflows'), run: (m, b) => h.automation.create(object(b)) },
    { method: 'POST', path: at('workflows/from-template'), run: (m, b) => h.automation.fromTemplate(object(b)) },
    { method: 'POST', path: at('workflows/import'), run: (m, b) => { const i = object(b); return h.automation.import(object(i.workflow), { projectId: i.projectId }); } },
    { method: 'GET', path: at('workflows/:id'), run: (m) => h.automation.get(m[1]) },
    { method: 'POST', path: at('workflows/:id'), run: (m, b) => h.automation.update(m[1], object(b)) },
    { method: 'POST', path: at('workflows/:id/delete'), run: (m) => h.automation.remove(m[1]) },
    { method: 'POST', path: at('workflows/:id/run'), run: (m, b) => h.automation.start(m[1], { input: object(b ?? {}).input ?? '' }) },
    { method: 'GET', path: at('workflows/:id/export'), run: (m) => h.automation.export(m[1]) },
    { method: 'GET', path: at('workflow-runs'), run: (m, b, url) => h.automation.runs({ workflowId: url.searchParams.get('workflow') || null, limit: int(url.searchParams.get('limit'), 30) }) },
    { method: 'GET', path: at('workflow-runs/:id'), run: (m) => h.automation.run(m[1]) },
    { method: 'POST', path: at('workflow-runs/:id/cancel'), run: (m) => h.automation.cancel(m[1]) },
    { method: 'POST', path: at('workflow-runs/:id/decide'), run: (m, b) => { const i = object(b); return h.automation.decide(m[1], i.step, i.decision); } },
    // Development tools. Reading, committing and running checks the user already defined; the API
    // cannot define a check or import a folder (those need the desktop's confirmation or the CLI).
    { method: 'GET', path: at('projects/:id/repo'), run: (m) => h.dev.status(m[1]) },
    { method: 'GET', path: at('projects/:id/repo/diff'), run: (m, b, url) => h.dev.diff(m[1], { file: url.searchParams.get('file') || null }) },
    { method: 'GET', path: at('projects/:id/repo/log'), run: (m, b, url) => h.dev.log(m[1], { limit: int(url.searchParams.get('limit'), 20) }) },
    { method: 'POST', path: at('projects/:id/repo/commit'), run: (m, b) => h.dev.commit(m[1], object(b).message, { by: 'user' }) },
    { method: 'GET', path: at('projects/:id/repo/patch'), run: (m) => h.dev.patch(m[1]) },
    { method: 'GET', path: at('projects/:id/checks'), run: (m) => h.dev.checks({ projectId: m[1] }) },
    { method: 'GET', path: at('projects/:id/check-runs'), run: (m, b, url) => h.dev.checkRuns({ projectId: m[1], limit: int(url.searchParams.get('limit'), 20) }) },
    { method: 'POST', path: at('checks/:id/run'), run: (m) => {
      if (runner.paused) throw Error('Stop All is on. Resume first.');
      return { id: h.dev.startCheck(m[1], { by: 'user' }).id };
    } },
    { method: 'GET', path: at('check-runs/:id'), run: (m) => h.dev.checkRun(m[1]) },
    { method: 'POST', path: at('check-runs/:id/cancel'), run: (m) => h.dev.cancelCheckRun(m[1]) },
    // Plugins. Reading, and turning one off; installing and turning on need the desktop's
    // review of the permissions or the CLI.
    { method: 'GET', path: at('plugins'), run: () => ({ installed: h.plugins.list(), catalog: h.plugins.catalog(), themes: h.plugins.themes(), theme: h.plugins.theme() }) },
    { method: 'GET', path: at('plugins/:pid'), run: (m) => h.plugins.info(m[1]) },
    { method: 'POST', path: at('plugins/:pid/off'), run: (m) => h.plugins.enable(m[1], false) },
    // Workers (Relay Tower). Listing, join codes and revoking; turning the link on or choosing a
    // network address needs the desktop's confirmation or the CLI.
    { method: 'GET', path: at('workers'), run: () => ({ ...h.workers.status(), workers: h.workers.list() }) },
    { method: 'POST', path: at('workers/enroll'), run: () => h.workers.enroll() },
    { method: 'POST', path: at('workers/:id/revoke'), run: (m) => h.workers.revoke(m[1]) },
    { method: 'POST', path: at('workers/:id/forget'), run: (m) => h.workers.forget(m[1]) },
    { method: 'GET', path: at('worker-jobs'), run: (m, b, url) => h.workers.recent({ limit: int(url.searchParams.get('limit'), 30) }) },
    { method: 'POST', path: at('stop'), run: () => { runner.stopAll(); return runner.status(); } },
    { method: 'POST', path: at('resume'), run: () => { runner.resume(); return runner.status(); } },
  ];
}

module.exports = { routes, observerRoutes, crewObserverScope };
