'use strict';
// Narrow main-owned operations. No renderer-provided URL, prompt, model
// options or filesystem path. One pending native approval or local operation.
const {randomUUID}=require('node:crypto');
const {choices,recommend,PROBES,OPTIONS,SYSTEM}=require('../core/local-ai-setup');
const {LocalAISetupStore,normalizeRecord}=require('../core/local-ai-persistence');
const {message}=require('../core/crew-chat');
const {assignedPayload}=require('../core/ollama');
const LIFE_MS=120000;
const preview=value=>JSON.stringify(value,null,2).replace(/[^\x20-\x7e\n]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
const keys=(input,names)=>input&&typeof input==='object'&&!Array.isArray(input)&&
  Object.keys(input).length===names.length&&names.every(k=>Object.hasOwn(input,k));
const settings=record=>({task:record.task,preference:record.preference,gaming:record.gaming});
const publicView=view=>{
  const safe=v=>v?{model:v.model,task:v.task,preference:v.preference,gaming:v.gaming,context:v.context,concurrency:v.concurrency}:null;
  return {...view,value:safe(view.value),previous:safe(view.previous)};
};

function localSetupApi({scope,measure,confirm,crewTools,ownerIdentity=()=>true,manualBusy=()=>false,now=()=>performance.now()}){
  let generation=0,current=null,tested=null,busy=null;
  function crew(owner){
    if(typeof crewTools!=='function'||scope()!==owner)throw Error('The current Staff Desk is unavailable.');
    const t=crewTools(owner);
    if(!t?.staff||!t?.colony)throw Error('The current Staff Desk is unavailable.');
    return {...t,store:new LocalAISetupStore(t.staff)};
  }
  function member(t,project,staff){
    t.staff.checkProject(project);t.staff.checkStaff(project,staff);
    const summary=t.staff.summary(project),profile=summary.profiles.find(p=>p.id===staff);
    if(!profile)throw Error('Choose one actual Staff member in this project.');
    return {summary,profile};
  }
  function checkedMember(t,project,staff,profile){
    const actual=member(t,project,staff);
    if(actual.profile.label!==profile.label||actual.profile.role!==profile.role)
      throw Error('The crew member changed. Review this action again.');
    return actual;
  }
  function revision(t,project,staff,expected){
    const view=t.store.read(project,staff);
    if(view.revision!==expected)throw Error('Local setup changed. Review it again before making changes.');
    return view;
  }
  function clear(){
    generation++;current=null;tested=null;busy?.abort();
  }
  function begin(){
    if(busy||manualBusy())throw Error('A local setup or crew reply is already pending.');
    const owner=scope(),window=ownerIdentity();
    if(!owner||!window||owner.isPaused())throw Error('Dispatch is stopped. Resume before local setup.');
    const controller=new AbortController(),epoch=generation;
    busy=controller;
    const check=()=>{
      if(controller.signal.aborted||epoch!==generation||scope()!==owner||ownerIdentity()!==window||owner.isPaused())throw Error('The local setup operation was stopped or its world or window changed.');
    };
    return {owner,window,controller,check,finish(){if(busy===controller)busy=null;}};
  }
  async function scan(input){
    const selected=choices(input),op=begin();
    current=null;tested=null;
    try{
      if(await confirm({title:'Check this device for local AI',detail:
        'Job: '+selected.task+'; preference: '+selected.preference+'; gaming headroom: '+(selected.gaming?'on':'off')+'.\nRead OS, architecture, CPU thread count and RAM on this device, and list installed models using GET http://127.0.0.1:11434/api/tags. No prompt, files or credentials are sent. The independent local daemon may log or relay requests. No service is started and no fallback is used.',
        accept:'Check device'})!==true)return null;
      op.check();
      const machine=measure();op.check();
      let models=[],catalogAvailable=true;
      try{models=await op.owner.ollama.setupCatalog(op.controller.signal);}
      catch{op.check();catalogAvailable=false;}
      op.check();
      const plan=recommend(machine,models,selected),token=randomUUID();
      current={token,owner:op.owner,window:op.window,expires:now()+LIFE_MS,plan};
      // The renderer sees only the vetted public model metadata and advisory
      // estimates. Digests stay in this process; no approval token is persisted.
      return {token,machine,catalogAvailable,...plan,candidates:plan.candidates.map(({digest,...m})=>m)};
    }finally{op.finish();}
  }
  async function probe(input){
    if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==3||
       !Object.hasOwn(input,'token')||!Object.hasOwn(input,'model')||!Object.hasOwn(input,'cloudDisabled')||
       typeof input.token!=='string'||typeof input.model!=='string'||input.cloudDisabled!==true)throw Error('Confirm that Ollama cloud features are disabled and choose an exact test.');
    const saved=current,op=begin();
    try{
      if(!saved||saved.owner!==op.owner||saved.window!==op.window||saved.token!==input.token||saved.expires<=now())throw Error('This local setup review expired. Check this device again.');
      const task=saved.plan.task,chosen=saved.plan.candidates.find(m=>m.name===input.model&&m.fit==='estimated-fit');
      if(!chosen||!Object.hasOwn(PROBES,task))throw Error('Choose an estimated-fit model for a supported synthetic test.');
      // Once previewed, this approval cannot be replayed, including Cancel.
      current=null;
      if(await confirm({title:'Run one synthetic local test',detail:
        'Preflight: GET http://127.0.0.1:11434/api/tags\nRoute: POST http://127.0.0.1:11434/api/chat (no fallback)\nModel: '+chosen.name+'\nDigest: '+chosen.digest+
        '\nJob: '+task+'; preference: '+saved.plan.preference+'; gaming headroom: '+(saved.plan.gaming?'on':'off')+
        '\nContext: '+OPTIONS.num_ctx+'; output limit: '+OPTIONS.num_predict+'; one setup request; temperature 0; stream off; keep_alive 0 requested; tools off. Other independently approved tasks may still be running.\nSystem: '+SYSTEM+
        '\nPrompt: '+PROBES[task].prompt+'\nThe owner confirms Ollama cloud features are disabled. The independent daemon may still log or relay the request. No project files or history are provided.',
        accept:'Run exact test'})!==true)return null;
      op.check();
      if(saved.expires<=now())throw Error('This local setup approval expired. Check this device again.');
      // Preserve the in-flight lease until the transport actually settles,
      // including an independent daemon that does not honor abort promptly.
      const deadline=now()+45000;
      const timer=setTimeout(()=>op.controller.abort(),45000);
      const checkDeadline=(requireTicket=false)=>{
        op.check();
        const currentTime=now();
        if(currentTime>=deadline){op.controller.abort();throw Error('The local test timed out.');}
        if(requireTicket&&saved.expires<=currentTime)throw Error('This local setup approval expired. Check this device again.');
      };
      try{
        const result=await op.owner.ollama.setupProbe({model:chosen.name,digest:chosen.digest,task,signal:op.controller.signal,beforeChat:meta=>{
          checkDeadline(true);
          if(meta.sizeBytes!==chosen.sizeBytes||
             !recommend(measure(),[meta],{task,preference:saved.plan.preference,gaming:saved.plan.gaming}).recommended)
            throw Error('Model size or available memory changed. Check this device again.');
          // The synchronous native memory measurement can itself consume time.
          // The last gate is immediately before the transport dispatch.
          checkDeadline(true);
        }});
        checkDeadline();
        // Keep successful test evidence only in the main process and only
        // until a fresh, exact member/revision approval or navigation.
        if(result.passed&&typeof crewTools==='function'){
          const token=randomUUID();
          tested={owner:op.owner,window:op.window,token,sizeBytes:chosen.sizeBytes,expires:now()+LIFE_MS,record:normalizeRecord({
            version:1,model:chosen.name,digest:chosen.digest,task,preference:saved.plan.preference,gaming:saved.plan.gaming,
            context:OPTIONS.num_ctx,concurrency:1,evidenceVersion:1})};
          return {model:chosen.name,task,...result,assignmentToken:token};
        }
        return {model:chosen.name,task,...result};
      }finally{clearTimeout(timer);}
    }finally{op.finish();}
  }
  function read(project,staff){
    const owner=scope(),t=crew(owner);
    member(t,project,staff);
    return publicView(t.store.read(project,staff));
  }
  async function assign(input){
    if(!keys(input,['token','project','staff','revision'])||typeof input.token!=='string')throw Error('Review the exact tested local setup first.');
    const evidence=tested,op=begin();
    tested=null;
    try{
      if(!evidence||evidence.owner!==op.owner||evidence.window!==op.window||evidence.token!==input.token||evidence.expires<=now())throw Error('The synthetic test review expired. Run a new test.');
      const t=crew(op.owner), {profile}=member(t,input.project,input.staff);
      const prior=revision(t,input.project,input.staff,input.revision);
      if(await confirm({title:'Save tested local setup for one crew member',accept:'Save exact setup',
        detail:'Save a preference only. It grants no dispatch or tool permissions. The tested daemon-reported model disk size is displayed here but not persisted; each message requires new review and current inventory/size/memory estimate.\n'+
          preview({project:input.project,staff:profile.id,label:profile.label,role:profile.role,revision:prior.revision,current:prior.value,next:evidence.record,testedDiskBytes:evidence.sizeBytes})})!==true)return null;
      op.check();if(evidence.expires<=now())throw Error('The synthetic test review expired. Run a new test.');
      checkedMember(t,input.project,input.staff,profile);
      op.check();if(evidence.expires<=now())throw Error('The synthetic test review expired. Run a new test.');
      return publicView(t.store.apply(input.project,input.staff,input.revision,evidence.record));
    }finally{op.finish();}
  }
  async function change(input){
    if(!keys(input,['project','staff','revision','operation'])||!['disable','restore','clear'].includes(input.operation))throw Error('Choose a reviewed local setup change.');
    const op=begin();
    try{
      const t=crew(op.owner),{profile}=member(t,input.project,input.staff),prior=revision(t,input.project,input.staff,input.revision);
      const deadline=now()+LIFE_MS;
      if(await confirm({title:'Change saved local setup',accept:'Confirm exact change',
        detail:'Changes a preference only. Restored settings still require revalidation and fresh message approval. Clear removes logical values, not disk history or backups.\n'+
          preview({project:input.project,staff:profile.id,label:profile.label,role:profile.role,revision:prior.revision,operation:input.operation,current:prior.value,previous:prior.previous})})!==true)return null;
      op.check();if(now()>=deadline)throw Error('The setup change review expired.');
      checkedMember(t,input.project,input.staff,profile);
      op.check();if(now()>=deadline)throw Error('The setup change review expired.');
      return publicView(t.store[input.operation](input.project,input.staff,input.revision));
    }finally{op.finish();}
  }
  async function assignedChat(project,staff,input){
    if(!keys(input,['revision','text','cloudDisabled'])||input.cloudDisabled!==true)throw Error('Review the exact saved local message and disable Ollama cloud features.');
    const said=message(input.text),op=begin();
    try{
      const t=crew(op.owner),{profile}=member(t,project,staff),prior=revision(t,project,staff,input.revision);
      if(prior.status!=='revalidation-required'||!prior.value)throw Error('No reviewed local setup is saved for this crew member.');
      const record=prior.value;
      const system='Talk as the LIMINAL OS crew member described by untrusted data: '+JSON.stringify({name:profile.label,role:profile.role})+
        '. Respond briefly. You can only talk; no tools, files, sessions, project history or actions are available.';
      const payload=assignedPayload(record.model,system,said);
      const approvedUntil=now()+LIFE_MS;
      if(await confirm({title:'Send one exact assigned local crew message',accept:'Send exact local message',
        detail:'GET http://127.0.0.1:11434/api/tags; POST http://127.0.0.1:11434/api/chat. Your independent daemon may log or relay requests. You confirm its cloud features are disabled. No fallback or tools. One short message, no prior chat/project context.\n'+
          preview({project,staff,revision:prior.revision,digest:record.digest,payload})})!==true)return null;
      const deadline=now()+45000;
      const timer=setTimeout(()=>op.controller.abort(),45000);
      const check=()=>{
        op.check();
        if(now()>=deadline||now()>=approvedUntil){op.controller.abort();throw Error('The assigned local message expired or timed out.');}
      };
      try{
        check();
        const r=await op.owner.ollama.assignedConverse({model:record.model,digest:record.digest,system,text:said,signal:op.controller.signal,beforeChat:meta=>{
          check();
          revision(t,project,staff,prior.revision);
          checkedMember(t,project,staff,profile);
          if(!recommend(measure(),[meta],settings(record)).recommended)
            throw Error('Available memory or model size is not a known estimated fit. Review Local AI Setup again.');
          revision(t,project,staff,prior.revision);checkedMember(t,project,staff,profile);
          check();
        }});
        check();revision(t,project,staff,prior.revision);
        const fresh=checkedMember(t,project,staff,profile);
        check();
        return {log:t.colony.chatSave(project,fresh.summary,staff,said,{route:'ollama',model:r.model,text:r.text}),route:'ollama',model:r.model};
      }finally{clearTimeout(timer);}
    }finally{op.finish();}
  }
  return {clear,pending:()=>!!busy,actions:{localSetupScan:scan,localSetupProbe:probe,localSetupCancel:()=>{clear();return true;},
    localSetupRead:read,localSetupAssign:assign,localSetupChange:change,localSetupChat:assignedChat}};
}
module.exports={localSetupApi,LIFE_MS};
