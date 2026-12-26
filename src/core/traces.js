'use strict';
const {snapshotInput,createSnapshotBudget,guardStoreOperations,exact,text,positive,time}=require('./scout-restore');
const MAX_RECORDS=10000;

/**
 * Async Traces.
 *
 * Concept inspired by Souls-style asynchronous messages and bloodstains:
 * agents and users leave short traces at locations for whoever comes next,
 * other visitors rate them, well-rated traces persist longer, and failure
 * sites keep a small replayable record of what went wrong there.
 *
 * Honest-state / safety rules:
 * - Agent traces are preset phrases only (PHRASES). An agent cannot smuggle
 *   free text into a trace; attempting to is rejected, not silently dropped.
 * - User traces may carry free text, length-capped (truncation is flagged
 *   `truncated: true`, never silent) and secret-pattern redacted before it
 *   is stored. The original secret is never retained.
 * - Decay is real: a trace past its expiry is pruned on read and the pruned
 *   count is reported, not hidden. Expired traces are never listed as live.
 * - Expiry needs a clock. If neither a per-call `now` nor an injected
 *   constructor clock is available where a timestamp is required, we throw
 *   rather than fabricate a time or pretend a trace is still live.
 * - Bloodstain summaries are redacted and capped the same way, and the
 *   per-location ring is capped: oldest failures fall off, by design.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_BASE_TTL_MS = 7 * DAY_MS;
const DEFAULT_RATING_TTL_MS = 1 * DAY_MS;
const DEFAULT_MAX_FREE_TEXT_LENGTH = 140;
const DEFAULT_MAX_SUMMARY_LENGTH = 280;
const DEFAULT_MAX_FAILURES_PER_LOCATION = 20;

/** The only things an agent trace may say. Frozen: vocabulary is not mutable. */
const PHRASES = Object.freeze(
  [
    { id: 'beware-loop', text: 'Beware of loop ahead' },
    { id: 'try-logs', text: 'Try checking the logs' },
    { id: 'hidden-path', text: 'Hidden path ahead' },
    { id: 'stale-cache', text: 'Beware of stale cache' },
    { id: 'try-restart', text: 'Try restarting' },
    { id: 'checkpoint-ahead', text: 'Checkpoint ahead' },
    { id: 'praise-checkpoint', text: 'Praise the checkpoint' },
    { id: 'well-done', text: 'Well done' },
    { id: 'good-luck', text: 'Good luck' },
    { id: 'dead-end', text: 'Dead end ahead' },
    { id: 'fragile-floor', text: 'Fragile floor, tread lightly' },
    { id: 'rate-limit', text: 'Rate limit ahead, slow down' },
    { id: 'needs-approval', text: 'Approval required ahead' },
    { id: 'secret-door', text: 'Secret door ahead' },
    { id: 'try-backtracking', text: 'Try backtracking' },
    { id: 'i-cant-take-this', text: "I can't take this..." },
  ].map((phrase) => Object.freeze(phrase))
);

const PHRASE_BY_ID = new Map(PHRASES.map((p) => [p.id, p]));

/* ------------------------------------------------------------------ */
/* Clock                                                               */
/* ------------------------------------------------------------------ */

function resolveNowMs(now) {
  if (now === undefined || now === null) return null;
  const value = typeof now === 'function' ? now() : now;
  if (value === undefined || value === null) return null;
  if (value instanceof Date) {
    const ms = value.getTime();
    if (Number.isNaN(ms)) throw new TypeError('now: invalid Date');
    return ms;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError('now: must be finite');
    return value;
  }
  if (typeof value === 'string') {
    const ms = Date.parse(value);
    if (Number.isNaN(ms)) throw new TypeError('now: unparseable date string');
    return ms;
  }
  if (typeof value === 'object' && 'now' in value) return resolveNowMs(value.now);
  throw new TypeError('now: expected function, Date, number, ISO string, or { now }');
}

function toIso(ms) {
  return ms === null ? null : new Date(ms).toISOString();
}

/* ------------------------------------------------------------------ */
/* Secret redaction                                                    */
/* ------------------------------------------------------------------ */

const REDACTED = '[REDACTED]';

/**
 * Redact secret-pattern material from free text. The matched value is
 * replaced, never retained anywhere. Key names are kept so the remaining
 * text still reads sensibly ("api_key=[REDACTED]").
 */
function redactSecrets(text) {
  if (typeof text !== 'string') throw new TypeError('redactSecrets: text must be a string');
  let out = text;
  out = out.replace(
    /-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----[\s\S]*?(?:-----END (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----|$)/g,
    REDACTED
  );
  // key = value / key: "value" assignments
  out = out.replace(
    /\b(api[_-]?key|apikey|access[_-]?token|auth[_-]?token|refresh[_-]?token|client[_-]?secret|secret(?:[_-]?key)?|password|passwd|private[_-]?key|token)(\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;&]+)/gi,
    (_m, key, sep) => `${key}${sep}${REDACTED}`
  );
  // "the password is hunter2"
  out = out.replace(/\b(password|passwd)(\s+is\s+)\S+/gi, (_m, key, sep) => `${key}${sep}${REDACTED}`);
  // Authorization: Bearer <token>
  out = out.replace(/\bBearer\s+(?!\$\{|<)[A-Za-z0-9._-]{8,}/gi, `Bearer ${REDACTED}`);
  // Secret-bearing URL query parameters
  out = out.replace(
    /([?&](?:api[_-]?key|access[_-]?token|token|password|secret)=)[^&\s]+/gi,
    `$1${REDACTED}`
  );
  // Recognizable token formats anywhere in the text
  out = out.replace(/\bsk-(?:ant-)?[A-Za-z0-9_-]{16,}\b/g, REDACTED);
  out = out.replace(/\bgh[pousr]_[A-Za-z0-9]{20,}\b/g, REDACTED);
  out = out.replace(/\bgithub_pat_[A-Za-z0-9_]{20,}\b/g, REDACTED);
  out = out.replace(/\bAKIA[0-9A-Z]{16}\b/g, REDACTED);
  out = out.replace(/\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g, REDACTED);
  out = out.replace(/\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, REDACTED);
  return out;
}

/** Redact first, then cap — so truncation can never leave half a secret. */
function capText(raw, maxLength) {
  if(typeof raw!=='string'||!raw.isWellFormed()||Buffer.byteLength(raw)>65536)throw Error('Trace text exceeds input limit.');
  const redacted = redactSecrets(raw);
  if (redacted.length <= maxLength) return { text: redacted, truncated: false };
  const sliced=redacted.slice(0,maxLength);
  return {text:sliced.isWellFormed()?sliced:sliced.slice(0,-1),truncated:true};
}

/* ------------------------------------------------------------------ */
/* Trace store                                                         */
/* ------------------------------------------------------------------ */

function requireNonEmptyString(value, field) {
  if (!text(value,256)||redactSecrets(value)!==value||/[\p{Cc}\p{Cf}]/u.test(value)) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value;
}

function codedError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

function positiveNumber(value, fallback, field) {
  if (value === undefined || value === null) return fallback;
  const max=field.endsWith('Ms')?365*DAY_MS:field==='maxFailuresPerLocation'?1000:4096;
  if (!positive(value)||value>max) {
    throw new TypeError(`${field} must be a positive number`);
  }
  return value;
}

function createTraceStore(options = {}) {return buildTraceStore(options,null);}
function buildTraceStore(options = {}, restored = null) {
  if (options === null || typeof options !== 'object') {
    throw new TypeError('createTraceStore: options must be an object');
  }
  const savedConfig = (restored && restored.config) || {};
  const config = {
    baseTtlMs: positiveNumber(
      options.baseTtlMs !== undefined ? options.baseTtlMs : savedConfig.baseTtlMs,
      DEFAULT_BASE_TTL_MS,
      'baseTtlMs'
    ),
    ratingTtlMs: positiveNumber(
      options.ratingTtlMs !== undefined ? options.ratingTtlMs : savedConfig.ratingTtlMs,
      DEFAULT_RATING_TTL_MS,
      'ratingTtlMs'
    ),
    maxFreeTextLength: positiveNumber(
      options.maxFreeTextLength !== undefined
        ? options.maxFreeTextLength
        : savedConfig.maxFreeTextLength,
      DEFAULT_MAX_FREE_TEXT_LENGTH,
      'maxFreeTextLength'
    ),
    maxSummaryLength: positiveNumber(
      options.maxSummaryLength !== undefined
        ? options.maxSummaryLength
        : savedConfig.maxSummaryLength,
      DEFAULT_MAX_SUMMARY_LENGTH,
      'maxSummaryLength'
    ),
    maxFailuresPerLocation: positiveNumber(
      options.maxFailuresPerLocation !== undefined
        ? options.maxFailuresPerLocation
        : savedConfig.maxFailuresPerLocation,
      DEFAULT_MAX_FAILURES_PER_LOCATION,
      'maxFailuresPerLocation'
    ),
  };
  const clock = options.now;

  const traces = new Map(); // id -> internal record
  const failures = new Map(); // locationId -> [records, oldest first]
  let nextTraceSeq = 1;
  let nextFailureSeq = 1, failureCount=0;
  const assertBudget=createSnapshotBudget();
  const prospective=(traceRows=traces.values(),failureRows=[...failures.values()].flat(),traceSeq=nextTraceSeq,failureSeq=nextFailureSeq)=>({
    format:'liminal-async-traces',version:1,config,nextTraceSeq:traceSeq,nextFailureSeq:failureSeq,traces:[...traceRows],failures:[...failureRows]});

  if (restored) {
    for (const record of restored.traces) {
      const capped=record.freeText===null?{text:null,truncated:false}:capText(record.freeText,config.maxFreeTextLength);
      traces.set(record.id,Object.freeze({...record,freeText:capped.text,truncated:record.truncated||capped.truncated}));
    }
    for (const record of restored.failures) {
      if (!failures.has(record.locationId)) failures.set(record.locationId, []);
      const capped=capText(record.summary,config.maxSummaryLength);
      failures.get(record.locationId).push(Object.freeze({...record,summary:capped.text,truncated:record.truncated||capped.truncated}));
    }
    // Re-apply the ring cap in case config shrank since the snapshot.
    for (const ring of failures.values()) {
      while (ring.length > config.maxFailuresPerLocation) ring.shift();
      failureCount+=ring.length;
    }
    if (typeof restored.nextTraceSeq === 'number') nextTraceSeq = restored.nextTraceSeq;
    if (typeof restored.nextFailureSeq === 'number') nextFailureSeq = restored.nextFailureSeq;
  }

  assertBudget(prospective());
  function requireNow(nowInput, context) {
    const ms = resolveNowMs(nowInput !== undefined ? nowInput : clock);
    if (ms === null) {
      throw codedError(
        'CLOCK_REQUIRED',
        `${context}: a clock is required (pass now, or inject one via createTraceStore({ now }))`
      );
    }
    return ms;
  }

  function snapshot(record, status) {
    const out = {
      id: record.id,
      locationId: record.locationId,
      phraseId: record.phraseId,
      phrase: PHRASE_BY_ID.get(record.phraseId).text,
      author: record.author,
      authorKind: record.authorKind,
      freeText: record.freeText,
      truncated: record.truncated,
      score: record.score,
      upvotes: record.upvotes,
      downvotes: record.downvotes,
      createdAt: toIso(record.createdAtMs),
      expiresAt: toIso(record.expiresAtMs),
    };
    if (status !== undefined) out.status = status;
    return out;
  }

  function leave(input = {}) {
    const locationId = requireNonEmptyString(input.locationId, 'leave: locationId');
    const phraseId = requireNonEmptyString(input.phraseId, 'leave: phraseId');
    if (!PHRASE_BY_ID.has(phraseId)) {
      throw codedError(
        'UNKNOWN_PHRASE',
        `leave: unknown phraseId "${phraseId}"; agent traces use the preset PHRASES vocabulary`
      );
    }
    const rawFreeText =
      input.freeText !== undefined ? input.freeText : input.text !== undefined ? input.text : input.message;
    const hasFreeText = typeof rawFreeText === 'string' && rawFreeText.trim() !== '';
    if (rawFreeText !== undefined && rawFreeText !== null && typeof rawFreeText !== 'string') {
      throw new TypeError('leave: freeText must be a string');
    }

    let authorKind = input.authorKind;
    if (authorKind === undefined || authorKind === null) {
      authorKind = hasFreeText ? 'user' : 'agent';
    }
    if (authorKind !== 'user' && authorKind !== 'agent') {
      throw new TypeError("leave: authorKind must be 'user' or 'agent'");
    }
    if (authorKind === 'agent' && hasFreeText) {
      throw codedError(
        'FREE_TEXT_NOT_ALLOWED',
        'leave: agent traces are preset-phrase only; free text is for user traces'
      );
    }
    const author =
      input.author === undefined || input.author === null || input.author === ''
        ? 'unknown'
        : requireNonEmptyString(String(input.author), 'leave: author');

    const createdAtMs = requireNow(input.now, 'leave');
    if(!time(createdAtMs)||traces.size>=MAX_RECORDS)throw Error('Trace retention limit or invalid clock.');
    const ttlMs = positiveNumber(input.ttlMs, config.baseTtlMs, 'leave: ttlMs');

    const id =
      input.id === undefined || input.id === null ? `trace-${nextTraceSeq}` : String(input.id);
    requireNonEmptyString(id,'leave: id');
    if (traces.has(id)) {
      throw codedError('DUPLICATE_ID', `leave: trace id "${id}" already exists`);
    }
    if(!time(createdAtMs+ttlMs))throw Error('Trace expiry exceeds supported clock range.');
    const numbered=/^trace-([1-9][0-9]*)$/.exec(id);
    const reserved=numbered?Number(numbered[1])+1:nextTraceSeq;
    if(!positive(reserved)||reserved>=Number.MAX_SAFE_INTEGER)throw Error('Trace sequence exhausted.');

    const capped = hasFreeText
      ? capText(rawFreeText, config.maxFreeTextLength)
      : { text: null, truncated: false };

    const record=Object.freeze({
      id,
      locationId,
      phraseId,
      author,
      authorKind,
      freeText: capped.text,
      truncated: capped.truncated,
      score: 0,
      upvotes: 0,
      downvotes: 0,
      createdAtMs,
      expiresAtMs: createdAtMs + ttlMs,
    });
    assertBudget(prospective([...traces.values(),record],undefined,Math.max(nextTraceSeq,reserved)));
    traces.set(id, record);
    nextTraceSeq=Math.max(nextTraceSeq,reserved);
    return snapshot(record, 'live');
  }

  /**
   * rate(id, +1) extends persistence by ratingTtlMs; rate(id, -1) shortens
   * it by the same amount (possibly past expiry — the next list() prunes it
   * and reports the prune). Rating an already-expired trace, when a clock
   * is available to know that, is rejected and the trace is pruned.
   */
  function rate(id, delta, rateOptions = {}) {
    const record = traces.get(String(id));
    if (!record) throw codedError('NOT_FOUND', `rate: no such trace "${id}"`);

    let step;
    if (delta === 1 || delta === '+1' || delta === 'up') step = 1;
    else if (delta === -1 || delta === '-1' || delta === 'down') step = -1;
    else throw new TypeError('rate: delta must be +1 or -1');

    const nowMs = resolveNowMs(
      rateOptions && rateOptions.now !== undefined ? rateOptions.now : clock
    );
    if (nowMs !== null && record.expiresAtMs <= nowMs) {
      traces.delete(record.id);
      throw codedError('TRACE_EXPIRED', `rate: trace "${id}" has expired and was pruned`);
    }

    if(!time(record.expiresAtMs+step*config.ratingTtlMs)||!Number.isSafeInteger(record.score+step)||
      !Number.isSafeInteger((step>0?record.upvotes:record.downvotes)+1))throw Error('Trace rating exceeds supported range.');
    const next=Object.freeze({...record,score:record.score+step,upvotes:record.upvotes+(step>0?1:0),downvotes:record.downvotes+(step<0?1:0),expiresAtMs:record.expiresAtMs+step*config.ratingTtlMs});
    assertBudget(prospective([...traces.values()].map(r=>r===record?next:r)));
    traces.set(record.id,next);
    return snapshot(next);
  }

  function pruneExpired(nowMs, locationId) {
    let pruned = 0;
    for (const record of [...traces.values()]) {
      if (locationId !== undefined && record.locationId !== locationId) continue;
      if (record.expiresAtMs <= nowMs) {
        traces.delete(record.id);
        pruned += 1;
      }
    }
    return pruned;
  }

  /**
   * Live traces at a location, best-rated first. Expired traces at that
   * location are pruned as part of the read; the returned array carries
   * `prunedCount` (and its alias `expiredCount`) so the prune is reported,
   * not hidden. Use listWithReport() for a plain-object shape instead.
   */
  function list(locationId, nowInput) {
    requireNonEmptyString(locationId, 'list: locationId');
    const nowMs = requireNow(nowInput, 'list');
    const prunedCount = pruneExpired(nowMs, locationId);
    const live = [...traces.values()]
      .filter((r) => r.locationId === locationId)
      .sort(
        (x, y) =>
          y.score - x.score || y.createdAtMs - x.createdAtMs || x.id.localeCompare(y.id)
      )
      .map((r) => snapshot(r, 'live'));
    live.prunedCount = prunedCount;
    live.expiredCount = prunedCount;
    return live;
  }

  function listWithReport(locationId, nowInput) {
    const live = list(locationId, nowInput);
    return {
      locationId,
      traces: [...live],
      prunedCount: live.prunedCount,
      expiredCount: live.expiredCount,
    };
  }

  /** Prune every expired trace (all locations). Returns how many were pruned. */
  function prune(nowInput) {
    const nowMs = requireNow(nowInput, 'prune');
    return pruneExpired(nowMs, undefined);
  }

  function get(id, nowInput) {
    const record = traces.get(String(id));
    if (!record) return null;
    const nowMs = resolveNowMs(nowInput !== undefined ? nowInput : clock);
    if (nowMs === null) return snapshot(record, 'unknown'); // cannot verify liveness
    if (record.expiresAtMs <= nowMs) {
      traces.delete(record.id);
      return null;
    }
    return snapshot(record, 'live');
  }

  /* ------------------------- Bloodstains ------------------------- */

  function recordFailure(input = {}) {
    const locationId = requireNonEmptyString(input.locationId, 'recordFailure: locationId');
    if (typeof input.summary !== 'string' || input.summary.trim() === '') {
      throw new TypeError('recordFailure: summary must be a non-empty string');
    }
    const agentId =
      input.agentId === undefined || input.agentId === null || input.agentId === ''
        ? 'unknown'
        : requireNonEmptyString(String(input.agentId), 'recordFailure: agentId');
    const createdAtMs = resolveNowMs(input.now !== undefined ? input.now : clock);
    const ringSize=failures.get(locationId)?.length??0;
    if((createdAtMs!==null&&!time(createdAtMs))||nextFailureSeq>=Number.MAX_SAFE_INTEGER-1||
      (failureCount>=MAX_RECORDS&&ringSize<config.maxFailuresPerLocation))throw Error('Failure retention limit or invalid clock.');
    const capped = capText(input.summary, config.maxSummaryLength);

    const record=Object.freeze({
      id: `failure-${nextFailureSeq}`,
      kind: 'bloodstain',
      locationId,
      agentId,
      summary: capped.text,
      truncated: capped.truncated,
      createdAtMs,
    });
    const old=failures.get(locationId)??[];
    const ring=[...old,record].slice(-config.maxFailuresPerLocation);
    const candidate=[...failures.entries()].flatMap(([id,list])=>id===locationId?ring:list);
    if(!failures.has(locationId))candidate.push(...ring);
    assertBudget(prospective(undefined,candidate,undefined,nextFailureSeq+1));
    nextFailureSeq++;failures.set(locationId,ring);failureCount+=ring.length-old.length;

    return failureSnapshot(record);
  }

  function failureSnapshot(record) {
    return {
      id: record.id,
      kind: record.kind,
      locationId: record.locationId,
      agentId: record.agentId,
      summary: record.summary,
      truncated: record.truncated,
      createdAt: toIso(record.createdAtMs),
    };
  }

  /** Retained failures at a location, oldest first. Optional limit = newest N. */
  function failuresAt(locationId, limitOrOptions) {
    requireNonEmptyString(locationId, 'failuresAt: locationId');
    const ring = failures.get(locationId) || [];
    let limit = null;
    if (typeof limitOrOptions === 'number') limit = limitOrOptions;
    else if (limitOrOptions && typeof limitOrOptions.limit === 'number') {
      limit = limitOrOptions.limit;
    }
    if(limit!==null&&(!Number.isSafeInteger(limit)||limit<0))throw Error('Invalid failure result limit.');
    const selected=limit===null?ring:limit===0?[]:ring.slice(-limit);
    return selected.map(failureSnapshot);
  }

  /* ------------------------- Persistence ------------------------- */

  function toJSON() {
    return {
      format: 'liminal-async-traces',
      version: 1,
      config: { ...config },
      nextTraceSeq,
      nextFailureSeq,
      traces: [...traces.values()].map((r) => ({ ...r })),
      failures: [...failures.values()].flat().map((r) => ({ ...r })),
    };
  }

  return {
    ...guardStoreOperations({leave,rate,list,listWithReport,prune,get,recordFailure,failuresAt,toJSON}),
    phrases: PHRASES,
  };
}

function traceStoreFromJSON(data, options = {}) {
  const parsed=snapshotInput(data),bad=()=>new TypeError('Malformed async-traces snapshot.');
  if(!exact(parsed,['format','version','config','nextTraceSeq','nextFailureSeq','traces','failures'])||
    parsed.format!=='liminal-async-traces'||parsed.version!==1||
    !Array.isArray(parsed.traces)||!Array.isArray(parsed.failures)||
    parsed.traces.length>MAX_RECORDS||parsed.failures.length>MAX_RECORDS||
    !exact(parsed.config,['baseTtlMs','ratingTtlMs','maxFreeTextLength','maxSummaryLength','maxFailuresPerLocation'])||
    !positive(parsed.nextTraceSeq)||!positive(parsed.nextFailureSeq))throw bad();
  for(const [key,value] of Object.entries(parsed.config)){if(!positive(value))throw bad();positiveNumber(value,undefined,key);}
  const traceIds=new Set(),failureIds=new Set();
  let nextTrace=1,nextFailure=1;
  const idFields=(record,fields)=>fields.forEach(key=>requireNonEmptyString(record[key],key));
  const counter=value=>Number.isSafeInteger(value)&&value>=0;
  const next=(id,prefix)=>{
    const match=new RegExp('^'+prefix+'-([1-9][0-9]*)$').exec(id);
    if(!match)return 1;
    const n=Number(match[1]);if(!positive(n)||n>=Number.MAX_SAFE_INTEGER-1)throw bad();return n+1;
  };
  for(const record of parsed.traces){
    if(!exact(record,['id','locationId','phraseId','author','authorKind','freeText','truncated','score','upvotes','downvotes','createdAtMs','expiresAtMs'])||
      !PHRASE_BY_ID.has(record.phraseId)||!['agent','user'].includes(record.authorKind)||
      (record.freeText!==null&&(record.authorKind!=='user'||typeof record.freeText!=='string'||Buffer.byteLength(record.freeText)>65536))||
      typeof record.truncated!=='boolean'||!counter(record.upvotes)||!counter(record.downvotes)||
      record.score!==record.upvotes-record.downvotes||!time(record.createdAtMs)||!time(record.expiresAtMs)||traceIds.has(record.id))throw bad();
    idFields(record,['id','locationId','author']);traceIds.add(record.id);
    nextTrace=Math.max(nextTrace,next(record.id,'trace'));
  }
  for(const record of parsed.failures){
    if(!exact(record,['id','kind','locationId','agentId','summary','truncated','createdAtMs'])||record.kind!=='bloodstain'||
      typeof record.summary!=='string'||Buffer.byteLength(record.summary)>65536||typeof record.truncated!=='boolean'||
      (record.createdAtMs!==null&&!time(record.createdAtMs))||failureIds.has(record.id))throw bad();
    idFields(record,['id','locationId','agentId']);
    if(!/^failure-[1-9][0-9]*$/.test(record.id))throw bad();
    failureIds.add(record.id);nextFailure=Math.max(nextFailure,next(record.id,'failure'));
  }
  parsed.nextTraceSeq=Math.max(parsed.nextTraceSeq,nextTrace);
  parsed.nextFailureSeq=Math.max(parsed.nextFailureSeq,nextFailure);
  if(parsed.nextTraceSeq>=Number.MAX_SAFE_INTEGER||parsed.nextFailureSeq>=Number.MAX_SAFE_INTEGER)throw bad();
  return buildTraceStore(options,parsed);
}

createTraceStore.fromJSON = traceStoreFromJSON;

module.exports = {
  createTraceStore,
  createAsyncTraces: createTraceStore,
  TraceStore: createTraceStore,
  AsyncTraces: createTraceStore,
  fromJSON: traceStoreFromJSON,
  PHRASES,
  redactSecrets,
  DEFAULT_BASE_TTL_MS,
  DEFAULT_RATING_TTL_MS,
  DEFAULT_MAX_FREE_TEXT_LENGTH,
  DEFAULT_MAX_SUMMARY_LENGTH,
  DEFAULT_MAX_FAILURES_PER_LOCATION,
};
