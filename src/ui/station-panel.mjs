// The Station Board: quests, focus, commands, activity, opening hours and desktop notices, all read
// from what this world has recorded. The panel shows only what stationState() reports; "unknown" and
// "not recorded" are written out, never drawn as zero or as open.

const when = (ms) => new Date(ms).toLocaleString();
const many = (n, one, more = one + 's') => `${n} ${n === 1 ? one : more}`;
let search = '';

export function questLine(q, kinds) {
  const goal = `${kinds[q.eventKind]}${q.subject ? ': ' + q.subject : ''}`;
  return q.status === 'complete' ? `Done · ${q.title} · ${goal} · ${when(q.evidence.at)}, ${q.evidence.ref}` : `Open · ${q.title} · ${goal}`;
}
export function bossLine(boss) {
  if (boss.state === 'unknown') return 'Backlog: unknown.';
  return boss.state === 'defeated' ? 'Backlog: every task in this world is finished.' : `Backlog: ${many(boss.hp, 'unfinished task')} in this world.`;
}
const OUTCOME = { 'goal-met': 'goal met', 'goal-not-met': 'goal not met', unknown: 'result not known' };
export function focusLine(s) {
  const crew = s.checkIns.filter((c) => c.who !== s.host).map((c) => `${c.who} (${c.note})`);
  const span = s.endedAt === null ? `started ${when(s.startedAt)}, still running` : `${when(s.startedAt)} to ${when(s.endedAt)} · ${OUTCOME[s.outcome]}`;
  return `${s.goal} · ${span} · ${crew.length ? 'crew at work meanwhile: ' + crew.join(', ') : 'no crew step was recorded during it'}`;
}
export function commandLine(e) {
  const end = e.exitCode === null ? `recorded as ${e.said}, no exit code` : `${e.said}, exit code ${e.exitCode}`;
  return `${when(e.at)} · ${e.session} · ${e.command} · ${end}`;
}
export function zoneLine(z) {
  return z.state === 'measured' ? `${z.label}: ${many(z.count, 'recorded event')}` : `${z.label}: unknown, this place records no events`;
}
const HOURS = { open: 'Open', closed: 'Closed', unknown: 'Unknown', stale: 'Unknown now' };
export function hoursLine(p) {
  const seen = p.state === 'stale' ? ` · last heard ${when(p.at)}` : '';
  return `${p.label}: ${HOURS[p.state]}${p.source ? ' · ' + p.source : ' · never heard from'}${p.nextAt ? ' · next run ' + when(p.nextAt) : ''}${seen}`;
}
const RECEIPT = { delivered: 'shown by this computer', failed: 'this computer did not show it', queued: 'handed over, no answer yet' };
export const noticeLine = (m) => `${when(m.at)} · ${m.body} · ${RECEIPT[m.status] ?? 'nobody was signed up'}`;

export async function stationPanel({ call, node, button, row, box, text, say, act }) {
  const host = node('section', null, { class: 'station-board', 'aria-label': 'Station Board' });
  const state = await call('stationState', search || null);
  const lines = (list, none) => (list.length ? list.map((l) => text(l, true)) : [text(none, true)]);
  const field = (id, label, input) => { input.id = id; return row(node('label', label, { for: id }), input); };
  const textField = (id, label, max) => field(id, label, node('input', null, { type: 'text', maxLength: max }));
  const value = (id) => host.querySelector('#' + id).value.trim();

  const kind = node('select'), subject = node('select');
  for (const [id, label] of Object.entries(state.kinds)) kind.append(node('option', label, { value: id }));
  const names = () => {
    subject.replaceChildren(node('option', 'Any', { value: '' }));
    for (const n of state.subjects[kind.value]) subject.append(node('option', n, { value: n }));
  };
  kind.addEventListener('change', names); names();

  const quests = box(node('h3', 'Quest Board'), text(bossLine(state.boss)),
    text('A quest finishes only when this world records the matching event after you put it up. There is no button to finish one. A scripted demo task does not count.', true));
  if (!state.quests.length) quests.append(text('No quests are up.', true));
  for (const q of state.quests) quests.append(text(questLine(q, state.kinds), true),
    row(button('Take down ' + q.title, () => act(async () => { await call('stationQuestRemove', q.id, q.title); say('Quest taken down.'); }))));
  quests.append(textField('quest-title', 'Quest', 120), field('quest-kind', 'Finishes when', kind), field('quest-subject', 'Which one', subject),
    row(button('Put up the quest', () => act(async () => {
      await call('stationQuestAdd', { title: value('quest-title'), kind: kind.value, subject: subject.value || null }); say('Quest put up.');
    }))));

  const running = state.focus.sessions.find((s) => s.endedAt === null);
  const focus = box(node('h3', 'Focus Cave'), ...lines([...state.focus.sessions].reverse().slice(0, 8).map(focusLine), 'No focus session yet.'));
  if (running) {
    const end = (label, met) => button(label, () => act(async () => { await call('stationFocusEnd', met); say('Focus session ended.'); }));
    focus.append(row(end('End it, goal met', true), end('End it, goal not met', false), end('End it, I cannot tell', null)));
  } else focus.append(textField('focus-goal', 'Goal', 120), row(button('Start a focus session', () => act(async () => {
    await call('stationFocusStart', value('focus-goal')); say('Focus session started.');
  }))));

  const s = state.box.summary, find = node('input', null, { type: 'search', maxLength: 100, value: search });
  const commands = box(node('h3', 'Black Box'),
    text(`Latest ${many(s.total, 'recorded command')}: ${s.success} ended with exit code 0, ${s.failure} with another code, ${s.unknown} without one. Text that looks like a key is hidden.`, true),
    field('box-search', 'Look for', find),
    row(button('Search commands', () => act(async () => { search = find.value.trim(); })), ...(search ? [button('Show all commands', () => act(async () => { search = ''; }))] : [])),
    ...(search ? [text(`${many(state.box.found, 'command')} with “${search}”.`, true)] : []),
    ...lines(state.box.entries.map(commandLine), search ? 'Nothing matches.' : 'No command has been recorded in this world.'));

  const heat = box(node('h3', 'Activity Map'), text(`Events recorded in the last ${state.heat.hours} hours${state.heat.capped ? ', newest 20,000 only' : ''}.`, true));
  for (const z of state.heat.zones) {
    heat.append(text(zoneLine(z), true));
    if (z.state === 'measured') heat.append(node('meter', null, { min: 0, max: 1, value: z.intensity, 'aria-label': `${z.label}, compared with the busiest place` }));
  }

  const hours = box(node('h3', 'Mall Hours'), text('Schedules run only while this app is open and dispatch is on. A relay worker is open while its link is up.', true),
    ...lines(state.hours.map(hoursLine), 'Nothing here has a schedule and no relay worker is enrolled.'));

  const post = box(node('h3', 'Post Office'),
    text('Notices on this computer when this window is not in front. They name the crew member and never the task, a file or a command. All are off until you turn them on.', true));
  for (const t of state.post.topics) post.append(row(button((t.on ? 'Turn off: ' : 'Turn on: ') + t.label, () => act(async () => {
    await call('stationNotices', t.id, !t.on); say(t.on ? 'Notice turned off.' : 'Notice turned on.');
  }))));
  if (state.post.topics.some((t) => t.on)) post.append(row(button('Send a test notice', () => act(async () => { await call('stationNoticeTest'); say('Test notice handed to this computer.'); }))));
  if (state.post.why) post.append(text('Last trouble: ' + state.post.why, true));
  if (state.post.held) post.append(text(`${many(state.post.held, 'notice')} held back because one of the same kind had just been shown.`, true));
  post.append(...lines(state.post.messages.map(noticeLine), 'No notice since the app was opened.'));

  if (state.problem) host.append(box(text(state.problem)));
  host.append(quests, focus, commands, heat, hours, post);
  return host;
}
