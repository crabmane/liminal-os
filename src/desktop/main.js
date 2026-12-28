'use strict';
const { app, BrowserWindow, ipcMain, session, dialog, shell, clipboard } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { Multiverse, DEFAULT: DEFAULT_WORLD } = require('../core/multiverse');
const { OrganizationRegistry } = require('../core/organizations');
const { organizationRecoveryApi } = require('./organization-recovery-api');
const { Workflows } = require('../core/workflows');
const { WorkflowGraphs } = require('../core/workflow-graph');
const { StaffDesk } = require('../core/staff');
const { Colony } = require('../core/colony');
const { CrewLife, crewActions } = require('../core/crew-life');
const { ColonyResearch } = require('../core/colony-research');
const { ColonyExpansion } = require('../core/colony-expansion');
const { Casebook, caseActions } = require('../core/casebook');
const { talk } = require('../core/crew-chat');
const {hardware}=require('../core/local-ai-setup');
const {localSetupApi}=require('./local-ai-setup-api');
const { HarnessHub } = require('../harness/desktop');
const pluginLib = require('../harness/plugins');
const workerLink = require('../harness/workers');
const { LayoutStore } = require('../core/layout');
const {createLayoutProfileSession,layoutProfileScope}=require('../core/layout-profile-session');
const { ConstructionStore } = require('../core/construction');
const { machineTelemetry, readAppMetrics } = require('../core/telemetry');
const {createHostCpuAction}=require('../core/cpu-utilization');
const {createAmdGpuBusyAction}=require('../core/amd-gpu-busy');
const {createGraphicsCapabilityAction}=require('../core/graphics-capabilities');
const { profileStorageAction } = require('../core/profile-storage');
const { Ecosystem } = require('../core/ecosystem');
const {createAcademyCaseSession}=require('../core/academy-case');
const { exportBackup } = require('../core/backup');
const { mcpEvidence } = require('../core/mcp-client');
const {catalogForWorld}=require('../core/mcp-discovery');
const { importSessionTranscript, transcriptProviderLabel } = require('../core/session-import');
const display = require('../core/display');
const {createPowerProfileReview}=require('./display-power-profile');
const {createAppearanceReconcileReview}=require('./display-appearance-reconcile');
const { createUpdateCenter } = require('../core/system-update');
const { Presence } = require('../core/presence');
const { renderStudioReleaseCard } = require('../core/studio-artifact');
const { previewShare,commitShare,listShares } = require('../core/world-share');
const {randomUUID}=require('node:crypto');
const transfers=new Map();
const {sealedReceiptApi}=require('./sealed-receipt-api');
const {scoutApi}=require('./scout-api');
const {createBroadcastSession}=require('./broadcast-session');
const {createCommunityNativeConsent}=require('./community-native-consent');
const {createYouTubeSession}=require('./youtube-session');
const {createKickSession}=require('./kick-session');
const {createObsSession}=require('./obs-session');
const {createObsNativeConsent}=require('./obs-native-consent');
const {createKickNativeConsent}=require('./kick-native-consent');
const {createBroadcastShutdown,observeBroadcastCleanup}=require('./broadcast-shutdown');
const {createBroadcastConsentGuard}=require('./broadcast-consent-guard');
const {createCouncilNativeConsent,createCouncilExternalConsent,createCouncilSynthesisConsent}=require('./council-native-consent');
const {createArchivistNativeConsent}=require('./archivist-native-consent');
const {createDockerInventorySession,createDockerNativeConsent}=require('./docker-inventory-session');
const {createHomeAssistantSession,createHomeAssistantNativeConsent}=require('./home-assistant-session');
const {createWorkforcePrivateNative}=require('./workforce-private-native');
const {createResourceMcpSession,createResourceMcpNativeConsent}=require('./resource-mcp-session');
const {createLocalOcrSession}=require('./local-ocr-session');
const {createLocalSpeechSession}=require('./local-speech-session');
const {createOllamaVersionSession,createOllamaVersionNativeConsent,createLmStudioInventorySession,createLmStudioNativeConsent}=require('./ollama-version-session');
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
const scoutAvailable=()=>Boolean(worlds&&win&&!win.isDestroyed()&&!organizationPickerOpen&&organizations.selectedId===ACTIVE_ORGANIZATION&&broadcastShutdown.canBegin());
const scoutActions=Object.fromEntries(Object.entries(scout.actions).map(([name,action])=>[name,(...args)=>{
  if(!scoutAvailable())throw Error('Scout tools are unavailable for this organization selection.');
  return action(...args);
}]));
const broadcastScope=()=>worlds&&win&&!win.isDestroyed()?{organizationId:ACTIVE_ORGANIZATION,worldId:worlds.activeId,instance:mall(),owner:win}:null;
// Other-provider observations never invoke renderer Status/reconcile/cleanup.
const broadcastGuard=createBroadcastConsentGuard({scope:broadcastScope,blocked:provider=>!broadcastShutdown.canBegin()||(provider==='advisory'?false:provider==='obs'?false:provider==='kick'?broadcast.exclusiveBlocked()||youtube.exclusiveBlocked():
  kick.coexistenceBlocked()||(provider==='twitch'?youtube.coexistenceBlocked():broadcast.coexistenceBlocked()))});
const broadcast=createBroadcastSession({
  scope:broadcastScope,canProceed:()=>broadcastGuard.canProceed('twitch'),
  privateGuard:{dialog:broadcastGuard.dialog,canProceed:provider=>broadcastGuard.canProceed(provider)&&!mall().isPaused()},privateDialog:dialog,
  confirmCommunity:createCommunityNativeConsent({guard:broadcastGuard,dialog}),
  confirmBroadcaster:async selected=>{
    const choice=await broadcastGuard.dialog('twitch',owner=>dialog.showMessageBox(owner,{type:'question',title:'Enable local Twitch sample review',
      message:'Collect only future manually drained Twitch messages into a temporary local review sample?',
      detail:'Selected broadcaster ID: '+selected.broadcasterId+'. Read-as user ID: '+selected.readAsUserId+'. Up to 50 literal messages and UTC receipt times, no viewer identifiers. You manually choose rows to prepare extractive questions and repeated suggestions. No model, tools, provider requests, clipboard, publication or persistent storage. Clear or stop at any time; disconnect or handoff clears the sample.',
      buttons:['Cancel','Enable local review'],defaultId:0,cancelId:0,noLink:true}));
    return choice?.response===1;
  },
  confirm:async selected=>{
    const choice=await broadcastGuard.dialog('twitch',owner=>dialog.showMessageBox(owner,{type:'question',title:'Authorize read-only Twitch chat',
      message:'Request a Twitch device authorization and connect to the selected chat only after you authorize?',
      detail:'Public client ID: '+selected.clientId+'\nBroadcaster ID: '+selected.broadcasterId+'\nRead-as user ID: '+selected.readAsUserId+'\nTwitch receives the public client ID at device authorization; you must manually open its official activation page and enter the public code. After you authorize, the app validates the selected user/client and read-only chat scope before connection. Chat exists only in this local workspace while connected. No writing, moderation, publishing, models, tools, automatic browser opening or credential storage. Stop or leaving this world disconnects the session.',
      buttons:['Cancel','Request read-only authorization'],defaultId:0,cancelId:0,noLink:true}));
    return choice?.response===1;
  }
});
const youtube=createYouTubeSession({
  scope:broadcastScope,canProceed:()=>broadcastGuard.canProceed('youtube'),
  confirm:async selected=>{
    const choice=await broadcastGuard.dialog('youtube',owner=>dialog.showMessageBox(owner,{type:'question',title:'Authorize read-only YouTube chat',
      message:'Choose a registered Google Desktop OAuth configuration and prepare a local authorization listener?',
      detail:'Selected live chat ID: '+selected.liveChatId+'\nGoogle authorization requests the YouTube read-only account scope. Only this selected chat is queried by LIMINAL OS. You choose a local Desktop OAuth JSON, then separately choose to open the official Google page in your system browser. Chat is temporary in this workspace, manually read only. No posting, moderation, publishing, models, tools, background polling or saved credentials. Stop or leaving this world disconnects.',
      buttons:['Cancel','Choose local Desktop OAuth configuration'],defaultId:0,cancelId:0,noLink:true}));
    return choice?.response===1;
  },
  selectConfig:async()=>{
    const selected=await broadcastGuard.dialog('youtube',owner=>dialog.showOpenDialog(owner,{title:'Choose your registered Google Desktop OAuth JSON',properties:['openFile'],filters:[{name:'Desktop OAuth configuration',extensions:['json']}]}));
    return !selected||selected.canceled||selected.filePaths.length!==1?null:selected.filePaths[0];
  },
  openBrowser:url=>broadcastGuard.open('youtube',()=>shell.openExternal(url))
});
const kick=createKickSession({scope:broadcastScope,canProceed:()=>broadcastGuard.canProceed('kick'),...createKickNativeConsent({guard:broadcastGuard,dialog})});
const obs=createObsSession({scope:broadcastScope,canProceed:()=>broadcastGuard.canProceed('obs'),...createObsNativeConsent({guard:broadcastGuard,dialog,clipboard}),
  observe:provider=>({twitch:broadcast,youtube,kick})[provider]?.observeConnection()??'unknown'});
const dockerInventory=createDockerInventorySession({scope:broadcastScope,canProceed:()=>broadcastGuard.canProceed('advisory')&&!mall().isPaused(),confirm:createDockerNativeConsent({guard:broadcastGuard,dialog})});
const homeAssistant=createHomeAssistantSession({
  scope:()=>organizations.selectedId===ACTIVE_ORGANIZATION?broadcastScope():null,
  canProceed:()=>organizations.selectedId===ACTIVE_ORGANIZATION&&broadcastGuard.canProceed('advisory')&&!mall().isPaused(),
  confirm:createHomeAssistantNativeConsent({guard:broadcastGuard,dialog})
});
const resourceMcp=createResourceMcpSession({
  scope:()=>{const s=broadcastScope();return s&&organizations.selectedId===ACTIVE_ORGANIZATION?{...s,base:organizations.base}:null;},
  canProceed:()=>organizations.selectedId===ACTIVE_ORGANIZATION&&broadcastGuard.canProceed('advisory')&&!mall().isPaused(),
  confirm:createResourceMcpNativeConsent({guard:broadcastGuard,dialog})
});
const workforcePrivate=createWorkforcePrivateNative({
  current:()=>{const s=broadcastScope(),c=hub.workforceScope?.();
    return s&&c&&s.worldId===c.worldId&&organizations.selectedId===ACTIVE_ORGANIZATION&&broadcastGuard.canProceed('advisory')&&!mall().isPaused()?{...s,scope:c.scope,harness:c.h}:null;},
  confirm:async(owner,options)=>(await broadcastGuard.dialog('advisory',w=>w===owner?dialog.showMessageBox(w,{...options,type:'question',title:'Private historical counts'}):null))?.response===1,
  reveal:async(owner,options)=>(await broadcastGuard.dialog('advisory',w=>w===owner?dialog.showMessageBox(w,{...options,type:'question',title:'Private one-time local URL'}):null))?.response===1,
  copy:url=>clipboard.writeText(url)
});
const hostCpu=createHostCpuAction({os,current:()=>{
  const s=broadcastScope();
  return s&&organizations.selectedId===ACTIVE_ORGANIZATION&&broadcastShutdown.canBegin()&&!mall().isPaused()?s:null;
}});
const hostGpu=createAmdGpuBusyAction({current:()=>{
  const s=broadcastScope();
  return s&&organizations.selectedId===ACTIVE_ORGANIZATION&&broadcastShutdown.canBegin()&&!mall().isPaused()?s:null;
}});
const hostGraphics=createGraphicsCapabilityAction({app,current:()=>{
  const s=broadcastScope();
  return s&&organizations.selectedId===ACTIVE_ORGANIZATION&&broadcastShutdown.canBegin()&&!mall().isPaused()?s:null;
}});
app.on('gpu-info-update',hostGraphics.readyEvent);
app.on('child-process-gone',(_event,details)=>{if(details?.type==='GPU')hostGraphics.lostEvent();});
const localOcr=createLocalOcrSession({scope:()=>organizations.selectedId===ACTIVE_ORGANIZATION?broadcastScope():null,
  canProceed:()=>organizations.selectedId===ACTIVE_ORGANIZATION&&broadcastGuard.canProceed('advisory')&&!mall().isPaused(),
  choose:async owner=>{
    const v=await broadcastGuard.dialog('advisory',w=>w===owner?dialog.showOpenDialog(w,{title:'Choose your own BMP or PGM image for local OCR',properties:['openFile'],filters:[{name:'Canonical images (BMP or PGM)',extensions:['bmp','pgm']}]}):null);
    return v?.canceled===false&&Array.isArray(v.filePaths)&&v.filePaths.length===1?v.filePaths[0]:null;
  },
  confirm:async(owner,v)=>(await broadcastGuard.dialog('advisory',w=>w===owner?dialog.showMessageBox(w,{type:'question',title:'Approve selected-image local OCR?',
    message:'Read text from this one selected image?',
    detail:'Selected image: '+v.width+' × '+v.height+', '+v.bytes+' bytes. SHA-256 '+v.digest+'. Fixed locally installed Linux Tesseract English OCR; image pixels travel only through standard input. Recognized text may be inaccurate or sensitive. No automatic recording, clipboard, file modification, memory save, network request or model call. Missing support refuses.',
    buttons:['Cancel','Run this one local OCR'],defaultId:0,cancelId:0,noLink:true}):null))?.response===1});
const ollamaVersion=createOllamaVersionSession({scope:()=>organizations.selectedId===ACTIVE_ORGANIZATION?broadcastScope():null,
  canProceed:()=>organizations.selectedId===ACTIVE_ORGANIZATION&&broadcastGuard.canProceed('advisory')&&!mall().isPaused(),
  confirm:createOllamaVersionNativeConsent({guard:broadcastGuard,dialog})});
const lmStudioInventory=createLmStudioInventorySession({scope:()=>organizations.selectedId===ACTIVE_ORGANIZATION?broadcastScope():null,
  canProceed:()=>organizations.selectedId===ACTIVE_ORGANIZATION&&broadcastGuard.canProceed('advisory')&&!mall().isPaused(),
  confirm:createLmStudioNativeConsent({guard:broadcastGuard,dialog})});
const academyCase=createAcademyCaseSession({current:()=>{
  const s=broadcastScope();return s&&organizations.selectedId===ACTIVE_ORGANIZATION&&broadcastShutdown.canBegin()?{...s,paused:mall().isPaused()}:null;
}});
const academySkillLibrary=require('../core/academy-skill-library').createAcademySkillLibrary({current:()=>{
  const s=broadcastScope(),eco=s&&modules.get(s.worldId)?.eco;return s&&eco&&organizations.selectedId===ACTIVE_ORGANIZATION&&broadcastShutdown.canBegin()?{...s,eco}:null;
}});
const layoutProfiles=createLayoutProfileSession({current:()=>{
  const s=broadcastScope();return s&&organizations.selectedId===ACTIVE_ORGANIZATION&&broadcastShutdown.canBegin()?layoutProfileScope(modules,{...s,paused:s.instance.isPaused()}):null;
}});
const localSpeech=createLocalSpeechSession({scope:()=>organizations.selectedId===ACTIVE_ORGANIZATION?broadcastScope():null,
  canProceed:()=>organizations.selectedId===ACTIVE_ORGANIZATION&&!organizationPickerOpen&&broadcastGuard.canProceed('advisory')&&!mall().isPaused(),
  confirm:async(owner,v)=>(await broadcastGuard.dialog('advisory',w=>w===owner?dialog.showMessageBox(w,{type:'question',title:'Approve one local speech rendering?',
    message:'Render this exact English text with an installed local synthetic voice?',
    detail:'Exact text:\n'+v.text+'\n\nSHA-256 '+v.sha256+'\nLanguage: '+v.language+'. Fixed local Linux FFmpeg/libflite, anonymous tmpfs descriptor, no named text file. No microphone, recording, upload, model call, automatic playback or save. Separate Play is required. Local memory may be swapped; do not enter private or sensitive material.',
    buttons:['Cancel','Render this one local speech preview'],defaultId:0,cancelId:0,noLink:true}):null))?.response===1});
const clearBroadcast=()=>{let failed=false;try{localSpeech.clear();}catch{failed=true;}try{localOcr.clear();}catch{failed=true;}try{scout.clear();}catch{failed=true;}try{layoutProfiles.clear();}catch{failed=true;}try{academySkillLibrary.clear();}catch{failed=true;}try{academyCase.clear();}catch{failed=true;}try{hostCpu.clear();}catch{failed=true;}try{hostGpu.clear();}catch{failed=true;}try{hostGraphics.clear();}catch{failed=true;}try{resourceMcp.clear();}catch{failed=true;}try{ollamaVersion.clear();}catch{failed=true;}try{lmStudioInventory.clear();}catch{failed=true;}try{dockerInventory.clear();}catch{failed=true;}try{homeAssistant.clear();}catch{failed=true;}try{workforcePrivate.clear();}catch{failed=true;}try{hub.clearAdvisory();}catch{failed=true;}for(const provider of [obs,broadcast,youtube,kick])try{provider.clear();}catch{failed=true;}if(failed)throw Error('Broadcast cleanup could not be verified.');};
const broadcastShutdown=createBroadcastShutdown({clear:clearBroadcast,observe:()=>observeBroadcastCleanup(broadcast,youtube,kick,obs,resourceMcp,homeAssistant,workforcePrivate,hostGpu,ollamaVersion,lmStudioInventory,localOcr,localSpeech),quit:()=>app.quit(),
  warn:async()=>{
    const owner=win&&!win.isDestroyed()?win:null;
    const options={type:'warning',title:'Broadcast cleanup could not be verified',message:'A chat connection, local MCP, OCR or speech subprocess, one-time local HTTP request, local GPU or network-counter read, listener or remote Kick subscription may still need review.',
      detail:'Local intake, HTTP cancellation, local device read cancellation and MCP/OCR/speech stop were requested. Cleanup did not finish within the normal shutdown window or reported a failure. No cleanup success is confirmed. Review any remaining connection or registered webhook/subscription manually in an authorized session. Forced exit can interrupt cleanup.',
      buttons:owner?['Keep app open','Quit with cleanup unverified']:['Quit with cleanup unverified'],defaultId:0,cancelId:0,noLink:true};
    try{const choice=owner?await dialog.showMessageBox(owner,options):await dialog.showMessageBox(options);return choice.response===(owner?1:0);}
    catch{if(owner)return false;try{dialog.showErrorBox(options.title,options.detail);}catch{console.warn('Broadcast cleanup could not be verified; manual review required.');}return true;}
  }
});
const localSetup=localSetupApi({scope:mall,crewTools:()=>tools(),ownerIdentity:()=>win&&!win.isDestroyed()&&!organizationPickerOpen&&organizations.selectedId===ACTIVE_ORGANIZATION?win:null,manualBusy:()=>!!chatAbort,measure:()=>hardware(os),confirm:async({title,detail,accept})=>{
  const ownerWindow=win;
  if(!ownerWindow||ownerWindow.isDestroyed())return false;
  const choice=await dialog.showMessageBox(ownerWindow,{type:'warning',title,message:title,detail,buttons:[accept,'Cancel'],
    defaultId:1,cancelId:1,noLink:true});
  return win===ownerWindow&&!ownerWindow.isDestroyed()&&choice.response===0;
}});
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
    modules.set(id,{layout,build:new ConstructionStore(layout),staff,eco,colony,life:new CrewLife(colony.db),casebook:new Casebook(colony.db),expansion:new ColonyExpansion(colony.db),research:new ColonyResearch(colony.db),workflow:new Workflows(current),graphs:new WorkflowGraphs(current)});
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
// Dream Colony harness: one Harness + Runner per world, events pushed to the window as they happen.
const hub=new HarnessHub({
  advisoryScope:()=>{const s=broadcastScope();return s?{...s,allowRun:broadcastShutdown.canBegin()}:null;},
  confirmAdvisory:createCouncilNativeConsent({guard:broadcastGuard,dialog}),
  confirmExternalAdvisory:createCouncilExternalConsent({guard:broadcastGuard,dialog}),
  confirmSynthesisAdvisory:createCouncilSynthesisConsent({guard:broadcastGuard,dialog}),
  confirmSemanticReview:createArchivistNativeConsent({guard:broadcastGuard,dialog}),
  send:(worldId,event)=>{if(win&&!win.isDestroyed())win.webContents.send('liminal2d:harness',{worldId,event});},
  claudeExecutable:()=>tools().staff.find('claude',true),
  confirmToolPolicyRestore:async review=>{
    const owner=win;
    if(!owner||owner.isDestroyed()||worlds.activeId!==review.worldId||!mall().isPaused())return false;
    const result=await dialog.showMessageBox(owner,{type:'warning',title:'Restore existing employee tool policy?',
      message:'Restore normal Harness tool rules for '+review.name+'?',
      detail:'Employee ID: '+review.agentId+'\nRestricted policy revision: '+review.revision+'\nThis restores the existing approval-gated baseline only: reads, delegation and owner-defined checks may run under the normal rules, writes and plugin calls still need their original individual approvals. Earlier approvals are not revived. '+(review.pending+review.approved)+' unused approvals will be voided. Dispatch remains stopped until you Resume.',
      buttons:['Cancel','Restore existing tool policy'],defaultId:0,cancelId:0,noLink:true});
    return result.response===1&&win===owner&&!owner.isDestroyed()&&worlds.activeId===review.worldId&&mall().isPaused();
  },
  confirmWebsiteExport:async preview=>{
    const result=await dialog.showMessageBox(win,{type:'question',title:'Export new local website draft',
      message:'Create '+preview.file+' in the selected project workspace?',
      detail:'Project: '+preview.projectName+'\n'+preview.bytes+' bytes\nSHA-256: '+preview.sha256+'\nNo existing file will be overwritten. This creates only a static local HTML file; no network access, form submission, inference, task approval or publication.',
      buttons:['Cancel','Create new website draft'],defaultId:0,cancelId:0,noLink:true});
    return result.response===1;
  },
  confirmCaptionExport:async preview=>{
    const result=await dialog.showMessageBox(win,{type:'question',title:'Export new local caption file',
      message:'Create '+preview.file+' in the selected project workspace?',
      detail:'Project: '+preview.projectName+'\n'+preview.cues+' owner-authored cues · '+preview.bytes+' bytes\nSHA-256: '+preview.sha256+'\nNo existing file will be overwritten. This creates only a local text subtitle file; no audio, video, inference, task approval or publication.',
      buttons:['Cancel','Create new caption file'],defaultId:0,cancelId:0,noLink:true});
    return result.response===1;
  },
  confirmStoryboardExport:async preview=>{
    const owner=win;
    if(!owner||owner.isDestroyed())return false;
    const result=await dialog.showMessageBox(owner,{type:'question',title:'Export new local storyboard',
      message:'Create '+preview.file+' in the selected project workspace?',
      detail:'Project: '+preview.projectName+'\n'+preview.scenes+' owner-authored scenes · '+preview.durationMs+' ms · '+preview.bytes+' bytes\nSHA-256: '+preview.sha256+'\nNo existing file will be overwritten. Planning JSON only; no canon change, rendering, inference, task approval or publication.',
      buttons:['Cancel','Create new storyboard'],defaultId:0,cancelId:0,noLink:true});
    return result.response===1&&win===owner&&!owner.isDestroyed();
  },
  confirmScreenplayExport:preview=>require('./screenplay-confirm').confirmScreenplayExport({getOwner:()=>win,dialog},preview),
  confirmWebpageArchive:draft=>require('./webpage-archive-confirm').confirmWebpageArchive({getOwner:()=>win,dialog},draft),
  confirmContactSheetExport:async preview=>{
    const owner=win;
    if(!owner||owner.isDestroyed())return false;
    const result=await dialog.showMessageBox(owner,{type:'question',title:'Export new local storyboard contact sheet',
      message:'Create '+preview.file+' in the selected project workspace?',
      detail:'Project: '+preview.projectName+'\n'+preview.scenes+' planning frames · source '+preview.sourceBytes+' bytes\nSource storyboard.json SHA-256: '+preview.sourceSha256+'\nOutput '+preview.bytes+' bytes · SHA-256: '+preview.sha256+'\nNo existing file will be overwritten. Static planning HTML only; no rendered media, canon approval, inference, task approval or publication.',
      buttons:['Cancel','Create new contact sheet'],defaultId:0,cancelId:0,noLink:true});
    return result.response===1&&win===owner&&!owner.isDestroyed();
  },
  confirmLaunchPlan:async preview=>{
    const response=await dialog.showMessageBox(win,{type:'question',title:'Save local launch plan',
      message:'Save '+preview.definition.name+' as a disabled workflow?',
      detail:'Project: '+preview.projectName+'\nObjective: '+preview.objective+'\n'+preview.assigned.map(a=>a.title+': '+a.name+' ('+a.provider+')').join('\n')+'\nIntake approval → research → campaign → local website → review → owner acceptance. Saving starts no work. Manual Run will require intake approval; existing permissions still apply.',
      buttons:['Cancel','Save disabled workflow'],defaultId:0,cancelId:0,noLink:true});
    return response.response===1;
  },
  confirmRetainedHandoff:async review=>{
    const owner=win,epoch=dispatchEpoch;
    if(!owner||owner.isDestroyed()||worlds.activeId!==review.worldId||mall().isPaused()||!broadcastShutdown.canBegin()||organizationPickerOpen)return false;
    const result=await dialog.showMessageBox(owner,{type:'question',title:'Queue exactly one retained agent handoff?',
      message:'Send the selected retained answer to '+review.recipientName+'?',
      detail:'Source: '+review.sourceName+' · '+review.meta.sourceTaskId+' · '+(review.sourceScripted?'Scripted (not AI)':review.sourceProvider)+'\nRecipient: '+review.meta.recipientId+'\nProvider: '+(review.recipientModel??'Scripted (not AI)')+'\nQuoted answer (untrusted data):\n'+review.quote+'\n\nOne existing local task, no tools, memory, delegation or fallback. Configured local Ollama may relay or log data. The quote and response are retained in the task. Stop All and task bounds apply.',
      buttons:['Cancel','Queue exact handoff'],defaultId:0,cancelId:0,noLink:true});
    return result.response===1&&win===owner&&!owner.isDestroyed()&&dispatchEpoch===epoch&&worlds.activeId===review.worldId&&!mall().isPaused()&&!organizationPickerOpen&&broadcastShutdown.canBegin();
  },
  confirmKnowledgeReview:async review=>{
    const choice=await dialog.showMessageBox(win,{type:'question',title:'Private business knowledge review',
      message:'Queue a read-only reference review for '+review.agentName+' in '+review.projectName+'?',
      detail:'Provider: '+review.providerLabel+'\nQuestion: '+review.goal+'\nMatching business data goes to the configured local provider (a local server can still relay data elsewhere). Private reviews refuse external providers and workers. No tools, delegation, project report, or workflow trigger. The owner-visible task response is retained. Stop All and normal task budgets still apply.',
      buttons:['Cancel','Approve private review'],defaultId:0,cancelId:0,noLink:true});
    return choice.response===1;
  },
  // The Godot crew file a traveler is taken in from is chosen in the system's own dialog; the hub reads it.
  pickCrewFile:async()=>{
    const selected=await dialog.showOpenDialog(win,{title:'Choose a Godot crew file',properties:['openFile'],filters:[{name:'Godot crew file',extensions:['json']}]});
    return selected.canceled?null:selected.filePaths?.[0]??null;
  },
});
const crewDesk=()=>crewActions(hub.open(worlds.activeId,mall().root,{paused:mall().isPaused()}).harness,tools().life);
const caseDesk=()=>caseActions(hub.open(worlds.activeId,mall().root,{paused:mall().isPaused()}).harness,tools().casebook,tools().life);
let organizationPickerOpen=false;
const organizationView=()=>{
  const view=organizations.list();
  // Directory membership and labels are installation-level navigation; do not
  // expose another organization's business notes to the running renderer.
  return {activeId:ACTIVE_ORGANIZATION,selectedId:view.selectedId,
    organizations:view.organizations.map(record=>record.id===ACTIVE_ORGANIZATION?record:
      {id:record.id,name:record.name,legacy:record.legacy})};
};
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
const api = {
  updateInfo:()=>updates.info(),
  updateCheck:(approved)=>updates.check(approved),
  updateVerify:(checkId,approved)=>updates.verify(checkId,approved),
  ...hub.actions(()=>({id:worlds.activeId,root:mall().root,paused:mall().isPaused()})),
  ...sealedReceipts.actions,
  ...scoutActions,
  ...broadcast.actions,
  ...youtube.actions,
  ...kick.actions,
  ...obs.actions,
  ...dockerInventory.actions,
  ...homeAssistant.actions,
  ...resourceMcp.actions,
  ...ollamaVersion.actions,
  ...localOcr.actions,
  ...localSpeech.actions,
  ...lmStudioInventory.actions,
  timeHistoryPrivateReview:(...args)=>{if(args.length!==3)throw Error('Private Time History unavailable.');return workforcePrivate.reviewTimeHistory(...args);},
  timeHistoryPrivateDispatch:(...args)=>{if(args.length!==1)throw Error('Private Time History unavailable.');return workforcePrivate.dispatchTimeHistory(args[0]);},
  timeHistoryPrivateCopy:(...args)=>{if(args.length!==1)throw Error('Private Time History unavailable.');return workforcePrivate.copyTimeHistoryUrl(args[0]);},
  timeHistoryPrivateStatus:(...args)=>{if(args.length!==1)throw Error('Private Time History unavailable.');return workforcePrivate.statusTimeHistory(args[0]);},
  timeHistoryPrivateStop:(...args)=>{if(args.length!==1)throw Error('Private Time History unavailable.');return workforcePrivate.stopTimeHistory(args[0]);},
  workforcePrivateReview:(...args)=>{if(args.length!==3)throw Error('Private workforce snapshot unavailable.');return workforcePrivate.review(...args);},
  workforcePrivateDispatch:(...args)=>{if(args.length!==1)throw Error('Private workforce snapshot unavailable.');return workforcePrivate.dispatch(args[0]);},
  workforcePrivateCopy:(...args)=>{if(args.length!==1)throw Error('Private workforce snapshot unavailable.');return workforcePrivate.copyUrl(args[0]);},
  workforcePrivateStatus:(...args)=>{if(args.length!==1)throw Error('Private workforce snapshot unavailable.');return workforcePrivate.statusFor(args[0]);},
  workforcePrivateStop:(...args)=>{if(args.length!==1)throw Error('Private workforce snapshot unavailable.');return workforcePrivate.stop(args[0]);},
  ...localSetup.actions,
  weatherGet: () => weather.view(),
  weatherEnable: (lat, lon) => weather.enable(lat, lon),
  weatherDisable: () => weather.disable(),
  displayGet: () => displayView(),
  displayAppearancePreview: (...args) => {
    if(args.length!==1)throw Error('Preview exactly one appearance profile.');
    return display.parseAppearance(args[0]);
  },
  presenceGet: () => presence.view(),
  presenceSet: (change) => presence.set(change),
  displaySet: (...args) => { powerProfileReview?.clear();appearanceReconcileReview?.clear();if(args.length!==1)throw Error('Apply exactly one display change.'); shown = display.save(PROFILE, display.merge(shown, args[0], lowPower)); applyScale(); return displayView(); },
  displayPowerProfilePreview: (...args)=>{if(args.length!==1)throw Error('Review exactly one low-power presentation change.');if(lowPower||!powerProfileReview)throw Error('Low-power review unavailable.');appearanceReconcileReview?.clear();return powerProfileReview.review(args[0]);},
  displayPowerProfileApply: (...args)=>{if(args.length!==1)throw Error('Apply exactly one reviewed presentation change.');if(lowPower||!powerProfileReview)throw Error('Low-power review unavailable.');appearanceReconcileReview?.clear();return powerProfileReview.apply(args[0]);},
  displayPowerProfileCancel: (...args)=>{if(args.length!==1)throw Error('Cancel exactly one presentation review.');if(lowPower||!powerProfileReview)throw Error('Low-power review unavailable.');return powerProfileReview.cancel(args[0]);},
  displayAppearanceReconcilePreview: (...args)=>{if(args.length!==1||!appearanceReconcileReview)throw Error('Appearance reconciliation unavailable.');powerProfileReview?.clear();return appearanceReconcileReview.review(args[0]);},
  displayAppearanceReconcileApply: (...args)=>{if(args.length!==1||!appearanceReconcileReview)throw Error('Appearance reconciliation unavailable.');powerProfileReview?.clear();return appearanceReconcileReview.apply(args[0]);},
  displayAppearanceReconcileCancel: (...args)=>{if(args.length!==1||!appearanceReconcileReview)throw Error('Appearance reconciliation unavailable.');return appearanceReconcileReview.cancel(args[0]);},
  cinematicGet: () => cinematicPrefs,
  cinematicSet: (change) => { cinematicPrefs = require('../core/cinematic').save(PROFILE, require('../core/cinematic').merge(cinematicPrefs, change)); return cinematicPrefs; },
  summary: () => ({...mall().summary(),scoutAvailable:scoutAvailable(),worldId:worlds.activeId,worldLabel:worlds.list().worlds.find(w=>w.id===worlds.activeId)?.label,layout:tools().layout.state()}),
  models: (approved) => mall().models(approved),
  runModel: (id, options) => mall().runModel(id, options),
  schedule: (id, options) => mall().schedule(id, options),
  cancelJob: (id) => mall().cancelJob(id),
  cancelSeries: (id) => mall().cancelSeries(id),
  claim: (mode) => mall().claim(mode),
  run: (id, approved) => mall().run(id, approved),
  receipt: (id) => mall().receipt(id),
  choose: (id, guide) => mall().run(mall().receipt(id).project, true, id, guide),
  pause: (value) => {
    powerProfileReview?.clear();appearanceReconcileReview?.clear();if(typeof value!=='boolean')throw Error('Invalid dispatch state.');
    if(value){dispatchEpoch++;localSetup.clear();chatAbort?.abort();worker?.revokeAll();sealedReceipts.clear();clearBroadcast();hub.stopAll();return worlds.stopAll();}
    layoutProfiles.clear();const resumed=mall().pause(false);
    hub.resume(worlds.activeId);
    return resumed;
  },
  organizationsList:()=>organizationView(),
  organizationsCreate:(input)=>{organizations.create(input);return organizationView();},
  organizationsUpdate:(id,input)=>{
    if(id!==ACTIVE_ORGANIZATION)throw Error('Open this organization before editing its business profile.');
    organizations.update(id,input);return organizationView();
  },
  organizationsSelect:async(id)=>{
    const target=organizations.list().organizations.find(record=>record.id===id);
    if(!target)throw Error('Unknown organization.');
    if(id===organizations.selectedId)return organizationView();
    if(organizationPickerOpen)throw Error('An organization choice is already open.');
    powerProfileReview?.clear();appearanceReconcileReview?.clear();localSetup.clear();hub.clearAdvisory();organizationPickerOpen=true;
    try{
      const choice=await dialog.showMessageBox(win,{
        type:'question',title:'Select next organization',
        message:'Open '+target.name+' on the next normal launch?',
        detail:'Your current organization and running work stay open. Quit normally when your work is ready. No data, approvals or workers are transferred.',
        buttons:['Cancel','Select for next launch'],defaultId:0,cancelId:0,noLink:true,
      });
      if(choice.response===1){localSpeech.clear();localOcr.clear();scout.clear();layoutProfiles.clear();hub.clearTaskTriageLink();hub.clearCoachingHistory();academySkillLibrary.clear();hostCpu.clear();hostGpu.clear();hostGraphics.clear();resourceMcp.clear();ollamaVersion.clear();lmStudioInventory.clear();homeAssistant.clear();workforcePrivate.clear();organizations.select(id);}
      return organizationView();
    }finally{organizationPickerOpen=false;}
  },
  worldsList:()=>worlds.list(),
  worldsCreate:(label)=>{powerProfileReview?.clear();appearanceReconcileReview?.clear();return worlds.create(label);},
  worldsSwitch:(id)=>{powerProfileReview?.clear();appearanceReconcileReview?.clear();localSetup.clear();chatAbort?.abort();sealedReceipts.clear();clearBroadcast();const next=worlds.switch(id);tellPresence();return next;},
  worldsArchive:(id)=>{
    powerProfileReview?.clear();appearanceReconcileReview?.clear();localSetup.clear();chatAbort?.abort();sealedReceipts.clear();clearBroadcast();hub.close(id);
    const next=worlds.archive(id), cache=modules.get(id);
    if(cache){cache.staff.close();cache.layout.close();cache.eco.close();cache.colony.close();modules.delete(id);}
    tellPresence();
    return next;
  },
  worldsRestore:(id)=>{powerProfileReview?.clear();appearanceReconcileReview?.clear();return worlds.restore(id);},
  worktree:(id,approved)=>mall().verifyWorktree(id,approved),
  mcpConnectorCatalog:(...args)=>catalogForWorld(args,()=>worlds.activeId),
  mcpEvidence:(receipt,approved)=>{
    const scoped=mall();
    scoped.assertApproved(approved);
    scoped.receipt(receipt);
    return mcpEvidence({profile:scoped.root,receipt,approved});
  },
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
    if(chatAbort||localSetup.pending())throw Error('A crew reply or local setup operation is already on its way.');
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
  layoutSet:(slot,value)=>{layoutProfiles.clear();return tools().layout.set(slot,value);},
  layoutSeed:(value)=>{layoutProfiles.clear();return tools().layout.seed(value);},
  layoutExport:()=>tools().layout.export(),
  layoutImport:(serialized)=>{layoutProfiles.clear();return tools().layout.import(serialized);},
  layoutUndo:()=>{layoutProfiles.clear();return tools().layout.undo();},
  layoutProfilesList:layoutProfiles.list,
  layoutProfilePreview:layoutProfiles.preview,
  layoutProfileRestore:layoutProfiles.restore,
  layoutSwapPreview:layoutProfiles.swapPreview,
  layoutSwapFurnishings:layoutProfiles.swap,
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
  claimProperty:(seed,coords,input)=>tools().build.claimProperty(seed,coords,input,{departmentExists:(id)=>{
    // The property selector has already read this world's HR directory. Never open a
    // previously unopened runner as a side effect of labeling a fictional building.
    try{return hub.worlds.get(worlds.activeId)?.harness.department(id).id===id;}catch{return false;}
  }}),
  // Memory archive files go through native dialogs; nothing is overwritten and imports are size-capped.
  harnessNoteExport:(input)=>require('./note-export').exportNoteRevision(input,{
    world:()=>worlds.activeId, read:selection=>api.harnessNoteExportData(selection),
    pick:options=>dialog.showSaveDialog(win,options)
  }),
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
  serverRoomStorage:profileStorageAction(()=>mall().root),
  serverRoomCpu:hostCpu.read,
  serverRoomGpu:hostGpu.read,
  serverRoomGraphicsCapabilities:hostGraphics.read,
  serverRoomVram:hostGpu.readVram,
  serverRoomNetwork:hostGpu.readNetwork,
  serverRoom:()=>machineTelemetry({os,metrics:readAppMetrics(app),
    harness:hub.usage(worlds.activeId,mall().root,{paused:mall().isPaused()})}),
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
  'ecosystem.academySkillPage':academySkillLibrary.list,
  'ecosystem.academySkillInspect':academySkillLibrary.inspect,
  'ecosystem.academyCasePreview':academyCase.preview,
  'ecosystem.academyCaseRun':academyCase.run,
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
  backupWorld:async()=>{
    const worldId=worlds.activeId,source=mall();
    const dest=await dialog.showOpenDialog(win,{title:'Choose where to save a new backup for this world',properties:['openDirectory']});
    if(dest.canceled||!dest.filePaths[0])return null;
    if(worlds.activeId!==worldId||mall()!==source)throw Error('The active world changed. Reopen Maintenance and export again.');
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
// The profile folder holds the worlds and this computer's comfort and display choices.
// Resolve the operational profile exactly once. Selecting a different organization
// affects only a later process; this process's worlds, hubs, worker capabilities,
// timers, display settings and receipts continue to use its original profile.
const BASE_PROFILE = process.env.LIMINAL_2D_PROFILE || path.join(app.getPath('userData'), 'closing-shift');
const organizations = new OrganizationRegistry(BASE_PROFILE);
const ACTIVE_ORGANIZATION = organizations.selectedId;
const PROFILE = organizations.profileFor(ACTIVE_ORGANIZATION);
Object.assign(api,organizationRecoveryApi({
  registry:organizations,activeId:ACTIVE_ORGANIZATION,worlds:()=>worlds,
  chooseExport:async()=>{
    const selected=await dialog.showOpenDialog(win,{title:'Choose a private folder for the selected-world organization backup',properties:['openDirectory']});
    return selected.canceled?null:selected.filePaths?.[0]??null;
  },
  chooseImport:async()=>{
    const selected=await dialog.showOpenDialog(win,{title:'Choose a trusted organization selected-world backup',properties:['openDirectory']});
    return selected.canceled?null:selected.filePaths?.[0]??null;
  },
  confirm:async review=>{
    const recovering=review.kind==='recover';
    const choice=await dialog.showMessageBox(win,{
      type:'question',title:recovering?'Recover to a new organization':'Export a private selected-world backup',
      message:recovering?'Recover '+review.sourceName+' / '+review.sourceWorld+' into '+review.name+'?':'Save current business profile and selected world data?',
      detail:recovering?'Verified snapshot: '+review.files+' files, '+review.bytes+' bytes. Only restore a backup you trust. Checksums detect changed bytes, not the author. The selected world becomes the new organization’s first world, paused with live execution permissions disarmed. Existing organizations, running work and next-launch choice stay unchanged. Other worlds, workspace files and credential files are excluded.':'This local folder contains unencrypted business records, task history and memory; do not share it. Other worlds, arbitrary workspace files and credential files are excluded. Your current work stays open.',
      buttons:['Cancel',recovering?'Recover new organization':'Export backup'],defaultId:0,cancelId:0,noLink:true,
    });
    return choice.response===1;
  }
}));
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
let cinematicPrefs = require('../core/cinematic').load(PROFILE);
// Discord status, off until the user turns it on. It is told whether the world is the built-in one, never a name.
let presence = null;
const tellPresence = () => presence.world(worlds.activeId === DEFAULT_WORLD);
// Drawing without the graphics card (the display choice, or LIMINAL_GPU=off for a board whose driver
// Chromium cannot use, docs/RASPBERRY-PI.md) has to be set before the app is ready.
const gpuByEnv = process.env.LIMINAL_GPU === 'off', gpuOff = gpuByEnv || shown.gpu === 'off';
if (gpuOff) app.disableHardwareAcceleration();
const applyScale = () => { if (win && !win.isDestroyed()) win.webContents.setZoomFactor(shown.scale / 100); };
const displayView = () => ({ prefs: display.forSession(shown, lowPower), appearance:display.appearanceText(shown), gpu: { drawing: !gpuOff, byEnv: gpuByEnv, restart: !gpuByEnv && (shown.gpu === 'off') !== gpuOff } });
let powerProfileReview=null,appearanceReconcileReview=null;

if (!app.requestSingleInstanceLock()) app.quit();
else app.whenReady().then(() => {
  const firstOrgLaunch=ACTIVE_ORGANIZATION!=='legacy' && !fs.existsSync(path.join(PROFILE,'mall.db'));
  worlds = new Multiverse(PROFILE);
  if(!lowPower)powerProfileReview=createPowerProfileReview({root:PROFILE,prefs:()=>shown,
  scope:()=>worlds&&win&&!win.isDestroyed()&&!organizationPickerOpen&&organizations.selectedId===ACTIVE_ORGANIZATION
    ?JSON.stringify([ACTIVE_ORGANIZATION,worlds.activeId,dispatchEpoch,mall().isPaused(),win.webContents.id]):null,
  commit:next=>{shown=display.save(PROFILE,next);applyScale();return displayView();}});
  if(firstOrgLaunch)worlds.active.pause(true);
  appearanceReconcileReview=createAppearanceReconcileReview({root:PROFILE,prefs:()=>shown,
    scope:()=>worlds&&win&&!win.isDestroyed()&&!organizationPickerOpen&&organizations.selectedId===ACTIVE_ORGANIZATION
      ?JSON.stringify([ACTIVE_ORGANIZATION,worlds.activeId,dispatchEpoch,mall().isPaused(),win.webContents.id]):null,
    publish:next=>{shown=next;applyScale();return displayView();}});
  presence = new Presence(PROFILE, { builtIn: worlds.activeId === DEFAULT_WORLD });
  worker=new PrivateWorker({authorize:({worldId,projectId})=>worlds.authorizeProject(worldId,projectId)});
  // Offline by design: Electron's spell checker would fetch its dictionary from a Google CDN on a
  // cold start, outside the request filter below, so it is switched off before any window exists.
  session.defaultSession.setSpellCheckerLanguages([]);
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, cb) => cb(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (_detail, cb) => cb({ cancel: true }));
  win = new BrowserWindow({ width: 1180, height: 820, minWidth: 720, minHeight: 560, title: 'LIMINAL OS', icon: path.join(__dirname, 'icon.png'),
    backgroundColor: '#12191b', webPreferences: { zoomFactor: shown.scale / 100, preload: path.join(__dirname, 'preload.js'), nodeIntegration: false, contextIsolation: true, sandbox: true } });
  win.on('close',event=>broadcastShutdown.windowClose(event));
  win.on('closed',()=>{powerProfileReview?.clear();appearanceReconcileReview?.clear();localSetup.clear();});
  win.on('closed',()=>{clearBroadcast();});
  win.webContents.on('render-process-gone',()=>{powerProfileReview?.clear();appearanceReconcileReview?.clear();localSetup.clear();});
  win.webContents.on('render-process-gone',()=>{clearBroadcast();});
  win.webContents.on('did-start-navigation',()=>{powerProfileReview?.clear();appearanceReconcileReview?.clear();localSetup.clear();});
  win.webContents.on('did-start-navigation',()=>{clearBroadcast();});
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  ipcMain.handle('liminal2d:call', async (event, name, args, scope) => {
    if (event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame) return { error: 'Invalid sender.' };
    if (!Object.hasOwn(api, name) || !Array.isArray(args) || args.length > 3) return { error: 'Unknown operation.' };
    const rootActions=['weatherGet','weatherEnable','weatherDisable','updateInfo','updateCheck','updateVerify','displayGet','displaySet','displayAppearancePreview','cinematicGet','cinematicSet','presenceGet','presenceSet','summary','worldsList','worldsCreate','worldsSwitch','worldsArchive','worldsRestore','organizationsList','organizationsCreate','organizationsUpdate','organizationsSelect'];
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
app.on('window-all-closed', () => {powerProfileReview?.clear();appearanceReconcileReview?.clear();localSetup.clear();clearBroadcast();app.quit();});
app.on('before-quit',event=>broadcastShutdown.beforeQuit(event));
app.on('will-quit', (event) => {
  if(!broadcastShutdown.beforeQuit(event))return;
  // Take the Discord status back first. The app quits again when Discord answers, or after a second.
  if (presence?.showing) { event.preventDefault(); presence.close().finally(() => app.quit()); return; }
  presence?.close();
  clearInterval(nightTimer);localSetup.clear();chatAbort?.abort();worker?.revokeAll();sealedReceipts.clear();scout.clear();hub.closeAll();
  for(const scope of modules.values()){scope.staff.close();scope.layout.close();scope.eco.close();scope.colony.close();}
  worlds?.close();
});
