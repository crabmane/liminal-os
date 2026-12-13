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
    // With and without a packaged build to run against: there is no Windows dialog here either way.
    for (const args of [[], ['--package', path.join(scripts, 'no-such-package')]]) {
      const run = spawnSync(process.execPath, [path.join(scripts, 'accept-native.js'), ...args], { encoding: 'utf8' });
      assert.equal(run.status, 0, args.join(' '));
      assert.match(run.stdout, /^SKIP the real Save As dialog is a Windows dialog/, args.join(' '));
    }
  });

// The run can be pointed at a packaged build with --package and the build's folder. A mistyped
// argument must not end in a run of the development build that reads like a run of the package,
// so anything else is refused before the run starts anything, on every system.
test('accept:native refuses every argument but --package with a folder', () => {
  for (const args of [['--pakage', 'release'], ['--package'], ['--package', ''], ['release'], ['--package', 'release', 'more']]) {
    const run = spawnSync(process.execPath, [path.join(scripts, 'accept-native.js'), ...args], { encoding: 'utf8' });
    assert.equal(run.status, 1, JSON.stringify(args));
    assert.match(run.stderr, /^Usage: node scripts\/accept-native\.js \[--package /, JSON.stringify(args));
    assert.equal(run.stdout, '', JSON.stringify(args));
  }
});

// A save can end on another file than the one the run entered: Windows may ignore the name, or the
// helper may stop after pressing Save. The run takes such an export away and names it, and that
// has to hold for every save it makes. The text is searched whole, so line ends do not matter.
test('every save through the real dialog is followed by the removal of an export that went astray', () => {
  const source = fs.readFileSync(path.join(scripts, 'accept-native.js'), 'utf8');
  // Every call except the definition, in order, so that each save is matched with the text up to the next call.
  const calls = [...source.matchAll(/exportThrough\(/g)].map((match) => match.index)
    .filter((at) => !source.slice(Math.max(0, at - 15), at).endsWith('async function '));
  const odd = calls.filter((at) => !/^exportThrough\(p, '(inspect|save|cancel)'/.test(source.slice(at)));
  assert.equal(odd.map((at) => source.slice(at, at + 40)).join(' | '), '', 'these calls do not name their step in the usual way, so they were not checked');
  const saves = calls.filter((at) => source.startsWith("exportThrough(p, 'save'", at));
  assert.ok(saves.length >= 3, `only ${saves.length} save steps were found`);
  const bare = [];
  for (const at of saves) {
    const name = /(\w+) = await $/.exec(source.slice(Math.max(0, at - 40), at));
    const next = calls.find((other) => other > at) ?? source.length;
    if (!name || !source.slice(at, next).includes(`discard(${name[1]}, receipt.patch)`)) bare.push(source.slice(at, at + 40));
  }
  assert.equal(bare.join(' | '), '', 'these saves are not followed by the removal before the next export');
});

// A Save As dialog that comes up after the helper stopped looking for it is still waited on by the app,
// so the run keeps it open and cancels it instead of forgetting it.
test('a dialog the helper did not see is kept open while the app still waits on one', () => {
  const source = fs.readFileSync(path.join(scripts, 'accept-native.js'), 'utf8');
  assert.match(source, /found === false\) open = \(await waiting\(\)\) > 0;/);
  assert.doesNotMatch(source, /found === false\)[^;\n]*open = false/);
  assert.match(source, /liminalSaveWaiting\+\+;\s*try \{[\s\S]*?\} finally \{ globalThis\.liminalSaveWaiting--; \}/);
});

// The last-resort stop ends the tree Playwright started, not the shell it hands back.
test('the run stops the whole process tree when the app does not close', () => {
  const source = fs.readFileSync(path.join(scripts, 'accept-native.js'), 'utf8');
  assert.match(source, /stopTree\(pid\)/);
  assert.equal(source.includes('proc.kill('), false, 'proc.kill ends only the shell on Windows');
});

// Two rules keep the helper from doing more than a step asked for. When it cancels, it answers only
// a prompt that the Save As dialog itself owns, never another dialog of the app. And it presses Save
// only while the name box holds exactly the path that was entered, so a box that completes or changes
// the text by itself stops the step instead of saving under another name.
test('when it cancels the helper answers only prompts of its own dialog, and it presses Save only on the exact name', () => {
  const source = fs.readFileSync(path.join(scripts, 'native-dialog.ps1'), 'utf8');
  const header = 'foreach (IntPtr other in TopLevel())';
  const sweeps = source.split(header);
  assert.equal(sweeps.length, 2, 'the helper should go through the other windows of the app in one place');
  // The loop's own body, found by matching its braces.
  const open = source.indexOf('{', source.indexOf(header));
  let depth = 0, close = open;
  for (; close < source.length; close++) { if (source[close] === '{') depth++; else if (source[close] === '}' && --depth === 0) break; }
  const body = source.slice(open, close + 1);
  const guard = body.indexOf('if (!OwnedBy(other, dialog)) { leftAlone++; continue; }');
  assert.ok(guard >= 0, 'the sweep does not skip a prompt its dialog does not own');
  const answersInFile = source.split('Answer(other,').length - 1;
  const answersAfterGuard = body.slice(guard).split('Answer(other,').length - 1;
  assert.ok(answersAfterGuard > 0, 'the place where a left-over prompt is answered was not found');
  assert.equal(answersInFile, answersAfterGuard, 'a prompt is answered outside the guarded part of the sweep');
  const callers = [...source.matchAll(/\bAnswer\((\w+),/g)].map((match) => match[1]);
  assert.deepEqual([...new Set(callers)].sort(), ['other', 'prompt'], 'Answer is given a window other than a swept prompt or the prompt after Save');
  assert.equal(source.includes('StartsWith(path'), false, 'a name that only starts with the entered path is accepted');
  assert.ok(source.includes('typed = shown == path;'), 'the first read of the name box is not an exact match');
  assert.ok(source.includes('if (shown != path) return '), 'the read before Save is not an exact match');
  // A second way of pressing Save is tried only while the dialog still shows the entered name.
  const loop = source.slice(source.indexOf('string[] ways'), source.indexOf('Put("pressedWith"'));
  const recheck = loop.indexOf('if (i > 0 && TextOf(nameBox) != path)');
  assert.ok(recheck >= 0 && recheck < loop.indexOf('Send(save, BM_CLICK'), 'Save can be pressed again on a dialog that is still busy with the first press');
});
