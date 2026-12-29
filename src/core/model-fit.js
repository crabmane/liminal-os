'use strict';
// Which local models this computer can hold. The machine's numbers are measured and a model's own
// numbers come from Ollama; the memory a model will need is an estimate, made the way Ollama makes
// its own before loading one: the size of the weights plus two 16-bit values (key and value) for
// every layer, attention head and token of context.
// https://github.com/ollama/ollama/blob/main/llm/llama_server.go (PredictServerVRAM)
const BASE_CONTEXT = 4096; // Ollama's own default below 24 GiB of graphics memory (docs/context-length.mdx)
const MB = 1048576;
const count = (n) => Number.isSafeInteger(n) && n > 0 ? n : null;

// Ollama names these fields after the model's architecture, for example "llama.block_count".
function layoutOf(info) {
  const arch = info?.['general.architecture'];
  if (typeof arch !== 'string' || !/^[\w.-]{1,40}$/.test(arch)) return null;
  const get = (key) => count(info[arch + '.' + key]);
  const layers = get('block_count'), heads = get('attention.head_count'), width = get('embedding_length');
  // A model without the separate count gives every head its own key and value.
  const listed = Object.hasOwn(info, arch + '.attention.head_count_kv');
  const kvHeads = listed ? get('attention.head_count_kv') : heads;
  if (!layers || !heads || !width || !kvHeads) return null;
  return { bytesPerToken: 4 * layers * kvHeads * Math.floor(width / heads), maxContext: get('context_length') };
}

// `machine` is { totalMB, freeMB } of ordinary memory; `cards` are the graphics cards whose memory was measured.
function fitModel(model, machine, cards = []) {
  if (!count(model.size)) return { ...plain(model), needMB: null, verdict: 'unknown', contextNow: null, context: null };
  const known = cards.filter(c => c.totalMB != null && c.usedMB != null);
  const cardFree = known.reduce((n, c) => n + Math.max(0, c.totalMB - c.usedMB), 0);
  const cardTotal = known.reduce((n, c) => n + c.totalMB, 0);
  const { layout } = model, context = Math.min(BASE_CONTEXT, layout?.maxContext ?? BASE_CONTEXT);
  const needMB = Math.ceil((model.size + (layout ? layout.bytesPerToken * context : 0)) / MB);
  const verdict = needMB <= cardFree ? 'graphics' : needMB <= machine.freeMB + cardFree ? 'now'
    : needMB <= machine.totalMB + cardTotal ? 'close' : 'no';
  let contextNow = null;
  if (layout && (verdict === 'graphics' || verdict === 'now')) {
    const room = Math.floor(((machine.freeMB + cardFree) * MB - model.size) / layout.bytesPerToken);
    contextNow = Math.min(Math.max(context, Math.floor(room / 1024) * 1024), layout.maxContext ?? Infinity);
  }
  return { ...plain(model), needMB, verdict, contextNow, context: layout ? context : null };
}
const plain = ({ name, size, parameters, quantization, canChat }) =>
  ({ name, sizeMB: count(size) ? Math.round(size / MB) : null, parameters, quantization, canChat });

module.exports = { layoutOf, fitModel, BASE_CONTEXT };
