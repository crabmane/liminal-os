'use strict';
/**
 * Focus Cave — body-doubling sessions with a declared goal.
 * Honest-state rules: a session is 'witnessed' only when a witness actually
 * checked in during it; finishing requires an explicit check-out saying
 * whether the goal was met — silence is 'abandoned/unknown', never success.
 * Elapsed time comes only from injected clocks.
 */
function reqStr(v,f){if(typeof v!=='string'||v.trim()==='')throw new TypeError(`${f} must be a non-empty string`);return v;}
function reqNow(now,f){const ms=typeof now==='function'?now():now;if(typeof ms!=='number'||!Number.isFinite(ms))throw new TypeError(`${f}: an injected clock (ms) is required; time is never fabricated`);return ms;}
function createFocusCave(options={}){
  const clock=options.now; const sessions=new Map(); const observations=new Map(); let seq=0;
  const view=s=>({...s,checkIns:s.checkIns.map(c=>({...c})),witnesses:[...s.witnesses],
    witnessed:s.witnesses.size>0,
    durationMs:s.endedAt===null?null:s.endedAt-s.startedAt});
  function start(input={}){
    const goal=reqStr(input.goal,'start: goal'); const host=reqStr(input.host,'start: host');
    const startedAt=reqNow(input.now!==undefined?input.now:clock,'start');
    const s={id:`cave-${++seq}`,goal,host,startedAt,endedAt:null,outcome:null,checkIns:[],witnesses:new Set()};
    sessions.set(s.id,s); return view(s);
  }
  function get(id){const s=typeof id==='string'?sessions.get(id):null;if(!s)throw new Error('no such focus session');return s;}
  // An injected synchronous clock (or accessor) may reenter this same session.
  // Refuse both observations, even if its callback catches the inner refusal.
  function observe(id,work){
    const s=get(id);
    const pending=observations.get(id);
    if(pending){pending.conflicted=true;throw new Error('session observation already in progress');}
    if(s.endedAt!==null)throw new Error('session already ended');
    const ticket={conflicted:false};observations.set(id,ticket);
    const current=()=>{if(ticket.conflicted)throw new Error('session observation already in progress');};
    try{return work(s,current);}finally{observations.delete(id);}
  }
  function checkIn(id,input={}){
    return observe(id,(s,current)=>{
      const who=reqStr(input.who,'checkIn: who');
      const now=input.now, at=reqNow(now!==undefined?now:clock,'checkIn');
      if(at<s.startedAt)throw new RangeError('checkIn: time is before session start');
      if(!Number.isFinite(at-s.startedAt))throw new RangeError('checkIn: duration is outside the finite range');
      const note=input.note, text=typeof note==='string'?note.slice(0,280):null;
      current();
      s.checkIns.push({who,at,note:text});
      if(who!==s.host)s.witnesses.add(who);
      return view(s);
    });
  }
  function end(id,input={}){
    return observe(id,(s,current)=>{
      const goalMet=input.goalMet;
      if(goalMet!==true&&goalMet!==false&&goalMet!==null&&goalMet!==undefined)
        throw new TypeError('end: goalMet must be true, false, or null (unknown)');
      // Validate the entire closing observation before changing the session.
      const now=input.now, endedAt=reqNow(now!==undefined?now:clock,'end');
      if(endedAt<s.startedAt)throw new RangeError('end: time is before session start');
      if(s.checkIns.some(c=>c.at>endedAt))throw new RangeError('end: time is before a recorded check-in');
      if(!Number.isFinite(endedAt-s.startedAt))throw new RangeError('end: duration is outside the finite range');
      current();
      s.endedAt=endedAt;
      s.outcome=goalMet===true?'goal-met':goalMet===false?'goal-not-met':'unknown';
      return view(s);
    });
  }
  function list(){return [...sessions.values()].map(view);}
  function summary(){
    const all=list();
    return {total:all.length,active:all.filter(s=>s.endedAt===null).length,
      goalMet:all.filter(s=>s.outcome==='goal-met').length,
      goalNotMet:all.filter(s=>s.outcome==='goal-not-met').length,
      unknownOutcome:all.filter(s=>s.outcome==='unknown').length,
      witnessed:all.filter(s=>s.witnessed).length};
  }
  return {start,checkIn,end,list,summary};
}
module.exports={createFocusCave};
