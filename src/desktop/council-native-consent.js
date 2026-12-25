'use strict';
// Trusted exact owner preview only. Shared native authorization lane and
// cancel default. No key, provider URL, remote provider or picker.
function createCouncilNativeConsent({guard,dialog}={}){
  if(typeof guard?.dialog!=='function'||typeof dialog?.showMessageBox!=='function')throw Error('Local advisory consent unavailable.');
  return async preview=>{
    const selected=preview.agents.map(a=>a.name+' ('+a.profession+') · '+(a.scripted?'scripted (not AI)':(a.external?'OpenAI API · ':'')+a.model)).join('\n');
    const choice=await guard.dialog('advisory',owner=>dialog.showMessageBox(owner,{type:'question',title:'Run an advisory-only Council?',
      message:'Review the selected advisory participants and exact agenda?',
      detail:'Organization: '+preview.organizationId+'\nWorld: '+preview.worldId+'\nProject: '+preview.project.name+'\n'+selected+'\nOwner agenda: '+preview.agenda+'\nFor local participants, only the agenda and selected participant profession go to configured Ollama at 127.0.0.1:11434; a local endpoint may relay data elsewhere and locality/cost are not verified. Scripted fixtures are not AI. No tools, task, file, memory, synthesis or publication. Any selected OpenAI API participant requires a separate external-data and cost approval. Up to '+preview.limits.maxCalls+' independent calls, 30 seconds per call, 2 minutes total. Approval only grants a short one-use receipt to the still-open review. If it closes before dispatch, no request is sent. Stop All or Cancel requests abort; a prior sent request may have run.',
      buttons:['Cancel','Continue advisory review'],defaultId:0,cancelId:0,noLink:true}));
    return choice?.response===1;
  };
}
function createCouncilExternalConsent({guard,dialog}={}){
  if(typeof guard?.dialog!=='function'||typeof dialog?.showMessageBox!=='function')throw Error('External advisory consent unavailable.');
  return async preview=>{
    const selected=preview.agents.filter(a=>a.external===true&&a.kind==='openai-advisory');
    if(!preview.requiresExternalApproval||!selected.length)return false;
    const choice=await guard.dialog('advisory',owner=>dialog.showMessageBox(owner,{type:'warning',title:'Authorize OpenAI API advisory data and possible charges?',
      message:'Send the exact agenda and selected professions to the official OpenAI API?',
      detail:'Organization: '+preview.organizationId+'\nWorld: '+preview.worldId+'\nProject (local label only): '+preview.project.name+'\n'+selected.map(a=>'OpenAI API · '+a.model+' · '+a.name+' ('+a.profession+')').join('\n')+'\nExact owner agenda: '+preview.agenda+'\nEach request to https://api.openai.com/v1/chat/completions sends a fixed public advisory instruction, this agenda and that participant profession only. No project files, memory, other answers, tools, task or publication. The configured API credential is read only at authorized dispatch; consumer subscriptions do not imply API access. Actual API charges are unknown and may apply. Max 256 requested output tokens and 30 seconds per selected call; no fallback or retry.',
      buttons:['Cancel','Authorize this OpenAI API review'],defaultId:0,cancelId:0,noLink:true}));
    return choice?.response===1;
  };
}
module.exports={createCouncilNativeConsent,createCouncilExternalConsent};
