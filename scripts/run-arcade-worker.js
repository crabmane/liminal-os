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
  if (argv.length) return reject('invalid_options');
  const project = path.resolve(__dirname, '../editions/godot');
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => environment.has(key.toUpperCase())));
  const child = spawnSync('godot', [
    '--headless', '--path', project, '--script', 'res://src/offline_worker.gd', '--', '--arcade-worker'
  ], { cwd: project, env, shell: false, windowsHide: true, encoding: 'utf8', maxBuffer: 16384, timeout: 15000 });
  if (child.error?.code === 'ENOENT') return reject('godot_not_found');
  if (child.error || child.signal) return reject('worker_unavailable');
  if (child.status === 1) return reject('refused_or_unsaved');
  if (child.status !== 0) return reject('worker_unavailable');
  let reply;
  try { reply = JSON.parse(child.stdout.trim().split(/\r?\n/).at(-1)); } catch { return reject('invalid_response'); }
  if (reply?.version !== 1 || reply.ok !== true || reply.state !== 'done' ||
      !Number.isSafeInteger(reply.task) || reply.task < 1 || reply.task > 64) return reject('invalid_response');
  return { version: 1, ok: true, task: reply.task, state: 'done' };
}

if (require.main === module) {
  const reply = run(process.argv.slice(2));
  console.log(JSON.stringify(reply));
  process.exitCode = reply.ok ? 0 : 1;
}
