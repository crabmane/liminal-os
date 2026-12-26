'use strict';
// Trusted exact owner preview only. Shared cancel-default native lane.
const labels=Object.freeze({'openai-advisory':'OpenAI API','gemini-advisory':'Google Gemini API','anthropic-advisory':'Anthropic Claude API'});
const own=(o,k)=>Object.hasOwn(o,k);
const label=a=>a.scripted?'scripted (not AI)':(a.external?labels[a.kind]+' · ':'')+a.model;
function recipient(a){
  if(a.kind==='openai-advisory')return 'https://api.openai.com/v1/chat/completions';
  if(a.kind==='anthropic-advisory')return 'https://api.anthropic.com/v1/messages';
  if(a.kind==='gemini-advisory')return 'https://generativelanguage.googleapis.com/v1beta/models/'+a.model+':generateContent';
  return null;
}
function createCouncilNativeConsent({guard,dialog}={}){
  if(typeof guard?.dialog!=='function'||typeof dialog?.showMessageBox!=='function')throw Error('Local advisory consent unavailable.');
  return async preview=>{
    if(preview.agents.some(a=>a.external&&!own(labels,a.kind)))return false;
    const selected=preview.agents.map(a=>a.name+' ('+a.profession+') · '+label(a)).join('\n');
    const choice=await guard.dialog('advisory',owner=>dialog.showMessageBox(owner,{type:'question',title:'Run an advisory-only Council?',
      message:'Review the selected advisory participants and exact agenda?',
      detail:'Organization: '+preview.organizationId+'\nWorld: '+preview.worldId+'\nProject: '+preview.project.name+'\n'+selected+'\nOwner agenda: '+preview.agenda+'\nFor local participants, only the agenda and selected participant profession go to configured Ollama at 127.0.0.1:11434; a local endpoint may relay data elsewhere and locality/cost are not verified. Scripted fixtures are not AI. No tools, task, file, memory, synthesis or publication. Any selected external API participant requires a separate external-data and cost approval. Up to '+preview.limits.maxCalls+' independent calls, 30 seconds per call, 2 minutes total. Approval only grants a short one-use receipt to the still-open review. If it closes before dispatch, no request is sent. Stop All or Cancel requests abort; a prior sent request may have run.',
      buttons:['Cancel','Continue advisory review'],defaultId:0,cancelId:0,noLink:true}));
    return choice?.response===1;
  };
}
function createCouncilExternalConsent({guard,dialog}={}){
  if(typeof guard?.dialog!=='function'||typeof dialog?.showMessageBox!=='function')throw Error('External advisory consent unavailable.');
  return async preview=>{
    const selected=preview.agents.filter(a=>a.external===true);
    if(!preview.requiresExternalApproval||!selected.length||selected.some(a=>!own(labels,a.kind)||!recipient(a)))return false;
    const names=[...new Set(selected.map(a=>labels[a.kind]))].join(', ');
    const choice=await guard.dialog('advisory',owner=>dialog.showMessageBox(owner,{type:'warning',title:'Authorize '+names+' advisory data and possible charges?',
      message:'Send the exact agenda and selected professions to all listed official APIs?',
      detail:'Organization: '+preview.organizationId+'\nWorld: '+preview.worldId+'\nProject (local label only): '+preview.project.name+'\n'+selected.map(a=>labels[a.kind]+' · '+a.model+' · '+a.name+' ('+a.profession+')\nRecipient: '+recipient(a)).join('\n')+'\nExact owner agenda: '+preview.agenda+'\nEach listed request sends a fixed public advisory instruction, this agenda and that participant profession only. No project files, memory, other answers, tools, task or publication. The selected API credentials are read only at authorized dispatch and checked before any participant request; consumer subscriptions do not imply API access. Actual API charges are unknown and may apply. Max 256 requested output tokens and 30 seconds per selected call; no fallback or retry. Authorize all listed calls or cancel the entire review.',
      buttons:['Cancel','Authorize all listed API calls'],defaultId:0,cancelId:0,noLink:true}));
    return choice?.response===1;
  };
}
function createCouncilSynthesisConsent({guard,dialog}={}){
  if(typeof guard?.dialog!=='function'||typeof dialog?.showMessageBox!=='function')throw Error('Synthesis consent unavailable.');
  return async preview=>{
    if(!preview.requiresSeparateApproval||!['ollama','scripted'].includes(preview.providerKind)||!Array.isArray(preview.answers)||preview.answers.length<2||preview.answers.length>4)return false;
    const recipient=preview.scripted?'Scripted fixture (not AI); no model endpoint':'Ollama '+preview.model+' at http://127.0.0.1:11434/api/chat';
    const choice=await guard.dialog('advisory',owner=>dialog.showMessageBox(owner,{type:'warning',title:'Authorize local Council synthesis?',
      message:'Create one optional suggestion from these exact selected public answers?',
      detail:'Organization: '+preview.organizationId+'\nWorld: '+preview.worldId+'\nProject (local label only): '+preview.project.name+'\nRecipient: '+recipient+'\n'+preview.answers.map((a,i)=>'Answer '+(i+1)+' · '+(a.scripted?'scripted (not AI)':a.providerKind+' '+a.model)+'\n'+a.text).join('\n\n')+'\nOnly the exact selected public answer text and fixed synthesis instruction are provided; no agenda, memory, files, private reasoning or tools. A local daemon may relay data externally; actual processing and costs are unknown. No verified consensus or action. One call, 256 requested output tokens, 30 seconds. Approval only creates a five-second still-mounted dispatch receipt.',
      buttons:['Cancel','Authorize this local suggestion'],defaultId:0,cancelId:0,noLink:true}));
    return choice?.response===1;
  };
}
module.exports={createCouncilNativeConsent,createCouncilExternalConsent,createCouncilSynthesisConsent};
