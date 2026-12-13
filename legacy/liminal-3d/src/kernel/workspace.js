// Project workspace (spec §14, §22): one read-only view of everything recorded about a project.
// Data comes only from the project folder, git and the kernel's own tables; nothing is invented.
// This is the user's own view, so it reads directly (read-only) rather than through the agent broker.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const DOC = /^(readme|changelog|contributing|license|licence)(\.[a-z]+)?$/i;

function git(cwd, args) {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8', timeout: 5000, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
  } catch { return null; }
}

function files(root) {
  let entries;
  try { entries = fs.readdirSync(root, { withFileTypes: true }); } catch { return { entries: [], total: 0 }; }
  const list = entries.filter((e) => !e.name.startsWith('.') || e.name === '.github')
    .map((e) => {
      let size = null, modifiedAt = null;
      try { const st = fs.statSync(path.join(root, e.name)); size = e.isFile() ? st.size : null; modifiedAt = st.mtimeMs; } catch { /* unreadable */ }
      return { name: e.name, type: e.isDirectory() ? 'dir' : 'file', size, modifiedAt };
    })
    .sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'dir' ? -1 : 1));
  return { entries: list.slice(0, 60), total: list.length };
}

function docs(root) {
  const out = [];
  const add = (rel) => {
    try {
      const text = fs.readFileSync(path.join(root, rel), 'utf8').slice(0, 4000);
      const first = text.split(/\r?\n/).find((l) => l.trim())?.replace(/^#+\s*/, '').trim() ?? '';
      out.push({ path: rel.split(path.sep).join('/'), firstLine: first.slice(0, 160) });
    } catch { /* unreadable */ }
  };
  try { for (const e of fs.readdirSync(root, { withFileTypes: true })) if (e.isFile() && DOC.test(e.name)) add(e.name); } catch { /* missing */ }
  try {
    for (const e of fs.readdirSync(path.join(root, 'docs'), { withFileTypes: true })) {
      if (out.length >= 20) break;
      if (e.isFile() && /\.(md|txt)$/i.test(e.name)) add(path.join('docs', e.name));
    }
  } catch { /* no docs folder */ }
  return out;
}

function gitInfo(root) {
  const status = git(root, ['status', '--porcelain=v1', '--branch']);
  if (status == null) return { isRepo: false };
  const lines = status.split(/\r?\n/).filter(Boolean);
  const head = lines[0]?.startsWith('## ') ? lines.shift().slice(3) : '';
  const log = git(root, ['log', '-8', '--no-color', '--pretty=format:%h%x1f%cr%x1f%an%x1f%s']) ?? '';
  return {
    isRepo: true,
    branch: head.split('...')[0],
    changed: lines.length,
    changedFiles: lines.slice(0, 15).map((l) => l.slice(3)),
    commits: log.split('\n').filter(Boolean).map((l) => { const [hash, when, author, subject] = l.split('\x1f'); return { hash, when, author, subject }; }),
  };
}

function projectWorkspace(k, projectId) {
  const project = k.listProjects().find((p) => p.id === projectId);
  if (!project) throw new Error(`No project with id ${projectId}`);
  const tasks = k.db.prepare(`SELECT t.id, t.kind, t.title, t.status, t.error, t.created_at, t.finished_at, t.goal_id, a.name AS agent_name
    FROM tasks t LEFT JOIN agents a ON a.id = t.agent_id WHERE t.project_id = ? ORDER BY t.id DESC LIMIT 30`).all(projectId);
  const agents = k.db.prepare(`SELECT a.name, t.id AS task_id, t.status, t.title,
    (SELECT l.tool FROM execution_logs l WHERE l.task_id = t.id ORDER BY l.id DESC LIMIT 1) AS tool FROM tasks t JOIN agents a ON a.id = t.agent_id
    WHERE t.project_id = ? AND t.status IN ('running','verifying','waiting_approval') ORDER BY t.id`).all(projectId);
  const history = k.db.prepare(`SELECT l.id, l.at, l.task_id, l.tool, l.decision, l.outcome, l.detail FROM execution_logs l
    JOIN tasks t ON t.id = l.task_id WHERE t.project_id = ? ORDER BY l.id DESC LIMIT 40`).all(projectId);
  const lastTest = k.db.prepare(`SELECT l.at, l.outcome, l.detail FROM execution_logs l JOIN tasks t ON t.id = l.task_id
    WHERE t.project_id = ? AND l.tool = 'tests.run' AND l.outcome IS NOT NULL ORDER BY l.id DESC LIMIT 1`).get(projectId) ?? null;
  // What agents read or searched here (§22 research room). Only the path or search term leaves the
  // kernel, never file contents or other arguments.
  const research = k.db.prepare(`SELECT l.at, l.tool, l.args, l.outcome FROM execution_logs l JOIN tasks t ON t.id = l.task_id
    WHERE t.project_id = ? AND l.tool IN ('fs.read', 'fs.search', 'fs.list') ORDER BY l.id DESC LIMIT 12`).all(projectId).map((r) => {
    let a = {};
    try { a = JSON.parse(r.args) ?? {}; } catch { /* unreadable args */ }
    return { at: r.at, tool: r.tool, outcome: r.outcome, what: String(a.path ?? a.pattern ?? a.query ?? '.').slice(0, 80) };
  });
  const goals = k.goals.list().filter((g) => g.project_id === projectId);
  const live = !project.missing;
  return {
    project,
    goals,
    tasks,
    agents,
    history,
    research,
    tests: { lastRun: lastTest },
    files: live ? files(project.path) : { entries: [], total: 0 },
    docs: live ? docs(project.path) : [],
    git: live ? gitInfo(project.path) : { isRepo: false },
  };
}

module.exports = { projectWorkspace };
