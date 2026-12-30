import { commandCalculation } from './calculator.mjs';
import { GENRES } from './dream-radio.mjs';
// Navigation only. IDs and destinations come from the same catalogs as the
// desktop, map and roster. A query never becomes an action or an IPC argument.
import { PANELS } from './panels.mjs';
import { DISTRICTS, district, districtOf, planRide, rideCard, routesFrom } from './colony-map.mjs';

const fold = s => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
const scopes = new Map([['>', 'App'], ['#', 'District'], ['@', 'Crew']]);
const apps = PANELS.map(app => ({
  kind: 'App', id: app.id, label: app.label, code: app.code, detail: app.description,
  keywords: [app.caption, app.words, app.id, app.id === 'settings' ? GENRES.join(' ') : ''].join(' '),
  // A gate is a way in too: the expansion wing is opened from one.
  stops: DISTRICTS.filter(d => [d.tool, ...d.more].some(tool => tool?.[1] === app.id) || routesFrom(d.id).gate?.panel === app.id),
}));
// Explicit, navigation-only local phrases. The destination is a constant from
// this table, never a URL, task, shell argument or an arbitrary panel id.
const openPhrases = new Map([
  ['open treasury', 'treasury'],
  ['open planning room', 'planning'],
  ['open approval office', 'approvals'],
  ['open memory archive', 'memory'],
]);
export function panelCommand(query) {
  if (typeof query !== 'string' || !/^[ \t]*open(?:[ \t]|$)/i.test(query)) return null;
  if (query.length > 100 || /[^A-Za-z \t]/.test(query)) return {};
  const id = openPhrases.get(query.trim().toLowerCase().replace(/[ \t]+/g, ' '));
  return id ? { id } : {};
}
const places = DISTRICTS.map(d => ({
  kind: 'District', id: d.id, label: d.name, code: d.n, stops: [d],
  detail: d.landmark, keywords: [d.role, ...d.enter.map(([name]) => name)].join(' '),
}));

export function directory({ crew = [], pins = [], from, riding }) {
  const people = crew.map(m => ({
    kind: 'Crew', id: m.id, label: m.label, code: m.agent ? 'AGT' : 'STF',
    detail: [m.profession || m.role, m.agent ? m.state : m.status,
      m.scripted ? 'scripted (not AI)' : '', m.offDuty ? 'off duty (simulation)' : ''].filter(Boolean).join(' · '),
    stops: [district(districtOf(m))],
  }));
  const routes = new Map();
  for (const d of DISTRICTS) routes.set(d, riding ? null : planRide(from, d.id));
  return [...apps, ...places, ...people].map(item => {
    // Some tools have more than one entrance. Prefer the shortest trip.
    const stop = item.stops.reduce((best, d) =>
      !best || routes.get(d)?.stops < routes.get(best)?.stops || d.id === from ? d : best, null);
    const label = fold(item.label);
    const code = fold(item.code);
    const terms = fold([item.detail, item.keywords, ...item.stops.map(d => d.name)].join(' '));
    return { ...item, key: item.kind + ':' + item.id, stop, plan: routes.get(stop),
      pinned: item.kind === 'App' && pins.includes(item.id), search: { label, code, terms } };
  });
}

export function matches(entries, query, recent = []) {
  let q = fold(query.trim());
  const scope = scopes.get(q[0]);
  if (scope) q = q.slice(1).trim();
  const words = q.split(/\s+/);
  const ranked = [];
  for (const entry of entries) {
    if (scope && entry.kind !== scope) continue;
    const { label, code, terms } = entry.search;
    if (!words.every(w => label.includes(w) || code.includes(w) || terms.includes(w))) continue;
    const rank = !q ? 0 : code === q || label === q ? 0 : label.startsWith(q) ? 1 :
      words.every(w => label.includes(w)) ? 2 : 3;
    const index = recent.indexOf(entry.key);
    ranked.push({ entry, rank, index: index < 0 ? Infinity : index });
  }
  return ranked.sort((a, b) => a.rank - b.rank || b.entry.pinned - a.entry.pinned ||
    a.index - b.index).map(r => r.entry);
}

export function stationFinder({ node, snapshot, navigate }) {
  const get = id => document.getElementById('finder-' + id);
  const dialog = get('dialog'), input = get('query'), list = get('results');
  const route = get('route'), action = get('action'), preview = get('preview'), clear = get('clear');
  let recent = [], entries = [], results = [], index = 0, origin;
  let calculated = false, command = null, drawnQuery = null;
  function clearAction() { action.hidden = true; action.textContent = ''; }
  function reset() {
    if (dialog.open) dialog.close();
    entries = results = [];
    calculated = false;
    command = null;
    clearAction();
    drawnQuery = null;
    route.textContent = 'Show boarding card';
    origin = null;
    list.replaceChildren();
    route.hidden = true;
    input.removeAttribute('aria-invalid');
    input.value = preview.textContent = '';
    input.removeAttribute('aria-activedescendant');
  }
  function select(next) {
    list.children[index]?.setAttribute('aria-selected', 'false');
    index = next;
    const item = results[index];
    route.hidden = !item?.plan;
    clearAction();
    if (item) {
      action.hidden = false;
      action.textContent = ({ App: 'Open ', Crew: 'Inspect ', District: 'Visit ' })[item.kind] + item.label;
    }
    if (!item) {
      input.removeAttribute('aria-activedescendant');
      preview.textContent = 'No matches. Try an app code, district number or crew name.';
      return;
    }
    const option = list.children[index];
    option.setAttribute('aria-selected', 'true');
    input.setAttribute('aria-activedescendant', option.id);
    option.scrollIntoView?.({ block: 'nearest' });
    const card = rideCard(item.plan);
    preview.textContent = card ? card.legs.join(' · ') + ' · ' + card.total :
      origin.riding ? 'Ride in progress. Finish it to plan another trip.' :
      item.stop ? 'At this station · ' + item.stop.name : 'Available directly from the desktop.';
  }
  function choose(item, trip = false) {
    if (!dialog.open || !item || drawnQuery !== input.value) return;
    const now = snapshot();
    if (now.world !== origin.world) { forget(); return; }
    // A ride might have ended, or a person moved or left, since typing began.
    const fresh = directory(now).find(e => e.key === item.key);
    if (!fresh || (trip && (!fresh.plan || fresh.stop !== item.stop || now.from !== origin.from))) {
      refresh(); input.focus(); return;
    }
    const key = trip ? 'District:' + fresh.stop.id : fresh.key;
    recent = [key, ...recent.filter(k => k !== key)].slice(0, 5);
    reset();
    navigate(fresh, trip);
  }
  function draw(keep) {
    drawnQuery = input.value;
    clearAction();
    const calculation = commandCalculation(input.value);
    const phrase = panelCommand(input.value);
    command = null;
    route.textContent = 'Show boarding card';
    calculated = calculation !== null;
    input.removeAttribute('aria-invalid');
    if (calculated) {
      results = [];
      index = 0;
      route.hidden = true;
      clear.hidden = !recent.length;
      list.replaceChildren();
      input.removeAttribute('aria-activedescendant');
      if (!calculation.ok) input.setAttribute('aria-invalid', 'true');
      get('count').textContent = 'Local calculator';
      preview.textContent = calculation.text;
      return;
    }
    if (phrase !== null) {
      results = [];
      index = 0;
      list.replaceChildren();
      input.removeAttribute('aria-activedescendant');
      clear.hidden = !recent.length;
      const item = entries.find(e => e.kind === 'App' && e.id === phrase.id);
      route.hidden = !item;
      get('count').textContent = 'Local command preview';
      if (item) {
        command = { query: input.value, world: origin.world, id: item.id };
        route.textContent = 'Confirm open panel';
        preview.textContent = 'Open ' + item.label + '. Opens this panel only; no work is started. Select Confirm open panel to continue.';
      } else {
        input.setAttribute('aria-invalid', 'true');
        preview.textContent = 'Unsupported command. Try open treasury, open planning room, open approval office or open memory archive.';
      }
      return;
    }
    results = matches(entries, input.value, recent);
    clear.hidden = !recent.length;
    get('count').textContent = results.length + (results.length === 1 ? ' match' : ' matches');
    list.replaceChildren(...results.map((item, i) => {
      const tag = item.pinned ? ' · Pinned' : recent.includes(item.key) ? ' · Recent' : '';
      const opt = node('li', null, { id: 'finder-option-' + i, role: 'option', 'aria-selected': 'false' });
      opt.append(node('span', item.code), node('strong', item.label), node('small', item.kind + tag),
        node('div', item.detail));
      opt.addEventListener('click', () => choose(item));
      return opt;
    }));
    select(Math.max(0, results.findIndex(r => r.key === keep)));
  }
  function refresh() {
    if (!dialog.open) return;
    const next = snapshot();
    if (origin && next.world !== origin.world) { forget(); return; }
    origin = next;
    entries = directory(origin);
    draw(results[index]?.key);
  }
  function open() {
    if (!dialog.open) { dialog.showModal(); refresh(); }
    input.focus();
  }
  function forget() { recent = []; reset(); }
  get('close').addEventListener('click', reset);
  dialog.addEventListener('cancel', e => { e.preventDefault(); reset(); });
  clear.addEventListener('click', () => { recent = []; draw(); input.focus(); });
  action.addEventListener('click', () => {
    if (!calculated && !command && !action.hidden) choose(results[index]);
  });
  route.addEventListener('click', () => {
    if (!command) { choose(results[index], true); return; }
    if (!dialog.open || command.query !== input.value) return;
    const now = snapshot();
    if (now.world !== command.world) { forget(); return; }
    const item = directory(now).find(e => e.kind === 'App' && e.id === command.id);
    if (!item) { refresh(); return; }
    // Re-resolve against the same world's catalog and consume confirmation.
    recent = [item.key, ...recent.filter(k => k !== item.key)].slice(0, 5);
    reset();
    navigate(item, false);
  });
  input.addEventListener('input', () => draw());
  input.addEventListener('keydown', e => {
    if (e.isComposing || e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return;
    if (e.key === 'Enter') { e.preventDefault(); if (!calculated && !command) choose(results[index]); }
    else if (results.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      select((index + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length);
    }
  });
  return { open, forget, refresh, active: () => dialog.open };
}
