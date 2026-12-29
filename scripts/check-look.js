// Draws the city's Cinematic look through a graphics system of this machine that the other window
// runs do not use, and says whether it compiled and what came out. Those runs have no graphics card,
// so Chromium gives them its own software renderer; a person's Windows PC draws through Direct3D and
// a Mac through Metal, whose compilers read the same shaders their own way.
//   node scripts/check-look.js                      whatever Chromium picks here
//   node scripts/check-look.js --angle d3d11-warp   Direct3D 11, drawn by Windows' own processor driver
//   node scripts/check-look.js --angle metal        Metal
// --expect <text> fails the run unless the renderer's name holds that text; --out <folder> keeps pictures.
// Linux without a display: xvfb-run -a node scripts/check-look.js
// It says nothing about speed. The run keeps to two scratch folders that it removes at the end.
const { _electron } = require('playwright-core');
const { completeFirstArrival } = require('./accept-arrival');
const fs = require('fs'), path = require('path'), os = require('os');
const { once } = require('node:events');
const APP = path.resolve(__dirname, '..');
const argv = process.argv.slice(2), opt = { angle: '', expect: '', out: '' };
for (let i = 0; i < argv.length; i += 2) {
  if (!['--angle', '--expect', '--out'].includes(argv[i]) || !argv[i + 1]) { console.error('Usage: node scripts/check-look.js [--angle <name>] [--expect <text>] [--out <folder>]'); process.exit(1); }
  opt[argv[i].slice(2)] = argv[i + 1];
}
const EXE = process.platform === 'darwin' ? require('electron') : path.join(APP, 'node_modules/electron/dist', process.platform === 'win32' ? 'electron.exe' : 'electron');
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-look-')), chromium = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-look-chromium-'));
const failures = [];
const check = (name, ok, detail) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail === undefined ? '' : ' ' + JSON.stringify(detail)}`); if (!ok) failures.push(name); };

(async () => {
  const app = await _electron.launch({
    executablePath: EXE, cwd: APP,
    args: ['--user-data-dir=' + chromium, ...(opt.angle ? ['--use-angle=' + opt.angle, '--ignore-gpu-blocklist'] : []), '--enable-unsafe-swiftshader', ...(process.platform === 'linux' ? ['--no-sandbox'] : []), APP],
    env: { ...process.env, LIMINAL_LOW_POWER: '0', LIMINAL_DISCORD_APPLICATION_ID: '', LIMINAL_2D_PROFILE: prof },
  });
  try {
    const p = await app.firstWindow(), said = [], broke = [];
    p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/ReadPixels/.test(m.text())) said.push(m.text().slice(0, 1500)); });
    p.on('pageerror', (e) => broke.push(e.message));
    await completeFirstArrival(p, () => {});
    const gl = await p.evaluate(() => {
      const g = document.createElement('canvas').getContext('webgl2'); if (!g) return null;
      const e = g.getExtension('WEBGL_debug_renderer_info'), out = { renderer: String(g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER)), float: !!g.getExtension('EXT_color_buffer_float'), parallel: !!g.getExtension('KHR_parallel_shader_compile'), textures: g.getParameter(g.MAX_TEXTURE_IMAGE_UNITS), vectors: g.getParameter(g.MAX_FRAGMENT_UNIFORM_VECTORS) };
      g.getExtension('WEBGL_lose_context')?.loseContext(); return out;
    });
    console.log('INFO graphics ' + JSON.stringify(gl));
    check('WebGL2 is there' + (opt.expect ? `, drawn by ${opt.expect}` : ''), !!gl && gl.renderer.toLowerCase().includes(opt.expect.toLowerCase()));
    if (!gl) return;
    const day = { clock: 'noon', season: 'summer', weather: 'clear', mode: 'first' };
    await p.evaluate(async (x) => { await window.mall.call('cityPrefsSet', { ...(await window.mall.call('cityPrefsGet')), ...x }); }, { ...day, preset: 'cine' });
    await p.locator('#city-open').click();
    await p.waitForFunction(() => document.getElementById('city-layer').dataset.district, null, { timeout: 60000 });
    const data = () => p.evaluate(() => ({ ...document.getElementById('city-layer').dataset }));
    const began = Date.now();
    await p.waitForFunction(() => { const l = document.getElementById('city-layer').dataset; return l.look === 'fine' || (l.look !== 'making' && l.preset === 'modern' && Number(l.fps) > 0); }, null, { timeout: 600000 }).catch(() => {});
    const made = await data(), seconds = Math.round((Date.now() - began) / 100) / 10;
    check('The look compiles and is made here', made.look === 'fine' && made.preset === 'cine', { seconds, look: made.look, preset: made.preset, milliseconds: JSON.parse(made.made ?? 'null'), said: said.slice(0, 6) });
    if (made.look !== 'fine') return;
    // What stands on the screen: how bright, how many colours, its brightest dots.
    const look = async (name) => {
      await p.waitForTimeout(9000);
      const got = await p.evaluate(() => new Promise((done) => {
        const canvas = document.querySelector('#city-layer canvas.city-canvas');
        requestAnimationFrame(() => {
          const copy = document.createElement('canvas'); copy.width = canvas.width; copy.height = canvas.height; const g = copy.getContext('2d', { willReadFrequently: true }); g.drawImage(canvas, 0, 0);
          const d = g.getImageData(0, 0, copy.width, copy.height).data, colours = new Set(), light = [];
          for (let i = 0; i < d.length; i += 28) { colours.add(d[i] >> 2 << 12 | d[i + 1] >> 2 << 6 | d[i + 2] >> 2); light.push(0.3 * d[i] + 0.55 * d[i + 1] + 0.15 * d[i + 2]); }
          light.sort((a, b) => a - b); done({ mean: Math.round(light.reduce((a, b) => a + b, 0) / light.length), brightest: Math.round(light[Math.floor(light.length * 0.995)]), colours: colours.size, picture: copy.toDataURL('image/jpeg', 0.9) });
        });
      }));
      if (opt.out) { fs.mkdirSync(opt.out, { recursive: true }); fs.writeFileSync(path.join(opt.out, name + '.jpg'), Buffer.from(got.picture.split(',')[1], 'base64')); }
      const { detail, fps } = await data(); return { mean: got.mean, brightest: got.brightest, colours: got.colours, detail, fps };
    };
    const set = async (id, value) => { await p.locator('.city-bar button', { hasText: 'Directory' }).click(); await p.locator(id).waitFor({ timeout: 30000 }); await p.locator(id).selectOption(value); await p.locator('#city-layer canvas:not([hidden])').first().focus(); };
    const noon = await look('noon');
    // The same place in this look and in the software renderer comes out within a few steps of the same brightness (108 and 47 there).
    check('Noon looks like noon', noon.mean > 85 && noon.mean < 135 && noon.colours > 600, noon);
    await set('#city-set-clock', 'night'); await set('#city-set-weather', 'rain');
    const night = await look('night-rain');
    check('A night in the rain is dark, with lights in it', night.mean < noon.mean * 0.75 && night.mean > 15 && night.brightest > night.mean * 2 && night.colours > 400, night);
    for (let i = 0; i < 2; i++) await p.keyboard.press('v'); // from the corner above
    const above = await look('from-above');
    check('The city from above, by night', above.colours > 200 && above.mean > 5, above);
    check('No page error, and nothing from the graphics driver', broke.length === 0 && !said.some((m) => /webgl|gl_invalid|shader|framebuffer|d3d|hlsl/i.test(m)), { broke, said: said.slice(0, 6) });
  } finally {
    const child = app.process(), exited = child.exitCode !== null || child.signalCode !== null ? Promise.resolve() : once(child, 'exit');
    await Promise.all([app.close(), exited]).catch(() => {});
  }
})().catch((e) => { console.error(e); failures.push('the run itself'); }).finally(() => {
  for (const dir of [prof, chromium]) { try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {} }
  console.log(failures.length ? `${failures.length} check(s) failed.` : 'The Cinematic look draws here.');
  process.exit(failures.length ? 1 : 0);
});
