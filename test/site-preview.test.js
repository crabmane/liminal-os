'use strict';
// The picture of a page is drawn in a window that is handed as little as a window can be. These
// tests load the module in plain node, with stand-ins for Electron's session and window that
// record what they are given, and the real site-files over a folder on disk.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const preview = require('../src/desktop/site-preview');
const { removeLater } = require('./tempdir');

const SLOW = { message: 'The page took too long to draw and was stopped.' };
const CLOSED = { message: 'The preview was closed before the page was drawn. Ask for the picture again.' };
const FILES = {
  'secret.txt': 'outside the site',
  'site/index.html': '<!doctype html><title>Quay</title><link rel="stylesheet" href="style.css"><script src="app.js"></script><h1>Quay</h1>',
  'site/about/index.html': '<!doctype html><title>About</title>',
  'site/style.css': 'h1{color:#c2410c}',
  'site/app.js': 'document.title = "ran"',
  'site/img/dot.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>',
  'site/notes.txt': 'not a page',
};

function workspace() {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'site-preview-'));
  removeLater(ws);
  for (const [rel, body] of Object.entries(FILES)) {
    const abs = path.join(ws, ...rel.split('/'));
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, body);
  }
  return ws;
}

// What capturePage hands back. One pixel differs, the very last, unless the picture is flat.
const picture = ({ width = 6, height = 4, flat = false, empty = false, png = Buffer.from('png bytes') } = {}) => ({
  isEmpty: () => empty,
  getSize: () => (empty ? { width: 0, height: 0 } : { width, height }),
  toBitmap: () => { const px = Buffer.alloc(width * height * 4, 255); if (!flat) px[px.length - 4] = 0; return px; },
  toPNG: () => (empty ? Buffer.alloc(0) : png),
});

// What a browser does with an address: the session's filter first, then the scheme's handler.
async function fetchLike(ses, url, init) {
  let cancelled;
  ses.filter({ url }, (answer) => { cancelled = answer.cancel; });
  if (cancelled) throw Error('ERR_BLOCKED_BY_CLIENT');
  return ses.handler(new Request(url, init));
}

// load(win, url, ses) stands for the page loading; image(win) for the picture taken of it.
function standIns({ load = (win, url, ses) => fetchLike(ses, url), image = () => picture() } = {}) {
  const made = { windows: [], partitions: [], calls: [], overlap: 0 };
  const ses = { events: {}, filterArgs: null, filter: null, handler: null, scheme: null, handled: 0,
    setSpellCheckerLanguages(list) { ses.spelling = list; },
    setPermissionRequestHandler(fn) { ses.permissionRequest = fn; },
    setPermissionCheckHandler(fn) { ses.permissionCheck = fn; },
    on(name, fn) { ses.events[name] = fn; },
    webRequest: { onBeforeRequest(...args) { ses.filterArgs = args; ses.filter = args[0]; } },
    protocol: { handle(scheme, fn) { ses.scheme = scheme; ses.handler = fn; ses.handled++; } } };
  const session = { fromPartition(name, options) { made.partitions.push({ name, options }); return ses; } };
  class BrowserWindow {
    constructor(options) {
      const win = this;
      if (made.windows.some((w) => !w.destroyed)) made.overlap++;
      made.windows.push(this);
      Object.assign(this, { options, destroyed: false, events: {}, url: null });
      this.webContents = {
        setWindowOpenHandler(fn) { win.openHandler = fn; },
        on(name, fn) { win.events[name] = fn; },
        setAudioMuted(muted) { win.muted = muted; },
        async loadURL(url) { win.url = url; await load(win, url, ses); win.loaded = Date.now(); },
        async capturePage(...args) {
          if (win.destroyed) throw TypeError('Object has been destroyed');
          win.capture = { args, at: Date.now() };
          return image(win);
        },
        executeJavaScript() { made.calls.push('executeJavaScript'); },
        loadFile() { made.calls.push('loadFile'); },
      };
    }
    isDestroyed() { return this.destroyed; }
    destroy() { this.destroyed = true; }
    show() { made.calls.push('show'); }
  }
  return { session, BrowserWindow, ses, made };
}
const tokenOf = (win) => new URL(win.url).host;
// A picture that never ended would hang this whole file, so a test waits for one only so long.
function soon(promise, ms = 3000) {
  let timer;
  return Promise.race([promise, new Promise((_, no) => { timer = setTimeout(no, ms, Error(`Nothing came of it within ${ms} ms.`)); })]).finally(() => clearTimeout(timer));
}
const policyFor = (token) => `default-src 'none'; img-src liminal-site://${token} data:; style-src liminal-site://${token} 'unsafe-inline'; font-src liminal-site://${token}; media-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'`;

test('the module names its scheme and widths, and asks nothing of Electron when it is loaded', () => {
  assert.equal(preview.SCHEME, 'liminal-site');
  assert.deepEqual(preview.VIEWPORTS, [{ width: 375, height: 667 }, { width: 768, height: 1024 }, { width: 1280, height: 800 }]);
  assert.deepEqual(preview.privileged, { scheme: 'liminal-site', privileges: { standard: true, secure: true } });
  assert.deepEqual(Object.keys(preview).sort(), ['SCHEME', 'VIEWPORTS', 'createPreviewer', 'privileged']);
  // In plain node, require('electron') gives the path of the program instead of failing, so the words are checked.
  const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'desktop', 'site-preview.js'), 'utf8');
  assert.doesNotMatch(source, /require\(\s*['"]electron/);
  assert.doesNotMatch(fs.readFileSync(path.join(__dirname, '..', 'src', 'harness', 'site-files.js'), 'utf8'), /require\(\s*['"](electron|linkedom)/);
});

test('the window that draws a page has scripts off, a sandbox, a session of its own and no preload', async () => {
  const ws = workspace();
  const { session, BrowserWindow, ses, made } = standIns();
  const previewer = preview.createPreviewer({ session, BrowserWindow });
  assert.deepEqual(made.partitions, [], 'no session until a picture is asked for');
  const got = await previewer.render({ workspace: ws, folder: 'site', page: 'index.html', width: 768 });
  assert.deepEqual(got, { png: Buffer.from('png bytes'), width: 6, height: 4, served: 1, blocked: 0, blank: false, offscreen: true });

  const [win] = made.windows;
  assert.equal(made.windows.length, 1);
  assert.deepEqual(win.options, { show: false, width: 768, height: 1024, useContentSize: true, webPreferences: { session: ses, sandbox: true, contextIsolation: true,
    nodeIntegration: false, javascript: false, webSecurity: true, offscreen: true, disableDialogs: true, spellcheck: false, webgl: false, plugins: false } });
  assert.equal(Object.hasOwn(win.options.webPreferences, 'preload'), false);
  assert.deepEqual(win.openHandler(), { action: 'deny' });
  assert.equal(win.muted, true);
  assert.match(win.url, /^liminal-site:\/\/[0-9a-f]{32}\/index\.html$/);
  assert.deepEqual(win.capture.args, [undefined, { stayHidden: true }]);
  assert.ok(win.capture.at - win.loaded >= 200, `the picture waits for the page to settle (${win.capture.at - win.loaded} ms)`);
  assert.deepEqual(made.calls, [], 'no script is run in the page, no file address is loaded, the window is never shown');

  // The session: in memory, nothing permitted, nothing downloaded, every request seen.
  assert.deepEqual(made.partitions, [{ name: 'liminal-site-preview', options: { cache: false } }]);
  assert.deepEqual(ses.spelling, []);
  let permitted = 'unanswered';
  ses.permissionRequest({}, 'geolocation', (answer) => { permitted = answer; });
  assert.equal(permitted, false);
  assert.equal(ses.permissionCheck({}, 'clipboard-read'), false);
  let prevented = 0;
  ses.events['will-download']({ preventDefault: () => { prevented++; } });
  assert.equal(prevented, 1);
  assert.equal(ses.filterArgs.length, 1, 'no list of addresses in front of the filter, so it sees every scheme');
  assert.equal(typeof ses.filterArgs[0], 'function');
  assert.equal(ses.scheme, 'liminal-site');

  // A second picture: a new token and the next size, on the same session.
  const next = await previewer.render({ workspace: ws, folder: 'site', page: 'about/', width: 375 });
  assert.equal(next.served, 1);
  assert.equal(made.partitions.length, 1);
  assert.equal(ses.handled, 1);
  assert.match(made.windows[1].url, /^liminal-site:\/\/[0-9a-f]{32}\/about\/index\.html$/);
  assert.notEqual(tokenOf(made.windows[1]), tokenOf(win));
  assert.deepEqual([made.windows[1].options.width, made.windows[1].options.height], [375, 667]);
  const wide = await previewer.render({ workspace: ws, folder: 'site', page: '', width: 1280 });
  assert.equal(wide.served, 1);
  assert.deepEqual([made.windows[2].options.width, made.windows[2].options.height], [1280, 800]);
  assert.match(made.windows[2].url, /\/index\.html$/);
});

test('the request filter cancels every address but the page being drawn', async () => {
  const ws = workspace();
  const stray = '0123456789abcdef0123456789abcdef';
  const seen = {};
  const { session, BrowserWindow, ses, made } = standIns({ load: (win, url) => {
    const token = tokenOf(win);
    const outside = ['https://example.com/remote.css', 'http://127.0.0.1:8080/x.png', 'file:///etc/passwd', 'ws://example.com/s', 'wss://example.com/s',
      'data:text/html,<h1>framed</h1>', 'about:blank', 'blob:liminal-site://x/1', 'chrome://gpu/', `liminal-site://${stray}/index.html`, `liminal-site://${token}.example.com/index.html`,
      `liminal-site://${token}`, `liminal-site://x@${token}/index.html`, `LIMINAL-SITE://${token}/index.html`, ` liminal-site://${token}/index.html`, '', undefined];
    const own = [url, `liminal-site://${token}/`, `liminal-site://${token}/style.css`, `liminal-site://${token}/img/dot.svg?x=1`];
    for (const address of [...outside, ...own]) ses.filter({ url: address }, (answer) => { seen[address] = answer; });
    seen.outside = outside; seen.own = own;
  } });
  const previewer = preview.createPreviewer({ session, BrowserWindow });
  const got = await previewer.render({ workspace: ws, folder: 'site', page: 'index.html', width: 375 });
  for (const address of seen.outside) assert.deepEqual(seen[address], { cancel: true }, String(address));
  for (const address of seen.own) assert.deepEqual(seen[address], { cancel: false }, address);
  assert.equal(got.blocked, seen.outside.length);
  assert.equal(got.served, 0, 'the filter serves nothing itself');

  // Once the picture is taken the token is forgotten: the same address is cancelled like any other.
  let late;
  ses.filter({ url: made.windows[0].url }, (answer) => { late = answer; });
  assert.deepEqual(late, { cancel: true });
});

test('the handler serves the files of the site being drawn and answers everything else as missing', async () => {
  const ws = workspace();
  const replies = {};
  const { session, BrowserWindow, ses, made } = standIns({ load: async (win, url) => {
    const token = tokenOf(win), base = `liminal-site://${token}`;
    const ask = async (name, address, init) => { const r = await ses.handler(new Request(address, init)); replies[name] = { status: r.status, headers: Object.fromEntries(r.headers), body: Buffer.from(await r.arrayBuffer()).toString() }; };
    await ask('page', url);
    await ask('root', `${base}/`);
    await ask('style', `${base}/style.css`);
    await ask('image', `${base}/img/dot.svg?v=2`);
    await ask('post', url, { method: 'POST', body: 'x' });
    await ask('head', url, { method: 'HEAD' });
    await ask('other host', 'liminal-site://0123456789abcdef0123456789abcdef/index.html');
    await ask('near host', `${base}.example.com/index.html`);
    await ask('port', `${base}:8080/index.html`);
    await ask('dots', `${base}/%2e%2e/secret.txt`);
    await ask('dots and slash', `${base}/%2e%2e%2fsecret.txt`);
    await ask('script', `${base}/app.js`);
    await ask('missing', `${base}/missing.html`);
    await ask('folder', `${base}/img`);
    replies.token = token;
  } });
  const previewer = preview.createPreviewer({ session, BrowserWindow });
  const got = await previewer.render({ workspace: ws, folder: 'site', page: 'index.html', width: 375 });
  const csp = policyFor(replies.token);
  assert.deepEqual(replies.page, { status: 200, body: FILES['site/index.html'], headers: { 'cache-control': 'no-store', 'content-security-policy': csp,
    'content-type': 'text/html; charset=utf-8', 'x-content-type-options': 'nosniff' } });
  assert.equal(replies.root.body, FILES['site/index.html']);
  assert.deepEqual([replies.style.status, replies.style.headers['content-type'], replies.style.body], [200, 'text/css; charset=utf-8', FILES['site/style.css']]);
  assert.deepEqual([replies.image.status, replies.image.headers['content-type'], replies.image.headers['content-security-policy']], [200, 'image/svg+xml', csp]);
  for (const name of ['post', 'head', 'other host', 'near host', 'port', 'dots', 'dots and slash', 'script', 'missing', 'folder']) {
    assert.equal(replies[name].status, 404, name);
    assert.equal(replies[name].body, '', name);
    assert.equal(replies[name].headers['content-security-policy'], csp, name);
    assert.equal(Object.hasOwn(replies[name].headers, 'content-type') && replies[name].headers['content-type'] !== '', false, name);
  }
  assert.equal(got.served, 4, 'the replies that carried a file are counted');
  assert.equal(got.blocked, 0);

  // Afterwards the token is forgotten: the address that was served is missing, with a policy that allows nothing.
  const late = await ses.handler(new Request(made.windows[0].url));
  assert.equal(late.status, 404);
  assert.equal(late.headers.get('content-security-policy'), "default-src 'none'; form-action 'none'; base-uri 'none'");
  assert.equal((await late.arrayBuffer()).byteLength, 0);
});

test('the page stays where it is: a navigation or a redirect is stopped and counted', async () => {
  const ws = workspace();
  let prevented = 0;
  const { session, BrowserWindow } = standIns({ load: async (win, url, ses) => {
    await fetchLike(ses, url);
    win.events['will-navigate']({ preventDefault: () => { prevented++; } }, 'https://example.com/away');
    win.events['will-navigate']({ preventDefault: () => { prevented++; } }, `liminal-site://${tokenOf(win)}/about/index.html`);
    win.events['will-redirect']({ preventDefault: () => { prevented++; } }, 'https://example.com/moved');
  } });
  const got = await preview.createPreviewer({ session, BrowserWindow }).render({ workspace: ws, folder: 'site', page: 'index.html', width: 375 });
  assert.equal(prevented, 3);
  assert.equal(got.blocked, 3);
  assert.equal(got.served, 1);
});

test('the window is destroyed after success, after a failed load, after a picture too large and after the time limit', async () => {
  const ws = workspace();
  const ask = { workspace: ws, folder: 'site', page: 'index.html', width: 375 };
  const gone = async (ses, win) => { assert.equal(win.destroyed, true); assert.equal((await ses.handler(new Request(win.url))).status, 404, 'the token is forgotten'); };

  const fine = standIns();
  await preview.createPreviewer(fine).render(ask);
  await gone(fine.ses, fine.made.windows[0]);

  const failing = standIns({ load: async () => { throw Error("ERR_FAILED (-2) loading 'liminal-site://token/index.html'"); } });
  await assert.rejects(preview.createPreviewer(failing).render(ask), { message: 'The page could not be loaded, so there is no picture of it. Check the page and try again.' });
  assert.equal(failing.made.windows.length, 1, 'a page that does not load is not tried a second time');
  await gone(failing.ses, failing.made.windows[0]);

  const huge = standIns({ image: () => picture({ png: Buffer.alloc(4 * 1024 * 1024 + 1) }) });
  await assert.rejects(preview.createPreviewer(huge).render(ask), { message: 'The picture is too large to keep.' });
  await gone(huge.ses, huge.made.windows[0]);
  const atLimit = standIns({ image: () => picture({ png: Buffer.alloc(4 * 1024 * 1024) }) });
  assert.equal((await preview.createPreviewer(atLimit).render(ask)).png.length, 4 * 1024 * 1024);

  const broken = standIns({ image: () => { throw Error('capture failed'); } });
  await assert.rejects(preview.createPreviewer(broken).render(ask), { message: 'capture failed' });
  await gone(broken.ses, broken.made.windows[0]);

  // A page that never finishes loading: stopped at the time limit, and the next picture is still drawn.
  let hang = true;
  const stuck = standIns({ load: (win, url, ses) => (hang ? new Promise(() => {}) : fetchLike(ses, url)) });
  const previewer = preview.createPreviewer({ ...stuck, timeoutMs: 60 });
  const started = Date.now();
  await assert.rejects(soon(previewer.render(ask)), SLOW);
  assert.ok(Date.now() - started < 2000);
  await gone(stuck.ses, stuck.made.windows[0]);
  hang = false;
  const slowDraw = preview.createPreviewer({ ...stuck, timeoutMs: 100 });
  await assert.rejects(slowDraw.render(ask), SLOW, 'the limit covers the whole picture, the wait before it included');
  assert.equal(stuck.made.windows.every((w) => w.destroyed), true);
  const patient = preview.createPreviewer({ ...stuck, timeoutMs: 5000 });
  assert.equal((await patient.render(ask)).served, 1);
  assert.equal(stuck.made.windows.every((w) => w.destroyed), true);
});

test('pictures asked for together are drawn one at a time, in the order asked', async () => {
  const ws = workspace();
  const order = [];
  const { session, BrowserWindow, made, ses } = standIns({ load: async (win, url) => {
    order.push(`start ${win.options.width}`);
    await fetchLike(ses, url);
    await new Promise((done) => setTimeout(done, 30));
    order.push(`loaded ${win.options.width}`);
  } });
  const previewer = preview.createPreviewer({ session, BrowserWindow });
  const ask = (width, page = 'index.html') => previewer.render({ workspace: ws, folder: 'site', page, width });
  const results = await Promise.allSettled([ask(1280), ask(375), ask(999), ask(768, 'missing.html'), ask(768, 'about/index.html')]);
  assert.deepEqual(results.map((r) => r.status), ['fulfilled', 'fulfilled', 'rejected', 'rejected', 'fulfilled']);
  assert.deepEqual(order, ['start 1280', 'loaded 1280', 'start 375', 'loaded 375', 'start 768', 'loaded 768']);
  assert.equal(made.overlap, 0, 'no window was made while another was still there');
  assert.equal(made.windows.length, 3);
  assert.equal(new Set(made.windows.map(tokenOf)).size, 3, 'each picture has a token of its own');
  assert.equal(made.windows.every((w) => w.destroyed), true);
});

test('a wrong width and a page that is not in the site are refused before any window is made', async () => {
  const ws = workspace();
  const { session, BrowserWindow, made } = standIns();
  const previewer = preview.createPreviewer({ session, BrowserWindow });
  const WIDTH = { message: 'A page is drawn 375, 768 or 1280 pixels wide. Choose one of those widths.' };
  const PAGE = { message: 'That is not a page of this site. Choose one of the pages the site lists.' };
  for (const width of [800, 0, '768', 667, undefined, null, NaN]) await assert.rejects(previewer.render({ workspace: ws, folder: 'site', page: 'index.html', width }), WIDTH, String(width));
  await assert.rejects(previewer.render(), WIDTH);
  for (const page of ['missing.html', 'app.js', 'style.css', 'notes.txt', 'img/dot.svg', 'img', '../secret.txt', '%2e%2e/secret.txt', '..\\secret.txt', 'index.html\0', '\ud800.html',
    path.join(ws, 'site', 'index.html'), 'file:///etc/passwd', 'https://example.com/', undefined, null, 7, {}]) {
    await assert.rejects(previewer.render({ workspace: ws, folder: 'site', page, width: 768 }), PAGE, String(page));
  }
  await assert.rejects(previewer.render({ workspace: ws, folder: '../site', page: 'index.html', width: 768 }), PAGE);
  await assert.rejects(previewer.render({ workspace: ws, folder: 'nowhere', page: 'index.html', width: 768 }), PAGE);
  assert.deepEqual(made.windows, []);
  assert.deepEqual(made.partitions, []);
});

test('a picture of one flat colour is taken once more in an ordinary hidden window', async () => {
  const ws = workspace();
  const ask = { workspace: ws, folder: 'site', page: 'index.html', width: 768 };

  const first = standIns({ image: (win) => picture({ flat: win.options.webPreferences.offscreen }) });
  const got = await preview.createPreviewer(first).render(ask);
  assert.deepEqual({ blank: got.blank, offscreen: got.offscreen, served: got.served, blocked: got.blocked }, { blank: false, offscreen: false, served: 1, blocked: 0 });
  assert.equal(first.made.windows.length, 2);
  const [off, hidden] = first.made.windows;
  assert.equal(off.options.webPreferences.offscreen, true);
  assert.deepEqual(hidden.options, { ...off.options, webPreferences: { ...off.options.webPreferences, offscreen: false } });
  assert.equal(hidden.options.show, false);
  assert.equal(hidden.url, off.url);
  assert.deepEqual(hidden.openHandler(), { action: 'deny' });
  assert.equal(first.made.overlap, 0);
  assert.equal(off.destroyed && hidden.destroyed, true);

  const empty = standIns({ image: (win) => picture({ empty: win.options.webPreferences.offscreen }) });
  assert.equal((await preview.createPreviewer(empty).render(ask)).offscreen, false);
  assert.equal(empty.made.windows.length, 2);

  // Still flat the second time: said so, and not tried a third time.
  const never = standIns({ image: () => picture({ flat: true }) });
  const flat = await preview.createPreviewer(never).render(ask);
  assert.deepEqual({ blank: flat.blank, offscreen: flat.offscreen, png: flat.png.toString() }, { blank: true, offscreen: false, png: 'png bytes' });
  assert.equal(never.made.windows.length, 2);
  assert.equal(never.made.windows.every((w) => w.destroyed), true);
  const nothing = standIns({ image: () => picture({ empty: true }) });
  const none = await preview.createPreviewer(nothing).render(ask);
  assert.deepEqual({ blank: none.blank, width: none.width, height: none.height, bytes: none.png.length }, { blank: true, width: 0, height: 0, bytes: 0 });
});

test('close() ends the picture being drawn and the ones waiting, and a later one is drawn', async () => {
  const ws = workspace();
  let hang = true;
  const { session, BrowserWindow, ses, made } = standIns({ load: (win, url) => (hang ? new Promise(() => {}) : fetchLike(ses, url)) });
  const previewer = preview.createPreviewer({ session, BrowserWindow, timeoutMs: 6000 });
  const ask = { workspace: ws, folder: 'site', page: 'index.html', width: 375 };
  previewer.close(); // nothing open: nothing happens
  const drawing = previewer.render(ask), waiting = previewer.render(ask);
  const settled = Promise.allSettled([drawing, waiting]);
  await new Promise((done) => setTimeout(done, 20));
  assert.equal(made.windows.length, 1);
  assert.equal(made.windows[0].destroyed, false);
  const started = Date.now();
  previewer.close();
  assert.equal(made.windows[0].destroyed, true, 'the window is gone as soon as close() returns');
  assert.equal((await ses.handler(new Request(made.windows[0].url))).status, 404, 'and so is the token');
  const [a, b] = await soon(settled);
  assert.ok(Date.now() - started < 2000, 'neither waits for the time limit');
  assert.deepEqual([a.status, a.reason.message, b.status, b.reason.message], ['rejected', CLOSED.message, 'rejected', CLOSED.message]);
  assert.equal(made.windows.length, 1, 'the one waiting was never started');
  hang = false;
  assert.equal((await previewer.render(ask)).served, 1);
  assert.equal(made.windows.every((w) => w.destroyed), true);
});
