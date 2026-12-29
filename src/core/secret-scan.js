'use strict';
// Looks through one project's workspace for text that looks like a secret. The same rules as the
// file tools: links are not followed, .git is not read. A finding says where and what kind, with at
// most the first three characters, and never the value.
const fs = require('node:fs'), path = require('node:path');
const { SECRETS, secretValues, readText } = require('../harness/tools');

const KEPT_OUT = /^(\.env(\.(?!example$|sample$|template$).+)?|id_(rsa|dsa|ecdsa|ed25519)|.+\.(pem|pfx|p12)|credentials\.json)$/i;
const KEY_HEADER = /-----BEGIN [A-Z ]*PRIVATE KEY-----/;
const PER_FILE = 1024 * 1024, MAX_FOUND = 200, MAX_ENTRIES = 20000;
const hint = (v) => v.slice(0, Math.min(3, Math.floor(v.length / 3))) + '...'; // never most of a short value

function scanText(text) {
  const found = [];
  text.split('\n').forEach((line, i) => {
    const add = (kind, value) => found.push({ line: i + 1, kind, hint: hint(value) });
    if (KEY_HEADER.test(line)) return add('private-key', '---');
    let known = 0;
    for (const re of SECRETS) for (const m of line.matchAll(re)) { add('key', m[0]); known++; }
    if (!known) for (const v of secretValues(line.slice(0, 20000))) add('assignment', v.value);
  });
  return found;
}

// cut: a limit stopped the look before the end. unread: files that were not read as text.
function scan(root, { limitFiles = 2000, limitBytes = 20 * PER_FILE } = {}) {
  const base = fs.realpathSync(root), found = [];
  let scanned = 0, bytes = 0, entries = 0, unread = 0, cut = false;
  const walk = (dir) => {
    let list;
    try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { unread++; return; }
    for (const e of list.sort((a, b) => a.name.localeCompare(b.name))) {
      if (cut) return;
      if (++entries > MAX_ENTRIES) { cut = true; return; }
      if (e.isSymbolicLink() || e.name === '.git') continue;
      const abs = path.join(dir, e.name);
      if (e.isDirectory()) { walk(abs); continue; }
      if (!e.isFile()) continue;
      if (scanned >= limitFiles || bytes >= limitBytes || found.length >= MAX_FOUND) { cut = true; return; }
      const file = path.relative(base, abs).split(path.sep).join('/');
      if (KEPT_OUT.test(e.name)) found.push({ file, line: null, kind: 'secret-file', hint: '' });
      scanned++;
      try {
        const r = readText(abs, Math.min(PER_FILE, limitBytes - bytes));
        bytes += Math.min(r.size, PER_FILE);
        if (r.cut) cut = bytes >= limitBytes || cut;
        if (r.cut) unread++;
        for (const f of scanText(r.text)) if (found.length < MAX_FOUND) found.push({ file, ...f });
      } catch { unread++; }
    }
  };
  walk(base);
  return { found, scanned, unread, cut };
}

module.exports = { scan, scanText };
