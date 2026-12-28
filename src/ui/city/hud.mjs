// Two small pieces of the city's HUD that are ordinary controls: the fast-travel menu and the
// building card. Both are keyboard-first and both close with Escape.
import { DISTRICTS, district, typeOf, opensOf, opensLabel, roomKind } from '../../core/city/index.mjs';

// The fast-travel menu: every district and every named building, with a filter.
// pick(building) is called with the chosen building; the menu closes itself.
export function travelMenu(doc, { buildings, pick, closed }) {
  const el = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const box = el('div', 'city-travel');
  box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Fast travel'); box.hidden = true;
  const title = el('h3', null, 'Fast travel'), filter = el('input'), count = el('p', 'city-travel-count'), list = el('ul'), close = el('button', null, 'Close');
  filter.type = 'search'; filter.setAttribute('aria-label', 'Filter places'); filter.placeholder = 'District or building…'; filter.maxLength = 60; filter.autocomplete = 'off'; filter.spellcheck = false;
  count.setAttribute('role', 'status'); count.setAttribute('aria-live', 'polite');
  close.type = 'button';
  box.append(title, filter, count, list, close);
  let items = [];
  function fill() {
    list.replaceChildren(); items = [];
    const all = buildings(), add = (label, b, hay) => {
      const li = el('li'), button = el('button', null, label);
      button.type = 'button'; button.addEventListener('click', () => { api.close(); pick(b); });
      li.append(button); list.append(li); items.push({ li, button, hay: hay.toLowerCase() });
    };
    for (const d of DISTRICTS) {
      const first = all.find((b) => b.districtId === d.id);
      if (first) add(`${d.n} ${d.name}`, first, d.name + ' district');
    }
    for (const b of all) { const d = district(b.districtId); add(`${b.name} · ${d ? d.name : 'Outer city'}`, b, b.name + ' ' + (d?.name ?? '')); }
    show();
  }
  function show() {
    const q = String(filter.value ?? '').trim().toLowerCase();
    let n = 0;
    for (const it of items) { it.li.hidden = !!q && !it.hay.includes(q); if (!it.li.hidden) n++; }
    count.textContent = q ? n + (n === 1 ? ' place' : ' places') : '';
  }
  const visible = () => items.filter((it) => !it.li.hidden);
  filter.addEventListener('input', show);
  close.addEventListener('click', () => api.close());
  box.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); api.close(); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && !(e.key === 'Enter' && e.target === filter)) { e.stopPropagation(); return; }
    e.preventDefault(); e.stopPropagation();
    const shown = visible(), at = shown.findIndex((it) => it.button === doc.activeElement);
    if (e.key === 'Enter') { shown[0]?.button.click(); return; }
    const next = e.key === 'ArrowDown' ? Math.min(shown.length - 1, at + 1) : at - 1;
    (next < 0 ? filter : shown[next].button).focus?.();
  });
  box.addEventListener('keyup', (e) => e.stopPropagation());
  const api = {
    element: box,
    get open() { return !box.hidden; },
    show() { filter.value = ''; fill(); box.hidden = false; filter.focus?.(); },
    close() { if (box.hidden) return; box.hidden = true; closed?.(); },
  };
  return api;
}

// The building card: what a selected building is, what it opens, and the two things to do with it.
export function buildingCard(doc, { enter, inside, go, closedReason, closed }) {
  const el = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const box = el('div', 'city-card');
  box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Building'); box.hidden = true;
  const name = el('h3'), where = el('p', 'city-card-where'), about = el('p'), opens = el('p', 'city-card-opens'), row = el('div', 'city-card-row');
  const enterButton = el('button', null, 'Enter'), insideButton = el('button', null, 'Go inside'), goButton = el('button', null, 'Go there'), close = el('button', null, 'Close');
  for (const b of [enterButton, insideButton, goButton, close]) b.type = 'button';
  row.append(enterButton, insideButton, goButton, close);
  box.append(name, where, about, opens, row);
  let shown = null;
  enterButton.addEventListener('click', () => { const b = shown; api.close(); if (b) enter(b); });
  insideButton.addEventListener('click', () => { const b = shown; api.close(); if (b) inside?.(b); });
  goButton.addEventListener('click', () => { const b = shown; api.close(); if (b) go(b); });
  close.addEventListener('click', () => api.close());
  box.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); api.close(); } });
  box.addEventListener('keyup', (e) => e.stopPropagation());
  const api = {
    element: box,
    get building() { return shown; },
    show(b) {
      shown = b;
      const d = district(b.districtId), type = typeOf(b.type), why = closedReason(b), target = opensOf(b);
      name.textContent = b.name;
      where.textContent = (d ? d.n + ' ' + d.name : 'Outer city') + ' · ' + b.floors + (b.floors === 1 ? ' floor' : ' floors') + (b.origin === 'user' ? ' · placed by you' : b.edited ? ' · changed by you' : '');
      about.textContent = type?.about ?? '';
      opens.textContent = why ?? 'Opens ' + opensLabel(target) + '.' + (type?.fiction ? ' Fiction: it changes no real record.' : '');
      enterButton.disabled = !!why;
      insideButton.hidden = !inside || !roomKind(b);
      box.dataset.building = b.id; box.hidden = false;
      (why ? goButton : enterButton).focus?.();
    },
    close() { if (box.hidden) return; box.hidden = true; shown = null; closed?.(); },
  };
  return api;
}
