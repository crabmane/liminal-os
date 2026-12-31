'use strict';
// src/desktop/main.js run in safe mode under a stand-in for Electron, so its own wiring is what is tested.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), Module = require('node:module');
const { tempDir } = require('./tempdir');

const profile = tempDir('main-safe-'), report = path.join(tempDir('main-report-'), 'report.md');
function electron() {
  const nothing = () => {}, events = {}, held = {};
  const webContents = { mainFrame: {}, on: nothing, once: nothing, send: nothing, setWindowOpenHandler: nothing, setZoomFactor: nothing };
  class BrowserWindow {
    constructor() { this.webContents = webContents; held.win = this; }
    on() {} loadFile() {} isDestroyed() { return false; } isFocused() { return true; }
  }
  return { held, events, fake: {
    BrowserWindow, Notification: { isSupported: () => false },
    app: { commandLine: { appendSwitch: nothing }, on: (name, fn) => { events[name] = fn; }, whenReady: () => Promise.resolve(), requestSingleInstanceLock: () => true, getPath: () => profile,
      getVersion: () => '0', getGPUInfo: async () => ({}), getAppMetrics: () => [], getGPUFeatureStatus: () => ({}), disableHardwareAcceleration: nothing, quit: nothing },
    protocol: { registerSchemesAsPrivileged: nothing }, ipcMain: { handle: (_name, fn) => { held.call = fn; } },
    session: { defaultSession: { setSpellCheckerLanguages: nothing, setPermissionRequestHandler: nothing, setPermissionCheckHandler: nothing, webRequest: { onBeforeRequest: nothing } } },
    dialog: { showSaveDialog: async () => ({ canceled: false, filePath: report }) },
  } };
}

test('safe mode holds the model speed check, keeps Stop All, refuses a graphics change, repairs a world with a damaged harness, and opens Time Machine for it', async (t) => {
  const { held, events, fake } = electron(), load = Module._load;
  Module._load = function (request, ...rest) { return request === 'electron' ? fake : load.call(this, request, ...rest); };
  process.env.LIMINAL_2D_PROFILE = profile;
  process.env.LIMINAL_SAFE_MODE = '1';
  t.after(() => { Module._load = load; delete process.env.LIMINAL_2D_PROFILE; delete process.env.LIMINAL_SAFE_MODE; events['will-quit']?.({ preventDefault() {} }); });
  require('../src/desktop/main.js');
  await new Promise((r) => setImmediate(r));
  let world = 'default';
  const raw = (name, ...args) => held.call({ sender: held.win.webContents, senderFrame: held.win.webContents.mainFrame }, name, args, world);
  const call = async (name, ...args) => { const r = await raw(name, ...args); if (r.error) throw Error(r.error); return r.value; };

  await assert.rejects(call('harnessHooksListen', ''), /Safe mode is on/);
  assert.equal((await call('harnessHooks')).listening, false);
  await assert.rejects(call('harnessWorkersListen', {}), /Safe mode is on/);
  await assert.rejects(call('modelSpeed', 'llama3:8b', true), /Safe mode is on/);

  await assert.rejects(call('cityPrefsSet', { preset: 'ultra' }), /Safe mode is on.*city graphics/);
  assert.equal((await call('weatherGet')).held, true);

  const before = await call('summary');
  assert.deepEqual([before.safe, before.paused, before.stopped], [true, true, false]);
  assert.equal(before.hold.kind, 'safe');
  assert.doesNotMatch(before.hold.words, /Dispatch/);
  await assert.rejects(call('harnessCheckRun', 1), /Safe mode is on/);
  await assert.rejects(call('harnessPluginTry', 'x', 'y', 'z'), /Safe mode is on/);
  // A profile leaves the city graphics alone, as City Hall does, and says so.
  const used = await call('profileSet', 'gaming');
  assert.equal((await call('cityPrefsGet')).preset, 'flat');
  assert.equal(require('../src/core/city-prefs').load(profile).preset, 'auto');
  assert.match(used.changed.join(' '), /City graphics: not changed, because safe mode/);
  await call('pause', true);
  assert.equal((await call('summary')).stopped, true);
  assert.match((await call('summary')).hold.words, /Dispatch is also stopped/);

  // Another world, whose harness was never opened, with a damaged record and a damaged Station Board file.
  world = (await call('worldsCreate', 'Second')).id;
  await call('worldsSwitch', world);
  const root = path.join(profile, '.multiverse', world);
  fs.mkdirSync(path.join(root, 'harness'), { recursive: true });
  fs.writeFileSync(path.join(root, 'harness', 'harness.db'), Buffer.alloc(8192, 'junk'));
  await call('healthReport');
  assert.match(fs.readFileSync(report, 'utf8'), /- agents: not reported/);
  // The way back must open without the damaged record.
  assert.equal((await call('tmState')).world, 'Second');

  // A second world with a working harness, for the Station Board file.
  world = (await call('worldsCreate', 'Third')).id;
  await call('worldsSwitch', world);
  const board = path.join(profile, '.multiverse', world, 'station.json');
  fs.writeFileSync(board, '{broken');
  assert.match((await call('stationState')).problem, /could not be read/);
  await call('healthRepair', 'set-aside-settings', true);
  assert.equal((await call('stationState')).problem, null, 'the set-aside file is not remembered until a restart');
});
