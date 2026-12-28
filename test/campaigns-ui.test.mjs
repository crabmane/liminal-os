import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';
import { HarnessHub } from '../src/harness/desktop.js';

// Enterprise District, phase 6c: the Campaign Desk screen, driven through the page's own controls
// over a real harness. The agent that drafts is scripted (not AI), so the proposal is the script's.
test('the Campaign Desk plans a campaign, shows an agent’s draft as a proposal, and holds an approval to the exact wording', async t => {
  keepGlobals(t, 'window', 'document');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-ui-campaigns-'));
  const { window } = parseHTML(fs.readFileSync(new URL('../src/ui/index.html', import.meta.url), 'utf8'));
  Object.assign(globalThis, { window, document: window.document });
  const hub = new HarnessHub();
  // The world is not paused here: the hub's own runner carries the scripted task.
  const api = hub.actions(() => ({ id: 'w', root, paused: false }));
  const { harness } = hub.open('w', root, { paused: false });
  t.after(() => { hub.closeAll(); fs.rmSync(root, { recursive: true, force: true }); });
  const summary = { worldId: 'w', worldLabel: 'Mall', projects: [], receipts: [], jobs: [], events: [], paused: false };
  // As the real window does (src/desktop/main.js): an action takes at most three arguments.
  window.mall = { call: async (key, ...args) => { if (args.length > 3) throw Error('Unknown operation.'); return key === 'summary' ? { ...summary } : api[key](...args); }, onUpdate() {}, onHarness() {} };
  harness.createAgent({ name: 'Ada', profession: 'Writer', provider: { kind: 'scripted', script: [{ say: 'The new tide charts are in.' }] } });
  api.harnessProjectCreate({ name: 'Launch' });
  await import('../src/ui/app.mjs?campaigns');
  const panel = document.getElementById('panel');
  const notice = () => document.getElementById('notice').textContent;
  const btn = name => [...panel.querySelectorAll('button')].find(b => b.textContent === name);
  const until = async fn => {
    for (let i = 0; i < 400; i++) { if (fn()) return; await new Promise(r => setTimeout(r, 5)); }
    assert.fail(panel.textContent.slice(0, 2500) + ' | notice: ' + notice());
  };
  const control = label => { const el = panel.querySelector('[aria-label="' + label + '"]'); assert.ok(el, 'no control named ' + label); return el; };
  const field = (label, value) => { const el = control(label); el.value = value; el.dispatchEvent(new window.Event('input')); };
  const choose = (label, value) => {
    const el = control(label);
    el.querySelector('option[selected]')?.removeAttribute('selected');
    el.querySelector('option[value="' + value + '"]').setAttribute('selected', '');
    el.dispatchEvent(new window.Event('change'));
  };
  const camp = () => api.harnessCampaign(api.harnessCampaigns().campaigns[0].id);
  const piece = () => camp().list[0];

  await until(() => document.querySelector('#district-strip [data-district="mall"]'));
  document.querySelector('#district-strip [data-district="mall"]').click();
  await until(() => btn('Campaign Desk'));
  btn('Campaign Desk').click();
  await until(() => btn('Save new campaign'));
  assert.match(panel.textContent, /Nothing here publishes, mails or buys an advertisement/);
  btn('Save new campaign').click();
  await until(() => /Enter the name/.test(notice()));
  assert.equal(api.harnessCampaigns().campaigns.length, 0);
  field('New campaign name', 'Spring charts'); field('New campaign goal', 'Sell the new tide charts.'); field('New campaign audience', 'Harbour masters');
  field('New campaign first day', '2027-03-01'); field('New campaign last day', '2027-03-31');
  btn('Save new campaign').click();
  await until(() => btn('Close Spring charts') && btn('Save new piece'));
  assert.deepEqual([camp().name, camp().startsOn, camp().endsOn, camp().run], ['Spring charts', Date.UTC(2027, 2, 1), Date.UTC(2027, 2, 31), 'planned']);

  field('New piece title', 'Tide charts are here'); field('New piece channel', 'Harbour board'); field('New piece day', '2027-03-05');
  btn('Save new piece').click();
  await until(() => btn('Send Tide charts are here for review'));
  assert.match(panel.textContent, /Post · Harbour board · for 2027-03-05 · Draft/);
  assert.match(panel.textContent, /No text yet\./);
  // Without text there is nothing to review.
  btn('Send Tide charts are here for review').click();
  await until(() => /Write the text before sending it for review/.test(notice()));
  assert.equal(piece().state, 'draft');

  // An agent's draft arrives as a proposal beside the piece; the piece itself is unchanged until the owner uses it.
  await until(() => btn('Ask for a draft of Tide charts are here'));
  field('Request for the draft of Tide charts are here', 'Warm and short.');
  btn('Ask for a draft of Tide charts are here').click();
  await until(() => piece().proposal === 'The new tide charts are in.');
  assert.equal(piece().body, '');
  btn('Close Spring charts').click();
  await until(() => btn('Open Spring charts'));
  btn('Open Spring charts').click();
  await until(() => btn('Use the proposal for Tide charts are here'));
  assert.match(panel.textContent, /Proposal by Ada\. It is not the piece until you use it:/);
  btn('Use the proposal for Tide charts are here').click();
  await until(() => piece().body === 'The new tide charts are in.' && /It is still a draft\./.test(notice()));

  await until(() => btn('Send Tide charts are here for review'));
  btn('Send Tide charts are here for review').click();
  await until(() => btn('Approve Tide charts are here as worded'));
  assert.equal(btn('Record Tide charts are here as published by me'), undefined, 'a piece in review cannot be recorded as published');
  btn('Approve Tide charts are here as worded').click();
  await until(() => piece().state === 'approved' && /Approved as it is worded now\. Nothing was published\./.test(notice()));
  await until(() => btn('Reword Tide charts are here') && /Approved · approved as worded/.test(panel.textContent));

  // New wording after the approval: back to draft, and there is no way to record it as published.
  btn('Reword Tide charts are here').click();
  await until(() => btn('Save Tide charts are here'));
  assert.match(panel.textContent, /New wording is a new thing to approve: the piece goes back to draft\./);
  field('Text of Tide charts are here', 'The new tide charts are in. Half price!');
  btn('Save Tide charts are here').click();
  await until(() => piece().state === 'draft' && /It is a draft again: the approval was for the earlier wording\./.test(notice()));
  await until(() => btn('Send Tide charts are here for review'));
  assert.equal(btn('Record Tide charts are here as published by me'), undefined);
  btn('Send Tide charts are here for review').click();
  await until(() => btn('Send Tide charts are here back'));
  field('Reason to send back Tide charts are here', 'No prices.');
  btn('Send Tide charts are here back').click();
  await until(() => piece().state === 'draft' && /Sent back: No prices\./.test(panel.textContent));
  btn('Reword Tide charts are here').click();
  await until(() => btn('Save Tide charts are here'));
  field('Text of Tide charts are here', 'The new tide charts are in.');
  btn('Save Tide charts are here').click();
  await until(() => piece().body === 'The new tide charts are in.' && btn('Send Tide charts are here for review'));
  btn('Send Tide charts are here for review').click();
  await until(() => btn('Approve Tide charts are here as worded'));
  btn('Approve Tide charts are here as worded').click();
  await until(() => btn('Record Tide charts are here as published by me'));
  field('Where Tide charts are here was published', 'http://example.com/x');
  btn('Record Tide charts are here as published by me').click();
  await until(() => /full https link/.test(notice()));
  assert.equal(piece().state, 'approved');
  await until(() => btn('Record Tide charts are here as published by me'));
  field('Where Tide charts are here was published', 'https://example.com/news/tide-charts');
  btn('Record Tide charts are here as published by me').click();
  await until(() => piece().state === 'published' && /Recorded as published by you\. The app published nothing\./.test(notice()));
  await until(() => /Published by you/.test(panel.textContent) && /Where: https:\/\/example\.com\/news\/tide-charts/.test(panel.textContent));
  assert.equal(btn('Reword Tide charts are here'), undefined, 'what went out is kept as it went out');

  choose('State of Spring charts', 'finished');
  btn('Save state of Spring charts').click();
  await until(() => camp().run === 'finished' && /Spring charts is finished\./.test(notice()) && /Finished · project Launch/.test(panel.textContent) && btn('Remove Spring charts'));
  btn('Remove Spring charts').click();
  await until(() => btn('Keep Spring charts'));
  assert.equal(api.harnessCampaigns().campaigns.length, 1);
  btn('Remove Spring charts and its 1 piece for good').click();
  await until(() => api.harnessCampaigns().campaigns.length === 0 && /None yet\. Plan one below\./.test(panel.textContent));
  assert.equal(api.harnessState().approvals.length, 0, 'nothing here asked for a tool approval');
});
