// Time Machine: this world's backups as an archive, the schedule, and bringing things back.
// Passphrases typed here stay in these fields and this run of the window; the list never holds one.
import { nameAll } from './names.mjs';

const OUTSIDE = ':outside';
const PASS_WARNING = 'If you lose it, nobody can open the backup. This app cannot help.';
const gb = (n) => (n >= 1024 ** 3 ? (n / 1024 ** 3).toFixed(1) + ' GB' : n >= 1024 ** 2 ? (n / 1024 ** 2).toFixed(1) + ' MB' : Math.max(1, Math.ceil(n / 1024)) + ' KB');
const many = (n, one, more = one + 's') => `${n} ${n === 1 ? one : more}`;
// Typed text, picks and unfolded boxes, kept across redraws.
const form = { label: '', sealed: false, show: false, pass: '', again: '', remember: false, worldName: '' };
let picked = null, readPass = '', seen = null, workflows = null, compared = null, made = null, said = null;
const chosenFile = {}, chosenFlows = new Set(), unfolded = new Set();
let world = null, polling = null;
// All of the above is one world's: another world starts with none of it.
function forget(next) {
  world = next;
  Object.assign(form, { label: '', sealed: false, show: false, pass: '', again: '', remember: false, worldName: '' });
  picked = seen = workflows = compared = made = said = null;
  readPass = '';
  for (const key of Object.keys(chosenFile)) delete chosenFile[key];
  chosenFlows.clear();
  unfolded.clear();
}

export async function timeMachinePanel(ctx) {
  const { call, act, say, node, button, row, text, box } = ctx;
  const section = node('section', null, { class: 'time-machine' });
  const view = await call('tmState');
  if (view.worldId !== world) forget(view.worldId);
  const input = (name, type, value, set, extra = {}) => {
    const e = node('input', null, { type, 'aria-label': name, ...extra });
    if (type === 'checkbox') e.checked = !!value; else e.value = value;
    e.addEventListener(type === 'checkbox' ? 'change' : 'input', () => set(type === 'checkbox' ? e.checked : e.value));
    return e;
  };
  const labelled = (name, control) => { const l = node('label', name + ' '); l.append(control); return l; };
  const check = (name, value, set) => { const l = node('label'); l.append(input(name, 'checkbox', value, set), node('span', ' ' + name)); return l; };
  const select = (name, value, options, set) => {
    const s = node('select', null, { 'aria-label': name });
    for (const [v, words] of options) s.append(node('option', words, { value: v, selected: v === value }));
    s.addEventListener('change', () => set(s.value));
    return s;
  };
  const fold = (key, summary, ...children) => {
    const d = node('details', null, { open: unfolded.has(key) });
    d.addEventListener('toggle', () => (d.open ? unfolded.add(key) : unfolded.delete(key)));
    d.append(node('summary', summary), ...children);
    return d;
  };
  const names = (list) => { const ul = node('ul'); for (const n of list) ul.append(node('li', n)); return ul; };

  section.append(text(view.note), text(view.filesNote, true));
  if (view.safe) section.append(text('Safe mode is on: no scheduled backup is made in this run.'));

  // ---- make ----
  section.append(node('h3', 'Back up now'));
  const passType = form.show ? 'text' : 'password';
  const passes = [];
  const secret = (name, key) => { const e = input(name, passType, form[key], (v) => { form[key] = v; }, { autocomplete: 'off' }); passes.push(e); return e; };
  section.append(labelled('Label (optional)', input('Label for the new backup', 'text', form.label, (v) => { form.label = v; }, { maxlength: 60 })),
    check('Seal with a passphrase', form.sealed, (v) => { form.sealed = v; }),
    row(labelled('Passphrase', secret('Passphrase for the new backup', 'pass')), labelled('Again', secret('Passphrase again', 'again'))),
    check('Show what is typed', form.show, (v) => { form.show = v; for (const e of passes) e.type = v ? 'text' : 'password'; }),
    check('Remember until the app closes', form.remember, (v) => { form.remember = v; }),
    text('A passphrase has 12 characters or more. ' + PASS_WARNING + ' It is never saved; scheduled sealed backups need it remembered.', true));
  if (view.remembered) section.append(row(text('A passphrase is remembered for this run.'), button('Forget the passphrase', () => act(async () => { await call('tmForget'); say('Forgotten.'); }))));
  const progress = node('p', '', { role: 'status', 'aria-live': 'polite' });
  const cancel = button('Cancel the backup', () => call('tmCancel'));
  cancel.hidden = !view.progress;
  // The copy in the second folder cannot be cancelled, so no button offers to.
  const tell = (p) => {
    progress.textContent = !p ? '' : p.second ? 'Made. Copying it to the second folder and reading it back…' : `Backing up: ${gb(p.bytes)} of ${gb(p.total)}.`;
    cancel.hidden = !p || !!p.second;
  };
  const poll = (ended) => {
    clearInterval(polling);
    polling = setInterval(() => call('tmState').then((s) => { tell(s.progress); if (!s.progress) ended(); }).catch(() => {}), 500);
    polling?.unref?.();
  };
  tell(view.progress);
  // A backup that was already under way when this was drawn is followed to its end, then drawn again.
  clearInterval(polling);
  // The new page takes the place of this one without moving the focus or clearing what was said, and
  // waits while the person is typing in it.
  if (view.progress) poll(async () => {
    if (section.contains(section.ownerDocument.activeElement)) return;
    clearInterval(polling);
    if (section.isConnected) section.replaceWith(await timeMachinePanel(ctx));
  });
  const back = button('Back up now', () => act(async () => {
    const sealed = form.sealed || !!form.pass;
    if (sealed && form.pass !== form.again) throw Error('The two passphrases are not the same.');
    progress.textContent = 'Backing up…';
    cancel.hidden = false;
    poll(() => {});
    try {
      made = await call('tmBackup', { label: form.label, sealed, passphrase: form.pass, remember: form.remember });
      form.label = form.pass = form.again = '';
      say('Backup made and verified.');
    } finally { clearInterval(polling); tell(null); }
  }), true);
  section.append(row(back, cancel), progress);
  if (made) {
    const left = made.left, out = [
      ...left.tooBig.map((f) => `${f.project}: ${f.path} (too large)`), ...left.changed.map((f) => `${f.project}: ${f.path} (changed while read)`),
      ...left.unreadable.map((f) => `${f.project}: ${f.path} (could not be read)`), ...left.named.map((f) => `${f.project}: ${f.path} (name cannot be restored)`),
    ];
    const count = left.links + left.repositories + left.names + left.tooBig.length + left.changed.length + left.unreadable.length;
    const result = box(text(`Made: ${gb(made.bytes)}, ${many(made.files, 'file')}. Left out: ${count}.`));
    if (made.second) result.append(text(made.second.ok ? 'The copy in the second folder was read back and matches.' : `The second copy FAILED: ${made.second.why}. The first copy is kept.`));
    if (made.removed.length) result.append(text(`Removed by rotation: ${made.removed.join(', ')}`, true));
    if (count) result.append(fold('left', 'What was left out', text(`${many(left.links, 'link')} and ${many(left.repositories, 'Git folder')} are never copied.`), names(out)));
    section.append(result);
  }

  // ---- schedule ----
  const s = view.settings;
  section.append(node('h3', 'Schedule and room'));
  if (s.damaged) section.append(text('The settings file is damaged and is left as it is, so nothing runs by itself.'));
  const save = (change) => act(async () => { await call('tmSettings', change); say('Saved.'); });
  section.append(
    labelled('Back up by itself', select('How often to back up', s.every, [['off', 'Off'], ['day', 'Every day'], ['week', 'Every week']], (v) => save({ every: v }))),
    labelled('With no passphrase remembered', select('Scheduled backup with no passphrase', s.unsealed, [['open', 'Make it unsealed'], ['skip', 'Skip it']], (v) => save({ unsealed: v }))),
    labelled('Keep at most (GB)', (() => {
      const e = node('input', null, { type: 'number', min: 1, max: 10000, 'aria-label': 'Most space for backups in gigabytes' });
      e.value = s.limitGB;
      e.addEventListener('change', () => save({ limitGB: Number(e.value) }));
      return e;
    })()),
    text('Schedules run only while the app is open, for the world on screen; a missed one runs once, five minutes after start. A backup is also made before an app update changes the world’s database.', true),
    text('Kept: the newest 7, then one a week for 8 weeks, then one a month for 12 months. Labelled and pinned ones are never rotated away. Over the space limit the oldest unpinned goes first, never the newest.', true),
    text(s.second ? `Second folder: ${s.second}. Each new backup is copied there and read back. A passphrase is recommended for it. Removing old backups does not touch that folder.`
      : 'No second folder. An external disk or a folder another program syncs can hold a second copy; a passphrase is recommended then.'),
    row(button('Choose a second folder…', () => act(async () => { say(await call('tmSecond', true) ? 'Second folder set.' : 'Nothing chosen.'); })),
      ...(s.second ? [button('Stop using the second folder', () => act(async () => { await call('tmSecond', false); }))] : [])));

  // ---- archive ----
  section.append(node('h3', 'Archive'));
  if (view.listDamaged) section.append(text('The list of labels, pins and checks is damaged and is left as it is. Nothing is removed while it is.'));
  if (!view.list.length) section.append(text('No backup of this world is kept yet.', true));
  const show = (file) => { picked = file; readPass = ''; seen = workflows = compared = said = null; chosenFlows.clear(); };
  const called = nameAll(view.list, { id: (b) => b.file, mark: (b) => b.file, label: (b) => new Date(b.made).toDateString() + ' ' + new Date(b.made).toLocaleTimeString() + (b.label ? ' ' + b.label : '') });
  let day = null, list = null;
  for (const b of view.list) {
    const when = new Date(b.made), date = when.toDateString();
    if (date !== day) { day = date; list = node('ul', null, { class: 'archive' }); section.append(node('h4', date), list); }
    const name = called.get(b.file), item = node('li', null, { 'data-file': b.file });
    item.append(node('strong', when.toLocaleString() + (b.label ? ' · ' + b.label : '')),
      text(`${gb(b.bytes)} · ${b.sealed === null ? 'sealed or not: not recorded' : b.sealed ? 'sealed' : 'not sealed'} · ${b.checked ? `${b.checked.ok ? 'checked' : 'CHECK FAILED'} ${new Date(b.checked.at).toLocaleString()}` : 'not checked'}${b.pinned ? ' · pinned' : ''}`, true),
      row(button('Open ' + name, () => act(async () => show(b.file))),
        button((b.pinned ? 'Unpin ' : 'Pin ') + name, () => act(async () => { await call('tmPin', b.file, !b.pinned); }))));
    list.append(item);
  }

  section.append(node('h3', 'From elsewhere'),
    row(button('Open a backup file…', () => act(async () => { if (await call('tmOpen', 'file')) show(OUTSIDE); })),
      button('Open an older backup folder…', () => act(async () => { if (await call('tmOpen', 'folder')) show(OUTSIDE); }))),
    text('Without the app: node scripts/restore-backup.js BACKUP_FOLDER_OR_FILE NEW_PROFILE_FOLDER, from the LIMINAL OS source code, always writes a new profile folder.', true));

  // ---- one backup ----
  const entry = view.list.find((b) => b.file === picked), outside = picked === OUTSIDE ? view.outside : null;
  if (entry || outside) {
    const folderOnly = outside?.kind === 'folder';
    const panel = node('div', null, { class: 'opened' });
    panel.append(node('h3', 'Opened: ' + (entry ? new Date(entry.made).toLocaleString() + (entry.label ? ' · ' + entry.label : '') : outside.name)));
    if (!folderOnly) panel.append(labelled('Passphrase, if sealed', input('Passphrase of the opened backup', 'password', readPass, (v) => { readPass = v; }, { autocomplete: 'off' })));
    panel.append(row(
      button('Check this backup', () => act(async () => { const r = await call('tmCheck', picked, readPass); said = r.ok ? 'Checked: every part is whole.' : (r.ok === null ? 'Not checked: ' : 'CHECK FAILED: ') + r.why; say(said); })),
      button('Look inside', () => act(async () => { seen = { file: picked, ...await call('tmLook', picked, readPass) }; compared = null; }), true),
      button('Close the opened backup', () => act(async () => { picked = seen = null; readPass = ''; }))));
    if (said) panel.append(text(said));
    const look = seen?.file === picked ? seen : null;
    panel.append(labelled('Name of the new world', input('Name of the new world', 'text', form.worldName, (v) => { form.worldName = v; }, { maxlength: 48 })),
      row(button('Bring back the whole world as a new world', () => act(async () => {
        const world = await call('tmBringWorld', picked, form.worldName, readPass);
        form.worldName = '';
        said = `Brought back as the world “${world.label}”, paused. This world is unchanged. Open it in the World Directory.`;
        say(said);
      }))));
    if (look?.folder) panel.append(text(`An older backup folder: ${many(look.files, 'file')}, ${gb(look.bytes)}. It can be brought back as a whole world.`));
    else if (look) {
      const c = look.counts;
      panel.append(text(`Made ${look.made ? new Date(look.made).toLocaleString() : 'at a time not recorded'} of “${look.world}”: ${many(c.projects, 'project')}, ${many(c.agents, 'agent')}, ${many(c.tasks, 'task')}, ${many(c.memories, 'memory', 'memories')}, ${many(c.documents, 'document')}, ${many(c.workflows, 'workflow')}. Nothing brought back grants a permission or starts anything.`));
      if (look.unread) panel.append(text('The records of the world on screen could not be opened, so nothing here is compared with it or brought into it. Bring the whole world back as a new one. ' + look.unread));
      const projects = nameAll(look.projects, { id: (p) => p.folder, label: (p) => p.name });
      for (const p of look.projects) {
        const name = projects.get(p.folder);
        const block = node('div', null, { class: 'project' });
        block.append(node('h4', `${p.name}: ${many(p.files, 'file')}, ${gb(p.bytes)}`),
          text(p.here ? `Compared with ${p.here} now: ${p.added.count} not in the backup, ${p.changed.count} changed, ${p.gone.count} gone.` : look.unread ? 'Not compared.' : 'No project like this is here now.'));
        if (look.unread) { panel.append(block); continue; }
        for (const [word, part] of [['Not in the backup', p.added], ['Changed since the backup', p.changed], ['Gone since the backup', p.gone]]) {
          if (p.here && part.count) block.append(fold(p.folder + word, `${word}, ${name} (${part.count})`, names(part.names)));
        }
        const bring = (which, done) => act(async () => {
          const r = await call('tmBringProject', picked, which, readPass);
          const sealed = { remembered: ' It is sealed with the passphrase remembered for this run.', opened: ' It is sealed with the passphrase of the opened backup.', none: ' It is not sealed.' };
          said = `${done}: ${many(r.written, 'file')} written into ${r.project}.` + (r.safety ? ' A safety backup was made first.' + (sealed[r.sealedWith] ?? '') : '') +
            (r.kept.count ? ` Kept, not in the backup: ${r.kept.names.join(', ')}.` : '') + (r.refused.length ? ` Not written: ${r.refused.map((x) => `${x.path} (${x.why})`).join(', ')}.` : '');
          say(said);
          compared = null;
          // The files are written whatever looking again says.
          seen = await call('tmLook', picked, readPass).then((found) => ({ file: picked, ...found }), () => null);
        });
        block.append(row(...(p.here ? [button(`Bring back the files of ${name}`, () => bring({ folder: p.folder }, 'Brought back'))] : []),
          button(`Bring ${name} into a new project`, () => bring({ folder: p.folder, asNew: true }, 'Brought into a new project'))));
        if (p.list.length) {
          if (!p.list.some((f) => f.path === chosenFile[p.folder])) chosenFile[p.folder] = p.list[0].path;
          const which = () => ({ folder: p.folder, path: chosenFile[p.folder] });
          block.append(row(select('One file of ' + name, chosenFile[p.folder], p.list.map((f) => [f.path, f.path]), (v) => { chosenFile[p.folder] = v; }),
            button(`Compare the picked file of ${name}`, () => act(async () => { compared = { folder: p.folder, ...await call('tmFile', picked, which(), readPass) }; })),
            ...(p.here ? [button(`Bring back the picked file of ${name}`, () => bring(which(), 'Brought back ' + chosenFile[p.folder]))] : [])));
        }
        if (compared?.folder === p.folder) {
          const side = (title, value, none) => { const d = node('div'); d.append(node('h5', title), value === null ? text(none, true) : node('pre', value, { tabindex: 0 })); return d; };
          const both = node('div', null, { class: 'compare' });
          both.append(side('In the backup', compared.then, 'Not shown: not text, or 200 KB or more.'), side('Now', compared.now, compared.state === 'gone' ? 'The file is gone.' : 'Not shown: not text, or 200 KB or more.'));
          block.append(text(`${compared.path}: ${compared.state === 'same' ? 'the same' : compared.state === 'gone' ? 'not here now' : 'changed since'}.`), both);
        }
        panel.append(block);
      }
      if (!look.unread) panel.append(row(
        button('Bring back the memories not here now', () => act(async () => { const r = await call('tmBringMemories', picked, readPass); said = `${many(r.added, 'memory', 'memories')} taken in, ${r.skipped} already here or without an owner here.`; say(said); })),
        button('Show its workflows', () => act(async () => { workflows = { file: picked, list: await call('tmWorkflows', picked, readPass) }; chosenFlows.clear(); }))));
      if (workflows?.file === picked) {
        if (!workflows.list.length) panel.append(text('This backup holds no workflow.', true));
        else {
          const flows = nameAll(workflows.list, { label: (w) => `${w.name} (${w.project})` });
          for (const w of workflows.list) panel.append(check(flows.get(w.id), chosenFlows.has(w.id), (v) => (v ? chosenFlows.add(w.id) : chosenFlows.delete(w.id))));
          panel.append(row(button('Bring back the chosen workflows, switched off', () => act(async () => {
            const r = await call('tmBringWorkflows', picked, [...chosenFlows], readPass);
            said = `Brought in switched off: ${r.added.join(', ') || 'none'}.` + r.failed.map((f) => ` ${f.name}: ${f.why}`).join('');
            say(said);
          }))));
        }
      }
    }
    section.append(panel);
  }
  if (view.history.length) section.append(fold('history', 'History', names(view.history.map((h) => `${new Date(h.at).toLocaleString()} · ${h.line}`))));
  return section;
}
