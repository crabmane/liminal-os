'use strict';

// Source-only, fixed operation: Godot remains the owner of approvals and receipts.
const { spawnSync } = require('node:child_process');
const path = require('node:path');

// Preserve standard executable lookup and the user's normal Godot profile location;
// do not pass provider keys or unrelated environment settings into the child.
const environment = new Set(['PATH', 'HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA',
  'XDG_DATA_HOME', 'XDG_CONFIG_HOME', 'XDG_CACHE_HOME', 'TMPDIR', 'TMP', 'TEMP',
  'SYSTEMROOT', 'WINDIR', 'LANG', 'LC_ALL']);
const reject = (state) => ({ version: 1, ok: false, state });

function run(argv) {
  const preflight = argv.length === 1 && argv[0] === '--preflight';
  const trace = argv.length === 2 && argv[0] === '--trace-task' &&
    /^[1-9][0-9]{0,8}$/.test(argv[1]);
  if (argv.length && !preflight && !trace) return reject('invalid_options');
  const project = path.resolve(__dirname, '../editions/godot');
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => environment.has(key.toUpperCase())));
  const child = spawnSync('godot', [
    '--headless', '--path', project, '--script', (preflight || trace) ? 'res://src/runtime_status.gd' : 'res://src/offline_worker.gd',
    '--', ...(trace ? ['--task-trace', argv[1]] : [preflight ? '--arcade-preflight' : '--arcade-worker'])
  ], { cwd: project, env, shell: false, windowsHide: true, encoding: 'utf8', maxBuffer: 16384, timeout: 15000 });
  if (child.error?.code === 'ENOENT') return reject('godot_not_found');
  if (child.error || child.signal) return reject('worker_unavailable');
  if (child.status === 1) return reject('refused_or_unsaved');
  if (child.status !== 0) return reject('worker_unavailable');
  let reply;
  try { reply = JSON.parse(child.stdout.trim().split(/\r?\n/).at(-1)); } catch { return reject('invalid_response'); }
  if (trace) {
    const states = new Set(['queued', 'running', 'done', 'failed', 'cancelled']);
    if (reply?.version !== 1 || reply.operation !== 'task_trace' || reply.edition !== 'godot' ||
        typeof reply.available !== 'boolean' || !Array.isArray(reply.recent) ||
        reply.recent.length > 16 || !reply.recent.every((value) => states.has(value)) ||
        (reply.available ? !states.has(reply.state) : reply.state !== null || reply.recent.length !== 0))
      return reject('invalid_response');
    return { version: 1, ok: true, operation: 'task_trace', edition: 'godot',
      available: reply.available, state: reply.state, recent: reply.recent };
  }
  if (preflight) {
    const allowed = ['no_ticket', 'profile_unavailable', 'paused', 'invalid_or_expired',
      'not_arcade_ticket', 'approval_changed', 'writer_present', 'ready_for_worker_check'];
    if (reply?.version !== 1 || reply.operation !== 'arcade_preflight' ||
        !allowed.includes(reply.state)) return reject('invalid_response');
    return { version: 1, ok: true, operation: 'arcade_preflight', state: reply.state };
  }
  if (reply?.version !== 1 || reply.ok !== true || reply.state !== 'done' ||
      !Number.isSafeInteger(reply.task) || reply.task < 1 || reply.task > 64) return reject('invalid_response');
  return { version: 1, ok: true, task: reply.task, state: 'done' };
}

if (require.main === module) {
  const reply = run(process.argv.slice(2));
  console.log(JSON.stringify(reply));
  process.exitCode = reply.ok ? 0 : 1;
}
