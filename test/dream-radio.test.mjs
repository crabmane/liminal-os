import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveObjectURL } from 'node:buffer';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';
import { createRadio, GENRES, radioPanel } from '../src/ui/dream-radio.mjs';
import { directory, matches } from '../src/ui/station-finder.mjs';

function fixture() {
  const players = [];
  const radio = createRadio(() => {}, url => {
    const audio = {
      url, paused: true,
      async play() { this.paused = false; this.onplaying(); },
      pause() { this.paused = true; },
      removeAttribute(name) { assert.equal(name, 'src'); },
      load() {},
    };
    players.push(audio);
    return audio;
  });
  return { radio, players };
}
const track = name => new File(['test'], name, { type: 'audio/wav' });

test('Station Finder locates Dream Radio by every listed genre', () => {
  assert.deepEqual(GENRES, [
    'Commercial Vaporwave', 'Mallsoft', 'Weatherwave', 'Synthwave', 'Eccojams',
    'Broken Transmission', 'Slushwave', 'Frutiger Aero', 'Dreampunk', 'Bossa Nova',
  ]);
  const entries = directory({ from: 'nexus' });
  for (const q of ['Dream Radio', ...GENRES]) assert.equal(matches(entries, q)[0].id, 'settings');
});

test('only explicit play starts a station and tuning keeps queues separate', () => {
  const { radio, players } = fixture();
  radio.add([new File(['text'], 'song.txt'), new File([], 'empty', { type: 'audio/wav' })]);
  assert.equal(radio.snapshot().count, 0);
  for (const genre of GENRES) {
    radio.tune(genre);
    radio.add([track(genre)]);
  }
  assert.equal(players.length, 0);
  for (const genre of GENRES) {
    radio.tune(genre);
    assert.equal(radio.snapshot().name, genre);
    assert.equal(radio.snapshot().count, 1);
    assert.equal(radio.snapshot().active, false);
  }
  radio.toggle();
  const first = players[0];
  assert.ok(resolveObjectURL(first.url));
  radio.tune('Mallsoft');
  assert.equal(first.paused, true);
  assert.equal(resolveObjectURL(first.url), undefined);
  radio.toggle();
  first.onended();
  first.onerror();
  assert.equal(players.length, 2);
  assert.equal(radio.snapshot().state, 'Playing');
  radio.clear();
  assert.equal(radio.snapshot().count, 0);
  assert.equal(resolveObjectURL(players[1].url), undefined);
});

test('volume, pause, wraparound, invalid files and manual retry', () => {
  const { radio, players } = fixture();
  radio.add([track('one'), track('two')]);
  radio.toggle();
  radio.setVolume(23);
  assert.equal(players[0].volume, 0.23);
  radio.toggle();
  assert.equal(players[0].paused, true);
  radio.toggle();
  assert.equal(players.length, 1);
  players[0].onended();
  assert.equal(radio.snapshot().name, 'two');
  assert.equal(players[1].volume, 0.23);
  radio.next();
  assert.equal(radio.snapshot().name, 'one');
  players[2].onerror();
  assert.equal(radio.snapshot().active, false);
  assert.match(radio.snapshot().state, /failed/);
  radio.next();
  assert.equal(players.length, 3);
  radio.toggle();
  assert.equal(radio.snapshot().name, 'two');
  radio.clear();
});

test('settings can close and reopen during playback without losing the tuned station', t => {
  keepGlobals(t, 'Audio');
  let player;
  globalThis.Audio = class {
    constructor() { player = this; }
    async play() { this.paused = false; this.onplaying(); }
    pause() { this.paused = true; }
    removeAttribute() {}
    load() {}
  };
  const { document, Event } = parseHTML('<html><body></body></html>');
  const node = (tag, label, attrs = {}) => {
    const el = document.createElement(tag);
    if (label != null) el.textContent = label;
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
    return el;
  };
  const mount = () => document.body.replaceChildren(radioPanel({
    node, text: value => node('p', value),
    row(...items) { const el = node('div'); el.append(...items); return el; },
    button(label, click) { const el = node('button', label); el.addEventListener('click', click); return el; },
  }));
  mount();
  const find = selector => document.querySelector(selector);
  const action = name => [...document.querySelectorAll('button')].find(b => b.textContent === name);
  assert.equal(action('Play').disabled, true);
  const select = find('#radio-genre');
  select.querySelector('[value="Mallsoft"]').selected = true;
  select.dispatchEvent(new Event('change'));
  const files = find('[type=file]');
  files.files = [track('atrium.wav'), track('plaza.wav')];
  files.dispatchEvent(new Event('change'));
  action('Play').click();
  assert.match(find('[role=status]').textContent, /Playing · 1\/2 · atrium.wav/);
  radioPanel({ node, text: s => node('p', s), row: () => node('div'), button: s => node('button', s) });
  action('Pause').click();
  assert.equal(player.paused, true);
  action('Play').click();
  document.body.replaceChildren();
  player.onended();
  mount();
  assert.equal(find('#radio-genre').value, 'Mallsoft');
  assert.match(find('[role=status]').textContent, /Playing · 2\/2 · plaza.wav/);
  action('Clear station').click();
  assert.equal(player.paused, true);
  assert.equal(action('Play').disabled, true);
});
