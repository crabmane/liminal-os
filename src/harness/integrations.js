'use strict';
// The register of integrations (Enterprise District, phase 5b-3): one list for the owner of what this
// app works with here, what is set up, and exactly what is missing for the rest.
//
// - The list is fixed in this file. A state is worked out when it is shown and is never stored.
// - Reading it changes nothing and asks nothing over the network. What a model answered is quoted
//   from the record, with its time, and is never claimed as a check made now.
// - 'works' needs a check made here, now, that passed. A check that fails is a sentence about its own
//   entry; it never stops the list and never reads as 'works'.
// - A key is only “set” or “not set”: neither its value nor the name of its variable is in the list.
// - Whether the window listens for calls, and what its Discord switches say, only the window knows.
//   It hands those two views in; without them the sentence says what is not known from here.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { applicationId, load, PLAIN, IN_WORLD } = require('../core/presence');

const STATES = Object.freeze({ works: 'works here', ready: 'ready', off: 'off', not_connected: 'not connected' });
const HERE = 'On this computer', MODELS = 'Models and machines', PROGRAMS = 'Other programs', OUTSIDE = 'Outside services';
// The panels an entry can point to, by the id and the name the window has for them.
const PANELS = Object.freeze({ command: 'Command Mode', lab: 'Engineering Lab', automation: 'Automation Plant', models: 'Model Lab', relay: 'Relay Tower',
  comms: 'Communications Center', settings: 'Comfort and display', web: 'Web Studio', crm: 'Sales Floor', campaigns: 'Campaign Desk', library: 'Knowledge Library' });
const GIT_MS = 3000;
const LIVE_MS = 60 * 1000; // a folder is looked at every 10 or 15 seconds; older than this is not “now”
const RUNNING = 'the app, “harness run --watch” or “harness serve”';

const count = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const when = (at) => new Date(at).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
// Text from a record is data: one line, cut short, and it cannot start a line of its own in a list.
const line = (text, max = 200) => [...String(text).replace(/\s+/g, ' ').trim()].slice(0, max).join('');
const named = (list) => list.slice(0, 3).map((x) => `“${line(x.name, 60)}”`).join(', ') + (list.length > 3 ? ` and ${list.length - 3} more` : '');
const absent = (now) => ({ state: 'off', now, blocker: 'A build of this app that has this part.', where: null });

// Every project, with its folder if that can be opened. A folder that is a link counts, as it does for
// every tool that works in it. One bad row does not hide the others.
const projects = (h) => h.all('SELECT id, name FROM projects ORDER BY created_at').map(({ id, name }) => {
  try {
    const { workspace } = h.project(id);
    if (!fs.statSync(workspace).isDirectory()) return { name, workspace: null };
    fs.accessSync(workspace, fs.constants.R_OK | fs.constants.X_OK);
    return { name, workspace };
  } catch { return { name, workspace: null }; }
});

function files(h) {
  const all = projects(h), bad = all.filter((p) => !p.workspace), good = all.length - bad.length;
  if (!all.length) return { state: 'ready', now: 'There is no project yet; each one gets a folder of its own on this computer.', blocker: 'A project. Make one in Command Mode.' };
  if (bad.length) return { state: good ? 'ready' : 'off', now: good ? `${good} of ${count(all.length, 'project folder')} can be opened.` : 'No project folder can be opened.', blocker: `The folder of ${named(bad)}. It is missing or cannot be opened.` };
  return { state: 'works', now: `${count(good, 'project has a folder of its', 'projects have folders of their')} own on this computer, and every one can be opened.` };
}

// Asked once a minute at most, also when it did not answer: the page that shows this is drawn again on
// every live event, and this process stands still for as long as git takes.
const asked = new WeakMap();
function gitVersion(h, exe) {
  const was = asked.get(h), now = h.now();
  if (was?.exe === exe && was.at <= now && now - was.at < LIVE_MS) return was.version;
  const r = spawnSync(exe, ['--version'], { cwd: h.folder, env: h.dev.gitEnv(), encoding: 'utf8', timeout: GIT_MS, maxBuffer: 64 * 1024, windowsHide: true });
  const version = !r.error && r.status === 0 ? /^git version ([\w.-]{1,40})/.exec(r.stdout)?.[1] ?? null : null;
  asked.set(h, { exe, at: now, version });
  return version;
}
function git(h) {
  const exe = h.dev.gitExe();
  if (!exe) return { state: 'off', now: 'Git was not found on this computer.', blocker: 'Git. Install it, then start this app again.' };
  const version = gitVersion(h, exe);
  if (!version) return { state: 'off', now: 'Git was found on this computer, but did not answer when asked for its version.', blocker: 'A Git that runs. Install it again, then start this app again.' };
  const repos = projects(h).filter((p) => p.workspace && h.dev.isRepo(p.workspace)).length;
  if (!repos) return { state: 'ready', now: `Git ${version} answered, and no project has a repository yet.`, blocker: 'A repository. Start one for a project in the Engineering Lab.' };
  return { state: 'works', now: `Git ${version} answered, and ${count(repos, 'project has', 'projects have')} a .git folder; this app never pushes to or fetches from another computer.` };
}

function schedules(h) {
  if (typeof h.automation?.list !== 'function') return absent('This build has no workflows, so nothing runs on a schedule.');
  const all = h.automation.list().filter((w) => w.schedule), on = all.filter((w) => w.enabled), next = Math.min(...on.map((w) => w.nextRunAt ?? Infinity));
  if (!on.length) return { state: 'off', now: all.length ? `${count(all.length, 'workflow has a schedule, but is', 'workflows have a schedule, but all are')} switched off.` : 'No workflow has a schedule.', blocker: 'A workflow with a schedule, switched on in the Automation Plant.' };
  const due = !Number.isFinite(next) ? 'no next time is recorded' : next <= h.now() ? `one has been due since ${when(next)}` : `the next is due at ${when(next)}`;
  return { state: 'ready', now: `${count(on.length, 'workflow is', 'workflows are')} on a schedule and ${due}; a schedule starts something only while ${RUNNING} runs this world.` };
}

function watched(h) {
  if (typeof h.automation?.watch !== 'function') return absent('This build cannot watch a folder.');
  const all = h.automation.list().filter((w) => ['file.changed', 'repo.commit'].includes(w.trigger?.on)), on = all.filter((w) => w.enabled);
  if (!on.length) return { state: 'off', now: all.length ? `${count(all.length, 'workflow watches a folder or a repository, but is', 'workflows watch a folder or a repository, but all are')} switched off.` : 'No workflow watches a folder or a repository.', blocker: 'A workflow that starts when a file changes or a commit is made, switched on in the Automation Plant.' };
  const looks = on.map((w) => ({ ...h.automation.watch(w.id), name: w.name })), bad = looks.filter((x) => x.problem), last = Math.max(...looks.map((x) => x.lastLook ?? -Infinity));
  const now = `${count(on.length, 'workflow watches', 'workflows watch')} a folder or a repository, and ${Number.isFinite(last) ? `the last look was at ${when(last)}` : 'none has looked yet'}.`;
  if (bad.length) return { state: 'ready', now, blocker: `${named(bad)}: ${line(bad[0].problem)}` };
  const fresh = looks.every((x) => x.lastLook != null && x.lastLook <= h.now() && h.now() - x.lastLook <= LIVE_MS);
  return fresh ? { state: 'works', now } : { state: 'ready', now, blocker: `A look in the last minute. Looks are made while ${RUNNING} runs this world, Stop All is off and no workflow of that project is running.` };
}

function hooks(h, { hooks: view }) {
  if (typeof h.automation?.hooksListening !== 'function') return absent('This build cannot be called by another program.');
  const n = h.automation.hooksListening(), on = view?.listening === true, port = Number(view?.port);
  if (!n) return { state: 'off', now: on ? `The window listens on port ${port} of this computer, but no workflow takes a call.` : 'No workflow takes a call.', blocker: 'A workflow that starts from a call, has a secret and is switched on. Set it up in the Automation Plant.' };
  const who = `${count(n, 'workflow takes', 'workflows take')} a call with a secret of its own`;
  if (on) return { state: 'works', now: `${who}, and the window listens on port ${port} of this computer.` };
  return { state: 'ready', now: view ? `${who}, but the window is not listening.` : `${who}; whether anything listens now is not known from here.`, blocker: 'Something that listens: “Listen for calls” in the Automation Plant, or “harness serve”.' };
}

// The models at one place, 'here' or 'cloud': who uses them, what the record says of them, and
// whether a key they need is set. No model is asked anything.
function models(h, { env }, place, where, missing) {
  const agents = h.models.routes().map((r) => [r.primary, ...r.fallbacks]), at = (c) => c.where === place && !c.scripted && !c.problem;
  const users = agents.filter((route) => route.some(at)).length, refused = agents.flat().filter((c) => c.problem).length;
  const scripted = place === 'here' ? agents.filter(([own]) => own.scripted).length : 0;
  const script = scripted ? `; ${count(scripted, 'agent follows', 'agents follow')} a script: scripted (not AI)` : '';
  const refusal = refused && place === 'here' ? `${count(refused, 'model setting')} this build does not accept. The Model Lab says why.` : null;
  if (!users) return { state: 'off', now: `No agent uses a model ${where}${script}.`, blocker: refusal ?? missing };
  const last = new Map(); // one per setting, with its newest recorded answer
  for (const c of agents.flat().filter(at)) {
    const k = JSON.stringify(c.config), old = last.get(k)?.health;
    last.set(k, { config: c.config, health: !old || c.health?.at > old.at ? c.health : old });
  }
  const list = [...last.values()], asked = list.filter((c) => c.health), of = (ok) => asked.filter((c) => c.health.ok === ok).length;
  const keyed = list.filter((c) => c.config.keyEnv), unset = keyed.filter((c) => !env[c.config.keyEnv]).length;
  const said = !asked.length ? 'none has been asked yet whether it can be reached'
    : `by the record up to ${when(Math.max(...asked.map((c) => c.health.at)))}, ` + [[of(true), 'could be reached'], [of(false), 'could not be reached'], [of(null), 'gave no clear answer'], [list.length - asked.length, 'not asked yet']].filter(([n]) => n).map((x) => x.join(' ')).join(', ');
  const keys = !keyed.length ? '' : keyed.length === 1 ? `; its key is ${unset ? 'not set' : 'set'} in the environment` : `; ${keyed.length - unset} of ${keyed.length} keys are set in the environment`;
  const own = list.some((c) => c.config.kind === 'claude-code') ? '; the sign-in of Claude Code was not checked' : '';
  return { state: unset === list.length ? 'off' : 'ready', now: `${count(users, 'agent uses', 'agents use')} ${count(list.length, 'model')} ${where}; ${said}${keys}${own}${script}.`,
    blocker: unset ? `The key of ${count(unset, 'model')}. Its environment variable was not set when this was started, so nothing is sent there.`
      : of(false) ? `An answer from ${count(of(false), 'model')}. Start its server, then check it again in the Model Lab.` : refusal };
}

function workers(h) {
  const s = h.workers.status(), users = h.models.routes().filter((r) => [r.primary, ...r.fallbacks].some((c) => c.where === 'worker')).length;
  const use = users ? `; ${count(users, 'agent uses', 'agents use')} a model there` : '', known = `${s.enrolled ? count(s.enrolled, 'machine is', 'machines are') : 'no machine is'} enrolled`;
  if (!s.listening && !s.saved) return { state: 'off', now: `The link to your other machines is off, and ${known}${use}.`, blocker: 'The worker link. Turn it on in the Relay Tower' + (s.enrolled ? '.' : ', then enroll a machine there.') };
  if (!s.listening) return { state: 'ready', now: `The link to your other machines is left on but is not open in this process, and ${known}${use}.`, blocker: `An open link: ${RUNNING} opens it.` };
  if (!s.online) return { state: 'ready', now: `The link to your other machines is open, ${known} and none is online${use}.`, blocker: s.enrolled ? 'A worker that is running on an enrolled machine.' : 'An enrolled machine. Make a join code in the Relay Tower.' };
  return { state: 'works', now: `The link to your other machines is open, and ${s.online} of ${s.enrolled} enrolled ${s.online === 1 ? 'is' : 'are'} online${use}.` };
}

// Access to this world only: scripts/mcp-receipts.js, which shows a client you start yourself the counts of
// the receipts in an app profile, reads nothing here and keeps no record of who used it.
function clients(h) {
  if (typeof h.comms?.grants !== 'function') return absent('This build has no part that gives an outside AI client access to this world.');
  const all = h.comms.grants(), live = all.filter((g) => g.live === true), held = all.filter((g) => g.state === 'clock').length, over = all.length - live.length - held, used = Math.max(...live.map((g) => g.lastUsedAt ?? -Infinity));
  // Refused for now, for the clock was set back: it opens again when the clock is right, so it is not called over.
  if (!live.length && held) return { state: 'off', now: `${count(held, 'access that you gave to an outside AI client is', 'accesses that you gave to outside AI clients are')} refused for now.`, blocker: 'The right time on this computer. Its clock was set back to before the access was given or last tried.' };
  if (!live.length) return { state: 'off', now: `No outside AI client has access to this world${over ? `; ${count(over, 'earlier access is', 'earlier accesses are')} over` : ''}.`, blocker: 'Access that you give to one client. Give it in the Communications Center.' };
  return { state: 'ready', now: `${count(live.length, 'outside AI client has', 'outside AI clients have')} access to this world that you gave, and ${Number.isFinite(used) ? `the last try was at ${when(used)}` : 'none has tried it yet'}${held ? `; ${held} more ${held === 1 ? 'is' : 'are'} refused for now` : ''}.` };
}

// The app keeps the two switches in its own folder: a world's records are in <folder>/harness, or in
// <folder>/.multiverse/<world>/harness. Any other place is not a window's world.
function appFolder(folder) {
  if (path.basename(folder) !== 'harness') return null;
  const root = path.dirname(folder), up = path.dirname(root);
  return path.basename(up) === '.multiverse' ? path.dirname(up) : root;
}
function discord(h, { env, presence: view }) {
  if (!(view ? view.available : applicationId(env))) return { state: 'off', now: 'This build has no Discord application ID, so its status cannot be turned on and nothing is shared.', blocker: 'An application ID that Discord gives to the maker of this app.' };
  const app = view ? null : appFolder(h.folder), prefs = view ? view.prefs : app ? load(app) : { on: false, world: false };
  if (!prefs.on) return { state: 'off', now: 'Its switch is off, so nothing is shared with Discord.', blocker: 'Your switch: “Discord status” under Comfort and display.' };
  const what = `“${PLAIN.details}”${prefs.world ? ` and, in the built-in world, “${IN_WORLD.state}”` : ''}`;
  if (view?.state === 'shown') return { state: 'works', now: `The Discord app on this computer took the status, which shares only ${what}.` };
  const now = `It is switched on and shares only ${what} while the window is open`;
  if (view?.state === 'waiting') return { state: 'ready', now: now + ', but the Discord app was not found.', blocker: 'The Discord app, running on this computer.' };
  if (view?.state === 'refused') return { state: 'ready', now: now + ', but Discord did not take it.', blocker: 'Discord’s yes. Turn the switch off and on to ask again.' };
  return { state: 'ready', now: now + '; whether Discord took it is not known from here.' };
}

const outside = (name, meanwhile, blocker) => () => ({ state: 'not_connected', now: `This app sends nothing to ${name} and reads nothing from it; meanwhile ${meanwhile}.`, blocker: `${blocker} No part of this app can use them yet.` });
const google = (consent) => `Your own Google account, an OAuth client registered in a Google Cloud project, and your consent ${consent}.`;

const LIST = Object.freeze([
  ['files', 'Project folders', HERE, 'command', files],
  ['git', 'Git in a project’s folder', HERE, 'lab', git],
  ['schedules', 'Schedules', HERE, 'automation', schedules],
  ['watched', 'Watched folders and repositories', HERE, 'automation', watched],
  ['hooks', 'Web hooks from this computer', HERE, 'automation', hooks],
  ['models-local', 'Models on this computer', MODELS, 'models', (h, known) => models(h, known, 'here', 'on this computer', 'An agent whose model runs here, such as one in Ollama. Choose it in Command Mode.')],
  ['models-cloud', 'Models at a service', MODELS, 'models', (h, known) => models(h, known, 'cloud', 'at a service on the internet', 'An agent whose model runs at a service, with your own account there. Choose it in Command Mode.')],
  ['workers', 'Workers on other devices', MODELS, 'relay', workers],
  ['clients', 'Outside AI clients', PROGRAMS, 'comms', clients],
  ['discord-status', 'Discord status', PROGRAMS, 'settings', discord],
  ['github', 'GitHub', OUTSIDE, 'lab', outside('GitHub', 'the Engineering Lab writes a repository’s changes as a patch file that you can take there', 'Your own GitHub account, and a fine-grained personal access token or a GitHub App limited to the repositories you choose.')],
  ['google-drive', 'Google Drive', OUTSIDE, 'web', outside('Google Drive', 'the Web Studio copies an approved site to a folder on this computer, for you to upload', google('for the files you pick'))],
  ['gmail', 'Gmail', OUTSIDE, 'crm', outside('Gmail', 'the Sales Floor files an agent’s draft to a contact as text, for you to send', google('for writing or reading mail'))],
  ['google-calendar', 'Google Calendar', OUTSIDE, 'crm', outside('Google Calendar', 'the Sales Floor keeps a day to follow up for each contact', google('for the calendar you pick'))],
  ['discord-messages', 'Discord messages', OUTSIDE, 'campaigns', outside('a Discord channel', 'the Campaign Desk keeps an approved post as text, for you to paste', 'A Discord server that you manage, and the webhook address of one channel or the bot token of an application you register there.')],
  ['notion', 'Notion', OUTSIDE, 'library', outside('Notion', 'the Knowledge Library keeps documents on this computer', 'Your own Notion workspace, an internal integration token, and the pages you share with that integration.')],
  ['databases', 'Outside databases', OUTSIDE, 'crm', outside('an outside database', 'the Sales Floor writes its contacts to a CSV file', 'The address of the server, an account there limited to what this app may read or change, and a driver for it.')],
]);

// The list. `hooks` is the window's view of its listener (HarnessHub.hooksView) and `presence` its
// Discord view (Presence.view); a caller without a window leaves them out.
function register(h, { env = process.env, hooks = null, presence = null } = {}) {
  return LIST.map(([id, name, group, panel, look]) => {
    let r;
    try { r = look(h, { env, hooks, presence }); }
    catch (e) { r = { state: 'off', now: 'This could not be looked up, so nothing is claimed about it.', blocker: `A check that works. This one failed (${/^[A-Z][A-Z0-9_]{1,30}$/.test(e?.code) ? e.code : 'an unexpected error'}).` }; }
    return { id, name, group, state: r.state, now: r.now, blocker: r.blocker ?? null, where: r.where === null ? null : { panel, label: PANELS[panel] } };
  });
}

module.exports = { register, STATES, PANELS };
