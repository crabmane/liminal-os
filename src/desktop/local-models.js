'use strict';
// The two Server Room actions about local models. `modelFit` only reads: the cards, the disk and
// Ollama on this computer's own loopback address; asked for 'cards', as the city does, it reads
// the cards and nothing else. `modelSpeed` runs one short fixed prompt on one
// installed model, after the person presses its button, and Stop All ends it.
const { fitModel } = require('../core/model-fit');
const { graphicsCards } = require('../core/graphics');
const GB = 1073741824;

function localModels({ os, fs, execFile, env, gpuInfo, ollama, folder, isPaused, isBusy, now = Date.now }) {
  let running = null;
  const disk = () => {
    try { const s = fs.statfsSync(folder()); return { freeGB: Math.round(s.bavail * s.bsize / GB * 10) / 10, totalGB: Math.round(s.blocks * s.bsize / GB * 10) / 10 }; }
    catch { return null; }
  };
  return {
    actions: {
      modelFit: async (only) => {
        const cards = await graphicsCards({ fs, execFile, platform: os.platform(), env, gpuInfo });
        if (only === 'cards') return { measuredAt: new Date(now()).toISOString(), cards };
        const out = { measuredAt: new Date(now()).toISOString(), cards, disk: disk(), models: [], loaded: [], problem: null };
        const machine = { totalMB: Math.round(os.totalmem() / 1048576), freeMB: Math.round(os.freemem() / 1048576) };
        try {
          const [models, loaded] = await Promise.all([ollama().catalog(), ollama().loaded()]);
          out.models = models.map(m => fitModel(m, machine, cards));
          out.loaded = loaded.map(m => ({ name: m.name, sizeMB: Math.round(m.size / 1048576), context: m.context,
            graphicsShare: m.graphics == null ? null : Math.round(m.graphics / m.size * 100) }));
        } catch (error) { out.problem = error.message; }
        return out;
      },
      modelSpeed: async (model, approved) => {
        if (approved !== true) throw Error('Press the model’s own button to run its speed check.');
        if (isPaused()) throw Error('Dispatch is stopped. Resume it before running a model.');
        if (running || isBusy()) throw Error('A local model is already working. Wait for it to finish.');
        const mine = running = new AbortController();
        try {
          const result = await ollama().speed({ model, signal: mine.signal });
          const held = (await ollama().loaded(mine.signal).catch(() => [])).find(m => m.name === model);
          return { ...result, measuredAt: new Date(now()).toISOString(), context: held?.context ?? null,
            graphicsShare: held?.graphics == null ? null : Math.round(held.graphics / held.size * 100) };
        } finally { if (running === mine) running = null; }
      },
    },
    stop() { running?.abort(); },
    get running() { return !!running; },
  };
}
module.exports = { localModels };
