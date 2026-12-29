// Switchboard: the owner's chat with their AI agents and their crew. There is no second way to a model:
// a message to an agent is an ordinary Command Mode task, and a message to a crew member is crew chat,
// approved one at a time. Who said what is only ever set as text.
import { LIMITS } from '../../../core/home/room.mjs';
import { goalOf, titleOf } from '../../../core/home/talk.mjs';
import { avatar } from '../../staff-panel.mjs';
import { avatarSprite } from '../../sprites.mjs';
import { nameAll, heardAs } from '../../names.mjs';

const CREW_MAX = 600, ROUTES = { ollama: 'Local Ollama', 'claude-code': 'Claude Code' };
const OPEN = ['queued', 'running', 'approval', 'waiting'];
const ROOM_PROJECT = 'Room chats';
// Kept while the app runs, so a draft or a choice survives closing the window.
// `going` holds each message on its way, by its contact: a second window must not send it again.
const memo = { who: null, drafts: new Map(), going: new Map(), route: 'ollama', models: [], model: '', claudeModel: '', project: '' };

const when = (at) => { const d = new Date(at ?? ''); return isNaN(d) ? '' : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); };

let live = null; // the window that is open now, if any

// Where a message to this agent goes, in one or two honest lines.
const PROGRAMS = { ollama: 'Ollama', magnitude: 'Magnitude' };
// route: the agent's entry in Model Lab, which may name others that answer when the first cannot be reached.
export function honesty(agent, route = { fallbacks: [] }) {
  if (agent.scripted) return 'Scripted (not AI): it plays a fixed demo and does not read your words.';
  const far = agent.provider?.kind === 'worker', p = far ? agent.provider.provider : agent.provider, said = ['Answered by ' + agent.providerLabel + '.'];
  let at = ''; try { at = new URL(p.endpoint).host; } catch { /* this kind has no address */ }
  if (far) said.push('It runs on another machine, the worker you enrolled, so your message and what the agent reads go there.');
  if (p?.kind === 'claude-code') said.push('Your message and what the agent reads go to Anthropic under your sign-in.');
  else if (p?.remote) said.push('Your message and what the agent reads go to ' + at + ', which is not this computer.');
  else if (p) said.push('Your message goes to ' + (PROGRAMS[p.kind] ?? 'the program at ' + at) + ' on ' + (far ? 'that machine.' : 'this computer.'));
  const off = (route?.fallbacks ?? []).filter((f) => f.where !== 'here');
  if (!route) said.push('Model Lab lists who else may answer when it cannot be reached.');
  else if (off.length) said.push('If it cannot be reached, your message goes to ' + off.map((f) => f.label + ' ' + f.place).join(', or to ') + ' instead, as you set in Model Lab.');
  return said.join(' ');
}
// What an agent asks leave for: the words for the question, the button and the answer.
const leave = (tool) => (!tool || tool === 'write_file' ? { asks: 'write a file', it: 'this write' } : { asks: 'use ' + tool.replaceAll('_', ' '), it: tool.replaceAll('_', ' ') });

function start(win, arg) {
  const { doc, el, button, host } = win;
  let state = { agents: [], projects: [], approvals: [] }, closed = false, ready = false, armed = null, later = null, asked = 0, updating = null, again = false;
  let routes = null; // Model Lab's list, once it is read
  let turns = [], turnsOf = null, lines = [], linesOf = null; // the open conversation
  const sent = new Map(); // task id -> { agent, told }, for answers still on the way and what was last said of them
  const bubbles = new Map();
  if (typeof arg === 'string') memo.who = arg;

  const root = el('div', null, { class: 'pc-split pc-chat' });
  const side = el('div', null, { class: 'pc-side' });
  const main = el('div', null, { class: 'pc-main' });
  const head = el('div', null, { class: 'pc-chat-head' });
  const face = el('span', null, { class: 'pc-face' });
  const name = el('strong', '');
  const where = el('p', '', { class: 'pc-muted pc-where' });
  const clear = button('Clear this chat', () => void forget(), { class: 'pc-clear' });
  const titles = el('div', null, { class: 'pc-grow' }), top = el('div', null, { class: 'pc-row' });
  name.setAttribute('class', 'pc-grow');
  top.append(name, clear);
  titles.append(top, where);
  head.append(face, titles);
  const tools = el('div', null, { class: 'pc-row pc-tools' });
  const log = el('div', null, { class: 'pc-log pc-scroll', role: 'log', 'aria-label': 'Conversation', tabindex: '0' });
  const note = el('p', '', { class: 'pc-muted pc-notice' });
  const compose = el('div', null, { class: 'pc-compose' });
  const box = el('textarea', null, { rows: '2', 'data-first': true, 'aria-label': 'Message', placeholder: 'Write a message. Enter sends, Shift+Enter makes a new line.' });
  const send = button('Send', () => void submit(), { class: 'pc-primary pc-send' });
  compose.append(box, send);
  main.append(head, tools, log, note, compose);
  root.append(side, main);
  win.body.append(root);

  const data = () => host.data() ?? {};
  const crew = () => (data().crew ?? []).filter((m) => !m.agent);
  const who = () => {
    const a = state.agents.find((x) => x.id === memo.who);
    if (a) return { kind: 'agent', ...a, label: a.name };
    const m = crew().find((x) => x.id === memo.who);
    return m ? { kind: 'crew', ...m } : null;
  };
  const key = (id) => win.world + '/' + id;
  const going = (id) => memo.going.has(key(id));
  const projects = () => state.projects ?? [];
  const project = () => projects().find((p) => p.id === memo.project) ?? projects().find((p) => p.name === ROOM_PROJECT) ?? projects()[0];
  const fail = (e) => { if (!closed) win.say(String(e?.message ?? e), true); };

  box.addEventListener('input', () => { if (memo.who) memo.drafts.set(key(memo.who), box.value); able(); });
  box.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    e.preventDefault(); e.stopPropagation();
    if (!send.disabled) void submit();
  });

  const held = () => data().hold?.words ?? '';
  function able() {
    const w = who(), text = box.value.trim();
    let ok = !!w && !!text && !going(w.id);
    if (w?.kind === 'agent') ok = ok && !!project() && ready;
    if (w?.kind === 'crew') ok = ok && !!data().projectId && !data().paused && (memo.route !== 'ollama' || !!memo.model);
    send.disabled = !ok;
    send.textContent = w?.kind === 'crew' ? 'Approve and send to ' + ROUTES[memo.route] : 'Send';
  }

  // ---- contacts -----------------------------------------------------------------------------------
  let drawnSide = '';
  function drawSide() {
    const sig = JSON.stringify([state.agents.map((a) => [a.id, a.name, a.profession, a.state, a.scripted, a.avatar]), crew().map((m) => [m.id, m.label, m.role]), memo.who, ready]);
    if (sig === drawnSide) return;
    drawnSide = sig;
    const had = side.contains(doc.activeElement) ? doc.activeElement.getAttribute('data-contact') : null;
    side.replaceChildren(el('h3', 'Your AI agents'));
    const contact = (id, title, sub, picture) => {
      const b = button(null, () => choose(id), { class: 'pc-contact', 'data-contact': id, 'aria-pressed': String(id === memo.who) });
      const text = el('span', null, { class: 'pc-grow' });
      text.append(el('strong', title), el('span', sub));
      b.append(picture, text);
      side.append(b);
      if (had === id) b.focus?.();
    };
    for (const a of state.agents) contact(a.id, a.name, (a.scripted ? 'scripted (not AI)' : a.profession) + (a.state === 'working' ? ', working' : ''), avatar(doc, null, avatarSprite(a.avatar)));
    if (ready && !state.agents.length) {
      side.append(el('p', 'No AI agents yet. Make one in Command Mode.', { class: 'pc-muted' }));
      if (host.hasPanel('command')) side.append(button('Open Command Mode', () => host.open('command')));
    }
    side.append(el('h3', 'Crew'));
    for (const m of crew()) contact(m.id, m.label, m.role ?? '', el('span', (m.label ?? '?').slice(0, 1), { class: 'pc-initial', 'aria-hidden': 'true' }));
    if (!crew().length) side.append(el('p', data().projectId ? 'No crew yet. Hire staff in Staff Tower.' : 'Claim a storefront and hire crew in Staff Tower to meet them.', { class: 'pc-muted' }));
  }

  // ---- the header and the controls of the open contact ----------------------------------------------
  let drawnTools = '';
  function drawHead() {
    const w = who();
    name.textContent = w ? w.label : 'Nobody to talk to yet';
    const route = memo.route === 'ollama'
      ? 'A real model answers, and you approve each message. Local Ollama stays on this PC. The crew member can only talk: no tools or files, and nothing is replied for them if the model fails.'
      : 'Claude Code sends this conversation and their name, role, faction, simulated mood and the title and state of their current work session to Anthropic under your sign-in. They can only talk: no tools or files.';
    where.textContent = !w ? '' : w.kind === 'agent' ? honesty(w, routes && (routes.find((r) => r.agentId === w.id) ?? { fallbacks: [] })) : route;
    face.replaceChildren();
    if (w?.kind === 'agent') face.append(avatar(doc, null, avatarSprite(w.avatar)));
    clear.hidden = w?.kind !== 'agent' || !turns.length;
    compose.hidden = !w;
    box.setAttribute('aria-label', w ? 'Message to ' + w.label : 'Message');
    box.setAttribute('maxlength', String(w?.kind === 'crew' ? CREW_MAX : LIMITS.message));
    note.textContent = w?.kind === 'crew' && data().paused ? held()
      : w?.kind === 'crew' && !data().projectId ? 'Claim a storefront first, so the crew have a place to talk from.'
        : w?.kind === 'crew' && memo.route === 'ollama' && !memo.model ? 'Find an installed local model first.'
          : w?.kind === 'agent' && data().paused ? held() + ' Your message waits in the queue.'
            : w?.kind === 'agent' && ready && !project() ? 'Your agents work inside a project, and there is none yet.' : '';
    note.hidden = !note.textContent;
    drawTools(w); able();
  }
  function drawTools(w) {
    const sig = JSON.stringify([w?.kind, ready, memo.route, memo.models.map((m) => m.name), w?.kind === 'agent' ? [projects().map((p) => [p.id, p.name]), project()?.id] : data().paused]);
    if (sig === drawnTools) return;
    drawnTools = sig;
    const held = tools.contains(doc.activeElement) ? called(doc.activeElement) : null;
    tools.replaceChildren();
    const pick = (label, options, current, chosen) => {
      const s = el('select', null, { 'aria-label': label });
      for (const [value, text] of options) s.append(el('option', text, { value, selected: value === current }));
      s.addEventListener('change', () => { chosen(s.value); drawHead(); });
      return s;
    };
    if (w?.kind === 'agent' && ready) {
      if (!projects().length) tools.append(button('Make a place for our chats', () => void makeProject(), { class: 'pc-primary' }));
      else if (projects().length > 1) tools.append(el('span', 'Project', { class: 'pc-muted' }), pick('Project for this chat', projects().map((p) => [p.id, p.name]), project().id, (v) => { memo.project = v; }));
    }
    if (w?.kind === 'crew') {
      tools.append(pick('Model route', Object.entries(ROUTES), memo.route, (v) => { memo.route = v; }));
      if (memo.route === 'ollama') {
        tools.append(button('Find installed models', () => void findModels(), { disabled: !!data().paused }));
        if (memo.models.length) tools.append(pick('Chat model', memo.models.map((m) => [m.name, m.name]), memo.model, (v) => { memo.model = v; }));
      } else {
        const model = el('input', null, { type: 'text', 'aria-label': 'Claude Code model (optional)', placeholder: 'Claude Code default model', maxlength: '64' });
        model.value = memo.claudeModel;
        model.addEventListener('input', () => { memo.claudeModel = model.value; });
        tools.append(model);
      }
    }
    tools.hidden = !tools.children.length;
    if (held) (named(tools, held) ?? box).focus?.();
  }

  // Whoever stands on a control that is drawn again stands on the new one.
  const called = (node) => node.getAttribute('aria-label') ?? node.textContent;
  const named = (within, label) => [...within.querySelectorAll('button, select, input')].find((n) => called(n) === label && !n.disabled);

  // ---- the conversation -----------------------------------------------------------------------------
  const bubble = (mine, author, at, text, extra = '') => {
    const b = el('div', null, { class: 'pc-bubble' + (mine ? ' pc-mine' : '') + extra });
    b.append(el('span', author + (when(at) ? ' · ' + when(at) : ''), { class: 'pc-meta' }), el('p', text));
    return b;
  };
  function answer(t, w) {
    const task = t.task;
    if (!task) return bubble(false, w.label, null, 'This answer is no longer in the record', ' pc-state');
    if (task.status === 'done') return bubble(false, w.label, task.updatedAt, task.result || 'Finished without a written answer.');
    if (task.status === 'failed') return bubble(false, w.label, task.updatedAt, w.label + ' could not finish: ' + (task.error || 'no reason was recorded.'), ' pc-state pc-bad');
    if (task.status === 'cancelled') return bubble(false, w.label, task.updatedAt, 'Cancelled.', ' pc-state');
    const approval = (state.approvals ?? []).find((a) => a.taskId === t.taskId);
    const words = task.status === 'approval' ? w.label + ' asks to ' + leave(approval?.tool).asks
      : task.status === 'running' ? w.label + ' is thinking'
        : task.status === 'waiting' ? w.label + ' is waiting for help from another agent. Command Mode shows anything that needs you.'
          : data().paused ? 'Queued. ' + held()
            : w.state === 'blocked' ? 'Queued, and held: a spending limit is reached, or the recorded use could not be read. Treasury shows which.' : 'Queued. ' + w.label + ' will start soon.';
    const b = bubble(false, w.label, null, words, ' pc-state pc-' + task.status);
    // Several messages can wait at once, so each one's buttons are heard with its own words.
    const about = nameAll(turns, { id: (x) => x.taskId, label: (x) => x.message.slice(0, 40) }).get(t.taskId);
    const named = (control) => heardAs(control, control.textContent + ': ' + about);
    const row = el('div', null, { class: 'pc-row' });
    if (task.status === 'approval' && approval) {
      b.append(el('pre', approval.summary));
      row.append(named(button('Approve ' + leave(approval.tool).it, () => void decide(approval, 'approved'), { class: 'pc-primary' })), named(button('Deny', () => void decide(approval, 'denied'))));
    }
    row.append(named(button('Stop', () => void cancel(t.taskId), { class: 'pc-danger' })));
    b.append(row);
    return b;
  }
  function drawLog() {
    const w = who(), atEnd = log.scrollHeight - log.scrollTop - log.clientHeight < 40 || !bubbles.size;
    let items = [];
    if (w?.kind === 'agent' && turnsOf === w.id) {
      items = turns.flatMap((t) => [
        ['m' + t.taskId, t.message, () => bubble(true, 'You', t.sentAt, t.message)],
        ['a' + t.taskId, JSON.stringify([t.task?.status, t.task?.result, t.task?.error, data().paused, held(), t.task?.status === 'queued' && w.state, (state.approvals ?? []).find((a) => a.taskId === t.taskId)?.id]), () => answer(t, w)],
      ]);
      if (!items.length) items = [['empty', w.id, () => el('p', 'No messages yet. Say hello to ' + w.label + '.', { class: 'pc-muted' })]];
    } else if (w?.kind === 'crew' && linesOf === w.id) {
      items = lines.map((l, i) => ['l' + i, l.text + l.who, () => bubble(l.who === 'you', l.who === 'you' ? 'You' : w.label + ' (' + l.model + ' · ' + (ROUTES[l.route] ?? l.route) + ')', l.at, l.text)]);
      if (!items.length) items = [['empty', w.id, () => el('p', 'No messages yet. Say hello to ' + w.label + '.', { class: 'pc-muted' })]];
    }
    // A bubble that has not changed stays the same element, so focus on its buttons stays too.
    let changed = false, refocus = null;
    const keep = new Set();
    items.forEach(([id, sig, make], i) => {
      keep.add(id);
      let b = bubbles.get(id);
      if (!b || b.sig !== sig) {
        const node = make(), held = b?.node.contains(doc.activeElement) ? called(doc.activeElement) : null;
        b?.node.replaceWith(node); b = { node, sig }; bubbles.set(id, b); changed = true;
        if (held) refocus = () => (named(node, held) ?? log).focus?.({ preventScroll: true });
      }
      if (log.children[i] !== b.node) log.insertBefore(b.node, log.children[i] ?? null);
    });
    for (const [id, b] of bubbles) if (!keep.has(id)) { b.node.remove(); bubbles.delete(id); changed = true; }
    refocus?.();
    if (changed && atEnd) log.scrollTop = log.scrollHeight;
  }
  const draw = () => { if (closed) return; drawSide(); drawHead(); drawLog(); };

  // ---- reading --------------------------------------------------------------------------------------
  const readTask = async (id) => { try { return (await host.call('harnessTask', id))?.task ?? null; } catch { return null; } };
  async function readTurns(id) {
    const talks = await host.call('homeTalks', id);
    const read = await Promise.all(talks.map(async (t) => ({ ...t, task: await readTask(t.taskId) })));
    for (const t of read) if (OPEN.includes(t.task?.status) && !sent.has(t.taskId)) sent.set(t.taskId, { agent: id, told: t.task.status });
    return read;
  }
  // Only the newest question counts: an answer that comes late never covers what was sent since.
  async function readOpen() {
    const w = who(), n = ++asked;
    if (w?.kind === 'agent') {
      host.call('harnessModels').then((m) => { routes = m.routes ?? []; if (!closed) drawHead(); }, () => { routes = null; });
      const read = await readTurns(w.id);
      if (n === asked) { turns = read; turnsOf = w.id; }
    } else if (w?.kind === 'crew' && data().projectId) {
      const read = await host.call('crewChatLog', data().projectId, w.id);
      if (n === asked) { lines = read; linesOf = w.id; }
    } else { lines = []; linesOf = w?.id ?? null; }
  }
  async function load() {
    try {
      state = await host.call('harnessState');
      ready = true;
      if (!who()) memo.who = state.agents[0]?.id ?? crew()[0]?.id ?? null;
      box.value = memo.drafts.get(key(memo.who)) ?? '';
      draw();
      // The box was not there yet when the window opened and was given the keyboard.
      if (!closed && win.front() && !compose.hidden && !win.body.contains(doc.activeElement)) box.focus?.();
      await readOpen();
    } catch (e) { fail(e); }
    draw();
  }
  function choose(id) {
    memo.who = id; armed = null; clear.textContent = 'Clear this chat';
    box.value = memo.drafts.get(key(id)) ?? '';
    win.say('');
    bubbles.clear(); log.replaceChildren();
    draw();
    readOpen().then(draw, fail);
  }

  // Live events come in bursts: read again at most four times a second.
  function heard() {
    if (closed || later) return;
    later = setTimeout(() => { later = null; void update(); }, 250);
    later?.unref?.();
  }
  // One look at a time; what is heard during it is looked at right after.
  function update() {
    if (updating) { again = true; return updating; }
    return updating = (async () => { do { again = false; await look(); } while (again && !closed); })().finally(() => { updating = null; });
  }
  async function look() {
    if (closed) return;
    try {
      const next = await host.call('harnessState');
      if (closed) return;
      state = next; ready = true;
      for (const [taskId, on] of sent) {
        const task = await readTask(taskId);
        if (closed) return;
        const turn = turns.find((t) => t.taskId === taskId), before = on.told;
        if (turn && task) turn.task = task;
        if (!task) { sent.delete(taskId); continue; }
        on.told = task.status;
        const asks = task.status === 'approval' && before !== 'approval';
        if (asks || !OPEN.includes(task.status)) { if (!win.front() || memo.who !== on.agent) win.alert(); }
        if (!OPEN.includes(task.status)) sent.delete(taskId);
      }
      draw();
    } catch (e) { fail(e); }
  }

  // ---- doing ----------------------------------------------------------------------------------------
  async function act(what) {
    try { await what(); } catch (e) { fail(e); }
    draw();
  }
  const decide = ({ id, tool }, decision) => act(async () => {
    await host.call('harnessDecide', id, decision);
    const what = !tool || tool === 'write_file' ? 'Write' : 'Use of ' + leave(tool).it;
    win.say(decision === 'approved' ? what + ' approved. The agent goes on.' : what + ' denied. The agent is told.');
    await update();
  });
  const cancel = (id) => act(async () => { await host.call('harnessCancel', id); win.say('Stopped.'); await update(); });
  const makeProject = () => act(async () => {
    const p = await host.call('harnessProjectCreate', { name: ROOM_PROJECT });
    memo.project = p.id; state = await host.call('harnessState'); win.say('Made the project "' + ROOM_PROJECT + '".');
  });
  const findModels = () => act(async () => {
    memo.models = await host.call('models', true);
    memo.model = memo.models.some((m) => m.name === memo.model) ? memo.model : (memo.models[0]?.name ?? '');
    win.say(memo.models.length ? 'Local model list loaded.' : 'No eligible local model is installed.');
  });
  async function forget() {
    const w = who();
    if (w?.kind !== 'agent') return;
    if (armed !== w.id) { armed = w.id; clear.textContent = 'Press again to clear'; return; }
    armed = null; clear.textContent = 'Clear this chat';
    await act(async () => {
      await host.call('homeTalkForget', w.id);
      if (memo.who === w.id) turns = [];
      for (const [t, on] of sent) if (on.agent === w.id) sent.delete(t);
      win.say('Cleared here. Command Mode still keeps the tasks, and the Memory Archive the answers.');
    });
  }
  // What was typed leaves the box only once it has been taken, also from a window opened since.
  function taken(id, text) {
    const k = key(id);
    if ((memo.drafts.get(k) ?? '').trim() === text) { memo.drafts.delete(k); live?.emptied(k); }
  }
  async function submit() {
    const w = who(), text = box.value.trim();
    if (!w || !text || going(w.id)) return;
    memo.going.set(key(w.id), text); able(); win.say('');
    try {
      if (w.kind === 'agent') await toAgent(w, text); else await toCrew(w, text);
    } catch (e) { if (closed) host.say(w.label + ': ' + String(e?.message ?? e)); else fail(e); }
    memo.going.delete(key(w.id)); draw();
    if (closed) live?.arrived(key(w.id));
    if (!closed && memo.who === w.id) log.scrollTop = log.scrollHeight;
  }
  async function toAgent(w, message) {
    const p = project();
    if (!p) throw Error('Make a place for our chats first.');
    const earlier = (await readTurns(w.id)).filter((t) => t.task?.status === 'done').map((t) => ({ message: t.message, reply: t.task.result }));
    const task = await host.call('harnessTaskCreate', { projectId: p.id, agentId: w.id, title: titleOf(message), goal: goalOf(message, earlier) });
    sent.set(task.id, { agent: w.id, told: task.status });
    taken(w.id, message);
    const turn = { taskId: task.id, message, sentAt: new Date().toISOString(), task };
    const shown = memo.who === w.id && turnsOf === w.id;
    if (shown) { asked++; turns = [...turns.filter((t) => t.taskId !== task.id), turn]; }
    try { await host.call('homeTalkKeep', task.id, w.id, message); }
    catch (e) { throw Error('Sent, and Command Mode has the task, but this chat could not keep it: ' + (e.message ?? e)); }
    if (!shown && memo.who === w.id) await readOpen();
    await update();
  }
  async function toCrew(w, message) {
    const projectId = data().projectId, route = memo.route;
    win.say('Waiting for ' + w.label + '’s reply through ' + ROUTES[route] + '. Stop All cancels it.');
    const r = await host.call('crewChat', projectId, w.id, { text: message, route, model: route === 'ollama' ? memo.model : memo.claudeModel.trim(), approved: true });
    taken(w.id, message);
    if (memo.who === w.id) { asked++; lines = r.log ?? await host.call('crewChatLog', projectId, w.id); linesOf = w.id; }
    if (!closed) win.say(w.label + ' replied through ' + (ROUTES[r.route] ?? r.route) + ' (' + r.model + ').');
    if (!win.front() || memo.who !== w.id) win.alert();
  }

  const here = live = {
    emptied: (k) => { if (memo.who && key(memo.who) === k) { box.value = ''; able(); } },
    arrived: (k) => { if (memo.who && key(memo.who) === k) readOpen().then(draw, fail); },
  };
  draw();
  void load();
  return {
    show: (id) => { if (typeof id === 'string' && id !== memo.who) choose(id); },
    refresh: () => { if (!closed) { draw(); heard(); } },
    heard,
    close: () => { closed = true; if (live === here) live = null; clearTimeout(later); later = null; },
  };
}

export const app = {
  id: 'chat', name: 'Switchboard', about: 'Talk with your AI agents and your crew.', size: [700, 500], start,
  icon: [
    '................', '.000000000......', '0eeeeeeeee0.....', '0e0e0e0e0e0.....', '0eeeeeeeee0.....', '0eeeeeeee000000.', '.000e0000mmmmmm0', '...0e0.0mmmmmmm0',
    '...00..0m0m0m0m0', '.......0mmmmmmm0', '.......0mmmmmmm0', '........000000m0', '.............0m0', '..............00', '................', '................',
  ].join(''),
};
