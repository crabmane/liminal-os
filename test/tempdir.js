'use strict';
// Temporary folders for tests, removed once every test in the file has finished.
//
// Windows cannot remove a folder while a file inside it is open, and node:test runs a test's
// after-hooks in the order they were added and stops at the first one that throws. A folder
// removed in its own hook, added before the hook that closes the database inside it, therefore
// failed on Windows, and the hooks after it never ran: runners, servers and timers stayed up
// until hosted CI cancelled the job. Folders handed to removeLater() are removed by one hook at
// the end of the file, after every test's own hooks have closed what they opened.
//
// On Linux an open file does not stop the removal, so the same hook first looks for files this
// process still holds open inside the folder and fails the file if it finds one: the leak that
// would break Windows shows up on Linux too.
const { after } = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const folders = [];

function openInside(dir) {
  if (process.platform !== 'linux' || !fs.existsSync(dir)) return [];
  const real = fs.realpathSync(dir);
  const open = [];
  for (const fd of fs.readdirSync('/proc/self/fd')) {
    let target;
    try { target = fs.readlinkSync(path.join('/proc/self/fd', fd)); } catch { continue; }
    if (target === real || target.startsWith(real + path.sep)) open.push(target);
  }
  return open;
}

after(() => {
  const open = [];
  for (const dir of folders.splice(0)) {
    open.push(...openInside(dir));
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
  if (open.length) throw new Error(`A test left files open, which Windows cannot remove:\n${[...new Set(open)].join('\n')}`);
});

function removeLater(dir) { folders.push(dir); return dir; }
function tempDir(prefix) { return removeLater(fs.mkdtempSync(path.join(os.tmpdir(), prefix))); }

module.exports = { removeLater, tempDir, openInside };
