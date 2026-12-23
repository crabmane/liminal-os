// scripts/install-electron.js downloads the Electron runtime for the hosted checks and tries again
// when the download fails. These tests stand in for the download, so none is made here.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { installElectron, TRIES, FIRST_WAIT } = require('../scripts/install-electron.js');

// A stand-in installer that gives the listed statuses in turn, with what was waited and said.
function standIn(statuses) {
  const seen = { runs: 0, waits: [], said: [] };
  return {
    seen,
    options: {
      run: () => statuses[seen.runs++],
      wait: async (ms) => { seen.waits.push(ms); },
      say: (line) => { seen.said.push(line); },
    },
  };
}

test('a download that works the first time is not repeated, waited for or remarked on', async () => {
  const { seen, options } = standIn([0]);
  assert.equal(await installElectron(options), 0);
  assert.deepEqual(seen, { runs: 1, waits: [], said: [] });
});

test('a download that fails twice is tried a third time, after a longer wait each time', async () => {
  const { seen, options } = standIn([1, 7, 0]);
  assert.equal(await installElectron(options), 0);
  assert.equal(seen.runs, 3);
  assert.deepEqual(seen.waits, [FIRST_WAIT, 2 * FIRST_WAIT]);
  assert.deepEqual(seen.said, [
    'ELECTRON_INSTALL_FAILED {"try":1,"of":6,"status":1}',
    'ELECTRON_INSTALL_FAILED {"try":2,"of":6,"status":7}',
  ]);
});

test('a download that keeps failing fails with the last status, and is not waited for after the last try', async () => {
  const { seen, options } = standIn([1, 1, 1, 1, 1, 9, 0]);
  assert.equal(await installElectron(options), 9);
  assert.equal(seen.runs, TRIES);
  assert.equal(TRIES, 6);
  assert.deepEqual(seen.waits, [1, 2, 4, 8, 16].map((times) => times * FIRST_WAIT));
  assert.equal(seen.said.length, 6);
});

test('an installer that could not start, or was ended by a signal, counts as a failure', async () => {
  for (const none of [null, undefined]) {
    const { seen, options } = standIn(Array(6).fill(none));
    assert.equal(await installElectron(options), 1);
    assert.equal(seen.runs, 6);
  }
});

// The script itself, started the way the workflows start it, against a stand-in installer in a
// copy of the layout. The stand-in counts its runs in a file and fails for the first `failures` of
// them with status 3. The waits between tries are real in the script; here a preloaded file makes
// every timer fire at once, so nothing in the script is changed to be tested.
function startProgram(failures) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-install-electron-'));
  try {
    fs.mkdirSync(path.join(root, 'scripts'));
    fs.mkdirSync(path.join(root, 'node_modules', 'electron'), { recursive: true });
    fs.copyFileSync(path.join(__dirname, '..', 'scripts', 'install-electron.js'), path.join(root, 'scripts', 'install-electron.js'));
    const count = path.join(root, 'node_modules', 'electron', 'runs');
    fs.writeFileSync(path.join(root, 'node_modules', 'electron', 'install.js'),
      `const fs = require("fs"); const file = ${JSON.stringify(count)};\n`
      + 'const runs = (fs.existsSync(file) ? Number(fs.readFileSync(file, "utf8")) : 0) + 1;\n'
      + `fs.writeFileSync(file, String(runs)); process.exit(runs <= ${failures} ? 3 : 0);\n`);
    const noWaiting = path.join(root, 'no-waiting.js');
    fs.writeFileSync(noWaiting, 'const real = setTimeout; global.setTimeout = (run, ms, ...rest) => real(run, 0, ...rest);\n');
    const run = spawnSync(process.execPath, ['--require', noWaiting, path.join(root, 'scripts', 'install-electron.js')], { encoding: 'utf8', windowsHide: true, timeout: 15000 });
    return { status: run.status, runs: Number(fs.readFileSync(count, 'utf8')), said: run.stdout.split(/\r?\n/).filter((line) => line.startsWith('ELECTRON_INSTALL_FAILED ')), stderr: run.stderr };
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

test('started as a program, it runs the installer in node_modules once and leaves with 0 when that works', () => {
  const run = startProgram(0);
  assert.deepEqual({ status: run.status, runs: run.runs, said: run.said }, { status: 0, runs: 1, said: [] }, run.stderr);
});

test('started as a program, it tries a failed download again and leaves with 0 once one works', () => {
  const run = startProgram(2);
  assert.deepEqual({ status: run.status, runs: run.runs }, { status: 0, runs: 3 }, run.stderr);
  assert.deepEqual(run.said, ['ELECTRON_INSTALL_FAILED {"try":1,"of":6,"status":3}', 'ELECTRON_INSTALL_FAILED {"try":2,"of":6,"status":3}']);
});

test('started as a program, it leaves with the installer\'s own status when every try fails', () => {
  const run = startProgram(99);
  assert.deepEqual({ status: run.status, runs: run.runs }, { status: 3, runs: 6 }, run.stderr);
  assert.equal(run.said.length, 6);
});
