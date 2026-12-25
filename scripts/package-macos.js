'use strict';
// Native macOS only: ditto preserves Electron framework symlinks and executable modes.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const { APP_DIRS, EXT, SKIP_RUNTIME, files, copy, write, shaFile } = require('./package-win').shared;
const { stageRuntime, verifyRuntime, canonicalTemp } = require('./runtime-dependencies');
const root = path.resolve(__dirname, '..');
const run = (file, args) => execFileSync(file, args, { encoding: 'utf8' });
const verifySignature = (app) => run('/usr/bin/codesign', ['--verify', '--deep', '--strict', app]);
const bundle = 'LIMINAL OS.app';

function main() {
  if (process.platform !== 'darwin' || !['x64', 'arm64'].includes(process.arch)) throw Error('Build on supported macOS with Node.js 24.');
  const pkg = require('../package.json'), pin = pkg.devDependencies.electron;
  const lock = require('../package-lock.json');
  if (!/^\d+\.\d+\.\d+$/.test(pin) || pin !== lock.packages?.['node_modules/electron']?.version ||
      !/^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?$/.test(pkg.version) || pkg.main !== 'src/desktop/main.js') throw Error('Invalid pinned package metadata.');
  const electron = require('electron');
  const source = path.resolve(path.dirname(electron), '..', '..');
  if (path.basename(source) !== 'Electron.app' || !fs.statSync(electron).isFile()) throw Error('Run npm ci to install Electron.app.');
  const arch = process.arch === 'x64' ? 'x86_64' : 'arm64';
  run('/usr/bin/lipo', [electron, '-verify_arch', arch]);
  const electronVersion = fs.readFileSync(path.join(source, '..', 'version'), 'utf8').trim().replace(/^v/, '');
  if (electronVersion !== pin) throw Error('Installed Electron does not match the declared version. Run npm ci.');

  const release = path.join(root, 'release');
  fs.mkdirSync(release, { recursive: true });
  const base = 'LIMINAL-OS-' + pkg.version + '-macos-' + process.arch;
  const output = path.join(release, base);
  if (fs.existsSync(output)) throw Error('The versioned release directory already exists. Nothing was overwritten.');
  const staged = fs.mkdtempSync(path.join(release, '.macos-'));
  const verify = canonicalTemp(path.join(os.tmpdir(), 'liminal-macos-verify-'));
  try {
    const app = path.join(staged, bundle);
    run('/usr/bin/ditto', [source, app]);
    const resources = path.join(app, 'Contents', 'Resources');
    if (fs.existsSync(path.join(resources, 'default_app.asar'))) fs.unlinkSync(path.join(resources, 'default_app.asar'));
    const appRoot = path.join(resources, 'app');
    for (const sub of APP_DIRS) {
      const folder = path.join(root, 'src', sub);
      for (const relative of files(folder, { permit: (name) => EXT.has(path.extname(name).toLowerCase()) })) {
        const logical = 'src/' + sub + '/' + relative;
        if (!SKIP_RUNTIME.has(logical)) copy(path.join(folder, relative), appRoot, logical);
      }
    }
    const runtime=stageRuntime(root,appRoot,pkg,lock);
    write(appRoot, 'package.json', JSON.stringify({ name: pkg.name, version: pkg.version, main: pkg.main, private: true,...runtime }, null, 2) + '\n');
    verifyRuntime(appRoot);
    copy(path.join(root, 'LICENSE'), appRoot, 'LICENSE');
    // Electron's pinned macOS distribution carries its upstream notices beside
    // Electron.app, not inside it. Include the actual files before signing.
    for (const [input, output] of [['LICENSE', 'ELECTRON-LICENSE.txt'], ['LICENSES.chromium.html', 'ELECTRON-LICENSES.chromium.html']]) {
      const notice = path.join(source, '..', input);
      if (!fs.lstatSync(notice).isFile() || fs.statSync(notice).size === 0) throw Error('Electron distribution is missing ' + input);
      copy(notice, appRoot, output);
    }
    copy(path.join(root, 'docs', 'THIRD_PARTY_LICENSES.md'), appRoot, 'THIRD_PARTY_LICENSES.md');
    copy(path.join(root, 'scripts', 'mcp-receipts.js'), appRoot, 'scripts/mcp-receipts.js');
    const plist = path.join(app, 'Contents', 'Info.plist');
    run('/usr/libexec/PlistBuddy', ['-c', 'Set :CFBundleIdentifier io.github.crabmane.liminalos', plist]);
    run('/usr/libexec/PlistBuddy', ['-c', 'Set :CFBundleName LIMINAL OS', plist]);
    run('/usr/libexec/PlistBuddy', ['-c', 'Set :CFBundleShortVersionString ' + pkg.version.split('-')[0], plist]);
    run('/usr/bin/codesign', ['--force', '--deep', '--sign', '-', '--timestamp=none', '--preserve-metadata=entitlements', app]);
    verifySignature(app);
    const zipName = base + '.zip', zip = path.join(staged, zipName);
    const rawZip = path.join(staged, '.ditto-input.zip');
    run('/usr/bin/ditto', ['-c', '-k', '--sequesterRsrc', '--keepParent', app, rawZip]);
    // Only the ZIP container's ordering/timestamps change. Signed bytes, modes,
    // symlink targets and AppleDouble data are checked byte-for-byte before extraction.
    run('python3', [path.join(root, 'scripts', 'normalize-electron-macos.py'), rawZip, zip]);
    fs.unlinkSync(rawZip);
    run('/usr/bin/ditto', ['-x', '-k', zip, verify]);
    const extracted = path.join(verify, bundle);
    verifySignature(extracted);
    const extractedRoot = path.join(extracted, 'Contents', 'Resources', 'app');
    const extractedRuntime=verifyRuntime(extractedRoot);
    if(extractedRuntime.packages)console.log(execFileSync(path.join(extracted,'Contents','MacOS','Electron'),[path.join(root,'scripts','probe-wss-runtime.js'),extractedRoot],{encoding:'utf8',timeout:15000,env:{...process.env,ELECTRON_RUN_AS_NODE:'1',NODE_OPTIONS:'',NODE_PATH:'',WS_NO_BUFFER_UTIL:'1',WS_NO_UTF_8_VALIDATE:'1'}}).trim());
    for (const name of ['LICENSE', 'ELECTRON-LICENSE.txt', 'ELECTRON-LICENSES.chromium.html','THIRD_PARTY_LICENSES.md']) {
      const original = shaFile(path.join(appRoot, name)), after = shaFile(path.join(extractedRoot, name));
      if (original.sha256 !== after.sha256 || original.bytes !== after.bytes) throw Error('Packaged license notice differs: ' + name);
    }
    run('/usr/bin/lipo', [path.join(extracted, 'Contents', 'MacOS', 'Electron'), '-verify_arch', arch]);
    write(staged, zipName + '.sha256', shaFile(zip).sha256 + '  ' + zipName + '\n');
    fs.renameSync(staged, output);
    console.log(output);
  } finally {
    fs.rmSync(staged, { recursive: true, force: true });
    fs.rmSync(verify, { recursive: true, force: true });
  }
}
try { main(); } catch (error) { console.error(error.message); process.exitCode = 1; }
