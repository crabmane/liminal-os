'use strict';
// The window's four profile actions. The display and city choices are read and saved through the
// main process's own checked doors, which are injected, so tests need no Electron.
const { PROFILES, LABELS, VALUE_LABELS, profileOf, recommend, loadTasks, saveTasks } = require('../core/profiles');

const said = (k, v) => (v === true ? 'on' : v === false ? 'off' : VALUE_LABELS[k]?.[v] ?? String(v));

function profileActions({ dir, lowPower = false, safe = () => false, facts, display, city, setConcurrency }) {
  let before = null, readings = null; // the one undo lasts as long as the app runs
  const tasks = () => loadTasks(dir).tasks;
  const now = () => ({ display: display.get(), city: city.get(), tasks: tasks() });
  // Writes one set of changes to the three files. If one fails, what was written is put back.
  function write(change) {
    const was = now(), done = [];
    const pick = (from, keys) => Object.fromEntries(Object.keys(keys).map((k) => [k, from[k]]));
    const steps = [
      change.tasks !== undefined && [() => { saveTasks(dir, change.tasks); setConcurrency(change.tasks); }, () => { saveTasks(dir, was.tasks); setConcurrency(was.tasks); }],
      change.display && [() => display.set(change.display), () => display.set(pick(was.display, change.display))],
      change.city && [() => city.set(change.city), () => city.set(pick(was.city, change.city))],
    ].filter(Boolean);
    try { for (const [go, back] of steps) { go(); done.push(back); } }
    catch (e) { for (const back of done) back(); throw e; }
  }
  // Only what differs: the new values, the old ones for undo, and each change in words.
  function difference(want) {
    const have = now(), next = {}, old = {}, changed = [];
    const one = (k, from, to, into, keep) => { if (from === to) return; into[k] = to; keep[k] = from; changed.push(`${LABELS[k]}: ${said(k, from)} to ${said(k, to)}`); };
    for (const part of ['display', 'city']) {
      const into = {}, keep = {};
      for (const [k, v] of Object.entries(want[part] ?? {})) one(k, have[part][k], v, into, keep);
      if (Object.keys(into).length) { next[part] = into; old[part] = keep; }
    }
    if (want.tasks !== undefined) one('tasks', have.tasks, want.tasks, next, old);
    return { next, old, changed };
  }
  async function view() {
    readings ??= Promise.resolve().then(facts).then((f) => recommend({ ...f, lowPower }));
    let recommendation = null;
    try { recommendation = await readings; } catch { readings = null; } // not read: say nothing rather than guess
    const { damaged } = loadTasks(dir);
    return { profiles: PROFILES.map(({ id, name, line }) => ({ id, name, line })), current: profileOf(now()), recommendation, tasks: tasks(), damaged, undo: !!before, lowPower };
  }
  function applyProfile(id) {
    const profile = PROFILES.find((p) => p.id === id);
    if (!profile) throw Error('Choose a profile from the list.');
    if (!profile.display) throw Error('Headless has no window settings. Run “npm run harness -- run --watch” in a terminal.');
    if (lowPower) throw Error('A low-power session keeps its own settings. Start the app normally to use a profile.');
    // Safe mode refuses a graphics choice at City Hall, so a profile does not make one either.
    const { preset, ...city } = profile.city;
    const { next, old, changed } = difference(safe() ? { ...profile, city } : profile);
    write(next);
    if (changed.length) before = old;
    const held = safe() && preset !== now().city.preset;
    if (held) changed.push('City graphics: not changed, because safe mode keeps the city a 2D map until you restart');
    return { changed, held };
  }
  return {
    tasks,
    actions: {
      profileGet: view,
      profileSet: async (id) => ({ ...applyProfile(id), view: await view() }),
      profileUndo: async () => {
        if (!before) throw Error('There is nothing to undo.');
        const { next, changed } = difference(before);
        write(next);
        before = null;
        return { changed, view: await view() };
      },
      tasksSet: async (n) => { saveTasks(dir, n); setConcurrency(n); return view(); },
    },
  };
}
module.exports = { profileActions };
