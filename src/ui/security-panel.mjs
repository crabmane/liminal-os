import { nameAll, heardAs } from './names.mjs';
// Security Center: what needs attention, who may do what, what was connected to, and two checks the
// owner asks for. Every button either reads or narrows; none widens what anything may do.
const many = (n, one, more = one + 's') => `${n} ${n === 1 ? one : more}`;
const KIND = Object.freeze({ window: 'The window', agent: 'Agent', plugin: 'Plugin', worker: 'Worker computer', service: 'Service', endpoint: 'Endpoint' });
const FOUND = Object.freeze({ 'private-key': 'a private key', key: 'a key', assignment: 'a secret set in a line', 'secret-file': 'a file that usually holds secrets' });
const NOT_LISTED = 'Claude Code’s own connections are made by that program and are not listed.';
const SENDS = 'Asking sends one request to api.osv.dev with the word electron, “npm” and the version number of Electron, and nothing else. It learns your IP address, as any request does.';
// The project picked, the last answer about faults and the unfolded boxes, kept across redraws.
let project = '', faults = null, folded = false;

export async function securityPanel(ctx) {
  const { call, act, say, node, button, row, text, box } = ctx;
  const section = node('section', null, { class: 'security' });
  const view = await call('securityState');
  if (view.problem) section.append(text(view.problem));

  section.append(node('h3', 'Alerts'));
  if (!view.alerts.length) section.append(text('No alert from what is recorded. That is not a promise that nothing is wrong.', true));
  else {
    const list = node('ul', null, { class: 'alerts' });
    // Named by what the alert says, never by its place: dismissing one must not rename another.
    const about = nameAll(view.alerts, { label: (a) => a.line });
    view.alerts.forEach((a) => {
      const item = node('li', null, { 'data-level': a.level });
      item.append(node('strong', (a.level === 'attention' ? '! Needs attention: ' : 'Note: ') + a.line), text(new Date(a.at).toLocaleString(), true));
      item.append(row(heardAs(button(`Dismiss alert: ${a.line}`, () => act(async () => { await call('securityDismiss', a.id); say('Dismissed. What it was about is unchanged.'); })), `Dismiss alert: ${about.get(a.id)}`),
        ...(a.open.panel === 'security' ? [] : [heardAs(button('Open the page', () => ctx.open(a.open.panel)), `Open the page for alert: ${about.get(a.id)}`)])));
      list.append(item);
    });
    section.append(list);
  }

  section.append(node('h3', 'Who may do what'));
  const holder = node('div', null, { class: 'reach' }), table = node('table', null, { 'aria-label': 'Who may do what' });
  const head = node('tr');
  for (const h of ['Who', 'State', 'May', 'Narrow']) head.append(node('th', h, { scope: 'col' }));
  table.append(head);
  const reach = nameAll(view.reach.filter((r) => r.narrow), { label: (r) => r.narrow.label, mark: (r) => r.id.split(':').at(-1).slice(0, 6) });
  for (const r of view.reach) {
    const tr = node('tr');
    const cell = (label, ...children) => { const td = node('td', null, { 'data-label': label }); td.append(...children); tr.append(td); };
    const may = node('ul');
    for (const line of r.can) may.append(node('li', line));
    cell('Who', node('span', `${KIND[r.kind] ?? r.kind}: ${r.name}`));
    cell('State', node('span', r.on === null ? 'Not checked' : r.on ? 'On' : 'Off'));
    cell('May', may);
    cell('Narrow', r.narrow ? heardAs(button(r.narrow.label, () => act(async () => { await call(r.narrow.action, ...r.narrow.args); say(r.narrow.label + ': done.'); })), reach.get(r.id)) : node('span', 'Nothing to narrow', { class: 'muted' }));
    table.append(tr);
  }
  holder.append(table);
  section.append(holder);

  section.append(node('h3', 'Connections'), text(NOT_LISTED, true));
  const c = view.connections;
  if (!c) section.append(text('No connection log is kept, so none is shown.'));
  else {
    if (c.problem) section.append(text(c.problem));
    if (!c.recent.length) section.append(text('Nothing recorded.', true));
    else {
      const totals = node('ul', null, { 'aria-label': 'Totals for the last 24 hours' });
      for (const t of c.totals) totals.append(node('li', `${t.to}${t.local ? ' (this computer)' : ''}: ${many(t.count, 'connection')}, ${many(t.problems, 'problem')}`));
      const recent = node('ul', null, { 'aria-label': 'Last 50 connections' });
      for (const e of c.recent) recent.append(node('li', `${new Date(e.at).toLocaleString()} · ${e.to} · ${e.why} by ${e.by} · ${e.result}${e.code ? ' ' + e.code : ''}`));
      const all = node('details', null, { open: folded });
      all.addEventListener('toggle', () => { folded = all.open; });
      all.append(node('summary', `The last ${many(c.recent.length, 'connection')}`), recent);
      section.append(node('h4', 'Totals, last 24 hours'), totals, all);
    }
    const keep = node('input', null, { type: 'checkbox', 'aria-label': 'Keep the connection log on disk' });
    keep.checked = c.file;
    keep.addEventListener('change', () => act(async () => { await call('securityLogFile', keep.checked); say(keep.checked ? 'Kept on disk.' : 'Kept in memory only.'); }));
    const label = node('label');
    label.append(keep, node('span', ' Keep the connection log on disk'));
    section.append(label, row(button('Clear the connection log', () => act(async () => { await call('securityLogClear'); say('Cleared.'); }))));
  }

  section.append(node('h3', 'Secrets in a project'));
  if (!view.projects.length) section.append(text('There is no project to scan.', true));
  else {
    if (!view.projects.some((p) => p.id === project)) project = view.projects[0].id;
    const pick = node('select', null, { 'aria-label': 'Project to scan' });
    for (const p of view.projects) pick.append(node('option', p.name, { value: p.id, selected: p.id === project }));
    pick.addEventListener('change', () => { project = pick.value; });
    section.append(row(pick, button('Scan for secrets', () => act(async () => { await call('securityScan', project); say('Scan finished.'); }), true)));
  }
  const s = view.scan;
  if (s) {
    section.append(text(`${s.project}, ${new Date(s.at).toLocaleString()}: ${many(s.found.length, 'possible secret')} in ${many(s.scanned, 'file')}.` +
      (s.unread ? ` ${many(s.unread, 'file')} not read as text.` : '') + (s.cut ? ' A limit stopped the scan before the end.' : '')));
    const found = node('ul', null, { class: 'secrets' });
    for (const f of s.found) found.append(node('li', `${f.file}${f.line ? ' line ' + f.line : ''}: ${FOUND[f.kind] ?? f.kind}${f.hint ? ', starting ' + f.hint : ''}`));
    if (s.found.length) section.append(found);
  }

  section.append(node('h3', 'Checks in a sandbox'));
  const sb = view.sandbox;
  section.append(text(sb.available ? (sb.on ? 'On: the project’s checks run in a sandbox.' : 'Off: checks run as you, with your files and your network.')
    : `Not available: ${sb.why}` + (sb.on ? ' The switch is on.' : '')));
  if (sb.on || sb.available) section.append(row(button(sb.on ? 'Turn the sandbox for checks off' : 'Turn the sandbox for checks on',
    () => act(async () => { say(await call('securitySandboxSet', !sb.on) ? 'Saved.' : 'Nothing was changed.'); }))));

  section.append(node('h3', 'Known faults of the app’s parts'), text(SENDS, true),
    row(button('Ask osv.dev about Electron ' + (view.electron || '(version not known)'), () => act(async () => { faults = await call('securityFaults', true); say('Answered.'); }))));
  if (faults) {
    section.append(box(text(faults.status !== 'checked' ? `Not checked: ${faults.why}`
      : faults.faults.length ? `Electron ${faults.version} has ${many(faults.faults.length, 'published fault')}${faults.more ? ' (and more)' : ''}: ${faults.faults.join(', ')}.`
        : `No published fault of Electron ${faults.version} was reported on ${new Date(faults.at).toLocaleString()}.`)));
  }
  return section;
}
