'use strict';
// Native-only dialog seam; no credentials or local address returned to IPC.
function validSelected(s,forwarding){
  const keys=forwarding?['broadcasterId','channelSlug','routeId','localUrl']:['broadcasterId','channelSlug','routeId'];
  if(!s||typeof s!=='object'||!Object.getPrototypeOf(s)||Object.getPrototypeOf(s)!==Object.prototype||Reflect.ownKeys(s).length!==keys.length||keys.some(k=>!Object.hasOwn(Object.getOwnPropertyDescriptor(s,k)??{},'value'))||
    typeof s.broadcasterId!=='string'||!/^[1-9]\d{0,15}$/.test(s.broadcasterId)||!Number.isSafeInteger(Number(s.broadcasterId))||
    typeof s.channelSlug!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(s.channelSlug)||typeof s.routeId!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(s.routeId))return false;
  if(!forwarding)return true;
  const m=typeof s.localUrl==='string'&&/^http:\/\/127\.0\.0\.1:([1-9]\d{0,4})\/kick\/([A-Za-z0-9][A-Za-z0-9_-]{0,63})$/.exec(s.localUrl);
  return !!m&&m[0]===s.localUrl&&Number(m[1])<=65535&&m[2]===s.routeId;
}
function createKickNativeConsent({guard,dialog}){
  if(!guard||typeof guard.dialog!=='function'||!dialog||typeof dialog.showMessageBox!=='function'||typeof dialog.showOpenDialog!=='function')throw Error('Kick native consent unavailable.');
  return Object.freeze({
  confirmPrepare:async selected=>{
    if(!validSelected(selected,false))return false;
    const choice=await guard.dialog('kick',owner=>dialog.showMessageBox(owner,{type:'question',title:'Prepare read-only Kick relay',
      message:'Choose your registered Kick app configuration and prepare an inactive local relay?',
      detail:'Broadcaster ID: '+selected.broadcasterId+'\nChannel slug: '+selected.channelSlug+'\nLocal route: '+selected.routeId+'\nYour selected private local JSON supplies app client credentials. Official Kick app-token/introspection and public verification-key requests run only after this approval and a valid file. An inactive temporary IPv4 loopback listener rejects all events; no public endpoint or subscription is created at this stage. No browser, publishing, tools, commands, saved credentials or chat history. Twitch and YouTube must be stopped before this separate Kick view.',
      buttons:['Cancel','Choose local registered app configuration'],defaultId:0,cancelId:0,noLink:true}));
    return choice?.response===1;
  },
  selectConfig:async()=>{
    const choice=await guard.dialog('kick',owner=>dialog.showOpenDialog(owner,{title:'Choose your private registered Kick app JSON',properties:['openFile'],filters:[{name:'Registered Kick app configuration',extensions:['json']}]}));
    return !choice||choice.canceled||!Array.isArray(choice.filePaths)||choice.filePaths.length!==1?null:choice.filePaths[0];
  },
  confirmForwarding:async selected=>{
    if(!validSelected(selected,true))return {forwardingConfirmed:false,cleanupApproved:false};
    const choice=await guard.dialog('kick',owner=>dialog.showMessageBox(owner,{type:'question',title:'Confirm authorized Kick forwarding and cleanup',
      message:'Have you already authorized and configured your registered public HTTPS webhook to forward to this exact local route?',
      detail:'Private local address: '+selected.localUrl+'\nSelected broadcaster: '+selected.broadcasterId+' ('+selected.channelSlug+')\nThis address is loopback only. LIMINAL OS does not create a public endpoint, tunnel, proxy or verify reachability. Cancel unless your separately authorized existing forwarding is ready. Approving requests one exact read-only chat event subscription and authorizes one exact same-token owned subscription cleanup on stop or expiry. If outcome is uncertain, manual review may be required; no automatic retry or guessed delete. No posting, commands, AI or history storage.',
      buttons:['Cancel','Confirm forwarding and approve subscription + exact cleanup'],defaultId:0,cancelId:0,noLink:true}));
    return {forwardingConfirmed:choice?.response===1,cleanupApproved:choice?.response===1};
  }
});
}
module.exports={createKickNativeConsent};
