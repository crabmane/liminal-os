'use strict';

/**
 * Context Bill of Materials.
 *
 * Concept inspired by public context-window inspectors (e.g. ctxwindow /
 * mcp-context-inspector): account for every block that occupies a model's
 * context window, including blocks the user never sees (system prompt,
 * tool schemas, injected memory), so overhead is visible instead of hidden.
 *
 * Honest-state rules:
 * - Token counts derived from text use a chars/4 heuristic and are always
 *   flagged `estimated: true`. They are never presented as exact counts.
 * - A block with neither `text` nor `tokens` is rejected rather than
 *   silently counted as zero tokens.
 * - Shares with a zero denominator are `null` (unknown), never 0 or NaN.
 * - No timestamp is fabricated: `generatedAt` is `null` unless a clock is
 *   injected via `now`.
 */

const { types } = require('node:util');

const KINDS = Object.freeze([
  'system',
  'tool-schema',
  'knowledge',
  'memory',
  'history',
  'user',
]);

const KIND_SET = new Set(KINDS);

// Public source helpers accept passive own-data envelopes, never active
// getter/proxy callbacks. Unknown baseline metadata is discarded when
// constructing the explicit projection used by diff().
function dataRecord(value, where) {
  if (value === null || typeof value !== 'object' || types.isProxy(value) || Array.isArray(value)) {
    throw new TypeError(`${where}: expected plain own data record`);
  }
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) throw new TypeError(`${where}: expected plain own data record`);
  const out = Object.create(null);
  for (const key of Reflect.ownKeys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (typeof key !== 'string' || !descriptor?.enumerable || !Object.hasOwn(descriptor, 'value')) {
      throw new TypeError(`${where}: accessors and hidden fields are not data`);
    }
    out[key] = descriptor.value;
  }
  return out;
}

function dataArray(value, where) {
  if (types.isProxy(value) || !Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype ||
      Reflect.ownKeys(value).length !== value.length + 1) throw new TypeError(`${where}: expected dense data array`);
  const copy = [];
  for (let i = 0; i < value.length; i += 1) {
    const d = Object.getOwnPropertyDescriptor(value, String(i));
    if (!d?.enumerable || !Object.hasOwn(d, 'value')) throw new TypeError(`${where}: expected dense data array`);
    copy.push(d.value);
  }
  return copy;
}

/** chars/4 heuristic. An estimate, never an exact tokenizer count. */
function estimateTokens(text) {
  if (typeof text !== 'string') {
    throw new TypeError('estimateTokens: text must be a string');
  }
  return Math.ceil(text.length / 4);
}

function assertNonNegativeSafeInteger(value, name) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new TypeError(`${name} must be a non-negative integer`);
  }
}

// All token counts remain ordinary JSON-safe integers. Subtotals are
// nonnegative subsets of a checked aggregate and cannot overflow it.
function addTokens(sum, count, where) {
  if (count > Number.MAX_SAFE_INTEGER - sum) {
    throw new RangeError(`${where}: aggregate tokens exceed safe integer range`);
  }
  return sum + count;
}

function assertLabel(label) {
  if (typeof label !== 'string' || label.trim() === '') {
    throw new TypeError('label must be a non-empty string');
  }
}

/**
 * Resolve an injected clock to an ISO timestamp, or null when no clock was
 * supplied. `now` may be a function returning a ms epoch / Date / ISO
 * string, or one of those values directly.
 */
function resolveNow(now) {
  if (now === undefined || now === null) return null;
  const value = typeof now === 'function' ? now() : now;
  if (value === undefined || value === null) return null;
  if (types.isProxy(value)) throw new TypeError('now: proxy is not a timestamp');
  if (types.isDate(value)) {
    if (Number.isNaN(Date.prototype.getTime.call(value))) throw new TypeError('now: invalid Date');
    return Date.prototype.toISOString.call(value);
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError('now: must be a finite ms epoch');
    return new Date(value).toISOString();
  }
  if (typeof value === 'string' && value.trim() !== '') return value;
  throw new TypeError('now must be a function, ms epoch, Date, or ISO string');
}

function copyBlock(block) {
  return {
    kind: block.kind,
    label: block.label,
    tokens: block.tokens,
    estimated: block.estimated,
    visibleToUser: block.visibleToUser,
  };
}

/**
 * createContextBom({ windowTokens, now? }) -> builder
 *
 * builder.addBlock({ kind, label, text?, tokens?, visibleToUser? })
 * builder.report()
 * builder.diff(otherReport)  // this report relative to `otherReport` baseline:
 *                            // added = present here, absent there;
 *                            // removed = absent here, present there;
 *                            // changed = same label, different accounting.
 */
function createContextBom(options) {
  const { windowTokens, now } = dataRecord(options, 'createContextBom');
  if (typeof windowTokens !== 'number' || !Number.isSafeInteger(windowTokens) || windowTokens <= 0) {
    throw new TypeError('windowTokens must be a positive integer');
  }
  // Validate the clock shape up front (without consuming a stateful clock
  // more than once at report time, only check the type here).
  if (types.isProxy(now) || (now !== undefined && now !== null &&
      typeof now !== 'function' && typeof now !== 'number' &&
      typeof now !== 'string' && !types.isDate(now))) {
    throw new TypeError('now must be a function, ms epoch, Date, or ISO string');
  }

  const blocks = [];
  const labels = new Set();
  let usedTokens = 0;
  let reporting = false;

  function addBlock(block) {
    if (reporting) throw new Error('addBlock: cannot mutate during report clock');
    const { kind, label, text, tokens, visibleToUser } = dataRecord(block, 'addBlock');

    if (!KIND_SET.has(kind)) {
      throw new TypeError(
        `addBlock: unknown kind; expected one of ${KINDS.join(', ')}`
      );
    }
    assertLabel(label);
    if (labels.has(label)) {
      throw new Error(`addBlock: duplicate label ${JSON.stringify(label)}; labels identify blocks in diff()`);
    }
    if (visibleToUser !== undefined && typeof visibleToUser !== 'boolean') {
      throw new TypeError('addBlock: visibleToUser must be a boolean when given');
    }
    if (text !== undefined && typeof text !== 'string') {
      throw new TypeError('addBlock: text must be a string when given');
    }

    let resolvedTokens;
    let estimated;
    if (tokens !== undefined) {
      assertNonNegativeSafeInteger(tokens, 'addBlock: tokens');
      resolvedTokens = tokens;
      estimated = false;
    } else if (text !== undefined) {
      resolvedTokens = estimateTokens(text);
      estimated = true;
    } else {
      // Unknown size must not be shown as zero.
      throw new TypeError('addBlock: either tokens or text is required; unknown size is not zero');
    }

    const stored = {
      kind,
      label,
      tokens: resolvedTokens,
      estimated,
      // A block not explicitly marked visible is counted as overhead the
      // user cannot see. This is the conservative, honest default.
      visibleToUser: visibleToUser === undefined ? false : visibleToUser,
    };
    const nextUsed = addTokens(usedTokens, resolvedTokens, 'addBlock');
    blocks.push(stored);
    labels.add(label);
    usedTokens = nextUsed;
    return copyBlock(stored);
  }

  function report() {
    if (reporting) throw new Error('report: reentrant clock');
    let generatedAt;
    reporting = true;
    try { generatedAt = resolveNow(now); } finally { reporting = false; }
    const estimatedTokens = blocks.reduce((sum, b) => sum + (b.estimated ? b.tokens : 0), 0);
    const invisibleOverheadTokens = blocks.reduce(
      (sum, b) => sum + (b.visibleToUser ? 0 : b.tokens), 0
    );

    const byKind = {};
    for (const kind of KINDS) {
      byKind[kind] = { tokens: 0, blocks: 0, estimatedTokens: 0, share: null, shareOfWindow: 0 };
    }
    for (const b of blocks) {
      const entry = byKind[b.kind];
      entry.tokens += b.tokens;
      entry.blocks += 1;
      if (b.estimated) entry.estimatedTokens += b.tokens;
    }
    for (const kind of KINDS) {
      const entry = byKind[kind];
      entry.share = usedTokens > 0 ? entry.tokens / usedTokens : null;
      entry.shareOfWindow = entry.tokens / windowTokens;
    }

    return {
      generatedAt,
      windowTokens,
      usedTokens,
      freeTokens: Math.max(0, windowTokens - usedTokens),
      overBy: Math.max(0, usedTokens - windowTokens),
      overCapacity: usedTokens > windowTokens,
      utilization: usedTokens / windowTokens,
      hasEstimates: blocks.some((b) => b.estimated),
      estimatedTokens,
      exactTokens: usedTokens - estimatedTokens,
      visibleTokens: usedTokens - invisibleOverheadTokens,
      invisibleOverheadTokens,
      invisibleShare: usedTokens > 0 ? invisibleOverheadTokens / usedTokens : null,
      blocks: blocks.map((b) => ({
        ...copyBlock(b),
        // share of used tokens (composition; sums to 1 when usedTokens > 0)
        share: usedTokens > 0 ? b.tokens / usedTokens : null,
        shareOfWindow: b.tokens / windowTokens,
      })),
      byKind,
    };
  }

  function diff(otherReport) {
    const baseline = dataRecord(otherReport, 'diff: baseline');
    const baselineBlocks = dataArray(baseline.blocks, 'diff: baseline blocks');
    const theirs = new Map();
    for (const entry of baselineBlocks) {
      const b = dataRecord(entry, 'diff: baseline block');
      assertLabel(b.label);
      if (theirs.has(b.label)) {
        throw new Error(`diff: duplicate label ${JSON.stringify(b.label)} in otherReport`);
      }
      theirs.set(b.label, b);
    }

    let otherUsed = 0;
    for (const [label, b] of theirs) {
      assertNonNegativeSafeInteger(b.tokens, 'diff: baseline block tokens');
      otherUsed = addTokens(otherUsed, b.tokens, 'diff: baseline');
      if (!KIND_SET.has(b.kind)) throw new TypeError('diff: unknown baseline kind');
      if (b.estimated !== undefined && typeof b.estimated !== 'boolean' ||
          b.visibleToUser !== undefined && typeof b.visibleToUser !== 'boolean') {
        throw new TypeError('diff: baseline flags must be booleans');
      }
      // Copy only the modeled scalar fields. A baseline's arbitrary extra
      // properties, text bodies or forged shares are not diff output.
      theirs.set(label, { label, kind: b.kind, tokens: b.tokens, estimated: b.estimated === true,
        visibleToUser: b.visibleToUser === true });
    }
    const baselineUsed = baseline.usedTokens;
    if (baselineUsed !== undefined) {
      assertNonNegativeSafeInteger(baselineUsed, 'diff: baseline usedTokens');
      if (baselineUsed !== otherUsed) {
        throw new Error('diff: baseline usedTokens does not match blocks total');
      }
    }
    const baselineWindow = baseline.windowTokens;
    if (baselineWindow !== undefined &&
        (!Number.isSafeInteger(baselineWindow) || baselineWindow <= 0)) {
      throw new TypeError('diff: baseline windowTokens must be a positive integer');
    }

    const current = report();
    const mine = new Map(current.blocks.map((b) => [b.label, b]));
    const added = [];
    const removed = [];
    const changed = [];
    const unchanged = [];

    for (const [label, block] of mine) {
      const other = theirs.get(label);
      if (!other) {
        added.push({ ...block });
      } else if (
        other.kind !== block.kind ||
        other.tokens !== block.tokens ||
        Boolean(other.estimated) !== block.estimated ||
        Boolean(other.visibleToUser) !== block.visibleToUser
      ) {
        changed.push({
          label,
          from: {
            kind: other.kind,
            tokens: other.tokens,
            estimated: Boolean(other.estimated),
            visibleToUser: Boolean(other.visibleToUser),
          },
          to: {
            kind: block.kind,
            tokens: block.tokens,
            estimated: block.estimated,
            visibleToUser: block.visibleToUser,
          },
          deltaTokens: block.tokens - other.tokens,
        });
      } else {
        unchanged.push(label);
      }
    }
    for (const [label, block] of theirs) {
      if (!mine.has(label)) removed.push({ ...block,
        share: otherUsed > 0 ? block.tokens / otherUsed : null,
        ...(baselineWindow === undefined ? {} : { shareOfWindow: block.tokens / baselineWindow }),
      });
    }

    return {
      added,
      removed,
      changed,
      unchanged,
      deltaUsedTokens: current.usedTokens - otherUsed,
    };
  }

  return { addBlock, report, diff };
}

module.exports = { createContextBom, estimateTokens, KINDS };
