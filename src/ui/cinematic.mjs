// Arrival / Orientation presentation for the Electron edition. Visual fiction is explicitly labelled;
// operational lines are read from the live summary and never inferred from the scene. The departure is
// drawn here too, but leaving the app is decided in src/desktop/departure.js.
import { departureStage } from './departure-scene.mjs';
import { still, lessMotion } from './map.mjs';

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
  if (!overlay) return {
    start: () => {}, tutorial: () => {}, replayDeparture: () => {}, active: () => false,
    endShift: async () => { if ((await call('departureStart')).playing) await call('departureQuit'); },
  };
  const title = overlay.querySelector('[data-cinematic-title]');
  const copy = overlay.querySelector('[data-cinematic-copy]');
  const status = overlay.querySelector('[data-cinematic-status]');
  const actions = overlay.querySelector('[data-cinematic-actions]');
  let prefs = null, timer = null, wake = null, running = false, current = 0, opened = null, previousFocus = null, inertBefore = [], leaving = false, validating = false;
  let parting = null; // the departure on screen: { replay, stage }
  const sleep = (ms) => new Promise((resolve) => { wake = resolve; timer = setTimeout(() => { timer = null; wake = null; resolve(); }, ms); });
  const clear = () => { if (timer !== null) clearTimeout(timer); timer = null; const pending = wake; wake = null; pending?.(); };
  const show = (mode) => {
    if (overlay.hidden) {
      previousFocus = document.activeElement;
      inertBefore = [...document.querySelectorAll('.mast, main.station, footer.hud')].map((el) => [el, el.hasAttribute('inert')]);
      for (const [el] of inertBefore) el.setAttribute('inert', '');
    }
    overlay.hidden = false; overlay.dataset.mode = mode;
  };
  const close = () => {
    running = false; clear(); parting?.stage?.remove(); parting = null; overlay.hidden = true; overlay.dataset.mode = ''; actions.replaceChildren();
    for (const [el, wasInert] of inertBefore) if (!wasInert) el.removeAttribute('inert');
    inertBefore = [];
    const focus = previousFocus?.isConnected && previousFocus !== document.body ? previousFocus : document.getElementById('mall-map');
    previousFocus = null; focus?.focus();
  };
  const focusAction = () => actions.querySelector('button')?.focus();
  const skipArrival = async (offerTutorial = true) => {
    if (leaving) return;
    leaving = true; running = false; clear();
    try { await save({ openingSeen: true }); }
    catch { say('Arrival preferences could not be saved. You can still enter the workspace.'); }
    finally { close(); leaving = false; if (offerTutorial && prefs?.tutorial) tutorial(); }
  };
  const button = (label, fn, primary = false) => { const b = document.createElement('button'); b.textContent = label; b.className = primary ? 'primary' : ''; b.addEventListener('click', fn); return b; };
  const operational = () => {
    const s = summary();
    const jobs = Array.isArray(s?.jobs) ? s.jobs.filter((j) => j.status === 'queued').length : 0;
    return `REAL STATUS · ${s?.projects?.length ?? 0} projects · ${s?.crew?.length ?? 0} recorded crew · ${jobs} queued shifts`;
  };
  async function save(change) { prefs = await call('cinematicSet', change); }
  async function tutorial() {
    running = false; clear(); prefs = await call('cinematicGet');
    show('tutorial');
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
        opened = panels[current] ?? 'desktop'; close(); openPanel(opened); say(`${name} opened. Complete the objective using the real station controls, then resume orientation in Comfort and display.`);
      }, true),
      button('Validate objective', async () => {
        if (validating) return;
        const ok = !!valid({ summary: summary(), opened });
        if (!ok) { status.textContent = 'Not complete yet. The objective checks recorded application state, not a button press.'; return; }
        validating = true;
        try {
          if (current < CHAPTERS.length - 1) {
            await save({ tutorialChapter: current + 1 });
            current = prefs.tutorialChapter; opened = null;
            if (!overlay.hidden && overlay.dataset.mode === 'tutorial') drawChapter();
          } else {
            await save({ tutorialChapter: CHAPTERS.length, tutorialCompleted: true });
            if (!overlay.hidden && overlay.dataset.mode === 'tutorial') {
              status.textContent = 'ORIENTATION COMPLETE · Essential workspace tools remain available.';
              actions.replaceChildren(button('Return to headquarters', close, true), button('Replay from chapter 1', async () => { await save({ tutorialChapter: 0, tutorialCompleted: false }); current = 0; opened = null; drawChapter(); }));
              focusAction();
            }
          }
        } catch { if (!overlay.hidden) status.textContent = 'Orientation progress could not be saved. Try again or skip.'; }
        finally { validating = false; }
      }),
      button('Skip orientation', close),
    );
    focusAction();
  }
  async function start() {
    prefs = await call('cinematicGet');
    if (!prefs.opening || prefs.openingSeen) return;
    show('arrival'); running = true;
    const scenes = [
      ['LIMINAL SYSTEMS CORPORATION', 'Spatial Computing Division\nEstablishing connection...'],
      ['THE ELEVATOR', 'Floor 01  ·  Floor 00  ·  Floor -01  ·  Floor ∞'],
      ['THE INFINITE STATION', 'A quiet platform beneath the interface. Fictional atmosphere.'],
      ['LIMINAL CITY', operational()],
      ['ARRIVAL AT HEADQUARTERS', 'Welcome to LIMINAL OS. This world is yours to build.'],
    ];
    actions.replaceChildren(button('Skip arrival', () => skipArrival()));
    focusAction();
    // With motion unwanted nothing changes by itself: the welcome card is the whole arrival.
    const calm = prefs.reducedMotion || lessMotion();
    if (calm) { title.textContent = scenes.at(-1)[0]; copy.textContent = scenes.at(-1)[1]; status.textContent = 'FICTIONAL ATMOSPHERE · No task, model, network, or shutdown action is running.'; }
    for (const [heading, line] of calm ? [] : scenes) {
      if (!running) return;
      title.textContent = heading; copy.textContent = line; status.textContent = heading === 'LIMINAL CITY' ? operational() : 'FICTIONAL ATMOSPHERE · No task, model, network, or shutdown action is running.';
      await sleep(prefs.shortened ? 700 : 1800);
    }
    if (!running) return;
    try { await save({ openingSeen: true }); }
    catch { say('Arrival preferences could not be saved. You can still enter the workspace.'); }
    if (!running) return;
    actions.replaceChildren(...(prefs.tutorial ? [button('Begin employee orientation', () => tutorial(), true)] : []), button('Enter workspace', close));
    focusAction();
  }
  // Asks the main process to quit. It accepts only while a departure that it started is pending, and its
  // own deadline still ends the app if this request, or this whole page, never gets through.
  const quitNow = async () => {
    try { await call('departureQuit'); }
    catch { say('The app did not accept the quit request. Close the window to leave now.'); }
  };
  async function depart(replay) {
    if (parting) return;
    const mine = parting = { replay, stage: null };
    let plan;
    try { plan = await call(replay ? 'departureSummary' : 'departureStart'); }
    catch {
      parting = null;
      say(replay ? 'The departure could not be replayed.' : 'The departure could not start. Close the window to leave now.');
      return;
    }
    if (!replay && !plan.playing) return;
    try {
      try { prefs = await call('cinematicGet'); } catch { /* the last known choices still apply */ }
      const calm = prefs?.shortened || prefs?.reducedMotion || still();
      show('departure');
      const stage = mine.stage = departureStage(inertBefore.map(([el]) => el), { width: globalThis.innerWidth, height: globalThis.innerHeight });
      overlay.prepend(stage.el);
      title.textContent = replay ? 'END OF SHIFT · REPLAY' : 'END OF SHIFT';
      copy.textContent = 'The lobby lights go out in order. The directory stays lit. Fictional atmosphere.';
      status.textContent = ['REAL STATUS ·', ...plan.lines, 'Text you typed but did not save is not kept.', ...(replay ? ['This is a replay. Nothing will close.'] : [])].join(' ');
      actions.replaceChildren(replay ? button('Close replay', close, true) : button('Quit now', quitNow, true));
      focusAction();
      if (calm) { stage.still(); await sleep(3000); }
      else {
        stage.begin(); stage.back(); await sleep(2000);
        if (parting === mine) { stage.dark(); await sleep(2000); }
      }
    } catch { /* a scene that cannot be drawn never holds the app open */ }
    if (parting !== mine) return;
    if (replay) { close(); say('Departure replay finished. Nothing was closed.'); } else await quitNow();
  }
  overlay.addEventListener('keydown', (event) => {
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      if (overlay.dataset.mode === 'arrival') skipArrival(false);
      else if (parting && !parting.replay) quitNow();
      else close();
    } else if (event.key === 'Tab') {
      const buttons = [...actions.querySelectorAll('button:not([disabled])')];
      if (!buttons.length) return;
      const index = buttons.indexOf(document.activeElement);
      const next = (index < 0 ? (event.shiftKey ? buttons.length - 1 : 0) : (index + (event.shiftKey ? -1 : 1) + buttons.length) % buttons.length);
      event.preventDefault(); buttons[next].focus();
    }
  });
  return { start, tutorial, close, endShift: () => depart(false), replayDeparture: () => depart(true), active: () => !overlay.hidden };
}
