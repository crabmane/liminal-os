'use strict';
// Separate local owner consent; no renderer text or viewer identifiers.
const {COMMANDS}=require('../core/curtain-chat-gate');
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(x);
const numeric=x=>typeof x==='string'&&/^[1-9]\d{0,24}$/.test(x);
function createCommunityNativeConsent({guard,dialog}={}){
  if(typeof guard?.dialog!=='function'||typeof dialog?.showMessageBox!=='function')throw Error('Local review consent unavailable.');
  return async selected=>{
    if(!selected||!id(selected.organizationId)||!id(selected.worldId)||!numeric(selected.broadcasterId)||!numeric(selected.readAsUserId)||!Array.isArray(selected.allow)||selected.allow.length<1||selected.allow.length>3||selected.allow.some(c=>typeof c!=='string'||!Object.hasOwn(COMMANDS,c))||new Set(selected.allow).size!==selected.allow.length)return false;
    const choice=await guard.dialog('twitch',owner=>dialog.showMessageBox(owner,{type:'question',title:'Enable local Twitch cosmetic review?',
      message:'Allow exact selected viewer commands to propose temporary local preview effects for your approval?',
      detail:'Organization: '+selected.organizationId+'\nWorld: '+selected.worldId+'\nBroadcaster ID: '+selected.broadcasterId+'\nRead-as user ID: '+selected.readAsUserId+'\nSelected commands: '+selected.allow.join(', ')+'\nOnly new messages from this exact already authorized Twitch session, when you manually read buffered messages, may make a proposal. Nothing runs without your separate approval. Effects are contained in the local Station preview. A separate owner click can display an approved transient cosmetic on this local mall map only, without changing world state or stream output. Review expires in 15 minutes; no posting, models, tools, permissions, extra polling or storage. Stop clears all proposals and effects.',
      buttons:['Cancel','Enable local review'],defaultId:0,cancelId:0,noLink:true}));
    return choice?.response===1;
  };
}
module.exports={createCommunityNativeConsent};
