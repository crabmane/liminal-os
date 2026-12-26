'use strict';
// Main-only guard for independently authorized providers sharing one native
// dialog lane. The cross-provider predicate must be side-effect-free.
const fail=()=>Error('The local Broadcast scope or cleanup state changed.');
const ref=x=>!!x&&(typeof x==='object'||typeof x==='function');
const valid=s=>s&&typeof s.organizationId==='string'&&typeof s.worldId==='string'&&ref(s.owner)&&ref(s.instance);
const same=(a,b)=>valid(a)&&valid(b)&&a.organizationId===b.organizationId&&a.worldId===b.worldId&&a.owner===b.owner&&a.instance===b.instance;
function createBroadcastConsentGuard({scope,blocked}){
  if(typeof scope!=='function'||typeof blocked!=='function')throw fail();
  let dialogOpen=false;
  function actual(){try{const s=scope();return valid(s)?{...s}:null;}catch{return null;}}
  function allowed(provider,expected){
    if(!['twitch','youtube','kick','obs','advisory'].includes(provider)||!same(expected,actual()))return false;
    try{return blocked(provider)===false;}catch{return false;}
  }
  function canProceed(provider){const s=actual();return !!s&&allowed(provider,s);}
  async function dialog(provider,invoke){
    const s=actual();if(!s||!allowed(provider,s))return null;
    if(dialogOpen)throw Error('A Broadcast authorization dialog is already open.');
    dialogOpen=true;
    try{const result=await invoke(s.owner);return allowed(provider,s)?result:null;}
    finally{dialogOpen=false;}
  }
  async function open(provider,invoke){
    const s=actual();if(!s||!allowed(provider,s))throw fail();
    const result=await invoke(s.owner);
    if(!allowed(provider,s))throw fail();
    return result;
  }
  return Object.freeze({canProceed,dialog,open});
}
module.exports={createBroadcastConsentGuard};
