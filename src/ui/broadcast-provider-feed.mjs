// One provider-local transient list. No shared records, cross-provider sort,
// export, derived data or analytics. Callers pass already validated text only.
export function createProviderFeed(platform,history,node,limit=50){
  if(!['Twitch','YouTube','Kick'].includes(platform))throw Error('Unknown provider.');
  let rows=[];
  function clear(){rows=[];history.replaceChildren();}
  function append(events){
    rows.push(...events.map(e=>({text:e.text,receivedAtMs:e.receivedAtMs})));
    rows.sort((a,b)=>a.receivedAtMs-b.receivedAtMs);
    rows=rows.slice(-limit);
    history.replaceChildren(...rows.map(e=>node('li',platform+' · '+new Date(e.receivedAtMs).toISOString()+' — '+e.text)));
  }
  return Object.freeze({clear,append});
}
