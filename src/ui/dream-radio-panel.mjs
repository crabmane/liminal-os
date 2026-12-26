// Only a fixed, reviewed inline recording can be loaded, and only on Play.
// The factory is a test seam, not a renderer-visible file or URL API.
export function createDreamRadio(makeAudio = () => new Audio(), loadRecording = () => import('./dream-radio-recording.mjs'), beforePlay = () => {}) {
  let player = null, level = 25, state = 'Stopped', revision = 0;
  const listeners = new Set();
  const notify = () => { for (const listener of listeners) listener(); };
  const setState = value => { state = value; notify(); };
  const active = () => state === 'Starting' || state === 'Playing offline';
  const pauseIfInactive = audio => { if (audio && (audio !== player || !active())) audio.pause(); };
  const unavailable = () => {
    revision++;
    player?.pause();
    setState('Unavailable · recording could not be played');
  };
  function getPlayer(recording) {
    if (player) return player;
    player = makeAudio();
    player.preload = 'none';
    player.autoplay = false;
    player.loop = true;
    player.volume = level / 100;
    const audio = player;
    audio.addEventListener('error', () => {
      // A real media error belongs to this fixed element, not to a particular Play promise.
      // A queued event without a current MediaError cannot invalidate a later accepted play.
      if (audio !== player || !active()) { pauseIfInactive(audio); return; }
      if (audio.error) unavailable();
    });
    player.src = 'data:audio/wav;base64,' + recording;
    return player;
  }
  return {
    read: () => ({ level, state }),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async play() {
      if (state === 'Starting' || state === 'Playing offline') return;
      beforePlay();
      const token = ++revision;
      setState('Starting');
      let audio;
      try {
        const recording = await loadRecording();
        if (token !== revision) return;
        audio = getPlayer(recording.RECORDING);
        if (token !== revision) { pauseIfInactive(audio); return; }
        await audio.play();
        if (token !== revision) {
          pauseIfInactive(audio);
          return;
        }
        setState(audio.paused ? 'Paused' : 'Playing offline');
      } catch {
        if (token === revision) unavailable();
        else pauseIfInactive(audio);
      }
    },
    pause() {
      if (!['Starting','Playing offline'].includes(state)) return;
      revision++;
      player?.pause();
      setState('Paused');
    },
    stop() {
      revision++;
      if (player) {
        player.pause();
        // Seeking before the browser has decoded metadata may fail; playback stays stopped.
        try { player.currentTime = 0; } catch {}
      }
      setState('Stopped');
    },
    volume(value) {
      if (!Number.isFinite(value)) return;
      level = Math.max(0, Math.min(100, Math.round(value)));
      if (player) player.volume = level / 100;
      notify();
    },
  };
}

export function dreamRadioPanel({ node, button, text, row, open, registerCleanup, radio, isCurrent }) {
  const out = node('section', null, { 'aria-label': 'Dream Radio 88.7' });
  const current = () => {
    if (!out.isConnected || !isCurrent()) return false;
    for (let el=out;el;el=el.parentElement) if (el.inert || el.hasAttribute('inert')) return false;
    return true;
  };
  out.append(text('Fictional Bossa Nova dial. Skylight at 88.7 is an original offline instrumental loop, not a broadcast or account.', true));
  const status = node('p', '', { role: 'status', 'aria-live': 'polite' });
  const play = button('Play / resume', () => { if (current()) void radio.play(); });
  const pause = button('Pause', () => { if (current()) radio.pause(); });
  const stop = button('Stop', () => { if (current()) radio.stop(); });
  const level = node('input', null, { type: 'range', min: 0, max: 100, step: 1, 'aria-label': 'Station volume percentage' });
  level.addEventListener('input', () => { if (current()) radio.volume(Number(level.value)); });
  const draw = () => {
    const value = radio.read();
    status.textContent = value.state;
    level.value = value.level;
    play.disabled = ['Starting','Playing offline'].includes(value.state);
    pause.disabled = !['Starting','Playing offline'].includes(value.state);
    stop.disabled = value.state === 'Stopped';
  };
  out.append(status, row(play,pause,stop), text('Station volume',true), level,
    text('Audio continues while exploring. Return here to pause, stop or change volume.',true),
    button('Back to Station desktop', () => { if (current()) open('desktop'); }));
  draw();
  registerCleanup(radio.subscribe(draw));
  return out;
}
