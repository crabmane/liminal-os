'use strict';
// The desktop app's door into the harness. One Harness + Runner per world, opened when the
// world is first used and closed when it is archived or the app quits. No Electron here, so
// node:test drives it directly; main.js only maps IPC names onto actions().
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const {types:{isProxy}}=require('node:util');
const {captureReadScope,uniqueReadScope}=require('./read-scope');
const { Harness, readGodotCard, readCrewFile } = require('./index');
const { Runner } = require('./runner');
const { dispatchBudget } = require('./task-budget');
const providers = require('./providers');
const avatars = require('./avatar');
const tools = require('./tools');
const { INGEST_MAX } = require('./memory');
const plugins = require('./plugins');
const workerLink = require('./workers');
const { conferenceView, changeConference } = require('./conference');
const { assignOffice, officeView, assignmentHistory, assignmentCurrent, linkedAppointments } = require('./office');
const {workforceRoster,workforceView}=require('./workforce');
const {departmentPerformance,reportRoster:departmentPerformanceRoster}=require('./department-performance');
const { readCalendar, changeCalendar, calendarEmployees } = require('./calendar');
const {readSpreadsheet,saveSpreadsheet,spreadsheetSavePayload}=require('./spreadsheet');
const {readTimeTracker,changeTimeTracker,portableTimeTracker}=require('./time-tracker');
const { assignClass, classView } = require('./classes');
const { createFeedback, listFeedback } = require('./feedback');
const { performanceView, acceptPerformance } = require('./performance');
const {modelLabRoster,compareModels,isRoutingRequest,snapshotRoutingInput}=require('./model-lab');
const {viewCRM,changeCRM}=require('./crm');
const campaignReview=require('./campaign-review');
const captions=require('./caption-export');
const storyboard=require('./storyboard-export');
const contactSheet=require('./storyboard-contact-sheet');
const website=require('./website-draft');
const {previewLaunch,saveLaunch}=require('./launch-plan');
const { progressionFromView } = require('./progression');
const {createCouncilDesktop}=require('./council-desktop');

const { createKnowledge, createKnowledgeReview, reviewInput, KINDS: KNOWLEDGE_KINDS } = require('./knowledge');

// The window offers only providers that stay on this computer or use the user's own Claude Code
// sign-in. A remote endpoint (which needs a key in an environment variable) is set up from the
// CLI or the loopback API, never from the renderer.
function desktopProvider(input) {
  if (!input || typeof input !== 'object') throw Error('Choose a provider.');
  if (Object.hasOwn(input,'minFreeMiB') && input.kind !== 'worker') throw Error('Free-memory minimum is only for Ollama on an enrolled worker.');
  if (input.kind === 'scripted') return providers.validate({ kind: 'scripted', script: DEMO_SCRIPT });
  if (input.kind === 'worker') {
    const inner = input.provider;
    if (!inner || typeof inner !== 'object' || !providers.ON_WORKER.includes(inner.kind)) throw Error('A worker runs Ollama, Claude Code or the scripted demo.');
    const minFreeMiB=providers.workerMemoryFloor(input);
    return providers.validate({ kind: 'worker', worker: input.worker ?? null, provider: inner.kind === 'scripted' ? { kind: 'scripted', script: DEMO_SCRIPT } : inner, ...(minFreeMiB===undefined?{}:{minFreeMiB}) });
  }
  if (input.kind === 'openai-compatible' && (input.remote || input.keyEnv)) throw Error('Remote endpoints and key variables are set up with the harness command line, not from the window.');
  const p = providers.validate(input);
  if (p.kind === 'openai-compatible' && p.remote) throw Error('Only an endpoint on this computer can be used from the window.');
  return p;
}

// A fixed, labelled walk through the tools so the approval flow can be seen without a model.
const DEMO_SCRIPT = Object.freeze([
  { say: 'Looking at the workspace first.', tool: { name: 'list_files', arguments: { path: '.' } } },
  { say: 'I will leave a short log for the colony.', tool: { name: 'write_file', arguments: { path: 'colony-log.md', content: '# Colony log\n\nThis file was written by the scripted demo (not AI) after you approved it.\n' } } },
  { say: 'Scripted demo finished. No model was used.' },
]);

// The starter crew of docs/dream-colony/WORLD_DESIGN.md: June the archivist, Kit the engineer and
// Moss the reviewer. A world that already has agents keeps them; nothing is renamed.
const STARTERS = Object.freeze([
  { name: 'June', profession: 'Archivist' },
  { name: 'Kit', profession: 'Engineer' },
  { name: 'Moss', profession: 'Sentinel' },
]);

function message(m) {
  const content = typeof m.content === 'string' ? m.content : '';
  const out = { role: m.role, content: content.length > 4000 ? content.slice(0, 4000) + '\n[…]' : content };
  if (Array.isArray(m.tool_calls) && m.tool_calls.length) out.tools = m.tool_calls.map(c => c.function?.name || c.name).filter(Boolean);
  return out;
}

class HarnessHub {
  constructor({ send = () => {}, claudeExecutable, chat, launch, env, pickCrewFile, confirmKnowledgeReview, confirmRetainedHandoff, confirmLaunchPlan, confirmCaptionExport, confirmWebsiteExport, confirmStoryboardExport, confirmContactSheetExport, confirmScreenplayExport, confirmWebpageArchive, confirmToolPolicyRestore, advisoryScope, confirmAdvisory, confirmExternalAdvisory, confirmSynthesisAdvisory, confirmSemanticReview, semanticRequestImpl, advisoryReadEnv } = {}) {
    this.send = send;this.confirmToolPolicyRestore=confirmToolPolicyRestore;this.toolPolicyEpoch=0;this.toolPolicyReviews=new Map();this.toolPolicyRestoreOpen=false;
    this.advisoryScope=advisoryScope;this.confirmAdvisory=confirmAdvisory;this.confirmExternalAdvisory=confirmExternalAdvisory;this.confirmSynthesisAdvisory=confirmSynthesisAdvisory;this.advisoryReadEnv=advisoryReadEnv;this.advisoryController=null;this.semanticController=null;this.confirmSemanticReview=confirmSemanticReview;this.semanticRequestImpl=semanticRequestImpl;
    // How a person chooses a crew file: the system's own dialog in the app. Resolves to a path or null.
    this.pickCrewFile = pickCrewFile;
    this.confirmKnowledgeReview=confirmKnowledgeReview;this.confirmRetainedHandoff=confirmRetainedHandoff;
    this.reviewOpen=false;
    this.confirmLaunchPlan=confirmLaunchPlan;this.launchOpen=false;
    this.confirmCaptionExport=confirmCaptionExport;this.captionOpen=false;
    this.confirmWebsiteExport=confirmWebsiteExport;this.websiteOpen=false;
    this.confirmStoryboardExport=confirmStoryboardExport;this.storyboardOpen=false;
    this.confirmContactSheetExport=confirmContactSheetExport;this.contactSheetOpen=false;
    this.confirmScreenplayExport=confirmScreenplayExport;this.screenplayOpen=false;
    this.confirmWebpageArchive=confirmWebpageArchive;this.webpageArchiveOpen=false;
    // The one crew file a person chose and has not put away: who is in it, and for which world.
    this.held = null;
    this.options = { claudeExecutable, chat, launch, env };
    this.worlds = new Map();
  }
  // Opens (once) the harness of a world. paused mirrors the world's Stop All state.
  open(worldId, root, { paused = false } = {}) {
    let w = this.worlds.get(worldId);
    if (w) return w;
    const harness = new Harness(path.join(root, 'harness'));
    captureReadScope(harness);
    const opts = Object.fromEntries(Object.entries(this.options).filter(([, v]) => v !== undefined));
    const runner = new Runner(harness, opts);
    if (paused) runner.paused = true;
    const off = harness.events.on(event => this.send(worldId, event));
    w = { harness, runner, off, linkError: null };
    this.worlds.set(worldId, w);
    // The worker link lives with the runner: only the process that runs this world opens it.
    if (runner.start()) harness.workers.resume().then((error) => { w.linkError = error; }, () => {});
    return w;
  }
  // Opens the worker link. A network address (not this computer only) is confirmed by the main
  // process first; the window's own action accepts only 127.0.0.1.
  async listenWorkers(worldId, root, opts, { host = '127.0.0.1', port = workerLink.DEFAULT_PORT } = {}) {
    const w = this.open(worldId, root, opts);
    if (!w.runner.active) throw Error(`This world is running in another process (pid ${w.runner.owner}). Open the worker link there.`);
    const s = await w.harness.workers.listen({ host: String(host), port: Number(port) });
    w.linkError = null;
    return s;
  }
  workersView(worldId, root, opts) {
    const { harness, linkError } = this.open(worldId, root, opts);
    const W = harness.workers;
    return { ...W.status(), linkError, defaultPort: workerLink.DEFAULT_PORT, addresses: workerLink.addresses(), workers: W.list(), jobs: W.recent({ limit: 20 }) };
  }
  clearTaskTriageLink(){this.taskTriageLink?.clear();}
  clearCoachingHistory(){this.coachingRevisionReview?.clear();}
  clearAdvisory(){let failed=false;try{if(this.toolPolicyReviews){this.toolPolicyEpoch++;this.toolPolicyReviews.clear();}}catch{failed=true;}try{this.clearTaskTriageLink();}catch{failed=true;}try{this.clearCoachingHistory();}catch{failed=true;}for(const controller of [this.advisoryController,this.semanticController,this.retainedHandoff,this.projectStateReplay,this.workspacePreview,this.citationReview,this.researchCollection,this.webpageArchive])try{controller?.clear();}catch{failed=true;}if(failed)throw Error('Harness review cleanup could not be verified.');}
  close(worldId) {
    this.clearAdvisory();
    const w = this.worlds.get(worldId);
    if (!w) return;
    this.worlds.delete(worldId);
    if (this.held?.worldId === worldId) this.held = null;
    w.off(); w.runner.close(); w.harness.close();
  }
  closeAll() { for (const id of [...this.worlds.keys()]) this.close(id); }
  // Recorded token use for the Server Room: what the providers reported (or the harness estimated).
  usage(worldId, root, opts) {
    const { harness } = this.open(worldId, root, opts);
    const r = harness.get(`SELECT COUNT(*) AS tasks, COALESCE(SUM(json_extract(usage,'$.tokensIn')),0) AS tokensIn,
      COALESCE(SUM(json_extract(usage,'$.tokensOut')),0) AS tokensOut, COALESCE(MAX(json_extract(usage,'$.estimated')),0) AS estimated,
      COALESCE(SUM(json_extract(usage,'$.ms')),0) AS ms FROM tasks`);
    return { tasks: r.tasks, tokensIn: r.tokensIn, tokensOut: r.tokensOut, estimated: !!r.estimated, modelSeconds: Math.round(r.ms / 100) / 10 };
  }
  // Stop All covers every open world, like the rest of the app's dispatch.
  stopAll() { this.clearAdvisory();for (const w of this.worlds.values()) if (!w.runner.paused) w.runner.stopAll(); }
  resume(worldId) { this.toolPolicyEpoch++;this.toolPolicyReviews.clear();this.webpageArchive?.clear();const w = this.worlds.get(worldId); if (w && w.runner.paused) w.runner.resume(); }

  // IPC actions. world() returns { id, root, paused } for the active world.
  actions(world) {
    this.clearAdvisory();
    const advisory=this.advisoryController=createCouncilDesktop({scope:()=>{
      const selected=world(),w=this.worlds.get(selected.id),owner=this.advisoryScope?.();
      if(this.advisoryController!==advisory||!w||!owner||owner.worldId!==selected.id||owner.allowRun!==true||selected.paused||w.runner.paused||!w.runner.active||
        w.harness.folder!==path.resolve(selected.root,'harness')||!w.harness.db.isOpen)return null;
      return {organizationId:owner.organizationId,worldId:owner.worldId,instance:owner.instance,owner:owner.owner,harness:w.harness,allowRun:true};
    },confirm:this.confirmAdvisory,confirmExternal:this.confirmExternalAdvisory,confirmSynthesis:this.confirmSynthesisAdvisory,readEnv:this.advisoryReadEnv});
    const use = () => { const a = world(); return this.open(a.id, a.root, { paused: a.paused }); };
    // A view ticket binds even an empty pipeline to this exact open world instance.
    // A renderer can never specify a root or use the CRM to open a runtime.
    const crmScopes=new WeakMap();
    let screenplayHeld=null,screenplayPending=null;
    let campaignHeld=null,captionHeld=null,websiteHeld=null,storyboardHeld=null,contactSheetHeld=null,councilHeld=null;
    const crmOpenFor=selected=>{
      const h=this.worlds.get(selected.id)?.harness;
      if(!h||h.folder!==path.resolve(selected.root,'harness'))return null;
      if(!crmScopes.has(h))crmScopes.set(h,randomUUID());
      return {h,worldId:selected.id,scope:crmScopes.get(h)};
    };
    const crmOpen=()=>crmOpenFor(world());
    const retained=this.retainedHandoff=require('./retained-handoff').createReview({scope:()=>{
      const a=world(),c=crmOpenFor(a),w=this.worlds.get(a.id),owner=this.advisoryScope?.();
      if(this.retainedHandoff!==retained||!c?.h.db.isOpen||!w?.runner.active||w.runner.paused||a.paused||!owner||owner.allowRun!==true||owner.worldId!==a.id)return null;
      const identity=uniqueReadScope(this.worlds,a.id,c.h,path.resolve(a.root,'harness'));
      return identity?{worldId:a.id,h:c.h,identity,owner:owner.owner,instance:owner.instance,epoch:this.toolPolicyEpoch}:null;
    },confirm:this.confirmRetainedHandoff});
    const screenplay=require('./screenplay-draft');
    const screenplayChanged=()=>Error('Screenplay selection changed. Reopen the draft desk and preview again.');
    const exportOpen=()=>this.webpageArchiveOpen||this.screenplayOpen||this.storyboardOpen||this.contactSheetOpen||this.captionOpen||this.websiteOpen;
    const screenplayScope=(worldId,token)=>{
      const initial=world();if(typeof worldId!=='string'||initial.id!==worldId)throw screenplayChanged();
      const root=path.resolve(initial.root,'harness'),selected=world();
      if(selected.id!==worldId||path.resolve(selected.root,'harness')!==root)throw screenplayChanged();
      const c=crmOpenFor(selected);if(!c?.h.db.isOpen||c.worldId!==worldId||c.h.folder!==root||token!==undefined&&token!==c.scope)throw screenplayChanged();
      const identity=uniqueReadScope(this.worlds,worldId,c.h,root),epoch=this.toolPolicyEpoch;
      const current=()=>{const after=crmOpen();if(epoch!==this.toolPolicyEpoch||!after||after.h!==c.h||after.worldId!==worldId||after.scope!==c.scope||after.h.folder!==root||uniqueReadScope(this.worlds,worldId,after.h,root)!==identity)throw screenplayChanged();};
      return {c,identity,epoch,current};
    };
    const screenplayTicket=(held,scope,worldId,token,ticket)=>{
      const now=process.hrtime.bigint();
      if(!held||held.cancelled||held.ticket!==ticket||held.worldId!==worldId||held.scope!==token||held.h!==scope.c.h||held.identity!==scope.identity||held.epoch!==scope.epoch||now<held.started||now>=held.deadline)throw screenplayChanged();
      scope.current();
    };

    const calendarTaskScoped=(kind,args)=>{
      const changed=()=>Error('The current calendar task association changed. Reopen Calendar.');
      const [worldId]=args;if(typeof worldId!=='string'||args.length!==({projects:2,list:4,current:3,change:3})[kind])throw changed();
      const initial=world();if(initial.id!==worldId)throw changed();
      const root=path.resolve(initial.root,'harness'),selected=world();
      if(selected.id!==worldId||path.resolve(selected.root,'harness')!==root)throw changed();
      const c=crmOpenFor(selected);if(!c?.h.db.isOpen||c.worldId!==worldId||c.h.folder!==root)throw changed();
      if(['list','change'].includes(kind)&&args[1]!==c.scope)throw changed();
      const identity=uniqueReadScope(this.worlds,worldId,c.h,root);
      const current=()=>{const after=crmOpen();if(!after||after.h!==c.h||after.worldId!==worldId||after.scope!==c.scope||after.h.folder!==root||uniqueReadScope(this.worlds,worldId,after.h,root)!==identity)throw changed();};
      const task=require('./calendar-tasks');let result;
      current();
      if(kind==='projects')result=task.projects(c.h,args[1]);
      else if(kind==='list')result=task.list(c.h,args[2],args[3]);
      else if(kind==='current')result=task.current(c.h,args[1],args[2]);
      else result=changeCalendar(c.h,args[2],{taskLinks:true,validateScope:current});
      current();return {...result,worldId,scope:c.scope};
    };
    const toolPolicy=require('./agent-tool-policy');
    const policyScope=(worldId,write=false)=>{
      const first=world();if(typeof worldId!=='string'||first.id!==worldId)throw Error(toolPolicy.CHANGED);
      const root=path.resolve(first.root,'harness'),selected=world();if(selected.id!==worldId||path.resolve(selected.root,'harness')!==root)throw Error(toolPolicy.CHANGED);
      const c=crmOpenFor(selected),w=this.worlds.get(worldId);
      if(!c?.h.db.isOpen||c.worldId!==worldId||c.h.folder!==root||w?.harness!==c.h)throw Error(toolPolicy.CHANGED);
      const identity=uniqueReadScope(this.worlds,worldId,c.h,root),epoch=this.toolPolicyEpoch;
      const paused=selected.paused===true&&w.runner.active&&w.runner.paused===true;
      if(write&&!paused)throw Error('Stop dispatch in this world before changing employee tool policy.');
      const current=()=>{
        const s=world(),after=crmOpenFor(s),active=this.worlds.get(worldId);
        if(epoch!==this.toolPolicyEpoch||s.id!==worldId||path.resolve(s.root,'harness')!==root||!after||after.h!==c.h||after.scope!==c.scope||active!==w||
           uniqueReadScope(this.worlds,worldId,after.h,root)!==identity||write&&!(s.paused===true&&w.runner.active&&w.runner.paused===true))throw Error(toolPolicy.CHANGED);
      };
      return {c,w,identity,epoch,root,paused,current};
    };
    const policyReview=(worldId,input)=>{
      const checked=toolPolicy.selection(input),scope=policyScope(worldId),value=toolPolicy.review(scope.c.h,checked);
      scope.current();let ticket=null;
      if(scope.paused){
        for(const [id,old] of this.toolPolicyReviews)if(old.worldId===worldId&&old.value.agentId===value.agentId||process.hrtime.bigint()>=old.deadline)this.toolPolicyReviews.delete(id);
        if(this.toolPolicyReviews.size>=16)throw Error('Close or refresh older employee policy reviews.');
        ticket=randomUUID();const started=process.hrtime.bigint();
        this.toolPolicyReviews.set(ticket,{worldId,scope:scope.c.scope,h:scope.c.h,identity:scope.identity,epoch:scope.epoch,value:Object.freeze({...value}),started,deadline:started+60000000000n});
      }
      return {worldId,value:{...value},ticket,paused:scope.paused};
    };
    const policyTake=(worldId,ticket,next)=>{
      if(typeof ticket!=='string'||!(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(ticket)))throw Error(toolPolicy.CHANGED);
      const old=this.toolPolicyReviews.get(ticket);if(!old)throw Error(toolPolicy.CHANGED);this.toolPolicyReviews.delete(ticket);
      const s=policyScope(worldId,true),now=process.hrtime.bigint();
      if(old.worldId!==worldId||old.h!==s.c.h||old.scope!==s.c.scope||old.identity!==s.identity||old.epoch!==s.epoch||old.value.mode===next||now<old.started||now>=old.deadline)throw Error(toolPolicy.CHANGED);
      const current=()=>{s.current();const time=process.hrtime.bigint();if(time<now||time>=old.deadline)throw Error(toolPolicy.CHANGED);};
      current();const verified=toolPolicy.review(s.c.h,{agentId:old.value.agentId,employmentVersion:old.value.employmentVersion});if(JSON.stringify(verified)!==JSON.stringify(old.value))throw Error(toolPolicy.CHANGED);
      return {old,s,current};
    };
    const applyPolicy=(worldId,selected,next)=>{
      selected.current();const value=toolPolicy.change(selected.s.c.h,selected.old.value,next,selected.current);
      selected.current();return {worldId,status:'changed',value};
    };
    // Privileged local counts bridge never opens a harness or accepts a root.
    this.workforceScope=()=>{const c=crmOpen();return c?.h.db.isOpen?c:null;};
    const workspacePreview=this.workspacePreview=require('./workspace-preview').createWorkspacePreview({current:crmOpen});
    const projectStateReplay=this.projectStateReplay=require('./core-project-replay').createProjectStateReplay({current:crmOpen});
    const citationReview=this.citationReview=require('./memory-citation').createCitationReview({current:crmOpen});
    const researchCurrent=()=>{
      const first=world(),root=path.resolve(first.root,'harness'),selected=world();
      if(selected.id!==first.id||path.resolve(selected.root,'harness')!==root)throw Error('The active research scope changed.');
      const c=crmOpenFor(selected);if(!c?.h.db.isOpen)return null;
      return {...c,identity:uniqueReadScope(this.worlds,selected.id,c.h,root)};
    };
    const researchCollection=this.researchCollection=require('./research-collection').createResearchCollection({current:researchCurrent});
    const webpageArchive=this.webpageArchive=require('./webpage-archive').createWebpageArchive({
      current:()=>{const c=researchCurrent();return c?{...c,epoch:this.toolPolicyEpoch}:null;},
      otherOpen:exportOpen,confirm:typeof this.confirmWebpageArchive==='function'?async draft=>{
        if(exportOpen())return false;this.webpageArchiveOpen=true;
        try{return await this.confirmWebpageArchive(draft);}finally{this.webpageArchiveOpen=false;}
      }:undefined
    });
    const triageRoot=selected=>{if(!selected||typeof selected.id!=='string'||typeof selected.root!=='string')throw Error('The task triage selection changed.');return path.resolve(selected.root,'harness');};
    const triageCurrent=()=>{const selected=world(),root=triageRoot(selected),c=crmOpenFor(selected);const identity=c?.h?.db?.isOpen?uniqueReadScope(this.worlds,selected.id,c.h,root):null;return {worldId:selected.id,root,h:c?.h??null,scope:c?.scope??null,identity};};
    const taskTriageLink=this.taskTriageLink=require('./task-triage-link').createTaskTriageLink({current:triageCurrent});
    const coachingRevisionReview=this.coachingRevisionReview=require('./coaching-revision-review').createCoachingRevisionReview({current:crmOpen});
    const semantic=this.semanticController=require('./archivist-semantic-preparation').createArchivistSemanticPreparation({
      scope:()=>{
        const c=crmOpen(),selected=world(),w=this.worlds.get(selected.id),owner=this.advisoryScope?.();
        if(this.semanticController!==semantic||!c||!w||!owner||owner.worldId!==selected.id||owner.allowRun!==true||selected.paused||w.runner.paused||!w.runner.active||!c.h.db.isOpen)return null;
        return {organizationId:owner.organizationId,worldId:c.worldId,instance:owner.instance,owner:owner.owner,harness:c.h,generation:c.scope,allowRun:true};
      },confirm:this.confirmSemanticReview??(async()=>false),requestImpl:this.semanticRequestImpl});
    const semanticAction=(args,n,fn)=>{
      if(args.length!==n)throw Error('Semantic review unavailable.');
      const c=crmOpen();if(!c||args[0]!==c.worldId||args[1]!==c.scope)throw Error('Semantic review scope changed.');
      return fn(args[2]);
    };
    // The held crew file, if this ticket names it and it was chosen for the world now open.
    const heldFor = (ticket) => {
      const h = this.held;
      if (h && h.worldId !== world().id) { this.held = null; return null; }
      return h && typeof ticket === 'string' && h.ticket === ticket ? h : null;
    };
    const review = (h) => {
      const { harness } = use();
      return { ticket: h.ticket, file: h.file, exportedAt: h.exportedAt,
        travelers: h.rows.map(r => ({ id: r.id, name: r.name, refusal: harness.identityRefusal(r) })) };
    };
    return {
      ...advisory.actions,
      // A traveler from the Godot edition, taken in from the window. The person chooses the file
      // in the system's own dialog and it is read here, once. The window is told who is in it and
      // sends back only the ticket and an ID from that file: never a path, file text, or an ID or
      // name of its own.
      harnessIdentityOpen: async () => {
        if (typeof this.pickCrewFile !== 'function') throw Error('Choosing a crew file is not available here.');
        const worldId = world().id;
        const file = await this.pickCrewFile();
        if (file == null) return null;
        if (typeof file !== 'string' || !path.isAbsolute(file)) throw Error('Choose a crew file.');
        if (world().id !== worldId) throw Error('The active world changed. Choose the crew file again.');
        const label = path.basename(file);
        const card = readGodotCard(readCrewFile(file, label));
        this.held = { ticket: randomUUID(), worldId, file: label, exportedAt: card.exportedAt, rows: card.identities };
        return review(this.held);
      },
      harnessIdentityHeld: (ticket) => { const h = heldFor(ticket); return h ? review(h) : null; },
      harnessIdentityImport: (ticket, id, input) => {
        const h = heldFor(ticket);
        if (!h) throw Error('That crew file is no longer held. Choose it again.');
        const row = typeof id === 'string' ? h.rows.find(r => r.id === id) : null;
        if (!row) throw Error('That traveler is not in the chosen crew file.');
        if (!input || typeof input !== 'object') throw Error('Invalid agent.');
        return use().harness.adoptIdentity(row, { profession: input.profession, provider: desktopProvider(input.provider) });
      },
      harnessIdentityClose: (ticket) => { const h = heldFor(ticket); if (h) this.held = null; return !!h; },
      harnessApprovalAttention: (...args) => {
        const changed=()=>Error('The approval attention world changed. Reopen the inbox.');
        if(args.length!==1||typeof args[0]!=='string')throw changed();
        const initial=world();if(initial.id!==args[0])throw changed();
        const root=path.resolve(initial.root,'harness'),selected=world();
        // Validate the original caller world and profile again before either
        // looking up an open Harness or returning an unavailable result.
        if(selected.id!==args[0]||path.resolve(selected.root,'harness')!==root)throw changed();
        const c=crmOpenFor(selected);
        if(c&&(c.worldId!==args[0]||c.h.folder!==root))throw changed();
        if(!c?.h.db.isOpen)return {format:'liminal-approval-attention/1',worldId:args[0],status:'unavailable',reason:'not-open'};
        const identity=uniqueReadScope(this.worlds,args[0],c.h,root);
        const result=require('./approval-attention').approvalAttention(c.h),after=crmOpen();
        if(!after||after.h!==c.h||after.worldId!==args[0]||after.scope!==c.scope||after.h.folder!==root||
          uniqueReadScope(this.worlds,args[0],after.h,root)!==identity)throw changed();
        return {...result,worldId:args[0],status:'recorded'};
      },
      harnessDatabaseAllocation: (...args) => {
        const changed=()=>Error('The agent database allocation selection changed. Reopen the Server Room.');
        if(args.length!==1||typeof args[0]!=='string')throw changed();
        const initial=world();if(initial.id!==args[0])throw changed();
        const root=path.resolve(initial.root,'harness'),selected=world();
        if(selected.id!==args[0]||path.resolve(selected.root,'harness')!==root)throw changed();
        const c=crmOpenFor(selected);
        if(!c?.h.db.isOpen||c.worldId!==args[0]||c.h.folder!==root)throw changed();
        const identity=uniqueReadScope(this.worlds,args[0],c.h,root);
        const result=require('./database-allocation').databaseAllocation(c.h),after=crmOpen();
        if(!after||after.h!==c.h||after.worldId!==args[0]||after.scope!==c.scope||after.h.folder!==root||
          uniqueReadScope(this.worlds,args[0],after.h,root)!==identity)throw changed();
        return {...result,worldId:args[0]};
      },
      harnessWorkdayReview: (...args) => {
        const changed=()=>Error('The workday review selection changed. Reopen Workday review.');
        if(args.length!==2||typeof args[0]!=='string'||typeof args[1]!=='string')throw changed();
        const initial=world();if(initial.id!==args[0])throw changed();
        const root=path.resolve(initial.root,'harness'),selected=world();
        if(selected.id!==args[0]||path.resolve(selected.root,'harness')!==root)throw changed();
        const c=crmOpenFor(selected);
        if(!c?.h.db.isOpen||c.worldId!==args[0]||c.h.folder!==root)throw changed();
        const identity=uniqueReadScope(this.worlds,args[0],c.h,root);
        const result=require('./workday-review').workdayReview(c.h,args[1]),after=crmOpen();
        if(!after||after.h!==c.h||after.worldId!==args[0]||after.scope!==c.scope||after.h.folder!==root||
          uniqueReadScope(this.worlds,args[0],after.h,root)!==identity)throw changed();
        return {...result,worldId:args[0]};
      },
      harnessWorkerCapacity: (...args) => {
        const {capacity,FORMAT,FILTERS}=require('./worker-capacity');
        const changed=()=>Error('The worker capacity selection changed. Reopen the preview.');
        if(args.length!==2||typeof args[0]!=='string'||!FILTERS.includes(args[1]))throw changed();
        const initial=world();
        if(initial.id!==args[0])throw changed();
        const root=path.resolve(initial.root,'harness'),selected=world();
        // Bind the caller's exact expected world/profile before even looking
        // up an open handle. A changed resolver must not read another open
        // world (or label an unavailable lookup as the original one).
        if(selected.id!==args[0]||path.resolve(selected.root,'harness')!==root)throw changed();
        const c=crmOpenFor(selected);
        if(c&&(c.worldId!==args[0]||c.h.folder!==root))throw changed();
        if(!c?.h.db.isOpen)return {format:FORMAT,filter:args[1],worldId:args[0],status:'unavailable',reason:'not-open'};
        const identity=uniqueReadScope(this.worlds,args[0],c.h,root);
        const result=capacity(c.h,args[1]),after=crmOpen();
        if(!after||after.h!==c.h||after.worldId!==args[0]||after.scope!==c.scope||after.h.folder!==root||
          uniqueReadScope(this.worlds,args[0],after.h,root)!==identity)throw changed();
        return {...result,worldId:args[0]};
      },
      harnessTaskTriage: (...args) => {
        const {FILTERS}=require('./task-triage');
        const initial=world(),root=triageRoot(initial);
        if(args.length!==2||typeof args[0]!=='string'||initial.id!==args[0]||!FILTERS.includes(args[1])||this.taskTriageLink!==taskTriageLink)throw Error('The task triage selection changed. Reopen the inbox.');
        return taskTriageLink.list(...args,root);
      },
      harnessTaskTriageRetrospective: (...args) => {
        const initial=world(),root=triageRoot(initial);
        if(args.length!==3||this.taskTriageLink!==taskTriageLink||initial.id!==args[0])throw Error('The retained task link changed. Reopen the inbox.');
        return taskTriageLink.resolve(...args,root);
      },
      harnessState: () => {
        const { harness, runner } = use();
        return { ...harness.state(), runner: runner.status(), parts: avatars.PARTS,
          professions: Object.fromEntries(harness.plugins.professions().map(p => [p.name, p.focus])),
          providers: ['ollama', 'magnitude', 'openai-compatible', 'claude-code', 'scripted'].map(kind => ({ kind, label: providers.KINDS[kind] })),
          workers: harness.workers.list().filter(x => x.status === 'active').map(x => ({ id: x.id, name: x.name, online: x.online, needs: x.needs, models: x.models })),
          relay: (({ listening, online, enrolled }) => ({ listening, online, enrolled }))(harness.workers.status()) };
      },
      harnessHire: (input) => use().harness.hr.hire(input, desktopProvider),
      harnessClasses: () => classView(use().harness),
      harnessSecurityConditions: (...args) => {
        const changed=()=>Error('Recorded security conditions selection changed. Reopen the Security Bureau.');
        const {securityConditions,TIMELINE}=require('./security-conditions');
        if((args.length!==1&&(args.length!==2||args[1]!==TIMELINE))||typeof args[0]!=='string')throw changed();
        const initial=world();if(initial.id!==args[0])throw changed();
        const root=path.resolve(initial.root,'harness'),selected=world();
        if(selected.id!==args[0]||path.resolve(selected.root,'harness')!==root)throw changed();
        const c=crmOpenFor(selected);
        if(!c?.h.db.isOpen||c.worldId!==args[0]||c.h.folder!==root)throw changed();
        const identity=uniqueReadScope(this.worlds,args[0],c.h,root);
        const current=()=>{const after=crmOpen();if(!after||after.worldId!==args[0]||after.h!==c.h||after.scope!==c.scope||
          after.h.folder!==root||uniqueReadScope(this.worlds,args[0],after.h,root)!==identity)throw changed();};
        current();const result=securityConditions(c.h,args.length===2?TIMELINE:null);current();return {...result,worldId:args[0]};
      },
      harnessAuditCheckpoint: (...args) => {
        const changed=()=>Error('Audit checkpoint selection changed. Reopen the current Security Bureau.');
        if(args.length!==2||typeof args[0]!=='string')throw changed();
        const {auditCheckpoint,parse}=require('./audit-checkpoint');
        if(args[1]!==null)parse(args[1]); // strict owner-selected token or explicit request to create
        const initial=world();if(initial.id!==args[0])throw changed();
        const root=path.resolve(initial.root,'harness'),selected=world();
        if(selected.id!==args[0]||path.resolve(selected.root,'harness')!==root)throw changed();
        const c=crmOpenFor(selected);
        if(!c?.h.db.isOpen||c.worldId!==args[0]||c.h.folder!==root)throw changed();
        const identity=uniqueReadScope(this.worlds,args[0],c.h,root);
        const current=()=>{const after=crmOpen();if(!after||after.worldId!==args[0]||after.h!==c.h||after.scope!==c.scope||
          after.h.folder!==root||uniqueReadScope(this.worlds,args[0],after.h,root)!==identity)throw changed();};
        current();const result=auditCheckpoint(c.h,args[0],root,args[1]);current();return result;
      },
      harnessWorkloadPreview: (...args) => {
        const changed=()=>Error('Next assignment workload selection changed. Reopen HR.');
        if(args.length!==2||typeof args[0]!=='string')throw changed();
        const {workloadPreview,binding}=require('./workload-preview'),request=binding(args[1]);
        const initial=world();if(initial.id!==args[0])throw changed();
        const root=path.resolve(initial.root,'harness'),selected=world();
        if(selected.id!==args[0]||path.resolve(selected.root,'harness')!==root)throw changed();
        const c=crmOpenFor(selected);
        if(!c?.h.db.isOpen||c.worldId!==args[0]||c.h.folder!==root)throw changed();
        const identity=uniqueReadScope(this.worlds,args[0],c.h,root);
        const current=()=>{const after=crmOpen();if(!after||after.worldId!==args[0]||after.h!==c.h||after.scope!==c.scope||
          after.h.folder!==root||uniqueReadScope(this.worlds,args[0],after.h,root)!==identity)throw changed();};
        current();const result=workloadPreview(c.h,request);current();return {...result,worldId:args[0]};
      },
      harnessSpecializationHistory: (...args) => {
        const changed=()=>Error('The specialization selection changed. Reopen HR.');
        if(args.length!==2||typeof args[0]!=='string')throw changed();
        const {history,binding}=require('./specialization-history'),request=binding(args[1]);
        const initial=world();if(initial.id!==args[0])throw changed();
        const root=path.resolve(initial.root,'harness'),selected=world();
        if(selected.id!==args[0]||path.resolve(selected.root,'harness')!==root)throw changed();
        const c=crmOpenFor(selected);
        if(!c?.h.db.isOpen||c.worldId!==args[0]||c.h.folder!==root)throw changed();
        const identity=uniqueReadScope(this.worlds,args[0],c.h,root);
        const result=history(c.h,request),after=crmOpen();
        if(!after||after.h!==c.h||after.worldId!==args[0]||after.scope!==c.scope||after.h.folder!==root||
          uniqueReadScope(this.worlds,args[0],after.h,root)!==identity)throw changed();
        return {...result,worldId:args[0]};
      },

      harnessFeedbackCreate: (input) => createFeedback(use().harness, input),
      harnessFeedbackList: (input) => listFeedback(use().harness, input),
      harnessCoachingRevisionPage: (...args) => {if(this.coachingRevisionReview!==coachingRevisionReview)throw Error('Coaching revision scope changed.');return coachingRevisionReview.list(...args);},
      harnessCoachingRevisionCompare: (...args) => {if(this.coachingRevisionReview!==coachingRevisionReview)throw Error('Coaching revision scope changed.');return coachingRevisionReview.compare(...args);},
      harnessPerformance: (id) => { const view=performanceView(use().harness,id); return {...view,progression:progressionFromView(view)}; },
      harnessPerformanceAccept: (input) => acceptPerformance(use().harness,input),

      // The process owns the organization; the current world is resolved by
      // the main-side closure, not by a renderer-supplied root or profile.
      harnessWebsiteList: () => {
        if(this.websiteOpen)throw Error('A website export confirmation is already open.');
        websiteHeld=null;
        const c=crmOpen();
        return c?{worldId:c.worldId,scope:c.scope,...website.roster(c.h)}:{reason:'The selected world has no open harness. No runtime was started.'};
      },
      harnessWebsitePreview: (worldId,scope,input) => {
        if(this.websiteOpen)throw Error('A website export confirmation is already open.');
        websiteHeld=null;
        const c=crmOpen();
        if(!c||worldId!==c.worldId||scope!==c.scope)throw Error('The active world changed or closed. Reopen Website Studio.');
        const p=website.preview(c.h,input);
        websiteHeld={...p,worldId,scope,ticket:randomUUID()};
        return {projectId:p.projectId,projectName:p.projectName,file:p.file,fields:p.fields,text:p.text,bytes:p.bytes,sha256:p.sha256,ticket:websiteHeld.ticket};
      },
      harnessWebsiteSave: async (worldId,scope,ticket) => {
        if(this.webpageArchiveOpen||this.screenplayOpen||this.contactSheetOpen||this.storyboardOpen||this.captionOpen||this.websiteOpen||typeof this.confirmWebsiteExport!=='function')throw Error('Native website confirmation is unavailable or already open.');
        const held=websiteHeld,c=crmOpen();websiteHeld=null;
        if(!c||!held||worldId!==c.worldId||scope!==c.scope||held.worldId!==worldId||held.scope!==scope||ticket!==held.ticket)throw Error('The selected website preview is no longer held. Preview again.');
        website.validateProject(c.h,held);
        this.websiteOpen=true;
        try{
          if(await this.confirmWebsiteExport({projectName:held.projectName,file:held.file,bytes:held.bytes,sha256:held.sha256})!==true)return null;
          const now=crmOpen();
          if(!now||now.h!==c.h||now.worldId!==worldId||now.scope!==scope)throw Error('The active world changed or closed. Preview again.');
          return website.save(c.h,held);
        }finally{this.websiteOpen=false;}
      },
      harnessCaptionList: () => {
        if(this.captionOpen)throw Error('A caption export confirmation is already open.');
        captionHeld=null;
        const c=crmOpen();
        return c?{worldId:c.worldId,scope:c.scope,...captions.roster(c.h)}:{reason:'The selected world has no open harness. No runtime was started.'};
      },
      harnessCaptionPreview: (worldId,scope,input) => {
        if(this.captionOpen)throw Error('A caption export confirmation is already open.');
        captionHeld=null;
        const c=crmOpen();
        if(!c||worldId!==c.worldId||scope!==c.scope)throw Error('The active world changed or closed. Reopen Media Production Studio.');
        const p=captions.preview(c.h,input);
        captionHeld={...p,worldId,scope,ticket:randomUUID()};
        return {projectId:p.projectId,projectName:p.projectName,file:p.file,cues:p.cues,text:p.text,bytes:p.bytes,sha256:p.sha256,ticket:captionHeld.ticket};
      },
      harnessCaptionSave: async (worldId,scope,ticket) => {
        if(this.webpageArchiveOpen||this.screenplayOpen||this.contactSheetOpen||this.storyboardOpen||this.websiteOpen||this.captionOpen||typeof this.confirmCaptionExport!=='function')throw Error('Native caption confirmation is unavailable or already open.');
        const held=captionHeld,c=crmOpen();captionHeld=null;
        if(!c||!held||worldId!==c.worldId||scope!==c.scope||held.worldId!==worldId||held.scope!==scope||ticket!==held.ticket)throw Error('The selected caption preview is no longer held. Preview again.');
        captions.validateProject(c.h,held);
        this.captionOpen=true;
        try{
          if(await this.confirmCaptionExport({projectName:held.projectName,file:held.file,cues:held.cues,bytes:held.bytes,sha256:held.sha256})!==true)return null;
          const now=crmOpen();
          if(!now||now.h!==c.h||now.worldId!==worldId||now.scope!==scope)throw Error('The active world changed or closed. Preview again.');
          return captions.save(c.h,held);
        }finally{this.captionOpen=false;}
      },
      harnessStoryboardList: () => {
        if(this.storyboardOpen)throw Error('A storyboard export confirmation is already open.');
        storyboardHeld=null;
        const c=crmOpen();
        return c?{worldId:c.worldId,scope:c.scope,...storyboard.roster(c.h)}:{reason:'The selected world has no open harness. No runtime was started.'};
      },
      harnessStoryboardPreview: (worldId,scope,input) => {
        if(this.storyboardOpen)throw Error('A storyboard export confirmation is already open.');
        storyboardHeld=null;
        const c=crmOpen();
        if(!c||worldId!==c.worldId||scope!==c.scope)throw Error('The active world changed or closed. Reopen Media Production Studio.');
        const p=storyboard.preview(c.h,input);
        storyboardHeld={...p,worldId,scope,ticket:randomUUID()};
        return {projectId:p.projectId,projectName:p.projectName,file:p.file,scenes:p.scenes,durationMs:p.durationMs,text:p.text,bytes:p.bytes,sha256:p.sha256,ticket:storyboardHeld.ticket};
      },
      harnessStoryboardCompare: (...args) => {
        const changed=()=>Error('Storyboard comparison unavailable or changed. Reopen the Media Production Studio.');
        if(args.length!==3||typeof args[0]!=='string'||typeof args[1]!=='string')throw changed();
        const [worldId,scope,input]=args,initial=world();if(initial.id!==worldId)throw changed();
        const root=path.resolve(initial.root,'harness'),selected=world();
        if(selected.id!==worldId||path.resolve(selected.root,'harness')!==root)throw changed();
        const c=crmOpenFor(selected);
        if(!c?.h.db.isOpen||c.worldId!==worldId||c.scope!==scope||c.h.folder!==root)throw changed();
        const identity=uniqueReadScope(this.worlds,worldId,c.h,root),epoch=this.toolPolicyEpoch;
        const current=()=>{const after=crmOpen();if(epoch!==this.toolPolicyEpoch||!after||after.h!==c.h||after.worldId!==worldId||after.scope!==scope||after.h.folder!==root||
          uniqueReadScope(this.worlds,worldId,after.h,root)!==identity||this.screenplayOpen||this.storyboardOpen||this.contactSheetOpen||this.captionOpen||this.websiteOpen)throw changed();};
        current();const result=require('./storyboard-comparison').compare(c.h,input,current);current();
        return {...result,worldId,scope};
      },
      harnessStoryboardSave: async (worldId,scope,ticket) => {
        if(this.webpageArchiveOpen||this.screenplayOpen||this.contactSheetOpen||this.captionOpen||this.websiteOpen||this.storyboardOpen||typeof this.confirmStoryboardExport!=='function')throw Error('Native storyboard confirmation is unavailable or already open.');
        const held=storyboardHeld,c=crmOpen();storyboardHeld=null;
        if(!c||!held||worldId!==c.worldId||scope!==c.scope||held.worldId!==worldId||held.scope!==scope||ticket!==held.ticket)throw Error('The selected storyboard preview is no longer held. Preview again.');
        storyboard.validateProject(c.h,held);
        this.storyboardOpen=true;
        try{
          if(await this.confirmStoryboardExport({projectName:held.projectName,file:held.file,scenes:held.scenes,durationMs:held.durationMs,bytes:held.bytes,sha256:held.sha256})!==true)return null;
          const now=crmOpen();
          if(!now||now.h!==c.h||now.worldId!==worldId||now.scope!==scope)throw Error('The active world changed or closed. Preview again.');
          return storyboard.save(c.h,held);
        }finally{this.storyboardOpen=false;}
      },
      harnessContactSheetList: () => {
        if(this.contactSheetOpen)throw Error('A contact sheet confirmation is already open.');
        contactSheetHeld=null;
        const c=crmOpen();
        return c?{worldId:c.worldId,scope:c.scope,...contactSheet.roster(c.h)}:{reason:'The selected world has no open harness. No runtime was started.'};
      },
      harnessContactSheetPreview: (worldId,scope,input) => {
        if(this.contactSheetOpen)throw Error('A contact sheet confirmation is already open.');
        contactSheetHeld=null;
        const c=crmOpen();
        if(!c||worldId!==c.worldId||scope!==c.scope)throw Error('The active world changed or closed. Reopen the contact sheet desk.');
        const p=contactSheet.preview(c.h,input);
        contactSheetHeld={...p,worldId,scope,ticket:randomUUID()};
        return {projectId:p.projectId,projectName:p.projectName,file:p.file,sourceSha256:p.sourceSha256,sourceBytes:p.sourceBytes,plan:p.plan,text:p.text,bytes:p.bytes,sha256:p.sha256,ticket:contactSheetHeld.ticket};
      },
      harnessContactSheetSave: async (worldId,scope,ticket) => {
        if(this.webpageArchiveOpen||this.screenplayOpen||this.contactSheetOpen||this.captionOpen||this.websiteOpen||this.storyboardOpen||typeof this.confirmContactSheetExport!=='function')throw Error('Native contact sheet confirmation is unavailable or already open.');
        const held=contactSheetHeld,c=crmOpen();contactSheetHeld=null;
        if(!c||!held||worldId!==c.worldId||scope!==c.scope||held.worldId!==worldId||held.scope!==scope||ticket!==held.ticket)throw Error('The selected contact sheet preview is no longer held. Preview again.');
        contactSheet.validateProject(c.h,held);
        this.contactSheetOpen=true;
        try{
          if(await this.confirmContactSheetExport({projectName:held.projectName,file:held.file,scenes:held.plan.scenes.length,sourceSha256:held.sourceSha256,sourceBytes:held.sourceBytes,bytes:held.bytes,sha256:held.sha256})!==true)return null;
          const now=crmOpen();
          if(!now||now.h!==c.h||now.worldId!==worldId||now.scope!==scope)throw Error('The active world changed or closed. Preview again.');
          return contactSheet.save(c.h,held);
        }finally{this.contactSheetOpen=false;}
      },
      harnessScreenplayList: (...args)=>{
        if(args.length!==1||exportOpen())throw screenplayChanged();
        const scope=screenplayScope(args[0]);screenplayHeld=null;scope.current();
        const result=screenplay.roster(scope.c.h);scope.current();
        return {...result,worldId:args[0],scope:scope.c.scope};
      },
      harnessScreenplayPreview: (...args)=>{
        if(args.length!==3||typeof args[1]!=='string'||exportOpen())throw screenplayChanged();
        const [worldId,token,input]=args,scope=screenplayScope(worldId,token);screenplayHeld=null;
        const p=screenplay.preview(scope.c.h,input,scope.current),started=process.hrtime.bigint(),ticket=randomUUID();
        scope.current();screenplayHeld={...p,worldId,scope:token,h:scope.c.h,identity:scope.identity,epoch:scope.epoch,started,deadline:started+120000000000n,ticket,cancelled:false};
        return {worldId,scope:token,projectId:p.projectId,file:p.file,sourceSha256:p.sourceSha256,sourceBytes:p.sourceBytes,scenes:p.scenes,durationMs:p.durationMs,text:p.text,bytes:p.bytes,sha256:p.sha256,ticket};
      },
      harnessScreenplayCancel: (...args)=>{
        if(args.length!==3||typeof args[1]!=='string'||typeof args[2]!=='string')return false;
        const [worldId,token,ticket]=args;
        const matches=x=>x&&x.worldId===worldId&&x.scope===token&&x.ticket===ticket;
        if(matches(screenplayHeld)){screenplayHeld.cancelled=true;screenplayHeld=null;return true;}
        if(matches(screenplayPending)){screenplayPending.cancelled=true;return true;}
        return false;
      },
      harnessScreenplaySave: async (...args)=>{
        if(args.length!==3||typeof args[1]!=='string'||typeof args[2]!=='string'||exportOpen()||typeof this.confirmScreenplayExport!=='function')throw screenplayChanged();
        const [worldId,token,ticket]=args,scope=screenplayScope(worldId,token),held=screenplayHeld;
        screenplayHeld=null;
        const guard=()=>screenplayTicket(held,scope,worldId,token,ticket);
        guard();screenplay.recheck(scope.c.h,held,guard);
        screenplayPending=held;this.screenplayOpen=true;
        try{
          const approval=await this.confirmScreenplayExport({projectName:held.projectName,file:held.file,sourceSha256:held.sourceSha256,sourceBytes:held.sourceBytes,scenes:held.scenes,durationMs:held.durationMs,bytes:held.bytes,sha256:held.sha256});
          if(approval!==true)return null;
          guard();const saved=screenplay.save(scope.c.h,held,guard);guard();
          return {...saved,worldId,scope:token};
        }finally{screenplayPending=null;this.screenplayOpen=false;}
      },
      harnessCampaignList: () => {
        campaignHeld=null;
        const c=crmOpen();
        return c?{worldId:c.worldId,scope:c.scope,...campaignReview.roster(c.h)}:{reason:'The selected world has no open harness. No runtime was started.'};
      },
      harnessCampaignPreview: (worldId,scope,input) => {
        campaignHeld=null;
        const c=crmOpen();
        if(!c||worldId!==c.worldId||scope!==c.scope)throw Error('The active world changed or closed. Reopen Campaign Draft Review.');
        const preview=campaignReview.preview(c.h,input),{text,previous,...held}=preview;
        campaignHeld={...held,scope,worldId,ticket:randomUUID()};
        return {...preview,ticket:campaignHeld.ticket};
      },
      harnessCampaignReview: (worldId,scope,input) => {
        const c=crmOpen(),held=campaignHeld;
        campaignHeld=null; // One preview ticket, one attempted save; retry requires preview.
        if(!c||!held||worldId!==c.worldId||scope!==c.scope||held.scope!==scope||held.worldId!==worldId)throw Error('The selected draft is no longer held. Preview it again.');
        if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==2||!Object.hasOwn(input,'ticket')||!Object.hasOwn(input,'decision')||input.ticket!==held.ticket)throw Error('The selected draft is no longer held. Preview it again.');
        return campaignReview.save(c.h,held,input.decision);
      },
      harnessCRM: () => {
        const c=crmOpen();
        return c?{worldId:c.worldId,scope:c.scope,...viewCRM(c.h)}:{reason:'The selected world has no open harness. No runtime was started.'};
      },
      harnessCRMChange: (worldId,scope,input) => {
        const c=crmOpen();
        if(!c||worldId!==c.worldId||scope!==c.scope)throw Error('The active world changed or closed. Reopen the sales pipeline.');
        return {worldId:c.worldId,scope:c.scope,...changeCRM(c.h,input)};
      },
      harnessModelLab: () => {
        const selected=world(),harness=this.worlds.get(selected.id)?.harness;
        if(!harness||harness.folder!==path.resolve(selected.root,'harness'))return {worldId:selected.id,candidates:[],omitted:false,invalid:0,usage:null,reason:'The selected world has no open harness for read-only inspection. No runtime was started.'};
        return {worldId:selected.id,...modelLabRoster(harness)};
      },
      harnessModelArena: (worldId,input) => {
        const {arena,snapshot}=require('./model-arena'),q=snapshot(input);
        const selected=world(),changed=()=>Error('The answer arena selection changed. Reopen Executive HQ.');
        if(typeof worldId!=='string'||selected.id!==worldId)throw changed();
        const root=path.resolve(selected.root,'harness'),c=crmOpenFor(selected);
        if(!c?.h.db.isOpen||c.worldId!==worldId||c.h.folder!==root)throw changed();
        const epoch=this.toolPolicyEpoch,identity=uniqueReadScope(this.worlds,worldId,c.h,root);
        const result=arena(c.h,q),after=crmOpen();
        if(epoch!==this.toolPolicyEpoch||!after||after.h!==c.h||after.worldId!==worldId||after.scope!==c.scope||after.h.folder!==root||uniqueReadScope(this.worlds,worldId,after.h,root)!==identity)throw changed();
        return {...result,worldId};
      },
      harnessModelTiming: (...args) => {
        const changed=()=>Error('The retained model timing selection changed. Reopen Executive HQ.');
        if(args.length!==2||typeof args[0]!=='string')throw changed();
        const [worldId,input]=args,{timingSelection,retainedModelTiming}=require('./model-lab'),q=timingSelection(input);
        const selected=world();if(selected.id!==worldId)throw changed();
        const root=path.resolve(selected.root,'harness'),c=crmOpenFor(selected);
        if(!c?.h.db.isOpen||c.worldId!==worldId||c.h.folder!==root)throw changed();
        const epoch=this.toolPolicyEpoch,identity=uniqueReadScope(this.worlds,worldId,c.h,root);
        const result=retainedModelTiming(c.h,q),after=crmOpen();
        if(epoch!==this.toolPolicyEpoch||!after||after.h!==c.h||after.worldId!==worldId||after.scope!==c.scope||after.h.folder!==root||
          uniqueReadScope(this.worlds,worldId,after.h,root)!==identity)throw changed();
        return {...result,worldId};
      },
      harnessModelCompare: (worldId,input) => {
        const contextual=isRoutingRequest(input),q=contextual?snapshotRoutingInput(input):input;
        const selected=world();
        if(worldId!==selected.id)throw Error('The active world changed. Reopen Executive HQ.');
        const harness=this.worlds.get(selected.id)?.harness;
        if(!harness||harness.folder!==path.resolve(selected.root,'harness'))throw Error('No open harness for read-only inspection.');
        if(contextual){
          const changed=()=>Error('The model routing selection changed. Reopen Executive HQ.');
          const root=path.resolve(selected.root,'harness'),c=crmOpenFor(selected);
          if(!c?.h.db.isOpen||c.h!==harness||c.worldId!==worldId||c.h.folder!==root)throw changed();
          const epoch=this.toolPolicyEpoch,identity=uniqueReadScope(this.worlds,worldId,c.h,root);
          const result=compareModels(harness,q),after=crmOpen();
          if(epoch!==this.toolPolicyEpoch||!after||after.h!==c.h||after.worldId!==worldId||after.scope!==c.scope||after.h.folder!==root||
            uniqueReadScope(this.worlds,worldId,after.h,root)!==identity)throw changed();
          return {...result,worldId};
        }
        return compareModels(harness,input);
      },
      harnessLaunchPreview: (worldId,input) => {
        if(worldId!==world().id)throw Error('The active world changed. Reopen Executive HQ.');
        return previewLaunch(use().harness,input);
      },
      harnessLaunchSave: async (worldId,input,fingerprint) => {
        if(typeof this.confirmLaunchPlan!=='function'||this.launchOpen)throw Error('Native launch confirmation unavailable or open.');
        const current=world();
        if(worldId!==current.id)throw Error('The active world changed. Reopen Executive HQ.');
        const {harness}=use(),preview=previewLaunch(harness,input);
        if(preview.fingerprint!==fingerprint)throw Error('Launch plan or staff changed. Preview again.');
        this.launchOpen=true;
        try{
          if(await this.confirmLaunchPlan(preview)!==true)return null;
          const selected=world();
          if(selected.id!==current.id||selected.root!==current.root||this.worlds.get(current.id)?.harness!==harness)throw Error('The active world changed. Reopen Executive HQ.');
          return saveLaunch(harness,input,fingerprint);
        }finally{this.launchOpen=false;}
      },
      harnessKnowledgeState: () => {
        const selected=world(), {harness}=use();
        return {worldId:selected.id, kinds:KNOWLEDGE_KINDS, projects:harness.projects().map(({id,name})=>({id,name})),
          departments:harness.departments().map(({id,name})=>({id,name})),agents:harness.agents().map(({id,name})=>({id,name}))};
      },
      harnessKnowledgeReview: async (worldId,input) => {
        if(typeof this.confirmKnowledgeReview!=='function')throw Error('Native private review confirmation is unavailable.');
        if(this.reviewOpen)throw Error('A private review confirmation is already open.');
        const current=world();
        if (typeof worldId!=='string'||worldId!==current.id) throw Error('The active world changed. Reopen Executive HQ.');
        const {harness}=use(),review=reviewInput(harness,input);
        this.reviewOpen=true;
        try{
          const approved=await this.confirmKnowledgeReview(review);
          if(approved!==true)return null;
          const selected=world();
          if(selected.id!==current.id||selected.root!==current.root||this.worlds.get(current.id)?.harness!==harness)throw Error('The active world changed. Reopen Executive HQ.');
          return createKnowledgeReview(harness,input,review);
        }finally{this.reviewOpen=false;}
      },
      harnessKnowledgeCreate: (worldId,input) => {
        if (typeof worldId!=='string'||worldId!==world().id) throw Error('The active world changed. Reopen Executive HQ.');
        return createKnowledge(use().harness,input);
      },
      harnessClassAssign: (input) => assignClass(use().harness, input),
      harnessReviewFiring: (id) => use().harness.hr.review(id),
      harnessFire: (review) => use().harness.hr.fire(review),
      harnessRehire: (id, version) => use().harness.hr.rehire(id, version),
      harnessAgentCreate: (input) => {
        if (!input || typeof input !== 'object') throw Error('Invalid agent.');
        return use().harness.createAgent({ ...input, provider: desktopProvider(input.provider) });
      },
      harnessAgentUpdate: (id, input) => {
        if (!input || typeof input !== 'object') throw Error('Invalid agent change.');
        const change = { ...input };
        if (change.provider !== undefined) change.provider = desktopProvider(change.provider);
        return use().harness.updateAgent(id, change);
      },
      // Three starter agents sharing one provider. Names already taken are skipped, not renamed.
      harnessStarter: (provider) => {
        const { harness } = use();
        const p = desktopProvider(provider);
        const taken = new Set(harness.all('SELECT name FROM agents').map(a => a.name.toLowerCase()));
        return STARTERS.filter(s => !taken.has(s.name.toLowerCase())).map(s => harness.createAgent({ ...s, provider: p }));
      },
      // Crew pairings: completed reviews read from the records, and the pairs saved as suggestions.
      harnessCrew: () => { const { harness } = use(); return { reviews: harness.crew.reviews(), pairings: harness.crew.pairings() }; },
      harnessProjectCreate: (input) => use().harness.createProject(input),
      harnessRetainedHandoffPreview:(...args)=>{if(args.length!==1||this.retainedHandoff!==retained)throw Error('Retained handoff scope changed.');return retained.preview(args[0]);},
      harnessRetainedHandoffApply:(...args)=>{if(args.length!==1||this.retainedHandoff!==retained)throw Error('Retained handoff scope changed.');return retained.apply(args[0]);},
      harnessRetainedHandoffCancel:(...args)=>{if(args.length!==1||this.retainedHandoff!==retained)throw Error('Retained handoff scope changed.');return retained.cancel(args[0]);},
      harnessTaskCreate: (input) => {
        if (!input || typeof input !== 'object' || input.parentId != null) throw Error('Sub-tasks are made by agents with the delegate tool.');
        return use().harness.createTask(input);
      },
      harnessTask: (id) => {
        const { harness } = use();
        const task = harness.task(id);
        const calls = harness.all('SELECT id, seq, tool, risk, state, substr(output,1,300) AS output FROM tool_calls WHERE task_id=? ORDER BY seq', id).map(r => ({ ...r }));
        return { task, dispatchBudget: dispatchBudget(harness,task), messages: harness.messages(id).filter(m => m.role !== 'system').slice(-40).map(message), calls };
      },
      // { latest: n } gives the newest n events, newest first; otherwise events after a cursor.
      harnessEvents: (query = {}) => {
        if (!query || typeof query !== 'object') throw Error('Invalid event query.');
        const { harness } = use();
        if (query.latest != null) {
          const n = Math.min(Math.max(1, query.latest | 0), 200);
          return harness.all('SELECT * FROM events ORDER BY id DESC LIMIT ?', n)
            .map(r => ({ id: r.id, at: r.at, type: r.type, agentId: r.agent_id, taskId: r.task_id, data: JSON.parse(r.data) }));
        }
        return harness.events.list({ after: query.after ?? 0, limit: query.limit ?? 100, taskId: query.taskId ?? null });
      },
      harnessDecide: (approvalId, decision) => use().harness.decide(approvalId, decision),
      harnessCancel: (taskId) => use().runner.cancel(taskId),
      harnessPriority: (taskId, priority) => use().harness.setPriority(taskId, priority),
      harnessDepartmentCreate: (input) => use().harness.createDepartment(input),
      harnessDepartmentRemove: (id) => use().harness.removeDepartment(id),
      harnessAssign: (agentId, departmentId) => use().harness.assignDepartment(agentId, departmentId),
      harnessBoard: (query = {}) => {
        if (!query || typeof query !== 'object') throw Error('Invalid board query.');
        return use().harness.board({ projectId: query.projectId ?? null, departmentId: query.departmentId ?? null });
      },
      harnessUsage: () => use().harness.usage({ territories: true }),
      harnessConference: (query) => conferenceView(use().harness,query),
      harnessConferenceChange: (input) => changeConference(use().harness,input),
      harnessSpreadsheet: (...args) => {
        if(args.length)throw Error('Choose active spreadsheet scope.');
        const c=crmOpen();
        if(!c?.h.db.isOpen)throw Error('No open spreadsheet harness.');
        return {worldId:c.worldId,scope:c.scope,...readSpreadsheet(c.h)};
      },
      harnessSpreadsheetSave: (...args) => {
        const c=crmOpen(),[worldId,scope,input]=args;
        if(args.length!==3||!c?.h.db.isOpen||worldId!==c.worldId||scope!==c.scope)throw Error('Spreadsheet scope changed.');
        const {revision,cells}=spreadsheetSavePayload(input);
        return {worldId:c.worldId,scope:c.scope,...saveSpreadsheet(c.h,revision,cells)};
      },
      harnessTimeTracker: (...args) => {
        if(args.length)throw Error('Choose the active Time Tracker scope.');
        const c=crmOpen();
        if(!c?.h.db.isOpen)throw Error('The selected Time Tracker has no open harness.');
        return {worldId:c.worldId,scope:c.scope,...readTimeTracker(c.h)};
      },
      harnessTimeTrackerPortable: (...args) => {
        if(args.length!==3)throw Error('Choose an explicit Time Tracker scope and revision.');
        const c=crmOpen(),[worldId,scope,revision]=args;
        if(!c?.h.db.isOpen||worldId!==c.worldId||scope!==c.scope)throw Error('The active Time Tracker scope changed.');
        return {worldId:c.worldId,scope:c.scope,revision,body:portableTimeTracker(c.h,revision)};
      },
      harnessTimeTrackerChange: (...args) => {
        if(args.length!==3)throw Error('Choose an explicit Time Tracker scope.');
        const c=crmOpen(),[worldId,scope,input]=args;
        if(!c?.h.db.isOpen||worldId!==c.worldId||scope!==c.scope)throw Error('The active Time Tracker scope changed.');
        return {worldId:c.worldId,scope:c.scope,...changeTimeTracker(c.h,input)};
      },
      harnessCalendar: () => readCalendar(use().harness),
      harnessCalendarChange: (input) => changeCalendar(use().harness,input),
      harnessDailyAgenda: (...args) => {
        const changed=()=>Error('The daily agenda selection changed. Reopen Calendar.');
        if(args.length!==2||typeof args[0]!=='string'||typeof args[1]!=='string')throw changed();
        const initial=world();if(initial.id!==args[0])throw changed();
        const root=path.resolve(initial.root,'harness'),selected=world();
        if(selected.id!==args[0]||path.resolve(selected.root,'harness')!==root)throw changed();
        const c=crmOpenFor(selected);
        if(!c?.h.db.isOpen||c.worldId!==args[0]||c.h.folder!==root)throw changed();
        const identity=uniqueReadScope(this.worlds,args[0],c.h,root);
        const result=require('./daily-agenda').dailyAgenda(c.h,args[1]),after=crmOpen();
        if(!after||after.h!==c.h||after.worldId!==args[0]||after.scope!==c.scope||after.h.folder!==root||
          uniqueReadScope(this.worlds,args[0],after.h,root)!==identity)throw changed();
        return {...result,worldId:args[0]};
      },
      harnessCalendarTaskProjects: (...args) => calendarTaskScoped('projects',args),
      harnessCalendarTaskChoices: (...args) => calendarTaskScoped('list',args),
      harnessCalendarTaskCurrent: (...args) => calendarTaskScoped('current',args),
      harnessCalendarTaskChange: (...args) => calendarTaskScoped('change',args),
      harnessCalendarEmployeeRoster: (...args) => {
        if(args.length)throw Error('Choose the active calendar scope.');
        const c=crmOpen();
        if(!c?.h.db.isOpen)throw Error('The selected calendar has no open harness.');
        return {worldId:c.worldId,scope:c.scope,...calendarEmployees(c.h)};
      },
      harnessCalendarEmployeeChange: (...args) => {
        if(args.length!==3)throw Error('Choose an explicit calendar employee scope.');
        const c=crmOpen(),[worldId,scope,input]=args;
        if(!c?.h.db.isOpen||worldId!==c.worldId||scope!==c.scope)throw Error('The active calendar scope changed.');
        return {worldId:c.worldId,scope:c.scope,...changeCalendar(c.h,input,{employeeLinks:true})};
      },
      harnessWorkforceRoster: (...args) => {
        if(args.length)throw Error('Choose the active workforce scope.');
        const c=crmOpen();
        return c?.h.db.isOpen?{worldId:c.worldId,scope:c.scope,...workforceRoster(c.h)}:{reason:'The selected world has no open harness. No runtime was started.'};
      },
      harnessToolPolicyReview: (...args) => {
        if(args.length!==2)throw Error(toolPolicy.CHANGED);return policyReview(...args);
      },
      harnessToolPolicyRestrict: (...args) => {
        if(args.length!==2||this.toolPolicyRestoreOpen)throw Error(toolPolicy.CHANGED);return applyPolicy(args[0],policyTake(args[0],args[1],'text-only'),'text-only');
      },
      harnessToolPolicyRestore: async (...args) => {
        if(args.length!==2||this.toolPolicyRestoreOpen||typeof this.confirmToolPolicyRestore!=='function')throw Error(toolPolicy.CHANGED);
        const selected=policyTake(args[0],args[1],'standard');this.toolPolicyRestoreOpen=true;
        try{
          const approved=await this.confirmToolPolicyRestore(Object.freeze({worldId:args[0],...selected.old.value}));
          selected.current();if(approved!==true)return {worldId:args[0],status:'cancelled',value:null};
          return applyPolicy(args[0],selected,'standard');
        }finally{this.toolPolicyRestoreOpen=false;}
      },
      harnessDelegationEvaluation: (...args) => {
        const changed=()=>Error('The delegation evaluation selection changed. Reopen HR.');
        if(args.length!==2||typeof args[0]!=='string')throw changed();
        const {evaluate,binding}=require('./delegation-evaluation'),request=binding(args[1]);
        const initial=world();if(initial.id!==args[0])throw changed();
        const root=path.resolve(initial.root,'harness'),selected=world();
        if(selected.id!==args[0]||path.resolve(selected.root,'harness')!==root)throw changed();
        const c=crmOpenFor(selected);
        if(!c?.h.db.isOpen||c.worldId!==args[0]||c.h.folder!==root)throw changed();
        const identity=uniqueReadScope(this.worlds,args[0],c.h,root);
        const result=evaluate(c.h,request),after=crmOpen();
        if(!after||after.h!==c.h||after.worldId!==args[0]||after.scope!==c.scope||after.h.folder!==root||
          uniqueReadScope(this.worlds,args[0],after.h,root)!==identity)throw changed();
        return {...result,worldId:args[0]};
      },
      harnessAcademyRecommendation: (...args) => {
        const changed=()=>Error('The Academy recommendation selection changed. Reopen HR.');
        if(args.length!==2||typeof args[0]!=='string'||typeof args[1]!=='string')throw changed();
        const initial=world();if(initial.id!==args[0])throw changed();
        const root=path.resolve(initial.root,'harness'),selected=world();
        if(selected.id!==args[0]||path.resolve(selected.root,'harness')!==root)throw changed();
        const c=crmOpenFor(selected);
        if(!c?.h.db.isOpen||c.worldId!==args[0]||c.h.folder!==root)throw changed();
        const identity=uniqueReadScope(this.worlds,args[0],c.h,root);
        const result=require('./academy-recommendation').recommend(c.h,args[1]),after=crmOpen();
        if(!after||after.h!==c.h||after.worldId!==args[0]||after.scope!==c.scope||after.h.folder!==root||
          uniqueReadScope(this.worlds,args[0],after.h,root)!==identity)throw changed();
        return {...result,worldId:args[0]};
      },
      harnessDepartmentPerformanceRoster: (...args) => {
        if(args.length)throw Error('Choose the active department scope.');
        const c=crmOpen();
        return c?.h.db.isOpen?{worldId:c.worldId,scope:c.scope,...departmentPerformanceRoster(c.h)}:{reason:'The selected world has no open harness. No runtime was started.'};
      },
      harnessDepartmentPerformance: (...args) => {
        if(args.length!==3)throw Error('Choose an explicit department scope.');
        const [worldId,scope,departmentId]=args,c=crmOpen();
        if(!c?.h.db.isOpen||worldId!==c.worldId||scope!==c.scope)throw Error('The active department scope changed. Reopen the report.');
        return {worldId:c.worldId,scope:c.scope,...departmentPerformance(c.h,departmentId)};
      },
      harnessWorkforceView: (...args) => {
        if(args.length!==3)throw Error('Choose an explicit workforce scope.');
        const [worldId,scope,query]=args;
        const c=crmOpen();
        if(!c?.h.db.isOpen||worldId!==c.worldId||scope!==c.scope)throw Error('The active workforce scope changed. Reopen the review.');
        return {worldId:c.worldId,scope:c.scope,...workforceView(c.h,query)};
      },
      harnessOffice: () => {
        const selected=world(),h=this.open(selected.id,selected.root,{paused:selected.paused}).harness;
        // The original office read may open its runtime; the new evidence
        // action can only use the exact already-opened selected instance.
        if(h.folder!==path.resolve(selected.root,'harness'))throw Error('The active office changed.');
        if(!crmScopes.has(h))crmScopes.set(h,randomUUID());
        return {...officeView(h),worldId:selected.id,scope:crmScopes.get(h)};
      },
      harnessOfficeAssignmentHistory: (...args) => {
        if(args.length!==3)throw Error('Choose an explicit office assignment scope.');
        const c=crmOpen(),[worldId,scope,input]=args;
        if(!c?.h.db.isOpen||worldId!==c.worldId||scope!==c.scope)throw Error('The active office scope changed.');
        return {worldId:c.worldId,scope:c.scope,...assignmentHistory(c.h,input)};
      },
      harnessOfficeAssignmentCurrent: (...args) => {
        if(args.length!==3)throw Error('Choose an explicit office assignment scope.');
        const c=crmOpen(),[worldId,scope,input]=args;
        if(!c?.h.db.isOpen||worldId!==c.worldId||scope!==c.scope)throw Error('The active office scope changed.');
        return {worldId:c.worldId,scope:c.scope,...assignmentCurrent(c.h,input)};
      },
      harnessOfficeLinkedAppointments: (...args) => {
        if(args.length!==3)throw Error('Choose an explicit office appointment scope.');
        const c=crmOpen(),[worldId,scope,input]=args;
        if(!c?.h.db.isOpen||worldId!==c.worldId||scope!==c.scope)throw Error('The active office scope changed.');
        return {worldId:c.worldId,scope:c.scope,...linkedAppointments(c.h,input)};
      },
      harnessOfficeLinkedAppointmentsCurrent: (...args) => {
        if(args.length!==3)throw Error('Choose an explicit office appointment scope.');
        const c=crmOpen(),[worldId,scope,input]=args;
        if(!c?.h.db.isOpen||worldId!==c.worldId||scope!==c.scope)throw Error('The active office scope changed.');
        return {worldId:c.worldId,scope:c.scope,...linkedAppointments(c.h,input,{verify:true})};
      },
      harnessOfficeAssign: (input) => assignOffice(use().harness, input),
      // Colony memory archive. Ingest reads only a file inside a project's workspace, never a free path.
      harnessMemories: (query = {}) => {
        if (!query || typeof query !== 'object') throw Error('Invalid memory query.');
        return use().harness.memory.list({ scope: query.scope ?? null, ownerId: query.ownerId ?? null, q: query.q ?? '', limit: query.limit ?? 50, offset: query.offset ?? 0 });
      },
      harnessKnowledgeGraph: (input) => use().harness.memory.knowledgeGraph(input),
      harnessNotes: (query) => use().harness.memory.notes(query),
      harnessNoteExportData: (input) => use().harness.memory.noteExport(input),
      harnessNote: (id) => use().harness.memory.note(id),
      harnessNoteCreate: (input) => use().harness.memory.createNote(input),
      harnessNoteUpdate: (id, input) => use().harness.memory.updateNote(id, input),
      harnessMemory: (id) => { const m = use().harness.memory; return { ...m.get(id), history: m.history(id) }; },
      // Retained project citation: scoped read only, never opens a world.
      harnessMemoryCitationScope: (...args) => {
        if(args.length!==1||this.citationReview!==citationReview)throw Error('Choose the active citation scope.');
        return citationReview.begin(args[0]);
      },
      harnessVerifyMemoryCitation: (...args) => {
        if(args.length!==3||this.citationReview!==citationReview)throw Error('Choose an exact stored project citation.');
        return citationReview.check(...args);
      },
      harnessWebpageArchiveProjects: (...args)=>{
        if(args.length!==1||this.webpageArchive!==webpageArchive)throw Error('Invalid webpage archive scope.');
        return webpageArchive.list(...args);
      },
      harnessWebpageArchivePreview: (...args)=>{
        if(args.length!==3||this.webpageArchive!==webpageArchive)throw Error('Invalid webpage archive scope.');
        return webpageArchive.preview(...args);
      },
      harnessWebpageArchiveSave: (...args)=>{
        if(args.length!==3||this.webpageArchive!==webpageArchive)throw Error('Invalid webpage archive scope.');
        return webpageArchive.save(...args);
      },
      harnessWebpageArchiveCancel: (...args)=>{
        if(args.length!==3||this.webpageArchive!==webpageArchive)return false;
        return webpageArchive.cancel(...args);
      },
      harnessResearchCollectionPage: (...args) => {
        if(args.length!==3||this.researchCollection!==researchCollection)throw Error('Invalid research collection scope.');
        return researchCollection.list(...args);
      },
      harnessResearchCollectionBuild: (...args) => {
        if(args.length!==3||this.researchCollection!==researchCollection)throw Error('Invalid research collection scope.');
        return researchCollection.build(...args);
      },
      harnessResearchBriefing: (...args) => {
        if(args.length!==3||this.researchCollection!==researchCollection)throw Error('Invalid research briefing scope.');
        return researchCollection.report(...args);
      },
      harnessResearchProvenanceAssess: (...args) => {
        if(args.length!==3||this.researchCollection!==researchCollection)throw Error('Invalid research collection scope.');
        return researchCollection.assess(...args);
      },
      harnessResearchLinks: (...args) => {
        if(args.length!==3||this.researchCollection!==researchCollection)throw Error('Invalid research collection scope.');
        return researchCollection.graph(...args);
      },
      harnessMemoryCreate: (input) => {
        if (!input || typeof input !== 'object') throw Error('Invalid memory.');
        return use().harness.memory.create({ scope: input.scope, ownerId: input.ownerId ?? null, title: input.title, body: input.body });
      },
      harnessMemoryUpdate: (id, input) => {
        if (!input || typeof input !== 'object') throw Error('Invalid memory change.');
        return use().harness.memory.update(id, { title: input.title, body: input.body });
      },
      harnessMemoryDelete: (id) => use().harness.memory.remove(id),
      harnessMemoryIngest: (input) => {
        if (!input || typeof input !== 'object') throw Error('Invalid document.');
        const { harness } = use();
        if (input.file == null) return harness.memory.ingest({ scope: input.scope, ownerId: input.ownerId ?? null, name: input.name, text: input.text });
        const project = harness.project(input.projectId);
        const { abs, rel } = tools.inside(project.workspace, input.file);
        const st = fs.lstatSync(abs, { throwIfNoEntry: false });
        if (!st || !st.isFile()) throw Error('Choose a file in the project workspace.');
        if (st.size > INGEST_MAX) throw Error(`That file is larger than ${INGEST_MAX / 1024 / 1024} MB.`);
        return harness.memory.ingest({ scope: input.scope ?? 'project', ownerId: input.ownerId ?? project.id, name: rel, text: fs.readFileSync(abs, 'utf8') });
      },
      harnessMemoryConsolidate: () => use().harness.memory.consolidate(),
      harnessMemoryExportData: () => use().harness.memory.export(),
      harnessMemoryImportData: (data) => use().harness.memory.import(data),
      // Automation Plant: workflows the runner really executes. Saving checks the whole graph.
      harnessWorkflows: () => use().harness.automation.list(),
      harnessWorkflow: (id) => use().harness.automation.get(id),
      harnessWorkflowTemplates: () => use().harness.automation.templates(),
      harnessWorkflowFromTemplate: (input) => {
        if (!input || typeof input !== 'object') throw Error('Invalid template choice.');
        return use().harness.automation.fromTemplate({ templateId: input.templateId, name: input.name, projectId: input.projectId, agentId: input.agentId });
      },
      harnessWorkflowSave: (id, input) => {
        if (!input || typeof input !== 'object') throw Error('Invalid workflow.');
        const a = use().harness.automation;
        return id == null ? a.create(input) : a.update(id, input);
      },
      harnessWorkflowDelete: (id) => use().harness.automation.remove(id),
      harnessWorkflowRun: (id, input) => use().harness.automation.start(id, { input: typeof input === 'string' ? input : '' }),
      harnessWorkflowRuns: (workflowId) => use().harness.automation.runs({ workflowId: workflowId ?? null, limit: 20 }),
      harnessWorkflowCompareStations: (...args) => {
        const changed=()=>Error('The workflow station comparison selection changed.');
        if(args.length!==3||typeof args[0]!=='string'||typeof args[1]!=='string'||!args[2]||typeof args[2]!=='object'||isProxy(args[2]))throw changed();
        const source=args[2],proto=Object.getPrototypeOf(source);
        if(proto!==Object.prototype&&proto!==null)throw changed();
        const names=['runId','currentVersion','runVersion'],keys=Reflect.ownKeys(source);
        if(keys.length!==names.length||!names.every(k=>keys.includes(k)))throw changed();
        // Only passive own data fields; no getter/proxy traps or coercion.
        const values=names.map(k=>Object.getOwnPropertyDescriptor(source,k));
        if(values.some(d=>!d||d.enumerable!==true||!Object.hasOwn(d,'value')))throw changed();
        const [runId,currentVersion,runVersion]=values.map(d=>d.value);
        const initial=world();if(initial.id!==args[0])throw changed();
        const root=path.resolve(initial.root,'harness'),selected=world();
        if(selected.id!==args[0]||path.resolve(selected.root,'harness')!==root)throw changed();
        const c=crmOpenFor(selected);
        if(!c?.h.db.isOpen||c.worldId!==args[0]||c.h.folder!==root)throw changed();
        const identity=uniqueReadScope(this.worlds,args[0],c.h,root);
        const result=require('./automation').compareStations(c.h,args[1],runId,currentVersion,runVersion),after=crmOpen();
        if(!after||after.h!==c.h||after.worldId!==args[0]||after.scope!==c.scope||after.h.folder!==root||
          uniqueReadScope(this.worlds,args[0],after.h,root)!==identity)throw changed();
        return {...result,worldId:args[0]};
      },
      harnessRecoverBlueprint: (...args) => {
        const changed=()=>Error('The workflow recovery selection changed.');
        if(args.length!==2||typeof args[0]!=='string'||!args[1]||typeof args[1]!=='object'||isProxy(args[1]))throw changed();
        const source=args[1],proto=Object.getPrototypeOf(source),names=['runId','workflowId','projectId','version','name'];
        if(proto!==Object.prototype&&proto!==null)throw changed();
        const keys=Reflect.ownKeys(source);
        if(keys.length!==names.length||!names.every(k=>keys.includes(k)))throw changed();
        const fields=names.map(k=>Object.getOwnPropertyDescriptor(source,k));
        if(fields.some(d=>!d||d.enumerable!==true||!Object.hasOwn(d,'value')))throw changed();
        const request=Object.fromEntries(names.map((k,i)=>[k,fields[i].value]));
        const initial=world();
        if(initial.id!==args[0])throw changed();
        const root=path.resolve(initial.root,'harness'),selected=world();
        if(selected.id!==args[0]||path.resolve(selected.root,'harness')!==root)throw changed();
        const c=crmOpenFor(selected);
        if(!c?.h.db.isOpen||c.worldId!==args[0]||c.h.folder!==root||c.h.db.isTransaction)throw changed();
        const identity=uniqueReadScope(this.worlds,args[0],c.h,root);
        const verify=()=>{
          const now=world(),after=crmOpenFor(now);
          if(now.id!==args[0]||path.resolve(now.root,'harness')!==root||!after||after.h!==c.h||after.scope!==c.scope||
            uniqueReadScope(this.worlds,args[0],c.h,root)!==identity)throw changed();
        };
        return c.h.automation.recoverBlueprint(request,verify);
      },
      harnessWorkflowRunDetail: (runId) => use().harness.automation.productionReport(runId),
      harnessWorkflowCancel: (runId) => use().harness.automation.cancel(runId),
      harnessWorkflowDecide: (runId, step, decision) => use().harness.automation.decide(runId, step, decision),
      harnessWorkflowExportData: (id) => use().harness.automation.export(id),
      harnessWorkflowImportData: (data, projectId) => use().harness.automation.import(data, { projectId }),
      // Read-only owner summary of the existing project/check records. The panel
      // is not an execution gate; never initialize a runner to inspect evidence.
      harnessEngineeringEvidenceList: () => {
        const c=crmOpen();
        return c?{worldId:c.worldId,scope:c.scope,...require('./engineering-evidence').roster(c.h)}:{reason:'The selected world has no open harness. No runtime was started.'};
      },
      harnessEngineeringEvidence: (worldId,scope,projectId) => {
        const c=crmOpen();
        if(!c||worldId!==c.worldId||scope!==c.scope)throw Error('The active world changed or closed. Reopen Engineering Evidence.');
        return require('./engineering-evidence').review(c.h,projectId);
      },
      // Explicit owner metadata-only selected project inventory, no runner.
      harnessWorkspaceInventory: (...args) => {
        if(args.length!==3)throw Error('Choose an explicit project inventory scope.');
        if(this.workspacePreview!==workspacePreview)throw Error('Workspace inventory scope changed.');
        return workspacePreview.inventory(...args);
      },
      harnessWorkspacePreview: (...args) => {
        if(args.length!==3)throw Error('Choose one explicit inventory row.');
        if(this.workspacePreview!==workspacePreview)throw Error('Workspace inventory scope changed.');
        return workspacePreview.preview(...args);
      },
      harnessWorkspaceMemoryReview: (...args) => {
        if(args.length!==3||this.workspacePreview!==workspacePreview)throw Error('Workspace memory review scope changed.');
        return workspacePreview.reviewSave(...args);
      },
      harnessWorkspaceMemorySave: (...args) => {
        if(args.length!==3||this.workspacePreview!==workspacePreview)throw Error('Workspace memory save scope changed.');
        return workspacePreview.save(...args);
      },
      harnessWorkspacePreviewCancel: (...args) => {
        if(args.length!==3)throw Error('Choose an exact inventory ticket.');
        if(this.workspacePreview!==workspacePreview)throw Error('Workspace inventory scope changed.');
        return workspacePreview.cancel(...args);
      },
      // A separate minimal retrospective projection, on an already-open world only.
      harnessRetrospectiveList: () => {
        const c=crmOpen();
        return c?{worldId:c.worldId,scope:c.scope,...require('./retrospective').roster(c.h)}:{reason:'The selected world has no open harness. No runtime was started.'};
      },
      harnessRetrospectiveEvents: (worldId,scope,taskId) => {
        const c=crmOpen();
        if(!c||worldId!==c.worldId||scope!==c.scope)throw Error('The active world changed or closed. Reopen the Curtain Archive.');
        return require('./retrospective').review(c.h,taskId);
      },
      // An explicitly requested, bounded owner report for the opened world only.
      harnessArchivistScope: () => {
        const c=crmOpen();
        return c?{worldId:c.worldId,scope:c.scope}:{reason:'The selected world has no open harness. No runtime was started.'};
      },
      harnessArchivistReport: (worldId,scope) => {
        const c=crmOpen();
        if(!c||worldId!==c.worldId||scope!==c.scope)throw Error('The active world changed or closed. Reopen the Curtain Archive.');
        return {worldId:c.worldId,scope:c.scope,...require('./curtain-archivist').report(c.h)};
      },
      harnessCoreReplayBegin: (...a) => {if(a.length!==3)throw Error('Invalid replay request.');if(this.projectStateReplay!==projectStateReplay)throw Error('Replay scope changed.');return projectStateReplay.begin(...a);},
      harnessCoreReplayDayBegin: (...a) => {if(a.length!==3)throw Error('Invalid daily replay request.');if(this.projectStateReplay!==projectStateReplay)throw Error('Replay scope changed.');return projectStateReplay.dayBegin(...a);},
      harnessCoreReplayNext: (...a) => {if(a.length!==3)throw Error('Invalid replay request.');if(this.projectStateReplay!==projectStateReplay)throw Error('Replay scope changed.');return projectStateReplay.next(...a);},
      harnessArchivistStateReceipts: (worldId,scope,projectId) => {
        const c=crmOpen();
        if(!c||!c.h.db.isOpen||worldId!==c.worldId||scope!==c.scope)throw Error('The active world changed or closed. Reopen the Curtain Archive.');
        const result=require('./archivist-state-receipts').report(c.h,projectId),after=crmOpen();
        if(!after||after.h!==c.h||after.worldId!==c.worldId||after.scope!==c.scope)throw Error('The active world changed or closed. Reopen the Curtain Archive.');
        return {worldId:c.worldId,scope:c.scope,...result};
      },
      harnessArchivistMemoryScopes: () => {
        const c=crmOpen();
        return c&&c.h.db.isOpen?{worldId:c.worldId,scope:c.scope,...require('./curtain-retrieval').roster(c.h)}:{reason:'The selected world has no open harness. No runtime was started.'};
      },
      // Literal reads carry no cancellation authority. The owning panel
      // explicitly cancels its exact semantic ticket on selection change.
      harnessArchivistMemorySearch: (worldId,scope,input) => {
        const c=crmOpen();
        if(!c||!c.h.db.isOpen||worldId!==c.worldId||scope!==c.scope)throw Error('The active world changed or closed. Reopen the Curtain Archive.');
        return {worldId:c.worldId,scope:c.scope,...require('./curtain-retrieval').search(c.h,input)};
      },
      harnessArchivistSemanticPrepare:(...args)=>semanticAction(args,3,x=>semantic.prepare(x)),
      harnessArchivistSemanticConsent:(...args)=>semanticAction(args,3,x=>semantic.consent(x)),
      harnessArchivistSemanticDispatch:(...args)=>semanticAction(args,3,x=>semantic.dispatch(x)),
      harnessArchivistSemanticCancel:(...args)=>semanticAction(args,3,x=>({ticket:x,cancelled:semantic.cancel(x)})),
      // Owner-authored council draft, scoped to an already-open Harness. No run here.
      harnessCouncilList: () => {
        councilHeld=null;
        const c=crmOpen();
        return c?{worldId:c.worldId,scope:c.scope,...require('./curtain-council').roster(c.h)}:{reason:'The selected world has no open harness. No runtime was started.'};
      },
      harnessCouncilPreview: (worldId,scope,input) => {
        councilHeld=null;
        const c=crmOpen();
        if(!c||worldId!==c.worldId||scope!==c.scope)throw Error('The active world changed or closed. Reopen the Dream Council.');
        const draft=require('./curtain-council').preview(c.h,input);
        const ticket=randomUUID();
        councilHeld={worldId,scope,ticket,draft,reviewedAt:Date.now()};
        return {ticket,...draft.view};
      },
      harnessCouncilSave: (worldId,scope,ticket) => {
        const c=crmOpen(),held=councilHeld;
        councilHeld=null;
        if(!c||!held||worldId!==c.worldId||scope!==c.scope||held.worldId!==worldId||held.scope!==scope||held.ticket!==ticket||Date.now()<held.reviewedAt||Date.now()-held.reviewedAt>300000)throw Error('Review a fresh Council draft in this world.');
        return require('./curtain-council').save(c.h,held.draft);
      },
      // Engineering Lab. Defining a check and importing a folder are not here: the main process
      // adds them behind a native confirmation and a folder dialog (see main.js).
      harnessLab: (projectId) => {
        const d = use().harness.dev, repo = d.status(projectId);
        return { repo, log: repo.repo ? d.log(projectId, { limit: 15 }) : [], checks: d.checks({ projectId }), runs: d.checkRuns({ projectId, limit: 15 }) };
      },
      harnessRepoInit: (projectId) => use().harness.dev.init(projectId),
      harnessRepoDiff: (projectId, file) => use().harness.dev.diff(projectId, { file: typeof file === 'string' && file.trim() ? file.trim() : null }),
      harnessRepoCommit: (projectId, message) => use().harness.dev.commit(projectId, message, { by: 'user' }),
      harnessCheckRun: (checkId) => {
        const { harness, runner } = use();
        if (runner.paused) throw Error('Stop All is on. Resume dispatch first.');
        return { id: harness.dev.startCheck(checkId, { by: 'user' }).id };
      },
      harnessCheckCancel: (runId) => use().harness.dev.cancelCheckRun(runId),
      harnessCheckRemove: (checkId) => use().harness.dev.removeCheck(checkId),
      harnessCheckRunDetail: (runId) => use().harness.dev.checkRun(runId),
      // Plugin Store. Installing from a folder is not here: the main process adds it behind a
      // folder dialog and a native confirmation that lists the permissions (see main.js).
      harnessPlugins: () => {
        const p = use().harness.plugins;
        return { installed: p.list(), catalog: p.catalog(), themes: p.themes(), theme: p.theme(), sdk: plugins.SDK_VERSION, app: plugins.APP_VERSION };
      },
      harnessPluginInstall: (catalogId, digest) => {
        const p = use().harness.plugins;
        return p.install(p.catalogPackage(catalogId), { digest, source: 'catalog' });
      },
      harnessPluginEnable: (id, on) => use().harness.plugins.enable(id, on === true),
      harnessPluginRollback: (id, version) => use().harness.plugins.rollback(id, version),
      harnessPluginRemove: (id) => use().harness.plugins.remove(id),
      harnessPluginTheme: (key) => use().harness.plugins.setTheme(key == null ? null : key),
      // Relay Tower (distributed workers).
      harnessWorkers: () => { const a = world(); return this.workersView(a.id, a.root, { paused: a.paused }); },
      harnessWorkersListen: async (input) => {
        const a = world(), host = String(input?.host ?? '127.0.0.1');
        if (host !== '127.0.0.1') throw Error('A network address is chosen with the confirmation from the main window.');
        await this.listenWorkers(a.id, a.root, { paused: a.paused }, { host, port: input?.port ?? workerLink.DEFAULT_PORT });
        return this.workersView(a.id, a.root, { paused: a.paused });
      },
      harnessWorkersOff: async () => { const a = world(); await use().harness.workers.unlisten(); return this.workersView(a.id, a.root, { paused: a.paused }); },
      harnessWorkerEnroll: () => use().harness.workers.enroll(),
      harnessWorkerRevoke: (id) => use().harness.workers.revoke(id),
      harnessWorkerForget: (id) => use().harness.workers.forget(id),
      harnessPluginTry: (id, tool, input) => {
        const { harness, runner } = use();
        if (runner.paused) throw Error('Stop All is on. Resume dispatch first.');
        return harness.plugins.tryTool(id, tool, input);
      },
    };
  }
}

module.exports = { HarnessHub, desktopProvider, DEMO_SCRIPT, STARTERS };
