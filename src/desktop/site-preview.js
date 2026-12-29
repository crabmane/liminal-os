'use strict';
// The Web Studio's picture of a page: one page of a site, drawn in a hidden window and handed
// back as a PNG. The page is untrusted, so the window that draws it is given very little:
// - scripts are off, there is no preload, and the window is never shown and never leaves the page;
// - it has a session of its own, kept in memory, where every request is cancelled unless it is
//   for the picture being drawn right now, named by a random token that lives for that picture only;
// - the only files it is handed are the ones site-files.resolve finds inside the site folder,
//   each with a content policy that names the same token.
// A name lookup is not a request: a dns-prefetch line in a page passes that filter and that policy
// unseen. Nothing in this file stops it; main.js does, for the whole app, with host-resolver-rules.
// Nothing from Electron is required here. The session module and the window class are handed in,
// so a plain node test can load this file with stand-ins. Windows and macOS are untried.
const { randomBytes } = require('node:crypto');

const SCHEME = 'liminal-site';
const PARTITION = 'liminal-site-preview'; // no "persist:" in front, so nothing of it is kept on disk
const VIEWPORTS = Object.freeze([{ width: 375, height: 667 }, { width: 768, height: 1024 }, { width: 1280, height: 800 }].map(Object.freeze));
// For protocol.registerSchemesAsPrivileged, before the app is ready. Without "standard", a
// relative address in a page (style.css, img/a.png) does not resolve against the page's own.
const privileged = Object.freeze({ scheme: SCHEME, privileges: Object.freeze({ standard: true, secure: true }) });
const SETTLE = 250; // milliseconds between the end of loading and the picture
const PNG_MAX = 4 * 1024 * 1024;
const PAGE = /\.html?$/i;
const SLOW = 'The page took too long to draw and was stopped.';
const CLOSED = 'The preview was closed before the page was drawn. Ask for the picture again.';
const WIDTHS = `A page is drawn ${VIEWPORTS.slice(0, -1).map((v) => v.width).join(', ')} or ${VIEWPORTS.at(-1).width} pixels wide. Choose one of those widths.`;

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const pathOf = (rel) => { try { return '/' + rel.split('/').map(encodeURIComponent).join('/'); } catch { return null; } };
const policy = (token) => (token
  ? `default-src 'none'; img-src ${SCHEME}://${token} data:; style-src ${SCHEME}://${token} 'unsafe-inline'; font-src ${SCHEME}://${token}; media-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'`
  : "default-src 'none'; form-action 'none'; base-uri 'none'");

// One colour everywhere: nothing was drawn, or the page really is one flat colour.
function flat(image) {
  if (image.isEmpty()) return true;
  const px = image.toBitmap();
  for (let i = 4; i + 2 < px.length; i += 4) if (px[i] !== px[0] || px[i + 1] !== px[1] || px[i + 2] !== px[2]) return false;
  return true;
}

function createPreviewer({ session, BrowserWindow, timeoutMs = 10000, siteFiles = require('../harness/site-files') }) {
  let ses = null;    // the one session for every picture, made on first use
  let live = null;   // the picture being drawn: { token, workspace, folder, served, blocked }
  let cancel = null; // ends the picture being drawn
  let era = 0;       // goes up at close(), so a picture asked for before it is not drawn after it
  let queue = Promise.resolve();
  const open = new Set();

  const shut = (win) => { open.delete(win); if (!win.isDestroyed()) win.destroy(); };
  const reply = (status, body, type) => new Response(body, { status, headers: { ...(type && { 'content-type': type }),
    'x-content-type-options': 'nosniff', 'cache-control': 'no-store', 'content-security-policy': policy(live && live.token) } });

  // Serves one file of the site being drawn. Anything else is a file that is not there.
  function answer(request) {
    const now = live;
    let url = null;
    try { url = new URL(request.url); } catch { /* answered below */ }
    const file = now && url && request.method === 'GET' && url.host === now.token ? siteFiles.resolve(now.workspace, now.folder, url.pathname) : null;
    let body = null;
    if (file) try { body = siteFiles.read(file.abs, siteFiles.LIMITS.file); } catch { /* changed since it was found */ }
    if (!body) return reply(404, null);
    now.served++;
    return reply(200, body, file.type);
  }

  function previewSession() {
    if (ses) return ses;
    const s = session.fromPartition(PARTITION, { cache: false });
    // As in main.js: the spell checker would fetch a dictionary from outside, past the filter below.
    s.setSpellCheckerLanguages([]);
    s.setPermissionRequestHandler((_wc, _permission, cb) => cb(false));
    s.setPermissionCheckHandler(() => false);
    s.on('will-download', (e) => e.preventDefault());
    // No list of addresses in front of the function: with a list, the filter sees only the schemes
    // the list names, and file:, ws: and data: would pass unseen.
    s.webRequest.onBeforeRequest((details, cb) => {
      const mine = live !== null && typeof details.url === 'string' && details.url.startsWith(`${SCHEME}://${live.token}/`);
      if (!mine && live) live.blocked++;
      cb({ cancel: !mine });
    });
    // A handler on the default session does not reach another partition, so it is set on this one.
    s.protocol.handle(SCHEME, answer);
    return (ses = s);
  }

  async function attempt(mine, view, url, offscreen) {
    if (live !== mine) throw Error(CLOSED); // ended while it waited: no window is made after the end
    const win = new BrowserWindow({ show: false, width: view.width, height: view.height, useContentSize: true,
      webPreferences: { session: previewSession(), sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false, webSecurity: true,
        offscreen, disableDialogs: true, spellcheck: false, webgl: false, plugins: false } });
    open.add(win);
    try {
      const wc = win.webContents;
      wc.setWindowOpenHandler(() => ({ action: 'deny' }));
      const stay = (e) => { e.preventDefault(); mine.blocked++; };
      wc.on('will-navigate', stay);
      wc.on('will-redirect', stay);
      wc.setAudioMuted(true);
      try { await wc.loadURL(url); } catch { throw Error('The page could not be loaded, so there is no picture of it. Check the page and try again.'); }
      await wait(SETTLE);
      // A hidden page counts as visible while a capture is pending; stayHidden keeps it hidden.
      return await wc.capturePage(undefined, { stayHidden: true });
    } finally { shut(win); }
  }

  async function shoot(mine, view, url) {
    let offscreen = true;
    let picture = await attempt(mine, view, url, true);
    let blank = flat(picture);
    if (blank) {
      // Nothing came of drawing off screen on this computer, so the page is drawn once more in an
      // ordinary hidden window. The counts start again: they describe the picture handed back.
      offscreen = false;
      mine.served = 0;
      mine.blocked = 0;
      picture = await attempt(mine, view, url, false);
      blank = flat(picture);
    }
    const png = picture.toPNG();
    if (png.length > PNG_MAX) throw Error('The picture is too large to keep.');
    return { png, ...picture.getSize(), served: mine.served, blocked: mine.blocked, blank, offscreen };
  }

  async function draw({ workspace, folder, page, width } = {}, asked) {
    if (asked !== era) throw Error(CLOSED);
    const view = VIEWPORTS.find((v) => v.width === width);
    if (!view) throw Error(WIDTHS);
    const named = typeof page === 'string' ? pathOf(page) : null;
    const file = named ? siteFiles.resolve(workspace, folder, named) : null;
    if (!file || !PAGE.test(file.rel)) throw Error('That is not a page of this site. Choose one of the pages the site lists.');
    const mine = { token: randomBytes(16).toString('hex'), workspace, folder, served: 0, blocked: 0 };
    let timer;
    const ended = new Promise((_, reject) => { cancel = reject; timer = setTimeout(reject, timeoutMs, Error(SLOW)); });
    live = mine;
    try { return await Promise.race([shoot(mine, view, `${SCHEME}://${mine.token}${pathOf(file.rel)}`), ended]); } finally {
      clearTimeout(timer);
      cancel = null;
      live = null;
      for (const win of [...open]) shut(win);
    }
  }

  // One at a time, in the order asked.
  function render(request) {
    const asked = era;
    const run = queue.then(() => draw(request, asked));
    queue = run.catch(() => {});
    return run;
  }

  // Ends the picture being drawn and the ones waiting behind it. A later render() works as before.
  function close() {
    era++;
    if (cancel) cancel(Error(CLOSED));
    live = null;
    for (const win of [...open]) shut(win);
  }

  return { render, close };
}

module.exports = { SCHEME, VIEWPORTS, privileged, createPreviewer };
