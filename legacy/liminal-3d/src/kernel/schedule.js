// Recurring schedules (spec §2972, §3741): always real system time, never the world clock.
// Instants are stored in UTC; the intended IANA zone is kept so "09:00 daily" stays 09:00 local
// across daylight-saving changes. A local time that does not exist (spring-forward gap) runs at
// the first instant after it; an ambiguous one (fall-back) runs once.
const EVERY = ['day', 'week', 'hours'];
const HOUR = 3600e3;

function partsIn(tz, t) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const p = Object.fromEntries(f.formatToParts(t).map((x) => [x.type, x.value]));
  return { y: +p.year, m: +p.month - 1, d: +p.day, h: +p.hour, mi: +p.minute, s: +p.second };
}

// Minutes the zone is ahead of UTC at instant t.
function offsetMinutes(tz, t) {
  const p = partsIn(tz, t);
  return (Date.UTC(p.y, p.m, p.d, p.h, p.mi, p.s) - Math.floor(t / 1000) * 1000) / 60000;
}

// The UTC instant of a wall-clock time in tz (month 0-based; day may overflow, Date.UTC normalises it).
function localToUtc(y, m, d, h, mi, tz) {
  const guess = Date.UTC(y, m, d, h, mi);
  let t = guess - offsetMinutes(tz, guess) * 60000;
  t = guess - offsetMinutes(tz, t) * 60000; // second pass: the offset at the answer, not the guess
  return t;
}

function validZone(tz) {
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; }
}

// { every: 'day'|'week'|'hours', at: 'HH:MM', weekday: 0-6 (Sunday 0), hours: 1-168, tz } -> normalised, or throws.
function validateSchedule(s) {
  if (s == null) return null;
  if (typeof s !== 'object' || !EVERY.includes(s.every)) throw new Error('Repeat must be daily, weekly or every N hours.');
  if (s.every === 'hours') {
    if (!Number.isInteger(s.hours) || s.hours < 1 || s.hours > 168) throw new Error('Repeat every 1–168 hours.');
    return { every: 'hours', hours: s.hours };
  }
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(s.at ?? ''));
  if (!m) throw new Error('Repeat time must be HH:MM (24-hour).');
  if (!validZone(s.tz)) throw new Error(`Unknown time zone: ${s.tz}`);
  const out = { every: s.every, at: s.at, tz: s.tz };
  if (s.every === 'week') {
    if (!Number.isInteger(s.weekday) || s.weekday < 0 || s.weekday > 6) throw new Error('Pick a weekday for a weekly repeat.');
    out.weekday = s.weekday;
  }
  return out;
}

// The first run strictly after `after` (epoch ms).
function nextRun(s, after) {
  if (s.every === 'hours') return after + s.hours * HOUR;
  const [h, mi] = s.at.split(':').map(Number);
  const today = partsIn(s.tz, after);
  const weekdayToday = new Date(Date.UTC(today.y, today.m, today.d)).getUTCDay();
  let add = s.every === 'week' ? (s.weekday - weekdayToday + 7) % 7 : 0;
  for (let i = 0; i < 3; i++) {
    const t = localToUtc(today.y, today.m, today.d + add, h, mi, s.tz);
    if (t > after) return t;
    add += s.every === 'week' ? 7 : 1;
  }
  throw new Error('Could not compute the next run.'); // unreachable for valid input
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
function describeSchedule(s) {
  if (!s) return '';
  if (s.every === 'hours') return `every ${s.hours} hour${s.hours === 1 ? '' : 's'}`;
  return `${s.every === 'week' ? `every ${WEEKDAYS[s.weekday]}` : 'daily'} at ${s.at} (${s.tz})`;
}

module.exports = { validateSchedule, nextRun, describeSchedule, localToUtc, offsetMinutes };
