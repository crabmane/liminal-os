// Maintenance: how this world and this computer are doing, the repairs on offer, and the way to the backups.
// It shows only what healthState() reports; "not checked" is written out, never drawn as healthy.
const STATE = Object.freeze({ good: '✓ Good', attention: '! Needs attention', bad: '✕ Bad', 'not-checked': '? Not checked' });
const REPAIR_NAMES = Object.freeze({ 'reopen-link': 'Reopen the worker link', 'set-aside-settings': 'Set aside damaged settings', 'rebuild-search': 'Rebuild memory search', 'clear-cache': 'Clear caches' });
// The repair waiting for its confirmation, kept across redraws.
let confirming = null;

export async function maintenancePanel(ctx) {
  const { call, act, say, node, button, row, text, box } = ctx;
  const section = node('section', null, { class: 'maintenance' });
  const view = await call('healthState');
  const { last } = view;
  const repair = (id) => {
    if (confirming !== id) return row(button(REPAIR_NAMES[id] + '…', () => act(async () => { confirming = id; })));
    return box(text(view.repairs[id]), row(button('Confirm: ' + REPAIR_NAMES[id], () => act(async () => {
      confirming = null;
      const done = await call('healthRepair', id, true);
      await call('healthRun');
      say(done.done);
    }), true), button('Cancel the repair', () => act(async () => { confirming = null; }))));
  };
  section.append(node('h3', 'Health'), text(last ? `Overall: ${STATE[last.overall]}. Checked ${new Date(last.at).toLocaleString()}.` : 'Overall: ? Not checked yet.'));
  if (last) {
    const list = node('ul', null, { class: 'health' });
    for (const c of last.checks) {
      const item = node('li', null, { 'data-state': c.state });
      item.append(node('strong', `${c.label}: ${STATE[c.state]}`), text(c.line));
      if (c.detail) item.append(text(c.detail, true));
      if (c.repair) item.append(repair(c.repair));
      list.append(item);
    }
    section.append(list);
  }
  section.append(row(
    button('Check again', () => act(async () => { await call('healthRun'); say('Checks finished.'); }), true),
    button('Check everything, also large databases', () => act(async () => { await call('healthRun', { deep: true }); say('Checks finished.'); })),
  ));
  const reportArea = node('div');
  const preview = button('Preview diagnostic report', async () => {
    preview.disabled = true;
    reportArea.replaceChildren();
    try {
      const report = await call('healthReportPreview');
      if (!section.isConnected) return;
      const body = node('pre', report.text, { tabindex: '0', 'aria-label': 'Diagnostic report preview' });
      body.style.whiteSpace = 'pre-wrap';
      body.style.overflowWrap = 'anywhere';
      const save = button('Save this report…', () => act(async () => {
        if (!body.isConnected) return;
        reportArea.replaceChildren();
        say(await call('healthReport', report.digest) ? 'Diagnostic report saved.' : 'No report was saved.');
      }));
      reportArea.append(text('Review the exact report before saving. A changed report needs a new preview.'), body,
        row(save, button('Close report preview', () => { reportArea.replaceChildren(); preview.focus(); })));
      body.focus();
    } catch (error) { if (section.isConnected) say(error.message); }
    finally { preview.disabled = false; }
  });
  section.append(row(preview), reportArea);
  section.append(node('h3', 'History'));
  if (view.historyDamaged) section.append(text('The saved history is damaged and is left as it is. Set it aside to start a new one.'));
  else if (!view.history.length) section.append(text('Nothing recorded yet.', true));
  else {
    const past = node('ul');
    for (const e of view.history) past.append(node('li', `${new Date(e.at).toLocaleString()} · ${e.kind} · ${e.line}`));
    section.append(past);
  }
  section.append(node('h3', 'Backup'), text('Backups of this world are made, checked and brought back in Time Machine.'),
    row(button('Open Time Machine', () => ctx.open('timemachine')),
      button('System Update Center', () => ctx.open('updates'))));
  return section;
}
