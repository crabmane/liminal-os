import { GENRES } from './dream-radio.mjs';
// Navigation only. IDs and destinations come from the same catalogs as the
// desktop, map and roster. A query never becomes an action or an IPC argument.
import { DESKTOP_GROUPS } from './desktop-panel.mjs';
import { DISTRICTS, district, districtOf, planRide, rideCard } from './colony-map.mjs';

const fold = s => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
const PAGE_SIZE = 25;
const scopes = new Map([['>', 'App'], ['#', 'District'], ['@', 'Crew']]);
const apps = DESKTOP_GROUPS.flatMap(group => group.entries.map(app => ({
  kind: 'App', id: app.id, label: app.label, code: app.code, detail: app.description,
  keywords: app.id === 'settings' ? GENRES.join(' ') : '',
  stops: DISTRICTS.filter(d => [d.tool, ...d.more].some(tool => tool?.[1] === app.id)),
})));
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
  const route = get('route'), preview = get('preview'), clear = get('clear');
  const previous = get('previous'), nextPage = get('next');
  let recent = [], entries = [], results = [], index = -1, origin;
  let start = -1, generation = 0;
  function pages() {
    const count = results.length;
    previous.hidden = nextPage.hidden = count <= PAGE_SIZE;
    previous.disabled = start <= 0;
    nextPage.disabled = start < 0 || start + PAGE_SIZE >= count;
    get('count').textContent = count + (count === 1 ? ' match' : ' matches') +
      (count > PAGE_SIZE ? ` · Showing ${start + 1}–${Math.min(start + PAGE_SIZE, count)} of ${count}` : '');
  }
  function renderWindow(offset) {
    const ticket = ++generation;
    start = offset;
    input.removeAttribute('aria-activedescendant');
    list.replaceChildren(...results.slice(start, start + PAGE_SIZE).map((item, i) => {
      const position = start + i;
      const tag = item.pinned ? ' · Pinned' : recent.includes(item.key) ? ' · Recent' : '';
      const opt = node('li', null, { id: 'finder-option-' + position, role: 'option', 'aria-selected': 'false',
        'aria-posinset': position + 1, 'aria-setsize': results.length });
      opt.append(node('span', item.code), node('strong', item.label), node('small', item.kind + tag),
        node('div', item.detail));
      opt.addEventListener('click', () => {
        if (generation === ticket && opt.parentNode === list && results[position] === item) choose(item);
      });
      return opt;
    }));
    pages();
  }
  function reset() {
    if (dialog.open) dialog.close();
    entries = results = [];
    index = start = -1;
    generation++;
    origin = null;
    list.replaceChildren();
    input.value = preview.textContent = '';
    input.removeAttribute('aria-activedescendant');
    pages();
  }
  function select(next) {
    list.children[index - start]?.setAttribute('aria-selected', 'false');
    index = results.length ? next : -1;
    const offset = index < 0 ? 0 : Math.floor(index / PAGE_SIZE) * PAGE_SIZE;
    if (start !== offset) renderWindow(offset);
    const item = results[index];
    route.hidden = !item?.plan;
    if (!item) {
      input.removeAttribute('aria-activedescendant');
      preview.textContent = 'No matches. Try an app code, district number or crew name.';
      return;
    }
    const option = list.children[index - start];
    option.setAttribute('aria-selected', 'true');
    input.setAttribute('aria-activedescendant', option.id);
    option.scrollIntoView?.({ block: 'nearest' });
    const card = rideCard(item.plan);
    preview.textContent = card ? card.legs.join(' · ') + ' · ' + card.total :
      origin.riding ? 'Ride in progress. Finish it to plan another trip.' :
      item.stop ? 'At this station · ' + item.stop.name : 'Available directly from the desktop.';
  }
  function choose(item, trip = false) {
    if (!dialog.open || !item) return;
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
    results = matches(entries, input.value, recent);
    clear.hidden = !recent.length;
    // Search/rank the complete catalog; only materialize its visible page.
    start = -1;
    index = -1;
    select(Math.max(0, results.findIndex(r => r.key === keep)));
  }
  function refresh() {
    if (!dialog.open) return;
    const now = snapshot();
    if (origin && now.world !== origin.world) { forget(); return; }
    origin = now;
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
  route.addEventListener('click', () => choose(results[index], true));
  function turnPage(direction) {
    if (!dialog.open || !results.length) return;
    const target = start + direction * PAGE_SIZE;
    if (target < 0 || target >= results.length) return;
    select(target);
    input.focus();
  }
  previous.addEventListener('click', () => turnPage(-1));
  nextPage.addEventListener('click', () => turnPage(1));
  input.addEventListener('input', () => draw());
  input.addEventListener('keydown', e => {
    if (e.isComposing || e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return;
    if (e.key === 'Enter') { e.preventDefault(); choose(results[index]); }
    else if (results.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      select((index + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length);
    } else if (results.length && (e.key === 'PageDown' || e.key === 'PageUp')) {
      e.preventDefault();
      select(Math.max(0, Math.min(results.length - 1, index + (e.key === 'PageDown' ? PAGE_SIZE : -PAGE_SIZE))));
    }
  });
  return { open, forget, refresh, active: () => dialog.open };
}
