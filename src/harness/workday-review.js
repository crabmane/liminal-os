'use strict';
// A manual read-only quick action, not a scheduler, task signal, macro runner,
// or availability prediction. One bounded current-world SQLite snapshot.
const {approvalSnapshot}=require('./approval-attention');
const {readCalendar}=require('./calendar');
const {dayWindow,appointmentProjection}=require('../core/daily-agenda-model.mjs');
const FORMAT='liminal-workday-review/1',LIMIT=1000,STATUSES=Object.freeze(['queued','running','approval','waiting','failed']);
const group=count=>({status:'recorded',count,reason:null});
const unavailable=reason=>({status:'unavailable',count:null,reason});
const time=n=>Number.isSafeInteger(n)&&n>=0&&n<=8640000000000000;
function workdayReview(h,day){
 const window=dayWindow(day);
 if(!h?.db?.isOpen||h.db.isTransaction)throw Error('The workday review is unavailable.');
 h.db.exec('BEGIN');
 try{
  // Bound each count at 1,001 matching rows. No task names, bodies,
  // provider settings, histories, job arguments or result fields loaded.
  const tasks=Object.fromEntries(STATUSES.map(status=>{
   const r=h.get('SELECT COUNT(*) n FROM (SELECT 1 FROM tasks WHERE status=? LIMIT ?)',status,LIMIT+1);
   if(!Number.isSafeInteger(r?.n)||r.n<0||r.n>LIMIT+1)throw Error('The workday review is unavailable.');
   return [status,r.n>LIMIT?unavailable('record-limit'):group(r.n)];
  }));
  // Use the same timestamp validation and exact queue predicates as the
  // dedicated approval inbox. Return only counts, not even timestamps.
  const {tools,workflows}=approvalSnapshot(h),approvals=Object.fromEntries(Object.entries({tools,workflows}).map(([key,g])=>[key,{status:g.status,count:g.count,reason:g.reason}]));
  // Calendar is the existing bounded canonical settings record. The
  // same daily-agenda projection checks intersecting appointments;
  // no calendar text, ID, appointment times or availability returned.
  let appointments;
  try{
   const calendar=readCalendar(h,{strict:true});
   const included=calendar.events.filter(e=>e.start<window.end&&e.end>window.start);
   for(const e of included)if(!appointmentProjection(e,window))throw Error();
   appointments=group(included.length);
  }catch{appointments=unavailable('invalid-calendar');}
  const after=dayWindow(day),takenAt=Date.now();
  if(Object.keys(window).some(k=>window[k]!==after[k])||!time(takenAt))throw Error('The workday review is unavailable.');
  h.db.exec('COMMIT');
  return {format:FORMAT,window,takenAt,tasks,approvals,appointments};
 }catch(e){try{h.db.exec('ROLLBACK');}catch{}throw e;}
}
module.exports={workdayReview,FORMAT,STATUSES,LIMIT};
