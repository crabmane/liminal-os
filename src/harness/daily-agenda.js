'use strict';
// Explicit selected-world read over the existing bounded local calendar.
const {readCalendar}=require('./calendar');
const {FORMAT,dayWindow,appointmentProjection,sortedAppointments,coverage}=require('../core/daily-agenda-model.mjs');
function dailyAgenda(h,day){
 const w=dayWindow(day);
 if(!h?.db?.isOpen||h.db.isTransaction)throw Error('The daily agenda is unavailable.');
 h.db.exec('BEGIN');
 try{
  const cal=readCalendar(h,{strict:true});
  const a=sortedAppointments(cal.events.filter(e=>e.start<w.end&&e.end>w.start).map(e=>appointmentProjection(e,w)));
  const result={format:FORMAT,window:w,revision:cal.revision,appointments:a,...coverage(a,w)};
  const after=dayWindow(day);if(Object.keys(w).some(k=>w[k]!==after[k]))throw Error('System time zone changed. Reopen the daily agenda.');
  h.db.exec('COMMIT');return result;
 }catch(e){try{h.db.exec('ROLLBACK');}catch{}throw e;}
}
module.exports={dailyAgenda};
