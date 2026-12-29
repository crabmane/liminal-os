'use strict';
// The tools agents may call. Every file tool is confined to the task's project workspace:
// relative paths only, no "..", no symbolic links followed, size caps on everything.
// Risk decides what happens: read runs, write waits for an approval bound to that exact
// call, delegate starts a sub-task within the depth and fan-out caps, command runs one of the
// project's checks (waiting for approval unless the user turned that off for that check).
// There is no shell tool: an agent can run only a check a person defined (devtools.js), never
// a command of its own. The git tools (devtools.js) work only in the project's own repository.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const READ_MAX = 64 * 1024;
const WRITE_MAX = 256 * 1024;
const OUT_MAX = 16 * 1024;
const LIST_MAX = 200;
const WALK_MAX = 500;
const RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i;
const NOFOLLOW = fs.constants.O_NOFOLLOW || 0;
const NONBLOCK = fs.constants.O_NONBLOCK || 0;

const str = (description) => ({ type: 'string', description });
const TOOLS = Object.freeze({
  list_files: { risk: 'read', description: 'List the files and folders in a folder of the project workspace.',
    parameters: { type: 'object', properties: { path: str('Folder, relative to the workspace. Default: the workspace itself.') }, required: [] } },
  read_file: { risk: 'read', description: 'Read a text file from the project workspace (first 64 KB).',
    parameters: { type: 'object', properties: { path: str('File path, relative to the workspace.') }, required: ['path'] } },
  search_files: { risk: 'read', description: 'Find lines containing some text in the workspace\'s text files.',
    parameters: { type: 'object', properties: { query: str('Text to look for (not case sensitive).') }, required: ['query'] } },
  write_file: { risk: 'write', description: 'Create or replace a text file in the project workspace. The user must approve each write.',
    parameters: { type: 'object', properties: { path: str('File path, relative to the workspace.'), content: str('The whole new file content.') }, required: ['path', 'content'] } },
  delegate: { risk: 'delegate', description: 'Hand part of the work to another agent of the colony by name and wait for its result.',
    parameters: { type: 'object', properties: { agent: str('Name of the agent to ask.'), title: str('Short title for the sub-task.'), goal: str('What the agent should do and report back.') }, required: ['agent', 'title', 'goal'] } },
  recall: { risk: 'read', description: 'Search the colony memory you may read (your notes, your department\'s, this project\'s and colony knowledge) by keywords.',
    parameters: { type: 'object', properties: { query: str('Keywords to look for.') }, required: ['query'] } },
  git_status: { risk: 'read', description: 'Show the project repository: branch, commits since it started, and uncommitted changes.',
    parameters: { type: 'object', properties: {}, required: [] } },
  git_diff: { risk: 'read', description: 'Show what changed in the workspace since the last commit (first 16 KB). Optionally one file or folder.',
    parameters: { type: 'object', properties: { path: str('A file or folder, relative to the workspace. Default: everything.') }, required: [] } },
  git_log: { risk: 'read', description: 'List recent commits of the project repository.',
    parameters: { type: 'object', properties: { limit: str('How many commits, 1–100 (default 10).') }, required: [] } },
  git_commit: { risk: 'write', description: 'Commit every change in the workspace to the project repository. The user must approve each commit. Nothing is pushed anywhere.',
    parameters: { type: 'object', properties: { message: str('The commit message, one line.') }, required: ['message'] } },
  run_check: { risk: 'command', description: 'Run one of the checks the user defined for this project (for example "test" or "build") and get its result and the end of its output. You cannot run any other command.',
    parameters: { type: 'object', properties: { name: str('The check\'s name.') }, required: ['name'] } },
  remember: { risk: 'write', description: 'Save a note to colony memory for later tasks. The user must approve each one.',
    parameters: { type: 'object', properties: { title: str('Short title.'), body: str('The note, up to 8000 characters.'), scope: str('"agent" (your own notes, the default), "department" or "project".'),
      kind: str('"note" (the default), "preference", "decision" or "outcome".') }, required: ['title', 'body'] } },
});
const definitions = (names = Object.keys(TOOLS)) => names.map(name => ({ type: 'function', function: { name, description: TOOLS[name].description, parameters: TOOLS[name].parameters } }));

// Stable JSON so the same call always hashes the same way.
function canonical(v) {
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
  return JSON.stringify(v);
}
const digest = (tool, args) => createHash('sha256').update(tool + '\n' + canonical(args)).digest('hex');

// Returns an error message for arguments that do not fit the tool, or null.
function checkArgs(name, args) {
  const tool = TOOLS[name];
  if (!tool) return `There is no tool named "${String(name).slice(0, 60)}". Use one of: ${Object.keys(TOOLS).join(', ')}.`;
  if (!args || typeof args !== 'object' || Array.isArray(args)) return 'The arguments must be a JSON object.';
  const props = tool.parameters.properties;
  for (const k of Object.keys(args)) if (!Object.hasOwn(props, k)) return `${name} takes no "${k}" argument.`;
  for (const k of tool.parameters.required) if (typeof args[k] !== 'string') return `${name} needs "${k}" as text.`;
  for (const k of Object.keys(args)) if (typeof args[k] !== 'string') return `"${k}" must be text.`;
  return null;
}

// Secrets that look like keys are masked before tool output is stored or shown to a model.
const SECRETS = [/\blmcp_[A-Za-z0-9_-]{43}/g, /\bsk-[A-Za-z0-9_-]{20,}/g, /\bgh[pousr]_[A-Za-z0-9]{30,}/g, /\bgithub_pat_[A-Za-z0-9_]{40,}/g, /\bglpat-[A-Za-z0-9_-]{20,}/g,
  /\b[rs]k_(?:live|test)_[A-Za-z0-9]{16,}/g, /\bhf_[A-Za-z0-9]{30,}/g, /\bnpm_[A-Za-z0-9]{36}\b/g, /\bAKIA[0-9A-Z]{16}\b/g, /\bxox[abprs]-[A-Za-z0-9-]{10,}/g,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, /\bAIza[0-9A-Za-z_-]{35}\b/g];
const redact = (s) => SECRETS.reduce((t, re) => t.replace(re, '[redacted secret]'), s);
// The characters that show nothing or turn the reading direction, so that one name looks like another.
// One set for every path that is shown, the same as place() has on the page: a “?” in a sentence, and
// a code in a terminal (cli.js), which would obey some of them.
const UNSEEN = /[\p{Default_Ignorable_Code_Point}\p{Cc}\u2028\u2029\u2800\ufff9-\ufffb]/gu;
const legible = (s) => s.replace(UNSEEN, '?');
// Quoted data is handed to a model between a line of <<< and a line of >>>. A line of the data
// that begins with either is set off, so the data cannot end its own block.
const unmark = (s) => String(s).replace(/^([ \t]*)(<<<|>>>)/gm, '$1| $2');
const clip = (s, max = OUT_MAX) => (s.length > max ? s.slice(0, max) + `\n[cut at ${max} characters]` : s);

// A repository's own folder holds settings that can name a program for Git to run (a filter or a
// text conversion, switched on by a .gitattributes line). A file tool that could write there would
// turn one approved write into a program run, so no file tool reaches it, to read or to write.
// The test is the one Git itself makes for a tree entry: any letter case, the short name Windows
// gives the folder, and the characters macOS leaves out when it compares names.
const HFS_IGNORED = /[\u200c-\u200f\u202a-\u202e\u206a-\u206f\ufeff]/g;
const repoFolder = (name) => { const n = name.replace(HFS_IGNORED, '').toLowerCase(); return n === '.git' || /^git~\d+$/.test(n); };

function inside(root, rel = '.') {
  if (typeof rel !== 'string' || rel.length > 400 || /[\x00-\x1f]/.test(rel)) throw Error('Give a short relative path.');
  const norm = rel.replace(/\\/g, '/');
  if (norm.startsWith('/') || /^[a-zA-Z]:/.test(norm) || norm.includes(':')) throw Error('Use a path relative to the project workspace.');
  const parts = norm.split('/').filter(p => p && p !== '.');
  if (parts.includes('..')) throw Error('Paths must stay inside the project workspace.');
  if (parts.some(p => RESERVED.test(p) || /[<>"|?*]/.test(p) || /[ .]$/.test(p))) throw Error('That file name is not allowed.');
  if (parts.some(repoFolder)) throw Error('The repository folder (.git) is not reached through file tools. Use the repository tools.');
  let cur = root;
  for (const p of parts) {
    cur = path.join(cur, p);
    let st;
    try { st = fs.lstatSync(cur); } catch (e) { if (e.code === 'ENOENT') break; throw e; }
    if (st.isSymbolicLink()) throw Object.assign(Error('Symbolic links are not followed.'), { why: 'link' }); // `why`: for the caller, as in media-files.js
  }
  return { abs: path.join(root, ...parts), rel: parts.join('/') || '.' };
}

function readText(abs, max) {
  // Non-blocking open: a named pipe or device in the workspace must not hang the harness.
  const fd = fs.openSync(abs, fs.constants.O_RDONLY | NOFOLLOW | NONBLOCK);
  try {
    const st = fs.fstatSync(fd);
    if (!st.isFile()) throw Error('That is not a file.');
    const buf = Buffer.alloc(Math.min(st.size, max));
    const n = fs.readSync(fd, buf, 0, buf.length, 0);
    const data = buf.subarray(0, n);
    if (data.includes(0)) throw Error('That file is not text.');
    return { text: data.toString('utf8'), cut: st.size > max, size: st.size };
  } finally { fs.closeSync(fd); }
}

// What a write would replace: 'absent' or the SHA-256 of the file's bytes. Null when the path is
// one the write itself will refuse.
function fileState(args, workspace) {
  let fd = null;
  try {
    const { abs } = inside(fs.realpathSync(workspace), args.path);
    let st;
    try { st = fs.lstatSync(abs); } catch (e) { return e.code === 'ENOENT' ? 'absent' : null; }
    if (!st.isFile()) return null;
    fd = fs.openSync(abs, fs.constants.O_RDONLY | NOFOLLOW | NONBLOCK);
    const hash = createHash('sha256'), chunk = Buffer.alloc(65536);
    for (let n; (n = fs.readSync(fd, chunk, 0, chunk.length, null)) > 0;) hash.update(chunk.subarray(0, n));
    return hash.digest('hex');
  } catch { return null; }
  finally { if (fd !== null) fs.closeSync(fd); }
}
function* walk(root, dir = root, count = { n: 0 }) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (count.n >= WALK_MAX) return;
    if (e.isSymbolicLink() || repoFolder(e.name)) continue;
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) yield* walk(root, abs, count);
    else if (e.isFile()) { count.n++; yield abs; }
  }
}

// Runs one already-approved (or read-only) file tool. Returns the text the model sees.
function run(name, args, workspace, { was } = {}) {
  const root = fs.realpathSync(workspace);
  if (name === 'list_files') {
    const { abs, rel } = inside(root, args.path);
    const entries = fs.readdirSync(abs, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    const lines = entries.slice(0, LIST_MAX).map(e => e.isSymbolicLink() ? e.name + ' (link, not followed)' : e.isDirectory() ? e.name + '/' : e.name);
    if (entries.length > LIST_MAX) lines.push(`[${entries.length - LIST_MAX} more not shown]`);
    return clip(redact(`${rel}:\n` + (lines.join('\n') || '(empty)')));
  }
  if (name === 'read_file') {
    const { abs, rel } = inside(root, args.path);
    const r = readText(abs, READ_MAX);
    return clip(redact(r.text + (r.cut ? `\n[${rel} is ${r.size} bytes; only the first ${READ_MAX} were read]` : '')));
  }
  if (name === 'search_files') {
    const q = args.query.trim().toLowerCase();
    if (!q || q.length > 200) throw Error('Give 1–200 characters to look for.');
    const hits = [];
    for (const abs of walk(root)) {
      let r; try { r = readText(abs, WRITE_MAX); } catch { continue; }
      r.text.split('\n').forEach((line, i) => { if (hits.length < 50 && line.toLowerCase().includes(q)) hits.push(`${path.relative(root, abs).split(path.sep).join('/')}:${i + 1}: ${line.slice(0, 200)}`); });
      if (hits.length >= 50) break;
    }
    return clip(redact(hits.join('\n') || 'No matches.'));
  }
  if (name === 'write_file') {
    const { abs, rel } = inside(root, args.path);
    if (rel === '.') throw Error('Name a file to write.');
    const bytes = Buffer.from(args.content, 'utf8');
    let now = null;
    try { now = fs.lstatSync(abs); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    if (now && !now.isFile()) throw Error('That is not a file.');
    if (bytes.length > WRITE_MAX) throw Error(`A file may be at most ${WRITE_MAX / 1024} KB.`);
    // The approval was for the file as it was when it was asked.
    if (was && fileState(args, workspace) !== was) throw Error('That file changed after you asked. Read it again and propose the write again.');
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    inside(root, args.path); // the folders just made are real folders, not links
    // Opened without truncating, so nothing changes until the file is known to be an ordinary
    // file with one name: a hard link would carry the write to a file outside the workspace.
    const fd = fs.openSync(abs, fs.constants.O_WRONLY | fs.constants.O_CREAT | NOFOLLOW | NONBLOCK, 0o600);
    try {
      const st = fs.fstatSync(fd);
      if (!st.isFile()) throw Error('That is not a file.');
      if (st.nlink > 1) throw Error('That file has another name (a hard link), so the write could reach outside the workspace. It was not changed.');
      fs.ftruncateSync(fd, 0);
      fs.writeSync(fd, bytes, 0, bytes.length, 0);
    } finally { fs.closeSync(fd); }
    return `Wrote ${bytes.length} bytes to ${rel}.`;
  }
  throw Error(`${name} does not run here.`);
}

// What the approval card shows: the tool, the file and the start of the content.
const SUMMARY_MAX = 600;
function summary(name, args) {
  if (name === 'remember') return `Save to ${String(args.scope || 'agent').slice(0, 20)} memory: “${String(args.title).slice(0, 120)}”\n${String(args.body || '').slice(0, 600)}`;
  if (name === 'write_file') {
    const content = String(args.content || ''), chars = Array.from(content);
    // An approval is for the whole file. When only its start fits here, the summary says so, so that nobody approves the rest unread without knowing it.
    // Whole characters are counted and cut, never half of a pair.
    return `Write ${Buffer.byteLength(content, 'utf8')} bytes to ${String(args.path).slice(0, 200)}:\n${chars.slice(0, SUMMARY_MAX).join('')}`
      + (chars.length > SUMMARY_MAX ? `\n[These are the first ${SUMMARY_MAX} of ${chars.length} characters. Read the whole file before you approve: the Approval Office shows it, and so does "approvals show".]` : '');
  }
  return `${name} ${canonical(args).slice(0, 400)}`;
}

module.exports = { TOOLS, definitions, digest, canonical, checkArgs, run, fileState, inside, repoFolder, readText, redact, UNSEEN, legible, unmark, summary, OUT_MAX, SUMMARY_MAX };
