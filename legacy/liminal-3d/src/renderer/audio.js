// Ambient sound (spec §31), generated with Web Audio: no sound files. Layers fade smoothly between
// zones (no sudden or startling sounds); the hums are positioned at their lights, traffic far
// off to one side, so they move as you turn. Volume and mute come from kernel settings.

// Relative loudness of each layer per zone, before the master volume. Kept small on purpose.
const MIX = {
  'NITE MART — AISLES': { hum: 0.55, vent: 0.35, lamp: 0.05, traffic: 0.05, rain: 0.05 },
  'BACK ROOM': { hum: 0.12, vent: 0.15, lamp: 0.45, traffic: 0.03, rain: 0.08 },
  FORECOURT: { hum: 0.1, vent: 0, lamp: 0, traffic: 0.35, rain: 0.4 },
  'PROJECT ROW': { hum: 0.04, vent: 0, lamp: 0, traffic: 0.3, rain: 0.45 },
  'SERVICE CORRIDOR': { hum: 0.2, vent: 0.5, lamp: 0, traffic: 0.02, rain: 0.04 },
  OFFICE: { hum: 0.35, vent: 0.25, lamp: 0, traffic: 0.02, rain: 0.06 },
  WAREHOUSE: { hum: 0.12, vent: 0.2, lamp: 0, traffic: 0.06, rain: 0.3 }, // rain on the metal roof
  'PROJECT INTERIOR': { hum: 0.3, vent: 0.3, lamp: 0, traffic: 0, rain: 0.03 },
};
export const LAYERS = ['hum', 'vent', 'lamp', 'traffic', 'rain'];
const BASE = 0.12; // loudest a layer can get at 100 % volume

// rainScale: how hard it is raining at the chosen place (1 = the usual soft rain, 0 = dry).
export function mixFor(zone, { enabled, volume }, rainScale = 1) {
  const m = MIX[zone] ?? MIX.FORECOURT;
  const k = enabled ? BASE * Math.max(0, Math.min(100, volume)) / 100 : 0;
  return Object.fromEntries(LAYERS.map((l) => [l, (m[l] ?? 0) * k * (l === 'rain' ? rainScale : 1)]));
}

function noise(ac, seconds = 3, brown = false) {
  const buf = ac.createBuffer(1, ac.sampleRate * seconds, ac.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < d.length; i++) {
    const w = Math.random() * 2 - 1;
    d[i] = brown ? (last = (last + 0.02 * w) / 1.02) * 3.5 : w;
  }
  const src = ac.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  src.start();
  return src;
}

const filter = (ac, type, freq, q = 0.7) => { const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; return f; };

function panner(ac, [x, y, z], ref = 3) {
  const p = new PannerNode(ac, { panningModel: 'equalpower', distanceModel: 'inverse', refDistance: ref, rolloffFactor: 1, positionX: x, positionY: y, positionZ: z });
  return p;
}

export function createAmbience({ storeAt = [0, 3, -20], lampAt = [0, 2, -34], trafficAt = [-70, 1, 10] } = {}) {
  let ac = null, out = null;
  const gains = {};
  let settings = { enabled: true, volume: 50 };
  let rainScale = 1;
  let zone = 'FORECOURT', indoors = false;

  function build() {
    ac = new AudioContext();
    out = ac.createGain();
    out.connect(ac.destination);
    const layer = (name, node) => { const g = ac.createGain(); g.gain.value = 0; node.connect(g).connect(out); gains[name] = g; };

    // Fluorescent / electrical hum at the store's ceiling: mains 60 Hz plus a buzzy 120 Hz.
    const humMix = ac.createGain();
    const o1 = new OscillatorNode(ac, { type: 'sine', frequency: 60 }); o1.connect(humMix);
    const o2 = new OscillatorNode(ac, { type: 'sawtooth', frequency: 120 });
    const o2g = new GainNode(ac, { gain: 0.35 }); o2.connect(filter(ac, 'lowpass', 450)).connect(o2g).connect(humMix);
    o1.start(); o2.start();
    layer('hum', humMix.connect(panner(ac, storeAt, 4)));
    // The green-shaded lamp in the back room: a thinner, higher buzz.
    const o3 = new OscillatorNode(ac, { type: 'triangle', frequency: 240 }); o3.start();
    layer('lamp', o3.connect(filter(ac, 'lowpass', 600)).connect(panner(ac, lampAt, 1.5)));
    // Ventilation: soft broadband air.
    layer('vent', noise(ac).connect(filter(ac, 'bandpass', 500, 0.4)));
    // Distant traffic: low rumble that swells slowly, far off to one side.
    const traffic = noise(ac, 4, true).connect(filter(ac, 'lowpass', 260));
    const swell = ac.createGain(); swell.gain.value = 0.7;
    const lfo = new OscillatorNode(ac, { frequency: 0.045 }); const depth = new GainNode(ac, { gain: 0.3 });
    lfo.connect(depth).connect(swell.gain); lfo.start();
    layer('traffic', traffic.connect(swell).connect(panner(ac, trafficAt, 20)));
    // Soft rain: hiss, band-limited so it never gets sharp.
    layer('rain', noise(ac).connect(filter(ac, 'highpass', 900)).connect(filter(ac, 'lowpass', 5000)));
  }

  function apply() {
    if (!ac) return;
    const m = mixFor(zone, settings, rainScale);
    for (const l of LAYERS) gains[l].gain.setTargetAtTime(m[l], ac.currentTime, 0.8); // ~2 s fades
  }

  // Distant thunder: a low rumble that swells and fades over a few seconds, quieter indoors.
  function thunder(delay = 0) {
    if (!ac || !settings.enabled) return;
    const t = ac.currentTime + delay, len = 3 + Math.random() * 2;
    const src = noise(ac, len + 0.5, true);
    const g = ac.createGain();
    const peak = (indoors ? 0.18 : 0.35) * settings.volume / 100;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.15);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    src.connect(filter(ac, 'lowpass', indoors ? 120 : 220)).connect(g).connect(out);
    src.stop(t + len + 0.1);
  }

  // Short, quiet, filtered noise burst; tile indoors sounds brighter than wet asphalt outside.
  function footstep() {
    if (!ac || !settings.enabled) return;
    const t = ac.currentTime;
    const src = noise(ac, 0.2);
    const g = ac.createGain();
    const peak = 0.05 * settings.volume / 100;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    src.connect(filter(ac, 'lowpass', indoors ? 1400 : 700)).connect(g).connect(out);
    src.stop(t + 0.15);
  }

  return {
    // Must be called from a user gesture (browser autoplay rules).
    start() { if (!ac) { build(); apply(); } else if (ac.state === 'suspended') ac.resume(); },
    setSettings(s) { settings = { ...settings, ...s }; apply(); },
    setRain(scale) { if (scale !== rainScale) { rainScale = scale; apply(); } },
    thunder,
    // Called every frame with the camera position and heading.
    update(x, y, z, yaw, newZone) {
      if (!ac) return;
      const L = ac.listener;
      L.positionX.value = x; L.positionY.value = y; L.positionZ.value = z;
      L.forwardX.value = -Math.sin(yaw); L.forwardY.value = 0; L.forwardZ.value = -Math.cos(yaw);
      L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0;
      if (newZone !== zone) { zone = newZone; indoors = zone !== 'FORECOURT' && zone !== 'PROJECT ROW'; apply(); }
    },
    footstep,
    get running() { return !!ac; },
  };
}
