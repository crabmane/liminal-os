'use strict';
/**
 * Scout wiring API — the allowlisted desktop actions behind the Scout panel.
 *
 * Wires the six Feature Scout core modules (context-bom, budget-envelope,
 * skill-registry, traces, anomaly-patrol, watchtower) into the Electron main
 * process following the sealed-receipt-api pattern: a factory returning
 * `{ actions, clear }`, spread into main.js's `api` object so every action is
 * reachable only through the existing sender-checked, scope-checked
 * `liminal2d:call` dispatch. The renderer stays unprivileged: no shell, no
 * network, no arbitrary file access is added here. Watchtower probes are
 * recorded, never run, by this layer — a monitor nobody probed stays
 * 'unknown', never 'up'.
 *
 * State is per-world in memory and reset by clear() on world switch/pause,
 * exactly like the sealed-receipt inbox. Persistence is deliberately NOT
 * claimed: nothing here writes to disk, and scoutState() says so.
 *
 * Honest-state rules:
 * - An unset budget/context is reported as null (not configured), never as
 *   a zero limit or an empty-but-healthy report.
 * - Skill text is never echoed back in list/state views (findings carry
 *   pattern + line only, per the registry's own rule).
 * - Inputs are validated at this boundary; core-module errors propagate
 *   with their messages, secret values are never included by construction.
 */

function defaultDeps() {
  return {
    createContextBom: require('../core/context-bom').createContextBom,
    createEnvelope: require('../core/budget-envelope').createEnvelope,
    createSkillRegistry: require('../core/skill-registry').createSkillRegistry,
    createTraceStore: require('../core/traces').createTraceStore,
    createPatrol: require('../core/anomaly-patrol').createPatrol,
    createWatchtower: require('../core/watchtower').createWatchtower,
  };
}

const MAX_TEXT = 20000;

function assertObject(value, where) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError(`${where}: an object argument is required`);
  }
  return value;
}
function assertShortString(value, where, max = 200) {
  if (typeof value !== 'string' || value.trim() === '' || value.length > max) {
    throw new TypeError(`${where}: a non-empty string of at most ${max} characters is required`);
  }
  return value;
}

function scoutApi(options = {}) {
  const deps = options.deps || defaultDeps();
  const now = options.now || (() => Date.now());
  let bom = null; // null = not configured, never an empty report
  let envelope = null; // null = no budget set; {limitCents:0} is the kill switch
  let registry = deps.createSkillRegistry({ now });
  let traces = deps.createTraceStore({ now });
  let patrol = deps.createPatrol(options.patrol || {});
  let tower = deps.createWatchtower();

  const skillView = (s) => ({
    name: s.name, version: s.version, status: s.status, author: s.author,
    hash: s.hash, publishedAt: s.publishedAt,
    findings: (s.findings || []).map((f) => ({ pattern: f.pattern, severity: f.severity, line: f.line })),
  });

  return {
    clear() {
      bom = null; envelope = null;
      registry = deps.createSkillRegistry({ now });
      traces = deps.createTraceStore({ now });
      patrol = deps.createPatrol(options.patrol || {});
      tower = deps.createWatchtower();
    },
    actions: {
      scoutState: () => ({
        persisted: false,
        context: bom ? bom.report() : null,
        budget: envelope ? envelope.receipt() : null,
        skills: registry.list().map(skillView),
        patrol: patrol.state(),
        watchtower: tower.summary(now()),
        monitors: tower.listMonitors().map((m) => ({ ...m, status: tower.status(m.id, now()) })),
      }),

      // Context inspector
      scoutContextStart: (input) => {
        assertObject(input, 'scoutContextStart');
        if (!Number.isSafeInteger(input.windowTokens) || input.windowTokens <= 0) {
          throw new TypeError('scoutContextStart: windowTokens must be a positive integer');
        }
        bom = deps.createContextBom({ windowTokens: input.windowTokens, now });
        return bom.report();
      },
      scoutContextAdd: (block) => {
        if (!bom) throw new Error('Start a context inspection first; no window size is set.');
        assertObject(block, 'scoutContextAdd');
        if (block.text !== undefined && (typeof block.text !== 'string' || block.text.length > MAX_TEXT)) {
          throw new TypeError(`scoutContextAdd: text must be a string of at most ${MAX_TEXT} characters`);
        }
        bom.addBlock(block);
        return bom.report();
      },

      // Budget receipts + kill switch (limitCents 0 refuses everything)
      scoutBudgetSet: (input) => {
        assertObject(input, 'scoutBudgetSet');
        envelope = deps.createEnvelope({ id: 'scout', limitCents: input.limitCents, now });
        return envelope.receipt();
      },
      scoutBudgetAuthorize: (request) => {
        if (!envelope) throw new Error('No budget envelope is set; spend is not authorized by default.');
        return envelope.authorize(assertObject(request, 'scoutBudgetAuthorize'));
      },
      scoutBudgetRecord: (entry) => {
        if (!envelope) throw new Error('No budget envelope is set; there is no receipt to record on.');
        envelope.record(assertObject(entry, 'scoutBudgetRecord'));
        return envelope.receipt();
      },

      // Skill registry surface (text never echoed in views)
      scoutSkillPublish: (input) => {
        assertObject(input, 'scoutSkillPublish');
        assertShortString(input.name, 'scoutSkillPublish: name');
        if (typeof input.text !== 'string' || input.text.length > MAX_TEXT) {
          throw new TypeError(`scoutSkillPublish: text must be a string of at most ${MAX_TEXT} characters`);
        }
        return skillView(registry.publish(input));
      },
      scoutSkillApprove: (input) => {
        assertObject(input, 'scoutSkillApprove');
        return skillView(registry.approve(input.name, input.version, { by: 'owner', now: now() }));
      },

      // Async traces
      scoutTraceLeave: (input) => traces.leave(assertObject(input, 'scoutTraceLeave')),
      scoutTraceList: (locationId) => traces.list(assertShortString(locationId, 'scoutTraceList: locationId')),
      scoutTraceRate: (input) => {
        assertObject(input, 'scoutTraceRate');
        return traces.rate(input.id, input.delta);
      },

      // Anomaly patrol: caller supplies real baseline/snapshot maps
      scoutPatrolRound: (input) => {
        assertObject(input, 'scoutPatrolRound');
        assertObject(input.baseline, 'scoutPatrolRound: baseline');
        assertObject(input.snapshot, 'scoutPatrolRound: snapshot');
        const anomalies = patrol.observe(input.snapshot, input.baseline);
        return { ...patrol.round({ anomalies, playerCall: input.call }), anomalies };
      },
      scoutPatrolReset: () => patrol.reset(),

      // Watchtower dashboard: record probe results, never run probes here
      scoutMonitorAdd: (config) => tower.addMonitor(assertObject(config, 'scoutMonitorAdd')),
      scoutMonitorRecord: (input) => {
        assertObject(input, 'scoutMonitorRecord');
        assertShortString(input.id, 'scoutMonitorRecord: id');
        const result = assertObject(input.result, 'scoutMonitorRecord: result');
        if (result.ok !== true && result.ok !== false && result.ok !== null) {
          throw new TypeError('scoutMonitorRecord: result.ok must be true, false, or null (unknown)');
        }
        tower.record(input.id, { ...result, now: now() });
        return tower.status(input.id, now());
      },
    },
  };
}

module.exports = { scoutApi };
