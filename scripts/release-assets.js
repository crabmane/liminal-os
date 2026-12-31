#!/usr/bin/env node
'use strict';
// Gathers what a release would carry, and refuses when a check behind it did not pass. It publishes
// nothing and writes nothing to GitHub: .github/workflows/release.yml, which waits for the owner's
// approval, publishes the folder that this makes.
//
//   node scripts/release-assets.js <commit> <new-folder> [--unrun-ok]
//
// It reads the hosted runs of main for that exact commit, takes the archives those runs kept, checks
// each against the digest GitHub gives and against the checksums the run wrote, and leaves them in the
// new folder with SHA256SUMS.txt and RELEASE_NOTES.md.
//
// A job that failed, was stopped, or is still running always refuses. A job can also be cancelled before
// a machine was assigned: GitHub had none free, or a person cancelled it while it waited, and the answer
// does not say which. That refuses too, unless --unrun-ok says the owner accepts it; the notes then name
// each such job and each missing download.
//
// The runs of main that count are the ones a push started and the ones a person started by hand on main:
// the Godot workflow skips a push that changed none of its files. The newest one is read.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const WORKFLOWS = [['linux.yml', 'Linux'], ['windows.yml', 'Windows'], ['macos.yml', 'macOS'], ['godot.yml', 'Godot previews']];
const GODOT = 'liminal-os-godot-preview';

// The names a run may keep for this version. Anything else in an artifact refuses.
function expected(version) {
  const app = `LIMINAL-OS-Closing-Shift-${version}`;
  return [
    { workflow: 'windows.yml', artifact: 'windows-x64', label: 'Windows 10 or 11 (x64)', files: [`${app}-win-x64.zip`] },
    { workflow: 'macos.yml', artifact: 'macos-arm64', label: 'Mac with Apple silicon', files: [`LIMINAL-OS-${version}-macos-arm64.zip`], sums: `LIMINAL-OS-${version}-macos-arm64.zip.sha256` },
    { workflow: 'macos.yml', artifact: 'macos-x64', label: 'Mac with an Intel processor', files: [`LIMINAL-OS-${version}-macos-x64.zip`], sums: `LIMINAL-OS-${version}-macos-x64.zip.sha256` },
    { workflow: 'linux.yml', artifact: 'linux-x64', label: 'Linux (x64)', files: [`${app}-linux-x64.tar.gz`] },
    { workflow: 'linux.yml', artifact: 'linux-arm64', label: 'Linux (ARM64), also Raspberry Pi OS 64-bit', files: [`${app}-linux-arm64.tar.gz`] },
    { workflow: 'godot.yml', artifact: GODOT, label: 'Godot 2D preview', files: ['windows-x64', 'macos', 'linux-x64', 'linux-arm64'].map(s => `LIMINAL-OS-Godot-${s}.zip`), sums: 'SHA256SUMS.txt' }
  ];
}

// What the jobs of one run say. `unrun` is only for a job that was cancelled before it had a machine.
function judge(label, run, jobs) {
  const refused = [], unrun = [];
  if (!run) return { refused: [`${label}: no run of main for this commit.`], unrun };
  if (run.status !== 'completed') return { refused: [`${label}: still running.`], unrun };
  if (!jobs.length) refused.push(`${label}: the run has no jobs.`);
  for (const job of jobs) {
    if (job.conclusion === 'success') continue;
    if (job.conclusion === 'cancelled' && !job.runner_name && !job.steps?.length) unrun.push(`${label}: ${job.name}`);
    else refused.push(`${label}: ${job.name} ended as ${job.conclusion || job.status}.`);
  }
  return { refused, unrun };
}

function readSums(text) {
  const sums = new Map();
  for (const line of text.split(/\r?\n/).filter(Boolean)) {
    const m = line.match(/^([0-9a-f]{64}) [ *]([^/\\]+)$/);
    if (!m || sums.has(m[2])) throw new Error(`Not a checksum line: ${line.slice(0, 120)}`);
    sums.set(m[2], m[1]);
  }
  return sums;
}

const sha256 = file => {
  const hash = crypto.createHash('sha256'), fd = fs.openSync(file, 'r'), part = Buffer.alloc(1 << 20);
  try { for (let n; (n = fs.readSync(fd, part)) > 0;) hash.update(part.subarray(0, n)); } finally { fs.closeSync(fd); }
  return hash.digest('hex');
};

// The written notes for this version, then what is only known once the runs are read.
function notes(written, { commit, repo, runs, unrun, missing, sums }) {
  const lines = [written.trimEnd(), '', '## Checks behind these files', '',
    `This repository's own hosted runs made every file here from commit \`${commit}\`:`, '',
    ...runs.map(r => `- ${r.label}: [run ${r.id}](https://github.com/${repo}/actions/runs/${r.id})`)];
  if (unrun.length) lines.push('', '**Not checked on this commit.** These were cancelled before a machine was assigned, so they never started:', '', ...unrun.map(u => `- ${u}`));
  if (missing.length) lines.push('', '**Not in this release**, because the job that makes it never started:', '', ...missing.map(m => `- ${m}`));
  lines.push('', '## SHA-256', '', '```', ...[...sums].map(([name, sum]) => `${sum}  ${name}`), '```', '',
    'A checksum shows that a file arrived whole. It is not a signature: these files are not code-signed.', '');
  return lines.join('\n');
}

function gather(commit, folder, { unrunOk = false, repo = process.env.GITHUB_REPOSITORY || 'crabmane/liminal-os', root = ROOT, gh = args => execFileSync('gh', args, { maxBuffer: 1 << 30 }) } = {}) {
  if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error('Give the whole 40-character commit.');
  if (fs.existsSync(folder)) throw new Error(`${folder} is already there. Give a new folder.`);
  const get = url => JSON.parse(gh(['api', url]).toString('utf8'));
  const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
  const written = path.join(root, 'docs', 'releases', `v${version}.md`);
  if (!fs.existsSync(written)) throw new Error(`docs/releases/v${version}.md is missing: a release needs its notes.`);

  // A stale version makes the manual checker offer its own release again.
  // The published set includes the 2D preview. The 3D preview is separate.
  const project = fs.readFileSync(path.join(root, 'editions', 'godot', 'project.godot'), 'utf8');
  const sections = project.split(/^\[/m).filter(s => s.startsWith('application]'));
  const settings = sections[0]?.split(/\r?\n/).filter(line => /^\s*config\/version\s*=/.test(line)) ?? [];
  if (sections.length !== 1 || settings.length !== 1 || settings[0].trim() !== `config/version="${version}"`)
    throw new Error(`Set the Godot 2D application version to ${version} before building the release.`);

  const runs = [], refused = [], unrun = [], byFile = new Map();
  for (const [file, label] of WORKFLOWS) {
    const run = get(`repos/${repo}/actions/workflows/${file}/runs?head_sha=${commit}&branch=main&per_page=100`).workflow_runs
      .filter(r => r.event === 'push' || r.event === 'workflow_dispatch').sort((a, b) => b.run_number - a.run_number)[0];
    const jobs = run ? get(`repos/${repo}/actions/runs/${run.id}/jobs?filter=latest&per_page=100`).jobs : [];
    const found = judge(label, run, jobs);
    refused.push(...found.refused); unrun.push(...found.unrun);
    if (run) { runs.push({ label, id: run.id }); byFile.set(file, run.id); }
  }
  if (unrun.length && !unrunOk) refused.push(...unrun.map(u => `${u} was cancelled before a machine was assigned. Run the failed jobs again, or accept it on purpose.`));
  if (refused.length) throw Object.assign(new Error(`This commit cannot be released:\n- ${refused.join('\n- ')}`), { refused });

  fs.mkdirSync(folder, { recursive: true });
  const work = fs.mkdtempSync(path.join(path.resolve(folder), '.work-')), sums = new Map(), missing = [];
  try {
    for (const want of expected(version)) {
      const kept = get(`repos/${repo}/actions/runs/${byFile.get(want.workflow)}/artifacts?per_page=100`).artifacts
        .filter(a => a.name === want.artifact && !a.expired).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
      if (!kept) {
        if (unrunOk && want.artifact === 'macos-arm64' && unrun.some(u => u.startsWith('macOS: '))) { missing.push(want.label); continue; }
        throw new Error(`${want.artifact}: the run kept no such download, or GitHub has since removed it.`);
      }
      const zip = path.join(work, `${want.artifact}.zip`), out = path.join(work, want.artifact);
      fs.writeFileSync(zip, gh(['api', `repos/${repo}/actions/artifacts/${kept.id}/zip`]));
      if (`sha256:${sha256(zip)}` !== kept.digest) throw new Error(`${want.artifact}: the download is not the file that GitHub kept.`);
      const names = execFileSync('unzip', ['-Z1', zip]).toString('utf8').split('\n').filter(n => n && !n.endsWith('/'));
      const allowed = new Set([...want.files, ...want.sums ? [want.sums] : []]);
      const flat = names.map(n => n.split('/').pop());
      if (flat.length !== allowed.size || new Set(flat).size !== flat.length || flat.some(n => !allowed.has(n))) throw new Error(`${want.artifact}: it holds ${names.join(', ')}; expected ${[...allowed].join(', ')}.`);
      execFileSync('unzip', ['-q', '-j', zip, '-d', out]); // -j: no folder from inside the ZIP is used
      const said = want.sums ? readSums(fs.readFileSync(path.join(out, want.sums), 'utf8')) : null;
      for (const name of want.files) {
        const sum = sha256(path.join(out, name));
        if (said && said.get(name) !== sum) throw new Error(`${name}: it is not the file that the run wrote a checksum for.`);
        fs.renameSync(path.join(out, name), path.join(folder, name));
        sums.set(name, sum);
      }
      fs.rmSync(zip); fs.rmSync(out, { recursive: true });
    }
  } catch (error) { fs.rmSync(folder, { recursive: true, force: true }); throw error; } // nothing half made is left
  fs.rmSync(work, { recursive: true });
  fs.writeFileSync(path.join(folder, 'SHA256SUMS.txt'), [...sums].map(([name, sum]) => `${sum}  ${name}\n`).join(''));
  fs.writeFileSync(path.join(folder, 'RELEASE_NOTES.md'), notes(fs.readFileSync(written, 'utf8'), { commit, repo, runs, unrun, missing, sums }));
  return { version, commit, files: [...sums.keys()], unrun, missing };
}

if (require.main === module) {
  const args = process.argv.slice(2), unrunOk = args.includes('--unrun-ok'), [commit, folder, ...rest] = args.filter(a => a !== '--unrun-ok');
  try {
    if (!commit || !folder || rest.length) throw new Error('Usage: node scripts/release-assets.js <commit> <new-folder> [--unrun-ok]');
    console.log(JSON.stringify(gather(commit, folder, { unrunOk }), null, 2));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}

module.exports = { WORKFLOWS, expected, judge, readSums, notes, gather };
