'use strict';
// Narrow main-owned operations. No renderer-provided URL, prompt, model
// options or filesystem path. One pending native approval or local operation.
const {randomUUID}=require('node:crypto');
const {choices,recommend,PROBES,OPTIONS,SYSTEM}=require('../core/local-ai-setup');
const LIFE_MS=120000;
function localSetupApi({scope,measure,confirm,now=()=>performance.now()}){
  let generation=0,current=null,busy=null;
  function clear(){
    generation++;current=null;busy?.abort();
  }
  function begin(){
    if(busy)throw Error('A local setup operation is already pending.');
    const owner=scope();
    if(!owner||owner.isPaused())throw Error('Dispatch is stopped. Resume before local setup.');
    const controller=new AbortController(),epoch=generation;
    busy=controller;
    const check=()=>{
      if(controller.signal.aborted||epoch!==generation||scope()!==owner||owner.isPaused())throw Error('The local setup operation was stopped or its world changed.');
    };
    return {owner,controller,check,finish(){if(busy===controller)busy=null;}};
  }
  async function scan(input){
    const selected=choices(input),op=begin();
    current=null;
    try{
      if(await confirm({title:'Check this device for local AI',detail:
        'Job: '+selected.task+'; preference: '+selected.preference+'; gaming headroom: '+(selected.gaming?'on':'off')+'.\nRead OS, architecture, CPU thread count and RAM on this device, and list installed models using GET http://127.0.0.1:11434/api/tags. No prompt, files or credentials are sent. The independent local daemon may log or relay requests. No service is started and no fallback is used.',
        accept:'Check device'})!==true)return null;
      op.check();
      const machine=measure();
      let models=[],catalogAvailable=true;
      try{models=await op.owner.ollama.setupCatalog(op.controller.signal);}
      catch{op.check();catalogAvailable=false;}
      op.check();
      const plan=recommend(machine,models,selected),token=randomUUID();
      current={token,owner:op.owner,expires:now()+LIFE_MS,plan};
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
      if(!saved||saved.owner!==op.owner||saved.token!==input.token||saved.expires<=now())throw Error('This local setup review expired. Check this device again.');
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
        return {model:chosen.name,task,...result};
      }finally{clearTimeout(timer);}
    }finally{op.finish();}
  }
  return {clear,actions:{localSetupScan:scan,localSetupProbe:probe,localSetupCancel:()=>{clear();return true;}}};
}
module.exports={localSetupApi,LIFE_MS};
