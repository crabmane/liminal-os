'use strict';
// A site is a folder of files inside a project's workspace. This file lists and hashes that
// folder, hands single files to the preview window, and copies the site to a new folder.
// - Only ordinary files count. A link, a pipe, a socket or a device is never followed or opened,
//   and a repository folder (.git) is never entered. Each is reported as skipped instead.
// - The hash covers every listed file's name, length and bytes in one fixed order, so the same
//   files give the same hash whatever order they were made in.
// - Passing a limit is an error, never a shorter list: a hash of part of a site would stand for
//   files nobody listed.
// File names and contents come from the project and are untrusted. Nothing here runs or parses
// them; a name is only compared, joined and reported.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const tools = require('./tools');

const MB = 1024 * 1024;
const LIMITS = Object.freeze({ files: 200, bytes: 20 * MB, file: 5 * MB, pages: 50, depth: 6 });
// What the preview serves, by extension. A file of any other kind is listed and hashed, never served.
const TYPES = Object.freeze({ '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
  '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' });
const PART = /^[a-z0-9][a-z0-9._-]{0,59}$/i;
const PAGE = /\.html?$/i;
const NOFOLLOW = fs.constants.O_NOFOLLOW || 0;
const NONBLOCK = fs.constants.O_NONBLOCK || 0;
const FOLDER = 'Give the site a folder inside the project, such as site or sites/quay: letters, digits, dots, dashes and underscores.';
// For judging a folder's name alone: nothing exists under this root, so tools.inside looks at no file.
const NOWHERE = path.join(__dirname, 'no-such-folder');

const size = (n) => (n >= MB ? `${+(n / MB).toFixed(1)} MB` : n >= 1024 ? `${+(n / 1024).toFixed(1)} KB` : `${n} bytes`);
const typeOf = (rel) => { const ext = path.posix.extname(rel).toLowerCase(); return Object.hasOwn(TYPES, ext) ? TYPES[ext] : null; };
const byRel = (a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0); // code units, never the computer's language
const within = (outer, inner) => inner === outer || inner.startsWith(outer + path.sep);
const refusal = (why, message) => Object.assign(Error(message), { why });

function folderName(text) {
  const parts = typeof text === 'string' ? text.trim().replace(/\\/g, '/').replace(/\/$/, '').split('/') : [];
  if (!parts.length || parts.length > 3 || !parts.every((p) => PART.test(p))) throw Error(FOLDER);
  try { tools.inside(NOWHERE, parts.join('/')); } catch { throw Error(FOLDER); }
  return parts.join('/');
}

// The site folder itself: a real folder, reached from the workspace without passing a link.
function siteFolder(workspace, folder) {
  const name = folderName(folder);
  let root, top, st;
  try { root = fs.realpathSync(workspace); top = tools.inside(root, name).abs; st = fs.lstatSync(top); } catch (e) {
    if (e.code === 'ENOENT') throw Error(`There is no folder ${name}/ in this project yet.`);
  }
  if (!st || !st.isDirectory()) throw Error(`${name}/ is not a real folder. A site has to be an ordinary folder inside the project, not a link or a file.`);
  return { name, root, top };
}

// tools.inside is the one judge of names. Its sentence tells a repository folder from the rest.
function refusedName(dir, name) {
  try { return tools.inside(dir, name).rel === name ? null : 'name not allowed'; } catch (e) {
    return /repository folder/.test(e.message) ? 'repository folder' : 'name not allowed';
  }
}

// Opened without following a link and without waiting, then judged by what was opened: a file
// swapped for a link, a pipe or a device after it was listed is refused, and a pipe cannot hang.
function read(abs, max) {
  const fd = fs.openSync(abs, fs.constants.O_RDONLY | NOFOLLOW | NONBLOCK);
  try {
    const st = fs.fstatSync(fd);
    if (!st.isFile()) throw refusal('not a file', 'That is not a file.');
    if (st.size > max) throw refusal('too large', `That file is larger than ${size(max)}.`);
    const buf = Buffer.alloc(st.size);
    let n = 0;
    while (n < buf.length) { const got = fs.readSync(fd, buf, n, buf.length - n, n); if (!got) break; n += got; }
    return buf.subarray(0, n);
  } finally { fs.closeSync(fd); }
}

// Lists and hashes one real folder. Depth counts folders below it.
function survey(top, lim) {
  const found = [], skipped = [];
  const walk = (dir, prefix, level) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const rel = prefix + e.name;
      const why = e.isSymbolicLink() ? 'link' : refusedName(dir, e.name) || (e.isDirectory() || e.isFile() ? null : 'not a file');
      if (why) { skipped.push({ rel, why }); continue; }
      if (e.isDirectory()) {
        if (level >= lim.depth) throw Error(`The site has folders nested deeper than ${lim.depth} levels, which is the most a site may have. Move the files in ${rel}/ closer to the top.`);
        walk(path.join(dir, e.name), rel + '/', level + 1);
      } else {
        if (found.length >= lim.files) throw Error(`The site has more than ${lim.files} files, which is the most a site may hold. Take some files out and try again.`);
        found.push({ rel, abs: path.join(dir, e.name) });
      }
    }
  };
  walk(top, '', 0);
  const hash = createHash('sha256'), files = [];
  let bytes = 0;
  for (const f of found.sort(byRel)) {
    let data;
    try { data = read(f.abs, lim.file); } catch (e) {
      if (e.code === 'ELOOP' || e.code === 'EMLINK') { skipped.push({ rel: f.rel, why: 'link' }); continue; }
      if (e.why === 'not a file') { skipped.push({ rel: f.rel, why: e.why }); continue; }
      if (e.why === 'too large') throw Error(`${f.rel} is larger than ${size(lim.file)}, which is the most one file of a site may be. Make it smaller or take it out of the site.`);
      throw Error(`${f.rel} could not be read. Check that the file can be opened, then try again.`);
    }
    bytes += data.length;
    if (bytes > lim.bytes) throw Error(`The site holds more than ${size(lim.bytes)} in all, which is the most a site may hold. Take some files out or make them smaller.`);
    hash.update(Buffer.from(f.rel, 'utf8')).update(`\0${data.length}\0`).update(data);
    files.push({ rel: f.rel, bytes: data.length, type: typeOf(f.rel) });
  }
  const pages = files.filter((f) => PAGE.test(f.rel)).map((f) => f.rel);
  if (pages.length > lim.pages) throw Error(`The site has more than ${lim.pages} pages, which is the most a site may hold. Take some pages out and try again.`);
  return { files, pages, bytes, sha: hash.digest('hex'), skipped: skipped.sort(byRel) };
}

function scan(workspace, folder, { limits } = {}) {
  const { name, top } = siteFolder(workspace, folder);
  return { folder: name, ...survey(top, { ...LIMITS, ...limits }) };
}

// From the path part of an address to one servable file inside the site, or null. Never throws:
// the preview answers every refusal the same way, as a file that is not there.
function resolve(workspace, folder, pathname, { limits } = {}) {
  try {
    let rel = decodeURIComponent(pathname).replace(/^\//, ''); // decoded once: "%252e" stays a name
    if (/[\x00-\x1f\x7f\\]/.test(rel)) return null;
    if (rel === '' || rel.endsWith('/')) rel += 'index.html';
    if (rel.split('/').some((p) => p === '' || p === '.' || p === '..')) return null;
    const at = tools.inside(fs.realpathSync(workspace), `${folderName(folder)}/${rel}`);
    const st = fs.lstatSync(at.abs), type = typeOf(rel);
    if (!st.isFile() || !type || st.size > { ...LIMITS, ...limits }.file) return null;
    return { abs: at.abs, rel, type, bytes: st.size };
  } catch { return null; }
}

// The real path of a place that may not exist yet: its nearest existing parent's, then the rest as written.
function realPlace(abs) {
  const rest = [];
  for (let at = abs; ; at = path.dirname(at)) {
    try { return path.join(fs.realpathSync.native(at), ...rest); } catch (e) {
      if (e.code !== 'ENOENT' || path.dirname(at) === at) throw e;
      rest.unshift(path.basename(at));
    }
  }
}

// Copies the site as it was scanned into a new or empty folder, then scans the copy to see that
// it is the same. Nothing is overwritten and nothing is removed, here or in the site.
function exportTo(workspace, folder, dest, { limits } = {}) {
  const lim = { ...LIMITS, ...limits };
  if (typeof dest !== 'string' || dest.includes('\0') || !path.isAbsolute(dest)) throw Error('Give the full path of a new or empty folder to copy the site into.');
  const out = path.resolve(dest);
  const { top } = siteFolder(workspace, folder);
  const site = survey(top, lim);
  let real, st;
  try { real = realPlace(out); st = fs.lstatSync(out, { throwIfNoEntry: false }); } catch { throw Error(`${out} cannot be reached. Choose a new or empty folder.`); }
  const realTop = fs.realpathSync.native(top);
  if (within(realTop, real)) throw Error('The copy cannot go inside the site folder itself. Choose a new or empty folder outside the site.');
  if (within(real, realTop)) throw Error(`${out} holds the site folder, so the copy cannot go there. Choose a new or empty folder somewhere else.`);
  if (st && !st.isDirectory()) throw Error(`${out} is not a folder. Choose a new or empty folder.`);
  if (st && fs.readdirSync(out).length) throw Error(`${out} is not empty. Choose a new or empty folder, so that nothing is overwritten.`);
  for (const f of site.files) {
    const parts = f.rel.split('/');
    try {
      fs.mkdirSync(path.dirname(path.join(out, ...parts)), { recursive: true });
      fs.writeFileSync(path.join(out, ...parts), read(path.join(top, ...parts), lim.file), { flag: 'wx' }); // wx: an existing file is an error, never replaced
    } catch { throw Error(`The copy stopped at ${f.rel}, which could not be read or written. Nothing was removed; look in ${out}.`); }
  }
  if (!site.files.length) fs.mkdirSync(out, { recursive: true });
  if (survey(out, lim).sha !== site.sha) throw Error(`The copy does not match the site. Nothing was removed; look in ${out}.`);
  return { files: site.files.length, bytes: site.bytes, sha: site.sha, dest: out, skipped: site.skipped };
}

module.exports = { LIMITS, TYPES, folderName, scan, resolve, read, exportTo };
