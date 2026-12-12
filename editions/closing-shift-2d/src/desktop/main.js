'use strict';
const { app, BrowserWindow, ipcMain, session, dialog } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { Multiverse } = require('../core/multiverse');
const { Workflows } = require('../core/workflows');
const { StaffDesk } = require('../core/staff');
const { LayoutStore } = require('../core/layout');
const { Ecosystem } = require('../core/ecosystem');
const { exportBackup } = require('../core/backup');
const { PrivateWorker, listenPrivateWorker, loopbackPrivateTransport, runPrivateCheck } = require('../core/private-worker');
let worker, activeLoopback, dispatchEpoch=0;
let worlds, win, nightTimer;
const modules=new Map();
const mall=()=>worlds.active;
function tools(){
  const id=worlds.activeId, current=mall();
  if(!modules.has(id)){
    const layout=new LayoutStore(current.root);
    const staff=new StaffDesk(current.root,{
      project:(projectId)=>current.summary().projects.find(p=>p.id===projectId),
      receipt:(n)=>current.receipt(n),
      receipts:(pid)=>current.summary().receipts.filter(x=>x.project===pid),
    });
    const eco=new Ecosystem(current.root,{receiptFor:(n)=>current.receipt(n),projectFor:(id)=>current.project(id)});
    modules.set(id,{layout,staff,eco,workflow:new Workflows(current)});
  }
  return modules.get(id);
}
const api = {
  summary: () => ({...mall().summary(),worldId:worlds.activeId,worldLabel:worlds.list().worlds.find(w=>w.id===worlds.activeId)?.label,layout:tools().layout.state()}),
  models: (approved) => mall().models(approved),
  runModel: (id, options) => mall().runModel(id, options),
  schedule: (id, options) => mall().schedule(id, options),
  cancelJob: (id) => mall().cancelJob(id),
  claim: (mode) => mall().claim(mode),
  run: (id, approved) => mall().run(id, approved),
  receipt: (id) => mall().receipt(id),
  choose: (id, guide) => mall().run(mall().receipt(id).project, true, id, guide),
  pause: (value) => {
    if(typeof value!=='boolean')throw Error('Invalid dispatch state.');
    if(value){dispatchEpoch++;worker?.revokeAll();}
    return value?worlds.stopAll():mall().pause(false);
  },
  worldsList:()=>worlds.list(),
  worldsCreate:(label)=>worlds.create(label),
  worldsSwitch:(id)=>worlds.switch(id),
  worldsArchive:(id)=>{
    const next=worlds.archive(id), cache=modules.get(id);
    if(cache){cache.staff.close();cache.layout.close();cache.eco.close();modules.delete(id);}
    return next;
  },
  worldsRestore:(id)=>worlds.restore(id),
  worktree:(id,approved)=>mall().verifyWorktree(id,approved),
  workerCheck:async(id,approved)=>{
    const scoped=mall(), worldId=worlds.activeId, authorizedEpoch=dispatchEpoch;
    scoped.assertApproved(approved);
    if(activeLoopback)throw Error('A private check is already running.');
    const sample=scoped.snapshot(id);
    const grant=worker.pair({worldId,projectId:id,approved});
    activeLoopback=true;
    let transport;
    try{
      transport=await listenPrivateWorker(worker,{approved:true});
      const result=await runPrivateCheck({grant,sequence:1,sample:{readme:sample.readme,files:Object.keys(sample.docs).sort()},
        transport:loopbackPrivateTransport(transport.port)});
      if(authorizedEpoch!==dispatchEpoch||!worlds.authorizeProject(worldId,id))return {status:'stopped'};
      scoped.audit('network.'+result.status,id);
      return result;
    }finally{worker.revoke(grant.grantId);try{await transport?.close();}finally{activeLoopback=false;}}
  },
  workflowSummary:(id)=>tools().workflow.list(id),
  workflowSave:(input)=>tools().workflow.save(input),
  workflowDry:(project,id)=>tools().workflow.dryRun(project,id),
  workflowRun:(project,input)=>tools().workflow.execute(project,input),
  workflowReplay:(project,id)=>tools().workflow.replay(project,id),
  releaseDraft:(project,input)=>tools().workflow.releaseDraft(project,input),
  releaseRead:(project,id)=>tools().workflow.releaseRead(project,id),
  releaseExport:async(project,id)=>{
    const draft=tools().workflow.releaseRead(project,id);
    const chosen=await dialog.showSaveDialog(win,{title:'Export a new local Markdown draft',defaultPath:'release-draft-'+id+'.md',
      filters:[{name:'Markdown',extensions:['md']}]});
    if(chosen.canceled||!chosen.filePath)return false;
    try{fs.writeFileSync(chosen.filePath,draft.markdown,{encoding:'utf8',flag:'wx'});}
    catch(error){throw Error(error.code==='EEXIST'?'File exists; choose a new name.':'Could not export the draft.');}
    return true;
  },
  workflowNote:(project,text)=>tools().workflow.note(project,text),
  workflowSearch:(project,query)=>tools().workflow.search(project,query),
  staffSummary:(id)=>tools().staff.summary(id),
  staffCreate:(id,input)=>tools().staff.create(id,input),
  staffAssign:(id,input)=>tools().staff.assign(id,input),
  staffTransition:(id,input)=>tools().staff.transition(id,input),
  staffDiscover:()=>tools().staff.discover(),
  staffDiagnose:(tool,approved)=>tools().staff.diagnose(tool,approved),
  layoutState:()=>tools().layout.state(),
  layoutSet:(slot,value)=>tools().layout.set(slot,value),
  layoutSeed:(value)=>tools().layout.seed(value),
  layoutExport:()=>tools().layout.export(),
  layoutImport:(serialized)=>tools().layout.import(serialized),
  layoutUndo:()=>tools().layout.undo(),
  'ecosystem.summary':()=>tools().eco.summary(),
  'ecosystem.preview':(manifest,digest)=>tools().eco.preview(manifest,digest),
  'ecosystem.install':(manifest,digest,permissions)=>tools().eco.install(manifest,digest,permissions),
  'ecosystem.rollback':(id,version,permissions)=>tools().eco.rollback(id,version,permissions),
  'ecosystem.studio':(template,label,projectId)=>{
    mall().project(projectId);
    return tools().eco.createStudio(template,label,projectId);
  },
  'ecosystem.link':(id,receiptId)=>tools().eco.linkReceipt(id,receiptId),
  'ecosystem.evaluate':(id,receiptId)=>tools().eco.evaluate(id,receiptId),
  'ecosystem.promote':(id,evaluation,approved)=>tools().eco.promote(id,evaluation,approved),
  'ecosystem.revert':(id,evaluation,approved)=>tools().eco.revert(id,evaluation,approved),
  backupWorld:async()=>{
    const source=mall();
    const dest=await dialog.showOpenDialog(win,{title:'Choose where to save a new workflow backup folder',properties:['openDirectory']});
    if(dest.canceled||!dest.filePaths[0])return null;
    return exportBackup(source,dest.filePaths[0]);
  },
  export: async (id) => {
    const r = mall().receipt(id);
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
  worlds = new Multiverse(process.env.LIMINAL_2D_PROFILE || path.join(app.getPath('userData'), 'closing-shift'));
  worker=new PrivateWorker({authorize:({worldId,projectId})=>worlds.authorizeProject(worldId,projectId)});
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, cb) => cb(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (_detail, cb) => cb({ cancel: true }));
  win = new BrowserWindow({ width: 1180, height: 820, minWidth: 720, minHeight: 560, title: 'LIMINAL OS · Closing Shift (2D)',
    backgroundColor: '#12191b', webPreferences: { preload: path.join(__dirname, 'preload.js'), nodeIntegration: false, contextIsolation: true, sandbox: true } });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  ipcMain.handle('liminal2d:call', async (event, name, args, scope) => {
    if (event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame) return { error: 'Invalid sender.' };
    if (!Object.hasOwn(api, name) || !Array.isArray(args) || args.length > 3) return { error: 'Unknown operation.' };
    const rootActions=['summary','worldsList','worldsCreate','worldsSwitch','worldsArchive','worldsRestore'];
    if (!rootActions.includes(name) && !(name==='pause'&&args[0]===true) && scope!==worlds.activeId){
      return {error:'The active world changed. Reopen this action in that world.'};
    }
    try { return { value: await api[name](...args) }; }
    catch (err) { return { error: err.code ? 'Local operation could not finish (' + err.code + ').' : err.message }; }
  });
  nightTimer = setInterval(() => {
    try {
      const advanced=worlds.tick();
      if(advanced.length && win && !win.isDestroyed()){
        win.webContents.send('liminal2d:updated');
      }
    } catch {
      // A failed atomic transaction leaves the scheduled job pending. Stop this
      // timer instead of retrying a failing database action on a loop.
      clearInterval(nightTimer);
      if(win && !win.isDestroyed()) win.webContents.send('liminal2d:updated','Night Shift paused after a storage error. Restart to recover.');
    }
  },5000);
  app.on('second-instance', () => { if (win?.isMinimized()) win.restore(); win?.focus(); });
  win.loadFile(path.join(__dirname, '..', 'ui', 'index.html'));
});
app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => {
  clearInterval(nightTimer);worker?.revokeAll();
  for(const scope of modules.values()){scope.staff.close();scope.layout.close();scope.eco.close();}
  worlds?.close();
});
