'use strict';

/**
 * Anomaly Patrol — an Exit-8-style loop used as a real health check.
 *
 * The caller supplies real state (config values, cron last-fired times,
 * service statuses, ...) as two flat key -> value maps: a `baseline`
 * (what the corridor should look like) and a `snapshot` (what it looks
 * like now). `observe()` diffs them into anomalies. Each round the
 * player must call it: `proceed` when the snapshot is clean, or
 * `turn-back` when something is off. A correct call extends the streak;
 * a wrong call resets it to zero. Reaching `requiredStreak` correct
 * calls in a row means the player has escaped.
 *
 * Honest-state rules:
 * - Anomalies come only from the state the caller actually supplied;
 *   this module never invents, guesses, or smooths over a difference.
 * - A key present in the baseline but absent from the snapshot is a
 *   `missing` anomaly (unknown is never treated as healthy), and a key
 *   that appears out of nowhere is an `appeared` anomaly.
 * - Every round is recorded in an audit history with the anomaly keys
 *   that were present, so a missed anomaly can be traced afterwards.
 */

const { types } = require('node:util');
const PLAYER_CALLS = Object.freeze(['proceed', 'turn-back']);
const MAP_LIMITS = Object.freeze({ depth: 16, children: 512, nodes: 4096, chars: 262144 });
const ROUND_LIMITS = Object.freeze({ depth: 18, children: 1024, nodes: 16384, chars: 1048576 });
const hasOwn = (value, key) => Object.prototype.hasOwnProperty.call(value, key);

// Prototype checks alone cannot identify a Date/Map (etc.) whose prototype
// was deliberately replaced. Native brand checks detect their internal
// slots without executing object-specific property getters or methods.
const INTRINSIC_OBJECTS = [
  types.isDate, types.isMap, types.isSet, types.isWeakMap, types.isWeakSet,
  types.isRegExp, types.isPromise, types.isAnyArrayBuffer, types.isArrayBufferView,
  types.isBoxedPrimitive, types.isNativeError, types.isArgumentsObject,
  types.isGeneratorObject, types.isMapIterator, types.isSetIterator,
  types.isModuleNamespaceObject, types.isExternal,
];

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || types.isProxy(value) || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return (prototype === Object.prototype || prototype === null) &&
    !INTRINSIC_OBJECTS.some(isIntrinsic => isIntrinsic(value));
}

// Copy bounded data without executing accessors, proxy traps or serializers.
// Explicit undefined is supported because missing and present-undefined are
// distinct observations. All other values must be finite JSON-like atoms,
// dense arrays or ordinary records. Shared references are copied by value;
// cycles, class instances, nonenumerables, symbols and extra array keys fail.
function copyData(input, name, limits) {
  let nodes = 0;
  let chars = 0;
  const ancestors = new Set();
  const invalid = () => { throw new TypeError(`${name}: expected bounded plain data`); };
  function countText(value) {
    chars += value.length;
    if (chars > limits.chars) invalid();
  }
  function visit(value, depth) {
    if (++nodes > limits.nodes || depth > limits.depth) invalid();
    if (value === null || value === undefined || typeof value === 'boolean') return value;
    if (typeof value === 'string') { countText(value); return value; }
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value !== 'object' || types.isProxy(value) || ancestors.has(value)) invalid();
    const array = Array.isArray(value);
    if (array ? Object.getPrototypeOf(value) !== Array.prototype : !isPlainObject(value)) invalid();
    if (array && value.length > limits.children) invalid();
    const keys = Reflect.ownKeys(value);
    if (keys.length > limits.children + (array ? 1 : 0) || keys.some(key => typeof key !== 'string')) invalid();
    ancestors.add(value);
    try {
      function own(key) {
        const descriptor = Object.getOwnPropertyDescriptor(value, key);
        if (!descriptor || !descriptor.enumerable || !hasOwn(descriptor, 'value')) invalid();
        return visit(descriptor.value, depth + 1);
      }
      if (array) {
        if (keys.length !== value.length + 1) invalid();
        return Array.from({ length: value.length }, (_, i) => own(String(i)));
      }
      const result = {};
      for (const key of keys) {
        countText(key);
        // An own "__proto__" is data, not a setter on the copy.
        Object.defineProperty(result, key, {
          value: own(key), enumerable: true, writable: true, configurable: true,
        });
      }
      return result;
    } finally {
      ancestors.delete(value);
    }
  }
  return visit(input, 0);
}

function copyStateMap(value, name) {
  if (!isPlainObject(value)) throw new TypeError(`${name} must be a flat object mapping keys to values`);
  const copy = copyData(value, name, MAP_LIMITS);
  if (hasOwn(copy, '')) throw new TypeError(`${name}: empty state key`);
  return copy;
}

/** Deep equality for the JSON-shaped values a flat state map may hold. */
function valuesEqual(a, b) {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) {
    return false;
  }
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  return keysA.every(
    (key) => Object.prototype.hasOwnProperty.call(b, key) && valuesEqual(a[key], b[key]),
  );
}

function cloneValue(value) {
  if (value === null || typeof value !== 'object') return value;
  return structuredClone(value);
}

function cloneAnomaly(anomaly) {
  return {
    key: anomaly.key,
    expected: cloneValue(anomaly.expected),
    actual: cloneValue(anomaly.actual),
    kind: anomaly.kind,
  };
}

/**
 * Create a patrol.
 *
 * @param {{ requiredStreak?: number }} [options]
 *   requiredStreak: consecutive correct calls needed to escape (default 8).
 */
function createPatrol(options = {}) {
  if (!isPlainObject(options)) {
    throw new TypeError('createPatrol options must be an object');
  }
  const descriptor = Object.getOwnPropertyDescriptor(options, 'requiredStreak');
  if (descriptor && !hasOwn(descriptor, 'value')) throw new TypeError('requiredStreak must be data');
  const requiredStreak = descriptor?.value === undefined ? 8 : descriptor.value;
  if (!Number.isSafeInteger(requiredStreak) || requiredStreak < 1) {
    throw new RangeError('requiredStreak must be a positive integer');
  }

  let streak = 0;
  let rounds = 0;
  let correct = 0;
  let escaped = false;
  const history = [];

  /**
   * Diff a live snapshot against the baseline.
   *
   * @param {Object<string, *>} snapshot  current flat key -> value state
   * @param {Object<string, *>} baseline  expected flat key -> value state
   * @returns {Array<{key: string, expected: *, actual: *, kind: string}>}
   *   Anomalies sorted by key. `kind` is 'changed' (in both, values
   *   differ), 'missing' (in baseline only; `actual` is undefined), or
   *   'appeared' (in snapshot only; `expected` is undefined). An empty
   *   array means the snapshot matches the baseline exactly.
   */
  function observe(snapshot, baseline) {
    snapshot = copyStateMap(snapshot, 'snapshot');
    baseline = copyStateMap(baseline, 'baseline');

    const anomalies = [];
    const keys = new Set([...Object.keys(baseline), ...Object.keys(snapshot)]);
    for (const key of [...keys].sort()) {
      const inBaseline = Object.prototype.hasOwnProperty.call(baseline, key);
      const inSnapshot = Object.prototype.hasOwnProperty.call(snapshot, key);
      if (inBaseline && !inSnapshot) {
        anomalies.push({
          key,
          expected: baseline[key],
          actual: undefined,
          kind: 'missing',
        });
      } else if (!inBaseline && inSnapshot) {
        anomalies.push({
          key,
          expected: undefined,
          actual: snapshot[key],
          kind: 'appeared',
        });
      } else if (!valuesEqual(baseline[key], snapshot[key])) {
        anomalies.push({
          key,
          expected: baseline[key],
          actual: snapshot[key],
          kind: 'changed',
        });
      }
    }
    return anomalies;
  }

  /**
   * Judge one round.
   *
   * Correct calls: clean snapshot + 'proceed', or anomalies present +
   * 'turn-back'. Incorrect: anomalies + 'proceed' (missed anomaly) or
   * clean + 'turn-back' (false alarm). A correct call increments the
   * streak; an incorrect call resets it to 0. `escaped` latches true
   * once the streak first reaches `requiredStreak` and stays true until
   * `reset()` — escaping ends the loop, later rounds are still audited
   * but cannot un-escape the player.
   *
   * @param {{ anomalies: Array, playerCall: 'proceed'|'turn-back' }} input
   * @returns {{ correct: boolean, outcome: 'correct'|'incorrect',
   *   reason: string, playerCall: string, hasAnomalies: boolean,
   *   anomalyKeys: string[], streak: number, rounds: number,
   *   correctRounds: number, escaped: boolean }}
   */
  function round(input) {
    if (!isPlainObject(input)) {
      throw new TypeError('round input must be an object { anomalies, playerCall }');
    }
    // Snapshot and validate the entire round before counters or history
    // change. A failed clone cannot create an unaudited escape.
    const { anomalies, playerCall } = copyData(input, 'round input', ROUND_LIMITS);
    if (!Array.isArray(anomalies)) {
      throw new TypeError('anomalies must be an array (from observe())');
    }
    const keys = new Set();
    for (const anomaly of anomalies) {
      if (!isPlainObject(anomaly) || Object.keys(anomaly).length !== 4 ||
          !['key', 'expected', 'actual', 'kind'].every(key => hasOwn(anomaly, key)) ||
          typeof anomaly.key !== 'string' || anomaly.key === '' || keys.has(anomaly.key)) {
        throw new TypeError('each anomaly must have unique non-empty key, expected, actual and kind');
      }
      if (!['changed', 'missing', 'appeared'].includes(anomaly.kind) ||
          (anomaly.kind === 'missing' && anomaly.actual !== undefined) ||
          (anomaly.kind === 'appeared' && anomaly.expected !== undefined) ||
          (anomaly.kind === 'changed' && valuesEqual(anomaly.expected, anomaly.actual))) {
        throw new TypeError('anomaly kind does not match supplied state');
      }
      keys.add(anomaly.key);
    }
    if (!PLAYER_CALLS.includes(playerCall)) {
      throw new RangeError(
        `playerCall must be one of ${PLAYER_CALLS.join(', ')}; got ${JSON.stringify(playerCall)}`,
      );
    }

    const hasAnomalies = anomalies.length > 0;
    const isCorrect = hasAnomalies ? playerCall === 'turn-back' : playerCall === 'proceed';
    const reason = hasAnomalies
      ? (isCorrect ? 'anomaly-caught' : 'missed-anomaly')
      : (isCorrect ? 'clean-proceed' : 'false-alarm');

    const nextRounds = rounds + 1;
    const nextCorrect = correct + (isCorrect ? 1 : 0);
    const nextStreak = isCorrect ? streak + 1 : 0;
    if (![nextRounds, nextCorrect, nextStreak].every(Number.isSafeInteger)) {
      throw new RangeError('patrol counters exceed safe integer range');
    }
    const nextEscaped = escaped || nextStreak >= requiredStreak;
    const anomalyKeys = anomalies.map((anomaly) => anomaly.key);
    // The input copy above is complete and private. Prepare and append
    // the entire audit record before updating any counters.
    history.push({
      round: nextRounds,
      playerCall,
      correct: isCorrect,
      reason,
      anomalyKeys: [...anomalyKeys],
      anomalies,
      streakAfter: nextStreak,
      escapedAfter: nextEscaped,
    });
    rounds = nextRounds;
    correct = nextCorrect;
    streak = nextStreak;
    escaped = nextEscaped;

    return {
      correct: isCorrect,
      outcome: isCorrect ? 'correct' : 'incorrect',
      reason,
      playerCall,
      hasAnomalies,
      anomalyKeys,
      streak,
      rounds,
      correctRounds: correct,
      escaped,
    };
  }

  /** Current patrol state: { streak, rounds, correct, escaped }. */
  function state() {
    return { streak, rounds, correct, escaped };
  }

  /**
   * Audit history, oldest first. Each entry records the round number,
   * the player's call, whether it was correct, the reason, the anomaly
   * keys present that round (plus the full anomalies), and the streak /
   * escaped values after the round. Returns copies; mutating them does
   * not affect the patrol.
   */
  function getHistory() {
    return history.map((entry) => ({
      ...entry,
      anomalyKeys: [...entry.anomalyKeys],
      anomalies: entry.anomalies.map(cloneAnomaly),
    }));
  }

  /** Clear streak, counters, escaped flag, and history. Returns state(). */
  function reset() {
    streak = 0;
    rounds = 0;
    correct = 0;
    escaped = false;
    history.length = 0;
    return state();
  }

  return { observe, round, state, history: getHistory, reset, requiredStreak };
}

module.exports = { createPatrol, PLAYER_CALLS };
