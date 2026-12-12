'use strict';
const { app, BrowserWindow, ipcMain, session, dialog } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { Mall } = require('../core/shift');
let mall, win;
const api = {
  summary: () => mall.summary(),
  claim: (mode) => mall.claim(mode),
  run: (id, approved) => mall.run(id, approved),
  receipt: (id) => mall.receipt(id),
  choose: (id, guide) => mall.run(mall.receipt(id).project, true, id, guide),
  pause: (value) => mall.pause(value),
  export: async (id) => {
    const r = mall.receipt(id);
    if (!r.patch) throw Error('This receipt does not have a patch.');
    const picked = await dialog.showSaveDialog(win, { title: 'Export patch to a new file',
      defaultPath: 'closing-shift-' + r.id + '.patch', filters: [{ name: 'Git patch', extensions: ['patch'] }] });
    if (picked.canceled || !picked.filePath) return false;
    try { fs.writeFileSync(picked.filePath, r.patch, { encoding: 'utf8', flag: 'wx' }); }
    catch (err) { if (err.code === 'EEXIST') throw Error('Choose a new name. Nothing was overwritten.'); throw Error('Could not save the patch.'); }
    return true;
  },
};
if (!app.requestSingleInstanceLock()) app.quit();
else app.whenReady().then(() => {
  mall = new Mall(process.env.LIMINAL_2D_PROFILE || path.join(app.getPath('userData'), 'closing-shift'));
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, cb) => cb(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (_detail, cb) => cb({ cancel: true }));
  win = new BrowserWindow({ width: 1180, height: 820, minWidth: 720, minHeight: 560, title: 'LIMINAL OS · Closing Shift (2D)',
    backgroundColor: '#12191b', webPreferences: { preload: path.join(__dirname, 'preload.js'), nodeIntegration: false, contextIsolation: true, sandbox: true } });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  ipcMain.handle('liminal2d:call', async (event, name, args) => {
    if (event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame) return { error: 'Invalid sender.' };
    if (!Object.hasOwn(api, name) || !Array.isArray(args) || args.length > 2) return { error: 'Unknown operation.' };
    try { return { value: await api[name](...args) }; }
    catch (err) { return { error: err.code ? 'Local operation could not finish (' + err.code + ').' : err.message }; }
  });
  app.on('second-instance', () => { if (win?.isMinimized()) win.restore(); win?.focus(); });
  win.loadFile(path.join(__dirname, '..', 'ui', 'index.html'));
});
app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => mall?.close());
