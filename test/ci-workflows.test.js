// The two acceptance workflows cancel an older run when a newer one starts in the same group. What
// the group is named after decides which runs can cancel each other, and nothing shows a mistake
// there until a run is lost, so the rule is pinned here.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const folder = path.join(__dirname, '..', '.github', 'workflows');

test('each acceptance workflow groups its runs by pull request number, or by run on main', () => {
  for (const name of ['linux.yml', 'windows.yml']) {
    // A Windows checkout has \r\n line ends.
    const lines = fs.readFileSync(path.join(folder, name), 'utf8').split(/\r?\n/);
    const groups = lines.filter((line) => /^\s*group:/.test(line)).map((line) => line.trim());
    // A pull request's number is its own. A branch name is not: pull requests from two forks can
    // carry the same one, and all pushes to main share one ref.
    assert.deepEqual(groups, [`group: ${path.parse(name).name}-\${{ github.event.pull_request.number || github.run_id }}`], name);
    assert.equal(lines.filter((line) => /^\s*cancel-in-progress:\s*true\s*$/.test(line)).length, 1, name + ' no longer cancels the older run of a group');
  }
});

// The Windows job works the real Save As dialog twice: in the development build, and in the packaged
// build once that is made. The second run only shows something about the package when it comes after
// the packaging step, names the package's folder, fails the step when the run fails, and counts a
// step that Windows kept from being exercised as a failure.
test('the Windows job works the real Save As dialog in the packaged build, after packaging and strictly', () => {
  const text = fs.readFileSync(path.join(folder, 'windows.yml'), 'utf8').replace(/\r\n/g, '\n');
  const steps = text.split(/\n      - /).slice(1);
  const built = steps.findIndex((step) => /(^|\n +)run: npm run package:win(\n|$)/.test(step));
  const packaged = steps.filter((step) => step.includes('accept-native.js --package '));
  assert.ok(built >= 0, 'the packaging step was not found');
  assert.equal(packaged.length, 1, 'there should be one Save As run against the packaged build');
  const [run] = packaged;
  assert.ok(steps.indexOf(run) > built, 'the Save As run against the package starts before the package is made');
  assert.match(run, /\n +LIMINAL_NATIVE_STRICT: '1'(\n|$)/, 'the run against the package is not strict');
  assert.match(run, /\$package = \(Get-ChildItem release -Directory \| Select-Object -First 1\)\.FullName\n/, 'the run against the package does not take the folder the packaging step made');
  assert.match(run, /node scripts\/accept-native\.js --package \$package\n +if \(\$LASTEXITCODE -ne 0\) \{ throw /, 'a failed run would not fail the step');
  // The development run stays as it was, and stays strict too.
  const development = steps.filter((step) => /\n +run: npm run accept:native\n/.test(step));
  assert.equal(development.length, 1, 'the Save As run against the development build is gone');
  assert.match(development[0], /\n +LIMINAL_NATIVE_STRICT: '1'/, 'the development run is not strict');
});

// INSTALL.md sends people to the artifacts of a passing run, so the ZIP kept there has to be the one
// of the folder that the run tested, and it has to come out the same when it is made again.
test('the Windows job keeps the ZIP of the folder it tested, after opening it and making it again', () => {
  const text = fs.readFileSync(path.join(folder, 'windows.yml'), 'utf8').replace(/\r\n/g, '\n');
  const steps = text.split(/\n      - /).slice(1);
  const zipped = steps.filter((step) => step.includes('release-check.js archive $package'));
  assert.equal(zipped.length, 1, 'there should be one step that makes the release ZIP');
  const [run] = zipped, at = steps.indexOf(run);
  for (const [i, step] of steps.entries()) if (/smoke-windows\.ps1|accept-native\.js --package/.test(step)) assert.ok(i < at, 'the ZIP is made before the folder is tested');
  assert.match(run, /archive \$package\n +if \(\$LASTEXITCODE -ne 0\) \{ throw /, 'a ZIP that was not made would not fail the step');
  assert.match(run, /Expand-Archive -LiteralPath "\$package\.zip" -DestinationPath \$opened\n +node scripts\/package-win\.js --verify \(Join-Path \$opened \(Split-Path \$package -Leaf\)\)\n +if \(\$LASTEXITCODE -ne 0\) \{ throw /, 'the opened copy is not checked');
  assert.match(run, /\$report = node scripts\/release-check\.js \| Out-String\n +\$failed = \$LASTEXITCODE\n[^]*if \(\$failed -ne 0\) \{ throw /, 'failed release checks would not fail the step');
  assert.match(run, /\$again = \(\$report \| ConvertFrom-Json\)\.archiveSha256\n +if \(\$tested -ne \$again\) \{ throw /, 'the tested ZIP is not held against the fresh one');
  const kept = steps[at + 1] || '';
  assert.match(kept, /^uses: actions\/upload-artifact@[0-9a-f]{40} /);
  assert.match(kept, /\n +path: release\/\*\.zip\n +if-no-files-found: error\n/, 'the ZIP is not kept, or its absence would pass');
});

// The Electron runtime is downloaded once per job. One hosted run stopped at that download before
// any check had started, so each job now goes through scripts/install-electron.js, which tries
// again. A job that calls the installer directly would be back to one try.
test('each Electron job downloads the runtime through the script that tries again', () => {
  for (const name of ['linux.yml', 'macos.yml', 'windows.yml']) {
    const text = fs.readFileSync(path.join(folder, name), 'utf8').replace(/\r\n/g, '\n');
    assert.equal(text.split('\n').filter((line) => /^ +run: node scripts\/install-electron\.js$/.test(line)).length, 1, name + ' does not download the runtime through the script, once');
    assert.doesNotMatch(text, /node_modules\/electron\/install\.js/, name + ' calls the installer directly');
  }
});

// The other window runs draw with Chromium's software renderer. This job is the only one in which
// Direct3D and Metal read the shaders of the city's Cinematic look, so it has to ask for them by
// name and to fail when it gets something else.
test('the look job draws through Direct3D and Metal, and fails when it is given another renderer', () => {
  const text = fs.readFileSync(path.join(folder, 'city-look.yml'), 'utf8').replace(/\r\n/g, '\n');
  assert.match(text, /os: windows-2025, angle: d3d11-warp, expect: Direct3D11 /);
  assert.match(text, /os: macos-15, angle: metal, expect: Metal /);
  assert.match(text, /run: node scripts\/check-look\.js --angle \$\{\{ matrix\.angle \}\} --expect \$\{\{ matrix\.expect \}\} /);
  assert.match(text, /run: node scripts\/install-electron\.js\n/);
  assert.match(text, /group: city-look-\$\{\{ github\.event\.pull_request\.number \|\| github\.run_id \}\}\n/);
});
