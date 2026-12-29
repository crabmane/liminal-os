'use strict';
// Watches the app's own memory from one sample a minute, three hours kept. "Rising" needs both a
// ratio and an amount, so a small app that doubles, or a large one that wobbles, is not called a leak.
const KEEP = 180, NEEDED = 60, SPAN = 20, MB = 300;
const median = (list) => { const s = [...list].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

function leakWatch() {
  const samples = [];
  return {
    add({ at, appMB, processes, openHandles }) {
      if (!Number.isFinite(appMB)) return;
      samples.push({ at, appMB, processes, openHandles });
      if (samples.length > KEEP) samples.shift();
    },
    samples: () => [...samples],
    verdict() {
      if (samples.length < NEEDED) return { state: 'collecting', line: `Not enough readings yet (${samples.length} of ${NEEDED}, one a minute).` };
      const first = median(samples.slice(0, SPAN).map((s) => s.appMB)), last = median(samples.slice(-SPAN).map((s) => s.appMB));
      const rising = last > first * 1.5 && last - first > MB;
      return { state: rising ? 'rising' : 'steady',
        line: rising ? `The app’s memory has grown from ${Math.round(first)} MB to ${Math.round(last)} MB.` : `The app’s memory is about ${Math.round(last)} MB and not rising.` };
    },
  };
}
module.exports = { leakWatch, KEEP };
