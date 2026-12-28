// Acceptance of the Infinite City through the real Electron window (M1).
// It opens the city from the dock, walks, changes camera, travels to a building from City Hall's
// list, enters it (the real Command Mode opens), saves one change through the main-process
// allowlist, relaunches the app and finds the change still there. It also shows that the allowlist
// refuses a change the city contract does not know.
// Linux: xvfb-run -a npm run accept:city     Windows, macOS: npm run accept:city
// The 3D view needs WebGL2. A machine without a graphics card gets it from Chromium's software
// renderer, which this script asks for; where even that is missing the app shows the 2D city, and
// the run says which of the two it rehearsed. Linux must rehearse the 3D view.
// The run keeps to two scratch folders that it removes at the end (the app profile and Electron's
// own data folder), so it can run beside an installed copy of the app.
const { _electron } = require('playwright-core');
const { completeFirstArrival } = require('./accept-arrival');
const fs = require('fs'), path = require('path'), os = require('os');
const { once } = require('node:events');

const APP = path.resolve(__dirname, '..');
const MAC = process.platform === 'darwin';
const EXE = MAC ? require('electron') : path.join(APP, 'node_modules/electron/dist', process.platform === 'win32' ? 'electron.exe' : 'electron');
const SHOTS = process.env.ACCEPT_SHOTS || '';
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-city-'));
const chromium = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-city-chromium-'));
const failures = [];
const check = (name, ok, detail) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail === undefined ? '' : ' ' + JSON.stringify(detail)}`);
  if (!ok) failures.push(name);
};
const launch = () => _electron.launch({
  executablePath: EXE,
  args: ['--user-data-dir=' + chromium, '--enable-unsafe-swiftshader', ...(process.platform === 'linux' ? ['--no-sandbox'] : []), APP],
  cwd: APP,
  env: { ...process.env, LIMINAL_LOW_POWER: '0', LIMINAL_DISCORD_APPLICATION_ID: '', LIMINAL_2D_PROFILE: prof },
});
async function closeApp(app) {
  const child = app.process();
  const exited = child.exitCode !== null || child.signalCode !== null ? Promise.resolve() : once(child, 'exit');
  await Promise.all([app.close(), exited]);
}
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const city = (p) => p.evaluate(() => {
  const layer = document.getElementById('city-layer');
  return { hidden: layer.hidden, ...layer.dataset, prompt: layer.querySelector('.city-use')?.textContent ?? '', promptShown: !layer.querySelector('.city-use')?.hidden,
    stats: layer.querySelector('.city-stats')?.textContent ?? '', place: layer.querySelector('.city-place')?.textContent ?? '', trouble: layer.querySelector('.city-trouble')?.hidden === false ? layer.querySelector('.city-trouble').textContent : '' };
});
const surface = (p) => p.locator('#city-layer canvas:not([hidden])').first();
const hold = async (p, key, ms) => { await p.keyboard.down(key); await p.waitForTimeout(ms); await p.keyboard.up(key); await p.waitForTimeout(150); };
const call = (p, name, ...args) => p.evaluate(async ([n, a]) => {
  const w = (await window.mall.call('summary')).worldId;
  try { return { value: await window.mall.scopedCall(w, n, ...a) }; } catch (e) { return { error: e.message }; }
}, [name, args]);

(async () => {
  let app = await launch(), p = await app.firstWindow();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await completeFirstArrival(p, () => {});

  // ---- open, walk, cameras ---------------------------------------------------------------------
  await p.locator('#city-open').click();
  await p.waitForFunction(() => document.getElementById('city-layer').dataset.district, null, { timeout: 15000 });
  await p.waitForTimeout(1500);
  let s = await city(p);
  const webgl = s.preset !== 'flat';
  check('The City button opens the city on the Central plaza', !s.hidden && s.district === 'central' && s.place === '01 Central District' && !s.trouble, s);
  check(process.platform === 'linux' ? 'Linux draws the city in 3D (WebGL2)' : 'The city view says how it is drawn', process.platform === 'linux' ? webgl : true, { webgl, preset: s.preset, stats: s.stats });
  await shot(p, 'city-01-plaza');
  const start = [Number(s.x), Number(s.z)];
  await surface(p).focus();
  await hold(p, 'a', 1200);
  await hold(p, 'w', 2500);
  s = await city(p);
  const moved = Math.hypot(Number(s.x) - start[0], Number(s.z) - start[1]);
  check('W and A walk the walker across the plaza at walking speed', moved > 8 && moved < 16 && Number(s.z) < start[1], { from: start, to: [s.x, s.z], moved: Math.round(moved * 10) / 10 });
  if (webgl) {
    const seen = [s.mode];
    for (let i = 0; i < 5; i++) { await p.keyboard.press('v'); await p.waitForTimeout(500); seen.push((await city(p)).mode); if (i === 1) await shot(p, 'city-02-isometric'); }
    check('V steps through the five cameras and back', seen.join() === 'first,third,iso,top,free,first', seen);
    await p.locator('.city-bar select').selectOption('ps1');
    await p.waitForTimeout(900);
    s = await city(p);
    check('The graphics preset changes the picture size', s.preset === 'ps1' && /×240/.test(s.stats), { stats: s.stats });
    await shot(p, 'city-03-ps1');
    await p.locator('.city-bar select').selectOption('flat');
    await p.waitForTimeout(600);
    check('The 2D map can be chosen on any device', (await city(p)).preset === 'flat' && await p.locator('#city-layer .city-flat').isVisible());
    await shot(p, 'city-04-2d');
    await p.locator('.city-bar select').selectOption('ps2');
    await p.waitForTimeout(600);
  }

  // ---- City Hall's list: go to a building, enter it, come back -------------------------------------
  await p.locator('.city-bar button', { hasText: 'Directory' }).click();
  await p.locator('#panel h2', { hasText: 'City Hall' }).waitFor({ timeout: 10000 });
  const listed = await p.locator('#panel li[data-building]').count();
  check('City Hall lists every named building with a way to open it', listed >= 70 && await p.locator('#panel .city-panel h3').count() === 12, { listed });
  await p.locator('#panel li[data-building="central.admin-tower"] button', { hasText: 'Go there' }).click();
  await p.waitForFunction(() => document.getElementById('city-layer').dataset.near === 'central.admin-tower', null, { timeout: 10000 });
  s = await city(p);
  check('“Go there” puts the walker at the building’s door', s.promptShown && /Enter Central Administration Tower/.test(s.prompt), { prompt: s.prompt });
  await shot(p, 'city-05-door');
  await surface(p).focus();
  await p.keyboard.press('e');
  await p.locator('#panel h2', { hasText: 'Command Mode' }).waitFor({ timeout: 10000 });
  check('E at the door opens the real Command Mode, with a way back to the city', await p.locator('#panel button', { hasText: 'Back to the city' }).count() === 1);
  await p.locator('#panel button', { hasText: 'Back to the city' }).click();
  await p.waitForTimeout(400);
  check('“Back to the city” returns the keyboard to the city view', await p.evaluate(() => document.activeElement?.closest?.('#city-layer') !== null && !document.getElementById('city-layer').hidden));

  // ---- a building that is not built yet says so ---------------------------------------------------
  await p.locator('.city-bar button', { hasText: 'Directory' }).click();
  await p.locator('#panel h2', { hasText: 'City Hall' }).waitFor({ timeout: 10000 });
  const garage = p.locator('#panel li[data-building="residential.garage"]');
  check('Scenery says it is scenery and offers nothing to open', /Scenery/.test(await garage.textContent()) && await garage.locator('button', { hasText: /^Open$/ }).count() === 0);

  // ---- the allowlist: one saved change, one refused ------------------------------------------------
  const refused = [await call(p, 'cityAlter', 'central.city-hall', { x: 5 }), await call(p, 'cityAlter', 'central.city-hall', { app: { panel: '../../etc' } }),
    await call(p, 'cityPlace', { name: 'x', type: 'vacant', style: 'house', floors: 1, x: 2, z: 2, w: 8, d: 8 }), await call(p, 'cityRemove', 'central.admin-tower'), await call(p, 'citySeed', '../seed')];
  check('The allowlist refuses changes the city contract does not know', refused.every((r) => r.error && !r.value), refused.map((r) => r.error));
  const saved = await call(p, 'cityAlter', 'central.city-hall', { name: 'Town Hall' });
  check('A rename is saved through the allowlist', saved.value?.counts?.changed === 1 && saved.value?.revision === 1, saved.error ?? saved.value?.counts);
  await shot(p, 'city-06-directory');
  check('No page error during the first run', errors.length === 0, errors);
  await closeApp(app);

  // ---- relaunch: the change is still there ----------------------------------------------------------
  app = await launch(); p = await app.firstWindow();
  p.on('pageerror', (e) => errors.push(e.message));
  await p.locator('#city-open').waitFor({ timeout: 20000 });
  await p.waitForTimeout(1500);
  await p.locator('#city-open').click();
  await p.waitForFunction(() => document.getElementById('city-layer').dataset.district, null, { timeout: 15000 });
  await p.locator('.city-bar button', { hasText: 'Directory' }).click();
  await p.locator('#panel h2', { hasText: 'City Hall' }).waitFor({ timeout: 10000 });
  const hall = await p.locator('#panel li[data-building="central.city-hall"] strong').textContent();
  const state = await call(p, 'cityState');
  check('After a full relaunch the renamed building and the saved revision are still there', hall === 'Town Hall' && state.value?.revision === 1 && state.value?.seed === 'liminal-city', { hall, revision: state.value?.revision });
  const undone = await call(p, 'cityUndo');
  check('Undo after the relaunch gives the building its name back', undone.value?.counts?.changed === 0 && undone.value?.canUndo === false, undone.value?.counts);
  await p.locator('.city-bar button', { hasText: 'Close city' }).click();
  check('“Close city” gives the map back', await p.evaluate(() => document.getElementById('city-layer').hidden && document.getElementById('city-open').getAttribute('aria-pressed') === 'false'));
  check('No page error after the relaunch', errors.length === 0, errors);
  await closeApp(app);
})().catch((e) => { console.error(e); failures.push('the run itself'); }).finally(() => {
  for (const dir of [prof, chromium]) { try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {} }
  console.log(failures.length ? `${failures.length} city check(s) failed.` : 'All city acceptance checks passed.');
  process.exit(failures.length ? 1 : 0);
});
