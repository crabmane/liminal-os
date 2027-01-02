// What the window that draws a page may ask for and is handed. The window is a stand-in: it asks what the case
// says, and its picture is the bytes the case gives. In an address ~ stands for the token of the picture.
import path from 'node:path';
import { createRequire } from 'node:module';
const { createPreviewer, SCHEME, VIEWPORTS } = createRequire(import.meta.url)('../../src/desktop/site-preview.js');
const w = (rel, text = rel) => ['@write', ['work/' + rel, text]];
const site = [w('site/index.html', '<h1>Quay</h1>'), w('site/style.css', 'h1{}'), w('site/b/Page.HTM', 'é'), w('site/b/data.bin', 'x'), w('site/a b.html', 'space'), w('site/é.png', 'p'), w('out.html', 'outside')];
async function draw(dir, request, asks = [], pixels = [1, 2, 3, 4, 5, 6, 7, 8]) {
  const said = [], ses = { setSpellCheckerLanguages() {}, setPermissionRequestHandler() {}, setPermissionCheckHandler() {}, on() {}, webRequest: { onBeforeRequest(fn) { ses.filter = fn; } }, protocol: { handle(_, fn) { ses.handler = fn; } } };
  class BrowserWindow {
    constructor(o) {
      this.events = {};
      this.webContents = { setWindowOpenHandler() {}, on: (n, fn) => { this.events[n] = fn; }, setAudioMuted() {},
        loadURL: async (url) => {
          const token = new URL(url).host, at = (u) => u.replace('~', token);
          said.length = 0;
          said.push([url, o.width, o.height]);
          for (const [how, u] of asks) {
            if (how === 'stay') { this.events['will-navigate']({ preventDefault() {} }); continue; }
            if (how === 'may') { ses.filter({ url: at(u) }, (r) => said.push(!r.cancel)); continue; }
            const r = await ses.handler({ method: how, url: at(u) }), type = r.headers.get('content-type');
            said.push([r.status, type, r.headers.get('content-security-policy') === `default-src 'none'; img-src ${SCHEME}://${token} data:; style-src ${SCHEME}://${token} 'unsafe-inline'; font-src ${SCHEME}://${token}; media-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'`, r.status === 200 ? await r.text() : null]);
          }
        },
        capturePage: async () => ({ isEmpty: () => !pixels.length, toBitmap: () => Buffer.from(pixels), toPNG: () => Buffer.from('png'), getSize: () => ({ width: o.width, height: o.height }) }) };
    }
    isDestroyed() { return false; }
    destroy() {}
  }
  const p = createPreviewer({ session: { fromPartition: () => ses }, BrowserWindow });
  try { const r = await p.render({ workspace: path.join(dir, 'work'), folder: 'site', ...request }); return { said, served: r.served, blocked: r.blocked, blank: r.blank }; } finally { p.close(); }
}
const page = (p, width = 375) => ['draw', [{ page: p, width }]];
const home = { page: 'index.html', width: 1280 }, asked = (list, pixels) => ['draw', [home, list, pixels]];
export default {
  open: (dir) => dir,
  call(dir, op, a) { if (op === 'draw') return draw(dir, ...a); if (op === 'names') return [SCHEME, VIEWPORTS.map((v) => [v.width, v.height])]; throw Error('No such call ' + op); },
  cases: [
    { name: 'pages and widths', steps: [['names'], ...site, page('index.html'), page('index.html', 768), page('b/Page.HTM', 1280), page('a b.html'), page('./index.html'), ...['style.css', 'none.html', '../out.html', '/index.html', '', 'b', 'b\\Page.HTM', '%69ndex.html', 'index.html?x'].map((p) => page(p)), ...[null, 5].map((p) => page(p)), ...[0, 376, null, '375', 375.5].map((n) => page('index.html', n)), page('none.html', 1)] },
    { name: 'what the window may ask for', steps: [...site, asked(['~/style.css', '~/', '~', '~x/style.css', 'x/style.css'].map((u) => ['may', 'liminal-site://' + u]).concat(['https://example.com/~', 'file:///etc/hosts', 'data:text/css,x', 'ws://~/', 'LIMINAL-SITE://~/style.css', 'about:blank', ''].map((u) => ['may', u]), [['stay'], ['stay']]))] },
    { name: 'what the window is handed', steps: [...site, asked(['/style.css', '/b/Page.HTM', '/%C3%A9.png', '/é.png', '/a%20b.html', '/a b.html', '/style.css?v=1#x', '/b/../style.css', '/b/%2e%2E/style.css', '/../../style.css', '/./style.css', '/../out.html', '/%2e%2e/out.html', '/%2e%2e%2fout.html', '/..%2fout.html', '/b/data.bin', '/none.css', '/', '', '/b', '/b/', '/b/..', '/%00', '/%', '/style.css/', '//style.css', '/b//Page.HTM', '/b\\Page.HTM', '/%252e%252e/out.html', '/st\tyle.css'].map((p) => ['GET', 'liminal-site://~' + p])
      .concat([['HEAD', 'liminal-site://~/style.css'], ['POST', 'liminal-site://~/style.css'], ['GET', 'liminal-site://x/style.css'], ['GET', 'liminal-site://~:80/style.css'], ['GET', 'liminal-site://a@~/style.css'], ['GET', 'LIMINAL-SITE://~/style.css'], ['GET', ' liminal-site://~/style.css '], ['GET', 'https://~/style.css'], ['GET', 'liminal-site:/~/style.css'], ['GET', 'style.css'], ['GET', '']]))] },
    { name: 'a flat picture', steps: [...site, ...[[], [1, 2, 3, 4], [1, 2, 3, 4, 1, 2, 3, 9], [1, 2, 3, 4, 1, 2, 4, 4], [1, 2, 3, 4, 2, 2, 3, 4], [1, 2, 3, 4, 1, 2, 3, 4, 1, 1, 3, 4]].map((x) => asked([['may', 'x'], ['GET', 'liminal-site://~/style.css']], x))] },
  ],
};
