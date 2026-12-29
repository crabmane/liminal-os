'use strict';
// Time Machine's actions, its schedule, and the backup made before an app update changes a world's
// database. Passphrases live in this process's memory only, and only if the owner asks for that.
// The window names a kept backup by its file name; other files are chosen in the system's dialogs.
const nodeFs = require('node:fs'), path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const core = require('../core/time-machine');
const backup = require('../core/backup');
const { peekVault } = require('../core/vault');
const { SCHEMA } = require('../harness/db');

const OUTSIDE = ':outside', START_AFTER = 5 * 60000, EVERY = 10 * 60000;
const words = (e) => String(e?.message || e).slice(0, 300);

// worlds() is the Multiverse; current() is { id, label, mall, harness } of the world on screen. Reading
// harness opens its database and throws when that is damaged, so only what compares or writes reads it.
// choose.folder(title) and choose.file(title) are native dialogs that resolve to a path or null.
// confirm(question) puts question.buttons and says whether the first was chosen; tell(words) is a notice.
function timeMachineApi({ profile, worlds, current, safe = () => false, choose, confirm, tell = () => {}, now = Date.now, fs = nodeFs, schema = SCHEMA, limitBytesPerGB }) {
  const machine = core.createTimeMachine({ profile, now, fs, limitBytesPerGB });
  let remembered = null, running = null, outside = null;
  const skipped = new Set();

  async function make({ world, label, passphrase, keep }) {
    if (running) throw Error('A backup is already being made. Wait for it to finish.');
    const stop = new AbortController();
    running = { stop, bytes: 0, total: 0, second: false };
    try {
      return await machine.make({ mall: world.mall, worldId: world.id, worldName: world.label, label, passphrase, keep, signal: stop.signal,
        onSecond: () => { running.second = true; },
        onProgress: ({ bytes, total }) => { if (running) Object.assign(running, { bytes, total }); } });
    } catch (e) {
      throw stop.signal.aborted ? Error('The backup was cancelled. Nothing was kept from it.') : e;
    } finally { running = null; }
  }
  // A file opened from elsewhere belongs to the world it was opened in, and is closed by leaving that world.
  const opened = () => (outside && outside.world !== current().id ? (outside = null) : outside);
  // The file a name stands for, and the passphrase to read it with. An unsealed file is read without one.
  async function source(file, passphrase) {
    const w = current();
    const at = file === OUTSIDE ? opened()?.path : machine.pathOf(w.id, file);
    if (!at) throw Error('Open a backup file first.');
    if (file === OUTSIDE && outside.kind === 'folder') return { w, at, folder: true, passphrase: null };
    const { sealed } = await peekVault(at);
    return { w, at, folder: false, passphrase: sealed ? passphrase || remembered : null };
  }
  const only = (s) => { if (s.folder) throw Error('An older backup folder can only be brought back as a whole world.'); return s; };
  const same = (w) => { if (current().id !== w.id) throw Error('The active world changed. Open Time Machine again.'); };

  const actions = {
    tmState: () => {
      const w = current(), s = machine.settings(), index = machine.index(w.id);
      return {
        note: core.NOTE, filesNote: backup.FILES_NOTE, world: w.label, worldId: w.id,
        settings: { every: s.every, unsealed: s.unsealed, limitGB: s.limitGB, second: s.second ? path.basename(s.second) || s.second : null, damaged: s.damaged },
        list: machine.list(w.id), history: index.history.slice(-50).reverse(), listDamaged: !!index.damaged,
        progress: running ? { bytes: running.bytes, total: running.total, second: running.second } : null,
        remembered: remembered !== null, safe: safe(), outside: opened() ? { name: path.basename(outside.path), kind: outside.kind } : null,
      };
    },
    tmSettings: (input) => {
      const change = {};
      for (const key of ['every', 'unsealed', 'limitGB']) if (input?.[key] !== undefined) change[key] = input[key];
      machine.saveSettings(change);
      return true;
    },
    tmSecond: async (on) => {
      if (on !== true) { machine.saveSettings({ second: null }); return true; }
      const picked = await choose.folder('Choose a second folder for copies of the backups');
      if (!picked) return false;
      const real = fs.realpathSync(picked), own = fs.realpathSync(profile);
      if (real === own || real.startsWith(own + path.sep)) throw Error('Choose a folder outside this app’s own folder.');
      machine.saveSettings({ second: real });
      return true;
    },
    tmBackup: async (input) => {
      const w = current();
      const passphrase = input?.passphrase || (input?.sealed ? remembered : null);
      if (input?.sealed && !passphrase) throw Error('Type a passphrase first.');
      const out = await make({ world: w, label: input?.label, passphrase });
      if (input?.remember === true && passphrase) remembered = passphrase;
      return out;
    },
    tmCancel: () => { running?.stop.abort(); return true; },
    tmForget: () => { remembered = null; return true; },
    tmPin: (file, on) => { machine.pin(current().id, file, on === true); return true; },
    tmCheck: async (file, passphrase) => {
      const s = await source(file, passphrase);
      if (file !== OUTSIDE) return machine.check(s.w.id, file, s.passphrase);
      try {
        if (s.folder) backup.inspectBackup(s.at); else await backup.inspectWorld(s.at, { passphrase: s.passphrase });
        return { ok: true, at: now() };
      } catch (e) {
        if (e.code === 'PASSPHRASE') throw e;
        return core.unsure(e, s.passphrase) ? core.notChecked(now()) : { ok: false, why: words(e), at: now() };
      }
    },
    tmOpen: async (kind) => {
      const folder = kind === 'folder';
      const w = current();
      const picked = await (folder ? choose.folder('Open an older backup folder') : choose.file('Open a backup file'));
      if (!picked) return null;
      same(w);
      outside = { path: picked, kind: folder ? 'folder' : 'file', world: w.id };
      return { name: path.basename(picked), kind: outside.kind };
    },
    tmLook: async (file, passphrase) => {
      const s = await source(file, passphrase);
      if (s.folder) { const found = backup.inspectBackup(s.at); return { folder: true, files: found.data.size, bytes: found.size }; }
      let harness = null, unread = null;
      try { harness = s.w.harness; } catch (e) { unread = words(e); }
      return { ...await core.lookInside(s.at, { passphrase: s.passphrase, harness, fs }), unread };
    },
    tmFile: async (file, which, passphrase) => {
      const s = only(await source(file, passphrase));
      return core.compareFile(s.at, { passphrase: s.passphrase, harness: s.w.harness, folder: which?.folder, rel: which?.path, fs });
    },
    tmBringWorld: async (file, name, passphrase) => {
      const s = await source(file, passphrase);
      return worlds().adopt((folder) => (s.folder ? backup.restoreBackup(s.at, folder) : backup.restoreWorld(s.at, folder, { passphrase: s.passphrase })), name);
    },
    // which is { folder, path (one file only), asNew }.
    tmBringProject: async (file, which, passphrase) => {
      const s = only(await source(file, passphrase));
      same(s.w);
      // The safety backup is the owner's own world, so their remembered passphrase comes before the file's.
      const own = remembered ?? s.passphrase;
      let sealedWith = null;
      const out = await core.restoreFiles(s.at, { passphrase: s.passphrase, harness: s.w.harness, folder: which?.folder, rel: which?.path ?? null, asNew: which?.asNew === true, fs,
        safety: async (project) => {
          const made = await make({ world: s.w, label: 'before bringing back ' + project, passphrase: own, keep: [file] });
          sealedWith = !own ? 'none' : own === remembered ? 'remembered' : 'opened';
          return { file: made.file, path: path.join(machine.folder(s.w.id), made.file), passphrase: own };
        } });
      out.sealedWith = sealedWith;
      machine.note(s.w.id, `Brought ${out.written} file${out.written === 1 ? '' : 's'} back into ${out.project}.`);
      return out;
    },
    tmBringMemories: async (file, passphrase) => {
      const s = only(await source(file, passphrase));
      return core.restoreMemories(s.at, { passphrase: s.passphrase, harness: s.w.harness });
    },
    tmWorkflows: async (file, passphrase) => {
      const s = only(await source(file, passphrase));
      return core.workflowsIn(s.at, { passphrase: s.passphrase });
    },
    tmBringWorkflows: async (file, ids, passphrase) => {
      const s = only(await source(file, passphrase));
      if (!Array.isArray(ids) || !ids.length || ids.length > 100) throw Error('Choose the workflows to bring back.');
      return core.restoreWorkflows(s.at, { passphrase: s.passphrase, harness: s.w.harness, ids });
    },
  };
  // For the city's warehouse: how many copies are kept and how old the newest is. null when unknown.
  const live = () => {
    try {
      const list = machine.list(current().id);
      return { kept: list.length, newestDays: list.length ? Math.max(0, Math.floor((now() - list[0].made) / 86400000)) : null };
    } catch { return null; }
  };

  // One look at the schedule. A missed day or week is made up once.
  async function tick() {
    if (safe() || running) return null;
    const s = machine.settings(), w = current();
    if (s.damaged || !core.due(s.every, s.lastRun[w.id], now())) return null;
    if (remembered === null && s.unsealed === 'skip') {
      if (!skipped.has(w.id)) machine.note(w.id, 'Skipped the scheduled backup: no passphrase is remembered, and you chose not to make it unsealed.');
      skipped.add(w.id);
      return 'skipped';
    }
    try { await make({ world: w, label: '', passphrase: remembered }); }
    catch (e) { machine.note(w.id, `The scheduled backup failed: ${words(e)}`); return 'failed'; }
    finally { machine.saveSettings({ lastRun: { ...machine.settings().lastRun, [w.id]: now() } }); }
    return 'made';
  }
  function start() {
    let every;
    const first = setTimeout(() => { void tick().catch(() => {}); every = setInterval(() => void tick().catch(() => {}), EVERY); every.unref?.(); }, START_AFTER);
    first.unref?.();
    return () => { clearTimeout(first); clearInterval(every); };
  }

  // Before anything opens a world whose database an update is about to change. Resolves to false if
  // no backup could be made and the owner does not want to go on.
  async function beforeUpdate(ids = worlds().list().worlds.filter((w) => !w.archived).map((w) => w.id), stop = 'Quit') {
    for (const id of ids) {
      const world = { id, label: worlds().list().worlds.find((w) => w.id === id)?.label ?? id };
      let why = null;
      try {
        world.mall = worlds().get(id);
        const file = path.join(world.mall.root, 'harness', 'harness.db');
        if (!fs.existsSync(file)) continue;
        let version;
        try {
          const db = new DatabaseSync(file, { readOnly: true });
          try { version = db.prepare('PRAGMA user_version').get().user_version; } finally { db.close(); }
        } catch (e) {
          // SQLITE_CORRUPT and SQLITE_NOTADB: a damaged file is left as it is, so no update changes it.
          if ([11, 26].includes(e.errcode & 0xff)) continue;
          throw e;
        }
        if (!(version > 0 && version < schema)) continue;
        if (safe()) why = 'Safe mode is on, so no backup is made.';
        else if (machine.settings().unsealed === 'skip') why = 'You chose not to make unsealed backups, and no passphrase can be typed yet.';
        else {
          tell(`Backing up “${world.label}” before this update changes its database. It can take a while, and LIMINAL OS goes on when it is done.`);
          await make({ world, label: 'before-update', passphrase: null });
        }
      } catch (e) { why = words(e); }
      if (why && !(await confirm({ world: world.label, why, message: `No backup of “${world.label}” could be made before this update. Go on anyway?`, detail: why, buttons: ['Go on', stop] }))) return false;
    }
    return true;
  }

  // For a world brought back out of the archive: saying no there leaves it archived and quits nothing.
  const beforeRestore = (id) => beforeUpdate([id], 'Keep it archived');

  return { actions, live, tick, start, beforeUpdate, beforeRestore, machine };
}

module.exports = { timeMachineApi, OUTSIDE };
