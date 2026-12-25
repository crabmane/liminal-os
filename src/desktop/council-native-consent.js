'use strict';
// Trusted exact owner preview only. Shared native authorization lane and
// cancel default. No key, provider URL, remote provider or picker.
function createCouncilNativeConsent({guard,dialog}={}){
  if(typeof guard?.dialog!=='function'||typeof dialog?.showMessageBox!=='function')throw Error('Local advisory consent unavailable.');
  return async preview=>{
    const selected=preview.agents.map(a=>a.name+' ('+a.profession+') · '+(a.scripted?'scripted (not AI)':a.model)).join('\n');
    const choice=await guard.dialog('advisory',owner=>dialog.showMessageBox(owner,{type:'question',title:'Run a local advisory-only Council?',
      message:'Send the reviewed agenda to the selected local advisory providers?',
      detail:'Organization: '+preview.organizationId+'\nWorld: '+preview.worldId+'\nProject: '+preview.project.name+'\n'+selected+'\nOwner agenda: '+preview.agenda+'\nOnly the agenda and selected participant profession go to configured Ollama at 127.0.0.1:11434; a local endpoint may relay data elsewhere and locality/cost are not verified. Scripted fixtures are not AI. No tools, task, file, memory, synthesis, publication or remote provider. Up to '+preview.limits.maxCalls+' independent calls, 30 seconds per call, 2 minutes total. Approval only grants a short one-use receipt to the still-open review. If it closes before dispatch, no request is sent. Stop All or Cancel requests abort; a prior sent request may have run.',
      buttons:['Cancel','Run local advisory'],defaultId:0,cancelId:0,noLink:true}));
    return choice?.response===1;
  };
}
module.exports={createCouncilNativeConsent};
