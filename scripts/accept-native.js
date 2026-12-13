// Acceptance of Export patch through the real Windows Save As dialog.
//
// scripts/accept-ui.js answers Save As with a stand-in in the main process. That shows what the
// app does with an answer, but not that Windows asks the question. This run leaves the dialog
// alone: it starts the real app, reaches a receipt with a patch, presses Export patch, and has
// scripts/native-dialog.ps1 read and work the dialog that Windows puts up. The helper talks only
// to windows of the app this run started, with window messages; it sends no keys or clicks to the
// desktop and takes no focus.
//
//   npm run accept:native       Windows, in a signed-in desktop session or on a hosted runner
//   LIMINAL_NATIVE_DUMP=1       also prints the dialog's window tree and the helper's raw reports
//
// On any other system it prints one SKIP line and exits 0. On Windows a dialog that does not open
// is a failure, never a skip.
//
// PASS and FAIL are kept for what the app owns: the name and file type it proposes, what it
// writes, what it refuses and what it says. What Windows did on the way (which press it answered
// to, whether it asked before replacing) is INFO. The last step is a control: it switches the
// app's own no-overwrite guard off in the running app and repeats the export to an existing name,
// to show that the refusal check depends on that guard.
//
// Like accept-ui, the run keeps to scratch folders that it removes at the end. It does leave one
// trace: Windows remembers the folder a program last saved to, and after this run that is a
// scratch folder that no longer exists.
if (process.platform !== 'win32') {
  console.log(`SKIP the real Save As dialog is a Windows dialog and this is ${process.platform}; npm run accept:ui covers Export patch with a stand-in.`);
  process.exit(0);
}

const { _electron } = require('playwright-core');
const { execFile } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const { createEgressSink } = require('./egress-sink.js');

const APP = path.resolve(__dirname, '..');
const EXE = path.join(APP, 'node_modules/electron/dist', 'electron.exe');
const HELPER = path.join(__dirname, 'native-dialog.ps1');
const POWERSHELL = path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const TITLE = 'Export patch to a new file';
const DUMP = process.env.LIMINAL_NATIVE_DUMP === '1';
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-native-'));
// This folder's name is typed into the dialog, so take its long form: the temp folder often
// arrives in the short 8.3 form.
const out = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-native-out-')));
const chromium = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-native-chromium-'));
const scratch = { profile: prof, export: out, 'Electron data': chromium };
const failures = [], unexercised = [];
const check = (name, ok, detail) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail === undefined ? '' : ' ' + JSON.stringify(detail)}`);
  if (!ok) failures.push(name);
};
const info = (text, detail) => console.log(`INFO ${text}${detail === undefined ? '' : ' ' + JSON.stringify(detail)}`);
const { server: sink, egress } = createEgressSink();
const launch = () => _electron.launch({
  executablePath: EXE,
  args: ['--user-data-dir=' + chromium, '--proxy-server=http://127.0.0.1:' + sink.address().port, APP],
  cwd: APP,
  env: { ...process.env, LIMINAL_2D_PROFILE: prof },
});
const click = async (p, name) => { await p.getByRole('button', { name, exact: true }).first().click({ timeout: 10000 }); await p.waitForTimeout(400); };
const notice = (p) => p.evaluate(() => document.getElementById('notice').textContent.trim());
// Windows can hold a just-closed folder for a moment, so removal retries; a folder that still
// cannot be removed is named, never hidden.
function cleanup() {
  for (const [name, dir] of Object.entries(scratch)) {
    try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }); }
    catch (e) { console.log(`WARN the ${name} scratch folder was left behind (${e.code || e.message}): ${dir}`); }
  }
}

// The helper runs in the Windows PowerShell that every PC has. A PowerShell 7 parent leaves its
// own module path in the environment, and Windows PowerShell then loads the wrong modules, so the
// helper is started without that variable and works out its own.
const helperEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => key.toLowerCase() !== 'psmodulepath'));
function runHelper(args) {
  return new Promise((done) => {
    execFile(POWERSHELL, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', HELPER, ...args],
      { env: helperEnv, windowsHide: true, timeout: 150000, maxBuffer: 8 * 1024 * 1024 }, (error, stdout, stderr) => {
        const line = String(stdout).split(/\r?\n/).reverse().find((text) => text.startsWith('NATIVE-DIALOG '));
        let report = null;
        try { report = line ? JSON.parse(line.slice('NATIVE-DIALOG '.length)) : null; } catch { report = null; }
        const exit = !error ? 0 : error.killed ? 'stopped after 150 s' : error.code;
        const raw = line || `stdout: ${String(stdout).trim() || 'nothing'}; stderr: ${String(stderr).trim() || 'nothing'}`;
        // answered: the helper ran to its end and said what it saw. A helper that stopped says nothing
        // about whether a dialog is open.
        done({ report: report || { found: false, error: 'The helper gave no report.' }, exit, raw, answered: Boolean(report) && exit !== 2 });
      });
  });
}

let app, proc, pid;
// True from a press of Export patch until the helper has seen the dialog it brought up go away.
let open = false;
async function helper(action, extra = []) {
  const run = await runHelper(['-ProcessId', String(pid), '-Title', TITLE, '-Action', action, ...extra]);
  const { dump, windows, ...seen } = run.report;
  if (DUMP || run.report.error) info(`helper ${action} (exit ${run.exit}) ${run.raw}`);
  else info(`helper ${action}`, seen);
  if ((run.answered && run.report.found === false) || run.report.closed === true) open = false;
  return run.report;
}
// The first thing the app says within ms, or '' when it says nothing.
async function firstNotice(p, ms) {
  const until = Date.now() + ms;
  let said = await notice(p);
  while (!said && Date.now() < until) { await p.waitForTimeout(100); said = await notice(p); }
  return said;
}
// The app clears its status line when it takes the press, and ignores the button while an earlier
// export is still being tidied up. A status line that stays as it was means the press was not
// taken, so it is made again.
async function pressExport(p) {
  for (let tries = 0; tries < 3; tries++) {
    const before = await notice(p);
    await click(p, 'Export patch…');
    if (!before || !(await notice(p))) return;
    await p.waitForTimeout(600);
  }
}
// Presses Export patch, lets the helper work the dialog that comes up, and returns what the helper
// saw with what the app said once the dialog was gone.
async function exportThrough(p, action, extra = []) {
  await pressExport(p);
  open = true;
  const report = await helper(action, extra);
  return { report, said: open ? await notice(p) : await firstNotice(p, 10000) };
}
// A dialog that a step could not finish with is cancelled before the next step. One that will not
// go ends the run.
async function clearDialog() {
  if (!open) return;
  const report = await helper('cancel', ['-TimeoutSeconds', '5']);
  if (open) throw new Error('A Save As dialog was left open and would not cancel: ' + report.error);
}

async function main() {
  await new Promise((ready) => sink.listen(0, '127.0.0.1', ready));
  app = await launch();
  proc = app.process();
  pid = proc.pid;
  const p = await app.firstWindow();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.waitForSelector('#walker', { timeout: 20000 });
  await p.waitForTimeout(800);

  // The shortest way to a receipt with a patch: claim the sample, then approve the local check.
  await click(p, '02 Storefront'); await p.waitForTimeout(2500);
  await click(p, 'Claim sample');
  await click(p, '03 Arcade QA'); await p.waitForTimeout(2500);
  await click(p, 'Approve and run local check'); await p.waitForTimeout(1500);
  const receipt = await p.evaluate(() => ({ id: document.getElementById('receipt-select')?.value, patch: document.getElementById('patch')?.textContent }));
  if (!receipt.id || !receipt.patch) throw new Error('The sample check did not end on a receipt with a patch.');
  const proposed = 'closing-shift-' + receipt.id + '.patch';
  const target = path.join(out, 'native-export.patch');
  const KEPT = 'This file was here before the export and has to stay as it is.\n';
  const read = () => (fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : null);

  // 1. A new name.
  const first = await exportThrough(p, 'save', ['-Path', target, ...(DUMP ? ['-Dump'] : [])]);
  check('Export patch opens the real Save As dialog', first.report.found === true, first.report.found ? undefined : { helper: first.report.error, appSaid: first.said });
  if (!first.report.found) {
    if (first.said === 'Export cancelled.') info('The app was told at once that the dialog was cancelled, which is what Electron reports when Windows does not show it.');
    return;
  }
  check('The dialog belongs to the app window', first.report.ownerOk === true, { owner: first.report.ownerClass });
  check('It proposes the receipt name ' + proposed, first.report.defaultName === proposed, { proposed: first.report.defaultName });
  check('It offers the Git patch file type', String(first.report.fileType).includes('Git patch'), { fileType: first.report.fileType });
  check('Save under a new name writes the patch shown on the receipt and says so', first.report.closed === true && read() === receipt.patch && first.said === 'Patch exported.',
    { dialogClosed: first.report.closed === true, fileIsThePatch: read() === receipt.patch, said: first.said });
  await clearDialog();

  // 2. The same name again. Windows asks before it replaces a file and the helper answers yes, so
  // the name reaches the app, whose own guard must still refuse it.
  fs.writeFileSync(target, KEPT);
  const again = await exportThrough(p, 'save', ['-Path', target, '-OnPrompt', 'yes']);
  const handed = !again.report.error && again.report.closed === true && again.said !== 'Export cancelled.';
  if (!again.report.found || again.report.error) check('The dialog takes an existing name', false, { helper: again.report.error, appSaid: again.said });
  else if (handed) check('An existing name is refused and the file stays as it was, even after Yes to replace', again.said === 'Choose a new name. Nothing was overwritten.' && read() === KEPT,
    { said: again.said, fileUnchanged: read() === KEPT });
  else {
    unexercised.push('the refusal of an existing name');
    info('Windows did not hand the existing name to the app, so the app\'s own refusal was not exercised', { dialogClosed: again.report.closed === true, appSaid: again.said });
    check('The existing file stays as it was', read() === KEPT);
  }
  await clearDialog();

  // 3. Cancel.
  const held = { file: read(), folder: fs.readdirSync(out).join(', ') };
  const cancelled = await exportThrough(p, 'cancel');
  const untouched = read() === held.file && fs.readdirSync(out).join(', ') === held.folder;
  check('Cancel in the dialog writes nothing and says so', cancelled.report.closed === true && cancelled.said === 'Export cancelled.' && untouched,
    { dialogClosed: cancelled.report.closed === true, said: cancelled.said, folderUntouched: untouched });
  await clearDialog();

  // 4. Control. With the app's own guard switched off, the export to the existing name has to go
  // through. If it did not, the refusal in step 2 would not be the guard's doing and would prove
  // nothing about it.
  if (handed) {
    fs.writeFileSync(target, KEPT);
    await app.evaluate(() => {
      const fs = process.getBuiltinModule('fs');
      globalThis.liminalGuardedWrite = fs.writeFileSync;
      fs.writeFileSync = (file, data, options) => globalThis.liminalGuardedWrite(file, data, options && options.flag === 'wx' ? { ...options, flag: 'w' } : options);
    });
    let unguarded;
    try { unguarded = await exportThrough(p, 'save', ['-Path', target, '-OnPrompt', 'yes']); }
    finally { await app.evaluate(() => { process.getBuiltinModule('fs').writeFileSync = globalThis.liminalGuardedWrite; delete globalThis.liminalGuardedWrite; }); }
    check('Control: with the app\'s guard switched off, the same export replaces the file', unguarded.said === 'Patch exported.' && read() === receipt.patch,
      { said: unguarded.said, fileReplaced: read() === receipt.patch });
    await clearDialog();
  }

  check('No renderer errors', errors.length === 0, errors);
  check('Chromium tried no outbound request', egress.length === 0, egress);
}

async function finish() {
  if (open) await helper('cancel', ['-TimeoutSeconds', '3']);
  await Promise.race([Promise.resolve(app?.close()).catch(() => {}), new Promise((done) => setTimeout(done, 10000))]);
  // Only the Electron this run started, and only when it did not close by itself.
  if (proc && proc.exitCode === null) { console.log('WARN the app did not close by itself and was stopped.'); proc.kill(); }
  sink.close();
  cleanup();
  if (failures.length) console.log(`${failures.length} check(s) failed.`);
  else console.log('All native Save As checks passed.' + (unexercised.length ? ` Not exercised on this Windows: ${unexercised.join(', ')}.` : ''));
  process.exit(failures.length ? 1 : 0);
}

main().catch((e) => { console.error('FAIL', e); failures.push('the run stopped early'); }).then(finish);
