'use strict';
// Development tools for a project's workspace (M8): an isolated Git repository per project and
// the project's checks (named test or build commands that the user defines).
//
// Git always runs with an explicit --git-dir and --work-tree, from the harness folder, so it can
// never reach a repository above the workspace. No shell, a scrubbed environment, hooks,
// fsmonitor, external diff, text conversion and signing turned off, every network protocol
// refused, no remote kept. Nothing is ever pushed or fetched: work leaves as a patch file.
//
// Checks are NOT a sandbox. A check runs as the user, in the project folder, with the program the
// user named, resolved to an absolute path outside the workspaces (the project folder is never
// searched), with only the environment variables a build tool needs. Only a person defines a
// check; an agent can only ask to run one, and each run waits for the user's approval unless
// the user turned that off for that check.
const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const tools = require('./tools');
const { refusedWrite } = require('./db');
const sandbox = require('./sandbox');

const WIN = process.platform === 'win32';
const GIT_TIMEOUT_MS = 30000;
const CLONE_TIMEOUT_MS = 10 * 60000;
const DIFF_MAX = 64 * 1024;
const PATCH_MAX = 4 * 1024 * 1024;
const OUT_KEEP = 16 * 1024;
const BUF_MAX = 256 * 1024;
const MAX_CHECKS = 12;
const MAX_RUNNING = 4;
const KEEP_CHECK_RUNS = 30;
const CHANGES_MAX = 300;
const MB = 1024 * 1024;
// The largest file a commit takes. Git reads and compresses each new file whole while the window
// waits, so one film would hold it for the full time limit, and the repository would keep it forever.
const COMMIT_FILE_MAX = 50 * MB;
// Every call that stages or lists the work tree starts from this pathspec. The part file of a
// bring-in that is still running is never part of the project, whatever its .gitignore says.
const WORK_TREE = [':(top)', ':(top,exclude,glob,icase)media/.bring-in-*.part'];
const NESTED = 'nested repository, contents not checked';
const CHECK_NAME = /^[a-z][a-z0-9-]{0,31}$/;
const PROGRAM = /^[A-Za-z0-9][A-Za-z0-9_.+-]{0,63}$/;
const ARG = /^[^\x00-\x1f\x7f]{0,200}$/;
const CMD_SAFE = /^[A-Za-z0-9_\-.:/\\=@+,]*$/; // all that may reach cmd.exe for a .cmd or .bat
const CMD_PATH_BAD = /["%^&|<>!]/;
const MESSAGE = /^[^\x00-\x09\x0b-\x1f\x7f]{1,500}$/;
const AUTHOR_EMAIL = 'colony@liminal.invalid';
const CHECK_STATUS = ['running', 'passed', 'failed', 'timeout', 'cancelled', 'error', 'interrupted'];
const KEEP_ENV = new Set(['PATH', 'PATHEXT', 'SYSTEMROOT', 'WINDIR', 'COMSPEC', 'HOME', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH',
  'APPDATA', 'LOCALAPPDATA', 'PROGRAMDATA', 'PROGRAMFILES', 'PROGRAMFILES(X86)', 'COMMONPROGRAMFILES', 'TEMP', 'TMP', 'TMPDIR',
  'LANG', 'LC_ALL', 'LC_CTYPE', 'TZ', 'USER', 'USERNAME', 'LOGNAME', 'TERM', 'XDG_CONFIG_HOME', 'XDG_CACHE_HOME', 'NUMBER_OF_PROCESSORS']);

// Only what a build tool needs: no API keys, tokens or GIT_* settings reach a child process.
function scrubbedEnv(src = process.env) {
  const env = {};
  for (const k of Object.keys(src)) if (KEEP_ENV.has(k.toUpperCase()) && typeof src[k] === 'string') env[k] = src[k];
  if (WIN) env.NoDefaultCurrentDirectoryInExePath = '1'; // cmd.exe must not run programs from the project folder
  return env;
}
const envGet = (env, name) => env[Object.keys(env).find(k => k.toUpperCase() === name)];
function within(child, parent) {
  const rel = path.relative(parent, child);
  return rel === '' || (!!rel && !rel.startsWith('..') && !path.isAbsolute(rel));
}
// A bare program name to an absolute file on PATH, skipping relative PATH entries and any folder
// inside `avoid` (the workspaces). The current folder is never searched.
function resolveProgram(name, env, avoid = []) {
  if (!PROGRAM.test(name)) return null;
  const dirs = String(envGet(env, 'PATH') || '').split(path.delimiter).filter(d => d && path.isAbsolute(d));
  const exts = WIN && !path.extname(name) ? String(envGet(env, 'PATHEXT') || '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean) : [''];
  for (const d of dirs) {
    let real;
    try { real = fs.realpathSync(d); } catch { continue; }
    if (avoid.some(a => within(real, a))) continue;
    for (const e of exts) {
      const f = path.join(real, name + e);
      try {
        const st = fs.statSync(f);
        if (st.isFile() && (WIN || (st.mode & 0o111))) return f;
      } catch {}
    }
  }
  return null;
}
// Git for Windows puts a small starter on PATH (cmd\git.exe or bin\git.exe) that runs the real git.exe
// and waits for it. Stopping the starter leaves the real one at work, holding the files it writes. So a
// git that may be stopped for its time is the real one, where it lies beside its starter.
function realGit(exe, win = WIN) {
  if (!win || !exe || !/^(?:cmd|bin)$/i.test(path.basename(path.dirname(exe)))) return exe;
  for (const system of ['mingw64', 'clangarm64', 'mingw32']) {
    const f = path.join(path.dirname(path.dirname(exe)), system, 'bin', 'git.exe');
    try { if (fs.statSync(f).isFile()) return f; } catch {}
  }
  return exe;
}
// Stops a program with everything it started. On Windows a signal reaches only the first of them.
function killTree(child, env) {
  if (!WIN) { child.kill(); return; }
  spawnSync(path.join(envGet(env, 'SYSTEMROOT') || 'C:\\Windows', 'System32', 'taskkill.exe'), ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
}
// How a check starts: [file, args, options]. Windows runs .cmd and .bat files only through
// cmd.exe, so their arguments are held to a character set cmd.exe does not interpret.
function launchSpec(exe, args, env) {
  if (WIN && /\.(cmd|bat)$/i.test(exe)) {
    if (CMD_PATH_BAD.test(exe)) throw Error('That program lives in a folder whose name cmd.exe would misread.');
    const bad = args.find(a => !CMD_SAFE.test(a));
    if (bad !== undefined) throw Error(`“${bad.slice(0, 40)}” cannot be passed to a .cmd or .bat program safely. Use letters, digits and - _ . : / \\ = @ + , only.`);
    const comspec = envGet(env, 'COMSPEC') || path.join(envGet(env, 'SYSTEMROOT') || 'C:\\Windows', 'System32', 'cmd.exe');
    return [comspec, ['/d', '/s', '/c', `""${exe}"${args.map(a => ' ' + a).join('')}"`], { windowsVerbatimArguments: true }];
  }
  return [exe, args, {}];
}
const show = (program, args) => [program, ...args.map(a => (/^[A-Za-z0-9_\-.:/\\=@+,]+$/.test(a) ? a : JSON.stringify(a)))].join(' ');
const clip = (s, n) => (s.length > n ? s.slice(0, n) + `\n[cut at ${n} characters]` : s);
const tail = (s, n) => (s.length > n ? `[first ${s.length - n} characters cut]\n` + s.slice(-n) : s);
const size = (n) => (n >= 1024 * MB ? `${Math.ceil(n / MB / 10.24) / 100} GB` : `${Math.ceil(n / MB * 10) / 10} MB`); // rounded up: 50 MB and one byte is not 50 MB
const count = (n) => `${n} file${n === 1 ? '' : 's'}`;
// The files a commit leaves out, by name, for a sentence. Names are the project's, not ours.
function named(tooBig, most = 5) {
  const list = tooBig.slice(0, most).map(f => { const n = tools.legible(f.path); return `${n.length > 80 ? '…' + n.slice(-79) : n} (${size(f.bytes)})`; });
  return list.join(', ') + (tooBig.length > most ? ` and ${tooBig.length - most} more` : '');
}
const leftOut = (tooBig) => `${count(tooBig.length)} larger than ${size(COMMIT_FILE_MAX)} ${tooBig.length === 1 ? 'is' : 'are'} left out of commits: ${named(tooBig)}.`;
function alive(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

class DevTools {
  constructor(h) {
    this.h = h;
    this.live = new Map(); // check run id -> { kill }, until its result is written
    this.made = new Map(); // project id -> the last commit made here, for a record that was refused
    this.noHooks = path.join(h.folder, 'no-hooks');
    this.gitTimeout = GIT_TIMEOUT_MS;
  }

  // ---- Git ---------------------------------------------------------------------------------
  gitExe() {
    if (!this._git || !fs.existsSync(this._git)) this._git = resolveProgram('git', scrubbedEnv(), [this.h.workspaces]);
    return this._git;
  }
  // The person's own and the system's Git settings are off: a project's .gitattributes could pick a
  // filter from them, which then runs as the person. Git older than 2.32 does not know
  // GIT_CONFIG_GLOBAL, so the home folders point at an empty one too.
  gitEnv(extra = {}) {
    // Not created: reading must change no file, and Git only reads a home folder.
    const home = path.join(this.h.folder, 'no-home');
    return { ...this.authorEnv(), HOME: home, XDG_CONFIG_HOME: home, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', ...extra };
  }
  authorEnv() { return { ...scrubbedEnv(), GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0' }; }
  // The person's own Git folder, by the order in which Git itself looks for a home on this system.
  gitHome(env) {
    const set = (name) => envGet(env, name), drive = WIN && set('HOMEDRIVE') && set('HOMEPATH') ? set('HOMEDRIVE') + set('HOMEPATH') : null;
    const home = set('HOME') || (drive && fs.existsSync(drive) ? drive : null) || set('USERPROFILE') || this.h.folder;
    return path.join(set('XDG_CONFIG_HOME') || path.join(home, '.config'), 'git');
  }
  // What is still read of the person's settings, none of which runs anything: what they ignore
  // everywhere (never commit their .env), the folders they marked safe to copy from, and which
  // filters they have and for which files, so a commit that needed one is refused.
  personal() {
    const env = this.authorEnv();
    // GIT_DIR names no repository, so only the system's and the person's own files are read.
    const r = spawnSync(this.gitExe(), ['config', '--includes', '--null', '--type=path', '--get-regexp', '^(core\\.(excludesfile|attributesfile)|safe\\.directory|filter\\..*\\.(clean|process))$'],
      { cwd: this.h.folder, env: { ...env, GIT_DIR: path.join(this.noHooks, 'none') }, encoding: 'utf8', timeout: GIT_TIMEOUT_MS, windowsHide: true });
    // Better no Git at all than a commit that takes in what the person told Git to leave out.
    if (r.status !== 0 && r.status !== 1) throw Error('Git could not read your Git settings: ' + String(r.stderr || r.error?.message || '').trim().slice(0, 300));
    let excludes = path.join(this.gitHome(env), 'ignore'), attributes = path.join(this.gitHome(env), 'attributes');
    const safe = [], filters = [];
    for (const [key, ...value] of r.stdout.split('\0').filter(Boolean).map((e) => e.split('\n'))) {
      if (key === 'safe.directory') safe.push(value.join('\n'));
      else if (key === 'core.excludesfile') excludes = value.join('\n');
      else if (key === 'core.attributesfile') attributes = value.join('\n');
      else filters.push(key.slice(7, key.lastIndexOf('.')));
    }
    return { excludes, attributes, safe, filters };
  }
  gitArgs(ws) {
    fs.mkdirSync(this.noHooks, { recursive: true, mode: 0o700 });
    // core.autocrlf: Git for Windows installs with it on, which would turn an agent's LF files into
    // CRLF on checkout and back on commit. The project's bytes are what the agent wrote.
    const cfg = ['core.fsmonitor=false', 'core.autocrlf=false', 'core.safecrlf=false', `core.hooksPath=${this.noHooks}`, 'commit.gpgsign=false', 'tag.gpgsign=false', 'core.pager=cat',
      'protocol.allow=never', 'credential.helper=', 'diff.external=', 'core.sshCommand=false', 'submodule.recurse=false', 'diff.ignoreSubmodules=dirty', 'color.ui=false',
      ...(WIN ? ['core.longpaths=true'] : []), // Git for Windows sets it in the system settings
      `core.excludesFile=${this.personal().excludes}`];
    const out = cfg.flatMap(c => ['-c', c]);
    return ws ? [...out, `--git-dir=${path.join(ws, '.git')}`, `--work-tree=${ws}`] : out;
  }
  // Runs git synchronously from the harness folder. ok lists exit codes that are not errors.
  git(ws, args, { ok = [0], env, input } = {}) {
    const exe = realGit(this.gitExe());
    if (!exe) throw Error('Git is not installed (or not on PATH). Install Git to use the repository tools.');
    const gitArgs = [...this.gitArgs(ws), ...args];
    const gitEnv = env || this.gitEnv();
    // Protect even recently created temporary objects that existed before this add. A failed
    // inventory is not permission to delete anything. Only add needs the late-writer recovery.
    const prior = ws && args[0] === 'add' ? this.temporaryObjects(ws) : undefined;
    const began = Date.now();
    const r = spawnSync(exe, gitArgs, { cwd: this.h.folder, env: gitEnv, input, encoding: 'utf8',
      timeout: this.gitTimeout, maxBuffer: PATCH_MAX + 1024 * 1024, windowsHide: true });
    if (r.error?.code === 'ETIMEDOUT' && ws) this.dropHalfWritten(ws, began, prior);
    if (r.error) throw Error(r.error.code === 'ETIMEDOUT' ? 'Git took too long and was stopped.' : r.error.code === 'ENOBUFS' ? 'Git produced too much output.' : `Git could not run: ${r.error.message}`);
    if (!ok.includes(r.status)) throw Error('Git: ' + String(r.stderr || r.stdout || `exit ${r.status}`).trim().split('\n').slice(-3).join(' ').slice(0, 400));
    return { out: r.stdout, code: r.status };
  }
  // Inventory only the loose temporary object names in a real repository object directory.
  // Never descend into a linked directory. Null means the scan was incomplete.
  temporaryObjects(ws) {
    const git = path.join(ws, '.git'), objects = path.join(git, 'objects'), found = new Set();
    try {
      if (![git, objects].every(dir => fs.lstatSync(dir).isDirectory())) return null;
      for (const d of fs.readdirSync(objects)) {
        if (!/^(?:[0-9a-f]{2}|pack)$/.test(d)) continue;
        const dir = path.join(objects, d);
        try {
          if (!fs.lstatSync(dir).isDirectory()) continue;
          for (const n of fs.readdirSync(dir)) if (/^tmp_(?:obj|pack|idx)_/.test(n)) found.add(path.join(dir, n));
        } catch (e) { if (e.code !== 'ENOENT') throw e; }
      }
      return found;
    } catch { return null; }
  }
  // A timed-out add can leave an object held or visible only after the first directory scan.
  // Poll for a bounded grace period, without touching names that existed before the actual add.
  // Other timed-out Git commands retain the original per-file retry behaviour.
  dropHalfWritten(ws, began, prior) {
    if (prior === null) return;
    const pause = () => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    const remove = (f) => {
      try {
        if (!prior?.has(f) && fs.lstatSync(path.dirname(f)).isDirectory()) {
          const st = fs.lstatSync(f);
          if (st.isFile() && st.mtimeMs >= began - 2000) fs.rmSync(f, { force: true });
        }
        return true;
      } catch (e) { return !['EBUSY', 'EPERM', 'EACCES'].includes(e.code); }
    };
    if (prior === undefined) {
      for (const f of this.temporaryObjects(ws) ?? []) {
        for (let tries = 0; tries < 10 && !remove(f); tries++) pause();
      }
      return;
    }
    // Re-read the directories, including newly created loose-object buckets. The fixed number
    // of sweeps bounds the wait even if a path remains held; Git's own GC can handle leftovers.
    const rounds = WIN ? 40 : 10;
    for (let i = 0; i < rounds; i++) {
      for (const f of this.temporaryObjects(ws) ?? []) remove(f);
      if (i + 1 < rounds) pause();
    }
  }
  // Runs fn with an index in which these tracked files count as unchanged. status and commit read
  // every tracked file whose time moved, whole, whatever the pathspec leaves out.
  unread(ws, paths, env, fn) {
    if (!paths.length) return fn(env);
    const index = path.join(this.h.folder, `.diff-index-${randomUUID()}`);
    try {
      fs.copyFileSync(env.GIT_INDEX_FILE || path.join(ws, '.git', 'index'), index);
      const own = { ...env, GIT_INDEX_FILE: index };
      this.git(ws, ['update-index', '-z', '--assume-unchanged', '--stdin'], { env: own, input: paths.join('\0') + '\0' });
      return fn(own);
    } finally { fs.rmSync(index, { force: true }); }
  }
  // Tracked files whose time or size moved. Compares the index with the disk and reads no contents.
  moved(ws, env) { return this.git(ws, ['diff-files', '--name-only', '-z', '--ignore-submodules=all'], { env }).out.split('\0').filter(Boolean); }
  // The work tree against the last commit: { branch, changes, tooBig }. What is too large for a
  // commit is in tooBig ([{ path, bytes }]) and not in changes.
  work(ws, env = this.gitEnv()) {
    const tooBig = new Map();
    const large = (rel) => {
      let st;
      try { st = fs.lstatSync(path.join(ws, rel)); } catch { return false; } // deleted: nothing to read
      if (st.isFile() && st.size > COMMIT_FILE_MAX) tooBig.set(rel, st.size);
      return tooBig.has(rel);
    };
    const raw = this.unread(ws, this.moved(ws, env).filter(large), env, (e) => this.git(ws, ['status', '--porcelain=v1', '-z', '--branch', '--untracked-files=all', '--no-renames', '--', ...WORK_TREE], { env: e }).out.split('\0').filter(Boolean));
    const head = raw[0]?.startsWith('## ') ? raw.shift().slice(3) : '';
    const changes = raw.map(e => ({ code: e.slice(0, 2).trim() || '?', path: e.slice(3) })).filter(c => !large(c.path));
    return { branch: head.replace(/^No commits yet on /, '').split('...')[0] || null, changes, tooBig: [...tooBig].map(([p, bytes]) => ({ path: p, bytes })) };
  }
  // The nested repositories the index records (gitlinks).
  links(ws, env) {
    return this.git(ws, ['ls-files', '-s', '-z'], { env }).out.split('\0').filter((e) => e.startsWith('160000 ')).map((e) => e.slice(e.indexOf('\t') + 1));
  }
  // Stages what a commit takes and answers what it leaves out. The names go in over stdin, as they
  // may be many. A large file that was staged earlier is taken out of the index again. A nested
  // repository the index already has is never looked inside: doing so runs the filters that
  // repository's own config names. Its commit is still recorded.
  stage(ws, env = this.gitEnv()) {
    const { tooBig } = this.work(ws, env);
    const links = this.links(ws, env);
    this.git(ws, ['add', '-A', '--pathspec-from-file=-', '--pathspec-file-nul'], { env, input: [...WORK_TREE, ...tooBig.map(f => `:(top,exclude,literal)${f.path}`), ...links.map(f => `:(top,exclude,literal)${f}`)].join('\0') });
    if (links.length) this.git(ws, ['-C', ws, 'update-index', '--add', '--remove', '--', ...links], { env });
    if (tooBig.length) {
      const big = new Set(tooBig.map(f => f.path)), staged = this.staged(ws, env).filter(p => big.has(p));
      if (staged.length) this.git(ws, ['reset', '-q', '--pathspec-from-file=-', '--pathspec-file-nul'], { env, input: staged.map(p => `:(top,literal)${p}`).join('\0') });
    }
    return tooBig;
  }
  staged(ws, env) { return this.git(ws, ['diff', '--cached', '--name-only', '-z', '--no-ext-diff'], { env }).out.split('\0').filter(Boolean); }
  // The app runs none of the person's Git filters, so a file that .gitattributes sends through one
  // of theirs, or through Git LFS, would be stored as it lies on disk: raw bytes for a pointer.
  refuseUnfiltered(ws) {
    const staged = this.git(ws, ['diff', '--cached', '--name-only', '-z', '--no-renames', '--diff-filter=d', '--no-ext-diff']).out;
    if (!staged) return;
    const known = this.git(ws, ['config', '--name-only', '--get-regexp', '^filter\\..*\\.(clean|process)$'], { ok: [0, 1] }).out.split('\n');
    const own = this.personal(), theirs = new Set(['lfs', ...own.filters]);
    // An LFS file that was only moved is staged as the pointer it already was, which is right.
    const pointer = (file) => Number(this.git(ws, ['cat-file', '-s', `:0:${file}`]).out) < 1024 && this.git(ws, ['cat-file', 'blob', `:0:${file}`]).out.startsWith('version https://git-lfs');
    const fields = this.git(ws, ['-c', `core.attributesFile=${own.attributes}`, 'check-attr', '--cached', '-z', '--stdin', 'filter'], { input: staged }).out.split('\0');
    const bad = [];
    for (let i = 0; i + 2 < fields.length; i += 3) {
      const [file, , filter] = fields.slice(i, i + 3);
      if (theirs.has(filter) && !known.some((k) => k === `filter.${filter}.clean` || k === `filter.${filter}.process`) && !(filter === 'lfs' && pointer(file))) bad.push({ file, filter });
    }
    if (bad.length) throw Error(`Not committed: .gitattributes sends “${bad[0].file.slice(0, 200)}”${bad.length > 1 ? ` and ${bad.length - 1} more` : ''} through the Git filter “${bad[0].filter.slice(0, 40)}”, and the app runs no Git filters, so it would store the wrong contents. Commit ${bad.length > 1 ? 'them' : 'it'} in your own checkout, or undo the change here.`);
  }
  isRepo(ws) {
    try { const st = fs.lstatSync(path.join(ws, '.git')); return st.isDirectory() && !st.isSymbolicLink(); } catch { return false; }
  }
  repoOf(projectId) {
    const p = this.h.project(projectId);
    if (!this.isRepo(p.workspace)) throw Error(`“${p.name}” has no repository yet. Start one in the Engineering Lab first.`);
    return p;
  }
  meta(projectId) { return this.h.get('SELECT git_base base, git_source source FROM projects WHERE id=?', projectId) || {}; }
  status(projectId) {
    const p = this.h.project(projectId), m = this.meta(projectId);
    const out = { projectId: p.id, project: p.name, available: !!this.gitExe(), repo: false, branch: null, head: null, base: m.base || null,
      source: m.source || null, commits: 0, changes: [], more: 0, nested: [], clean: true, tooBig: [] };
    if (!out.available || !this.isRepo(p.workspace)) return out;
    out.repo = true;
    const { branch, changes, tooBig } = this.work(p.workspace);
    out.branch = branch; out.tooBig = tooBig;
    out.changes = changes.slice(0, CHANGES_MAX); out.more = Math.max(0, changes.length - CHANGES_MAX);
    // Work inside a nested repository is not looked at, so a project with one is never called clean;
    // apart from that and what is too large, clean means a commit would find nothing to take.
    out.nested = this.links(p.workspace); out.clean = !changes.length && !out.nested.length;
    try { out.head = this.git(p.workspace, ['rev-parse', '--verify', '-q', 'HEAD']).out.trim() || null; } catch { out.head = null; }
    if (out.head) out.commits = Number(this.git(p.workspace, ['rev-list', '--count', out.base ? `${out.base}..HEAD` : 'HEAD']).out.trim()) || 0;
    return out;
  }
  // A new repository in the workspace, with one commit of whatever is there now as its start.
  init(projectId) {
    const p = this.h.project(projectId);
    if (this.isRepo(p.workspace)) throw Error(`“${p.name}” already has a repository.`);
    // An empty .git file is what a sandboxed check leaves when the app dies under it.
    if (sandbox.placeholder(path.join(p.workspace, '.git')) && !this.h.get("SELECT 1 FROM check_runs WHERE project_id=? AND status='running'", p.id)) fs.rmSync(path.join(p.workspace, '.git'), { force: true });
    if (sandbox.placeholder(path.join(p.workspace, '.git'))) throw Error('A check is running in this project. Start the repository when it has finished.');
    if (fs.existsSync(path.join(p.workspace, '.git'))) throw Error('The project folder has a .git entry that is not a repository folder. Remove it first.');
    try {
      this.git(null, ['init', '-q', '--initial-branch=main', '--', p.workspace]);
      this.stage(p.workspace);
      this.refuseUnfiltered(p.workspace);
      this.git(p.workspace, ['-c', 'user.name=LIMINAL OS', '-c', `user.email=${AUTHOR_EMAIL}`, 'commit', '-q', '--no-verify', '--allow-empty', '-m', 'Start of the project repository']);
      const base = this.git(p.workspace, ['rev-parse', 'HEAD']).out.trim();
      this.h.events.transaction(() => {
        this.h.run('UPDATE projects SET git_base=?, git_source=NULL WHERE id=?', base, p.id);
        this.h.events.append('git.repo', { project: p.name, action: 'init' });
      });
    } catch (e) {
      // There was no .git before this call. Half a repository would refuse every later start.
      try { fs.rmSync(path.join(p.workspace, '.git'), { recursive: true, force: true, maxRetries: 5 }); } catch {}
      throw e;
    }
    return this.status(projectId);
  }
  // Copies a local repository into an empty workspace. The copy keeps no remote and no hooks, so
  // nothing done here can reach the original or the network. Only the desktop's folder dialog and
  // the command line call this; the loopback API cannot name a folder.
  async importRepo(projectId, source) {
    const p = this.h.project(projectId);
    if (typeof source !== 'string' || !source || source.length > 1000 || /[\x00-\x1f]/.test(source) || !path.isAbsolute(source)) throw Error('Give the full path of a local repository folder.');
    let real;
    try { real = fs.realpathSync(source); } catch { throw Error('That folder does not exist.'); }
    if (!fs.statSync(real).isDirectory() || !fs.existsSync(path.join(real, '.git'))) throw Error('That folder is not a Git repository (it has no .git).');
    if (within(real, this.h.folder) || within(this.h.folder, real)) throw Error('Choose a repository outside the colony\'s own folder.');
    if (fs.readdirSync(p.workspace).length) throw Error(`“${p.name}”'s folder is not empty. Import into a new, empty project.`);
    const exe = this.gitExe();
    if (!exe) throw Error('Git is not installed (or not on PATH). Install Git to import a repository.');
    // Git reads safe.directory from a config file only: the process that reads the source never sees
    // -c. So the clone gets a global file of the app's own, holding those lines and nothing else.
    const home = path.join(this.h.folder, 'clone-home'), config = path.join(home, '.gitconfig');
    fs.mkdirSync(home, { recursive: true, mode: 0o700 });
    fs.writeFileSync(config, '', { mode: 0o600 });
    // A clone asks about the .git folder itself, while people mark the folder that holds it.
    const trusted = this.personal().safe.flatMap((value) => {
      let names = false;
      try { names = path.isAbsolute(value) && fs.realpathSync(value) === real; } catch { /* a folder that has gone */ }
      return names ? [value, real, path.join(real, '.git')] : [value];
    });
    for (const value of trusted) this.git(null, ['config', '--file', config, '--add', 'safe.directory', value]);
    await new Promise((resolve, reject) => {
      const args = [...this.gitArgs(null), '-c', 'protocol.file.allow=always', 'clone', '-q', '--no-local', '--no-hardlinks', '--single-branch', '--no-tags', '--', real, p.workspace];
      const env = this.gitEnv({ HOME: home, XDG_CONFIG_HOME: home, GIT_CONFIG_GLOBAL: config }), child = spawn(exe, args, { cwd: this.h.folder, env, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
      let err = '';
      child.stderr.on('data', d => { err = (err + d).slice(-2000); });
      const timer = setTimeout(() => killTree(child, env), CLONE_TIMEOUT_MS);
      timer.unref?.();
      child.on('error', e => { clearTimeout(timer); reject(Error('Git could not run: ' + e.message)); });
      child.on('close', code => { clearTimeout(timer); code === 0 ? resolve() : reject(Error(/dubious ownership/.test(err) ? 'That folder belongs to another user of this computer, so Git does not trust it. If you do, mark it once in a terminal: git config --global --add safe.directory "' + real.replace(/\\/g, '/') + '"' : 'Git could not copy that repository: ' + (err.trim().split('\n').pop() || `exit ${code}`).slice(0, 300))); });
    }).catch((e) => {
      for (const n of fs.readdirSync(p.workspace)) fs.rmSync(path.join(p.workspace, n), { recursive: true, force: true }); // only what the failed copy made
      throw e;
    });
    this.git(p.workspace, ['remote', 'remove', 'origin'], { ok: [0, 2] });
    const base = this.git(p.workspace, ['rev-parse', 'HEAD']).out.trim();
    this.h.events.transaction(() => {
      this.h.run('UPDATE projects SET git_base=?, git_source=? WHERE id=?', base, real, p.id);
      this.h.events.append('git.repo', { project: p.name, action: 'import' });
    });
    return { ...this.status(projectId), pointers: this.pointers(p.workspace) };
  }
  // The Git LFS files a copy was left with as pointers, since no filter fetched their contents.
  pointers(ws) {
    return this.git(ws, ['ls-files', '-z', '--', ':(attr:filter=lfs)']).out.split('\0').filter((f) => {
      try { return !!f && tools.readText(path.join(ws, f), 200).text.startsWith('version https://git-lfs'); } catch { return false; }
    }).length;
  }
  // Everything a commit would include, against the last commit: stages into a throwaway index so
  // the repository's own index is never touched.
  diff(projectId, { file = null } = {}) {
    const p = this.repoOf(projectId);
    if (file != null) file = tools.inside(p.workspace, file).rel;
    const index = path.join(this.h.folder, `.diff-index-${randomUUID()}`);
    try {
      const real = path.join(p.workspace, '.git', 'index');
      if (fs.existsSync(real)) fs.copyFileSync(real, index);
      const env = this.gitEnv({ GIT_INDEX_FILE: index });
      const tooBig = this.stage(p.workspace, env).filter(f => !file || file === '.' || f.path === file || f.path.startsWith(file + '/'));
      const spec = ['--no-ext-diff', '--no-textconv', '--no-color', '--cached', 'HEAD', '--', ...(file && file !== '.' ? [file] : [])];
      const stat = this.git(p.workspace, ['diff', '--stat=100', ...spec], { env }).out;
      const text = this.git(p.workspace, ['diff', ...spec], { env }).out;
      const nested = this.links(p.workspace, env).filter((f) => !file || file === '.' || f === file || f.startsWith(file + '/') || file.startsWith(f + '/'));
      const notes = nested.map((f) => `${f}: ${NESTED}`).join('\n');
      const join = (a, b) => [a, b].filter(Boolean).join('\n');
      return { stat: join(stat.trim(), notes), text: clip(text, DIFF_MAX), cut: text.length > DIFF_MAX, empty: !text && !notes, tooBig, nested };
    } finally { fs.rmSync(index, { force: true }); }
  }
  log(projectId, { limit = 20 } = {}) {
    const p = this.repoOf(projectId);
    const n = Math.max(1, Math.min(100, limit | 0 || 20));
    if (!this.git(p.workspace, ['rev-parse', '--verify', '-q', 'HEAD'], { ok: [0, 1] }).out.trim()) return [];
    return this.commits(p.workspace, [`-n${n}`]);
  }
  commits(ws, args) {
    // Split at NUL, the one character that neither a subject nor a name can hold: with any other, a
    // commit could write a second line of the log, or have its own left out.
    const f = this.git(ws, ['log', '-z', '--format=%H%x00%h%x00%an%x00%at%x00%s', ...args]).out.split('\0'), out = [];
    for (let i = 0; i + 5 <= f.length; i += 5) out.push({ sha: f[i], short: f[i + 1], author: f[i + 2], at: Number(f[i + 3]) * 1000, subject: f[i + 4] });
    return out;
  }
  // The last commit, or null while the repository has none.
  head(projectId) {
    return this.git(this.repoOf(projectId).workspace, ['rev-parse', '--verify', '-q', 'HEAD'], { ok: [0, 1] }).out.trim() || null;
  }
  // The commits on the current branch that came after `sha` (null: all of them), newest first, and
  // how many there are. `rewritten` when `sha` is not part of this branch: the history was changed,
  // or another branch was switched to.
  commitsSince(projectId, sha, limit = 20) {
    const ws = this.repoOf(projectId).workspace;
    if (sha !== null && !/^[0-9a-f]{40,64}$/.test(sha)) throw Error('Name a commit by its full number.');
    if (!this.head(projectId)) return { commits: [], count: 0, rewritten: false };
    const kin = sha === null ? 0 : this.git(ws, ['merge-base', '--is-ancestor', sha, 'HEAD'], { ok: [0, 1, 128] }).code;
    if (kin === 128) return { commits: [], count: 0, rewritten: true }; // that commit is gone
    const range = sha === null ? 'HEAD' : `${sha}..HEAD`;
    const count = Number(this.git(ws, ['rev-list', '--count', range]).out);
    return { commits: this.commits(ws, [`-n${Math.max(1, Math.min(100, limit | 0 || 20))}`, range]), count, rewritten: kin === 1 };
  }
  // Stages everything and commits. The author is the agent, the workflow or the user's own Git name.
  commit(projectId, message, { by = 'user', author = null, agentId = null, taskId = null } = {}) {
    const p = this.repoOf(projectId);
    if (typeof message !== 'string' || !MESSAGE.test(message.trim())) throw Error('Write a commit message (1–500 characters).');
    // The last commit was made, and its record did not come through: that one is recorded first. When
    // nothing else is waiting, this is the same request coming again, and the commit is its answer.
    const kept = this.made.get(p.id);
    const lost = kept && !this.h.get("SELECT 1 AS x FROM events WHERE type='git.commit' AND json_extract(data,'$.sha')=?", kept.sha.slice(0, 12)) && this.git(p.workspace, ['rev-parse', 'HEAD']).out.trim() === kept.sha ? kept : null;
    if (lost) this.h.events.append('git.commit', { project: p.name, sha: lost.sha.slice(0, 12), files: lost.files, by: lost.by }, { agentId: lost.agentId, taskId: lost.taskId });
    const tooBig = this.stage(p.workspace), big = new Set(tooBig.map(f => f.path));
    this.refuseUnfiltered(p.workspace);
    const files = this.staged(p.workspace).length;
    if (!files && lost?.message === message.trim()) { const { by: _, agentId: __, taskId: ___, ...c } = lost; return c; }
    if (!files) throw Error(tooBig.length ? `Nothing to commit. ${leftOut(tooBig)} Everything else matches the last commit.` : 'Nothing to commit: the workspace matches the last commit.');
    let name = author, email = AUTHOR_EMAIL;
    if (!name) {
      try { const env = this.authorEnv(), get = (key) => this.git(p.workspace, ['config', '--get', key], { ok: [0, 1], env }).out.trim();
        name = get('user.name'); email = get('user.email') || AUTHOR_EMAIL; } catch {}
      name = name || 'LIMINAL OS user';
    }
    this.unread(p.workspace, big.size ? this.moved(p.workspace).filter(f => big.has(f)) : [], this.gitEnv(), (env) =>
      this.git(p.workspace, ['-c', `user.name=${name.replace(/[<>\n]/g, '')}`, '-c', `user.email=${email.replace(/[<>\n\s]/g, '')}`, 'commit', '-q', '--no-verify', '-m', message.trim()], { env }));
    const sha = this.git(p.workspace, ['rev-parse', 'HEAD']).out.trim();
    const c = { sha, short: sha.slice(0, 7), files, message: message.trim(), tooBig };
    this.made.set(p.id, { ...c, by, agentId, taskId });
    this.h.events.append('git.commit', { project: p.name, sha: sha.slice(0, 12), files, by }, { agentId, taskId });
    return c;
  }
  // The commits since the repository started (or was imported) as one mailbox patch, for
  // `git am` in the user's own checkout. This is the only way work leaves the workspace.
  patch(projectId) {
    const p = this.repoOf(projectId), s = this.status(projectId);
    if (!s.head || !s.commits) throw Error('There are no commits since the repository started. Commit the changes first.');
    const range = s.base ? [`${s.base}..HEAD`] : ['--root', 'HEAD'];
    const text = this.git(p.workspace, ['format-patch', '--stdout', '--no-color', '--no-signature', '--no-ext-diff', ...range]).out;
    if (text.length > PATCH_MAX) throw Error('The patch is larger than 4 MB.');
    return { project: p.name, commits: s.commits, uncommitted: !s.clean || s.tooBig.length > 0, text };
  }

  // ---- checks ------------------------------------------------------------------------------
  checkRow(id) {
    const r = this.h.get('SELECT * FROM checks WHERE id=?', id);
    if (!r) throw Error('No such check.');
    return r;
  }
  view(r) {
    const args = JSON.parse(r.args);
    const last = this.h.get('SELECT id, status, exit_code, started_at, finished_at FROM check_runs WHERE check_id=? ORDER BY started_at DESC, rowid DESC LIMIT 1', r.id);
    return { id: r.id, projectId: r.project_id, project: this.h.project(r.project_id).name, name: r.name, program: r.program, args, command: show(r.program, args),
      timeoutSeconds: r.timeout_sec, ask: !!r.ask, resolved: resolveProgram(r.program, scrubbedEnv(), [this.h.workspaces]), createdAt: r.created_at, updatedAt: r.updated_at,
      lastRun: last ? { id: last.id, status: last.status, exitCode: last.exit_code, startedAt: last.started_at, finishedAt: last.finished_at } : null };
  }
  check(id) { return this.view(this.checkRow(id)); }
  checks({ projectId = null } = {}) {
    if (projectId != null) this.h.project(projectId);
    return this.h.all(`SELECT * FROM checks ${projectId != null ? 'WHERE project_id=?' : ''} ORDER BY created_at, rowid`, ...(projectId != null ? [projectId] : [])).map(r => this.view(r));
  }
  byName(projectId, name) {
    const r = this.h.get('SELECT * FROM checks WHERE project_id=? AND name=?', projectId, String(name).trim().toLowerCase());
    return r ? this.view(r) : null;
  }
  normalize(input, existing = null) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('Invalid check.');
    for (const k of Object.keys(input)) if (!['projectId', 'name', 'program', 'args', 'timeoutSeconds', 'ask'].includes(k)) throw Error(`A check has no "${k}" setting.`);
    const projectId = existing ? existing.project_id : input.projectId;
    this.h.project(projectId);
    const name = String(input.name ?? existing?.name ?? '').trim().toLowerCase();
    if (!CHECK_NAME.test(name)) throw Error('A check name is 1–32 lowercase letters, digits or dashes, starting with a letter (for example "test").');
    const program = String(input.program ?? existing?.program ?? '').trim();
    if (!PROGRAM.test(program)) throw Error('Name the program only (for example npm, node, python or cargo), without a folder.');
    const args = input.args ?? (existing ? JSON.parse(existing.args) : []);
    if (!Array.isArray(args) || args.length > 20 || args.some(a => typeof a !== 'string' || !ARG.test(a))) throw Error('Give up to 20 arguments, each up to 200 characters.');
    const t = input.timeoutSeconds ?? existing?.timeout_sec ?? 600;
    if (!Number.isSafeInteger(t) || t < 5 || t > 3600) throw Error('The time limit is 5 to 3600 seconds.');
    const ask = input.ask ?? (existing ? !!existing.ask : true);
    if (typeof ask !== 'boolean') throw Error('"ask" is true or false.');
    return { projectId, name, program, args, timeoutSeconds: t, ask };
  }
  // Only people call this: the desktop asks for a native confirmation first, the CLI is the user
  // at a terminal, and the loopback API refuses.
  saveCheck(id, input) {
    const h = this.h, existing = id ? this.checkRow(id) : null;
    const c = this.normalize(input, existing);
    const clash = h.get('SELECT id FROM checks WHERE project_id=? AND name=?', c.projectId, c.name);
    if (clash && clash.id !== id) throw Error(`This project already has a check named “${c.name}”.`);
    if (!existing && h.get('SELECT COUNT(*) n FROM checks WHERE project_id=?', c.projectId).n >= MAX_CHECKS) throw Error(`A project has at most ${MAX_CHECKS} checks.`);
    const now = h.now(), newId = id || randomUUID();
    h.events.transaction(() => {
      if (existing) h.run('UPDATE checks SET name=?, program=?, args=?, timeout_sec=?, ask=?, updated_at=? WHERE id=?', c.name, c.program, JSON.stringify(c.args), c.timeoutSeconds, c.ask ? 1 : 0, now, id);
      else h.run('INSERT INTO checks(id,project_id,name,program,args,timeout_sec,ask,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)', newId, c.projectId, c.name, c.program, JSON.stringify(c.args), c.timeoutSeconds, c.ask ? 1 : 0, now, now);
      h.events.append('check.saved', { check: c.name, project: h.project(c.projectId).name, created: !existing });
    });
    return this.check(newId);
  }
  removeCheck(id) {
    const r = this.checkRow(id);
    this.h.events.transaction(() => {
      this.h.run('DELETE FROM checks WHERE id=?', id);
      this.h.events.append('check.deleted', { check: r.name, project: this.h.project(r.project_id).name });
    });
    return { id };
  }
  runView(r) {
    return { id: r.id, checkId: r.check_id, projectId: r.project_id, name: r.name, command: r.command, by: r.by, taskId: r.task_id, workflowRunId: r.run_id, stepId: r.step_id,
      status: r.status, exitCode: r.exit_code, output: r.output || '', startedAt: r.started_at, finishedAt: r.finished_at };
  }
  checkRun(id) {
    const r = this.h.get('SELECT * FROM check_runs WHERE id=?', id);
    if (!r) throw Error('No such check run.');
    return this.runView(r);
  }
  checkRuns({ checkId = null, projectId = null, limit = 20 } = {}) {
    const where = [], args = [];
    if (checkId) { where.push('check_id=?'); args.push(checkId); }
    if (projectId) { where.push('project_id=?'); args.push(projectId); }
    return this.h.all(`SELECT * FROM check_runs ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY started_at DESC, rowid DESC LIMIT ?`, ...args, Math.max(1, Math.min(100, limit | 0 || 20))).map(r => this.runView(r));
  }
  // Starts a check. Returns { id, done } where done resolves to the finished run. onDone runs
  // inside the transaction that records the result (the automation plant hooks in there).
  startCheck(checkId, { by = 'user', taskId = null, runId = null, stepId = null, signal = null, onDone = null } = {}) {
    const h = this.h, c = this.checkRow(checkId), p = h.project(c.project_id), args = JSON.parse(c.args);
    if (this.live.size >= MAX_RUNNING) throw Error(`${MAX_RUNNING} checks are already running. Wait for one to finish.`);
    const boxed = sandbox.isOn(h) ? sandbox.probe() : null;
    const id = randomUUID(), started = h.now(), command = show(c.program, args) + (boxed?.available ? ' (in a sandbox)' : '');
    // A check an agent's task ran is recorded against that task and agent, so the result stays traceable after old runs are pruned.
    const owner = taskId ? { taskId, agentId: h.get('SELECT agent_id FROM tasks WHERE id=?', taskId)?.agent_id ?? null } : {};
    h.events.transaction(() => {
      h.run("INSERT INTO check_runs(id,check_id,project_id,name,command,by,task_id,run_id,step_id,status,pid,started_at) VALUES(?,?,?,?,?,?,?,?,?,'running',?,?)",
        id, c.id, p.id, c.name, command, by, taskId, runId, stepId, process.pid, started);
      h.events.append('check.run', { runId: id, check: c.name, project: p.name, status: 'running', by }, owner);
    });
    let settle;
    const done = new Promise(r => { settle = r; });
    let finished = false;
    let guard = null;
    const finish = (status, exitCode, output) => {
      if (finished) return;
      finished = true;
      if (guard) {
        if (status !== 'passed' && /\.git\b.*(EROFS|Read-only file system)|(EROFS|Read-only file system).*\.git\b/i.test(output)) output += '\n[In the sandbox the project\'s .git is read-only, so a check cannot change the repository.]';
        try { output += guard.after(h.db.isOpen && !h.get("SELECT 1 FROM check_runs WHERE project_id=? AND status='running' AND id<>?", p.id, id)); }
        catch (e) { output += `\n[The .git folders could not be looked over afterwards: ${e.message}]`; }
      }
      const text = tail(tools.redact(output.replace(/\r\n/g, '\n')), OUT_KEEP);
      const at = h.now(), ms = Math.max(0, at - started);
      const record = () => {
        if (h.db.isOpen) h.events.transaction(() => {
          h.run('UPDATE check_runs SET status=?, exit_code=?, output=?, finished_at=? WHERE id=? AND status=?', status, exitCode, text, at, id, 'running');
          h.events.append('check.run', { runId: id, check: c.name, project: p.name, status, by, exitCode: exitCode ?? undefined, ms }, owner);
          this.prune(c.id);
          onDone?.(this.checkRun(id));
        });
      };
      const end = (note = '') => {
        this.live.delete(id);
        if (h.db.isOpen) h.changed();
        settle({ ...(h.db.isOpen && !note ? this.checkRun(id) : { id, status, exitCode, output: text + note }), ms });
      };
      // The check has run: a result the database refuses waits in the runner and is written later, and
      // the check stays live until then. With no runner to keep it, the result is told and says so.
      const unsaved = (e) => end(`\n[This result could not be saved: ${e.errstr || e.message}]`);
      try {
        const kept = h.keep(record);
        if (kept instanceof Promise) kept.then(() => end(), unsaved); else end();
      } catch (e) { if (refusedWrite(e)) return unsaved(e); end(); throw e; }
    };
    const env = scrubbedEnv();
    const exe = resolveProgram(c.program, env, [h.workspaces]);
    let spec;
    try {
      if (!exe) throw Error(`Could not find “${c.program}” on PATH. (The project folder is never searched for programs.)`);
      spec = launchSpec(exe, args, env);
      if (boxed?.available) guard = sandbox.guard(p.workspace);
      if (boxed) spec = sandbox.wrap(spec[0], spec[1], { cwd: p.workspace, env, keep: guard?.keep, probed: boxed });
    } catch (e) { finish('error', null, e.message); return { id, done }; }
    const chunks = []; let size = 0;
    const take = (d) => { chunks.push(d); size += d.length; while (size > BUF_MAX && chunks.length > 1) size -= chunks.shift().length; };
    let child;
    try {
      child = spawn(spec[0], spec[1], { ...spec[2], cwd: p.workspace, env, windowsHide: true, detached: !WIN, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) { finish('error', null, `Could not start ${c.program}: ${e.message}`); return { id, done }; }
    let why = null;
    const kill = (reason) => {
      if (finished || why) return;
      why = reason;
      if (WIN) killTree(child, env);
      else {
        try { process.kill(-child.pid, 'SIGTERM'); } catch {}
        setTimeout(() => { try { process.kill(-child.pid, 'SIGKILL'); } catch {} }, 2000).unref();
      }
    };
    this.live.set(id, { kill, guard, projectId: p.id, pid: child.pid });
    const timer = setTimeout(() => kill('timeout'), c.timeout_sec * 1000);
    timer.unref();
    const onAbort = () => kill('cancelled');
    if (signal) { if (signal.aborted) onAbort(); else signal.addEventListener('abort', onAbort, { once: true }); }
    child.stdout.on('data', take); child.stderr.on('data', take);
    child.on('error', (e) => { clearTimeout(timer); finish('error', null, `Could not start ${c.program}: ${e.message}`); });
    child.on('close', (code) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      const out = Buffer.concat(chunks).toString('utf8');
      if (why === 'timeout') finish('timeout', code, out + `\n[stopped after the ${c.timeout_sec} s time limit]`);
      else if (why) finish('cancelled', code, out + '\n[stopped]');
      else finish(code === 0 ? 'passed' : 'failed', code, out);
    });
    return { id, done };
  }
  cancelCheckRun(id) {
    const r = this.checkRun(id);
    if (r.status !== 'running') throw Error('That check run has already finished.');
    const live = this.live.get(id);
    if (!live) throw Error('That check is running in another LIMINAL OS process; stop it there.');
    live.kill('cancelled');
    return { id };
  }
  prune(checkId) {
    this.h.run(`DELETE FROM check_runs WHERE id IN (SELECT id FROM check_runs WHERE check_id=? AND status!='running' ORDER BY started_at DESC, rowid DESC LIMIT -1 OFFSET ?)`, checkId, KEEP_CHECK_RUNS);
  }
  // A check run whose process is gone (the app closed or crashed mid-run) is marked interrupted.
  recover() {
    const lost = this.h.all("SELECT id, name, project_id, by, pid, command FROM check_runs WHERE status='running'").filter(r => r.pid === process.pid ? !this.live.has(r.id) : !alive(r.pid));
    if (!lost.length) return [];
    this.h.events.transaction(() => {
      for (const r of lost) {
        this.h.run("UPDATE check_runs SET status='interrupted', output=COALESCE(output,'')||?, finished_at=? WHERE id=?", 'The app closed before this check finished, so its result is unknown.', this.h.now(), r.id);
        this.h.events.append('check.run', { runId: r.id, check: r.name, project: this.h.project(r.project_id).name, status: 'interrupted', by: r.by });
        if (r.by === 'workflow') this.h.automation.checkFinished(this.checkRun(r.id));
      }
    });
    for (const r of lost) if (r.command.endsWith('(in a sandbox)')) this.freeGit(r.project_id);
    return lost.map(r => r.id);
  }
  stopChecks() { for (const l of this.live.values()) l.kill('cancelled'); }
  close() {
    this.stopChecks();
    for (const l of this.live.values()) {
      if (!l.guard) continue;
      try { process.kill(-l.pid, 'SIGKILL'); } catch {} // the box must be gone before .git is freed
      this.freeGit(l.projectId, [...this.live.keys()]);
    }
  }
  // Removes the empty .git a boxed check leaves, unless a check still running needs it.
  freeGit(projectId, gone = []) {
    const running = this.h.all("SELECT id FROM check_runs WHERE project_id=? AND status='running'", projectId).filter((r) => !gone.includes(r.id));
    const file = path.join(this.h.project(projectId).workspace, '.git');
    if (!running.length && sandbox.placeholder(file)) fs.rmSync(file, { force: true });
  }

  // ---- agent tools -------------------------------------------------------------------------
  // Read-only git tools run synchronously; git_commit runs after its approval.
  tool(name, args, t) {
    if (name === 'git_status') {
      const s = this.status(t.projectId);
      if (!s.available) return 'Git is not installed on this computer.';
      if (!s.repo) return 'This project has no repository. The user can start one in the Engineering Lab.';
      const lines = [`Branch ${s.branch || '?'}, ${s.commits} commit${s.commits === 1 ? '' : 's'} since the repository started.`];
      if (s.changes.length) lines.push('Uncommitted changes:\n' + s.changes.map(c => `${c.code.padEnd(2)} ${c.path}`).join('\n') + (s.more ? `\n[${s.more} more]` : ''));
      else lines.push(s.nested.length ? 'No other uncommitted changes.' : 'No uncommitted changes.');
      for (const f of s.nested) lines.push(`${f}: ${NESTED}`);
      if (s.tooBig.length) lines.push(leftOut(s.tooBig));
      return clip(tools.redact(lines.join('\n')), tools.OUT_MAX);
    }
    if (name === 'git_diff') {
      const d = this.diff(t.projectId, { file: args.path || null });
      const left = d.tooBig.length ? leftOut(d.tooBig) + '\n' : '';
      return clip(tools.redact(left + (d.empty ? 'No changes against the last commit.' : `${d.stat}\n\n${d.text}`)), tools.OUT_MAX);
    }
    if (name === 'git_log') {
      const n = Number.parseInt(args.limit ?? '10', 10);
      const list = this.log(t.projectId, { limit: Number.isFinite(n) ? n : 10 });
      return list.length ? clip(list.map(c => `${c.short} ${new Date(c.at).toISOString().slice(0, 10)} ${c.author}: ${c.subject}`).join('\n'), tools.OUT_MAX) : 'No commits yet.';
    }
    if (name === 'git_commit') {
      const agent = this.h.agent(t.agentId);
      const c = this.commit(t.projectId, args.message, { by: 'agent', author: `${agent.name} (agent)`, agentId: t.agentId, taskId: t.id });
      return `Committed ${c.short}: ${c.message} (${count(c.files)}).${c.tooBig.length ? '\n' + tools.redact(leftOut(c.tooBig)) : ''}`;
    }
    throw Error(`${name} does not run here.`);
  }
  // Whether an agent's run_check call waits for the user. An unknown check does not (it fails).
  asks(projectId, args) { return this.byName(projectId, args?.name ?? '')?.ask ?? false; }
  async runForAgent(t, call, signal) {
    const c = this.byName(t.projectId, call.args.name);
    if (!c) {
      const names = this.checks({ projectId: t.projectId }).map(x => x.name);
      throw Error(`This project has no check named “${String(call.args.name).slice(0, 40)}”.${names.length ? ' Its checks: ' + names.join(', ') + '.' : ' The user has not defined any checks.'}`);
    }
    const a = this.h.get('SELECT created_at FROM approvals WHERE call_id=?', call.id);
    if (a && c.updatedAt > a.created_at) throw Error('The check was changed after the user approved this run, so it was not run. Ask again.');
    const { done } = await this.h.keep(() => {
      if (signal?.aborted) throw Error('Stopped before the check started.');
      return this.startCheck(c.id, { by: 'agent', taskId: t.id, signal });
    });
    const r = await done;
    const head = { passed: `Check “${c.name}” passed`, failed: `Check “${c.name}” failed (exit ${r.exitCode})`, timeout: `Check “${c.name}” ran out of time`,
      cancelled: `Check “${c.name}” was stopped`, error: `Check “${c.name}” could not run`, interrupted: `Check “${c.name}” was interrupted` }[r.status];
    return { ran: r.status === 'passed' || r.status === 'failed', status: r.status, ms: r.ms, text: clip(`${head}. Command: ${c.command}\n${r.output}`, tools.OUT_MAX) };
  }
  // What the approval card shows for a git_commit or run_check call.
  summary(call, t) {
    if (call.tool === 'run_check') {
      const c = this.byName(t.projectId, call.args.name);
      return c ? `Run the check “${c.name}” in the project folder: ${c.command}\n(${sandbox.words(this.h)}; time limit ${c.timeoutSeconds} s)` : `Run a check named “${String(call.args.name).slice(0, 40)}” (this project has none by that name).`;
    }
    if (call.tool === 'git_commit') {
      let stat = '', but = '';
      // Before the message: that is the agent's own text, and could say anything about what is left out.
      try { const d = this.diff(t.projectId); stat = d.stat; if (d.tooBig.length) but = `, except ${count(d.tooBig.length)} left out for being larger than ${size(COMMIT_FILE_MAX)}: ${named(d.tooBig, 3)},`; } catch (e) { stat = e.message; }
      return `Commit every change in the project repository${but} with the message:\n“${String(call.args.message).slice(0, 300)}”\n${stat.slice(0, 500)}`;
    }
    return null;
  }
}

module.exports = { DevTools, resolveProgram, realGit, launchSpec, scrubbedEnv, CHECK_NAME, CHECK_STATUS, AUTHOR_EMAIL, COMMIT_FILE_MAX, leftOut, MAX_CHECKS, MAX_RUNNING };
