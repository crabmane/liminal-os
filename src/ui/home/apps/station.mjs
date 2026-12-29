// Your station: the app's own panels, as icons. Pressing one leaves the PC for that panel.
import { DESKTOP_GROUPS } from '../../desktop-panel.mjs';

function start(win) {
  const { el, button, host } = win;
  const root = el('div', null, { class: 'pc-station pc-scroll' });
  root.append(el('p', 'These are the real panels of your station. Opening one stands you up from the PC.', { class: 'pc-muted' }));
  for (const group of DESKTOP_GROUPS) {
    const entries = group.entries.filter((e) => host.hasPanel(e.id));
    if (!entries.length) continue;
    const grid = el('div', null, { class: 'pc-cards' });
    for (const e of entries) {
      const b = button(null, () => host.open(e.id), { class: 'pc-card', 'data-panel': e.id });
      const text = el('span', null, { class: 'pc-grow' });
      text.append(el('strong', e.label), el('span', e.description));
      b.append(el('span', e.code, { class: 'pc-code', 'aria-hidden': 'true' }), text);
      grid.append(b);
    }
    root.append(el('h3', group.name), grid);
  }
  win.body.append(root);
  return {};
}

export const app = {
  id: 'station', name: 'Your station', about: 'The panels of your station.', size: [560, 420], start,
  icon: [
    '................', '.......00.......', '..0...0ee0...0..', '.0m0..0ee0..0m0.', '0m0....00....0m0', '.0m0..0440..0m0.', '..0...0440...0..', '......0440......',
    '.....044440.....', '.....040040.....', '....04400440....', '....04044040....', '...0440000440...', '...0400000040...', '..000000000000..', '................',
  ].join(''),
};
