'use strict';
// Time Machine: the copies of a world that this app makes and keeps, their settings, what rotation
// removes, and bringing things back out of one. The backup file itself is backup.js and vault.js.
// No Electron here; a harness is passed in by whoever has one.
const nodeFs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { createHash, randomBytes } = require('node:crypto');
const backup = require('./backup');
const { readVault, peekVault, fold, CHANGED } = require('./vault');
const tools = require('../harness/tools');

const NOTE = 'Time Machine keeps copies of this world, made by this app. It does not hold the operating system, other programs, other worlds or Git history, and it cannot bring those back.';
const EXT = '.liminalbackup', SETTINGS = 'time-machine.json', INDEX = 'index.json', RECORD = 'backups.json';
const DEFAULTS = Object.freeze({ every: 'off', unsealed: 'open', limitGB: 10, second: null, lastRun: Object.freeze({}) });
const DAY = 86400000, NEWEST = 7, WEEKS = 8 * 7 * DAY, MONTHS = 365 * DAY;
const PERIOD = Object.freeze({ day: DAY, week: 7 * DAY });
const LIMIT = 256 * 1024, HISTORY = 200, NAMES = 200, LIST = 2000, TEXT_MAX = 200 * 1024;
const WORLD = /^(default|[0-9a-f-]{36})$/;
const FILE = /^(\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z)(-[A-Za-z0-9_-]{1,40})?\.liminalbackup$/;
const WORKSPACES = 'harness/workspaces/';

const stamp = (at) => new Date(at).toISOString().replace(/[:.]/g, '-');
const madeOf = (file) => Date.parse(FILE.exec(file)[1].replace(/T(\d\d)-(\d\d)-(\d\d)-(\d{3})Z/, 'T$1:$2:$3.$4Z'));
const slug = (label) => label.replace(/[^A-Za-z0-9_]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
const cleanLabel = (label) => String(label ?? '').replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, 60);

// ---- rotation and schedule, as plain functions -------------------------------------------------
// Which automatic copies go: all but the newest 7, then one a week for 8 weeks, then one a month for
// 12 months. A labelled or pinned one is never taken by this. Over the size limit, the oldest
// unpinned goes first; the newest one never goes.
function plan(list, { now, limitBytes }) {
  const sorted = [...list].sort((a, b) => b.made - a.made), gone = new Map(), seen = new Set();
  sorted.filter((b) => !b.label && !b.pinned).forEach((b, i) => {
    const age = now - b.made;
    const slot = age < WEEKS ? 'w' + Math.floor((b.made / DAY + 3) / 7) // weeks start on Monday
      : age < WEEKS + MONTHS ? 'm' + new Date(b.made).toISOString().slice(0, 7) : null;
    if (i < NEWEST) { if (slot) seen.add(slot); return; }
    if (slot && !seen.has(slot)) seen.add(slot);
    else gone.set(b.file, 'rotation');
  });
  let total = sorted.reduce((n, b) => n + (gone.has(b.file) ? 0 : b.bytes), 0);
  for (let i = sorted.length - 1; i > 0 && total > limitBytes; i--) {
    const b = sorted[i];
    if (b.pinned || gone.has(b.file)) continue;
    gone.set(b.file, 'limit');
    total -= b.bytes;
  }
  return [...gone].map(([file, why]) => ({ file, why }));
}
const due = (every, last, now) => Object.hasOwn(PERIOD, every) && (!Number.isFinite(last) || now - last >= PERIOD[every] || last > now);

// ---- files this keeps --------------------------------------------------------------------------
function readJson(fs, file) {
  let info;
  try { info = fs.lstatSync(file); } catch (e) { if (e.code === 'ENOENT') return { value: null }; throw e; }
  if (!info.isFile() || info.size > LIMIT) return { damaged: true };
  try { return { value: JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch { return { damaged: true }; }
}
function writeJson(fs, file, value) {
  const tmp = `${file}.${randomBytes(6).toString('hex')}.tmp`;
  try { fs.writeFileSync(tmp, JSON.stringify(value) + '\n', { mode: 0o600, flag: 'wx' }); fs.renameSync(tmp, file); }
  finally { fs.rmSync(tmp, { force: true }); }
}
const checkedSettings = (s) => !!s && s.version === 1 && ['off', 'day', 'week'].includes(s.every) && ['open', 'skip'].includes(s.unsealed) &&
  Number.isInteger(s.limitGB) && s.limitGB >= 1 && s.limitGB <= 10000 && (s.second === null || (typeof s.second === 'string' && path.isAbsolute(s.second) && s.second.length <= 1000)) &&
  !!s.lastRun && typeof s.lastRun === 'object' && Object.entries(s.lastRun).every(([k, v]) => WORLD.test(k) && Number.isSafeInteger(v));
const checkedIndex = (x) => !!x && x.version === 1 && !!x.files && typeof x.files === 'object' && Array.isArray(x.history) &&
  Object.entries(x.files).every(([k, v]) => FILE.test(k) && v && typeof v.label === 'string' && v.label.length <= 60) &&
  x.history.every((h) => Number.isSafeInteger(h?.at) && typeof h.line === 'string');

async function hashFile(fs, file) {
  const hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

function createTimeMachine({ profile, now = Date.now, fs = nodeFs, limitBytesPerGB = 1024 ** 3 }) {
  const settingsFile = path.join(profile, SETTINGS);
  function settings() {
    const read = readJson(fs, settingsFile);
    if (read.damaged || (read.value && !checkedSettings(read.value))) return { ...DEFAULTS, damaged: true };
    const { version, ...s } = read.value ?? { version: 1, ...DEFAULTS };
    return { ...s, damaged: false };
  }
  function saveSettings(change) {
    const { damaged, ...have } = settings();
    if (damaged) throw Error('The Time Machine settings file is damaged and is left as it is. Move it aside to choose again.');
    const next = { version: 1, ...have, ...change };
    if (!checkedSettings(next)) throw Error('Choose from the settings offered.');
    fs.mkdirSync(profile, { recursive: true });
    writeJson(fs, settingsFile, next);
    return next;
  }
  const folder = (worldId) => {
    if (!WORLD.test(worldId)) throw Error('Unknown world.');
    return path.join(profile, 'snapshots', worldId);
  };
  const ensure = (worldId) => { const dir = folder(worldId); fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); return fs.realpathSync(dir); };
  function index(worldId) {
    const read = readJson(fs, path.join(folder(worldId), INDEX));
    if (read.damaged || (read.value && !checkedIndex(read.value))) return { version: 1, files: {}, history: [], damaged: true };
    return read.value ?? { version: 1, files: {}, history: [] };
  }
  // A damaged list of notes is never written over.
  function change(worldId, fn) {
    const x = index(worldId);
    if (x.damaged) return false;
    fn(x);
    x.history = x.history.slice(-HISTORY);
    writeJson(fs, path.join(ensure(worldId), INDEX), x);
    return true;
  }
  const note = (worldId, line) => change(worldId, (x) => x.history.push({ at: now(), line }));

  function list(worldId) {
    let names;
    try { names = fs.readdirSync(folder(worldId)); } catch (e) { if (e.code === 'ENOENT') return []; throw e; }
    const x = index(worldId), out = [];
    for (const file of names) {
      if (!FILE.test(file)) continue;
      const info = fs.lstatSync(path.join(folder(worldId), file));
      if (!info.isFile()) continue;
      const kept = x.files[file] ?? {}, named = FILE.exec(file)[2];
      out.push({ file, bytes: info.size, made: madeOf(file), label: kept.label ?? (named ? named.slice(1).replace(/-/g, ' ') : ''),
        sealed: typeof kept.sealed === 'boolean' ? kept.sealed : null, pinned: kept.pinned === true, checked: kept.checked ?? null });
    }
    return out.sort((a, b) => b.made - a.made);
  }
  // The path of a listed copy. The name is looked up, so no path of anyone's making is ever opened.
  function pathOf(worldId, file) {
    if (!list(worldId).some((b) => b.file === file)) throw Error('That backup is not there any more.');
    return path.join(folder(worldId), file);
  }
  // `keep` names copies in use just now: they are passed over like pinned ones.
  function rotate(worldId, keep = []) {
    if (index(worldId).damaged) return []; // the pins cannot be read, so nothing is removed
    const { limitGB } = settings();
    const have = list(worldId).map((b) => (keep.includes(b.file) ? { ...b, pinned: true } : b));
    const gone = plan(have, { now: now(), limitBytes: limitGB * limitBytesPerGB });
    for (const { file, why } of gone) {
      fs.rmSync(path.join(folder(worldId), file), { force: true });
      change(worldId, (x) => { delete x.files[file]; x.history.push({ at: now(), line: `Removed ${file} (${why === 'limit' ? `over the ${limitGB} GB limit` : 'rotation'}).` }); });
    }
    return gone;
  }
  // The second copy is written under a temporary name and read back. The first is never touched.
  async function copySecond(worldId, from, second) {
    let tmp = null;
    try {
      if (!fs.statSync(second).isDirectory()) throw Error('the second folder is not a folder');
      const dir = path.join(second, 'liminal-' + worldId);
      fs.mkdirSync(dir, { recursive: true });
      const to = path.join(dir, path.basename(from));
      if (fs.existsSync(to)) throw Error('a file of that name is already there');
      tmp = `${to}.${randomBytes(6).toString('hex')}.partial`;
      await fs.promises.copyFile(from, tmp, fs.constants.COPYFILE_EXCL);
      if (await hashFile(fs, tmp) !== await hashFile(fs, from)) throw Error('what was read back differs');
      fs.renameSync(tmp, to);
      return { ok: true, why: null };
    } catch (e) {
      return { ok: false, why: e.code === 'ENOENT' ? 'the second folder was not found' : String(e.code || e.message) };
    } finally { if (tmp) fs.rmSync(tmp, { force: true }); }
  }
  async function make({ mall, worldId, worldName, label = '', passphrase = null, signal = null, onProgress = null, onSecond = null, keep = [] }) {
    const dir = ensure(worldId), name = cleanLabel(label), tail = slug(name);
    let at = now(), file;
    do { file = stamp(at++) + (tail ? '-' + tail : '') + EXT; } while (fs.existsSync(path.join(dir, file)));
    const made = await backup.exportWorld(mall, path.join(dir, file), { passphrase: passphrase || null, label: worldName, signal, onProgress });
    change(worldId, (x) => {
      x.files[file] = { label: name, sealed: !!passphrase, pinned: false, checked: { at: now(), ok: true } };
      x.history.push({ at: now(), line: `Made ${file}.` });
    });
    writeJson(fs, path.join(profile, RECORD), { last: { at: now(), file, verified: true } });
    const { second } = settings();
    if (second) onSecond?.(); // from here on there is nothing left to cancel
    const copy = second ? await copySecond(worldId, path.join(dir, file), second) : null;
    if (copy && !copy.ok) note(worldId, `The second copy of ${file} failed: ${copy.why}. The first copy is kept.`);
    const removed = rotate(worldId, keep);
    return { file, bytes: made.bytes, files: made.files, left: made.left, second: copy, removed: removed.map((r) => r.file) };
  }
  async function check(worldId, file, passphrase) {
    const target = pathOf(worldId, file);
    let result;
    try { await backup.inspectWorld(target, { passphrase: passphrase || null }); result = { at: now(), ok: true }; }
    catch (e) {
      if (e.code === 'PASSPHRASE') throw e;
      if (unsure(e, passphrase)) return notChecked(now());
      result = { at: now(), ok: false, why: String(e.message).slice(0, 200) };
    }
    change(worldId, (x) => {
      x.files[file] = { label: '', pinned: false, ...x.files[file], checked: result };
      x.history.push({ at: now(), line: `Checked ${file}: ${result.ok ? 'whole' : 'failed'}.` });
    });
    return result;
  }
  const pin = (worldId, file, on) => {
    pathOf(worldId, file);
    if (!change(worldId, (x) => { x.files[file] = { label: '', ...x.files[file], pinned: !!on }; })) throw Error('The list of backups is damaged and is left as it is.');
  };

  return { settings, saveSettings, folder, list, pathOf, index, note, make, check, pin, rotate, sealed: async (worldId, file) => (await peekVault(pathOf(worldId, file))).sealed };
}

// A mistyped passphrase and a changed sealed file fail in the same way, so neither is held against the backup.
const unsure = (e, passphrase) => !!passphrase && e.message === CHANGED;
const notChecked = (at) => ({ at, ok: null, why: 'The passphrase is wrong, or the file was changed. These two cannot be told apart, so nothing was recorded against the backup.' });

// ---- looking inside and bringing back ----------------------------------------------------------
// The whole file is checked first; then the entries are read through the vault's own checks.
async function open(file, passphrase) {
  const options = { passphrase: passphrase || null };
  const preview = await backup.inspectWorld(file, options);
  const vault = await readVault(file, options);
  return { preview, vault };
}
const filesOf = (vault, folder) => {
  const prefix = WORKSPACES + folder + '/';
  return vault.entries.filter((e) => e.name.startsWith(prefix)).map((e) => ({ ...e, rel: e.name.slice(prefix.length) }));
};
// The files of a workspace as it is now, by the same rules as the file tools: links are not
// followed and a Git folder is not part of it.
function current(fs, root) {
  const out = new Map();
  const walk = (dir, rel) => {
    let list;
    try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { if (e.code === 'ENOENT') return; throw e; }
    for (const e of list) {
      if (/^(\.git|git~\d+)$/i.test(e.name)) continue;
      const at = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory()) walk(path.join(dir, e.name), at);
      else if (e.isFile()) out.set(at, path.join(dir, e.name));
    }
  };
  walk(root, '');
  return out;
}
const sameProject = (projects, wanted) => projects.find((p) => p.folder === wanted.folder) ?? projects.find((p) => p.name === wanted.name) ?? null;
const named = (list) => ({ count: list.length, names: list.sort().slice(0, NAMES) });

// Which file of the workspace each entry of the backup stands for, asked of the disk: a disk that
// folds case or Unicode forms takes two spellings for one file. `taken` holds the names found so.
function matched(fs, root, has, entries) {
  const at = new Map(), taken = new Set(), spelled = new Map();
  for (const n of has.keys()) spelled.set(fold(n), [...(spelled.get(fold(n)) ?? []), n]);
  for (const e of entries) {
    let found = null;
    try { if (root) found = standing(fs, root, e.rel); } catch { /* a name the file tools refuse */ }
    at.set(e, found?.info ? found : null);
    if (has.has(e.rel)) taken.add(e.rel);
    else if (found?.info) for (const n of spelled.get(fold(e.rel)) ?? []) taken.add(n);
  }
  return { at, taken };
}

async function lookInside(file, { passphrase, harness, fs = nodeFs }) {
  const { preview, vault } = await open(file, passphrase);
  try {
    const projects = [];
    for (const p of preview.projects) {
      const here = harness ? sameProject(harness.projects(), p) : null;
      const then = filesOf(vault, p.folder), has = here ? current(fs, here.workspace) : new Map();
      const changed = [], gone = [], now = matched(fs, here ? fs.realpathSync(here.workspace) : null, has, then);
      for (const e of then) {
        const at = now.at.get(e);
        if (!at?.info.isFile()) gone.push(e.rel);
        else if (await hashFile(fs, at.abs) !== e.sha256) changed.push(e.rel);
      }
      projects.push({ ...p, here: here?.name ?? null, list: then.slice(0, LIST).map((e) => ({ path: e.rel, size: e.size })),
        added: named([...has.keys()].filter((n) => !now.taken.has(n))), changed: named(changed), gone: named(gone) });
    }
    return { ...preview, projects };
  } finally { await vault.close(); }
}

const textOf = (data) => (data.length > TEXT_MAX || data.includes(0) ? null : tools.redact(data.toString('utf8')));
async function compareFile(file, { passphrase, harness, folder, rel, fs = nodeFs }) {
  const { preview, vault } = await open(file, passphrase);
  try {
    const p = preview.projects.find((x) => x.folder === folder);
    const entry = p && filesOf(vault, folder).find((e) => e.rel === rel);
    if (!entry) throw Error('That file is not in this backup.');
    const then = entry.size > TEXT_MAX ? null : textOf(await vault.extract(entry.name));
    const here = sameProject(harness.projects(), p);
    let now = null, state = 'gone';
    if (here) {
      const { abs } = tools.inside(fs.realpathSync(here.workspace), rel);
      try {
        const info = fs.lstatSync(abs);
        if (info.isFile()) {
          state = await hashFile(fs, abs) === entry.sha256 ? 'same' : 'changed';
          if (info.size <= TEXT_MAX) now = textOf(fs.readFileSync(abs));
        }
      } catch (e) { if (e.code !== 'ENOENT') throw e; }
    }
    return { path: rel, project: p.name, state, then, now };
  } finally { await vault.close(); }
}

// What stands at a destination now, asked of the disk itself: it knows which spellings are one name.
function standing(fs, root, rel) {
  const { abs } = tools.inside(root, rel);
  try { return { abs, info: fs.lstatSync(abs) }; } catch (e) { if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return { abs, info: null }; throw e; }
}
function fingerprint(fs, file) {
  const hash = createHash('sha256'), piece = Buffer.alloc(1 << 20), fd = fs.openSync(file, 'r');
  try { for (let n; (n = fs.readSync(fd, piece, 0, piece.length, null)) > 0;) hash.update(piece.subarray(0, n)); }
  finally { fs.closeSync(fd); }
  return hash.digest('hex');
}
// The contents a safety backup holds of one project, from the file read back.
async function held({ path: file, passphrase }, folder) {
  const { vault } = await open(file, passphrase);
  try { return new Set(filesOf(vault, folder).map((e) => e.sha256)); } finally { await vault.close(); }
}

const running = (harness, projectId) => !!harness.get("SELECT 1 AS n FROM tasks WHERE project_id=? AND status='running' LIMIT 1", projectId);
const BUSY = 'An agent’s task of this project is running. Wait for it to end or stop it, then bring the files back.';

// Brings one project's files (or one of them) back. Only files that differ are written, files that
// are not in the backup are kept. No file is replaced unless its content, as the disk has it just
// before the write, is in a backup made by `safety(name)` ({ file, path, passphrase }) and read back.
async function restoreFiles(file, { passphrase, harness, folder, rel = null, asNew = false, safety, fs = nodeFs }) {
  const { preview, vault } = await open(file, passphrase);
  const stage = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'liminal-bring-back-'));
  try {
    const p = preview.projects.find((x) => x.folder === folder);
    if (!p) throw Error('That project is not in this backup.');
    let entries = filesOf(vault, folder);
    if (rel !== null) entries = entries.filter((e) => e.rel === rel);
    if (rel !== null && !entries.length) throw Error('That file is not in this backup.');
    let target = asNew ? null : sameProject(harness.projects(), p);
    if (!asNew && !target) throw Error(`There is no project like “${p.name}” here any more. Bring its files into a new project instead.`);
    if (target && running(harness, target.id)) throw Error(BUSY);
    const has = target ? current(fs, target.workspace) : new Map();
    const differing = [];
    let replaces = false;
    const before = target ? fs.realpathSync(target.workspace) : null;
    const now = matched(fs, before, has, filesOf(vault, folder));
    const disk = new Map([...now.at].map(([e, at]) => [e.rel, at]));
    for (const e of entries) {
      const at = disk.get(e.rel);
      if (at?.info.isFile()) {
        if (await hashFile(fs, at.abs) === e.sha256) continue;
        replaces = true;
      }
      differing.push(e);
    }
    const kept = named([...has.keys()].filter((n) => !now.taken.has(n)));
    if (target && !differing.length) return { project: target.name, written: 0, kept, refused: [], safety: null };
    for (let i = 0; i < differing.length; i++) {
      const handle = await fs.promises.open(path.join(stage, String(i)), 'wx', 0o600);
      try { for await (const piece of vault.pieces(differing[i].name)) await handle.writeFile(piece); } finally { await handle.close(); }
    }
    const made = replaces ? await safety(target.name) : null;
    const safe = made ? await held(made, target.folder) : new Set();
    if (asNew) {
      const taken = new Set(harness.projects().map((x) => x.name.toLowerCase()));
      let name = p.name.slice(0, 40);
      for (let n = 1; taken.has(name.toLowerCase()); n++) name = `${p.name.slice(0, 30)} (brought back${n > 1 ? ' ' + n : ''})`;
      target = harness.project(harness.createProject({ name }).id);
    }
    // From here to the end nothing waits, so no task can start in between.
    if (running(harness, target.id)) throw Error(BUSY);
    const root = fs.realpathSync(target.workspace), refused = [];
    let written = 0;
    differing.forEach((e, i) => {
      try {
        const { abs } = tools.inside(root, e.rel);
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        const tmp = `${abs}.${randomBytes(4).toString('hex')}.restoring`;
        try {
          fs.copyFileSync(path.join(stage, String(i)), tmp, fs.constants.COPYFILE_EXCL);
          if (e.x) fs.chmodSync(tmp, 0o700);
          const { info } = standing(fs, root, e.rel);
          if (info && !(info.isFile() && safe.has(fingerprint(fs, abs)))) throw Error('what is there now is not in the safety backup');
          fs.renameSync(tmp, abs);
        } finally { fs.rmSync(tmp, { force: true }); }
        written++;
      } catch (error) { refused.push({ path: e.rel, why: error.code || error.message }); }
    });
    return { project: target.name, written, kept, refused: refused.slice(0, NAMES), safety: made?.file ?? null };
  } finally { await vault.close(); fs.rmSync(stage, { recursive: true, force: true }); }
}

// Opens the backup's own harness.db as a copy in a private folder, for the existing export rules.
async function withStore(file, passphrase, use, fs = nodeFs) {
  const { vault } = await open(file, passphrase);
  const stage = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'liminal-look-'));
  let old = null;
  try {
    if (!vault.entries.some((e) => e.name === 'harness/harness.db')) throw Error('This backup holds no agent records.');
    fs.writeFileSync(path.join(stage, 'harness.db'), await vault.extract('harness/harness.db'), { mode: 0o600 });
    const { Harness } = require('../harness');
    old = new Harness(stage, { expire: false });
    return use(old);
  } finally {
    old?.close();
    await vault.close();
    fs.rmSync(stage, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}
// Memories not here now are taken in by the archive's own import rules.
const restoreMemories = (file, { passphrase, harness }) => withStore(file, passphrase, (old) => harness.memory.import(old.memory.export()));
const workflowsIn = (file, { passphrase }) => withStore(file, passphrase, (old) => old.automation.list().map((w) => ({ id: w.id, name: w.name, project: old.project(w.projectId).name })));
// Chosen workflows come in by the existing import, and switched off.
const restoreWorkflows = (file, { passphrase, harness, ids }) => withStore(file, passphrase, (old) => {
  const added = [], failed = [];
  for (const id of ids) {
    let name = 'A workflow';
    try {
      name = old.automation.get(id).name;
      const from = old.project(old.automation.get(id).projectId);
      const here = sameProject(harness.projects(), from);
      if (!here) throw Error(`there is no project like “${from.name}” here`);
      const made = harness.automation.import(old.automation.export(id), { projectId: here.id });
      if (made.enabled) harness.automation.update(made.id, { enabled: false });
      added.push(made.name);
    } catch (e) { failed.push({ name, why: String(e.message).slice(0, 200) }); }
  }
  return { added, failed };
});

module.exports = { createTimeMachine, plan, due, lookInside, compareFile, restoreFiles, restoreMemories, workflowsIn, restoreWorkflows, unsure, notChecked, NOTE, FILE, SETTINGS, RECORD, DEFAULTS, TEXT_MAX };
