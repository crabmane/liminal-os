// City Hall's conventional screen: the whole city as a list. Every building that opens an app has
// a button here, so nothing in the city needs walking to reach. Also the way into the 3D view.
import { DISTRICTS, directory, opensOf, typeOf, validEdits } from '../../core/city/index.mjs';
import { closedReason } from './view.mjs';
import { citySettings } from './settings.mjs';
import { cityBuild } from './build.mjs';
import { normalizePrefs } from '../../core/city/index.mjs';

let toolsOpen = false;

export async function cityPanel({ call, act, say, node, button, row, text, box, openApp, city, hasPanel, finder, goRoom }) {
  const out = node('div', null, { class: 'city-panel' });
  let s;
  try { s = await call('cityState'); }
  catch (e) {
    // The saved city cannot be read. City Hall still opens, says so in the store's own words, and
    // offers the one way back that cannot fail: the city from its seed. The unreadable copy is kept.
    const again = button('Start the city again from its seed', () => act(async () => {
      await call('cityReset'); await city.refresh?.();
      say('The city starts again from its seed. The unreadable copy is kept in this world\'s file.');
    }), true);
    out.append(text(e.message, true), row(again), text('Starting again keeps the unreadable copy in this world\'s file and changes nothing else in this world. A backup of this world made before the damage still holds the city as it was.', true));
    return out;
  }
  const all = directory(s.seed, validEdits(s.edits));
  out.append(text('The Infinite City is the same app laid out as streets. Every building that opens something is listed here, so you never have to walk to reach a tool.', true));
  const enter = button(city.active() ? 'Return to the city view' : 'Enter the city', () => { void city.open(); }, true);
  enter.id = 'city-enter';
  const acts = [enter];
  if (city.active()) acts.push(button('Close the city view', () => { city.close(); say('City view closed.'); }));
  if (s.canUndo) acts.push(button('Undo last city change', () => act(async () => { await call('cityUndo'); await city.refresh(); say('Last city change undone.'); })));
  out.append(row(...acts));
  const furnished = Object.keys(s.edits?.rooms ?? {}).length;
  out.append(text(`Seed “${s.seed}” · ${all.length} named buildings · ${s.counts.placed} placed, ${s.counts.changed} changed, ${s.counts.removed} removed by you${furnished ? `, ${furnished} ${furnished === 1 ? 'room' : 'rooms'} furnished` : ''}. Blocks come back from the seed; only your changes are saved.`, true));

  // The agent tracker: every agent on staff, what is recorded of it, and where it is in the city.
  await city.readLive?.();
  const staff = city.people?.() ?? [];
  const tracker = box(node('h3', 'People'), text(staff.length ? 'Every agent on staff, from recorded state. An idle agent is shown idle; nobody here is made up. Passers-by in the street are scenery and are not listed.' : 'No agent is on staff in this world, so the city has no people of its own. Passers-by in the street are scenery.', true));
  tracker.classList?.add('city-people');
  if (staff.length) {
    const list = node('ul', null, { class: 'city-staff' });
    for (const p of staff) {
      const where = all.find((b) => b.id === p.place.buildingId), li = node('li');
      li.dataset.agent = p.id; li.dataset.pose = p.pose;
      li.append(node('strong', p.name), node('span', ' · ' + p.line.slice(p.name.length + 2) + ' ' + (p.place.space === 'room' ? 'Inside ' : 'By the door of ') + (where?.name ?? 'its workplace') + '.'));
      const goes = [];
      if (where) { const go = button('Go there', () => { void city.open().then(() => city.goToPerson(p.id)); }); go.setAttribute('aria-label', 'Go to ' + p.name + ' in the city'); goes.push(go); }
      if (city.aboutPerson) { const card = button('About', () => { void city.open().then(() => city.aboutPerson(p.id)); }); card.setAttribute('aria-label', 'About ' + p.name + ': its record'); goes.push(card); }
      if (goes.length) li.append(row(...goes));
      list.append(li);
    }
    tracker.append(list);
  }
  out.append(tracker);
  // The city at work: every scene that is on, as a sentence, with the way there. The same sentences
  // are on the buildings' cards; nobody has to walk the streets to learn what is going on.
  const atWork = city.atWork?.() ?? [];
  const work = box(node('h3', 'At work now'), text(atWork.length ? 'What the app recorded, as the city shows it: a lit sign over a door stands for one of these lines. Nothing here is made up, and a sign goes dark when the record no longer says so.' : 'No scene is on: no two agents on one project, no open task, no failed task in the last day, no memory kept and no token use recorded.', true));
  work.classList?.add('city-work');
  if (atWork.length) {
    const list = node('ul', null, { class: 'city-scenes' });
    for (const s of atWork) {
      const where = all.find((b) => b.id === s.id), li = node('li');
      li.dataset.scene = s.id; // not data-building: the directory below has one row per building under that name
      li.append(node('strong', s.name), node('span', ' · ' + s.lines.join(' ')));
      if (where) { const go = button('Go there', () => { void city.open().then(() => city.goTo(where)); }); go.setAttribute('aria-label', 'Go to ' + s.name + ' in the city'); li.append(row(go)); }
      list.append(li);
    }
    work.append(list);
  }
  // The one game: reached from here as well as from its cabinet in the Arcade.
  if (city.playGame) out.append(box(node('h3', 'A game'), text('Lamp Round stands in the Arcade of the Entertainment District. It is a game and nothing else: it reads and changes nothing in this app, and keeps no score.', true),
    row(button('Play Lamp Round', () => { void city.open().then(() => city.playGame()); }))));
  const shown = city.overlay?.();
  if (shown) work.append(text(`Map overlay: ${shown.title}. ` + shown.legend.map((e) => e.label).join('; ') + '.', true));
  out.append(work);
  // The building tools: place, change, landscape, theme, layouts.
  const tools = node('details', null, { class: 'city-tools' }), summary = node('summary', 'Build and arrange the city');
  // The section stays open across a change: every tool redraws the panel, and an owner arranging a block presses several.
  if (toolsOpen) tools.setAttribute('open', '');
  tools.addEventListener('toggle', () => { toolsOpen = tools.open === true || tools.hasAttribute('open'); });
  let models = [];
  try { models = await call('cityModels'); } catch { /* an older main process has no models */ }
  tools.append(summary, cityBuild({ call, act, say, node, button, row, text, box, city }, { state: { ...s, edits: validEdits(s.edits) }, all, staff, models: Array.isArray(models) ? models : [] }));
  out.append(tools);

  const filter = node('input', null, { type: 'search', id: 'city-filter', 'aria-label': 'Filter the city directory', placeholder: 'Filter buildings…', maxlength: '60', autocomplete: 'off', spellcheck: 'false' });
  const count = node('p', null, { class: 'muted', role: 'status', 'aria-live': 'polite' });
  out.append(filter, count);
  const rows = [];
  const use = (b) => {
    const opens = opensOf(b);
    if (opens.panel) openApp(opens.panel, opens.arg ?? null);
    else if (opens.action === 'finder') finder();
    else if (opens.action === 'room') goRoom(opens.arg);
    else { void city.open().then(() => city.openBuilding(b)); }
  };
  for (const d of DISTRICTS) {
    const section = box(node('h3', d.n + ' ' + d.name), text(d.blurb, true)), list = node('ul', null, { class: 'city-directory' });
    const mine = all.filter((b) => b.districtId === d.id);
    for (const b of mine) {
      const type = typeOf(b.type), why = closedReason(b, hasPanel), li = node('li');
      li.dataset.building = b.id;
      li.append(node('strong', b.name), node('span', ' · ' + (why ?? type?.about ?? ''), { class: why ? 'muted' : null }));
      const buttons = [];
      if (!why) { const go = button('Open', () => use(b)); go.setAttribute('aria-label', 'Open ' + b.name); buttons.push(go); }
      const walk = button('Go there', () => { void city.open().then(() => city.goTo(b)); });
      walk.setAttribute('aria-label', 'Go to ' + b.name + ' in the city');
      buttons.push(walk);
      li.append(row(...buttons));
      list.append(li);
      rows.push({ li, section, hay: (b.name + ' ' + (type?.about ?? '') + ' ' + d.name).toLowerCase() });
    }
    section.append(list);
    out.append(section);
  }
  const apply = () => {
    const q = filter.value.trim().toLowerCase();
    let shown = 0;
    for (const r of rows) { r.li.hidden = !!q && !r.hay.includes(q); if (!r.li.hidden) shown++; }
    for (const section of new Set(rows.map((r) => r.section))) section.hidden = !rows.some((r) => r.section === section && !r.li.hidden);
    count.textContent = q ? shown + (shown === 1 ? ' building matches.' : ' buildings match.') : '';
  };
  filter.addEventListener('input', apply);
  let prefs = normalizePrefs();
  try { prefs = normalizePrefs(await call('cityPrefsGet')); } catch { /* the defaults are shown */ }
  out.append(citySettings({ node, button, row, text, box, say, city }, prefs));
  return out;
}
