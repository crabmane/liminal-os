// M1 acceptance through the real Electron window: keyboard and mouse walking, the sample
// check, Export patch (Save As answered by a stub in the main process), receipt reopen
// after a full relaunch, and rough step-latency and memory numbers.
// Linux: xvfb-run -a npm run accept:ui   Windows: npm run accept:ui
// It never opens the real OS Save As dialog; a person still checks that on Windows.
const { _electron } = require('playwright-core');
const fs = require('fs'), path = require('path'), os = require('os');

const APP = path.resolve(__dirname, '..');
const EXE = path.join(APP, 'node_modules/electron/dist', process.platform === 'win32' ? 'electron.exe' : 'electron');
const SHOTS = process.env.ACCEPT_SHOTS || '';
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-accept-'));
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-accept-out-'));
const failures = [];
const check = (name, ok, detail) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail === undefined ? '' : ' ' + JSON.stringify(detail)}`);
  if (!ok) failures.push(name);
};
const launch = () => _electron.launch({
  executablePath: EXE,
  args: [...(process.platform === 'linux' ? ['--no-sandbox'] : []), APP],
  cwd: APP,
  env: { ...process.env, LIMINAL_2D_PROFILE: prof },
});
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const click = async (p, name) => { await p.getByRole('button', { name, exact: true }).first().click({ timeout: 10000 }); await p.waitForTimeout(400); };
const walker = (p) => p.evaluate(() => { const r = document.getElementById('walker')?.getBoundingClientRect(); return r ? [Math.round(r.x), Math.round(r.y)] : null; });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const bodyText = (p) => p.evaluate(() => document.body.innerText);
const status = async (p) => (await bodyText(p)).match(/Patch exported\.|Choose a new name[^\n]*|Export cancelled\./g) || [];
async function waitMoved(p, from, ms = 2000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { const now = await walker(p); if (!same(now, from)) return Date.now() - t0; await p.waitForTimeout(5); }
  return null;
}

(async () => {
  let app = await launch();
  let p = await app.firstWindow();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.waitForSelector('#walker', { timeout: 20000 });
  await p.waitForTimeout(800);
  await shot(p, 'accept-1-start');

  // Keyboard walking. The spawn tile has a blocked tile to its north.
  await p.mouse.click(5, 5);
  const start = await walker(p);
  await p.keyboard.press('w');
  check('W into a blocked tile does not move', same(await walker(p), start));
  const moves = [];
  for (const k of ['ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight']) {
    const before = await walker(p);
    await p.keyboard.press(k);
    moves.push(await waitMoved(p, before) !== null);
  }
  check('Arrow keys move the walker every time', moves.every(Boolean), moves);
  // Step cost inside the renderer: time from a key event to the next painted frame.
  const frames = await p.evaluate(async () => {
    const out = [];
    for (let i = 0; i < 20; i++) {
      const t0 = performance.now();
      window.dispatchEvent(new KeyboardEvent('keydown', { key: i % 2 ? 'ArrowRight' : 'ArrowLeft' }));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      out.push(performance.now() - t0);
    }
    return out.sort((a, b) => a - b);
  });
  const median = Math.round(frames[10]), worst = Math.round(frames[19]);
  check('Median step-to-frame time under 50 ms', median < 50, { medianMs: median, worstMs: worst });
  for (const k of ['w', 'w', 'w', 'a', 'a', 'w', 'w', 'a', 'a', 'w']) await p.keyboard.press(k);
  await p.keyboard.press('e');
  await p.waitForTimeout(600);
  check('WASD then E enters a room', /Greenhouse/.test(await bodyText(p)));
  await shot(p, 'accept-2-walked');

  // Mouse walking: click nearby floor tiles (nearest first) until one walks the avatar there.
  await click(p, '01 Atrium');
  await p.waitForTimeout(1500);
  const candidates = await p.evaluate(() => {
    const w = document.getElementById('walker').getBoundingClientRect();
    const wx = w.x + w.width / 2, wy = w.y + w.height;
    return [...document.querySelectorAll('.tile.walkable')].map((t) => {
      const r = t.getBoundingClientRect();
      return { tile: t.dataset.tile, d: Math.hypot(r.x + r.width / 2 - wx, r.y + r.height / 2 - wy) };
    }).filter((c) => c.d > 20).sort((a, b) => a.d - b.d).slice(0, 8).map((c) => c.tile);
  });
  let walked = null;
  for (const tile of candidates) {
    const before = await walker(p);
    try { await p.locator(`[data-tile="${tile}"]`).click({ timeout: 1500 }); } catch { continue; }
    const ms = await waitMoved(p, before, 1500);
    if (ms !== null) { walked = tile; break; }
  }
  check('Clicking a floor tile walks there', walked !== null, { tile: walked, tried: candidates.length });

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
  await app.close();

  // Full relaunch on the same profile, then reopen the receipt.
  app = await launch();
  p = await app.firstWindow();
  p.on('pageerror', (e) => errors.push(e.message));
  await p.waitForSelector('#walker', { timeout: 20000 });
  await click(p, '04 Customer Service'); await p.waitForTimeout(2500);
  await click(p, 'Open latest receipt'); await p.waitForTimeout(800);
  const reopened = await bodyText(p);
  check('Receipt reopens after relaunch', !!receiptId && (reopened.match(/#\d+/) || [])[0] === receiptId && /Export patch/.test(reopened), { receiptId });
  await shot(p, 'accept-3-reopened');
  await app.close();

  check('No renderer errors', errors.length === 0, errors);
  fs.rmSync(prof, { recursive: true, force: true });
  fs.rmSync(out, { recursive: true, force: true });
  console.log(failures.length ? `${failures.length} check(s) failed.` : 'All UI acceptance checks passed.');
  process.exit(failures.length ? 1 : 0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
