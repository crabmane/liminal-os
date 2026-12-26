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
 *   refused after the fact.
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

  const spentCents = () => lines.reduce((sum, l) => sum + l.actualCents, 0);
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
    const base = {
      estimatedCents,
      label,
      limitCents,
      spentCents: spent,
      remainingCents: remaining,
      projectedRemainingCents: remaining - estimatedCents,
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
    if (entry === null || typeof entry !== 'object') {
      throw new TypeError('record: entry object is required');
    }
    const { label, actualCents, kind } = entry;
    assertLabel(label, 'record');
    assertCents(actualCents, 'record: actualCents');
    if (kind !== undefined && (typeof kind !== 'string' || kind.trim() === '')) {
      throw new TypeError('record: kind must be a non-empty string when given');
    }
    assertClockShape(entry.now);

    const line = {
      seq: lines.length + 1,
      label,
      kind: kind === undefined ? 'unspecified' : kind,
      actualCents,
      at: resolveNow(entry.now !== undefined ? entry.now : now),
    };
    lines.push(line);
    return { line: { ...line }, ...totals() };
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
  if (!Array.isArray(state.lines)) {
    throw new TypeError('fromJSON: lines must be an array');
  }

  const lines = state.lines.map((line, index) => {
    if (line === null || typeof line !== 'object') {
      throw new TypeError(`fromJSON: line ${index + 1} must be an object`);
    }
    assertLabel(line.label, `fromJSON: line ${index + 1}`);
    assertCents(line.actualCents, `fromJSON: line ${index + 1} actualCents`);
    if (line.kind !== undefined && (typeof line.kind !== 'string' || line.kind.trim() === '')) {
      throw new TypeError(`fromJSON: line ${index + 1} kind must be a non-empty string`);
    }
    if (line.seq !== undefined && line.seq !== index + 1) {
      throw new TypeError(`fromJSON: line ${index + 1} has seq ${JSON.stringify(line.seq)}, expected ${index + 1}`);
    }
    if (line.at !== undefined && line.at !== null && typeof line.at !== 'string') {
      throw new TypeError(`fromJSON: line ${index + 1} at must be a string or null`);
    }
    return {
      seq: index + 1,
      label: line.label,
      kind: line.kind === undefined ? 'unspecified' : line.kind,
      actualCents: line.actualCents,
      at: line.at === undefined ? null : line.at,
    };
  });

  const recomputed = lines.reduce((sum, l) => sum + l.actualCents, 0);
  if (state.spentCents !== undefined) {
    assertCents(state.spentCents, 'fromJSON: spentCents');
    if (state.spentCents !== recomputed) {
      throw new Error(
        `fromJSON: spentCents ${state.spentCents} does not match lines total ${recomputed}; refusing corrupt state`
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
