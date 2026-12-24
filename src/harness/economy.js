'use strict';
// Living Hypernet Treasury: observed model-step accounting, not billing or a new scheduler.
// Capture the department just before dispatch; changing membership afterwards cannot move that
// step. There is no retroactive inference from today's roster for older events.
const MAX_ROWS = 128, SAFE_MAX = Number.MAX_SAFE_INTEGER;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// Match cleanName(...,'department',40): JavaScript UTF-16 length and no controls, not
// SQLite length(), which counts Unicode codepoints instead. IDs are created as UUIDs.
const validDepartment = (id, name) => typeof id === 'string' && UUID.test(id)
  && typeof name === 'string' && name === name.trim() && name.length >= 1 && name.length <= 40
  && !/[\x00-\x1f\x7f]/.test(name);
const installed = new WeakSet();
function installValidation(db) {
  if (installed.has(db)) return;
  db.function('liminal_economy_department', { deterministic: true, directOnly: true, useBigIntArguments: true }, (id, name) => validDepartment(id, name) ? 1 : 0);
  installed.add(db);
}
class LedgerRange extends Error {}
const exactNumber = n => {
  if (typeof n !== 'bigint' || n < 0n || n > BigInt(SAFE_MAX)) throw new LedgerRange();
  return Number(n);
};
const exactAdd = (a, b) => {
  const value = a + b;
  if (!Number.isSafeInteger(value)) throw new LedgerRange();
  return value;
};
function departmentSnapshot(h, agentId) {
  const row = h.get(`SELECT a.department_id AS assignedId, d.id AS departmentId, d.name AS departmentName
    FROM agents a LEFT JOIN departments d ON d.id=a.department_id WHERE a.id=?`, agentId);
  if (!row) throw Error('No such agent.');
  if (row.assignedId === null) return { departmentId: null, departmentName: null };
  // A malformed restored relation stays unknown, not falsely unassigned.
  return validDepartment(row.departmentId, row.departmentName) ? { departmentId: row.departmentId, departmentName: row.departmentName } : {};
}
const zero = () => ({ steps: 0, scriptedSteps: 0, reportedSteps: 0, estimatedSteps: 0,
  reportedTokensIn: 0, reportedTokensOut: 0, estimatedTokensIn: 0, estimatedTokensOut: 0,
  modelMs: 0, scriptedMs: 0 });

// SQLite aggregates only immutable step evidence; no prompt, credential, provider model
// configuration, current membership, or task contents are read by this projection. Bound
// returned rows independently of historical department churn; totals still cover all groups.
function historicalLedger(h) {
  const totals = zero(), rows = [];
  let omittedDepartments = 0, unreadableSteps = 0;
  installValidation(h.db);
  const statement = h.db.prepare(`WITH input AS (
    SELECT id, CASE WHEN json_valid(data) THEN data END data FROM events WHERE type='step.model'
  ), extracted AS (
    SELECT id, json_extract(data,'$.provider') provider,
      json_extract(data,'$.estimated') estimated,
      json_extract(data,'$.tokensIn') tokensIn, json_extract(data,'$.tokensOut') tokensOut,
      json_extract(data,'$.ms') ms,
      CASE WHEN json_type(data,'$.provider')='text' AND length(json_extract(data,'$.provider'))>0
        AND json_type(data,'$.estimated') IN ('true','false')
        AND json_type(data,'$.tokensIn')='integer' AND json_extract(data,'$.tokensIn') BETWEEN 0 AND ${SAFE_MAX}
        AND json_type(data,'$.tokensOut')='integer' AND json_extract(data,'$.tokensOut') BETWEEN 0 AND ${SAFE_MAX}
        AND json_type(data,'$.ms')='integer' AND json_extract(data,'$.ms') BETWEEN 0 AND ${SAFE_MAX} THEN 1 ELSE 0 END valid,
      CASE WHEN liminal_economy_department(json_extract(data,'$.departmentId'),json_extract(data,'$.departmentName'))=1 THEN 'assigned'
        WHEN json_type(data,'$.departmentId')='null' AND json_type(data,'$.departmentName')='null' THEN 'unassigned'
        ELSE 'legacy' END attribution,
      json_extract(data,'$.departmentId') did, json_extract(data,'$.departmentName') dname
    FROM input
  ), steps AS (
    SELECT *, CASE WHEN valid=0 THEN 'invalid' ELSE attribution END classification,
      CASE WHEN valid=1 AND attribution='assigned' THEN did END departmentId,
      CASE WHEN valid=1 AND attribution='assigned' THEN dname END departmentName FROM extracted
  ) SELECT classification AS attribution, departmentId, departmentName, COUNT(*) steps,
    SUM(CASE WHEN valid=1 AND provider='scripted' THEN 1 ELSE 0 END) scriptedSteps,
    SUM(CASE WHEN valid=1 AND provider<>'scripted' AND estimated=0 THEN 1 ELSE 0 END) reportedSteps,
    SUM(CASE WHEN valid=1 AND provider<>'scripted' AND estimated=1 THEN 1 ELSE 0 END) estimatedSteps,
    SUM(CASE WHEN valid=1 AND provider<>'scripted' AND estimated=0 THEN tokensIn ELSE 0 END) reportedTokensIn,
    SUM(CASE WHEN valid=1 AND provider<>'scripted' AND estimated=0 THEN tokensOut ELSE 0 END) reportedTokensOut,
    SUM(CASE WHEN valid=1 AND provider<>'scripted' AND estimated=1 THEN tokensIn ELSE 0 END) estimatedTokensIn,
    SUM(CASE WHEN valid=1 AND provider<>'scripted' AND estimated=1 THEN tokensOut ELSE 0 END) estimatedTokensOut,
    SUM(CASE WHEN valid=1 AND provider<>'scripted' THEN ms ELSE 0 END) modelMs,
    SUM(CASE WHEN valid=1 AND provider='scripted' THEN ms ELSE 0 END) scriptedMs
    FROM steps GROUP BY classification, departmentId, departmentName ORDER BY MAX(id) DESC`);
  // SQLite's INTEGER SUM can exceed the safe range of JS Numbers (or SQLite's own
  // signed 64-bit range). Never round a sum or present a partially accumulated total.
  statement.setReadBigInts(true);
  try {
    for (const raw of statement.iterate()) {
      const row = { ...raw };
      if (row.attribution === 'invalid') { unreadableSteps = exactAdd(unreadableSteps, exactNumber(row.steps)); continue; }
      for (const key of Object.keys(totals)) {
        row[key] = exactNumber(row[key]);
        totals[key] = exactAdd(totals[key], row[key]);
      }
      if (rows.length < MAX_ROWS) rows.push(row); else omittedDepartments++;
    }
  } catch (e) {
    if (!(e instanceof LedgerRange) && !/integer overflow/i.test(e.message)) throw e;
    return { version: 1, basis: 'recorded-step-events', available: false, totals: null, rows: [],
      omittedDepartments: null, unreadableSteps: null, apiCost: null, reason: 'Historical usage exceeds the exact integer range; report unavailable.' };
  }
  // No price data or knowledge of unreturned/failed calls: even all-zero recorded tokens
  // are not proof of zero total expenses. Scripted steps are explicitly outside model usage.
  return { version: 1, basis: 'recorded-step-events', available: true, totals, rows, omittedDepartments, unreadableSteps, apiCost: null };
}
module.exports = { departmentSnapshot, historicalLedger, MAX_ROWS };
