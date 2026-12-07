// Tool registry and broker. Every tool call goes through invoke(): arguments are validated,
// the autonomy policy decides allow / ask / deny, the call runs with a timeout, and the
// decision and outcome are written to the audit trail (execution_logs).
const fs = require('node:fs');
const path = require('node:path');
const { execFile, exec } = require('node:child_process');

const MAX_READ = 64 * 1024;
const MAX_WRITE = 256 * 1024;
const SEARCH_FILES = 2000;
const SEARCH_BYTES = 1024 * 1024;
const TEST_TAIL = 8 * 1024;

// The project's own test command, from fixed markers only.
function testCommand(dir) {
  const has = (f) => fs.existsSync(path.join(dir, f));
  if (has('package.json')) {
    try { if (JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).scripts?.test) return 'npm test'; } catch { /* not JSON */ }
  }
  if (has('pytest.ini') || has('pyproject.toml') || has('setup.cfg')) return 'python -m pytest -q';
  if (has('Cargo.toml')) return 'cargo test';
  if (has('go.mod')) return 'go test ./...';
  return null;
}

const str = (v, name, { optional = false, max = 1024 } = {}) => {
  if (v === undefined && optional) return undefined;
  if (typeof v !== 'string' || v.length > max) throw new Error(`${name} must be a string of at most ${max} characters`);
  return v;
};

const TOOLS = {
  'fs.list': {
    description: 'List the entries of a folder inside the project.',
    category: 'read',
    timeoutMs: 5000,
    validate: (a) => ({ path: str(a.path, 'path', { optional: true }) ?? '.' }),
    run: async (k, ctx, a) => {
      const dir = k.resolveInProject(ctx.projectId, a.path);
      const entries = fs.readdirSync(dir, { withFileTypes: true }).slice(0, 500);
      return entries.map((e) => ({ name: e.name, type: e.isDirectory() ? 'dir' : 'file' }));
    },
  },
  'fs.read': {
    description: 'Read a text file inside the project (first 64 KB).',
    category: 'read',
    timeoutMs: 5000,
    validate: (a) => ({ path: str(a.path, 'path') }),
    run: async (k, ctx, a) => {
      const file = k.resolveInProject(ctx.projectId, a.path);
      const fd = fs.openSync(file, 'r');
      try {
        const buf = Buffer.alloc(MAX_READ);
        const n = fs.readSync(fd, buf, 0, MAX_READ, 0);
        return { text: buf.subarray(0, n).toString('utf8'), truncated: fs.fstatSync(fd).size > MAX_READ };
      } finally { fs.closeSync(fd); }
    },
  },
  'git.status': {
    description: 'Read-only git status of the project (branch and changed files).',
    category: 'read',
    timeoutMs: 10000,
    validate: () => ({}),
    run: (k, ctx) => new Promise((resolve) => {
      const cwd = k.resolveInProject(ctx.projectId, '.');
      execFile('git', ['status', '--porcelain=v1', '--branch'], { cwd, timeout: 10000, windowsHide: true }, (err, stdout) => {
        if (err) { resolve({ isRepo: false }); return; }
        const lines = stdout.split(/\r?\n/).filter(Boolean);
        const head = lines[0]?.startsWith('## ') ? lines.shift().slice(3) : '';
        resolve({ isRepo: true, branch: head.split('...')[0], changed: lines.length });
      });
    }),
  },
  'fs.search': {
    description: 'Find a literal piece of text in the project\'s text files (skips hidden folders and node_modules; up to 100 matches).',
    category: 'read',
    timeoutMs: 15000,
    validate: (a) => {
      const query = str(a.query, 'query', { max: 200 });
      if (!query.trim()) throw new Error('query must not be empty');
      return { query, path: str(a.path, 'path', { optional: true }) ?? '.' };
    },
    run: async (k, ctx, a) => {
      const root = k.resolveInProject(ctx.projectId, '.');
      const start = k.resolveInProject(ctx.projectId, a.path);
      const matches = [];
      let files = 0;
      const walk = (dir) => {
        for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
          if (matches.length >= 100 || files >= SEARCH_FILES) return;
          if (e.name.startsWith('.') || e.name === 'node_modules') continue;
          const full = path.join(dir, e.name);
          if (e.isDirectory()) { walk(full); continue; }
          if (!e.isFile() || fs.statSync(full).size > SEARCH_BYTES) continue;
          files++;
          const text = fs.readFileSync(full, 'utf8');
          if (text.includes('\u0000') || !text.includes(a.query)) continue;
          text.split(/\r?\n/).forEach((line, i) => {
            if (matches.length < 100 && line.includes(a.query)) matches.push({ path: path.relative(root, full).split(path.sep).join('/'), line: i + 1, text: line.trim().slice(0, 200) });
          });
        }
      };
      if (fs.statSync(start).isDirectory()) walk(start);
      return { matches, filesSearched: files, capped: matches.length >= 100 || files >= SEARCH_FILES };
    },
  },
  'git.diff': {
    description: 'Read-only git diff of uncommitted changes (whole project or one path; first 64 KB).',
    category: 'read',
    timeoutMs: 15000,
    validate: (a) => ({ path: str(a.path, 'path', { optional: true }) ?? '.' }),
    run: (k, ctx, a) => new Promise((resolve) => {
      const cwd = k.resolveInProject(ctx.projectId, '.');
      const rel = path.relative(cwd, k.resolveInProject(ctx.projectId, a.path)) || '.';
      // --no-ext-diff / --no-textconv: a repository's config must not make us run its programs.
      execFile('git', ['diff', '--no-color', '--no-ext-diff', '--no-textconv', 'HEAD', '--', rel], { cwd, timeout: 15000, windowsHide: true, maxBuffer: 8 * 1024 * 1024 }, (err, stdout) => {
        if (err) { resolve({ isRepo: false, error: String(err.message).split('\n')[0].slice(0, 200) }); return; }
        resolve({ isRepo: true, diff: stdout.slice(0, MAX_READ), truncated: stdout.length > MAX_READ });
      });
    }),
  },
  'tests.run': {
    description: 'Run the project\'s own test command (npm test, pytest, cargo test or go test, detected from the project files). Runs project code, so it always asks first.',
    category: 'shell',
    summarize: (r) => `${r.passed ? 'passed' : r.timedOut ? 'timed out' : 'failed'} · ${r.command} · exit ${r.exitCode}`,
    timeoutMs: 5 * 60000,
    validate: () => ({}),
    preview: (k, ctx) => {
      const cmd = testCommand(k.resolveInProject(ctx.projectId, '.'));
      return cmd ? `Run "${cmd}" in ${k.getProject(ctx.projectId).path}` : 'No test command found (the call will fail).';
    },
    run: (k, ctx) => new Promise((resolve, reject) => {
      const cwd = k.resolveInProject(ctx.projectId, '.');
      const cmd = testCommand(cwd);
      if (!cmd) { reject(new Error('No test command found (package.json "test" script, pyproject.toml/pytest.ini, Cargo.toml or go.mod).')); return; }
      // shell: true is needed for npm.cmd on Windows; the command is one of four fixed strings, never model input.
      exec(cmd, { cwd, timeout: 5 * 60000, windowsHide: true, maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => {
        const out = `${stdout}${stderr ? `\n${stderr}` : ''}`;
        resolve({ command: cmd, passed: !err, exitCode: err ? (err.code ?? null) : 0, timedOut: !!err?.killed, output: out.slice(-TEST_TAIL), truncated: out.length > TEST_TAIL });
      });
    }),
  },
  'fs.write': {
    description: 'Create or replace a text file inside the project.',
    category: 'write',
    timeoutMs: 5000,
    validate: (a) => ({ path: str(a.path, 'path'), content: str(a.content, 'content', { max: MAX_WRITE }) }),
    preview: (k, ctx, a) => {
      const file = k.resolveInProject(ctx.projectId, a.path);
      const exists = fs.existsSync(file);
      return `${exists ? 'Replace' : 'Create'} ${file} (${Buffer.byteLength(a.content)} bytes)`;
    },
    run: async (k, ctx, a) => {
      const file = k.resolveInProject(ctx.projectId, a.path);
      fs.writeFileSync(file, a.content, 'utf8');
      return { path: file, bytes: Buffer.byteLength(a.content) };
    },
  },
};

// Spec §10. Categories not listed for a level are denied.
const POLICY = {
  0: { read: 'allow' },
  1: { read: 'allow' },
  2: { read: 'allow', write: 'approve' },
  3: { read: 'allow', write: 'allow', delete: 'approve', shell: 'approve', network: 'approve' },
  4: { read: 'allow', write: 'allow', delete: 'approve', shell: 'approve', network: 'approve' },
};
function decide(level, category) {
  return POLICY[level]?.[category] ?? 'deny';
}

// Audit copy of the arguments: long values are shortened so file contents never fill the log.
function auditArgs(args) {
  return JSON.stringify(args, (_, v) => (typeof v === 'string' && v.length > 200 ? `${v.slice(0, 200)}… (${v.length} chars)` : v));
}

class PermissionDenied extends Error {}

class Broker {
  constructor(kernel) { this.k = kernel; }

  listTools() {
    return Object.entries(TOOLS).map(([name, t]) => ({ name, description: t.description, category: t.category, timeoutMs: t.timeoutMs }));
  }

  log(ctx, tool, category, args, decision, outcome = null, detail = null, ms = null) {
    this.k.db.prepare(`INSERT INTO execution_logs (at, agent_id, task_id, tool, category, args, decision, outcome, detail, duration_ms)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(Date.now(), ctx.agentId ?? null, ctx.taskId ?? null, tool, category,
      auditArgs(args), decision, outcome, detail == null ? null : String(detail).slice(0, 500), ms);
  }

  // ctx: { projectId, agentId, taskId }. Returns { ok, result } or { pending, approvalId }; throws on deny or failure.
  async invoke(ctx, name, rawArgs = {}) {
    const tool = TOOLS[name];
    if (!tool) throw new Error(`Unknown tool: ${name}`);
    let args;
    try {
      args = tool.validate(rawArgs ?? {});
      this.k.getProject(ctx.projectId);
    } catch (err) {
      this.log(ctx, name, tool.category, rawArgs ?? {}, 'invalid', 'error', err.message);
      throw err;
    }
    const decision = decide(this.k.getSetting('autonomyLevel'), tool.category);
    if (decision === 'deny') {
      this.log(ctx, name, tool.category, args, 'denied');
      this.k.emit('tool.denied', { ...ctx, tool: name });
      throw new PermissionDenied(`${name} (${tool.category}) is not allowed at autonomy level ${this.k.getSetting('autonomyLevel')}.`);
    }
    if (decision === 'approve') {
      const preview = tool.preview ? tool.preview(this.k, ctx, args) : `${name} ${auditArgs(args)}`;
      const { lastInsertRowid } = this.k.db.prepare('INSERT INTO approvals (task_id, project_id, agent_id, tool, args, preview, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(ctx.taskId ?? null, ctx.projectId, ctx.agentId ?? null, name, JSON.stringify(args), preview, Date.now());
      const approvalId = Number(lastInsertRowid);
      this.log(ctx, name, tool.category, args, 'pending', null, `approval #${approvalId}`);
      this.k.emit('approval.requested', { ...ctx, approvalId, tool: name, preview });
      return { pending: true, approvalId };
    }
    return { ok: true, result: await this.execute(ctx, name, args, 'allowed') };
  }

  async execute(ctx, name, args, decision) {
    const tool = TOOLS[name];
    const start = Date.now();
    let timer;
    try {
      const result = await Promise.race([
        tool.run(this.k, ctx, args),
        new Promise((_, rej) => { timer = setTimeout(() => rej(new Error(`${name} timed out after ${tool.timeoutMs} ms`)), tool.timeoutMs); }),
      ]);
      this.log(ctx, name, tool.category, args, decision, 'ok', tool.summarize ? tool.summarize(result) : null, Date.now() - start);
      return result;
    } catch (err) {
      this.log(ctx, name, tool.category, args, decision, 'error', err.message, Date.now() - start);
      throw err;
    } finally { clearTimeout(timer); }
  }

  listApprovals(status = 'pending') {
    return this.k.db.prepare('SELECT * FROM approvals WHERE status = ? ORDER BY id DESC LIMIT 200').all(status);
  }

  // The user's answer to an approval. Approved calls run now, with the original context.
  async decideApproval(id, approve) {
    const a = this.k.db.prepare('SELECT * FROM approvals WHERE id = ?').get(id);
    if (!a) throw new Error(`No approval with id ${id}`);
    if (a.status !== 'pending') throw new Error(`Approval #${id} was already ${a.status}.`);
    const ctx = { taskId: a.task_id, agentId: a.agent_id, projectId: a.project_id };
    this.k.db.prepare('UPDATE approvals SET status = ?, decided_at = ? WHERE id = ?').run(approve ? 'approved' : 'denied', Date.now(), id);
    const args = JSON.parse(a.args);
    let outcome = { approved: approve };
    if (approve) {
      try {
        outcome.result = await this.execute(ctx, a.tool, args, 'approved');
      } catch (err) {
        outcome.error = err.message;
      }
    } else {
      this.log(ctx, a.tool, TOOLS[a.tool]?.category ?? 'unknown', args, 'denied-by-user');
    }
    this.k.emit('approval.decided', { ...ctx, approvalId: id, ...outcome });
    return outcome;
  }

  listAudit({ limit = 200, taskId } = {}) {
    return taskId
      ? this.k.db.prepare('SELECT * FROM execution_logs WHERE task_id = ? ORDER BY id').all(taskId)
      : this.k.db.prepare('SELECT * FROM execution_logs ORDER BY id DESC LIMIT ?').all(limit);
  }
}

module.exports = { testCommand, Broker, TOOLS, decide, PermissionDenied };
