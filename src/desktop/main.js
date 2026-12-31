'use strict';
const { app, BrowserWindow, ipcMain, session, dialog, Notification, protocol } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { Multiverse, DEFAULT: DEFAULT_WORLD } = require('../core/multiverse');
const { Workflows } = require('../core/workflows');
const { WorkflowGraphs } = require('../core/workflow-graph');
const { StaffDesk } = require('../core/staff');
const { Colony } = require('../core/colony');
const { CrewLife, crewActions } = require('../core/crew-life');
const { ColonyResearch } = require('../core/colony-research');
const { ColonyExpansion } = require('../core/colony-expansion');
const { Casebook, caseActions } = require('../core/casebook');
const { talk } = require('../core/crew-chat');
const { HarnessHub } = require('../harness/desktop');
const { CityStore } = require('../core/city-store');
const { HomeStore } = require('../core/home-store');
const { readChosen } = require('../core/chosen-file');
const cityPrefs = require('../core/city-prefs');
const cityContract = require('../core/city/index.mjs');
const { holdOf } = require('../core/hold.mjs');
const pluginLib = require('../harness/plugins');
const workerLink = require('../harness/workers');
const { decodeCsv } = require('../harness/crm');
const { FILE: MEDIA_FILE, STALE: MEDIA_STALE } = require('../harness/media');
const mediaFiles = require('../harness/media-files');
const mcpServer = require('../harness/mcp-server');
const { shown: plainText } = require('../harness/proposals');
const sitePreview = require('./site-preview');
const { LayoutStore } = require('../core/layout');
const { ConstructionStore } = require('../core/construction');
const { machineTelemetry } = require('../core/telemetry');
const { Ecosystem } = require('../core/ecosystem');
const { mcpEvidence } = require('../core/mcp-client');
const { importSessionTranscript, transcriptProviderLabel } = require('../core/session-import');
const display = require('../core/display');
const { createUpdateCenter } = require('../core/system-update');
const { Presence } = require('../core/presence');
const { renderStudioReleaseCard } = require('../core/studio-artifact');
const { previewShare,commitShare,listShares } = require('../core/world-share');
const {randomUUID}=require('node:crypto');
const transfers=new Map();
const {sealedReceiptApi}=require('./sealed-receipt-api');
const {scoutApi}=require('./scout-api');
const {localModels}=require('./local-models');
const {stationApi}=require('./station-api');
const {sealApi}=require('./seal-api');
const {Departure}=require('./departure');
const {errorWords}=require('./error-words');
const {startFailure}=require('./start-failure');
const safeStart=require('./safe-start');
const {healthApi}=require('./health-api');
// Safe mode for this run: asked for on the command line or environment, or chosen after two starts did not finish.
let safe=safeStart.wanted({argv:process.argv,env:process.env});
let marks=null, startTimer=null, checkTimer=null, sampleTimer=null, quitting=false, crashed=false;
const rules=safeStart.crashRules();
const notWhenSafe=()=>{if(safe)throw Error(safeStart.SAFE_WORDS);};
function incomingTransfer(id){
  const now=Date.now();
  for(const [token,value] of transfers)if(value.expires<=now)transfers.delete(token);
  const entry=transfers.get(id);
  if(!entry||entry.destinationId!==worlds.activeId)throw Error('Transfer is expired or belongs to a different world.');
  return entry;
}
const { PrivateWorker, listenPrivateWorker, loopbackPrivateTransport, runPrivateCheck } = require('../core/private-worker');
let worker, activeLoopback, dispatchEpoch=0, chatAbort=null;
let worlds, win, nightTimer;
const modules=new Map();
const mall=()=>worlds.active;
const scout=scoutApi();
const localAi=localModels({os,fs,execFile:require('node:child_process').execFile,env:process.env,gpuInfo:()=>app.getGPUInfo('basic'),
  ollama:()=>mall().ollama,folder:()=>PROFILE,isPaused:()=>mall().isPaused(),isBusy:()=>!!chatAbort});
const sealedReceipts=sealedReceiptApi({
  scope:mall,
  selectOutput:async(id)=>{
    const selected=await dialog.showSaveDialog(win,{title:'Export a new encrypted receipt file',
      defaultPath:'dreamworld-receipt-'+id+'.liminalreceipt',filters:[{name:'Encrypted Dreamworld receipt',extensions:['liminalreceipt']}]});
    return selected.canceled?null:selected.filePath;
  },
  selectInput:async()=>{
    const selected=await dialog.showOpenDialog(win,{title:'Open an encrypted receipt summary',
      properties:['openFile'],filters:[{name:'Encrypted Dreamworld receipt',extensions:['liminalreceipt']}]});
    return selected.canceled?null:selected.filePaths[0];
  }
});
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
    // Crew life (friendships, home scenes) is story and lives in the colony save, on the Colony's own connection.
    const colony=new Colony(current.root);
    modules.set(id,{layout,build:new ConstructionStore(layout),city:new CityStore(layout),home:new HomeStore(layout),staff,eco,colony,life:new CrewLife(colony.db),casebook:new Casebook(colony.db),expansion:new ColonyExpansion(colony.db),research:new ColonyResearch(colony.db),workflow:new Workflows(current),graphs:new WorkflowGraphs(current)});
  }
  return modules.get(id);
}
let staffPickerOpen=false;
async function pickStaffTranscript(provider){
  const label=transcriptProviderLabel(provider);
  if(staffPickerOpen)throw Error('A transcript picker is already open.');
  staffPickerOpen=true;
  try{
    const selected=await dialog.showOpenDialog(win,{title:'Select a local '+label+' JSONL capture for aggregate-only inspection',
      filters:[{name:label+' JSONL',extensions:['jsonl']}],properties:['openFile']});
    return selected.canceled?null:selected.filePaths[0]??null;
  }finally{staffPickerOpen=false;}
}
// Web Studio: a page of a site is drawn in a hidden window of its own, in its own in-memory session,
// with scripts off. That window loads only the site's files through this scheme, which has to be
// named before the app is ready; every other request is refused. See site-preview.js.
protocol.registerSchemesAsPrivileged([sitePreview.privileged]);
// Offline by design, for names too. A page line such as <link rel="dns-prefetch" href="//name.example">
// made the hidden preview window ask the computer's resolver for a name the page chose, and a name
// lookup passes no request filter and no content policy. With this rule Chromium answers every
// lookup with "not found" and sends none. It has to be set before the app is ready, and it holds
// for every window and session. The cost: no part of the app may ask Chromium to resolve a name.
// None does today: the window is loaded from a file, the default session cancels http and https,
// and model calls, the weather and the worker link go through Node, not Chromium. Electron's net
// module, session.fetch or a loadURL to a host, by name or by address, would fail with
// ERR_NAME_NOT_RESOLVED. Shown in real Electron on Linux only; see test/desktop-offline-names.test.js.
app.commandLine.appendSwitch('host-resolver-rules', 'MAP * ~NOTFOUND');
let sitePreviewer=null;
const drawSite=(request)=>{
  if(!app.isReady())throw Error('The app is still starting. Draw the page again in a moment.');
  if(!sitePreviewer)sitePreviewer=sitePreview.createPreviewer({session,BrowserWindow});
  return sitePreviewer.render(request);
};
// Dream Colony harness: one Harness + Runner per world, events pushed to the window as they happen.
const hub=new HarnessHub({
  renderSite:drawSite,
  safe,
  send:(worldId,event)=>{
    if(win&&!win.isDestroyed())win.webContents.send('liminal2d:harness',{worldId,event});
    const heard=stationWorld(worldId);if(heard){station.hear(heard,event);seal.hear(heard);}
  },
  claudeExecutable:()=>tools().staff.find('claude',true),
  presence:()=>presence?api.presenceGet():null,
  // The Godot crew file a traveler is taken in from is chosen in the system's own dialog; the hub reads it.
  pickCrewFile:async()=>{
    const selected=await dialog.showOpenDialog(win,{title:'Choose a Godot crew file',properties:['openFile'],filters:[{name:'Godot crew file',extensions:['json']}]});
    return selected.canceled?null:selected.filePaths?.[0]??null;
  },
});
// Building types of the plugins switched on in the active world, told to the city contract before a city call that reads or checks a type.
const cityTypes=()=>{try{cityContract.setPluginTypes(hub.open(worlds.activeId,mall().root,{paused:mall().isPaused()}).harness.plugins.cityBuildings());}catch{cityContract.setPluginTypes([]);}};
const stationWorld=(id)=>{const w=hub.worlds.get(id);return w&&{id,root:path.dirname(w.harness.folder),harness:w.harness,runner:w.runner};};
// The activity record's seal: a changed or missing event is told to the window once, then shown on the Station Board.
const seal=sealApi({
  world:()=>{hub.open(worlds.activeId,mall().root,{paused:mall().isPaused()});return stationWorld(worlds.activeId);},
  alarm:(worldId)=>{if(win&&!win.isDestroyed())win.webContents.send('liminal2d:harness',{worldId,seal:'broken'});},
});
// A notice is kept here until it is gone, or the system may drop its events with it.
const notices=new Set();
const station=stationApi({
  world:()=>{hub.open(worlds.activeId,mall().root,{paused:mall().isPaused()});return stationWorld(worlds.activeId);},
  away:()=>!(win&&!win.isDestroyed()&&win.isFocused()),
  notify:({title,body},done)=>{
    if(!Notification.isSupported())return done(false,'This computer does not offer desktop notices.');
    const notice=new Notification({title,body});
    notices.add(notice);if(notices.size>20)notices.delete(notices.values().next().value);
    notice.once('show',()=>done(true));
    notice.once('failed',(_event,why)=>{notices.delete(notice);done(false,String(why).slice(0,200));});
    notice.once('close',()=>notices.delete(notice));
    notice.once('click',()=>{if(win&&!win.isDestroyed()){if(win.isMinimized())win.restore();win.show();win.focus();}});
    notice.show();
  },
});
const crewDesk=()=>crewActions(hub.open(worlds.activeId,mall().root,{paused:mall().isPaused()}).harness,tools().life);
const caseDesk=()=>caseActions(hub.open(worlds.activeId,mall().root,{paused:mall().isPaused()}).harness,tools().casebook,tools().life);
// Owner-initiated, application-wide check. The picker is the only way to
// choose a file for checksum verification; no paths or hashes come from IPC.
const updates=createUpdateCenter({
  currentVersion:require('../../package.json').version,
  confirmRelease:async()=>{
    const owner=win;
    if(!owner||owner.isDestroyed())return false;
    const choice=await dialog.showMessageBox(owner,{type:'question',
      title:'Check LIMINAL OS releases',message:'Contact GitHub for the latest public stable release?',
      detail:'One public request to api.github.com/repos/crabmane/liminal-os/releases/latest. GitHub may see your network address. No profile, project data, credentials or archive contents will be sent.',
      buttons:['Check official release','Cancel'],defaultId:1,cancelId:1,noLink:true});
    return choice.response===0&&win===owner&&!owner.isDestroyed();
  },
  pickArchive:async(name)=>{
    const selected=await dialog.showOpenDialog(win,{title:'Select the downloaded '+name,
      properties:['openFile'],filters:[{name:'LIMINAL OS portable archive',extensions:name.endsWith('.zip')?['zip']:['gz']}]});
    return selected.canceled?null:selected.filePaths?.[0]??null;
  },
});
const health=healthApi({
  get profile(){return PROFILE;},
  // The folder is known without the harness, so a damaged harness.db leaves the file checks and repairs working.
  world:()=>{const id=worlds.activeId,current=mall();return {id,root:current.root,open:()=>{const w=hub.open(id,current.root,{paused:current.isPaused()});return {harness:w.harness,runner:w.runner};}};},
  safe:()=>safe,
  stopped:()=>mall().isPaused(),
  worlds:()=>worlds.list().worlds,
  programs:(harness)=>programs(harness),
  seal:(w)=>seal.look(w),
  listen:()=>hub.open(worlds.activeId,mall().root,{paused:mall().isPaused()}).harness.workers.resume(),
  clearCache:async()=>{await session.defaultSession.clearCache();await session.defaultSession.clearStorageData({storages:['shadercache']});},
  setAside:(name)=>{
    if(name==='display.json'){shown=display.load(PROFILE);applyScale();}
    if(name==='cinematic.json')cinematicPrefs=require('../core/cinematic').load(PROFILE);
    if(name==='city-view.json')cityView=cityPrefs.load(PROFILE);
    if(name==='station.json')station.forget(worlds.activeId);
  },
  saveReport:async(text)=>{
    const selected=await dialog.showSaveDialog(win,{title:'Save a diagnostic report',defaultPath:`liminal-report-${new Date().toISOString().slice(0,10)}.md`,
      filters:[{name:'Markdown',extensions:['md']}]});
    if(selected.canceled||!selected.filePath)return null;
    try{fs.writeFileSync(selected.filePath,text,{encoding:'utf8',flag:'wx',mode:0o600});}
    catch(error){throw Error(error.code==='EEXIST'?'Choose a new file name; nothing was overwritten.':'Could not save the report.');}
    return {bytes:Buffer.byteLength(text,'utf8')};
  },
  facts:()=>diagnosticFacts(),
});
// Programs features need, looked for on the PATH without running them. Only what this world uses is "needed".
const onPath=(name)=>(process.env.PATH||'').split(path.delimiter).some(dir=>(process.platform==='win32'?['.exe','.cmd','.bat']:['']).some(ext=>{
  try{return !!dir&&fs.statSync(path.join(dir,name+ext)).isFile();}catch{return false;}
}));
async function programs(harness){
  const state=harness.state(), kinds=new Set(state.agents.map(a=>a.provider?.kind));
  let claude=false, ollama=false;
  try{claude=!!tools().staff.find('claude',true);}catch{}
  try{await mall().ollama.models(AbortSignal.timeout(1500));ollama=true;}catch{}
  return [{name:'git',found:onPath('git'),needed:(state.lab?.repos??0)>0},{name:'Claude Code',found:claude,needed:kinds.has('claude-code')},
    {name:'Ollama on this computer',found:ollama,needed:kinds.has('ollama')}];
}
async function diagnosticFacts(){
  // A harness that cannot open leaves the counts "not reported"; the rest of the report is still made.
  let harness=null, state=null;
  try{harness=hub.open(worlds.activeId,mall().root,{paused:mall().isPaused()}).harness;state=harness.state();}catch{}
  let gpu=[];
  try{gpu=((await app.getGPUInfo('basic')).gpuDevice??[]).map(d=>'0x'+Number(d.vendorId).toString(16));}catch{}
  const counts=()=>{
    const tasks={};for(const t of harness.all('SELECT status, COUNT(*) AS n FROM tasks GROUP BY status'))tasks[t.status]=t.n;
    return {agents:state.agents.length,'tasks by state':tasks,projects:state.projects.length,
      workflows:harness.get('SELECT COUNT(*) AS n FROM workflows').n,plugins:harness.get('SELECT COUNT(*) AS n FROM plugins').n};
  };
  let user='';try{user=os.userInfo().username;}catch{}
  return {app:app.getVersion(),electron:process.versions.electron,chrome:process.versions.chrome,node:process.versions.node,
    platform:process.platform,arch:process.arch,memoryGB:Math.round(os.totalmem()/2**30),cores:os.cpus().length,gpu,
    settings:{display:shown,city:cityView,'safe mode':safe},
    counts:state?counts():Object.fromEntries(['agents','tasks by state','projects','workflows','plugins'].map(k=>[k,'not reported'])),
    hide:{home:os.homedir(),profile:PROFILE,user,computer:os.hostname()}};
}
// A failed operation is counted for the diagnostic report by its code only.
const noted=async(run)=>{try{return await run();}catch(err){health.noteError(err?.code);throw err;}};
const harnessActions=hub.actions(()=>({id:worlds.activeId,root:mall().root,paused:mall().isPaused()}));
const api = {
  ...harnessActions,
  updateInfo:()=>updates.info(),
  updateCheck:(approved)=>updates.check(approved),
  updateVerify:(checkId,approved)=>updates.verify(checkId,approved),
  // The harness would answer these with "Stop All is on", which in safe mode may not be so.
  harnessCheckRun:(id)=>{notWhenSafe();return harnessActions.harnessCheckRun(id);},
  harnessPluginTry:(...args)=>{notWhenSafe();return harnessActions.harnessPluginTry(...args);},
  ...sealedReceipts.actions,
  ...scout.actions,
  ...station.actions,
  ...seal.actions,
  ...localAi.actions,
  // It loads and runs a model, so safe mode holds it like every other run.
  modelSpeed:(model,approved)=>{notWhenSafe();return localAi.actions.modelSpeed(model,approved);},
  ...health.actions,
  weatherGet: () => safe ? { point: null, sample: null, status: 'off', pending: false, held: true } : weather.view(),
  weatherEnable: (lat, lon) => { if (safe) throw Error('Safe mode is on. Restart the app to use live weather.'); return weather.enable(lat, lon); },
  weatherDisable: () => weather.disable(),
  displayGet: () => displayView(),
  presenceGet: () => presence.view(),
  presenceSet: (change) => presence.set(change),
  displaySet: (change) => { shown = display.save(PROFILE, display.merge(shown, change, lowPower)); applyScale(); return displayView(); },
  cinematicGet: () => cinematicPrefs,
  cinematicSet: (change) => { cinematicPrefs = require('../core/cinematic').save(PROFILE, require('../core/cinematic').merge(cinematicPrefs, change)); return cinematicPrefs; },
  departureStart: () => departure.start(),
  departureQuit: () => departure.now(),
  departureSummary: () => departure.summary(),
  summary: () => ({...mall().summary(),...(safe?{safe:true,paused:true,stopped:mall().isPaused()}:{}),hold:holdOf({safe,stopped:mall().isPaused()}),worldId:worlds.activeId,worldLabel:worlds.list().worlds.find(w=>w.id===worlds.activeId)?.label,layout:tools().layout.state()}),
  models: (approved) => mall().models(approved),
  runModel: (id, options) => { notWhenSafe(); return mall().runModel(id, options); },
  schedule: (id, options) => mall().schedule(id, options),
  cancelJob: (id) => mall().cancelJob(id),
  cancelSeries: (id) => mall().cancelSeries(id),
  claim: (mode) => mall().claim(mode),
  run: (id, approved) => { notWhenSafe(); return mall().run(id, approved); },
  receipt: (id) => mall().receipt(id),
  choose: (id, guide) => (notWhenSafe(), mall().run(mall().receipt(id).project, true, id, guide)),
  pause: (value) => {
    if(typeof value!=='boolean')throw Error('Invalid dispatch state.');
    if(value){dispatchEpoch++;chatAbort?.abort();localAi.stop();worker?.revokeAll();sealedReceipts.clear();scout.clear();hub.stopAll();return worlds.stopAll();}
    notWhenSafe();
    const resumed=mall().pause(false);
    hub.resume(worlds.activeId);
    return resumed;
  },
  worldsList:()=>worlds.list(),
  worldsCreate:(label)=>worlds.create(label),
  worldsSwitch:(id)=>{chatAbort?.abort();localAi.stop();sealedReceipts.clear();scout.clear();const left=worlds.activeId,next=worlds.switch(id);if(worlds.activeId!==left)void hub.leave(left);tellPresence();return next;},
  worldsArchive:(id)=>{
    chatAbort?.abort();localAi.stop();sealedReceipts.clear();scout.clear();seal.forget(stationWorld(id));hub.close(id);station.forget(id);
    // Its accesses end first: a program that stops half way has then shut a world out that is still here, and
    // not left one open that no page shows any more. What could not be ended is said once all is done.
    let left=null;
    if(worlds.list().worlds.some((w)=>w.id===id&&!w.archived&&!w.legacy))try{hub.shutOut(worlds.get(id).root);}catch(e){left=e;}
    const next=worlds.archive(id), cache=modules.get(id);
    if(cache){cache.staff.close();cache.layout.close();cache.eco.close();cache.colony.close();modules.delete(id);}
    tellPresence();
    if(left)throw left;
    return next;
  },
  worldsRestore:async(id)=>{
    const list=worlds.restore(id);
    if(!(await timeMachine.beforeRestore(id))){worlds.archive(id);throw Error('The world stays archived: no backup of it could be made before this update.');}
    return list;
  },
  worktree:(id,approved)=>{notWhenSafe();return mall().verifyWorktree(id,approved);},
  mcpEvidence:(receipt,approved)=>{
    const scoped=mall();
    scoped.assertApproved(approved);
    scoped.receipt(receipt);
    return mcpEvidence({profile:scoped.root,receipt,approved});
  },
  workerCheck:async(id,approved)=>{
    notWhenSafe();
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
  graphList:(project)=>tools().graphs.list(project),
  graphSave:(input)=>tools().graphs.save(input),
  graphPreview:(project,id)=>tools().graphs.preview(project,id),
  graphStart:(project,input)=>tools().graphs.start(project,input),
  graphReplay:(project,run)=>tools().graphs.replay(project,run),
  graphDecide:(project,input)=>tools().graphs.decide(project,input),
  graphExport:async(project,input)=>{
    const draft=tools().graphs.artifact(project,input);
    const save=await dialog.showSaveDialog(win,{title:'Export a new local workflow draft',defaultPath:draft.filename,
      filters:[{name:'Markdown',extensions:['md']}]});
    if(save.canceled||!save.filePath)return false;
    try{fs.writeFileSync(save.filePath,draft.markdown,{encoding:'utf8',flag:'wx'});}
    catch(error){throw Error(error.code==='EEXIST'?'Choose a new file name; no file was overwritten.':'Could not save the draft.');}
    return true;
  },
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
  // Colony simulation: every call reads the real roster first, so the sim only ever sees
  // crew and sessions that exist, and a project the Staff Desk refuses is refused here too.
  colonySummary:(id)=>{const t=tools();return t.colony.sync(id,t.staff.summary(id));},
  colonyJob:(id,input)=>{const t=tools();return t.colony.assignJob(id,t.staff.summary(id),input);},
  factionCreate:(id,input)=>{const t=tools();return t.colony.createFaction(id,t.staff.summary(id),input);},
  factionJoin:(id,input)=>{const t=tools();return t.colony.assignFaction(id,t.staff.summary(id),input);},
  factionTruce:(id,input)=>{const t=tools();return t.colony.truce(id,t.staff.summary(id),input);},
  // The owner's own room and its PC: furniture, pictures, notes and settings of the active world. A message
  // written to an agent there is made with harnessTaskCreate like any other task; homeTalkKeep only remembers it.
  homeState:()=>tools().home.state(),
  homeChange:(ops)=>tools().home.change(ops),
  homeIdea:(id)=>tools().home.idea(id),
  homeUndo:()=>tools().home.undo(),
  homeRedo:()=>tools().home.redo(),
  homeStartOver:()=>tools().home.startOver(),
  homeDesk:(change)=>tools().home.setDesk(change),
  homePictureSave:(picture)=>tools().home.savePicture(picture),
  homePictureRemove:(id)=>tools().home.removePicture(id),
  homeNoteSave:(note)=>tools().home.saveNote(note),
  homeNoteRemove:(id)=>tools().home.removeNote(id),
  homeTalks:(agentId)=>tools().home.talks(agentId),
  homeTalkKeep:(taskId,agentId,message)=>tools().home.keepTalk(taskId,agentId,message),
  homeTalkForget:(agentId)=>tools().home.forgetTalks(agentId),
  // Crew Quarters: real job records and saved pairings from the harness, beside the off-duty story from the colony save.
  crewQuarters:()=>crewDesk().crewQuarters(),
  crewPair:(input)=>crewDesk().crewPair(input),
  crewUnpair:(input)=>crewDesk().crewUnpair(input),
  crewOffer:(input)=>crewDesk().crewOffer(input),
  crewStory:(input)=>crewDesk().crewStory(input),
  crewForget:(input)=>crewDesk().crewForget(input),
  researchList:()=>tools().research.overview(),
  researchChange:(input)=>tools().research.change(input),
  expansionChange:(input)=>{const t=tools();return t.expansion.change(t.layout.state().seed,input);},
  caseBook:()=>caseDesk().caseBook(),
  caseStep:(input)=>caseDesk().caseStep(input),
  crewChatLog:(id,staffId)=>{const t=tools();return t.colony.chatLog(id,t.staff.summary(id),staffId);},
  // Talking to a crew avatar: one approved message, one real model reply, nothing else. Stop All aborts it.
  crewChat:async(id,staffId,input)=>{
    notWhenSafe();
    if(chatAbort)throw Error('A crew reply is already on its way.');
    if(localAi.running)throw Error('A local model speed check is running. Wait for it to finish.');
    const scoped=mall(), t=tools(), epoch=dispatchEpoch, controller=new AbortController();
    chatAbort=controller;
    try{
      return await talk({project:id,staffId,input,colony:t.colony,summary:t.staff.summary(id),isPaused:()=>scoped.isPaused(),
        ollama:scoped.ollama,claudeExecutable:()=>t.staff.find('claude',true),signal:controller.signal,
        stillValid:()=>epoch===dispatchEpoch&&scoped===mall()});
    }finally{if(chatAbort===controller)chatAbort=null;}
  },
  staffDiagnose:(tool,approved)=>tools().staff.diagnose(tool,approved),
  staffImportTranscript:async(provider,approved)=>{
    if(approved!==true)throw Error('Approve a read-only transcript import first.');
    const original=worlds.activeId;
    const chosen=await pickStaffTranscript(provider);
    if(!chosen)return null;
    if(original!==worlds.activeId)throw Error('The active world changed. Reopen Staff Tower.');
    return importSessionTranscript(chosen,true,provider);
  },
  staffAttachTranscript:async(project,target,options)=>{
    if(options?.approved!==true)throw Error('Approve a read-only transcript import first.');
    const provider=options.provider, original=worlds.activeId, desk=tools().staff;
    desk.checkTraceTarget(project,target);
    const chosen=await pickStaffTranscript(provider);
    if(!chosen)return null;
    if(original!==worlds.activeId)throw Error('The active world changed. Reopen Staff Tower.');
    return desk.attachTrace(project,target,{pickedPath:chosen,approved:true,provider});
  },
  layoutState:()=>tools().layout.state(),
  layoutSet:(slot,value)=>tools().layout.set(slot,value),
  layoutSeed:(value)=>tools().layout.seed(value),
  layoutExport:()=>tools().layout.export(),
  layoutImport:(serialized)=>tools().layout.import(serialized),
  layoutUndo:()=>tools().layout.undo(),
  wingFurnishing:(seed,coords)=>tools().layout.wingState(seed,coords),
  furnishWing:(seed,coords,furnishing)=>tools().layout.wingSet(seed,coords,furnishing),
  wingsOverview:(seed)=>tools().layout.wingOverview(seed),
  furnishWings:(seed,list,furnishing)=>tools().layout.wingSetMany(seed,list,furnishing),
  clearWings:(seed)=>tools().layout.wingClear(seed),
  undoWings:(seed)=>tools().layout.wingUndo(seed),
  buildingCatalog:()=>tools().build.catalog(),
  buildings:(seed)=>tools().build.list(seed),
  build:(seed,coords,order)=>tools().build.build(seed,coords,order,{projectExists:(id)=>{
    try{hub.open(worlds.activeId,mall().root,{paused:mall().isPaused()}).harness.project(id);return true;}catch{return false;}
  }}),
  demolish:(seed,coords)=>tools().build.demolish(seed,coords),
  // The Infinite City (src/core/city-store.js). Every argument is checked by the city contract
  // before anything is saved; files are chosen in the system's own dialogs and never by path.
  // The city view's choices for this computer (graphics, camera, comfort, keys): checked, then saved in the profile.
  // Safe mode draws the city as a 2D map for this run; the saved graphics choice is kept.
  cityPrefsGet:()=>safe?{...cityView,preset:'flat'}:cityView,
  cityPrefsSet:(change)=>{
    if(safe&&change&&Object.hasOwn(change,'preset'))throw Error('Safe mode is on. Restart the app to change the city graphics.');
    cityView=cityPrefs.save(PROFILE,cityPrefs.merge(cityView,change));return api.cityPrefsGet();
  },
  cityState:()=>{cityTypes();return tools().city.state();},
  cityAlter:(id,change)=>{cityTypes();return tools().city.alter(id,change);},
  cityPlace:(building)=>{cityTypes();return tools().city.place(building);},
  cityRemove:(id)=>tools().city.remove(id),
  cityMove:(id,to)=>tools().city.move(id,to),
  cityAssign:(agentId,buildingId)=>tools().city.assign(agentId,buildingId),
  cityHome:(agentId,buildingId)=>tools().city.house(agentId,buildingId),
  cityWear:(agentId,wear)=>tools().city.dress(agentId,wear),
  cityDistrict:(id,change)=>tools().city.nameDistrict(id,change),
  cityBlock:(cx,cz,change)=>tools().city.landscape(cx,cz,change),
  cityTheme:(id)=>tools().city.setTheme(id),
  // One of the example layouts that ship with the app (src/core/city/templates.mjs), grown on this city's own seed.
  cityExample:(id)=>{const e=cityContract.exampleOf(id);if(!e)throw Error('No such example layout.');const store=tools().city;cityTypes();return store.import(JSON.stringify({...e.layout,seed:store.read().seed}));},
  // The owner's own 3D models. The file is chosen in a native dialog and read here, never by the window;
  // the city's guarded reader checks it before anything is kept (src/core/city/glb.mjs).
  cityModels:()=>tools().city.models(),
  cityModelImport:async()=>{
    const worldId=worlds.activeId;
    const selected=await dialog.showOpenDialog(win,{title:'Import a 3D model',properties:['openFile'],filters:[{name:'Binary glTF',extensions:['glb']}]});
    if(selected.canceled||!selected.filePaths?.[0])return null;
    // One opened handle answers for the file's kind, size and bytes (src/core/chosen-file.js).
    const file=selected.filePaths[0], bytes=readChosen(file,cityContract.LIMITS.assetBytes);
    if(!bytes)throw Error('Choose a .glb file of at most 2 MB.');
    if(worlds.activeId!==worldId)throw Error('The active world changed. Open City Hall and import again.');
    return tools().city.addModel(path.basename(file).replace(/\.glb$/i,'').replace(/[^A-Za-z0-9 _.-]/g,' ').trim().slice(0,60)||'Model',bytes);
  },
  cityFound:(id)=>tools().city.found(id),
  cityModelMesh:(id)=>tools().city.modelMesh(id),
  cityModelRemove:(id)=>tools().city.removeModel(id),
  cityModelPlace:(input)=>tools().city.placeModel(input),
  cityModelUnplace:(id)=>tools().city.unplaceModel(id),
  cityProp:(input)=>tools().city.addProp(input),
  cityPropRemove:(id)=>tools().city.removeProp(id),
  cityRoomAdd:(id,piece)=>tools().city.furnish(id,piece),
  cityRoomMove:(id,ref,to)=>tools().city.refurnish(id,ref,to),
  cityRoomRemove:(id,ref)=>tools().city.unfurnish(id,ref),
  cityRoomClear:(id)=>tools().city.clearRoom(id),
  cityRestore:(id)=>tools().city.restore(id),
  citySeed:(seed)=>tools().city.setSeed(seed),
  cityUndo:()=>tools().city.undo(),
  cityReset:()=>tools().city.reset(),
  cityLog:()=>tools().city.log(50),
  cityExport:async()=>{
    const store=tools().city, text=store.export();
    const selected=await dialog.showSaveDialog(win,{title:'Export this city layout',defaultPath:`liminal-city-${new Date().toISOString().slice(0,10)}.json`,
      filters:[{name:'LIMINAL city layout',extensions:['json']}]});
    if(selected.canceled||!selected.filePath)return null;
    try{fs.writeFileSync(selected.filePath,text,{encoding:'utf8',flag:'wx',mode:0o600});}
    catch(error){throw Error(error.code==='EEXIST'?'Choose a new file name; nothing was overwritten.':'Could not export the city layout.');}
    return {bytes:Buffer.byteLength(text,'utf8')};
  },
  cityImport:async()=>{
    const worldId=worlds.activeId;
    const selected=await dialog.showOpenDialog(win,{title:'Import a city layout',properties:['openFile'],filters:[{name:'LIMINAL city layout',extensions:['json']}]});
    if(selected.canceled||!selected.filePaths?.[0])return null;
    const bytes=readChosen(selected.filePaths[0],cityContract.LIMITS.importBytes);
    if(!bytes)throw Error('Choose a city layout file under 512 KB.');
    let text;
    try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{throw Error('That file is not text. Nothing was changed.');}
    if(worlds.activeId!==worldId)throw Error('The active world changed. Open City Hall and import again.');
    return tools().city.import(text);
  },
  // One building with its room as a file of its own. Written only where the owner chose, never over a file that is there.
  cityBuildingExport:async(id)=>{
    cityTypes();
    const text=tools().city.exportBuilding(id);
    const selected=await dialog.showSaveDialog(win,{title:'Save this building as a template',defaultPath:`liminal-building-${new Date().toISOString().slice(0,10)}.json`,
      filters:[{name:'LIMINAL building template',extensions:['json']}]});
    if(selected.canceled||!selected.filePath)return null;
    try{fs.writeFileSync(selected.filePath,text,{encoding:'utf8',flag:'wx',mode:0o600});}
    catch(error){throw Error(error.code==='EEXIST'?'Choose a new file name; nothing was overwritten.':'Could not save the building template.');}
    return {bytes:Buffer.byteLength(text,'utf8')};
  },
  // A template is a file from outside: sized and read through one opened handle, decoded strictly, and checked by the city contract before anything is placed.
  cityBuildingImport:async(at)=>{
    const worldId=worlds.activeId;
    const selected=await dialog.showOpenDialog(win,{title:'Place a building from a template',properties:['openFile'],filters:[{name:'LIMINAL building template',extensions:['json']}]});
    if(selected.canceled||!selected.filePaths?.[0])return null;
    const bytes=readChosen(selected.filePaths[0],cityContract.LIMITS.templateBytes);
    if(!bytes)throw Error('Choose a building template file under 64 KB.');
    let text;
    try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{throw Error('That file is not text. Nothing was changed.');}
    if(worlds.activeId!==worldId)throw Error('The active world changed. Open City Hall and place the building again.');
    cityTypes();
    return tools().city.placeTemplate(text,at);
  },
  claimProperty:(seed,coords,input)=>tools().build.claimProperty(seed,coords,input,{departmentExists:(id)=>{
    // The property selector has already read this world's HR directory. Never open a
    // previously unopened runner as a side effect of labeling a fictional building.
    try{return hub.worlds.get(worlds.activeId)?.harness.department(id).id===id;}catch{return false;}
  }}),
  // Memory archive files go through native dialogs; nothing is overwritten and imports are size-capped.
  harnessMemoryExport:async()=>{
    const data=api.harnessMemoryExportData();
    const selected=await dialog.showSaveDialog(win,{title:'Export the colony memory archive',defaultPath:`colony-memory-${new Date().toISOString().slice(0,10)}.json`,
      filters:[{name:'Memory archive',extensions:['json']}]});
    if(selected.canceled||!selected.filePath)return null;
    try{fs.writeFileSync(selected.filePath,JSON.stringify(data,null,2),{encoding:'utf8',flag:'wx',mode:0o600});}
    catch(error){throw Error(error.code==='EEXIST'?'Choose a new file name; nothing was overwritten.':'Could not export the memory archive.');}
    return {count:data.memories.length};
  },
  harnessMemoryImport:async()=>{
    const worldId=worlds.activeId;
    const selected=await dialog.showOpenDialog(win,{title:'Import a colony memory archive',properties:['openFile'],filters:[{name:'Memory archive',extensions:['json']}]});
    if(selected.canceled||!selected.filePaths?.[0])return null;
    const file=selected.filePaths[0], st=fs.statSync(file);
    if(!st.isFile()||st.size>64*1024*1024)throw Error('Choose a memory archive file under 64 MB.');
    let data;try{data=JSON.parse(fs.readFileSync(file,'utf8'));}catch{throw Error('That file is not a memory archive.');}
    if(worlds.activeId!==worldId)throw Error('The active world changed. Open the memory archive and import again.');
    return api.harnessMemoryImportData(data);
  },
  // Sales Floor contacts as CSV: same rules (native dialogs, no overwrite, size cap). The file is
  // the owner's own; it is read as text and never run.
  harnessCrmExport:async()=>{
    const data=api.harnessCrmExportData();
    const selected=await dialog.showSaveDialog(win,{title:'Export the Sales Floor contacts',defaultPath:`contacts-${new Date().toISOString().slice(0,10)}.csv`,
      filters:[{name:'Contacts',extensions:['csv']}]});
    if(selected.canceled||!selected.filePath)return null;
    try{fs.writeFileSync(selected.filePath,data.csv,{encoding:'utf8',flag:'wx',mode:0o600});}
    catch(error){throw Error(error.code==='EEXIST'?'Choose a new file name; nothing was overwritten.':'Could not export the contacts.');}
    return {count:data.count};
  },
  harnessCrmImport:async()=>{
    const worldId=worlds.activeId;
    const selected=await dialog.showOpenDialog(win,{title:'Import contacts from a CSV file',properties:['openFile'],filters:[{name:'Contacts',extensions:['csv']}]});
    if(selected.canceled||!selected.filePaths?.[0])return null;
    const file=selected.filePaths[0], st=fs.statSync(file);
    if(!st.isFile()||st.size>256*1024)throw Error('Choose a CSV file of at most 256 KB.');
    const text=decodeCsv(fs.readFileSync(file));
    if(worlds.activeId!==worldId)throw Error('The active world changed. Open the Sales Floor and import again.');
    return api.harnessCrmImportData(text);
  },
  // Workflow files: same rules as the memory archive (native dialogs, no overwrite, size cap).
  harnessWorkflowExport:async(id)=>{
    const data=api.harnessWorkflowExportData(id);
    const safe=data.name.replace(/[^A-Za-z0-9 _-]+/g,'').trim().replace(/\s+/g,'-').toLowerCase()||'workflow';
    const selected=await dialog.showSaveDialog(win,{title:'Export a workflow',defaultPath:`${safe}.workflow.json`,filters:[{name:'Workflow',extensions:['json']}]});
    if(selected.canceled||!selected.filePath)return null;
    try{fs.writeFileSync(selected.filePath,JSON.stringify(data,null,2),{encoding:'utf8',flag:'wx',mode:0o600});}
    catch(error){throw Error(error.code==='EEXIST'?'Choose a new file name; nothing was overwritten.':'Could not export the workflow.');}
    return {name:data.name};
  },
  harnessWorkflowImport:async(projectId)=>{
    const worldId=worlds.activeId;
    const selected=await dialog.showOpenDialog(win,{title:'Import a workflow',properties:['openFile'],filters:[{name:'Workflow',extensions:['json']}]});
    if(selected.canceled||!selected.filePaths?.[0])return null;
    const file=selected.filePaths[0], st=fs.statSync(file);
    if(!st.isFile()||st.size>1024*1024)throw Error('Choose a workflow file under 1 MB.');
    let data;try{data=JSON.parse(fs.readFileSync(file,'utf8'));}catch{throw Error('That file is not a LIMINAL OS workflow.');}
    if(worlds.activeId!==worldId)throw Error('The active world changed. Open the Automation Plant and import again.');
    return api.harnessWorkflowImportData(data,projectId);
  },
  // Engineering Lab. A check is a command that runs as the user, so saving one needs a native
  // confirmation that shows the exact command; the renderer alone cannot define one.
  harnessCheckSave:async(id,input)=>{
    const worldId=worlds.activeId, {harness}=hub.open(worldId,mall().root,{paused:mall().isPaused()});
    const c=harness.dev.normalize(input,id?harness.dev.checkRow(id):null);
    const shown=[c.program,...c.args.map((a)=>/^[A-Za-z0-9_\-.:/\\=@+,]+$/.test(a)?a:JSON.stringify(a))].join(' ');
    const choice=await dialog.showMessageBox(win,{type:'warning',buttons:[id?'Save changes':'Add check','Cancel'],defaultId:1,cancelId:1,noLink:true,
      title:'Engineering Lab check',message:`${id?'Change':'Add'} the check “${c.name}” for ${harness.project(c.projectId).name}?`,
      detail:`Command: ${shown}\n\nIt runs as you, in the project folder, not in a sandbox. ${c.ask?'Agents must ask you before every run.':'Agents may run it without asking you.'} Time limit ${c.timeoutSeconds} s.`});
    if(choice.response!==0)return null;
    if(worlds.activeId!==worldId)throw Error('The active world changed. Open the Engineering Lab and save the check again.');
    return harness.dev.saveCheck(id||null,input);
  },
  harnessRepoImport:async(projectId)=>{
    const worldId=worlds.activeId, {harness}=hub.open(worldId,mall().root,{paused:mall().isPaused()});
    harness.project(projectId);
    const selected=await dialog.showOpenDialog(win,{title:'Copy a local Git repository into this project',properties:['openDirectory']});
    if(selected.canceled||!selected.filePaths?.[0])return null;
    if(worlds.activeId!==worldId)throw Error('The active world changed. Open the Engineering Lab and import again.');
    return harness.dev.importRepo(projectId,selected.filePaths[0]);
  },
  // Plugin Store: a plugin from a folder is third-party code, so installing it needs a native
  // confirmation that names its author and every permission. The files read here are the ones
  // installed: the digest is taken from this same read.
  harnessPluginInstallFolder:async()=>{
    const worldId=worlds.activeId, {harness}=hub.open(worldId,mall().root,{paused:mall().isPaused()});
    const selected=await dialog.showOpenDialog(win,{title:'Install a LIMINAL OS plugin from a folder',properties:['openDirectory']});
    if(selected.canceled||!selected.filePaths?.[0])return null;
    const files=pluginLib.readPackage(selected.filePaths[0]), p=harness.plugins.preview(files);
    const adds=[...p.contributes.tools.map(t=>'tool '+t.name),...p.contributes.professions.map(x=>'profession '+x.name),
      ...p.contributes.workflowTemplates.map(w=>'workflow '+w.name),...p.contributes.themes.map(t=>'theme '+t.name)].join(', ')||'nothing';
    const perms=p.permissions.length?p.permissions.map(x=>'• '+x.text).join('\n'):'• none (it runs no code)';
    const choice=await dialog.showMessageBox(win,{type:'warning',buttons:[p.change==='update'?'Update plugin':'Install plugin','Cancel'],defaultId:1,cancelId:1,noLink:true,
      title:'Plugin Store',message:`${p.change==='update'?'Update':'Install'} “${p.name}” ${p.version} by ${p.author}?`,
      detail:`Third-party plugin from a folder. It adds: ${adds}.\n\nIt may:\n${perms}\n\nIts code runs as WebAssembly in a separate process with no file, network or program access, and every agent call waits for your approval.\n\nFingerprint ${p.digest.slice(0,16)}`});
    if(choice.response!==0)return null;
    if(worlds.activeId!==worldId)throw Error('The active world changed. Open the Plugin Store and install again.');
    return harness.plugins.install(files,{digest:p.digest,source:'folder'});
  },
  // Communications Center: giving another program access to this world is asked for here, in the
  // system's own dialog, with everything it opens. The secret goes back to the page once, with the
  // text a client is set up with; it is in no event, no log and no message of this app.
  harnessMcpGrant:async(input)=>{
    const worldId=worlds.activeId, {harness}=hub.open(worldId,mall().root,{paused:mall().isPaused()});
    const a=harness.comms.normalize(input), reads=a.capabilities.filter(c=>c.id!=='propose'), suggests=a.capabilities.find(c=>c.id==='propose');
    const choice=await dialog.showMessageBox(win,{type:'warning',buttons:['Give access','Cancel'],defaultId:1,cancelId:1,noLink:true,
      title:'Communications Center',message:`Give “${plainText(a.name)}” access to ${a.projectId?`the project “${plainText(a.projectName)}”`:'all projects of this world, also those made later'}?`,
      detail:[reads.length?'The program that has this access can read:\n'+reads.map(c=>`- ${c.label}: ${c.words}`).join('\n'):'The program that has this access can read nothing with it.',
        ...(suggests?[suggests.words]:[]),
        ...(reads.length?['It may send what it reads to a cloud model. This app cannot see or stop that.']:[]),
        `Whoever has the secret can use it. ${a.days===null?'It has no end until you revoke it.':`It ends after ${a.days} ${a.days===1?'day':'days'}, or when you revoke it.`}`].join('\n\n')});
    if(choice.response!==0)return null;
    if(worlds.activeId!==worldId)throw Error('The active world changed. Open the Communications Center and make the access again.');
    const made=harness.comms.create(input);
    return {...made,settings:JSON.stringify({mcpServers:{'liminal-os':mcpServer.settings(harness.folder,made.secret)}},null,2)};
  },
  // Relay Tower: a network address lets other machines on that network reach the worker link,
  // so opening it there needs a native confirmation. This computer only (127.0.0.1) needs none.
  harnessWorkersListenNetwork:async(input)=>{
    const worldId=worlds.activeId, opts={paused:mall().isPaused()};
    const host=String(input?.host??''), port=Number(input?.port??workerLink.DEFAULT_PORT);
    const hit=workerLink.addresses().find(a=>a.address===host&&a.lan);
    if(!hit)throw Error('Choose one of this computer\'s network addresses.');
    const choice=await dialog.showMessageBox(win,{type:'warning',buttons:['Open the link','Cancel'],defaultId:1,cancelId:1,noLink:true,
      title:'Relay Tower',message:`Open the worker link on ${host}:${port}?`,
      detail:`Machines on the network of ${hit.label} can reach this port. Only a machine with a one-time join code or a worker key you enrolled gets past its encryption (TLS with pre-shared keys).\n\nWorkers run model calls only. Tools, files and approvals stay on this computer.\n\nYour firewall may ask whether to allow it.`});
    if(choice.response!==0)return null;
    if(worlds.activeId!==worldId)throw Error('The active world changed. Open the Relay Tower again.');
    await hub.listenWorkers(worldId,mall().root,opts,{host,port});
    return hub.workersView(worldId,mall().root,opts);
  },
  // Web Studio: a copy of an approved site goes to a folder picked here, in the system's own dialog.
  // The window never names a path, and nothing is uploaded: the app has no hosting.
  harnessSiteExport:async(id,revision)=>{
    const worldId=worlds.activeId;
    const {harness}=hub.open(worldId,mall().root,{paused:mall().isPaused()});
    const site=harness.sites.get(id);
    if(site.state!=='approved'||!site.approvalHolds)throw Error(site.state==='approved'?'The files changed after the approval. Send the site back to draft and approve the files as they are now.':'Only an approved site is copied out. Send it for review and approve it first.');
    const selected=await dialog.showOpenDialog(win,{title:'Pick a new, empty folder for the copy of “'+site.name+'”',buttonLabel:'Copy the site here',properties:['openDirectory','createDirectory']});
    if(selected.canceled||!selected.filePaths?.[0])return null;
    if(worlds.activeId!==worldId)throw Error('The active world changed. Open the Web Studio and copy the site again.');
    return harness.sites.exportTo(id,selected.filePaths[0],revision);
  },
  // Media Studio: a file made elsewhere is picked here, in the system's own dialog, copied into the
  // project's workspace and registered. The window never names a path, and the file that was picked
  // stays where it is.
  harnessMediaBringIn:async(id,revision)=>{
    const worldId=worlds.activeId;
    const {harness}=hub.open(worldId,mall().root,{paused:mall().isPaused()});
    const item=harness.media.get(id);
    if(!MEDIA_FILE.includes(item.kind))throw Error('This production is a text and takes no file. Write its text instead.');
    if(item.revision!==revision)throw Error(MEDIA_STALE);
    const type=mediaFiles.MEDIA_KINDS[item.kind], extensions=Object.values(mediaFiles.TYPES).filter(x=>x.kind===type).flatMap(x=>x.ext);
    const selected=await dialog.showOpenDialog(win,{title:'Pick a file for “'+item.name+'”',buttonLabel:'Bring the file in',properties:['openFile'],filters:[{name:{image:'Images',video:'Videos',audio:'Sound files'}[type],extensions}]});
    if(selected.canceled||!selected.filePaths?.[0])return null;
    if(worlds.activeId!==worldId)throw Error('The active world changed. Open the Media Studio and bring the file in again.');
    // Asked again: the dialog may have been open for long, and nothing is copied for a production that moved on.
    if(harness.media.get(id).revision!==revision)throw Error(MEDIA_STALE);
    // Contents that are registered here already keep the place they have: no second copy is made of them.
    const known=typeof harness.media.standing==='function'?sha=>harness.media.standing(id,sha):undefined;
    const got=await mediaFiles.bringIn(selected.filePaths[0],harness.project(item.projectId).workspace,{kind:item.kind,known});
    try{return await harness.media.register(id,{path:got.rel},revision);}
    catch(err){if(!err.code&&!got.already)err.message+=' The copy is in the project as '+got.rel+' and can be registered from the list of its files.';throw err;}
  },
  harnessPatchExport:async(projectId)=>{
    const {harness}=hub.open(worlds.activeId,mall().root,{paused:mall().isPaused()});
    const data=harness.dev.patch(projectId);
    const safe=data.project.replace(/[^A-Za-z0-9 _-]+/g,'').trim().replace(/\s+/g,'-').toLowerCase()||'project';
    const selected=await dialog.showSaveDialog(win,{title:'Export the project commits as a patch',defaultPath:`${safe}.patch`,filters:[{name:'Patch',extensions:['patch']}]});
    if(selected.canceled||!selected.filePath)return null;
    try{fs.writeFileSync(selected.filePath,data.text,{encoding:'utf8',flag:'wx',mode:0o600});}
    catch(error){throw Error(error.code==='EEXIST'?'Choose a new file name; nothing was overwritten.':'Could not write the patch.');}
    return {commits:data.commits,uncommitted:data.uncommitted};
  },
  serverRoom:()=>({...machineTelemetry({os,metrics:app.getAppMetrics(),
    harness:hub.usage(worlds.activeId,mall().root,{paused:mall().isPaused()})}),backups:timeMachine.live()}),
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
  'ecosystem.enroll':(id,approved)=>tools().eco.enroll(id,approved),
  'ecosystem.assess':(id,evaluation,approved)=>{
    mall().assertApproved(approved);
    return tools().eco.assess(id,evaluation,approved);
  },
  'ecosystem.promote':(id,evaluation,approved)=>tools().eco.promote(id,evaluation,approved),
  'ecosystem.revert':(id,evaluation,approved)=>tools().eco.revert(id,evaluation,approved),
  'ecosystem.releaseCard':async(id,evaluation,approved)=>{
    if(approved!==true)throw Error('Approve a new local release card first.');
    const card=renderStudioReleaseCard(tools().eco,id,evaluation);
    const selected=await dialog.showSaveDialog(win,{title:'Export a new local release card',defaultPath:card.filename,
      filters:[{name:'Self-contained HTML',extensions:['html']}]});
    if(selected.canceled||!selected.filePath)return null;
    try{fs.writeFileSync(selected.filePath,card.html,{encoding:'utf8',flag:'wx'});}
    catch(error){throw Error(error.code==='EEXIST'?'Choose a new file name; nothing was overwritten.':'Could not export the release card.');}
    return {sha256:card.sha256,receiptId:card.receiptId};
  },
  shareStage:({receiptId,destinationId,approved}={})=>{
    if(approved!==true||destinationId===worlds.activeId||!worlds.list().worlds.some(x=>x.id===destinationId&&!x.archived))throw Error('Approve sending the summary to a different active world.');
    for(const [token,value] of transfers)if(value.expires<=Date.now())transfers.delete(token);
    if(transfers.size>=12)throw Error('Wait for an outstanding transfer to expire or complete it first.');
    const r=mall().receipt(receiptId);
    const token=randomUUID();
    transfers.set(token,{sourceWorldId:worlds.activeId,destinationId,receiptId:r.id,expires:Date.now()+10*60000});
    return true;
  },
  shareList:(projectId)=>{
    mall().project(projectId);
    return {incoming:[...transfers.entries()].filter(([,t])=>t.destinationId===worlds.activeId&&t.expires>Date.now())
      .map(([token,t])=>({token,receiptId:t.receiptId,sourceLabel:worlds.list().worlds.find(w=>w.id===t.sourceWorldId)?.label||'Source world'})),
      saved:listShares(worlds,worlds.activeId,projectId)};
  },
  sharePreview:(token,projectId)=>{
    const t=incomingTransfer(token);
    return previewShare(worlds,t.sourceWorldId,t.receiptId,t.destinationId,projectId);
  },
  shareImport:(token,{projectId,fingerprint,approved}={})=>{
    const t=incomingTransfer(token);
    const inserted=commitShare(worlds,{...t,projectId,fingerprint,sourceApproved:true,destinationApproved:approved});
    transfers.delete(token);
    return inserted;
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
// The profile folder holds the worlds and this computer's comfort and display choices.
const PROFILE = process.env.LIMINAL_2D_PROFILE || path.join(app.getPath('userData'), 'closing-shift');
const lowPower = process.platform === 'linux' && process.env.LIMINAL_LOW_POWER === '1';
const weather = require('../core/weather').weatherStation(PROFILE, {
  confirm: async ({lat,lon}) => {
    const choice = await dialog.showMessageBox(win, {
      type:'question', title:'Local weather', message:'Use live weather for ' + lat + '°, ' + lon + '°?',
      detail:'Save this rounded location on this device for all worlds. While the app is open, Open-Meteo will receive it every 15 minutes and on retries, along with your IP address. Non-commercial use only. Disconnect in Comfort and display to forget it.',
      buttons:['Enable weather','Cancel'], defaultId:1, cancelId:1, noLink:true,
    });
    return choice.response === 0;
  },
});
let shown = display.load(PROFILE);
let cityView = cityPrefs.load(PROFILE);
let cinematicPrefs = require('../core/cinematic').load(PROFILE);
// "End shift and quit" only. Every other way of closing the app goes straight to 'will-quit' below.
const departure = new Departure({
  enabled: () => cinematicPrefs.closing === true,
  read: {
    running: () => [...hub.worlds.values()].reduce((n, w) => n + w.runner.status().running.length, 0),
    approvals: () => { const h = hub.worlds.get(worlds.activeId)?.harness; return h && h.get("SELECT COUNT(*) n FROM approvals WHERE status='pending'").n + h.comms.waiting(); },
    night: () => worlds.list().worlds.filter((w) => !w.archived).reduce((n, w) => n + worlds.get(w.id).jobs().filter((j) => j.status === 'queued').length, 0),
  },
  quit: () => app.quit(),
  force: () => { if (win && !win.isDestroyed()) win.destroy(); app.quit(); },
});
// Discord status, off until the user turns it on. It is told whether the world is the built-in one, never a name.
let presence = null;
const tellPresence = () => presence.world(worlds.activeId === DEFAULT_WORLD);
// Drawing without the graphics card (the display choice, or LIMINAL_GPU=off for a board whose driver
// Chromium cannot use, docs/RASPBERRY-PI.md) has to be set before the app is ready.
const gpuByEnv = process.env.LIMINAL_GPU === 'off', gpuOff = gpuByEnv || shown.gpu === 'off';
if (gpuOff) app.disableHardwareAcceleration();
const profileDesk = require('./profile-api').profileActions({
  dir: PROFILE, lowPower, safe: () => safe,
  display: { get: () => shown, set: (change) => { shown = display.save(PROFILE, display.merge(shown, change, lowPower)); } },
  city: { get: () => cityView, set: (change) => { cityView = cityPrefs.save(PROFILE, cityPrefs.merge(cityView, change)); } },
  setConcurrency: (n) => hub.setConcurrency(n),
  facts: async () => ({
    ...machineTelemetry({ os }).system, lowPower,
    cards: await require('../core/graphics').graphicsCards({ fs, execFile: require('node:child_process').execFile, platform: os.platform(), env: process.env, gpuInfo: () => app.getGPUInfo('basic') }),
    softwareRenderer: gpuOff || /software|disabled|unavailable/.test(app.getGPUFeatureStatus().gpu_compositing ?? ''),
  }),
});
Object.assign(api, profileDesk.actions);
hub.setConcurrency(profileDesk.tasks());
// Time Machine and the Security Center (src/desktop/time-machine-api.js, security-api.js).
const openWorldNow=()=>{hub.open(worlds.activeId,mall().root,{paused:mall().isPaused()});return stationWorld(worlds.activeId);};
const pickOne=async(title,properties,filters)=>{const picked=await dialog.showOpenDialog(win,{title,properties,filters});return picked.canceled?null:picked.filePaths?.[0]??null;};
const ask=async(options)=>(await dialog.showMessageBox(win,{type:'warning',title:'LIMINAL OS',defaultId:1,cancelId:1,noLink:true,...options})).response===0;
const timeMachine=require('./time-machine-api').timeMachineApi({
  profile:PROFILE, worlds:()=>worlds, safe:()=>safe,
  // The harness is opened only when something asks for it: with a damaged database this page is the way back.
  current:()=>({id:worlds.activeId,mall:mall(),label:worlds.list().worlds.find(w=>w.id===worlds.activeId)?.label??'World',get harness(){return openWorldNow().harness;}}),
  choose:{folder:(title)=>pickOne(title,['openDirectory','createDirectory']),
    file:(title)=>pickOne(title,['openFile'],[{name:'LIMINAL backup',extensions:['liminalbackup']}])},
  confirm:({message,detail,buttons})=>ask({message,detail,buttons}),
  tell:(body)=>{try{if(Notification.isSupported())new Notification({title:'LIMINAL OS',body}).show();}catch{/* the backup goes on without it */}},
});
let lastSeal=null;
const security=require('./security-api').securityApi({
  world:openWorldNow, electron:process.versions.electron,
  log:require('../core/net-log').createNetLog({dir:PROFILE}),
  facts:()=>({services:{weather:{on:!safe&&!!weather.view().point},discord:presence?{on:!!api.presenceGet().prefs.on}:null},seal:lastSeal}),
  confirm:({title,detail,yes})=>ask({message:title,detail,buttons:[yes,'Cancel']}),
  raise:(w,line)=>station.raise(w,line),
});
Object.assign(api,timeMachine.actions,security.actions,{
  securityState:async()=>{lastSeal=await seal.actions.sealState();return security.actions.securityState();},
});
const applyScale = () => { if (win && !win.isDestroyed()) win.webContents.setZoomFactor(shown.scale / 100); };
const displayView = () => ({ prefs: display.forSession(shown, lowPower), gpu: { drawing: !gpuOff, byEnv: gpuByEnv, restart: !gpuByEnv && (shown.gpu === 'off') !== gpuOff } });
// The window that died is reloaded once; a second time soon after, the owner chooses.
function restartSafe(){app.relaunch({args:[...process.argv.slice(1).filter(a=>a!=='--safe-mode'),'--safe-mode']});app.quit();}
function watchForCrashes(){
  win.webContents.on('render-process-gone',async(_event,details)=>{
    const next=rules.renderer(details.reason,quitting);
    if(next==='ignore')return;
    clearTimeout(startTimer);
    health.note('crash','window','bad',`The window’s process ended (${details.reason}).`);
    if(next==='reload'){win.webContents.reload();return;}
    crashed=true;
    const {response}=await dialog.showMessageBox(win,{type:'error',title:'LIMINAL OS',message:'The window stopped twice in two minutes.',
      buttons:['Reload','Restart in safe mode','Quit'],defaultId:0,cancelId:2,noLink:true});
    if(response===0){crashed=false;win.webContents.reload();}
    else if(response===1)restartSafe();
    else app.quit();
  });
  let asking=false;
  win.on('unresponsive',async()=>{
    if(asking)return;
    asking=true;
    const {response}=await dialog.showMessageBox(win,{type:'warning',title:'LIMINAL OS',message:'The window is not responding.',
      buttons:['Wait','Reload'],defaultId:0,cancelId:0,noLink:true});
    asking=false;
    if(response===1)win.webContents.reload();
  });
  app.on('child-process-gone',(_event,details)=>{
    if(details.type!=='GPU')return;
    const next=rules.gpu(details.reason,quitting);
    if(next==='ignore')return;
    health.note('crash','graphics','attention',`The graphics process ended (${details.reason}).`);
    if(next==='suggest')void dialog.showMessageBox(win,{type:'warning',title:'LIMINAL OS',message:'The graphics process has stopped three times in five minutes.',
      detail:'In Comfort and display, try “draw without the graphics card”, then restart the app.',buttons:['OK'],noLink:true});
  });
}
if (!app.requestSingleInstanceLock()) app.quit();
else app.whenReady().then(async () => {
  // No window exists yet, so without this the process would stay, unseen, holding the single-instance lock.
  try { worlds = new Multiverse(PROFILE); }
  catch (err) {
    console.error(err);
    const { title, content } = startFailure(err, PROFILE);
    dialog.showErrorBox(title, content);
    app.exit(1);
    return;
  }
  marks = safeStart.startMarks(PROFILE);
  if (marks.ask && !safe) {
    const { response } = await dialog.showMessageBox({ type: 'warning', title: 'LIMINAL OS', message: 'The last two starts did not finish.',
      detail: 'Safe mode keeps agents, schedules, plugins and links off for this run. Nothing saved is changed.',
      buttons: ['Start in safe mode', 'Start as usual'], defaultId: 0, cancelId: 0, noLink: true });
    safe = response === 0;
  }
  hub.safe = safe;
  marks.begin();
  // Before anything opens a world whose database this version changes.
  if (!(await timeMachine.beforeUpdate())) { marks.finish(); app.quit(); return; }
  if (safe) health.note('start', 'safe-mode', 'attention', 'Started in safe mode.');
  presence = new Presence(PROFILE, { builtIn: worlds.activeId === DEFAULT_WORLD, held: safe });
  worker=new PrivateWorker({authorize:({worldId,projectId})=>worlds.authorizeProject(worldId,projectId)});
  // Offline by design: Electron's spell checker would fetch its dictionary from a Google CDN on a
  // cold start, outside the request filter below, so it is switched off before any window exists.
  session.defaultSession.setSpellCheckerLanguages([]);
  // The page may ask for nothing but this: that the mouse turns the head in the first-person view of the
  // owner's room, from the app's own window. The system lets go of the mouse on Escape whatever the page does.
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => cb(permission === 'pointerLock' && !!win && wc === win.webContents));
  session.defaultSession.setPermissionCheckHandler(() => false);
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (_detail, cb) => cb({ cancel: true }));
  win = new BrowserWindow({ width: 1180, height: 820, minWidth: 720, minHeight: 560, title: 'LIMINAL OS', icon: path.join(__dirname, 'icon.png'),
    backgroundColor: '#12191b', webPreferences: { zoomFactor: shown.scale / 100, preload: path.join(__dirname, 'preload.js'), nodeIntegration: false, contextIsolation: true, sandbox: true } });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  ipcMain.handle('liminal2d:call', async (event, name, args, scope) => {
    if (event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame) return { error: 'Invalid sender.' };
    if (!Object.hasOwn(api, name) || !Array.isArray(args) || args.length > 3) return { error: 'Unknown operation.' };
    const rootActions=['updateInfo','updateCheck','updateVerify','profileGet','profileSet','profileUndo','tasksSet','cityPrefsGet','cityPrefsSet','weatherGet','weatherEnable','weatherDisable','displayGet','displaySet','cinematicGet','cinematicSet','departureStart','departureQuit','departureSummary','presenceGet','presenceSet','summary','worldsList','worldsCreate','worldsSwitch','worldsArchive','worldsRestore'];
    if (!rootActions.includes(name) && !(name==='pause'&&args[0]===true) && scope!==worlds.activeId){
      return {error:'The active world changed. Reopen this action in that world.'};
    }
    try { return { value: await noted(() => api[name](...args)) }; }
    catch (err) { return { error: errorWords(err) }; }
  });
  // Night Shift does not fire in safe mode; its jobs stay queued.
  if (!safe) nightTimer = setInterval(() => {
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
  watchForCrashes();
  timeMachine.start();
  security.start(async()=>{lastSeal=await seal.actions.sealState();});
  // A start is finished when the window has loaded and 15 s passed without a crash.
  win.webContents.once('did-finish-load', () => {
    startTimer = setTimeout(() => marks.finish(), 15000);
    checkTimer = setTimeout(() => health.atStart(), 30000);
    startTimer.unref?.(); checkTimer.unref?.();
  });
  sampleTimer = setInterval(() => {
    const metrics = app.getAppMetrics();
    health.sample({ appMB: metrics.reduce((n, p) => n + (p.memory?.workingSetSize || 0), 0) / 1024, processes: metrics.length });
  }, 60000);
  sampleTimer.unref?.();
  win.loadFile(path.join(__dirname, '..', 'ui', 'index.html'));
});
app.on('before-quit', () => { quitting = true; });
app.on('window-all-closed', () => app.quit());
app.on('will-quit', (event) => {
  departure.leaving();
  // Closed by the person counts as a finished start, unless it is closed because the window kept crashing.
  clearTimeout(startTimer);clearTimeout(checkTimer);clearInterval(sampleTimer);
  if(!crashed)marks?.finish();
  // Take the Discord status back first. The app quits again when Discord answers, or after a second.
  if (presence?.showing) { event.preventDefault(); presence.close().finally(() => app.quit()); return; }
  presence?.close();
  clearInterval(nightTimer);chatAbort?.abort();localAi.stop();worker?.revokeAll();sealedReceipts.clear();scout.clear();
  for(const id of hub.worlds.keys())seal.forget(stationWorld(id));
  sitePreviewer?.close();
  mediaFiles.stopBringIns();
  hub.closeAll();
  for(const scope of modules.values()){scope.staff.close();scope.layout.close();scope.eco.close();scope.colony.close();}
  worlds?.close();
});
