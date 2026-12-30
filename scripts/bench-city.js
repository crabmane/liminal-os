// Measures how fast the real window draws the Infinite City on this machine, per graphics preset.
// Linux: xvfb-run -a npm run bench:city       Windows, macOS: npm run bench:city
// Options: --package <folder of a packaged build>   --seconds <per measurement, default 5>
//          --out <file.json>   --gpu (do not ask Chromium for its software renderer)
//          --profile <id>      apply a performance profile first and measure only its city graphics
// It reports what this machine did, with the machine and the renderer named. It sets no target,
// fails on no number, and says nothing about another machine. A run on a machine without a
// graphics card measures Chromium's software renderer, which is far slower than any real one.
// The run keeps to two scratch folders that it removes at the end.
const { _electron } = require('playwright-core');
const { completeFirstArrival } = require('./accept-arrival');
const { applyProfile, settledPreset } = require('./bench-profile');
const fs = require('fs'), path = require('path'), os = require('os');
const { once } = require('node:events');
const APP = path.resolve(__dirname, '..');
const MAC = process.platform === 'darwin';

const argv = process.argv.slice(2);
const opt = { seconds: 5, out: '', package: '', gpu: false, profile: '' };
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--gpu') opt.gpu = true;
  else if (['--seconds', '--out', '--package', '--profile'].includes(argv[i]) && argv[i + 1]) { opt[argv[i].slice(2)] = argv[i + 1]; i++; }
  else { console.error('Usage: node scripts/bench-city.js [--package <folder>] [--seconds <n>] [--out <file.json>] [--gpu] [--profile <id>]'); process.exit(1); }
}
const PROFILE = opt.profile ? require('../src/core/profiles').PROFILES.find((p) => p.id === opt.profile && p.display) : null;
if (opt.profile && !PROFILE) {
  console.error(`--profile takes one of: ${require('../src/core/profiles').PROFILES.filter((p) => p.display).map((p) => p.id).join(', ')}.`);
  process.exit(1);
}
const SECONDS = Math.min(60, Math.max(2, Number(opt.seconds) || 5));
const EXE_NAME = process.platform === 'win32' ? 'electron.exe' : MAC ? 'Contents/MacOS/Electron' : 'electron';
const PACKAGE = opt.package ? path.resolve(process.env.INIT_CWD || process.cwd(), opt.package) : null;
const TARGET = PACKAGE
  ? { exe: path.join(PACKAGE, EXE_NAME), args: [], cwd: PACKAGE, app: MAC ? path.join(PACKAGE, 'Contents', 'Resources', 'app') : path.join(PACKAGE, 'resources', 'app') }
  : { exe: MAC ? require('electron') : path.join(APP, 'node_modules/electron/dist', EXE_NAME), args: [APP], cwd: APP, app: APP };
if (PACKAGE && !(fs.existsSync(TARGET.exe) && fs.existsSync(path.join(TARGET.app, 'package.json')))) {
  console.error(`${PACKAGE} is not a packaged build: it has no ${EXE_NAME} with an app under resources.`);
  process.exit(1);
}
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-bench-'));
const chromium = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-bench-chromium-'));

// The middle value and the value 95 of 100 frames stay under, from a list of frame times.
function summary(times) {
  const t = times.filter((v) => v > 0).sort((a, b) => a - b);
  if (!t.length) return { frames: 0 };
  const at = (q) => t[Math.min(t.length - 1, Math.floor(q * t.length))], total = t.reduce((a, b) => a + b, 0);
  const round = (v) => Math.round(v * 10) / 10;
  return { frames: t.length, fps: round(t.length * 1000 / total), medianMs: round(at(0.5)), p95Ms: round(at(0.95)), worstMs: round(t[t.length - 1]) };
}
// Frame times as the page sees them: the gaps between animation frames over `ms` milliseconds.
const frames = (p, ms) => p.evaluate((span) => new Promise((done) => {
  const out = []; let last = 0, first = 0;
  const step = (now) => {
    if (!first) first = now; else out.push(now - last);
    last = now;
    if (now - first >= span) done(out); else requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}), ms);
const city = (p) => p.evaluate(() => {
  const layer = document.getElementById('city-layer');
  return { ...layer.dataset, stats: layer.querySelector('.city-stats')?.textContent ?? '' };
});

(async () => {
  const app = await _electron.launch({
    executablePath: TARGET.exe,
    args: ['--user-data-dir=' + chromium, ...(opt.gpu ? [] : ['--enable-unsafe-swiftshader']), ...(process.platform === 'linux' ? ['--no-sandbox'] : []), ...TARGET.args],
    cwd: TARGET.cwd,
    env: { ...process.env, LIMINAL_LOW_POWER: '0', LIMINAL_DISCORD_APPLICATION_ID: '', LIMINAL_2D_PROFILE: prof },
  });
  const report = { tool: 'scripts/bench-city.js', secondsPerMeasurement: SECONDS, cases: [] };
  try {
    const p = await app.firstWindow();
    await completeFirstArrival(p, () => {});
    const built = await app.evaluate(({ app: a }) => ({ version: a.getVersion(), electron: process.versions.electron, chrome: process.versions.chrome, path: a.getAppPath() }));
    const gl = await p.evaluate(() => {
      const g = document.createElement('canvas').getContext('webgl2');
      if (!g) return { webgl2: false };
      const info = g.getExtension('WEBGL_debug_renderer_info');
      return { webgl2: true, renderer: info ? String(g.getParameter(info.UNMASKED_RENDERER_WEBGL)) : String(g.getParameter(g.RENDERER)) };
    });
    const cpus = os.cpus();
    report.machine = {
      platform: process.platform, arch: process.arch, os: os.release(), cpu: cpus[0]?.model ?? 'unknown', cores: cpus.length, memoryGb: Math.round(os.totalmem() / 2 ** 30),
      renderer: gl.renderer ?? 'no WebGL2', software: /swiftshader|llvmpipe|software|softpipe/i.test(gl.renderer ?? ''),
    };
    report.app = { version: built.version, electron: built.electron, chrome: built.chrome, packaged: !!PACKAGE };
    report.date = new Date().toISOString().slice(0, 10);

    // A profile is applied through the app's own action, before the city opens.
    if (PROFILE) {
      const inEffect = await applyProfile(p, PROFILE);
      report.profile = { id: PROFILE.id, display: PROFILE.display, inEffect, city: PROFILE.city, tasks: PROFILE.tasks };
    }

    // The same air for every measurement: a clear noon in summer, so rain and the hour do not move
    // the numbers. Saved in the scratch profile before the city opens, through the app's own call.
    report.air = await p.evaluate(async () => {
      const saved = await window.mall.call('cityPrefsSet', { ...(await window.mall.call('cityPrefsGet')), clock: 'noon', season: 'summer', weather: 'clear' });
      return { clock: saved.clock, season: saved.season, weather: saved.weather };
    });
    const pressed = Date.now();
    await p.locator('#city-open').click();
    await p.waitForFunction(() => document.getElementById('city-layer').dataset.district, null, { timeout: 20000 });
    report.openMs = Date.now() - pressed; // from the press on "City" to the first district being shown
    report.window = await p.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight, dpr: window.devicePixelRatio }));
    let presets = gl.webgl2 ? ['lite', 'ps1', 'ps2', 'modern', 'cine', 'flat'] : ['flat'];
    // With a profile, only its own look: "auto" is measured as what the city settled on.
    const auto = !!PROFILE && gl.webgl2 && PROFILE.city.preset === 'auto';
    if (PROFILE) presets = [!gl.webgl2 ? 'flat' : auto ? await settledPreset(p) : PROFILE.city.preset];
    if (presets[0] === null) { report.cases.push({ preset: 'auto', skipped: 'not ready after 240 seconds' }); presets = []; }
    for (const preset of presets) {
      const chosen = PROFILE ? pressed : Date.now(); // a profile's look was asked for when the city opened
      if (!PROFILE) await p.locator('.city-bar select[aria-label="City graphics"]').selectOption(preset);
      await p.waitForFunction((want) => document.getElementById('city-layer').dataset.preset === want, preset, { timeout: preset === 'cine' ? 240000 : 10000 }).catch(() => {});
      // Cinematic is made first (its programs and surfaces), and finds the detail this machine can carry.
      let madeMs = null;
      if (preset === 'cine') {
        madeMs = Date.now() - chosen;
        const { look } = await city(p);
        if (look !== 'fine') { report.cases.push({ preset, skipped: look === 'making' ? 'not ready after 240 seconds' : 'this device cannot draw it' }); continue; }
        await p.waitForTimeout(12000);
      }
      await p.waitForTimeout(1500);
      await p.locator('#city-layer canvas:not([hidden])').first().focus();
      const flat = preset === 'flat';
      // The city leaves out the blocks the camera cannot see. Each 3D preset is measured both ways,
      // over the same ground: as it ships, and with every loaded block drawn (cull "off"), so the
      // report says what leaving them out bought on this machine.
      const whole = (on) => p.evaluate((v) => { const l = document.getElementById('city-layer'); if (v) l.dataset.cull = 'off'; else delete l.dataset.cull; }, on);
      const counts = async () => { await p.waitForTimeout(1300); const d = await city(p); const [seen, of] = String(d.blocks ?? '').split('/').map(Number); return { solids: Number(d.solids) || null, blocksInView: Number.isFinite(seen) ? seen : null, blocks: Number.isFinite(of) ? of : null, stats: d.stats }; };
      const walk = async () => { await p.keyboard.down('w'); const t = summary(await frames(p, SECONDS * 1000)); await p.keyboard.up('w'); return t; };
      const home = async () => { await p.keyboard.press('Home').catch(() => {}); await p.waitForTimeout(1200); };
      const still = summary(await frames(p, SECONDS * 1000));
      const seen = await counts();
      let all = null, stillWhole = null, walkingWhole = null;
      if (!flat) {
        await whole(true);
        await p.waitForTimeout(400);
        stillWhole = summary(await frames(p, SECONDS * 1000));
        all = await counts();
        await whole(false);
      }
      // Walking streams new blocks in, which is where a slow upload would show as a long frame.
      const walking = await walk();
      await home(); // back to the plaza, facing the way the city opens, so every walk is the same walk
      if (!flat) { await whole(true); await p.waitForTimeout(400); walkingWhole = await walk(); await whole(false); await home(); }
      const m = /(\d+)×(\d+) · (\d+) blocks/.exec(seen.stats);
      const heapMb = await p.evaluate(() => (performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null));
      report.cases.push({
        preset, ...(auto ? { auto } : {}), ...(preset === 'cine' ? { madeMs, detail: (await city(p)).detail } : {}), picture: m && !flat ? `${m[1]}×${m[2]}` : null, solids: flat ? null : seen.solids, solidsLoaded: all?.solids ?? null,
        blocksInView: flat ? null : seen.blocksInView, blocksDrawnFrom: flat ? null : seen.blocks, blocks: m ? Number(m[3]) : null, pageHeapMb: heapMb,
        standing: still, walking, everyBlockDrawn: flat ? null : { standing: stillWhole, walking: walkingWhole },
      });
    }
    // What the whole app holds in memory with the city open, as the system counts it, by kind of process.
    const procs = await app.evaluate(({ app: a }) => a.getAppMetrics().map((x) => ({ type: x.type, mb: Math.round(x.memory.workingSetSize / 1024) })));
    report.memory = { totalMb: procs.reduce((n, x) => n + x.mb, 0), processes: procs };
  } finally {
    const child = app.process();
    const exited = child.exitCode !== null || child.signalCode !== null ? Promise.resolve() : once(child, 'exit');
    await Promise.all([app.close(), exited]).catch(() => {});
    for (const dir of [prof, chromium]) fs.rmSync(dir, { recursive: true, force: true });
  }
  const m = report.machine;
  console.log(`${report.date} · ${m.platform} ${m.arch} · ${m.cpu} (${m.cores} cores, ${m.memoryGb} GB) · ${m.renderer}${m.software ? ' · SOFTWARE RENDERING' : ''}`);
  console.log(`app ${report.app.version}${report.app.packaged ? ' (packaged)' : ''} · Electron ${report.app.electron} · window ${report.window.width}×${report.window.height} · city opened in ${report.openMs} ms · app memory ${report.memory?.totalMb ?? '-'} MB in ${report.memory?.processes.length ?? '-'} processes`);
  const f = (v, n) => String(v ?? '-').padStart(n);
  if (report.profile) console.log(`profile ${report.profile.id}: ${JSON.stringify({ display: report.profile.display, inEffect: report.profile.inEffect, city: report.profile.city, tasks: report.profile.tasks })}`);
  console.log('preset   picture     solids  blocks | standing fps  median  p95   | walking fps  median  p95   worst');
  for (const c of report.cases) {
    if (c.skipped) { console.log(`${c.preset.padEnd(8)} ${c.skipped}`); continue; }
    const a = c.standing, b = c.walking;
    console.log(`${(c.auto ? 'auto -> ' + c.preset : c.preset).padEnd(8)} ${String(c.picture ?? '2D map').padEnd(11)} ${f(c.solids, 6)}  ${f(c.blocks, 6)} | ${f(a.fps, 12)}  ${f(a.medianMs, 6)}  ${f(a.p95Ms, 5)} | ${f(b.fps, 11)}  ${f(b.medianMs, 6)}  ${f(b.p95Ms, 5)}  ${f(b.worstMs, 5)}`);
  }
  const cine = report.cases.find((c) => c.preset === 'cine' && !c.skipped);
  if (cine) console.log(`Cinematic was made in ${cine.madeMs} ms and settled at "${cine.detail}" detail on this machine.`);
  console.log('Blocks out of view are not drawn. The same ground with every loaded block drawn:');
  console.log('preset   blocks in view   solids drawn of loaded | standing fps  p95   | walking fps  p95   worst');
  for (const c of report.cases.filter((x) => x.everyBlockDrawn)) {
    const a = c.everyBlockDrawn.standing, b = c.everyBlockDrawn.walking;
    console.log(`${c.preset.padEnd(8)} ${f(`${c.blocksInView ?? '-'} of ${c.blocksDrawnFrom ?? '-'}`, 14)}   ${f(`${c.solids ?? '-'} of ${c.solidsLoaded ?? '-'}`, 22)} | ${f(a.fps, 12)}  ${f(a.p95Ms, 5)} | ${f(b.fps, 11)}  ${f(b.p95Ms, 5)}  ${f(b.worstMs, 5)}`);
  }
  if (opt.out) { fs.writeFileSync(path.resolve(process.env.INIT_CWD || process.cwd(), opt.out), JSON.stringify(report, null, 2) + '\n'); console.log('Written to ' + opt.out); }
})().catch((e) => { console.error(e); process.exit(1); });
