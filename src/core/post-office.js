'use strict';
/**
 * Post Office — bounded, local report-only notification topics. No send or
 * network I/O. A caller can report delivery/failure, not authenticate it.
 * Each terminal report is immutable; identical replay is idempotent.
 */
const {fields,string,time}=require('./scout-report-data');
const LIMITS=Object.freeze({topics:32,subscribersPerTopic:32,messages:128,receipts:2048,name:128,body:2000});
function createPostOffice(){
  const topics=new Map(); let seq=0, messageCount=0, receiptCount=0;
  const name=(value,label)=>string(value,label,LIMITS.name);
  function newTopic(){return {subscribers:new Set(),messages:[]};}
  function canCreate(){if(topics.size>=LIMITS.topics)throw new RangeError('Topic limit reached');}
  function subscribe(topicName,who){
    const key=name(topicName,'topic'), person=name(who,'subscriber');
    let t=topics.get(key);
    if(t?.subscribers.has(person))return subscribers(key);
    if(t&&t.subscribers.size>=LIMITS.subscribersPerTopic)throw new RangeError('Subscriber limit reached');
    if(!t){canCreate();t=newTopic();topics.set(key,t);}
    t.subscribers.add(person);return subscribers(key);
  }
  function unsubscribe(topicName,who){
    const key=name(topicName,'topic'), person=name(who,'subscriber');
    topics.get(key)?.subscribers.delete(person);return subscribers(key);
  }
  function subscribers(topicName){return [...(topics.get(name(topicName,'topic'))?.subscribers??[])];}
  function publish(topicName,input={}){
    const key=name(topicName,'topic'), data=fields(input,['body','at']);
    const body=string(data.body,'publish: body',LIMITS.body,true), at=time(data.at);
    let t=topics.get(key);
    if(messageCount>=LIMITS.messages)throw new RangeError('Message limit reached');
    if(receiptCount+(t?.subscribers.size??0)>LIMITS.receipts)throw new RangeError('Receipt limit reached');
    if(!t)canCreate();
    const receipts=[...(t?.subscribers??[])].map(who=>({who,status:'queued'}));
    // Every refusal above precedes allocation, sequence and count changes.
    if(!t){t=newTopic();topics.set(key,t);}
    const m={id:`msg-${++seq}`,topic:key,body,at,receipts};
    t.messages.push(m);messageCount++;receiptCount+=receipts.length;
    return structuredClone(m);
  }
  function confirm(topicName,messageId,who,ok){
    const key=name(topicName,'topic'), id=name(messageId,'message ID'), person=name(who,'subscriber');
    if(ok!==true&&ok!==false)throw new TypeError('confirm: ok must be true or false (caller report only)');
    const m=topics.get(key)?.messages.find(x=>x.id===id);
    if(!m)throw new Error('No such message');
    const r=m.receipts.find(x=>x.who===person);
    if(!r)throw new Error('Recipient was not a subscriber when the message was published');
    const status=ok?'reported-delivered':'reported-failed';
    if(r.status!=='queued'&&r.status!==status)throw new Error('Receipt already has a terminal report');
    r.status=status;return structuredClone(m);
  }
  function inbox(topicName){return (topics.get(name(topicName,'topic'))?.messages??[]).map(m=>structuredClone(m));}
  function summary(topicName){
    const key=name(topicName,'topic'), t=topics.get(key), msgs=t?.messages??[], all=msgs.flatMap(m=>m.receipts);
    return {topic:key,messages:msgs.length,subscribers:t?.subscribers.size??0,
      queued:all.filter(r=>r.status==='queued').length,
      reportedDelivered:all.filter(r=>r.status==='reported-delivered').length,
      reportedFailed:all.filter(r=>r.status==='reported-failed').length,
      deliveryVerified:false};
  }
  return {subscribe,unsubscribe,subscribers,publish,confirm,inbox,summary};
}
module.exports={createPostOffice,LIMITS};
