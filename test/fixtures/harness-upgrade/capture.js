'use strict';
// Saves a small world as test/fixtures/harness-upgrade/schema-N.json, written by
// the harness of a checkout of this repository: this one, or an older revision.
//
//   node test/fixtures/harness-upgrade/capture.js [path to a checkout]
//
// Run it in the same change that adds a step to MIGRATIONS in src/harness/db.js,
// so test/harness-upgrade.test.js always has a world saved at the newest schema.
// The world is written through that checkout's own command line (scripted agents,
// no model and no network), so the rows are the ones that revision really wrote.
// A command an older revision does not have is skipped; the steps and their exit
// codes are printed. The fixture holds rows, a hash of each schema object and the
// folders and small files a world keeps beside its database. It never holds a path of the
// machine that made it, nor the secret of a workflow that a call starts, nor the secret of an access
// for another program: the script stops rather than write one.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const source = path.resolve(process.argv[2] || path.join(__dirname, '..', '..', '..'));
const cliFile = path.join(source, 'src', 'harness', 'cli.js');
const scratch = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-capture-')));
const world = path.join(scratch, 'world');
fs.mkdirSync(world);
const env = { PATH: process.env.PATH, HOME: scratch, USERPROFILE: scratch, LANG: 'C.UTF-8' };
const steps = [];

function node(label, args) {
  const r = spawnSync(process.execPath, args, { cwd: scratch, env, encoding: 'utf8', timeout: 120000 });
  steps.push(`${label}=${r.status}`);
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
}
const cli = (label, ...args) => node(label, [cliFile, ...args, '--dir', world]);
const api = (label, body) => node(label, ['-e', `const { Harness } = require(${JSON.stringify(path.join(source, 'src', 'harness', 'index.js'))});
const h = new Harness(${JSON.stringify(world)});
try { ${body} } finally { if (h.close) h.close(); else h.db.close(); }`]);
const found = (re, text) => (re.exec(text) || [])[1];
let secret = null; // of the workflow a call starts: shown once, and never in the fixture
const accesses = []; // the secrets of accesses for other programs: shown once each, and never in the fixture

try {
  if (!fs.existsSync(cliFile)) {
    // The first harness had no command line: two projects through its own API.
    api('projects', "h.createProject({ name: 'Atlas' }); h.createProject({ name: 'Tide Pool' });");
  } else {
    const ada = path.join(scratch, 'ada.json');
    const bo = path.join(scratch, 'bo.json');
    fs.writeFileSync(ada, JSON.stringify([{ tool: { name: 'write_file', arguments: { path: 'notes.md', content: 'Low tide at six.' } } }, { say: 'Wrote notes.md.' }]));
    fs.writeFileSync(bo, JSON.stringify([{ say: 'Hello from Bo.' }]));
    cli('agentAda', 'agent', 'add', '--name', 'Ada', '--profession', 'Engineer', '--provider', 'scripted', '--script', ada);
    cli('agentBo', 'agent', 'add', '--name', 'Bo', '--profession', 'Scout', '--provider', 'scripted', '--script', bo);
    cli('project', 'project', 'add', '--name', 'Atlas');
    // One write approved and used, one denied.
    cli('academyAdd', 'academy', 'add', 'instruction', '--layer', 'colony', '--title', 'Dates first', '--body', 'Start every note with the date.');
    cli('task1', 'task', 'add', '--project', 'atlas', '--agent', 'ada', '--title', 'Field note', '--goal', 'Write notes.md');
    let id = found(/approve ([0-9a-f-]{36})/, cli('run1', 'run').out);
    if (id) { cli('approve', 'approve', id); cli('run2', 'run'); }
    cli('task2', 'task', 'add', '--project', 'atlas', '--agent', 'ada', '--title', 'Second note', '--goal', 'Write notes.md again');
    id = found(/approve ([0-9a-f-]{36})/, cli('run3', 'run').out);
    if (id) { cli('deny', 'deny', id); cli('run4', 'run'); }
    cli('department', 'department', 'add', '--name', 'Workshop');
    cli('assign', 'assign', '--agent', 'ada', '--department', 'workshop');
    cli('hrTitle', 'hr', 'title', 'ada', '--title', 'Chart Engineer');
    cli('hrReview', 'hr', 'review', 'ada', 'commended', '--message', 'Clear notes.');
    cli('hrLevel', 'hr', 'level', 'bo', '3');
    cli('treasuryLimit', 'treasury', 'limit', '--layer', 'organization', '--every', 'month', '--max-tokens', '5000000');
    cli('orgFound', 'org', 'found', '--name', 'Tidewater Works', '--body', 'Make tide tables people can trust.');
    cli('orgRecord', 'org', 'add', 'procedure', '--title', 'Checking a table', '--body', 'Compare with the gauge.', '--department', 'workshop');
    cli('orgBudget', 'org', 'add', 'budget', '--title', 'Workshop, monthly', '--input', '{"period":"month","tokens":200000}');
    cli('memoryColony', 'memory', 'add', '--layer', 'colony', '--title', 'Tide table', '--body', 'High water follows the moon by fifty minutes.');
    const memory = found(/Saved ([0-9a-f]{8})/, cli('memoryAgent', 'memory', 'add', '--layer', 'agent', '--owner', 'ada', '--title', 'Ada prefers', '--body', 'Short notes, dated.').out);
    if (memory) cli('memoryEdit', 'memory', 'edit', memory, '--body', 'Short notes, dated, in plain words.');
    // A filed document with an earlier wording, and a task that was given it at its start.
    const rules = path.join(scratch, 'harbour.md');
    fs.writeFileSync(rules, 'Harbour rules.\n\nNo boat leaves the harbour during a storm warning.');
    const doc = found(/Filed ([0-9a-f]{8})/, cli('libraryAdd', 'library', 'add', '--file', rules, '--layer', 'colony', '--kind', 'policy', '--title', 'Harbour rules').out);
    if (doc) {
      fs.writeFileSync(rules, 'Harbour rules.\n\nNo boat leaves the harbour during a storm warning or after dusk.');
      cli('libraryRevise', 'library', 'revise', doc, '--file', rules);
      cli('taskHarbour', 'task', 'add', '--project', 'atlas', '--agent', 'bo', '--title', 'Harbour rules', '--goal', 'Say what the harbour rules ask of a boat in a storm.');
      cli('runHarbour', 'run');
    }
    // A retention rule far from anything saved here, and a summary asked of an agent.
    cli('memoryRetain', 'memory', 'retain', '--source', 'task', '--days', '3650');
    cli('memorySummarize', 'memory', 'summarize', '--agent', 'bo', '--project', 'atlas', '--layer', 'colony');
    cli('runSummary', 'run');
    // A plan run to its end (two steps, the second after the first), and a draft left as it is.
    const plan = found(/Saved ([0-9a-f]{8})/, cli('planNew', 'plan', 'new', '--project', 'atlas', '--title', 'Chart the bay', '--body', 'Survey the bay, then draw the chart.', '--max-tokens', '50000').out);
    if (plan) {
      cli('planStep1', 'plan', 'step', plan, '--title', 'Survey', '--goal', 'Say hello to the bay.', '--agent', 'bo', '--max-tokens', '2000');
      cli('planStep2', 'plan', 'step', plan, '--title', 'Draw', '--goal', 'Say hello to the chart.', '--agent', 'bo', '--after', '1');
      cli('planStart', 'plan', 'start', plan);
      cli('planRun', 'run');
      cli('planDraft', 'plan', 'new', '--project', 'atlas', '--title', 'Next season', '--body', 'To be decided.');
    }
    // An agent with a local model it is never asked to use here, and one model to fall back to.
    cli('agentCy', 'agent', 'add', '--name', 'Cy', '--profession', 'Analyst', '--provider', 'ollama', '--model', 'qwen3:8b');
    cli('modelsFallback', 'models', 'fallback', 'cy', '--provider', 'ollama', '--model', 'llama3.2:3b');
    // Sales Floor: a contact moved along with consent, an entry and a scripted (not AI) draft; and one put away.
    const contact = /Added contact ([0-9a-f]{8})/.exec(cli('crmAdd', 'crm', 'add', '--name', 'Mara Voss', '--company', 'Harbour Charts', '--email', 'mara@example.com', '--value', '1200', '--currency', 'EUR', '--tags', 'charts;north', '--follow-up', '2027-03-31', '--body', 'Met at the fair.').out)?.[1];
    if (contact) {
      cli('crmMove', 'crm', 'move', contact, '--stage', 'qualified');
      cli('crmConsent', 'crm', 'consent', contact, '--consent', 'granted', '--note', 'by phone');
      cli('crmLog', 'crm', 'log', contact, '--kind', 'call', '--body', 'Asked for a quote.');
      cli('crmDraft', 'crm', 'draft', contact, '--agent', 'bo', '--project', 'atlas', '--body', 'A short hello.');
      cli('crmRun', 'run');
      const away = /Added contact ([0-9a-f]{8})/.exec(cli('crmAdd2', 'crm', 'add', '--name', 'Ilse Brandt', '--stage', 'lost').out)?.[1];
      if (away) cli('crmArchive', 'crm', 'archive', away);
    }
    // Ledger: an entry, a recurring item with one occurrence recorded, and a price the owner wrote.
    cli('ledgerAdd', 'ledger', 'add', '--kind', 'revenue', '--amount', '2500', '--currency', 'EUR', '--category', 'sales', '--note', 'First order', '--project', 'atlas', '--day', '2027-01-15');
    const item = /Recurring item ([0-9a-f]{8})/.exec(cli('ledgerRepeat', 'ledger', 'repeat', '--kind', 'expense', '--amount', '1200', '--currency', 'EUR', '--category', 'rent', '--every', 'month', '--day', '2026-01-31').out)?.[1];
    if (item) cli('ledgerPost', 'ledger', 'post', item);
    cli('ledgerPrice', 'ledger', 'price', '--provider', 'ollama', '--model', 'qwen3:8b', '--in-price', '0.50', '--out-price', '1.50', '--currency', 'EUR');
    // Campaign Desk: one piece approved and recorded as published, one left in review, one with a scripted (not AI) proposal waiting.
    const camp = /Campaign ([0-9a-f]{8})/.exec(cli('campaignNew', 'campaign', 'new', '--project', 'atlas', '--name', 'Spring charts', '--goal', 'Sell the new charts.', '--from', '2027-03-01', '--to', '2027-03-31').out)?.[1];
    if (camp) {
      const piece = (label, title, body) => /Added piece ([0-9a-f]{8})/.exec(cli(label, 'campaign', 'piece', camp, '--kind', 'post', '--title', title, ...(body ? ['--body', body] : []), '--day', '2027-03-05').out)?.[1];
      // The owner submits and approves the revision that "campaign show" printed beside the words.
      const read = (label, id) => ['--revision', found(/revision (\d+)/, cli(label, 'campaign', 'show', id).out) || '1'];
      const out = piece('pieceOut', 'Charts are here', 'The new charts are in.');
      if (out) { cli('pieceSubmit', 'campaign', 'submit', out, ...read('pieceRead', out)); cli('pieceApprove', 'campaign', 'approve', out, ...read('pieceRead2', out)); cli('piecePublished', 'campaign', 'published', out, '--url', 'https://example.com/news/1'); }
      const waits = piece('pieceWaits', 'Second note', 'More charts soon.');
      if (waits) cli('pieceSubmit2', 'campaign', 'submit', waits, ...read('pieceRead3', waits));
      const drafted = piece('pieceDrafted', 'Third note');
      if (drafted) { cli('pieceDraft', 'campaign', 'draft', drafted, '--agent', 'bo', '--body', 'Short.'); cli('pieceRun', 'run'); }
    }
    // Web Studio: one site with the starter pages, checked and approved for exactly those files, and one left a draft.
    const site = /Site ([0-9a-f]{8})/.exec(cli('siteNew', 'site', 'new', '--project', 'atlas', '--name', 'Harbour shop', '--body', 'One page for the shop.').out)?.[1];
    if (site) {
      cli('siteStarter', 'site', 'starter', site);
      const seen = () => ['--sha', found(/hash of these files: ([0-9a-f]{64})/, cli('siteCheck', 'site', 'check', site).out) || ''];
      cli('siteSubmit', 'site', 'submit', site, ...seen());
      cli('siteApprove', 'site', 'approve', site, ...seen());
      cli('siteNew2', 'site', 'new', '--project', 'atlas', '--name', 'Second site', '--folder', 'sites/second');
    }
    // Media Studio: a text approved by its hash, one with a scripted (not AI) proposal waiting, and a
    // picture registered from the project's folder, approved, and attached to a piece that is a draft.
    const production = (label, kind, name) => found(/Production ([0-9a-f]{8})/, cli(label, 'media', 'new', '--project', 'atlas', '--kind', kind, '--name', name, '--body', 'One minute, calm.').out);
    const film = production('mediaNew', 'script', 'Harbour film');
    if (film) {
      // The owner submits and approves the hash that "media show" printed for what is there.
      const agree = (label, id) => {
        for (const verb of ['submit', 'approve']) cli(`${label}_${verb}`, 'media', verb, id, '--sha', found(/hash of (?:this text|the newest file): ([0-9a-f]{64})/, cli(`${label}Read`, 'media', 'show', id).out) || '');
      };
      cli('mediaText', 'media', 'text', film, '--body', 'Open on the lighthouse. Cut to the quay.');
      agree('film', film);
      const slides = production('mediaNew2', 'carousel', 'Tide slides');
      if (slides) { cli('mediaDraft', 'media', 'draft', slides, '--agent', 'bo', '--body', 'Three slides.'); cli('mediaRun', 'run'); }
      const poster = production('mediaNew3', 'image', 'Poster');
      if (poster) {
        const media = path.join(world, 'workspaces', 'atlas', 'media');
        fs.mkdirSync(media, { recursive: true });
        // The start of a PNG of one pixel: enough for the studio to know what it is.
        fs.writeFileSync(path.join(media, 'poster.png'), Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489', 'hex'));
        cli('mediaRegister', 'media', 'register', poster, '--path', 'media/poster.png');
        agree('poster', poster);
        const file = found(/^ {2}([0-9a-f]{8}) {2}version 1 /m, cli('mediaShow', 'media', 'show', poster).out);
        const spring = /Campaign ([0-9a-f]{8})/.exec(cli('campaignNew2', 'campaign', 'new', '--project', 'atlas', '--name', 'Tide week').out)?.[1];
        const goes = spring && /Added piece ([0-9a-f]{8})/.exec(cli('pieceWithFile', 'campaign', 'piece', spring, '--kind', 'post', '--title', 'The poster is here', '--body', 'See the poster.').out)?.[1];
        if (file && goes) cli('mediaAttach', 'media', 'attach', file, '--piece', goes);
      }
    }
    const templates = cli('templates', 'workflow', 'templates').out;
    const template = (name) => new RegExp('^' + name + '\\s', 'm').test(templates);
    if (template('daily-digest')) {            // one workflow run to its end
      cli('workflowNew', 'workflow', 'new', '--template', 'daily-digest', '--project', 'atlas', '--agent', 'bo', '--name', 'Daily');
      cli('workflowStart', 'workflow', 'start', 'Daily', '--input', 'the tide');
      cli('workflowRun', 'run');
    }
    if (template('research-reviewed-intake-v1')) { // and one left waiting on its approval step
      cli('intakeNew', 'workflow', 'new', '--template', 'research-reviewed-intake-v1', '--project', 'atlas', '--agent', 'bo', '--name', 'Intake');
      cli('intakeStart', 'workflow', 'start', 'Intake', '--input', 'tide tables for March');
      cli('intakeRun', 'run');
    }
    // Two workflows that wait for something from outside, switched on, in a project nothing else here
    // or in the rehearsal writes to: one watches a file and has taken its starting point, and one is
    // started by a call and has a secret. Neither has anything to start for.
    if (/workflow trigger </.test(cli('help', 'help').out)) {
      cli('gaugeProject', 'project', 'add', '--name', 'Gauge House');
      fs.writeFileSync(path.join(world, 'workspaces', 'gauge-house', 'gauge.md'), 'The gauge reads two metres.');
      for (const [name, ...on] of [['Gauge', 'file', '--path', 'gauge.md'], ['Doorbell', 'webhook']]) {
        cli('new' + name, 'workflow', 'new', '--template', 'daily-digest', '--project', 'Gauge House', '--agent', 'bo', '--name', name);
        cli('trigger' + name, 'workflow', 'trigger', name, '--on', ...on);
        cli('on' + name, 'workflow', 'on', name);
      }
      secret = found(/^ {2}([0-9a-f]{64})$/m, cli('hookDoorbell', 'workflow', 'hook', 'Doorbell').out);
      if (!secret) throw Error('No secret was shown for the call; nothing was written.');
      cli('firstLook', 'run');
    }
    // Two accesses for other programs: one is open for one project and was used for one call, the
    // other covered everything for a month and was revoked.
    if (/mcp grant --name/.test(cli('help', 'help').out)) {
      for (const [name, ...what] of [['Desk helper', '--can', 'projects.read,tasks.read', '--project', 'atlas'], ['Old helper', '--can', 'org.read,library.read', '--all-projects', '--days', '30']]) {
        const shown = found(/^ {2}(lmcp_[A-Za-z0-9_-]{43})$/m, cli('grant' + name.split(' ')[0], 'mcp', 'grant', '--name', name, ...what).out);
        if (!shown) throw Error('No secret was shown for an access; nothing was written.');
        accesses.push(shown);
      }
      api('calledDesk', "h.comms.call(h.comms.grants().find((g) => g.name === 'Desk helper').id, 'list_tasks', {});");
      cli('revokeOld', 'mcp', 'revoke', 'Old helper');
      // What the open one may also do, where this version has it: three proposals, one approved, one denied, one waiting.
      if (/mcp requests/.test(cli('helpMcp', 'help').out)) {
        api('offered', `const g = h.comms.create({ name: 'Idea helper', capabilities: ['propose'], projectId: h.projects().find((p) => p.name === 'Atlas').id }).grant;
          for (const title of ['Tide note', 'Reef note', 'Moon note']) h.comms.call(g.id, 'propose_memory', { title, text: 'Low tide at six.' });`);
        const waits = [...cli('requests', 'mcp', 'requests').out.matchAll(/^([0-9a-f-]{36}) {2}/gm)].map((m) => m[1]);
        if (waits.length !== 3) throw Error('The proposals were not listed; nothing was written.');
        cli('approveFirst', 'mcp', 'approve', waits[0]); cli('denySecond', 'mcp', 'deny', waits[1]);
      }
    }
    cli('checkAdd', 'check', 'add', 'atlas', 'hello', '--program', 'node', '--arg=-e', '--arg=0', '--no-ask');
    cli('checkRun', 'check', 'run', 'atlas', 'hello');
    if (/text-tally/.test(cli('catalog', 'plugin', 'catalog').out)) {
      cli('pluginInstall', 'plugin', 'install', 'text-tally');
      cli('pluginOn', 'plugin', 'on', 'text-tally');
      cli('pluginRun', 'plugin', 'run', 'text-tally', 'tally', '--input', 'low tide at six');
    }
    cli('workersListen', 'workers', 'listen', '--port', '47999');
    if (fs.existsSync(path.join(source, 'src', 'harness', 'hr.js'))) {
      // No command line for staffing: one sub-agent kept, one hired and dismissed.
      const classes = path.join(source,'src','harness','classes.js');
      // Only a checkout with the real class-assignment API writes class rows.
      const chooseClasses = fs.existsSync(classes) ? `const { assignClass } = require(${JSON.stringify(classes)});
assignClass(h,{agentId:lead.id,classId:'software-engineer',expectedRevision:null});
assignClass(h,{agentId:ren.id,classId:'researcher',expectedRevision:null});
assignClass(h,{agentId:kit.id,classId:'archivist',expectedRevision:null});` : '';
      api('staff', `const lead = h.agents().find(a => a.name === 'Ada');
const same = (provider) => provider;
const ren = h.hr.hire({ leadId: lead.id, name: 'Ren', profession: 'Oracle' }, same);
const kit = h.hr.hire({ leadId: lead.id, name: 'Kit', profession: 'Archivist' }, same);
${chooseClasses}
h.hr.fire(h.hr.review(kit.id));`);
    }
    // Last, a task left queued for the build that opens this world next.
    id = found(/Queued ([0-9a-f-]{36})/, cli('task3', 'task', 'add', '--project', 'atlas', '--agent', 'bo', '--title', 'Later', '--goal', 'Say hello').out);
    if (id) cli('priority', 'priority', id, 'high');
  }

  const db = new DatabaseSync(path.join(world, 'harness.db'), { readOnly: true });
  const schema = db.prepare('PRAGMA user_version').get().user_version;
  // SQLite's own tables and the inner tables of the full-text index are left out:
  // the engine writes them, and their text is not this project's to pin.
  const kept = (name) => !/^sqlite_/.test(name) && !/^memory_fts_/.test(name);
  const objects = db.prepare('SELECT type,name,tbl_name,sql FROM sqlite_master ORDER BY type,name').all().filter(o => kept(o.name));
  const shape = objects.map(o => [o.type, o.name, o.tbl_name, o.sql == null ? null : createHash('sha256').update(o.sql).digest('hex')]);
  const rows = {};
  for (const name of objects.filter(o => o.type === 'table' && o.name !== 'memory_fts').map(o => o.name).sort()) {
    const got = db.prepare(`SELECT * FROM "${name}" ORDER BY rowid`).all();
    if (got.length) rows[name] = got;
  }
  db.close();

  // Folders are listed as well as files: a project's workspace folder exists before anything is
  // written into it, and a file write is refused when it is missing.
  const files = {};
  const folders = [];
  const walk = (dir, under) => {
    folders.push(under);
    for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (e.isDirectory()) walk(path.join(dir, e.name), `${under}/${e.name}`);
      else if (e.isFile()) files[`${under}/${e.name}`] = fs.readFileSync(path.join(dir, e.name)).toString('base64');
    }
  };
  for (const sub of ['plugins', 'workspaces']) if (fs.existsSync(path.join(world, sub))) walk(path.join(world, sub), sub);

  const git = spawnSync('git', ['-C', source, 'rev-parse', '--short=9', 'HEAD'], { encoding: 'utf8' });
  const revision = process.argv[3] || (git.status === 0 ? git.stdout.trim() : 'unknown');
  const app = JSON.parse(fs.readFileSync(path.join(source, 'package.json'), 'utf8')).version;
  // One row per line, so a change to a fixture can be read in a diff.
  const tables = Object.keys(rows);
  const names = Object.keys(files);
  const text = ['{', ` "schema": ${schema},`, ` "revision": ${JSON.stringify(revision)},`, ` "app": ${JSON.stringify(app)},`,
    ' "shape": [', shape.map(s => '  ' + JSON.stringify(s)).join(',\n'), ' ],', ' "rows": {',
    ...tables.flatMap((t, i) => [`  ${JSON.stringify(t)}: [`, rows[t].map(r => '   ' + JSON.stringify(r)).join(',\n'), `  ]${i < tables.length - 1 ? ',' : ''}`]),
    ' },', ` "folders": ${JSON.stringify(folders)},`, ' "files": {',
    ...names.map((f, i) => `  ${JSON.stringify(f)}: ${JSON.stringify(files[f])}${i < names.length - 1 ? ',' : ''}`),
    ' }', '}'].join('\n') + '\n';
  JSON.parse(text);
  for (const place of new Set([scratch, os.tmpdir(), os.homedir(), source])) {
    if (text.includes(place) || text.includes(JSON.stringify(place).slice(1, -1))) throw Error(`The world holds a path of this machine (${place}); nothing was written.`);
  }
  // The files are kept as base64, so what they say is looked at apart from the rows.
  for (const s of [secret, ...accesses]) if (s && [text, ...names.map(f => Buffer.from(files[f], 'base64').toString('utf8'))].some(x => x.includes(s))) throw Error('The world holds the secret of a call or of an access; nothing was written.');
  const out = path.join(__dirname, `schema-${schema}.json`);
  fs.writeFileSync(out, text);
  console.log(`${path.basename(out)}: schema ${schema}, revision ${revision}, app ${app}, ${shape.length} schema objects, ${text.length} bytes`);
  console.log(`  steps: ${steps.join(' ')}`);
  console.log(`  rows: ${tables.map(t => `${t} ${rows[t].length}`).join(', ')}`);
  console.log(`  folders: ${folders.join(' ') || 'none'}`);
  console.log(`  files: ${names.join(' ') || 'none'}`);
} finally {
  fs.rmSync(scratch, { recursive: true, force: true });
}
