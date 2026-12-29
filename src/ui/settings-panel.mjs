// Comfort and display: motion, effects, light, size, sound cues and the graphics card, for this
// computer and every world on it. Each choice is saved in the main process as it changes and applied
// at once; the panel is not redrawn, so focus stays on the control the user just used.
import { applyDisplay, playCue } from './comfort.mjs';
import { radioPanel } from './dream-radio.mjs';
import { profileSection } from './profile-section.mjs';

export const SHORTCUTS = Object.freeze([
  ['Ctrl / Cmd + K', 'Station Finder. Use > for apps, # for districts or @ for crew. Arrow keys select, Enter opens and Escape closes.'],
  ['C', 'Switch between the colony map and the local view'],
  ['W A S D', 'Pan the camera (hold Shift for a bigger step)'],
  ['Arrow keys', 'Colony map: move to the district in that direction. Local view: move the gold cursor one tile'],
  ['+ and −', 'Zoom in and out (the mouse wheel too)'],
  ['H or Home', 'Colony map: show the whole colony. Local view: camera back over the atrium'],
  ['E', 'Colony map: go into the selected district. Local view: enter the room under the cursor'],
  ['1 to 4', 'Colony map: show or hide a layer of the drawing (walkways, transit, service deck, hidden rooms)'],
  ['V', 'Colony map: switch between the flat map and the 3D map'],
  ['Q, R and Page Up, Page Down', '3D map: turn left or right, tilt up or down'],
  ['T', 'Colony map: go to the ride picker of the selected district (or to Arrive now during a ride)'],
  ['M', 'Local view: show or hide the station map'],
  ['F6', 'Move between the map, the colonists, the directory and the console (Shift+F6 goes back)'],
  ['Escape', 'Close the inspect card, then close the open panel'],
  ['?', 'Open this panel at the keyboard list'],
]);

const GROUPS = [
  ['motion', 'Motion', [['system', 'Follow this computer’s setting'], ['reduce', 'Less motion'], ['full', 'Full motion']]],
  ['effects', 'Effects', [['full', 'Full'], ['balanced', 'Balanced: the scenery holds still'], ['low', 'Low: no light pools or dust, nothing moves (good for a Raspberry Pi)']]],
  ['lighting', 'Light', [['local', 'Follow local time'], ['night', 'Night, as drawn'], ['dusk', 'Dusk: a little brighter'], ['day', 'Day: brightest, lamps off']]],
  ['map', 'Colony map', [['flat', 'Flat, as drawn'], ['3d', '3D: a space you can turn, tilt and zoom (asks more of the graphics card)']]],
  ['oledMinutes', 'OLED mode · time until black', [[0, 'Off'], [1, '1 minute'], [3, '3 minutes'], [5, '5 minutes']]],
  ['idleMinutes', 'Idle screensaver · Palm Court', [[0, 'Off'], [1, '1 minute'], [3, '3 minutes'], [5, '5 minutes'], [10, '10 minutes'], [15, '15 minutes'], [30, '30 minutes']]],
  ['scale', 'Size', [[100, '100%'], [125, '125%'], [150, '150%']]],
];
const CUE_LABELS = [['approval', 'When an agent waits for your approval'], ['done', 'When a task finishes'], ['failed', 'When a task fails']];
const CINEMATIC_FLAGS = ['opening', 'closing', 'tutorial', 'shortened'];
// Serialize reads after saves, including when the panel is reopened while a save
// is in flight. The actual main-process preferences, not renderer defaults, win.
const cinematicRequests = new WeakMap();
const cinematicSurfaces = new WeakMap();
function cinematicSurface(call) {
  if (!cinematicSurfaces.has(call)) cinematicSurfaces.set(call, {
    journey: null, loading: 0, saving: false, notice: '', views: new Map(), latest: null,
  });
  return cinematicSurfaces.get(call);
}
function refreshCinematicViews(surface) {
  // A passive panel redraw can be discarded while the current section has
  // focus. Keep the connected view and at most the newest unmounted section.
  for (const [section, draw] of surface.views) {
    if (!section.isConnected && section !== surface.latest) surface.views.delete(section);
    else draw();
  }
}
function queueCinematic(call, operation) {
  const pending = cinematicRequests.get(call);
  const next = pending ? pending.then(operation, operation) : operation();
  cinematicRequests.set(call, next);
  const settled = () => { if (cinematicRequests.get(call) === next) cinematicRequests.delete(call); };
  next.then(settled, settled);
  return next;
}
function checkedJourney(value) {
  if (!value || !CINEMATIC_FLAGS.every(field => typeof value[field] === 'boolean')) {
    throw Error('Arrival preferences were not returned by the local application.');
  }
  return value;
}

export async function settingsPanel({ call, say, node, button, row, text, weather, previewCourt, resumeOrientation, endShift, replayDeparture, city, displayApplied }) {
  const out = node('div', null, { class: 'settings' });
  const surface = cinematicSurface(call);
  // A passive redraw can be discarded by fill() while the operator is using
  // the existing section. Reuse its verified view without disrupting focus.
  // A genuine reopen (no mounted settings section) reads the disk again.
  const mounted = [...surface.views.keys()].some(section => section.isConnected);
  if (!mounted && !surface.loading) {
    surface.loading++;
    refreshCinematicViews(surface);
    void queueCinematic(call, async () => {
      try { surface.journey = checkedJourney(await call('cinematicGet')); surface.notice = ''; }
      catch { surface.journey = null; surface.notice = 'Arrival preferences unavailable. Reopen Comfort and display to try again.'; }
      finally { surface.loading--; refreshCinematicViews(surface); }
    });
  }
  let [view, presence] = await Promise.all([call('displayGet'), call('presenceGet')]);
  applyDisplay(view.prefs);
  out.append(text('These choices are for this computer and every world on it. Preferences save automatically. Dream Radio is session only.', true));
  const save = async (change) => {
    try {
      view = await call('displaySet', change); applyDisplay(view.prefs); gpuNote.textContent = gpuText();
      if ('effects' in change || 'map' in change) profiles.refresh(); // which profile matches may have changed
      return true;
    }
    catch (e) { say(e.message); return false; }
  };

  if (view.prefs.lowPower) {
    out.append(text('Low-power session · Less motion, Low effects, Night lighting and the flat map are temporary. Close the app and start it normally to use your saved choices.'));
  }
  const profiles = profileSection({ call, say, node, button, row, text, onApplied: async () => {
    // The choices below and the city show what the profile just saved.
    view = await call('displayGet'); applyDisplay(view.prefs);
    displayApplied?.(); // the colony map follows; a profile is not saved through displaySet
    for (const field of ['effects', 'map']) for (const input of out.querySelectorAll(`input[name="display-${field}"]`)) input.checked = input.getAttribute('value') === view.prefs[field];
    await city?.reloadPrefs();
  } });
  out.append(profiles);
  for (const [field, legend, options] of GROUPS) {
    const set = node('fieldset', null, { 'data-setting': field });
    if (view.prefs.lowPower && ['motion', 'effects', 'lighting', 'map'].includes(field)) set.disabled = true;
    set.append(node('legend', legend));
    for (const [value, label] of options) {
      const id = `display-${field}-${value}`;
      const input = node('input', null, { type: 'radio', name: 'display-' + field, id, value: String(value), checked: view.prefs[field] === value, 'aria-label': legend + ': ' + label });
      input.addEventListener('change', async () => {
        if (!input.checked) return;
        if (!await save({ [field]: value })) {
          const previous = set.querySelector('#display-' + field + '-' + view.prefs[field]);
          if (previous) previous.checked = true;
        }
      });
      const l = node('label', null, { for: id }); l.append(input, document.createTextNode(label));
      set.append(l);
    }
    if (field === 'oledMinutes') {
      set.append(text('Darkens fixed panels and dims after 30 seconds idle. Black replaces the automatic Palm Court view. Pending approvals keep the desk visible.', true),
        row(button('Preview black screen', () => {
          if (!previewCourt?.(true)) say('Black screen unavailable. Close other dialogs or check pending approvals.');
        })),
        text('Move the pointer, tap or press a key to return. Covers only this app. Reduces static exposure but cannot guarantee against burn-in.', true));
    }
    if (field === 'idleMinutes') {
      set.append(row(button('Preview Palm Court', () => {
        if (!previewCourt?.()) say('Palm Court is unavailable. Close other dialogs or check pending approvals.');
      })), text('An endless glide through the mall after closing. Move the pointer, tap or press a key to return. Less motion and Low effects show a still view.', true));
    }
    out.append(set);
    if (field === 'lighting' && weather) out.append(weather.panel({node,button,text,row}));
  }

  const sound = node('fieldset', null, { 'data-setting': 'sound' });
  sound.append(node('legend', 'Sound'));
  const check = (id, label, on, change) => {
    const input = node('input', null, { type: 'checkbox', id, checked: on });
    input.addEventListener('change', () => save(change(input.checked)));
    const l = node('label', null, { for: id }); l.append(input, document.createTextNode(label));
    return l;
  };
  sound.append(check('display-sound-on', 'Play notification sounds', view.prefs.sound.on, (on) => ({ sound: { on } })));
  const volume = node('input', null, { type: 'range', id: 'display-sound-volume', min: '0', max: '100', step: '5', value: String(view.prefs.sound.volume) });
  volume.addEventListener('change', () => save({ sound: { volume: Number(volume.value) } }));
  const vl = node('label', null, { for: 'display-sound-volume' }); vl.append(document.createTextNode('Volume'), volume);
  sound.append(vl);
  for (const [cue, label] of CUE_LABELS) sound.append(check('display-sound-' + cue, label, view.prefs.sound[cue], (on) => ({ sound: { [cue]: on } })));
  sound.append(row(button('Play a test sound', () => {
    if (!(view.prefs.sound.volume > 0)) say('The volume is at 0.');
    else if (!playCue('done', { force: true })) say('This computer has no sound output the app can use.');
  })),
    text('Short tones made by the app itself. Dream Radio has its own volume and play button.', true));
  out.append(sound, radioPanel({ node, button, row, text }));

  const gpu = node('fieldset', null, { 'data-setting': 'gpu' });
  gpu.append(node('legend', 'Graphics card'));
  gpu.append(check('display-gpu-off', 'Draw without the graphics card', view.prefs.gpu === 'off', (off) => ({ gpu: off ? 'off' : 'on' })));
  const gpuNote = text(gpuText(), true);
  gpu.append(gpuNote);
  out.append(gpu);

  const cinematic = node('fieldset', null, { 'data-setting': 'cinematics' });
  cinematic.append(node('legend', 'Arrival, orientation and departure'));
  const journeyInputs = {};
  const journeyNotice = text('Loading arrival preferences…', true);
  journeyNotice.setAttribute('role', 'status');
  const drawJourney = () => {
    for (const field of CINEMATIC_FLAGS) {
      journeyInputs[field].checked = surface.journey?.[field] === true;
      journeyInputs[field].disabled = surface.saving || surface.loading > 0 || !surface.journey;
    }
    replay.disabled = surface.saving || surface.loading > 0 || !surface.journey;
    if (resume) resume.disabled = replay.disabled;
    journeyNotice.textContent = surface.saving ? 'Saving arrival preferences…'
      : surface.loading ? 'Loading arrival preferences…' : surface.notice;
  };
  const saveJourney = async (change, reset = false) => {
    if (!out.isConnected || surface.saving || surface.loading || !surface.journey) { drawJourney(); return; }
    surface.saving = true;
    refreshCinematicViews(surface);
    try {
      surface.journey = await queueCinematic(call, async () => checkedJourney(await call('cinematicSet', change)));
      surface.notice = reset
        ? (surface.journey.opening ? 'Arrival reset. Restart LIMINAL OS to play it again.' : 'Arrival reset. Enable first-launch arrival and restart to play it again.')
        : 'Arrival preferences saved.';
    } catch {
      // A rejected or invalid response does not prove whether a save reached disk.
      // Read back the canonical state; if unavailable, stop presenting usable switches.
      try { surface.journey = await queueCinematic(call, async () => checkedJourney(await call('cinematicGet'))); }
      catch { surface.journey = null; }
      surface.notice = surface.journey
        ? 'Arrival preferences could not be confirmed. Showing the saved choices.'
        : 'Arrival preferences could not be confirmed. Reopen Comfort and display to try again.';
    } finally {
      surface.saving = false;
      refreshCinematicViews(surface);
    }
  };
  const journeyCheck = (id, label, field) => {
    const input = journeyInputs[field] = node('input', null, { type: 'checkbox', id, checked: surface.journey?.[field] === true });
    input.addEventListener('change', () => saveJourney({ [field]: input.checked }));
    const l = node('label', null, { for: id }); l.append(input, document.createTextNode(label)); return l;
  };
  cinematic.append(journeyCheck('cinematic-opening', 'Play the full arrival on first launch', 'opening'),
    journeyCheck('cinematic-closing', 'Play the departure when you choose End shift and quit', 'closing'),
    journeyCheck('cinematic-tutorial', 'Offer Employee Orientation', 'tutorial'),
    journeyCheck('cinematic-reduced', 'Use the shortened, low-motion arrival and departure', 'shortened'));
  const replay = button('Replay arrival', () => saveJourney({ openingSeen: false }, true));
  const resume = resumeOrientation ? button('Resume Employee Orientation', async () => {
    if (!out.isConnected || surface.saving || surface.loading || !surface.journey) return;
    try { await resumeOrientation(); }
    catch { journeyNotice.textContent = 'Employee Orientation could not be opened. Try again.'; }
  }) : null;
  cinematic.append(row(replay));
  if (resume) cinematic.append(row(resume));
  if (endShift && replayDeparture) {
    cinematic.append(row(button('End shift and quit', endShift), button('Replay departure', replayDeparture)),
      text('End shift and quit closes the app. The departure takes about four seconds, can be cut short, and never runs past five. Closing the window or quitting from the system is always immediate. Text you typed but did not save is not kept, and running tasks stop.', true));
  }
  cinematic.append(journeyNotice);
  surface.latest = out;
  surface.views.set(out, drawJourney);
  refreshCinematicViews(surface);
  cinematic.append(text('Cinematic presentation is fictional atmosphere. Operational status lines are read from the local application and remain clearly labelled.', true));
  out.append(cinematic);

  out.append(discord());

  const keys = node('dl', null, { class: 'keys' });
  for (const [k, what] of SHORTCUTS) keys.append(node('dt', k), node('dd', what));
  out.append(node('h3', 'Keyboard', { id: 'keyboard-help', tabindex: '-1' }), keys);
  return out;

  // What Discord would show comes from the main process, word for word what it sends, and stands above the switches.
  function discord() {
    const set = node('fieldset', null, { 'data-setting': 'discord' });
    set.append(node('legend', 'Discord status'));
    const preview = (id, title, lines) => {
      const box = node('div', null, { id, class: 'discord-preview' });
      box.append(node('strong', title), ...lines.map((line) => node('div', line)));
      return box;
    };
    set.append(text('Off unless you turn it on. When it is on, the Discord app on this computer shows this on your profile while LIMINAL OS is open:', true),
      preview('discord-preview-plain', 'With the first switch on', presence.preview.plain),
      preview('discord-preview-world', 'With both switches on, in the built-in world', presence.preview.world),
      text('Who can see it is up to Discord: your friends and people in servers you share, as set in Discord under User Settings, Activity Sharing. Discord also gets this app’s ID and process number, and may keep a recent activity.', true),
      text('Never shared: a world you named, projects, folders, prompts, agents, tasks, notes, model providers or keys.', true));
    const note = text('', true); note.id = 'discord-state'; note.setAttribute('role', 'status');
    const inputs = {};
    const draw = () => {
      for (const field of ['on', 'world']) {
        inputs[field].checked = presence.prefs[field];
        inputs[field].disabled = !presence.available || (field === 'world' && !presence.prefs.on);
      }
      note.textContent = discordText(presence);
    };
    for (const [field, label] of [['on', 'Show in Discord that LIMINAL OS is open'], ['world', 'Also show the built-in world’s name']]) {
      const input = inputs[field] = node('input', null, { type: 'checkbox', id: 'discord-' + field });
      input.addEventListener('change', async () => {
        try { presence = await call('presenceSet', { [field]: input.checked }); }
        catch (e) { say(e.message); }
        draw();
      });
      const l = node('label', null, { for: 'discord-' + field }); l.append(input, document.createTextNode(label));
      set.append(l);
    }
    set.append(note);
    draw();
    return set;
  }

  function discordText({ available, state, code }) {
    if (!available) return 'This build has no Discord application ID yet, so nothing can be shown and the switches are off.';
    return {
      off: 'Off. Nothing is sent to Discord.',
      connecting: 'Asking Discord…',
      shown: 'Discord took the status and can show it now.',
      waiting: 'Discord was not found on this computer. The app looks again every half minute.',
      refused: `Discord did not take the status${code ? ` (code ${code})` : ''}. Turn the switch off and on to try again.`,
    }[state];
  }

  function gpuText() {
    const g = view.gpu;
    if (g.byEnv) return 'Drawing without the graphics card now, because the app was started with LIMINAL_GPU=off.';
    const now = g.drawing ? 'Drawing with the graphics card now.' : 'Drawing without the graphics card now.';
    return g.restart ? now + ' Your change takes effect the next time the app starts.' : now + ' Use this if the window is blank or garbled, as on some Raspberry Pi setups.';
  }
}
