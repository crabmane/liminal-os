// Arrival / Orientation presentation for the Electron edition. Visual fiction is explicitly labelled;
// operational lines are read from the live summary and never inferred from the scene.
const CHAPTERS = [
  ['Welcome to Headquarters', 'Activate the central administration terminal.', ({ summary }) => !!summary?.worldId],
  ['Human Resources', 'Inspect your real roster or configure your first employee.', ({ summary }) => Array.isArray(summary?.crew) && summary.crew.length > 0],
  ['Your First Office', 'Open the project console and review your current project ledger.', ({ summary }) => Array.isArray(summary?.projects) && summary.projects.length > 0],
  ['The Memory Library', 'Visit the Memory Archive. Stored memories remain local to this world.', ({ opened }) => opened === 'memory'],
  ['The Technology District', 'Inspect the system monitor. Unavailable readings remain marked unavailable.', ({ opened }) => opened === 'server'],
  ['Enterprise District', 'Open the Automation Plant to review workflows and approvals.', ({ opened }) => opened === 'automation'],
  ['The Dreamworld', 'Visit the colony map’s Dreamworld district. Secrets never gate essential work.', ({ opened }) => opened === 'colony'],
  ['Orientation Complete', 'Return to headquarters and receive your employee card.', ({ summary }) => !!summary?.worldId],
];

export function createArrival({ call, summary, openPanel, render, say }) {
  const overlay = document.getElementById('cinematic-overlay');
  if (!overlay) return { start: () => {}, tutorial: () => {} };
  const title = overlay.querySelector('[data-cinematic-title]');
  const copy = overlay.querySelector('[data-cinematic-copy]');
  const status = overlay.querySelector('[data-cinematic-status]');
  const actions = overlay.querySelector('[data-cinematic-actions]');
  let prefs = null, timer = null, running = false, current = 0, opened = null;
  const sleep = (ms) => new Promise((resolve) => { timer = setTimeout(resolve, ms); });
  const clear = () => { if (timer) clearTimeout(timer); timer = null; };
  const close = () => { clear(); running = false; overlay.hidden = true; overlay.dataset.mode = ''; actions.replaceChildren(); };
  const button = (label, fn, primary = false) => { const b = document.createElement('button'); b.textContent = label; b.className = primary ? 'primary' : ''; b.addEventListener('click', fn); return b; };
  const operational = () => {
    const s = summary();
    const jobs = Array.isArray(s?.jobs) ? s.jobs.filter((j) => j.status === 'queued').length : 0;
    return `REAL STATUS · ${s?.projects?.length ?? 0} projects · ${s?.crew?.length ?? 0} recorded crew · ${jobs} queued shifts`;
  };
  async function save(change) { prefs = await call('cinematicSet', change); }
  async function tutorial() {
    clear(); running = false; overlay.hidden = false; overlay.dataset.mode = 'tutorial';
    current = Math.min(prefs?.tutorialChapter ?? 0, CHAPTERS.length - 1); drawChapter();
  }
  function drawChapter() {
    const [name, objective, valid] = CHAPTERS[current];
    title.textContent = `EMPLOYEE ORIENTATION · ${current + 1}/${CHAPTERS.length}`;
    copy.textContent = `${name}\n\nObjective: ${objective}`;
    status.textContent = operational();
    actions.replaceChildren(
      button('Open relevant station', () => {
        const panels = ['command', 'hr', 'office', 'memory', 'server', 'automation', 'colony', 'desktop'];
        opened = panels[current] ?? 'desktop'; openPanel(opened); say(`${name} opened. Complete the objective using the real station controls.`); drawChapter();
      }, true),
      button('Validate objective', async () => {
        const ok = !!valid({ summary: summary(), opened });
        if (!ok) { status.textContent = 'Not complete yet. The objective checks recorded application state, not a button press.'; return; }
        if (current < CHAPTERS.length - 1) { current += 1; await save({ tutorialChapter: current }); drawChapter(); }
        else { await save({ tutorialChapter: CHAPTERS.length, tutorialCompleted: true }); status.textContent = 'ORIENTATION COMPLETE · Employee identification and directory unlocked.'; actions.replaceChildren(button('Return to headquarters', close, true), button('Replay from chapter 1', async () => { current = 0; await save({ tutorialChapter: 0, tutorialCompleted: false }); drawChapter(); })); }
      }),
      button('Skip orientation', close),
    );
  }
  async function start() {
    prefs = await call('cinematicGet');
    if (!prefs.opening || prefs.openingSeen) return;
    overlay.hidden = false; overlay.dataset.mode = 'arrival'; running = true;
    const scenes = [
      ['LIMINAL SYSTEMS CORPORATION', 'Spatial Computing Division\nEstablishing connection...'],
      ['THE ELEVATOR', 'Floor 01  ·  Floor 00  ·  Floor -01  ·  Floor ∞'],
      ['THE INFINITE STATION', 'A quiet platform beneath the interface. Fictional atmosphere.'],
      ['LIMINAL CITY', operational()],
      ['ARRIVAL AT HEADQUARTERS', 'Welcome to LIMINAL OS. This world is yours to build.'],
    ];
    actions.replaceChildren(button('Skip arrival', async () => { await save({ openingSeen: true }); close(); if (prefs.tutorial) tutorial(); }));
    for (const [heading, line] of scenes) {
      if (!running) return;
      title.textContent = heading; copy.textContent = line; status.textContent = heading === 'LIMINAL CITY' ? operational() : 'FICTIONAL ATMOSPHERE · No task, model, network, or shutdown action is running.';
      await sleep(prefs.shortened || prefs.reducedMotion ? 700 : 1800);
    }
    if (!running) return;
    await save({ openingSeen: true });
    actions.replaceChildren(button('Begin employee orientation', () => tutorial(), true), button('Enter workspace', close));
  }
  overlay.addEventListener('keydown', (event) => { if (event.key === 'Escape') { event.preventDefault(); close(); } });
  return { start, tutorial, close };
}
