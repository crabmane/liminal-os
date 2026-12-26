'use strict';

/**
 * Budget Envelopes with Hard Stops + Run Receipts.
 *
 * Concept inspired by public agent-spend-cap products (e.g. Tyk / SPIRITT):
 * an envelope has a hard cent limit; spend is authorized *before* it happens
 * and refused when the estimate exceeds what remains; every actual charge is
 * appended to an itemized receipt.
 *
 * Honest-state rules:
 * - Money is integer cents only. Floats, negatives, strings, and booleans
 *   are rejected, never coerced or rounded.
 * - limitCents: 0 is a kill switch: every authorization is refused,
 *   including a zero-cent estimate.
 * - authorize() is a check, not a reservation, and never mutates state.
 * - record() always appends the actual amount, even past the limit: money
 *   already spent is a fact and is shown as overByCents, not hidden or
 *   refused after the fact (except an unrepresentable safe-integer total,
 *   which is rejected explicitly before append, not rounded).
 * - costPerOutcome(0) is null (undefined average), never shown as 0.
 * - No timestamp is fabricated: receipt lines carry `at: null` unless a
 *   clock is injected via `now`.
 */

const STATE_VERSION = 1;

function assertCents(value, name) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new TypeError(`${name} must be a non-negative integer number of cents`);
  }
}

// Keep the v1 numeric/JSON receipt contract: every aggregate must fit
// Number.MAX_SAFE_INTEGER. Check before addition, not after rounding.
function addCents(sum, amount, where) {
  if (amount > Number.MAX_SAFE_INTEGER - sum) {
    throw new RangeError(`${where}: aggregate cents exceed safe integer range`);
  }
  return sum + amount;
}

function assertLabel(label, where) {
  if (typeof label !== 'string' || label.trim() === '') {
    throw new TypeError(`${where}: label must be a non-empty string`);
  }
}

function resolveNow(now) {
  if (now === undefined || now === null) return null;
  const value = typeof now === 'function' ? now() : now;
  if (value === undefined || value === null) return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) throw new TypeError('now: invalid Date');
    return value.toISOString();
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError('now: must be a finite ms epoch');
    return new Date(value).toISOString();
  }
  if (typeof value === 'string' && value.trim() !== '') return value;
  throw new TypeError('now must be a function, ms epoch, Date, or ISO string');
}

function assertClockShape(now) {
  if (now !== undefined && now !== null &&
      typeof now !== 'function' && typeof now !== 'number' &&
      typeof now !== 'string' && !(now instanceof Date)) {
    throw new TypeError('now must be a function, ms epoch, Date, or ISO string');
  }
}

/**
 * createEnvelope({ id, limitCents, warnAt = 0.8, now? })
 *
 * envelope.authorize({ estimatedCents, label })
 *   -> { allowed, reason, reasonCode, remainingCents, warning, ... }
 * envelope.record({ label, actualCents, kind?, now? }) -> totals + line
 * envelope.receipt({ completedOutcomes? }?) -> itemized lines + totals
 * envelope.costPerOutcome(completedOutcomes) -> cents (may be fractional,
 *   it is a derived average, not a charge) or null when outcomes is 0
 * envelope.toJSON() / createEnvelope.fromJSON(json, { now? }?)
 */
function createEnvelope(options) {
  return buildEnvelope(options, []);
}

function buildEnvelope(options, seedLines) {
  if (options === null || typeof options !== 'object') {
    throw new TypeError('createEnvelope: options object is required');
  }
  const { id, limitCents, warnAt = 0.8, now } = options;
  if (typeof id !== 'string' || id.trim() === '') {
    throw new TypeError('createEnvelope: id must be a non-empty string');
  }
  assertCents(limitCents, 'createEnvelope: limitCents');
  if (typeof warnAt !== 'number' || !Number.isFinite(warnAt) || warnAt < 0 || warnAt > 1) {
    throw new TypeError('createEnvelope: warnAt must be a number between 0 and 1');
  }
  assertClockShape(now);

  // Internal state; restored envelopes seed `lines` via fromJSON below.
  const lines = seedLines.map((l) => ({ ...l }));

  let spent = lines.reduce((sum, l) => addCents(sum, l.actualCents, 'createEnvelope'), 0);
  let recording = false;
  const spentCents = () => spent;
  const remainingCents = () => limitCents - spentCents();

  function warningFor(projectedSpentCents) {
    if (limitCents === 0) return true; // kill switch is always alarming
    return projectedSpentCents / limitCents >= warnAt;
  }

  function authorize(request) {
    if (request === null || typeof request !== 'object') {
      throw new TypeError('authorize: request object is required');
    }
    const { estimatedCents, label } = request;
    assertLabel(label, 'authorize');
    assertCents(estimatedCents, 'authorize: estimatedCents');

    const spent = spentCents();
    const remaining = limitCents - spent;
    // A denied over-budget estimate can yield a negative projection
    // outside the signed safe range. Keep the refusal and use explicit
    // null, never an inaccurate cents value. All within-limit projections
    // are safe integers.
    const projected = BigInt(remaining) - BigInt(estimatedCents);
    const base = {
      estimatedCents,
      label,
      limitCents,
      spentCents: spent,
      remainingCents: remaining,
      projectedRemainingCents: projected < -BigInt(Number.MAX_SAFE_INTEGER) ? null : Number(projected),
    };

    if (limitCents === 0) {
      return {
        ...base,
        allowed: false,
        reasonCode: 'kill-switch',
        reason: `envelope "${id}" has limit 0 (kill switch); all spend refused`,
        warning: true,
      };
    }
    if (estimatedCents > remaining) {
      return {
        ...base,
        allowed: false,
        reasonCode: 'insufficient-remaining',
        reason: `estimate ${estimatedCents}c exceeds remaining ${remaining}c in envelope "${id}"`,
        warning: true,
      };
    }
    return {
      ...base,
      allowed: true,
      reasonCode: 'within-limit',
      reason: `estimate ${estimatedCents}c fits within remaining ${remaining}c in envelope "${id}"`,
      warning: warningFor(spent + estimatedCents),
    };
  }

  function totals() {
    const spent = spentCents();
    return {
      id,
      limitCents,
      warnAt,
      totalCents: spent,
      spentCents: spent,
      remainingCents: limitCents - spent,
      overByCents: Math.max(0, spent - limitCents),
      overLimit: spent > limitCents,
      // Utilization against a zero limit is undefined, not 0 or Infinity.
      utilization: limitCents > 0 ? spent / limitCents : null,
      warning: warningFor(spent),
      lineCount: lines.length,
    };
  }

  function record(entry) {
    if (recording) throw new Error('record: reentrant recording is not supported');
    recording = true;
    try {
      if (entry === null || typeof entry !== 'object') {
        throw new TypeError('record: entry object is required');
      }
      const { label, actualCents, kind, now: entryNow } = entry;
      assertLabel(label, 'record');
      assertCents(actualCents, 'record: actualCents');
      if (kind !== undefined && (typeof kind !== 'string' || kind.trim() === '')) {
        throw new TypeError('record: kind must be a non-empty string when given');
      }
      assertClockShape(entryNow);
      // Budget limits do not suppress actual receipts; numeric overflow is
      // a separate representation error and cannot make a rounded charge.
      const nextSpent = addCents(spent, actualCents, 'record');
      const line = {
        seq: lines.length + 1,
        label,
        kind: kind === undefined ? 'unspecified' : kind,
        actualCents,
        at: resolveNow(entryNow !== undefined ? entryNow : now),
      };
      lines.push(line);
      spent = nextSpent;
      return { line: { ...line }, ...totals() };
    } finally {
      recording = false;
    }
  }

  function costPerOutcome(completedOutcomes) {
    if (typeof completedOutcomes !== 'number' ||
        !Number.isSafeInteger(completedOutcomes) || completedOutcomes < 0) {
      throw new TypeError('costPerOutcome: completedOutcomes must be a non-negative integer');
    }
    if (completedOutcomes === 0) return null; // undefined average, not free
    return spentCents() / completedOutcomes;
  }

  function receipt(request) {
    let completedOutcomes = null;
    if (request !== undefined) {
      if (typeof request === 'number') {
        completedOutcomes = request;
      } else if (request !== null && typeof request === 'object' &&
                 request.completedOutcomes !== undefined) {
        completedOutcomes = request.completedOutcomes;
      } else if (request === null || typeof request !== 'object') {
        throw new TypeError('receipt: expected no argument, a count, or { completedOutcomes }');
      }
    }
    return {
      ...totals(),
      lines: lines.map((l) => ({ ...l })),
      completedOutcomes,
      costPerOutcomeCents: completedOutcomes === null
        ? null
        : costPerOutcome(completedOutcomes),
      costPerOutcome,
    };
  }

  function toJSON() {
    return {
      version: STATE_VERSION,
      id,
      limitCents,
      warnAt,
      spentCents: spentCents(),
      lines: lines.map((l) => ({ ...l })),
    };
  }

  const envelope = {
    authorize,
    record,
    receipt,
    costPerOutcome,
    toJSON,
    get id() { return id; },
    get limitCents() { return limitCents; },
    get warnAt() { return warnAt; },
    get spentCents() { return spentCents(); },
    get remainingCents() { return remainingCents(); },
  };
  return envelope;
}

/**
 * Restore an envelope from toJSON() output (object or JSON string).
 * The stored spentCents is cross-checked against the lines; a mismatch is
 * rejected instead of trusting either number.
 */
function fromJSON(json, options) {
  let state = json;
  if (typeof json === 'string') {
    try {
      state = JSON.parse(json);
    } catch {
      throw new TypeError('fromJSON: string is not valid JSON');
    }
  }
  if (state === null || typeof state !== 'object' || Array.isArray(state)) {
    throw new TypeError('fromJSON: state object is required');
  }
  if (state.version !== undefined && state.version !== STATE_VERSION) {
    throw new TypeError(`fromJSON: unsupported state version ${JSON.stringify(state.version)}`);
  }
  const sourceLines = state.lines;
  if (!Array.isArray(sourceLines)) {
    throw new TypeError('fromJSON: lines must be an array');
  }

  // Dense copy; holes cannot disappear from an itemized receipt. Capture
  // each field once, then validate the exact data stored in our own record.
  const lines = [];
  const length = sourceLines.length;
  let recomputed = 0;
  for (let index = 0; index < length; index += 1) {
    if (!Object.hasOwn(sourceLines, index)) throw new TypeError('fromJSON: sparse receipt lines');
    const line = sourceLines[index];
    if (line === null || typeof line !== 'object') {
      throw new TypeError(`fromJSON: line ${index + 1} must be an object`);
    }
    const { label, actualCents, kind, seq, at } = line;
    assertLabel(label, `fromJSON: line ${index + 1}`);
    assertCents(actualCents, `fromJSON: line ${index + 1} actualCents`);
    if (kind !== undefined && (typeof kind !== 'string' || kind.trim() === '')) {
      throw new TypeError(`fromJSON: line ${index + 1} kind must be a non-empty string`);
    }
    if (seq !== undefined && seq !== index + 1) {
      throw new TypeError(`fromJSON: line ${index + 1} has seq ${JSON.stringify(seq)}, expected ${index + 1}`);
    }
    if (at !== undefined && at !== null && typeof at !== 'string') {
      throw new TypeError(`fromJSON: line ${index + 1} at must be a string or null`);
    }
    recomputed = addCents(recomputed, actualCents, 'fromJSON');
    lines.push({
      seq: index + 1,
      label,
      kind: kind === undefined ? 'unspecified' : kind,
      actualCents,
      at: at === undefined ? null : at,
    });
  }

  const storedSpent = state.spentCents;
  if (storedSpent !== undefined) {
    assertCents(storedSpent, 'fromJSON: spentCents');
    if (storedSpent !== recomputed) {
      throw new Error(
        `fromJSON: spentCents ${storedSpent} does not match lines total ${recomputed}; refusing corrupt state`
      );
    }
  }

  const now = options && typeof options === 'object' ? options.now : undefined;
  return buildEnvelope({
    id: state.id,
    limitCents: state.limitCents,
    warnAt: state.warnAt === undefined ? 0.8 : state.warnAt,
    now,
  }, lines);
}

createEnvelope.fromJSON = fromJSON;

module.exports = { createEnvelope, fromJSON };
