// Control panel: how this PC looks. Every choice is saved at once.
import { PAPERS, ACCENTS, DEFAULT_DESK } from '../../../core/home/room.mjs';

function start(win) {
  const { el, button, host } = win;
  const desk = () => ({ ...DEFAULT_DESK, ...host.state()?.desk });
  let closed = false;
  const root = el('div', null, { class: 'pc-form pc-scroll' });
  const field = (label, control) => { const l = el('label', null, { class: 'pc-field' }); l.append(el('span', label), control); return l; };

  const name = el('input', null, { type: 'text', maxlength: '16', 'data-first': true });
  const paper = el('select', null);
  for (const p of PAPERS) paper.append(el('option', p.name, { value: p.id }));
  const colours = el('div', null, { class: 'pc-row', role: 'group', 'aria-label': 'Colour' });
  const swatches = ACCENTS.map((a) => {
    const b = button(null, () => void save({ accent: a.id }), { class: 'pc-swatch', 'data-accent': a.id });
    const chip = el('span', null, { class: 'pc-chip', 'aria-hidden': 'true' });
    if (chip.style) chip.style.background = a.hex;
    b.append(chip, el('span', a.name));
    colours.append(b);
    return [a.id, b];
  });
  const scan = el('input', null, { type: 'checkbox' });
  const forget = button('Forget the wallpaper picture', () => void save({ picture: null }));
  const colourField = el('div', null, { class: 'pc-field' });
  colourField.append(el('span', 'Colour'), colours);
  const row = el('div', null, { class: 'pc-row' });
  row.append(button('Tidy icons', () => void save({ icons: {} }, 'Icons tidied.')), forget);
  root.append(field('Name of this PC', name), field('Wallpaper', paper), colourField, field('Screen lines', scan), row);
  win.body.append(root);

  function fill() {
    const d = desk();
    if (name.ownerDocument.activeElement !== name) name.value = d.name;
    for (const o of paper.options ?? paper.querySelectorAll('option')) o.selected = o.value === d.paper;
    for (const [id, b] of swatches) b.setAttribute('aria-pressed', String(id === d.accent));
    scan.checked = d.scan;
    forget.disabled = !d.picture;
  }
  async function save(change, done = 'Saved.') {
    try {
      const next = await host.call('homeDesk', change);
      host.changed({ desk: next });
      if (!closed) { win.say(done); fill(); }
    } catch (e) {
      if (!closed) win.say(String(e.message ?? e), true);
    }
  }
  name.addEventListener('change', () => void save({ name: name.value }));
  // A wallpaper chosen here is shown, so a picture that was in its place goes.
  paper.addEventListener('change', () => void save({ paper: paper.value, picture: null }));
  scan.addEventListener('change', () => void save({ scan: !!scan.checked }));
  fill();
  return { refresh: fill, close: () => { closed = true; } };
}

export const app = {
  id: 'control', name: 'Control panel', about: 'Name, wallpaper, colour and screen lines.', size: [440, 360], start,
  icon: [
    '................', '.00000000000000.', '.04444444444440.', '.04440004444440.', '.0222050222ee20.', '.04440504444440.', '.04440004444440.', '.04444444440040.',
    '.0222222222050..', '.04444444440500.', '.04444444440040.', '.04400044444440.', '.02205022222220.', '.04400044444440.', '.00000000000000.', '................',
  ].map((r) => r.padEnd(16, '.')).join(''),
};
