// scripts/accept-native.js works the real Windows Save As dialog through scripts/native-dialog.ps1.
// Neither can run here on every system, so these tests pin the two things that can be checked anywhere.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const scripts = path.join(__dirname, '..', 'scripts');

// Windows PowerShell 5.1 reads a script that has no byte-order mark in the PC's own code page, so a
// character outside ASCII would be read differently from one PC to the next.
test('the native dialog helper is plain ASCII', () => {
  const bytes = fs.readFileSync(path.join(scripts, 'native-dialog.ps1'));
  const at = bytes.findIndex((byte) => byte > 0x7e || (byte < 0x20 && ![0x09, 0x0a, 0x0d].includes(byte)));
  assert.equal(at, -1, at < 0 ? undefined : `byte ${at} is 0x${bytes[at].toString(16)}`);
});

test('accept:native says why it skips where there is no Windows dialog, and does not fail',
  { skip: process.platform === 'win32' ? 'on Windows the script runs the real dialog instead' : false }, () => {
    const run = spawnSync(process.execPath, [path.join(scripts, 'accept-native.js')], { encoding: 'utf8' });
    assert.equal(run.status, 0);
    assert.match(run.stdout, /^SKIP the real Save As dialog is a Windows dialog/);
  });
