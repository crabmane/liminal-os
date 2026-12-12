// The OS console: a plain-DOM overlay over the world, opened with Tab.
// Everything shown here comes from kernel calls; nothing is sample data.
import { tempText } from './weatherfx.js';
import { monthGrid, weekGrid, dayGrid, step, dayOrder, dayKey, byDay } from './calendar.js';

const api = window.liminal;

const LEVELS = [
  'Observe — read and report only',
  'Assist — read; changes are refused',
  'Supervised — read freely; every change asks you first',
  'Controlled — read and write inside projects; other actions ask you first',
  'Continuous — as Controlled (long-running limits not built yet)',
];
const TABS = ['Overview', 'Claude', 'Swarms', 'Workspace', 'Goals', 'Calendar', 'Projects', 'Tasks', 'Approvals', 'Audit', 'Events', 'Settings', 'Backups'];
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
const CRED = { stored: 'API key stored (encrypted by Windows)', environment: 'ANTHROPIC_API_KEY environment variable', 'sdk-default': 'none stored — will try an "ant auth login" profile' };
const FINAL = new Set(['done', 'failed', 'cancelled', 'interrupted', 'skipped']);

function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (v !== false && v != null) el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid instanceof Node ? kid : String(kid));
  return el;
}
const when = (ms) => (ms ? new Date(ms).toLocaleString() : '—');
const badge = (s) => h('span', { class: `badge s-${s}` }, s.replace('_', ' '));

export function initConsole({ onOpen, onClose }) {
  const root = h('div', { id: 'console', class: 'hidden', role: 'dialog', 'aria-label': 'LIMINAL OS console' });
  const nav = h('nav', { role: 'tablist' });
  const body = h('section', { id: 'console-body' });
  const msg = h('p', { id: 'console-msg', role: 'status' });
  root.append(h('header', {}, h('h2', {}, 'LIMINAL OS'), nav, h('button', { class: 'close', onclick: () => close(), title: 'Close (Tab)' }, '×')), msg, body);
  document.body.append(root);

  let tab = 'Overview';
  let workspaceId = null; // project shown in the Workspace view
  // Claude tab: the chosen project and chat, and one message box kept across re-renders (the console
  // re-renders on every kernel event, which must not wipe or blur what you are typing).
  const talk = { projectId: null, chatId: null };
  // Swarms tab: the chosen project, the roles ticked, which member answers are unfolded, and its own request box.
  const hive = { projectId: null, roles: new Set(['researcher', 'implementer', 'reviewer']), open: new Set() };
  const swarmInput = h('textarea', { id: 'swarm-input', rows: 3, maxlength: 4000, placeholder: 'What should the swarm work on? Ctrl+Enter starts it.' });
  const chatInput = h('textarea', { id: 'chat-input', rows: 3, maxlength: 8000, placeholder: 'Ask Claude about this project, or ask it to change something. Ctrl+Enter sends.' });
  const cal = { view: 'Month', cursor: new Date(), hidden: new Set() };
  for (const t of TABS) {
    nav.append(h('button', { role: 'tab', 'data-tab': t, onclick: () => { tab = t; render(); } }, t));
  }

  const say = (text, isError = false) => { msg.textContent = text; msg.classList.toggle('error', isError); };
  const act = (fn, okText) => async () => {
    try { const r = await fn(); if (okText) say(typeof okText === 'function' ? okText(r) : okText); render(); } catch (e) { say(e.message, true); }
  };

  const views = {
    async Overview() {
      const [s, agents, prov] = await Promise.all([api.call('status'), api.call('listAgents'), api.call('providerInfo')]);
      return [
        h('dl', { class: 'stats' },
          h('dt', {}, 'Projects'), h('dd', {}, s.projects),
          h('dt', {}, 'Tasks running'), h('dd', {}, s.tasksRunning),
          h('dt', {}, 'Tasks queued'), h('dd', {}, s.tasksQueued),
          h('dt', {}, 'Approvals waiting'), h('dd', {}, s.approvalsPending),
          h('dt', {}, 'Autonomy'), h('dd', {}, `Level ${s.autonomyLevel} — ${LEVELS[s.autonomyLevel]}`)),
        h('h3', {}, 'Agents'),
        h('table', {}, h('tr', {}, h('th', {}, 'Name'), h('th', {}, 'Role'), h('th', {}, 'Provider'), h('th', {}, 'Status'), h('th', {}, 'Last activity')),
          agents.map((a) => h('tr', {}, h('td', {}, a.name), h('td', { title: a.description }, a.role), h('td', {}, a.provider), h('td', {}, badge(a.status)), h('td', {}, when(a.last_activity_at))))),
        h('p', { class: 'note' }, prov.mode === 'claude-code' ? `Claude: through Claude Code on your plan · ${prov.cli?.path ? 'installed' : 'not installed yet'}` : `Claude: ${prov.model} (effort ${prov.effort}) · credentials: ${CRED[prov.credential]}`,
          prov.lastTest ? ` · last test ${prov.lastTest.ok ? 'OK' : 'failed: ' + prov.lastTest.error}` : ' · not tested yet (Settings)'),
        h('p', { class: 'note' }, 'The Inspector agent is rule-based and uses no model. The Claude agent works toward goals you give it, through the same brokered tools.'),
      ];
    },
    async Claude() {
      const [projects, s, st] = await Promise.all([api.call('listProjects'), api.call('getSettings'), api.call('status')]);
      const live = projects.filter((p) => !p.missing);
      if (!live.length) return [h('p', { class: 'note' }, 'Add a project first (Projects tab). Claude works inside one project folder at a time.')];
      if (!live.some((p) => p.id === talk.projectId)) { talk.projectId = live[0].id; talk.chatId = null; }
      const chats = await api.call('listChats', talk.projectId);
      if (talk.chatId != null && !chats.some((c) => c.id === talk.chatId)) talk.chatId = null;
      const view = talk.chatId != null ? await api.call('getChat', talk.chatId) : null;
      const busy = !!view?.liveTask;
      const send = act(async () => {
        const text = chatInput.value.trim();
        if (!text) return;
        const r = await api.call('sendChat', { chatId: talk.chatId, projectId: talk.projectId, text });
        talk.chatId = r.chatId;
        chatInput.value = '';
      });
      chatInput.onkeydown = (e) => { if (e.key === 'Enter' && e.ctrlKey) { e.preventDefault(); send(); } };
      const msg = (m) => {
        if (m.role === 'user') return h('div', { class: 'chat-user' }, m.text);
        if (m.role === 'assistant') return h('div', { class: 'chat-claude' }, h('div', { class: 'chat-who' }, 'Claude'), m.text);
        if (m.role === 'notice') return h('div', { class: 'chat-notice' }, m.text);
        return h('div', { class: 'chat-step' }, m.text);
      };
      const log = h('div', { class: 'chat-log', role: 'log', 'aria-live': 'polite' },
        view ? view.messages.map(msg) : h('p', { class: 'note' }, 'A new conversation. Claude can read this project, search it and, as your autonomy level allows, change files and run its tests. Every action is in the Audit tab.'),
        busy && view.liveTask.partial ? h('div', { class: 'chat-claude streaming' }, h('div', { class: 'chat-who' }, 'Claude'), view.liveTask.partial)
          : busy ? h('div', { class: 'chat-step working' }, view.liveTask.status === 'queued' ? 'Waiting for a free slot…' : 'Working…') : '');
      requestAnimationFrame(() => { log.scrollTop = log.scrollHeight; });
      const via = s.provider === 'claude-code' ? 'your Claude plan, through Claude Code' : 'your API key';
      return [h('div', { class: 'chat' },
        h('aside', { class: 'chat-side' },
          h('label', { for: 'chat-project' }, 'Project'),
          h('select', { id: 'chat-project', onchange: (e) => { talk.projectId = Number(e.target.value); talk.chatId = null; render(); } },
            live.map((p) => h('option', { value: p.id, selected: p.id === talk.projectId }, p.name))),
          h('button', { class: talk.chatId == null ? '' : 'quiet', onclick: () => { talk.chatId = null; render(); chatInput.focus(); } }, 'New chat'),
          h('ul', { class: 'chat-list' }, chats.map((c) => h('li', {},
            h('button', { class: c.id === talk.chatId ? 'chat-pick on' : 'chat-pick', onclick: () => { talk.chatId = c.id; render(); } },
              h('span', {}, c.title), h('small', {}, c.last))))),
          view && !busy ? h('button', { class: 'quiet', onclick: act(async () => { await api.call('deleteChat', talk.chatId); talk.chatId = null; }, 'Chat deleted.') }, 'Delete this chat') : ''),
        h('section', { class: 'chat-main' },
          log,
          chatInput,
          h('div', { class: 'row' },
            h('button', { onclick: send, disabled: busy }, 'Send'),
            busy ? h('button', { class: 'quiet', onclick: act(() => api.call('cancelTask', view.liveTask.id), 'Cancelling…') }, 'Cancel reply') : '',
            h('span', { class: 'note' }, `Runs on ${via}. Autonomy level ${st.autonomyLevel}: ${st.autonomyLevel < 2 ? 'Claude can only read.' : st.autonomyLevel === 2 ? 'every change asks you first (Approvals tab).' : 'Claude may change files in this project; running tests asks you first.'}`))))];
    },
    async Swarms() {
      const [projects, s, st, roles] = await Promise.all([api.call('listProjects'), api.call('getSettings'), api.call('status'), api.call('swarmRoles')]);
      const live = projects.filter((p) => !p.missing);
      if (!live.length) return [h('p', { class: 'note' }, 'Add a project first (Projects tab). A swarm works inside one project folder.')];
      if (!live.some((p) => p.id === hive.projectId)) hive.projectId = live[0].id;
      const swarms = await api.call('listSwarms', hive.projectId);
      const start = act(async () => {
        const request = swarmInput.value.trim();
        if (!request) return;
        await api.call('startSwarm', { projectId: hive.projectId, request, roles: [...hive.roles] });
        swarmInput.value = '';
      }, 'Swarm started.');
      swarmInput.onkeydown = (e) => { if (e.key === 'Enter' && e.ctrlKey) { e.preventDefault(); start(); } };
      const member = (w, m) => {
        const key = `${w.id}:${m.role}`;
        const text = m.answer ?? m.error ?? (m.status === 'queued' ? 'Waiting for a free slot…' : m.status === 'running' ? `Working… ${m.doing ?? ''}` : '');
        return h('details', { class: 'swarm-member', open: hive.open.has(key), ontoggle: (e) => { if (e.target.open) hive.open.add(key); else hive.open.delete(key); } },
          h('summary', {}, badge(m.status), ` ${m.name}`, m.status === 'running' && m.doing ? h('small', {}, ` · ${m.doing}`) : '',
            m.pendingApprovals.length ? h('small', {}, ` · waiting for approval ${m.pendingApprovals.map((a) => `#${a}`).join(', ')}`) : ''),
          h('div', { class: 'swarm-answer' }, text || '—'));
      };
      const card = (w) => h('div', { class: 'swarm' },
        h('div', { class: 'swarm-head' }, badge(w.status), h('strong', {}, w.request.length > 160 ? `${w.request.slice(0, 157)}…` : w.request), h('small', {}, ` #${w.id} · ${when(w.createdAt)}`)),
        [...w.members, ...(w.coordinator ? [w.coordinator] : [])].map((m) => member(w, m)),
        w.answer ? h('div', { class: 'chat-claude' }, h('div', { class: 'chat-who' }, 'Combined answer'), w.answer) : '',
        w.error ? h('div', { class: 'chat-notice' }, w.error) : '',
        w.status === 'running' || w.status === 'combining'
          ? h('button', { class: 'quiet', onclick: act(() => api.call('cancelSwarm', w.id), 'Swarm cancelled.') }, 'Cancel swarm') : '');
      const via = s.provider === 'claude-code' ? 'your Claude plan, through Claude Code' : 'your API key';
      return [
        h('div', { class: 'swarm-new' },
          h('div', { class: 'row' }, h('label', { for: 'swarm-project' }, 'Project '),
            h('select', { id: 'swarm-project', onchange: (e) => { hive.projectId = Number(e.target.value); render(); } },
              live.map((p) => h('option', { value: p.id, selected: p.id === hive.projectId }, p.name)))),
          swarmInput,
          h('div', { class: 'swarm-roles', role: 'group', 'aria-label': 'Roles' }, roles.map((r) => h('label', { title: r.brief },
            h('input', { type: 'checkbox', checked: hive.roles.has(r.key), onchange: (e) => { if (e.target.checked) hive.roles.add(r.key); else hive.roles.delete(r.key); } }),
            ` ${r.name}`))),
          h('div', { class: 'row' },
            h('button', { onclick: start }, 'Start swarm'),
            h('span', { class: 'note' }, `Each role is its own Claude agent and task, on ${via}; ${s.maxConcurrentTasks} run at a time (Settings), and a coordinator combines their answers. A swarm of three uses about four replies' worth of your plan. Autonomy level ${st.autonomyLevel}: ${st.autonomyLevel < 2 ? 'agents can only read.' : st.autonomyLevel === 2 ? 'every change asks you first.' : 'agents may change files; running tests asks you first.'}`))),
        h('h3', {}, 'Swarms in this project'),
        ...(swarms.length ? swarms.map(card) : [h('p', { class: 'note' }, 'None yet. Tick at least two roles, describe the work and start one.')]),
      ];
    },
    async Workspace() {
      if (!workspaceId) return [h('p', { class: 'note' }, 'Open a project from the Projects tab, or walk up to its building and press E.')];
      let w;
      try { w = await api.call('projectWorkspace', workspaceId); } catch (e) { workspaceId = null; return [h('p', { class: 'error' }, e.message)]; }
      const p = w.project;
      const busy = w.agents.length > 0;
      const goalBox = h('textarea', { id: 'ws-goal', rows: 2, maxlength: 2000, placeholder: `Give Claude a goal for ${p.name}…` });
      const sec = (title, ...kids) => h('section', { class: 'ws-sec' }, h('h3', {}, title), ...kids);
      const kb = (n) => (n == null ? '' : n < 1024 ? `${n} B` : n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`);
      return [
        h('div', { class: 'ws-head' },
          h('h3', {}, p.name, p.missing ? h('span', { class: 'badge s-failed' }, 'folder missing') : ''),
          h('p', { class: 'path' }, p.path),
          h('p', { class: 'note' }, `Last changed ${when(p.modifiedAt)} · last inspected ${when(p.last_inspected_at)} · ${w.goals.length} goals · ${w.tasks.length} recent tasks`)),
        sec('Controls',
          h('div', { class: 'row' },
            h('button', { disabled: busy || p.missing, onclick: act(() => api.call('createTask', p.id, false), 'Inspection queued.') }, 'Inspect'),
            h('button', { disabled: p.missing, onclick: act(() => api.call('openProjectFolder', p.id), 'Opened in Explorer.') }, 'Open folder'),
            h('button', { onclick: () => { tab = 'Goals'; render().then(() => { const s = document.getElementById('g-project'); if (s) s.value = String(p.id); document.getElementById('g-title')?.focus(); }); } }, 'New goal…'),
            h('button', { class: 'quiet', onclick: act(async () => { await api.call('removeProject', p.id); workspaceId = null; tab = 'Projects'; }, `Removed ${p.name} from the registry (the folder is untouched).`) }, 'Remove from LIMINAL')),
          goalBox,
          h('div', { class: 'row' }, h('button', { disabled: p.missing, onclick: act(async () => { const t = await api.call('createAgentTask', p.id, goalBox.value); goalBox.value = ''; return t; }, (t) => `Task #${t.id} queued for Claude.`) }, 'Run Claude'))),
        sec('Active agents', w.agents.length ? h('ul', {}, w.agents.map((a) => h('li', {}, badge(a.status), ` ${a.name}: ${a.title}`))) : h('p', { class: 'note' }, 'No agent is working here right now.')),
        sec('Goals and milestones', w.goals.length ? w.goals.map((g) => {
          const steps = g.tasks.filter((t) => t.purpose === 'step');
          return h('div', { class: 'goal-card' },
            h('p', {}, badge(g.status), ` #${g.id} ${g.title} · ${steps.filter((t) => t.status === 'done').length}/${steps.length} steps`),
            steps.length ? h('ol', {}, steps.map((t) => h('li', {}, badge(t.status), ` ${t.title.replace(/^.*· \d+\. /, '')}`))) : '',
            g.history.length ? h('p', { class: 'note' }, 'Latest: ', g.history.at(-1).entry) : '');
        }) : h('p', { class: 'note' }, 'No goals for this project yet.')),
        sec('Build and test status', w.tests.lastRun
          ? h('p', {}, badge(/^passed/.test(w.tests.lastRun.detail ?? '') ? 'done' : 'failed'), ` ${w.tests.lastRun.detail ?? w.tests.lastRun.outcome} · ${when(w.tests.lastRun.at)}`)
          : h('p', { class: 'note' }, 'Tests have not been run through LIMINAL yet (an agent can run them with your approval at autonomy level 3).')),
        sec('Recent changes', !w.git.isRepo ? h('p', { class: 'note' }, 'Not a git repository.') : [
          h('p', {}, `Branch ${w.git.branch || '(unknown)'} · ${w.git.changed} uncommitted change${w.git.changed === 1 ? '' : 's'}`),
          w.git.changedFiles.length ? h('p', { class: 'path' }, w.git.changedFiles.join(' · ')) : '',
          w.git.commits.length ? h('table', { class: 'small' }, w.git.commits.map((c) => h('tr', {}, h('td', {}, c.hash), h('td', {}, c.when), h('td', {}, c.author), h('td', {}, c.subject)))) : h('p', { class: 'note' }, 'No commits yet.'),
        ]),
        sec('Tasks', w.tasks.length ? h('table', { class: 'small' }, w.tasks.map((t) => h('tr', {}, h('td', {}, badge(t.status)), h('td', {}, `#${t.id}`), h('td', {}, t.agent_name ?? ''), h('td', {}, t.title), h('td', {}, when(t.created_at)))))
          : h('p', { class: 'note' }, 'No tasks yet.')),
        sec('Files and documentation',
          w.docs.length ? h('ul', {}, w.docs.map((d) => h('li', {}, h('span', { class: 'path' }, d.path), d.firstLine ? ` — ${d.firstLine}` : ''))) : h('p', { class: 'note' }, 'No README or docs found.'),
          h('table', { class: 'small' }, w.files.entries.map((f) => h('tr', {}, h('td', {}, f.type === 'dir' ? `${f.name}/` : f.name), h('td', {}, kb(f.size)), h('td', {}, when(f.modifiedAt))))),
          w.files.total > w.files.entries.length ? h('p', { class: 'note' }, `…and ${w.files.total - w.files.entries.length} more`) : ''),
        sec('Execution history', w.history.length ? h('table', { class: 'small' }, w.history.map((r) => h('tr', {}, h('td', {}, when(r.at)), h('td', {}, `#${r.task_id}`), h('td', {}, r.tool), h('td', {}, r.decision), h('td', {}, r.outcome ?? '—'), h('td', { class: 'path' }, r.detail ?? ''))))
          : h('p', { class: 'note' }, 'No tool calls recorded for this project yet.')),
      ];
    },
    async Goals() {
      const [goals, projects] = await Promise.all([api.call('listGoals'), api.call('listProjects')]);
      const live = projects.filter((p) => !p.missing);
      if (!live.length) return [h('p', { class: 'note' }, 'Add a project first (Projects tab); every goal belongs to one project.')];
      const f = {
        project: h('select', { id: 'g-project' }, live.map((p) => h('option', { value: p.id }, p.name))),
        title: h('input', { id: 'g-title', type: 'text', maxlength: 200, placeholder: 'e.g. Fix the failing tests' }),
        outcome: h('textarea', { id: 'g-outcome', rows: 2, maxlength: 1000, placeholder: 'What should be true when this is finished?' }),
        criteria: h('textarea', { id: 'g-criteria', rows: 2, maxlength: 1000, placeholder: 'How to check it, e.g. "npm test passes"' }),
        priority: h('select', { id: 'g-priority' }, [1, 2, 3, 4, 5].map((n) => h('option', { value: n, selected: n === 3 }, `${n}${n === 1 ? ' (highest)' : ''}`))),
        steps: h('textarea', { id: 'g-steps', rows: 3, placeholder: 'Optional: your own steps, one per line, run in order. Leave empty to let Claude plan.\nA step can depend on an earlier one: if 1 contains "red": fix what is red' }),
        deadline: h('input', { id: 'g-deadline', type: 'datetime-local' }),
        every: h('select', { id: 'g-every' }, [['', 'Does not repeat'], ['day', 'Daily'], ['week', 'Weekly'], ['hours', 'Every N hours']].map(([v, t]) => h('option', { value: v }, t))),
        at: h('input', { id: 'g-at', type: 'time', value: '09:00', 'aria-label': 'Time' }),
        weekday: h('select', { id: 'g-weekday', 'aria-label': 'Weekday' }, ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((d, i) => h('option', { value: i, selected: i === 1 }, d))),
        hours: h('input', { id: 'g-hours', type: 'number', min: 1, max: 168, value: 24, 'aria-label': 'Hours between runs' }),
      };
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const schedule = () => {
        const every = f.every.value;
        if (!every) return null;
        if (every === 'hours') return { every, hours: Number(f.hours.value) };
        return { every, at: f.at.value, tz, ...(every === 'week' ? { weekday: Number(f.weekday.value) } : {}) };
      };
      const showRepeat = () => { // only the inputs the chosen repeat uses
        const e = f.every.value;
        f.weekday.hidden = e !== 'week'; f.at.hidden = e !== 'day' && e !== 'week'; f.hours.hidden = e !== 'hours';
      };
      f.every.addEventListener('change', showRepeat);
      showRepeat();
      const create = act(async () => {
        const g = await api.call('createGoal', { title: f.title.value, outcome: f.outcome.value, criteria: f.criteria.value, priority: Number(f.priority.value), projectId: Number(f.project.value),
          deadline: f.deadline.value ? new Date(f.deadline.value).getTime() : null, schedule: schedule() });
        const steps = f.steps.value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
        return api.call('planGoal', g.id, steps);
      }, (g) => `Goal #${g.id} created and ${g.status === 'planning' ? 'is being planned by Claude' : 'started'}.`);
      const card = (g) => h('div', { class: 'goal-card' },
        h('p', {}, badge(g.status), ` #${g.id} ${g.title} · priority ${g.priority} · ${projects.find((p) => p.id === g.project_id)?.name ?? '—'}`),
        g.outcome ? h('p', { class: 'note' }, 'Outcome: ', g.outcome) : '',
        g.criteria ? h('p', { class: 'note' }, 'Success criteria: ', g.criteria) : '',
        g.deadline ? h('p', { class: g.deadline < Date.now() && g.status !== 'done' ? 'note overdue' : 'note' }, 'Deadline: ', new Date(g.deadline).toLocaleString(), g.deadline < Date.now() && g.status !== 'done' ? ' (passed)' : '') : '',
        g.schedule ? h('p', { class: 'note' }, `Repeats ${g.scheduleText}`, g.next_run_at ? ` · next run ${new Date(g.next_run_at).toLocaleString()}` : '', ' · unattended runs need autonomy level 4') : '',
        g.tasks.length ? h('ol', {}, g.tasks.map((t) => h('li', {}, badge(t.status), ` ${t.purpose === 'step' ? '' : t.purpose + ': '}${t.title} (task #${t.id}${t.dependsOn.length ? ', after #' + t.dependsOn.join(', #') : ''})`))) : '',
        g.evidence ? h('p', { class: 'note' }, 'Evidence: ', g.evidence.evidence.join(' · ')) : '',
        g.history.length ? h('p', { class: 'note' }, 'Latest: ', g.history.at(-1).entry) : '',
        h('div', { class: 'row' },
          ['draft', 'blocked'].includes(g.status) ? h('button', { onclick: act(() => api.call('planGoal', g.id), 'Claude is planning it (a billed or plan-usage call per step).') }, g.status === 'draft' ? 'Plan with Claude' : 'Replan with Claude') : '',
          g.schedule && g.status !== 'cancelled' ? h('button', { class: 'quiet', onclick: act(() => api.call('setGoalSchedule', g.id, null), 'This goal no longer repeats.') }, 'Stop repeating') : '',
          ['done', 'cancelled'].includes(g.status) ? '' : h('button', { class: 'quiet', onclick: act(() => api.call('cancelGoal', g.id), 'Goal cancelled.') }, 'Cancel goal')));
      return [
        h('div', { class: 'goal-form' },
          h('label', { for: 'g-title' }, 'New goal'), f.title,
          h('label', { for: 'g-outcome' }, 'Desired outcome'), f.outcome,
          h('label', { for: 'g-criteria' }, 'Success criteria (checked with tools before the goal counts as done)'), f.criteria,
          h('label', { for: 'g-steps' }, 'Steps'), f.steps,
          h('div', { class: 'row' }, h('label', { for: 'g-deadline' }, 'Deadline (optional) '), f.deadline),
          h('div', { class: 'row' }, h('label', { for: 'g-every' }, 'Repeat '), f.every, f.weekday, f.at, f.hours, h('span', { class: 'note' }, ` ${tz}`)),
          h('div', { class: 'row' }, h('span', {}, 'Project '), f.project, h('span', {}, ' Priority '), f.priority, h('button', { onclick: create }, 'Create and start'))),
        ...(goals.length ? goals.map(card) : [h('p', { class: 'note' }, 'No goals yet.')]),
      ];
    },
    async Projects() {
      const list = await api.call('listProjects');
      const pick = h('select', { id: 'goal-project', 'aria-label': 'Project' }, list.filter((p) => !p.missing).map((p) => h('option', { value: p.id }, p.name)));
      const goal = h('textarea', { id: 'goal-text', rows: 3, maxlength: 2000, placeholder: 'e.g. Explain how this project is structured and list anything that looks unfinished.' });
      return [
        list.length ? h('div', { class: 'goal' },
          h('label', { for: 'goal-text' }, 'Give the Claude agent a goal'), goal,
          h('div', { class: 'row' }, pick,
            h('button', { onclick: act(async () => { const t = await api.call('createAgentTask', Number(pick.value), goal.value); goal.value = ''; return t; },
              (t) => `Task #${t.id} queued. Each step is a billed Claude API call; follow it in Tasks.`) }, 'Run Claude'))) : '',
        h('div', { class: 'row' },
          h('button', { onclick: act(() => api.call('pickProject'), (p) => (p ? `Added ${p.name}.` : '')) }, 'Add folder…'),
          h('button', { onclick: act(() => api.call('importProjects'), (r) => (r ? `Added ${r.length} folders.` : '')) }, 'Add all subfolders of…')),
        list.length ? h('table', {}, h('tr', {}, h('th', {}, 'Name'), h('th', {}, 'Folder'), h('th', {}, 'Last inspected'), h('th', {}, 'Last task'), h('th', {}, '')),
          list.map((p) => h('tr', {},
            h('td', {}, p.name, p.missing ? h('span', { class: 'badge s-failed' }, 'missing') : ''),
            h('td', { class: 'path' }, p.path),
            h('td', {}, when(p.last_inspected_at)),
            h('td', {}, p.lastTask ? badge(p.lastTask.status) : '—'),
            h('td', { class: 'actions' },
              h('button', { onclick: () => openProject(p.id) }, 'Open'),
              h('button', { onclick: act(() => api.call('createTask', p.id, false), 'Inspection queued.') }, 'Inspect'),
              h('button', { onclick: act(() => api.call('createTask', p.id, true), 'Inspection queued; saving the report will ask you first.') }, 'Inspect + save report'),
              h('button', { class: 'quiet', onclick: act(() => api.call('removeProject', p.id), `Removed ${p.name} from the registry (the folder is untouched).`) }, 'Remove')))))
          : h('p', { class: 'note' }, 'No projects yet. Add a folder to give it a storefront on Project Row.'),
      ];
    },
    async Tasks() {
      const list = await api.call('listTasks');
      if (!list.length) return [h('p', { class: 'note' }, 'No tasks yet. Inspect a project from the Projects tab or at its storefront (E).')];
      return list.map((t) => h('details', { class: 'task' },
        h('summary', {}, badge(t.status), ` #${t.id} ${t.title} · ${t.agent_name ?? '—'} · ${when(t.created_at)}`,
          FINAL.has(t.status) ? '' : h('button', { class: 'quiet', onclick: (e) => { e.preventDefault(); act(() => api.call('cancelTask', t.id), 'Cancel requested.')(); } }, 'Cancel')),
        t.error ? h('p', { class: 'error' }, t.error) : '',
        t.result ? (t.kind === 'agent' ? agentView(t.result) : reportView(t.result)) : ''));
    },
    async Approvals() {
      const list = await api.call('listApprovals');
      if (!list.length) return [h('p', { class: 'note' }, 'Nothing is waiting for your approval.')];
      return list.map((a) => h('div', { class: 'approval' },
        h('p', {}, h('strong', {}, a.tool), ` · task #${a.task_id ?? '—'} · ${when(a.created_at)}`),
        h('p', { class: 'path' }, a.preview),
        h('div', { class: 'row' },
          h('button', { onclick: act(() => api.call('decideApproval', a.id, true), (r) => (r.error ? `Approved, but it failed: ${r.error}` : 'Approved and done.')) }, 'Approve'),
          h('button', { class: 'quiet', onclick: act(() => api.call('decideApproval', a.id, false), 'Denied.') }, 'Deny'))));
    },
    async Audit() {
      const rows = await api.call('listAudit');
      if (!rows.length) return [h('p', { class: 'note' }, 'No tool calls yet.')];
      return [h('table', { class: 'small' }, h('tr', {}, ['When', 'Task', 'Tool', 'Category', 'Decision', 'Outcome', 'ms', 'Arguments / detail'].map((x) => h('th', {}, x))),
        rows.map((r) => h('tr', {}, h('td', {}, when(r.at)), h('td', {}, r.task_id ?? '—'), h('td', {}, r.tool), h('td', {}, r.category),
          h('td', {}, r.decision), h('td', {}, r.outcome ?? '—'), h('td', {}, r.duration_ms ?? ''), h('td', { class: 'path' }, r.args, r.detail ? ` — ${r.detail}` : ''))))];
    },
    async Events() {
      const rows = await api.call('listEvents');
      return [h('table', { class: 'small' }, h('tr', {}, ['#', 'When', 'Event', 'Project', 'Task', 'Data'].map((x) => h('th', {}, x))),
        rows.map((e) => h('tr', {}, h('td', {}, e.id), h('td', {}, when(e.at)), h('td', {}, e.type), h('td', {}, e.project_id ?? ''), h('td', {}, e.task_id ?? ''), h('td', { class: 'path' }, JSON.stringify(e.data)))))];
    },
    async Settings() {
      const [s, prov] = await Promise.all([api.call('getSettings'), api.call('providerInfo')]);
      const wx = weatherSection(s);
      const key = h('input', { id: 'set-key', type: 'password', autocomplete: 'off', placeholder: prov.credential === 'stored' ? '•••• stored — paste a new key to replace' : 'sk-ant-…' });
      const model = h('input', { id: 'set-model', value: s.model, onchange: (e) => act(() => api.call('setSetting', 'model', e.target.value.trim()), 'Model saved.')() });
      const effort = h('select', { id: 'set-effort', onchange: (e) => act(() => api.call('setSetting', 'effort', e.target.value), 'Effort saved.')() },
        EFFORTS.map((x) => h('option', { value: x, selected: x === s.effort }, x)));
      const steps = h('input', { id: 'set-steps', type: 'number', min: 1, max: 40, value: s.maxAgentSteps,
        onchange: (e) => act(() => api.call('setSetting', 'maxAgentSteps', Number(e.target.value)), 'Saved.')() });
      const budget = h('input', { id: 'set-budget', type: 'number', min: 1000, max: 5000000, step: 1000, value: s.maxTaskTokens,
        onchange: (e) => act(() => api.call('setSetting', 'maxTaskTokens', Number(e.target.value)), 'Saved.')() });
      const mode = h('select', { id: 'set-mode', onchange: (e) => act(() => api.call('setSetting', 'provider', e.target.value), 'Saved.')() },
        h('option', { value: 'claude-code', selected: s.provider === 'claude-code' }, 'My Claude plan (Pro, Max…) through Claude Code'),
        h('option', { value: 'api', selected: s.provider === 'api' }, 'Anthropic API key (billed separately)'));
      const cliModel = h('input', { id: 'set-climodel', value: s.cliModel, placeholder: 'blank = Claude Code default (e.g. sonnet, opus)',
        onchange: (e) => act(() => api.call('setSetting', 'cliModel', e.target.value.trim()), 'Saved.')() });
      const test = h('button', { onclick: act(() => api.call('testProvider'), (r) => (r.ok ? `Connected: ${r.name}.` : `Test failed: ${r.error}`)) },
        s.provider === 'claude-code' ? 'Test Claude Code (uses a little of your plan)' : 'Test connection (free)');
      const cliPart = s.provider !== 'claude-code' ? [] : [
        h('p', { class: 'note' }, prov.cli?.path ? `Claude Code found: ${prov.cli.path}` : 'Claude Code is not installed yet.',
          prov.lastTest ? ` Last test: ${prov.lastTest.ok ? 'OK — ' + prov.lastTest.name : prov.lastTest.error}` : ''),
        h('p', { class: 'note' }, 'Setup, once: install Claude Code, then run "claude" in a terminal and sign in with your Claude account in the browser. LIMINAL OS never sees that login; it runs Claude Code with its own tools switched off, and every file action still goes through LIMINAL\'s approvals. Agent runs count against your plan\'s usage limits.'),
        h('div', { class: 'row' }, test),
        h('label', { for: 'set-climodel' }, 'Model for Claude Code'), cliModel,
      ];
      const apiPart = s.provider === 'claude-code' ? [] : [
        h('p', { class: 'note' }, `Credentials: ${CRED[prov.credential]}.`, prov.lastTest ? ` Last test: ${prov.lastTest.ok ? 'OK — ' + prov.lastTest.name : prov.lastTest.error}` : ''),
        h('label', { for: 'set-key' }, 'API key'), key,
        h('div', { class: 'row' },
          h('button', { onclick: act(async () => { await api.call('setApiKey', key.value); key.value = ''; }, 'Key stored, encrypted by Windows. It never leaves this computer except to Anthropic.') }, 'Save key'),
          test,
          prov.credential === 'stored' ? h('button', { class: 'quiet', onclick: act(() => api.call('clearApiKey'), 'Key removed.') }, 'Remove key') : ''),
        h('label', { for: 'set-model' }, 'Model'), model,
        h('label', { for: 'set-effort' }, 'Effort (higher = more thorough, more tokens)'), effort,
        h('p', { class: 'note' }, 'Server-side fallbacks are on: if the model is overloaded, Anthropic may serve the request with a fallback model; the Audit tab records which model answered.'),
      ];
      const claude = [
        h('h3', {}, 'Claude'),
        h('label', { for: 'set-mode' }, 'How the Claude agent connects'), mode,
        ...cliPart, ...apiPart,
        h('label', { for: 'set-steps' }, 'Max model calls per agent task'), steps,
        h('label', { for: 'set-budget' }, 'Token budget per agent task (input + output; the task stops when it is passed)'), budget,
      ];
      const level = h('select', { id: 'set-level', onchange: (e) => act(() => api.call('setSetting', 'autonomyLevel', Number(e.target.value)), 'Autonomy level saved.')() },
        LEVELS.map((d, i) => h('option', { value: i, selected: i === s.autonomyLevel }, `${i} — ${d}`)));
      const conc = h('input', { id: 'set-conc', type: 'number', min: 1, max: 8, value: s.maxConcurrentTasks,
        onchange: (e) => act(() => api.call('setSetting', 'maxConcurrentTasks', Number(e.target.value)), 'Saved.')() });
      return [
        h('label', { for: 'set-level' }, 'Autonomy level'), level,
        h('label', { for: 'set-conc' }, 'Tasks that may run at once'), conc,
        h('p', { class: 'note' }, 'Agents never start on their own when the app opens. Tasks interrupted by closing the app are marked "interrupted", not resumed.'),
        ...background(s),
        ...wx,
        ...claude,
      ];
    },
    async Calendar() {
      const v = cal.view, cur = cal.cursor;
      const grid = v === 'Week' ? weekGrid(cur) : v === 'Day' ? dayGrid(cur) : monthGrid(cur.getFullYear(), cur.getMonth());
      const m = cur.getMonth();
      const c = await api.call('calendar', grid.from, grid.to);
      const days = byDay(c.events, cal.hidden);
      const on = (d) => dayOrder(days.get(dayKey(d.getTime())) ?? []);
      const time = (t) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const item = (e) => h('li', { class: `cal-item c-${e.kind}`, title: `${e.detail ? e.detail + ' · ' : ''}${c.categories[e.kind]} · ${e.status}${e.projectName ? ' · ' + e.projectName : ''}${e.place ? ' · ' + e.place : ''} · ${e.privacy}` },
        h('span', { class: 'cal-cat' }, c.categories[e.kind]), ' ', e.allDay ? '' : `${time(e.at)}${e.end ? '–' + time(e.end) : ''} `, e.title, e.status === 'missed' ? h('span', { class: 'overdue' }, ' (missed)') : '');
      const go = (n) => () => { cal.cursor = n == null ? new Date() : step(v, cur, n); render(); };
      const todayKey = dayKey(Date.now());
      const dayClass = (d) => `${dayKey(d.getTime()) === todayKey ? ' today' : ''}`;
      const label = (d, opts) => d.toLocaleDateString([], opts);
      // Week and Day: an all-day row (weather, alerts), then the hours that have something, with 9 to 17 always shown.
      const timeGrid = () => {
        const hours = new Set([9, 10, 11, 12, 13, 14, 15, 16, 17]);
        for (const d of grid.days) for (const e of on(d)) if (!e.allDay) hours.add(new Date(e.at).getHours());
        const cell = (d, pick) => h('div', { class: `cal-slot${dayClass(d)}` }, h('ul', {}, on(d).filter(pick).map(item)));
        return h('div', { class: `cal-time${v === 'Day' ? ' day' : ''}`, role: 'grid' },
          h('div', { class: 'cal-head' }, ''), grid.days.map((d) => h('div', { class: `cal-head${dayClass(d)}`, role: 'columnheader' }, label(d, { weekday: 'short', day: 'numeric', month: 'short' }))),
          h('div', { class: 'cal-hour' }, 'all day'), grid.days.map((d) => cell(d, (e) => e.allDay)),
          [...hours].sort((a, b) => a - b).flatMap((hr) => [
            h('div', { class: 'cal-hour' }, `${String(hr).padStart(2, '0')}:00`),
            ...grid.days.map((d) => cell(d, (e) => !e.allDay && new Date(e.at).getHours() === hr))]));
      };
      const body = v === 'Month'
        ? h('div', { class: 'cal-grid', role: 'grid' },
          ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => h('div', { class: 'cal-head', role: 'columnheader' }, d)),
          grid.days.map((d) => {
            const list = on(d);
            return h('div', { class: `cal-day${d.getMonth() !== m ? ' out' : ''}${dayClass(d)}`, role: 'gridcell', ondblclick: () => { cal.view = 'Day'; cal.cursor = d; render(); }, title: 'Double-click for this day' },
              h('div', { class: 'cal-date' }, d.getDate()),
              h('ul', {}, list.slice(0, 4).map(item)), list.length > 4 ? h('div', { class: 'note' }, `+${list.length - 4} more`) : '');
          }))
        : v === 'Agenda' ? (() => {
          const inMonth = grid.days.filter((d) => d.getMonth() === m && days.has(dayKey(d.getTime())));
          return inMonth.length ? h('dl', { class: 'cal-agenda' }, inMonth.flatMap((d) => [
            h('dt', { class: dayClass(d).trim() }, label(d, { weekday: 'long', day: 'numeric', month: 'long' })),
            h('dd', {}, h('ul', {}, on(d).map(item)))]))
            : h('p', { class: 'note' }, 'Nothing this month.');
        })()
          : timeGrid();
      const title = v === 'Week' ? `${label(grid.days[0], { day: 'numeric', month: 'short' })} – ${label(grid.days[6], { day: 'numeric', month: 'short', year: 'numeric' })}`
        : v === 'Day' ? label(cur, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : label(cur, { month: 'long', year: 'numeric' });
      const unit = v === 'Week' ? 'week' : v === 'Day' ? 'day' : 'month';
      const w = c.weather;
      const weatherLine = !w.place ? h('p', { class: 'note' }, 'Weather is off. Choose a place in Settings to see the forecast and weather alerts here.')
        : h('p', { class: 'cal-weather' }, h('strong', {}, w.place), w.current ? ` — now ${tempText(w.current.temp, w.units)}, ${w.current.text.toLowerCase()}` : '',
          h('span', { class: 'note' }, w.fetchedAt ? ` · updated ${new Date(w.fetchedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} from Open-Meteo` : ' · not fetched yet'),
          w.error ? h('span', { class: 'error' }, ` · last update failed: ${w.error}`) : '', ' ',
          h('button', { class: 'quiet', onclick: act(() => api.call('refreshWeather'), 'Weather updated.') }, 'Update now'));
      const official = w.official?.length ? h('div', { class: 'cal-official', role: 'alert' }, h('strong', {}, `Official alerts in force (National Weather Service): ${w.official.length}`),
        h('ul', {}, w.official.map((a) => h('li', {}, `${a.event} — ${a.severity}. ${a.headline}`))))
        : w.officialError ? h('p', { class: 'error' }, `Official alerts could not be checked: ${w.officialError}`) : '';
      return [
        h('div', { class: 'row' },
          h('button', { onclick: go(-1), 'aria-label': `Previous ${unit}` }, '‹'),
          h('strong', { class: 'cal-title' }, title),
          h('button', { onclick: go(1), 'aria-label': `Next ${unit}` }, '›'),
          h('button', { class: 'quiet', onclick: go(null) }, 'Today'),
          ['Day', 'Week', 'Month', 'Agenda'].map((x) => h('button', { class: v === x ? '' : 'quiet', 'aria-pressed': String(v === x), onclick: () => { cal.view = x; render(); } }, x))),
        h('div', { class: 'row' }, Object.entries(c.categories).map(([k, name]) => h('label', { class: `check c-${k}` },
          h('input', { type: 'checkbox', checked: !cal.hidden.has(k), onchange: (e) => { if (e.target.checked) cal.hidden.delete(k); else cal.hidden.add(k); render(); } }), ' ', name))),
        weatherLine, official,
        c.conflicts.length ? h('div', { class: 'approval' }, h('strong', {}, `${c.conflicts.length} conflict${c.conflicts.length > 1 ? 's' : ''}`),
          h('span', { class: 'note' }, ' — shown for you to decide; nothing is moved automatically.'),
          h('ul', {}, c.conflicts.map((x) => h('li', {}, `${x.text}: ${x.count > 1 ? `${x.count} times this ${unit}, first ` : ''}${new Date(x.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}`)))) : '',
        c.truncated.map((t) => h('p', { class: 'note' }, `"${t.title}" repeats more often than shown; only its first ${t.shown} runs this ${unit} are listed.`)),
        body,
        h('p', { class: 'note' }, 'Shows goal deadlines, upcoming scheduled runs, agent runs and backups (stored on this computer), and the forecast for your chosen place. For places in the United States, weather alerts are the official ones from the National Weather Service (marked NWS). Other alerts are worked out from the forecast by fixed limits (storms, heavy rain or snow, freezing rain, gusts of 75 km/h or 47 mph, 35°C or 95°F, -15°C or 5°F); they are not official warnings. Times are local. Personal and public calendars are not connected.'),
      ];
    },
    async Backups() {
      const list = await api.call('listBackups');
      return [
        h('div', { class: 'row' }, h('button', { onclick: act(() => api.call('createBackup'), (b) => `Backup ${b.name} created.`) }, 'Back up now')),
        list.length ? h('table', {}, h('tr', {}, h('th', {}, 'Backup'), h('th', {}, 'Size'), h('th', {}, 'Created'), h('th', {}, '')),
          list.map((b) => h('tr', {}, h('td', {}, b.name), h('td', {}, `${Math.round(b.size / 1024)} KB`), h('td', {}, when(b.createdAt)),
            h('td', {}, h('button', { class: 'quiet', onclick: act(() => api.call('restoreBackup', b.name), (r) => (r ? `Restored. Previous data saved as ${r.safetyBackup}.` : '')) }, 'Restore…')))))
          : h('p', { class: 'note' }, 'No backups yet.'),
      ];
    },
  };

  // Weather place: a name search, then the user picks one. Nothing is sent until they search or pick.
  function weatherSection(s) {
    const q = h('input', { id: 'set-wx', type: 'search', placeholder: 'Town or city, e.g. Leeds', maxlength: 100 });
    const results = h('div', { class: 'row' });
    const search = act(async () => {
      const list = await api.call('weatherSearch', q.value);
      results.replaceChildren(...(list.length ? list.map((p) => h('button', { class: 'quiet', onclick: act(() => api.call('setWeatherPlace', p), `Weather set to ${p.name}.`) }, p.name))
        : [h('span', { class: 'note' }, 'No place found with that name.')]));
    });
    q.addEventListener('keydown', (e) => { if (e.key === 'Enter') search(); });
    return [
      h('h3', {}, 'Weather'),
      h('p', { class: 'note' }, s.weatherPlace ? `Forecast for ${s.weatherPlace.name} (${s.weatherPlace.lat}, ${s.weatherPlace.lon}), shown in the Calendar and updated every 30 minutes while LIMINAL runs.`
        : 'Off. Pick a place to see its forecast and weather alerts in the Calendar.'),
      h('label', { for: 'set-units' }, 'Units'),
      h('select', { id: 'set-units', onchange: (e) => act(() => api.call('setSetting', 'weatherUnits', e.target.value), 'Units saved.')() },
        [['auto', 'Automatic: °F and mph for places in the United States, °C and km/h elsewhere'], ['us', '°F, mph, inches'], ['metric', '°C, km/h, millimetres']].map(([v, t]) => h('option', { value: v, selected: s.weatherUnits === v }, t))),
      h('label', { for: 'set-wx' }, s.weatherPlace ? 'Change place' : 'Place'),
      h('div', { class: 'row' }, q, h('button', { onclick: search }, 'Search'),
        s.weatherPlace ? h('button', { class: 'quiet', onclick: act(() => api.call('setWeatherPlace', null), 'Weather turned off.') }, 'Turn weather off') : ''),
      results,
      h('p', { class: 'note' }, 'Uses Open-Meteo (free, no account), and for places in the United States also the National Weather Service for official alerts. Searching sends the name you type; afterwards only the chosen place’s rounded coordinates are sent. Nothing else about you or your projects.'),
    ];
  }

  function background(s) {
    const box = (id, key, text) => h('label', { class: 'check', for: id },
      h('input', { id, type: 'checkbox', checked: s[key], onchange: (e) => act(() => api.call('setSetting', key, e.target.checked), 'Saved.')() }), ' ', text);
    const quiet = h('input', { id: 'set-quiet', value: s.quietHours, placeholder: 'e.g. 22-7', size: 8,
      onchange: (e) => act(() => api.call('setSetting', 'quietHours', e.target.value.trim()), 'Saved.')() });
    return [
      h('h3', {}, 'Sound'),
      box('set-audio', 'audioEnabled', 'Ambient sound: fluorescent hum, ventilation, distant traffic, soft rain, footsteps'),
      h('label', { for: 'set-volume' }, `Volume (${s.audioVolume} %)`),
      h('input', { id: 'set-volume', type: 'range', min: 0, max: 100, step: 5, value: s.audioVolume,
        onchange: (e) => act(() => api.call('setSetting', 'audioVolume', Number(e.target.value)), 'Saved.')() }),
      h('h3', {}, 'Background and notifications'),
      box('set-bg', 'runInBackground', 'Keep running in the tray when the window is closed (the 3D view closes; the kernel and running tasks continue)'),
      box('set-login', 'startWithWindows', 'Start with Windows, in the tray (installed app only; agents still never start on their own)'),
      box('set-notify', 'notifications', 'Windows notifications for approvals, finished or failed agent tasks, and goals done or blocked'),
      h('label', { for: 'set-quiet' }, 'Quiet hours, no notifications (from-to, 24 h clock; empty = off)'), quiet,
    ];
  }

  function agentView(r) {
    const waiting = r.pendingApprovals?.length && !(r.decisions?.length >= r.pendingApprovals.length);
    return h('dl', { class: 'report' },
      h('dt', {}, 'Goal'), h('dd', {}, r.goal),
      h('dt', {}, 'Answer'), h('dd', { class: 'answer' }, r.answer),
      h('dt', {}, 'Model'), h('dd', {}, `${r.model} · ${r.usage.calls} calls · ${r.usage.input} input / ${r.usage.output} output tokens`),
      r.pendingApprovals?.length ? [h('dt', {}, 'Approvals'), h('dd', {}, waiting ? 'Some changes are waiting in the Approvals tab.' : (r.decisions ?? []).map((d) => `#${d.approvalId} ${d.approved ? 'approved' : 'denied'}${d.error ? ' (failed: ' + d.error + ')' : ''}`).join(' · '))] : '',
      h('dt', {}, 'Evidence'), h('dd', {}, r.evidence.join(' · ')));
  }

  function reportView(res) {
    const r = res.report;
    if (!r) return '';
    const saved = res.saved === true ? `Saved to ${res.file}` : res.saved === 'pending' ? 'Saving the report is waiting for your approval.' : res.saveError ? `Saving failed: ${res.saveError}` : 'Not saved to the project.';
    return h('dl', { class: 'report' },
      h('dt', {}, 'Top level'), h('dd', {}, `${r.topLevel.folders} folders, ${r.topLevel.files} files`),
      h('dt', {}, 'Stack'), h('dd', {}, r.stack.join(', ') || 'none recognised'),
      r.package && !r.package.error ? [h('dt', {}, 'package.json'), h('dd', {}, `${r.package.dependencies} dependencies; scripts: ${r.package.scripts.join(', ') || 'none'}`)] : '',
      r.readme ? [h('dt', {}, 'README'), h('dd', {}, r.readme.firstLine ?? '(empty)')] : '',
      h('dt', {}, 'Git'), h('dd', {}, r.git.isRepo ? `branch ${r.git.branch}, ${r.git.changed} changed files` : 'not a repository'),
      h('dt', {}, 'Evidence'), h('dd', {}, r.evidence.join(' · ')),
      h('dt', {}, 'Report file'), h('dd', {}, saved));
  }

  let rendering = false, again = false;
  async function render() {
    if (root.classList.contains('hidden')) return;
    if (rendering) { again = true; return; }
    rendering = true;
    for (const b of nav.children) b.setAttribute('aria-selected', String(b.dataset.tab === tab));
    try {
      const open = new Set([...body.querySelectorAll('details[open] summary')].map((s) => s.textContent));
      const nodes = await views[tab]();
      const focused = document.activeElement, caret = focused?.selectionStart != null ? [focused.selectionStart, focused.selectionEnd] : null;
      body.replaceChildren(...nodes);
      if (focused && focused !== document.body && body.contains(focused) && document.activeElement !== focused) {
        focused.focus();
        if (caret) focused.setSelectionRange(...caret);
      }
      for (const s of body.querySelectorAll('details summary')) if (open.has(s.textContent)) s.parentElement.open = true;
    } catch (e) { say(e.message, true); }
    rendering = false;
    if (again) { again = false; render(); }
  }

  function openProject(id) { workspaceId = id; open('Workspace'); }
  function open(which) { if (which) tab = which; root.classList.remove('hidden'); say(''); render(); onOpen(); }
  function close() { root.classList.add('hidden'); onClose(); }
  const isOpen = () => !root.classList.contains('hidden');
  api.onEvent(() => render());
  return { open, openProject, close, isOpen, toggle: () => (isOpen() ? close() : open()) };
}
