// Acceptance of the Infinite City through the real Electron window (M1, M2).
// It opens the city from the dock, walks, changes camera, travels to a building from City Hall's
// list, enters it (the real Command Mode opens), saves one change through the main-process
// allowlist, relaunches the app and finds the change still there. It also shows that the allowlist
// refuses a change the city contract does not know.
// Linux: xvfb-run -a npm run accept:city     Windows, macOS: npm run accept:city
// A packaged build: npm run accept:city -- --package <folder>
// The 2D city of a device without WebGL2: ACCEPT_CITY_2D=1 npm run accept:city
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
// With --package <folder> the run starts a packaged build's own Electron from that folder, which
// loads the app inside it, the way scripts/accept-ui.js does.
const given = process.argv.slice(2);
if (given.length && !(given.length === 2 && given[0] === '--package' && given[1])) {
  console.error('Usage: node scripts/accept-city.js [--package <folder of a packaged build>]');
  process.exit(1);
}
const EXE_NAME = process.platform === 'win32' ? 'electron.exe' : MAC ? 'Contents/MacOS/Electron' : 'electron';
const PACKAGE = given.length ? path.resolve(process.env.INIT_CWD || process.cwd(), given[1]) : null;
const TARGET = PACKAGE
  ? { exe: path.join(PACKAGE, EXE_NAME), args: [], cwd: PACKAGE, app: MAC ? path.join(PACKAGE, 'Contents', 'Resources', 'app') : path.join(PACKAGE, 'resources', 'app') }
  : { exe: MAC ? require('electron') : path.join(APP, 'node_modules/electron/dist', EXE_NAME), args: [APP], cwd: APP, app: APP };
if (PACKAGE && !(fs.existsSync(TARGET.exe) && fs.existsSync(path.join(TARGET.app, 'package.json')))) {
  console.error(`FAIL ${PACKAGE} is not a packaged build: it has no ${EXE_NAME} with an app under resources.`);
  process.exit(1);
}
const real = (f) => { try { return fs.realpathSync(f); } catch { return path.resolve(f); } };
const samePath = (x, y) => (process.platform === 'win32' ? real(x).toLowerCase() === real(y).toLowerCase() : real(x) === real(y));
const SHOTS = process.env.ACCEPT_SHOTS || '';
// ACCEPT_CITY_2D=1 rehearses the city on a device without WebGL2: the same run with 3D switched off
// in Chromium, so the 2D city is what opens, as it does on a Raspberry Pi with the graphics card off.
const FLAT_RUN = process.env.ACCEPT_CITY_2D === '1';
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-city-'));
const chromium = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-city-chromium-'));
const failures = [];
const check = (name, ok, detail) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail === undefined ? '' : ' ' + JSON.stringify(detail)}`);
  if (!ok) failures.push(name);
};
const launch = () => _electron.launch({
  executablePath: TARGET.exe,
  args: ['--user-data-dir=' + chromium, FLAT_RUN ? '--disable-3d-apis' : '--enable-unsafe-swiftshader', ...(process.platform === 'linux' ? ['--no-sandbox'] : []), ...TARGET.args],
  cwd: TARGET.cwd,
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
// A lift, a bus and a train are rides that are watched for a few seconds (M13).
const rideIs = (p, kind) => p.waitForFunction((k) => document.getElementById('city-layer').dataset.ride === k, kind, { timeout: 5000 });
const rideOver = (p) => p.waitForFunction(() => document.getElementById('city-layer').dataset.ride === undefined, null, { timeout: 20000 });
const hold = async (p, key, ms) => { await p.keyboard.down(key); await p.waitForTimeout(ms); await p.keyboard.up(key); await p.waitForTimeout(150); };
const call = (p, name, ...args) => p.evaluate(async ([n, a]) => {
  const w = (await window.mall.call('summary')).worldId;
  try { return { value: await window.mall.scopedCall(w, n, ...a) }; } catch (e) { return { error: e.message }; }
}, [name, args]);

(async () => {
  let app = await launch();
  // Which app started. A packaged build is not told, so a run that ended up on other sources than
  // the package's own copy must not count as a run of it.
  if (PACKAGE) {
    const startedAt = await app.evaluate(({ app: a }) => a.getAppPath());
    check('The app under test is the copy inside the packaged build', samePath(startedAt, TARGET.app), { app: startedAt });
  }
  let p = await app.firstWindow();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await completeFirstArrival(p, () => {});
  // Pictures are for showing the city, so a run that takes them fixes a clear summer noon first;
  // otherwise they would show the hour and the weather of the run (often night).
  if (SHOTS) await p.evaluate(async () => { await window.mall.call('cityPrefsSet', { ...(await window.mall.call('cityPrefsGet')), clock: 'noon', season: 'summer', weather: 'clear' }); });

  // ---- open, walk, cameras ---------------------------------------------------------------------
  await p.locator('#city-open').click();
  await p.waitForFunction(() => document.getElementById('city-layer').dataset.district, null, { timeout: 15000 });
  await p.waitForTimeout(1500);
  let s = await city(p);
  const webgl = s.preset !== 'flat';
  check('The City button opens the city on the Central plaza', !s.hidden && s.district === 'central' && s.place === '01 Central District' && !s.trouble, s);
  if (FLAT_RUN) check('Without WebGL2 the city opens as the 2D map and says so', !webgl && /2D map/.test(s.stats), { preset: s.preset, stats: s.stats });
  else check(process.platform === 'linux' ? 'Linux draws the city in 3D (WebGL2)' : 'The city view says how it is drawn', process.platform === 'linux' ? webgl : true, { webgl, preset: s.preset, stats: s.stats });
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
    await p.locator('.city-bar select[aria-label="City graphics"]').selectOption('ps1');
    // The line of figures is rewritten once a second, so wait for it rather than for a fixed time.
    await p.waitForFunction(() => /×240/.test(document.querySelector('#city-layer .city-stats')?.textContent ?? ''), null, { timeout: 5000 }).catch(() => {});
    s = await city(p);
    check('The graphics preset changes the picture size', s.preset === 'ps1' && /×240/.test(s.stats), { stats: s.stats });
    // The picture is drawn at that size and the page scales it up: no second pass at the window's size.
    const drawn = await p.evaluate(() => { const c = document.querySelector('#city-layer .city-canvas'); return { height: c.height, shown: Math.round(c.getBoundingClientRect().height) }; });
    check('The 3D picture is drawn small and scaled up by the page', drawn.height === 240 && drawn.shown > 240, drawn);
    await shot(p, 'city-03-ps1');
    await p.locator('.city-bar select[aria-label="City graphics"]').selectOption('flat');
    await p.waitForTimeout(600);
    check('The 2D map can be chosen on any device', (await city(p)).preset === 'flat' && await p.locator('#city-layer .city-flat').isVisible());
    await shot(p, 'city-04-2d');
    await p.locator('.city-bar select[aria-label="City graphics"]').selectOption('ps2');
    await p.waitForTimeout(600);
  }

  // ---- City Hall's list: go to a building, enter it, come back -------------------------------------
  await p.locator('.city-bar button', { hasText: 'Directory' }).click();
  await p.locator('#panel h2', { hasText: 'City Hall' }).waitFor({ timeout: 10000 });
  const listed = await p.locator('#panel li[data-building]').count();
  check('City Hall lists every named building with a way to open it', listed >= 70 && await p.locator('#panel .city-panel ul.city-directory').count() === 12, { listed });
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

  // ---- M3: inside the building: a generated room, its terminal, the way back out --------------------
  if (webgl) {
    await surface(p).focus();
    await p.keyboard.press('r');
    await p.waitForFunction(() => document.getElementById('city-layer').dataset.inside === 'central.admin-tower', null, { timeout: 10000 });
    await p.waitForTimeout(500);
    s = await city(p);
    check('R at the door walks inside: a lobby generated for this building, with the way out at hand', /Central Administration Tower · Lobby/.test(s.place) && /Back to the street/.test(s.prompt) && /solids/.test(s.stats), { place: s.place, prompt: s.prompt, stats: s.stats });
    await shot(p, 'city-05b-inside');
    await p.keyboard.down('w');
    await p.waitForFunction(() => document.getElementById('city-layer').dataset.near === 'app', null, { timeout: 20000 });
    await p.keyboard.up('w');
    await p.waitForTimeout(300);
    s = await city(p);
    await shot(p, 'city-05c-terminal');
    await p.keyboard.press('e');
    await p.locator('#panel h2', { hasText: 'Command Mode' }).waitFor({ timeout: 10000 });
    check('The terminal inside opens the same real Command Mode', /Open Command Mode/.test(s.prompt), { prompt: s.prompt });
    await p.locator('#panel button', { hasText: 'Back to the city' }).click();
    await p.waitForTimeout(400);
    await surface(p).focus();
    await p.keyboard.press('r');
    await p.waitForFunction(() => { const d = document.getElementById('city-layer').dataset; return !d.inside && d.near === 'central.admin-tower'; }, null, { timeout: 10000 });
    s = await city(p);
    check('R again leaves the room for the same door on the street', /Enter Central Administration Tower/.test(s.prompt) && s.district === 'central', { prompt: s.prompt });
  }

  // ---- M7: the lift to the roof, the stairs to the service level under the block ---------------------
  if (webgl) {
    const nearIs = (id) => p.waitForFunction((want) => document.getElementById('city-layer').dataset.near === want, id, { timeout: 20000 });
    const spaceIs = (want) => p.waitForFunction((w) => (document.getElementById('city-layer').dataset.space ?? '') === w, want, { timeout: 10000 });
    const walkTo = async (key, id) => { await p.keyboard.down(key); await nearIs(id); await p.keyboard.up(key); await p.waitForTimeout(200); };
    await p.keyboard.press('r'); await spaceIs('room');
    await walkTo('d', 'lift');
    await p.keyboard.press('e'); await rideIs(p, 'lift');
    const low = await city(p);
    await p.waitForTimeout(900);
    const high = await city(p);
    await shot(p, 'city-05c-lift-ride');
    await rideOver(p); await spaceIs('roof'); await p.waitForTimeout(900);
    s = await city(p);
    check('The lift is a ride that is watched: the eye rises along the face of the tower, and the use key is offered to skip it',
      low.place === 'The lift up the face of Central Administration Tower' && /Skip the ride/.test(low.prompt) && Number(high.y) > Number(low.y) + 3 && high.ride === 'lift', { place: low.place, prompt: low.prompt, from: low.y, to: high.y });
    check('The lift goes to the roof: the walker stands on top of the tower, out in the city', s.place === 'Roof of Central Administration Tower' && /Lift down into Central Administration Tower/.test(s.prompt) && !s.inside && /blocks/.test(s.stats), { place: s.place, prompt: s.prompt, stats: s.stats });
    await shot(p, 'city-05d-roof');
    // Down again, and this ride is skipped with the use key: it ends at once, in the room.
    await p.keyboard.press('e'); await rideIs(p, 'lift');
    const began = Date.now();
    await p.keyboard.press('e'); await spaceIs('room');
    check('The use key skips a ride: the lift down ends at once, in the room', Date.now() - began < 1500 && (await city(p)).ride === undefined, { ms: Date.now() - began });
    await walkTo('a', 'down');
    await p.keyboard.press('e'); await spaceIs('under'); await p.waitForTimeout(500);
    s = await city(p);
    check('Stairs lead down to the service level under the block, where the same stairs lead back up', /^Service level · block 0, -1$/.test(s.place) && /Stairs up to Central Administration Tower/.test(s.prompt), { place: s.place, prompt: s.prompt });
    await shot(p, 'city-05e-service-level');
    await p.keyboard.press('e'); await spaceIs('room');
    await walkTo('d', 'exit');
    await p.keyboard.press('e'); await spaceIs('');
    await nearIs('central.admin-tower');
    s = await city(p);
    check('The way out returns to the tower\'s street door', /Enter Central Administration Tower/.test(s.prompt) && s.district === 'central', { prompt: s.prompt });
  }

  // ---- M8: fast travel to a subway station, down its stairs, and a train to another district ---------
  if (webgl) {
    const nearIs = (id) => p.waitForFunction((want) => document.getElementById('city-layer').dataset.near === want, id, { timeout: 20000 });
    const spaceIs = (want) => p.waitForFunction((w) => (document.getElementById('city-layer').dataset.space ?? '') === w, want, { timeout: 10000 });
    await p.keyboard.press('t');
    await p.locator('#city-layer .city-travel').waitFor({ state: 'visible', timeout: 5000 });
    await p.locator('#city-layer .city-travel input').fill('central station subway'); // the Transit District also has a building called Central Station
    await p.keyboard.press('Enter');
    await nearIs('st_1_1');
    await p.waitForTimeout(1200);
    s = await city(p);
    const vehicles = Number(await p.evaluate(() => document.getElementById('city-layer').dataset.traffic));
    check('Fast travel finds a subway station and stops at its stairs on the plaza; traffic moves on the streets as scenery', /Stairs down to Central station/.test(s.prompt) && vehicles > 0, { prompt: s.prompt, vehicles });
    await shot(p, 'city-05f-station-stairs');
    await p.keyboard.press('e'); await spaceIs('platform'); await p.waitForTimeout(600);
    s = await city(p);
    await shot(p, 'city-05g-platform');
    await p.keyboard.down('w'); await nearIs('board'); await p.keyboard.up('w'); await p.waitForTimeout(200);
    await p.keyboard.press('e');
    await p.locator('#city-layer .city-rides').waitFor({ state: 'visible', timeout: 5000 });
    const stops = await p.locator('#city-layer .city-rides li button').allTextContents();
    await p.locator('#city-layer .city-rides input').fill('Technology');
    await p.keyboard.press('Enter');
    await rideIs(p, 'train');
    const leaving = await city(p);
    await p.waitForTimeout(1600);
    const tunnel = await city(p);
    await shot(p, 'city-05h-train-ride');
    await rideOver(p);
    await p.waitForFunction(() => /Technology station/.test(document.querySelector('#city-layer .city-place')?.textContent ?? ''), null, { timeout: 10000 });
    const rode = await city(p), told = await p.locator('#notice').textContent();
    check('A train ride is watched: the carriage pulls out of the platform into the tunnel, and the next platform is around the rider at the end',
      leaving.place === 'Train to Technology' && tunnel.ride === 'train' && Number(tunnel.z) > Number(leaving.z) + 10 && rode.ride === undefined, { place: leaving.place, from: leaving.z, to: tunnel.z });
    check('On the platform the board lists the other stations with their lines; a ride is told as lines and stops and changes only the place',
      /^Central station · Line B and Line 2$/.test(s.place) && stops.length >= 11 && stops.includes('Technology · Line 2 east, 2 stops, then Line D north, 1 stop') && rode.place === 'Technology station · Line D and Line 1' && /Line 2 east, 2 stops, then Line D north, 1 stop/.test(told),
      { from: s.place, stops: stops.length, to: rode.place, told });
    // Back the same way, and up the stairs onto the plaza.
    await p.keyboard.down('w'); await nearIs('board'); await p.keyboard.up('w'); await p.waitForTimeout(200);
    await p.keyboard.press('e');
    await p.locator('#city-layer .city-rides').waitFor({ state: 'visible', timeout: 5000 });
    await p.locator('#city-layer .city-rides input').fill('Central');
    await p.keyboard.press('Enter');
    await rideIs(p, 'train'); await rideOver(p);
    await p.waitForFunction(() => /^Central station/.test(document.querySelector('#city-layer .city-place')?.textContent ?? ''), null, { timeout: 10000 });
    await surface(p).focus();
    // A rider steps off facing the south end of the island, where the stairs to the street are.
    await p.keyboard.down('w'); await nearIs('street'); await p.keyboard.up('w'); await p.waitForTimeout(200);
    await p.keyboard.press('e'); await spaceIs('');
    await nearIs('st_1_1');
    s = await city(p);
    check('The stairs lead back up to the plaza, in front of the station', s.district === 'central' && /Stairs down to Central station/.test(s.prompt), { prompt: s.prompt, district: s.district });
  }

  // ---- M5: a hired agent is a character in the city, idle because nothing is recorded for it --------
  // Hired through the same call Command Mode makes. The scripted demo provider is not AI and says so.
  const hired = await p.evaluate(async () => {
    try { const world = (await window.mall.call('summary')).worldId; return (await window.mall.scopedCall(world, 'harnessAgentCreate', { name: 'Mara', profession: 'Engineer', provider: { kind: 'scripted' } })).name; } catch (e) { return 'ERR ' + e.message; }
  });
  const hiredAt = Date.now();
  await p.waitForFunction(() => document.getElementById('city-layer').dataset.people === '1', null, { timeout: 25000 }).catch(() => {});
  // The city looks at recorded state every 15 seconds by itself. The app's own event for this
  // world makes it look at once, so the new agent is in the city within a moment of being hired.
  const appeared = Date.now() - hiredAt;
  check('An event of this world reaches the city at once: the hired agent is there within five seconds, not at the next look', hired === 'Mara' && appeared < 5000, { ms: appeared });
  await surface(p).focus();
  await p.keyboard.press('t');
  await p.locator('#city-layer .city-travel').waitFor({ state: 'visible', timeout: 5000 });
  await p.keyboard.type('mara');
  await p.waitForTimeout(300);
  const foundPeople = await p.locator('#city-layer .city-travel li:not([hidden])').allTextContents();
  await p.keyboard.press('Enter');
  await p.waitForFunction(() => document.getElementById('city-layer').dataset.near === 'technology.dev-studio', null, { timeout: 10000 }).catch(() => {});
  const personNotice = await p.evaluate(() => document.getElementById('notice')?.textContent ?? '');
  check('A hired agent is a character in the city: found by name, idle by its workplace door, and marked scripted',
    hired === 'Mara' && foundPeople[0] === 'Mara · agent, Engineer, idle' && /Mara, Engineer: idle \(scripted, not AI\)\. By the door of Software Development Studio\./.test(personNotice), { hired, foundPeople, personNotice });
  await shot(p, 'city-09-agent');

  // ---- M2: fast travel, the map you can click, saved settings and a remapped key ---------------------
  await surface(p).focus();
  await p.keyboard.press('t');
  await p.locator('#city-layer .city-travel').waitFor({ state: 'visible', timeout: 5000 });
  const places = await p.locator('#city-layer .city-travel li').count();
  await p.keyboard.type('relay');
  await p.waitForTimeout(200);
  const matches = await p.locator('#city-layer .city-travel li:not([hidden])').allTextContents();
  await p.keyboard.press('Enter');
  await p.waitForFunction(() => document.getElementById('city-layer').dataset.near === 'transit.relay-tower', null, { timeout: 10000 });
  s = await city(p);
  check('T opens fast travel; typing filters it and Enter goes there', places >= 83 && matches.length >= 1 && matches[0].startsWith('Relay Tower') && s.district === 'transit' && await p.locator('#city-layer .city-travel').isHidden(), { places, matches, district: s.district });
  await shot(p, 'city-07-travelled');
  if (webgl) {
    await p.keyboard.press('m');
    await p.waitForTimeout(700);
    s = await city(p);
    // The walker faces the building after travelling, so a point a few metres ahead of it is the building.
    const box = await p.locator('#city-layer').boundingBox(), px = 9 * box.height / 520, yaw = Number(s.yaw);
    await p.mouse.click(box.x + box.width / 2 + Math.sin(yaw) * px, box.y + box.height / 2 - Math.cos(yaw) * px);
    await p.locator('#city-layer .city-card').waitFor({ state: 'visible', timeout: 5000 });
    const cardText = await p.locator('#city-layer .city-card').textContent();
    check('M shows the map from above and a click on a building opens its card', s.mode === 'top' && /Relay Tower/.test(cardText) && /Opens the Relay Tower/.test(cardText), { mode: s.mode, card: cardText.slice(0, 120) });
    const liveLine = await p.locator('#city-layer .city-card .city-card-live').textContent();
    check('The card says what is recorded right now: no worker machine is enrolled in a new profile', /^Now: No worker machine is enrolled\./.test(liveLine) && s.live === 'on', { liveLine, live: s.live });
    await shot(p, 'city-08-map-card');
    await p.locator('#city-layer .city-card button', { hasText: 'Enter' }).click();
    await p.locator('#panel h2', { hasText: 'Relay Tower' }).waitFor({ timeout: 10000 });
    check('The card’s Enter opens the real Relay Tower panel', true);
    await p.locator('#panel button', { hasText: 'Back to the city' }).click();
    await p.waitForTimeout(300);
    await p.keyboard.press('m');
    await p.waitForTimeout(500);
  }
  await p.locator('.city-bar button', { hasText: 'Directory' }).click();
  await p.locator('#panel h2', { hasText: 'City Hall' }).waitFor({ timeout: 10000 });
  await p.evaluate(() => { const r = document.getElementById('city-set-fov'); r.value = '92'; r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); });
  const travelKey = p.locator('#panel .city-keys li[data-action="travel"]');
  await travelKey.locator('button').click();
  await p.keyboard.press('w');
  await p.waitForTimeout(300);
  const refusedKey = await p.locator('#city-keys-status').textContent();
  await travelKey.locator('button').click();
  await p.keyboard.press('g');
  await p.waitForTimeout(400);
  check('A key already in use is refused in words; a free key is taken', /already used for “Walk forward”/.test(refusedKey) && (await travelKey.locator('kbd').textContent()) === 'G', { refusedKey, now: await travelKey.locator('kbd').textContent() });
  await p.locator('#panel button', { hasText: 'Back to the city' }).click();
  await surface(p).focus();
  await p.keyboard.press('t');
  await p.waitForTimeout(300);
  const oldKeyDead = await p.locator('#city-layer .city-travel').isHidden();
  await p.keyboard.press('g');
  await p.locator('#city-layer .city-travel').waitFor({ state: 'visible', timeout: 5000 });
  await p.keyboard.press('Escape');
  check('The remapped key opens fast travel and the old one no longer does; Escape closes the menu', oldKeyDead && await p.locator('#city-layer .city-travel').isHidden());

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
  await p.waitForFunction(() => document.getElementById('mall-map')?.dataset.mode, null, { timeout: 30000 });
  await p.waitForTimeout(1500);
  await p.locator('#city-open').click();
  await p.waitForFunction(() => document.getElementById('city-layer').dataset.district, null, { timeout: 15000 });
  await p.locator('.city-bar button', { hasText: 'Directory' }).click();
  await p.locator('#panel h2', { hasText: 'City Hall' }).waitFor({ timeout: 10000 });
  const hall = await p.locator('#panel li[data-building="central.city-hall"] strong').textContent();
  const state = await call(p, 'cityState');
  check('After a full relaunch the renamed building and the saved revision are still there', hall === 'Town Hall' && state.value?.revision === 1 && state.value?.seed === 'liminal-city', { hall, revision: state.value?.revision });
  const kept = await call(p, 'cityPrefsGet');
  check('The view settings and the remapped key were kept across the relaunch', kept.value?.fov === 92 && kept.value?.keys?.travel?.[0] === 'g' && (!webgl || kept.value?.preset === 'ps2'), { fov: kept.value?.fov, travel: kept.value?.keys?.travel, preset: kept.value?.preset, mode: kept.value?.mode });
  const badPrefs = await call(p, 'cityPrefsSet', { keys: { forward: ['Escape'] } });
  check('The allowlist refuses a key map that would take an app-wide key', !!badPrefs.error, badPrefs.error);
  const undone = await call(p, 'cityUndo');
  check('Undo after the relaunch gives the building its name back', undone.value?.counts?.changed === 0 && undone.value?.canUndo === false, undone.value?.counts);
  // ---- City Hall's building tools: a theme, a street part, and an imported 3D model -----------------
  const layerData = (key) => p.evaluate((k) => document.getElementById('city-layer').dataset[k] ?? '', key);
  const tools = p.locator('#panel details.city-tools');
  await tools.locator('summary').click();
  await tools.locator('select[aria-label="City theme"]').selectOption('noir');
  await tools.locator('button', { hasText: 'Use this theme' }).click();
  await p.waitForFunction(() => document.getElementById('city-layer').dataset.theme === 'noir', null, { timeout: 15000 });
  await p.waitForFunction(() => document.getElementById('notice').textContent.includes('City theme: Corporate noir.'), null, { timeout: 15000 });
  const themed = await call(p, 'cityState');
  check('A theme chosen in City Hall is saved and the open city takes it; the tools stay open for the next change',
    themed.value?.edits?.theme === 'noir' && await tools.evaluate((d) => d.open), { theme: themed.value?.edits?.theme });
  await tools.locator('select[aria-label="Part to place"]').selectOption('bench');
  await tools.locator('.city-build > *', { has: p.locator('h3', { hasText: 'Street furniture' }) }).locator('button', { hasText: 'Place it in front of me' }).click();
  await p.waitForFunction(() => document.getElementById('notice').textContent.includes('Part placed.'), null, { timeout: 15000 });
  const withPart = await call(p, 'cityState');
  const bench = withPart.value?.edits?.props?.[0];
  check('A bench is placed three metres in front of the walker, not on the walker', withPart.value?.edits?.props?.length === 1 && bench.part === 'bench' && Math.abs(Math.hypot(bench.x - 36, bench.z - 52) - 3) < 1, withPart.value?.edits?.props);
  // The file dialog belongs to the system, so the run answers it in the main process: first with a file that
  // is no model, then with a part of the app's own kit. The page never sees a path either way.
  const fake = path.join(chromium, 'not-a-model.glb');
  fs.writeFileSync(fake, 'This is a text file with a model\'s name.\n'.repeat(4));
  const answerDialog = (file) => app.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] }); }, file);
  await answerDialog(fake);
  await tools.locator('button', { hasText: 'Import a .glb file' }).click();
  await p.waitForFunction(() => /binary glTF/.test(document.getElementById('notice').textContent), null, { timeout: 15000 });
  const afterFake = await call(p, 'cityModels');
  check('A file that is not a model is refused in words and nothing is kept', afterFake.value?.length === 0, { notice: await p.locator('#notice').textContent(), kept: afterFake.value?.length });
  await answerDialog(path.join(APP, 'assets', 'city', 'kit', 'car.glb'));
  await tools.locator('button', { hasText: 'Import a .glb file' }).click();
  await tools.locator('.city-models li').first().waitFor({ timeout: 15000 });
  await tools.locator('.city-models li button', { hasText: 'Stand it in front of me' }).first().click();
  await p.waitForFunction(() => document.getElementById('city-layer').dataset.models !== undefined && document.getElementById('notice').textContent.includes('placed.'), null, { timeout: 15000 });
  const withModel = await call(p, 'cityState'), imported = await call(p, 'cityModels');
  const stood = await layerData('models');
  check('A checked .glb file is imported and stood in the street' + (webgl ? ', and the 3D view draws it' : ''),
    imported.value?.length === 1 && imported.value[0].placed === 1 && withModel.value?.edits?.models?.length === 1 && (!webgl || stood === '1'),
    { name: imported.value?.[0]?.name, triangles: imported.value?.[0]?.triangles, placed: imported.value?.[0]?.placed, drawn: stood });
  const escape = await call(p, 'cityModelMesh', '../../etc/passwd');
  check('The allowlist refuses a model id that is not one', !!escape.error, escape.error);
  await shot(p, 'city-07-build-tools');
  // ---- M14: a room furnished from City Hall, and one building saved as a file and placed from it ------
  if (webgl) {
    const spaceIs = (want) => p.waitForFunction((w) => (document.getElementById('city-layer').dataset.space ?? '') === w, want, { timeout: 10000 });
    const noticeHas = (text) => p.waitForFunction((t) => document.getElementById('notice').textContent.includes(t), text, { timeout: 15000 });
    const OFFICE = 'central.user-settings';
    await p.locator('.city-bar button', { hasText: 'Travel' }).click();
    await p.locator('#city-layer .city-travel').waitFor({ state: 'visible', timeout: 5000 });
    await p.locator('#city-layer .city-travel input').fill('User Settings');
    await p.keyboard.press('Enter');
    await p.waitForFunction((id) => document.getElementById('city-layer').dataset.near === id, OFFICE, { timeout: 20000 });
    await surface(p).focus();
    await p.keyboard.press('r'); await spaceIs('room');
    // The count of solids in the picture is written once a second: read it when it has settled on the room's.
    const solids = async () => { let last = -1; for (let i = 0; i < 12; i++) { await p.waitForTimeout(700); const n = Number(/(\d+) solids/.exec((await city(p)).stats)?.[1]); if (n === last) return n; last = n; } return last; };
    const solidsBefore = await solids();
    // City Hall is read again where the walker stands now: inside a room it has a box for that room.
    await p.locator('.city-bar button', { hasText: 'Directory' }).click();
    const roomBox = tools.locator('.city-build > *', { has: p.locator('h3', { hasText: 'This room' }) });
    await roomBox.waitFor({ timeout: 10000 });
    await roomBox.locator('select[aria-label="Furniture to place"]').selectOption('sofa');
    await roomBox.locator('button', { hasText: 'Place it in front of me' }).click();
    await noticeHas('Furniture placed.');
    const solidsAfter = await solids();
    const furnished = await call(p, 'cityState'), sofa = furnished.value?.edits?.rooms?.[OFFICE]?.added?.[0], inRoom = await city(p);
    check('A sofa from the kit is stood in the room from City Hall: saved with the city, drawn at once, and the walker is still in the room',
      sofa?.part === 'sofa' && Number.isInteger(sofa.x * 2) && inRoom.space === 'room' && inRoom.inside === OFFICE && solidsAfter > solidsBefore,
      { sofa, space: inRoom.space, solids: [solidsBefore, solidsAfter] });
    await shot(p, 'city-07b-furnished-room');
    // A piece in the doorway is refused in words by the main process, and nothing is saved.
    const blocked = await call(p, 'cityRoomAdd', OFFICE, { part: 'bookshelf', x: 9, z: 17, rot: 0 });
    const seat = await call(p, 'cityRoomRemove', OFFICE, 'office_chair@6,6.75');
    const outside = await call(p, 'cityRoomAdd', OFFICE, { part: 'bench', x: 4, z: 4, rot: 0 });
    check('The allowlist refuses furniture that would block a door, the removal of an agent\'s seat, and a street part in a room',
      /block the way/.test(blocked.error ?? '') && /seat is here/.test(seat.error ?? '') && /stood in a room/.test(outside.error ?? '') && (await call(p, 'cityState')).value?.edits?.rooms?.[OFFICE]?.added?.length === 1,
      [blocked.error, seat.error, outside.error]);
    // The building is saved as a template file (the system's dialog is answered in the main process), and placed from that file.
    const templateFile = path.join(chromium, 'office-template.json');
    await app.evaluate(({ dialog }, f) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: f }); }, templateFile);
    await tools.locator('select[aria-label="Building to change"]').selectOption(OFFICE);
    await tools.locator('button', { hasText: 'Save as a template file' }).click();
    await noticeHas('Template saved');
    const template = JSON.parse(fs.readFileSync(templateFile, 'utf8'));
    await answerDialog(templateFile);
    const placedFrom = await call(p, 'cityBuildingImport', { x: 36, z: 52 });
    const copy = placedFrom.value?.edits?.buildings?.at(-1), copyRoom = copy ? placedFrom.value.edits.rooms?.[copy.id] : null;
    await answerDialog(fake);
    const notOne = await call(p, 'cityBuildingImport', { x: 36, z: 52 });
    check('A building is saved as a template file without its place, id or app, and placed from the file with its furnished room; a file that is no template is refused',
      template.format === 'liminal-city-building/1' && template.building?.name === 'User Settings' && template.room?.added?.[0]?.part === 'sofa' && !/central\.|"x": 3\d\d|"app"/.test(fs.readFileSync(templateFile, 'utf8'))
        && copy?.name === 'User Settings' && copy.id.startsWith('u_') && copyRoom?.added?.[0]?.part === 'sofa' && copyRoom.added[0].id !== sofa.id && /not valid JSON/.test(notOne.error ?? ''),
      { template: template.building, copy: copy && { id: copy.id.slice(0, 6), x: copy.x, z: copy.z }, room: copyRoom?.added?.length, refused: notOne.error });
    // Put the city back as it was for the steps below: the copy and the sofa are undone, and the walker goes out.
    await call(p, 'cityUndo'); await call(p, 'cityUndo');
    const back = await call(p, 'cityState');
    check('Undo takes the placed copy and the sofa away again', back.value?.edits?.buildings?.length === withModel.value?.edits?.buildings?.length && !back.value?.edits?.rooms?.[OFFICE], { buildings: back.value?.edits?.buildings?.length, rooms: Object.keys(back.value?.edits?.rooms ?? {}) });
    await surface(p).focus();
    await p.keyboard.press('r'); await spaceIs('');
  }
  // ---- M15: the city at work. A memory the owner keeps is a record; the archive's counter shows it -----
  {
    const before = Number(await layerData('scenes'));
    const kept = await call(p, 'harnessMemoryCreate', { scope: 'colony', title: 'Where the spare keys are', body: 'In the blue tin on the second shelf.' });
    await p.waitForFunction((n) => Number(document.getElementById('city-layer').dataset.scenes) > n, before, { timeout: 25000 }).catch(() => {});
    const scenesOn = Number(await layerData('scenes'));
    await p.locator('#city-layer select[aria-label="Map overlay"]').selectOption('infrastructure');
    await p.waitForFunction(() => document.getElementById('city-layer').dataset.overlay === 'infrastructure', null, { timeout: 10000 });
    const legend = await p.locator('#city-layer .city-legend li').allTextContents(), legendTitle = await p.locator('#city-layer .city-legend h4').textContent();
    await p.locator('.city-bar button', { hasText: 'Directory' }).click();
    await p.locator('#panel .city-work').waitFor({ timeout: 10000 });
    const atWork = await p.locator('#panel .city-work li').allTextContents(), said = await p.locator('#panel .city-work').textContent();
    check('A memory the owner keeps lights the archive\'s counter, City Hall says it in words, and the chosen overlay shows its legend and is named there too',
      !!kept.value?.id && scenesOn > before && atWork.some((t) => /Archive Warehouse · 1 memory kept\./.test(t)) && legend.length === 4 && legend.includes('No reading right now') && /This computer, model use, the relay, plugins and checks/.test(legendTitle) && /Map overlay: This computer/.test(said),
      { memory: kept.value?.id ? 'kept' : kept.error, scenes: [before, scenesOn], atWork: atWork.slice(0, 3), legend });
    await shot(p, 'city-07c-at-work');
    await p.locator('#city-layer select[aria-label="Map overlay"]').selectOption('none');
    await p.waitForFunction(() => document.getElementById('city-layer').querySelector('.city-legend').hidden, null, { timeout: 10000 });
    const overlayKept = await call(p, 'cityPrefsGet');
    check('The overlay is one of the view\'s saved choices, and choosing none takes the legend away', overlayKept.value?.overlay === 'none' && (await layerData('overlay')) === 'none', { overlay: overlayKept.value?.overlay });
  }
  // ---- M16: more of the places. A road piece laid in a block, the one game, the monorail, the depths ----
  {
    const noticeHas = (text) => p.waitForFunction((t) => document.getElementById('notice').textContent.includes(t), text, { timeout: 15000 });
    const propsBefore = (await call(p, 'cityState')).value?.edits?.props?.length ?? 0;
    await tools.locator('select[aria-label="Part to place"]').selectOption('road_piece');
    await tools.locator('.city-build > *', { has: p.locator('h3', { hasText: 'Street furniture' }) }).locator('button', { hasText: 'Place it in front of me' }).click();
    await noticeHas('Piece laid.');
    const laid = (await call(p, 'cityState')).value?.edits?.props ?? [], piece = laid.at(-1);
    check('A road piece from the kit is laid in front of the walker on a four-metre grid, saved as a street part like a bench',
      laid.length === propsBefore + 1 && piece?.part === 'road_piece' && piece.x % 4 === 0 && piece.z % 4 === 0, { piece, props: [propsBefore, laid.length] });
    await call(p, 'cityUndo');
    // The game, from City Hall: a dialog over the city that is played with buttons and asks the app for nothing.
    const revision = (await call(p, 'cityState')).value?.revision;
    await p.locator('.city-bar button', { hasText: 'Directory' }).click();
    await p.locator('#panel button', { hasText: 'Play Lamp Round' }).click();
    const gameBox = p.locator('#city-layer .city-game');
    await gameBox.waitFor({ state: 'visible', timeout: 10000 });
    const cells = await gameBox.locator('.city-game-cell').count(), about = await gameBox.locator('.city-game-about').textContent(), status0 = await gameBox.locator('.city-game-status').textContent();
    // One move in a direction the grid allows from where the lamplighter stands.
    for (const dir of ['Step east', 'Step west', 'Step south', 'Step north']) { await gameBox.locator('button', { hasText: dir }).click(); if (await gameBox.getAttribute('data-moves') === '1') break; }
    const status1 = await gameBox.locator('.city-game-status').textContent(), moves = await gameBox.getAttribute('data-moves');
    await shot(p, 'city-07d-lamp-round');
    await p.keyboard.press('Escape');
    await gameBox.waitFor({ state: 'hidden', timeout: 5000 });
    check('Lamp Round opens from City Hall as a dialog over the city, is played with its buttons, says every move in words, and leaves the saved city as it was',
      cells >= 16 && /It reads and changes nothing in this app/.test(about) && /^You are at column \d, row \d of 4\./.test(status0) && moves === '1' && status1 !== status0 && (await call(p, 'cityState')).value?.revision === revision,
      { cells, status0, status1, moves });
  }
  if (webgl) {
    const nearIs = (id) => p.waitForFunction((want) => document.getElementById('city-layer').dataset.near === want, id, { timeout: 20000 });
    const spaceIs = (want) => p.waitForFunction((w) => (document.getElementById('city-layer').dataset.space ?? '') === w, want, { timeout: 10000 });
    const placeIs = (text) => p.waitForFunction((t) => document.querySelector('#city-layer .city-place')?.textContent === t, text, { timeout: 10000 });
    // The bar's Travel button, not the key: an earlier step gave fast travel another key.
    const travelTo = async (words, id) => { await p.locator('.city-bar button', { hasText: 'Travel' }).click(); await p.locator('#city-layer .city-travel').waitFor({ state: 'visible', timeout: 5000 }); await p.locator('#city-layer .city-travel input').fill(words); await p.keyboard.press('Enter'); await nearIs(id); await surface(p).focus(); await p.waitForTimeout(800); };
    const before = await call(p, 'cityState');
    await p.locator('#panel button', { hasText: 'Back to the city' }).click();
    await p.waitForTimeout(400);
    // The monorail: fast travel to a stop, the lift is used, and the ride runs along the beam to the next district.
    await travelTo('Central stop', 'mono_1');
    s = await city(p);
    const beams = Number(await layerData('monorail'));
    await shot(p, 'city-05i-monorail-stop');
    await p.keyboard.press('e');
    await p.locator('#city-layer .city-rides').waitFor({ state: 'visible', timeout: 5000 });
    const monoStops = await p.locator('#city-layer .city-rides li button').allTextContents();
    await p.locator('#city-layer .city-rides input').fill('Enterprise');
    await p.keyboard.press('Enter');
    await rideIs(p, 'monorail');
    const out = await city(p);
    await p.waitForTimeout(1500);
    const along = await city(p);
    await shot(p, 'city-05j-monorail-ride');
    await rideOver(p); await nearIs('mono_2');
    const off = await city(p), toldRide = await p.locator('#notice').textContent();
    check('The monorail stands over its street with a stop by the Central District; its lift lists the other stops, nearest first',
      /Take the monorail from Central/.test(s.prompt) && beams >= 6 && monoStops.length === 6 && monoStops.slice(0, 2).sort().join(' | ') === 'Agent · 1 stop west | Enterprise · 1 stop east', { prompt: s.prompt, beams, monoStops });
    check('A monorail ride is watched from the car, above the street, and ends at the lift of the stop that was chosen',
      out.place === 'Monorail to Enterprise' && /Skip the ride/.test(out.prompt) && along.ride === 'monorail' && Number(along.x) > Number(out.x) + 10 && Number(along.y) > 7 && off.ride === undefined && /Take the monorail from Enterprise/.test(off.prompt) && /You rode the monorail 1 stop east to Enterprise/.test(toldRide),
      { place: out.place, from: out.x, to: along.x, y: along.y, prompt: off.prompt, told: toldRide });
    // The depths: the door in the Abandoned Corporate Tower leads into a corridor that goes on, and back.
    await travelTo('Abandoned Corporate Tower', 'forgotten.abandoned-tower');
    await p.keyboard.press('r'); await spaceIs('room');
    await p.keyboard.down('w'); await p.waitForFunction(() => Number(document.getElementById('city-layer').dataset.z) <= 3.1, null, { timeout: 20000 }); await p.keyboard.up('w'); await p.waitForTimeout(200);
    await p.keyboard.down('a'); await nearIs('depths'); await p.keyboard.up('a'); await p.waitForTimeout(200);
    const atDoor = await city(p);
    await p.keyboard.press('e'); await spaceIs('corridor'); await placeIs('The long corridor · stretch 1 (fiction)'); await p.waitForTimeout(600);
    const toldDepths = await p.locator('#notice').textContent();
    await shot(p, 'city-05k-long-corridor');
    await p.keyboard.down('w'); await nearIs('on'); await p.keyboard.up('w'); await p.waitForTimeout(200);
    await p.keyboard.press('e'); await placeIs('The long corridor · stretch 2 (fiction)');
    const second = await city(p);
    await nearIs('back'); await p.keyboard.press('e'); await placeIs('The long corridor · stretch 1 (fiction)');
    await p.keyboard.down('w'); await nearIs('back'); await p.keyboard.up('w'); await p.waitForTimeout(200);
    await p.keyboard.press('e'); await spaceIs('room');
    const upAgain = await city(p);
    await p.keyboard.press('r'); await spaceIs('');
    const after = await call(p, 'cityState');
    check('A door in the Abandoned Corporate Tower leads into a corridor that is on no plan: it goes on stretch after stretch, says it is fiction, and leads back the way it came',
      /A corridor that is on no plan \(fiction\)/.test(atDoor.prompt) && /It goes on\. Fiction: nothing here is real, and nothing is saved\./.test(toldDepths) && second.space === 'corridor' && upAgain.inside === 'forgotten.abandoned-tower' && /Abandoned Corporate Tower/.test(upAgain.place),
      { door: atDoor.prompt, told: toldDepths, second: second.place, back: upAgain.place });
    check('Neither the ride nor the depths saved anything: the city and its list of found passages are as before',
      after.value?.revision === before.value?.revision && JSON.stringify(after.value?.found) === JSON.stringify(before.value?.found), { revision: [before.value?.revision, after.value?.revision], found: after.value?.found?.length });
    // Back to the door the steps below start from.
    await travelTo('User Settings', 'central.user-settings');
  }
  await p.locator('.city-bar button', { hasText: 'Directory' }).click();
  await p.locator('#city-set-clock').waitFor({ timeout: 10000 });
  // ---- M17: the hired agent as an individual. Its record on a card, clothing and a home from City Hall ----
  {
    const noticeHas = (text) => p.waitForFunction((t) => document.getElementById('notice').textContent.includes(t), text, { timeout: 15000 });
    const personCard = p.locator('#city-layer .city-person');
    await p.locator('#panel .city-staff li', { hasText: 'Mara' }).locator('button', { hasText: 'About' }).click();
    await personCard.waitFor({ state: 'visible', timeout: 10000 });
    await p.waitForFunction(() => document.querySelector('#city-layer .city-person').dataset.read !== 'reading', null, { timeout: 15000 });
    const read = await personCard.getAttribute('data-read'), said = await personCard.locator('.city-person-status').textContent();
    const lineOf = async (key) => (await personCard.locator(`dd[data-key="${key}"]`).textContent().catch(() => null));
    const record = { department: await lineOf('department'), lead: await lineOf('lead'), title: await lineOf('title'), cls: await lineOf('class'), may: await lineOf('may'), done: await lineOf('done'), used: await lineOf('used'), limits: await lineOf('limits') };
    await shot(p, 'city-09b-agent-card');
    check('The hired agent\'s card shows its record as the app\'s own HR, class and Treasury answers have it: every part read, nothing made up',
      read === 'read' && /read just now/.test(said) && record.department === 'In no department.' && /answers to you/.test(record.lead) && /^No title · /.test(record.title) && record.cls === 'No class chosen.'
        && /^Level \d, /.test(record.may) && /^0 tasks, 0 subtasks, 0 approved writes, 0 passed checks\./.test(record.done) && /^0 today \(UTC\), 0 this month \(UTC\), 0 in all\./.test(record.used) && record.limits === 'No limit covers this agent.',
      { read, said, record });
    await personCard.locator('button', { hasText: 'Close' }).click();
    await personCard.waitFor({ state: 'hidden', timeout: 5000 });
    // A limit the owner sets in the Treasury is on the card the next time it is opened: the card reads, it keeps no copy.
    const limit = await call(p, 'harnessTreasuryLimit', { scope: 'organization', ownerId: null, period: 'month', tokens: 50000 }, 0);
    await p.locator('.city-bar button', { hasText: 'Directory' }).click();
    await p.locator('#panel .city-staff li', { hasText: 'Mara' }).locator('button', { hasText: 'About' }).click();
    await p.waitForFunction(() => /organization/.test(document.querySelector('#city-layer .city-person dd[data-key="limits"]')?.textContent ?? ''), null, { timeout: 15000 }).catch(() => {});
    const limited = await lineOf('limits');
    check('A spending limit set in the Treasury is on the agent\'s card when it is opened again, with what is used and what is left',
      !limit.error && limited === 'The organization\'s: 50,000 tokens a month, 0 used, 50,000 left.', { limit: limit.error ?? 'set', limited });
    await personCard.locator('button', { hasText: 'Close' }).click();
    // Clothing and a home, from City Hall's tools: saved with the city, and undone like any change.
    await p.locator('.city-bar button', { hasText: 'Directory' }).click();
    await tools.locator('select[aria-label="Hat of Mara"]').waitFor({ timeout: 10000 });
    await tools.locator('select[aria-label="Top of Mara"]').selectOption({ label: 'Brick' });
    await tools.locator('select[aria-label="Hat of Mara"]').selectOption('hard_hat');
    // Every change redraws City Hall: the lists are marked, so the next choice is made in the new ones.
    await p.evaluate(() => { document.querySelector('#panel select[aria-label="Home of Mara"]').dataset.before = '1'; });
    await tools.locator('button', { hasText: 'Dress Mara' }).click();
    await noticeHas('Mara is dressed as you chose.');
    await p.waitForFunction(() => { const s = document.querySelector('#panel select[aria-label="Home of Mara"]'); return !!s && !s.dataset.before; }, null, { timeout: 10000 });
    const shownHat = await tools.locator('select[aria-label="Hat of Mara"]').inputValue();
    await tools.locator('select[aria-label="Home of Mara"]').selectOption('central.user-settings');
    await tools.locator('button', { hasText: 'Set the home of Mara' }).click();
    await noticeHas('Mara lives at User Settings now.');
    const dressed = await call(p, 'cityState'), agentId = Object.keys(dressed.value?.edits?.wear ?? {})[0];
    const refusedHat = await call(p, 'cityWear', agentId, { hat: 'crown' }), refusedHome = await call(p, 'cityHome', agentId, '../x');
    check('City Hall dresses the agent and gives it a home: both are saved with the city, and the allowlist refuses a hat or a home that is not one',
      !!agentId && shownHat === 'hard_hat' && JSON.stringify(dressed.value.edits.wear[agentId]) === JSON.stringify({ top: 1, hat: 'hard_hat' }) && dressed.value.edits.homes[agentId] === 'central.user-settings'
        && /not one of the hats/.test(refusedHat.error ?? '') && !!refusedHome.error, { wear: dressed.value?.edits?.wear, homes: dressed.value?.edits?.homes, refused: [refusedHat.error, refusedHome.error] });
    await p.locator('#panel .city-staff li', { hasText: 'Mara' }).locator('button', { hasText: 'About' }).click();
    await personCard.waitFor({ state: 'visible', timeout: 10000 });
    const whereWords = await personCard.locator('.city-person-where').allTextContents();
    check('The card says where the agent lives and what it wears by the owner\'s choice', /Lives at User Settings \(your choice\)\./.test(whereWords[0] ?? '') && whereWords[1] === 'Wears, by your choice: brick top, hard hat.', { whereWords });
    await personCard.locator('button', { hasText: 'Go there' }).click();
    await p.waitForTimeout(900);
    await shot(p, 'city-09c-agent-dressed');
    await call(p, 'cityUndo'); await call(p, 'cityUndo');
    const bare = await call(p, 'cityState');
    check('Undo takes the home and the clothing away again', Object.keys(bare.value?.edits?.wear ?? {}).length === 0 && Object.keys(bare.value?.edits?.homes ?? {}).length === 0, { wear: bare.value?.edits?.wear, homes: bare.value?.edits?.homes });
    // The limit set for this step is taken away again, so the steps below run as before.
    const set = (await call(p, 'harnessTreasury')).value?.limits?.find((l) => l.scope === 'organization' && l.period === 'month');
    if (set) await call(p, 'harnessTreasuryUnlimit', set.id, set.revision);
    await p.locator('.city-bar button', { hasText: 'Directory' }).click();
    await p.locator('#city-set-clock').waitFor({ timeout: 10000 });
  }
  // ---- M9: the hour, the season and the weather are choices in City controls; nothing is fetched ------
  await p.locator('#city-set-clock').selectOption('noon');
  await p.locator('#city-set-season').selectOption('autumn');
  await p.locator('#city-set-weather').selectOption('rain');
  await p.waitForFunction(() => { const d = document.getElementById('city-layer').dataset; return d.weather === 'rain' && d.season === 'autumn' && d.night === '0.00'; }, null, { timeout: 15000 });
  await p.locator('#panel button', { hasText: 'Back to the city' }).click();
  await p.waitForTimeout(1200);
  const air = await p.evaluate(() => ({ ...document.getElementById('city-layer').dataset, words: document.querySelector('#city-layer .city-sky')?.textContent ?? '' }));
  check('Noon, autumn and rain chosen in City controls are what the city shows' + (webgl ? ', with rain falling in the 3D view' : '') + '; ambient sound stays off while sound is off in Comfort and display',
    air.words === 'Rain · autumn · chosen in City controls' && air.sky === 'chosen' && (!webgl || Number(air.drops) > 50) && air.ambience === 'off' && air.strange === '0',
    { words: air.words, drops: air.drops, ambience: air.ambience, strange: air.strange });
  await shot(p, 'city-08-themed-street');
  const viewChoices = await call(p, 'cityPrefsGet');
  check('The choices are kept with the other view settings on this computer', viewChoices.value?.weather === 'rain' && viewChoices.value?.season === 'autumn' && viewChoices.value?.clock === 'noon' && viewChoices.value?.strange === false, { weather: viewChoices.value?.weather, season: viewChoices.value?.season, clock: viewChoices.value?.clock });
  // ---- a door to one of the Enterprise District's screens ------------------------------------------
  await p.locator('.city-bar button', { hasText: 'Directory' }).click();
  await p.locator('#panel h2', { hasText: 'City Hall' }).waitFor({ timeout: 10000 });
  await p.locator('#panel li[data-building="enterprise.headquarters"] button[aria-label^="Open "]').click();
  const hq = await p.locator('#panel h2', { hasText: 'Executive Headquarters' }).waitFor({ timeout: 10000 }).then(() => true, () => false);
  check('Company Headquarters opens the real Executive Headquarters panel', hq, { heading: await p.locator('#panel h2').first().textContent().catch(() => '') });
  await p.locator('.city-bar button', { hasText: 'Close city' }).click();
  check('“Close city” gives the map back', await p.evaluate(() => document.getElementById('city-layer').hidden && document.getElementById('city-open').getAttribute('aria-pressed') === 'false'));
  // The owner's own room, reached from the Home of the Residential District: the same renderer draws it in
  // 3D (or the 2D view stands in where there is no WebGL), a lamp that is switched off makes the picture
  // darker, and leaving comes back to the city.
  try {
    const bright = async () => { const png = (await p.screenshot({ clip: await p.locator('.home-stage').boundingBox() })).toString('base64'); return p.evaluate(async (data) => { const img = new Image(); img.src = 'data:image/png;base64,' + data; await img.decode(); const c = document.createElement('canvas'); c.width = 200; c.height = 120; const g = c.getContext('2d'); g.drawImage(img, 0, 0, 200, 120); const d = g.getImageData(0, 0, 200, 120).data; let sum = 0; const seen = new Set(); for (let i = 0; i < d.length; i += 4) { sum += d[i] + d[i + 1] + d[i + 2]; seen.add((d[i] >> 4) * 256 + (d[i + 1] >> 4) * 16 + (d[i + 2] >> 4)); } return { light: Math.round(sum / (200 * 120 * 3) * 10) / 10, colours: seen.size }; }, png); };
    await p.locator('#home-open').click({ timeout: 10000 });
    await p.waitForSelector('#home-layer[data-ready="yes"]', { timeout: 15000 });
    await p.waitForTimeout(700);
    const look = await p.evaluate(() => document.getElementById('home-layer').dataset.look), lit = await bright();
    const room = (await call(p, 'homeState')).value.room, lamps = room.things.filter((t) => /^(lamp|lantern|light)/.test(t.part));
    await shot(p, 'your-room-3d');
    await p.locator('.home-bar .home-main').click();
    for (const t of lamps) { await p.locator(`[data-thing="${t.id}"]`).click({ timeout: 5000 }); await p.locator('.home-card [data-key="switch"]').click({ timeout: 5000 }); await p.waitForFunction((id) => document.querySelector('.home-card [data-key="switch"]')?.textContent === 'Switch on', t.id, { timeout: 5000 }); }
    await p.locator('.home-bar .home-main').click(); await p.waitForTimeout(500);
    const dark = await bright();
    await p.locator('.home-bar .home-leave').click();
    const back = await p.evaluate(() => document.getElementById('home-layer').hidden && !document.querySelector('main.station > [inert]'));
    check('Your own room is drawn, goes dark with its lamps, and lets the owner out again', look === (webgl ? '3d' : '2d') && lamps.length > 0 && lit.colours > 30 && dark.light < lit.light * 0.93 && back, { look, lamps: lamps.length, lit, dark, back });
  } catch (e) { check('Your own room is drawn, goes dark with its lamps, and lets the owner out again', false, String(e)); }
  check('No page error after the relaunch', errors.length === 0, errors);
  await closeApp(app);

  // ---- the recovery drill: the saved city is damaged while the app is closed --------------------------
  const { DatabaseSync } = require('node:sqlite');
  const stores = [];
  (function find(dir) { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const f = path.join(dir, e.name); if (e.isDirectory()) find(f); else if (e.name === 'housing.db') stores.push(f); } })(prof);
  let harmed = 0;
  for (const file of stores) {
    const db = new DatabaseSync(file);
    try { harmed += db.prepare("UPDATE city_state SET edits='{\"buildings\":[],\"overr'").run().changes; } catch { /* a world that never opened its city has no such table */ } finally { db.close(); }
  }
  app = await launch(); p = await app.firstWindow();
  const late = [];
  p.on('pageerror', (e) => late.push(e.message));
  await p.locator('#city-open').waitFor({ timeout: 30000 });
  // The button stands in the page before the program behind it is loaded; a press then is lost.
  await p.waitForFunction(() => document.getElementById('mall-map')?.dataset.mode, null, { timeout: 30000 });
  await p.locator('#city-open').click();
  const alert = p.locator('#city-layer .city-trouble[role="alert"]');
  await alert.waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
  const told = await alert.textContent().catch(() => '');
  check('A damaged saved city is said in the city view, in words', harmed === 1 && /saved city could not be read/.test(told) && /City Hall/.test(told), { harmed, told: told.slice(0, 160) });
  await p.locator('.city-bar button', { hasText: 'Directory' }).click();
  await p.locator('#panel h2', { hasText: 'City Hall' }).waitFor({ timeout: 10000 });
  const again = p.locator('#panel button', { hasText: 'Start the city again from its seed' });
  check('City Hall still opens and offers the city from its seed', await again.count() === 1 && /unreadable copy is kept/.test(await p.locator('#panel .city-panel').textContent()));
  await again.click();
  await p.locator('#panel #city-enter').waitFor({ timeout: 15000 }).catch(() => {});
  await p.waitForFunction(() => document.querySelector('#city-layer .city-trouble')?.hidden === true, null, { timeout: 15000 }).catch(() => {});
  const healed = await call(p, 'cityState');
  let keptCopy = 0;
  for (const file of stores) { const db = new DatabaseSync(file); try { keptCopy += db.prepare('SELECT COUNT(*) n FROM city_history WHERE damaged=1').get().n; } catch {} finally { db.close(); } }
  check('After one press the city is back from its seed, the view draws it, and the unreadable copy is kept in the world\'s file',
    healed.value?.counts?.placed === 0 && !healed.error && await p.evaluate(() => document.querySelector('#city-layer .city-trouble').hidden) && keptCopy === 1 && late.length === 0, { state: healed.value?.counts ?? healed.error, keptCopy, late });

  // ---- M19: blocks out of the camera's view are not drawn, and the picture is the same without them ----
  if (webgl) {
    // A fixed noon and nothing moving by itself, so two pictures of one place can be compared dot for dot.
    await p.locator('.city-bar button', { hasText: 'Close city' }).click();
    await p.evaluate(async () => { await window.mall.call('cityPrefsSet', { ...(await window.mall.call('cityPrefsGet')), clock: 'noon', season: 'summer', weather: 'clear' }); });
    await p.locator('#city-open').click();
    await p.waitForFunction(() => { const l = document.getElementById('city-layer'); return !l.hidden && l.dataset.district; }, null, { timeout: 15000 });
    const motion = await p.evaluate(() => { const root = document.documentElement, was = root.dataset.motion ?? null; root.dataset.motion = 'reduce'; return was; });
    await p.locator('#city-layer canvas:not([hidden])').first().focus();
    await p.keyboard.press('Home');
    await p.waitForTimeout(1500);
    const drawn = async (whole) => {
      await p.evaluate((all) => { const l = document.getElementById('city-layer'); if (all) l.dataset.cull = 'off'; else delete l.dataset.cull; }, whole);
      await p.waitForTimeout(1300); // the layer says what the last frame drew once a second
      const d = await city(p), [seen, of] = String(d.blocks ?? '').split('/').map(Number);
      return { seen, of, solids: Number(d.solids) };
    };
    // The same place drawn as the city ships it and then with every loaded block: how many dots of
    // the two pictures differ, read from the canvas in the same turn the city drew it.
    const pair = () => p.evaluate(() => new Promise((done) => {
      const layer = document.getElementById('city-layer'), canvas = layer.querySelector('canvas.city-canvas');
      const read = () => { const copy = document.createElement('canvas'); copy.width = canvas.width; copy.height = canvas.height; const g = copy.getContext('2d', { willReadFrequently: true }); g.drawImage(canvas, 0, 0); return g.getImageData(0, 0, copy.width, copy.height).data; };
      let n = 0, first = null;
      const step = () => {
        n++;
        if (n === 4) { first = read(); layer.dataset.cull = 'off'; }
        if (n === 8) {
          const second = read(); delete layer.dataset.cull;
          let differ = 0; const colours = new Set();
          for (let i = 0; i < first.length; i += 4) { if (first[i] !== second[i] || first[i + 1] !== second[i + 1] || first[i + 2] !== second[i + 2]) differ++; colours.add(first[i] << 16 | first[i + 1] << 8 | first[i + 2]); }
          return done({ differ, colours: colours.size, dots: first.length / 4, sameSize: first.length === second.length });
        }
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }));
    // A look that differs is taken once more: a real fault differs every time, a window that was
    // refreshed between the two pictures does not.
    const same = async () => { let r = await pair(); if (r.differ) { await p.waitForTimeout(700); r = { ...(await pair()), again: true }; } return r; };
    const fewer = await drawn(false), every = await drawn(true);
    await drawn(false);
    check('Blocks the camera cannot see are not drawn: fewer blocks and fewer solids than are loaded around the walker',
      fewer.seen >= 1 && fewer.seen < fewer.of && every.seen === every.of && every.of === fewer.of && fewer.solids < every.solids, { asShipped: fewer, everyBlock: every });
    const looks = { 'as the city opens': await same() };
    await p.keyboard.down('ArrowLeft'); await p.waitForTimeout(450); await p.keyboard.up('ArrowLeft'); await p.waitForTimeout(500);
    looks['turned on the spot'] = await same();
    for (const name of ['from behind the walker', 'from the corner above', 'from straight above', 'from the free camera']) { await p.keyboard.press('v'); await p.waitForTimeout(700); looks[name] = await same(); }
    await p.keyboard.press('v');
    check('The picture is the same dot for dot with them left out, from all five cameras',
      Object.values(looks).every((r) => r.differ === 0 && r.sameSize && r.colours >= 12 && r.dots > 10000), looks);
    await p.evaluate((was) => { const root = document.documentElement; if (was === null) delete root.dataset.motion; else root.dataset.motion = was; }, motion);
    check('No page error while the two pictures were compared', late.length === 0, late);
  }

  // ---- M21: folk who take notice -------------------------------------------------------------------------
  // The passers-by are scenery with eyes: pigeons go up, the busker answers, a car brakes. Where the
  // busker stands follows from the seed, so the walk there is worked out here from the app's own city code.
  if (webgl) {
    const core = await import(require('node:url').pathToFileURL(path.join(TARGET.app, 'src/core/city/index.mjs')).href);
    const wait = (fn, arg, timeout) => p.waitForFunction(fn, arg, { timeout, polling: 60 }).then(() => true, () => false);
    // Turn and walk with the keys until the walker is within `reach` metres of a place, as the view itself reports it.
    // A key is held for a third of a second at least, so that it spans a frame on a slow machine; a try that
    // moved nobody is followed by a step to the side; the last metres are walked, not run.
    const walkTo = async (x, z, reach, run = false) => {
      let was = null;
      for (let i = 0; i < 24; i++) {
        const at = await city(p), dx = x - Number(at.x), dz = z - Number(at.z), d = Math.hypot(dx, dz), fast = run && d > 7;
        if (d <= reach) return true;
        if (was && Math.hypot(Number(at.x) - was[0], Number(at.z) - was[1]) < 0.15) await hold(p, i % 2 ? 'd' : 'a', 400);
        was = [Number(at.x), Number(at.z)];
        const off = Math.atan2(Math.sin(Math.atan2(dx, -dz) - Number(at.yaw)), Math.cos(Math.atan2(dx, -dz) - Number(at.yaw)));
        if (Math.abs(off) > (d > 6 ? 0.1 : 0.3)) await hold(p, off > 0 ? 'ArrowRight' : 'ArrowLeft', Math.max(60, Math.abs(off) / 2.2 * 1000));
        if (fast) await p.keyboard.down('Shift');
        await hold(p, 'w', Math.max(300, Math.min(1200, (d - reach * 0.6) / (fast ? 9 : 4.5) * 1000)));
        if (fast) await p.keyboard.up('Shift');
      }
      return false;
    };
    const choose = async (id, value) => {
      await p.locator('.city-bar button', { hasText: 'Directory' }).click();
      await p.locator('#' + id).waitFor({ timeout: 10000 });
      if (typeof value === 'boolean') await p.locator('#' + id).setChecked(value); else await p.locator('#' + id).selectOption(value);
      await p.locator('#city-layer canvas:not([hidden])').first().focus();
    };
    await p.keyboard.press('Home'); await p.waitForTimeout(700);
    const calm = await city(p);
    await p.keyboard.down('w');
    const flew = await wait(() => /up/.test(document.getElementById('city-layer').dataset.birds ?? ''), null, 15000);
    await p.keyboard.up('w');
    check('The plaza has people and pigeons on it, and the pigeons go up when the walker comes near', Number(calm.folk) >= 8 && /down/.test(calm.birds) && flew, { folk: calm.folk, before: calm.birds, after: (await city(p)).birds });
    const seed = (await call(p, 'cityState')).value.seed, busker = core.folkOf(seed, core.blockOf(seed, 0, 0, null), { hours: 12 }).people.find((x) => x.role === 'busker');
    const there = await walkTo(busker.at[0], busker.at[1], 1.6);
    const asked = await wait(() => /Say hello to/.test(document.querySelector('#city-layer .city-use:not([hidden])')?.textContent ?? ''), null, 8000), offer = (await city(p)).prompt;
    await p.keyboard.press('e'); await p.waitForTimeout(500);
    const answer = await p.locator('#notice').textContent(), line = /“([^”]+)”/.exec(answer)?.[1] ?? '';
    const over = await p.evaluate(() => [...document.querySelectorAll('#city-layer .city-speech')].filter((n) => !n.hidden).map((n) => n.textContent)); await shot(p, 'city-24-folk');
    check('The use key says hello to whoever stands near; a written line comes back, over their head and in the notice line, marked as scenery',
      there && asked && / says: “.+” \(scenery\)$/.test(answer) && Object.values(core.LINES).flat().some((l) => l === line) && over.includes(line), { offer, answer, over });
    await choose('city-set-street-life', 'busy');
    await walkTo(38, 52.5, 1.6); // clear of the planters and the lamp post, then straight west into the road
    const kerb = await walkTo(5.6, 52.5, 1.3, true);
    const braked = await wait(() => Number(document.getElementById('city-layer').dataset.braking) > 0, null, 60000), road = await city(p); await shot(p, 'city-25-braking');
    const off = await walkTo(13, Number(road.z), 1.5), freed = await wait(() => Number(document.getElementById('city-layer').dataset.braking) === 0, null, 60000);
    check('A car brakes for the walker in the road and drives on when the road is free', kerb && braked && off && freed, { x: road.x, z: road.z, braking: road.braking, traffic: road.traffic });
    await choose('city-set-reactions', false); await p.waitForTimeout(600);
    const plain = await city(p), keptOff = (await call(p, 'cityPrefsGet')).value?.reactions;
    await choose('city-set-reactions', true); await choose('city-set-street-life', 'usual'); await p.waitForTimeout(600);
    const lively = await city(p);
    check('City controls switch the reactions off and on again, and the choice is saved', plain.folk === '0' && keptOff === false && Number(lively.folk) > 0 && late.length === 0, { off: plain.folk, saved: keptOff, on: lively.folk, late });
  }

  // ---- M20: the Cinematic look -------------------------------------------------------------------------
  // Asked for by name, because "Automatic" leaves it to graphics cards and most runs have none. A
  // device without floating-point pictures keeps the lighter look and says so: that is a pass too,
  // but only there.
  if (webgl) {
    const drew = [];
    p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && /webgl|gl_invalid|shader|framebuffer/i.test(m.text()) && !/ReadPixels/.test(m.text())) drew.push(m.text().slice(0, 300)); });
    // The hour is chosen in City controls, as an owner does.
    const at = async (clock) => {
      await p.locator('.city-bar button', { hasText: 'Directory' }).click();
      await p.locator('#city-set-clock').waitFor({ timeout: 10000 });
      await p.locator('#city-set-clock').selectOption(clock);
      await p.locator('#city-layer canvas:not([hidden])').first().focus();
      await p.keyboard.press('Home');
    };
    // The picture as it stands: how bright it is as a whole, how many colours it has, its brightest dots.
    const look = () => p.evaluate(() => new Promise((done) => {
      const canvas = document.querySelector('#city-layer canvas.city-canvas');
      requestAnimationFrame(() => {
        const copy = document.createElement('canvas'); copy.width = 320; copy.height = 180; const g = copy.getContext('2d', { willReadFrequently: true }); g.drawImage(canvas, 0, 0, 320, 180);
        const d = g.getImageData(0, 0, 320, 180).data, colours = new Set(), light = [];
        for (let i = 0; i < d.length; i += 4) { colours.add(d[i] >> 2 << 12 | d[i + 1] >> 2 << 6 | d[i + 2] >> 2); light.push(0.3 * d[i] + 0.55 * d[i + 1] + 0.15 * d[i + 2]); }
        light.sort((a, b) => a - b); done({ mean: Math.round(light.reduce((a, b) => a + b, 0) / light.length), brightest: Math.round(light[Math.floor(light.length * 0.995)]), colours: colours.size, width: canvas.width, height: canvas.height });
      });
    }));
    await at('noon');
    const float = await p.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'), ok = !!g?.getExtension('EXT_color_buffer_float'), e = g?.getExtension('WEBGL_debug_renderer_info'), renderer = e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : null; g?.getExtension('WEBGL_lose_context')?.loseContext(); return { ok, renderer }; });
    const waited = Date.now();
    await p.locator('.city-bar select[aria-label="City graphics"]').selectOption('cine');
    // The first frame after the choice says whether the look is being made; until then nothing can be told from its absence.
    await p.waitForFunction(() => ['making', 'fine'].includes(document.getElementById('city-layer').dataset.look) || document.getElementById('city-layer').dataset.preset === 'cine', null, { timeout: 30000 }).catch(() => {});
    const meanwhile = await city(p);
    await p.waitForFunction(() => { const d = document.getElementById('city-layer').dataset; return d.look === 'fine' || (d.look === undefined && d.preset === 'modern'); }, null, { timeout: 240000 }).catch(() => {});
    const made = await city(p), seconds = Math.round((Date.now() - waited) / 100) / 10;
    if (float.ok) {
      check('Cinematic is made while the city stays on screen, and then draws it', meanwhile.preset !== 'flat' && made.look === 'fine' && made.preset === 'cine', { meanwhile: meanwhile.preset, look: made.look, preset: made.preset, seconds, renderer: float.renderer });
      await p.waitForTimeout(8000);
      const day = await look(), then = await city(p); await shot(p, 'city-20-cinematic-day');
      // With nothing moving, one frame is as good as the next: how much a dot changes from frame to frame, of 255.
      const motion = await p.evaluate(() => { const root = document.documentElement, was = root.dataset.motion ?? null; root.dataset.motion = 'reduce'; return was; });
      await p.waitForTimeout(8000);
      const trembles = await p.evaluate(() => new Promise((done) => {
        const canvas = document.querySelector('#city-layer canvas.city-canvas'), copy = document.createElement('canvas'); copy.width = canvas.width; copy.height = canvas.height;
        const g = copy.getContext('2d', { willReadFrequently: true }); let was = null, n = 0, sum = 0;
        const step = () => {
          g.drawImage(canvas, 0, 0); const d = g.getImageData(0, 0, copy.width, copy.height).data;
          if (was) { let far = 0; for (let i = 1; i < d.length; i += 4) far += Math.abs(d[i] - was[i]); sum += far / (d.length / 4); n++; }
          was = d; if (n >= 6) done(Math.round(sum / n * 100) / 100); else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }));
      check('A still view stands still: its edges are smoothed over many frames without trembling', trembles < 0.8, { trembles });
      await p.evaluate((was) => { const root = document.documentElement; if (was === null) delete root.dataset.motion; else root.dataset.motion = was; }, motion);
      await at('night'); await p.waitForFunction(() => Number(document.getElementById('city-layer').dataset.night) > 0.9, null, { timeout: 30000 }).catch(() => {}); await p.waitForTimeout(8000);
      const night = await look(); await shot(p, 'city-21-cinematic-night');
      check('Its noon is bright and its night is dark with lights in it', day.mean > 60 && day.colours > 300 && night.mean < day.mean * 0.75 && night.brightest > night.mean * 2 && night.colours > 150, { day, night, detail: then.detail, fps: then.fps });
      await p.locator('.city-bar select[aria-label="City graphics"]').selectOption('ps2');
      await p.waitForFunction(() => document.getElementById('city-layer').dataset.look === 'plain', null, { timeout: 30000 }).catch(() => {}); await p.waitForTimeout(1500);
      const back = await look(), plain = await city(p);
      check('Back to Enhanced PS2 at once, with no page error and no complaint from the graphics driver', plain.preset === 'ps2' && back.colours > 20 && back.height === 448 && drew.length === 0 && late.length === 0, { preset: plain.preset, back, drew: drew.slice(0, 4), late });
    } else check('Cinematic is not possible on this device: the city keeps a lighter look and says so', made.preset === 'modern' && process.platform !== 'linux', { preset: made.preset });
  }
  await closeApp(app);
})().catch((e) => { console.error(e); failures.push('the run itself'); }).finally(() => {
  for (const dir of [prof, chromium]) { try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {} }
  console.log(failures.length ? `${failures.length} city check(s) failed.` : 'All city acceptance checks passed.');
  process.exit(failures.length ? 1 : 0);
});
