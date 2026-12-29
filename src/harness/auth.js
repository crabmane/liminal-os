'use strict';
// The headless API's bearer token: 256 random bits in a file only the user can read,
// compared in constant time. The token never goes into a database, event or log.
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes, createHash, timingSafeEqual } = require('node:crypto');

const TOKEN_FILE = 'harness-token';
const FORMAT = /^[a-f0-9]{64}$/;

function readToken(file) {
  const info = fs.lstatSync(file);
  if (!info.isFile()) throw Error(`${file} is not a regular file. Delete it and start the harness again to make a new token.`);
  if (process.platform !== 'win32' && (info.mode & 0o077)) {
    throw Error(`${file} can be read by other users. Run: chmod 600 "${file}"`);
  }
  const token = fs.readFileSync(file, 'utf8').trim();
  if (!FORMAT.test(token)) throw Error(`${file} does not hold a valid token. Delete it and start the harness again to make a new one.`);
  return token;
}

// Returns the folder's token, making one the first time. The same holds for the worker
// secret (worker-secret), from which each enrolled worker's link key is derived.
function ensureToken(folder, name = TOKEN_FILE) {
  const file = path.join(folder, name);
  try {
    fs.writeFileSync(file, randomBytes(32).toString('hex') + '\n', { mode: 0o600, flag: 'wx' });
  } catch (e) { if (e.code !== 'EEXIST') throw e; }
  return { file, token: readToken(file) };
}

// The secrets the folder holds now, for whoever has to know one again in what came from outside: the
// API's token, the read-only observer's and the one the worker links are made from. One that is not
// there or cannot be read is left out.
const KEPT = [TOKEN_FILE, 'observer-token', 'worker-secret'];
const keptTokens = (folder) => KEPT.flatMap((name) => { try { return [readToken(path.join(folder, name))]; } catch { return []; } });

const digest = (s) => createHash('sha256').update(String(s)).digest();
// Constant-time check of an Authorization header against the token.
function authorized(header, token) {
  const m = typeof header === 'string' && /^Bearer ([a-f0-9]{64})$/.exec(header);
  return !!m && timingSafeEqual(digest(m[1]), digest(token));
}

module.exports = { ensureToken, readToken, keptTokens, authorized, TOKEN_FILE };
