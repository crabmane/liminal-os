// What the app has on record about one agent, as lines for the character's card (M17): its
// department and lead, its title and rank, the class of work it is set up for, how far it may go,
// what it has done, what it used and what limits it. Every line is read from an answer the app's
// own screens are drawn from (harnessState, harnessPersonnel, harnessClasses, harnessTreasury);
// nothing is worked out that those answers do not hold, and a part that was not read says so.
// Pure: no call, no clock. Names and titles are cut to length and stripped of control and
// direction-changing characters, because they are shown on a card.
const clean = (v, n = 60) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, n) : '');
const count = (v) => (Number.isFinite(v) && v >= 0 ? Math.round(v) : 0);
const num = (v) => count(v).toLocaleString('en-US');
const many = (n, one, more = one + 's') => `${num(n)} ${count(n) === 1 ? one : more}`;
const OPEN = (t) => !['done', 'failed', 'cancelled'].includes(t?.status);
const PERIOD = Object.freeze({ day: 'today (UTC)', month: 'this month (UTC)', total: 'in all' });
const EVERY = Object.freeze({ day: 'a day', month: 'a month', total: 'in all' });
export const RECORD_KEYS = Object.freeze(['state', 'department', 'lead', 'leads', 'title', 'class', 'may', 'done', 'open', 'used', 'limits']);

// One limit as a sentence: whose it is, how much, how much of it is used and left.
function limitLine(l, whose) {
  const every = EVERY[l.period] ?? '', tokens = `${num(l.tokens)} tokens ${every}`.trim();
  return `${whose}: ${tokens}, ${num(l.used)} used, ${num(l.left)} left` + (l.reached === true ? '. Reached: work under it waits' : '') + (l.estimated === true ? ' (part estimated)' : '') + '.';
}

// recordOf(id, { state, personnel, classes, treasury }) -> null when the agent is not on staff, else
// { id, name, lines: [{ key, label, text }], unread: [what could not be read] }.
// state is harnessState's answer; the other three are the answers of the calls named above, or
// null when a call failed. A null part is named in `unread` and its lines say it was not read.
export function recordOf(id, { state = null, personnel = null, classes = null, treasury = null } = {}) {
  const agents = Array.isArray(state?.agents) ? state.agents : [], a = agents.find((x) => x?.id === id);
  if (!a) return null;
  const lines = [], unread = [], add = (key, label, text) => lines.push({ key, label, text });
  const name = clean(a.name, 40) || 'Unnamed agent', profession = clean(a.profession, 40);
  const focus = clean(state?.professions?.[a.profession], 160).replace(/[.\s]+$/, '');
  add('state', 'Profession', (profession || 'None') + (focus ? ` (${focus})` : '') + '.' + (a.scripted === true ? ' Scripted: its steps are written out, no model is asked.' : a.providerLabel ? ` Runs on ${clean(a.providerLabel, 60)}.` : ''));

  const dept = (Array.isArray(state?.departments) ? state.departments : []).find((d) => d?.id === a.departmentId);
  add('department', 'Department', a.departmentId == null ? 'In no department.' : dept ? clean(dept.name, 60) : 'A department that is no longer listed.');
  const former = Array.isArray(state?.formerAgents) ? state.formerAgents : [], lead = a.leadId == null ? null : agents.find((x) => x?.id === a.leadId) ?? former.find((x) => x?.id === a.leadId);
  add('lead', 'Lead', a.leadId == null ? 'No lead on record: it answers to you.' : lead ? clean(lead.name, 40) + (agents.includes(lead) ? '' : ' (no longer on staff)') : 'A lead that is no longer listed.');
  const under = agents.filter((x) => x?.leadId === id).map((x) => clean(x.name, 40) || 'Unnamed agent');
  if (under.length) add('leads', 'Leads', under.slice(0, 6).join(', ') + (under.length > 6 ? ` and ${under.length - 6} more` : '') + '.');

  const file = personnel?.files?.[id] ?? null;
  if (!personnel) unread.push('the HR file');
  if (file) {
    add('title', 'Title and rank', (clean(file.title, 60) || 'No title') + ' · ' + (clean(file.rank?.name, 40) || 'no rank')
      + (file.next && Number.isFinite(file.next.short) && file.next.short > 0 ? `. ${many(file.next.short, 'point')} short of ${clean(file.next.name, 40)}` : '') + '.');
  } else add('title', 'Title and rank', personnel ? 'No HR file for this agent.' : 'Not read: the HR file could not be read.');

  const chosen = classes?.members?.find?.((m) => m?.agentId === id)?.classId ?? null, cls = chosen ? classes?.catalog?.find?.((c) => c?.id === chosen) : null;
  if (!classes) unread.push('the class list');
  add('class', 'Class', !classes ? 'Not read: the class list could not be read.' : cls ? `${clean(cls.name, 60)}. Set up for: ${clean(cls.title, 80)}.` : 'No class chosen.');

  const may = file?.autonomy ?? null;
  add('may', 'May', may ? `Level ${count(may.level)}, ${clean(may.name, 60)}. ${clean(may.allows, 200)}` + (may.suspended === true ? ' Suspended in HR: it is given no work.' : '')
    : personnel ? 'Nothing on record.' : 'Not read: the HR file could not be read.');

  const xp = file?.xp?.count ?? null;
  add('done', 'Done on record', xp ? [many(xp.tasks, 'task'), many(xp.subtasks, 'subtask'), many(xp.approvedWrites, 'approved write'), many(xp.passedChecks, 'passed check')].join(', ') + '.'
    + (count(file.xp.scriptedTasks) ? ` ${many(file.xp.scriptedTasks, 'scripted task')} beside these, not counted as work.` : '')
    : personnel ? 'Nothing on record.' : 'Not read: the HR file could not be read.');

  const tasks = (Array.isArray(state?.tasks) ? state.tasks : []).filter((t) => t?.agentId === id && OPEN(t));
  add('open', 'Open now', tasks.length ? many(tasks.length, 'task') + ' among the latest listed: ' + tasks.slice(0, 3).map((t) => '“' + clean(t.title, 60) + '”').join(', ') + (tasks.length > 3 ? ' and more' : '') + '.' : 'No open task among the latest listed.');

  const used = treasury?.report?.agents?.find?.((x) => x?.id === id) ?? null;
  if (!treasury) unread.push('the Treasury');
  add('used', 'Tokens used', used ? ['day', 'month', 'total'].map((p) => `${num(used[p]?.tokens)} ${PERIOD[p]}`).join(', ') + '.'
    + (['day', 'month', 'total'].some((p) => used[p]?.estimated === true) ? ' Part of this is the app\'s estimate.' : '') + ' No price is known to the app, so no money is shown.'
    : treasury ? 'Nothing on record.' : 'Not read: the Treasury could not be read.');

  if (treasury) {
    const all = Array.isArray(treasury.limits) ? treasury.limits : [], said = [];
    for (const l of all) {
      if (!l || !EVERY[l.period]) continue;
      if (l.scope === 'agent' && l.ownerId === id) said.push(limitLine(l, 'Its own'));
      else if (l.scope === 'department' && a.departmentId != null && l.ownerId === a.departmentId) said.push(limitLine(l, 'Its department\'s'));
      else if (l.scope === 'organization') said.push(limitLine(l, 'The organization\'s'));
    }
    add('limits', 'Spending limits', said.length ? said.slice(0, 6).join(' ') : 'No limit covers this agent.');
  } else add('limits', 'Spending limits', 'Not read: the Treasury could not be read.');

  return { id, name, lines, unread };
}

// What is left under the organization's spending limits, as words for the Treasury's board: one
// sentence per limit the organization has, or null when it has none (or the Treasury was not read).
export function budgetLine(treasury) {
  const all = (Array.isArray(treasury?.limits) ? treasury.limits : []).filter((l) => l?.scope === 'organization' && EVERY[l.period]);
  if (!all.length) return null;
  return all.slice(0, 3).map((l) => `${num(l.used)} of ${num(l.tokens)} tokens ${EVERY[l.period]} used, ${num(l.left)} left` + (l.reached === true ? ' (reached)' : '')).join('; ') + '.';
}
