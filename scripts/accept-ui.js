// Acceptance through the real Electron window. M1: the overseer map (cursor keys, camera pan and
// zoom, click to inspect; the colony-sim rework replaced walking), the sample
// check, Export patch (Save As answered by a stub in the main process), receipt reopen
// after a full relaunch, and rough step-latency and memory numbers. M4: the cursor out through
// the Passage Gate into the open world, with wing streaming, frame time and page size, then
// one bulk nook change and its undo through the main-process allowlist.
// M2: a nightly Night Shift series queued and cancelled through the main-process allowlist.
// Linux: xvfb-run -a npm run accept:ui   Windows: npm run accept:ui
// A packaged build: npm run accept:ui -- --package <folder>
// It never opens the real OS Save As dialog; npm run accept:native does that on Windows.
// The run keeps to three scratch folders that it removes at the end: the app profile, the
// exported patch, and Electron's own data folder (cache, settings, single-instance lock), so it
// can run beside an installed copy of the app without sharing anything with it.
const { _electron } = require('playwright-core');
const { completeFirstArrival, confirmArrivalDoesNotReplay } = require('./accept-arrival');
const fs = require('fs'), path = require('path'), os = require('os');
const { createEgressSink } = require('./egress-sink.js');
const { standInDiscord } = require('./stand-in-discord.js');
const { execFile, execFileSync, spawn } = require('child_process');
const { once } = require('node:events');
const net = require('net');

// With --package <folder> the run starts a packaged build's own Electron from that folder, which loads
// the copy of the sources under resources/app, and first checks that this copy is what it drives.
// Anything else on the command line is refused, so a mistyped argument cannot end in a run of the
// development build that reads like a run of the package.
const given = process.argv.slice(2);
if (given.length && !(given.length === 2 && given[0] === '--package' && given[1])) {
  console.error('Usage: node scripts/accept-ui.js [--package <folder of a packaged build>]');
  process.exit(1);
}
const APP = path.resolve(__dirname, '..');
const MAC = process.platform === 'darwin';
const EXE_NAME = process.platform === 'win32' ? 'electron.exe' : MAC ? 'Contents/MacOS/Electron' : 'electron';
const PACKAGE = given.length ? path.resolve(process.env.INIT_CWD || process.cwd(), given[1]) : null;
const TARGET = PACKAGE
  ? { exe: path.join(PACKAGE, EXE_NAME), args: [], cwd: PACKAGE, app: MAC ? path.join(PACKAGE, 'Contents', 'Resources', 'app') : path.join(PACKAGE, 'resources', 'app') }
  : { exe: MAC ? require('electron') : path.join(APP, 'node_modules/electron/dist', EXE_NAME), args: [APP], cwd: APP, app: APP };
if (PACKAGE && !(fs.existsSync(TARGET.exe) && fs.existsSync(path.join(TARGET.app, 'package.json')))) {
  console.error(`FAIL ${PACKAGE} is not a packaged build: it has no ${EXE_NAME} with an app under resources.`);
  process.exit(1);
}
const SHOTS = process.env.ACCEPT_SHOTS || '';
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-accept-'));
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-accept-out-'));
const chromium = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-accept-chromium-'));
const workerDir = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-accept-worker-'));
const scratch = { profile: prof, export: out, 'Electron data': chromium, 'worker key': workerDir };
// M10: a real worker process on the same Electron the app runs on, as plain Node. A Linux package is
// driven through its own liminal-worker launcher; elsewhere Electron is started the way the launchers do.
const WORKER_CLI = path.join(TARGET.app, 'src', 'harness', 'worker-cli.js');
const workerCommand = (args) => (PACKAGE && process.platform === 'linux' ? [path.join(PACKAGE, 'liminal-worker'), args] : [TARGET.exe, [WORKER_CLI, ...args]]);
const workerEnv = () => { const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1' }; delete env.ELECTRON_ENABLE_LOGGING; return env; };
let worker = null, workerLog = '', discord = null;
const stopWorker = () => { if (worker && worker.exitCode === null && worker.signalCode === null) worker.kill('SIGTERM'); };
const freePort = () => new Promise((ok, no) => { const s = net.createServer().on('error', no).listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
const failures = [];
const check = (name, ok, detail) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail === undefined ? '' : ' ' + JSON.stringify(detail)}`);
  if (!ok) failures.push(name);
};
// Every http and https request Chromium makes, from the page or from the browser itself, is sent
// to this loopback listener (scripts/egress-sink.js), which writes down where it was going and
// refuses it, and also writes down a connection that opens and asks for nothing. The app is
// offline by design, so the list has to stay empty. It does not see the main process's own
// Node sockets (the optional local model adapter, which the core tests hold to loopback).
const { server: sink, egress } = createEgressSink();
// No Discord application ID unless a step gives one, whatever the shell has set.
const launch = (env = {}) => _electron.launch({
  executablePath: TARGET.exe,
  args: ['--user-data-dir=' + chromium, '--proxy-server=http://127.0.0.1:' + sink.address().port,
    ...(process.platform === 'linux' ? ['--no-sandbox'] : []), ...TARGET.args],
  cwd: TARGET.cwd,
  env: { ...process.env, LIMINAL_LOW_POWER: '0', LIMINAL_DISCORD_APPLICATION_ID: '', LIMINAL_2D_PROFILE: prof, ...env },
});
// The full-relaunch case starts only after the old main process has released its
// OS-held SQLite lock and listener. Closing the UI/transport alone is not that proof.
async function closeForRelaunch(app) {
  const child = app.process();
  const deadline = new AbortController();
  const timer = setTimeout(() => deadline.abort(), 10000);
  const exited = child.exitCode !== null || child.signalCode !== null ?
    Promise.resolve() : once(child, 'exit', { signal: deadline.signal });
  try { await Promise.all([app.close(), exited]); }
  finally { clearTimeout(timer); deadline.abort(); }
}
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const click = async (p, name) => { await p.getByRole('button', { name, exact: true }).first().click({ timeout: 10000 }); await p.waitForTimeout(400); };
const cursor = (p) => p.evaluate(() => { const r = document.getElementById('cursor')?.getBoundingClientRect(); return r ? [Math.round(r.x), Math.round(r.y)] : null; });
// Where the window's fixed parts are. Read until it stays the same for a while: what moved after
// the map first appeared is kept, so a run on a slow machine shows what it waited for.
const layoutOf = (p) => p.evaluate(() => {
  const box = (el) => { const r = el?.getBoundingClientRect(); return r ? [r.left, r.top, r.width, r.height].map((n) => Math.round(n * 10) / 10) : null; };
  const map = document.getElementById('mall-map');
  return { window: [innerWidth, innerHeight], mast: box(document.querySelector('.mast')), map: box(map), bar: box(document.querySelector('.tabbar')),
    hud: box(document.querySelector('.hud')), viewBox: map?.getAttribute('viewBox') ?? null,
    stage: map?.querySelector('[data-colony="stage"]')?.getAttribute('transform') ?? null };
});
async function settle(p, quietMs = 700, capMs = 15000) {
  const t0 = Date.now(), seen = [];
  let last = null, since = t0;
  while (Date.now() - t0 < capMs) {
    const now = JSON.stringify(await layoutOf(p));
    if (now !== last) { seen.push({ ms: Date.now() - t0, layout: JSON.parse(now) }); last = now; since = Date.now(); }
    else if (Date.now() - since >= quietMs) return { settled: true, ms: Date.now() - t0, seen };
    await p.waitForTimeout(60);
  }
  return { settled: false, ms: Date.now() - t0, seen };
}
// Drags the map so an element sits in the middle of the part no window covers, as a person
// would before clicking something under the console.
async function reveal(p, selector) {
  const spot = await p.evaluate((sel) => {
    const el = document.querySelector(sel), map = document.getElementById('mall-map');
    if (!el || !map) return null;
    const m = map.getBoundingClientRect(), e = el.getBoundingClientRect(), desk = document.getElementById('desk');
    const bar = document.querySelector('.tabbar')?.getBoundingClientRect();
    const right = desk && !desk.classList.contains('collapsed') ? desk.getBoundingClientRect().left : m.right;
    const bottom = bar?.height ? bar.top : m.bottom;
    return { from: [m.left + (right - m.left) / 2, m.top + (bottom - m.top) / 2], el: [e.x + e.width / 2, e.y + e.height / 2] };
  }, selector);
  if (!spot) return;
  const dx = spot.from[0] - spot.el[0], dy = spot.from[1] - spot.el[1];
  if (Math.hypot(dx, dy) < 40) return;
  await p.mouse.move(spot.from[0] - dx / 2, spot.from[1] - dy / 2);
  await p.mouse.down();
  await p.mouse.move(spot.from[0] + dx / 2, spot.from[1] + dy / 2, { steps: 8 });
  await p.mouse.up();
  await p.waitForTimeout(150);
}
const stage = (p) => p.evaluate(() => document.querySelector('#mall-map [data-layer="station"]')?.getAttribute('transform') || '');
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const bodyText = (p) => p.evaluate(() => document.body.innerText);
const status = async (p) => (await bodyText(p)).match(/Patch exported\.|Choose a new name[^\n]*|Export cancelled\./g) || [];
const real = (dir) => { try { return fs.realpathSync.native(dir); } catch { return path.resolve(dir); } };
const samePath = (a, b) => (process.platform === 'win32' ? real(a).toLowerCase() === real(b).toLowerCase() : real(a) === real(b));
// Windows can hold a just-closed folder for a moment, so removal retries; a folder that still
// cannot be removed is named, never hidden.
function cleanup() {
  for (const [name, dir] of Object.entries(scratch)) {
    try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }); }
    catch (e) { console.log(`WARN the ${name} scratch folder was left behind (${e.code || e.message}): ${dir}`); }
  }
}
async function waitMoved(p, from, ms = 2000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { const now = await cursor(p); if (!same(now, from)) return Date.now() - t0; await p.waitForTimeout(5); }
  return null;
}

let app;
(async () => {
  await new Promise((ready) => sink.listen(0, '127.0.0.1', ready));
  const launchedAt = Date.now();
  app = await launch();
  // Which app started. A packaged build is not told, so a run that ended up on other sources than
  // the package's own copy must not count as a run of it.
  const startedAt = await app.evaluate(({ app: a }) => a.getAppPath());
  if (PACKAGE) check('The app under test is the copy inside the packaged build', samePath(startedAt, TARGET.app), { app: startedAt });
  let p = await app.firstWindow();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const visibleLocalClock = (before) => {
    const shown = document.getElementById('station-clock-value')?.textContent;
    if (!shown || shown === before) return false;
    // A 1-second render timer can straddle a wall-clock second on a loaded runner.
    // Check both the clock and lighting from the same sample; do not accept stale text.
    const now = Date.now();
    const options = { hour: '2-digit', minute: '2-digit', second: '2-digit' };
    return [0, 1000].some((lag) => {
      const sample = new Date(now - lag);
      const hour = sample.getHours();
      const light = hour < 6 || hour >= 20 ? 'night' : hour < 7 ? 'dawn' : hour < 18 ? 'day' : 'dusk';
      return shown === sample.toLocaleTimeString([], options) && document.documentElement.dataset.lighting === light;
    }) && shown;
  };
  // What the page shows when a clock wait runs out. The wait's own error says only that it timed
  // out, which cannot tell a page that never started from a clock that is wrong or has stopped.
  const clockFace = () => ({
    clock: document.getElementById('station-clock-value')?.textContent ?? null,
    device: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
    hour: new Date().getHours(), lighting: document.documentElement.dataset.lighting ?? null,
    map: document.getElementById('mall-map')?.dataset.mode ?? null, ready: document.readyState,
    visible: document.visibilityState, focused: document.hasFocus(), page: location.pathname.split('/').pop(),
  });
  const lookAtClock = async () => {
    let timer;
    const late = new Promise((answer) => { timer = setTimeout(() => answer({ page: 'gave no answer in 3 s' }), 3000); });
    const asked = p.evaluate(clockFace);
    asked.catch(() => {}); // An answer that comes after the 3 s, or never, is not waited for.
    try { return await Promise.race([asked, late]); }
    catch (e) { return { page: String(e?.message ?? e).split('\n')[0] }; }
    finally { clearTimeout(timer); }
  };
  let nextClock, firstClockMs = null;
  try {
    const timeOk = await p.waitForFunction(visibleLocalClock, null, { polling: 50, timeout: 10000 });
    firstClockMs = Date.now() - launchedAt;
    nextClock = await p.waitForFunction(visibleLocalClock, await timeOk.jsonValue(), { polling: 50, timeout: 10000 });
  } catch (e) {
    // Three looks a second apart: a clock that runs but is wrong differs from one that has stopped.
    const looks = [];
    for (let i = 0; i < 3; i++) {
      if (i) await new Promise((r) => setTimeout(r, 1000));
      looks.push(await lookAtClock());
    }
    console.log('CLOCK_WAIT_SEEN ' + JSON.stringify({ sinceLaunchMs: Date.now() - launchedAt, firstClockMs, looks, pageErrors: errors }));
    throw e;
  }
  // firstClockMs: from just before the app was started to the first right clock, for a person
  // reading the run to see how near the 10 s limit a start came. Nothing compares it.
  check('The station clock matches the device time, advances without input, and defaults to local lighting', Boolean(await nextClock.jsonValue()), { firstClockMs });
  await completeFirstArrival(p, check);
  // The colony map (second colony-sim rework): the app opens on the whole Dream Colony, twelve
  // districts around the Nexus. Every district label has to be in the part of the map nothing
  // covers and has to be the thing a click there hits; the local floor's cursor is not on screen.
  await p.waitForSelector('#mall-map[data-mode="colony"] [data-district="nexus"]', { timeout: 20000 });
  // The checks below compare where things are before and after a zoom and a pan, so they start
  // once the window has stopped moving things about: the header and status bar fill in and the
  // window takes its final size a moment after the map first appears, later on a slow machine.
  const rest = await settle(p);
  console.log('INFO layout at rest ' + JSON.stringify(rest.seen.length > 1 || !rest.settled ? rest : { settled: rest.settled, ms: rest.ms, changes: 0 }));
  await shot(p, 'accept-0-colony-map');
  {
  const colonyAt = () => p.evaluate(() => {
    const map = document.getElementById('mall-map'), m = map.getBoundingClientRect();
    const desk = document.getElementById('desk'), bar = document.querySelector('.tabbar').getBoundingClientRect();
    const right = desk.classList.contains('collapsed') ? m.right : desk.getBoundingClientRect().left;
    const roster = document.getElementById('crew-roster').getBoundingClientRect();
    const labels = [...map.querySelectorAll('[data-district-label]')].map((g) => {
      const r = g.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
      return { id: g.getAttribute('data-district-label'), inView: r.left >= m.left && r.right <= right && r.top >= m.top && r.bottom <= bar.top,
        hit: document.elementFromPoint(x, y)?.closest('[data-district-label]')?.getAttribute('data-district-label') ?? null, at: [Math.round(x), Math.round(y)] };
    });
    return { mode: map.dataset.mode, districts: map.querySelectorAll('[data-layer="colony"] [data-district]').length, labels,
      bridges: map.querySelectorAll('[data-bridge]').length, rail: map.querySelectorAll('[data-rail]').length,
      strip: [...document.querySelectorAll('#district-strip button')].filter((b) => b.getBoundingClientRect().width > 0).length,
      directoryShown: document.getElementById('directory').getBoundingClientRect().width > 0,
      cursorShown: (document.getElementById('cursor')?.getBoundingClientRect().width ?? 0) > 0, rosterBottom: Math.round(roster.bottom),
      place: document.getElementById('floor-context').textContent, heading: document.querySelector('#panel h2')?.textContent ?? null,
      selected: map.querySelector('.district.selected')?.getAttribute('data-district') ?? null,
      current: document.querySelector('#district-strip [aria-current]')?.dataset.district ?? null,
      stage: map.querySelector('[data-colony="stage"]')?.getAttribute('transform') ?? '' };
  });
  const colony = await colonyAt();
  check('The app opens on the colony map: twelve districts, every label in view and clickable, the district directory below',
    colony.mode === 'colony' && colony.districts === 12 && colony.bridges === 22 && colony.rail === 13 && colony.labels.length === 12 &&
    colony.labels.every((l) => l.inView && l.hit === l.id) && colony.strip === 12 && !colony.directoryShown && !colony.cursorShown &&
    colony.heading === '01 The Nexus' && colony.selected === 'nexus' && colony.place === 'DREAM COLONY / 01 THE NEXUS', colony);
  // A click selects a district, the arrow keys move the selection, the wheel zooms about the
  // pointer, a drag pans and H shows the whole colony again. The check compares the camera before
  // and after, which only means something while the window keeps its size. On Linux the window's
  // menu bar takes its 27 px a moment after the first paint (over a second later on the hosted
  // arm64 runner), and the colony is then fitted again, as it should be. So when the window changed
  // size while this was being measured, it is measured again, and the lines below say so.
  const frameOf = (l) => JSON.stringify([l.window, l.mast, l.map, l.bar, l.hud]);
  let cam = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const before = await layoutOf(p);
    const start = await colonyAt();
    const archiveAt = start.labels.find((l) => l.id === 'archive').at;
    await p.mouse.click(...archiveAt);
    await p.waitForTimeout(200);
    const clicked = await colonyAt();
    await p.keyboard.press('ArrowRight');
    await p.waitForTimeout(150);
    const stepped = await colonyAt();
    const stepTo = stepped.labels.find((l) => l.id === stepped.selected)?.at;
    await p.mouse.move(...archiveAt);
    await p.mouse.wheel(0, -400);
    await p.waitForTimeout(200);
    const zoomed = await colonyAt();
    const zoomedArchive = zoomed.labels.find((l) => l.id === 'archive').at;
    await p.mouse.down();
    await p.mouse.move(archiveAt[0] + 90, archiveAt[1] + 40, { steps: 6 });
    await p.mouse.up();
    await p.waitForTimeout(150);
    const panned = await colonyAt();
    await p.keyboard.press('h');
    await p.waitForTimeout(200);
    const home = await colonyAt();
    const after = await layoutOf(p);
    const held = frameOf(before) === frameOf(after);
    cam = { start, archiveAt, clicked, stepped, stepTo, zoomed, zoomedArchive, panned, home, attempt, held };
    if (held) break;
    console.log('INFO the window changed size during the colony camera check (attempt ' + attempt + '), so it is measured again ' + JSON.stringify({ before, after }));
    await settle(p);
  }
  {
  const { start, archiveAt, clicked, stepped, stepTo, zoomed, zoomedArchive, panned, home } = cam;
  const scaleOf = (c) => Number(c.stage.match(/scale\(([\d.]+)\)/)?.[1] ?? 0);
  check('On the colony map a click selects a district, arrow keys move the selection, the wheel zooms about the pointer, a drag pans and H goes home',
    clicked.selected === 'archive' && clicked.heading === '04 The Archive' && clicked.current === 'archive' && clicked.place === 'DREAM COLONY / 04 THE ARCHIVE' &&
    stepped.selected !== 'archive' && !!stepTo && stepTo[0] > archiveAt[0] && stepped.current === stepped.selected &&
    scaleOf(zoomed) > scaleOf(start) * 1.1 && Math.hypot(zoomedArchive[0] - archiveAt[0], zoomedArchive[1] - archiveAt[1]) < 12 &&
    panned.stage !== zoomed.stage && panned.selected === stepped.selected && home.stage === start.stage,
    { clicked: [clicked.selected, clicked.heading, clicked.place], stepped: [stepped.selected, stepped.heading], scale: [scaleOf(start), scaleOf(zoomed)],
      archive: [archiveAt, zoomedArchive], panned: panned.stage, home: home.stage, start: start.stage, attempt: cam.attempt, windowHeldStill: cam.held });
  }
  // A district opens its existing tool over the colony map and goes back to it; E goes inside
  // where the district has a room, and C comes back out to that district.
  await click(p, '10 Dreamscape');
  await click(p, 'Layout Studio');
  const tool = await colonyAt();
  await shot(p, 'accept-0-colony-tool');
  await click(p, 'Back to colony map');
  const back = await colonyAt();
  await click(p, '01 The Nexus');
  await p.keyboard.press('e');
  await p.waitForSelector('#cursor', { timeout: 10000 }).catch(() => {});
  const inside = await colonyAt();
  await p.keyboard.press('c');
  await p.waitForTimeout(300);
  const outside = await colonyAt();
  check('A district opens its tool over the colony map, E goes inside to its room on the local floor and C comes back out',
    tool.heading === 'Layout Studio' && tool.mode === 'colony' && back.heading === '10 The Dreamscape' &&
    inside.mode === 'local' && inside.cursorShown && inside.directoryShown && inside.strip === 0 && inside.place === 'PIXEL EDITION / ATRIUM' &&
    outside.mode === 'colony' && outside.heading === '01 The Nexus' && !outside.cursorShown,
    { tool: [tool.heading, tool.mode], back: back.heading, inside: [inside.mode, inside.cursorShown, inside.directoryShown, inside.strip, inside.place, inside.heading], outside: [outside.mode, outside.heading] });
  // The Overview window on the colony map: the world at a glance, four layer switches, a legend
  // and the gates. A switch (or its number key) shows or hides part of the drawing in the real
  // window, and the window still fits above the district directory.
  await click(p, 'Overview');
  await p.waitForSelector('#colony-overview [data-layer-switch="service"]', { timeout: 10000 });
  const layersAt = () => p.evaluate(() => {
    const map = document.getElementById('mall-map');
    const seen = (sel) => { const r = map.querySelector(sel)?.getBoundingClientRect(); return !!r && r.width + r.height > 0; };
    const dock = document.getElementById('overview').getBoundingClientRect(), bar = document.querySelector('.tabbar').getBoundingClientRect();
    return { on: map.dataset.layers, walk: seen('[data-system-layer="concourse"] [data-bridge]'), rail: seen('[data-system-layer="transit"] [data-rail]'),
      pipe: seen('[data-system-layer="service"] [data-conduit]'), door: seen('[data-system-layer="hidden"] [data-hidden-door]'),
      gate: seen('[data-system-layer="expansion"] [data-gate]'),
      pressed: [...document.querySelectorAll('#colony-overview [data-layer-switch]')].map((b) => b.getAttribute('aria-pressed')).join(','),
      facts: [...document.querySelectorAll('#colony-overview .world-facts li')].map((li) => li.textContent),
      legend: document.querySelectorAll('#colony-overview .world-legend li').length, gates: document.querySelectorAll('#colony-overview [data-gate]').length,
      fits: dock.height > 100 && dock.bottom <= bar.top + 1 && dock.left >= 0 && dock.right <= innerWidth,
      districts: map.querySelectorAll('[data-layer="colony"] [data-district]').length, heading: document.querySelector('#panel h2')?.textContent ?? '' };
  });
  const layers0 = await layersAt();
  await click(p, 'L2 Transit');
  const railOff = await layersAt();
  await p.keyboard.press('2');           // focus is still on the switch: the key must work from there
  await p.keyboard.press('3');
  await p.waitForTimeout(300);
  const pipesOn = await layersAt();
  await shot(p, 'accept-0-colony-layers');
  await p.keyboard.press('1'); await p.keyboard.press('4');
  await p.waitForTimeout(300);
  const bare = await layersAt();
  await p.keyboard.press('1'); await p.keyboard.press('4'); await p.keyboard.press('3');
  await click(p, 'W gate · After Hours');
  const gated = await layersAt();
  // A hidden door on the map itself: a real click on it selects the district it belongs to.
  const doorAt = await p.evaluate(() => { const r = document.querySelector('[data-hidden-door="dream"] .colony-door').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
  await p.mouse.click(...doorAt);
  await p.waitForTimeout(300);
  const doored = await layersAt();
  await click(p, '01 The Nexus');
  await click(p, 'Overview');
  check('The Overview window shows the world, a legend and the gates, and its four switches (keys 1 to 4) show or hide walkways, rail, the service deck and hidden doors',
    layers0.on === 'concourse transit hidden' && layers0.pressed === 'true,true,false,true' && layers0.walk && layers0.rail && !layers0.pipe && layers0.door && layers0.gate &&
    layers0.facts[0] === '12 districts, all open' && layers0.facts[1] === '22 walkways · 2 rail lines · 1 lift' && layers0.legend === 9 && layers0.gates === 4 && layers0.fits &&
    !railOff.rail && railOff.walk && railOff.pressed === 'true,false,false,true' &&
    pipesOn.rail && pipesOn.pipe && pipesOn.pressed === 'true,true,true,true' &&
    !bare.walk && !bare.door && bare.rail && bare.pipe && bare.gate && bare.districts === 12 &&
    gated.on === layers0.on && gated.heading === '09 Midnight District' && gated.facts[4] === 'Selected: 09 Midnight District' &&
    doored.heading === '10 The Dreamscape',
    { start: layers0, railOff: [railOff.on, railOff.pressed], pipesOn: [pipesOn.on, pipesOn.pressed], bare: [bare.on, bare.walk, bare.door, bare.districts], gated: [gated.on, gated.heading, gated.facts[4]], door: [doorAt, doored.heading] });
  }
  {
  // R6: reach a gate through the same district controls used by the founder.
  const enterAnnex = async () => {
    await p.locator('#district-strip [data-district="industrial"]').click();
    await click(p, 'Enter Freight Annex');
    await p.locator('[data-expansion-panel] h3').waitFor();
  };
  await enterAnnex();
  const wingPlan = () => p.locator('.expansion-plan').innerHTML();
  const originalPlan = await wingPlan();
  await click(p, 'Survey door 2');
  await p.getByRole('textbox', { name: 'Bay 1 name', exact: true }).fill('Freight Test Lab');
  await click(p, 'Save bay 1');
  const bayHeading = p.locator('[data-expansion-room="1"] h4');
  await bayHeading.filter({hasText: /^Freight Test Lab$/}).waitFor();
  await click(p, 'Explore outward');
  const heading = p.locator('[data-expansion-panel] h3');
  await heading.filter({hasText: / · block 2$/i}).waitFor();
  const outward = await heading.textContent();
  await click(p, 'Previous block');
  await heading.filter({hasText: / · block 1$/i}).waitFor();
  const reusedPlan = await wingPlan(), savedBay = await bayHeading.textContent();
  await click(p, 'Return to station');
  const stationHeading = p.locator('#panel h2');
  await stationHeading.filter({hasText: /^06 Industrial District$/}).waitFor();
  const returnAt = await stationHeading.textContent();
  check('Freight Annex block geometry and a saved fit-out survive unload and return by the original station',
    outward === 'Freight Annex · block 2' && originalPlan === reusedPlan && savedBay === 'Freight Test Lab' && returnAt === '06 Industrial District',
    {outward,savedBay,returnAt, sameGeometry: originalPlan === reusedPlan});
  await p.locator('#district-strip [data-district="observatory"]').click();
  await click(p,'Research Lab');
  await click(p,'Run Transit layout');
  await click(p,'Keep Botanical ⇄ Hypernet walking shortcut (simulation)');
  await p.getByRole('button',{name:'Roll back Botanical ⇄ Hypernet walking shortcut (simulation)',exact:true}).waitFor();
  await p.locator('#district-strip [data-district="botanical"]').click();
  await click(p,'Take the garden shortcut');
  check('A kept research result opens a walking shortcut without replacing the rail service',
    (await p.locator('#panel h2').innerText()) === '12 Hypernet Transit Hub' && await p.locator('#ride-to').count()===1);
  }
  {
  // A transit ride (L2). The boarding card says where the ride ends and its next interchange
  // before anyone boards; boarding puts a car on the line with windows the colour of the district
  // ahead; the ride changes line by itself, arrives by itself and selects the destination. A second
  // ride is ended early with Arrive now. Machines that ask for less motion stand the car at each
  // stop instead of sliding it, so this check asks where the car is, not how smoothly it got there.
  await click(p, '12 Hypernet Hub');
  await p.waitForSelector('#ride-to', { timeout: 10000 });
  const rideAt = () => p.evaluate(() => {
    const map = document.getElementById('mall-map'), car = map.querySelector('[data-colony="train"]'), r = car.getBoundingClientRect();
    const text = (sel) => document.querySelector(sel)?.textContent ?? null;
    return { shown: r.width + r.height > 0, at: [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)], service: car.getAttribute('data-service'),
      leg: car.getAttribute('data-from') + '>' + car.getAttribute('data-to'), windows: [...new Set([...car.querySelectorAll('[data-train-window]')].map((w) => w.getAttribute('fill')))],
      destination: text('#ride-card .ride-destination'), interchange: text('#ride-card .ride-interchange'), legs: [...document.querySelectorAll('#ride-card li')].map((li) => li.textContent),
      status: text('#ride-status'), notice: text('#notice'), heading: text('#panel h2'), layers: map.dataset.layers,
      plan: [...document.querySelectorAll('#district-plan dd')].map((dd) => dd.textContent), stops: document.querySelectorAll('#ride-to option').length,
      current: document.querySelector('#district-strip [aria-current="location"]')?.textContent ?? null,
      calm: document.documentElement.dataset.motion === 'reduce' || document.documentElement.dataset.effects === 'low' || (document.documentElement.dataset.motion !== 'full' && matchMedia('(prefers-reduced-motion: reduce)').matches) };
  });
  const ride0 = await rideAt();
  await shot(p, 'accept-0-colony-plan');
  // Use the real modal, including native focus restoration, before boarding.
  await p.locator('#finder-open').press('Enter');
  const finderQuery = p.locator('#finder-query');
  await finderQuery.fill('#');
  await p.keyboard.press('ArrowDown');
  const selection = await finderQuery.getAttribute('aria-activedescendant');
  await p.keyboard.press('Escape');
  await p.locator('#finder-dialog').waitFor({ state: 'hidden', timeout: 5000 });
  const returned = await p.evaluate(() => document.activeElement.id);
  await p.keyboard.press(MAC ? 'Meta+k' : 'Control+k');
  await finderQuery.fill('>SRV');
  const preview = await p.locator('#finder-preview').innerText();
  await p.locator('#finder-route').click();
  check('Station Finder keeps navigation keys in the dialog and prepares a route to the Server Room without boarding',
    selection === 'finder-option-1' && returned === 'finder-open' &&
    preview.includes('The Observatory') && await p.locator('#ride-to').inputValue() === 'observatory' &&
    (await p.locator('#panel h2').innerText()) === '12 Hypernet Transit Hub' && !await p.locator('#ride-arrive').count(),
    { selection, returned, preview });
  await p.selectOption('#ride-to', 'observatory');
  await p.waitForTimeout(200);
  const carded = await rideAt();
  await click(p, 'Board');
  const boarded = await rideAt();
  await shot(p, 'accept-0-colony-ride');
  await p.keyboard.press('2');           // the car is part of the transit layer: off with it, and on again
  const railOff = await rideAt();
  await p.keyboard.press('2');
  const railOn = await rideAt();
  await p.waitForFunction(() => document.querySelector('[data-colony="train"]').getAttribute('data-service') === 'glass', null, { timeout: 15000 });
  const changed = await rideAt();
  await shot(p, 'accept-0-colony-ride-rail');
  await p.waitForFunction(() => document.querySelector('#panel h2')?.textContent === '05 The Observatory' && !!document.getElementById('ride-to'), null, { timeout: 20000 });
  const arrived = await rideAt();
  await p.selectOption('#ride-to', 'hypernet');
  await click(p, 'Board');
  const second = await rideAt();
  await click(p, 'Arrive now');
  const early = await rideAt();
  await click(p, '01 The Nexus');
  check('A transit ride shows its destination and next interchange before boarding, runs a car along the lift and the rail with windows the colour of the district ahead, and arrives',
    ride0.stops === 11 && ride0.plan.length === 3 && ride0.plan[0] === 'Southern station and violet train hall' && !ride0.shown &&
    ride0.destination === 'Destination: 01 The Nexus' && /^Next interchange: 01 The Nexus, your stop\./.test(ride0.interchange) &&
    carded.destination === 'Destination: 05 The Observatory' && carded.interchange === 'Next interchange: 01 The Nexus, where you change to the Glass Shuttle.' &&
    carded.legs.length === 2 && /^South lift from 12 Hypernet Transit Hub to 01 The Nexus \(1 stop\)$/.test(carded.legs[0]) && !carded.shown &&
    boarded.shown && boarded.service === 'lift' && boarded.leg === 'hypernet>nexus' && boarded.windows.length === 1 && boarded.heading === '12 Hypernet Transit Hub' &&
    boarded.notice === 'Boarded the South lift at 12 Hypernet Transit Hub for 05 The Observatory. No task waits for this ride.' &&
    /^Riding the South lift from 12 Hypernet Transit Hub to 01 The Nexus\. Change there to the Glass Shuttle\.$/.test(boarded.status) &&
    !railOff.shown && !/transit/.test(railOff.layers) && railOn.shown && /transit/.test(railOn.layers) &&
    changed.shown && changed.service === 'glass' && /^nexus>engineering$|^engineering>observatory$/.test(changed.leg) && changed.windows.length === 1 &&
    changed.windows[0] !== boarded.windows[0] && (changed.at[0] !== boarded.at[0] || changed.at[1] !== boarded.at[1]) &&
    arrived.heading === '05 The Observatory' && arrived.current === '05 Observatory' && !arrived.shown && arrived.notice === 'Arrived at 05 The Observatory after 3 stops.' &&
    second.shown && second.service === 'glass' && second.leg === 'observatory>engineering' &&
    early.heading === '12 Hypernet Transit Hub' && !early.shown && early.notice === 'Arrived at 12 Hypernet Transit Hub after 3 stops.',
    { calm: ride0.calm, before: [ride0.stops, ride0.destination, ride0.interchange], card: [carded.destination, carded.interchange, carded.legs],
      boarded: [boarded.shown, boarded.service, boarded.leg, boarded.at, boarded.windows, boarded.status, boarded.notice], layer: [railOff.shown, railOff.layers, railOn.shown, railOn.layers],
      changed: [changed.service, changed.leg, changed.at, changed.windows, changed.notice], arrived: [arrived.heading, arrived.current, arrived.shown, arrived.notice],
      second: [second.service, second.leg], early: [early.heading, early.shown, early.notice] });
  }
  // The rest of this run is on the local floor, as before the colony map existed.
  await click(p, 'Local view');
  await p.waitForSelector('#cursor', { timeout: 20000 });
  await p.waitForTimeout(800);
  await shot(p, 'accept-1-start');

  // Where this run keeps its data, read from the main process, and what it is drawing with.
  const env = await app.evaluate(async ({ app: a, screen }) => {
    const gpu = a.getGPUFeatureStatus();
    const info = await Promise.race([a.getGPUInfo('basic'), new Promise((r) => setTimeout(() => r(null), 5000))]).catch(() => null);
    const card = (info?.gpuDevice || []).find((d) => d.active) || (info?.gpuDevice || [])[0];
    const hex = (n) => Number(n).toString(16).padStart(4, '0');
    const display = screen.getPrimaryDisplay();
    return {
      userData: a.getPath('userData'), usual: [a.getPath('appData'), a.getName()],
      report: { platform: process.platform, arch: process.arch, electron: process.versions.electron, chrome: process.versions.chrome,
        gpuCompositing: gpu.gpu_compositing, rasterization: gpu.rasterization, softwareRendering: info?.auxAttributes?.softwareRendering ?? null,
        gpu: card ? hex(card.vendorId) + ':' + hex(card.deviceId) : null, displayHz: display.displayFrequency, scale: display.scaleFactor,
        screen: display.size.width + 'x' + display.size.height },
    };
  });
  // The page's own frame clock while nothing moves. Chromium paces frames with the display when it
  // can and with a timer when it cannot (no screen, a screen that is asleep, a locked session), so
  // the frame numbers further down are read against this clock, not against the display's rate.
  // The five seconds start at the page's first frame, which some hosted runners draw several seconds
  // late; a page that draws no frame in 20 seconds is reported as such.
  const clock = await p.evaluate(() => new Promise((done) => {
    const at = [], begun = performance.now();
    let ended = false, first = null;
    const finish = () => {
      if (ended) return;
      ended = true;
      done({ gaps: at.slice(1).map((t, i) => t - at[i]).sort((a, b) => a - b), page: document.visibilityState, first });
    };
    const tick = (t) => {
      if (ended) return;
      if (first === null) { first = Math.round(performance.now() - begun); setTimeout(finish, 5000); }
      at.push(t);
      if (at.length < 61) requestAnimationFrame(tick); else finish();
    };
    requestAnimationFrame(tick);
    setTimeout(() => { if (first === null) finish(); }, 20000);
  }));
  env.report.page = clock.page;
  env.report.firstFrameMs = clock.first;
  env.report.frameClockMs = clock.gaps.length ? Math.round(clock.gaps[Math.floor(clock.gaps.length / 2)] * 10) / 10 : null;
  console.log('INFO environment ' + JSON.stringify(env.report));
  if (env.report.displayHz > 0 && env.report.frameClockMs > 1500 / env.report.displayHz) {
    console.log(`WARN the page draws a frame every ${env.report.frameClockMs} ms while the display refreshes every ${Math.round(10000 / env.report.displayHz) / 10} ms (${env.report.displayHz} Hz): the frame numbers below follow the page's clock and are not display-rate numbers. A screen that is asleep or a locked session does this.`);
  }
  // Frame budgets count frames of this machine's own frame clock, not bare milliseconds. Three
  // frames is the 50 ms these checks have always allowed at 60 Hz. The hosted Intel Mac draws at
  // about 30 Hz, where 50 ms falls between one frame (33 ms) and two (67 ms), so one late frame
  // at the median failed the run. The budget is never under 50 ms and never over 100 ms.
  const frameBudgetMs = Math.min(100, Math.max(50, Math.round(3 * (env.report.frameClockMs ?? 0))));
  const ownData = samePath(env.userData, chromium), apart = !samePath(env.userData, path.join(...env.usual));
  const ownProfile = fs.existsSync(path.join(prof, 'mall.db'));
  check('The run keeps to its own scratch folders', ownData && apart && ownProfile, { electronData: ownData, apartFromInstalledApp: apart, profile: ownProfile });

  // The overseer map (colony-sim rework): the arrow keys move the selection cursor a tile, the
  // camera pans and zooms on its own, and E goes in at a doorway. The spawn tile has a blocked
  // tile to its north.
  await p.mouse.click(5, 5);
  const start = await cursor(p);
  await p.keyboard.press('ArrowUp');
  check('Up into a blocked tile does not move the cursor', same(await cursor(p), start));
  const moves = [];
  for (const k of ['ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight']) {
    const before = await cursor(p);
    await p.keyboard.press(k);
    moves.push(await waitMoved(p, before) !== null);
  }
  check('Arrow keys move the cursor every time', moves.every(Boolean), moves);
  // Measure the first frame on which a key step is ready to render. Waiting for *two*
  // rAF callbacks imposes a 67 ms floor on 30 Hz runners even when the cursor moves immediately.
  const timing = await p.evaluate(async () => {
    const out = [];
    const point = () => {
      const r = document.getElementById('cursor')?.getBoundingClientRect();
      return r ? [Math.round(r.x), Math.round(r.y)].join(',') : null;
    };
    let changed = 0;
    for (let i = 0; i < 20; i++) {
      // Start sampling just after the prior frame's callback, so every step uses the
      // same interval. The next render callback must see a different cursor position.
      await new Promise((resolve) => requestAnimationFrame(resolve));
      const before = point(), t0 = performance.now();
      window.dispatchEvent(new KeyboardEvent('keydown', { key: i % 2 ? 'ArrowRight' : 'ArrowLeft' }));
      await new Promise((resolve) => requestAnimationFrame(() => {
        const after = point();
        if (before !== null && after !== null && before !== after) changed++;
        out.push(performance.now() - t0);
        resolve();
      }));
    }
    return { frames: out.sort((a, b) => a - b), changed };
  });
  const median = Math.round(timing.frames[10]), worst = Math.round(timing.frames[19]);
  check('Median key step to first render-ready cursor frame within three frames (50 ms at 60 Hz)',
    median < frameBudgetMs && timing.changed === 20, { medianMs: median, worstMs: worst, changed: timing.changed, budgetMs: frameBudgetMs });
  // The camera: WASD pans, the wheel zooms about the pointer, a drag pans, H comes home. None of
  // them moves the selection.
  const held = await cursor(p), homeView = await stage(p);
  for (let i = 0; i < 3; i++) await p.keyboard.press('d');
  const panned = await stage(p);
  const box = await p.locator('#mall-map').boundingBox();
  await p.mouse.move(box.x + box.width * 0.35, box.y + box.height * 0.55);
  await p.mouse.wheel(0, -300);
  await p.waitForTimeout(150);
  const zoomed = await stage(p);
  await p.mouse.down();
  await p.mouse.move(box.x + box.width * 0.35 + 80, box.y + box.height * 0.55 + 40, { steps: 6 });
  await p.mouse.up();
  const dragged = await stage(p);
  const selectionKept = await p.evaluate(() => ([...document.querySelectorAll('#panel p')].map((e) => e.textContent).find((t) => / · tile \d+, \d+/.test(t)) || ''));
  await p.keyboard.press('h');
  const backHome = await stage(p);
  check('WASD, the wheel and a drag move the camera and H brings it home', homeView === '' && /^translate\(/.test(panned) && /scale\(/.test(zoomed) &&
    dragged !== zoomed && backHome === '' && same(await cursor(p), held) && !/Passage hub/.test(selectionKept),
    { homeView, panned, zoomed, dragged, backHome });
  await shot(p, 'accept-1b-camera');
  // The Greenhouse door is five steps west and two north of the spawn tile, around the planters.
  for (const k of ['ArrowLeft', 'ArrowUp', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowUp']) await p.keyboard.press(k);
  await p.keyboard.press('e');
  await p.waitForTimeout(600);
  check('Arrow keys then E enter a room', /^Greenhouse/m.test(await p.evaluate(() => document.getElementById('panel').innerText)));
  await shot(p, 'accept-2-walked');

  // Mouse selection: click nearby floor tiles (nearest first) until one takes the cursor and
  // shows its inspect card.
  await click(p, '01 Atrium');
  await p.waitForTimeout(600);
  const candidates = await p.evaluate(() => {
    const w = document.getElementById('cursor').getBoundingClientRect();
    const wx = w.x + w.width / 2, wy = w.y + w.height / 2;
    return [...document.querySelectorAll('.tile.walkable')].map((t) => {
      const r = t.getBoundingClientRect();
      return { tile: t.dataset.tile, d: Math.hypot(r.x + r.width / 2 - wx, r.y + r.height / 2 - wy) };
    }).filter((c) => c.d > 20).sort((a, b) => a.d - b.d).slice(0, 8).map((c) => c.tile);
  });
  let picked = null;
  for (const tile of candidates) {
    const before = await cursor(p);
    try { await p.locator(`[data-tile="${tile}"]`).click({ timeout: 1500 }); } catch { continue; }
    const ms = await waitMoved(p, before, 1500);
    if (ms !== null) { picked = tile; break; }
  }
  const card = await p.evaluate(() => ({ kind: document.getElementById('inspect')?.dataset.kind, text: document.getElementById('inspect')?.innerText || '' }));
  check('Clicking a floor tile selects it and opens its inspect card', picked !== null && card.kind === 'tile' && /tile \d+, \d+/.test(card.text),
    { tile: picked, tried: candidates.length, card: card.text.slice(0, 120) });

  // Open world (M4): out through the Passage Gate and east along the gate row, which is open
  // in every wing. Wings are built ahead of the cursor and dropped behind it, so the page
  // has to stay about the same size however far the walk goes.
  const world = () => p.evaluate(() => ({
    place: document.getElementById('floor-context').textContent,
    camera: document.querySelector('[data-layer="station"]').getAttribute('transform'),
    atrium: document.querySelectorAll('#mall-map [data-tile]').length,
    hub: !!document.querySelector('#mall-map [data-world-tile="12:8"]'),
    wings: document.querySelectorAll('#mall-map .wing-sign').length,
    nodes: document.querySelectorAll('#mall-map *').length,
    at: [...document.querySelectorAll('#panel p')].map((e) => e.textContent).find((t) => / · tile \d+, \d+/.test(t)) || '',
  }));
  await click(p, '09 Passage Gate');
  const home = await world();
  for (let i = 0; i < 4; i++) { await p.keyboard.press('ArrowRight'); await p.waitForTimeout(90); }
  await p.waitForTimeout(400);
  const hub = await world();
  check('Passage Gate opens onto the same floor', hub.place === 'PIXEL EDITION / PASSAGE HUB' && home.atrium === 144 && hub.atrium === 144 && !home.camera && !!hub.camera && hub.hub,
    { place: hub.place, camera: hub.camera });
  await p.evaluate(() => {
    const frames = [];
    const tick = (t) => { frames.push(t); if (window.__frames === frames) requestAnimationFrame(tick); };
    window.__frames = frames;
    requestAnimationFrame(tick);
  });
  let peak = hub;
  for (let i = 0; i < 40; i++) {
    await p.keyboard.press('ArrowRight');
    await p.waitForTimeout(60);
    if (i % 8 === 7) { const now = await world(); if (now.nodes > peak.nodes) peak = now; }
  }
  const gaps = await p.evaluate(() => {
    const f = window.__frames;
    delete window.__frames;
    return f.slice(1).map((t, i) => t - f[i]).sort((a, b) => a - b);
  });
  await p.waitForTimeout(400);
  const far = await world();
  if (far.nodes > peak.nodes) peak = far;
  check('Wings stream in and out as the cursor crosses 40 tiles', /^PIXEL EDITION \/ [A-Z ]+ 6,0$/.test(far.place) && !far.hub && far.atrium === 144 && peak.wings <= 40 && peak.nodes <= 7000,
    { place: far.place, wings: far.wings, peakWings: peak.wings, peakNodes: peak.nodes });
  const frameMs = Math.round(gaps[Math.floor(gaps.length / 2)]), slowMs = Math.round(gaps[Math.floor(gaps.length * 0.95)]);
  check('Median frame within three frames (50 ms at 60 Hz) while the wings stream', gaps.length > 30 && frameMs < frameBudgetMs,
    { medianMs: frameMs, p95Ms: slowMs, frames: gaps.length, budgetMs: frameBudgetMs });
  await shot(p, 'accept-2b-open-world');
  const spots = await p.evaluate(() => {
    const w = document.getElementById('cursor').getBoundingClientRect();
    const wx = w.x + w.width / 2, wy = w.y + w.height / 2;
    return [...document.querySelectorAll('.wing-tile.walkable')].map((t) => {
      const r = t.getBoundingClientRect();
      return { tile: t.dataset.worldTile, d: Math.hypot(r.x + r.width / 2 - wx, r.y + r.height / 2 - wy) };
    }).filter((c) => c.d > 40 && c.d < 200).sort((a, b) => a.d - b.d).slice(0, 8).map((c) => c.tile);
  });
  let deck = null;
  for (const tile of spots) {
    try { await p.locator(`[data-world-tile="${tile}"]`).click({ timeout: 1500 }); } catch { continue; }
    await p.waitForTimeout(900);
    if ((await world()).at !== far.at) { deck = tile; break; }
  }
  check('Clicking a deck tile selects it', deck !== null, { tile: deck, tried: spots.length });

  // Bulk nook editing (M4): one press furnishes the block of wings around the cursor, the map
  // shows it in every wing of the block that is built, and one press of Undo takes it back.
  const nookState = () => p.evaluate(() => {
    const lines = [...document.querySelectorAll('#nook-bulk p')].map((e) => e.textContent);
    const at = ([...document.querySelectorAll('#panel p')].map((e) => e.textContent).find((t) => / · tile \d+, \d+/.test(t)) || '').match(/wing (-?\d+), (-?\d+)/);
    let built = 0;
    if (at) for (let y = +at[2] - 1; y <= +at[2] + 1; y++) for (let x = +at[1] - 1; x <= +at[1] + 1; x++) {
      if (document.querySelector(`#mall-map g[data-wing="${x}:${y}"]:not([data-wing-nook])`)) built++;
    }
    return { lines, built, lamps: document.querySelectorAll('#mall-map [data-wing-nook="lamp"]').length, own: document.getElementById('expedition-prop').value };
  });
  await p.selectOption('#expedition-prop', 'lamp');
  await click(p, 'Furnish the block');
  const lit = await nookState();
  await shot(p, 'accept-2c-bulk-nooks');
  check('Furnish the block fills the nooks around the cursor', lit.lines.includes('Furnished 9 nooks with Reading lamp.') &&
    lit.lines.includes('Furnished nooks: 9 in this seed, 9 in this world. One world holds 256.') && lit.built >= 1 && lit.lamps === lit.built && lit.own === 'lamp',
    { said: lit.lines.slice(-2), lamps: lit.lamps, builtInBlock: lit.built });
  await click(p, 'Undo last bulk change');
  const dark = await nookState();
  check('Undo last bulk change empties them again', dark.lines.includes('Undid the last bulk change: 9 nooks put back.') &&
    dark.lines.includes('Furnished nooks: 0 in this seed, 0 in this world. One world holds 256.') && dark.lamps === 0 && dark.own === 'empty',
    { said: dark.lines.slice(-2), lamps: dark.lamps });
  // Construction (Dream Colony M4): put a Server Room up in the wing the cursor is on. It
  // stands on the map, opens on a click with numbers measured on this machine, leads back to
  // the wing, and is saved (checked again after the relaunch).
  const plot = await p.evaluate(() => ([...document.querySelectorAll('#panel p')].map((e) => e.textContent).find((t) => / · tile \d+, \d+/.test(t)) || '').match(/wing (-?\d+), (-?\d+)/)?.slice(1, 3).join(':'));
  await p.selectOption('#build-kind', 'server_room');
  await click(p, 'Build here');
  await p.waitForTimeout(400);
  const raised = await p.evaluate(() => ({
    said: document.getElementById('construction').innerText,
    on: [...document.querySelectorAll('#mall-map [data-building]')].map((g) => g.dataset.wing + ' ' + g.dataset.building),
  }));
  await shot(p, 'accept-2c2-server-room-built');
  await reveal(p, `#mall-map [data-building="server_room"][data-wing="${plot}"]`);
  await p.locator(`#mall-map [data-building="server_room"][data-wing="${plot}"]`).click({ timeout: 5000 });
  await p.waitForFunction(() => /Not a simulation\./.test(document.getElementById('panel').innerText), null, { timeout: 10000 });
  const room = await p.evaluate(() => document.getElementById('panel').innerText);
  await shot(p, 'accept-2c3-server-room');
  await click(p, 'Back to the wing');
  const wingAgain = await p.evaluate(() => document.getElementById('panel').innerText);
  check('A Server Room built in a wing stands on the map and opens measured numbers', !!plot && raised.on.includes(plot + ' server_room') && /This wing has a Server Room/.test(raised.said) &&
    /^Server Room · this device/m.test(room) && /Memory in use: \d+ of \d+ MB/.test(room) && /\d+ processes · \d+ MB working set/.test(room) && /This wing has a Server Room/.test(wingAgain),
    { plot, on: raised.on, room: room.slice(0, 300) });
  await click(p, 'Return to the Atrium');
  await p.waitForTimeout(600);
  const back = await world();
  check('Return to the Atrium restores the home view', back.place === 'PIXEL EDITION / ATRIUM' && !back.camera && back.hub && back.atrium === 144 && back.wings <= home.wings + 4,
    { wings: back.wings, homeWings: home.wings, nodes: back.nodes });

  // The sample check, then Export patch with Save As stubbed in the main process.
  await click(p, '02 Storefront'); await p.waitForTimeout(2500);
  await click(p, 'Claim sample');
  await click(p, '03 Arcade QA'); await p.waitForTimeout(2500);
  await click(p, 'Approve and run local check'); await p.waitForTimeout(1500);
  const target = path.join(out, 'closing-shift.patch');
  await app.evaluate(({ dialog }, t) => {
    globalThis.__saveCalls = [];
    dialog.showSaveDialog = async (_w, o) => { globalThis.__saveCalls.push(o); return { canceled: false, filePath: t }; };
  }, target);
  await click(p, 'Export patch…'); await p.waitForTimeout(500);
  const calls = await app.evaluate(() => globalThis.__saveCalls);
  check('Export writes the patch', (await status(p)).includes('Patch exported.') && fs.existsSync(target) && fs.statSync(target).size > 0,
    { bytes: fs.existsSync(target) ? fs.statSync(target).size : 0 });
  check('Save As asks for a .patch file', calls.length === 1 && calls[0].filters?.some((f) => f.extensions.includes('patch')), calls[0]?.defaultPath);
  const exported = fs.readFileSync(target, 'utf8');
  await click(p, 'Export patch…'); await p.waitForTimeout(500);
  check('Export refuses an existing name', (await status(p)).some((s) => s.startsWith('Choose a new name')) && fs.readFileSync(target, 'utf8') === exported);
  await app.evaluate(({ dialog }) => { dialog.showSaveDialog = async () => ({ canceled: true }); });
  await click(p, 'Export patch…'); await p.waitForTimeout(500);
  check('Cancelled Save As writes nothing', (await status(p)).includes('Export cancelled.'));
  const receiptId = ((await bodyText(p)).match(/#\d+/) || [])[0];

  const metrics = await app.evaluate(({ app: a }) => a.getAppMetrics().map((m) => m.memory.workingSetSize));
  const mb = Math.round(metrics.reduce((s, kb) => s + kb, 0) / 1024);
  check('All Electron processes under 1500 MB working set', mb < 1500, { mb, processes: metrics.length });

  // M2: a nightly Night Shift series through the real window and the main-process allowlist. It starts
  // tomorrow so nothing can dispatch during this run, and it is cancelled before the relaunch. This runs
  // after the receipt id is read above, because the Night Shift list prints its own "#" ids.
  await click(p, '03 Arcade QA');
  await p.waitForSelector('#night-repeat', { timeout: 10000 });
  const tomorrow = new Date(Date.now() + 86400000);
  await p.fill('#night-when', new Date(tomorrow.getTime() - tomorrow.getTimezoneOffset() * 60000).toISOString().slice(0, 16));
  await p.selectOption('#night-repeat', '3');
  const hud = () => p.evaluate(() => document.getElementById('hud-shifts').textContent);
  const hudBecomes = (text) => p.waitForFunction((t) => document.getElementById('hud-shifts').textContent === t, text, { timeout: 5000 }).catch(() => {});
  const seriesButtons = () => p.getByRole('button', { name: /^Cancel nightly series #\d+$/ });
  await click(p, 'Approve nightly Night Shift series');
  await hudBecomes('NIGHT SHIFTS QUEUED 3');
  const nightsShown = ((await bodyText(p)).match(/night \d of 3/g) || []).length;
  check('Nightly series queues one shift per night', nightsShown === 3 && await hud() === 'NIGHT SHIFTS QUEUED 3' && await seriesButtons().count() === 1,
    { nightsShown, hud: await hud() });
  if (await seriesButtons().count()) await seriesButtons().first().click({ timeout: 10000 });
  await hudBecomes('NIGHT SHIFTS QUEUED 0');
  check('Cancelling the series empties the queue', await hud() === 'NIGHT SHIFTS QUEUED 0' && await seriesButtons().count() === 0 &&
    /3 queued nights of the series cancelled\./.test(await bodyText(p)), { hud: await hud() });
  await shot(p, 'accept-2d-night-series');

  // Colony: a labelled simulation layered on the real crew. Hire one profile in Staff Tower, then
  // found a faction and move that crew member into it, all through the window and the allowlist.
  await click(p, '01 Atrium'); await p.waitForTimeout(2500);
  await click(p, 'Staff Tower');
  await p.getByPlaceholder('e.g. Stockroom reviewer').fill('Quill');
  await click(p, 'Create staff profile'); await p.waitForTimeout(500);
  await click(p, 'Colony');
  await p.waitForSelector('[data-colony-crew]', { timeout: 10000 });
  await p.getByLabel('New faction name').fill('Night Owls');
  await click(p, 'Found faction');
  await p.waitForFunction(() => /Night Owls · 0 members/.test(document.body.innerText), null, { timeout: 5000 }).catch(() => {});
  const owls = await p.evaluate(() => [...document.querySelectorAll('[data-faction]')].find((li) => li.textContent.includes('Night Owls'))?.getAttribute('data-faction'));
  if (owls) await p.selectOption('select[aria-label="Faction for Quill"]', owls);
  await p.waitForFunction(() => /Sim: Night Owls/.test(document.getElementById('crew-roster').innerText), null, { timeout: 5000 }).catch(() => {});
  const colony = await p.evaluate(() => ({ panel: document.getElementById('panel').innerText, dock: document.getElementById('colony-stats').textContent,
    roster: document.getElementById('crew-roster').innerText, lamp: !!document.querySelector('#crew-roster .lamp.on'), avatars: document.querySelectorAll('[data-crew]').length }));
  check('Colony is a labelled simulation that changes only game state', /^Simulation\./m.test(colony.panel) && /Night Owls · 1 member/.test(colony.panel) &&
    /^Tick \d+ · rations \d+/.test(colony.dock) && /Sim: Night Owls/.test(colony.roster) && !colony.lamp && colony.avatars === 1, colony);
  await shot(p, 'accept-2d-colony');

  // Crew chat: clicking an avatar on the floor opens its inspect card, and the card's Talk opens a
  // chat with that crew member. No model is reached until the user approves a message, so here
  // nothing is sent and nothing is stored.
  await click(p, 'Back to Atrium'); await p.waitForTimeout(600);
  const viaAvatar = await p.locator('[data-crew] .pixel-sprite').first().click({ timeout: 5000 })
    .then(() => p.waitForSelector('#inspect[data-kind="crew"]', { timeout: 5000 }))
    .then(() => p.locator('#inspect button[aria-label^="Talk to "]').click({ timeout: 5000 })).then(() => true, () => false);
  if (!viaAvatar) await p.getByRole('button', { name: 'Talk to Quill', exact: true }).click({ timeout: 5000 }).catch(() => {});
  await p.waitForSelector('textarea[aria-label="Message to Quill"]', { timeout: 10000 }).catch(() => {});
  const sendButton = () => p.getByRole('button', { name: /^Approve and send to / });
  const disabledAtFirst = await sendButton().isDisabled().catch(() => false);
  await click(p, 'Find installed models'); await p.waitForTimeout(800);
  const chat = await p.evaluate(() => ({ panel: document.getElementById('panel').innerText, notice: document.getElementById('notice').textContent }));
  check('Crew chat opens from an avatar and sends nothing before approval', viaAvatar && /^Crew chat/m.test(chat.panel) &&
    /can only talk/.test(chat.panel) && /No messages yet\. Say hello to Quill\./.test(chat.panel) && disabledAtFirst &&
    /Ollama is not running locally|Local model list loaded|No eligible local model/.test(chat.notice), { ...chat, viaAvatar, disabledAtFirst });
  await shot(p, 'accept-2d-crew-chat');

  // Command Mode: the real harness behind the window (IPC, runner, live events). A scripted crew,
  // labelled and using no model, is given a task; it asks to write and writes only after approval.
  await click(p, 'Back to Atrium'); await p.waitForTimeout(400);
  await p.locator('#command-open').click({ timeout: 5000 }).catch(() => {});
  await p.selectOption('[aria-label="Starter crew provider"]', 'scripted', { timeout: 10000 }).catch(() => {});
  await p.waitForTimeout(600);
  await click(p, 'Create starter crew').catch(() => {});
  await p.waitForSelector('[aria-label="Open Command Mode for Kit"]', { timeout: 10000 }).catch(() => {});
  await p.fill('[aria-label="New project name"]', 'Moon garden', { timeout: 5000 }).catch(() => {});
  await click(p, 'Create project').catch(() => {});
  await p.waitForSelector('[aria-label="Task goal"]', { timeout: 10000 }).catch(() => {});
  await p.selectOption('[aria-label="Task agent"]', { label: 'Kit · Engineer' }, { timeout: 5000 }).catch(() => {});
  await p.fill('[aria-label="Task title"]', 'Start a log', { timeout: 5000 }).catch(() => {});
  await p.fill('[aria-label="Task goal"]', 'Write the colony log.', { timeout: 5000 }).catch(() => {});
  await click(p, 'Queue task').catch(() => {});
  const asked = await p.getByRole('button', { name: 'Approve this write', exact: true }).waitFor({ timeout: 15000 }).then(() => true, () => false);
  const logFile = path.join(prof, 'harness', 'workspaces', 'moon-garden', 'colony-log.md');
  const before = await p.evaluate(() => ({ agents: document.querySelectorAll('[data-crew^="h:"] [data-sprite="avatar"]').length,
    waiting: document.querySelector('[data-crew^="h:"][data-agent-state="approval"]')?.getAttribute('data-status') ?? null,
    roster: document.getElementById('crew-roster').innerText }));
  const writtenEarly = fs.existsSync(logFile);
  // From here every change to the panel is watched. Each live event redraws Command Mode, and its
  // section has to stay on screen while the next one is made: a panel that empties for a moment
  // flashes, and a look that falls in that moment finds nothing (this step once failed that way).
  // Nor may a live event freeze the section (inert): a frozen field drops a click and the typing
  // after it without a word, which once left the Engineering Lab's Program at its default. Only the
  // redraw that follows the approval, the one action taken here, may freeze it.
  await p.evaluate(() => {
    const panel = document.getElementById('panel'), seen = window.__commandRedraws = { redraws: 0, empty: 0, frozen: 0 };
    const watch = new MutationObserver((changes) => {
      if (changes.some((c) => c.target === panel)) seen.redraws++;
      if (!panel.querySelector('.command-mode')) seen.empty++;
      seen.frozen += changes.filter((c) => c.type === 'attributes' && c.oldValue === null && c.target.inert).length;
    });
    watch.observe(panel, { childList: true, subtree: true, attributeFilter: ['inert'], attributeOldValue: true });
    seen.stop = () => watch.disconnect();
  });
  await click(p, 'Approve this write').catch(() => {});
  // The task's line and the activity list are waited for and read in one look at the panel.
  const after = await p.waitForFunction(() => {
    const said = document.getElementById('panel').innerText;
    return /Start a log · Kit · done/.test(said) && /scripted step \(not AI\)/.test(said) ? said : false;
  }, null, { timeout: 15000 }).then((said) => said.jsonValue(), () => p.evaluate(() => document.getElementById('panel').innerText));
  const wrote = asked && before.agents === 3 && before.waiting === 'review' &&
    /scripted, not AI/.test(before.roster) && !writtenEarly && /Start a log · Kit · done/.test(after) && /scripted step \(not AI\)/.test(after) &&
    /scripted demo \(not AI\)/.test(fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8') : '');
  check('Command Mode runs a labelled scripted agent through a write approval', wrote,
    { asked, ...before, writtenEarly, written: fs.existsSync(logFile), panel: wrote ? undefined : after });
  // The last live events of the task are followed by one more redraw a quarter of a second later.
  await p.waitForTimeout(700);
  const redrawn = await p.evaluate(() => {
    const seen = window.__commandRedraws;
    seen.stop(); delete window.__commandRedraws;
    return { redraws: seen.redraws, empty: seen.empty, frozen: seen.frozen };
  });
  check('Command Mode keeps its section on screen while live events redraw it', redrawn.redraws > 0 && redrawn.empty === 0, redrawn);
  check('Command Mode stays usable while live events redraw it', redrawn.frozen <= 1, redrawn);
  await shot(p, 'accept-2d-command-mode');
  // On a small screen (hosted Windows is 1024x768) the colonist bar once ran under the console,
  // hiding colonists' buttons, and the header pushed the page sideways.
  const fit = await p.evaluate(() => {
    const desk = document.getElementById('desk'), bar = document.getElementById('crew-roster').getBoundingClientRect();
    return { barRight: Math.round(bar.right), deskLeft: desk.classList.contains('collapsed') ? null : Math.round(desk.getBoundingClientRect().left),
      sideways: document.documentElement.scrollWidth - innerWidth, mast: Math.round(document.querySelector('.mast').getBoundingClientRect().height) };
  });
  check('The colonist bar stops at the console and the page does not scroll sideways', fit.deskLeft !== null && fit.barRight <= fit.deskLeft &&
    fit.sideways <= 0, fit);

  // Every action leaves the keyboard on the panel's heading, and a live event then redraws the open
  // panel. The heading has to keep the keyboard through that. A department made and removed again is
  // two live events and leaves nothing behind.
  const headingKept = await p.evaluate(async () => {
    const w = (await window.mall.call('summary')).worldId, section = () => document.querySelector('#panel .command-mode');
    document.querySelector('#panel h2').focus();
    const first = document.activeElement?.tagName ?? null;
    section().dataset.before = '1';
    const made = await window.mall.scopedCall(w, 'harnessDepartmentCreate', { name: 'Passing through' });
    await window.mall.scopedCall(w, 'harnessDepartmentRemove', made.id);
    for (let i = 0; i < 100 && section()?.dataset.before; i++) await new Promise((r) => setTimeout(r, 100));
    const on = document.activeElement;
    return { first, redrawn: !!section() && !section().dataset.before, on: on?.tagName ?? null, heading: !!on && on === document.querySelector('#panel h2') };
  }).catch((e) => ({ error: String(e) }));
  check('The panel’s heading keeps the keyboard when a live event redraws the panel', headingKept.first === 'H2' && headingKept.redrawn && headingKept.heading, headingKept);

  // M5 management: a department, Kit in it, the task board filtered to it and the usage table.
  await p.fill('[aria-label="New department name"]', 'Builders', { timeout: 5000 }).catch(() => {});
  await click(p, 'Create department').catch(() => {});
  await p.waitForSelector('[data-department]', { timeout: 10000 }).catch(() => {});
  await p.locator('[aria-label="Open Command Mode for Kit"]').click({ timeout: 5000 }).catch(() => {});
  // The panel redraws on live events, so the choice is made again until the panel shows it. (These
  // checks once failed on hosted Windows; the cause was its 1024x768 screen, pinned by the fit check.)
  let tries = 0;
  for (; tries < 5; tries++) {
    await p.selectOption('[aria-label="Kit department"]', { label: 'Builders' }, { timeout: 5000 }).catch(() => {});
    if (await p.waitForFunction(() => /Builders · Kit/.test(document.getElementById('panel').innerText), null, { timeout: 4000 }).then(() => true, () => false)) break;
  }
  for (let i = 0; i < 5; i++) {
    await p.selectOption('[aria-label="Board department"]', { label: 'Builders' }, { timeout: 5000 }).catch(() => {});
    if (await p.waitForFunction(() => document.querySelectorAll('[data-column="done"] [data-task]').length > 0, null, { timeout: 4000 }).then(() => true, () => false)) break;
  }
  await p.waitForTimeout(600);
  const board = await p.evaluate(() => ({
    done: [...document.querySelectorAll('[data-column="done"] [data-task]')].map((li) => li.textContent.split(' · ')[0]),
    other: document.querySelectorAll('.task-board [data-task]').length,
    kit: [...document.querySelectorAll('table.usage tr')].map((tr) => [...tr.children].map((c) => c.textContent)).find((r) => r[0] === 'Kit') ?? null,
    dept: [...document.querySelectorAll('table.usage tr')].map((tr) => tr.children[0]?.textContent).includes('Department Builders'),
    panel: document.getElementById('panel').innerText.slice(0, 400) }));
  check('Command Mode puts Kit in a department and the task board and usage follow it', board.done.join() === 'Start a log' && board.other === 1 &&
    board.kit?.slice(1, 3).join() === '1,1' && board.dept, { ...board, tries, panel: board.done.length ? undefined : board.panel });
  await shot(p, 'accept-2d-task-board');

  // M6 memory: the finished task's report is in the archive; a note is saved and found by search.
  await p.getByRole('button', { name: /^Open the memory archive/ }).click({ timeout: 5000 }).catch(() => {});
  await p.waitForSelector('.memory-list', { timeout: 10000 }).catch(() => {});
  const filed = await p.evaluate(() => document.querySelector('.memory-list')?.innerText ?? '');
  await p.fill('[aria-label="Memory title"]', 'Quiet hours', { timeout: 5000 }).catch(() => {});
  await p.fill('[aria-label="Memory text"]', 'No construction after midnight.', { timeout: 5000 }).catch(() => {});
  await click(p, 'Save memory').catch(() => {});
  await p.waitForFunction(() => document.querySelectorAll('[data-memory]').length === 2, null, { timeout: 10000 }).catch(() => {});
  await p.fill('[aria-label="Search memories"]', 'midnight', { timeout: 5000 }).catch(() => {});
  await click(p, 'Search').catch(() => {});
  await p.waitForFunction(() => document.querySelectorAll('[data-memory]').length === 1, null, { timeout: 10000 }).catch(() => {});
  const found = await p.evaluate(() => [...document.querySelectorAll('[data-memory] strong')].map((s) => s.textContent));
  check('The Memory Archive holds the finished task’s report and finds a saved note by search',
    /Start a log/.test(filed) && /report of “Start a log” by Kit \(scripted, not AI\)/.test(filed) && found.join() === 'Quiet hours', { filed, found });
  await shot(p, 'accept-2d-memory-archive');

  // M7 automation: a Daily digest workflow from the template, run by hand; its agent station is a
  // real task (the scripted crew asks to write, approved in Command Mode) and the run is archived.
  await p.click('#command-open', { timeout: 5000 }).catch(() => {});
  await p.getByRole('button', { name: /^Open the Automation Plant/ }).click({ timeout: 10000 }).catch(() => {});
  await p.waitForSelector('.automation-new', { timeout: 10000 }).catch(() => {});
  await p.selectOption('[aria-label="Template"]', 'daily-digest', { timeout: 5000 }).catch(() => {});
  await p.selectOption('[aria-label="Agent for every station"]', { label: 'Kit' }, { timeout: 5000 }).catch(() => {});
  await p.fill('[aria-label="Workflow name"]', 'Morning digest', { timeout: 5000 }).catch(() => {});
  await click(p, 'Create workflow').catch(() => {});
  await p.waitForSelector('[data-open-workflow] .wf-station', { timeout: 10000 }).catch(() => {});
  const made = await p.evaluate(() => ({ stations: document.querySelectorAll('.wf-station').length, off: document.querySelector('[data-workflow]')?.dataset.on }));
  await click(p, 'Run now').catch(() => {});
  await p.waitForSelector('[data-step="digest"][data-status="running"]', { timeout: 10000 }).catch(() => {});
  await p.click('#command-open', { timeout: 5000 }).catch(() => {});
  const gated = await p.getByRole('button', { name: 'Approve this write', exact: true }).waitFor({ timeout: 15000 }).then(() => true, () => false);
  await click(p, 'Approve this write').catch(() => {});
  await p.waitForFunction(() => /Morning digest · Digest · Kit · done/.test(document.getElementById('panel').innerText), null, { timeout: 15000 }).catch(() => {});
  await p.getByRole('button', { name: /^Open the Automation Plant/ }).click({ timeout: 10000 }).catch(() => {});
  await p.waitForSelector('[data-step="archive"][data-status="done"]', { timeout: 15000 }).catch(() => {});
  const ran = await p.evaluate(async () => {
    const w = (await window.mall.call('summary')).worldId, state = await window.mall.scopedCall(w, 'harnessState');
    const project = state.projects.find((x) => x.name === 'Moon garden');
    return { runs: (await window.mall.scopedCall(w, 'harnessWorkflowRuns', null)).map((r) => r.status),
      archived: (await window.mall.scopedCall(w, 'harnessMemories', { scope: 'project', ownerId: project?.id, q: 'Morning digest' })).memories.map((m) => m.title),
      archiveBelt: !!document.querySelector('.production-floor [data-from="digest"][data-to="archive"]'),
      archivedMachine: !!document.querySelector('[data-machine="archive"][data-phase="done"]'),
      stations: [...document.querySelectorAll('.wf-station')].map((x) => x.dataset.step + ':' + x.dataset.status),
      memories: (await window.mall.scopedCall(w, 'harnessMemories', {})).total };
  });
  check('The Automation Plant runs a Daily digest workflow through a real agent task and archives the run',
    made.stations === 2 && made.off === 'false' && gated && ran.runs.join() === 'done' && ran.stations.join() === 'digest:done,archive:done' &&
    ran.archiveBelt && ran.archivedMachine && ran.archived.some((x) => /Morning digest/.test(x)), { made, gated, ...ran });
  await shot(p, 'accept-2d-automation-plant');

  // Recover through the UI. The original selection and its finished run must survive.
  await p.click('.blueprint-review summary', { timeout: 10000 });
  await p.fill('[aria-label="Recovered workflow name"]', 'Spare digest', { timeout: 5000 });
  await click(p, 'Save disabled copy');
  await p.waitForFunction(() => document.querySelectorAll('[data-workflow]').length === 2, null, { timeout: 10000 });
  const savedLayout = await p.evaluate(async () => {
    const world = (await window.mall.call('summary')).worldId;
    const flows = await window.mall.scopedCall(world, 'harnessWorkflows');
    const original = flows.find(w => w.name === 'Morning digest'), copy = flows.find(w => w.name === 'Spare digest');
    return { originalOpen: document.querySelector('[data-open-workflow]')?.dataset.openWorkflow === original.id,
      sameStations: JSON.stringify(original.steps) === JSON.stringify(copy.steps),
      disabled: !copy.enabled && !copy.schedule && !copy.trigger && !copy.nextRunAt,
      untouched: original.lastRun?.status === 'done' && copy.lastRun === null };
  });
  check('Saving a disabled production line copies the stations without running them', Object.values(savedLayout).every(Boolean), savedLayout);

  // M8 engineering lab: a repository for Moon garden, a check added through the native
  // confirmation (stubbed here, and it must show the exact command), run by hand, and the file
  // it wrote committed. Nothing is pushed anywhere.
  await app.evaluate(({ dialog }) => {
    globalThis.__boxes = [];
    dialog.showMessageBox = async (_w, o) => { globalThis.__boxes.push({ message: o.message, detail: o.detail }); return { response: 0 }; };
  });
  await p.click('#command-open', { timeout: 5000 }).catch(() => {});
  await p.getByRole('button', { name: /^Open the Engineering Lab/ }).click({ timeout: 10000 }).catch(() => {});
  const labPanel = p.locator('.engineering-lab');
  const labProject = labPanel.getByLabel('Lab project', { exact: true });
  if (await labProject.locator('option:checked').textContent() !== 'Moon garden') {
    // Wait for the newly mounted panel, not just the old select's new value.
    const previous = await labPanel.elementHandle({ timeout: 10000 });
    await labProject.selectOption({ label: 'Moon garden' }, { timeout: 10000 });
    await p.waitForFunction((oldPanel) => !oldPanel.isConnected, previous, { timeout: 15000 });
    await previous.dispose();
  }
  await labProject.locator('option:checked', { hasText: 'Moon garden' }).waitFor({state:'attached',timeout:10000});
  const labButton = (name) => labPanel.getByRole('button', { name, exact: true });
  // Harness events can repaint this panel between actions. Use locators that
  // resolve against the current panel, and require each durable result.
  const labSnapshot = (panel) => {
    const active = panel.querySelector('.engineering-lab');
    return { repo: active?.querySelector('[data-repo]')?.dataset.repo,
      commits: [...(active?.querySelectorAll('[data-commit]') ?? [])].map((li) => li.textContent.split(' · ').pop()),
      runs: [...(active?.querySelectorAll('[data-run-status]') ?? [])].map((li) => li.dataset.runStatus),
      clean: /No uncommitted changes/.test(active?.querySelector('.lab-repo')?.innerText ?? '') };
  };
  let lab;
  try {
    await labButton('Start a repository').click({ timeout: 10000 });
    await labPanel.locator('[data-repo="yes"]').waitFor({ timeout: 15000 });
    await labPanel.getByLabel('Program', { exact: true }).fill('node');
    await labPanel.getByLabel('Arguments, one per line', { exact: true })
      .fill('-e\nrequire("fs").writeFileSync("garden.txt","ok");console.log("garden ok")');
    await labButton('Add check…').click({ timeout: 10000 });
    await labPanel.locator('[data-check="test"]').getByRole('button', { name: 'Run now', exact: true }).click({ timeout: 15000 });
    await labPanel.locator('[data-run-status="passed"]').waitFor({ timeout: 20000 });
    await labPanel.locator('[data-change="garden.txt"]').waitFor({ timeout: 10000 });
    await labPanel.getByLabel('Commit message', { exact: true }).fill('Add the garden note');
    await labButton('Commit changes').click({ timeout: 10000 });
    // Snapshot and validate in the same animation turn, so a brief blank
    // panel between async mounts cannot erase a successfully observed result.
    lab = await p.waitForFunction(() => {
      const panel = document.getElementById('panel');
      const active = panel.querySelector('.engineering-lab');
      if (!active) return false;
      const repo = active.querySelector('[data-repo]');
      const commits = [...active.querySelectorAll('[data-commit]')].map((li) => li.textContent.split(' · ').pop());
      const runs = [...active.querySelectorAll('[data-run-status]')].map((li) => li.dataset.runStatus);
      const clean = /No uncommitted changes/.test(repo?.innerText ?? '');
      return (repo?.dataset.repo === 'yes' && commits.length === 2 && runs.join() === 'passed' && clean)
        ? { repo: 'yes', commits, runs, clean } : false;
    }, null, { timeout: 15000 }).then((handle) => handle.jsonValue());
  } catch (error) {
    lab = { ...await p.locator('#panel').evaluate(labSnapshot), failure: String(error.message).slice(0, 800),
      notice: await p.locator('#notice').textContent() };
  }
  const boxes = await app.evaluate(() => globalThis.__boxes);
  check('The Engineering Lab starts a repository, adds a confirmed check, runs it and commits what it wrote',
    !lab.failure && lab.repo === 'yes' && lab.runs.join() === 'passed' && lab.commits.join() === 'Add the garden note,Start of the project repository' && lab.clean &&
    boxes.length === 1 && /Add the check “test” for Moon garden/.test(boxes[0].message) && /Command: node -e .*garden\.txt.*not in a sandbox/s.test(boxes[0].detail), { lab, boxes });
  await shot(p, 'accept-2d-engineering-lab');

  // M9 Plugin Store: install the catalog's Text Tally after reviewing what it may do, run its
  // WebAssembly tool in the sandboxed child process, then turn on the Night Shift Pack's theme.
  await p.click('#command-open', { timeout: 5000 }).catch(() => {});
  await p.getByRole('button', { name: /^Open the Plugin Store/ }).click({ timeout: 10000 }).catch(() => {});
  await p.waitForSelector('.plugin-store', { timeout: 10000 }).catch(() => {});
  const install = async (id) => {
    await p.locator(`[data-catalog="${id}"]`).getByRole('button', { name: 'Review and install…', exact: true }).click({ timeout: 10000 }).catch(() => {});
    await p.waitForTimeout(400);
    await p.locator(`[data-catalog="${id}"]`).getByRole('button', { name: 'Install now', exact: true }).click({ timeout: 10000 }).catch(() => {});
    await p.waitForSelector(`[data-plugin="${id}"][data-enabled="yes"]`, { timeout: 10000 }).catch(() => {});
  };
  await install('text-tally');
  const reviewed = await p.evaluate(() => [...document.querySelectorAll('[data-plugin="text-tally"] [data-permission]')].map((li) => li.dataset.permission));
  await p.fill('[aria-label="Text for tally"]', 'moon garden\nnight shift\n', { timeout: 5000 }).catch(() => {});
  await click(p, 'Run tally').catch(() => {});
  await p.waitForSelector('.plugin-result', { timeout: 15000 }).catch(() => {});
  const tally = await p.evaluate(() => { const r = document.querySelector('.plugin-result'); return { ok: r?.dataset.ok, text: r?.textContent ?? '' }; });
  await install('night-shift-pack');
  await p.selectOption('[aria-label="Colour theme"]', { label: 'Deep Teal (Night Shift Pack)' }, { timeout: 5000 }).catch(() => {});
  await p.waitForTimeout(800);
  const themed = await p.evaluate(() => ({ on: document.documentElement.classList.contains('plugin-theme'), bg: document.documentElement.style.getPropertyValue('--bg') }));
  check('The Plugin Store installs a catalog plugin, runs its sandboxed tool and applies a plugin theme',
    reviewed.join() === 'compute,workspace:read' && tally.ok === 'yes' && /^lines 2, words 4, bytes 24\n\(\d+ ms, sandboxed\)$/.test(tally.text) &&
    themed.on && themed.bg === '#071a1c', { reviewed, tally, themed });
  await shot(p, 'accept-2e-plugin-store');

  // M10 Relay Tower: open the worker link on this computer, make a one-time join code, enroll a real
  // worker process with it, run an agent's model calls on that worker (the scripted demo, labelled)
  // while its write still waits for approval here, and see the job recorded as done on the worker.
  await p.click('#command-open', { timeout: 5000 }).catch(() => {});
  await p.getByRole('button', { name: /^Open the Relay Tower/ }).click({ timeout: 10000 }).catch(() => {});
  await p.waitForSelector('.relay-link', { timeout: 10000 }).catch(() => {});
  const relayPort = await freePort();
  await p.fill('[aria-label="Worker link port"]', String(relayPort), { timeout: 5000 }).catch(() => {});
  await click(p, 'Open the link').catch(() => {});
  await p.waitForSelector('.relay-link[data-listening="yes"]', { timeout: 10000 }).catch(() => {});
  await click(p, 'Make a join code').catch(() => {});
  const joinLine = await p.locator('.relay-code').textContent({ timeout: 10000 }).catch(() => '');
  const [joinExe, joinArgs] = workerCommand(['join', joinLine.split(' ').pop(), '--name', 'accept-worker', '--state', workerDir]);
  const joined = await new Promise((done) => execFile(joinExe, joinArgs, { env: workerEnv(), timeout: 30000 }, (e, so, se) => done({ ok: !e, out: String(so) + String(se) })));
  const [runExe, runArgs] = workerCommand(['run', '--state', workerDir]);
  worker = spawn(runExe, runArgs, { env: workerEnv(), stdio: ['ignore', 'pipe', 'pipe'] });
  worker.stdout.on('data', (d) => { workerLog += d; }); worker.stderr.on('data', (d) => { workerLog += d; });
  await click(p, 'Hide the code').catch(() => {});
  const onlineAt = Date.now();
  let online = false;
  while (!online && Date.now() - onlineAt < 30000) {
    online = await p.evaluate(async () => (await window.mall.scopedCall((await window.mall.call('summary')).worldId, 'harnessWorkers')).online === 1).catch(() => false);
    if (!online) await p.waitForTimeout(250);
  }
  await click(p, 'Back to Atrium').catch(() => {});
  await p.locator('#command-open').click({ timeout: 5000 }).catch(() => {});
  await p.locator('details.add-agent > summary').click({ timeout: 5000 }).catch(() => {});
  await p.fill('[aria-label="New agent name"]', 'Relay', { timeout: 5000 }).catch(() => {});
  await p.selectOption('[aria-label="New agent provider"]', 'scripted', { timeout: 10000 }).catch(() => {});
  await p.waitForTimeout(400);
  const runsOn = await p.evaluate(() => [...document.querySelectorAll('[aria-label="New agent runs on"] option')].map((o) => o.textContent));
  await p.selectOption('[aria-label="New agent runs on"]', 'any', { timeout: 10000 }).catch(() => {});
  await p.waitForTimeout(400);
  await click(p, 'Add agent').catch(() => {});
  await p.waitForSelector('[aria-label="Open Command Mode for Relay"]', { timeout: 10000 }).catch(() => {});
  await p.fill('[aria-label="New project name"]', 'Relay yard', { timeout: 5000 }).catch(() => {});
  await click(p, 'Create project').catch(() => {});
  await p.waitForTimeout(400);
  await p.selectOption('[aria-label="Task agent"]', { label: 'Relay · Engineer' }, { timeout: 5000 }).catch(() => {});
  await p.fill('[aria-label="Task title"]', 'Relay log', { timeout: 5000 }).catch(() => {});
  await p.fill('[aria-label="Task goal"]', 'Write the colony log from the worker.', { timeout: 5000 }).catch(() => {});
  await click(p, 'Queue task').catch(() => {});
  const relayAsked = await p.getByRole('button', { name: 'Approve this write', exact: true }).waitFor({ timeout: 20000 }).then(() => true, () => false);
  const relayFile = path.join(prof, 'harness', 'workspaces', 'relay-yard', 'colony-log.md');
  const relayEarly = fs.existsSync(relayFile);
  await click(p, 'Approve this write').catch(() => {});
  await p.waitForFunction(() => /Relay log · Relay · done/.test(document.getElementById('panel').innerText), null, { timeout: 20000 }).catch(() => {});
  await p.getByRole('button', { name: /^Open the Relay Tower/ }).click({ timeout: 10000 }).catch(() => {});
  await p.waitForSelector('.relay-jobs li[data-job="done"]', { timeout: 10000 }).catch(() => {});
  const relay = await p.evaluate(async () => {
    const w = (await window.mall.call('summary')).worldId, s = await window.mall.scopedCall(w, 'harnessState');
    return { card: document.querySelector('.relay-card')?.innerText ?? '', online: document.querySelector('.relay-card')?.dataset.online ?? null,
      jobs: [...document.querySelectorAll('.relay-jobs li')].map((li) => li.dataset.job + ' ' + li.innerText),
      label: s.agents.find((a) => a.name === 'Relay')?.providerLabel ?? null,
      task: s.tasks.find((t) => t.title === 'Relay log')?.status ?? null };
  });
  check('The Relay Tower enrolls a real worker process and an agent’s model calls run on it, with the write still approved here',
    joined.ok && /Enrolled as "accept-worker"/.test(joined.out) && online && relay.online === 'yes' && /accept-worker · online/.test(relay.card) &&
    JSON.stringify(runsOn) === JSON.stringify(['This computer', 'Any worker (Relay Tower)', 'Worker accept-worker']) && /on any worker/.test(relay.label ?? '') &&
    relayAsked && !relayEarly && relay.task === 'done' && fs.existsSync(relayFile) &&
    relay.jobs.length >= 2 && relay.jobs.every((j) => /^done .*the scripted demo · Done on accept-worker/.test(j)),
    { joined, online, runsOn, relay, relayAsked, relayEarly, worker: workerLog.slice(-600) });
  await shot(p, 'accept-2f-relay-tower');

  // R4 Crew Quarters: Moss reviews June's finished task through a real workflow, with both writes
  // approved by the user. While June's task is open her card shows the job record and no off-duty
  // story. After the review the pair can be saved as a suggestion, and the home scene and its
  // decoration (simulation) are offered. Checked again after the relaunch.
  await click(p, 'Back to Atrium').catch(() => {});
  // June's row holds the keyboard while her task starts. The live events redraw the roster, and her
  // row, a new element by then, has to hold the keyboard still.
  await p.evaluate(() => { const row = document.querySelector('#crew-roster [aria-label="Inspect June"]'); row.dataset.before = '1'; row.focus(); }).catch(() => {});
  const crewSetup = await p.evaluate(async () => {
    const w = (await window.mall.call('summary')).worldId, call = (...a) => window.mall.scopedCall(w, ...a);
    const s = await call('harnessState'), id = (name) => s.agents.find((a) => a.name === name)?.id;
    const project = s.projects.find((x) => x.name === 'Moon garden');
    const flow = await call('harnessWorkflowFromTemplate', { templateId: 'review-on-done', projectId: project.id, agentId: id('Moss') });
    await call('harnessWorkflowSave', flow.id, { enabled: true, reviewToken:flow.reviewToken });
    await call('harnessTaskCreate', { agentId: id('June'), projectId: project.id, title: 'File the directories', goal: 'File the old shop directories in the colony log.' });
    return { june: id('June'), moss: id('Moss'), flow: flow.id, tasks: s.tasks.length };
  }).catch((e) => ({ error: String(e) }));
  const approveFor = (agentId) => p.evaluate(async (id) => {
    const w = (await window.mall.call('summary')).worldId;
    for (let i = 0; i < 100; i++) {
      const a = (await window.mall.scopedCall(w, 'harnessState')).approvals.find((x) => x.agentId === id);
      if (a) { await window.mall.scopedCall(w, 'harnessDecide', a.id, 'approved'); return true; }
      await new Promise((r) => setTimeout(r, 200));
    }
    return false;
  }, agentId).catch(() => false);
  await p.waitForFunction(async (id) => (await window.mall.scopedCall((await window.mall.call('summary')).worldId, 'harnessState')).approvals.some((a) => a.agentId === id),
    crewSetup.june, { timeout: 20000 }).catch(() => {});
  await p.waitForFunction(() => !document.querySelector('#crew-roster [data-before]'), null, { timeout: 10000 }).catch(() => {});
  const rowKept = await p.evaluate(() => {
    const on = document.activeElement;
    return { on: on?.getAttribute?.('aria-label') ?? on?.tagName ?? null, redrawn: !document.querySelector('#crew-roster [data-before]'), state: on?.dataset?.status ?? null };
  }).catch((e) => ({ error: String(e) }));
  check('A roster row keeps the keyboard when live events redraw the roster', rowKept.on === 'Inspect June' && rowKept.redrawn, rowKept);
  // An update from the main process redraws the roster, and a redrawn row is a new element: Enter
  // sent to the old one opens nothing. So Enter is pressed on the row as it is now, again if the
  // card has not opened, and the card is read in the step that finds it. `presses` is reported.
  let juneCard = { job: null, state: null, offDuty: null, presses: 0 };
  for (let presses = 1; presses <= 5 && juneCard.state === null; presses++) {
    await p.locator('#crew-roster [aria-label="Inspect June"]').press('Enter', { timeout: 10000 }).catch(() => {});
    juneCard = await p.waitForFunction(() => {
      const job = document.querySelector('#inspect [data-job="open"]');
      return job ? { job: job.textContent, state: job.dataset.job, offDuty: document.querySelector('#inspect [data-off-duty]')?.textContent ?? null } : null;
    }, null, { timeout: 3000 }).then((found) => found.jsonValue()).then((card) => ({ ...card, presses })).catch(() => ({ job: null, state: null, offDuty: null, presses }));
  }
  const juneApproved = await approveFor(crewSetup.june), mossApproved = await approveFor(crewSetup.moss);
  const crewReview = await p.evaluate(async (flowId) => {
    const w = (await window.mall.call('summary')).worldId, call = (...a) => window.mall.scopedCall(w, ...a);
    let v = null, flow = null;
    for (let i = 0; i < 100; i++) {
      v = await call('crewQuarters'); flow = (await call('harnessWorkflows')).find((x) => x.id === flowId);
      if (v.pairs.some((x) => x.review) && flow?.lastRun?.status === 'done') break;
      await new Promise((r) => setTimeout(r, 200));
    }
    // The review is on record: switch the trigger off again, so later tasks in this run start no reviews.
    await call('harnessWorkflowSave', flowId, { enabled: false });
    return { pairs: v.pairs.map((x) => x.review && [x.review.reviewer, x.review.author, x.review.title]), run: flow?.lastRun?.status ?? null };
  }, crewSetup.flow).catch((e) => ({ error: String(e) }));
  await click(p, 'Crew Quarters').catch(() => {});
  await p.waitForSelector('.crew-quarters [data-pair]', { timeout: 10000 }).catch(() => {});
  const both = await p.evaluate(() => document.querySelector('.crew-quarters [data-pair] strong')?.textContent ?? '');
  const beforeStory = await p.evaluate(async () => JSON.stringify((await window.mall.scopedCall((await window.mall.call('summary')).worldId, 'harnessState')).tasks.map((t) => [t.id, t.status])));
  await click(p, 'Save the pairing of ' + both + ' for future reviews').catch(() => {});
  await click(p, 'Watch the scene of ' + both).catch(() => {});
  await click(p, 'Place the decoration of ' + both + ' at home').catch(() => {});
  await p.waitForSelector('.crew-quarters [data-decoration="placed"]', { timeout: 10000 }).catch(() => {});
  const quarters = await p.evaluate(async () => {
    const w = (await window.mall.call('summary')).worldId, s = await window.mall.scopedCall(w, 'harnessState'), v = await window.mall.scopedCall(w, 'crewQuarters');
    const { routineFor } = await import('./crew-routines.mjs'), hour = new Date().getHours(), pair = document.querySelector('.crew-quarters [data-pair]');
    const byId = Object.fromEntries(v.crew.map((c) => [c.id, c]));
    return { heading: document.querySelector('#panel h2')?.textContent ?? '', pair: pair?.innerText ?? '', saved: pair?.dataset.saved ?? null,
      bond: pair?.querySelector('[data-bond]')?.textContent ?? null, scene: pair?.querySelectorAll('[data-scene-line]').length ?? 0,
      decoration: pair?.querySelector('[data-decoration]')?.textContent ?? null,
      // Each crew line, with the off-duty story the routine table gives for this hour (or the one before, across the hour's turn).
      crew: [...document.querySelectorAll('.crew-quarters [data-crew-member]')].map((li) => { const c = byId[li.dataset.crewMember], off = li.querySelector('[data-off-duty]')?.textContent ?? null;
        return { name: c?.name, text: li.innerText, off, fits: [hour, (hour + 23) % 24].some((h) => off === 'Off duty (simulation): ' + routineFor(c, h).doing + '.') }; }),
      pairings: s.pairings.map((x) => x.names.join(' and ')), tasks: JSON.stringify(s.tasks.map((t) => [t.id, t.status])) };
  }).catch((e) => ({ error: String(e) }));
  check('Crew Quarters shows the real job record, then saves a pairing from a completed review and plays the home scene as a labelled simulation',
    !crewSetup.error && juneCard.state === 'open' && juneCard.job === 'Job: “File the directories” · waiting for your approval' && juneCard.offDuty === null &&
    juneApproved && mossApproved && crewReview.run === 'done' && JSON.stringify(crewReview.pairs) === JSON.stringify([['Moss', 'June', 'File the directories']]) &&
    /^(June and Moss|Moss and June)$/.test(both) && quarters.heading === 'Crew Quarters · pairings and off-duty life' && quarters.saved === 'yes' &&
    /Completed review: Moss reviewed June’s finished work \(“File the directories”\)/.test(quarters.pair) && /^Simulation · /.test(quarters.bond ?? '') && quarters.scene >= 2 &&
    /^At home: /.test(quarters.decoration ?? '') && JSON.stringify(quarters.pairings) === JSON.stringify([both]) &&
    quarters.crew.length === 4 && quarters.crew.every((c) => /Idle: no open task\./.test(c.text) && c.fits) && quarters.tasks === beforeStory,
    { crewSetup, juneCard, juneApproved, mossApproved, crewReview, both, quarters });
  await p.evaluate(() => document.querySelector('.crew-quarters [data-pair]')?.scrollIntoView({ block: 'center' })).catch(() => {});
  await shot(p, 'accept-2g-crew-quarters');

  // R5 The optional case, "The missing Platform 13" (fiction), played in the real window. A district
  // shows a case step only when one waits there; a wrong pick costs nothing; the last step boards the
  // ordinary 08 to 12 ride and opens the scene in the casebook, where it can be skipped; either ending
  // draws its own mark on its own map layer and the direct ride still runs. The real tasks are read
  // before and after: the case touches none of them. Checked again after the relaunch.
  const caseWork = () => p.evaluate(async () => JSON.stringify((await window.mall.scopedCall((await window.mall.call('summary')).worldId, 'harnessState')).tasks.map((t) => [t.id, t.status]))).catch((e) => String(e));
  const caseWorkBefore = await caseWork();
  await p.locator('#inspect').getByRole('button', { name: 'Close', exact: true }).click({ timeout: 3000 }).catch(() => {});   // June's card from the check above stands over 08
  const caseFromLocal = (await p.locator('#map-toggle').textContent().catch(() => '')) === 'Colony map';
  if (caseFromLocal) await p.locator('#map-toggle').click({ timeout: 10000 }).catch(() => {});
  await p.waitForSelector('#mall-map[data-mode="colony"] [data-district="nexus"]', { timeout: 10000 }).catch(() => {});
  const caseGo = async (id) => { await p.locator('#district-strip [data-district="' + id + '"]').click({ timeout: 10000 }).catch(() => {}); await p.waitForTimeout(150); };
  // Press something that redraws the panel, and wait for the redraw: the heading is a new element each time.
  const caseDo = async (sel) => {
    await p.evaluate(() => { const h = document.querySelector('#panel h2'); if (h) h.dataset.stale = '1'; });
    await p.locator(sel).first().click({ timeout: 10000 }).catch(() => {});
    await p.waitForFunction(() => { const h = document.querySelector('#panel h2'); return !!h && !h.dataset.stale; }, null, { timeout: 10000 }).catch(() => {});
  };
  const caseTake = async (id, pick) => { await caseGo(id); await caseDo(pick ? '#panel [data-case-pick="' + pick + '"]' : '#case-act'); };
  const caseSeen = () => p.evaluate(async () => {
    const text = (sel) => document.querySelector(sel)?.textContent ?? null, mark = document.querySelector('#mall-map [data-colony="case"]'), r = mark.getBoundingClientRect();
    const car = document.querySelector('#mall-map [data-colony="train"]'), c = car.getBoundingClientRect();
    const v = await window.mall.scopedCall((await window.mall.call('summary')).worldId, 'caseBook');
    return { heading: text('#panel h2'), card: text('#case-card'), act: text('#case-act'), picks: [...document.querySelectorAll('#panel [data-case-pick]')].map((b) => b.dataset.casePick),
      notice: text('#notice'), mark: mark.getAttribute('data-case-mark'), layer: mark.getAttribute('data-system-layer'), shown: r.width + r.height > 0, label: mark.textContent,
      car: c.width + c.height > 0 ? car.getAttribute('data-from') + '>' + car.getAttribute('data-to') : null,
      lines: [...document.querySelectorAll('[data-casebook] [data-scene-line]')].map((x) => x.textContent), at: text('[data-casebook] [data-scene-at]'),
      pressed: [...document.querySelectorAll('[data-casebook] [data-ending] button')].map((b) => b.getAttribute('aria-pressed')).join(),
      book: { ticket: v.ticket, final: v.final, ending: v.ending, shelved: v.shelved, mark: v.mark, leads: v.leads.map((l) => l.solved), items: v.items.length, waiting: v.now.map((m) => m.at).sort().join() } };
  }).catch((e) => ({ error: String(e), book: {}, lines: [] }));
  await caseGo('nexus');
  const caseNexus = await caseSeen();
  await caseGo('hypernet');
  const caseBooth = await caseSeen();
  await caseTake('hypernet');
  await caseTake('nexus');
  const casePlaced = await caseSeen();
  await shot(p, 'accept-2g2-case-silver');
  await caseTake('residential');
  await caseTake('midnight', 'comet');
  const caseWrong = await caseSeen();
  await caseTake('midnight', 'train'); await caseTake('backrooms', 'window'); await caseTake('archive');
  await caseTake('mall'); await caseTake('industrial', 'mirror'); await caseTake('observatory', '0013');
  await caseTake('engineering'); await caseTake('dreamscape', 'board');
  const caseSolved = await caseSeen();
  await caseGo('botanical');
  const caseLast = await caseSeen();
  await caseDo('#case-act');
  await p.waitForSelector('[data-casebook] [data-case-scene]', { timeout: 10000 }).catch(() => {});
  const caseRiding = await caseSeen();
  await p.locator('[data-casebook] [data-scene="skip"]').click({ timeout: 10000 }).catch(() => {});
  const caseScene = await caseSeen();
  await p.evaluate(() => document.querySelector('[data-casebook] [data-case-scene]')?.scrollIntoView({ block: 'start' })).catch(() => {});
  await shot(p, 'accept-2g3-casebook');
  // The ride ends by itself at 12 while the scene is read.
  await p.waitForFunction(() => { const r = document.querySelector('#mall-map [data-colony="train"]').getBoundingClientRect(); return r.width + r.height === 0; }, null, { timeout: 30000 }).catch(() => {});
  await caseDo('[data-casebook] [data-ending="garden"] button');
  await p.waitForSelector('[data-casebook] [data-ending="garden"][data-chosen="yes"]', { timeout: 10000 }).catch(() => {});
  const caseGarden = await caseSeen();
  await shot(p, 'accept-2g4-case-garden');
  await p.keyboard.press('4');           // the garden is off the public map: it goes with the hidden rooms layer
  const caseGardenOff = await caseSeen();
  await p.keyboard.press('4');
  await caseDo('[data-casebook] [data-ending="market"] button');
  await p.waitForSelector('[data-casebook] [data-ending="market"][data-chosen="yes"]', { timeout: 10000 }).catch(() => {});
  const caseMarket = await caseSeen();
  await p.keyboard.press('2');           // the night market is a stop: it goes with the transit layer
  const caseMarketOff = await caseSeen();
  await p.keyboard.press('2');
  await click(p, 'Back to colony map').catch(() => {});
  await caseGo('botanical');
  await shot(p, 'accept-2g5-case-market');
  await p.selectOption('#ride-to', 'hypernet').catch(() => {});
  await p.waitForTimeout(200);
  await click(p, 'Board').catch(() => {});
  const caseRideAgain = await caseSeen();
  await click(p, 'Arrive now').catch(() => {});
  const caseArrived = await caseSeen();
  const caseWorkAfter = await caseWork();
  check('The optional Platform 13 case plays from the map to either ending, the scene can be skipped, and no task and no route changes',
    !caseNexus.error && caseNexus.card === null && caseNexus.mark === null && !caseNexus.shown && caseNexus.book.ticket === 'booth' && caseNexus.book.waiting === 'hypernet' &&
    /^The missing Platform 13 · fiction/.test(caseBooth.card ?? '') && caseBooth.act === 'Take the ticket from the booth' &&
    casePlaced.mark === 'silver' && casePlaced.shown && casePlaced.layer === null && casePlaced.book.ticket === 'placed' && casePlaced.book.waiting === 'engineering,mall,residential' &&
    caseWrong.notice === 'Not that one. Nothing is lost; look again.' && caseWrong.picks.join() === 'comet,train,dolphin' &&
    caseSolved.book.leads.join() === 'true,true,true' && caseSolved.book.items === 3 && caseSolved.book.final === 'ready' && caseSolved.book.waiting === 'botanical' &&
    caseLast.act === 'Replay closing time' && caseRiding.heading === 'Casebook · the missing Platform 13 (fiction)' && caseRiding.car === 'botanical>hypernet' &&
    caseRiding.lines.length >= 1 && caseRiding.lines.length <= 6 && /The train toward 12 is boarding/.test(caseRiding.notice ?? '') &&
    caseScene.lines.length === 6 && caseScene.at === 'End of the scene.' && /She has \S+’s voice\./.test(caseScene.lines[4] ?? '') && caseScene.book.final === 'seen' && caseScene.mark === 'silver' &&
    caseGarden.mark === 'garden' && caseGarden.layer === 'hidden' && caseGarden.shown && /PLATFORM 13 · GARDEN/.test(caseGarden.label) && caseGarden.pressed === 'false,true' && !caseGardenOff.shown &&
    caseMarket.mark === 'market' && caseMarket.layer === 'transit' && caseMarket.shown && /13 · NIGHT MARKET/.test(caseMarket.label) && caseMarket.pressed === 'true,false' && !caseMarketOff.shown &&
    caseRideAgain.car === 'botanical>hypernet' && caseArrived.heading === '12 Hypernet Transit Hub' && caseArrived.car === null && caseArrived.mark === 'market' &&
    caseWorkBefore === caseWorkAfter && JSON.parse(caseWorkBefore).length > 0,
    { caseNexus, caseBooth: [caseBooth.card, caseBooth.act], casePlaced, caseWrong: [caseWrong.notice, caseWrong.picks], caseSolved: caseSolved.book, caseLast: caseLast.act, caseRiding, caseScene,
      caseGarden, caseGardenOff: caseGardenOff.shown, caseMarket, caseMarketOff: caseMarketOff.shown, caseRideAgain: caseRideAgain.car, caseArrived: [caseArrived.heading, caseArrived.car, caseArrived.mark],
      tasks: [JSON.parse(caseWorkBefore).length, caseWorkBefore === caseWorkAfter] });
  // Living Hypernet: enter the real Engineering District's Employee Office, select the
  // existing employee who completed two approved scripted tasks, and check the office
  // against the actual task and memory records. The desk never dispatches work.
  const officeState = () => p.evaluate(async () => {
    const w = (await window.mall.call('summary')).worldId;
    const s = await window.mall.scopedCall(w, 'harnessState');
    return { kit: s.agents.find(a => a.name === 'Kit')?.id, tasks: s.tasks.map(t => [t.id, t.status, t.agentId]), approvals: s.approvals };
  });
  const officeEvidence = async () => {
    // Read the rendered panel in the wait that finds it; a worker update can redraw it.
    const rendered = await p.waitForFunction(() => {
      const o = document.querySelector('.employee-office'), value = o?.querySelector('[aria-label="Office employee"]')?.value;
      return o && value && o.innerText.includes('Start a log · done') ? { text: o.innerText, value } : false;
    }, null, { timeout: 10000 }).then(r => r.jsonValue());
    const records = await p.evaluate(async () => {
      const w = (await window.mall.call('summary')).worldId;
      const state = await window.mall.scopedCall(w, 'harnessState'), o = await window.mall.scopedCall(w, 'harnessOffice');
      const kit = state.agents.find(a => a.name === 'Kit');
      const tasks = state.tasks.filter(t => t.agentId === kit?.id);
      const task = tasks.find(t => t.title === 'Start a log');
      const events = task ? await window.mall.scopedCall(w, 'harnessEvents', { taskId: task.id, limit: 100 }) : [];
      const saved = (await window.mall.scopedCall(w, 'harnessMemories', {})).memories.filter(m => m.agentId === kit?.id && m.source === 'task');
      return { id: kit?.id, assigned: o.assignment, selected: o.employee?.id, scripted: o.employee?.scripted,
        ledger: o.ledger, tasks: tasks.map(t => ({ id: t.id, title: t.title, status: t.status, usage: t.usage, budget: t.budget })),
        officeTasks: o.tasks.map(t => t.id).sort(), reports: saved.map(m => ({ id: m.id, taskId: m.taskId, version: m.version, attribution: m.attribution })).sort((a,b) => a.id.localeCompare(b.id)),
        officeReports: o.memories.map(m => m.id).sort(), archivedId: saved.find(m => m.taskId === task?.id)?.id,
        firstScriptedSteps: events.filter(e => e.type === 'step.model' && e.data.provider === 'scripted').length };
    });
    const { ledger, tasks, reports, id, assigned, selected, scripted, firstScriptedSteps } = records;
    const first = tasks.find(t => t.title === 'Start a log');
    const tokens = tasks.reduce((a,t) => a + t.usage.tokensIn + t.usage.tokensOut, 0);
    const steps = tasks.reduce((a,t) => a + t.usage.steps, 0);
    const ms = tasks.reduce((a,t) => a + t.usage.ms, 0);
    const ok = !!id && assigned?.agentId === id && selected === id && scripted === true && rendered.value === id &&
      tasks.length === 2 && tasks.every(t => t.status === 'done') && !!first && firstScriptedSteps === 3 &&
      tokens === 0 && steps === 6 && ledger?.tasks === 2 && ledger.done === 2 && ledger.open === 0 && ledger.stopped === 0 &&
      ledger.tokensIn === 0 && ledger.tokensOut === 0 && ledger.steps === steps && ledger.ms === ms && ledger.scriptedSteps === steps &&
      ledger.apiCost === null && JSON.stringify(records.officeTasks) === JSON.stringify(tasks.map(t => t.id).sort()) &&
      reports.length === 2 && !!records.archivedId && JSON.stringify(records.officeReports) === JSON.stringify(reports.map(m => m.id).sort()) &&
      /Kit · Engineer/.test(rendered.text) && /scripted, not AI/.test(rendered.text) && /2 tasks · 2 done · 0 open · 0 stopped/.test(rendered.text) &&
      /0 input \/ 0 output tokens/.test(rendered.text) && /6 recorded steps/.test(rendered.text) && /6 recorded scripted steps use no model tokens or model API fees/.test(rendered.text) &&
      /Total API cost is unknown/.test(rendered.text) && rendered.text.includes('Token limit: '+first?.budget.maxTokens+' · Used: 0') &&
      /report of “Start a log” by Kit \(scripted, not AI\)/.test(rendered.text) && !rendered.text.includes('File the directories');
    return { ok, assignment: assigned, ledger, taskIds: records.officeTasks, reports, archivedId: records.archivedId };
  };
  let assignedOffice = null;
  try {
    const beforeOffice = await officeState();
    await caseGo('engineering');
    await click(p, 'Employee Office');
    await p.waitForSelector('.employee-office', { timeout: 10000 });
    const vacant = await p.locator('.employee-office').innerText();
    await p.selectOption('[aria-label="Office employee"]', { label: 'Kit · Engineer' }, { timeout: 10000 });
    await click(p, 'Assign employee to office');
    assignedOffice = await officeEvidence();
    const afterOffice = await officeState();
    check('The Engineering District office assigns Kit, mirrors recorded scripted task budgets and attributed memories, and starts no work',
      /The desk is vacant/.test(vacant) && assignedOffice.ok && beforeOffice.kit === assignedOffice.assignment?.agentId &&
      JSON.stringify(beforeOffice) === JSON.stringify(afterOffice), { vacant: /The desk is vacant/.test(vacant), office: assignedOffice });
    await click(p, 'Read full memory: Start a log');
    const report = p.locator('[data-open-memory="'+assignedOffice.archivedId+'"]');
    await report.waitFor({ timeout: 10000 });
    check('An office report opens its exact saved Memory Archive entry', /No model was used/.test(await report.innerText()));
  } catch (e) {
    check('The Employee Office native assignment and report open correctly', false, String(e));
  }
  await click(p, 'Back to colony map').catch(() => {});
  await caseGo('hypernet');
  // Back to the floor the run was on, for the checks that follow.
  if (caseFromLocal) { await click(p, 'Local view').catch(() => {}); await p.waitForSelector('#cursor', { timeout: 20000 }).catch(() => {}); }

  // M11 Comfort and display: choose less motion, low effects, daylight and a bigger size; the page
  // follows at once and the choices are saved beside the worlds. Escape closes the panel and ? opens it
  // again at the keyboard list (checked again after the relaunch).
  await click(p, 'Back to Atrium').catch(() => {});
  const dprBefore = await p.evaluate(() => window.devicePixelRatio);
  await p.locator('#desktop-open').press('Enter', {timeout:10000});
  await p.getByRole('button', {name:'Open classic desktop',exact:true}).press('Enter', {timeout:10000});
  const retro = p.locator('#retro-workspace[open]');
  await retro.waitFor({timeout:10000});
  await p.waitForFunction(() => {
    const c = document.querySelector('#retro-workspace canvas');
    return c && c.width > 1 && new Set(c.getContext('2d').getImageData(0,Math.floor(c.height/3),c.width,1).data).size > 10;
  }, null, {timeout:10000});
  await shot(p, 'classic-desktop');
  await retro.locator('[aria-label="Minimize Palm Court"]').press('Enter');
  check('Classic desktop renders Palm Court and real counts with weather off by default',
    await retro.locator('.court').isHidden() && /Receipts/.test(await retro.locator('pre').innerText()) &&
    /Weather off/.test(await retro.locator('.forecast').innerText()));
  await retro.locator('.forecast').getByText('Comfort and display',{exact:true}).press('Enter',{timeout:10000});
  await p.waitForSelector('.settings', { timeout: 10000 }).catch(() => {});
  // Exercise the same modal and camera used by the idle timer. Enter opens
  // the preview and the first Escape must leave the settings panel intact.
  await p.bringToFront();
  const preview = p.getByRole('button', { name: 'Preview Palm Court', exact: true });
  await preview.press('Enter', { timeout: 10000 });
  const court = p.locator('#idle-court[open] canvas');
  await court.waitFor({ state: 'visible', timeout: 5000 });
  const courtSample = () => court.evaluate(canvas => {
    const ctx = canvas.getContext('2d');
    const pixels = ctx.getImageData(0, Math.floor(canvas.height * .35), canvas.width, 1).data;
    return { width: canvas.width, colors: new Set(pixels).size, row: pixels.join(',') };
  });
  const startCourt = await courtSample();
  await p.waitForTimeout(750);
  const endCourt = await courtSample();
  const stillCourt = await p.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  await p.keyboard.press('Escape');
  const returned = await preview.evaluate(el => document.activeElement === el && !document.getElementById('idle-court').open);
  check('Palm Court draws the mall, respects motion and consumes the wake key before the desk',
    returned && startCourt.colors > 10 && (startCourt.row === endCourt.row) === stillCourt,
    { returned, stillCourt, width: startCourt.width, moved: startCourt.row !== endCourt.row });
  for (const id of ['display-motion-reduce', 'display-effects-low', 'display-lighting-day', 'display-scale-125']) {
    if (id === 'display-scale-125') await shot(p, 'accept-2h-comfort');
    await p.check('#' + id, { timeout: 5000 }).catch(() => {});
    await p.waitForTimeout(300);
  }
  // At 125% the console must still fit inside the window.
  const comfort = await p.evaluate(() => {
    const desk = document.getElementById('desk').getBoundingClientRect();
    return { ...document.documentElement.dataset, dpr: window.devicePixelRatio, deskFits: desk.left >= 0 && desk.right <= innerWidth + 1,
      motes: getComputedStyle(document.querySelector('[data-scenery="dust-motes"]') ?? document.body).display };
  });
  const discordOff = await p.evaluate(() => ({ on: document.getElementById('discord-on')?.disabled, world: document.getElementById('discord-world')?.disabled, state: document.getElementById('discord-state')?.textContent }));
  check('The Discord status is off, and this build cannot switch it on without an application ID',
    discordOff.on === true && discordOff.world === true && discordOff.state === 'This build has no Discord application ID yet, so nothing can be shown and the switches are off.' && !fs.existsSync(path.join(prof, 'presence.json')), discordOff);
  let comfortFile = null;
  try { comfortFile = JSON.parse(fs.readFileSync(path.join(prof, 'display.json'), 'utf8')); } catch {}
  await p.keyboard.press('Escape');
  await p.waitForTimeout(400);
  const closedByEscape = await p.evaluate(() => !document.querySelector('.settings'));
  await p.keyboard.press('?');
  await p.waitForSelector('.settings', { timeout: 5000 }).catch(() => {});
  await p.waitForTimeout(300);
  const keysFocus = await p.evaluate(() => document.activeElement?.id ?? null);
  check('Comfort and display applies motion, effects, light and size at once, saves them, and Escape and ? work',
    comfort.motion === 'reduce' && comfort.effects === 'low' && comfort.lighting === 'day' && comfort.motes === 'none' && comfort.deskFits &&
    Math.abs(comfort.dpr / dprBefore - 1.25) < 0.01 && comfortFile?.motion === 'reduce' && comfortFile?.effects === 'low' &&
    comfortFile?.lighting === 'day' && comfortFile?.scale === 125 && closedByEscape && keysFocus === 'keyboard-help',
    { comfort, dprBefore, comfortFile, closedByEscape, keysFocus });
  await click(p, 'Back to Atrium').catch(() => {});
  const memoriesBefore = await p.evaluate(async () => (await window.mall.scopedCall((await window.mall.call('summary')).worldId, 'harnessMemories', {})).total);
  await closeForRelaunch(app);

  // Full relaunch on the same profile, then reopen the receipt.
  app = await launch();
  p = await app.firstWindow();
  p.on('pageerror', (e) => errors.push(e.message));
  await p.waitForSelector('#mall-map[data-mode="colony"] [data-district="nexus"]', { timeout: 20000 });
  await confirmArrivalDoesNotReplay(p, check);
  // From the ordinary Command Mode shortcut, an accessible alternative to the physical
  // district, reopen the desk after the full process exit and verify the same assignment,
  // task identities, exact recorded ledger and archived memory identities/attribution.
  try {
    await p.locator('#command-open').click({ timeout: 10000 });
    await click(p, 'Employee Office');
    const restoredOffice = await officeEvidence();
    check('Employee Office persists across relaunch and opens directly from Command Mode',
      assignedOffice?.ok && restoredOffice.ok && JSON.stringify(restoredOffice) === JSON.stringify(assignedOffice), restoredOffice);
    await click(p, 'Back to colony map');
  } catch (e) {
    check('Employee Office opens after relaunch from Command Mode', false, String(e));
    await click(p, 'Back to colony map').catch(() => {});
  }
  // Crew Quarters from the colony map this time: the Residential district carries it. The saved
  // pairing (harness record) and the placed decoration (colony save) are both still there.
  await click(p, '07 Residential').catch(() => {});
  await click(p, 'Crew Quarters').catch(() => {});
  // An update from the main process (the worker reconnecting after the relaunch, for one) redraws
  // the open panel, and its rows are gone until the new ones arrive. So the row is read in the
  // step that finds it, not after another round trip to the main process.
  const pairBack = await p.waitForFunction(() => {
    const pair = document.querySelector('.crew-quarters [data-pair]');
    return pair ? { saved: pair.dataset.saved ?? null, name: pair.querySelector('strong')?.textContent ?? '', decoration: pair.querySelector('[data-decoration]')?.dataset.decoration ?? null,
      text: pair.querySelector('[data-decoration]')?.textContent ?? null } : null;
  }, null, { timeout: 10000 }).then((found) => found.jsonValue()).catch(() => ({ saved: null, name: '', decoration: null, text: null }));
  const quartersBack = await p.evaluate(async () => {
    const s = await window.mall.scopedCall((await window.mall.call('summary')).worldId, 'harnessState');
    return { pairings: s.pairings.map((x) => x.names.join(' and ')) };
  }).then((kept) => ({ ...pairBack, ...kept })).catch((e) => ({ error: String(e) }));
  check('The saved pairing and the placed home decoration survive a relaunch, reached from the Residential district',
    quartersBack.saved === 'yes' && /^(June and Moss|Moss and June) · saved pairing$/.test(quartersBack.name) && quartersBack.decoration === 'placed' &&
    /^At home: /.test(quartersBack.text ?? '') && quartersBack.pairings.length === 1 && /^(June and Moss|Moss and June)$/.test(quartersBack.pairings[0]), quartersBack);
  await click(p, 'Back to colony map').catch(() => {});
  await p.locator('#district-strip [data-district="industrial"]').click();
  await click(p,'Enter Freight Annex');
  const reopenedBay=await p.locator('[data-expansion-room="1"] h4').innerText();
  await click(p,'Return to station');
  await p.locator('#district-strip [data-district="botanical"]').click();
  const shortcutSaved=await p.getByRole('button',{name:'Take the garden shortcut',exact:true}).count()===1;
  check('The fitted bay and the kept transit research survive a full relaunch',reopenedBay==='Freight Test Lab'&&shortcutSaved,{reopenedBay,shortcutSaved});
  // The case is in the colony save: the ending, its mark on the map and the casebook are all back.
  await p.locator('#district-strip [data-district="hypernet"]').click({ timeout: 10000 }).catch(() => {});
  await click(p, 'Casebook').catch(() => {});
  await p.waitForSelector('[data-casebook] [data-ending]', { timeout: 10000 }).catch(() => {});
  const caseBack = await p.evaluate(async () => {
    const v = await window.mall.scopedCall((await window.mall.call('summary')).worldId, 'caseBook'), mark = document.querySelector('#mall-map [data-colony="case"]'), r = mark.getBoundingClientRect();
    return { mark: mark.getAttribute('data-case-mark'), shown: r.width + r.height > 0, ticket: v.ticket, final: v.final, ending: v.ending, leads: v.leads.map((l) => l.solved).join(), items: v.items.length,
      heading: document.querySelector('#panel h2')?.textContent ?? '', lines: document.querySelectorAll('[data-casebook] [data-scene-line]').length,
      chosen: document.querySelector('[data-casebook] [data-ending][data-chosen="yes"]')?.dataset.ending ?? null, solved: document.querySelectorAll('[data-casebook] [data-lead][data-solved="yes"]').length };
  }).catch((e) => ({ error: String(e) }));
  check('The case, its ending and its mark on the map survive a relaunch',
    caseBack.mark === 'market' && caseBack.shown && caseBack.ticket === 'placed' && caseBack.final === 'seen' && caseBack.ending === 'market' && caseBack.leads === 'true,true,true' &&
    caseBack.items === 3 && caseBack.heading === 'Casebook · the missing Platform 13 (fiction)' && caseBack.lines === 6 && caseBack.chosen === 'market' && caseBack.solved === 3, caseBack);
  await click(p, 'Back to colony map').catch(() => {});
  await click(p, 'Local view');
  await p.waitForSelector('#cursor', { timeout: 20000 });
  const comfortBack = await p.evaluate(() => ({ ...document.documentElement.dataset, dpr: window.devicePixelRatio }));
  check('Comfort and display choices survive a relaunch', comfortBack.motion === 'reduce' && comfortBack.effects === 'low' &&
    comfortBack.lighting === 'day' && Math.abs(comfortBack.dpr / dprBefore - 1.25) < 0.01, { comfortBack, dprBefore });
  await p.evaluate(() => window.mall.call('displaySet', { motion: 'system', effects: 'full', lighting: 'night', scale: 100 }));
  await p.waitForTimeout(300);
  await click(p, '04 Customer Service'); await p.waitForTimeout(2500);
  await click(p, 'Open latest receipt'); await p.waitForTimeout(800);
  const reopened = await bodyText(p);
  check('Receipt reopens after relaunch', !!receiptId && (reopened.match(/#\d+/) || [])[0] === receiptId && /Export patch/.test(reopened), { receiptId });
  await shot(p, 'accept-3-reopened');
  const roster = await p.evaluate(() => document.getElementById('crew-roster').innerText);
  const kept = await p.evaluate(async () => window.mall.scopedCall((await window.mall.call('summary')).worldId, 'buildings', 'after-hours'));
  check('The Server Room is still standing after the relaunch', kept.length === 1 && kept[0].kind === 'server_room' && kept[0].cx + ':' + kept[0].cy === plot, kept);
  const crew = await p.evaluate(async () => window.mall.scopedCall((await window.mall.call('summary')).worldId, 'harnessState'));
  const dept = crew.departments.find((d) => d.name === 'Builders');
  check('The department and its member survive a relaunch', !!dept && crew.agents.find((a) => a.name === 'Kit')?.departmentId === dept.id,
    { departments: crew.departments.map((d) => d.name) });
  const kept6 = await p.evaluate(async () => {
    const w = (await window.mall.call('summary')).worldId;
    return { all: (await window.mall.scopedCall(w, 'harnessMemories', {})).total, hit: (await window.mall.scopedCall(w, 'harnessMemories', { q: 'midnight' })).memories.map((m) => m.title) };
  });
  check('Colony memory and its search survive a relaunch', kept6.all === memoriesBefore && kept6.all >= 3 && kept6.hit.join() === 'Quiet hours', { ...kept6, memoriesBefore });
  const kept7 = await p.evaluate(async () => (await window.mall.scopedCall((await window.mall.call('summary')).worldId, 'harnessWorkflows'))
    .map(w => w.name === 'Spare digest' ? [w.name, w.lastRun, w.enabled, w.schedule, w.trigger] : [w.name, w.lastRun?.status]));
  check('The workflows and their finished runs survive a relaunch', JSON.stringify(kept7) === JSON.stringify([['Morning digest', 'done'], ['Review finished work', 'done'], ['Spare digest', null, false, null, null]]), kept7);
  const kept9 = await p.evaluate(async () => {
    const v = await window.mall.scopedCall((await window.mall.call('summary')).worldId, 'harnessPlugins');
    return { on: v.installed.filter((x) => x.enabled).map((x) => x.id).sort(), theme: v.theme?.key ?? null, themed: document.documentElement.classList.contains('plugin-theme') };
  });
  check('Installed plugins and the chosen theme survive a relaunch', kept9.on.join() === 'night-shift-pack,text-tally' && kept9.theme === 'night-shift-pack/deep-teal' && kept9.themed, kept9);
  check('Command Mode agents and their finished task survive a relaunch', (roster.match(/AI agent/g) || []).length === 4 && /Kit[^\n]*\n[^\n]*2 done/.test(roster), { roster });
  // The worker kept running while the app was closed; the reopened colony opens its link again and
  // the worker's backoff brings it back without a new join code.
  const backAt = Date.now();
  let rejoined = null;
  while (Date.now() - backAt < 45000) {
    rejoined = await p.evaluate(async () => (await window.mall.scopedCall((await window.mall.call('summary')).worldId, 'harnessWorkers'))).catch(() => null);
    if (rejoined?.online === 1) break;
    await p.waitForTimeout(500);
  }
  // Log bounded categories rather than serializing worker details or saved configuration.
  const err = rejoined?.linkError || '';
  const restoreFailure = !rejoined ? 'status-unavailable' : !rejoined.saved ? 'not-saved' :
    /already in use/.test(err) ? 'port-in-use' : /no longer an address/.test(err) ? 'address-unavailable' :
    err ? 'listen-failed' : rejoined.listening ? 'none' : 'not-listening';
  const runnerActive = rejoined?.online === 1 ? true : await p.evaluate(async () => {
    const w = (await window.mall.call('summary')).worldId;
    return (await window.mall.scopedCall(w, 'harnessState')).runner?.active ?? null;
  }).catch(() => null);
  check('The worker link reopens after a relaunch and the worker reconnects on its own', rejoined?.listening && rejoined.port === relayPort && rejoined.online === 1 &&
    rejoined.workers.length === 1 && rejoined.workers[0].name === 'accept-worker', { listening: rejoined?.listening, port: rejoined?.port, online: rejoined?.online, restoreFailure, runnerActive, waitedMs: Date.now() - backAt });
  // HR uses the same roster as the task form and map. No work is started on hire.
  await p.locator('#map-toggle').click({ timeout: 10000 });
  await p.locator('#district-strip [data-district="residential"]').click({ timeout: 10000 });
  await click(p, 'HR Department');
  await p.fill('[aria-label="Sub-agent name"]', 'Ren', { timeout: 10000 });
  await p.selectOption('[aria-label="Sub-agent profession"]', 'Oracle');
  await click(p, 'Hire sub-agent');
  await click(p, 'Assign task');
  const chosenHire = await p.inputValue('[aria-label="Task agent"]');
  const hrState = () => p.evaluate(async () => window.mall.scopedCall((await window.mall.call('summary')).worldId, 'harnessState'));
  const hired = (await hrState()).agents.find(a => a.id === chosenHire);
  await click(p, 'HR Department');
  await click(p, 'Fire Ren');
  await click(p, 'Keep Ren');
  const keptHire = (await hrState()).agents.some(a => a.id === chosenHire);
  await click(p, 'Fire Ren');
  await click(p, 'Confirm firing');
  const offStaff = await hrState();
  await click(p, 'Rehire Ren');
  const rehired = await hrState();
  check('Residential HR hires, selects for assignment, confirms firing and restores the same sub-agent',
    hired?.name === 'Ren' && hired.profession === 'Oracle' && crew.agents.some(a => a.id === hired.leadId) && keptHire &&
    offStaff.formerAgents.some(a => a.id === chosenHire) && !offStaff.agents.some(a => a.id === chosenHire) &&
    rehired.agents.some(a => a.id === chosenHire) && !rehired.tasks.some(t => t.agentId === chosenHire));

  // A traveler made in the Godot edition is taken in from its exported crew file. As with Save As
  // above, only the system's file dialog is stood in for; the panel, the bridge and the harness are real.
  const crewFile = path.join(out, 'godot-crew.json');
  const wrenId = '0123abcd-4567-89ab-cdef-0123456789ab';
  const crewText = JSON.stringify({ format: 'liminal-identity/1', edition: 'godot', exportedAt: '2026-12-22T14:00:00.000Z', identities: [{ id: wrenId, name: 'Wren' }] });
  fs.writeFileSync(crewFile, crewText);
  await app.evaluate(({ dialog }, f) => {
    globalThis.__openCalls = [];
    dialog.showOpenDialog = async (_w, o) => { globalThis.__openCalls.push(o); return { canceled: false, filePaths: [f] }; };
  }, crewFile);
  await p.locator('#command-open').click({ timeout: 5000 }).catch(() => {});
  await p.locator('details.take-in > summary').click({ timeout: 5000 }).catch(() => {});
  await click(p, 'Choose a Godot crew file…').catch(() => {});
  await p.waitForSelector('details.take-in ul.travelers li', { timeout: 10000 }).catch(() => {});
  const crewRows = await p.locator('details.take-in ul.travelers li').allTextContents().catch(() => []);
  const crewHeldNote = await p.locator('#notice').textContent().catch(() => '');
  await p.selectOption('details.take-in [aria-label="Traveler provider"]', 'scripted', { timeout: 10000 }).catch(() => {});
  await p.waitForTimeout(400);
  await click(p, 'Take in Wren').catch(() => {});
  await p.waitForSelector('[aria-label="Open Command Mode for Wren"]', { timeout: 10000 }).catch(() => {});
  await p.waitForFunction(() => document.getElementById('notice')?.textContent.startsWith('Took in Wren') && document.querySelector('details.take-in')?.innerText.includes('already on staff here as Wren'), null, { timeout: 10000 }).catch(() => {});
  const crewTookNote = await p.locator('#notice').textContent().catch(() => '');
  const crewAfter = await hrState();
  const crewTaken = crewAfter.agents.find(a => a.id === wrenId);
  const crewOpenCalls = await app.evaluate(() => globalThis.__openCalls);
  const crewSection = await p.locator('details.take-in').innerText().catch(() => '');
  check('Command Mode takes a Godot traveler in from a chosen crew file under the same ID',
    crewRows.length === 1 && crewRows[0] === `Wren · ID ${wrenId} · Can be taken in.` && crewHeldNote === 'godot-crew.json holds 1 traveler. They can be taken in.' &&
    crewTaken?.name === 'Wren' && crewTaken.profession === 'Engineer' && crewTaken.scripted === true &&
    crewTookNote.startsWith('Took in Wren from the Godot edition as Engineer, using ') && crewTookNote.includes(`Same ID: ${wrenId}.`) &&
    crewTookNote.endsWith('Identity only: no permissions, memory or history came with them.') &&
    crewSection.includes('This traveler is already on staff here as Wren.') && fs.readFileSync(crewFile, 'utf8') === crewText,
    { crewRows, crewHeldNote, crewTookNote, crewTaken: crewTaken && { name: crewTaken.name, profession: crewTaken.profession, scripted: crewTaken.scripted } });
  check('The crew file dialog is asked once, for one .json file, and the window is shown no folder',
    crewOpenCalls.length === 1 && crewOpenCalls[0].title === 'Choose a Godot crew file' && crewOpenCalls[0].properties?.join() === 'openFile' && crewOpenCalls[0].filters?.some((f) => f.extensions.includes('json')) &&
    crewSection.includes('Holding godot-crew.json') && !crewSection.includes(out), crewOpenCalls[0]);
  await app.evaluate(({ dialog }) => { dialog.showOpenDialog = async () => ({ canceled: true, filePaths: [] }); });
  await click(p, 'Put the crew file away').catch(() => {});
  await click(p, 'Choose a Godot crew file…').catch(() => {});
  await p.waitForFunction(() => document.getElementById('notice')?.textContent === 'No crew file was chosen.', null, { timeout: 10000 }).catch(() => {});
  const crewCancelNote = await p.locator('#notice').textContent().catch(() => '');
  check('A cancelled crew file dialog takes no one in', crewCancelNote === 'No crew file was chosen.' && (await hrState()).agents.length === crewAfter.agents.length, crewCancelNote);
  // Open the actual packaged Update Center by its ordinary desktop shortcut. Do not
  // contact GitHub: release availability is external to an offline acceptance run.
  // The real main-process IPC must reject missing approval and forged check IDs.
  try {
    const installed = JSON.parse(fs.readFileSync(path.join(TARGET.app, 'package.json'), 'utf8')).version;
    await p.locator('#desktop-open').click({ timeout: 10000 });
    await p.locator('[data-launch-app="updates"]').click({ timeout: 10000 });
    await p.waitForSelector('#panel .update-center', { timeout: 10000 });
    const updatePanel = p.locator('#panel .update-center');
    const beforeUpdate = await p.evaluate(async () => {
      const refuse = async (...args) => {
        try { await window.mall.call(...args); return false; }
        catch (e) { return String(e.message); }
      };
      return { info: await window.mall.call('updateInfo'),
        unapproved: await refuse('updateCheck', false),
        forged: await refuse('updateVerify', 'forged-check', true) };
    });
    const shown = await updatePanel.innerText();
    const link = await updatePanel.locator('[aria-label="Official releases URL"]').inputValue();
    const checker = updatePanel.getByRole('button', { name: 'Check official GitHub release', exact: true });
    check('System Update Center opens offline with the real installed platform/version and refuses unapproved or unbound operations',
      beforeUpdate.info.currentVersion === installed && beforeUpdate.info.platform === process.platform &&
      beforeUpdate.info.arch === process.arch && beforeUpdate.info.supported === true &&
      shown.includes(`Electron · ${installed} · ${process.platform} / ${process.arch}`) &&
      shown.includes('Not checked yet.') && link === 'https://github.com/crabmane/liminal-os/releases' &&
      await checker.isEnabled() && await updatePanel.getByRole('button', { name: 'Choose downloaded archive and verify SHA-256', exact: true }).count() === 0 &&
      /requires your confirmation/.test(beforeUpdate.unapproved) && /Check the current release again/.test(beforeUpdate.forged),
      { installed, platform: beforeUpdate.info.platform, arch: beforeUpdate.info.arch, unapproved: beforeUpdate.unapproved, forged: beforeUpdate.forged });
    // Stand in only for the native dialog, as the other dialog tests do. This
    // tests the real IPC cancellation path, not a live GitHub request.
    await app.evaluate(({ dialog }) => {
      globalThis.__releaseConfirm = [];
      dialog.showMessageBox = async (_w, options) => {
        globalThis.__releaseConfirm.push(options);
        return { response: 1 };
      };
    });
    await checker.click({ timeout: 10000 });
    await p.waitForFunction(() => document.querySelector('#panel .update-center')?.innerText.includes('Release check cancelled. No request was sent.'), null, { timeout: 10000 });
    const prompts=await app.evaluate(()=>globalThis.__releaseConfirm);
    check('The real Update Center IPC requires a Cancel-default native confirmation before network access',
      prompts.length===1 && prompts[0].defaultId===1 && prompts[0].cancelId===1 &&
      prompts[0].buttons.join('|')==='Check official release|Cancel' &&
      prompts[0].detail.includes('api.github.com/repos/crabmane/liminal-os/releases/latest'));
    await click(p, 'Open Maintenance for world backup');
    check('System Update Center links to the real world backup panel without writing one',
      await p.getByRole('button', { name: 'Export verified world backup…', exact: true }).count() === 1);
    await click(p, 'System Update Center');
    await p.waitForSelector('#panel .update-center', { timeout: 10000 });
    check('Maintenance returns to an unchecked Update Center', (await p.locator('#panel .update-center').innerText()).includes('Not checked yet.'));
  } catch (e) {
    check('System Update Center opens through the native desktop and Maintenance', false, String(e));
  }
  const testPower = PACKAGE && process.platform === 'linux';
  if (testPower) await closeForRelaunch(app);
  else await app.close();
  stopWorker();

  // Exercise the Linux session override in the actual packaged renderer.
  // The hosted ARM runner can check the launch prerequisites, not Pi hardware.
  if (testPower) {
    if (process.arch === 'arm64') {
      const home = fs.mkdtempSync(path.join(out, 'Pi home '));
      const env = { ...process.env, HOME: home, XDG_DATA_HOME: path.join(home, 'data'), XDG_CONFIG_HOME: path.join(home, 'config') };
      const pi = (...args) => execFileSync('/usr/bin/python3', ['-I', path.join(PACKAGE, 'liminal_pi.py'), ...args],
        { env, encoding: 'utf8', timeout: 10000 });
      const preflight = pi('--check', '--auto');
      console.log(preflight.trim());
      const entry = 'io.github.crabmane.LiminalOS.Pi.desktop';
      const menu = path.join(env.XDG_DATA_HOME, 'applications', entry);
      const login = path.join(env.XDG_CONFIG_HOME, 'autostart', entry);
      const initial = pi('--status');
      pi('--menu', 'on', '--auto');
      const menuOnly = !fs.existsSync(login) && fs.readFileSync(menu, 'utf8').endsWith(' --auto\n');
      pi('--autostart', 'on', '--software');
      const both = pi('--status');
      const software = fs.readFileSync(login, 'utf8').endsWith(' --software\n');
      pi('--autostart', 'off');
      const keptMenu = fs.existsSync(menu) && !fs.existsSync(login);
      pi('--menu', 'off');
      check('Packaged Pi shortcuts are opt-in, keep separate options and uninstall independently',
        /Automatic display choice: (low|standard)/.test(preflight) && initial.includes('menu: off') && initial.includes('autostart: off') &&
        menuOnly && software && both.includes('menu: on (auto)') && both.includes('autostart: on (low, software)') &&
        keptMenu && !fs.existsSync(menu) && pi('--status') === initial);
    }
    const saved = fs.readFileSync(path.join(prof, 'display.json'), 'utf8');
    app = await launch({ LIMINAL_LOW_POWER: '1' });
    p = await app.firstWindow();
    p.on('pageerror', (e) => errors.push(e.message));
    await p.waitForSelector('#mall-map[data-mode="colony"] [data-district="nexus"]', { timeout: 20000 });
    const power = await p.evaluate(() => ({
      ...document.documentElement.dataset,
      scenery: document.querySelectorAll('[data-colony="stars"], [data-colony="clouds"]').length,
    }));
    await p.keyboard.press('?');
    await p.waitForSelector('#display-effects-low', { state: 'attached', timeout: 10000 });
    const locked = await p.evaluate(() => document.querySelector('.settings')?.textContent.includes('Low-power session') &&
      ['motion-reduce', 'effects-low', 'lighting-night'].every(id => document.getElementById('display-' + id)?.matches(':disabled:checked')));
    check('Low-power session skips scenery, explains locked choices and keeps saved settings',
      power.motion === 'reduce' && power.effects === 'low' && power.lighting === 'night' && power.scenery === 0 &&
      locked && saved === fs.readFileSync(path.join(prof, 'display.json'), 'utf8'), { power, locked });
    await p.bringToFront();
    const lowPreview = p.getByRole('button', { name: 'Preview Palm Court', exact: true });
    await lowPreview.press('Enter', { timeout: 10000 });
    await p.waitForSelector('#idle-court[open] canvas', { timeout: 5000 });
    const clock = p.locator('#station-clock-value');
    const before = await clock.textContent();
    await p.waitForTimeout(1500);
    const held = await clock.textContent();
    await p.keyboard.press('Escape');
    await p.waitForFunction(stamp => !document.getElementById('idle-court').open &&
      document.getElementById('station-clock-value').textContent !== stamp, before, { timeout: 5000 });
    check('Low power holds the covered clock and catches up on return from Palm Court',
      !!before && before === held && await lowPreview.evaluate(el => document.activeElement === el));
    await closeForRelaunch(app);
  }

  // Discord status, with a made-up application ID and a stand-in on the first name Discord would use. The
  // stand-in is not Discord. If something already listens there, the step is left out and says so.
  const { places } = require(path.join(TARGET.app, 'src', 'core', 'presence.js'));
  discord = standInDiscord();
  if (await discord.listen(places()[0]).then(() => true, () => false)) {
    app = await launch({ LIMINAL_DISCORD_APPLICATION_ID: '123456789012345678' });
    p = await app.firstWindow();
    p.on('pageerror', (e) => errors.push(e.message));
    await p.waitForSelector('#mall-map[data-mode="colony"] [data-district="nexus"]', { timeout: 20000 });
    await confirmArrivalDoesNotReplay(p, check);
    const told = async (count) => { for (let i = 0; i < 100 && discord.activities().length < count; i++) await p.waitForTimeout(100); return discord.activities().length; };
    const stateIs = (want) => p.waitForFunction((w) => document.getElementById('discord-state')?.textContent === w, want, { timeout: 10000 }).then(() => true, () => false);
    await p.keyboard.press('?');
    await p.waitForSelector('#discord-on', { timeout: 10000 }).catch(() => {});
    const preview = await p.evaluate(() => Object.fromEntries(['plain', 'world'].map((id) => [id, [...document.querySelectorAll(`#discord-preview-${id} div`)].map((line) => line.textContent)])));
    const quietBefore = discord.seen.length === 0 && await stateIs('Off. Nothing is sent to Discord.');
    await p.check('#discord-on', { timeout: 5000 }).catch(() => {});
    const shownPlain = await stateIs('Discord took the status and can show it now.');
    await p.locator('[data-setting="discord"]').scrollIntoViewIfNeeded().catch(() => {});
    await shot(p, 'accept-discord');
    await p.check('#discord-world', { timeout: 5000 }).catch(() => {});
    await told(2);
    await p.evaluate(async () => { const made = await window.mall.call('worldsCreate', 'Private client work'); await window.mall.call('worldsSwitch', made.id); });
    await told(3);
    const texts = discord.activities().map((a) => a && ['Playing LIMINAL OS', a.details, a.state].filter(Boolean));
    check('The Discord status sends exactly the two previewed texts, and never the name of a world somebody made',
      quietBefore && shownPlain && JSON.stringify(preview) === JSON.stringify({ plain: ['Playing LIMINAL OS', 'Has the app open'], world: ['Playing LIMINAL OS', 'Has the app open', 'World: Closing Shift'] }) &&
      JSON.stringify(texts) === JSON.stringify([preview.plain, preview.world, preview.plain]) && !JSON.stringify(discord.seen).includes('Private'), { quietBefore, shownPlain, preview, texts });
    const quitAt = Date.now();
    await app.close();
    const [cleared, gone] = discord.seen.slice(-2);
    check('Quitting takes the Discord status back before the connection ends',
      cleared?.body?.cmd === 'SET_ACTIVITY' && !('activity' in cleared.body.args) && gone?.gone === true, { cleared, gone, quitMs: Date.now() - quitAt });
  } else console.log('WARN the Discord status was not tried: something already listens on the name Discord uses here');
  await discord.close().catch(() => {});

  // Enterprise HQ: actual native process/IPC, separate scratch base profile.
  // Only the system confirmation dialog is stood in; no live agent inference or
  // operating system approval click is claimed. Normal process exit separates
  // the two profiles; no automatic relaunch or database copying.
  const enterpriseProfile = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-enterprise-accept-'));
  scratch.enterprise = enterpriseProfile;
  const openHQ = async () => {
    await p.waitForSelector('#mall-map[data-mode="colony"] [data-district="nexus"]', { timeout: 20000 });
    await p.locator('#desktop-open').click();
    await click(p, 'Executive Headquarters');
    await p.waitForSelector('.enterprise-headquarters', { timeout: 10000 });
  };
  const startEnterprise = async () => {
    app = await launch({ LIMINAL_2D_PROFILE: enterpriseProfile });
    const started = await app.evaluate(({ app: a }) => a.getAppPath());
    if (PACKAGE && !samePath(started, TARGET.app)) throw Error('Enterprise test did not start the packaged app');
    p = await app.firstWindow();
    p.on('pageerror', e => errors.push(e.message));
    await openHQ();
  };
  const enterpriseView = () => p.evaluate(() => window.mall.call('organizationsList'));
  const enterpriseSummary = () => p.evaluate(() => window.mall.call('summary'));
  const standInOrganizationDialog = async response => app.evaluate(({ dialog }, value) => {
    globalThis.__enterpriseConfirm = null;
    dialog.showMessageBox = async (_window, options) => {
      globalThis.__enterpriseConfirm = { buttons: options.buttons, defaultId: options.defaultId,
        cancelId: options.cancelId, title: options.title, detail: options.detail };
      return { response: value };
    };
  }, response);
  const chooseEnterprise = async (id, response) => {
    await standInOrganizationDialog(response);
    await p.locator('[aria-label="Organization for next launch"]').selectOption(id);
    await click(p, 'Choose for next launch…');
    await p.waitForFunction(() => /Next-launch choice saved|Organization choice cancelled/.test(document.getElementById('notice')?.textContent ?? ''), undefined, { timeout: 10000 });
    return app.evaluate(() => globalThis.__enterpriseConfirm);
  };

  await startEnterprise();
  const beforeEnterprise = await enterpriseView();
  const oldProject = await p.evaluate(async () => {
    const { worldId } = await window.mall.call('summary');
    return window.mall.scopedCall(worldId, 'claim', 'single');
  });
  await p.locator('#enterprise-edit-name').fill('Original Works');
  await p.locator('#enterprise-edit-mission').fill('Original private mission');
  await click(p, 'Save business profile');
  await p.waitForFunction(() => document.querySelector('.enterprise-headquarters')?.textContent.includes('Original Works'));
  await p.locator('#enterprise-create-name').fill('Second Works');
  await p.locator('#enterprise-create-objectives').fill('Isolated objective');
  await click(p, 'Create organization');
  await p.waitForFunction(() => [...document.querySelectorAll('[aria-label="Organization for next launch"] option')].some(el => el.textContent.includes('Second Works')));
  const afterEnterprise = await enterpriseView();
  const secondOrg = afterEnterprise.organizations.find(org => !org.legacy);
  if (!secondOrg) throw Error('New organization not recorded');
  check('Actual Executive HQ created an independent directory entry without exposing inactive business notes',
    beforeEnterprise.activeId === 'legacy' && afterEnterprise.activeId === 'legacy' &&
    afterEnterprise.selectedId === 'legacy' && Object.keys(secondOrg).sort().join(',') === 'id,legacy,name' &&
    !JSON.stringify(afterEnterprise).includes('Isolated objective'));
  await shot(p, 'accept-enterprise-hq');

  // Model Lab and Sales pipeline use the existing selected-world native bridge.
  // Configure a local endpoint label only; no inference, model probe or task.
  const labFixture=await p.evaluate(async()=>{
    const {worldId}=await window.mall.call('summary');
    const call=(name,...args)=>window.mall.scopedCall(worldId,name,...args);
    const before=await call('harnessState');
    const agent=await call('harnessAgentCreate',{name:'Model Lab fixture',profession:'Researcher',provider:{kind:'ollama',model:'qwen3:8b'}});
    return {id:agent.id,worldId,tasks:before.tasks.length,approvals:before.approvals.length};
  });
  const enterpriseLabRegion=p.getByRole('region',{name:'Model Research Laboratory',exact:true});
  await click(p,'Open Model Research Laboratory');
  await enterpriseLabRegion.getByLabel('Compare Model Lab fixture',{exact:true}).check();
  await enterpriseLabRegion.getByLabel('Requested input tokens',{exact:true}).fill('1000');
  await enterpriseLabRegion.getByLabel('Requested output tokens',{exact:true}).fill('500');
  await enterpriseLabRegion.getByLabel('Input USD per million for Model Lab fixture',{exact:true}).fill('2');
  await enterpriseLabRegion.getByLabel('Output USD per million for Model Lab fixture',{exact:true}).fill('4');
  await click(p,'Compare selected models');
  await enterpriseLabRegion.getByText('What-if request cost: $0.004 at your entered rates.',{exact:true}).waitFor();
  const labState=await p.evaluate(async()=>{
    const {worldId}=await window.mall.call('summary');
    const call=(name,...args)=>window.mall.scopedCall(worldId,name,...args);
    return {roster:await call('harnessModelLab'),state:await call('harnessState')};
  });
  const labCandidate=labState.roster.candidates.find(x=>x.id===labFixture.id);
  check('Model Lab native UI compares entered rates without dispatch or exposing endpoint settings',
    labCandidate?.route==='loopback'&&labCandidate?.availability==='unknown'&&labCandidate?.capability==='unknown'&&
    !Object.hasOwn(labCandidate,'endpoint')&&!Object.hasOwn(labCandidate,'keyEnv')&&
    labState.state.tasks.length===labFixture.tasks&&labState.state.approvals.length===labFixture.approvals);

  const crmView=()=>p.evaluate(async()=>{
    const {worldId}=await window.mall.call('summary');
    return window.mall.scopedCall(worldId,'harnessCRM');
  });
  const openCRM=async()=>{
    await click(p,'Open sales pipeline');
    const area=p.getByRole('region',{name:'Sales pipeline',exact:true});
    await area.getByText(/Stored records:/).waitFor();
    return area;
  };
  const enterpriseCRMRegion=await openCRM();
  await enterpriseCRMRegion.getByLabel('Company label',{exact:true}).fill('Local fixture company');
  await enterpriseCRMRegion.getByLabel('Pipeline stage',{exact:true}).selectOption('proposal');
  await enterpriseCRMRegion.getByLabel('Private contact note',{exact:true}).fill('Fictional contact');
  await enterpriseCRMRegion.getByLabel('Follow-up date (optional)',{exact:true}).fill('2027-01-05');
  await enterpriseCRMRegion.getByLabel('Owner notes',{exact:true}).fill('Private CRM fixture only');
  await click(p,'Create local lead');
  await enterpriseCRMRegion.getByRole('button',{name:'Archive lead',exact:true}).waitFor();
  const originalCRM=await crmView();
  const enterpriseLead=originalCRM.leads.find(x=>x.company==='Local fixture company');
  check('Sales pipeline native UI stores one real typed private lead and follow-up date',
    !!enterpriseLead&&enterpriseLead.stage==='proposal'&&enterpriseLead.followup==='2027-01-05'&&enterpriseLead.notes==='Private CRM fixture only'&&originalCRM.counts.proposal===1);
  await click(p,'Archive lead');
  await enterpriseCRMRegion.getByRole('button',{name:'Reopen archived lead',exact:true}).waitFor();
  check('Archiving is reversible and excludes the lead from active counts',
    (await crmView()).counts.archived===1&&(await crmView()).counts.proposal===0);
  await click(p,'Reopen archived lead');
  await enterpriseCRMRegion.getByRole('button',{name:'Archive lead',exact:true}).waitFor();
  check('Reopening restores the same saved lead and active stage count',
    (await crmView()).leads[0]?.id===enterpriseLead?.id&&(await crmView()).counts.proposal===1);
  await shot(p,'accept-enterprise-sales-and-models');

  // Verify the existing real CRM keyboard and layout at a compact window.
  // Restore size and media preference before the independent recovery journeys.
  const priorBounds=await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].getBounds());
  try {
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(960,600));
    await p.emulateMedia({reducedMotion:'reduce'});
    const viewLead=enterpriseCRMRegion.getByRole('button',{name:'View Local fixture company',exact:true});
    await viewLead.focus();await p.keyboard.press('Enter');
    const compact=await enterpriseCRMRegion.evaluate(el=>{
      const desk=document.getElementById('desk'),box=desk.getBoundingClientRect();
      const left=box.left+desk.clientLeft,right=left+desk.clientWidth;
      const inputs=[...el.querySelectorAll('button,input,textarea,select')].filter(x=>x.getClientRects().length);
      return { width:innerWidth,height:innerHeight,
        visible:inputs.length, allFit:inputs.every(x=>{const r=x.getBoundingClientRect();return r.left>=left-1&&r.right<=right+1;}),
        scrollable:desk.scrollHeight>desk.clientHeight, reduced:matchMedia('(prefers-reduced-motion: reduce)').matches,
        headingFocused:document.activeElement?.tagName==='H4'&&document.activeElement?.textContent==='Edit lead' };
    });
    check('Compact Enterprise CRM preserves scrollable controls and keyboard selection under reduced motion',
      compact.width<=960+1&&compact.height<=600+1&&compact.visible>=8&&compact.allFit&&compact.scrollable&&compact.reduced&&compact.headingFocused,compact);
  } finally {
    await p.emulateMedia({reducedMotion:null});
    await app.evaluate(({BrowserWindow},bounds)=>BrowserWindow.getAllWindows()[0].setBounds(bounds),priorBounds);
  }

  const cancelledChoice = await chooseEnterprise(secondOrg.id, 0);
  check('Main-process organization choice is cancel-default and cancellation preserves selection',
    cancelledChoice?.defaultId === 0 && cancelledChoice?.cancelId === 0 &&
    cancelledChoice?.buttons?.join(',') === 'Cancel,Select for next launch' &&
    (await enterpriseView()).selectedId === 'legacy');
  await chooseEnterprise(secondOrg.id, 1);
  const pendingEnterprise = await enterpriseView();
  check('Selecting a new organization does not switch the running native app or its projects',
    pendingEnterprise.activeId === 'legacy' && pendingEnterprise.selectedId === secondOrg.id &&
    (await enterpriseSummary()).projects.some(project => project.id === oldProject.id));
  await closeForRelaunch(app);

  await startEnterprise();
  const newEnterprise = await enterpriseView();
  const newSummary = await enterpriseSummary();
  check('A new organization opens on a real process restart with its own notes and paused empty projects',
    newEnterprise.activeId === secondOrg.id && newEnterprise.selectedId === secondOrg.id &&
    newSummary.paused === true && newSummary.projects.length === 0 &&
    newEnterprise.organizations.find(org => org.id === secondOrg.id)?.objectives === 'Isolated objective' &&
    !JSON.stringify(newEnterprise).includes('Original private mission'));
  await shot(p, 'accept-enterprise-isolated');
  // Real HR coaching in the newly isolated (paused) profile. Create only
  // explicit local fixture employees/projects; no provider requests.
  const coached = await p.evaluate(async () => {
    const {worldId}=await window.mall.call('summary');
    const call=(name,...args)=>window.mall.scopedCall(worldId,name,...args);
    const employee=await call('harnessAgentCreate',{name:'Coaching employee',profession:'Architect',provider:{kind:'scripted'}});
    const project=await call('harnessProjectCreate',{name:'Coaching project'});
    const other=await call('harnessProjectCreate',{name:'Other project'});
    return {employee,project,other};
  });
  await openCRM();
  const isolatedCRM=await crmView();
  check('Second organization starts without the original CRM records',
    isolatedCRM.leads.length===0&&isolatedCRM.scope!==originalCRM.scope);
  await click(p,'Open Model Research Laboratory');
  await p.getByRole('region',{name:'Model Research Laboratory',exact:true}).getByLabel('Compare Coaching employee',{exact:true}).waitFor();
  check('Second organization does not expose the original employee model configuration',
    await p.getByLabel('Compare Model Lab fixture',{exact:true}).count()===0);
  // Real local fixture from the scratch project only; no market claims, model
  // work or external content. The owner sees literal bytes, not rendered HTML.
  const draftWorkspace=fs.realpathSync(coached.project.workspace);
  const draftRelative=path.relative(fs.realpathSync(enterpriseProfile),draftWorkspace);
  if(!draftRelative||draftRelative.startsWith('..')||path.isAbsolute(draftRelative))throw Error('Marketing fixture is outside enterprise scratch');
  const draftPath=path.join(draftWorkspace,'campaign.md');
  const draftText='# Local fixture campaign\n<em>literal draft only</em>\n';
  const draftSha=require('node:crypto').createHash('sha256').update(draftText).digest('hex');
  fs.writeFileSync(draftPath,draftText,{flag:'wx'});
  await click(p,'Open Campaign Draft Review');
  const campaignRegion=p.getByRole('region',{name:'Campaign Draft Review',exact:true});
  await campaignRegion.getByLabel('Draft project',{exact:true}).selectOption(coached.project.id);
  await campaignRegion.getByLabel('Draft filename',{exact:true}).selectOption('campaign.md');
  await click(p,'Inspect selected draft');
  const campaignLiteral=campaignRegion.getByLabel('Draft file contents',{exact:true});
  await campaignLiteral.waitFor();
  check('Native campaign reviewer shows exact actual local bytes as literal text and hash',
    await campaignLiteral.textContent()===draftText&&
    await campaignLiteral.locator('em').count()===0&&
    (await campaignRegion.textContent()).includes(draftSha));
  await click(p,'Accept these bytes for draft only');
  await campaignRegion.getByText(new RegExp('Saved accepted-for-draft for SHA-256 '+draftSha)).waitFor();
  await click(p,'Inspect selected draft');
  await campaignRegion.getByText('Saved draft-only decision for these bytes: accepted-for-draft',{exact:true}).waitFor();
  fs.writeFileSync(draftPath,draftText+'changed');
  await click(p,'Request revisions to these bytes');
  await campaignRegion.getByText('Draft bytes changed. Preview the file again.',{exact:true}).waitFor();
  await click(p,'Inspect selected draft');
  await campaignRegion.getByText('Previous review is stale: the file has different bytes.',{exact:true}).waitFor();
  check('Changed local marketing draft cannot reuse an earlier review and retains no current approval',
    (await campaignRegion.textContent()).includes('Previous review is stale'));
  await click(p,'Open Media Production Studio');
  const captionRegion=p.getByRole('region',{name:'Media Production Studio',exact:true});
  await captionRegion.getByLabel('Caption project',{exact:true}).selectOption(coached.project.id);
  await captionRegion.getByLabel('Cue 1 start ms',{exact:true}).fill('0');
  await captionRegion.getByLabel('Cue 1 end ms',{exact:true}).fill('1500');
  await captionRegion.getByLabel('Cue 1 caption text',{exact:true}).fill('Local caption fixture.');
  const expectedSrt='1\n00:00:00,000 --> 00:00:01,500\nLocal caption fixture.\n\n';
  const expectedSrtSha=require('node:crypto').createHash('sha256').update(expectedSrt).digest('hex');
  const captionFile=path.join(draftWorkspace,'captions.srt');
  await click(p,'Preview exact SRT');
  const captionPreview=captionRegion.getByLabel('Exact SRT preview',{exact:true});
  await captionPreview.waitFor();
  check('Native Media Studio previews exact owner-entered timed caption bytes',
    await captionPreview.textContent()===expectedSrt&&(await captionRegion.textContent()).includes(expectedSrtSha));
  await standInOrganizationDialog(0);
  await click(p,'Create new SRT file…');
  await captionRegion.getByText('Caption export cancelled. No file created.',{exact:true}).waitFor();
  const captionConfirm=await app.evaluate(()=>globalThis.__enterpriseConfirm);
  check('Native caption approval is cancel-default and binds exact bytes without creating a file',
    captionConfirm?.title==='Export new local caption file'&&captionConfirm?.defaultId===0&&captionConfirm?.cancelId===0&&
    captionConfirm?.detail?.includes(expectedSrtSha)&&!fs.existsSync(captionFile));
  await click(p,'Preview exact SRT');
  await captionPreview.waitFor();
  await standInOrganizationDialog(1);
  await click(p,'Create new SRT file…');
  await captionRegion.getByText(new RegExp('Saved verified captions.srt.*'+expectedSrtSha)).waitFor();
  check('Native approved caption export writes the exact real SRT file in the scratch project',
    fs.readFileSync(captionFile,'utf8')===expectedSrt);
  await click(p,'Preview exact SRT');
  await captionPreview.waitFor();
  await standInOrganizationDialog(1);
  await click(p,'Create new SRT file…');
  await captionRegion.getByText('Cannot create captions.srt. Existing names and unsafe or unavailable workspaces are refused.',{exact:true}).waitFor();
  check('Native repeat export refuses an existing file and preserves the original bytes',
    fs.readFileSync(captionFile,'utf8')===expectedSrt);
  await click(p,'Open Storyboard Studio');
  const storyboardRegion=p.getByRole('region',{name:'Media storyboard studio',exact:true});
  await storyboardRegion.getByLabel('Storyboard project',{exact:true}).selectOption(coached.project.id);
  await storyboardRegion.getByLabel('Episode title',{exact:true}).fill('Local episode fixture');
  await storyboardRegion.getByLabel('Scene 1 duration ms',{exact:true}).fill('1500');
  await storyboardRegion.getByLabel('Scene 1 shot',{exact:true}).fill('Wide');
  await storyboardRegion.getByLabel('Scene 1 action',{exact:true}).fill('Empty station');
  await storyboardRegion.getByLabel('Scene 1 sound note',{exact:true}).fill('Rain');
  const expectedStoryboard=JSON.stringify({schema:'liminal-storyboard/1',kind:'owner-authored-planning-draft',title:'Local episode fixture',durationMs:1500,scenes:[{number:1,startMs:0,endMs:1500,durationMs:1500,shot:'Wide',action:'Empty station',sound:'Rain'}]},null,2)+'\n';
  const storyboardSha=require('node:crypto').createHash('sha256').update(expectedStoryboard).digest('hex');
  const storyboardFile=path.join(draftWorkspace,'storyboard.json');
  await click(p,'Preview exact storyboard');
  const storyboardPreview=storyboardRegion.getByLabel('Exact storyboard preview',{exact:true});
  await storyboardPreview.waitFor();
  check('Native storyboard preview displays exact timed planning bytes and hash',
    await storyboardPreview.textContent()===expectedStoryboard&&(await storyboardRegion.textContent()).includes(storyboardSha));
  await standInOrganizationDialog(0);
  await click(p,'Create new storyboard file…');
  await storyboardRegion.getByText('Storyboard export cancelled. No file created.',{exact:true}).waitFor();
  const storyboardConfirm=await app.evaluate(()=>globalThis.__enterpriseConfirm);
  check('Native storyboard confirmation defaults to cancel and binds exact preview',
    storyboardConfirm?.title==='Export new local storyboard'&&storyboardConfirm?.defaultId===0&&storyboardConfirm?.cancelId===0&&
    storyboardConfirm?.detail?.includes(storyboardSha)&&!fs.existsSync(storyboardFile));
  await click(p,'Preview exact storyboard');
  await storyboardPreview.waitFor();
  await standInOrganizationDialog(1);
  await click(p,'Create new storyboard file…');
  await storyboardRegion.getByText(new RegExp('Saved verified storyboard.json.*'+storyboardSha)).waitFor();
  check('Native storyboard approved export writes exact local scratch project file',fs.readFileSync(storyboardFile,'utf8')===expectedStoryboard);
  await click(p,'Open Contact Sheet Desk');
  const sheetRegion=p.getByRole('region',{name:'Storyboard contact sheet',exact:true});
  await sheetRegion.getByLabel('Contact sheet project',{exact:true}).selectOption(coached.project.id);
  await click(p,'Preview contact sheet');
  const sheetPreview=sheetRegion.getByLabel('Exact contact sheet HTML',{exact:true});
  await sheetRegion.getByText('Inspect exact HTML source',{exact:true}).click();
  const expectedSheet=await sheetPreview.textContent(),sheetSha=require('node:crypto').createHash('sha256').update(expectedSheet).digest('hex');
  const sheetFile=path.join(draftWorkspace,'storyboard-contact-sheet.html');
  check('Native contact sheet displays selected source hash and actual derived shot card',
    (await sheetRegion.textContent()).includes(storyboardSha)&&(await sheetRegion.textContent()).includes(sheetSha)&&
    (await sheetRegion.getByLabel('Contact sheet visual preview',{exact:true}).textContent()).includes('Empty station'));
  await standInOrganizationDialog(0);
  await click(p,'Create new contact sheet…');
  await sheetRegion.getByText('Contact sheet export cancelled. No file created.',{exact:true}).waitFor();
  const sheetConfirm=await app.evaluate(()=>globalThis.__enterpriseConfirm);
  check('Native contact sheet uses cancel default and binds source and output digests',
    sheetConfirm?.title==='Export new local storyboard contact sheet'&&sheetConfirm?.defaultId===0&&sheetConfirm?.cancelId===0&&
    sheetConfirm?.detail?.includes(storyboardSha)&&sheetConfirm?.detail?.includes(sheetSha)&&!fs.existsSync(sheetFile));
  await click(p,'Preview contact sheet');
  await sheetRegion.getByText('Inspect exact HTML source',{exact:true}).waitFor();
  await standInOrganizationDialog(1);
  await click(p,'Create new contact sheet…');
  await sheetRegion.getByText(new RegExp('Saved verified storyboard-contact-sheet.html.*'+sheetSha)).waitFor();
  check('Native contact sheet export writes exact static planning HTML without replacing its source',
    fs.readFileSync(sheetFile,'utf8')===expectedSheet&&fs.readFileSync(storyboardFile,'utf8')===expectedStoryboard);
  await click(p, 'Human Resources');
  await click(p, 'Open Training Academy');
  await p.getByLabel('Training employee',{exact:true}).selectOption(coached.employee.id);
  await p.getByLabel('Feedback title',{exact:true}).fill('Use factual headings');
  await p.getByLabel('Feedback text',{exact:true}).fill('Factual headings: coaching-private-copper');
  await p.getByLabel('Approve storing this feedback',{exact:true}).check();
  check('Academy requires explicit scope before saving coaching', await p.getByRole('button',{name:'Approve and save feedback',exact:true}).isDisabled());
  await p.getByLabel('Training scope',{exact:true}).selectOption(coached.project.id);
  check('Changing scope resets local feedback approval', !(await p.getByLabel('Approve storing this feedback',{exact:true}).isChecked()));
  await p.getByLabel('Approve storing this feedback',{exact:true}).check();
  await click(p, 'Approve and save feedback');
  await p.waitForFunction(()=>document.querySelector('.training-academy')?.textContent.includes('Saved feedback (1)'), undefined, {timeout:10000});
  const coachingEvidence=await p.evaluate(async ({employee,project,other})=>{
    const {worldId}=await window.mall.call('summary');
    const call=(name,...args)=>window.mall.scopedCall(worldId,name,...args);
    const notes=await call('harnessFeedbackList',{agentId:employee.id});
    const before=await call('harnessState');
    const same=await call('harnessTaskCreate',{agentId:employee.id,projectId:project.id,title:'Factual headings',goal:'Review factual headings'});
    const different=await call('harnessTaskCreate',{agentId:employee.id,projectId:other.id,title:'Factual headings',goal:'Review factual headings'});
    return {notes,beforeTaskCount:before.tasks.length,approvals:before.approvals.length,
      same:await call('harnessTask',same.id),different:await call('harnessTask',different.id)};
  },coached);
  check('Real saved project coaching is quoted only in matching future task; no previous task or approval was created',
    coachingEvidence.notes.total===1 && coachingEvidence.notes.memories[0].projectId===coached.project.id &&
    coachingEvidence.beforeTaskCount===0 && coachingEvidence.approvals===0 &&
    JSON.stringify(coachingEvidence.same.messages).includes('coaching-private-copper') &&
    !JSON.stringify(coachingEvidence.different.messages).includes('coaching-private-copper'));
  await shot(p, 'accept-enterprise-training');
  await p.locator('#desktop-open').click();
  await click(p, 'Executive Headquarters');
  await chooseEnterprise('legacy', 1);
  await closeForRelaunch(app);

  await startEnterprise();
  const restoredEnterprise = await enterpriseView();
  check('Returning to the original organization reopens existing task workspace without importing another organization',
    restoredEnterprise.activeId === 'legacy' &&
    (await enterpriseSummary()).projects.some(project => project.id === oldProject.id) &&
    restoredEnterprise.organizations.find(org => org.id === 'legacy')?.mission === 'Original private mission' &&
    !JSON.stringify(restoredEnterprise).includes('Isolated objective'));
  // Explicit fixture harness view; the read-only panels do not initialize a runtime.
  await p.evaluate(async()=>{const {worldId}=await window.mall.call('summary');await window.mall.scopedCall(worldId,'harnessState');});
  await openCRM();
  const legacyCRM=await crmView();
  check('Normal process restart retains the legacy lead with a new view ticket',
    legacyCRM.leads[0]?.id===enterpriseLead?.id&&legacyCRM.counts.proposal===1&&legacyCRM.scope!==originalCRM.scope);
  // Actual main-owned recovery API + Electron UI; stand in only for native
  // dialogs to exercise both decisions without writing outside scratch.
  const recoveryParent=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'liminal-enterprise-archive-')));
  scratch.enterpriseRecovery=recoveryParent;
  const standInRecoveryFolder=async folder=>app.evaluate(({dialog},value)=>{
    dialog.showOpenDialog=async()=>({canceled:false,filePaths:[value]});
  },folder);
  await standInRecoveryFolder(recoveryParent);
  await standInOrganizationDialog(0);
  await click(p,'Export selected-world backup…');
  await p.waitForFunction(()=>document.getElementById('notice')?.textContent.includes('Organization backup cancelled'));
  check('Cancelled native organization export writes nothing', fs.readdirSync(recoveryParent).length===0 &&
    (await app.evaluate(()=>globalThis.__enterpriseConfirm))?.cancelId===0);
  await standInOrganizationDialog(1);
  await click(p,'Export selected-world backup…');
  await p.waitForFunction(()=>document.getElementById('notice')?.textContent.includes('Verified selected-world backup saved'));
  const archiveFolders=fs.readdirSync(recoveryParent);
  if(archiveFolders.length!==1)throw Error('Expected exactly one local selected-world backup');
  const recoveryFolder=path.join(recoveryParent,archiveFolders[0]);
  await standInRecoveryFolder(recoveryFolder);
  await standInOrganizationDialog(0);
  await p.locator('#enterprise-recovery-name').fill('Recovered Works');
  await click(p,'Recover into new organization…');
  await p.waitForFunction(()=>document.getElementById('notice')?.textContent.includes('Organization recovery cancelled'));
  check('Cancelled native organization recovery leaves directory unchanged',
    (await enterpriseView()).organizations.length===restoredEnterprise.organizations.length);
  await standInOrganizationDialog(1);
  await p.locator('#enterprise-recovery-name').fill('Recovered Works');
  await click(p,'Recover into new organization…');
  await p.waitForFunction(()=>document.getElementById('notice')?.textContent.includes('Recovered Recovered Works.'));
  const recoveredView=await enterpriseView();
  const recoveredOrganization=recoveredView.organizations.find(item=>item.name==='Recovered Works');
  if(!recoveredOrganization)throw Error('Recovered organization missing');
  check('Approved recovery creates new organization without switching or copying inactive notes',
    recoveredView.activeId==='legacy'&&recoveredView.selectedId==='legacy'&&
    recoveredView.organizations.length===restoredEnterprise.organizations.length+1&&
    (await enterpriseSummary()).projects.some(project=>project.id===oldProject.id));
  await shot(p,'accept-enterprise-recovery');
  await chooseEnterprise(recoveredOrganization.id,1);
  await closeForRelaunch(app);
  await startEnterprise();
  const recoveredOnce=await enterpriseView(),recoveredSummary=await enterpriseSummary();
  check('Recovered selected world survives real process restart paused with original business metadata',
    recoveredOnce.activeId===recoveredOrganization.id && recoveredSummary.paused===true &&
    recoveredSummary.projects.length===1&&recoveredSummary.projects[0].id===oldProject.id&&
    recoveredOnce.organizations.find(org=>org.id===recoveredOrganization.id)?.mission==='Original private mission');
  await p.evaluate(async()=>{const {worldId}=await window.mall.call('summary');await window.mall.scopedCall(worldId,'harnessState');});
  await openCRM();
  const restoredCRM=await crmView();
  const refusedStaleCRM=await p.evaluate(async ({old,lead})=>{
    const {worldId}=await window.mall.call('summary');
    try{await window.mall.scopedCall(worldId,'harnessCRMChange',old.worldId,old.scope,{op:'archive',id:lead,expectedRevision:old.revision});return false;}
    catch{return true;}
  },{old:legacyCRM,lead:enterpriseLead?.id});
  check('Native CRM recovery retains typed saved records but rejects pre-restore view tickets',
    restoredCRM.leads[0]?.id===enterpriseLead?.id&&restoredCRM.counts.proposal===1&&
    restoredCRM.revision!==legacyCRM.revision&&restoredCRM.scope!==legacyCRM.scope&&refusedStaleCRM);
  await closeForRelaunch(app);

  check('No renderer errors', errors.length === 0, errors);
  check('Chromium tried no outbound request', egress.length === 0, [...new Set(egress)]);
  sink.close();
  cleanup();
  console.log(failures.length ? `${failures.length} check(s) failed.` : 'All UI acceptance checks passed.');
  process.exit(failures.length ? 1 : 0);
})().catch(async (e) => {
  console.error('FAIL', e);
  stopWorker();
  discord?.close().catch(() => {});
  // Close the app before removing its folders, or Windows keeps hold of them.
  await Promise.race([Promise.resolve(app?.close()).catch(() => {}), new Promise((done) => setTimeout(done, 10000))]);
  cleanup();
  process.exit(1);
});
