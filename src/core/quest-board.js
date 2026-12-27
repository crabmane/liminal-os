'use strict';
/**
 * Quest proposal board. This unmounted helper has no authenticated Harness
 * evidence source. Caller assertions may be retained as labelled reports, but
 * cannot complete a quest, defeat a boss, award progression or grant access.
 */
const {fields,string,time}=require('./scout-report-data');
const LIMITS=Object.freeze({quests:128,reports:256,title:256,kind:64,subject:128,ref:128});
const REPORTED='caller-reported-unverified';
function createQuestBoard(){
  const quests=new Map();let seq=0,reportCount=0,backlog=null;
  const view=q=>structuredClone(q);
  function addQuest(input={}){
    const d=fields(input,['title','eventKind','subject']);
    const title=string(d.title,'addQuest: title',LIMITS.title), eventKind=string(d.eventKind,'addQuest: eventKind',LIMITS.kind);
    const subject=d.subject===undefined?null:string(d.subject,'addQuest: subject',LIMITS.subject);
    if(quests.size>=LIMITS.quests)throw new RangeError('Quest limit reached');
    const q={id:`quest-${++seq}`,title,eventKind,subject,status:'open',evidence:null,reportedEvidence:[]};
    quests.set(q.id,q);return view(q);
  }
  function recordEvent(input={}){
    const d=fields(input,['kind','subject','reported','verified','at','ref']);
    const kind=string(d.kind,'recordEvent: kind',LIMITS.kind);
    const subject=d.subject===undefined||d.subject===null?null:string(d.subject,'recordEvent: subject',LIMITS.subject);
    const ref=d.ref===undefined||d.ref===null?null:string(d.ref,'recordEvent: ref',LIMITS.ref);
    const at=time(d.at);
    if(d.verified!==undefined&&d.reported!==undefined)throw new TypeError('Choose one caller report flag, not both');
    const reportedFlag=d.reported===undefined?d.verified:d.reported;
    if(reportedFlag!==undefined&&typeof reportedFlag!=='boolean')throw new TypeError('Expected a boolean caller report flag, not proof');
    // Prefer reported:true. Legacy verified:true only opts into a manual report.
    if(reportedFlag!==true)return {completed:[],reported:[],ignored:'No caller report supplied'};
    const matches=[...quests.values()].filter(q=>q.eventKind===kind&&(q.subject===null||q.subject===subject));
    if(reportCount+matches.length>LIMITS.reports)throw new RangeError('Quest report limit reached');
    const reported=[];
    for(const q of matches){
      q.reportedEvidence.push({kind,subject,at,ref,verification:REPORTED});reportCount++;
      reported.push(view(q));
    }
    return {completed:[],reported,ignored:matches.length?null:'No matching quest'};
  }
  function setBacklog(count){
    if(count===null||count===undefined){backlog=null;return boss();}
    if(!Number.isSafeInteger(count)||count<0)throw new TypeError('setBacklog: count must be a non-negative integer or null (unknown)');
    backlog=count;return boss();
  }
  function boss(){
    return {hp:null,state:'unknown',reportedHp:backlog,backlogVerification:backlog===null?null:REPORTED,
      openQuests:quests.size};
  }
  function list(){return [...quests.values()].map(view);}
  return {addQuest,recordEvent,setBacklog,boss,list};
}
module.exports={createQuestBoard,LIMITS};
