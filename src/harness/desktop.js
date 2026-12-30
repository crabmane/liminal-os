'use strict';
// The desktop app's door into the harness. One Harness + Runner per world, opened when the
// world is first used and closed when it is archived or the app quits. No Electron here, so
// node:test drives it directly; main.js only maps IPC names onto actions().
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID, randomBytes } = require('node:crypto');
const { Harness, readGodotCard, readCrewFile } = require('./index');
const { Runner } = require('./runner');
const providers = require('./providers');
const avatars = require('./avatar');
const tools = require('./tools');
const { INGEST_MAX, KINDS: MEMORY_KINDS } = require('./memory');
const plugins = require('./plugins');
const workerLink = require('./workers');
const { serve } = require('./server');
const { hookRoute } = require('./api');
const { SAFE_WORDS } = require('../desktop/safe-start');
const { assignOffice, officeView } = require('./office');
const { assignClass, classView } = require('./classes');
const ORG = require('./org');
const ACADEMY = require('./academy');
const TREASURY = require('./treasury');
const CRM = require('./crm');
const LEDGER = require('./ledger');
const CAMPAIGNS = require('./campaigns');
const SITES = require('./web-studio');
const MEDIA = require('./media');
const { register, STATES } = require('./integrations');

// How often the window looks for what a client did in another process (see HarnessHub.tail).
const TAIL_MS = 2000;

// The window offers only providers that stay on this computer or use the user's own Claude Code
// sign-in. A remote endpoint (which needs a key in an environment variable) is set up from the
// CLI or the loopback API, never from the renderer.
function desktopProvider(input) {
  if (!input || typeof input !== 'object') throw Error('Choose a provider.');
  if (input.kind === 'scripted') return providers.validate({ kind: 'scripted', script: demo(input.demo) });
  if (input.kind === 'worker') {
    const inner = input.provider;
    if (!inner || typeof inner !== 'object' || !providers.ON_WORKER.includes(inner.kind)) throw Error('A worker runs Ollama, Claude Code or the scripted demo.');
    return providers.validate({ kind: 'worker', worker: input.worker ?? null, provider: inner.kind === 'scripted' ? { kind: 'scripted', script: demo(inner.demo) } : inner });
  }
  if (input.kind === 'openai-compatible' && (input.remote || input.keyEnv)) throw Error('Remote endpoints and key variables are set up with the harness command line, not from the window.');
  const p = providers.validate(input);
  if (p.kind === 'openai-compatible' && p.remote) throw Error('Only an endpoint on this computer can be used from the window.');
  return p;
}

// A fixed, labelled walk through the tools so the approval flow can be seen without a model.
const DEMO_SCRIPT = Object.freeze([
  { say: 'Looking at the workspace first.', tool: { name: 'list_files', arguments: { path: '.' } } },
  { say: 'I will leave a short log for the colony.', tool: { name: 'write_file', arguments: { path: 'colony-log.md', content: '# Colony log\n\nThis file was written by the scripted demo (not AI) after you approved it.\n' } } },
  { say: 'Scripted demo finished. No model was used.' },
]);
// A second fixed walk, for the Web Studio: the same approval flow with a small page. Its words are
// fixed here, it always writes site/index.html and site/style.css whatever it is asked, and it is
// labelled scripted (not AI) like the first. The window cannot write a script; it can only name one of these.
const SITE_TEMPLATE = path.join(__dirname, 'site-templates', 'plain');
const SITE_DEMO_SCRIPT = Object.freeze([
  { say: 'Looking at the site folder first.', tool: { name: 'list_files', arguments: { path: 'site' } } },
  { say: 'I will write the page.', tool: { name: 'write_file', arguments: { path: 'site/index.html', content: fs.readFileSync(path.join(SITE_TEMPLATE, 'index.html'), 'utf8')
    .replace('Say in one line what you offer', 'A page written by the scripted demo').replace('Starter page. Replace every line before you use it.', 'Written by the scripted demo (not AI) after you approved the write. Every word is fixed.') } } },
  { say: 'And its style sheet.', tool: { name: 'write_file', arguments: { path: 'site/style.css', content: fs.readFileSync(path.join(SITE_TEMPLATE, 'style.css'), 'utf8') } } },
  { say: 'Scripted demo finished: site/index.html and site/style.css. No model was used, and the words are fixed.' },
]);
const DEMOS = Object.freeze({ log: DEMO_SCRIPT, site: SITE_DEMO_SCRIPT });
function demo(name = 'log') {
  if (typeof name !== 'string' || !Object.hasOwn(DEMOS, name)) throw Error('The scripted demo is one of: log, site.');
  return DEMOS[name];
}

// The starter crew of docs/dream-colony/WORLD_DESIGN.md: June the archivist, Kit the engineer and
// Moss the reviewer. A world that already has agents keeps them; nothing is renamed.
const STARTERS = Object.freeze([
  { name: 'June', profession: 'Archivist' },
  { name: 'Kit', profession: 'Engineer' },
  { name: 'Moss', profession: 'Sentinel' },
]);

function message(m) {
  const content = typeof m.content === 'string' ? m.content : '';
  const out = { role: m.role, content: content.length > 4000 ? content.slice(0, 4000) + '\n[…]' : content };
  if (Array.isArray(m.tool_calls) && m.tool_calls.length) out.tools = m.tool_calls.map(c => c.function?.name || c.name).filter(Boolean);
  return out;
}

class HarnessHub {
  constructor({ send = () => {}, claudeExecutable, chat, launch, env, pickCrewFile, renderSite, presence, safe = false } = {}) {
    this.send = send;
    // The app's view of its Discord switches, for the register of connections. The hub has none.
    this.presence = presence;
    // How a page of a site is drawn: the app's hidden preview window. Without it there is no picture.
    this.renderSite = renderSite;
    // Safe mode: nothing runs, no plugin offers anything and no link opens. Nothing saved is changed.
    this.safe = safe;
    // How a person chooses a crew file: the system's own dialog in the app. Resolves to a path or null.
    this.pickCrewFile = pickCrewFile;
    // The one crew file a person chose and has not put away: who is in it, and for which world.
    this.held = null;
    this.options = { claudeExecutable, chat, launch, env };
    this.worlds = new Map();
  }
  // Opens (once) the harness of a world. paused mirrors the world's Stop All state.
  open(worldId, root, { paused = false } = {}) {
    let w = this.worlds.get(worldId);
    if (w) { if (w.left) { w.left = false; if (!this.safe) this.relink(w); } return w; }
    // Another process may be running this world: only the runner below recovers, if it gets the lock.
    const harness = new Harness(path.join(root, 'harness'), { attach: true });
    if (this.renderSite) harness.sites.render = this.renderSite;
    const opts = Object.fromEntries(Object.entries(this.options).filter(([, v]) => v !== undefined));
    const runner = new Runner(harness, opts);
    if (paused) runner.paused = true;
    if (this.safe) {
      runner.paused = true;
      runner.resume = () => { throw Error(SAFE_WORDS); };
      harness.plugins.held = true;
    }
    const off = harness.events.on(event => this.send(worldId, event));
    w = { harness, runner, off, hooks: null, left: false, tail: this.tail(worldId, harness) };
    this.worlds.set(worldId, w);
    // The worker link lives with the runner: only the process that runs this world opens it. Work that
    // was left for a worker waits those moments too, rather than going to another model. In safe mode
    // no link opens, so nothing is held for one either.
    if (!this.safe) harness.workers.hold('Its worker link is being opened. The task waits for it.');
    if (runner.start() && !this.safe) this.relink(w);
    return w;
  }
  // An outside client is served by a process of its own (“harness mcp serve”), and an event is told only
  // inside the process that wrote it. So what a client did is read from the log here and passed on as if
  // it had happened in this window: only the entries about clients, and each one once. Not every call
  // makes an event (comms.js), but every call that ended is a row, so a new row without one is passed on too.
  tail(worldId, harness) {
    const mine = new Set(), of = (e) => e.type.startsWith('mcp.'), MOST = 1000;
    // One statement, so that the last event and the last call are those of the same moment.
    const newest = () => harness.get("SELECT (SELECT COALESCE(MAX(id),0) FROM events) AS event, c.n, c.grant_id, c.tool, c.outcome FROM (SELECT 1) LEFT JOIN (SELECT * FROM mcp_calls WHERE NOT (outcome='error' AND bytes=0) ORDER BY n DESC LIMIT 1) c");
    let { event: last, n: call } = newest(), told = false;
    const off = harness.events.on((e) => { if (of(e)) mine.add(e.id); });
    const look = () => {
      let now, found;
      try { now = newest(); found = harness.events.list({ after: last, limit: MOST }).filter((e) => e.id <= now.event); } catch { return; } // a busy or closing store: the next look finds them
      for (const e of found) { last = e.id; told ||= e.type === 'mcp.call'; if (of(e) && !mine.delete(e.id)) this.send(worldId, e); }
      if (last < now.event) return; // more than one look can read: the next one goes on
      if (now.n !== null && now.n !== call && !told) this.send(worldId, { type: 'mcp.call', data: { grantId: now.grant_id, tool: now.tool, outcome: now.outcome } });
      call = now.n; told = false;
    };
    const timer = setInterval(look, TAIL_MS);
    timer.unref();
    return { look, close: () => { clearInterval(timer); off(); } };
  }
  // Opens the worker link the owner had left on, unless the window leaves the world meanwhile. What
  // waited for it goes on then, also when it could not be opened: the tasks then say so themselves.
  relink(w) {
    const W = w.harness.workers;
    if (w.runner.active) W.resume().then(() => (w.left ? W.leave() : W.release())).catch(() => {});
  }
  // The window has gone to another world. The runner of this one goes on, so its work is finished, but
  // no port stays open for a world whose page is not there to say so or to close it. The address for
  // calls is opened again by the owner; the worker link, which is a setting, opens when they are back.
  // Until then the tasks whose model is on a worker wait in the queue, and go to no other model.
  async leave(worldId) {
    const w = this.worlds.get(worldId);
    if (!w) return;
    w.left = true;
    await Promise.allSettled([this.unlistenHooks(worldId), w.harness.workers.leave()]);
  }
  // Opens the worker link. A network address (not this computer only) is confirmed by the main
  // process first; the window's own action accepts only 127.0.0.1.
  async listenWorkers(worldId, root, opts, { host = '127.0.0.1', port = workerLink.DEFAULT_PORT } = {}) {
    if (this.safe) throw Error('Safe mode is on. Restart the app to open the worker link.');
    const w = this.open(worldId, root, opts);
    if (!w.runner.active) throw Error(`This world is running in another process (pid ${w.runner.owner}). Open the worker link there.`);
    let s;
    try { s = await w.harness.workers.listen({ host: String(host), port: Number(port) }); }
    catch (e) { throw w.left ? Error('The world was changed while the worker link was being opened. Nothing listens.') : e; }
    if (w.left) { await w.harness.workers.leave(); throw Error('The world was changed while the worker link was being opened. It is closed, and opens when you are back in that world.'); }
    return s;
  }
  workersView(worldId, root, opts) {
    const W = this.open(worldId, root, opts).harness.workers;
    return { ...W.status(), linkError: W.linkError, retrying: !!W.retry, defaultPort: workerLink.DEFAULT_PORT, addresses: workerLink.addresses(), workers: W.list(), jobs: W.recent({ limit: 20 }) };
  }
  // The address for calls that start a workflow, while the window has the world open. Only one process
  // runs a world, so without this the command line's own server could not answer until the window is
  // closed. It listens on this computer only, answers nothing but a workflow's own address and secret,
  // and ends with the world. It is never opened by itself: the owner presses for it each time.
  async listenHooks(worldId, root, opts, { port = 0 } = {}) {
    if (this.safe) throw Error('Safe mode is on. Restart the app to open the address for calls.');
    const w = this.open(worldId, root, opts);
    if (!w.runner.active) throw Error(`This world is running in another process (pid ${w.runner.owner}). It answers calls only if it is “harness serve”; this window cannot.`);
    if (!Number.isInteger(port) || port < 0 || (port > 0 && port < 1024) || port > 65535) throw Error('A port is a number from 1024 to 65535, or nothing for any free one.');
    if (w.hooks) throw Error('The window is listening already. Stop it first.');
    let api;
    // No route and a token nobody is told: every other address of this server is refused.
    try { api = await serve({ token: randomBytes(32).toString('hex'), routes: [], hooks: hookRoute(w.harness), port }); }
    catch (e) { throw Error(e.code === 'EADDRINUSE' ? `Port ${port} is taken by another program. Choose another one.` : 'The window could not listen on that port.'); }
    if (w.hooks || w.left || this.worlds.get(worldId) !== w) {
      await api.close();
      throw Error(w.left ? 'The world was changed while the address was being opened. Nothing listens.' : 'That changed while it was being opened. Try again.');
    }
    w.hooks = api;
  }
  async unlistenHooks(worldId) { const w = this.worlds.get(worldId), api = w?.hooks; if (api) { w.hooks = null; await api.close(); } }
  // `elsewhere`: another process runs the world, by its pid if that is known. Only one that is “harness
  // serve” answers calls, and the lock does not say which it is.
  hooksView(worldId) {
    const w = this.worlds.get(worldId);
    return { listening: !!w?.hooks, port: w?.hooks?.port ?? null, workflows: w ? w.harness.automation.hooksListening() : 0,
      ...(w && !w.runner.active && { elsewhere: w.runner.owner ?? true }) };
  }
  close(worldId) {
    const w = this.worlds.get(worldId);
    if (!w) return;
    this.worlds.delete(worldId);
    w.hooks?.close(); w.hooks = null;
    if (this.held?.worldId === worldId) this.held = null;
    w.tail.close(); w.off(); w.runner.close(); w.harness.close();
  }
  // An archived world is served to nobody: every access other programs had to it is revoked, with what
  // they proposed and nobody decided. Called once the world is closed and before it is archived.
  shutOut(root) {
    const dir = path.join(root, 'harness');
    if (!fs.existsSync(path.join(dir, 'harness.db'))) return;
    try {
      const h = new Harness(dir, { attach: true });
      try { for (const g of h.comms.grants()) if (g.status === 'active') h.comms.revoke(g.id); } finally { h.close(); }
    } catch (e) { throw Error(`The world is archived, but other programs may still have access to it. Restore it and revoke them in the Communications Center. (${e.message})`); }
  }
  // The saved number of tasks at once, for worlds already open and those opened later.
  setConcurrency(n) { this.options.concurrency = n; for (const w of this.worlds.values()) w.runner.setConcurrency(n); }
  closeAll() { for (const id of [...this.worlds.keys()]) this.close(id); }
  // Recorded model use for the Server Room and the city: what the providers reported (or the harness
  // estimated), from the model steps. A scripted step is not AI, and time spent running tools is not
  // model time, so neither is counted.
  usage(worldId, root, opts) {
    const { harness } = this.open(worldId, root, opts);
    const r = harness.get(`SELECT (SELECT COUNT(*) FROM tasks) AS tasks, COUNT(*) AS calls, COALESCE(SUM(json_extract(d,'$.tokensIn')),0) AS tokensIn,
      COALESCE(SUM(json_extract(d,'$.tokensOut')),0) AS tokensOut, COALESCE(MAX(json_extract(d,'$.estimated')),0) AS estimated,
      COALESCE(SUM(json_extract(d,'$.ms')),0) AS ms
      FROM (SELECT CASE WHEN json_valid(data) THEN data END AS d FROM events WHERE type='step.model') WHERE json_extract(d,'$.provider')<>'scripted'`);
    return { tasks: r.tasks, calls: r.calls, tokensIn: r.tokensIn, tokensOut: r.tokensOut, estimated: !!r.estimated, modelSeconds: Math.round(r.ms / 100) / 10 };
  }
  // Stop All covers every open world, like the rest of the app's dispatch. One world that cannot
  // record it keeps none of the others going.
  stopAll() {
    let failed;
    for (const w of this.worlds.values()) if (!w.runner.paused) try { w.runner.stopAll(); } catch (e) { failed ??= e; }
    if (failed) throw failed;
  }
  resume(worldId) { const w = this.worlds.get(worldId); if (w && !this.safe && w.runner.paused) w.runner.resume(); }

  // IPC actions. world() returns { id, root, paused } for the active world.
  actions(world) {
    const use = () => { const a = world(); return this.open(a.id, a.root, { paused: a.paused }); };
    // The held crew file, if this ticket names it and it was chosen for the world now open.
    const heldFor = (ticket) => {
      const h = this.held;
      if (h && h.worldId !== world().id) { this.held = null; return null; }
      return h && typeof ticket === 'string' && h.ticket === ticket ? h : null;
    };
    const review = (h) => {
      const { harness } = use();
      return { ticket: h.ticket, file: h.file, exportedAt: h.exportedAt,
        travelers: h.rows.map(r => ({ id: r.id, name: r.name, refusal: harness.identityRefusal(r) })) };
    };
    return {
      // A traveler from the Godot edition, taken in from the window. The person chooses the file
      // in the system's own dialog and it is read here, once. The window is told who is in it and
      // sends back only the ticket and an ID from that file: never a path, file text, or an ID or
      // name of its own.
      harnessIdentityOpen: async () => {
        if (typeof this.pickCrewFile !== 'function') throw Error('Choosing a crew file is not available here.');
        const worldId = world().id;
        const file = await this.pickCrewFile();
        if (file == null) return null;
        if (typeof file !== 'string' || !path.isAbsolute(file)) throw Error('Choose a crew file.');
        if (world().id !== worldId) throw Error('The active world changed. Choose the crew file again.');
        const label = path.basename(file);
        const card = readGodotCard(readCrewFile(file, label));
        this.held = { ticket: randomUUID(), worldId, file: label, exportedAt: card.exportedAt, rows: card.identities };
        return review(this.held);
      },
      harnessIdentityHeld: (ticket) => { const h = heldFor(ticket); return h ? review(h) : null; },
      harnessIdentityImport: (ticket, id, input) => {
        const h = heldFor(ticket);
        if (!h) throw Error('That crew file is no longer held. Choose it again.');
        const row = typeof id === 'string' ? h.rows.find(r => r.id === id) : null;
        if (!row) throw Error('That traveler is not in the chosen crew file.');
        if (!input || typeof input !== 'object') throw Error('Invalid agent.');
        return use().harness.adoptIdentity(row, { profession: input.profession, provider: desktopProvider(input.provider) });
      },
      harnessIdentityClose: (ticket) => { const h = heldFor(ticket); if (h) this.held = null; return !!h; },
      harnessState: () => {
        const { harness, runner } = use();
        return { ...harness.state(), runner: runner.status(), parts: avatars.PARTS,
          professions: Object.fromEntries(harness.plugins.professions().map(p => [p.name, p.focus])),
          providers: ['ollama', 'magnitude', 'openai-compatible', 'claude-code', 'scripted'].map(kind => ({ kind, label: providers.KINDS[kind] })),
          workers: harness.workers.list().filter(x => x.status === 'active').map(x => ({ id: x.id, name: x.name, online: x.online, needs: x.needs, models: x.models })),
          relay: (({ listening, online, enrolled }) => ({ listening, online, enrolled }))(harness.workers.status()) };
      },
      harnessHire: (input) => use().harness.hr.hire(input, desktopProvider),
      harnessClasses: () => classView(use().harness),
      harnessClassAssign: (input) => assignClass(use().harness, input),
      // Enterprise District: the organization the active world runs as. The harness makes every ID and
      // checks every field again; the window only names what it wants changed and the revision it read.
      harnessOrg: () => { const g = use().harness.org; return { ...g.view(), records: g.records(), archived: g.records({ archived: true }), kinds: ORG.KINDS, emblems: ORG.EMBLEMS, limits: ORG.LIMITS }; },
      harnessOrgFound: (input) => use().harness.org.found(input),
      harnessOrgUpdate: (patch, revision) => use().harness.org.update(patch, revision),
      harnessOrgRecordAdd: (input) => use().harness.org.addRecord(input),
      harnessOrgRecordUpdate: (id, patch, revision) => use().harness.org.updateRecord(id, patch, revision),
      harnessOrgRecordArchive: (id, revision, archived) => use().harness.org.archiveRecord(id, revision, archived),
      // Personnel files: a title, the owner's reviews, experience counted from the record, and a rank. None grants anything.
      harnessPersonnel: () => { const { personnel: p, autonomy } = use().harness; return { files: p.files(), ...p.ladder(), levels: autonomy.ladder() }; },
      // Only these two change how far an agent may go, and only the window's owner can call them.
      harnessAutonomySet: (id, level, revision) => use().harness.autonomy.set(id, level, revision),
      harnessAutonomySuspend: (id, revision, suspended) => use().harness.autonomy.suspend(id, revision, suspended),
      harnessPersonnelTitle: (id, title, revision) => use().harness.personnel.setTitle(id, title, revision),
      harnessPersonnelReview: (id, input) => use().harness.personnel.review(id, input),
      harnessPersonnelRank: (id, to, revision) => use().harness.personnel.setRank(id, to, revision),
      // Training Academy: standing instructions later tasks are given to read. No model is trained here.
      harnessAcademy: () => { const a = use().harness.academy; return { instructions: a.list(), retired: a.list({ retired: true }), corrections: a.corrections(), scopes: ACADEMY.SCOPES, kinds: ACADEMY.KINDS, limits: ACADEMY.LIMITS }; },
      harnessAcademyAdd: (input) => use().harness.academy.add(input),
      harnessAcademyUpdate: (id, patch, version) => use().harness.academy.update(id, patch, version),
      harnessAcademyRetire: (id, version, retired) => use().harness.academy.retire(id, version, retired),
      harnessAcademyFromReview: (reviewId) => use().harness.academy.fromReview(reviewId),
      // Treasury: recorded token use and the owner's limits that pause work. No amount of money is known or shown.
      harnessTreasury: () => { const t = use().harness.treasury; return { report: t.report(), limits: t.limits(), scopes: TREASURY.SCOPES, periods: TREASURY.PERIODS }; },
      harnessTreasuryLimit: (input, revision) => use().harness.treasury.setLimit(input, revision),
      harnessTreasuryUnlimit: (id, revision) => use().harness.treasury.removeLimit(id, revision),
      harnessReviewFiring: (id) => use().harness.hr.review(id),
      harnessFire: (review) => use().harness.hr.fire(review),
      harnessRehire: (id, version) => use().harness.hr.rehire(id, version),
      harnessAgentCreate: (input) => {
        if (!input || typeof input !== 'object') throw Error('Invalid agent.');
        return use().harness.createAgent({ ...input, provider: desktopProvider(input.provider) });
      },
      harnessAgentUpdate: (id, input) => {
        if (!input || typeof input !== 'object') throw Error('Invalid agent change.');
        const change = { ...input };
        if (change.provider !== undefined) change.provider = desktopProvider(change.provider);
        return use().harness.updateAgent(id, change);
      },
      // Three starter agents sharing one provider. Names already taken are skipped, not renamed.
      harnessStarter: (provider) => {
        const { harness } = use();
        const p = desktopProvider(provider);
        const taken = new Set(harness.all('SELECT name FROM agents').map(a => a.name.toLowerCase()));
        return STARTERS.filter(s => !taken.has(s.name.toLowerCase())).map(s => harness.createAgent({ ...s, provider: p }));
      },
      // Crew pairings: completed reviews read from the records, and the pairs saved as suggestions.
      harnessCrew: () => { const { harness } = use(); return { reviews: harness.crew.reviews(), pairings: harness.crew.pairings() }; },
      harnessProjectCreate: (input) => use().harness.createProject(input),
      harnessTaskCreate: (input) => {
        if (!input || typeof input !== 'object' || input.parentId != null) throw Error('Sub-tasks are made by agents with the delegate tool.');
        return use().harness.createTask(input);
      },
      harnessTask: (id) => {
        const { harness } = use();
        const task = harness.task(id);
        const calls = harness.all('SELECT id, seq, tool, risk, state, substr(output,1,300) AS output FROM tool_calls WHERE task_id=? ORDER BY seq', id).map(r => ({ ...r }));
        // sources: the memories this task was really given, at its start and by its own recall.
        return { task, messages: harness.messages(id).filter(m => m.role !== 'system').slice(-40).map(message), calls, sources: harness.library.cited(id) };
      },
      // { latest: n } gives the newest n events, newest first, without the calls of outside clients: those
      // stand in the Communications Center, and twelve reads would push everything else out. Otherwise events after a cursor.
      harnessEvents: (query = {}) => {
        if (!query || typeof query !== 'object') throw Error('Invalid event query.');
        const { harness } = use();
        if (query.latest != null) {
          const n = Math.min(Math.max(1, query.latest | 0), 200);
          return harness.all("SELECT * FROM events WHERE type<>'mcp.call' ORDER BY id DESC LIMIT ?", n)
            .map(r => ({ id: r.id, at: r.at, type: r.type, agentId: r.agent_id, taskId: r.task_id, data: JSON.parse(r.data) }));
        }
        return harness.events.list({ after: query.after ?? 0, limit: query.limit ?? 100, taskId: query.taskId ?? null });
      },
      harnessDecide: (approvalId, decision) => use().harness.decide(approvalId, decision),
      harnessCancel: (taskId) => use().runner.cancel(taskId),
      harnessPriority: (taskId, priority) => use().harness.setPriority(taskId, priority),
      harnessDepartmentCreate: (input) => use().harness.createDepartment(input),
      harnessDepartmentRemove: (id) => use().harness.removeDepartment(id),
      harnessAssign: (agentId, departmentId) => use().harness.assignDepartment(agentId, departmentId),
      harnessBoard: (query = {}) => {
        if (!query || typeof query !== 'object') throw Error('Invalid board query.');
        return use().harness.board({ projectId: query.projectId ?? null, departmentId: query.departmentId ?? null });
      },
      harnessUsage: () => use().harness.usage({ territories: true }),
      harnessOffice: () => officeView(use().harness),
      harnessOfficeAssign: (input) => assignOffice(use().harness, input),
      // Colony memory archive. Ingest reads only a file inside a project's workspace, never a free path.
      harnessMemories: (query = {}) => {
        if (!query || typeof query !== 'object') throw Error('Invalid memory query.');
        return use().harness.memory.list({ scope: query.scope ?? null, ownerId: query.ownerId ?? null, kind: query.kind ?? null, q: query.q ?? '', limit: query.limit ?? 50, offset: query.offset ?? 0 });
      },
      harnessMemory: (id) => { const m = use().harness.memory; return { ...m.get(id), history: m.history(id) }; },
      harnessMemoryCreate: (input) => {
        if (!input || typeof input !== 'object') throw Error('Invalid memory.');
        return use().harness.memory.create({ scope: input.scope, ownerId: input.ownerId ?? null, title: input.title, body: input.body, ...(input.kind == null ? {} : { kind: input.kind }) });
      },
      harnessMemoryUpdate: (id, input) => {
        if (!input || typeof input !== 'object') throw Error('Invalid memory change.');
        return use().harness.memory.update(id, { title: input.title, body: input.body, ...(input.kind == null ? {} : { kind: input.kind }) });
      },
      harnessMemoryDelete: (id) => use().harness.memory.remove(id),
      harnessMemoryIngest: (input) => {
        if (!input || typeof input !== 'object') throw Error('Invalid document.');
        const { harness } = use();
        if (input.file == null) return harness.memory.ingest({ scope: input.scope, ownerId: input.ownerId ?? null, name: input.name, text: input.text });
        const project = harness.project(input.projectId);
        const { abs, rel } = tools.inside(project.workspace, input.file);
        const st = fs.lstatSync(abs, { throwIfNoEntry: false });
        if (!st || !st.isFile()) throw Error('Choose a file in the project workspace.');
        if (st.size > INGEST_MAX) throw Error(`That file is larger than ${INGEST_MAX / 1024 / 1024} MB.`);
        return harness.memory.ingest({ scope: input.scope ?? 'project', ownerId: input.ownerId ?? project.id, name: rel, text: fs.readFileSync(abs, 'utf8') });
      },
      // Knowledge Library: documents on shelves (memory layers), their earlier wordings, and the
      // record of what each task was given. A file is read only from inside a project's workspace.
      harnessLibrary: (query) => {
        if (query != null && typeof query !== 'object') throw Error('Invalid library query.');
        const l = use().harness.library;
        return { ...l.list({ scope: query?.scope ?? null, ownerId: query?.ownerId ?? null, kind: query?.kind ?? null }), recent: l.recent(20) };
      },
      harnessLibraryDocument: (id, revision) => { const l = use().harness.library; return revision == null ? l.get(id) : l.wording(id, revision); },
      harnessLibraryAdd: (input) => {
        if (!input || typeof input !== 'object') throw Error('Invalid document.');
        const { harness } = use();
        if (input.file == null) return harness.library.add({ scope: input.scope, ownerId: input.ownerId ?? null, name: input.name, kind: input.kind, text: input.text });
        const project = harness.project(input.projectId);
        const { abs, rel } = tools.inside(project.workspace, input.file);
        const st = fs.lstatSync(abs, { throwIfNoEntry: false });
        if (!st || !st.isFile()) throw Error('Choose a file in the project workspace.');
        if (st.size > INGEST_MAX) throw Error(`That file is larger than ${INGEST_MAX / 1024 / 1024} MB.`);
        return harness.library.add({ scope: input.scope ?? 'project', ownerId: input.scope && input.scope !== 'project' ? input.ownerId ?? null : input.ownerId ?? project.id,
          name: input.name || rel, kind: input.kind, text: fs.readFileSync(abs, 'utf8') });
      },
      harnessLibraryRevise: (id, input) => {
        if (!input || typeof input !== 'object') throw Error('Invalid document change.');
        return use().harness.library.revise(id, { ...(input.name === undefined ? {} : { name: input.name }), ...(input.kind === undefined ? {} : { kind: input.kind }), ...(input.text === undefined ? {} : { text: input.text }) });
      },
      harnessLibraryRemove: (id) => use().harness.library.remove(id),
      harnessLibraryAdopt: () => use().harness.library.adopt(),
      harnessLibraryCited: (taskId) => use().harness.library.cited(taskId),
      // Campaign Desk: campaigns and their pieces. Nothing here publishes; an approval is for one exact wording.
      harnessCampaigns: () => { const c = use().harness.campaigns; return { campaigns: c.list(), kinds: CAMPAIGNS.KINDS, states: CAMPAIGNS.STATES, runs: CAMPAIGNS.RUNS, limits: CAMPAIGNS.LIMITS }; },
      // A piece says which approved media files go with it.
      harnessCampaign: (id) => { const { campaigns, media } = use().harness, c = campaigns.get(id); return { ...c, list: c.list.map((p) => ({ ...p, attachments: media.attachments(p.id) })) }; },
      harnessCampaignCreate: (input) => use().harness.campaigns.create(input),
      harnessCampaignUpdate: (id, patch, revision) => use().harness.campaigns.update(id, patch, revision),
      harnessCampaignRemove: (id, revision) => use().harness.campaigns.remove(id, revision),
      harnessCampaignCalendar: (q) => use().harness.campaigns.calendar(q ?? {}),
      harnessPieceAdd: (campaignId, input) => use().harness.campaigns.addPiece(campaignId, input),
      harnessPieceUpdate: (id, patch, revision) => use().harness.campaigns.updatePiece(id, patch, revision),
      harnessPieceRemove: (id, revision) => use().harness.campaigns.removePiece(id, revision),
      harnessPieceSubmit: (id, revision) => use().harness.campaigns.submit(id, revision),
      harnessPieceApprove: (id, revision) => use().harness.campaigns.approve(id, revision),
      harnessPieceSendBack: (id, input, revision) => use().harness.campaigns.sendBack(id, input, revision),
      // Through the Media Studio: every file attached to the piece is read again first, and must still be the approved one.
      harnessPiecePublished: (id, input, revision) => use().harness.media.recordPublished(id, input, revision),
      harnessPieceAskDraft: (id, input, revision) => use().harness.campaigns.askDraft(id, input, revision),
      harnessPieceUseProposal: (id, revision) => use().harness.campaigns.useProposal(id, revision),
      harnessPieceDropProposal: (id, revision) => use().harness.campaigns.dropProposal(id, revision),
      // Web Studio: a site is a folder of a project's workspace. Nothing here publishes; an approval is for one exact set of files.
      harnessSites: () => { const s = use().harness.sites; return { sites: s.list(), states: SITES.STATES, viewports: SITES.VIEWPORTS, limits: SITES.LIMITS, rules: s.rules() }; },
      harnessSite: (id) => use().harness.sites.get(id),
      harnessSiteCreate: (input) => use().harness.sites.create(input),
      harnessSiteUpdate: (id, patch, revision) => use().harness.sites.update(id, patch, revision),
      harnessSiteRemove: (id, revision) => use().harness.sites.remove(id, revision),
      harnessSiteStarter: (id, revision) => use().harness.sites.starter(id, revision),
      harnessSiteAsk: (id, input, revision) => use().harness.sites.askPage(id, input, revision),
      harnessSiteCheck: (id) => use().harness.sites.check(id),
      harnessSitePreview: (id, input) => use().harness.sites.preview(id, input),
      harnessSitePicture: (id) => use().harness.sites.picture(id),
      harnessSiteSubmit: (id, input, revision) => use().harness.sites.submit(id, input, revision),
      harnessSiteApprove: (id, input, revision) => use().harness.sites.approve(id, input, revision),
      harnessSiteSendBack: (id, input, revision) => use().harness.sites.sendBack(id, input, revision),
      // A copy of an approved site is made by the main process alone, into a folder picked in the system's own dialog: no action here takes a path.
      // Media Studio: scripts, subtitles and the files the owner made elsewhere, each approved for exactly
      // one text or one file. Nothing here makes an image, a video or a voice, and nothing is published.
      // The approved file of each production, by version and hash: what tells two files of one name apart in a list.
      harnessMedia: () => { const h = use().harness, m = h.media; return { productions: m.list(), approvedFiles: h.all(`SELECT a.production_id AS productionId, a.version, a.sha256 FROM production_assets a
        JOIN productions p ON p.id=a.production_id WHERE p.state='approved' AND p.approved_sha=a.sha256`), kinds: { text: MEDIA.TEXT, file: MEDIA.FILE }, states: MEDIA.STATES, limits: MEDIA.LIMITS }; },
      harnessMediaItem: (id) => use().harness.media.get(id),
      harnessMediaCreate: (input) => use().harness.media.create(input),
      harnessMediaUpdate: (id, patch, revision) => use().harness.media.update(id, patch, revision),
      harnessMediaRemove: (id, revision) => use().harness.media.remove(id, revision),
      harnessMediaCandidates: (id) => use().harness.media.candidates(id),
      harnessMediaRegister: (id, input, revision) => use().harness.media.register(id, input, revision),
      harnessMediaVerify: (assetId) => use().harness.media.verify(assetId),
      harnessMediaSubmit: (id, input, revision) => use().harness.media.submit(id, input, revision),
      harnessMediaApprove: (id, input, revision) => use().harness.media.approve(id, input, revision),
      harnessMediaSendBack: (id, input, revision) => use().harness.media.sendBack(id, input, revision),
      harnessMediaAskDraft: (id, input, revision) => use().harness.media.askDraft(id, input, revision),
      harnessMediaUseProposal: (id, revision) => use().harness.media.useProposal(id, revision),
      harnessMediaDropProposal: (id, revision) => use().harness.media.dropProposal(id, revision),
      harnessMediaAttach: (pieceId, input, revision) => use().harness.media.attach(pieceId, input?.assetId, { revision }),
      harnessMediaDetach: (pieceId, input, revision) => use().harness.media.detach(pieceId, input?.assetId, { revision }),
      harnessMediaTools: () => use().harness.media.tools(),
      // A path here is always one inside the project's workspace. A file from anywhere else is brought in by the main process alone, from the system's own dialog.
      // Ledger: the owner's record of money in and out, and an estimate of model cost at the
      // owner's own prices. Nothing here moves money or asks a provider what it charged.
      harnessLedger: (q) => { const l = use().harness.ledger, range = q ?? {}; return { ...l.list(range), summary: l.summary({ from: range.from, to: range.to }), recurring: l.recurring(), prices: l.prices(), costs: l.modelCosts({ from: range.from, to: range.to }), kinds: LEDGER.KINDS, every: LEDGER.EVERY, limits: LEDGER.LIMITS }; },
      harnessLedgerAdd: (input) => use().harness.ledger.add(input),
      harnessLedgerUpdate: (id, patch, revision) => use().harness.ledger.update(id, patch, revision),
      harnessLedgerRemove: (id, revision) => use().harness.ledger.remove(id, revision),
      harnessLedgerRecurringAdd: (input) => use().harness.ledger.addRecurring(input),
      harnessLedgerRecurringPost: (id, revision) => use().harness.ledger.post(id, revision),
      harnessLedgerRecurringEnd: (id, revision) => use().harness.ledger.endRecurring(id, revision),
      harnessLedgerPrice: (input, revision) => use().harness.ledger.setPrice(input, revision),
      harnessLedgerUnprice: (provider, model, revision) => use().harness.ledger.removePrice(provider, model, revision),
      // Sales Floor: the organization's contacts. Nothing here sends anything to a contact.
      harnessCrm: (filter) => { const c = use().harness.crm; return { ...c.list(filter ?? {}), summary: c.summary(), stages: CRM.STAGES, open: CRM.OPEN, consents: CRM.CONSENTS, logs: CRM.LOGS, limits: CRM.LIMITS }; },
      harnessCrmContact: (id) => { const c = use().harness.crm, x = c.get(id); return { ...x, drafts: x.entries.filter((e) => e.kind === 'draft').length }; },
      harnessCrmAdd: (input) => use().harness.crm.add(input),
      harnessCrmUpdate: (id, patch, revision) => use().harness.crm.update(id, patch, revision),
      harnessCrmMove: (id, stage, revision) => use().harness.crm.move(id, stage, revision),
      harnessCrmConsent: (id, input, revision) => use().harness.crm.setConsent(id, input, revision),
      harnessCrmLog: (id, input) => use().harness.crm.log(id, input),
      harnessCrmArchive: (id, revision) => use().harness.crm.archive(id, revision),
      harnessCrmRestore: (id, revision) => use().harness.crm.restore(id, revision),
      harnessCrmRemove: (id, revision) => use().harness.crm.remove(id, revision),
      harnessCrmDraft: (id, input) => use().harness.crm.draft(id, input),
      harnessCrmExportData: () => use().harness.crm.exportCsv(),
      harnessCrmImportData: (text) => use().harness.crm.importCsv(text),
      // Model Lab: an agent's own model and the fallbacks the owner chose. A check sends no prompt.
      harnessModels: () => { const m = use().harness.models; return { routes: m.routes(), moved: m.moved(20) }; },
      // At most three arguments cross from the window, so the list and the owner's allowance travel together.
      harnessModelsFallbacks: (agentId, input, revision) => {
        if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(k => !['list', 'allowOffDevice'].includes(k))) throw Error('A route change holds the list of fallbacks and whether one may leave this computer.');
        if (!Array.isArray(input.list)) throw Error('A route change holds the list of fallbacks.');
        // The window may keep or drop a fallback already on the route, and may add one an agent
        // could be given from the window: never a remote endpoint or the name of a key variable.
        // Those are set with the command line, where the owner types them.
        const m = use().harness.models, canon = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((key) => [key, x[key]])) : x));
        const kept = new Set(m.fallbacks(agentId).map(canon));
        return m.setFallbacks(agentId, input.list.map((c) => (kept.has(canon(c)) ? c : desktopProvider(c))), revision, { allowOffDevice: input.allowOffDevice === true });
      },
      harnessModelsCheck: (agentId) => use().harness.models.check(agentId, { env: this.options.env ?? process.env }),
      // Approval Office: one queue of what waits for the owner. Read only; deciding is harnessDecide,
      // harnessWorkflowDecide or, for a proposal of an outside client, harnessMcpDecide.
      harnessApprovalOffice: () => use().harness.office.view(),
      harnessApprovalWhole: (id) => use().harness.office.whole(id),
      // The screen says which wording it showed, so a press is never for something else.
      harnessMcpDecide: (id, decision, mark) => {
        if (typeof mark !== 'string') throw Error('A decision is for what was shown. Read the proposal and decide it there.');
        return use().harness.comms.decide(id, decision, mark);
      },
      // Communications Center: which outside clients may read this world, what they did, and the
      // register of connections. Giving access is not here: the main process asks for it in a native
      // dialog (harnessMcpGrant), so the window alone cannot let anyone in.
      harnessComms: () => {
        const a = world(), { harness } = use(), C = harness.comms;
        return { world: a.id, ...C.view(), waiting: C.requests(), decided: C.requests({ status: 'decided' }), projects: harness.projects().map((p) => ({ id: p.id, name: p.name })) };
      },
      harnessMcpRevoke: (id) => use().harness.comms.revoke(id),
      harnessConnections: () => ({ states: STATES, items: register(use().harness, { env: this.options.env ?? process.env, hooks: this.hooksView(world().id), presence: this.presence?.() ?? null }) }),
      // Planning Room: the owner's objectives broken into steps that become real tasks in order.
      harnessPlans: () => use().harness.planning.list(),
      harnessPlan: (id) => use().harness.planning.get(id),
      harnessPlanCreate: (input) => use().harness.planning.create(input),
      harnessPlanUpdate: (id, input, revision) => use().harness.planning.update(id, input, revision),
      harnessPlanStepAdd: (id, input, revision) => use().harness.planning.addStep(id, input, revision),
      harnessPlanStepRemove: (id, revision) => use().harness.planning.removeLastStep(id, revision),
      harnessPlanPropose: (id, agentId, revision) => use().harness.planning.propose(id, agentId, revision),
      harnessPlanAccept: (id, revision) => use().harness.planning.accept(id, revision),
      harnessPlanStart: (id, revision) => use().harness.planning.start(id, revision),
      harnessPlanStop: (id, revision) => use().harness.planning.stop(id, revision),
      harnessPlanGo: (id, revision) => use().harness.planning.go(id, revision),
      harnessPlanRetry: (id, seq, revision) => use().harness.planning.retry(id, seq, revision),
      // Memory Bank: kinds of memory, the owner's retention rules, and a summary asked of an agent.
      harnessMemoryBank: () => ({ kinds: MEMORY_KINDS, ...use().harness.memory.retention() }),
      harnessMemoryRetentionSet: (input, revision) => use().harness.memory.setRetention(input, revision),
      harnessMemoryRetentionRemove: (id, revision) => use().harness.memory.removeRetention(id, revision),
      harnessMemoryExpire: () => use().harness.memory.expire(),
      harnessMemorySummarize: (input) => {
        if (!input || typeof input !== 'object') throw Error('A summary names an agent, a project and a memory layer.');
        const r = use().harness.memory.summarize({ agentId: input.agentId, projectId: input.projectId, scope: input.scope });
        return { taskId: r.task.id, title: r.task.title, count: r.count };
      },
      harnessMemoryDuplicates: () => use().harness.memory.duplicates(),
      harnessMemoryConsolidate: (input) => use().harness.memory.consolidate(input),
      harnessMemoryExportData: () => use().harness.memory.export(),
      harnessMemoryImportData: (data) => use().harness.memory.import(data),
      // Automation Plant: workflows the runner really executes. Saving checks the whole graph.
      harnessWorkflows: () => use().harness.automation.list(),
      harnessWorkflow: (id) => use().harness.automation.get(id),
      harnessWorkflowTemplates: () => use().harness.automation.templates(),
      harnessWorkflowFromTemplate: (input) => {
        if (!input || typeof input !== 'object') throw Error('Invalid template choice.');
        return use().harness.automation.fromTemplate({ templateId: input.templateId, name: input.name, projectId: input.projectId, agentId: input.agentId });
      },
      harnessWorkflowSave: (id, input) => {
        if (!input || typeof input !== 'object') throw Error('Invalid workflow.');
        const a = use().harness.automation;
        return id == null ? a.create(input) : a.update(id, input);
      },
      harnessWorkflowDelete: (id) => use().harness.automation.remove(id),
      // What starts it from outside a run: the last look, what is waiting and any problem, in words.
      harnessWorkflowWatch: (id) => use().harness.automation.watch(id),
      // Makes a new secret for calls and returns it, this once. The record keeps only its hash.
      harnessWorkflowHookSecret: (id) => { const a = use().harness.automation, made = a.hookSecret(id); return { ...made, mark: a.watch(id).secretMark }; },
      harnessHooks: () => { use(); return this.hooksView(world().id); },
      harnessHooksListen: async (port) => {
        const a = world();
        await this.listenHooks(a.id, a.root, { paused: a.paused }, { port: port == null || port === '' ? 0 : Number(port) });
        return this.hooksView(a.id);
      },
      harnessHooksStop: async () => { const a = world(); await this.unlistenHooks(a.id); return this.hooksView(a.id); },
      harnessWorkflowRun: (id, input) => use().harness.automation.start(id, { input: typeof input === 'string' ? input : '' }),
      harnessWorkflowRuns: (workflowId) => use().harness.automation.runs({ workflowId: workflowId ?? null, limit: 20 }),
      harnessRecoverBlueprint: (request) => use().harness.automation.recoverBlueprint(request),
      harnessWorkflowRunDetail: (runId) => use().harness.automation.productionReport(runId),
      harnessWorkflowCancel: (runId) => use().harness.automation.cancel(runId),
      harnessWorkflowDecide: (runId, step, decision) => use().harness.automation.decide(runId, step, decision),
      harnessWorkflowExportData: (id) => use().harness.automation.export(id),
      harnessWorkflowImportData: (data, projectId) => use().harness.automation.import(data, { projectId }),
      // Engineering Lab. Defining a check and importing a folder are not here: the main process
      // adds them behind a native confirmation and a folder dialog (see main.js).
      harnessLab: (projectId) => {
        const d = use().harness.dev, repo = d.status(projectId);
        return { repo, log: repo.repo ? d.log(projectId, { limit: 15 }) : [], checks: d.checks({ projectId }), runs: d.checkRuns({ projectId, limit: 15 }) };
      },
      harnessRepoInit: (projectId) => use().harness.dev.init(projectId),
      harnessRepoDiff: (projectId, file) => use().harness.dev.diff(projectId, { file: typeof file === 'string' && file.trim() ? file.trim() : null }),
      harnessRepoCommit: (projectId, message) => use().harness.dev.commit(projectId, message, { by: 'user' }),
      harnessCheckRun: (checkId) => {
        const { harness, runner } = use();
        if (runner.paused) throw Error('Stop All is on. Resume dispatch first.');
        return { id: harness.dev.startCheck(checkId, { by: 'user' }).id };
      },
      harnessCheckCancel: (runId) => use().harness.dev.cancelCheckRun(runId),
      harnessCheckRemove: (checkId) => use().harness.dev.removeCheck(checkId),
      harnessCheckRunDetail: (runId) => use().harness.dev.checkRun(runId),
      // Plugin Store. Installing from a folder is not here: the main process adds it behind a
      // folder dialog and a native confirmation that lists the permissions (see main.js).
      harnessPlugins: () => {
        const p = use().harness.plugins;
        return { installed: p.list(), catalog: p.catalog(), themes: p.themes(), theme: p.theme(), sdk: plugins.SDK_VERSION, app: plugins.APP_VERSION };
      },
      harnessPluginInstall: (catalogId, digest) => {
        const p = use().harness.plugins;
        return p.install(p.catalogPackage(catalogId), { digest, source: 'catalog' });
      },
      harnessPluginEnable: (id, on) => use().harness.plugins.enable(id, on === true),
      harnessPluginRollback: (id, version) => use().harness.plugins.rollback(id, version),
      harnessPluginRemove: (id) => use().harness.plugins.remove(id),
      harnessPluginTheme: (key) => use().harness.plugins.setTheme(key == null ? null : key),
      // Relay Tower (distributed workers).
      harnessWorkers: () => { const a = world(); return this.workersView(a.id, a.root, { paused: a.paused }); },
      harnessWorkersListen: async (input) => {
        const a = world(), host = String(input?.host ?? '127.0.0.1');
        if (host !== '127.0.0.1') throw Error('A network address is chosen with the confirmation from the main window.');
        await this.listenWorkers(a.id, a.root, { paused: a.paused }, { host, port: input?.port ?? workerLink.DEFAULT_PORT });
        return this.workersView(a.id, a.root, { paused: a.paused });
      },
      harnessWorkersOff: async () => { const a = world(); await use().harness.workers.unlisten(); return this.workersView(a.id, a.root, { paused: a.paused }); },
      harnessWorkerEnroll: () => use().harness.workers.enroll(),
      harnessWorkerRevoke: (id) => use().harness.workers.revoke(id),
      harnessWorkerForget: (id) => use().harness.workers.forget(id),
      harnessPluginTry: (id, tool, input) => {
        const { harness, runner } = use();
        if (runner.paused) throw Error('Stop All is on. Resume dispatch first.');
        return harness.plugins.tryTool(id, tool, input);
      },
    };
  }
}

module.exports = { HarnessHub, desktopProvider, DEMO_SCRIPT, STARTERS };
