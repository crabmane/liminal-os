'use strict';
// The headless API: plain HTTP on loopback only, a bearer token on every request, JSON in
// and out. Requests that carry an Origin or a Sec-Fetch-Site header (only a browser sends them, the
// second one also for a picture or a link) or a Host that is not this loopback address (DNS
// rebinding) are refused before the token is even looked at.
//
// One address answers to something other than that token: the calls that start a workflow. Each
// carries its own workflow's secret, which opens nothing else here, and the token of this API does
// not open them. They are refused before their body is read.
const http = require('node:http');
const { authorized } = require('./auth');

const LOOPBACK = new Set(['127.0.0.1', '::1', 'localhost']);
const MAX_BODY = 64 * 1024;

function send(res, status, body, headers = {}) {
  const json = JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers });
  res.end(json);
}

function readBody(req, empty = {}) {
  return new Promise((resolve, reject) => {
    if (!/^application\/json\b/.test(req.headers['content-type'] || '')) return reject(Object.assign(Error('Send JSON (content-type: application/json).'), { status: 415 }));
    let size = 0, parts = [];
    // What comes past the limit is dropped, and the connection is left standing for the answer.
    req.on('data', (c) => { size += c.length; if (size <= MAX_BODY) parts.push(c); else { parts = []; reject(Object.assign(Error('Request body is too large.'), { status: 413 })); } });
    req.on('end', () => { try { resolve(parts.length ? JSON.parse(Buffer.concat(parts).toString('utf8')) : empty); } catch { reject(Object.assign(Error('Request body is not valid JSON.'), { status: 400 })); } });
    req.on('error', reject);
  });
}

// One call that starts a workflow. The address is matched as it was written, before anything decodes
// or tidies it: another spelling of it falls through to the token check and then to "no such
// endpoint". A refusal closes the connection, so a body that was never read is not drained either, and
// a call that was sent behind it on the same connection gets no answer: that one is not noted.
async function hook(hooks, address, req, res) {
  const secret = /^Bearer (\S+)$/.exec(req.headers.authorization || '')?.[1] ?? '';
  const line = req.socket, turn = line.calls = (line.calls ?? 0) + 1;
  try {
    hooks.check(address, secret);
    if (req.method !== 'POST') throw Object.assign(Error('Send a POST.'), { status: 405 });
    // The secret is asked again with the body: the workflow may be off by the time it has arrived.
    const body = await readBody(req, null);
    if (line.refused < turn) return;
    return send(res, 202, hooks.run(address, secret, body));
  } catch (e) {
    line.refused ??= turn;
    // Every refusal has a status. Anything else is the harness failing (a locked database, a full disk):
    // a sender repeats a call after a 503, and not after an answer that calls it its own mistake.
    return send(res, e.status || 503, { error: e.status ? String(e.message) : 'The harness could not note this call. Send it again.' }, { connection: 'close', ...(e.status === 405 && { allow: 'POST' }) });
  }
}

// routes: [{ method, path: RegExp, run(match, body, url) => result }]
// hooks: null, or { path: RegExp, check(address, secret) throws, run(address, secret, body) => result }
function serve({ token, routes, hooks = null, host = '127.0.0.1', port = 0 }) {
  if (!LOOPBACK.has(host)) return Promise.reject(Error('The harness API only listens on this computer (127.0.0.1, ::1 or localhost).'));
  if (!/^[a-f0-9]{64}$/.test(token || '')) return Promise.reject(Error('The harness API needs a token.'));
  const server = http.createServer(async (req, res) => {
    try {
      const remote = req.socket.remoteAddress || '';
      if (!(remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1')) return send(res, 403, { error: 'Loopback only.' });
      const actual = server.address().port;
      const hostHeader = String(req.headers.host || '');
      const okHost = [`127.0.0.1:${actual}`, `localhost:${actual}`, `[::1]:${actual}`].includes(hostHeader);
      if (!okHost) return send(res, 403, { error: 'Unexpected Host header.' });
      if (req.headers.origin !== undefined || req.headers['sec-fetch-site'] !== undefined) return send(res, 403, { error: 'Browser requests are not accepted.' });
      const address = String(req.url).split('?')[0];
      if (hooks && hooks.path.test(address)) return await hook(hooks, address, req, res);
      if (!authorized(req.headers.authorization, token)) return send(res, 401, { error: 'Missing or wrong token.' });
      const url = new URL(req.url, `http://${hostHeader}`);
      for (const r of routes) {
        const m = r.method === req.method && r.path.exec(url.pathname);
        if (!m) continue;
        const body = req.method === 'POST' ? await readBody(req) : undefined;
        return send(res, 200, await r.run(m, body, url));
      }
      return send(res, 404, { error: 'No such endpoint.' });
    } catch (e) {
      return send(res, e.status || 400, { error: String(e.message || e) }, e.status === 413 ? { connection: 'close' } : {});
    }
  });
  server.headersTimeout = 10000; server.requestTimeout = 60000;
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.off('error', reject);
      resolve({ server, port: server.address().port, close: () => new Promise(r => { server.closeAllConnections?.(); server.close(() => r()); }) });
    });
  });
}

module.exports = { serve, LOOPBACK };
