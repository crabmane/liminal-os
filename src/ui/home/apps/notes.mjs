// Notes: a list and a page. A note saves itself shortly after the typing stops and when the window
// closes; what could not be saved is kept for the next time the program is opened.
import { nameAll, heardAs } from '../../names.mjs';
import { LIMITS } from '../../../core/home/room.mjs';

const UNTITLED = 'Untitled note';
const unsaved = new Map(); // world/id -> { title, text }

function start(win, arg) {
  const { el, button, host } = win;
  let notes = host.state()?.notes ?? [], doc = null, timer = null, closed = false, armed = false;
  const k = (id) => win.world + '/' + (id ?? 'new');

  const root = el('div', null, { class: 'pc-split' });
  const side = el('div', null, { class: 'pc-side' });
  const main = el('div', null, { class: 'pc-main' });
  const list = el('div', null, { class: 'pc-list' });
  side.append(button('New note', () => { flush(); openNote(null); title.focus?.(); }, { class: 'pc-primary' }), list);
  const title = el('input', null, { type: 'text', 'aria-label': 'Title', placeholder: 'Title', maxlength: String(LIMITS.noteTitle) });
  const text = el('textarea', null, { 'aria-label': 'Note', placeholder: 'Write here. It saves by itself.', maxlength: String(LIMITS.noteText), class: 'pc-grow', 'data-first': true });
  const saved = el('span', '', { class: 'pc-muted pc-grow pc-saved', 'aria-live': 'polite' });
  const remove = button('Remove', () => void drop(), { class: 'pc-danger' });
  const foot = el('div', null, { class: 'pc-row' });
  foot.append(saved, remove);
  main.append(title, text, foot);
  root.append(side, main);
  win.body.append(root);

  function drawList() {
    // Notes may share a title; such a row is heard with its note's own id.
    const titles = nameAll(notes);
    const rows = notes.map((n) => {
      const b = button(n.title, () => { if (n.id !== doc.id) { flush(); openNote(n.id); } }, { class: 'pc-contact', 'data-note': n.id, 'aria-pressed': String(n.id === doc?.id) });
      return titles.get(n.id) === n.title ? b : heardAs(b, titles.get(n.id));
    });
    const had = list.contains(win.doc.activeElement) ? win.doc.activeElement.getAttribute('data-note') : null;
    list.replaceChildren(...rows);
    if (had) (rows.find((b) => b.getAttribute('data-note') === had) ?? text).focus?.();
    if (!rows.length) list.append(el('p', 'No notes yet.', { class: 'pc-muted' }));
  }
  function openNote(id) {
    const n = notes.find((x) => x.id === id), kept = unsaved.get(k(n?.id));
    doc = { id: n?.id ?? null, title: kept?.title ?? n?.title ?? '', text: kept?.text ?? n?.text ?? '', version: kept ? 1 : 0, saved: 0, chain: Promise.resolve() };
    title.value = doc.title; text.value = doc.text; armed = false; remove.textContent = 'Remove';
    saved.textContent = kept ? 'Not saved yet' : doc.id ? 'Saved' : '';
    win.title(doc.title); win.say(''); drawList();
    if (kept) later();
  }
  function later() { clearTimeout(timer); timer = setTimeout(flush, 800); timer?.unref?.(); }
  function typed() {
    doc.title = title.value; doc.text = text.value; doc.version++;
    armed = false; remove.textContent = 'Remove';
    saved.textContent = 'Not saved yet'; win.title(doc.title);
    later();
  }
  title.addEventListener('input', typed);
  text.addEventListener('input', typed);

  // Saves of one note follow each other, so a new note is never made twice.
  function flush() {
    clearTimeout(timer); timer = null;
    const d = doc;
    if (!d) return;
    d.chain = d.chain.then(async () => {
      const version = d.version;
      if (d.gone || version === d.saved || (!d.id && !d.title.trim() && !d.text.trim())) return;
      const draft = { title: d.title, text: d.text }, was = k(d.id);
      try {
        const r = await host.call('homeNoteSave', { ...(d.id ? { id: d.id } : {}), title: d.title.trim() || UNTITLED, text: d.text });
        d.id = r.id; d.saved = version; notes = r.notes;
        unsaved.delete(was);
        host.changed({ notes: r.notes });
        if (!closed && doc === d) { saved.textContent = d.version === version ? 'Saved' : 'Not saved yet'; win.say(''); }
        if (!closed) drawList();
      } catch (e) {
        unsaved.set(was, draft);
        if (!closed && doc === d) { saved.textContent = 'Not saved'; win.say(String(e.message ?? e), true); } else host.say(String(e.message ?? e));
      }
    });
  }
  async function drop() {
    if (!armed) { armed = true; remove.textContent = 'Press again to remove'; return; }
    const d = doc;
    clearTimeout(timer); timer = null;
    await d.chain;
    try {
      if (d.id) { const r = await host.call('homeNoteRemove', d.id); notes = r.notes; host.changed({ notes }); }
      d.gone = true; unsaved.delete(k(d.id));
      if (!closed) { openNote(notes[0]?.id ?? null); win.say('Removed.'); }
    } catch (e) { armed = false; remove.textContent = 'Remove'; if (!closed) win.say(String(e.message ?? e), true); }
  }

  openNote(notes.some((n) => n.id === arg) ? arg : unsaved.has(k(null)) ? null : (notes.find((n) => unsaved.has(k(n.id))) ?? notes[0])?.id ?? null);
  return {
    show: (id) => { if (id && id !== doc.id) { flush(); openNote(id); } },
    refresh: () => { if (closed) return; notes = host.state()?.notes ?? notes; drawList(); },
    close: () => { flush(); closed = true; },
  };
}

export const app = {
  id: 'notes', name: 'Notes', about: 'Write things down. They save by themselves.', size: [520, 380], start,
  icon: [
    '................', '..000000000000..', '..0eeeeeeeeee0..', '..0e0e0e0e0ee0..', '..055555555550..', '..055555555550..', '..052222222550..', '..055555555550..',
    '..052222225550..', '..055555555550..', '..052222222550..', '..055555555000..', '..0555555550e0..', '..055555555000..', '..00000000000...', '................',
  ].join(''),
};
