// Scout panel — one surface for the six Feature Scout core modules.
// Renders only what scoutState() actually reports: an unconfigured context
// or budget is shown as "not set", a monitor nobody probed as "unknown",
// never as healthy zeroes. All actions go through the allowlisted
// scout* desktop actions; this panel holds no state of its own.

export const cents = (n) => (n === null || n === undefined ? 'unknown' : '$' + (n / 100).toFixed(2));
export const pct = (n) => (n === null || n === undefined ? 'unknown' : Math.round(n * 10) / 10 + '%');
export const share = (n) => (n === null || n === undefined ? 'unknown share' : Math.round(n * 1000) / 10 + '%');

export function contextLines(report) {
  if (!report) return ['Context inspector: not started. No window size is set, so nothing is being counted.'];
  const lines = [
    `Context: ${report.usedTokens} of ${report.windowTokens} tokens used (${share(report.usedTokens / report.windowTokens)} of window).`,
    `Invisible overhead: ${report.invisibleOverheadTokens} tokens (${share(report.invisibleShare)} of used).`,
  ];
  if (report.estimatedTokens > 0) lines.push(`${report.estimatedTokens} of those tokens are chars/4 estimates, not exact counts.`);
  for (const b of report.blocks || []) {
    lines.push(`${b.label} (${b.kind}): ${b.tokens} tokens${b.estimated ? ' (estimated)' : ''}${b.visibleToUser ? '' : ' · not visible to you'}`);
  }
  return lines;
}

export function budgetLines(receipt) {
  if (!receipt) return ['Budget: no envelope set. Spend is not authorized by default.'];
  const lines = [
    receipt.limitCents === 0
      ? 'Budget kill switch is ON ($0 limit): every authorization is refused.'
      : `Budget: ${cents(receipt.spentCents)} spent of ${cents(receipt.limitCents)}; ${cents(receipt.remainingCents)} remains.`,
  ];
  if (receipt.overByCents > 0) lines.push(`Over the limit by ${cents(receipt.overByCents)} — recorded, not hidden.`);
  for (const line of receipt.lines || []) lines.push(`Receipt: ${line.label} — ${cents(line.actualCents)}`);
  return lines;
}

export function skillLines(skills) {
  if (!skills || skills.length === 0) return ['Skill registry: no skills published yet.'];
  return skills.map((s) => {
    const findings = (s.findings || []).length
      ? ' · findings: ' + s.findings.map((f) => `${f.pattern} (${f.severity}, line ${f.line})`).join(', ')
      : ' · no findings';
    return `${s.name}@${s.version} — ${s.status}${findings}`;
  });
}

export function patrolLines(patrol) {
  if (!patrol || patrol.rounds === 0) return ['Anomaly patrol: no rounds played yet.'];
  return [`Anomaly patrol: streak ${patrol.streak}, ${patrol.correct}/${patrol.rounds} correct${patrol.escaped ? ' · escaped the loop' : ''}.`];
}

export function watchtowerLines(state) {
  const monitors = state?.monitors || [];
  if (monitors.length === 0) return ['Watchtower: no monitors configured. Nothing is being watched, so nothing is shown as up.'];
  return monitors.map((m) => {
    const s = m.status || {};
    return `${m.label} (${m.kind} ${m.target}): ${s.state || 'unknown'} · uptime ${pct(s.uptimePct)} over ${s.checks ?? 0} recorded checks`;
  });
}

export async function scoutPanel({ call, node, button, box, text, say, act }) {
  const host = node('section', null, { 'aria-label': 'Scout tools' });
  const state = await call('scoutState');
  const section = (title, lines) => box(node('h3', title), ...lines.map((l) => text(l, true)));
  host.append(
    text('Six scout tools wired to their real core modules. State is in memory for this world only; nothing here is persisted or probed automatically.', true),
    section('Context inspector', contextLines(state.context)),
    section('Budget envelope', budgetLines(state.budget)),
    section('Skill registry', skillLines(state.skills)),
    section('Anomaly patrol', patrolLines(state.patrol)),
    section('Watchtower', watchtowerLines(state)),
    box(
      node('h3', 'Budget kill switch'),
      text('Setting a $0 envelope refuses every later authorization until you set a real limit.', true),
      button('Turn kill switch on ($0)', () => act(async () => {
        await call('scoutBudgetSet', { limitCents: 0 });
        say('Kill switch on: budget limit is $0.');
      })),
      button('Reset patrol', () => act(async () => {
        await call('scoutPatrolReset');
        say('Patrol reset.');
      })),
    ),
  );
  return host;
}
