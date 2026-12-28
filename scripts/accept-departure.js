// The departure in the real app: what "End shift and quit" does, and what every other way out does not
// wait for. The four-second scene is only drawing; the main process decides when the app is gone.
const http = require('node:http');
const { once } = require('node:events');

// A model endpoint on this computer that takes a request and never answers, so a task is still running
// when the shift ends. It is not a model.
async function silentEndpoint() {
  const server = http.createServer((request) => { request.resume(); server.emit('asked'); });
  await new Promise((ok, no) => server.on('error', no).listen(0, '127.0.0.1', ok));
  return { server, url: `http://127.0.0.1:${server.address().port}/v1`, close: () => { server.closeAllConnections(); server.close(); } };
}

// Resolves with how long the process took to be gone, or with null when it was still there at the end.
async function goneAfter(child, act, capMs = 12000) {
  const from = Date.now(), signal = AbortSignal.timeout(capMs);
  const exited = once(child, 'exit', { signal }).then(() => Date.now() - from, () => null);
  await act();
  return exited;
}

async function tryDeparture({ launch, closeForRelaunch, check, shot, errors, onApp }) {
  const open = async () => {
    const app = await launch();
    onApp(app);
    const page = await app.firstWindow();
    page.on('pageerror', (e) => errors.push(e.message));
    await page.waitForSelector('#mall-map[data-mode="colony"] [data-district="nexus"]', { timeout: 20000 });
    await page.evaluate(async () => {
      document.documentElement.dataset.motion = 'full';
      document.documentElement.dataset.effects = 'full';
      window.departureNow = () => ({ open: !document.getElementById('cinematic-overlay').hidden, phase: document.querySelector('.departure-stage')?.dataset.phase,
        status: document.querySelector('[data-cinematic-status]').textContent, focus: document.activeElement?.textContent.trim(),
        inert: [...document.querySelectorAll('.mast, main.station, footer.hud')].some((el) => el.inert), moved: document.querySelector('main.station').style.transform !== '' });
    });
    return { app, page, call: (name, ...args) => page.evaluate(async ([n, a]) => window.mall.scopedCall((await window.mall.call('summary')).worldId, n, ...a), [name, args]) };
  };
  const settings = async (page) => {
    await page.locator('body').press('?');
    await page.getByRole('button', { name: 'Replay departure', exact: true }).waitFor({ timeout: 10000 });
  };
  const now = (page) => page.evaluate(() => window.departureNow());
  const pressEnd = (page) => page.getByRole('button', { name: 'End shift and quit', exact: true }).press('Enter', { timeout: 10000 }).catch(() => {});

  // A replay: seen through, then closed early, then as the one still picture. The app stays.
  let { app, page, call } = await open();
  await settings(page);
  const replay = page.getByRole('button', { name: 'Replay departure', exact: true });
  await replay.press('Enter');
  await page.waitForFunction(() => window.departureNow().phase === 'back', null, { timeout: 5000 });
  const during = await now(page);
  await page.waitForTimeout(1000);
  await shot(page, 'departure-lobby');
  await page.waitForFunction(() => window.departureNow().phase === 'dark', null, { timeout: 5000 });
  await page.waitForTimeout(900);
  await shot(page, 'departure-doors');
  await page.waitForFunction(() => !window.departureNow().open, null, { timeout: 5000 });
  const after = await now(page);
  await replay.press('Enter');
  await page.waitForFunction(() => window.departureNow().open, null, { timeout: 5000 });
  await page.keyboard.press('Escape');
  const escaped = await now(page);
  await page.evaluate(() => { document.documentElement.dataset.motion = 'reduce'; });
  await replay.press('Enter');
  await page.waitForFunction(() => window.departureNow().phase === 'still', null, { timeout: 5000 });
  const still = await now(page);
  await shot(page, 'departure-still');
  await page.waitForFunction(() => !window.departureNow().open, null, { timeout: 6000 });
  check('A departure replay draws the live view back, can be closed early or shown still, gives everything back and never quits',
    during.inert && during.moved && /^REAL STATUS · Tasks running in this app: 0\./.test(during.status) && /Nothing will close\.$/.test(during.status) && !/undefined|NaN/.test(during.status) &&
    !after.inert && !after.moved && after.focus === 'Replay departure' && !escaped.open && !escaped.inert && still.open && !still.moved && app.process().exitCode === null,
    { during, after, escaped, still });

  // The end of a shift with a task under way.
  const endpoint = await silentEndpoint();
  try {
    await call('pause', false); // Stop All may have been left on in this world.
    const project = await call('harnessProjectCreate', { name: 'Last train' });
    const agent = await call('harnessAgentCreate', { name: 'Last Shift', profession: 'Researcher', provider: { kind: 'openai-compatible', model: 'stand-in', endpoint: endpoint.url, remote: false } });
    const asked = once(endpoint.server, 'asked', { signal: AbortSignal.timeout(20000) });
    const task = await call('harnessTaskCreate', { agentId: agent.id, projectId: project.id, title: 'Wait for the last train', goal: 'Say when the last train has left.' });
    await asked;
    await page.evaluate(() => { document.documentElement.dataset.motion = 'full'; });
    let said = '';
    const left = await goneAfter(app.process(), async () => { await pressEnd(page); await page.waitForFunction(() => window.departureNow().phase === 'back', null, { timeout: 3000 }); said = (await now(page)).status; });
    ({ app, page, call } = await open());
    const found = await call('harnessTask', task.id);
    const events = await call('harnessEvents', { latest: 50 });
    check('End shift and quit names the running task, is gone in about four seconds, and the task is found again as interrupted',
      /Tasks running in this app: 1\. They stop when it closes\./.test(said) && left !== null && left >= 3500 && left < 8000 &&
      found.task.status !== 'done' && events.some((e) => e.type === 'harness.recovered' && e.data.tasks === 1), { said, left, task: found.task.status });
    await call('harnessCancel', task.id);
  } finally { endpoint.close(); }

  // A window that stops answering half way cannot hold the app open past the main process's own limit.
  await settings(page);
  const stuck = await goneAfter(app.process(), async () => {
    await page.evaluate(() => { setTimeout(() => { for (;;); }, 1200); });
    await pressEnd(page);
  });
  check('A window that stops answering during the departure is closed at the five second limit', stuck !== null && stuck >= 4500 && stuck < 9000, { stuck });

  // Closing the window during a departure is a close like any other. Then the choice to have no scene.
  ({ app, page, call } = await open());
  await settings(page);
  await pressEnd(page);
  await page.waitForFunction(() => window.departureNow().phase === 'back', null, { timeout: 5000 });
  const shut = await goneAfter(app.process(), () => app.evaluate(({ BrowserWindow }) => { setTimeout(() => BrowserWindow.getAllWindows()[0].close(), 0); }));
  ({ app, page, call } = await open());
  await settings(page);
  const choice = page.getByLabel('Play the departure when you choose End shift and quit', { exact: true });
  await page.waitForFunction(() => [...document.querySelectorAll('label')].some((l) => l.textContent.trim().startsWith('Play the departure') && l.querySelector('input')?.disabled === false), null, { timeout: 10000 });
  await choice.uncheck();
  for (let i = 0; i < 50 && (await call('cinematicGet')).closing; i += 1) await page.waitForTimeout(100);
  await closeForRelaunch(app);
  ({ app, page, call } = await open());
  const kept = (await call('cinematicGet')).closing;
  await settings(page);
  const plain = await goneAfter(app.process(), () => pressEnd(page));
  check('Closing the window during a departure is immediate, and with the scene off, kept after a relaunch, so is End shift and quit',
    shut !== null && shut < 2500 && kept === false && plain !== null && plain < 2500, { shut, kept, plain });
  onApp(null);
}
module.exports = { tryDeparture };
