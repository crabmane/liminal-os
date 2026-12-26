// Dream Radio lives in the renderer. Only files picked in this session are held,
// and only the current track gets a blob URL. Closing settings leaves it playing.
export const GENRES = Object.freeze([
  'Commercial Vaporwave', 'Mallsoft', 'Weatherwave', 'Synthwave', 'Eccojams',
  'Broken Transmission', 'Slushwave', 'Frutiger Aero', 'Dreampunk', 'Bossa Nova',
]);

export function createRadio(refresh, makeAudio = url => new Audio(url)) {
  const queues = new Map(GENRES.map(name => [name, { files: [], at: 0 }]));
  let genre = GENRES[0], volume = 35, current = null, state = 'Ready';
  const queue = () => queues.get(genre);
  function release() {
    const old = current;
    current = null;
    state = 'Ready';
    if (!old) return;
    old.audio.pause();
    old.audio.removeAttribute('src');
    old.audio.load();
    URL.revokeObjectURL(old.url);
  }
  function play() {
    const { files, at } = queue();
    if (!files.length) return;
    if (!current) {
      const url = URL.createObjectURL(files[at]);
      const audio = makeAudio(url);
      current = { url, audio };
      audio.volume = volume / 100;
      audio.onended = () => { if (current?.audio === audio) next(true); };
      audio.onerror = () => fail(audio);
      audio.onplaying = () => {
        if (current?.audio === audio && !audio.paused) { state = 'Playing'; refresh(); }
      };
    }
    const { audio } = current;
    state = 'Loading';
    refresh();
    audio.play().catch(() => {
      if (current?.audio === audio && state === 'Loading') fail(audio);
    });
  }
  function fail(audio) {
    if (current?.audio !== audio) return;
    release();
    state = 'Playback failed. Try another file';
    refresh();
  }
  function next(resume = active()) {
    const q = queue();
    if (!q.files.length) return;
    release();
    q.at = (q.at + 1) % q.files.length;
    if (resume) play();
    else refresh();
  }
  const active = () => state === 'Playing' || state === 'Loading';
  return {
    snapshot() {
      const { files, at } = queue();
      return { genre, volume, state, active: active(), count: files.length, at, name: files[at]?.name };
    },
    tune(name) {
      if (!queues.has(name) || name === genre) return;
      release();
      genre = name;
      refresh();
    },
    add(files) {
      for (const file of files) {
        if (file instanceof File && file.size && file.type.startsWith('audio/')) queue().files.push(file);
      }
      refresh();
    },
    toggle() {
      if (!active()) return play();
      state = 'Paused';
      current.audio.pause();
      refresh();
    },
    next: () => next(),
    setVolume(value) {
      if (!Number.isFinite(value) || value < 0 || value > 100) return;
      volume = value;
      if (current) current.audio.volume = value / 100;
      refresh();
    },
    clear() {
      release();
      queues.set(genre, { files: [], at: 0 });
      refresh();
    },
  };
}

// Settings may build a candidate panel then discard it to preserve focus.
// Keep the mounted view and the newest candidate in sync.
const views = new Map();
const radio = createRadio(() => {
  for (const [panel, draw] of views) if (panel.isConnected) draw();
});

export function radioPanel({ node, button, row, text }) {
  for (const panel of views.keys()) if (!panel.isConnected) views.delete(panel);
  const panel = node('fieldset', null, { 'data-setting': 'radio' });
  const genre = node('select', null, { id: 'radio-genre' });
  for (const name of GENRES) genre.append(node('option', name, { value: name }));
  genre.addEventListener('change', () => radio.tune(genre.value));
  const picker = node('input', null, { type: 'file', accept: 'audio/*', multiple: true, hidden: true });
  const add = button('Add music', () => picker.click());
  picker.addEventListener('change', () => {
    const before = radio.snapshot().count;
    radio.add(picker.files);
    picker.value = '';
    if (radio.snapshot().count === before) status.textContent = 'Choose a nonempty audio file.';
  });
  const status = node('p', null, { role: 'status', class: 'readout' });
  const play = button('Play', radio.toggle, true);
  const next = button('Next', radio.next);
  const clear = button('Clear station', radio.clear);
  const volume = node('input', null, { id: 'radio-volume', type: 'range', min: 0, max: 100 });
  volume.addEventListener('input', () => radio.setVolume(Number(volume.value)));
  panel.append(node('legend', 'Dream Radio'),
    text('Choose a genre and add your local tracks. Each station loops until paused. Playlists clear when you quit.', true),
    row(node('label', 'Genre', { for: genre.id }), genre, add, picker), status,
    row(play, next, clear), row(node('label', 'Radio volume', { for: volume.id }), volume));
  function draw() {
    const s = radio.snapshot();
    if (genre.value !== s.genre) genre.children[GENRES.indexOf(s.genre)].selected = true;
    volume.value = String(s.volume);
    play.textContent = s.active ? 'Pause' : 'Play';
    play.disabled = clear.disabled = !s.count;
    next.disabled = s.count < 2;
    status.textContent = s.count
      ? `${s.state} · ${s.at + 1}/${s.count} · ${s.name}`
      : `${s.genre} · No tracks yet`;
  }
  views.set(panel, draw);
  draw();
  return panel;
}
