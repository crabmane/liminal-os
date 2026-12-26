'use strict';
// Only the native clipboard receives the capability, synchronously after the
// separately approved native dialog. Never return a URL or OS error detail.
function createObsNativeConsent({guard,dialog,clipboard}={}){
 if(typeof guard?.dialog!=='function'||typeof guard?.canProceed!=='function'||typeof dialog?.showMessageBox!=='function'||typeof clipboard?.writeText!=='function')throw Error('Native overlay controls unavailable.');
 const labels={twitch:'Twitch',youtube:'YouTube',kick:'Kick'};
 const detail=selected=>selected.providers.map(k=>labels[k]).join(', ');
 return {
   confirmStart:async selected=>{
     const choice=await guard.dialog('obs',owner=>dialog.showMessageBox(owner,{type:'question',title:'Start local OBS Browser Source',
       message:'Allow a temporary local-only display of selected reader connection states?',
       detail:'Selected providers: '+detail(selected)+'. Only connected, unknown or disconnected local reader status is shown, not actual channel broadcast status. No chat text, identities, projects, credentials or metrics. A private localhost URL is created and expires when stopped or after one hour. Starting does not copy the URL, open OBS or publish a stream.',
       buttons:['Cancel','Start local overlay'],defaultId:0,cancelId:0,noLink:true}));
     return choice?.response===1;
   },
   confirmReveal:async selected=>{
     const choice=await guard.dialog('obs',owner=>dialog.showMessageBox(owner,{type:'question',title:'Copy private local OBS URL',
       message:'Copy the current temporary localhost capability to your system clipboard?',
       detail:'Selected providers: '+detail(selected)+'. Any local app with this URL can see these connection labels. Keep it private: clipboard history or synchronization may retain it. Paste only into an authorized local OBS Browser Source. This does not open OBS, publish or share anything. Stopping invalidates the URL; remove the source and review output before broadcasting.',
       buttons:['Cancel','Copy local URL'],defaultId:0,cancelId:0,noLink:true}));
     return choice?.response===1;
   },
   reveal:takeUrl=>{
     if(!guard.canProceed('obs'))throw Error('Overlay scope changed.');
     // Synchronous native operation. takeUrl checks current owner/world/source
     // and is revoked on callback return; never cache or asynchronously reveal.
     clipboard.writeText(takeUrl());return true;
   }
 };
}
module.exports={createObsNativeConsent};
