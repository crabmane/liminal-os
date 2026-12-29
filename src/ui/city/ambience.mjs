// The city's ambient sound: air, wind, rain and the hum of a room, made here from noise and plain
// tones (Web Audio). No sound file, nothing fetched, nothing recorded. It plays only while the
// city view is open, sound is on in Comfort and display and "Ambient city sound" is on in City
// controls; with either off, no audio context is ever created.
export const LAYERS = Object.freeze(['air', 'wind', 'rain', 'hum']);
export const CUES = Object.freeze(['horn', 'wings']);
// How loud each layer is for where the walker is, what the sky does and the hour. Pure, so it is tested.
export function levels({ where = 'street', sky = null, night = 0 } = {}) {
  const out = { air: 0, wind: 0, rain: 0, hum: 0 }, outside = where === 'street' || where === 'roof';
  const rain = sky?.fall === 'rain' ? sky.strength : 0, wind = Math.min(1, Math.abs(sky?.wind ?? 0) / 20);
  out.air = where === 'roof' ? 0.07 : where === 'street' ? 0.045 + 0.01 * night : 0.012;
  out.wind = outside ? (0.02 + 0.06 * wind) * (where === 'roof' ? 1.6 : 1) : 0;
  out.rain = outside ? 0.14 * rain : where === 'room' ? 0.03 * rain : 0;
  out.hum = where === 'under' || where === 'platform' ? 0.03 : where === 'room' || where === 'passage' ? 0.018 : 0.004 * night;
  return out;
}
export function createAmbience(win = globalThis) {
  let ctx = null, master = null, gains = null, noiseBuffer = null, state = 'off';
  function build() {
    const Ctx = win.AudioContext || win.webkitAudioContext;
    if (!Ctx) { state = 'unavailable'; return false; }
    ctx = new Ctx(); master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
    const seconds = 2, buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate), data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) { const white = Math.random() * 2 - 1; last = (last + 0.02 * white) / 1.02; data[i] = white * 0.5 + last * 3.5; }
    noiseBuffer = buffer;
    const noise = (type, frequency) => { const src = ctx.createBufferSource(); src.buffer = buffer; src.loop = true; const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = frequency; const g = ctx.createGain(); g.gain.value = 0; src.connect(f); f.connect(g); g.connect(master); src.start?.(); return g; };
    const tone = () => { const g = ctx.createGain(); g.gain.value = 0; for (const [hz, kind] of [[50, 'sine'], [100, 'triangle']]) { const o = ctx.createOscillator(); o.type = kind; o.frequency.value = hz; o.connect(g); o.start?.(); } g.connect(master); return g; };
    gains = { air: noise('lowpass', 420), wind: noise('bandpass', 300), rain: noise('highpass', 2200), hum: tone() };
    return true;
  }
  // A short sound of something that just happened: a car's horn, or pigeons going up. Only while the
  // ambient sound is on; it goes through the same volume.
  function cue(kind) {
    if (state !== 'on' || !ctx || !CUES.includes(kind)) return false;
    const g = ctx.createGain(), t = ctx.currentTime ?? 0; g.gain.value = 0; g.connect(master);
    const ramp = (points) => { for (const [at, v] of points) g.gain.linearRampToValueAtTime?.(v, t + at); };
    if (kind === 'horn') {
      for (const hz of [392, 494]) { const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = hz; o.connect(g); o.start?.(t); o.stop?.(t + 0.45); }
      ramp([[0.02, 0.09], [0.16, 0.09], [0.19, 0], [0.24, 0.09], [0.4, 0.09], [0.44, 0]]);
    } else {
      const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(); src.buffer = noiseBuffer; f.type = 'bandpass'; f.frequency.value = 900; src.connect(f); f.connect(g); src.start?.(t); src.stop?.(t + 1.2);
      ramp(Array.from({ length: 18 }, (_, i) => [0.03 + i * 0.06, i % 2 ? 0 : 0.12 * (1 - i / 18)]));
    }
    return true;
  }
  return {
    cue,
    get state() { return state; },
    // on: sound is wanted now; volume 0 to 100; the rest says what to play.
    update({ on, volume = 50, where, sky, night } = {}) {
      if (!on || !(volume > 0)) { if (ctx) { master.gain.value = 0; ctx.suspend?.(); } if (state !== 'unavailable') state = 'off'; return state; }
      if (!ctx && !build()) return state;
      ctx.resume?.();
      const want = levels({ where, sky, night });
      for (const name of LAYERS) gains[name].gain.value = want[name];
      master.gain.value = Math.min(1, volume / 100);
      state = 'on';
      return state;
    },
    stop() { if (ctx) { master.gain.value = 0; ctx.suspend?.(); } if (state !== 'unavailable') state = 'off'; },
  };
}
