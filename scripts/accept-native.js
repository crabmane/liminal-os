// Acceptance of Export patch through the real Windows Save As dialog.
//
// scripts/accept-ui.js answers Save As with a stand-in in the main process. That shows what the
// app does with an answer, but not that Windows asks the question. This run keeps the real dialog:
// it starts the real app, reaches a receipt with a patch, presses Export patch, and has
// scripts/native-dialog.ps1 read and work the dialog that Windows puts up. The helper talks only
// to windows of the app this run started, with window messages; it sends no keys or clicks to the
// desktop and takes no focus. Inside the app the run only listens: it notes what the dialog
// answers on its way to the app, so that every check looks at the file the app was told to write.
//
//   npm run accept:native       Windows, in a signed-in desktop session or on a hosted runner
//   npm run accept:native -- --package <folder>
//                               the same run against the packaged build that npm run package:win made in that folder
//   LIMINAL_NATIVE_DUMP=1       also prints the dialog's window tree and the helper's raw reports
//   LIMINAL_NATIVE_PROBE=1      first enters a name in each way the helper knows and goes on with the first one Windows honours
//   LIMINAL_NATIVE_STRICT=1     a step that Windows kept from being exercised fails the run
//
// On any other system it prints one SKIP line and exits 0. On Windows a dialog that does not open,
// or that hands the app another file than the one entered, is a failure, never a skip.
//
// Without --package the run starts the development Electron with this checkout as its app. With it
// the run starts the electron.exe of a packaged build from the package's own folder, as the
// package's launcher does. That electron.exe finds its app by itself, in the copy of the sources
// under resources\app, so the run first makes sure that this copy is what it is driving.
//
// The saves keep the name the dialog proposes and choose a scratch folder for it, as a person
// would. PASS and FAIL are kept for what the app owns and for what the run rests on: the name and
// file type the app proposes, the file it is handed, what it writes, what it refuses and what it
// says. What Windows did on the way (which press it answered to, whether it asked before
// replacing) is INFO. The last step is a control: it switches the app's own no-overwrite guard
// off, for the scratch folder only, and repeats the export to an existing name, to show that the
// refusal check depends on that guard.
//
// Like accept-ui, the run keeps to scratch folders that it removes at the end. It does leave
// traces in Windows itself: Windows remembers the folder a program last saved to, and may list the
// exported file among its recent files. After this run both name a scratch folder that is gone.

// Anything but --package and its folder is refused, on every system: a mistyped argument must not
// end in a run of the development build that reads like a run of the package.
const given = process.argv.slice(2);
if (given.length && !(given.length === 2 && given[0] === '--package' && given[1])) {
  console.error('Usage: node scripts/accept-native.js [--package <folder of a packaged build>]');
  process.exit(1);
}
if (process.platform !== 'win32') {
  console.log(`SKIP the real Save As dialog is a Windows dialog and this is ${process.platform}; npm run accept:ui covers Export patch with a stand-in.`);
  process.exit(0);
}

const { completeFirstArrival } = require('./accept-arrival');
const { _electron } = require('playwright-core');
const { execFile } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const { createEgressSink } = require('./egress-sink.js');
const { stopTree } = require('./stop-tree.js');

const APP = path.resolve(__dirname, '..');
const EXE_NAME = 'electron.exe';
// npm runs scripts from the repository root and keeps the folder the command was typed in as
// INIT_CWD, so a relative folder is read from there, as the person who typed it meant it.
const PACKAGE = given.length ? path.resolve(process.env.INIT_CWD || process.cwd(), given[1]) : null;
// What the run starts, with which arguments and from where, and the app folder it should then find running.
const TARGET = PACKAGE
  ? { exe: path.join(PACKAGE, EXE_NAME), args: [], cwd: PACKAGE, app: path.join(PACKAGE, 'resources', 'app') }
  : { exe: path.join(APP, 'node_modules/electron/dist', EXE_NAME), args: [APP], cwd: APP, app: APP };
if (PACKAGE && !(fs.existsSync(TARGET.exe) && fs.existsSync(path.join(TARGET.app, 'package.json')))) {
  console.error(`FAIL ${PACKAGE} is not a packaged build: it has no ${EXE_NAME} with an app under resources. Run npm run package:win and pass the folder it names.`);
  process.exit(1);
}
const HELPER = path.join(__dirname, 'native-dialog.ps1');
const POWERSHELL = path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const TITLE = 'Export patch to a new file';
const DUMP = process.env.LIMINAL_NATIVE_DUMP === '1';
const PROBE = process.env.LIMINAL_NATIVE_PROBE === '1';
const STRICT = process.env.LIMINAL_NATIVE_STRICT === '1';
// The ways the helper can put a name in the file name box. A run uses the first, unless a probe
// finds that this Windows honours only the other. Hosted Windows Server 2025 honours both.
const WAYS = ['notify', 'keys'];
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-native-'));
// This folder's name is typed into the dialog, so take its long form: the temp folder often
// arrives in the short 8.3 form.
const out = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-native-out-')));
const chromium = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-native-chromium-'));
const scratch = { profile: prof, export: out, 'Electron data': chromium };
const failures = [], unexercised = [], strays = [];
const check = (name, ok, detail) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail === undefined ? '' : ' ' + JSON.stringify(detail)}`);
  if (!ok) failures.push(name);
};
const info = (text, detail) => console.log(`INFO ${text}${detail === undefined ? '' : ' ' + JSON.stringify(detail)}`);
const { server: sink, egress } = createEgressSink();
const launch = () => _electron.launch({
  executablePath: TARGET.exe,
  args: ['--user-data-dir=' + chromium, '--proxy-server=http://127.0.0.1:' + sink.address().port, ...TARGET.args],
  cwd: TARGET.cwd,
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

// Two spellings of one file: Windows may answer with another letter case or the short form of a folder.
const whole = (file) => {
  try { return path.join(fs.realpathSync.native(path.dirname(file)), path.basename(file)); } catch { return path.resolve(file); }
};
const same = (a, b) => Boolean(a) && Boolean(b) && whole(a).toLowerCase() === whole(b).toLowerCase();
const inScratch = (file) => { const rel = path.relative(out, whole(file)); return Boolean(rel) && !rel.startsWith('..') && !path.isAbsolute(rel); };
const listing = () => fs.readdirSync(out).sort();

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
        // No report says nothing about a dialog either way, so the stand-in has no found.
        done({ report: report || { error: 'The helper gave no report.' }, exit, raw, answered: Boolean(report) && exit !== 2 });
      });
  });
}

let app, proc, pid;
// True from a press of Export patch until the helper has seen the dialog it brought up go away, or
// has found none while the app waits for no dialog. A dialog that comes up after the helper stopped
// looking keeps it true, so it is cancelled before the next step.
let open = false;
// How many calls to the Save As dialog the app is still waiting on. A dead app waits on none.
const waiting = () => app.evaluate(() => globalThis.liminalSaveWaiting).catch(() => 0);
async function helper(action, extra = []) {
  const run = await runHelper(['-ProcessId', String(pid), '-Title', TITLE, '-Action', action, ...extra]);
  const { dump, windows, ...seen } = run.report;
  if (DUMP || run.report.error) info(`helper ${action} (exit ${run.exit}) ${run.raw}`);
  else info(`helper ${action}`, seen);
  if (run.report.closed === true) open = false;
  else if (run.answered && run.report.found === false) open = (await waiting()) > 0;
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
// A dialog that a step could not finish with is cancelled before the next step. One that will not
// go ends the run.
async function clearDialog() {
  if (!open) return null;
  const report = await helper('cancel', ['-TimeoutSeconds', '5']);
  if (!open) return report;
  // The app still waits on a dialog the helper cannot find. The step's own checks say so, and the
  // next export stops the run.
  if (report.found === false) return report;
  throw new Error('A Save As dialog was left open and would not cancel: ' + report.error);
}
// Every answer the Save As dialog has given since the app started, oldest first.
const answers = () => app.evaluate(() => globalThis.liminalSaveAnswers.slice());
// Presses Export patch and lets the helper work the dialog that comes up. A dialog the helper left
// open is cancelled, so the app has always had its answer when this returns: what the helper saw,
// what the dialog answered, and what the app then said.
async function exportThrough(p, action, extra = []) {
  if (open) throw new Error('The app still waits on a Save As dialog that the helper could not find, so no further export was made.');
  const mine = (await answers()).length;
  await pressExport(p);
  open = true;
  const report = await helper(action, extra);
  const cleared = await clearDialog();
  const late = report.found === false && cleared !== null && cleared.found === true;
  if (late) info('The Save As dialog came up only after the helper had stopped looking for it, and was cancelled.');
  const said = await firstNotice(p, 10000);
  return { report, said, late, answer: (await answers())[mine] || null };
}
// The file the dialog told the app to write, or null when it was cancelled or gave no answer.
const handed = (step) => (step.answer && !step.answer.canceled && step.answer.filePath) || null;
// A file the app wrote where this run did not mean it to go is taken away again, and one outside
// the scratch folder is named at the end. The only file ever removed is one that the dialog named
// for the export just made, that the app said it wrote, and that holds exactly the receipt's
// patch. Outside the scratch folder the app's guard is on in every step, the control included,
// so that file did not exist before.
function discard(step, patch) {
  const file = handed(step);
  if (!file || step.said !== 'Patch exported.') return;
  let removed = false;
  try { if (fs.readFileSync(file, 'utf8') === patch) { fs.rmSync(file); removed = true; } } catch { removed = false; }
  if (!inScratch(file)) strays.push({ file, removed });
}

async function dialogSteps(p, receipt) {
  const proposed = 'closing-shift-' + receipt.id + '.patch';
  const bare = proposed.slice(0, -'.patch'.length);
  const KEPT = 'This file was here before the export and has to stay as it is.\n';
  const entry = (form, file) => (form === 'folder' ? ['-Folder', out] : ['-Path', file]);

  // 1. What the dialog shows. It is read, and then cancelled.
  const shown = await exportThrough(p, 'inspect', DUMP ? ['-Dump'] : []);
  check('Export patch opens the real Save As dialog', shown.report.found === true, shown.report.found ? undefined : { helper: shown.report.error, appSaid: shown.said });
  if (!shown.report.found) {
    if (shown.said === 'Export cancelled.' && !shown.late) info('The app was told at once that the dialog was cancelled, which is what Electron reports when Windows does not show it.');
    return;
  }
  check('The dialog belongs to the app window', shown.report.ownerOk === true, { owner: shown.report.ownerClass });
  check('It proposes the receipt name ' + proposed, shown.report.defaultName === proposed || shown.report.defaultName === bare, { shown: shown.report.defaultName });
  if (shown.report.defaultName === bare) info('Windows shows the name without its ending, as it does while it hides the endings of file names. The save below shows the whole name.');
  check('It offers the Git patch file type', String(shown.report.fileType).includes('Git patch'), { fileType: shown.report.fileType });

  // 2. Optional. Every way of entering a name, for the proposed name in a chosen folder and for a
  // whole path, to learn which ones this Windows honours. Each export is taken away again.
  let plan = { form: 'folder', way: WAYS[0] };
  if (PROBE) {
    const honoured = [];
    for (const form of ['folder', 'path']) {
      for (const way of WAYS) {
        const aim = form === 'folder' ? path.join(out, proposed) : path.join(out, `probe-${way}.patch`);
        fs.rmSync(aim, { force: true });
        const tried = await exportThrough(p, 'save', [...entry(form, aim), '-Typing', way, '-OnPrompt', 'no']);
        const right = same(handed(tried), aim) && tried.said === 'Patch exported.';
        info(`probe ${form} ${way}`, { entered: tried.report.typedPath, handed: handed(tried), right, appSaid: tried.said, folder: listing(), helper: tried.report.error || undefined });
        discard(tried, receipt.patch);
        if (right) honoured.push({ form, way });
      }
    }
    info('probe: Windows handed the app the file that was entered for', honoured.map((one) => one.form + ' ' + one.way));
    if (honoured.length) plan = honoured[0];
  }

  // 3. Save under the proposed name in a chosen folder.
  const wanted = plan.form === 'folder' ? path.join(out, proposed) : path.join(out, 'native-export.patch');
  const enter = [...entry(plan.form, wanted), '-Typing', plan.way];
  const read = () => (fs.existsSync(wanted) ? fs.readFileSync(wanted, 'utf8') : null);
  fs.rmSync(wanted, { force: true });
  const first = await exportThrough(p, 'save', enter);
  const went = same(handed(first), wanted);
  check(`Save in a chosen folder hands the app ${path.basename(wanted)} in that folder`, went,
    { entered: first.report.typedPath, handed: handed(first), appSaid: first.said, folder: listing(), helper: first.report.error || undefined });
  // From here on every step is about that one file. Without it the steps would look at a file the app never wrote.
  if (!went) {
    discard(first, receipt.patch);
    if (!PROBE && first.report.found && !first.report.error) info('Run again with LIMINAL_NATIVE_PROBE=1 to see which way of entering a name this Windows honours.');
    return;
  }
  const wrote = read();
  check('The app writes the patch shown on the receipt to that file and says so', wrote === receipt.patch && first.said === 'Patch exported.',
    { fileIsThePatch: wrote === receipt.patch, fileLength: wrote === null ? null : wrote.length, patchLength: receipt.patch.length, said: first.said });

  // 4. The same name again. Windows asks before it replaces a file and the helper answers yes, so
  // the name reaches the app, whose own guard must still refuse it.
  fs.writeFileSync(wanted, KEPT);
  const again = await exportThrough(p, 'save', [...enter, '-OnPrompt', 'yes']);
  const reached = same(handed(again), wanted);
  if (!again.report.found || again.report.error) check('The dialog takes an existing name', false, { helper: again.report.error, appSaid: again.said });
  else if (reached) check('An existing name is refused and the file stays as it was, even after Yes to replace', again.said === 'Choose a new name. Nothing was overwritten.' && read() === KEPT,
    { said: again.said, fileUnchanged: read() === KEPT });
  else if (handed(again)) check('Save under an existing name hands the app that name', false, { entered: again.report.typedPath, handed: handed(again), appSaid: again.said });
  else {
    unexercised.push('the refusal of an existing name');
    info('Windows did not hand the existing name to the app, so the app\'s own refusal was not exercised', { prompt: again.report.prompt ? again.report.prompt.title : null, appSaid: again.said });
    check('The existing file stays as it was', read() === KEPT);
  }
  // Whatever the helper reported, an export that went to another file is taken away.
  if (!reached) discard(again, receipt.patch);

  // 5. Cancel.
  const held = { file: read(), folder: listing().join(', ') };
  const cancelled = await exportThrough(p, 'cancel');
  const untouched = read() === held.file && listing().join(', ') === held.folder;
  check('Cancel in the dialog writes nothing and says so', cancelled.report.closed === true && cancelled.said === 'Export cancelled.' && untouched,
    { dialogClosed: cancelled.report.closed === true, said: cancelled.said, folderUntouched: untouched });

  // 6. Control. With the app's own guard switched off, the export to the existing name has to go
  // through. If it did not, the refusal in step 4 would not be the guard's doing and would prove
  // nothing about it. The guard is only switched off for files in the scratch folder.
  if (!reached) return;
  fs.writeFileSync(wanted, KEPT);
  await app.evaluate((_electron, folder) => {
    const fs = process.getBuiltinModule('fs'), path = process.getBuiltinModule('path');
    globalThis.liminalGuardedWrite = fs.writeFileSync;
    fs.writeFileSync = (file, data, options) => {
      const rel = path.relative(folder, String(file));
      const scratch = Boolean(rel) && !rel.startsWith('..') && !path.isAbsolute(rel);
      return globalThis.liminalGuardedWrite(file, data, scratch && options && options.flag === 'wx' ? { ...options, flag: 'w' } : options);
    };
  }, out);
  let unguarded;
  try { unguarded = await exportThrough(p, 'save', [...enter, '-OnPrompt', 'yes']); }
  finally { await app.evaluate(() => { process.getBuiltinModule('fs').writeFileSync = globalThis.liminalGuardedWrite; delete globalThis.liminalGuardedWrite; }); }
  const replaced = same(handed(unguarded), wanted);
  check('Control: with the app\'s guard switched off, the same export replaces the file', replaced && unguarded.said === 'Patch exported.' && read() === receipt.patch,
    { handed: handed(unguarded), said: unguarded.said, fileReplaced: read() === receipt.patch });
  if (!replaced) discard(unguarded, receipt.patch);
}

async function main() {
  await new Promise((ready) => sink.listen(0, '127.0.0.1', ready));
  app = await launch();
  proc = app.process();
  pid = proc.pid;
  // Listen to what the Save As dialog answers on its way to the app. The dialog stays the real one.
  await app.evaluate(({ dialog }) => {
    const ask = dialog.showSaveDialog;
    globalThis.liminalSaveAnswers = [];
    globalThis.liminalSaveWaiting = 0;
    dialog.showSaveDialog = async (...args) => {
      globalThis.liminalSaveWaiting++;
      try {
        const answer = await ask.apply(dialog, args);
        globalThis.liminalSaveAnswers.push({ canceled: answer.canceled === true, filePath: answer.filePath || '' });
        return answer;
      } finally { globalThis.liminalSaveWaiting--; }
    };
  });
  // Which app started. The development run names its app itself. A packaged build is not told, so
  // a run that ended up on other sources than the package's own copy must not count as a run of it.
  const started = await app.evaluate(({ app: electronApp }) => ({ at: electronApp.getAppPath(), version: electronApp.getVersion() }));
  const where = { version: started.version, app: path.relative(TARGET.cwd, started.at) || '.' };
  if (PACKAGE) check('The app under test is the copy inside the packaged build', same(started.at, TARGET.app), where);
  else info('The app under test is this checkout on the development Electron', where);
  const p = await app.firstWindow();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  // The app opens on the colony map (v0.43.0); the way to a receipt below is on the local floor.
  await p.waitForSelector('#mall-map[data-mode="colony"] [data-district="nexus"]', { timeout: 20000 });
  await completeFirstArrival(p, check);
  await click(p, 'Local view');
  await p.waitForSelector('#cursor', { timeout: 20000 });
  await p.waitForTimeout(800);

  // The shortest way to a receipt with a patch: claim the sample, then approve the local check.
  await click(p, '02 Storefront'); await p.waitForTimeout(2500);
  await click(p, 'Claim sample');
  await click(p, '03 Arcade QA'); await p.waitForTimeout(2500);
  await click(p, 'Approve and run local check'); await p.waitForTimeout(1500);
  const receipt = await p.evaluate(() => ({ id: document.getElementById('receipt-select')?.value, patch: document.getElementById('patch')?.textContent }));
  if (!receipt.id || !receipt.patch) throw new Error('The sample check did not end on a receipt with a patch.');

  await dialogSteps(p, receipt);

  if (STRICT && unexercised.length) check('Every step was exercised', false, unexercised);
  check('No export is left outside the scratch folders', strays.every((stray) => stray.removed), strays.length ? strays : undefined);
  check('No renderer errors', errors.length === 0, errors);
  check('Chromium tried no outbound request', egress.length === 0, egress);
}

async function finish() {
  if (open) await helper('cancel', ['-TimeoutSeconds', '3']);
  await Promise.race([Promise.resolve(app?.close()).catch(() => {}), new Promise((done) => setTimeout(done, 10000))]);
  // Only the Electron this run started, and only when it did not close by itself. Playwright starts it
  // through a shell on Windows, so the whole tree under that shell is stopped, not the shell alone.
  if (proc && proc.exitCode === null) {
    const stop = stopTree(pid);
    console.log(stop.stopped ? 'WARN the app did not close by itself and was stopped.' : 'WARN the app did not close by itself, and stopping it failed: ' + stop.said);
  }
  sink.close();
  cleanup();
  if (failures.length) console.log(`${failures.length} check(s) failed.`);
  else console.log('All native Save As checks passed.' + (unexercised.length ? ` Not exercised on this Windows: ${unexercised.join(', ')}.` : ''));
  process.exit(failures.length ? 1 : 0);
}

main().catch((e) => { console.error('FAIL', e); failures.push('the run stopped early'); }).then(finish);
