'use strict';
// The headless API: plain HTTP on loopback only, a bearer token on every request, JSON in
// and out. Requests that carry an Origin header (any web page) or a Host that is not this
// loopback address (DNS rebinding) are refused before the token is even looked at.
const http = require('node:http');
const { authorized } = require('./auth');

const LOOPBACK = new Set(['127.0.0.1', '::1', 'localhost']);
const MAX_BODY = 64 * 1024;

function send(res, status, body) {
  const json = JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  res.end(json);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    if (!/^application\/json\b/.test(req.headers['content-type'] || '')) return reject(Object.assign(Error('Send JSON (content-type: application/json).'), { status: 415 }));
    let size = 0; const parts = [];
    req.on('data', (c) => { size += c.length; if (size > MAX_BODY) { reject(Object.assign(Error('Request body is too large.'), { status: 413 })); req.destroy(); } else parts.push(c); });
    req.on('end', () => { try { resolve(parts.length ? JSON.parse(Buffer.concat(parts).toString('utf8')) : {}); } catch { reject(Object.assign(Error('Request body is not valid JSON.'), { status: 400 })); } });
    req.on('error', reject);
  });
}

// routes: [{ method, path: RegExp, run(match, body, url) => result }]
function serve({ token, routes, host = '127.0.0.1', port = 0 }) {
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
      if (req.headers.origin !== undefined) return send(res, 403, { error: 'Browser requests are not accepted.' });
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
      return send(res, e.status || 400, { error: String(e.message || e) });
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
