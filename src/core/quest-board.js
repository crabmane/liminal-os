'use strict';
/**
 * Verified Quest Board & Party Boss.
 * Honest-state rules: a quest completes only when a verified event matching
 * its declared event kind (and optional subject) is recorded — there is no
 * manual "complete" button in this module. Boss HP is the real remaining
 * backlog count supplied by the caller; an unknown backlog is HP null,
 * never zero (zero would falsely claim the boss is dead).
 */
function reqStr(v,f){if(typeof v!=='string'||v.trim()==='')throw new TypeError(`${f} must be a non-empty string`);return v;}
function createQuestBoard(){
  const quests=new Map(); let seq=0; let backlog=null; // null = unknown
  const view=q=>({...q,evidence:q.evidence?{...q.evidence}:null});
  function addQuest(input={}){
    const title=reqStr(input.title,'addQuest: title');
    const eventKind=reqStr(input.eventKind,'addQuest: eventKind');
    const subject=input.subject===undefined?null:reqStr(input.subject,'addQuest: subject');
    const q={id:`quest-${++seq}`,title,eventKind,subject,status:'open',evidence:null};
    quests.set(q.id,q); return view(q);
  }
  function recordEvent(event={}){
    const kind=reqStr(event.kind,'recordEvent: kind');
    if(event.verified!==true)return {completed:[],ignored:'unverified events never complete quests'};
    const completed=[];
    for(const q of quests.values()){
      if(q.status!=='open'||q.eventKind!==kind)continue;
      if(q.subject!==null&&event.subject!==q.subject)continue;
      q.status='complete';
      q.evidence={kind,subject:event.subject??null,at:event.at??null,ref:event.ref??null};
      completed.push(view(q));
    }
    return {completed,ignored:null};
  }
  function setBacklog(count){
    if(count===null||count===undefined){backlog=null;return boss();}
    if(!Number.isSafeInteger(count)||count<0)throw new TypeError('setBacklog: count must be a non-negative integer or null (unknown)');
    backlog=count; return boss();
  }
  function boss(){
    return {hp:backlog,state:backlog===null?'unknown':backlog===0?'defeated':'standing',
      openQuests:[...quests.values()].filter(q=>q.status==='open').length};
  }
  function list(){return [...quests.values()].map(view);}
  return {addQuest,recordEvent,setBacklog,boss,list};
}
module.exports={createQuestBoard};
