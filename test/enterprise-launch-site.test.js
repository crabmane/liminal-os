'use strict';
// Enterprise District: the second half of the product-launch run. An agent drafts the campaign's
// announcement, the owner approves its wording, another agent writes the launch page with those
// words as a file under approval, the page is checked and (with a stand-in) drawn, the owner
// approves exactly those files and copies them out, and the use is priced by the owner's own price.
//
// What this is and is not: the harness, runner, tools, approvals, files, checks and records are
// the real ones. The model is a stand-in function handed to the runner, and the function that
// "draws" the page returns fixed bytes: neither is inference or a real picture. The real drawing
// is checked in the real window by scripts/accept-ui.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const providers = require('../src/harness/providers');
const { Harness } = require('../src/harness');
const { Runner } = require('../src/harness/runner');
const { removeLater } = require('./tempdir');

const until = async (fn, ms = 8000) => { const end = Date.now() + ms; for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) throw Error('timed out'); await new Promise((r) => setTimeout(r, 10)); } };
const WORDS = 'The Tidewater tide chart is out on 2027-03-01.';
const STARTER = fs.readFileSync(path.join(__dirname, '..', 'src', 'harness', 'site-templates', 'plain', 'index.html'), 'utf8');
const PAGE = STARTER.replace('Say in one line what you offer', 'Tide chart launch').replace('Who you are, what you make, and for whom.', WORDS);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('stand-in picture')]);

test('the launch page: an approved wording, a page an agent writes under approval, checked, approved as files, copied out and priced', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'enterprise-launch-site-'));
  removeLater(dir);
  const sent = [];
  const say = (text, toolCalls = []) => ({ text, toolCalls, model: 'stand-in', usage: { input: 4000, output: 1000, estimated: false } });
  const h = new Harness(dir), r = new Runner(h, { chat: async (config, request) => {
    const goal = String(request.messages.find((m) => m.role === 'user')?.content ?? '');
    sent.push(goal);
    if (goal.startsWith('Write a draft of one post')) return say(WORDS);
    if (goal.startsWith('Write the pages of the website')) {
      const wrote = request.messages.filter((m) => m.role === 'tool').length;
      return wrote === 0 ? say('', [{ id: 'w1', name: 'write_file', arguments: { path: 'site/index.html', content: PAGE } }])
        : wrote === 1 ? say('', [{ id: 'w2', name: 'write_file', arguments: { path: 'site/style.css', content: 'body{margin:1rem}' } }]) : say('index.html is the launch page; style.css styles it.');
    }
    return say('Done.');
  } });
  t.after(() => { try { r.close(); } catch {} try { h.close(); } catch {} });
  r.start();
  const model = providers.validate({ kind: 'ollama', model: 'qwen3:8b' });
  h.org.found({ name: 'Tidewater Works', mission: 'Tide tables people can trust.' });
  h.org.addRecord({ kind: 'brand', title: 'Voice', body: 'Plain words. Dates as YYYY-MM-DD.' });
  const project = h.createProject({ name: 'Tide chart launch' });
  const ines = h.createAgent({ name: 'Ines', profession: 'Writer', provider: model }), wim = h.createAgent({ name: 'Wim', profession: 'Engineer', provider: model });

  // 1. Campaign material: an agent's draft is a proposal; the owner uses it and approves the wording.
  const campaign = h.campaigns.create({ projectId: project.id, name: 'Launch', goal: 'Say that the chart is out.' });
  let piece = h.campaigns.addPiece(campaign.id, { kind: 'post', channel: 'newsletter', title: 'The chart is out' });
  const drafted = h.campaigns.askDraft(piece.id, { agentId: ines.id, ask: 'One sentence.' }, piece.revision);
  piece = await until(() => { const p = h.campaigns.pieceMap(h.campaigns.piece(piece.id)); return p.proposal ? p : null; });
  assert.deepEqual([piece.proposal, piece.body, piece.state], [WORDS, '', 'draft'], 'the draft is a proposal, not the piece');
  piece = h.campaigns.useProposal(piece.id, piece.revision);
  piece = h.campaigns.submit(piece.id, piece.revision);
  piece = h.campaigns.approve(piece.id, piece.revision);
  assert.deepEqual([piece.state, piece.approvalHolds, piece.body], ['approved', true, WORDS]);

  // 2. The website: a record, then a real task whose two writes each wait for the owner.
  const s = h.sites;
  const source = { campaignId: campaign.id, pieceId: piece.id, revision: piece.revision };
  let site = s.create({ projectId: project.id, name: 'Launch page', campaignSource: source });
  assert.equal(site.state, 'draft');
  assert.equal(site.approvalHolds, false);
  assert.equal(site.brief, 'Campaign wording (snapshot; review website files separately):\nThe chart is out\n\n' + WORDS);
  assert.deepEqual(fs.readdirSync(path.join(project.workspace, 'site')), []);
  assert.equal(h.tasks({ limit: 10 }).length, 1, 'a handoff starts no task');
  const asked = s.askPage(site.id, { agentId: wim.id, ask: 'Use the approved announcement.' }, site.revision);
  assert.equal(asked.task.scripted, false, 'this task is recorded as made for a model, not a script');
  for (const file of ['index.html', 'style.css']) {
    const pending = await until(() => h.approvals().find((a) => a.summary.includes(`to site/${file}:`)));
    assert.equal(fs.existsSync(path.join(project.workspace, 'site', file)), false);
    if (file === 'index.html') {
      // The page is longer than the summary: the owner reads all of it before deciding.
      assert.match(pending.summary, /Read the whole file before you approve/);
      assert.equal(h.office.whole(pending.id).content, PAGE);
    }
    h.decide(pending.id, 'approved');
  }
  await until(() => h.task(asked.taskId).status === 'done');
  assert.ok(sent.find((g) => g.startsWith('Write the pages')).includes(site.brief), 'the brief is handed over as quoted data');
  assert.ok(sent.find((g) => g.startsWith('Write the pages')).includes('- Voice: Plain words.'), 'with the brand notes');

  // 3. Checked, drawn (a stand-in here), sent for review and approved as exactly these files.
  site = s.check(site.id);
  assert.deepEqual([site.now.pages, site.check.findings, site.check.current], [['index.html'], 0, true]);
  assert.ok(fs.readFileSync(path.join(project.workspace, 'site', 'index.html'), 'utf8').includes(WORDS), 'the page carries the approved wording');
  s.render = async (req) => ({ png: PNG, width: req.width, height: 800, served: 2, blocked: 0, blank: false });
  const shot = await s.preview(site.id, { page: 'index.html', width: 1280 });
  assert.equal(shot.current, true);
  site = s.submit(site.id, { sha: site.now.sha }, s.get(site.id).revision);
  site = s.approve(site.id, { sha: site.now.sha }, site.revision);
  assert.deepEqual([site.state, site.approvalHolds, site.previews[0].current], ['approved', true, true]);
  const dest = path.join(dir, 'out', 'launch-page');
  fs.mkdirSync(path.dirname(dest));
  assert.deepEqual([s.exportTo(site.id, dest, site.revision).files, fs.readFileSync(path.join(dest, 'index.html'), 'utf8')], [2, PAGE]);

  // A changed page cannot borrow the campaign or earlier site approval to export.
  fs.appendFileSync(path.join(project.workspace, 'site', 'index.html'), '<!-- changed -->');
  assert.equal(s.get(site.id).approvalHolds, false);
  const second = path.join(dir, 'out', 'changed-page');
  assert.throws(() => s.exportTo(site.id, second, site.revision));
  assert.equal(fs.existsSync(second), false);
  fs.writeFileSync(path.join(project.workspace, 'site', 'index.html'), PAGE);

  // 4. Every piece of this is in the one record: tasks, approvals, and the use the tasks made.
  assert.deepEqual(h.tasks({ limit: 10 }).map((x) => [x.title, x.status]).sort(), [['Campaign Desk: a draft of a post', 'done'], ['Site: Launch page', 'done']]);
  assert.deepEqual(h.office.history().map((d) => [d.tool, d.status, d.taskTitle]).sort(), [['write_file', 'used', 'Site: Launch page'], ['write_file', 'used', 'Site: Launch page']]);
  const types = h.events.list({ limit: 1000 }).map((e) => e.type);
  for (const type of ['campaign.proposal', 'campaign.piece', 'site.task', 'site.checked', 'site.previewed', 'site.saved', 'site.exported', 'approval.decided', 'step.model']) assert.ok(types.includes(type), type);
  // The cost is an estimate from recorded tokens and the owner's own price: none until a price is written.
  let costs = h.ledger.modelCosts({});
  assert.deepEqual([costs.models.length, costs.models[0].priced, costs.models[0].cost, costs.totals], [1, false, null, []]);
  const used = costs.models[0];
  assert.ok(used.calls >= 4 && used.tokensIn === used.calls * 4000 && used.tokensOut === used.calls * 1000, JSON.stringify(used));
  h.ledger.setPrice({ provider: used.provider, model: used.model, inputPerMillion: 2500, outputPerMillion: 7500, currency: 'EUR' }, null);
  costs = h.ledger.modelCosts({});
  const expected = Math.round((used.tokensIn * 2500 + used.tokensOut * 7500) / 1e6);
  assert.ok(expected > 0);
  assert.deepEqual([costs.models[0].priced, costs.models[0].cost, costs.totals], [true, expected, [{ currency: 'EUR', cost: expected }]]);
  assert.match(costs.note, /An estimate/);
  void drafted;
});

test('campaign to website handoff refuses stale, unapproved, overlong and foreign wording before creating anything', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'enterprise-handoff-'));
  removeLater(dir);
  const h = new Harness(dir);
  t.after(() => h.close());
  const a = h.createProject({ name: 'Local product launch' }), b = h.createProject({ name: 'Other project' });
  const ca = h.campaigns.create({ projectId: a.id, name: 'Launch' }), cb = h.campaigns.create({ projectId: b.id, name: 'Different campaign' });
  let p = h.campaigns.addPiece(ca.id, { kind: 'post', title: 'New product', body: 'Actual approved wording.' });
  const input = () => ({ projectId: a.id, name: 'Website', folder: 'website', campaignSource: { campaignId: ca.id, pieceId: p.id, revision: p.revision } });
  const refused = (v, why) => {
    assert.throws(() => h.sites.create(v), why);
    assert.equal(h.sites.list().length, 0);
    assert.equal(fs.existsSync(path.join(a.workspace, 'website')), false);
    assert.equal(fs.existsSync(path.join(b.workspace, 'website')), false);
    assert.equal(h.tasks({ limit: 10 }).length, 0);
  };
  refused(input(), /Approve/);
  p = h.campaigns.submit(p.id, p.revision);
  refused(input(), /Approve/);
  p = h.campaigns.approve(p.id, p.revision);
  refused({ ...input(), projectId: b.id }, /belong to this project/);
  refused({ ...input(), campaignSource: { ...input().campaignSource, campaignId: cb.id } }, /belong to this project/);
  refused({ ...input(), brief: 'Different text' }, /either/);
  const stale = input();
  p = h.campaigns.updatePiece(p.id, { body: 'x'.repeat(4000) }, p.revision);
  refused(stale, /changed since/);
  p = h.campaigns.submit(p.id, p.revision);
  p = h.campaigns.approve(p.id, p.revision);
  refused(input(), /too long/);
});
