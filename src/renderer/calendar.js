// Calendar layout helpers for the console, in the user's local time. The events come from the kernel.

// Six Monday-first weeks covering the month. Days are built from date parts, so DST changes don't shift them.
export function monthGrid(year, month) {
  const back = (new Date(year, month, 1).getDay() + 6) % 7;
  const days = Array.from({ length: 42 }, (_, i) => new Date(year, month, 1 - back + i));
  return { days, from: days[0].getTime(), to: new Date(year, month, 1 - back + 42).getTime() };
}

export const dayKey = (t) => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };

// Visible events grouped by local day, in time order. hidden: categories switched off.
export function byDay(events, hidden = new Set()) {
  const out = new Map();
  for (const e of events) {
    if (hidden.has(e.kind)) continue;
    const k = dayKey(e.at);
    if (!out.has(k)) out.set(k, []);
    out.get(k).push(e);
  }
  return out;
}

// The Monday-first week containing the date, and the single day: same shape as monthGrid.
export function weekGrid(date) {
  const d = new Date(date), back = (d.getDay() + 6) % 7;
  const days = Array.from({ length: 7 }, (_, i) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - back + i));
  return { days, from: days[0].getTime(), to: new Date(d.getFullYear(), d.getMonth(), d.getDate() - back + 7).getTime() };
}
export function dayGrid(date) {
  const d = new Date(date), start = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  return { days: [start], from: start.getTime(), to: new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime() };
}

// Moves the cursor by one view's length: a month, a week or a day. Agenda moves like Month.
export function step(view, date, n) {
  const d = new Date(date);
  if (view === 'Week') return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7 * n);
  if (view === 'Day') return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  return new Date(d.getFullYear(), d.getMonth() + n, 1);
}

// All-day items (weather, alerts) first, then by time.
export const dayOrder = (list) => [...list].sort((a, b) => (b.allDay ? 1 : 0) - (a.allDay ? 1 : 0) || a.at - b.at);
