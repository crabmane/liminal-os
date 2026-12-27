'use strict';

/**
 * Watchtower — external-monitoring core (Uptime Kuma / Beszel concept).
 *
 * This module performs no network I/O. The caller runs the actual
 * probes (HTTP request, TCP connect, keyword search, ping) on whatever
 * schedule it likes and records each result here; Watchtower derives
 * state, uptime, incidents, and summaries from those recorded results.
 * Time is always injected (`now`, epoch milliseconds) — the module
 * never reads the wall clock, so behaviour is fully deterministic.
 *
 * Honest-state rules:
 * - A probe result of `ok: null` means unknown/blocked (the probe could
 *   not run or could not tell). Unknown is never counted as up: it is
 *   excluded from the uptime denominator and surfaces as state
 *   'unknown', not 'up'.
 * - A monitor with no checks at all is 'unknown' with `uptimePct: null`
 *   — no data is never reported as 100% (or 0%) uptime.
 * - A monitor whose latest check is older than 2x its interval is
 *   'stale', whatever that check said: old news is not current health.
 */

const MONITOR_KINDS = Object.freeze(['http', 'tcp', 'keyword', 'ping']);
const SERIALIZE_VERSION = 1;

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function assertNonEmptyString(value, name) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new TypeError(`${name} must be a non-empty string`);
  }
}

/** Normalise an injected timestamp (epoch ms number, or a Date). */
function assertNow(now, name = 'now') {
  const ms = now instanceof Date ? now.getTime() : now;
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) {
    throw new TypeError(`${name} must be a finite epoch-milliseconds number (injected clock)`);
  }
  return ms;
}

function validateMonitorConfig(config) {
  if (!isPlainObject(config)) {
    throw new TypeError('monitor config must be an object { id, label, kind, target, intervalMs }');
  }
  const { id, label, kind, target, intervalMs } = config;
  assertNonEmptyString(id, 'id');
  assertNonEmptyString(label, 'label');
  if (!MONITOR_KINDS.includes(kind)) {
    throw new RangeError(
      `kind must be one of ${MONITOR_KINDS.join(', ')}; got ${JSON.stringify(kind)}`,
    );
  }
  assertNonEmptyString(target, 'target');
  if (typeof intervalMs !== 'number' || !Number.isFinite(intervalMs) || intervalMs <= 0) {
    throw new RangeError('intervalMs must be a positive finite number');
  }
  return { id, label, kind, target, intervalMs };
}

function validateCheck(result) {
  if (!isPlainObject(result)) {
    throw new TypeError('check result must be an object { ok, latencyMs?, detail?, now }');
  }
  const { ok, latencyMs, detail } = result;
  if (ok !== true && ok !== false && ok !== null) {
    throw new TypeError('ok must be true, false, or null (null = unknown/blocked)');
  }
  if (latencyMs !== undefined && latencyMs !== null) {
    if (typeof latencyMs !== 'number' || !Number.isFinite(latencyMs) || latencyMs < 0) {
      throw new RangeError('latencyMs must be a non-negative finite number when supplied');
    }
  }
  if (detail !== undefined && detail !== null && typeof detail !== 'string') {
    throw new TypeError('detail must be a string when supplied');
  }
  return {
    ok,
    latencyMs: latencyMs === undefined ? null : latencyMs,
    detail: detail === undefined ? null : detail,
    at: assertNow(result.now),
  };
}

function createWatchtower() {
  // id -> { config, checks: [{ ok, latencyMs, detail, at }] } in record order.
  const monitors = new Map();

  function getMonitorOrThrow(id) {
    assertNonEmptyString(id, 'id');
    const monitor = monitors.get(id);
    if (!monitor) {
      throw new RangeError(`unknown monitor: ${id}`);
    }
    return monitor;
  }

  /**
   * Register a monitor. Rejects duplicate ids and unknown kinds.
   * Returns a copy of the stored config.
   */
  function addMonitor(config) {
    const validated = validateMonitorConfig(config);
    if (monitors.has(validated.id)) {
      throw new RangeError(`duplicate monitor id: ${validated.id}`);
    }
    monitors.set(validated.id, { config: validated, checks: [] });
    return { ...validated };
  }

  /** Copies of all monitor configs, in registration order. */
  function listMonitors() {
    return [...monitors.values()].map((monitor) => ({ ...monitor.config }));
  }

  /**
   * Record one probe result the caller obtained.
   * `ok: true` = up, `ok: false` = down, `ok: null` = unknown/blocked
   * (never counted as up). Checks must be recorded in chronological
   * order. Returns a copy of the stored check.
   */
  function record(id, result) {
    const monitor = getMonitorOrThrow(id);
    const check = validateCheck(result);
    const last = monitor.checks[monitor.checks.length - 1];
    if (last && check.at < last.at) {
      throw new RangeError(
        `check for ${id} at ${check.at} is earlier than the previous check at ${last.at}`,
      );
    }
    monitor.checks.push(check);
    return { monitorId: id, ...check };
  }

  /** Copy of the most recent recorded check, or null if none. */
  function lastCheck(id) {
    const monitor = getMonitorOrThrow(id);
    const last = monitor.checks[monitor.checks.length - 1];
    return last ? { monitorId: id, ...last } : null;
  }

  function stateAt(monitor, now) {
    const { checks, config } = monitor;
    if (checks.length === 0) return 'unknown';
    const last = checks[checks.length - 1];
    if (now - last.at > 2 * config.intervalMs) return 'stale';
    if (last.ok === true) return 'up';
    if (last.ok === false) return 'down';
    return 'unknown';
  }

  /**
   * Status of one monitor at `now`.
   *
   * Returns { state, sinceMs, lastCheckedAt, uptimePct, checks, failures }:
   * - state: 'up' | 'down' | 'unknown' | 'stale' (stale = latest check
   *   older than 2x intervalMs; exactly 2x is still within tolerance).
   * - sinceMs: how long the monitor has been in its current state, in
   *   ms. For up/down/unknown it runs from the first check of the
   *   current contiguous run of identical results; for stale it runs
   *   from when the data went stale (lastCheckedAt + 2x intervalMs).
   *   Null when there are no checks (duration genuinely unknown).
   * - lastCheckedAt: epoch ms of the latest check, or null.
   * - uptimePct: successes / (successes + failures) * 100 over the
   *   window, excluding unknown (ok: null) checks from both sides.
   *   Null when the window holds no known results — never faked.
   * - checks / failures: counts within the window (failures = ok:false).
   *
   * The window is all recorded checks unless `options.windowMs` is
   * given, in which case only checks at >= now - windowMs count toward
   * uptimePct/checks/failures (state still comes from the latest check).
   */
  function status(id, now, options = {}) {
    const monitor = getMonitorOrThrow(id);
    const nowMs = assertNow(now);
    if (!isPlainObject(options)) {
      throw new TypeError('status options must be an object');
    }
    const { windowMs } = options;
    if (windowMs !== undefined
      && (typeof windowMs !== 'number' || !Number.isFinite(windowMs) || windowMs <= 0)) {
      throw new RangeError('windowMs must be a positive finite number when supplied');
    }

    const { checks, config } = monitor;
    const last = checks[checks.length - 1] || null;
    if (last && nowMs < last.at) {
      throw new RangeError(`now (${nowMs}) is earlier than the last check for ${id} (${last.at})`);
    }

    const state = stateAt(monitor, nowMs);

    let sinceMs = null;
    if (last) {
      if (state === 'stale') {
        sinceMs = nowMs - (last.at + 2 * config.intervalMs);
      } else {
        let runStart = last.at;
        for (let i = checks.length - 2; i >= 0; i -= 1) {
          if (checks[i].ok !== last.ok) break;
          runStart = checks[i].at;
        }
        sinceMs = nowMs - runStart;
      }
    }

    const windowChecks = windowMs === undefined
      ? checks
      : checks.filter((check) => check.at >= nowMs - windowMs);
    let successes = 0;
    let failures = 0;
    for (const check of windowChecks) {
      if (check.ok === true) successes += 1;
      else if (check.ok === false) failures += 1;
    }
    const known = successes + failures;

    return {
      state,
      sinceMs,
      lastCheckedAt: last ? last.at : null,
      uptimePct: known === 0 ? null : (successes / known) * 100,
      checks: windowChecks.length,
      failures,
    };
  }

  /**
   * Down-periods derived from recorded checks, oldest first. A run of
   * consecutive ok:false checks is one incident. It ends at the next
   * ok:true check (endReason 'recovered') or ok:null check (endReason
   * 'unknown' — observation was lost, recovery was not seen); a run at
   * the end of the record is ongoing (endedAt/durationMs null unless
   * `now` is supplied, in which case durationMs runs to `now`).
   */
  function incidents(id, now) {
    const monitor = getMonitorOrThrow(id);
    const nowMs = now === undefined ? null : assertNow(now);
    const { checks } = monitor;
    if (nowMs !== null && checks.length > 0 && nowMs < checks[checks.length - 1].at) {
      throw new RangeError(`now (${nowMs}) is earlier than the last check for ${id}`);
    }

    const result = [];
    let i = 0;
    while (i < checks.length) {
      if (checks[i].ok !== false) {
        i += 1;
        continue;
      }
      const startedAt = checks[i].at;
      let failures = 0;
      while (i < checks.length && checks[i].ok === false) {
        failures += 1;
        i += 1;
      }
      const next = checks[i] || null;
      if (next) {
        result.push({
          monitorId: id,
          startedAt,
          endedAt: next.at,
          ongoing: false,
          durationMs: next.at - startedAt,
          failures,
          endReason: next.ok === true ? 'recovered' : 'unknown',
        });
      } else {
        result.push({
          monitorId: id,
          startedAt,
          endedAt: null,
          ongoing: true,
          durationMs: nowMs === null ? null : nowMs - startedAt,
          failures,
          endReason: 'ongoing',
        });
      }
    }
    return result;
  }

  /** Counts by state at `now`: { up, down, unknown, stale, total }. */
  function summary(now) {
    const nowMs = assertNow(now);
    const counts = { up: 0, down: 0, unknown: 0, stale: 0, total: monitors.size };
    for (const monitor of monitors.values()) {
      const last = monitor.checks[monitor.checks.length - 1];
      if (last && nowMs < last.at) {
        throw new RangeError(
          `now (${nowMs}) is earlier than the last check for ${monitor.config.id} (${last.at})`,
        );
      }
      counts[stateAt(monitor, nowMs)] += 1;
    }
    return counts;
  }

  /** Serializable snapshot: { version, monitors: [{ ...config, checks }] }. */
  function toJSON() {
    return {
      version: SERIALIZE_VERSION,
      monitors: [...monitors.values()].map((monitor) => ({
        ...monitor.config,
        checks: monitor.checks.map((check) => ({ ...check })),
      })),
    };
  }

  /**
   * Replace this watchtower's contents from a toJSON() snapshot (object
   * or JSON string). Validated fully before anything is replaced, so a
   * bad snapshot leaves the current state untouched. Returns this
   * watchtower. Also available as createWatchtower.fromJSON(data),
   * which builds a fresh instance.
   */
  function fromJSON(data) {
    const parsed = typeof data === 'string' ? JSON.parse(data) : data;
    if (!isPlainObject(parsed) || !Array.isArray(parsed.monitors)) {
      throw new TypeError('watchtower snapshot must be an object with a monitors array');
    }
    if (parsed.version !== undefined && parsed.version !== SERIALIZE_VERSION) {
      throw new RangeError(`unsupported watchtower snapshot version: ${parsed.version}`);
    }

    const rebuilt = new Map();
    for (const entry of parsed.monitors) {
      if (!isPlainObject(entry)) {
        throw new TypeError('each monitor in the snapshot must be an object');
      }
      const config = validateMonitorConfig(entry);
      if (rebuilt.has(config.id)) {
        throw new RangeError(`duplicate monitor id: ${config.id}`);
      }
      if (!Array.isArray(entry.checks)) {
        throw new TypeError(`monitor ${config.id} in the snapshot must have a checks array`);
      }
      const checks = entry.checks.map((raw) => {
        if (!isPlainObject(raw)) {
          throw new TypeError(`each check for monitor ${config.id} must be an object`);
        }
        return validateCheck({
          ok: raw.ok, latencyMs: raw.latencyMs, detail: raw.detail, now: raw.at,
        });
      });
      for (let i = 1; i < checks.length; i += 1) {
        if (checks[i].at < checks[i - 1].at) {
          throw new RangeError(`checks for monitor ${config.id} are out of chronological order`);
        }
      }
      rebuilt.set(config.id, { config, checks });
    }

    monitors.clear();
    for (const [id, monitor] of rebuilt) monitors.set(id, monitor);
    return api;
  }

  const api = {
    addMonitor,
    listMonitors,
    record,
    lastCheck,
    status,
    incidents,
    summary,
    toJSON,
    fromJSON,
  };
  return api;
}

/** Build a fresh watchtower from a toJSON() snapshot (object or string). */
createWatchtower.fromJSON = function fromJSON(data) {
  return createWatchtower().fromJSON(data);
};

module.exports = { createWatchtower, fromJSON: createWatchtower.fromJSON, MONITOR_KINDS };
