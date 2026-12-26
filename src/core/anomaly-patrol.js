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

const PLAYER_CALLS = Object.freeze(['proceed', 'turn-back']);

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function assertStateMap(value, name) {
  if (!isPlainObject(value)) {
    throw new TypeError(`${name} must be a flat object mapping keys to values`);
  }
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
  const { requiredStreak = 8 } = options;
  if (!Number.isInteger(requiredStreak) || requiredStreak < 1) {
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
    assertStateMap(snapshot, 'snapshot');
    assertStateMap(baseline, 'baseline');

    const anomalies = [];
    const keys = new Set([...Object.keys(baseline), ...Object.keys(snapshot)]);
    for (const key of [...keys].sort()) {
      const inBaseline = Object.prototype.hasOwnProperty.call(baseline, key);
      const inSnapshot = Object.prototype.hasOwnProperty.call(snapshot, key);
      if (inBaseline && !inSnapshot) {
        anomalies.push({
          key,
          expected: cloneValue(baseline[key]),
          actual: undefined,
          kind: 'missing',
        });
      } else if (!inBaseline && inSnapshot) {
        anomalies.push({
          key,
          expected: undefined,
          actual: cloneValue(snapshot[key]),
          kind: 'appeared',
        });
      } else if (!valuesEqual(baseline[key], snapshot[key])) {
        anomalies.push({
          key,
          expected: cloneValue(baseline[key]),
          actual: cloneValue(snapshot[key]),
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
    const { anomalies, playerCall } = input;
    if (!Array.isArray(anomalies)) {
      throw new TypeError('anomalies must be an array (from observe())');
    }
    for (const anomaly of anomalies) {
      if (!isPlainObject(anomaly) || typeof anomaly.key !== 'string' || anomaly.key === '') {
        throw new TypeError('each anomaly must be an object with a non-empty string key');
      }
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

    rounds += 1;
    if (isCorrect) {
      correct += 1;
      streak += 1;
      if (streak >= requiredStreak) escaped = true;
    } else {
      streak = 0;
    }

    const anomalyKeys = anomalies.map((anomaly) => anomaly.key);
    history.push({
      round: rounds,
      playerCall,
      correct: isCorrect,
      reason,
      anomalyKeys: [...anomalyKeys],
      anomalies: anomalies.map(cloneAnomaly),
      streakAfter: streak,
      escapedAfter: escaped,
    });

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
