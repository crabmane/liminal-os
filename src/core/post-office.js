'use strict';
/**
 * Post Office — local notification topics with delivery receipts.
 * Honest-state rules: this module performs no network I/O. A message is
 * 'queued' until the caller's transport confirms delivery per subscriber;
 * queued is never reported as delivered, and a failed confirmation is
 * recorded as 'failed', not retried silently or hidden.
 */
function reqStr(v,f){if(typeof v!=='string'||v.trim()==='')throw new TypeError(`${f} must be a non-empty string`);return v;}
function createPostOffice(){
  const topics=new Map(); let seq=0;
  function topic(name){reqStr(name,'topic');if(!topics.has(name))topics.set(name,{subscribers:new Set(),messages:[]});return topics.get(name);}
  function subscribe(name,who){topic(name).subscribers.add(reqStr(who,'subscribe: who'));return subscribers(name);}
  function unsubscribe(name,who){topic(name).subscribers.delete(who);return subscribers(name);}
  function subscribers(name){return [...topic(name).subscribers];}
  function publish(name,input={}){
    const t=topic(name);
    const body=reqStr(input.body,'publish: body').slice(0,2000);
    const m={id:`msg-${++seq}`,topic:name,body,at:typeof input.at==='number'?input.at:null,
      receipts:[...t.subscribers].map(who=>({who,status:'queued'}))};
    t.messages.push(m); return structuredClone(m);
  }
  function confirm(name,messageId,who,ok){
    const m=topic(name).messages.find(x=>x.id===messageId);
    if(!m)throw new Error(`no such message ${messageId} on ${name}`);
    const r=m.receipts.find(x=>x.who===who);
    if(!r)throw new Error(`${who} was not a subscriber when ${messageId} was published`);
    if(ok!==true&&ok!==false)throw new TypeError('confirm: ok must be true (delivered) or false (failed)');
    r.status=ok?'delivered':'failed'; return structuredClone(m);
  }
  function inbox(name){return topic(name).messages.map(m=>structuredClone(m));}
  function summary(name){
    const msgs=topic(name).messages; const all=msgs.flatMap(m=>m.receipts);
    return {topic:name,messages:msgs.length,subscribers:topic(name).subscribers.size,
      queued:all.filter(r=>r.status==='queued').length,
      delivered:all.filter(r=>r.status==='delivered').length,
      failed:all.filter(r=>r.status==='failed').length};
  }
  return {subscribe,unsubscribe,subscribers,publish,confirm,inbox,summary};
}
module.exports={createPostOffice};
