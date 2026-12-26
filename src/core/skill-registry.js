'use strict';

/**
 * Skills Registry.
 *
 * Concept inspired by public skill/procedure registries (e.g. Skillreg):
 * reusable procedure texts are published as immutable, pinned versions so a
 * run can always say exactly which text it loaded.
 *
 * Honest-state / safety rules:
 * - A published name+version is immutable. Re-publishing identical text is
 *   idempotent; re-publishing different text under the same version is
 *   rejected, never silently overwritten.
 * - Every publish is security-scanned. Findings report the pattern kind and
 *   line number only — a matched secret value is NEVER echoed in a finding,
 *   an error message, or a log line produced here.
 * - Versions with high-severity findings are 'quarantined', not healthy:
 *   they are excluded from "latest approved" lookups and cannot be stamped
 *   onto a run until explicitly approved. A pinned get() still returns the
 *   record, but its status says 'quarantined' in plain sight.
 * - No timestamp is fabricated: publishedAt/approvedAt/stampedAt are null
 *   unless a clock is injected (constructor `now` or a per-call `now`).
 * - URL allowlisting only runs when an allowlist is actually configured
 *   (trusted constructor policy only). With no allowlist configured we do not
 *   pretend URLs were checked.
 */

const crypto = require('node:crypto');
const {snapshotInput,createSnapshotBudget,guardStoreOperations,exact,text,positive,iso}=require('./scout-restore');

/* ------------------------------------------------------------------ */
/* Clock                                                               */
/* ------------------------------------------------------------------ */

/** Resolve an injected clock value (fn | Date | ms | ISO string) to ms. */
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
  throw new TypeError('now: expected function, Date, number, or ISO string');
}

function toIso(ms) {
  return ms === null ? null : new Date(ms).toISOString();
}

/* ------------------------------------------------------------------ */
/* Security scan                                                       */
/* ------------------------------------------------------------------ */

const PLACEHOLDER_VALUE =
  /^(?:\$\{[^}]*\}|<[^>]*>|\{\{[^}]*\}\}|your[-_ ].*|example.*|placeholder.*|changeme|redacted|\[redacted\]|x+|\*+|null|undefined|none|string|number|boolean|str|int|process\.env\..*|env\..*|os\.environ.*)$/i;

const SECRET_ASSIGNMENT =
  /\b(api[_-]?key|apikey|access[_-]?token|auth[_-]?token|refresh[_-]?token|client[_-]?secret|secret(?:[_-]?key)?|password|passwd|private[_-]?key|token)\b\s*[:=]\s*(?:"([^"]+)"|'([^']+)'|([^\s,;&]+))/gi;

const KNOWN_TOKEN_FORMATS = [
  { pattern: 'private-key-block', re: /-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/ },
  { pattern: 'known-token-format', re: /\bsk-(?:ant-)?[A-Za-z0-9_-]{16,}\b/ },
  { pattern: 'known-token-format', re: /\bgh[pousr]_[A-Za-z0-9]{20,}\b/ },
  { pattern: 'known-token-format', re: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/ },
  { pattern: 'known-token-format', re: /\bAKIA[0-9A-Z]{16}\b/ },
  { pattern: 'known-token-format', re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/ },
  { pattern: 'known-token-format', re: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/ },
  { pattern: 'bearer-token', re: /\bBearer\s+(?!\$\{|<)[A-Za-z0-9._-]{16,}/i },
];

const DESTRUCTIVE_PATTERNS = [
  {
    pattern: 'rm-rf',
    re: /\brm\s+(?:-[a-z]*r[a-z]*f[a-z]*\b|-[a-z]*f[a-z]*r[a-z]*\b|-[a-z]*r\b[^|;&]*\s-[a-z]*f\b|-[a-z]*f\b[^|;&]*\s-[a-z]*r\b|--recursive\b[^|;&]*--force\b|--force\b[^|;&]*--recursive\b)/i,
  },
  { pattern: 'mkfs', re: /\bmkfs(?:\.[a-z0-9]+)?\b/i },
  { pattern: 'dd-to-device', re: /\bdd\b[^|;&]*\bof=\/dev\//i },
  { pattern: 'write-to-device', re: />\s*\/dev\/(?:sd[a-z]|nvme\d|hd[a-z]|disk\d)/i },
  {
    pattern: 'pipe-to-shell',
    re: /\b(?:curl|wget)\b[^|\n]*\|\s*(?:sudo\s+)?(?:ba|z|da)?sh\b/i,
  },
];

const URL_RE = /https?:\/\/[^\s'"`)\]}>]+/gi;
const POST_OR_DATA_RE =
  /(?:-X\s*POST\b|--request\s+POST\b|--data(?:-binary|-raw|-urlencode)?\b|--post-data\b|--post-file\b|\s-d(?:\s|@|=)|\s-F(?:\s|@|=)|--form\b)/i;
const SENSITIVE_SOURCE_RE =
  /(\$\{?[A-Za-z_][A-Za-z0-9_]*\}?|process\.env|os\.environ|\.env\b|@(?:\/|~|\.|\S+\.(?:json|txt|pem|key|env|csv|db|sqlite))\b|\$\(\s*env\s*\)|`env`)/;

function isLocalHost(hostname) {
  const host = hostname.toLowerCase();
  return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host.endsWith('.local');
}

function urlAllowed(rawUrl, hostname, allowlist) {
  return allowlist.some((entry) => {
    const rule = String(entry).trim();
    if (!rule) return false;
    if (rule.includes('://')) {
      // Compare parsed origins and pathname boundaries, never raw prefixes.
      try {
        const target=new URL(rawUrl), allowed=new URL(rule);
        if(target.username||target.password||allowed.username||allowed.password||allowed.search||allowed.hash)return false;
        return target.origin===allowed.origin&&(target.pathname===allowed.pathname||target.pathname.startsWith(allowed.pathname.endsWith('/')?allowed.pathname:allowed.pathname+'/'));
      }catch{return false;}
    }
    const hostRule = rule.toLowerCase();
    if (hostRule.startsWith('*.')) {
      const suffix = hostRule.slice(1); // ".example.com"
      return hostname.endsWith(suffix) && hostname.length > suffix.length;
    }
    return hostname === hostRule;
  });
}

function splitLines(text) {
  const lines = text.split('\n').map((line) => (line.endsWith('\r') ? line.slice(0, -1) : line));
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

/**
 * Scan procedure text for security findings.
 * Returns [{ kind, pattern, severity, line, message }] — never the matched
 * secret value, and never a full URL (only its hostname, for allowlist hits).
 * `allowlist`: array of hostnames, "*.example.com" wildcards, or URL prefixes.
 * When omitted/null, the URL check does not run (not configured != passed).
 */
function scanSkillText(text, options = {}) {
  if (typeof text !== 'string') throw new TypeError('scanSkillText: text must be a string');
  const allowlist = options.allowlist === undefined ? null : options.allowlist;
  if (allowlist !== null && !Array.isArray(allowlist)) {
    throw new TypeError('scanSkillText: allowlist must be an array or null');
  }

  const findings = [];
  const seen = new Set();
  const add = (kind, pattern, severity, line, message, extra) => {
    const key = `${line}|${kind}|${pattern}`;
    if (seen.has(key)) return;
    seen.add(key);
    findings.push({ kind, pattern, severity, line, message, ...(extra || {}) });
  };

  splitLines(text).forEach((lineText, index) => {
    const line = index + 1;

    // Hardcoded secrets: assignments.
    SECRET_ASSIGNMENT.lastIndex = 0;
    let match;
    while ((match = SECRET_ASSIGNMENT.exec(lineText)) !== null) {
      const quoted = match[2] !== undefined ? match[2] : match[3];
      const unquoted = match[4];
      const rawValue = quoted !== undefined ? quoted : unquoted || '';
      const value = rawValue.replace(/[)\]]+$/, '');
      if (!value || PLACEHOLDER_VALUE.test(rawValue) || PLACEHOLDER_VALUE.test(value)) continue;
      if (quoted === undefined) {
        // Unquoted references (token = config.token, token = getToken())
        // are not hardcoded literals; shell-style NAME=value with a digit
        // or a long literal is.
        if (value.includes('(')) continue;
        if (/^[A-Za-z_$][\w$]*(\.[\w$]+)+$/.test(value)) continue;
        if (!/\d/.test(value) && value.length < 16 && !/[-/+=]/.test(value)) continue;
      }
      add(
        'hardcoded-secret',
        'secret-assignment',
        'high',
        line,
        'Hardcoded secret assignment (value withheld). Use an environment variable or secret store.'
      );
    }

    // Hardcoded secrets: recognizable token formats.
    for (const { pattern, re } of KNOWN_TOKEN_FORMATS) {
      if (re.test(lineText)) {
        add(
          'hardcoded-secret',
          pattern,
          'high',
          line,
          'Recognizable credential material in text (value withheld).'
        );
      }
    }

    // Destructive shell commands.
    for (const { pattern, re } of DESTRUCTIVE_PATTERNS) {
      if (re.test(lineText)) {
        add(
          'destructive-command',
          pattern,
          'high',
          line,
          `Destructive shell command pattern (${pattern}).`
        );
      }
    }

    // URLs: exfiltration + allowlist.
    URL_RE.lastIndex = 0;
    let urlMatch;
    while ((urlMatch = URL_RE.exec(lineText)) !== null) {
      const rawUrl = urlMatch[0].replace(/[.,;:]+$/, '');
      let hostname = null;
      try {
        hostname = new URL(rawUrl).hostname.toLowerCase();
      } catch {
        hostname = null; // unparseable URL: cannot verify, treat as unknown below
      }
      const external = hostname !== null && !isLocalHost(hostname);
      const isFetchTool = /\b(?:curl|wget)\b/i.test(lineText);

      if (isFetchTool && external) {
        const sendsData = POST_OR_DATA_RE.test(lineText);
        const sensitive = SENSITIVE_SOURCE_RE.test(lineText);
        if (sendsData && sensitive) {
          add(
            'exfiltration',
            'post-env-or-data-to-external-url',
            'high',
            line,
            'curl/wget sends environment or file data to an external URL (URL withheld).'
          );
        } else if (sendsData) {
          add(
            'exfiltration',
            'post-to-external-url',
            'medium',
            line,
            'curl/wget POSTs data to an external URL (URL withheld). Verify the destination.'
          );
        } else if (sensitive && rawUrl.includes('$')) {
          add(
            'exfiltration',
            'secret-in-url',
            'high',
            line,
            'Environment value interpolated into an external URL (URL withheld).'
          );
        }
      }

      if (allowlist !== null) {
        if (hostname === null || !urlAllowed(rawUrl, hostname, allowlist)) {
          add(
            'non-allowlisted-url',
            'url-not-allowlisted',
            'medium',
            line,
            hostname === null
              ? 'URL could not be parsed, so it cannot be verified against the allowlist.'
              : `URL host is not on the allowlist: ${hostname}`,
            hostname === null ? undefined : { host: hostname }
          );
        }
      }
    }
  });

  findings.sort((a, b) => a.line - b.line || a.kind.localeCompare(b.kind));
  return findings;
}

/* ------------------------------------------------------------------ */
/* Version comparison                                                  */
/* ------------------------------------------------------------------ */

/** Compare dotted-numeric versions ("1.10.0" > "1.9.0"); falls back to string order. */
function compareVersions(a, b) {
  const parse = (v) => {
    const core = String(v).replace(/^v/i, '').split('-')[0];
    const parts = core.split('.');
    return parts.every((p) => /^\d+$/.test(p)) ? parts.map(Number) : null;
  };
  const pa = parse(a);
  const pb = parse(b);
  if (pa && pb) {
    const len = Math.max(pa.length, pb.length);
    for (let i = 0; i < len; i += 1) {
      const diff = (pa[i] || 0) - (pb[i] || 0);
      if (diff !== 0) return diff;
    }
    return String(a).localeCompare(String(b));
  }
  return String(a).localeCompare(String(b));
}

/* ------------------------------------------------------------------ */
/* Diff                                                                */
/* ------------------------------------------------------------------ */

function diffLines(oldText, newText) {
  const a = splitLines(oldText);
  const b = splitLines(newText);
  const added = [];
  const removed = [];

  if (a.length * b.length > 4_000_000) {
    // Very large texts: multiset diff keeps counts honest without O(n*m) memory.
    const counts = new Map();
    for (const line of a) counts.set(line, (counts.get(line) || 0) + 1);
    for (const line of b) {
      const n = counts.get(line) || 0;
      if (n > 0) counts.set(line, n - 1);
      else added.push(line);
    }
    for (const [line, n] of counts) for (let i = 0; i < n; i += 1) removed.push(line);
    return { added, removed };
  }

  const dp = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      removed.push(a[i]);
      i += 1;
    } else {
      added.push(b[j]);
      j += 1;
    }
  }
  while (i < a.length) removed.push(a[i++]);
  while (j < b.length) added.push(b[j++]);
  return { added, removed };
}

/* ------------------------------------------------------------------ */
/* Registry                                                            */
/* ------------------------------------------------------------------ */

function requireNonEmptyString(value, field) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value;
}

function codedError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

function createSkillRegistry(options = {}) {return buildRegistry(options,null);}
function buildRegistry(options = {}, restored = null) {
  if (options === null || typeof options !== 'object') {
    throw new TypeError('createSkillRegistry: options must be an object');
  }
  // A snapshot is not a trusted policy source. Supply the policy again when restoring.
  let allowlist=options.allowlist??null;
  if(allowlist!==null){
    if(!Array.isArray(allowlist)||allowlist.length>128||allowlist.some(e=>!text(e,256)))throw new TypeError('Invalid trusted skill URL policy.');
    allowlist=[...allowlist];
  }
  const clock = options.now;

  const skills = new Map(); // `${name}\0${version}` -> internal record
  const runs = [];
  const runById = new Map();
  const measureBudget=createSnapshotBudget();
  // A restored approved record becomes quarantined (three extra serialized
  // bytes); reserve that growth before accepting new rows. Removing an
  // unverified approver on restore can only shrink the snapshot.
  const assertBudget=value=>measureBudget(value,3*value.skills.filter(r=>r.status==='approved').length);
  let seq = 0;
  const frozenRecord=r=>Object.freeze({...r,findings:Object.freeze(r.findings.map(f=>Object.freeze({...f})))});
  const prospective=(skillRows=skills.values(),runRows=runs,nextSeq=seq)=>({format:'liminal-skill-registry',version:1,allowlist,seq:nextSeq,skills:[...skillRows],runs:[...runRows]});

  const keyOf = (name, version) => `${name}\0${version}`;

  function snapshot(record) {
    return {
      name: record.name,
      version: record.version,
      text: record.text,
      author: record.author,
      status: record.status,
      findings: record.findings.map((f) => ({ ...f })),
      hash: record.hash,
      publishedAt: record.publishedAt,
      approvedBy: record.approvedBy,
      approvedAt: record.approvedAt,
    };
  }

  function insertRestored(record) {
    // Imported statuses, finding arrays and approver strings cannot establish authority.
    const findings=scanSkillText(record.text,{allowlist});
    const internal=frozenRecord({...record,findings,status:'quarantined',approvedBy:null,approvedAt:null});
    skills.set(keyOf(internal.name,internal.version),internal);
    if(internal.seq>seq)seq=internal.seq;
  }

  if (restored) {
    for (const record of restored.skills) insertRestored(record);
    for (const run of restored.runs) {
      const copy = Object.freeze({...run});
      runs.push(copy);
      runById.set(copy.runId, copy);
      if (copy.seq > seq) seq = copy.seq;
    }
    if (typeof restored.seq === 'number' && restored.seq > seq) seq = restored.seq;
  }

  assertBudget(prospective());
  function publish(input = {}) {
    const name = requireNonEmptyString(input.name, 'publish: name');
    const version = requireNonEmptyString(
      input.version === undefined || input.version === null ? input.version : String(input.version),
      'publish: version'
    );
    const body=input.text;
    if (typeof body !== 'string' || body.trim() === '') {
      throw new TypeError('publish: text must be a non-empty string');
    }
    const author =
      input.author === undefined || input.author === null || input.author === ''
        ? 'unknown'
        : requireNonEmptyString(String(input.author), 'publish: author');

    const existing = skills.get(keyOf(name, version));
    if (existing) {
      if (existing.text === body) {
        return { ...snapshot(existing), idempotent: true };
      }
      throw codedError(
        'VERSION_CONFLICT',
        `publish: ${name}@${version} already exists with different text; versions are immutable, publish a new version`
      );
    }

    if(Object.hasOwn(input,'allowlist'))throw new TypeError('Skill URL policy belongs to the trusted registry, not a published procedure.');
    if(!text(name,256)||!text(version,256)||!text(author,256)||!body.isWellFormed()||body.length>65536||Buffer.byteLength(body)>65536)throw new TypeError('Skill fields exceed fixed limits.');
    if(skills.size+runs.length>=10000||seq>=Number.MAX_SAFE_INTEGER-1)throw Error('Skill registry retention or sequence limit reached.');
    const findings=scanSkillText(body,{allowlist});
    const quarantined = findings.some((f) => f.severity === 'high');
    const record=frozenRecord({
      name,
      version,
      text: body,
      author,
      status: quarantined ? 'quarantined' : 'approved',
      findings,
      hash: crypto.createHash('sha256').update(body, 'utf8').digest('hex'),
      publishedAt: toIso(resolveNowMs(input.now !== undefined ? input.now : clock)),
      approvedBy: null,
      approvedAt: null,
      seq: seq+1,
    });
    assertBudget(prospective([...skills.values(),record],runs,record.seq));
    seq=record.seq;skills.set(keyOf(name, version), record);
    return { ...snapshot(record), idempotent: false };
  }

  function approve(name, version, approveOptions = {}) {
    requireNonEmptyString(name, 'approve: name');
    requireNonEmptyString(version === undefined ? version : String(version), 'approve: version');
    const record = skills.get(keyOf(name, String(version)));
    if (!record) {
      throw codedError('NOT_FOUND', `approve: no such skill version ${name}@${version}`);
    }
    if (record.status === 'approved' && record.approvedBy) {
      return snapshot(record); // first explicit approval stands
    }
    const approvedBy =
      approveOptions.by === undefined || approveOptions.by === null || approveOptions.by === ''
        ? 'unknown'
        : String(approveOptions.by);
    if(!text(approvedBy,256))throw new TypeError('Invalid approval label.');
    const approvedAt=toIso(resolveNowMs(approveOptions.now!==undefined?approveOptions.now:clock));
    const next=frozenRecord({...record,status:'approved',approvedBy,approvedAt});
    assertBudget(prospective([...skills.values()].map(r=>r===record?next:r)));
    skills.set(keyOf(record.name,record.version),next);
    return snapshot(next);
  }

  function versionsOf(name) {
    return [...skills.values()]
      .filter((r) => r.name === name)
      .sort((x, y) => compareVersions(x.version, y.version) || x.seq - y.seq);
  }

  /**
   * get(name)          -> latest approved version, or null if none approved.
   * get(name, version) -> that pinned version (status shown honestly,
   *                       including 'quarantined'), or null if unknown.
   */
  function get(name, version) {
    requireNonEmptyString(name, 'get: name');
    if (version !== undefined && version !== null) {
      const record = skills.get(keyOf(name, String(version)));
      return record ? snapshot(record) : null;
    }
    const approved = versionsOf(name).filter((r) => r.status === 'approved');
    return approved.length ? snapshot(approved[approved.length - 1]) : null;
  }

  function list(name) {
    const records =
      name === undefined
        ? [...skills.values()].sort(
            (x, y) => x.name.localeCompare(y.name) || compareVersions(x.version, y.version)
          )
        : versionsOf(name);
    return records.map(snapshot);
  }

  function stampRun(input = {}) {
    const runId = requireNonEmptyString(
      input.runId === undefined ? input.runId : String(input.runId),
      'stampRun: runId'
    );
    const name = requireNonEmptyString(input.name, 'stampRun: name');

    let record;
    if (input.version !== undefined && input.version !== null) {
      record = skills.get(keyOf(name, String(input.version)));
      if (!record) {
        throw codedError('NOT_FOUND', `stampRun: no such skill version ${name}@${input.version}`);
      }
    } else {
      const approved = versionsOf(name).filter((r) => r.status === 'approved');
      if (!approved.length) {
        throw codedError(
          'NO_APPROVED_VERSION',
          `stampRun: ${name} has no approved version to load (unknown or quarantined)`
        );
      }
      record = approved[approved.length - 1];
    }
    if (record.status !== 'approved') {
      throw codedError(
        'QUARANTINED',
        `stampRun: ${name}@${record.version} is quarantined and cannot be loaded until approved`
      );
    }

    const existing = runById.get(runId);
    if (existing) {
      if (existing.name === name && existing.version === record.version) {
        return { ...existing, idempotent: true };
      }
      throw codedError(
        'RUN_CONFLICT',
        `stampRun: run ${runId} already recorded as loading ${existing.name}@${existing.version}`
      );
    }

    if(!text(runId,256)||skills.size+runs.length>=10000||seq>=Number.MAX_SAFE_INTEGER-1)throw Error('Skill run retention or sequence limit reached.');
    const run=Object.freeze({
      runId,
      name,
      version: record.version,
      hash: record.hash,
      stampedAt: toIso(resolveNowMs(input.now !== undefined ? input.now : clock)),
      seq: seq+1,
    });
    assertBudget(prospective(skills.values(),[...runs,run],run.seq));
    seq=run.seq;runs.push(run);
    runById.set(runId, run);
    const { seq: _seq, ...publicRun } = run;
    return { ...publicRun, idempotent: false };
  }

  function runsFor(name) {
    requireNonEmptyString(name, 'runsFor: name');
    return runs
      .filter((r) => r.name === name)
      .sort((x, y) => x.seq - y.seq)
      .map(({ seq: _seq, ...run }) => ({ ...run }));
  }

  function diff(name, fromVersion, toVersion) {
    requireNonEmptyString(name, 'diff: name');
    const from = skills.get(keyOf(name, String(fromVersion)));
    const to = skills.get(keyOf(name, String(toVersion)));
    if (!from) throw codedError('NOT_FOUND', `diff: no such skill version ${name}@${fromVersion}`);
    if (!to) throw codedError('NOT_FOUND', `diff: no such skill version ${name}@${toVersion}`);
    const { added, removed } = diffLines(from.text, to.text);
    return {
      name,
      fromVersion: from.version,
      toVersion: to.version,
      addedCount: added.length,
      removedCount: removed.length,
      added,
      removed,
      addedLines: [...added],
      removedLines: [...removed],
    };
  }

  function toJSON() {
    return {
      format: 'liminal-skill-registry',
      version: 1,
      allowlist: allowlist === null ? null : [...allowlist],
      seq,
      skills: [...skills.values()]
        .sort((x, y) => x.seq - y.seq)
        .map((r) => ({ ...snapshot(r), seq: r.seq })),
      runs: runs.map((r) => ({ ...r })),
    };
  }

  return { ...guardStoreOperations({ publish, approve, get, list, stampRun, runsFor, diff, toJSON }), scan: scanSkillText };
}

function skillRegistryFromJSON(data, options = {}) {
  const parsed=snapshotInput(data),bad=()=>new TypeError('Malformed skill registry snapshot.');
  if(!exact(parsed,['format','version','allowlist','seq','skills','runs'])||parsed.format!=='liminal-skill-registry'||parsed.version!==1||
    !Number.isSafeInteger(parsed.seq)||parsed.seq<0||parsed.seq>=Number.MAX_SAFE_INTEGER||
    !Array.isArray(parsed.skills)||!Array.isArray(parsed.runs)||parsed.skills.length+parsed.runs.length>10000||
    (parsed.allowlist!==null&&(!Array.isArray(parsed.allowlist)||parsed.allowlist.length>128||parsed.allowlist.some(v=>!text(v,256)))))throw bad();
  const keys=new Map(),runs=new Set(),sequences=new Set();
  const seq=s=>{if(!positive(s)||s>parsed.seq||sequences.has(s))throw bad();sequences.add(s);};
  for(const record of parsed.skills){
    if(!exact(record,['name','version','text','author','status','findings','hash','publishedAt','approvedBy','approvedAt','seq'])||
      !text(record.name,256)||!text(record.version,256)||!text(record.author,256)||typeof record.text!=='string'||!record.text.trim()||!record.text.isWellFormed()||
      Buffer.byteLength(record.text)>65536||!['approved','quarantined'].includes(record.status)||!Array.isArray(record.findings)||
      !iso(record.publishedAt)||!iso(record.approvedAt)||(record.approvedBy!==null&&!text(record.approvedBy,256))||
      record.hash!==crypto.createHash('sha256').update(record.text,'utf8').digest('hex'))throw bad();
    const key=record.name+'\0'+record.version;
    if(keys.has(key))throw bad();
    keys.set(key,record);seq(record.seq);
  }
  for(const run of parsed.runs){
    if(!exact(run,['runId','name','version','hash','stampedAt','seq'])||!text(run.runId,256)||!text(run.name,256)||!text(run.version,256)||!iso(run.stampedAt)||runs.has(run.runId))throw bad();
    const skill=keys.get(run.name+'\0'+run.version);
    if(!skill||skill.hash!==run.hash||run.seq<=skill.seq)throw bad();
    runs.add(run.runId);seq(run.seq);
  }
  return buildRegistry(options,parsed);
}

createSkillRegistry.fromJSON = skillRegistryFromJSON;

module.exports = {
  createSkillRegistry,
  SkillRegistry: createSkillRegistry,
  fromJSON: skillRegistryFromJSON,
  scanSkillText,
  compareVersions,
};
