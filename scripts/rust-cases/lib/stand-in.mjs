// A server on this computer that stands in for a model's, so that no case ever asks a real one. It
// keeps every request as it came and answers with the exact bytes a case gives it, in order.
//   an answer: { raw, rest?, open?, pause?, match? }   raw is sent first and rest a moment later (or after
//   the pause, in ms); an open answer never ends; one with a match is only for a request that holds it
import net from 'node:net';
const PAUSE = 60;
export const HERE = '@here', DEAD = '@dead'; // the stand-in's address, and one where nothing listens

export const http = (status, body, headers = {}) => {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  const h = { 'content-type': 'application/json', 'content-length': Buffer.byteLength(text), ...headers };
  return { raw: `HTTP/1.1 ${status} Said\r\n${Object.entries(h).filter(([, v]) => v !== null).map(([k, v]) => `${k}: ${v}\r\n`).join('')}\r\n${text}` };
};
export class StandIn {
  constructor() { this.answers = []; this.asked = []; this.sockets = new Set(); }
  async listen() {
    const at = (s) => new Promise((r) => s.listen(0, '127.0.0.1', () => r('127.0.0.1:' + s.address().port)));
    const gone = net.createServer();
    this.dead = await at(gone); await new Promise((r) => gone.close(r));
    this.server = net.createServer((s) => {
      let held = Buffer.alloc(0), done = false;
      this.sockets.add(s); s.on('close', () => this.sockets.delete(s)); s.on('error', () => {});
      s.on('data', (d) => {
        held = Buffer.concat([held, d]);
        const end = held.indexOf('\r\n\r\n');
        if (!done && !/^[A-Z]/.test(held.toString('latin1'))) { done = true; s.end('not this\r\n\r\n'); return; } // a greeting of TLS
        if (done || end < 0) return;
        const [first, ...lines] = held.subarray(0, end).toString('latin1').split('\r\n'), head = Object.fromEntries(lines.map((l) => [l.slice(0, l.indexOf(':')).toLowerCase(), l.slice(l.indexOf(':') + 2)]));
        const body = held.subarray(end + 4);
        if (body.length < Number(head['content-length'] || 0)) return;
        done = true;
        // What the two editions must send alike. The rest of a request names the program that sent it.
        this.asked.push([first, head['content-type'] ?? null, head.authorization ?? null, body.toString('utf8')]);
        const i = this.answers.findIndex((x) => !x.match || body.includes(x.match)), [a] = i < 0 ? [] : this.answers.splice(i, 1);
        if (!a) return s.destroy();
        s.write(a.raw);
        if (a.rest !== undefined) setTimeout(() => { s.write(a.rest); if (!a.open) s.end(); }, a.pause ?? PAUSE); else if (!a.open) s.end();
      });
    });
    this.here = await at(this.server);
    return this;
  }
  close() { for (const s of this.sockets) s.destroy(); this.server.close(); }
  // The addresses of this run in what goes in, and their names in what comes out.
  put(v) { return JSON.parse(JSON.stringify(v).replaceAll(HERE, this.here).replaceAll(DEAD, this.dead)); }
  take(v) { return JSON.parse(this.words(JSON.stringify(v))); }
  words(text) { return text.replaceAll(this.here, HERE).replaceAll(this.dead, DEAD); }
}
