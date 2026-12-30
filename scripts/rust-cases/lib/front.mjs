// A world behind the local server, asked with raw requests. @here, @port, @token, @wrong and @secret
// stand for this run's address, the world's token, one that is not its token, and a workflow's secret.
import net from 'node:net';
import { createRequire } from 'node:module';
import { suite } from './harness-world.mjs';
const require = createRequire(import.meta.url);
const { serve } = require('../../../src/harness/server.js'), { routes, observerRoutes, hookRoute } = require('../../../src/harness/api.js'), { Runner } = require('../../../src/harness/runner.js');
const TOKEN = 'ab'.repeat(32), WRONG = 'ac'.repeat(32);
// The answers in what came back, and what is left of it. What only one of the editions' libraries adds is left out.
function answers(raw, bare, over = false) {
  const out = [];
  for (let at = 0; ;) {
    const end = raw.indexOf('\r\n\r\n', at);
    if (end < 0) return out;
    const [first, ...lines] = raw.slice(at, end).toString('latin1').split('\r\n'), h = Object.fromEntries(lines.map((l) => [l.slice(0, l.indexOf(':')).toLowerCase(), l.slice(l.indexOf(':') + 1).trim()])), status = Number(first.split(' ')[1]);
    let body = null; at = end + 4;
    if (h['transfer-encoding'] === 'chunked' && !bare) {
      const parts = [];
      for (;;) { const e = raw.indexOf('\r\n', at); if (e < 0) return out; const n = parseInt(raw.slice(at, e).toString(), 16); if (raw.length < e + 2 + n + 2) return out; parts.push(raw.slice(e + 2, e + 2 + n)); at = e + 2 + n + 2; if (!n) break; }
      { const t = Buffer.concat(parts).toString(); body = t ? JSON.parse(t) : null; }
    } else if (h['content-length'] && !bare) { const n = Number(h['content-length']); if (raw.length < at + n) return out; body = n ? JSON.parse(raw.slice(at, at + n).toString()) : null; at += n; }
    else if (over && !bare && h.connection === 'close' && at < raw.length) { body = JSON.parse(raw.slice(at).toString()); at = raw.length; } // an answer that ends with its connection
    else if (!over && status !== 100 && h['content-type'] && !bare) return out;
    out.push([status, h['content-type'] ?? null, h['cache-control'] ?? null, h['x-content-type-options'] ?? null, h.allow ?? null, h.connection === 'close', body]);
  }
}
function send(port, parts, wanted, bare) {
  return new Promise((done) => {
    const s = net.connect(port, '127.0.0.1'); let got = Buffer.alloc(0);
    const over = () => { clearTimeout(late); s.destroy(); done(answers(got, bare, true)); }, late = setTimeout(over, 3000);
    s.on('data', (d) => { got = Buffer.concat([got, d]); if (answers(got, bare).length >= wanted) over(); });
    s.on('close', over); s.on('error', () => {});
    s.write(Buffer.from(parts, 'utf8'));
  });
}
export const front = (cases) => {
  const s = suite(cases), base = s.call;
  const call = async (w, op, a) => {
      const put = (t) => t.replaceAll('@here', '127.0.0.1:' + w.port).replaceAll('@port', String(w.port)).replaceAll('@token', TOKEN).replaceAll('@wrong', WRONG).replaceAll('@secret', w.secret ?? 'none');
      const ask = async (method, path, body, more = '') => { const b = body === undefined ? '' : typeof body === 'string' ? body : JSON.stringify(body); return (await send(w.port, put(`${method} /v1/${path} HTTP/1.1\r\nHost: @here\r\nAuthorization: Bearer @token\r\n${body === undefined ? '' : `Content-Type: application/json\r\nContent-Length: ${Buffer.byteLength(put(b))}\r\n`}${more}\r\n${b}`), 1))[0]; };
      switch (op) {
        case 'serve': { const h = w.h, r = w.runner = new Runner(h, {}), [{ all = true, hooks = false, only = false }] = a; w.server = await serve({ token: TOKEN, routes: only ? observerRoutes(h, r) : all ? routes(h, r) : [], hooks: hooks ? hookRoute(h) : null }); w.port = w.server.port; const end = w.close.bind(w), server = w.server.server; w.close = () => { server.closeAllConnections(); server.close(); end(); }; return null; }
        case 'refuseServe': try { await serve({ token: TOKEN, routes: [], ...a[0] }); } catch (e) { return e.message; } return null;
        case 'send': return send(w.port, put(a[0]), a[1] ?? 1, a[0].startsWith('HEAD'));
        // One long run of a character after the head.
        case 'sendLong': return send(w.port, put(a[0]) + a[1] + 'x'.repeat(a[2]) + a[3], 1);
        case 'ask': { const r = await ask(...a), v = r?.[6]; if (v && typeof v === 'object' && 'edition' in v) v.edition = 'this'; return r && [r[0], v]; }
        // An address or a body with @t, @q …: the id of the first row a step saved under that name.
        case 'askFor': return call(w, 'ask', JSON.parse(JSON.stringify(a).replace(/@([a-z])\b/g, (m, k) => w.first[k])));
        case 'refusingWrites': w.h.db.exec('PRAGMA query_only=1'); try { return await call(w, 'send', a); } finally { w.h.db.exec('PRAGMA query_only=0'); }
        case 'first': { const r = w.h.all(a[1])[0]; (w.first ??= {})[a[0]] = r?.id ?? 'none'; return null; }
        case 'secret': w.secret = w.h.automation.hookSecret(a[0]).secret; return null;
        case 'tick': w.h.automation.tick(); return null;
        default: return base(w, op, a);
      }
  };
  return { ...s, call };
};
