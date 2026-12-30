import { createRequire } from 'node:module';
const { layoutOf, fitModel } = createRequire(import.meta.url)('../../src/core/model-fit.js');
const GB = 1024 ** 3, llama = { 'general.architecture': 'llama', 'llama.block_count': 32, 'llama.attention.head_count': 32, 'llama.embedding_length': 4096, 'llama.context_length': 8192, 'llama.attention.head_count_kv': 8 };
const without = (k) => { const { [k]: _, ...rest } = llama; return rest; };
const model = (more) => ({ name: 'llama3:8b', size: 4 * GB, layout: layoutOf(llama), parameters: '8.0B', quantization: 'Q4_0', canChat: true, ...more }), box = (totalMB, freeMB) => ({ totalMB, freeMB }), card = (totalMB, usedMB) => ({ vendor: 'AMD', totalMB, usedMB });
export default {
  open: () => ({}),
  call(_, op, a) { if (op === 'layoutOf') return layoutOf(a[0]); if (op === 'fitModel') return fitModel(...a); throw Error('No such call ' + op); },
  cases: [
    { name: 'what a model says of itself', steps: [llama, ...Object.keys(llama).map(without), { ...llama, 'llama.attention.head_count_kv': null }, { ...llama, 'llama.attention.head_count_kv': [8, 8] }, { ...llama, 'llama.block_count': 1.5 }, { ...llama, 'llama.block_count': '32' }, { ...llama, 'llama.block_count': 0 }, { ...llama, 'llama.embedding_length': 4100 }, { ...llama, 'llama.context_length': -1 }, { 'general.architecture': 'a b' }, { 'general.architecture': '' }, { 'general.architecture': 'x'.repeat(41) }, { 'general.architecture': 5 }, {}, null].map((x) => ['layoutOf', [x]]) },
    { name: 'what this computer can hold', steps: [[model(), box(16384, 8192)], [model(), box(16384, 4700)], [model(), box(16384, 4608)], [model(), box(16384, 4607)], [model(), box(16384, 2000)], [model(), box(4000, 2000)], [model({ layout: null }), box(16384, 8192)], [model({ layout: undefined }), box(16384, 8192)], [model({ size: null }), box(16384, 8192)], [model({ size: 0 }), box(16384, 8192)], [model({ size: 1.5 }), box(16384, 8192)], [{ size: GB }, box(16384, 8192)],
      [model(), box(65536, 60000)], [model({ layout: { bytesPerToken: 131072, maxContext: null } }), box(65536, 60000.5)], [model({ layout: { bytesPerToken: 131072, maxContext: 2048 } }), box(65536, 60000)], [model({ layout: { bytesPerToken: 131072, maxContext: 2048 } }), box(65536, 4000)], [model({ size: GB + 12345 }), box(8192, 1030)]].map((x) => ['fitModel', x]) },
    { name: 'graphics memory', steps: [[card(8192, 1024)], [card(8192, 4096)], [card(null, null)], [card(8192, null), card(6144, 100)], [card(4096, 5000), card(1024, 24)], [card(24576, 0)], []].map((cards) => ['fitModel', [model(), box(8192, 1024), cards]]) },
  ],
};
