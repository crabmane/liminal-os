// Hypernet: a browser that only knows pages made inside the app, from what the host already holds.
// Nothing is fetched. The owner's notes are never read here.
import { INKS, DOTS } from '../../../core/home/room.mjs';

const HOME = 'hyper://home';
const ICON = [
  '................', '.....oooooo.....', '...ooqqhhqqoo...', '..oqqqhhhqqqqo..', '..oqqhhhhhqqqo..', '.oqqqhhhhqqqqqo.', '.oqqqqhhqqqhhqo.', '.oqqqqqqqqhhhho.',
  '.oqqqqqqqqhhhho.', '.oqhqqqqqqqhhqo.', '..ohhqqqqqqqqo..', '..oqhhqqqqqqqo..', 'ee.ooqqqqqqoo.ee', '.eeeeooooooeeee.', '....eeeeeeee....', '................'].join('');

// Dark page, readable words, bright links: each pair is above 4.5 to 1.
const SCHEMES = [['#14122b', '#f3ead6', '#8fc7f7', '#f2c14e'], ['#1f1226', '#f6e9f4', '#f4a8d8', '#7fe0b0'], ['#0f1f1c', '#e9f6ee', '#7fe0b0', '#e08ae6'],
  ['#251511', '#f9eadd', '#f2c14e', '#8fc7f7'], ['#10202b', '#e6f4f8', '#a4eae0', '#f4805a'], ['#1d1d12', '#f5f2d8', '#a5d46a', '#f48b6a']];
const hash = (text) => [...text].reduce((n, c) => Math.imul(n ^ c.codePointAt(0), 16777619) >>> 0, 2166136261);
const count = (v) => (Array.isArray(v) ? v.length : Number(v) || 0);
// A page name for each of the crew, from their label. Two alike get numbers.
function people(crew) {
  const seen = new Map();
  return (crew ?? []).map((who) => {
    const base = String(who.label).toLowerCase().trim().replace(/[\s/]+/g, '-') || 'someone', n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return { ...who, slug: n > 1 ? `${base}-${n}` : base };
  });
}
// What was typed, as an address: the front part may be left off.
function address(text) {
  const rest = String(text).trim().toLowerCase().replace(/^hyper:\/*/, '').replace(/\/+$/, '').replace(/\s+/g, '-');
  return `hyper://${rest || 'home'}`;
}

function start(win, arg) {
  const { host, el, button } = win;
  const past = [], ahead = [];
  let here = HOME;

  const root = el('div', null, { class: 'pc-hyper' });
  const tab = el('div', null, { class: 'hyper-tab' });
  const bar = el('form', null, { class: 'hyper-bar' });
  const back = button('Back', () => step(past, ahead));
  const forward = button('Forward', () => step(ahead, past));
  const home = button('Home', () => go(HOME));
  const field = el('input', null, { type: 'text', 'aria-label': 'Address', spellcheck: 'false', autocomplete: 'off' });
  bar.append(back, forward, home, field, el('button', 'Go', { type: 'submit' }));
  bar.addEventListener('submit', (e) => { e.preventDefault(); go(address(field.value)); });
  const view = el('div', null, { class: 'hyper-view', tabindex: '0' });
  const foot = el('div', 'No network: these pages are made on this computer', { class: 'hyper-status' });
  root.append(tab, bar, view, foot);
  win.body.appendChild(root);

  const link = (parent, text, to) => parent.appendChild(button(text, () => go(to), { class: 'hyper-link', 'data-to': to }));
  const add = (parent, tag, text, cls) => parent.appendChild(el(tag, text, cls ? { class: cls } : {}));
  const rule = (page) => add(page, 'div', null, 'hyper-rule');
  const links = (page, list) => { const row = add(page, 'div', null, 'hyper-links'); for (const [text, to] of list) link(row, text, to); };
  // A row of coloured squares that is the same on both sides, its own for each name.
  function banner(page, seed, colours) {
    const strip = add(page, 'div', null, 'hyper-banner');
    strip.setAttribute('aria-hidden', 'true');
    let n = hash(seed);
    const half = Array.from({ length: 36 }, () => { n = (Math.imul(n, 1103515245) + 12345) >>> 0; return (n >>> 16) % 5; });
    for (let y = 0; y < 3; y++) for (let x = 0; x < 24; x++) {
      const v = half[y * 12 + Math.min(x, 23 - x)];
      add(strip, 'i').style.background = v > 2 ? colours[v - 1] : 'transparent';
    }
  }

  const PAGES = {
    home(page) {
      const data = host.data();
      add(page, 'h1', 'Welcome to your station');
      add(page, 'p', 'This is the start page of your own little web.');
      links(page, [['The crew', 'hyper://crew'], ['My page', 'hyper://my-page'], ['Help', 'hyper://help']]);
      rule(page);
      add(page, 'h2', 'Station numbers');
      const nums = add(page, 'dl', null, 'hyper-numbers');
      for (const [label, value] of [['Crew', count(data.crew)], ['Projects', count(data.projects)], ['Receipts', count(data.receipts)], ['Jobs', count(data.jobs)]]) {
        const one = add(nums, 'div'); add(one, 'dt', label); add(one, 'dd', String(value));
      }
      add(page, 'div', 'Under construction', 'hyper-works');
      return 'Home';
    },
    crew(page) {
      const all = people(host.data().crew);
      add(page, 'h1', 'Everyone here');
      if (!all.length) add(page, 'p', 'Nobody is on the list yet.');
      const list = add(page, 'ul', null, 'hyper-people');
      for (const who of all) { const row = add(list, 'li'); link(row, who.label, `hyper://crew/${who.slug}`); add(row, 'span', who.role ?? ''); }
      return 'Crew';
    },
    person(page, who) {
      const colours = SCHEMES[hash(who.id ?? who.label) % SCHEMES.length];
      [page.style.background, page.style.color] = colours;
      page.style.setProperty?.('--link', colours[2]);
      banner(page, String(who.id ?? who.label), colours);
      add(page, 'h1', who.label);
      add(page, 'p', who.agent ? 'The homepage of an agent' : 'The homepage of a crew member');
      rule(page);
      const facts = add(page, 'dl', null, 'hyper-facts');
      const fact = (label, value, simulated) => {
        if (value === undefined || value === null || value === '') return;
        add(facts, 'dt', label);
        const dd = add(facts, 'dd', String(value));
        if (simulated) add(dd, 'small', ' simulation');
      };
      fact('Role', who.role);
      fact('Status', who.status);
      fact('Mood', who.mood, true);
      fact('Energy', who.energy, true);
      fact('Faction', who.faction, true);
      rule(page);
      links(page, [['All the crew', 'hyper://crew'], ['Home', HOME]]);
      return who.label;
    },
    'my-page'(page) {
      const { room, pictures = [] } = host.state() ?? {}, things = room?.things?.length ?? 0;
      add(page, 'h1', room?.name ?? 'My room');
      add(page, 'p', `${things} ${things === 1 ? 'thing stands' : 'things stand'} in this room.`);
      rule(page);
      add(page, 'h2', 'My pictures');
      const gallery = add(page, 'div', null, 'hyper-gallery');
      for (const p of pictures) {
        const card = add(gallery, 'figure'), c = card.appendChild(el('canvas', null, { width: p.side, height: p.side, role: 'img', 'aria-label': p.name }));
        const g = c.getContext?.('2d');
        if (g) [...p.dots].forEach((d, i) => { if (d === '.') return; g.fillStyle = INKS[DOTS.indexOf(d)]; g.fillRect(i % p.side, Math.floor(i / p.side), 1, 1); });
        add(card, 'figcaption', p.name);
      }
      if (!pictures.length) add(page, 'p', 'No pictures yet. Pixel Pad makes them.');
      rule(page);
      add(page, 'p', 'Notes are private and are not shown here.', 'hyper-small');
      return 'My page';
    },
    help(page) {
      add(page, 'h1', 'Help');
      add(page, 'h2', 'Keys of the PC and the room');
      const keys = add(page, 'dl', null, 'hyper-facts');
      for (const [key, does] of [['Escape', 'steps back'], ['Enter', 'sends what you typed, or goes to an address'], ['W A S D (WASD)', 'walks about the room']]) { add(keys, 'dt', key); add(keys, 'dd', does); }
      rule(page);
      links(page, [['Home', HOME]]);
      return 'Help';
    },
  };

  // Draws the page of the address we are on, from the data as it is now.
  function draw() {
    const held = win.doc.activeElement?.getAttribute?.('data-to'), top = view.scrollTop;
    view.textContent = '';
    const page = add(view, 'div', null, 'hyper-page');
    const path = here.slice('hyper://'.length);
    const who = path.startsWith('crew/') ? people(host.data().crew).find((p) => p.slug === path.slice(5)) : null;
    let title;
    if (who) title = PAGES.person(page, who);
    else if (path !== 'person' && Object.hasOwn(PAGES, path)) title = PAGES[path](page);
    else {
      title = 'Not found';
      add(page, 'h1', 'Lost in the wires');
      add(page, 'p', 'There is no page at that address. The pages here are all made on this computer.');
      links(page, [['Take me home', HOME], ['Help', 'hyper://help']]);
    }
    tab.textContent = title;
    win.title(title);
    back.toggleAttribute('disabled', !past.length);
    forward.toggleAttribute('disabled', !ahead.length);
    view.scrollTop = top;
    if (held) ([...view.querySelectorAll('[data-to]')].find((b) => b.getAttribute('data-to') === held) ?? view).focus?.({ preventScroll: true });
  }
  function arrive() {
    field.value = here;
    view.scrollTop = 0;
    draw();
    view.scrollTop = 0;
  }
  function go(to) {
    if (to !== here) { past.push(here); ahead.length = 0; here = to; }
    arrive();
  }
  function step(from, into) {
    if (!from.length) return;
    into.push(here);
    here = from.pop();
    arrive();
  }

  here = arg ? address(arg) : HOME;
  arrive();
  return { show(to) { if (to) go(address(to)); }, refresh: draw };
}

export const app = Object.freeze({ id: 'hypernet', name: 'Hypernet', about: 'Browse the pages this computer makes about your station.', size: [640, 480], icon: ICON, start });
