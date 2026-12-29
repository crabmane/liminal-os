// Two small pieces of the city's HUD that are ordinary controls: the fast-travel menu and the
// building card. Both are keyboard-first and both close with Escape.
import { DISTRICTS, district, typeOf, opensOf, opensLabel, roomKind } from '../../core/city/index.mjs';

// The fast-travel menu: districts, named buildings, the apps behind them and, from the app's
// recorded state, agents, projects and departments, with a filter. entries() returns the list
// (cityIndex); find(text) may add documents once three letters are typed. pick(building) is called
// with the building the chosen entry leads to; the menu closes itself.
export function travelMenu(doc, { entries, find, pick, closed, heading = 'Fast travel', hint = 'Place, app, agent, project or document…', what = 'place', name = 'city-travel' }) {
  const el = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const box = el('div', name);
  box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', heading); box.hidden = true;
  const title = el('h3', null, heading), filter = el('input'), count = el('p', 'city-travel-count'), list = el('ul'), close = el('button', null, 'Close');
  filter.type = 'search'; filter.setAttribute('aria-label', 'Filter ' + what + 's'); filter.placeholder = hint; filter.maxLength = 60; filter.autocomplete = 'off'; filter.spellcheck = false;
  count.setAttribute('role', 'status'); count.setAttribute('aria-live', 'polite');
  close.type = 'button';
  box.append(title, filter, count, list, close);
  let items = [];
  function fill() {
    list.replaceChildren(); items = [];
    for (const e of entries()) add(e);
    show();
  }
  function add(e, found = false) {
    const li = el('li'), button = el('button', null, e.label);
    button.type = 'button'; button.addEventListener('click', () => { api.close(); pick(e.building, e); });
    li.dataset.kind = e.kind; li.append(button); list.append(li);
    const item = { li, button, hay: e.hay.toLowerCase(), found };
    items.push(item);
    return item;
  }
  let asked = 0;
  function show() {
    const q = String(filter.value ?? '').trim().toLowerCase();
    for (const it of items.filter((x) => x.found)) it.li.remove();
    items = items.filter((x) => !x.found);
    let n = 0;
    for (const it of items) { it.li.hidden = !!q && !it.hay.includes(q); if (!it.li.hidden) n++; }
    const say = (extra = 0) => { count.textContent = q ? (n + extra) + ' ' + what + (n + extra === 1 ? '' : 's') : ''; };
    say();
    if (!find || q.length < 3) return;
    const mine = ++asked;
    Promise.resolve(find(q)).then((more) => {
      if (mine !== asked || box.hidden || String(filter.value ?? '').trim().toLowerCase() !== q) return;
      for (const e of more ?? []) add(e, true);
      say((more ?? []).length);
    }, () => {});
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
export function buildingCard(doc, { enter, inside, go, live, staff, route, closedReason, closed, work = null }) {
  const el = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const box = el('div', 'city-card');
  box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Building'); box.hidden = true;
  const name = el('h3'), where = el('p', 'city-card-where'), about = el('p'), opens = el('p', 'city-card-opens'), now = el('p', 'city-card-live'), doing = el('p', 'city-card-work'), who = el('p', 'city-card-staff'), way = el('p', 'city-card-route'), row = el('div', 'city-card-row');
  const enterButton = el('button', null, 'Enter'), insideButton = el('button', null, 'Go inside'), goButton = el('button', null, 'Go there'), close = el('button', null, 'Close');
  for (const b of [enterButton, insideButton, goButton, close]) b.type = 'button';
  row.append(enterButton, insideButton, goButton, close);
  box.append(name, where, about, opens, now, doing, who, way, row);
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
      // What is recorded right now, or a plain statement that this building's lit windows are scenery.
      const reading = live?.(b) ?? null;
      now.textContent = reading ? 'Now: ' + reading.line + (reading.source === 'machine' ? ' Measured on this computer.' : reading.source === 'graphics' ? ' Read on this computer.' : '') : type?.live ? 'No live reading right now.' : 'Its lit windows are scenery: nothing is measured here.';
      now.dataset.state = reading?.state ?? 'scenery';
      // The scenes this building shows for what the app recorded, each as a sentence.
      const lines = work?.(b) ?? [];
      doing.hidden = !lines.length; doing.textContent = lines.join(' ');
      // The agents whose workplace this is, each with what is recorded of it right now.
      const here = staff?.(b) ?? [];
      who.hidden = !here.length;
      who.textContent = here.length ? 'Works here: ' + here.slice(0, 8).map((p) => `${p.name} (${p.pose === 'off_duty' ? 'off duty' : p.pose === 'waiting' ? 'waiting for you' : p.pose}${p.scripted ? ', scripted' : ''})`).join(', ') + (here.length > 8 ? ` and ${here.length - 8} more` : '') + '.' : '';
      // How to get there from where the walker stands: on foot, or by subway where that is quicker.
      const how = route?.(b) ?? '';
      way.hidden = !how; way.textContent = how;
      enterButton.disabled = !!why;
      insideButton.hidden = !inside || !roomKind(b);
      box.dataset.building = b.id; box.hidden = false;
      (why ? goButton : enterButton).focus?.();
    },
    // One more sentence about what the app recorded, read after the card was opened (the Treasury's limits).
    note(b, line) { if (shown !== b || !line) return; doing.hidden = false; doing.textContent = (doing.textContent ? doing.textContent + ' ' : '') + line; },
    close() { if (box.hidden) return; box.hidden = true; shown = null; closed?.(); },
  };
  return api;
}

// An agent's card (M17): who it is and what is recorded of it right now, where it works and lives,
// what it wears, and under that the lines of its record (records.mjs), which arrive a moment later.
// The card shows records; it changes none. "HR file" opens the app's own HR screen.
export function personCard(doc, { go, file, closed }) {
  const el = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  // Classes of its own: the building card is found by `.city-card`, and a name has to mean one thing.
  const box = el('div', 'city-person');
  box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Agent'); box.hidden = true;
  const name = el('h3'), now = el('p', 'city-person-now'), where = el('p', 'city-person-where'), worn = el('p', 'city-person-where'), status = el('p', 'city-person-status'), list = el('dl', 'city-person-record'), row = el('div', 'city-person-row');
  status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
  const goButton = el('button', null, 'Go there'), fileButton = el('button', null, 'HR file'), close = el('button', null, 'Close');
  for (const b of [goButton, fileButton, close]) b.type = 'button';
  row.append(goButton, fileButton, close);
  box.append(name, now, where, worn, status, list, row);
  let shown = null;
  goButton.addEventListener('click', () => { const p = shown; api.close(); if (p) go(p); });
  fileButton.addEventListener('click', () => { const p = shown; api.close(); if (p) file?.(p); });
  close.addEventListener('click', () => api.close());
  box.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); api.close(); } });
  box.addEventListener('keyup', (e) => e.stopPropagation());
  const api = {
    element: box,
    get person() { return shown; },
    // p is one of peopleOf(...); about is { work, home, wears, canFile } in words.
    show(p, about) {
      shown = p;
      name.textContent = p.name + (p.profession ? ' · ' + p.profession : '');
      now.textContent = 'Now: ' + p.line; now.dataset.state = p.pose;
      where.textContent = about.work + ' ' + about.home;
      worn.textContent = about.wears;
      status.textContent = 'Reading the records…';
      list.replaceChildren(); list.hidden = true;
      fileButton.hidden = !about.canFile;
      box.dataset.agent = p.id; box.dataset.read = 'reading'; box.hidden = false;
      close.focus?.();
    },
    // record is recordOf(...), or null when the agent is no longer on staff.
    fill(p, record) {
      if (shown !== p) return;
      list.replaceChildren();
      for (const line of record?.lines ?? []) { const dt = el('dt', null, line.label), dd = el('dd', null, line.text); dd.dataset.key = line.key; list.append(dt, dd); }
      list.hidden = !record;
      status.textContent = !record ? 'This agent is no longer on staff.' : record.unread.length ? 'From the app\'s records. Not read: ' + record.unread.join(', ') + '.' : 'From the app\'s records, read just now.';
      box.dataset.read = record ? (record.unread.length ? 'partly' : 'read') : 'gone';
    },
    close() { if (box.hidden) return; box.hidden = true; shown = null; delete box.dataset.agent; closed?.(); },
  };
  return api;
}
