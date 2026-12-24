// Downloads the pinned Electron runtime for the hosted checks, and tries again when the download
// fails. `node_modules/electron/install.js` fetches the runtime once; one hosted run stopped there
// with "TypeError: fetch failed" before any check of the change had started. A download that keeps
// failing still fails the step, with the installer's own exit status. Another run was refused with
// "Response code 403" on three tries within half a minute, so the tries now span five minutes.
const { spawnSync } = require('child_process');
const path = require('path');

const TRIES = 6;
// The wait before the second try, in milliseconds. Each later wait is twice the one before.
const FIRST_WAIT = 10000;

const installer = path.join(__dirname, '..', 'node_modules', 'electron', 'install.js');

// Runs the installer once and gives its exit status. A run that could not start, or was ended by a
// signal, has no status; that counts as a failure.
function runInstaller() {
  const run = spawnSync(process.execPath, [installer], { stdio: 'inherit', windowsHide: true });
  if (run.error) console.error(String(run.error));
  return run.status;
}

// Gives 0 as soon as a try succeeds, and otherwise the last try's status (1 where it had none).
async function installElectron({ run = runInstaller, wait = (ms) => new Promise((done) => setTimeout(done, ms)), say = console.log, tries = TRIES } = {}) {
  let status = 1;
  for (let attempt = 1; attempt <= tries; attempt += 1) {
    const result = run();
    if (result === 0) return 0;
    status = Number.isInteger(result) && result !== 0 ? result : 1;
    say('ELECTRON_INSTALL_FAILED ' + JSON.stringify({ try: attempt, of: tries, status }));
    if (attempt < tries) await wait(FIRST_WAIT * 2 ** (attempt - 1));
  }
  return status;
}

module.exports = { installElectron, TRIES, FIRST_WAIT };

if (require.main === module) installElectron().then((status) => { process.exitCode = status; });
