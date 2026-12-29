'use strict';
// Checks in a sandbox, on Linux, with bubblewrap. Inside it a check has no network, sees the system's
// programs read-only, the project folder and an empty home, and nothing else of the person's files.
// .git is read-only there: the app runs Git in that folder later, outside the box.
// The owner turns it on per world. While it is on, a check that cannot be boxed does not run.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { spawnSync } = require('node:child_process');

const KEY = 'checks.sandbox';
const BWRAP = ['/usr/bin', '/bin', '/usr/local/bin']; // fixed: never the PATH a project could shape
const HOME = '/tmp/home';
const NOT_HERE = 'There is no sandbox for checks on this system.';

const isOn = (h) => h.get('SELECT value FROM settings WHERE key=?', KEY)?.value === 'on';
function setOn(h, on) {
  h.run('INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', KEY, on ? 'on' : 'off');
}

const holds = (dir, child) => { const r = path.relative(dir, child); return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)); };
// Where a folder sits under home, or null when it is outside it.
const under = (home, dir) => (holds(home, dir) ? path.relative(home, dir).split(path.sep).filter(Boolean) : null);
// Too broad to show a check: home or above it, a dot-folder such as ~/.cargo, or ~/.local/share.
function broad(dir, home) {
  if (holds(dir, home)) return true;
  const p = under(home, dir);
  return !!p && p[0].startsWith('.') && (p.length === 1 || (p.length === 2 && ['share', 'lib', 'state'].includes(p[1])));
}
// The folders a program needs beside /usr. Its install folder is taken whole (node's lib beside its
// bin). Under home that is only done for a folder that is plainly one install, never ~/.local or the
// like: then just the bin folder, and the package the program belongs to.
function programBinds(program, home) {
  let real = program, homes = [home];
  try { real = fs.realpathSync(program); } catch {}
  try { homes.push(fs.realpathSync(home)); } catch {}
  const out = new Set();
  for (const file of [program, real]) {
    if (holds('/usr', file)) continue;
    const bin = path.dirname(file);
    let dir = path.basename(bin) === 'bin' ? path.dirname(bin) : bin;
    const wide = (d) => homes.some((h) => broad(d, h));
    // A folder right in home is taken for one install only when its name carries a version.
    const plain = homes.some((h) => { const p = under(h, dir); return p?.length === 1 && !/\d/.test(p[0]); });
    if (dir !== bin && (wide(dir) || plain)) dir = bin;
    out.add(wide(dir) ? file : dir);
    const pack = /^(.*[\\/]node_modules[\\/](?:@[^\\/]+[\\/])?[^\\/]+)[\\/]/.exec(file);
    if (pack && homes.some((h) => holds(h, file))) out.add(pack[1]);
  }
  return [...out];
}

const LOOK_MAX = 500000;
// Every .git below the project folder, keyed by place and identity, so a swapped one counts as new.
function gitEntries(root) {
  const found = new Map(), todo = [root];
  let seen = 0;
  while (todo.length) {
    const dir = todo.pop();
    let list;
    try { list = fs.readdirSync(dir, { withFileTypes: true }); }
    catch (e) {
      if (e.code !== 'EACCES') continue;
      try { fs.chmodSync(dir, 0o700); list = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    }
    for (const e of list) {
      if (++seen > LOOK_MAX) return { found, all: false };
      const abs = path.join(dir, e.name);
      if (e.name === '.git') {
        try { const s = fs.lstatSync(abs); found.set(abs, { id: `${s.dev}:${s.ino}`, link: s.isSymbolicLink() }); } catch {}
      } else if (e.isDirectory()) todo.push(abs);
    }
  }
  return { found, all: true };
}
// The renamed folder keeps itself out of the project's commits. A link the check left there is removed, not followed.
function hide(dir) {
  try {
    if (!fs.lstatSync(dir).isDirectory()) return;
    const file = path.join(dir, '.gitignore');
    fs.rmSync(file, { recursive: true, force: true });
    fs.writeFileSync(file, '*\n', { flag: 'wx' });
  } catch { /* it then only shows as new files */ }
}
const placeholder = (file) => { try { const s = fs.lstatSync(file); return s.isFile() && s.size === 0; } catch { return false; } };

// Around one boxed check. Before: every .git there is gets mounted read-only, and where the project
// has none an empty file holds the name so that none can be made. After: a .git the check made deeper
// down is renamed, so that nothing later trusts it; one that was only moved keeps its name. `alone` says no other check still needs the file.
function guard(cwd) {
  const own = path.join(cwd, '.git');
  try { fs.writeFileSync(own, '', { flag: 'wx', mode: 0o444 }); }
  catch (e) { if (e.code !== 'EEXIST') throw e; }
  if (fs.lstatSync(own).isSymbolicLink()) throw Error('The check did not run. The project\'s .git is a link, which the sandbox cannot protect.');
  const before = gitEntries(cwd);
  if (!before.all) throw Error('The check did not run. The project folder is too large to look through for .git folders.');
  // A link is left out: it is not mounted, so the number it frees could be taken by a new folder.
  const known = new Set([...before.found.values()].filter((v) => !v.link).map((v) => v.id));
  return {
    keep: [...before.found].filter(([, v]) => !v.link).map(([file]) => file),
    after(alone) {
      const notes = [];
      if (alone && placeholder(own)) fs.rmSync(own, { force: true });
      const now = gitEntries(cwd);
      if (!now.all) notes.push('The project folder is now too large to look through for new .git folders.');
      for (const [file, v] of now.found) {
        if (file === own || known.has(v.id) || before.found.get(file)?.id === v.id) continue;
        let to = file + '-from-check';
        for (let n = 2; fs.existsSync(to); n++) to = `${file}-from-check-${n}`;
        const name = (f) => path.relative(cwd, f).split(path.sep).join('/');
        try { fs.renameSync(file, to); hide(to); notes.push(`The check made ${name(file)}. It was renamed to ${name(to)} so that Git does not trust it.`); }
        catch { notes.push(`The check made ${name(file)}, and it could not be renamed. Look at it before using Git there.`); }
      }
      return notes.map((n) => `\n[${n}]`).join('');
    },
  };
}

// The bwrap command for one program: [file, args, options], the shape launchSpec gives.
function args(program, programArgs, { cwd, env, keep = [], network = false, home = os.homedir(), exists = fs.existsSync, link = linkOf }) {
  // No capabilities: as root a check could otherwise unmount the read-only .git and write under it.
  const a = ['--unshare-all', '--cap-drop', 'ALL', ...(network ? ['--share-net'] : []), '--die-with-parent', '--new-session', '--ro-bind', '/usr', '/usr'];
  for (const dir of ['/bin', '/sbin', '/lib', '/lib32', '/lib64']) {
    const to = link(dir);
    if (to) a.push('--symlink', to, dir);
    else if (exists(dir)) a.push('--ro-bind', dir, dir);
  }
  for (const f of ['/etc/ld.so.cache', '/etc/alternatives', ...(network ? ['/etc/ssl', '/etc/resolv.conf'] : [])]) a.push('--ro-bind-try', f, f);
  a.push('--proc', '/proc', '--dev', '/dev', '--tmpfs', '/tmp', '--dir', HOME);
  for (const dir of programBinds(program, home)) a.push('--ro-bind', dir, dir);
  if (cwd) {
    a.push('--bind', cwd, cwd);
    const own = path.join(cwd, '.git');
    for (const git of new Set([...(exists(own) ? [own] : []), ...keep])) a.push('--ro-bind', git, git);
    a.push('--chdir', cwd);
  }
  a.push('--clearenv');
  const drop = /^(HOME|USERPROFILE|HOMEDRIVE|HOMEPATH|APPDATA|LOCALAPPDATA|TMP|TEMP|TMPDIR|XDG_.*)$/i;
  for (const [k, v] of Object.entries(env || {})) if (!drop.test(k)) a.push('--setenv', k, v);
  a.push('--setenv', 'HOME', HOME, '--setenv', 'TMPDIR', '/tmp', '--', program, ...programArgs);
  return a;
}
function linkOf(dir) { try { return fs.readlinkSync(dir); } catch { return null; } }

// Once per run of the app: is there a bwrap, and does a trial in the same view work?
let probed = null;
function probe({ platform = process.platform, folders = BWRAP, run = spawnSync } = {}) {
  const fresh = platform !== process.platform || folders !== BWRAP || run !== spawnSync;
  if (probed && !fresh) return probed;
  let result;
  const bwrap = folders.map((d) => path.join(d, 'bwrap')).find((f) => fs.existsSync(f));
  if (platform !== 'linux') result = { available: false, why: NOT_HERE };
  else if (!bwrap) result = { available: false, why: 'The sandbox program bubblewrap (bwrap) is not installed.' };
  else {
    const r = run(bwrap, args('/usr/bin/true', [], { env: {} }), { env: {}, timeout: 5000, encoding: 'utf8' });
    result = r.status === 0 ? { available: true, why: null, bwrap }
      : { available: false, why: `This system would not start a sandbox: ${String(r.stderr || r.error?.message || 'no reason given').trim().slice(0, 200)}` };
  }
  if (!fresh) probed = result;
  return result;
}

function wrap(program, programArgs, { probed: p = probe(), ...options }) {
  if (!p.available) throw Error(`The check did not run. Checks are set to run in a sandbox. ${p.why}`);
  return [p.bwrap, args(program, programArgs, options), {}];
}

// What the approval card says about where a check runs.
function words(h) { return isOn(h) ? 'runs in a sandbox with no network, where .git is read-only' : 'runs as you, not in a sandbox'; }

module.exports = { KEY, NOT_HERE, isOn, setOn, probe, wrap, args, guard, placeholder, words };
