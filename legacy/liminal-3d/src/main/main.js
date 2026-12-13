const { app, BrowserWindow, ipcMain, shell, dialog, safeStorage, Tray, Menu, Notification, nativeImage } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { Kernel } = require('../kernel/kernel');
const { notificationFor, inQuietHours } = require('./notify');

let kernel;
let win;
let tray;
let quitting = false;

const int = (v) => {
  const n = Number(v);
  if (!Number.isInteger(n)) throw new Error('Expected a whole number.');
  return n;
};

// The only kernel calls the renderer can make. Arguments are checked here and again in the kernel.
const API = {
  status: () => kernel.status(),
  listProjects: () => kernel.listProjects(),
  removeProject: (id) => kernel.removeProject(int(id)),
  pickProject: async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Add a project folder', properties: ['openDirectory'] });
    return r.canceled ? null : kernel.addProject(r.filePaths[0]);
  },
  importProjects: async () => {
    const r = await dialog.showOpenDialog(win, {
      title: 'Add every subfolder of…', defaultPath: kernel.getSetting('importRoot') || undefined, properties: ['openDirectory'],
    });
    if (r.canceled) return null;
    kernel.setSetting('importRoot', r.filePaths[0]);
    return kernel.importProjects(r.filePaths[0]);
  },
  createTask: (projectId, saveReport) => kernel.tasks.create({ kind: 'inspect', projectId: int(projectId), options: { saveReport: saveReport === true } }),
  createAgentTask: (projectId, goal) => kernel.tasks.create({ kind: 'agent', projectId: int(projectId), options: { goal: String(goal ?? '') } }),
  providerInfo: () => kernel.providers.info(),
  setApiKey: (key) => { kernel.providers.setApiKey(String(key ?? '')); return kernel.providers.info(); },
  clearApiKey: () => { kernel.providers.clearApiKey(); return kernel.providers.info(); },
  testProvider: () => kernel.providers.test(),
  projectWorkspace: (id) => require('../kernel/workspace').projectWorkspace(kernel, int(id)),
  openProjectFolder: async (id) => { const err = await shell.openPath(kernel.getProject(int(id)).path); if (err) throw new Error(err); return true; },
  listGoals: () => kernel.goals.list(),
  calendar: (from, to) => require('../kernel/calendar').calendarEvents(kernel, { from: int(from), to: int(to) }),
  createGoal: (g) => kernel.goals.create({
    title: String(g?.title ?? ''), outcome: String(g?.outcome ?? ''), criteria: String(g?.criteria ?? ''),
    priority: int(g?.priority ?? 3), deadline: g?.deadline ? int(g.deadline) : null, schedule: g?.schedule ?? null, projectId: int(g?.projectId),
  }),
  listChats: (projectId) => kernel.chat.list(projectId == null ? null : int(projectId)),
  getChat: (id) => kernel.chat.get(int(id)),
  sendChat: (m) => kernel.chat.send({ chatId: m?.chatId == null ? null : int(m.chatId), projectId: int(m?.projectId), text: String(m?.text ?? '') }),
  deleteChat: (id) => kernel.chat.remove(int(id)),
  swarmRoles: () => kernel.swarms.roles(),
  listSwarms: (projectId) => kernel.swarms.list(projectId == null ? null : int(projectId)),
  getSwarm: (id) => kernel.swarms.get(int(id)),
  startSwarm: (m) => kernel.swarms.start({ projectId: int(m?.projectId), request: String(m?.request ?? ''), roles: Array.isArray(m?.roles) ? m.roles.map(String) : [] }),
  cancelSwarm: (id) => kernel.swarms.cancel(int(id)),
  weatherSearch: (name) => kernel.weather.search(String(name ?? '')),
  setWeatherPlace: (p) => kernel.weather.setPlace(p ?? null),
  refreshWeather: () => kernel.weather.refresh(Date.now(), { force: true }),
  setGoalSchedule: (id, s) => kernel.goals.setSchedule(int(id), s ?? null),
  planGoal: (id, steps) => kernel.goals.plan(int(id), Array.isArray(steps) && steps.length ? { steps: steps.map(String).slice(0, 10) } : {}),
  cancelGoal: (id) => kernel.goals.cancel(int(id)),
  cancelTask: (id) => kernel.tasks.cancel(int(id)),
  listTasks: () => kernel.tasks.list(),
  listAgents: () => kernel.tasks.listAgents(),
  listApprovals: () => kernel.broker.listApprovals(),
  decideApproval: (id, approve) => kernel.broker.decideApproval(int(id), approve === true),
  listAudit: () => kernel.broker.listAudit({ limit: 200 }),
  listEvents: () => kernel.listEvents({ limit: 200 }),
  listTools: () => kernel.broker.listTools(),
  getSettings: () => kernel.getSettings(),
  setSetting: (key, value) => kernel.setSetting(String(key), value),
  createBackup: () => kernel.backups.create('manual'),
  listBackups: () => kernel.backups.list(),
  restoreBackup: async (name) => {
    const r = await dialog.showMessageBox(win, {
      type: 'warning', buttons: ['Restore', 'Cancel'], defaultId: 1, cancelId: 1,
      message: `Replace all current LIMINAL OS data with the backup ${name}?`,
      detail: 'Your current data is backed up first, so this can be undone by restoring that backup.',
    });
    return r.response === 0 ? kernel.backups.restore(String(name)) : null;
  },
};

ipcMain.handle('kernel', async (_e, method, args) => {
  if (!Object.hasOwn(API, method)) return { ok: false, error: `Unknown call: ${method}` };
  try {
    return { ok: true, value: (await API[method](...(Array.isArray(args) ? args : []))) ?? null };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

// API keys, encrypted with the OS (DPAPI on Windows) and kept out of the database.
function fileSecrets(file) {
  const read = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; } };
  const write = (o) => fs.writeFileSync(file, JSON.stringify(o), { mode: 0o600 });
  return {
    get: (k) => { const v = read()[k]; return v ? safeStorage.decryptString(Buffer.from(v, 'base64')) : null; },
    has: (k) => !!read()[k],
    set: (k, v) => {
      if (!safeStorage.isEncryptionAvailable()) throw new Error('OS encryption is unavailable, so the key cannot be stored safely.');
      write({ ...read(), [k]: safeStorage.encryptString(v).toString('base64') });
    },
    clear: (k) => { const o = read(); delete o[k]; write(o); },
  };
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 800,
    backgroundColor: '#050608',
    title: 'LIMINAL OS',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  // Never navigate away from the app or open new windows inside it.
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'), process.env.LIMINAL_VIEW ? { query: { view: process.env.LIMINAL_VIEW } } : undefined);
  if (process.env.LIMINAL_SMOKE) smokeCheck(win, process.env.LIMINAL_SMOKE);
}

// LIMINAL_SMOKE=<png path>: load the world, report the HUD status line and console errors,
// save a screenshot, then quit. LIMINAL_SMOKE_JS runs extra renderer code first (e.g. open the console).
function smokeCheck(w, outFile) {
  const errors = [];
  w.webContents.on('console-message', (e) => { if (e.level === 'error') errors.push(e.message); });
  w.webContents.on('did-finish-load', () => setTimeout(async () => {
    try {
      await w.webContents.executeJavaScript("document.getElementById('start').classList.add('hidden')");
      if (process.env.LIMINAL_SMOKE_JS && !app.isPackaged) await w.webContents.executeJavaScript(process.env.LIMINAL_SMOKE_JS);
      await new Promise((r) => setTimeout(r, 1500));
      const link = await w.webContents.executeJavaScript("document.getElementById('link').textContent");
      fs.writeFileSync(outFile, (await w.webContents.capturePage()).toPNG());
      console.log(`SMOKE link: ${link}`);
    } catch (err) { errors.push(err.message); }
    console.log(`SMOKE errors: ${errors.length ? errors.join(' | ') : 'none'}`);
    app.exit(errors.length ? 1 : 0);
  }, 2500));
}

// ---------- background runtime: tray, single instance, start with Windows ----------
function showWindow() {
  if (!win || win.isDestroyed()) createWindow();
  else { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
}

async function quitApp() {
  const running = kernel?.status().tasksRunning ?? 0;
  if (running) {
    const r = await dialog.showMessageBox({ type: 'warning', buttons: ['Quit', 'Cancel'], defaultId: 1, cancelId: 1,
      message: `${running} task${running > 1 ? 's are' : ' is'} still running.`, detail: 'They will be stopped and marked "interrupted" (not resumed) next time.' });
    if (r.response !== 0) return;
  }
  quitting = true;
  app.quit();
}

function updateTray() {
  if (!tray || !kernel) return;
  const s = kernel.status();
  const line = `${s.tasksRunning} running · ${s.tasksQueued} queued · ${s.approvalsPending} awaiting approval`;
  tray.setToolTip(`LIMINAL OS — ${line}`);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open LIMINAL OS', click: showWindow },
    { label: line, enabled: false },
    { type: 'separator' },
    { label: 'Keep running when the window is closed', type: 'checkbox', checked: kernel.getSetting('runInBackground'),
      click: (i) => kernel.setSetting('runInBackground', i.checked) },
    { label: 'Notifications', type: 'checkbox', checked: kernel.getSetting('notifications'), click: (i) => kernel.setSetting('notifications', i.checked) },
    { type: 'separator' },
    { label: 'Quit', click: quitApp },
  ]));
}

function applyLoginItem() {
  // Only the installed app registers itself; a development run would register electron.exe.
  if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: kernel.getSetting('startWithWindows'), args: ['--hidden'] });
}

function notify(e) {
  if (!kernel.getSetting('notifications') || inQuietHours(kernel.getSetting('quietHours')) || !Notification.isSupported()) return;
  const n = notificationFor(e, kernel);
  if (!n) return;
  const note = new Notification({ title: n.title, body: n.body, icon: path.join(__dirname, 'icon.png'), silent: false });
  note.on('click', showWindow);
  note.show();
}

if (!app.requestSingleInstanceLock() && !process.env.LIMINAL_SMOKE) {
  app.quit();
} else {
  app.on('second-instance', () => showWindow());
}

// Schedules and deadline reminders run on real system time while the app is open or in the tray.
let goalTimer = null;
function goalTick() {
  try { kernel.goals.tick(); } catch (err) { console.error('goal schedule tick failed:', err); }
  kernel.weather.refresh().catch((err) => console.error('weather refresh failed:', err)); // fetches at most every 30 min, only with a place set
}

app.whenReady().then(() => {
  if (!app.hasSingleInstanceLock() && !process.env.LIMINAL_SMOKE) return;
  app.setAppUserModelId('local.liminal-os'); // lets Windows show notifications under the app's name
  // LIMINAL_DATA lets tests and smoke runs use a throwaway data folder.
  const dataDir = process.env.LIMINAL_DATA || path.join(app.getPath('userData'), 'data');
  kernel = new Kernel({ dataDir, importRoot: app.isPackaged ? '' : path.dirname(app.getAppPath()), secrets: fileSecrets(path.join(dataDir, 'credentials.json')) });
  kernel.onEvent((e) => {
    if (win && !win.isDestroyed()) win.webContents.send('kernel:event', e);
    notify(e);
    if (e.type === 'settings.changed' && e.data.key === 'startWithWindows') applyLoginItem();
    if (e.type.startsWith('task.') || e.type.startsWith('approval.') || e.type === 'settings.changed') updateTray();
  });
  goalTick();
  goalTimer = setInterval(goalTick, 60e3);
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'icon.png')).resize({ width: 16, height: 16 }));
  tray.on('click', showWindow);
  updateTray();
  applyLoginItem();
  // Started by Windows at sign-in: stay in the tray. Agents never start on their own either way.
  if (!(process.argv.includes('--hidden') && kernel.getSetting('runInBackground'))) createWindow();
});
// Closing the window closes the 3D view only; the kernel keeps running in the tray when allowed.
app.on('window-all-closed', () => {
  if (quitting || !kernel?.getSetting('runInBackground') || process.env.LIMINAL_SMOKE) app.quit();
});
app.on('before-quit', () => { quitting = true; });
app.on('will-quit', () => { clearInterval(goalTimer); try { kernel?.close(); } catch { /* already closed */ } });
