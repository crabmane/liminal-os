'use strict';
// The wire of the Model Context Protocol for a server that offers tools and nothing else: what a
// message may be, which protocol version it speaks, and one message a line on two streams. It
// knows no database, no harness and no window. What a tool does, and who may use which, is for
// the caller's two functions: `tools` says what to list and `call` decides on every single call.
//   2026-07-28  no handshake: each request names its version and abilities in params._meta
//   2025-11-25  initialize, then notifications/initialized, then requests
// One process may speak both at once; a request that names 2026-07-28 is held to it alone. The
// version 2025-11-25 is only served after its handshake, also to a request that names it.
// Everything a client sends is untrusted. What goes wrong inside is answered without a reason:
// the reason is for `log`, and without one the error stream gets the kind of the error only,
// because the program that started this server can read that stream.
const { isUtf8 } = require('node:buffer');

const VERSIONS = Object.freeze(['2026-07-28', '2025-11-25']);
const [MODERN, LEGACY] = VERSIONS;
const META = 'io.modelcontextprotocol/';
// The only error codes this side sends.
const PARSE = -32700, INVALID = -32600, METHOD = -32601, PARAMS = -32602, INTERNAL = -32603, VERSION = -32022;
const NEEDED = `_meta must hold ${META}protocolVersion, a string, and ${META}clientCapabilities, an object`;
const BEGIN = `Name ${META}protocolVersion and ${META}clientCapabilities in _meta, or begin with initialize`;
const TURN_MS = 20; // how long calls may follow one another before the answers so far are let out

const plain = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
// A number that JSON cannot carry back unchanged is no id: the client would wait for ever.
const isId = (value) => typeof value === 'string' || Number.isSafeInteger(value);
// Without an id where none could be read: the protocol has no null id.
const failure = (id, code, message, data) =>
  ({ jsonrpc: '2.0', ...(id === undefined ? {} : { id }), error: { code, message, ...(data ? { data } : {}) } });

function createSession({ info, instructions, tools, call, log }) {
  const underWay = new Map(); // id of a tools/call → its AbortController; 1 and "1" are two ids
  const words = instructions ? { instructions } : {};
  const capabilities = { tools: {} };
  let begun = false, ready = false; // the handshake of 2025-11-25

  function notice(method, params) {
    if (method === 'notifications/initialized') ready = begun;
    if (method === 'notifications/cancelled' && plain(params)) underWay.get(params.requestId)?.abort();
    return null;
  }

  // One parsed message in, one reply out, or null where there is nothing to say. Never rejects.
  async function route(message) {
    if (!plain(message)) return failure(undefined, INVALID, 'Expected one JSON-RPC message, as an object');
    const { id, method, params = {} } = message;
    // An answer to a question this side never asks. A reply would land on a request of the client.
    if (method === undefined && (message.result !== undefined || message.error !== undefined)) return null;
    if (message.jsonrpc !== '2.0' || typeof method !== 'string' || (id !== undefined && !isId(id))) {
      return failure(isId(id) ? id : undefined, INVALID, 'Invalid JSON-RPC request');
    }
    if (id === undefined) return notice(method, params);
    const refuse = (code, why, data) => failure(id, code, why, data);
    const broken = (e) => { session.log?.(e); return refuse(INTERNAL, 'Internal error'); };
    if (underWay.has(id)) return refuse(INVALID, 'This id belongs to a call that is still under way');
    if (!plain(params)) return refuse(PARAMS, 'params must be an object');
    const { _meta: meta = {} } = params;
    if (!plain(meta)) return refuse(PARAMS, '_meta must be an object');

    const asked = meta[`${META}protocolVersion`], abilities = meta[`${META}clientCapabilities`];
    if (asked !== undefined || abilities !== undefined) {
      if (typeof asked !== 'string' || !plain(abilities)) return refuse(PARAMS, NEEDED);
      if (!VERSIONS.includes(asked)) {
        return refuse(VERSION, 'Unsupported protocol version', { supported: [...VERSIONS], requested: asked });
      }
    }
    const modern = asked === MODERN;
    const answer = (result) => ({ jsonrpc: '2.0', id,
      result: modern ? { resultType: 'complete', ...result, _meta: { [`${META}serverInfo`]: info } } : result });
    // What may be listed can change with the next request, so nobody may keep an answer.
    const fresh = modern ? { ttlMs: 0, cacheScope: 'private' } : {};

    if (!modern) {
      if (method === 'initialize') {
        if (begun || typeof params.protocolVersion !== 'string') {
          return refuse(PARAMS, 'Expected one initialize request, with a protocolVersion');
        }
        begun = true;
        return answer({ protocolVersion: LEGACY, capabilities, serverInfo: info, ...words });
      }
      if (!begun) return refuse(PARAMS, BEGIN);
      if (method === 'ping') return answer({});
      if (!ready) return refuse(PARAMS, 'Send notifications/initialized first');
    }
    if (modern && method === 'server/discover') {
      return answer({ supportedVersions: [...VERSIONS], capabilities, ...words, ...fresh });
    }
    if (method === 'tools/list') {
      if (params.cursor !== undefined) return refuse(PARAMS, 'Invalid cursor'); // there is one page
      try { return answer({ tools: tools(), ...fresh }); } catch (e) { return broken(e); }
    }
    if (method !== 'tools/call') return refuse(METHOD, 'Unknown method');

    const { name, arguments: args = {} } = params;
    if (typeof name !== 'string' || !plain(args)) {
      return refuse(PARAMS, 'tools/call needs a name, and arguments as an object');
    }
    const { signal } = underWay.set(id, new AbortController()).get(id);
    try {
      const { text, isError } = await call(name, args, { signal });
      if (signal.aborted) return null;
      return answer({ content: [{ type: 'text', text }], ...(isError ? { isError: true } : {}) });
    } catch (e) {
      if (signal.aborted) return null;
      // The same words for a tool that is not there and one this client may not use, and never
      // the name: which tools there are is not for a client to find out by asking.
      return e?.code === 'unknown' ? refuse(PARAMS, 'Unknown tool') : broken(e);
    } finally { underWay.delete(id); }
  }

  const session = { route, log };
  return session;
}

// Reads one message a line and writes one reply a line, each as soon as it is there, until the
// input ends and the calls under way are done. A client that does not read its answers, or whose
// lines are not all taken up yet, is not read from meanwhile. Counts bytes, so a line that never ends
// takes no memory, and never leaves the process: whoever opened something closes it after this.
function serveLines(session, { input, output, error, max = 65536 }) {
  session.log ??= (e) => error?.write(`A request failed (${String(e?.code ?? e?.name).replace(/[^\w-]/g, '').slice(0, 60)}).\n`);
  error?.on('error', () => {}); // nobody reads it any more; the answers still count
  return new Promise((resolve) => {
    let parts = [], size = 0, open = true, waiting = 0, full = false, later = false;
    const queue = [], flow = () => { if (full || later) input.pause(); else input.resume(); };
    const settle = () => { if (!open && !waiting) resolve(); };
    const stop = () => { open = false; settle(); };
    const send = (reply) => {
      waiting--;
      // JSON leaves these as they are, and some readers of lines end a line at them.
      const text = reply && JSON.stringify(reply).replace(/[\u0085\u2028\u2029]/g,
        (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
      if (text && !output.write(`${text}\n`) && !full) {
        full = true; flow();
        output.once('drain', () => { full = false; flow(); });
      }
      settle();
    };
    const read = (bytes) => {
      let message;
      try {
        if (!isUtf8(bytes)) throw Error('Not UTF-8');
        message = JSON.parse(bytes.toString('utf8'));
      } catch { return failure(undefined, PARSE, 'Invalid JSON'); }
      return session.route(message);
    };
    const add = (bytes) => {
      size += bytes.length;
      if (size > max) parts = []; else parts.push(bytes);
    };
    const line = () => {
      queue.push(size > max ? null : Buffer.concat(parts));
      parts = []; size = 0; waiting++;
    };
    // Takes up the lines in their order. An answer cannot leave while this runs, so after a call that
    // took long everything else, also what is read next, waits for the next turn.
    const take = () => {
      later = false;
      for (const began = performance.now(); queue.length && !later;) {
        const bytes = queue.shift();
        Promise.resolve(bytes ? read(bytes) : failure(undefined, PARSE, 'Message exceeds limit')).then(send);
        later = performance.now() - began >= TURN_MS;
      }
      if (later) setImmediate(take);
      flow();
    };
    input.on('data', (chunk) => {
      let from = 0;
      for (let at; (at = chunk.indexOf(10, from)) !== -1; from = at + 1) { add(chunk.subarray(from, at)); line(); }
      add(chunk.subarray(from));
      if (!later) take();
    });
    input.once('end', () => { if (size) line(); if (!later) take(); stop(); });
    input.once('close', stop);
    input.on('error', stop);
    output.on('error', () => input.destroy()); // the client is gone
  });
}

module.exports = { VERSIONS, createSession, serveLines };
