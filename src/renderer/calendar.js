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
