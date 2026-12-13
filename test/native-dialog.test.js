// scripts/accept-native.js works the real Windows Save As dialog through scripts/native-dialog.ps1.
// Neither can run here on every system, so these tests pin the four things that can be checked anywhere.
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

// A save can end on another file than the one the run entered: Windows may ignore the name, or the
// helper may stop after pressing Save. The run takes such an export away and names it, and that
// has to hold for every save it makes. The text is searched whole, so line ends do not matter.
test('every save through the real dialog is followed by the removal of an export that went astray', () => {
  const source = fs.readFileSync(path.join(scripts, 'accept-native.js'), 'utf8');
  const saves = [...source.matchAll(/(\w+) = await exportThrough\(p, 'save'/g)].map((match) => match[1]);
  assert.ok(saves.length >= 3, `only ${saves.length} save steps were found`);
  const bare = saves.filter((name) => !source.includes(`discard(${name}, receipt.patch)`));
  assert.equal(bare.join(', '), '', 'these saves are never followed by the removal');
});

// Two rules keep the helper from doing more than a step asked for. When it cancels, it answers only
// a prompt that the Save As dialog itself owns, never another dialog of the app. And it presses Save
// only while the name box holds exactly the path that was entered, so a box that completes or changes
// the text by itself stops the step instead of saving under another name.
test('when it cancels the helper answers only prompts of its own dialog, and it presses Save only on the exact name', () => {
  const source = fs.readFileSync(path.join(scripts, 'native-dialog.ps1'), 'utf8');
  const sweeps = source.split('foreach (IntPtr other in TopLevel())');
  assert.equal(sweeps.length, 2, 'the helper should go through the other windows of the app in one place');
  const owned = sweeps[1].indexOf('if (!OwnedBy(other, dialog))');
  const answered = sweeps[1].indexOf('Answer(other,');
  assert.ok(answered > 0, 'the place where a left-over prompt is answered was not found');
  assert.ok(owned >= 0 && owned < answered, 'a prompt is answered before it is known to belong to the dialog');
  assert.equal(sweeps[0].includes('Answer(other,'), false, 'a prompt is answered outside that place');
  assert.equal(source.includes('StartsWith(path'), false, 'a name that only starts with the entered path is accepted');
  assert.ok(source.includes('typed = shown == path;'), 'the first read of the name box is not an exact match');
  assert.ok(source.includes('if (shown != path) return '), 'the read before Save is not an exact match');
});
