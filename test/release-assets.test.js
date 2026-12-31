'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { tempDir } = require('./tempdir');
const { WORKFLOWS, expected, judge, readSums, notes, gather } = require('../scripts/release-assets');

const ROOT = path.resolve(__dirname, '..');
const COMMIT = 'a'.repeat(40), run = { id: 7, status: 'completed' };
const good = { name: 'x64', conclusion: 'success', runner_name: 'hosted', steps: [{}] };
const hasZip = (() => { try { execFileSync('zip', ['-v'], { stdio: 'ignore' }); execFileSync('unzip', ['-v'], { stdio: 'ignore' }); return true; } catch { return false; } })();

test('only a check that passed counts, and a check without a machine is told apart from a failed one', () => {
  assert.deepEqual(judge('Linux', run, [good]), { refused: [], unrun: [] });
  assert.match(judge('Linux', undefined, []).refused[0], /no run of main/);
  assert.match(judge('Linux', { ...run, status: 'in_progress' }, [good]).refused[0], /still running/);
  assert.match(judge('Linux', run, []).refused[0], /no jobs/);
  for (const conclusion of ['failure', 'timed_out', 'skipped', 'neutral', 'action_required', null])
    assert.equal(judge('Linux', run, [good, { ...good, conclusion }]).refused.length, 1, String(conclusion));
  // Stopped after it started, by a person or by a time limit: a failure, not a missing machine.
  assert.equal(judge('macOS', run, [{ ...good, conclusion: 'cancelled' }]).refused.length, 1);
  assert.deepEqual(judge('macOS', run, [{ name: 'arm64', conclusion: 'cancelled', runner_name: '', steps: [] }]), { refused: [], unrun: ['macOS: arm64'] });
});

test('checksum lines name plain files once', () => {
  assert.equal(readSums(`${'0'.repeat(64)}  a.zip\n`).get('a.zip'), '0'.repeat(64));
  for (const bad of [`${'0'.repeat(64)}  ../a.zip`, `${'0'.repeat(63)}  a.zip`, `${'0'.repeat(64)}  a\n${'1'.repeat(64)}  a`]) assert.throws(() => readSums(bad), /Not a checksum line/);
});

test('the notes name every check that never ran and every download left out', () => {
  const args = { commit: COMMIT, repo: 'o/r', runs: [{ label: 'Linux', id: 7 }], unrun: [], missing: [], sums: new Map([['a.zip', '0'.repeat(64)]]) };
  const plain = notes('# v1\n', args);
  assert.match(plain, /^# v1\n/); assert.match(plain, /actions\/runs\/7/); assert.match(plain, /not code-signed/);
  assert.doesNotMatch(plain, /Not checked|Not in this release/);
  const open = notes('# v1\n', { ...args, unrun: ['macOS: arm64'], missing: ['Mac with Apple silicon'] });
  assert.match(open, /Not checked on this commit[^]*- macOS: arm64/); assert.match(open, /Not in this release[^]*- Mac with Apple silicon/);
});

// A small stand-in for GitHub: real ZIPs, real digests, the same addresses.
function hosted(change = {}) {
  const root = tempDir('release-root-'), store = tempDir('release-store-');
  fs.mkdirSync(path.join(root, 'docs', 'releases'), { recursive: true });
  fs.writeFileSync(path.join(root, 'package.json'), '{"version":"9.9.9"}');
  fs.mkdirSync(path.join(root, 'editions', 'godot'), { recursive: true });
  fs.writeFileSync(path.join(root, 'editions', 'godot', 'project.godot'),
    change.project ?? '[application]\r\nconfig/version="9.9.9"\r\n[display]\r\n');
  if (change.written !== false) fs.writeFileSync(path.join(root, 'docs', 'releases', 'v9.9.9.md'), '# LIMINAL OS 9.9.9\n');
  const artifacts = [], jobs = change.jobs || {};
  for (const [i, want] of expected('9.9.9').entries()) {
    if (change.without === want.artifact) continue;
    const dir = path.join(store, want.artifact); fs.mkdirSync(dir);
    for (const name of want.files) fs.writeFileSync(path.join(dir, name), `bytes of ${name}`);
    if (want.sums) fs.writeFileSync(path.join(dir, want.sums), want.files.map(n => `${crypto.createHash('sha256').update(change.wrongSum === want.artifact ? 'other' : `bytes of ${n}`).digest('hex')}  ${n}\n`).join(''));
    if (change.extra === want.artifact) fs.writeFileSync(path.join(dir, 'extra.exe'), 'x');
    const zip = `${dir}.zip`; execFileSync('zip', ['-q', '-r', zip, '.'], { cwd: dir });
    artifacts.push({ id: i + 1, name: want.artifact, workflow: want.workflow, zip, expired: change.expired === want.artifact, created_at: '2026-01-01T00:00:00Z', digest: `sha256:${crypto.createHash('sha256').update(change.changed === want.artifact ? 'other' : fs.readFileSync(zip)).digest('hex')}` });
  }
  const calls = [];
  const gh = args => {
    calls.push(args);
    const url = args[1], n = Number(url.match(/runs\/(\d+)/)?.[1]);
    const file = url.match(/workflows\/([a-z]+\.yml)\/runs/)?.[1];
    if (file) return Buffer.from(JSON.stringify({ workflow_runs: change.runs?.[file] || (change.noRun === file ? [] : [{ id: WORKFLOWS.findIndex(w => w[0] === file) + 1, run_number: 1, event: 'push', status: 'completed' }]) }));
    if (/\/jobs\?/.test(url)) return Buffer.from(JSON.stringify({ jobs: jobs[WORKFLOWS[n - 1][0]] || [good] }));
    if (/\/artifacts\?/.test(url)) return Buffer.from(JSON.stringify({ artifacts: artifacts.filter(a => a.workflow === WORKFLOWS[n - 1][0]) }));
    return fs.readFileSync(artifacts.find(a => a.id === Number(url.match(/artifacts\/(\d+)\/zip/)[1])).zip);
  };
  const folder = path.join(store, 'out');
  return { calls, folder, go: unrunOk => gather(COMMIT, folder, { unrunOk, repo: 'o/r', root, gh }) };
}

test('a commit whose checks all passed gives nine files, their checksums and the notes', { skip: !hasZip && 'needs zip and unzip' }, () => {
  const h = hosted(), result = h.go(false);
  assert.equal(result.files.length, 9); assert.deepEqual(result.missing, []);
  assert.deepEqual(fs.readdirSync(h.folder).sort(), [...result.files, 'RELEASE_NOTES.md', 'SHA256SUMS.txt'].sort());
  for (const [name, sum] of readSums(fs.readFileSync(path.join(h.folder, 'SHA256SUMS.txt'), 'utf8'))) assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(h.folder, name))).digest('hex'), sum);
  // It reads: every call is a plain GET.
  for (const call of h.calls) { assert.equal(call.length, 2); assert.equal(call[0], 'api'); }
  assert.throws(() => h.go(false), /already there/);
});

test('anything that is not what the runs made refuses, and leaves no folder', { skip: !hasZip && 'needs zip and unzip' }, () => {
  const failed = [{ ...good, conclusion: 'failure' }], unrun = [{ name: 'arm64', conclusion: 'cancelled', runner_name: '', steps: [] }];
  for (const [change, says, unrunOk] of [
    [{ project: '[application]\nconfig/version="9.9.8"\n' }, /Godot 2D application version/, true],
    [{ project: '[display]\nconfig/version="9.9.9"\n' }, /Godot 2D application version/, false],
    [{ project: '[application]\nconfig/version="9.9.9"\nconfig/version="9.9.8"\n' }, /Godot 2D application version/, false],
    [{ jobs: { 'linux.yml': failed } }, /ended as failure/, true], [{ noRun: 'godot.yml' }, /no run of main/, true],
    [{ jobs: { 'macos.yml': unrun } }, /cancelled before a machine was assigned/, false], [{ without: 'linux-x64' }, /kept no such download/, true],
    [{ runs: { 'godot.yml': [{ id: 4, run_number: 9, event: 'pull_request', status: 'completed' }] } }, /Godot previews: no run of main/, true],
    [{ runs: { 'godot.yml': [{ id: 4, run_number: 1, event: 'push', status: 'completed' }, { id: 4, run_number: 2, event: 'workflow_dispatch', status: 'in_progress' }] } }, /still running/, true],
    [{ expired: 'windows-x64' }, /kept no such download/, true], [{ without: 'macos-arm64' }, /kept no such download/, true],
    [{ changed: 'windows-x64' }, /not the file that GitHub kept/, true], [{ wrongSum: 'macos-x64' }, /wrote a checksum for/, true],
    [{ extra: 'linux-arm64' }, /expected/, true], [{ written: false }, /needs its notes/, true]
  ]) { const h = hosted(change); assert.throws(() => h.go(unrunOk), says, JSON.stringify(change)); assert.equal(fs.existsSync(h.folder), false); }
  assert.throws(() => gather('main', 'x'), /40-character/);
});

test('a run of main that a person started by hand counts like one that a push started', { skip: !hasZip && 'needs zip and unzip' }, () => {
  const h = hosted({ runs: { 'godot.yml': [{ id: 4, run_number: 3, event: 'workflow_dispatch', status: 'completed' }, { id: 99, run_number: 8, event: 'pull_request', status: 'completed' }] } });
  assert.equal(h.go(false).files.length, 9);
});

test('the owner can accept checks that were cancelled before they had a machine, and the notes say so', { skip: !hasZip && 'needs zip and unzip' }, () => {
  const h = hosted({ without: 'macos-arm64', jobs: { 'macos.yml': [good, { name: 'acceptance (arm64)', conclusion: 'cancelled', runner_name: '', steps: [] }] } });
  const result = h.go(true);
  assert.equal(result.files.length, 8); assert.deepEqual(result.missing, ['Mac with Apple silicon']);
  const text = fs.readFileSync(path.join(h.folder, 'RELEASE_NOTES.md'), 'utf8');
  assert.match(text, /- macOS: acceptance \(arm64\)[^]*- Mac with Apple silicon/);
  // GitHub's answer does not say whether it had no machine or a person cancelled the job, so neither do the notes.
  assert.match(text, /cancelled before a machine was assigned/); assert.doesNotMatch(text, /no machine free/);
});

test('the release workflow starts by hand, publishes only after the owner approves, and only its last job may write', () => {
  const text = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'release.yml'), 'utf8');
  const on = text.match(/^on:\n([^]*?)\n(?=\S)/m)[1];
  assert.deepEqual(on.match(/^ {2}\S+/gm), ['  workflow_dispatch:']);
  assert.equal((text.match(/: write/g) || []).length, 1);
  const publish = text.slice(text.indexOf('\n  publish:'));
  assert.match(publish, /contents: write/); assert.doesNotMatch(publish, /actions\/checkout|node /);
  // GitHub makes an environment that is not there yet, with nobody to approve, so the first job reads it.
  assert.match(publish, /^ {4}environment: release$/m);
  const gatherJob = text.slice(0, text.indexOf('\n  publish:'));
  assert.match(gatherJob, /environments\/release[^]*required_reviewers[^]*test "\$approves" = "\$GITHUB_REPOSITORY_OWNER"/);
  // A tag that is there already is found before anything is published, not after.
  assert.ok(publish.indexOf('git/matching-refs/tags/') > 0 && publish.indexOf('git/matching-refs/tags/') < publish.indexOf('gh release create'));
  assert.doesNotMatch(publish, /--latest/);
  // What a person types reaches the scripts as a variable, never as part of a command.
  for (const block of text.matchAll(/run: (?:\|\n((?: {10}.*\n)+)|(.*))/g)) assert.doesNotMatch(block[1] || block[2], /\$\{\{/);
  for (const other of fs.readdirSync(path.join(ROOT, '.github', 'workflows')).filter(f => f !== 'release.yml'))
    assert.doesNotMatch(fs.readFileSync(path.join(ROOT, '.github', 'workflows', other), 'utf8'), /contents: write|release\.yml|gh release/, other);
});
