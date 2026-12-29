import { DESKTOP_GROUPS, DESKTOP_APP_IDS } from './panels.mjs';
// The retro desktop is a compact app launcher for the *existing* operator panels.
// It is not a second runtime or file manager. Only application IDs can be pinned;
// no custom shortcut may supply a command, URL, argument, or tool permission.
export { DESKTOP_GROUPS, DESKTOP_APP_IDS };
const safePins = value =>
  Array.isArray(value) && value.length <= DESKTOP_APP_IDS.length
    && Array.from(value).every(id => DESKTOP_APP_IDS.includes(id)) && new Set(value).size === value.length
    ? [...value] : [];

export async function desktopPanel({ call, open, node, button, text, row, retro, say }) {
  const out = node('div', null, { class: 'station-desktop' });
  const status = node('p', '', { class: 'muted desktop-status', role: 'status', 'aria-live': 'polite' });
  let pins = [], available = false, saving = false, onlyPins = false;
  try {
    const view = await call('displayGet');
    pins = safePins(view?.prefs?.desktopPins);
    available = !!view?.prefs;
  } catch {
    // Even an unavailable preferences file must not hide essential software.
  }

  out.append(node('p', 'START / LOCAL APPLICATIONS', { class: 'desktop-banner' }),
    text('Open the same real software available in the colony rooms. Opening an app never starts a task, grants permission, connects a worker or changes a world.', true),
    text('Pins are local display preferences shared by this device’s worlds. Fictional and synthetic features are labelled.', true));
  if (retro) out.append(button('Open classic desktop', () => {
    if (!retro.show(pins)) say('Close other dialogs and review pending approvals before opening the classic desktop.');
  }));
  const filter = button('Show pinned only', () => {
    onlyPins = !onlyPins;
    draw();
  });
  filter.setAttribute('aria-pressed', 'false');
  out.append(row(filter), status);
  const groups = [];
  const entries = [];
  for (const section of DESKTOP_GROUPS) {
    const host = node('section', null, { class: 'desktop-group', 'aria-label': section.name });
    host.append(node('h3', section.name));
    const grid = node('div', null, { class: 'desktop-grid' });
    host.append(grid);
    const cards = [];
    for (const app of section.entries) {
      const card = node('div', null, { class: 'desktop-card', 'data-app': app.id });
      // An ordinary focusable button is usable by Tab/Enter/Space without an
      // imitation desktop's inaccessible click-only icons.
      const launch = button(app.label, () => open(app.id));
      launch.setAttribute('data-launch-app', app.id);
      launch.setAttribute('aria-label', app.label);
      launch.prepend(node('span', app.code, { class: 'desktop-icon', 'aria-hidden': 'true' }));
      const description = text(app.description, true);
      const pin = button('Pin', () => togglePin(app.id));
      pin.setAttribute('aria-label', 'Pin ' + app.label);
      pin.setAttribute('aria-pressed', 'false');
      pin.setAttribute('data-pin-app', app.id);
      card.append(launch, description, pin);
      grid.append(card);
      entries.push({ card, pin, app });
      cards.push(card);
    }
    groups.push({ host, cards });
    out.append(host);
  }
  const empty = text('No pinned applications. Show all to pin an application.', true);
  out.append(empty);

  async function togglePin(id) {
    if (!available || saving || !DESKTOP_APP_IDS.includes(id) || !out.isConnected) return;
    saving = true;
    status.textContent = 'Saving pinned applications…';
    const next = pins.includes(id) ? pins.filter(x => x !== id) : [...pins, id];
    draw();
    try {
      const view = await call('displaySet', { desktopPins: next });
      const saved = safePins(view?.prefs?.desktopPins);
      // The saved result is authoritative. Don't pretend a rejected write was saved.
      if (saved.length !== next.length || saved.some((v, i) => v !== next[i])) throw Error('The preferences were not saved.');
      pins = saved;
      status.textContent = 'Pinned applications saved on this device.';
    } catch {
      // The current list remains as it was, and every app stays accessible.
      status.textContent = 'Pins could not be saved. Your previous pins are unchanged here; all apps are still available.';
    } finally {
      saving = false;
      draw();
    }
  }

  function draw() {
    filter.setAttribute('aria-pressed', String(onlyPins));
    filter.textContent = onlyPins ? 'Show all applications' : 'Show pinned only';
    for (const { card, pin, app } of entries) {
      const pinned = pins.includes(app.id);
      const hidden = onlyPins && !pinned;
      // Free the keyboard before hiding its focused card after unpinning it.
      if (hidden && card.contains(document.activeElement)) filter.focus();
      card.hidden = hidden;
      pin.setAttribute('aria-pressed', String(pinned));
      pin.textContent = pinned ? 'Pinned' : 'Pin';
      pin.disabled = !available;
      // Keep native keyboard focus on the toggle while an asynchronous save is
      // running. The guarded handler ignores duplicate activations.
      pin.setAttribute('aria-disabled', String(!available || saving));
    }
    for (const { host, cards } of groups) host.hidden = cards.every(c => c.hidden);
    empty.hidden = !onlyPins || pins.length !== 0;
  }
  status.textContent = available ? 'Choose or pin an application.' : 'Preferences are unavailable. Applications still open, but pins cannot be saved.';
  draw();
  return out;
}
