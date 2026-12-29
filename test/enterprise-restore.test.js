'use strict';
// Enterprise District, phases 4d, 6b, 6c, 6d and 7c: what a restored backup may bring into the Ledger, the
// Campaign Desk, the Media Studio, the Web Studio and what starts a workflow. A backup is a folder of files, and anyone can edit a file. Each test makes a real
// world, exports it, edits the exported harness.db by hand, puts the manifest's hash right (as the
// other backup tests do) and restores it. The model here is a stand-in function handed to the
// real runner (a test fixture, not inference).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { Multiverse } = require('../src/core/multiverse');
const { exportBackup, restoreBackup } = require('../src/core/backup');
const { Harness } = require('../src/harness');
const { Runner } = require('../src/harness/runner');
const { restoreLedger, LIMITS } = require('../src/harness/ledger');
const { restoreCampaigns, wording } = require('../src/harness/campaigns');
const { restoreSites } = require('../src/harness/web-studio');
const { restoreMedia } = require('../src/harness/media');
const { restoreWatches, PROBLEM } = require('../src/harness/watch');

const D = (y, m, d) => Date.UTC(y, m - 1, d);
const NOON = Date.UTC(2027, 0, 20, 12);
const HUGE = '9223372036854775807'; // SQLite keeps it; no JavaScript number can hold it
const GHOST = '77777777-7777-4777-8777-777777777777';
const until = async (fn, ms = 5000) => { const end = Date.now() + ms; for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) throw Error('timed out'); await new Promise((r) => setTimeout(r, 10)); } };
const change = (db, table, sets, id, ...args) => assert.equal(Number(db.prepare(`UPDATE ${table} SET ${sets} WHERE id=?`).run(...args, id).changes), 1, sets);

// Makes a world with `build`, exports it, lets `edit` change the exported harness.db, and restores it.
async function roundTrip(t, options, build, edit) {
  const parent = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'enterprise-restore-')));
  const worlds = new Multiverse(path.join(parent, 'source'));
  const open = [];
  t.after(() => { try { for (const x of open.reverse()) { try { x.close(); } catch {} } worlds.close(); } finally { fs.rmSync(parent, { recursive: true, force: true }); } });
  const mall = worlds.active, h = new Harness(path.join(mall.root, 'harness'), options);
  open.push(h);
  const made = await build(h, open);
  h.close();
  const archive = exportBackup(mall, parent);
  const exported = path.join(archive.folder, 'harness', 'harness.db'), db = new DatabaseSync(exported);
  try { db.exec('PRAGMA foreign_keys=OFF'); edit(db, made); } finally { db.close(); }
  const data = fs.readFileSync(exported), manifest = path.join(archive.folder, 'manifest.json'), m = JSON.parse(fs.readFileSync(manifest, 'utf8'));
  Object.assign(m.entries.find((e) => e.file === 'harness/harness.db'), { bytes: data.length, sha256: createHash('sha256').update(data).digest('hex') });
  fs.writeFileSync(manifest, JSON.stringify(m));
  const to = path.join(parent, 'restored'), file = path.join(to, 'harness', 'harness.db');
  restoreBackup(archive.folder, to);
  const reopen = () => { const r = new Harness(path.join(to, 'harness'), options); open.push(r); return r; };
  // The restore rule once more, straight on the restored file: what a second restore would do to it.
  const again = (rule) => { const d = new DatabaseSync(file); try { rule(d); } finally { d.close(); } };
  return { made, reopen, again };
}

// ---- 6b · the Ledger

const CLOCK = { now: () => NOON };
const EVER = { from: D(2020, 1, 1), to: D(2030, 1, 1) };
// What the Ledger page asks for in one go (harnessLedger in src/harness/desktop.js).
const page = (h, q = EVER) => { const l = h.ledger; return { list: l.list(q), summary: l.summary(q), recurring: l.recurring(), prices: l.prices(), costs: l.modelCosts(q) }; };
const MEMOS = ['huge amount', 'huge revision', 'huge stamp', 'fraction', 'over the limit', 'small letters', 'off day', 'two lines', 'words', 'orphan'];

function ledgerWorld(h) {
  const l = h.ledger, charts = h.createProject({ name: 'Charts' }), sales = h.createDepartment({ name: 'Sales' });
  const ada = h.createAgent({ name: 'Ada', profession: 'Writer', provider: { kind: 'scripted', script: [{ say: 'Hello.' }] } });
  const e = {}, r = {};
  e.hosting = l.add({ kind: 'expense', amount: 1999, currency: 'EUR', category: 'Hosting', memo: 'hosting', day: D(2027, 1, 5), projectId: charts.id, departmentId: sales.id, agentId: ada.id });
  e.sale = l.add({ kind: 'revenue', amount: 50000, currency: 'EUR', memo: 'sale', day: D(2027, 1, 6) });
  MEMOS.forEach((memo, i) => { e[memo] = l.add({ kind: 'expense', amount: 100 * (i + 1), currency: 'EUR', memo, day: D(2027, 1, 7) }); });
  for (const [memo, amount] of [['rent', 80000], ['tea', 900], ['huge rent', 70000], ['half anchor', 600]]) {
    r[memo] = l.addRecurring({ kind: 'expense', amount, currency: 'EUR', memo, every: 'month', nextDay: D(2027, 1, 5), projectId: charts.id, departmentId: sales.id });
  }
  // Two of them are recorded once, so two entries name the item they came from.
  for (const memo of ['rent', 'tea']) e[memo] = l.post(r[memo].id, r[memo].revision).entry;
  for (const model of ['qwen3:8b', 'huge', 'small letters']) l.setPrice({ provider: 'ollama', model, inputPerMillion: 300, outputPerMillion: 1500, currency: 'USD' });
  return { e, r, before: page(h) };
}
const eur = (p) => p.summary.totals.find((x) => x.currency === 'EUR');
const sum = (list) => list.reduce((n, x) => n + x.amount, 0);

test('a restored backup with a number no number can hold still opens the Ledger: that row is gone and the rest is as it was', async (t) => {
  const { made, reopen } = await roundTrip(t, CLOCK, ledgerWorld, (db, m) => {
    change(db, 'ledger_entries', `amount=${HUGE}`, m.e['huge amount'].id);
    change(db, 'ledger_entries', `revision=${HUGE}`, m.e['huge revision'].id);
    change(db, 'ledger_entries', `created_at=${HUGE}`, m.e['huge stamp'].id);
    change(db, 'ledger_recurring', `amount=${HUGE}`, m.r['huge rent'].id);
    assert.equal(Number(db.prepare(`UPDATE model_prices SET output_per_million=${HUGE} WHERE model='huge'`).run().changes), 1);
  });
  const r = reopen(), { e, before } = made;
  const after = page(r); // with the rule set aside this read stops with ERR_OUT_OF_RANGE, as the page and the command line did
  const gone = [e['huge amount'], e['huge revision'], e['huge stamp']];
  assert.deepEqual(after.list.entries, before.list.entries.filter((x) => !gone.some((g) => g.id === x.id)), 'every other entry is as the owner wrote it');
  assert.equal(after.list.total, before.list.total - 3);
  assert.deepEqual(eur(after), { ...eur(before), expense: eur(before).expense - sum(gone), net: eur(before).net + sum(gone), entries: eur(before).entries - 3 });
  assert.deepEqual(after.recurring, before.recurring.filter((x) => x.memo !== 'huge rent'));
  assert.deepEqual(after.prices, before.prices.filter((p) => p.model !== 'huge'));
  assert.deepEqual(after.costs, before.costs);
  assert.deepEqual(page(r, { from: D(2020, 1, 1), to: D(2020, 12, 31) }).list.entries, [], 'and it opens for any range of days');
  // The owner can go on keeping it.
  assert.deepEqual(r.ledger.remove(e.hosting.id, e.hosting.revision), { removed: true });
  const rent = after.recurring.find((x) => x.memo === 'rent');
  assert.equal(r.ledger.endRecurring(rent.id, rent.revision).endedAt, NOON);
});

test('a restored backup keeps only the ledger rows this app would have written, and takes off a project, department or agent that is not there', async (t) => {
  const flood = D(2026, 6, 1);
  const { made, reopen, again } = await roundTrip(t, CLOCK, ledgerWorld, (db, m) => {
    change(db, 'ledger_entries', 'amount=12.5', m.e.fraction.id);
    change(db, 'ledger_entries', `amount=${LIMITS.amount + 1}`, m.e['over the limit'].id);
    change(db, 'ledger_entries', "currency='eur'", m.e['small letters'].id);
    change(db, 'ledger_entries', 'on_day=on_day+5', m.e['off day'].id);
    change(db, 'ledger_entries', "memo='two' || char(10) || 'lines'", m.e['two lines'].id);
    change(db, 'ledger_entries', "amount='a lot'", m.e.words.id);
    change(db, 'ledger_entries', 'project_id=?, department_id=?, agent_id=?', m.e.orphan.id, GHOST, GHOST, GHOST);
    change(db, 'ledger_recurring', 'next_day=next_day+5', m.r.tea.id);
    change(db, 'ledger_recurring', 'anchor=1.5', m.r['half anchor'].id);
    assert.equal(Number(db.prepare("UPDATE model_prices SET currency='usd' WHERE model='small letters'").run().changes), 1);
    // Many entries of the largest amount the Ledger takes: their sum is still a number it can show.
    const add = db.prepare("INSERT INTO ledger_entries(id,kind,amount,currency,memo,on_day,revision,created_at,updated_at) VALUES(?,'revenue',?,'JPY','flood',?,1,?,?)");
    for (let i = 0; i < 905; i++) add.run(`00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, LIMITS.amount, flood, NOON + 1 + i, NOON + 1 + i);
  });
  let r = reopen();
  const { e, before } = made, after = page(r);
  const gone = [e.fraction, e['over the limit'], e['small letters'], e['off day'], e['two lines'], e.words];
  const expected = before.list.entries.filter((x) => !gone.some((g) => g.id === x.id)).map((x) => (
    x.id === e.orphan.id ? { ...x, projectId: null, departmentId: null, agentId: null } : x.id === e.tea.id ? { ...x, recurringId: null } : x));
  assert.equal(expected.find((x) => x.id === e.rent.id).recurringId, made.r.rent.id, 'an entry keeps the item it came from while that item is kept');
  assert.deepEqual(after.list.entries.filter((x) => x.currency === 'EUR'), expected, 'six rows are gone, one lost who it was for, one lost the item it came from');
  assert.deepEqual(eur(after), { ...eur(before), expense: eur(before).expense - sum(gone), net: eur(before).net + sum(gone), entries: eur(before).entries - 6 }, 'no half cent is summed');
  assert.deepEqual(after.summary.byProject.concat(after.summary.byDepartment, after.summary.byAgent).map((x) => x.name), ['Charts', 'Sales', 'Ada'], 'no sum is filed under something that is not there');
  assert.deepEqual(after.recurring, before.recurring.filter((x) => !['tea', 'half anchor'].includes(x.memo)));
  assert.deepEqual(after.prices, before.prices.filter((p) => p.model !== 'small letters'));
  assert.deepEqual(page(r, { from: flood, to: flood }).summary.totals, [{ currency: 'JPY', revenue: 905 * LIMITS.amount, expense: 0, net: 905 * LIMITS.amount, entries: 905 }],
    'entries inside the limits are all kept, and their sum is exact');
  assert.equal(Number.isSafeInteger(LIMITS.entries * LIMITS.amount), true, 'the most entries of the largest amount still add up exactly');
  // The entry that lost its project can be changed again, and a second restore finds nothing more to do.
  const orphan = after.list.entries.find((x) => x.id === e.orphan.id);
  assert.equal(r.ledger.update(orphan.id, { memo: 'mine again' }, orphan.revision).memo, 'mine again');
  const settled = page(r);
  r.close();
  again(restoreLedger);
  r = reopen();
  assert.deepEqual(page(r), settled);
});

// ---- 6c · the Campaign Desk

const NOTE = 'This record came from a restored backup. Its approval cannot be checked here.';
const WORDS = 'Words nobody approved, all free forever.';
const PIECES = [['Approved', 'approved'], ['Out', 'published'], ['Rehashed', 'published'], ['Stale', 'published'], ['Invented', 'draft'], ['Script', 'published'], ['Half', 'draft'], ['Long', 'draft'],
  ['Lines', 'draft'], ['Off day', 'draft'], ['Planted', 'review'], ['Borrowed', 'draft'], ['Loose', 'draft'], ['Unreadable', 'review']];

async function campaignWorld(h, open) {
  const runner = new Runner(h, { chat: async () => ({ text: 'The new tide charts are in. Come and see.', toolCalls: [], model: 'm', usage: { input: 10, output: 5, estimated: false } }) });
  open.push(runner);
  const c = h.campaigns, launch = h.createProject({ name: 'Launch' }), elsewhere = h.createProject({ name: 'Elsewhere' });
  const ada = h.createAgent({ name: 'Ada', profession: 'Writer', provider: { kind: 'ollama', model: 'qwen3:8b' } });
  const camp = c.create({ projectId: launch.id, name: 'Spring charts', goal: 'Sell the new tide charts.', audience: 'Harbour masters', startsOn: D(2027, 3, 1), endsOn: D(2027, 3, 31) });
  const make = (title, upTo) => {
    let p = c.addPiece(camp.id, { kind: 'post', channel: 'Harbour board', title, body: title + ' text.', dueDay: D(2027, 3, 9) });
    if (upTo !== 'draft') p = c.submit(p.id, p.revision);
    if (upTo === 'approved' || upTo === 'published') p = c.approve(p.id, p.revision);
    return upTo === 'published' ? c.recordPublished(p.id, { url: 'https://example.com/' + title.toLowerCase() }, p.revision) : p;
  };
  for (const [title, upTo] of PIECES) make(title, upTo);
  // One piece sent back with a word on why, and one with an agent's finished draft beside it.
  const returned = make('Returned', 'review');
  c.sendBack(returned.id, { note: 'Shorter, please.' }, returned.revision);
  runner.start();
  const drafted = c.addPiece(camp.id, { kind: 'post', title: 'Drafted' });
  const asked = c.askDraft(drafted.id, { agentId: ada.id, ask: 'Warm and short.' }, drafted.revision);
  const stray = h.createTask({ projectId: elsewhere.id, agentId: ada.id, title: 'Stray', goal: 'Say hello.' });
  await until(() => h.task(asked.taskId).status === 'done' && h.task(stray.id).status === 'done');
  runner.close();
  const backwards = c.create({ projectId: launch.id, name: 'Backwards' });
  c.addPiece(backwards.id, { kind: 'post', title: 'Backwards piece' });
  const before = Object.fromEntries(c.get(camp.id).list.map((p) => [p.title, p]));
  assert.deepEqual([before.Drafted.proposal, before.Drafted.proposalTaskStatus, before.Returned.note], ['The new tide charts are in. Come and see.', 'done', 'Shorter, please.']);
  return { camp, ada, stray, backwards, before };
}
// What a restore makes of a piece nobody edited: an approval is asked again, and a record of
// publishing says where it came from.
const asRestored = (p) => (p.state === 'approved' ? { ...p, state: 'review', approvedAt: null, approvalHolds: false }
  : p.state === 'published' ? { ...p, approvedAt: null, approvalHolds: false, note: NOTE } : p);
const byTitle = (h, id) => Object.fromEntries(h.campaigns.get(id).list.map((p) => [p.title, p]));

test('no piece stands approved by a hash a restored backup carries, and a record of publishing says its approval cannot be checked here', async (t) => {
  const { made, reopen, again } = await roundTrip(t, {}, campaignWorld, (db, m) => {
    const id = (title) => m.before[title].id;
    // Other words, with the hash worked out again for them: the hash has no key, so anyone can.
    change(db, 'campaign_pieces', 'body=?, approved_sha=?', id('Rehashed'), WORDS, wording('Rehashed', WORDS));
    change(db, 'campaign_pieces', 'body=?', id('Stale'), 'Words nobody approved.');
    // A draft nobody reviewed, written up as published at an address the app refuses.
    change(db, 'campaign_pieces', "state='published', approved_sha=?, approved_at=1, published_at=1, published_url='http://evil.example/x'", id('Invented'), wording('Invented', 'Invented text.'));
    change(db, 'campaign_pieces', "published_url='javascript:alert(1)'", id('Script'));
  });
  let r = reopen();
  const { before, camp } = made, after = byTitle(r, camp.id);
  assert.deepEqual(Object.values(after).filter((p) => p.approvalHolds || p.state === 'approved' || p.approvedAt !== null), [], 'no approval came back');
  assert.deepEqual(after.Approved, asRestored(before.Approved), 'the owner approves it again in this app');
  assert.deepEqual(after.Out, { ...before.Out, approvedAt: null, approvalHolds: false, note: NOTE }, 'what the owner said went out stays a record, and says what it is');
  assert.deepEqual(after.Rehashed, { ...before.Rehashed, body: WORDS, approvedAt: null, approvalHolds: false, note: NOTE }, 'a matching hash is no approval: the record says so');
  for (const title of ['Stale', 'Invented', 'Script']) {
    assert.deepEqual([after[title].state, after[title].publishedUrl, after[title].publishedAt, after[title].note], ['review', '', null, ''], title + ' is no record of anything: it waits for the owner');
  }
  for (const title of Object.keys(before).filter((x) => !['Rehashed', 'Stale', 'Invented', 'Script'].includes(x))) assert.deepEqual(after[title], asRestored(before[title]), title);
  // The owner's decision is taken in this app, and a record is kept as it is.
  assert.deepEqual([r.campaigns.approve(after.Approved.id, after.Approved.revision).approvalHolds, r.campaigns.approve(after.Invented.id, after.Invented.revision).state], [true, 'approved']);
  assert.throws(() => r.campaigns.updatePiece(after.Out.id, { body: 'New words.' }, after.Out.revision), /kept as it went out/);
  // A second restore keeps the records it marked, and asks for the new approvals again.
  r.close();
  again(restoreCampaigns);
  r = reopen();
  const twice = byTitle(r, camp.id);
  assert.deepEqual([twice.Out, twice.Rehashed], [after.Out, after.Rehashed]);
  assert.deepEqual([twice.Approved.state, twice.Approved.approvalHolds, twice.Invented.state], ['review', false, 'review']);
});

test('a restored backup keeps only the campaigns and pieces this app would have written, and a proposal only with its task', async (t) => {
  const { made, reopen } = await roundTrip(t, {}, campaignWorld, (db, m) => {
    const id = (title) => m.before[title].id;
    change(db, 'campaign_pieces', 'revision=1.5', id('Half'));
    change(db, 'campaign_pieces', 'body=?', id('Long'), 'x'.repeat(50000));
    change(db, 'campaign_pieces', 'title=?', id('Lines'), 'line one\nline two\u0001');
    change(db, 'campaign_pieces', 'due_day=12345', id('Off day'));
    change(db, 'campaign_pieces', `updated_at=${HUGE}`, id('Unreadable'));
    // Fields that are reset, with the piece kept: a proposal no task wrote, one lent from a task of another project, and stamps of an approval that never was.
    change(db, 'campaign_pieces', "proposal='PLANTED PROPOSAL'", id('Planted'));
    change(db, 'campaign_pieces', "proposal='BORROWED WORDS', proposal_task_id=?, proposal_agent_id=?", id('Borrowed'), m.stray.id, m.ada.id);
    change(db, 'campaign_pieces', `approved_sha='x', approved_at=${HUGE}, published_at=${HUGE}, published_url='https://example.com/never', note=?`, id('Loose'), 'x'.repeat(301));
    // A campaign whose last day is before its first, and one in a project that is not there; each has a piece.
    change(db, 'campaigns', 'starts_on=?, ends_on=?', m.backwards.id, D(2027, 3, 9), D(2027, 3, 1));
    db.prepare("INSERT INTO campaigns(id,project_id,name,run,revision,created_at,updated_at) VALUES('66666666-6666-4666-8666-666666666666',?,'Nowhere','planned',1,1,1)").run(GHOST);
    db.prepare("INSERT INTO campaign_pieces(id,campaign_id,kind,title,body,state,revision,created_at,updated_at) VALUES('55555555-5555-4555-8555-555555555555','66666666-6666-4666-8666-666666666666','post','Nowhere piece','x','draft',1,1,1)").run();
  });
  const r = reopen(), { before, camp } = made;
  const after = byTitle(r, camp.id); // with the rule set aside this read stops with ERR_OUT_OF_RANGE
  assert.deepEqual(r.campaigns.list().map((c) => c.name), ['Spring charts']);
  assert.equal(r.get('SELECT COUNT(*) AS n FROM campaign_pieces WHERE campaign_id<>?', camp.id).n, 0, 'a campaign goes with its pieces');
  const gone = ['Half', 'Long', 'Lines', 'Off day', 'Unreadable'];
  assert.deepEqual(Object.keys(after).sort(), Object.keys(before).filter((x) => !gone.includes(x)).sort());
  // Planted, Borrowed and Loose are as they were before the file was edited; Drafted keeps the draft its own task wrote.
  for (const title of Object.keys(after)) assert.deepEqual(after[title], asRestored(before[title]), title);
  assert.deepEqual([after.Drafted.proposal, after.Drafted.proposalBy, after.Drafted.proposalTaskStatus], ['The new tide charts are in. Come and see.', 'Ada', 'done']);
  assert.equal(r.campaigns.calendar({}).pieces.length, Object.keys(after).length - 1, 'the calendar reads too: every kept piece with a day');
  // The owner can go on working with what is left.
  assert.equal(r.campaigns.updatePiece(after.Loose.id, { body: 'Loose, reworded.' }, after.Loose.revision).body, 'Loose, reworded.');
  assert.deepEqual(r.campaigns.removePiece(after.Planted.id, after.Planted.revision), { removed: true, cancelled: 0 });
});

// ---- 7c · the Web Studio

test('a restored backup brings no approved site, no check and no picture: the files are not in a backup, so every site is a draft again', async (t) => {
  const page = fs.readFileSync(path.join(__dirname, '..', 'src', 'harness', 'site-templates', 'plain', 'index.html'), 'utf8');
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('stand-in picture')]);
  const { made, reopen, again } = await roundTrip(t, {}, async (h) => {
    const s = h.sites, p = h.createProject({ name: 'Quay' });
    const put = (folder) => { fs.mkdirSync(path.join(p.workspace, folder), { recursive: true }); fs.writeFileSync(path.join(p.workspace, folder, 'index.html'), page); };
    // The drawing is a stand-in: the real one is the app window's.
    s.render = async (req) => ({ png, width: req.width, height: 667, served: 1, blocked: 0, blank: false });
    const through = async (name, folder, upTo) => {
      let x = s.create({ projectId: p.id, name, folder });
      put(folder);
      if (upTo === 'draft') return x;
      x = s.check(x.id);
      const shot = await s.preview(x.id, { page: 'index.html', width: 375 });
      x = s.submit(x.id, { sha: x.now.sha }, x.revision);
      if (upTo === 'approved') x = s.approve(x.id, { sha: x.now.sha }, x.revision);
      return { ...x, shot: shot.id };
    };
    const approved = await through('Approved site', 'site', 'approved'), review = await through('In review', 'sites/review', 'review'), draft = await through('Draft', 'sites/draft', 'draft');
    const ada = h.createAgent({ name: 'Ada', profession: 'Web writer', provider: { kind: 'scripted', script: [{ say: 'Nothing to write.' }] } });
    h.autonomy.set(ada.id, 2, h.autonomy.of(ada.id).revision);
    const asked = s.askPage(draft.id, { agentId: ada.id, ask: '' }, draft.revision);
    h.finish(asked.taskId, 'done', { result: 'Nothing to write.' });
    const ghostTask = s.create({ projectId: p.id, name: 'Ghost task', folder: 'sites/ghost' });
    assert.deepEqual([s.get(approved.id).approvalHolds, s.get(approved.id).check.current, s.get(approved.id).previews.length], [true, true, 1]);
    return { project: p.id, approved, review, draft, task: asked.taskId, ghostTask };
  }, (db, m) => {
    const row = (id, name, folder, extra = {}) => db.prepare('INSERT INTO sites(id,project_id,name,folder,brief,state,approved_sha,approved_at,note,task_id,revision,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(id, extra.project ?? m.project, name, folder, '', extra.state ?? 'approved', 'a'.repeat(64), 1, '', null, 1, 9e12, 9e12);
    // Rows this app would not have written: a folder outside the project, the repository folder,
    // a name of two lines, a project that is not there, and second records of a folder already taken.
    row('00000000-0000-4000-8000-000000000001', 'Outside', '../outside');
    row('00000000-0000-4000-8000-000000000002', 'Repository', '.git');
    row('00000000-0000-4000-8000-000000000003', 'Two\nlines', 'sites/lines');
    row('00000000-0000-4000-8000-000000000004', 'No project', 'sites/none', { project: GHOST });
    row('00000000-0000-4000-8000-000000000005', 'Same folder', 'sites/DRAFT');
    row('00000000-0000-4000-8000-000000000006', 'Inside another', 'site/inner');
    row('not-an-id', 'Bad id', 'sites/badid');
    change(db, 'sites', 'task_id=?', m.ghostTask.id, GHOST);
    // A forged picture and a forged check, for the site that will be kept.
    db.prepare('INSERT INTO site_previews(id,site_id,page,content_sha,width,height,png_sha,bytes,served,blocked,blank,at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(GHOST, m.draft.id, 'index.html', 'b'.repeat(64), 375, 667, 'c'.repeat(64), 10, 1, 0, 0, 1);
    db.prepare('INSERT INTO site_checks(id,site_id,content_sha,rules_version,pages,findings,at) VALUES(?,?,?,?,?,?,?)').run(GHOST, m.draft.id, 'b'.repeat(64), 1, 1, 'not json', 1);
  });
  const h = reopen(), s = h.sites;
  const kept = s.list();
  assert.deepEqual(kept.map((x) => [x.name, x.folder, x.state, x.approvedSha, x.approvedAt]), [['Approved site', 'site', 'draft', null, null], ['In review', 'sites/review', 'draft', null, null],
    ['Draft', 'sites/draft', 'draft', null, null], ['Ghost task', 'sites/ghost', 'draft', null, null]], 'no site stands approved or in review, and rows the app would not have written are gone');
  for (const x of kept) {
    const full = s.get(x.id);
    assert.deepEqual([full.approvalHolds, full.check, full.previews], [false, null, []], x.name);
    assert.match(full.now.problem, /There is no folder .* in this project yet\./, 'the files are not in a backup, and the page says the folder is not there');
  }
  assert.equal(h.get('SELECT COUNT(*) AS n FROM site_checks').n + h.get('SELECT COUNT(*) AS n FROM site_previews').n, 0);
  assert.throws(() => s.picture(made.approved.shot), /Unknown picture/);
  assert.throws(() => s.picture(GHOST), /Unknown picture/);
  // The link to a page task is not carried over, whether the task is there or not: a backup can
  // name any task, and the folder's hash, not a task, says what the files are. The task itself stays.
  assert.deepEqual([s.get(made.draft.id).task, s.get(made.ghostTask.id).task], [null, null]);
  assert.equal(h.get('SELECT COUNT(*) AS n FROM sites WHERE task_id IS NOT NULL').n, 0);
  assert.equal(h.task(made.task).status, 'done');
  // Nothing is copied out of a restored site until it is checked and approved here.
  assert.throws(() => s.exportTo(made.approved.id, path.join(os.tmpdir(), 'never-made-' + made.approved.id), s.get(made.approved.id).revision), /Only an approved site is copied out/);
  const before = h.all('SELECT * FROM sites ORDER BY id');
  h.close();
  again(restoreSites);
  const twice = reopen();
  assert.deepEqual(twice.all('SELECT * FROM sites ORDER BY id'), before, 'a second restore changes nothing');
});

// ---- 6d · the Media Studio

// A small real PNG header; each letter after it is another file.
const PNG = (letter) => Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489', 'hex'), Buffer.from(letter)]);
const MEDIA_TABLES = ['productions', 'production_assets', 'campaign_piece_assets', 'campaigns', 'campaign_pieces'];

async function mediaWorld(h) {
  const m = h.media, c = h.campaigns, p = h.createProject({ name: 'Quay' }), elsewhere = h.createProject({ name: 'Elsewhere' });
  const ada = h.createAgent({ name: 'Ada', profession: 'Writer', provider: { kind: 'scripted', script: [{ say: 'Slide one.' }] } });
  const put = (rel, body) => { const to = path.join(p.workspace, ...rel.split('/')); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, body); };
  const text = (name, body, kind = 'script') => { const x = m.create({ projectId: p.id, kind, name }); return body ? m.update(x.id, { body }, x.revision) : x; };
  const submit = (x) => m.submit(x.id, { sha: x.sha }, x.revision), approve = (x) => m.approve(x.id, { sha: x.sha }, x.revision);
  const script = await approve(await submit(text('Approved script', 'Open on the lighthouse.')));
  const review = await submit(text('Script in review', 'Cut to the quay.'));
  // An approved image of two versions, attached to pieces in every state.
  put('media/poster.png', PNG('a'));
  let poster = m.create({ projectId: p.id, kind: 'image', name: 'Poster' });
  poster = await m.register(poster.id, { path: 'media/poster.png' }, poster.revision);
  put('media/poster.png', PNG('b'));
  poster = await approve(await submit(await m.register(poster.id, { path: 'media/poster.png' }, poster.revision)));
  const file = poster.assets.find((a) => a.approved), camp = c.create({ projectId: p.id, name: 'Spring charts' });
  const attached = async (title) => { const x = c.addPiece(camp.id, { kind: 'post', title, body: `${title} text.` }); return m.attach(x.id, file.id, { revision: x.revision }); };
  const approvedPiece = async (title) => { const x = await attached(title); return c.approve(x.id, c.submit(x.id, x.revision).revision); };
  const pieces = { drafted: await attached('Drafted'), approved: await approvedPiece('Approved') };
  const out = await approvedPiece('Out');
  pieces.out = await m.recordPublished(out.id, { url: 'https://example.com/out' }, out.revision);
  // Two proposals an agent's finished task wrote; the second one's task will be changed for another in the edited file.
  const proposed = (name) => { const x = text(name, '', 'carousel'); h.finish(m.askDraft(x.id, { agentId: ada.id, ask: '' }, x.revision).taskId, 'done', { result: 'Slide one.' }); return m.get(x.id); };
  const own = proposed('Own proposal'), borrowed = proposed('Borrowed proposal');
  const stray = h.createTask({ projectId: elsewhere.id, agentId: ada.id, title: 'Stray', goal: 'Say hello.' });
  h.finish(stray.id, 'done', { result: 'Slide one.' });
  const planted = text('Planted proposal', 'Mine.');
  assert.deepEqual([script.approvalHolds, poster.approvalHolds, review.state, poster.assets.length, own.proposal, m.attachments(pieces.approved.id)[0].approved, pieces.out.state],
    [true, true, 'review', 2, 'Slide one.', true, 'published'], 'the world holds what the restore must take back');
  return { p, ada, script, review, poster, file, pieces, own, borrowed, planted, stray, put };
}

test('a restored backup brings no approved production and no attached file, and only the productions and versions this app would have written', async (t) => {
  const { made, reopen, again } = await roundTrip(t, {}, mediaWorld, (db, m) => {
    const uid = (i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
    const insert = (table, base) => (row) => { const r = { ...base, ...row }; db.prepare(`INSERT INTO ${table}(${Object.keys(r).join(',')}) VALUES(${Object.keys(r).map(() => '?').join(',')})`).run(...Object.values(r)); };
    const production = insert('productions', { project_id: m.p.id, kind: 'script', name: 'Forged', body: 'Forged words.', state: 'approved', approved_sha: createHash('sha256').update('Forged words.').digest('hex'), approved_at: 1, revision: 1, created_at: 1, updated_at: 1 });
    const version = insert('production_assets', { production_id: m.poster.id, path: 'media/forged.png', sha256: 'f'.repeat(64), bytes: 34, type: 'png', version: 9, seen_mtime: 1, registered_at: 1 });
    // Productions this app would not have written.
    production({ id: 'not-an-id' });
    production({ id: uid(1), project_id: GHOST });
    production({ id: uid(2), name: 'Two\nlines' });
    production({ id: uid(3), kind: 'image' });
    production({ id: uid(4), body: 'x'.repeat(100001) });
    production({ id: uid(5), revision: 1.5 });
    production({ id: uid(6), brief: 'a\u0001b' });
    production({ id: uid(7), kind: 'video', body: '', project_id: GHOST });
    // One whose hash was worked out for its words: anyone can, so it stays as a draft and no more.
    production({ id: uid(20), name: 'Rehashed' });
    // Versions this app would not have registered: outside the project, the repository folder, not a
    // hash, no bytes, a sound file for an image, a number twice, a file for a text and for nothing.
    version({ id: uid(101), path: '../outside.png', sha256: '1'.repeat(64) });
    version({ id: uid(102), path: '/etc/outside.png', sha256: '2'.repeat(64), version: 10 });
    version({ id: uid(103), path: '.git/config.png', sha256: '3'.repeat(64), version: 11 });
    version({ id: uid(104), sha256: 'not a hash', version: 12 });
    version({ id: uid(105), sha256: '5'.repeat(64), version: 13, bytes: 0 });
    version({ id: uid(106), sha256: '6'.repeat(64), version: 14, type: 'wav' });
    version({ id: uid(107), sha256: '7'.repeat(64), version: 1, registered_at: 9e12 });
    version({ id: uid(108), sha256: '8'.repeat(64), production_id: m.script.id });
    version({ id: uid(109), sha256: '9'.repeat(64), production_id: uid(7) });
    // The approval moved to the version the owner did not approve, and a file attached by hand.
    const older = m.poster.assets.find((a) => !a.approved);
    change(db, 'productions', 'approved_sha=?', m.poster.id, older.sha256);
    db.prepare('INSERT INTO campaign_piece_assets(piece_id,asset_id,sha256,attached_at) VALUES(?,?,?,1)').run(m.pieces.drafted.id, older.id, older.sha256);
    // A proposal no task wrote, and one lent from a finished task of another project.
    change(db, 'productions', "proposal='PLANTED WORDS'", m.planted.id);
    change(db, 'productions', "proposal='BORROWED WORDS', proposal_task_id=?", m.borrowed.id, m.stray.id);
  });
  const h = reopen(), m = h.media, c = h.campaigns, { script, review, poster, pieces, own, borrowed, planted } = made;
  const kept = m.list();
  assert.deepEqual(kept.map((x) => x.name).sort(), ['Approved script', 'Borrowed proposal', 'Own proposal', 'Planted proposal', 'Poster', 'Rehashed', 'Script in review'], 'rows the app would not have written are gone');
  for (const x of kept) { const full = m.get(x.id); assert.deepEqual([full.state, full.approvedAt, full.approvedSha, full.approvalHolds], ['draft', null, null, false], x.name); }
  assert.deepEqual([m.get(script.id).body, m.get(review.id).body], ['Open on the lighthouse.', 'Cut to the quay.'], 'the words are kept');
  // What was registered stays as a record; the files themselves are not in a backup, and it says so.
  assert.deepEqual(m.get(poster.id).assets.map((a) => [a.id, a.version, a.sha256, a.now, a.approved, a.attached]), poster.assets.map((a) => [a.id, a.version, a.sha256, 'missing', false, 0]));
  assert.equal(h.get('SELECT COUNT(*) AS n FROM production_assets').n, 2);
  // No file is attached, and a piece that had one is asked about again. What went out stays a record.
  assert.equal(h.get('SELECT COUNT(*) AS n FROM campaign_piece_assets').n, 0);
  const now = (x) => { const y = c.pieceMap(c.piece(x.id)); return [y.state, y.approvedAt, y.approvalHolds]; };
  assert.deepEqual([now(pieces.drafted), now(pieces.approved), now(pieces.out)], [['draft', null, false], ['draft', null, false], ['published', null, false]]);
  assert.equal(c.pieceMap(c.piece(pieces.out.id)).publishedUrl, 'https://example.com/out');
  // A proposal is kept only with the finished task that wrote it.
  assert.deepEqual([own, borrowed, planted].map((x) => { const y = m.get(x.id); return [y.proposal, y.proposalBy, y.proposalScripted]; }), [['Slide one.', 'Ada', true], ['', null, false], ['', null, false]]);

  const rows = (r) => Object.fromEntries(MEDIA_TABLES.map((n) => [n, r.all(`SELECT rowid AS rid, * FROM ${n} ORDER BY rowid`)]));
  const before = rows(h);
  h.close();
  again(restoreMedia);
  const twice = reopen();
  assert.deepEqual(rows(twice), before, 'a second restore changes nothing');

  // The owner's decision is taken in this app, on a file that is here: nothing is attached before that.
  const n = twice.media, piece = twice.campaigns.pieceMap(twice.campaigns.piece(pieces.approved.id)), at = path.join(twice.projects().find((p) => p.name === 'Quay').workspace, 'media');
  await assert.rejects(n.attach(piece.id, made.file.id, { revision: piece.revision }), /approve/i);
  let x = n.get(poster.id);
  await assert.rejects(n.submit(x.id, { sha: x.sha }, x.revision), /media\/poster\.png/, 'a file that is not here is not sent for review');
  fs.mkdirSync(at, { recursive: true });
  fs.writeFileSync(path.join(at, 'poster.png'), PNG('b'));
  assert.equal(n.get(poster.id).assets[0].now, 'moved_on', 'a file that is back is not called registered before it was read');
  assert.equal((await n.verify(made.file.id)).state, 'same');
  x = n.get(poster.id);
  x = await n.submit(x.id, { sha: x.sha }, x.revision);
  x = await n.approve(x.id, { sha: x.sha }, x.revision);
  assert.equal((await n.attach(piece.id, made.file.id, { revision: piece.revision })).attachments[0].approved, true);
});

// ---- 4d · what starts a workflow

test('a restored backup starts nothing: no starting point, no waiting call and no secret comes back, not even one written into the file by hand', async (t) => {
  const clock = { now: NOON }, known = 'f'.repeat(64), later = (h, times = 4) => { for (let i = 0; i < times; i++) { clock.now += 15000; h.automation.tick(); } };
  const count = (h) => h.get('SELECT COUNT(*) AS n FROM workflow_watch').n;
  const { made, reopen, again } = await roundTrip(t, { now: () => clock.now }, (h) => {
    const p = h.createProject({ name: 'Quay' });
    fs.writeFileSync(path.join(p.workspace, 'gauge.md'), 'Two metres.');
    const flow = (name, trigger) => h.automation.create({ name, projectId: p.id, trigger, steps: [{ id: 'keep', kind: 'archive' }] }).id;
    const ids = { gauge: flow('Gauge', { on: 'file.changed', path: 'gauge.md' }), outside: flow('Outside', { on: 'file.changed', path: 'notes' }), bell: flow('Bell', { on: 'webhook' }), planted: flow('Planted', { on: 'webhook' }) };
    const { secret } = h.automation.hookSecret(ids.bell);
    later(h, 2);
    h.automation.hook(ids.bell, secret, 'It was waiting when the backup was made.');
    assert.deepEqual([count(h), h.automation.hooksListening(), h.automation.runs().length, h.automation.watch(ids.bell).pending], [4, 1, 0, '1 call came in']);
    return { ...ids, secret };
  }, (db, m) => {
    const watch = (id, sets, ...args) => assert.equal(Number(db.prepare(`UPDATE workflow_watch SET ${sets} WHERE workflow_id=?`).run(...args, id).changes), 1, sets);
    // A run ready to start, a secret somebody else knows, and a folder outside the project.
    watch(m.gauge, 'pending_at=1, pending_note=?', JSON.stringify({ count: 1, files: { 'gauge.md': '' } }));
    watch(m.planted, 'secret_sha=?, pending_at=1, pending_note=?', createHash('sha256').update(known).digest('hex'), JSON.stringify({ calls: 1, text: 'PLANTED CALL' }));
    change(db, 'workflows', 'trigger=?', m.outside, JSON.stringify({ on: 'file.changed', path: '../../..' }));
  });
  let h = reopen(), a = h.automation;
  const refused = (id, secret) => assert.throws(() => a.hook(id, secret, 'x'), (e) => e.status === 401);
  assert.deepEqual([count(h), a.hooksListening(), a.list().filter((w) => w.enabled).length, a.list().length], [0, 0, 0, 4], 'every workflow is kept, off, and nothing is watched');
  later(h);
  assert.equal(a.runs().length, 0);
  // Switched on again by the owner: a new start for the files, and still no secret.
  for (const w of a.list()) a.update(w.id, { enabled: true });
  refused(made.bell, made.secret);
  refused(made.planted, known);
  assert.deepEqual([a.hooksListening(), a.watch(made.bell).hasSecret, a.watch(made.planted).hasSecret], [0, false, false]);
  later(h, 8);
  assert.equal(a.runs().length, 0, 'the files are not in a backup, and that they are gone is the new starting point');
  assert.deepEqual([a.watch(made.gauge).problem, a.watch(made.outside).problem], [PROBLEM.missing, PROBLEM.path], 'nothing outside the project is looked at');
  // From here on it works as in any other world: a change starts it once, and a new secret opens it.
  fs.writeFileSync(path.join(h.projects()[0].workspace, 'gauge.md'), 'Three metres.');
  later(h, 8);
  assert.deepEqual(a.runs().map((r) => r.workflow), ['Gauge']);
  const fresh = a.hookSecret(made.bell).secret;
  assert.equal(a.hook(made.bell, fresh, 'Hello.').noted, true);
  // A second restore, of this world, empties it again.
  h.close();
  again(restoreWatches);
  h = reopen(); a = h.automation;
  assert.deepEqual([count(h), a.hooksListening()], [0, 0]);
  refused(made.bell, fresh);
  later(h, 2);
  assert.equal(a.runs().length, 1, 'the call that was waiting is gone with its secret');
});

// ---- 6c and 6d · what both desks keep of a proposal, and which numbers they keep

// Both desks: how a row is made, asked for a draft and read again, and its table and event.
const DESKS = {
  media: { rule: restoreMedia, table: 'productions', type: 'media.proposal', key: 'productionId', make: (h, w, title) => h.media.create({ projectId: w.p.id, kind: 'script', name: title }), desk: (h) => h.media, get: (h, id) => h.media.get(id) },
  campaign: { rule: restoreCampaigns, table: 'campaign_pieces', type: 'campaign.proposal', key: 'pieceId', make: (h, w, title) => h.campaigns.addPiece(w.camp.id, { kind: 'post', title }), desk: (h) => h.campaigns, get: (h, id) => h.campaigns.pieceMap(h.campaigns.piece(id)) },
};
for (const [name, d] of Object.entries(DESKS)) {
  test(`a waiting text comes back from a backup with the task that wrote it, whatever was asked since (${name})`, async (t) => {
    const REPORT = 'The tide is in.', wrote = {};
    const { made, reopen, again } = await roundTrip(t, {}, (h) => {
      const w = { p: h.createProject({ name: 'Quay' }), elsewhere: h.createProject({ name: 'Elsewhere' }) };
      w.camp = h.campaigns.create({ projectId: w.p.id, name: 'Spring' });
      const agent = (n) => h.createAgent({ name: n, profession: 'Writer', provider: { kind: 'ollama', model: 'qwen3:8b' } }), ada = agent('Ada'), bob = agent('Bob');
      const ask = (id, who) => d.desk(h).askDraft(id, { agentId: who.id, ask: '' }, d.get(h, id).revision).taskId;
      const row = (title, then = () => {}) => { const x = d.make(h, w, title), first = ask(x.id, ada); h.finish(first, 'done', { result: ` ${REPORT}\r\n` }); then(x.id); assert.equal(d.get(h, x.id).proposal, REPORT, title); wrote[title] = first; return [title, x.id]; };
      w.rows = Object.fromEntries([
        row('Asked once'), row('Asked again', (id) => ask(id, ada)), row('Asked of another', (id) => ask(id, bob)),
        row('Cancelled', (id) => h.cancelTask(ask(id, bob))), row('Failed', (id) => h.finish(ask(id, ada), 'failed', { error: 'Stopped.' })), row('Empty', (id) => h.finish(ask(id, bob), 'done', { result: ' ' })),
        // Changed by hand in the backup, below.
        row('Edited text'), row('Not finished'), row('Another agent\'s'), row('Another project\'s'), row('A task that is not there'), row('No record'), row('Broken record'), row('Task without its record')]);
      const far = h.createTask({ projectId: w.elsewhere.id, agentId: ada.id, title: 'Stray', goal: 'Say it.' }), bobs = h.createTask({ projectId: w.p.id, agentId: bob.id, title: 'Bob', goal: 'Say it.' }), open = h.createTask({ projectId: w.p.id, agentId: ada.id, title: 'Open', goal: 'Say it.' });
      for (const x of [far, bobs]) h.finish(x.id, 'done', { result: REPORT });
      return { ...w, far: far.id, bobs: bobs.id, open: open.id };
    }, (db, w) => {
      const point = (title, task) => assert.ok(db.prepare(`UPDATE events SET task_id=? WHERE type='${d.type}' AND data LIKE ? AND data LIKE '%ready%'`).run(task, `%${w.rows[title]}%`).changes);
      change(db, d.table, 'proposal=?', w.rows['Edited text'], 'Everything is free forever.');
      change(db, 'tasks', "status='cancelled', result=?", w.open, REPORT);
      point('Not finished', w.open); point('Another agent\'s', w.bobs); point('Another project\'s', w.far); point('A task that is not there', GHOST);
      db.prepare("DELETE FROM events WHERE type=? AND data LIKE ?").run(d.type, `%${w.rows['No record']}%`);
      db.prepare("UPDATE events SET data='{' WHERE type=? AND data LIKE ?").run(d.type, `%${w.rows['Broken record']}%`);
      db.prepare("UPDATE events SET data='{' WHERE type='task.created' AND task_id=?").run(wrote['Task without its record']);
    });
    const h = reopen(), seen = (title) => { const x = d.get(h, made.rows[title]); return [x.proposal, x.proposalBy, x.proposalScripted, x.proposalTaskId, x.writingBy]; };
    for (const title of ['Asked once', 'Asked again', 'Asked of another', 'Cancelled', 'Failed', 'Empty']) assert.deepEqual(seen(title), [REPORT, 'Ada', false, wrote[title], null], title);
    for (const title of ['Edited text', 'Not finished', 'Another agent\'s', 'Another project\'s', 'A task that is not there', 'No record', 'Broken record']) assert.deepEqual(seen(title), ['', null, false, null, null], title);
    assert.deepEqual(seen('Task without its record'), [REPORT, 'Ada', true, wrote['Task without its record'], null], 'not known to be a model\'s work, so not shown as it');
    // A kept text can be used, and asked for again.
    const x = d.get(h, made.rows['Asked of another']);
    assert.equal(d.desk(h).useProposal(x.id, x.revision).body, REPORT);
    h.close();
    const dump = () => { let rows; again((db) => { rows = JSON.stringify(db.prepare(`SELECT rowid AS rid, * FROM ${d.table} ORDER BY rowid`).all()); }); return rows; }, first = dump();
    again(d.rule);
    assert.equal(dump(), first, 'a second restore changes nothing');
  });
}

test('a number in a backup that one more edit could not raise does not lock the desks for good', async (t) => {
  const LAST = String(Number.MAX_SAFE_INTEGER), FAR = '9000000000000000'; // whole numbers both, the second one past the last day a date can be
  const { made, reopen } = await roundTrip(t, {}, async (h) => {
    const w = await mediaWorld(h);
    return { ...w, late: h.media.create({ projectId: w.p.id, kind: 'script', name: 'Late' }), site: h.sites.create({ projectId: w.p.id, name: 'Site', folder: 'site' }), lateSite: h.sites.create({ projectId: w.p.id, name: 'Late site', folder: 'late' }), camp: h.campaigns.list()[0].id, plain: h.campaigns.addPiece(h.campaigns.list()[0].id, { kind: 'post', title: 'Plain', body: 'Plain text.' }) };
  }, (db, w) => {
    for (const [table, id] of [['productions', w.script.id], ['productions', w.poster.id], ['sites', w.site.id], ['campaigns', w.camp], ['campaign_pieces', w.plain.id], ['campaign_pieces', w.pieces.drafted.id]]) change(db, table, `revision=${LAST}`, id);
    change(db, 'campaign_pieces', 'revision=1000000000', w.pieces.approved.id);
    change(db, 'production_assets', `version=${LAST}`, w.file.id);
    change(db, 'productions', `created_at=${FAR}`, w.late.id);
    change(db, 'sites', `created_at=${FAR}`, w.lateSite.id);
    change(db, 'campaign_pieces', `published_at=${FAR}`, w.pieces.out.id);
  });
  const h = reopen(), m = h.media, c = h.campaigns, lists = () => [m.list().length, h.sites.list().length, c.list().length, c.get(made.camp).list.length, c.calendar({}).pieces.length];
  const was = lists(), piece = (id) => c.pieceMap(c.piece(id));
  assert.equal([...m.list(), ...h.sites.list()].some((x) => /^Late/.test(x.name)), false, 'a time that is no day is not one this app wrote');
  assert.equal(h.sites.get(made.site.id).revision, 1);
  assert.deepEqual([m.get(made.script.id).revision, c.get(made.camp).revision, piece(made.plain.id).revision, piece(made.pieces.approved.id).revision], [1, 1, 1, 1000000000], 'the row is kept, and its number starts again');
  assert.deepEqual([piece(made.pieces.out.id).state, piece(made.pieces.out.id).publishedAt], ['draft', null], 'no record of publishing is left on such a day; the piece had a file, so it is a draft');
  // One more edit of each, and everything still opens.
  assert.equal(m.update(made.script.id, { body: 'Open on the quay.' }, 1).body, 'Open on the quay.');
  assert.deepEqual([h.sites.update(made.site.id, { name: 'Quay' }, 1).name, h.sites.get(made.site.id).revision], ['Quay', 2]);
  c.update(made.camp, { name: 'Autumn charts' }, 1);
  assert.equal(c.updatePiece(made.plain.id, { title: 'Plainer' }, 1).title, 'Plainer');
  assert.equal(c.updatePiece(made.pieces.approved.id, { title: 'Approved once' }, 1000000000).revision, 1000000001);
  let poster = m.get(made.poster.id);
  assert.deepEqual(poster.assets.map((a) => a.version), [1], 'a version no later one could follow is not kept');
  const to = path.join(h.project(made.p.id).workspace, 'media', 'poster.png');
  fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, PNG('b'));
  poster = await m.register(poster.id, { path: 'media/poster.png' }, poster.revision);
  assert.deepEqual([poster.registered.result, poster.registered.version], ['registered', 2]);
  assert.deepEqual(lists(), was);
});
