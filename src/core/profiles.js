'use strict';
// One performance profile for the whole app: a named set of settings that already exist (effects
// and the colony map, the city's graphics and street scenery, and how many agent tasks run at
// once). Comfort is never part of one: motion, size, light, sound and pins stay as the person set
// them, and so do the graphics card choice and the screensaver.
const fs = require('node:fs');
const path = require('node:path');

const set = (id, name, line, effects, map, preset, scenery, streetLife, tasks) => Object.freeze({ id, name, line, tasks,
  display: Object.freeze({ effects, map }), city: Object.freeze({ preset, passersBy: scenery, traffic: scenery, streetLife }) });
const PROFILES = Object.freeze([
  set('ultra-low-power', 'Ultra low power', 'Low effects, flat colony map, the city as a 2D map with empty streets, 1 agent task at once.', 'low', 'flat', 'flat', false, 'quiet', 1),
  set('raspberry-pi', 'Raspberry Pi', 'Low effects, flat colony map, the ultra-lightweight city with empty streets, 1 agent task at once.', 'low', 'flat', 'lite', false, 'quiet', 1),
  set('integrated', 'Integrated graphics', 'Balanced effects, flat colony map, the Enhanced PS2 city with quiet streets, 2 agent tasks at once.', 'balanced', 'flat', 'ps2', true, 'quiet', 2),
  set('balanced', 'Balanced', 'Full effects, flat colony map, the city’s look chosen by the device, usual streets, 2 agent tasks at once (a new install).', 'full', 'flat', 'auto', true, 'usual', 2),
  set('gaming', 'Gaming computer', 'Full effects, 3D colony map, the Modern atmospheric city, usual streets, 2 agent tasks at once.', 'full', '3d', 'modern', true, 'usual', 2),
  set('workstation', 'Workstation', 'Full effects, 3D colony map, the city’s look chosen by the device, usual streets, 6 agent tasks at once.', 'full', '3d', 'auto', true, 'usual', 6),
  set('cinematic', 'Cinematic', 'Full effects, 3D colony map, the Cinematic city with busy streets, 2 agent tasks at once.', 'full', '3d', 'cine', true, 'busy', 2),
  Object.freeze({ id: 'headless', name: 'Headless', line: 'No window: run agents with “npm run harness -- run --watch”. Nothing here is changed or copied.' }),
]);
// What a change is called on the page.
const LABELS = Object.freeze({ effects: 'Effects', map: 'Colony map', preset: 'City graphics', passersBy: 'Passers-by', traffic: 'Traffic', streetLife: 'Street life', tasks: 'Agent tasks at once' });

// The values by the names their controls show. A test holds the city's to the renderer's own.
const VALUE_LABELS = Object.freeze({
  effects: { full: 'Full', balanced: 'Balanced', low: 'Low' },
  map: { flat: 'Flat', '3d': '3D' },
  preset: { auto: 'Automatic', cine: 'Cinematic', ps1: 'Retro PS1', ps2: 'Enhanced PS2', modern: 'Modern atmospheric', lite: 'Ultra-lightweight', flat: '2D map (lightest)' },
  streetLife: { quiet: 'Quiet', usual: 'Usual', busy: 'Busy' },
});
// The id of the profile these settings equal, or 'custom'.
function profileOf({ display, city, tasks }) {
  const same = (want, have) => Object.entries(want).every(([k, v]) => have[k] === v);
  return PROFILES.find((p) => p.display && p.tasks === tasks && same(p.display, display) && same(p.city, city))?.id ?? 'custom';
}

// A suggestion from this computer's own readings. It is only ever shown, never applied.
function recommend({ cards = [], cpus, totalMB, platform, arch, lowPower, softwareRenderer } = {}) {
  const gb = (mb) => `${Math.round(mb / 1024)} GB`;
  const to = (id, reason) => ({ id, reason });
  if (lowPower) return to('ultra-low-power', 'The app was started as a low-power session.');
  if (platform === 'linux' && /^arm/.test(arch ?? '') && totalMB <= 9000) return to('raspberry-pi', `This is an ARM Linux computer with ${gb(totalMB)} of memory, such as a Raspberry Pi.`);
  if (softwareRenderer) return to('ultra-low-power', 'The window is being drawn without a graphics card.');
  if (totalMB < 4096) return to('ultra-low-power', `This computer has ${gb(totalMB)} of memory.`);
  if (cpus < 4) return to('ultra-low-power', `This computer has ${cpus} processor cores.`);
  const known = cards.map((c) => c.totalMB).filter((n) => Number.isFinite(n) && n > 0);
  if (known.length) {
    const most = Math.max(...known), reason = `A graphics card reports ${most < 1024 ? most + ' MB' : gb(most)} of graphics memory.`;
    if (most >= 8192 && cpus >= 12 && totalMB >= 30000) return to('workstation', `${reason} There are also ${cpus} processor cores and ${gb(totalMB)} of memory.`);
    return to(most >= 6144 ? 'gaming' : most >= 4096 ? 'balanced' : 'integrated', reason);
  }
  if (!cards.length) return to('balanced', 'No graphics card was reported, so nothing heavier is suggested.');
  const vendors = [...new Set(cards.map((c) => c.vendor))];
  return to(vendors.every((v) => v === 'Intel') ? 'integrated' : 'balanced', `The graphics card is ${vendors.join(' and ')}; its memory is not reported, so none is assumed.`);
}

// How many agent tasks run at once on this computer, in a small file of its own.
const TASKS_FILE = 'agent-tasks.json', TASKS_DEFAULT = 2;
const okTasks = (n) => Number.isInteger(n) && n >= 1 && n <= 8;
function loadTasks(dir) {
  const file = path.join(dir, TASKS_FILE);
  try {
    const at = fs.lstatSync(file);
    if (at.isFile() && at.size <= 1024) {
      const { tasks } = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (okTasks(tasks)) return { tasks, damaged: false };
    }
  } catch (e) { if (e.code === 'ENOENT') return { tasks: TASKS_DEFAULT, damaged: false }; }
  return { tasks: TASKS_DEFAULT, damaged: true };
}
// Written to a temporary file and renamed. A damaged file is left as it is.
function saveTasks(dir, tasks) {
  if (!okTasks(tasks)) throw Error('Agent tasks at once must be a whole number from 1 to 8.');
  if (loadTasks(dir).damaged) throw Error(`${TASKS_FILE} in the app’s data folder is damaged and was left alone. Move it away, then try again.`);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, TASKS_FILE), tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify({ tasks }) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, file);
}
module.exports = { PROFILES, LABELS, VALUE_LABELS, TASKS_FILE, profileOf, recommend, loadTasks, saveTasks };
