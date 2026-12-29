#!/usr/bin/env node
'use strict';
// Headless control of a Dream Colony world: the same harness the desktop app uses, from a
// terminal. `npm run harness -- help` lists the commands.
const fs = require('node:fs');
const { findExecutable } = require('../core/staff');
const os = require('node:os');
const path = require('node:path');
const { parseArgs } = require('node:util');
const { Harness, PRIORITIES, readGodotCard, readCrewFile } = require('./index');
const { Runner } = require('./runner');
const providers = require('./providers');
const tools = require('./tools');
const { createContextBom } = require('../core/context-bom');
const { ensureToken } = require('./auth');
const { serve } = require('./server');
const { routes, observerRoutes, hookRoute } = require('./api');
const { INGEST_MAX } = require('./memory');
const { LIMITS: CRM_LIMITS, parseDay, decodeCsv } = require('./crm');
const { TEXT: MEDIA_TEXT } = require('./media');
const { register, STATES } = require('./integrations');
const mcp = require('./mcp-server');
const { leftOut } = require('./devtools');
const plugins = require('./plugins');
const workers = require('./workers');

const HELP = `LIMINAL OS harness (headless)

  npm run harness -- <command> --dir <world folder> [options]
  (or set LIMINAL_HARNESS_DIR instead of --dir)

Commands
  status                          agents, projects, recent tasks, pending approvals
  agent add --name N [--profession P] --provider K [--model M] [--endpoint URL]
            [--key-env VAR] [--remote] [--script file.json]
            [--on-worker any|NAME]   K is ollama, magnitude, openai-compatible, claude-code or scripted;
                                  --on-worker runs ollama, claude-code or scripted on a worker machine
  agent list | agent export --out F [--agent N]
                                  export writes who is on staff (ID, name, profession) and nothing else
  agent import --from F [--agent N] [--profession P] --provider K ...
                                  takes in one traveler from a Godot edition crew file under the same
                                  ID; the provider options are those of agent add, chosen here
  project add --name N
  task add --project N --agent N --title T --goal G [--max-steps n] [--max-tokens n]
            [--priority low|normal|high]
  task context <task id>          what the next model call would hold, part by part (estimates)
  priority <task id> low|normal|high   move a queued task in the queue
  department add --name N | department list
  hr file <agent> | hr ranks | hr title <agent> [--title T]
  hr review <agent> commended|noted|corrected [--message NOTE] [--task ID]
  hr rank <agent> <0-9>             the owner names a rank, up to what verified work supports; it grants nothing
  hr levels | hr level <agent> <0-5>   autonomy: how far an agent may go; only you change it
  hr suspend <agent> | hr reinstate <agent>   a suspended agent takes no new task and starts none it has queued
  academy list [--none] | academy show <id> | academy corrections
  academy add <instruction|procedure|correction> --layer L [--owner N] --title T --body B
                                  L is colony, department, project or agent; later tasks are given it to read
  academy edit <id> [--title T] [--body B] | academy retire <id> | academy restore <id> | academy from-review <review id>
                                  reading only: no model is trained or tuned, and no permission changes
  treasury report | treasury limits
  treasury limit --layer agent|department|organization [--owner N] --every day|month|total --max-tokens N
  treasury unlimit <limit id>     limits are in tokens and pause work before the next model call; no price is known
  org show | org found --name N [--body MISSION] [--input IDENTITY_JSON]
  org set [--name N] [--body MISSION] [--input IDENTITY_JSON]
  org add <kind> --title T [--body B] [--input DATA_JSON] [--department N] [--project N]
                                  kind: objective, product, customer, brand, procedure, policy, kpi, budget
  org list [kind] [--none]        records of the organization (--none: the archived ones)
  org edit <record id> [--title T] [--body B] [--input DATA_JSON] | org archive <record id> | org restore <record id>
                                  figures are the owner's own entries; a budget here is a plan, not a cap
  assign --agent N --department N      (--department none takes the agent out)
  board [--project N] [--department N] tasks in board columns
  usage                           recorded task use and historical dispatch-department ledger
  memory add --layer L [--owner N] --title T --body B [--kind K]
                                  L is agent, department, project or colony (no owner)
                                  K: note, preference, decision, outcome, correction, summary
  memory list [--layer L] [--owner N] [--kind K] [--search words]
  memory retention                the owner's retention rules and what is past them now
  memory retain --source S --days N [--layer L]   S: task, agent, user, import; one layer or all
  memory unretain <rule id> | memory expire       remove a rule (deletes nothing) | apply the rules now
  memory summarize --agent N --project N --layer L   ask one agent for a summary (a real task)
  memory show <id> | memory edit <id> [--title T] [--body B] | memory delete <id>
  memory ingest --file F --layer L [--owner N] [--title T]   a text file, split into memories
  memory consolidate              remove exact duplicate notes in the same layer (never library documents)
  crm [list] [--stage S] [--search words] [--due] [--none]   contacts; --due: to follow up now; --none: put away
  crm show <id> | crm summary     one contact with its history | counts by stage and consent
  crm add --name N [--company C] [--email E] [--phone P] [--stage S] [--consent C] [--note N]
          [--value N --currency EUR] [--tags a;b] [--follow-up YYYY-MM-DD] [--owner AGENT] [--body NOTES]
  crm edit <id> [the same fields] | crm move <id> --stage S | crm consent <id> --consent C [--note N]
                                  S: lead, contacted, qualified, proposal, won, lost; C: unknown, granted, refused
  crm log <id> --kind K --body B  K: note, call, meeting, message (a record; nothing is sent)
  crm draft <id> --agent N --project N --body REQUEST [--allow-off-device]
                                  ask an agent for a draft (a real task); it is filed on the contact, never sent
  crm archive <id> | crm restore <id> | crm remove <id>   put away | bring back | delete for good
  crm export --out F | crm import --file F   contacts as CSV; an import adds all rows or none
  campaign [list] | campaign show <campaign or piece id> [--json] | campaign calendar [--from D --to D]
                                  show prints each piece's revision and text, and any proposal (marked, with who wrote it);
                                  the calendar lists at most 500 pieces and says when a range holds more
  campaign new --project N --name T [--goal G] [--audience A] [--from D] [--to D]
  campaign edit <id> [--name T] [--goal G] [--audience A] [--from D] [--to D] [--state planned|running|finished] | campaign remove <id>
  campaign piece <campaign id> --kind K --title T [--channel C] [--body TEXT] [--day D]   K: post, email, article, ad, page, other
  campaign reword <piece id> [--title T] [--body TEXT] [--channel C] [--day D] [--kind K]   new wording after approval goes back to draft
  campaign submit|approve <piece id> --revision N   N is the revision "campaign show" printed beside the words you read:
                                  your approval is for that exact wording, and a wording that changed since is refused
  campaign back <piece id> [--note WHY] | campaign unpiece <piece id>
  campaign published <piece id> [--url https://...]   your record that you put it out; the app publishes nothing
  campaign draft <piece id> --agent N [--body REQUEST]   an agent's draft is a proposal until you use it
  campaign use <piece id> --revision N | campaign drop <piece id>   use takes the proposal you read as the text; it stays a draft
  site [list] | site show <id> [--json] | site rules   a website is a folder of files in a project; nothing is published
  site new --project N --name T [--folder site] [--body BRIEF] | site edit <id> [--name T] [--body BRIEF] | site remove <id>
  site starter <id>                  copy the starter pages into the folder, never over a file that is there
  site ask <id> --agent N [--body REQUEST]   a real task; each file the agent writes waits for your approval
  site check <id>                    run the named static rules over the files as they are now
  site submit|approve <id> --sha HASH   HASH is what "site show" prints: you approve exactly the files you looked at
  site back <id> [--note WHY] | site export <id> --out FOLDER   a copy of an approved site to a new folder on this computer
  media [list] | media show <id> [--json] | media tools   texts and files made for a campaign; nothing is made or published here,
                                  and tools says which programs were found and that no image, video or voice service is connected
  media new --project N --kind K --name T [--body BRIEF] | media edit <id> [--name T] [--body BRIEF] | media remove <id>
                                  K, a text: script, storyboard, subtitles, carousel, voice_script; a file: image, thumbnail, video, audio
  media text <id> --body TEXT | --file F   the text itself; a new text after approval goes back to draft
  media draft <id> --agent N [--body REQUEST]   an agent's draft is a proposal until you use it
  media use <id> --revision N | media drop <id>   use takes the proposal you read as the text; N is what "media show" prints
  media files <id> | media register <id> --path REL   the project's files that fit | keep one as the next version; REL is a path in the project
  media submit|approve <id> --sha HASH   HASH is what "media show" prints: you approve exactly the text or the file you looked at
  media back <id> [--note WHY] | media verify <file id>   verify reads a registered file again and compares its hash
  media attach|detach <file id> --piece <piece id>   an approved file goes with a campaign piece; the piece is a draft again
  ledger [list] [--from D --to D] [--kind revenue|expense]   entries of a range of days (default: this month on this computer's calendar)
  ledger add --kind K --amount 12.50 --currency EUR [--category C] [--note MEMO] [--day YYYY-MM-DD]
             [--project N] [--department N] [--agent N]      your own record, dated today here unless you give a day; nothing is paid or charged
  ledger edit <id> [--amount A] [--currency C] [--category C] [--note M] [--day D] | ledger remove <id>
  ledger summary [--from D --to D]   sums per currency, by category, project, department and agent
  ledger recurring                   what comes round; ledger repeat --kind K --amount A --currency C --every week|month|year [--day D] ...
  ledger post <id> | ledger end <id> record the occurrence that is due (never by itself) | end a recurring item
  ledger price --provider P --model M --in-price A --out-price A --currency C   your price per million tokens
  ledger unprice --provider P --model M | ledger costs [--from D --to D]   recorded tokens times your prices (an estimate; calls are counted by UTC day)
  mcp grant --name N --can LIST (--project N | --all-projects) [--days N]   let another program on this computer read a part of this world;
             the secret is shown once. LIST is one or more of these, with commas between them:
             org.read, projects.read, agents.read, tasks.read, workflows.read, library.read, memory.read, usage.read, files.read, propose
  mcp serve                          what that program starts: it answers over standard input and output, with the secret in LIMINAL_MCP_SECRET
  mcp requests [decided]             what other programs propose, whole, each with the hash of what is shown | what became of the ones that were decided
  mcp approve <id> --sha HASH | mcp deny <id>   decide on one of them; nothing they propose happens before you approve it.
             HASH is what "mcp requests" prints beside it: if it reads differently by then, nothing is decided
  mcp grants | mcp revoke <id or name>   every access you made | end one for good, from its next call on
  mcp calls                          which access used which tool, and how it ended; never what was asked or answered
  models [show <agent>]           each agent's own model and its fallbacks, with the last health check
  models fallback <agent> --provider K --model M [--endpoint URL] [--key-env VAR] [--remote] [--allow-off-device]
                                  add a model to fall back to (at most 3); off this computer only if you say so
  models unfallback <agent> | models check <agent>   remove the last fallback | ask each provider if it can be reached
  plan list | plan show <id> | plan new --project N --title T --body OBJECTIVE [--max-tokens N]
  plan step <id> --title T --goal G --agent N [--after 1,2] [--max-tokens ESTIMATE] | plan unstep <id>
  plan propose <id> --agent N | plan accept <id>   ask an agent for a breakdown (a real task); use it
  plan start <id> | plan stop <id> | plan go <id> | plan retry <id> <step>   (then: run)
                                  a step's task is made when the steps it follows are done
  library list [--layer L] [--owner N] [--kind K] | library show <id> [--revision N]
  library add --file F --layer L [--owner N] [--kind K] [--title T]   file a text document on a shelf
                                  K: reference, policy, procedure, report, research, contract, brand, note
  library revise <id> [--file F] [--title T] [--kind K]   a new wording; the last 5 are kept
  library remove <id> | library adopt (file documents taken in before the library)
  library cited <task id> | library recent   which memories a task was really given
  memory export --out F | memory import --file F
  workflow list | templates | show <name> | runs [<name>] | status <run id or name>
                                  list and status say what starts it, when it last looked and
                                  what is in the way
  workflow new --template T --project N --agent N [--name N]   from a template
  workflow import --file F --project N | workflow export <name> --out F
  workflow start <name> [--input text]   (then: run)
  workflow approve|deny <run id> <step id> | workflow cancel <run id>
  workflow on|off <name> | workflow delete <name>
  workflow schedule <name> --every MIN | --daily HH:MM | --weekly mon@09:00 | --monthly 1@09:00
                           | --cron "M H DOM MON DOW" | --none   (times of this computer)
  workflow trigger <name> --on task|file|commit|webhook [--path P] | --none
                                  start it when a task finishes, when a file of the project
                                  changes (--path: one file or folder), when its repository has a
                                  new commit, or when a call comes in
                                  schedules and triggers fire while 'run --watch', 'serve' or the
                                  desktop app keeps the world running; calls only with 'serve',
                                  or in the app after “Listen for calls”
  workflow hook <name>            a new secret for those calls, shown this once; the one before
                                  it stops working
  repo status|init|log|diff <project> [--file F]   the project's own Git repository
  repo import <project> --from FOLDER  copy a local repository into an empty project
  repo commit <project> --message M | repo patch <project> --out F
                                  a patch file is how work leaves the colony (git am it yourself)
  check list <project> | check runs <project> [name]
  check add <project> <name> --program P [--arg A ...] [--timeout S] [--no-ask]
                                  a command agents may ask to run; it runs as you, not in a sandbox
  check remove <project> <name> | check run <project> <name>
  plugin validate <folder> | plugin new <folder> --name N   (no --dir needed)
  plugin catalog | list | show <id>
  plugin install <catalog id> | plugin install --from FOLDER   prints what it may do
  plugin on|off <id> | remove <id> | rollback <id> <version>
  plugin run <id> <tool> --input T | --file F   runs in the WebAssembly sandbox
  plugin theme <plugin/theme> | plugin theme --none
  integrations [--json]           what works on this computer, what is ready, and what each outside service would need;
                                  nothing is asked over the network
  workers [list] | workers jobs    machines that run model calls for this world (Relay Tower)
  workers listen [--host ADDR] [--port n] | workers off
                                  where 'run --watch' and 'serve' open the encrypted worker link
                                  (default 127.0.0.1:47820; give a network address for other machines)
  workers enroll                  print a one-time join code and wait for a worker to use it
  workers revoke <name> | workers remove <name>
  run [--watch]                   run queued tasks until they finish or wait on you
  approve <id> | deny <id>        decide a pending file write
  approvals [history]             everything that waits for you, longest wait first: who asks, with which tool and for
                                  which task, and nothing of the file itself; or what was decided
  approvals show <id>             the whole file a waiting write would write: read it before you approve
                                  ("run" and the Approval Office show its first 600 characters)
  cancel <task id>
  show <task id>                  the task with its full conversation
  events [--after n] [--task id]
  serve [--port n] [--observer-port n]
                                  runner plus the loopback API, which also takes the calls that
                                  start a workflow; optional separate read-only
                                  summary listener (token in observer-token; 0 chooses a free port)
  smoke --provider K --model M [--endpoint URL] [--key-env VAR] [--remote] [--keep]
                                  one real read-and-answer task in a throwaway world

Exit codes: 0 ok, 1 error or failed task, 3 waiting for your approval.`;

const OPTIONS = {
  dir: { type: 'string' }, name: { type: 'string' }, profession: { type: 'string' }, provider: { type: 'string' },
  model: { type: 'string' }, endpoint: { type: 'string' }, 'key-env': { type: 'string' }, remote: { type: 'boolean' },
  script: { type: 'string' }, project: { type: 'string' }, agent: { type: 'string' }, title: { type: 'string' },
  goal: { type: 'string' }, 'max-steps': { type: 'string' }, 'max-tokens': { type: 'string' }, watch: { type: 'boolean' },
  after: { type: 'string' }, task: { type: 'string' }, port: { type: 'string' }, 'observer-port': { type: 'string' }, json: { type: 'boolean' }, keep: { type: 'boolean' },
  priority: { type: 'string' }, department: { type: 'string' }, layer: { type: 'string' }, owner: { type: 'string' },
  body: { type: 'string' }, search: { type: 'string' }, file: { type: 'string' }, out: { type: 'string' },
  template: { type: 'string' }, input: { type: 'string' }, every: { type: 'string' }, daily: { type: 'string' }, weekly: { type: 'string' }, monthly: { type: 'string' }, on: { type: 'string' }, path: { type: 'string' }, none: { type: 'boolean' },
  from: { type: 'string' }, message: { type: 'string' }, program: { type: 'string' }, arg: { type: 'string', multiple: true },
  timeout: { type: 'string' }, 'no-ask': { type: 'boolean' }, host: { type: 'string' }, 'on-worker': { type: 'string' },
  cron: { type: 'string' }, kind: { type: 'string' }, revision: { type: 'string' }, days: { type: 'string' }, source: { type: 'string' }, 'allow-off-device': { type: 'boolean' },
  company: { type: 'string' }, email: { type: 'string' }, phone: { type: 'string' }, stage: { type: 'string' }, consent: { type: 'string' }, note: { type: 'string' },
  value: { type: 'string' }, currency: { type: 'string' }, tags: { type: 'string' }, 'follow-up': { type: 'string' }, due: { type: 'boolean' },
  amount: { type: 'string' }, category: { type: 'string' }, day: { type: 'string' }, to: { type: 'string' }, 'in-price': { type: 'string' }, 'out-price': { type: 'string' },
  audience: { type: 'string' }, channel: { type: 'string' }, url: { type: 'string' }, state: { type: 'string' },
  folder: { type: 'string' }, sha: { type: 'string' }, path: { type: 'string' }, piece: { type: 'string' },
  can: { type: 'string' }, 'all-projects': { type: 'boolean' },
};

function whole(raw, label) {
  if (raw === undefined) return undefined;
  if (!/^\d{1,9}$/.test(raw)) throw Error(`--${label} takes a whole number.`);
  return Number(raw);
}
// One chosen crew file, read once: a regular file (never a link), small, and strict UTF-8.
// --on-worker any|<name> runs the model on a worker machine (Relay Tower) instead of here.
function providerFrom(o, h = null) {
  const local = localProvider(o);
  const on = o['on-worker'];
  if (on === undefined) return local;
  const worker = on === 'any' ? null : byName(h ? h.workers.list().filter(w => w.status === 'active') : [], on, 'enrolled worker').id;
  return providers.validate({ kind: 'worker', worker, provider: local });
}
function localProvider(o) {
  const kind = o.provider;
  if (!kind) throw Error('Give --provider (ollama, magnitude, openai-compatible, claude-code or scripted).');
  if (kind === 'scripted') {
    if (!o.script) throw Error('A scripted provider needs --script <file.json> (an array of turns).');
    return providers.validate({ kind, script: JSON.parse(fs.readFileSync(o.script, 'utf8')) });
  }
  const c = { kind };
  if (o.model !== undefined) c.model = o.model;
  if (o.endpoint !== undefined) c.endpoint = o.endpoint;
  if (o['key-env'] !== undefined) c.keyEnv = o['key-env'];
  if (o.remote) c.remote = true;
  return providers.validate(c);
}
function byName(list, name, what) {
  const hit = list.find(x => x.id === name) || list.find(x => x.name.toLowerCase() === String(name || '').toLowerCase());
  if (!hit) throw Error(`No ${what} named "${name}". Known: ${list.map(x => x.name).join(', ') || 'none yet'}.`);
  return hit;
}
function short(id) { return String(id || '').slice(0, 8); }
// What an agent wrote is printed for the owner to read before deciding. A terminal obeys control
// characters (it moves the cursor, wipes a line, turns text round) and shows nothing for others, so
// each one is printed as a visible code instead: the set the page has. What writing needs stays: a
// line end, a tab, a joiner or variation sign inside an emoji, a joiner after a letter that joins.
const JOINS = 'Arabic Syriac Nko Mongolian Devanagari Bengali Gurmukhi Gujarati Oriya Tamil Telugu Kannada Malayalam Sinhala Khmer Myanmar'.split(' ').map((k) => `\\p{Script=${k}}`).join('');
const NEEDED = String.raw`[\t\n]|(?<=\p{Extended_Pictographic}[\ufe0f\p{Emoji_Modifier}]*)\u200d(?=\p{Extended_Pictographic})|(?<=\p{Extended_Pictographic})[\ufe0e\ufe0f]|(?<=[0-9#*])\ufe0f(?=\u20e3)|(?<=[${JOINS}])[\u200c\u200d]`;
const HIDDEN = new RegExp(`(?!${NEEDED})${tools.UNSEEN.source}`, 'gu');
const visible = (text) => String(text).replace(/\r\n/g, '\n').replace(HIDDEN, (c) => '\\u{' + c.codePointAt(0).toString(16) + '}');
const hidden = (text) => (String(text).replace(/\r\n/g, '\n').match(HIDDEN) ?? []).length;
const size = (n) => (n < 1024 ? `${n} bytes` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
// Who wrote a proposal when the record does not say. It is never shown as a model's work.
const UNNAMED = 'a writer the record does not name (counted as scripted, not AI)';
// Who was asked for a draft, and what is known of it by the state of its task: only a running one is
// being written. The words of the page, for both desks.
const writer = (r) => (r.writingBy ?? 'an agent') + (r.writingScripted ? ' (scripted, not AI)' : '');
const draftWord = (r) => {
  const who = writer(r), waits = `${who}’s task for a draft waits for `;
  return { queued: `${who} is asked for a draft, and the task waits for its turn`, running: `${who} is writing a draft`, approval: `${waits}your approval of a step`, waiting: `${waits}other work to end` }[r.proposalTaskStatus] ?? `${who} is asked for a draft (task ${r.proposalTaskStatus})`;
};
const when = (at) => new Date(at).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';

// memory add|list|show|edit|delete|ingest|consolidate|export|import
function memoryCommand(h, sub, rest, o, out) {
  const m = h.memory;
  const owner = (layer) => {
    if (layer === 'colony' || layer === undefined) return null;
    const list = { agent: h.agents(), department: h.departments(), project: h.projects() }[layer];
    if (!list) throw Error('--layer is agent, department, project or colony.');
    return byName(list, o.owner, layer).id;
  };
  const pick = (prefix) => {
    const ids = typeof prefix === 'string' && /^[0-9a-f-]{4,36}$/.test(prefix) ? h.all('SELECT id FROM memories WHERE id LIKE ?', prefix + '%') : [];
    if (ids.length !== 1) throw Error(ids.length ? `"${prefix}" matches more than one memory; give more of its id.` : `No memory with id ${prefix || '(none)'}.`);
    return ids[0].id;
  };
  const brief = (x) => `${short(x.id)}  ${x.title}  · ${x.attribution}`;
  switch (sub) {
    case 'add': { const x = m.create({ scope: o.layer, ownerId: owner(o.layer), title: o.title, body: o.body, ...(o.kind === undefined ? {} : { kind: o.kind }) }); out(`Saved ${brief(x)}`); return 0; }
    case 'list': {
      const r = m.list({ scope: o.layer ?? null, ownerId: o.layer && o.owner ? owner(o.layer) : null, kind: o.kind ?? null, q: o.search ?? '', limit: 200 });
      if (!r.memories.length) out('No memories.');
      for (const x of r.memories) out(brief(x));
      return 0;
    }
    case 'show': {
      const id = pick(rest[0]), x = m.get(id);
      out(`${x.title}\n${x.attribution}\n\n${x.body}`);
      for (const v of m.history(id).slice(1)) out(`\n--- version ${v.version} (${new Date(v.at).toISOString().slice(0, 16).replace('T', ' ')})\n${v.title}\n${v.body}`);
      return 0;
    }
    case 'edit': { const x = m.update(pick(rest[0]), { ...(o.title === undefined ? {} : { title: o.title }), ...(o.body === undefined ? {} : { body: o.body }), ...(o.kind === undefined ? {} : { kind: o.kind }) }); out(`Now ${brief(x)}`); return 0; }
    case 'retention': {
      const r = m.retention();
      if (!r.rules.length) out('No retention rules: memories are kept until you delete them.');
      for (const x of r.rules) out(`${short(x.id)}  ${x.source.padEnd(7)} ${(x.scope ?? 'every layer').padEnd(12)} kept ${x.days} day(s)  ${x.due} past it now`);
      out(`${r.due} ${r.due === 1 ? 'memory is' : 'memories are'} past a rule now. Rules are applied when the app opens a world, when \`run\` starts, after each finished task, and by: memory expire. Library documents are never covered.`);
      return 0;
    }
    case 'retain': {
      if (o.owner !== undefined || o.kind !== undefined) throw Error('A retention rule covers a whole layer, every owner and every kind: --owner and --kind do not apply.');
      const scope = o.layer ?? null, cur = m.retention().rules.find(x => x.source === o.source && x.scope === scope);
      const x = m.setRetention({ source: o.source, scope, days: whole(o.days, 'days') }, cur ? cur.revision : null);
      out(`Rule ${short(x.id)}: ${x.source} in ${x.scope ? `every ${x.scope === 'colony' ? 'colony' : x.scope + "'s"} memory` : 'every layer'} kept ${x.days} day(s). ${x.due} past it now; nothing was deleted by saving.`); return 0;
    }
    case 'unretain': {
      const hits = m.retention().rules.filter(x => rest[0] && x.id.startsWith(rest[0]));
      if (hits.length !== 1) throw Error(hits.length ? `"${rest[0]}" matches ${hits.length} rules; give more of the id.` : `No retention rule "${rest[0] || ''}".`);
      m.removeRetention(hits[0].id, hits[0].revision); out('Rule removed. Nothing was deleted.'); return 0;
    }
    case 'expire': { const r = m.expire(); out(`${r.removed} ${r.removed === 1 ? 'memory' : 'memories'} removed by the retention rules.`); return 0; }
    case 'summarize': {
      const r = m.summarize({ agentId: byName(h.agents(), o.agent, 'agent').id, projectId: byName(h.projects(), o.project, 'project').id, scope: o.layer });
      out(`Queued ${r.task.id}  "${r.task.title}" from ${r.count} ${r.count === 1 ? 'memory' : 'memories'}. Then: run. The report is filed in the project as a summary.`); return 0;
    }
    case 'delete': { m.remove(pick(rest[0])); out('Deleted.'); return 0; }
    case 'ingest': {
      if (!o.file) throw Error('Use: memory ingest --file F --layer L [--owner N]');
      if (fs.statSync(o.file).size > INGEST_MAX) throw Error(`A document may be at most ${INGEST_MAX / 1024} KB.`);
      const r = m.ingest({ scope: o.layer, ownerId: owner(o.layer), name: o.title ?? path.basename(o.file), text: fs.readFileSync(o.file, 'utf8') });
      out(`Ingested as ${r.count} ${r.count === 1 ? 'memory' : 'memories'}.`);
      return 0;
    }
    case 'consolidate': { out(`Removed ${m.consolidate().removed} duplicate(s).`); return 0; }
    case 'export': {
      if (!o.out) throw Error('Use: memory export --out F');
      const data = m.export();
      try { fs.writeFileSync(o.out, JSON.stringify(data, null, 2), { encoding: 'utf8', flag: 'wx', mode: 0o600 }); }
      catch (e) { if (e.code === 'EEXIST') throw Error(`${o.out} already exists; choose a new file name.`); throw e; }
      out(`Exported ${data.memories.length} memories to ${o.out}.`);
      return 0;
    }
    case 'import': {
      if (!o.file) throw Error('Use: memory import --file F');
      if (fs.statSync(o.file).size > 64 * 1024 * 1024) throw Error('That file is too large to be a memory export.');
      let data;
      try { data = JSON.parse(fs.readFileSync(o.file, 'utf8')); } catch { throw Error('That file is not JSON.'); }
      const r = m.import(data);
      out(`Imported ${r.added}, skipped ${r.skipped} (already here, or no owner of that name in this world).`);
      return 0;
    }
    default: throw Error('Use: memory add|list|show|edit|delete|ingest|consolidate|export|import|retention|retain|unretain|expire|summarize (see help).');
  }
}

// repo status|init|import|diff|log|commit|patch <project>
// The Treasury: recorded token use, and the owner's limits that pause work.
function treasuryCommand(h, sub = 'report', rest, o, out) {
  const t = h.treasury;
  const row = (l) => `${short(l.id)}  ${(l.scope === 'organization' ? 'organization' : `${l.scope} ${l.ownerName ?? '(removed)'}`).padEnd(24)} ${l.period.padEnd(6)} ${l.used} of ${l.tokens} tokens${l.estimated ? ' (partly estimated)' : ''}${l.reached ? '  PAUSING WORK' : ''}`;
  switch (sub) {
    case 'report': {
      const r = t.report();
      if (o.json) { out(JSON.stringify(r, null, 2)); return 0; }
      const line = (name, x) => out(`  ${name.padEnd(22)} today ${String(x.day.tokens).padStart(9)}   this month ${String(x.month.tokens).padStart(10)}   in total ${String(x.total.tokens).padStart(11)}`);
      out('Recorded tokens'); line('Organization', r.organization);
      for (const d of r.departments) line('Dept ' + d.name, d);
      for (const a of r.agents) line(a.name + (a.onStaff ? '' : ' (former)'), a);
      out('Cost: unknown. ' + r.note); return 0;
    }
    case 'limits': { const list = t.limits(); if (!list.length) out('No limits.'); for (const l of list) out(row(l)); return 0; }
    case 'limit': {
      const owners = { agent: h.all('SELECT id, name FROM agents ORDER BY created_at'), department: h.departments() }[o.layer];
      if (o.layer === 'organization' && o.owner !== undefined) throw Error('--owner does not go with --layer organization: that limit covers everyone.');
      const input = { scope: o.layer, ownerId: owners ? byName(owners, o.owner, o.layer).id : null, period: o.every, tokens: whole(o['max-tokens'], 'max-tokens') };
      const cur = t.limits().find(l => l.scope === input.scope && l.ownerId === input.ownerId && l.period === input.period);
      out(row(t.setLimit(input, cur?.revision))); return 0;
    }
    case 'unlimit': { const hits = t.limits().filter(l => rest[0] && l.id.startsWith(rest[0])); if (hits.length !== 1) throw Error(`No single limit "${rest[0] || ''}".`); t.removeLimit(hits[0].id, hits[0].revision); out('Removed.'); return 0; }
    default: throw Error('Use: treasury report|limits|limit|unlimit (see help)');
  }
}

// The Training Academy: standing instructions that later tasks are given to read.
function academyCommand(h, sub = 'list', rest, o, out) {
  const a = h.academy;
  const pick = (id) => {
    const hits = [...a.list(), ...a.list({ retired: true })].filter(x => id && x.id.startsWith(id));
    if (hits.length !== 1) throw Error(hits.length ? `"${id}" matches ${hits.length} instructions; give more of the id.` : `No instruction "${id || ''}".`);
    return hits[0];
  };
  const row = (x) => `${short(x.id)}  ${x.kind.padEnd(11)} ${(x.scope === 'colony' ? 'everyone' : `${x.scope} ${x.ownerName ?? '(removed)'}`).padEnd(22)} v${x.version}  given to ${x.uses} task(s)  ${x.title}${x.status === 'retired' ? '  (retired)' : ''}`;
  switch (sub) {
    case 'list': { const list = a.list({ retired: !!o.none }); if (!list.length) out('No instructions.'); for (const x of list) out(row(x)); out('Agents read these at the start of each task. No model is trained or tuned.'); return 0; }
    case 'show': { const x = a.get(pick(rest[0]).id); if (o.json) { out(JSON.stringify(x, null, 2)); return 0; } out(row(x)); out(x.body); for (const v of x.versions) out(`  earlier v${v.version}: ${v.title}`); return 0; }
    case 'corrections': { const list = a.corrections(); if (!list.length) out('No corrections with a note.'); for (const c of list) out(`${c.reviewId}  ${c.agentName}: ${c.note.split('\n')[0]}${c.instructionId ? '  (already an instruction)' : ''}`); return 0; }
    case 'add': {
      const owners = { agent: h.all('SELECT id, name FROM agents ORDER BY created_at'), department: h.departments(), project: h.projects() }[o.layer];
      if (o.layer === 'colony' && o.owner !== undefined) throw Error('--owner does not go with --layer colony: that instruction is for everyone.');
      const x = a.add({ kind: rest[0], scope: o.layer, ownerId: o.layer === 'colony' ? null : owners ? byName(owners, o.owner, o.layer).id : undefined, title: o.title, body: o.body });
      out(`Saved ${short(x.id)}  "${x.title}".`); return 0;
    }
    case 'edit': { const cur = pick(rest[0]); const x = a.update(cur.id, { ...(o.title === undefined ? {} : { title: o.title }), ...(o.body === undefined ? {} : { body: o.body }) }, cur.version); out(`Saved ${short(x.id)} (version ${x.version}).`); return 0; }
    case 'retire': case 'restore': { const cur = pick(rest[0]); const x = a.retire(cur.id, cur.version, sub === 'retire'); out(`${short(x.id)} is ${x.status}.`); return 0; }
    case 'from-review': { const x = a.fromReview(rest[0]); out(`Saved ${short(x.id)}  "${x.title}" for ${x.ownerName}.`); return 0; }
    default: throw Error('Use: academy list|show|corrections|add|edit|retire|restore|from-review (see help)');
  }
}

// The Model Lab: an agent's own model, the fallbacks the owner chose, and whether they can be reached.
function crmCommand(h, sub = 'list', rest, o, out) {
  const c = h.crm;
  const pick = (prefix) => {
    const ids = typeof prefix === 'string' && /^[0-9a-f-]{4,36}$/.test(prefix) ? h.all('SELECT id FROM crm_contacts WHERE id LIKE ?', prefix + '%') : [];
    if (ids.length !== 1) throw Error(ids.length ? `"${prefix}" matches more than one contact; give more of its id.` : `No contact with id ${prefix || '(none)'}.`);
    return c.get(ids[0].id);
  };
  const day = (at) => (at == null ? '' : new Date(at).toISOString().slice(0, 10));
  const date = (raw) => { const at = parseDay(String(raw)); if (!Number.isFinite(at)) throw Error('--follow-up is a day of the calendar like 2027-03-31, or "none".'); return at; };
  const fields = () => ({
    ...(o.name === undefined ? {} : { name: o.name }), ...(o.company === undefined ? {} : { company: o.company }), ...(o.email === undefined ? {} : { email: o.email }),
    ...(o.phone === undefined ? {} : { phone: o.phone }), ...(o.value === undefined ? {} : { value: o.value === 'none' ? null : whole(o.value, 'value') }),
    ...(o.currency === undefined ? {} : { currency: o.currency }), ...(o.tags === undefined ? {} : { tags: o.tags.split(/[,;]/).map((x) => x.trim()).filter(Boolean) }),
    ...(o['follow-up'] === undefined ? {} : { followUpAt: o['follow-up'] === 'none' ? null : date(o['follow-up']) }),
    ...(o.owner === undefined ? {} : { ownerAgentId: o.owner === 'none' ? null : byName(h.agents(), o.owner, 'agent').id }), ...(o.body === undefined ? {} : { notes: o.body }),
  });
  const row = (x) => `${short(x.id)}  ${x.stage.padEnd(9)} ${x.name}${x.company ? ' · ' + x.company : ''}${x.value != null ? ` · ${x.value} ${x.currency}` : ''}${x.followUpAt ? ` · follow up ${day(x.followUpAt)}${x.due ? ' (due)' : ''}` : ''} · consent ${x.consent}${x.archivedAt ? ' · put away' : ''}`;
  switch (sub) {
    case 'list': {
      const r = c.list({ ...(o.stage === undefined ? {} : { stage: o.stage }), ...(o.search === undefined ? {} : { q: o.search }), ...(o.due ? { due: true } : {}), ...(o.none ? { archived: true } : {}) });
      if (o.json) { out(JSON.stringify(r, null, 2)); return 0; }
      if (!r.contacts.length) out('No contacts.');
      for (const x of r.contacts) out(row(x));
      if (r.total > r.contacts.length) out(`${r.total - r.contacts.length} more not shown.`);
      return 0;
    }
    case 'summary': {
      const s = c.summary();
      if (o.json) { out(JSON.stringify(s, null, 2)); return 0; }
      out(`${s.total} contact(s), ${s.open} open, ${s.due} to follow up now, ${s.archived} put away.`);
      out('By stage: ' + Object.entries(s.byStage).map(([k, n]) => `${k} ${n}`).join(', '));
      out('Consent: ' + Object.entries(s.byConsent).map(([k, n]) => `${k} ${n}`).join(', '));
      for (const v of s.value) out(`Value in ${v.currency || '(no currency)'}: open ${v.open}, won ${v.won} (your own figures)`);
      return 0;
    }
    case 'show': {
      const x = pick(rest[0]);
      if (o.json) { out(JSON.stringify(x, null, 2)); return 0; }
      out(row(x));
      if (x.email || x.phone) out(`  ${[x.email, x.phone].filter(Boolean).join(' · ')}`);
      if (x.tags.length) out('  tags: ' + x.tags.join(', '));
      if (x.ownerName) out('  looked after by ' + x.ownerName);
      if (x.consentNote) out('  consent note: ' + x.consentNote);
      if (x.notes) out('  notes: ' + x.notes.replace(/\n/g, '\n         '));
      for (const e of x.entries) out(`  ${day(e.at)} ${e.kind.padEnd(8)} ${e.kind === 'draft' ? `[${e.agentName ?? 'agent'}${e.scripted ? ' (scripted, not AI)' : ''}, task ${short(e.taskId)} ${e.taskStatus ?? 'gone'}] ` : ''}${e.body.replace(/\n/g, '\n                      ')}`);
      return 0;
    }
    case 'add': { const x = c.add({ ...fields(), ...(o.stage === undefined ? {} : { stage: o.stage }), ...(o.consent === undefined ? {} : { consent: o.consent }), ...(o.note === undefined ? {} : { consentNote: o.note }) }); out(`Added contact ${short(x.id)} (${x.name}), stage ${x.stage}.`); return 0; }
    case 'edit': { const x = pick(rest[0]); const y = c.update(x.id, fields(), x.revision); out(y.revision === x.revision ? 'Nothing changed.' : `Saved ${y.name}.`); return 0; }
    case 'move': { const x = pick(rest[0]); const y = c.move(x.id, o.stage, x.revision); out(`${y.name} is now ${y.stage}.`); return 0; }
    case 'consent': { const x = pick(rest[0]); const y = c.setConsent(x.id, { state: o.consent, ...(o.note === undefined ? {} : { note: o.note }) }, x.revision); out(`Consent for ${y.name} is recorded as ${y.consent}. Nothing was sent.`); return 0; }
    case 'log': { const x = pick(rest[0]); c.log(x.id, { kind: o.kind, body: o.body }); out(`Entry added to ${x.name}'s history.`); return 0; }
    case 'draft': {
      const x = pick(rest[0]);
      if (!o.agent || !o.project) throw Error('Use: crm draft <id> --agent N --project N --body REQUEST [--allow-off-device]');
      const r = c.draft(x.id, { agentId: byName(h.agents(), o.agent, 'agent').id, projectId: byName(h.projects(), o.project, 'project').id, ask: o.body, ...(o['allow-off-device'] ? { allowOffDevice: true } : {}) });
      out(`Asked for a draft: task ${short(r.taskId)}. It is filed on the contact when the task ends. Nothing is sent to the contact.`); return 0;
    }
    case 'archive': { const x = pick(rest[0]); c.archive(x.id, x.revision); out(`${x.name} is put away.`); return 0; }
    case 'restore': { const x = pick(rest[0]); c.restore(x.id, x.revision); out(`${x.name} is back.`); return 0; }
    case 'remove': { const x = pick(rest[0]); const r = c.remove(x.id, x.revision); out(`Deleted ${x.name} and its history.${r.cancelled.length ? ` ${r.cancelled.length} task(s) for it that had not ended were cancelled.` : ''}${r.tasks.length ? ` ${r.tasks.length} task(s) written for it keep their own record: ${r.tasks.map(short).join(', ')}.` : ''}`); return 0; }
    case 'export': {
      if (!o.out) throw Error('Use: crm export --out F');
      const r = c.exportCsv({ archived: !!o.none });
      try { fs.writeFileSync(o.out, r.csv, { encoding: 'utf8', flag: 'wx', mode: 0o600 }); } catch (e) { throw Error(e.code === 'EEXIST' ? 'Choose a new file name; nothing was overwritten.' : 'Could not write that file.'); }
      out(`${r.count} contact(s) written.`); return 0;
    }
    case 'import': {
      if (!o.file) throw Error('Use: crm import --file F');
      if (fs.statSync(o.file).size > CRM_LIMITS.importBytes) throw Error(`Choose a CSV file of at most ${CRM_LIMITS.importBytes / 1024} KB.`);
      const r = c.importCsv(decodeCsv(fs.readFileSync(o.file)));
      out(`${r.added} contact(s) added, ${r.skipped} left out (e-mail address already on file).${r.ignored.length ? ` Columns not read: ${r.ignored.join(', ')}.` : ''}`); return 0;
    }
    default: throw Error('Use: crm list|show|summary|add|edit|move|consent|log|draft|archive|restore|remove|export|import (see help)');
  }
}
async function campaignCommand(h, sub = 'list', rest, o, print) {
  const c = h.campaigns, out = (l) => print(visible(l)); // as in mediaCommand
  const json = (x) => { print(JSON.stringify(x, null, 2)); return 0; };
  const withFiles = (p) => ({ ...p, attachments: h.media.attachments(p.id) });
  const date = (raw, name) => { if (raw === 'none') return null; const at = parseDay(String(raw)); if (!Number.isFinite(at)) throw Error(`--${name} is a day of the calendar like 2027-03-31, or "none".`); return at; };
  const day = (at) => (at == null ? 'no day' : new Date(at).toISOString().slice(0, 10));
  const named = (prefix, table) => (typeof prefix === 'string' && /^[0-9a-f-]{4,36}$/.test(prefix) ? h.all(`SELECT id FROM ${table} WHERE id LIKE ?`, prefix + '%') : []);
  const pick = (prefix, table, what) => {
    const ids = named(prefix, table);
    if (ids.length !== 1) throw Error(ids.length ? `"${prefix}" matches more than one ${what}; give more of its id.` : `No ${what} with id ${prefix || '(none)'}.`);
    return ids[0].id;
  };
  const camp = () => c.get(pick(rest[0], 'campaigns', 'campaign'));
  const piece = () => c.pieceMap(c.piece(pick(rest[0], 'campaign_pieces', 'piece')));
  const fields = () => ({ ...(o.name === undefined ? {} : { name: o.name }), ...(o.goal === undefined ? {} : { goal: o.goal }), ...(o.audience === undefined ? {} : { audience: o.audience }),
    ...(o.from === undefined ? {} : { startsOn: date(o.from, 'from') }), ...(o.to === undefined ? {} : { endsOn: date(o.to, 'to') }) });
  const words = () => ({ ...(o.kind === undefined ? {} : { kind: o.kind }), ...(o.channel === undefined ? {} : { channel: o.channel }), ...(o.title === undefined ? {} : { title: o.title }),
    ...(o.body === undefined ? {} : { body: o.body }), ...(o.day === undefined ? {} : { dueDay: date(o.day, 'day') }) });
  const row = (x) => `${short(x.id)}  ${x.run.padEnd(8)} ${x.name}  [${x.projectName}]  ${x.pieces} piece(s): ${Object.entries(x.counts).map(([k, n]) => `${k} ${n}`).join(', ')}`;
  // Who wrote a proposal. A script's line always carries its label: it is not AI.
  const by = (p) => p.proposal && !p.proposalBy ? UNNAMED : (p.proposalBy ?? 'an agent') + (p.proposalScripted ? ' (scripted, not AI)' : '');
  const stopped = (r) => (r.cancelled ? ` ${r.cancelled} task(s) writing a draft for it were cancelled.` : '');
  // The exact words, each line under a mark, so that text cannot pass for anything else on the screen.
  const quoted = (text, mark) => { for (const l of String(text).split('\n')) out(`      ${mark} ${l}`); };
  const exact = (title, body) => { out(`      title: ${title}`); if (body) quoted(body, '|'); else out('      (no text yet)'); };
  // What the owner reads before deciding: the revision to give back, the text, and any proposal, marked as one.
  const shown = (p) => {
    out(`      revision ${p.revision}, the text:`);
    if (p.body) quoted(p.body, '|'); else out('      (no text yet)');
    if (p.proposal) { out(`      PROPOSAL by ${by(p)}. It is not the piece until you use it:`); quoted(p.proposal, '?'); }
    for (const a of h.media.attachments(p.id)) out(`      attached: ${a.path}, version ${a.version} of “${a.name}” (${short(a.assetId)}), ${a.approved ? 'approved' : 'NOT APPROVED as it is'}, ${HERE[a.now]}`);
  };
  // The piece as the owner read it. --revision is the number "campaign show" printed beside those words;
  // any other number is refused with the sentence the window uses.
  const read = (verb) => {
    const n = whole(o.revision, 'revision');
    if (n === undefined) throw Error(`Use: campaign ${verb} <piece id> --revision N. N is the revision "campaign show" prints beside the words, so that you ${verb} the words you read and no others.`);
    return c.pieceMap(c.fresh(c.piece(pick(rest[0], 'campaign_pieces', 'piece')), n));
  };
  const closing = 'Nothing is published from here. An approval is for the exact wording; "published" is your own record.';
  const line = (p) => `  ${short(p.id)}  ${day(p.dueDay)}  ${p.state.padEnd(9)} ${p.kind.padEnd(7)} ${p.title}${p.channel ? ` (${p.channel})` : ''}${p.proposal ? `  · a proposal waits, written by ${by(p)}` : ''}${p.writingBy ? `  · ${draftWord(p)}` : ''}${p.note ? (p.state === 'published' ? `  · ${p.note}` : `  · sent back: ${p.note}`) : ''}${p.publishedUrl ? `  · ${p.publishedUrl}` : ''}`;
  switch (sub) {
    case 'list': { const list = c.list(); if (o.json) return json(list); if (!list.length) out('No campaigns.'); for (const x of list) out(row(x)); return 0; }
    case 'show': {
      if (!named(rest[0], 'campaigns').length && named(rest[0], 'campaign_pieces').length) { // one piece, by its own id
        const p = piece();
        if (o.json) return json(withFiles(p));
        out(line(p) + `  [${c.get(p.campaignId).name}]`); shown(p); out(closing);
        return 0;
      }
      const x = camp();
      if (o.json) return json({ ...x, list: x.list.map(withFiles) });
      out(row(x));
      if (x.goal) out('  goal: ' + x.goal.replace(/\n/g, '\n        '));
      if (x.audience) out('  audience: ' + x.audience.replace(/\n/g, '\n            '));
      out(`  from ${day(x.startsOn)} to ${day(x.endsOn)}`);
      for (const p of x.list) { out(line(p)); shown(p); }
      out(closing);
      return 0;
    }
    case 'calendar': {
      const { pieces, total } = c.calendar({ ...(o.from === undefined ? {} : { from: date(o.from, 'from') }), ...(o.to === undefined ? {} : { to: date(o.to, 'to') }) });
      if (!pieces.length) out('No piece has a day in that range.');
      for (const p of pieces) out(line(p) + `  [${p.campaign}]`);
      if (total > pieces.length) out(`These are the first ${pieces.length} of ${total} pieces, the earliest days first. Give a shorter range with --from and --to to see the rest.`);
      return 0;
    }
    case 'new': { const x = c.create({ projectId: byName(h.projects(), o.project, 'project').id, ...fields() }); out(`Campaign ${short(x.id)} “${x.name}” is planned.`); return 0; }
    case 'edit': { const x = camp(); const y = c.update(x.id, { ...fields(), ...(o.state === undefined ? {} : { run: o.state }) }, x.revision); out(y.revision === x.revision ? 'Nothing changed.' : `Saved “${y.name}” (${y.run}).`); return 0; }
    case 'remove': { const x = camp(); const r = c.remove(x.id, x.revision); out(`Removed “${x.name}” and its ${x.pieces} piece(s).${stopped(r)}`); return 0; }
    case 'piece': { const x = camp(); const p = c.addPiece(x.id, words()); out(`Added piece ${short(p.id)} “${p.title}”, a draft.`); return 0; }
    case 'reword': { const p = piece(); const y = c.updatePiece(p.id, words(), p.revision); out(y.revision === p.revision ? 'Nothing changed.' : `Saved “${y.title}”. It is ${y.state === 'review' ? 'in review' : y.state}${p.state !== y.state ? ': new wording is a new thing to approve' : ''}.`); return 0; }
    case 'unpiece': { const p = piece(); const r = c.removePiece(p.id, p.revision); out(`Removed “${p.title}”.${stopped(r)}`); return 0; }
    case 'submit': { const p = read('submit'); const y = c.submit(p.id, p.revision); out(`“${p.title}” is in review. It is now revision ${y.revision}. The title and text you sent, as worded at revision ${p.revision}:`); exact(p.title, p.body); return 0; }
    case 'approve': { const p = read('approve'); const y = c.approve(p.id, p.revision); out(`Approved “${p.title}” as worded at revision ${p.revision}. Nothing was published. It is now revision ${y.revision}. The title and text you approved:`); exact(p.title, p.body); return 0; }
    case 'back': { const p = piece(); c.sendBack(p.id, o.note === undefined ? {} : { note: o.note }, p.revision); out(`“${p.title}” is a draft again.`); return 0; }
    case 'published': { const p = piece(); const y = await h.media.recordPublished(p.id, o.url === undefined ? {} : { url: o.url }, p.revision); out(`Recorded “${y.title}” as published by you${y.publishedUrl ? ' at ' + y.publishedUrl : ''}.${y.attachments.length ? ` Its ${y.attachments.length} attached file(s) were read again and are what you approved.` : ''} The app published nothing.`); return 0; }
    case 'draft': {
      const p = piece();
      if (!o.agent) throw Error('Use: campaign draft <piece id> --agent N [--body REQUEST]');
      const y = c.askDraft(p.id, { agentId: byName(h.agents(), o.agent, 'agent').id, ask: o.body ?? '' }, p.revision);
      out(`Asked ${writer(y)} for a draft: task ${short(y.taskId)}. Its report is a proposal; the piece does not change until you use it.`); return 0;
    }
    case 'use': { const p = read('use'); const y = c.useProposal(p.id, p.revision); out(`The proposal by ${by(p)} that you read at revision ${p.revision} is now the text of “${p.title}”. It is still a draft. It is now revision ${y.revision}. The title and text:`); exact(p.title, p.proposal); return 0; }
    case 'drop': { const p = piece(); if (!p.proposal) throw Error('No proposal waits here.'); c.dropProposal(p.id, p.revision); out('Proposal dropped.'); return 0; }
    default: throw Error('Use: campaign list|show|calendar|new|edit|remove|piece|reword|unpiece|submit|approve|back|published|draft|use|drop (see help)');
  }
}
function siteCommand(h, sub = 'list', rest, o, print) {
  const s = h.sites;
  // File names, findings and briefs can hold what an agent wrote: every line is printed with its
  // control characters made visible. The --json forms are for programs and are printed as they are.
  const out = (l) => print(visible(l));
  const pick = () => {
    const prefix = rest[0], ids = typeof prefix === 'string' && /^[0-9a-f-]{4,36}$/.test(prefix) ? h.all('SELECT id FROM sites WHERE id LIKE ?', prefix + '%') : [];
    if (ids.length !== 1) throw Error(ids.length ? `"${prefix}" matches more than one site; give more of its id.` : `No site with id ${prefix || '(none)'}.`);
    return s.get(ids[0].id);
  };
  // A list row knows the stored state only: whether an approval still holds takes a read of the files, which "site show" does.
  const state = (x) => (x.state === 'review' ? 'in review' : x.state === 'approved' && x.approvalHolds === undefined ? 'approved?' : x.state);
  const who = (t) => (t.agentName ?? 'an agent') + (t.scripted ? ' (scripted, not AI)' : '');
  const row = (x) => `${short(x.id)}  ${state(x).padEnd(9)} ${x.name}  [${x.projectName}]  ${x.folder}/${x.task?.open ? `  · ${who(x.task)} is working on it` : ''}`;
  const closing = 'Nothing is published from here. An approval is for exactly the files with the hash shown; a copy goes only to a folder you name.';
  // The hash of the files the owner looked at. "site show" prints it; any other is refused.
  const seen = (verb) => {
    if (typeof o.sha !== 'string' || !o.sha) throw Error(`Use: site ${verb} <id> --sha HASH. HASH is what "site show" prints for the files, so that you ${verb} the files you looked at and no others.`);
    return { sha: o.sha };
  };
  const shown = (x) => {
    out(row(x));
    if (x.brief) for (const l of x.brief.split('\n')) out(`      brief | ${l}`);
    if (x.note) out(`      sent back: ${x.note}`);
    if (x.now.problem) out(`  files: ${x.now.problem}`);
    else {
      out(`  files: ${x.now.files.length} (${size(x.now.bytes)}), pages: ${x.now.pages.join(', ') || 'none yet'}`);
      out(`  hash of these files: ${x.now.sha}`);
      for (const k of x.now.skipped) out(`  not part of the site: ${k.rel} (${k.why})`);
    }
    if (x.state === 'approved') out(x.approvalHolds ? `  approved ${when(x.approvedAt)}, for these files.` : '  The files changed after the approval: these files are not approved. Send the site back to draft and approve them as they are.');
    if (!x.check) out('  check: not checked yet (site check <id>).');
    else {
      out(`  check of ${when(x.check.at)}, rules version ${x.check.rulesVersion}, ${x.check.current ? 'for these files' : 'for OTHER files (old; check again)'}: ${x.check.findings} finding(s) in ${x.check.pages.length} file(s).`);
      for (const p of x.check.pages) {
        out(`    ${p.page}${p.kind && p.kind !== 'page' ? ` (${p.kind}, read for what it loads or runs)` : ''}: ${p.findings.length + p.more} finding(s)${p.kind && p.kind !== 'page' ? '' : p.cut ? `, NOT READ WHOLE: ${p.notRead.length} rule(s) could not be judged, ${p.passed.length} with none` : `, ${p.passed.length} rule(s) with none`}`);
        for (const f of p.findings) out(`      line ${f.line}  ${f.rule}  ${f.text}`);
        if (p.more) out(`      and ${p.more} more not listed.`);
        for (const l of p.limits) out(`      ${l}`);
      }
      out(`  ${s.rules().says}`);
    }
    for (const p of x.previews) out(`  picture: ${p.page} at ${p.width} wide, ${when(p.at)}, ${p.current ? 'of these files' : 'of OTHER files (old)'}${p.blank ? ', blank' : ''}; ${p.blocked} request(s) or jump(s) to another page reached the window's own filter and were refused. A load the page's policy stops first is not counted: the check names those.`);
    if (!x.previews.length) out('  pictures: none. A picture is drawn in the app window, with scripts off and no network.');
    if (x.task) out(`  last page task: ${short(x.task.id)} ${x.task.status}, by ${who(x.task)}.`);
  };
  switch (sub) {
    case 'list': { const list = s.list(); if (o.json) { print(JSON.stringify(list, null, 2)); return 0; } if (!list.length) out('No sites.'); for (const x of list) out(row(x)); if (list.some((x) => x.state === 'approved')) out('approved?: approved for the files it was given for. "site show <id>" reads the files and says whether they are still those.'); return 0; }
    case 'show': { const x = pick(); if (o.json) { print(JSON.stringify(x, null, 2)); return 0; } shown(x); out(closing); return 0; }
    case 'rules': { const r = s.rules(); out(`Rules version ${r.version}. ${r.says}`); for (const x of r.list) out(`  ${x.group.padEnd(13)} ${x.id.padEnd(24)} ${x.title}`); return 0; }
    case 'new': {
      const x = s.create({ projectId: byName(h.projects(), o.project, 'project').id, name: o.name, ...(o.folder === undefined ? {} : { folder: o.folder }), ...(o.body === undefined ? {} : { brief: o.body }) });
      out(`Site ${short(x.id)} “${x.name}” is a draft. Its files go in ${x.folder}/ of the project's workspace.`); return 0;
    }
    case 'edit': { const x = pick(); const y = s.update(x.id, { ...(o.name === undefined ? {} : { name: o.name }), ...(o.body === undefined ? {} : { brief: o.body }) }, x.revision); out(y.revision === x.revision ? 'Nothing changed.' : `Site ${short(y.id)} saved.`); return 0; }
    case 'remove': { const x = pick(); const r = s.remove(x.id, x.revision); out(`Site record removed. The files in ${x.folder}/ were left where they are.${r.cancelled ? ` ${r.cancelled} task(s) working on it were cancelled.` : ''}`); return 0; }
    case 'starter': { const x = pick(); const y = s.starter(x.id, x.revision); out(y.written.length ? `Starter pages written: ${y.written.join(', ')}. They are a template with placeholder words.` : 'Nothing was written.'); if (y.kept.length) out(`Already there and left as they are: ${y.kept.join(', ')}.`); return 0; }
    case 'ask': {
      const x = pick();
      if (!o.agent) throw Error('Use: site ask <id> --agent N [--body REQUEST]');
      const y = s.askPage(x.id, { agentId: byName(h.agents(), o.agent, 'agent').id, ask: o.body ?? '' }, x.revision);
      out(`Asked ${who(y.task)} to write the pages: task ${short(y.taskId)}. Each file it writes waits for your approval (approvals).`);
      if (y.handed && y.handed.brief < y.handed.briefOf) out(`The brief is longer than a task's goal holds: the agent was handed its first ${y.handed.brief} of ${y.handed.briefOf} characters, and no brand notes.`);
      else if (y.handed && y.handed.notes < y.handed.notesOf) out(`To hand the brief over whole, ${y.handed.notes} of ${y.handed.notesOf} brand note(s) were handed with it.`);
      return 0;
    }
    case 'check': { const x = s.check(pick().id); shown(x); out(closing); return 0; }
    case 'submit': { const x = pick(); const y = s.submit(x.id, seen('submit'), x.revision); out(`“${y.name}” is in review, for the files with hash ${y.now.sha}.`); return 0; }
    case 'approve': { const x = pick(); const y = s.approve(x.id, seen('approve'), x.revision); out(`Approved “${y.name}” for exactly the files with hash ${y.approvedSha}. Nothing was published or copied.`); return 0; }
    case 'back': { const x = pick(); s.sendBack(x.id, o.note === undefined ? {} : { note: o.note }, x.revision); out(`“${x.name}” is a draft again. Its approval, if it had one, has ended.`); return 0; }
    case 'export': {
      const x = pick();
      if (!o.out) throw Error('Use: site export <id> --out FOLDER. FOLDER is a new folder on this computer.');
      const r = s.exportTo(x.id, path.resolve(o.out), x.revision);
      out(`Copied ${r.files} file(s), ${size(r.bytes)}, to ${path.resolve(o.out)}. The copy was read back and matches the approved files. Nothing was uploaded: the app has no hosting.`);
      for (const k of r.skipped) out(`  not copied: ${k.rel} (${k.why})`);
      return 0;
    }
    case 'preview': throw Error('A picture of a page is drawn by the app window (a hidden window with scripts off and no network). Open the Web Studio in the app and press Draw.');
    default: throw Error('Use: site list|show|rules|new|edit|remove|starter|ask|check|submit|approve|back|export (see help)');
  }
}

// What the size and time of a registered file say, in words that do not promise more than that.
const HERE = {
  as_registered: 'same size and time as when it was last read (no proof: "media verify" reads it again)',
  moved_on: 'not known to be the registered file: "media verify" reads it',
  missing: 'NOT THERE now',
};
const MEDIA_TEXT_MAX = 400 * 1024; // the longest text a production keeps, if every character took four bytes

// media list|show|new|edit|remove|text|draft|use|drop|files|register|submit|approve|back|verify|attach|detach|tools
async function mediaCommand(h, sub = 'list', rest, o, print) {
  const m = h.media, isText = (x) => MEDIA_TEXT.includes(x.kind);
  // Names, texts and file names can hold what an agent wrote: every line is printed with its control
  // characters made visible. The --json forms are for programs and are printed as they are.
  const out = (l) => print(visible(l));
  const json = (x) => { print(JSON.stringify(x, null, 2)); return 0; };
  const pick = (prefix, table, what) => {
    const ids = typeof prefix === 'string' && /^[0-9a-f-]{4,36}$/.test(prefix) ? h.all(`SELECT id FROM ${table} WHERE id LIKE ?`, prefix + '%') : [];
    if (ids.length !== 1) throw Error(ids.length ? `"${prefix}" matches more than one ${what}; give more of its id.` : `No ${what} with id ${prefix || '(none)'}.`);
    return ids[0].id;
  };
  const item = () => m.get(pick(rest[0], 'productions', 'production'));
  const file = () => pick(rest[0], 'production_assets', 'registered file');
  const piece = (verb) => {
    if (!o.piece) throw Error(`Use: media ${verb} <file id> --piece <piece id>. "media show" prints the file ids, "campaign show" the piece ids.`);
    return h.campaigns.pieceMap(h.campaigns.piece(pick(o.piece, 'campaign_pieces', 'piece')));
  };
  // Who wrote a proposal. A script's line always carries its label: it is not AI.
  const by = (x) => x.proposalWaits && !x.proposalBy ? UNNAMED : (x.proposalBy ?? 'an agent') + (x.proposalScripted ? ' (scripted, not AI)' : '');
  // The list knows the stored state only: whether a file is still the approved one takes a look at the file.
  const state = (x) => (x.state === 'review' ? 'in review' : x.state === 'approved' && !isText(x) && !x.approvalHolds ? 'approved?' : x.state);
  const row = (x) => `${short(x.id)}  ${state(x).padEnd(9)} ${x.kind.padEnd(12)} ${x.name}  [${x.projectName}]${x.versions ? `  ${x.versions} version(s)` : ''}${x.attached ? `  attached to ${x.attached} piece(s)${x.published ? `, ${x.published} of them recorded as published` : ''}` : ''}${x.proposalWaits ? `  · a proposal waits, written by ${by(x)}` : ''}${x.writingBy ? `  · ${draftWord(x)}` : ''}`;
  const closing = 'Nothing is made or published from here. An approval is for exactly the text or the file with the hash shown.';
  // Each line under a mark, so that text cannot pass for a line of this command's own.
  const quoted = (text, mark) => { for (const l of String(text).split('\n')) out(`      ${mark} ${l}`); };
  // The hash of what the owner looked at. "media show" prints it; any other is refused.
  const seen = (verb) => {
    if (typeof o.sha !== 'string' || !o.sha) throw Error(`Use: media ${verb} <id> --sha HASH. HASH is what "media show" prints for the text or the newest file, so that you ${verb} what you looked at and nothing else.`);
    return { sha: o.sha };
  };
  const shown = (x) => {
    out(row(x));
    out(`  revision ${x.revision}`);
    if (x.brief) for (const l of x.brief.split('\n')) out(`      brief | ${l}`);
    if (x.note) out(`  sent back: ${x.note}`);
    if (isText(x)) {
      if (x.body) { out('  the text:'); quoted(x.body, '|'); out(`  hash of this text: ${x.sha}`); }
      else out('  no text yet.');
      if (x.state === 'approved') out(x.approvalHolds ? `  approved ${when(x.approvedAt)}, for this text.` : '  The text is not the one that was approved. Send it back and approve it as it is.');
      if (x.proposal) { out(`  PROPOSAL by ${by(x)}. It is not the text until you use it:`); quoted(x.proposal, '?'); }
      return;
    }
    if (!x.assets.length) { out('  no file registered yet. "media files <id>" lists the ones in the project that fit.'); return; }
    for (const a of x.assets) {
      out(`  ${short(a.id)}  version ${a.version}  ${a.path}  ${a.type}, ${size(a.bytes)}, registered ${when(a.registeredAt)}${a.approved ? ', the approved one' : ''}${a.attached ? `, attached to ${a.attached} piece(s)` : ''}`);
      out(`            ${HERE[a.now]}; hash ${a.sha256}`);
    }
    out(`  hash of the newest file: ${x.sha}`);
    if (x.state === 'approved') out(`  approved ${when(x.approvedAt)}, for the file with hash ${x.approvedSha}.${x.approvalHolds ? '' : ' What is at its place now is not known to be that file.'}`);
    out('  Open the file itself before you approve it: only its name, size and hash are printed here.');
  };
  switch (sub) {
    case 'list': {
      const list = m.list();
      if (o.json) return json(list);
      if (!list.length) out('No productions.');
      for (const x of list) out(row(x));
      if (list.some((x) => state(x) === 'approved?')) out('approved?: a file was approved. "media show <id>" looks whether it is still at its place, "media verify <file id>" reads it again.');
      return 0;
    }
    case 'show': { const x = item(); if (o.json) return json(x); shown(x); out(closing); return 0; }
    case 'new': {
      const x = m.create({ projectId: byName(h.projects(), o.project, 'project').id, kind: o.kind, name: o.name, ...(o.body === undefined ? {} : { brief: o.body }) });
      out(`Production ${short(x.id)} “${x.name}” is a draft (${x.kind}). ${isText(x) ? 'Write its text with "media text", or ask an agent with "media draft".' : 'Register a file of the project with "media register".'}`);
      return 0;
    }
    case 'edit': { const x = item(); const y = m.update(x.id, { ...(o.name === undefined ? {} : { name: o.name }), ...(o.body === undefined ? {} : { brief: o.body }) }, x.revision); out(y.revision === x.revision ? 'Nothing changed.' : `Saved “${y.name}”.`); return 0; }
    case 'text': {
      if ((o.body === undefined) === (o.file === undefined)) throw Error('Use: media text <id> --body TEXT | --file F');
      const x = item(); let body = o.body;
      if (o.file !== undefined) {
        const st = fs.statSync(o.file);
        if (!st.isFile() || st.size > MEDIA_TEXT_MAX) throw Error(`Choose a text file of at most ${MEDIA_TEXT_MAX / 1024} KB.`);
        try { body = new TextDecoder('utf-8', { fatal: true }).decode(fs.readFileSync(o.file)); } catch { throw Error('That file is not UTF-8 text.'); }
      }
      const y = m.update(x.id, { body }, x.revision);
      if (y.sha === null && y.revision !== x.revision) out(`The text of “${y.name}” is empty now, so there is nothing to send for review.${x.state !== y.state ? ' It is a draft again.' : ''}`);
      else out(y.revision === x.revision ? 'Nothing changed.' : `Saved the text of “${y.name}”. It is ${y.state === 'review' ? 'in review' : `a ${y.state}`}${x.state !== y.state ? ': a new text is a new thing to approve' : ''}. Hash of this text: ${y.sha}`);
      return 0;
    }
    case 'remove': {
      const x = item(), r = m.remove(x.id, x.revision);
      out(`Removed “${x.name}”${isText(x) ? ' and its text' : ''}. ${isText(x) ? '' : 'Its files were left where they are. '}${r.cancelled ? `${r.cancelled} task(s) writing a draft for it were cancelled.` : ''}`.trim());
      return 0;
    }
    case 'draft': {
      const x = item();
      if (!o.agent) throw Error('Use: media draft <id> --agent N [--body REQUEST]');
      const y = m.askDraft(x.id, { agentId: byName(h.agents(), o.agent, 'agent').id, ask: o.body ?? '' }, x.revision), g = y.handed;
      out(`Asked ${writer(y)} for a draft: task ${short(y.taskId)}. Its report is a proposal; the text does not change until you use it.`);
      const cut = [g.brief < g.briefOf && `the first ${g.brief} of ${g.briefOf} characters of the brief`, g.draft < g.draftOf && `the first ${g.draft} of ${g.draftOf} characters of the text so far`, g.notes < g.notesOf && `${g.notes} of ${g.notesOf} brand note(s)`].filter(Boolean);
      if (cut.length) out(`A task's goal holds only so much: the agent was handed ${cut.join(', ')}.`);
      return 0;
    }
    case 'use': {
      const x = item(), n = whole(o.revision, 'revision');
      if (n === undefined) throw Error('Use: media use <id> --revision N. N is the revision "media show" prints beside the proposal, so that you use the words you read and no others.');
      const y = m.useProposal(x.id, n);
      out(`The proposal by ${by(x)} that you read at revision ${n} is now the text of “${y.name}”. It is still a draft. It is now revision ${y.revision}. The text:`);
      quoted(y.body, '|');
      out(`  hash of this text: ${y.sha}`);
      return 0;
    }
    case 'drop': { const x = item(); if (!x.proposal) throw Error('No proposal waits here.'); m.dropProposal(x.id, x.revision); out('Proposal dropped.'); return 0; }
    case 'files': {
      const x = item(), r = m.candidates(x.id);
      if (o.json) return json(r);
      if (!r.files.length) out(r.leftOut || r.tooLarge ? 'No file in this project can be registered for this production as it is.' : 'No file in this project fits this production.');
      for (const f of r.files) out(`  ${f.rel}  ${f.type}, ${size(f.bytes)}`);
      // Counted by the harness and never listed: they are there, and they cannot be registered from where they are.
      if (r.leftOut) out(`${r.leftOut} file(s) of this kind have a name, or are in a folder with a name, that this app cannot use. Rename what has it, then look again.`);
      if (r.tooLarge) out(`${r.tooLarge} file(s) of this kind are too large to register. Make a smaller one.`);
      if (r.more) out('There is more in this project than was looked through or listed. A file that is not listed can still be registered by its path.');
      return 0;
    }
    case 'register': {
      const x = item();
      if (!o.path) throw Error('Use: media register <id> --path REL. REL is the path of a file inside the project, as "media files" lists it.');
      const y = await m.register(x.id, { path: o.path }, x.revision), g = y.registered, a = y.assets.find((k) => k.id === g.assetId);
      if (g.result === 'registered') out(`Registered ${a.path} as version ${a.version} (${short(a.id)}): ${a.type}, ${size(a.bytes)}, hash ${a.sha256}.${x.state === 'draft' ? '' : ' “' + y.name + '” is a draft again: a new file is a new thing to approve.'}`);
      else if (g.result === 'again') out(`These contents were registered before. They are the newest version again, as version ${a.version} (${short(a.id)}), and the record says they are at ${a.path}: hash ${a.sha256}.${x.state === 'draft' ? '' : ' “' + y.name + '” is a draft again: another file is the one to approve now.'}`);
      else out(`These contents are version ${a.version} already (${short(a.id)}). ${g.result === 'moved' ? `The record now says they are at ${a.path}.` : 'Nothing changed.'}`);
      return 0;
    }
    case 'submit': { const x = item(), y = await m.submit(x.id, seen('submit'), x.revision); out(`“${y.name}” is in review, for the ${isText(y) ? 'text' : 'file'} with hash ${y.sha}.`); return 0; }
    case 'approve': { const x = item(), y = await m.approve(x.id, seen('approve'), x.revision); out(`Approved “${y.name}” for exactly the ${isText(y) ? 'text' : 'file'} with hash ${y.approvedSha}. Nothing was published.`); return 0; }
    case 'back': { const x = item(); m.sendBack(x.id, o.note === undefined ? {} : { note: o.note }, x.revision); out(`“${x.name}” is a draft again. Its approval, if it had one, has ended.`); return 0; }
    case 'verify': {
      const r = await m.verify(file()), at = r.path;
      if (o.json) return json(r);
      if (r.state === 'same') out(`Read ${at} again: it is the file that was registered as version ${r.version}, hash ${r.sha256}.`);
      else if (r.state === 'missing') out(`There is no file at ${at} now. Version ${r.version} was registered with hash ${r.sha256}.`);
      else {
        // What is said to do is what the harness would take: see other() in media.js.
        const back = `Put the registered file back${r.full ? ': this production keeps no more versions.' : ', or register another one.'}`;
        const next = !r.found ? `What is there now is not a file this studio takes. ${back}` : `Hash now: ${r.found.sha256}. ` + (r.holds !== null ? `That is version ${r.holds}${r.canRegister ? '. Register it to make it the newest again.' : ', the newest, which is registered already.'}`
          : r.canRegister ? 'Register it to make it a new version.' : r.full ? back : `It is not a file this production takes. ${back}`);
        out(`Read ${at} again: it is NOT the file that was registered as version ${r.version}. Registered hash: ${r.sha256}. ${next}`);
      }
      return 0;
    }
    case 'attach': case 'detach': {
      const p = piece(sub), a = m.asset(file()), was = p.state === 'draft' ? '' : `, and “${p.title}” is a draft again: approve the piece with what goes with it`;
      if (sub === 'attach') await m.attach(p.id, a.id, { revision: p.revision }); else m.detach(p.id, a.id, { revision: p.revision });
      out(`${sub === 'attach' ? 'Attached' : 'Took off'} ${a.path}, version ${a.version}, ${sub === 'attach' ? 'to' : 'from'} “${p.title}”${was}.`);
      return 0;
    }
    case 'tools': {
      const r = m.tools();
      if (o.json) return json(r);
      out('Programs looked for by name on this computer. None was started, and nothing here uses them:');
      for (const x of r.programs) out(`  ${x.name.padEnd(8)} ${x.found ? 'found' : 'not found'}`);
      out('Making media:');
      for (const [what, x] of Object.entries(r.generation)) out(`  ${what.padEnd(8)} ${x.state.replace('_', ' ')}. It needs: ${x.needs}`);
      return 0;
    }
    default: throw Error('Use: media list|show|new|edit|remove|text|draft|use|drop|files|register|submit|approve|back|verify|attach|detach|tools (see help)');
  }
}

// What this app works with here, and what is missing for the rest (integrations.js).
function integrationsCommand(h, sub, o, out) {
  if (sub !== undefined) throw Error('Use: integrations [--json]');
  const list = register(h);
  if (o.json) { out(JSON.stringify(list, null, 2)); return 0; }
  let group = null;
  for (const x of list) {
    if (x.group !== group) out(`${x.group}:`);
    group = x.group;
    out(`  ${x.name.padEnd(34)} ${STATES[x.state]}`);
    out(`    ${visible(x.now)}`);
    if (x.blocker) out(`    Missing: ${visible(x.blocker)}`);
    if (x.where) out(`    In the app: ${x.where.label}`);
  }
  out('Worked out just now from this world’s records and this computer. Nothing was asked over the network.');
  return 0;
}

function ledgerCommand(h, sub = 'list', rest, o, out) {
  const l = h.ledger;
  const money = (n, cur) => `${n < 0 ? '-' : ''}${Math.floor(Math.abs(n) / 100)}.${String(Math.abs(n) % 100).padStart(2, '0')}${cur ? ' ' + cur : ''}`;
  const cents = (raw, name) => { const m = /^(\d{1,11})(?:\.(\d{1,2}))?$/.exec(String(raw ?? '')); if (!m) throw Error(`--${name} is an amount like 12.50.`); return Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0')); };
  const date = (raw, name) => { const at = parseDay(String(raw)); if (!Number.isFinite(at)) throw Error(`--${name} is a day of the calendar like 2027-03-31.`); return at; };
  const day = (at) => new Date(at).toISOString().slice(0, 10);
  const range = () => ({ ...(o.from === undefined ? {} : { from: date(o.from, 'from') }), ...(o.to === undefined ? {} : { to: date(o.to, 'to') }) });
  const refs = () => ({ ...(o.project === undefined ? {} : { projectId: o.project === 'none' ? null : byName(h.projects(), o.project, 'project').id }),
    ...(o.department === undefined ? {} : { departmentId: o.department === 'none' ? null : byName(h.departments(), o.department, 'department').id }),
    ...(o.agent === undefined ? {} : { agentId: o.agent === 'none' ? null : byName(h.agents(), o.agent, 'agent').id }) });
  const fields = () => ({ ...(o.amount === undefined ? {} : { amount: cents(o.amount, 'amount') }), ...(o.currency === undefined ? {} : { currency: o.currency }), ...(o.category === undefined ? {} : { category: o.category }),
    ...(o.note === undefined ? {} : { memo: o.note }), ...refs() });
  const pick = (prefix, table, what) => {
    const ids = typeof prefix === 'string' && /^[0-9a-f-]{4,36}$/.test(prefix) ? h.all(`SELECT id, revision FROM ${table} WHERE id LIKE ?`, prefix + '%') : [];
    if (ids.length !== 1) throw Error(ids.length ? `"${prefix}" matches more than one ${what}; give more of its id.` : `No ${what} with id ${prefix || '(none)'}.`);
    return ids[0];
  };
  const row = (e) => `${short(e.id)}  ${day(e.day)}  ${e.kind.padEnd(7)} ${money(e.amount, e.currency).padStart(16)}  ${e.category || '-'}${e.memo ? '  ' + e.memo : ''}${[e.projectName, e.departmentName, e.agentName].filter(Boolean).length ? '  [' + [e.projectName, e.departmentName, e.agentName].filter(Boolean).join(', ') + ']' : ''}`;
  switch (sub) {
    case 'list': {
      const r = l.list({ ...range(), ...(o.kind === undefined ? {} : { kind: o.kind }) });
      if (o.json) { out(JSON.stringify(r, null, 2)); return 0; }
      out(`Entries from ${day(r.from)} to ${day(r.to)}`);
      if (!r.entries.length) out('None.');
      for (const e of r.entries) out(row(e));
      if (r.total > r.entries.length) out(`${r.total - r.entries.length} more not shown.`);
      return 0;
    }
    case 'add': { const e = l.add({ kind: o.kind, ...fields(), ...(o.day === undefined ? {} : { day: date(o.day, 'day') }) }); out(`Recorded ${row(e)}`); out('This is your own record. Nothing was paid or charged.'); return 0; }
    case 'edit': { const x = pick(rest[0], 'ledger_entries', 'entry'); const e = l.update(x.id, { ...fields(), ...(o.day === undefined ? {} : { day: date(o.day, 'day') }) }, x.revision); out(e.revision === x.revision ? 'Nothing changed.' : `Now ${row(e)}`); return 0; }
    case 'remove': { const x = pick(rest[0], 'ledger_entries', 'entry'); l.remove(x.id, x.revision); out('Entry removed.'); return 0; }
    case 'summary': {
      const s = l.summary(range());
      if (o.json) { out(JSON.stringify(s, null, 2)); return 0; }
      out(`From ${day(s.from)} to ${day(s.to)}. Currencies are never added together.`);
      if (!s.totals.length) out('No entries.');
      for (const t of s.totals) out(`${t.currency}: revenue ${money(t.revenue)}, expenses ${money(t.expense)}, net ${money(t.net)} (${t.entries} entr${t.entries === 1 ? 'y' : 'ies'})`);
      for (const [title, list] of [['By category', s.byCategory], ['By project', s.byProject], ['By department', s.byDepartment], ['By agent', s.byAgent]]) {
        if (!list.length) continue;
        out(title + ':');
        for (const x of list) out(`  ${String(x.name).padEnd(24)} ${x.currency}  revenue ${money(x.revenue)}  expenses ${money(x.expense)}`);
      }
      return 0;
    }
    case 'recurring': {
      const list = l.recurring();
      if (!list.length) out('No recurring items.');
      for (const r of list) out(`${short(r.id)}  ${r.kind.padEnd(7)} ${money(r.amount, r.currency).padStart(16)}  every ${r.every}  ${r.endedAt ? 'ended' : 'next ' + day(r.nextDay) + (r.due ? ' (due: ledger post ' + short(r.id) + ')' : '')}  ${r.category || '-'}${r.memo ? '  ' + r.memo : ''}`);
      out('A recurring item is never recorded by itself: post each occurrence when it is due.');
      return 0;
    }
    case 'repeat': { const r = l.addRecurring({ kind: o.kind, ...fields(), every: o.every, ...(o.day === undefined ? {} : { nextDay: date(o.day, 'day') }) }); out(`Recurring item ${short(r.id)}: ${r.kind} ${money(r.amount, r.currency)} every ${r.every}, next ${day(r.nextDay)}. Nothing was recorded yet.`); return 0; }
    case 'post': { const x = pick(rest[0], 'ledger_recurring', 'recurring item'); const r = l.post(x.id, x.revision); out(`Recorded ${row(r.entry)}`); out(`Next occurrence: ${day(r.recurring.nextDay)}.`); return 0; }
    case 'end': { const x = pick(rest[0], 'ledger_recurring', 'recurring item'); l.endRecurring(x.id, x.revision); out('Recurring item ended. Its recorded entries are kept.'); return 0; }
    case 'price': {
      const have = l.prices().find((p) => p.provider === o.provider && p.model === o.model);
      const p = l.setPrice({ provider: o.provider, model: o.model, inputPerMillion: cents(o['in-price'], 'in-price'), outputPerMillion: cents(o['out-price'], 'out-price'), currency: o.currency }, have ? have.revision : null);
      out(`Your price for ${p.provider} ${p.model}: ${money(p.inputPerMillion)} in, ${money(p.outputPerMillion)} out, ${p.currency} per million tokens.`); return 0;
    }
    case 'unprice': { const have = l.prices().find((p) => p.provider === o.provider && p.model === o.model); if (!have) throw Error('No price for that model.'); l.removePrice(have.provider, have.model, have.revision); out('Price removed.'); return 0; }
    case 'costs': {
      const c = l.modelCosts(range());
      if (o.json) { out(JSON.stringify(c, null, 2)); return 0; }
      out(`Model calls recorded from ${day(c.from)} to ${day(c.to)}, counted by UTC day`);
      if (!c.models.length) out('None.');
      for (const m of c.models) out(`  ${(m.provider + ' ' + m.model).padEnd(34)} ${String(m.calls).padStart(5)} call(s)  ${m.tokensIn} in / ${m.tokensOut} out${m.tokensEstimated ? ' (partly estimated)' : ''}  ${m.priced ? '~' + money(m.cost, m.currency) : 'no price written'}`);
      for (const t of c.totals) out(`Estimated: ~${money(t.cost, t.currency)}`);
      if (c.unpriced) out(`${c.unpriced} model(s) have no price and are in no total.`);
      out(c.note); return 0;
    }
    default: throw Error('Use: ledger list|add|edit|remove|summary|recurring|repeat|post|end|price|unprice|costs (see help)');
  }
}
async function modelsCommand(h, sub = 'show', rest, o, out) {
  const m = h.models;
  const who = () => byName(h.agents(), rest[0], 'agent').id;
  const line = (p, i) => `  ${i === 0 ? 'uses    ' : `then ${i}  `} ${p.label} ${p.place}${p.scripted ? ' (scripted, not AI)' : ''}${p.problem ? `  REFUSED: ${p.problem}` : ''}${p.health ? `  · ${p.health.ok === true ? 'reachable' : p.health.ok === false ? 'NOT reachable' : 'not asked'}: ${p.health.message}` : ''}`;
  const show = (r) => { out(`${r.name}`); [r.primary, ...r.fallbacks].forEach((p, i) => out(line(p, i))); };
  switch (sub) {
    case 'show': { const list = rest[0] ? [m.route(who())] : m.routes(); if (!list.length) out('No agents.'); for (const r of list) show(r); out('A fallback is used only when the model before it cannot be reached. The record says which model answered.'); return 0; }
    case 'fallback': { const id = who(), r = m.route(id); const next = m.setFallbacks(id, [...m.fallbacks(id), providerFrom(o, h)], r.revision, { allowOffDevice: !!o['allow-off-device'] }); out(`${next.name} now falls back to ${next.fallbacks.length} model(s).`); return 0; }
    case 'unfallback': { const id = who(), r = m.route(id), cur = m.fallbacks(id); if (!cur.length) throw Error(`${r.name} has no fallback to remove.`); const next = m.setFallbacks(id, cur.slice(0, -1), r.revision, { allowOffDevice: true }); out(`${next.name} now falls back to ${next.fallbacks.length} model(s).`); return 0; }
    case 'check': { const r = await m.check(who(), { env: process.env }); show(r); out('A check asks a provider which models it has. No prompt and no task text is sent.'); return 0; }
    default: throw Error('Use: models [show <agent>] | models fallback|unfallback|check <agent> (see help)');
  }
}

// The Planning Room: an objective broken into steps that become real tasks in order.
function planCommand(h, sub = 'list', rest, o, out) {
  const pl = h.planning;
  const pick = (prefix) => {
    const hits = pl.list().filter(p => prefix && p.id.startsWith(prefix));
    if (hits.length !== 1) throw Error(hits.length ? `"${prefix}" matches ${hits.length} plans; give more of the id.` : `No plan "${prefix || ''}".`);
    return pl.get(hits[0].id);
  };
  const count = (n) => (n == null ? '-' : String(n));
  const show = (p) => {
    out(`${short(p.id)}  ${p.status.padEnd(7)} ${p.done} of ${p.steps.length} step(s) done  ${p.projectName}  ${p.title}`);
    out(`Objective: ${p.objective}`);
    if (p.risks) out(`Risks: ${p.risks}`);
    out(`Tokens: estimate ${count(p.totals.estimateTokens)}, recorded ${p.totals.actualTokens}${p.totals.estimated ? ' (partly estimated)' : ''}, budget ${count(p.budgetTokens)}. An estimate is a figure someone wrote; recorded use is the tasks' own.`);
    for (const s of p.steps) out(`  ${s.seq}. ${s.state.padEnd(10)} ${((s.agentName ?? '(agent)') + (s.scripted ? ' (scripted, not AI)' : '')).padEnd(12)} ${s.title}${s.after.length ? `  (after ${s.after.join(', ')})` : ''}  est ${count(s.estimateTokens)} / used ${count(s.actualTokens)}${s.attempts > 1 ? ` over ${s.attempts} tries` : ''}${s.heldBy ? `  HELD: ${s.heldBy}` : ''}${s.error ? `  ${s.error}` : ''}`);
    if (p.proposal) out(`Proposal by ${p.proposal.agentName}${p.proposal.scripted ? ' (scripted, not AI)' : ''}: ${p.proposal.steps ? `${p.proposal.steps.length} step(s), not used until you accept it (plan accept)` : p.proposal.problem ?? p.proposal.status}`);
  };
  switch (sub) {
    case 'list': { const list = pl.list(); if (!list.length) out('No plans.'); for (const p of list) out(`${short(p.id)}  ${p.status.padEnd(7)} ${p.done} of ${p.steps} step(s) done  ${p.projectName}  ${p.title}`); return 0; }
    case 'show': { const p = pick(rest[0]); if (o.json) out(JSON.stringify(p, null, 2)); else show(p); return 0; }
    case 'new': { const p = pl.create({ projectId: byName(h.projects(), o.project, 'project').id, title: o.title, objective: o.body, ...(o['max-tokens'] === undefined ? {} : { budgetTokens: whole(o['max-tokens'], 'max-tokens') }) }); out(`Saved ${short(p.id)}  "${p.title}" as a draft.`); return 0; }
    case 'step': {
      const p = pick(rest[0]);
      const after = o.after === undefined || o.after === '' ? [] : String(o.after).split(',').map(x => (/^\s*\d{1,3}\s*$/.test(x) ? Number(x) : NaN));
      const next = pl.addStep(p.id, { title: o.title, goal: o.goal, agentId: byName(h.agents(), o.agent, 'agent').id, after, ...(o['max-tokens'] === undefined ? {} : { estimateTokens: whole(o['max-tokens'], 'max-tokens') }) }, p.revision);
      out(`Step ${next.steps.length} added to "${next.title}".`); return 0;
    }
    case 'unstep': { const p = pick(rest[0]); const next = pl.removeLastStep(p.id, p.revision); out(`"${next.title}" has ${next.steps.length} step(s).`); return 0; }
    case 'propose': { const p = pick(rest[0]); const next = pl.propose(p.id, byName(h.agents(), o.agent, 'agent').id, p.revision); out(`Queued ${next.proposal.taskId}  a breakdown asked of ${next.proposal.agentName}${next.proposal.scripted ? ' (scripted, not AI)' : ''}. Then: run, plan show, plan accept.`); return 0; }
    case 'accept': { const p = pick(rest[0]); const next = pl.accept(p.id, p.revision); out(`"${next.title}" now has ${next.steps.length} step(s). Nothing has started.`); return 0; }
    case 'start': { const p = pick(rest[0]); const next = pl.start(p.id, p.revision); out(`"${next.title}" is ${next.status}. ${next.steps.filter(s => s.taskId).length} of ${next.steps.length} step(s) have a task. Then: run.`); return 0; }
    case 'stop': { const p = pick(rest[0]); pl.stop(p.id, p.revision); out('Stopped. No further step will be dispatched; tasks already made go on.'); return 0; }
    case 'go': { const p = pick(rest[0]); const next = pl.go(p.id, p.revision); out(`${next.dispatched} step(s) dispatched.`); return 0; }
    case 'retry': { const p = pick(rest[0]); const next = pl.retry(p.id, whole(rest[1], 'step'), p.revision); out(`Step ${rest[1]} has a new task. Then: run.`); void next; return 0; }
    default: throw Error('Use: plan list|show|new|step|unstep|propose|accept|start|stop|go|retry (see help)');
  }
}

// The Knowledge Library: documents on shelves (memory layers) and what each task was given.
function libraryCommand(h, sub = 'list', rest, o, out) {
  const l = h.library;
  const owner = (layer) => {
    if (layer === 'colony' || layer === undefined) return null;
    const list = { agent: h.agents(), department: h.departments(), project: h.projects() }[layer];
    if (!list) throw Error('--layer is agent, department, project or colony.');
    return byName(list, o.owner, layer).id;
  };
  const pick = (prefix) => {
    const ids = typeof prefix === 'string' && /^[0-9a-f-]{4,36}$/.test(prefix) ? h.all('SELECT id FROM library_documents WHERE id LIKE ?', prefix + '%') : [];
    if (ids.length !== 1) throw Error(ids.length ? `"${prefix}" matches more than one document; give more of its id.` : `No document with id ${prefix || '(none)'}.`);
    return ids[0].id;
  };
  const text = () => {
    if (fs.statSync(o.file).size > INGEST_MAX) throw Error(`A document may be at most ${INGEST_MAX / 1024} KB.`);
    return fs.readFileSync(o.file, 'utf8');
  };
  const row = (d) => `${short(d.id)}  ${d.kind.padEnd(10)} ${(d.scope === 'colony' ? 'organization' : `${d.scope} ${d.ownerName ?? '(removed)'}`).padEnd(22)} r${d.revision}  ${d.parts} part(s)  given ${d.retrievals} time(s)  ${d.name}`;
  const use = (u) => `${new Date(u.at).toISOString().slice(0, 16).replace('T', ' ')}  ${u.via === 'context' ? 'at the start' : u.via === 'summary' ? 'to summarize' : 'by recall  '}  ${u.agent ?? '(agent)'} · ${u.task ?? '(task)'}  ←  ${u.state === 'gone' ? 'a memory deleted since' : `“${u.title}” v${u.version}`}${u.documentId ? ` of ${u.document ? `${u.kind} “${u.document}”` : 'a document removed since'} r${u.revision}` : ''}${u.state === 'changed' ? ' (reworded since)' : ''}`;
  switch (sub) {
    case 'list': {
      const r = l.list({ scope: o.layer ?? null, ownerId: o.layer && o.owner ? owner(o.layer) : null, kind: o.kind ?? null });
      if (!r.documents.length) out('No documents.');
      for (const d of r.documents) out(row(d));
      if (r.loose) out(`${r.loose} part(s) taken in before the library have no document record: library adopt`);
      out('A document is quoted data for the agents who may read its shelf. It grants nothing.');
      return 0;
    }
    case 'show': {
      const d = l.get(pick(rest[0]));
      if (o.revision !== undefined) { const w = l.wording(d.id, whole(o.revision, 'revision')); out(`${w.name} · revision ${w.revision}\n\n${w.body}`); return 0; }
      out(row(d)); out(`sha256 ${d.sha256} · ${d.bytes} bytes`);
      for (const v of d.revisions) out(`  earlier r${v.revision}: ${v.name} · ${v.bytes} bytes · ${new Date(v.at).toISOString().slice(0, 10)}`);
      out('\n' + d.body);
      return 0;
    }
    case 'add': {
      if (!o.file) throw Error('Use: library add --file F --layer L [--owner N] [--kind K] [--title T]');
      const d = l.add({ scope: o.layer, ownerId: owner(o.layer), name: o.title ?? path.basename(o.file), kind: o.kind ?? 'reference', text: text() });
      out(`Filed ${short(d.id)}  "${d.name}" as ${d.parts} part(s)${d.redacted ? ', secrets masked' : ''}.`); return 0;
    }
    case 'revise': {
      const d = l.revise(pick(rest[0]), { ...(o.file === undefined ? {} : { text: text() }), ...(o.title === undefined ? {} : { name: o.title }), ...(o.kind === undefined ? {} : { kind: o.kind }) });
      out(`${short(d.id)}  "${d.name}" is at revision ${d.revision}, ${d.parts} part(s).`); return 0;
    }
    case 'remove': { const r = l.remove(pick(rest[0])); out(`Removed, with ${r.parts} part(s).`); return 0; }
    case 'adopt': { const r = l.adopt(); out(`Filed ${r.filed} document(s)${r.left ? `, left ${r.left} as they are` : ''}.`); return 0; }
    case 'cited': {
      const found = typeof rest[0] === 'string' && /^[0-9a-f-]{4,36}$/.test(rest[0]) ? h.all('SELECT id FROM tasks WHERE id LIKE ?', rest[0] + '%') : [];
      if (found.length !== 1) throw Error(found.length ? `"${rest[0]}" matches more than one task; give more of its id.` : `No task with id ${rest[0] || '(none)'}. Use: library cited <task id>`);
      const list = l.cited(found[0].id);
      if (!list.length) out('This task was given no memory.');
      for (const u of list) out(use(u));
      return 0;
    }
    case 'recent': { const list = l.recent(20); if (!list.length) out('No memory was given to a task yet.'); for (const u of list) out(use(u)); return 0; }
    default: throw Error('Use: library list|show|add|revise|remove|adopt|cited|recent (see help)');
  }
}

// Personnel files. Experience is counted from finished, approved and checked work; a rank is only a name.
function hrCommand(h, sub = 'ranks', rest, o, out) {
  const p = h.personnel;
  const who = () => byName(h.all('SELECT id, name FROM agents ORDER BY created_at'), rest[0], 'agent').id;
  const show = (f) => {
    out(`${f.name} · ${f.title || f.profession} · ${f.rank.name}${f.onStaff ? '' : ' · former staff'}`);
    out(`Experience ${f.xp.total} from verified work: ${Object.entries(f.xp.count).map(([k, n]) => `${k} ${n}`).join(', ')}`);
    if (f.xp.scriptedTasks) out(`${f.xp.scriptedTasks} scripted (not AI) task(s) earn no experience.`);
    out(f.next ? `Supports ${f.eligible.name}; ${f.next.name} needs ${f.next.short} more.` : `Supports ${f.eligible.name}, the top of the ladder.`);
    for (const r of f.reviews.slice(0, 10)) out(`  ${new Date(r.at).toISOString().slice(0, 10)} ${r.rating}${r.note ? ': ' + r.note : ''}`);
    out(`Autonomy level ${f.autonomy.level}: ${f.autonomy.name}. ${f.autonomy.allows}${f.autonomy.suspended ? ' SUSPENDED.' : ''}`);
    out('A title and a rank are names on this file. They change no tool, approval, budget or permission.');
  };
  switch (sub) {
    case 'ranks': { const l = p.ladder(); for (const r of l.ranks) out(`${r.index}  ${r.name.padEnd(20)} ${r.needs}`); out('Points: ' + Object.entries(l.points).map(([k, n]) => `${k} ${n}`).join(', ')); return 0; }
    case 'file': { const f = p.file(who()); if (o.json) out(JSON.stringify(f, null, 2)); else show(f); return 0; }
    case 'title': { const id = who(); show(p.setTitle(id, o.title ?? '', p.file(id).revision)); return 0; }
    case 'review': { const id = who(); show(p.review(id, { rating: rest[1], note: o.message, ...(o.task ? { taskId: o.task } : {}) })); return 0; }
    case 'rank': { const id = who(); show(p.setRank(id, /^\d$/.test(rest[1] ?? '') ? Number(rest[1]) : -1, p.file(id).revision)); return 0; }
    case 'levels': { for (const l of h.autonomy.ladder()) out(`${l.level}  ${l.name}. ${l.allows}`); return 0; }
    case 'level': { const id = who(); h.autonomy.set(id, /^\d$/.test(rest[1] ?? '') ? Number(rest[1]) : -1, p.file(id).revision); show(p.file(id)); return 0; }
    case 'suspend': case 'reinstate': { const id = who(); h.autonomy.suspend(id, p.file(id).revision, sub === 'suspend'); show(p.file(id)); return 0; }
    default: throw Error('Use: hr file|ranks|title|review|rank|levels|level|suspend|reinstate (see help)');
  }
}

// The organization this world runs as: its profile and what it has written down about itself.
function orgCommand(h, sub = 'show', rest, o, out) {
  const g = h.org;
  const json = (label) => { if (o.input === undefined) return undefined; try { return JSON.parse(o.input); } catch { throw Error(`--input is ${label} written as JSON.`); } };
  const pick = (id) => {
    const hits = [...g.records(), ...g.records({ archived: true })].filter(r => id && r.id.startsWith(id));
    if (hits.length !== 1) throw Error(hits.length ? `"${id}" matches ${hits.length} records; give more of the id.` : `No organization record "${id || ''}".`);
    return hits[0];
  };
  const row = (r) => `${short(r.id)}  ${r.kind.padEnd(9)} ${r.title}${Object.keys(r.data).length ? '  ' + JSON.stringify(r.data) : ''}${r.status === 'archived' ? '  (archived)' : ''}`;
  switch (sub) {
    case 'show': {
      const v = g.view();
      if (o.json) { out(JSON.stringify({ ...v, records: g.records() }, null, 2)); return 0; }
      if (!v.founded) { out('This world has no organization yet. Use: org found --name N'); return 0; }
      out(`${v.name}${v.identity.tagline ? ' — ' + v.identity.tagline : ''}`);
      out(`Organization ${v.id} (revision ${v.revision})`);
      if (v.mission) out(`Mission: ${v.mission}`);
      out(`${v.counts.agents} agent(s), ${v.counts.departments} department(s), ${v.counts.projects} project(s)`);
      out('Records: ' + Object.entries(v.counts.records).map(([k, n]) => `${k} ${n}`).join(', '));
      return 0;
    }
    case 'found': { const v = g.found({ name: o.name, mission: o.body, ...(o.input === undefined ? {} : { identity: json('the identity') }) }); out(`Founded ${v.name} (${v.id}).`); return 0; }
    case 'set': {
      const v = g.update({ ...(o.name === undefined ? {} : { name: o.name }), ...(o.body === undefined ? {} : { mission: o.body }), ...(o.input === undefined ? {} : { identity: json('the identity') }) }, g.view().revision);
      out(`Saved ${v.name} (revision ${v.revision}).`); return 0;
    }
    case 'add': {
      const r = g.addRecord({ kind: rest[0], title: o.title, body: o.body, data: json('the record data'),
        departmentId: o.department ? byName(h.departments(), o.department, 'department').id : null, projectId: o.project ? byName(h.projects(), o.project, 'project').id : null });
      out(`Saved ${short(r.id)}  ${r.kind} "${r.title}".`); return 0;
    }
    case 'list': { const list = g.records({ kind: rest[0] ?? null, archived: !!o.none }); if (!list.length) out('No records.'); for (const r of list) out(row(r)); return 0; }
    case 'edit': {
      const cur = pick(rest[0]);
      const r = g.updateRecord(cur.id, { ...(o.title === undefined ? {} : { title: o.title }), ...(o.body === undefined ? {} : { body: o.body }), ...(o.input === undefined ? {} : { data: json('the record data') }) }, cur.revision);
      out(`Saved ${short(r.id)} (revision ${r.revision}).`); return 0;
    }
    case 'archive': case 'restore': { const cur = pick(rest[0]); const r = g.archiveRecord(cur.id, cur.revision, sub === 'archive'); out(`${short(r.id)} is ${r.status}.`); return 0; }
    default: throw Error('Use: org show|found|set|add|list|edit|archive|restore (see help)');
  }
}

async function repoCommand(h, sub, rest, o, print) {
  const p = byName(h.projects(), rest[0], 'project'), d = h.dev, out = (l) => print(visible(l)); // paths, subjects and changed lines are the project's
  const left = (x) => { if (x.tooBig.length) out(leftOut(x.tooBig)); };
  switch (sub) {
    case 'status': {
      const s = d.status(p.id);
      if (!s.available) { out('Git is not installed (or not on PATH).'); return 1; }
      if (!s.repo) { out(`${p.name} has no repository. Start one with: repo init ${p.name}`); return 0; }
      out(`${p.name}: branch ${s.branch || '?'}, ${s.commits} commit(s) since it started${s.source ? `, imported from ${s.source}` : ''}`);
      out(!s.changes.length ? (s.nested.length ? 'No other uncommitted changes.' : s.tooBig.length ? 'No uncommitted changes that a commit would take.' : 'No uncommitted changes.') : s.changes.map(c => `  ${c.code.padEnd(2)} ${c.path}`).join('\n') + (s.more ? `\n  [${s.more} more]` : ''));
      for (const f of s.nested) out(`${f}: nested repository, contents not checked`);
      left(s);
      return 0;
    }
    case 'init': { d.init(p.id); out(`Started a repository in ${p.workspace}`); return 0; }
    case 'import': {
      if (!o.from) throw Error('Use: repo import <project> --from <repository folder>');
      const s = await d.importRepo(p.id, path.resolve(o.from));
      out(`Copied ${s.source} into ${p.name} (branch ${s.branch}). The copy has no remote; the original is untouched.`);
      if (s.pointers) out(`${s.pointers} Git LFS file(s) were left as pointer files: the app runs no Git filters.`);
      return 0;
    }
    case 'diff': { const x = d.diff(p.id, { file: o.file ?? null }); left(x); out(x.empty ? (x.tooBig.length ? 'Nothing else changed against the last commit.' : 'No changes against the last commit.') : `${x.stat}\n\n${x.text}`); return 0; }
    case 'log': { const list = d.log(p.id); if (!list.length) out('No commits yet.'); for (const c of list) out(`${c.short} ${new Date(c.at).toISOString().slice(0, 10)} ${c.author}: ${c.subject}`); return 0; }
    case 'commit': {
      if (!o.message) throw Error('Use: repo commit <project> --message M');
      const c = d.commit(p.id, o.message, { by: 'user' });
      out(`Committed ${c.short}: ${c.message} (${c.files} file${c.files === 1 ? '' : 's'}).`);
      left(c);
      return 0;
    }
    case 'patch': {
      if (!o.out) throw Error('Use: repo patch <project> --out <file>');
      const x = d.patch(p.id);
      try { fs.writeFileSync(o.out, x.text, { flag: 'wx' }); }
      catch (e) { if (e.code === 'EEXIST') throw Error(`${o.out} already exists; choose a new file name.`); throw e; }
      out(`Wrote ${x.commits} commit(s) to ${o.out}${x.uncommitted ? ' (uncommitted changes are not in it)' : ''}. Apply it in your own checkout with: git am ${o.out}`);
      return 0;
    }
    default: throw Error('Use: repo status|init|import|diff|log|commit|patch <project>');
  }
}

// check list|add|remove|run|runs <project> [name]
async function checkCommand(h, sub, rest, o, out) {
  const p = byName(h.projects(), rest[0], 'project'), d = h.dev;
  const named = () => {
    const c = d.byName(p.id, rest[1] ?? '');
    if (!c) throw Error(`${p.name} has no check named "${rest[1] ?? ''}". Its checks: ${d.checks({ projectId: p.id }).map(x => x.name).join(', ') || 'none yet'}.`);
    return c;
  };
  switch (sub) {
    case 'list': {
      const list = d.checks({ projectId: p.id });
      if (!list.length) out('No checks yet.');
      for (const c of list) out(`${c.name.padEnd(12)} ${c.command}  ·  ${c.ask ? 'asks you first' : 'runs without asking'}, ${c.timeoutSeconds} s${c.resolved ? '' : '  (program not found on PATH)'}${c.lastRun ? `  ·  last ${c.lastRun.status}` : ''}`);
      return 0;
    }
    case 'add': {
      const c = d.saveCheck(null, { projectId: p.id, name: rest[1], program: o.program, args: o.arg ?? [], ask: !o['no-ask'],
        ...(o.timeout === undefined ? {} : { timeoutSeconds: whole(o.timeout, 'timeout') }) });
      out(`Added check "${c.name}": ${c.command}${c.resolved ? '' : ' (warning: the program is not on PATH)'}. It runs as you, in the project folder, not in a sandbox.`);
      return 0;
    }
    case 'remove': { const c = named(); d.removeCheck(c.id); out(`Removed check "${c.name}".`); return 0; }
    case 'run': {
      const c = named();
      out(`Running ${c.command} in ${p.workspace}`);
      const r = await d.startCheck(c.id, { by: 'user' }).done;
      out(`${r.status}${r.exitCode != null ? ` (exit ${r.exitCode})` : ''}\n${r.output}`);
      return r.status === 'passed' ? 0 : 1;
    }
    case 'runs': {
      const c = rest[1] ? named() : null;
      for (const r of d.checkRuns({ projectId: p.id, checkId: c?.id ?? null })) out(`${short(r.id)}  ${new Date(r.startedAt).toISOString().slice(0, 16).replace('T', ' ')}  ${r.name.padEnd(12)} ${r.status}${r.exitCode != null ? ` (exit ${r.exitCode})` : ''} [${r.by}]`);
      return 0;
    }
    default: throw Error('Use: check list|add|remove|run|runs <project> [name]');
  }
}

const EVENTS = { task: 'task.done', file: 'file.changed', commit: 'repo.commit', webhook: 'webhook' };
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
// --weekly mon@09:00 and --monthly 1@09:00 are two short ways to write a cron schedule.
function cronOf(o) {
  const parts = (raw, day) => new RegExp(`^(${day})@([01]\\d|2[0-3]):([0-5]\\d)$`, 'i').exec(raw);
  if (o.weekly !== undefined) {
    const m = parts(o.weekly, DAYS.join('|'));
    if (!m) throw Error(`--weekly takes a day and a time on the 24-hour clock, as in mon@09:00. The days are ${DAYS.join(', ')}.`);
    return `${Number(m[3])} ${Number(m[2])} * * ${DAYS.indexOf(m[1].toLowerCase())}`;
  }
  const m = parts(o.monthly, '[1-9]|[12]\\d|3[01]');
  if (!m) throw Error('--monthly takes a day of the month and a time on the 24-hour clock, as in 1@09:00.');
  return `${Number(m[3])} ${Number(m[2])} ${m[1]} * *`;
}

// workflow list|templates|show|runs|status|new|import|export|start|approve|deny|cancel|on|off|delete|schedule|trigger|hook
function workflowCommand(h, sub, rest, o, out) {
  const a = h.automation;
  const named = (name) => byName(a.list(), name, 'workflow');
  const runIds = (prefix) => (typeof prefix === 'string' && /^[0-9a-f-]{4,36}$/.test(prefix) ? h.all('SELECT id FROM workflow_runs WHERE id LIKE ?', prefix + '%') : []);
  const run = (prefix) => {
    const ids = runIds(prefix);
    if (ids.length !== 1) throw Error(ids.length ? `"${prefix}" matches more than one run; give more of its id.` : `No workflow run with id ${prefix || '(none)'}.`);
    return ids[0].id;
  };
  const when = (ms) => (ms ? new Date(ms).toISOString().slice(0, 16).replace('T', ' ') : '—');
  // The path is the owner's own words, but an imported workflow or a plugin's template brings one too.
  const event = (x) => (x.on === 'file.changed' ? `when a file changes ${x.path === '.' ? 'in the project folder' : `at ${visible(x.path)}`}`
    : x.on === 'repo.commit' ? 'when the project repository has a new commit' : x.on === 'webhook' ? 'when a call comes in' : 'when a task finishes');
  const how = (w) => [w.schedule ? (w.schedule.every ? `every ${w.schedule.every} min` : w.schedule.cron ? `cron ${w.schedule.cron}` : `daily ${w.schedule.daily}`) : null, w.trigger ? event(w.trigger) : null].filter(Boolean).join(', ') || 'by hand';
  // For a workflow that waits for a file, a commit or a call: when it last looked, how it stands and
  // what is in the way. A call is not looked for, so there is no last look to tell.
  const watched = (w) => {
    const x = a.watch(w.id);
    if (!x.kind) return [];
    return [[x.kind === 'webhook' ? null : `last look ${x.lastLook ? `${when(x.lastLook)} UTC` : 'never'}`, x.words === x.problem ? null : x.words, x.problem ? `problem: ${x.problem}` : null].filter(Boolean).join(' · ')];
  };
  switch (sub) {
    case 'list': {
      const list = a.list();
      if (!list.length) out('No workflows. Start from one: workflow templates');
      for (const w of list) {
        out(`${w.name.padEnd(22)} ${(w.enabled ? 'on' : 'off').padEnd(4)} ${w.steps.length} steps · ${how(w)} · ${w.projectName ?? '?'} · last run ${w.lastRun ? w.lastRun.status : 'never'}`);
        for (const l of watched(w)) out(`  ${l}`);
      }
      return 0;
    }
    case 'templates': { for (const t of a.templates()) out(`${t.id.padEnd(16)} ${t.name}: ${t.description}`); return 0; }
    case 'show': { out(JSON.stringify(a.get(named(rest[0]).id), null, 2)); return 0; }
    case 'runs': {
      const list = a.runs({ workflowId: rest[0] ? named(rest[0]).id : null, limit: 30 });
      if (!list.length) out('No runs yet.');
      for (const x of list) out(`${short(x.id)}  ${x.workflow.padEnd(20)} ${x.status.padEnd(9)} ${x.trigger.padEnd(8)} ${when(x.startedAt)}${x.error ? '  — ' + x.error : ''}`);
      return 0;
    }
    case 'status': {
      const standing = (w) => { out(`  starts ${how(w)}${w.enabled ? '' : ', once you turn it on'}`); for (const l of watched(w)) out(`  ${l}`); };
      // A workflow that never ran has no run to ask about, so its name will do.
      const own = runIds(rest[0]).length ? null : a.list().find((w) => w.name.toLowerCase() === String(rest[0] ?? '').toLowerCase());
      if (own) { out(`${own.name} · ${own.enabled ? 'on' : 'off'} · last run ${own.lastRun ? own.lastRun.status : 'never'}`); standing(own); return 0; }
      const x = a.run(run(rest[0]));
      out(`${x.workflow} · ${x.status} (${x.trigger}, started ${when(x.startedAt)})${x.error ? '\n' + x.error : ''}`);
      standing(a.get(x.workflowId));
      for (const s of x.steps) out(`  ${s.id.padEnd(14)} ${s.kind.padEnd(9)} ${s.status.padEnd(9)}${s.attempt > 1 ? ` try ${s.attempt}` : ''}${s.error ? '  — ' + s.error : ''}`);
      return 0;
    }
    case 'new': {
      if (!o.template) throw Error('Use: workflow new --template T --project N --agent N [--name N]');
      const w = a.fromTemplate({ templateId: o.template, projectId: byName(h.projects(), o.project, 'project').id, agentId: byName(h.agents(), o.agent, 'agent').id, ...(o.name ? { name: o.name } : {}) });
      out(`Created “${w.name}” (${w.steps.length} steps, ${w.enabled ? 'on' : 'off until you turn it on: workflow on'}).`);
      return 0;
    }
    case 'import': {
      if (!o.file) throw Error('Use: workflow import --file F --project N');
      if (fs.statSync(o.file).size > 1024 * 1024) throw Error('That file is too large to be a workflow.');
      let data;
      try { data = JSON.parse(fs.readFileSync(o.file, 'utf8')); } catch { throw Error('That file is not a LIMINAL OS workflow.'); }
      const w = a.import(data, { projectId: byName(h.projects(), o.project, 'project').id });
      out(`Imported “${w.name}”${w.enabled ? '' : ' (off until you turn it on)'}.`);
      return 0;
    }
    case 'export': {
      if (!o.out) throw Error('Use: workflow export <name> --out F');
      const data = a.export(named(rest[0]).id);
      try { fs.writeFileSync(o.out, JSON.stringify(data, null, 2), { encoding: 'utf8', flag: 'wx', mode: 0o600 }); }
      catch (e) { if (e.code === 'EEXIST') throw Error(`${o.out} already exists; choose a new file name.`); throw e; }
      out(`Exported “${data.name}” to ${o.out}.`);
      return 0;
    }
    case 'start': {
      const x = a.start(named(rest[0]).id, { input: o.input ?? '' });
      out(`Started ${short(x.id)} of “${x.workflow}”. Continue with: npm run harness -- run`);
      return 0;
    }
    case 'approve': case 'deny': {
      if (!rest[1]) throw Error(`Use: workflow ${sub} <run id> <step id>`);
      const x = a.decide(run(rest[0]), rest[1], sub === 'approve' ? 'approved' : 'denied');
      out(`${sub === 'approve' ? 'Approved' : 'Denied'}. The run is ${x.status}.${x.status === 'running' ? ' Continue with: npm run harness -- run' : ''}`);
      return 0;
    }
    case 'cancel': { a.cancel(run(rest[0])); out('Cancelled the run and its open tasks.'); return 0; }
    case 'on': case 'off': { const w = a.update(named(rest[0]).id, { enabled: sub === 'on' }); out(`“${w.name}” is ${sub}${w.nextRunAt ? `; next run ${when(w.nextRunAt)} UTC` : ''}.`); return 0; }
    case 'delete': { const w = named(rest[0]); a.remove(w.id); out(`Deleted “${w.name}” and its run history.`); return 0; }
    case 'schedule': {
      if (['every', 'daily', 'weekly', 'monthly', 'cron', 'none'].filter((k) => o[k] !== undefined).length !== 1)
        throw Error('Use: workflow schedule <name> --every MIN | --daily HH:MM | --weekly mon@09:00 | --monthly 1@09:00 | --cron "M H DOM MON DOW" | --none   (one of them)');
      const schedule = o.none ? null : o.every !== undefined ? { every: whole(o.every, 'every') } : o.daily !== undefined ? { daily: o.daily } : { cron: o.cron ?? cronOf(o) };
      const w = a.update(named(rest[0]).id, { schedule });
      out(`“${w.name}” runs ${how(w)}${w.enabled ? (w.nextRunAt ? `; next ${when(w.nextRunAt)} UTC` : '') : ' once you turn it on'}.`);
      return 0;
    }
    case 'trigger': {
      if ((o.on === undefined) === (o.none === undefined) || (o.on !== undefined && !Object.hasOwn(EVENTS, o.on)) || (o.path !== undefined && o.on !== 'file'))
        throw Error('Use: workflow trigger <name> --on task|file|commit|webhook | --none   (--path P goes with --on file)');
      const trigger = o.none ? null : { on: EVENTS[o.on], ...(o.path === undefined ? {} : { path: o.path }) };
      const w = a.update(named(rest[0]).id, { trigger });
      out(`“${w.name}” runs ${how(w)}${w.enabled ? '' : ' once you turn it on'}.`);
      const x = a.watch(w.id);
      if (x.kind === 'webhook' && !x.hasSecret) out(`Every call is refused until it has a secret: workflow hook "${w.name}"`);
      if (x.kind === 'file' || x.kind === 'commit') out('The first look takes the starting point and starts nothing.');
      for (const n of x.notes) out(`  ${n}`);
      return 0;
    }
    case 'hook': {
      const w = named(rest[0]), { secret } = a.hookSecret(w.id);
      out(`A new secret for “${w.name}”. It is shown this once; only its fingerprint is kept, and a secret made before it no longer works.`);
      out(`  ${secret}`);
      out(`Send a POST with JSON to http://127.0.0.1:<port of harness serve or of the app’s window>/v1/hooks/${w.id}`);
      out('  with the headers "Authorization: Bearer <the secret>" and "Content-Type: application/json"');
      if (!w.enabled) out(`The workflow is off, so every call is refused until you turn it on: workflow on "${w.name}"`);
      for (const n of a.watch(w.id).notes) out(`  ${n}`);
      return 0;
    }
    default: throw Error('Use: workflow list|templates|show|runs|status|new|import|export|start|approve|deny|cancel|on|off|delete|schedule|trigger|hook (see help).');
  }
}

// One readable line per event.
function line(h, e) {
  const who = e.agentId ? (() => { try { return h.agent(e.agentId).name; } catch { return short(e.agentId); } })() : 'harness';
  const d = e.data;
  const text = {
    'task.created': () => `queued "${d.title}"${d.parentId ? ' (delegated)' : ''}${d.priority && d.priority !== 'normal' ? ` (${d.priority} priority)` : ''}${d.scripted ? ' [scripted, not AI]' : ''}`,
    'task.priority': () => `task ${short(e.taskId)} is now ${d.priority} priority`,
    'hr.title': () => d.title ? `title set to "${d.title}"` : 'title cleared',
    'hr.reviewed': () => `reviewed by the owner: ${d.rating}`,
    'hr.autonomy': () => `autonomy level ${d.from} to ${d.to}, set by the owner`,
    'hr.suspended': () => d.suspended ? 'suspended by the owner' : 'reinstated by the owner',
    'hr.rank': () => `rank ${d.from} to ${d.to} at ${d.xp} experience`,
    'academy.saved': () => `${d.created ? 'wrote' : 'revised'} ${d.kind} "${d.title}" (v${d.version})`,
    'academy.retired': () => `${d.retired ? 'retired' : 'restored'} instruction "${d.title}"`,
    'academy.applied': () => `given ${d.count} standing instruction(s) to read`,
    'treasury.limit': () => d.removed ? `spending limit removed (${d.scope}, ${d.period})` : `spending limit set: ${d.tokens} tokens per ${d.period} (${d.scope})`,
    'treasury.paused': () => `work paused at a spending limit: ${d.used} of ${d.tokens} tokens (${d.scope}, ${d.period})`,
    'treasury.resumed': () => `spending limit no longer holds work (${d.scope}, ${d.period})`,
    'org.created': () => `organization ${d.name} founded`,
    'org.updated': () => `organization ${d.name} updated (${Object.keys(d.fields).join(', ')})`,
    'org.record.saved': () => `${d.created ? 'wrote' : 'revised'} ${d.kind} "${d.title}"`,
    'org.record.archived': () => `${d.archived ? 'archived' : 'restored'} ${d.kind} "${d.title}"`,
    'department.created': () => `department ${d.name} opened`,
    'department.removed': () => `department ${d.name} closed`,
    'agent.department': () => d.department ? `joined ${d.department}` : 'left its department',
    'task.state': () => `task ${short(e.taskId)} is ${d.status}${d.reason ? ': ' + d.reason : ''}`,
    'agent.state': () => `is ${d.state}`,
    'step.model': () => `${d.provider === 'scripted' ? 'scripted (not AI)' : d.provider + ' ' + (d.model || '')}: ${d.tokensIn} in, ${d.tokensOut} out${d.estimated ? ' (estimated)' : ''}, ${d.ms} ms, ${d.toolCalls} tool call(s)`,
    'step.tool': () => `${d.tool} ${d.outcome}${d.summary ? ': ' + visible(d.summary.split('\n')[0].slice(0, 100)) : ''}`,
    'approval.requested': () => `asks to ${visible(d.summary.split('\n')[0])}  (approve ${d.approvalId})`,
    'approval.decided': () => `approval ${short(d.approvalId)} ${d.decision}`,
    'task.budget': () => `hit the ${d.limit} limit (${d.used} of ${d.max})`,
    'provider.error': () => `provider error: ${d.message}`,
    'worker.listening': () => `worker link open on ${d.host}:${d.port}`,
    'harness.stop': () => d.stopped ? 'Stop All' : 'resumed',
    'memory.created': () => `saved "${d.title}" to ${d.scope} memory (${d.source})${d.redacted ? ', secrets masked' : ''}`,
    'memory.updated': () => `memory "${d.title}" is now version ${d.version}`,
    'memory.deleted': () => `deleted ${d.count} ${d.scope} ${d.count === 1 ? 'memory' : 'memories'}`,
    'memory.ingested': () => `ingested "${d.document}" as ${d.count} ${d.scope} ${d.count === 1 ? 'memory' : 'memories'}${d.redacted ? ', secrets masked' : ''}`,
    'memory.consolidated': () => `consolidated memory: ${d.removed} duplicate(s) removed`,
    'memory.imported': () => `imported ${d.added} memories, skipped ${d.skipped}`,
    'library.filed': () => `filed "${d.document}" in the library (${d.count} part(s) taken in earlier)`,
    'library.revised': () => `"${d.document}" is at revision ${d.revision} (${d.kind}, ${d.count} part(s))${d.redacted ? ', secrets masked' : ''}`,
    'library.removed': () => `removed "${d.document}" from the library with ${d.count} part(s)`,
    'library.retrieved': () => `given ${d.count} ${d.count === 1 ? 'memory' : 'memories'} ${d.via === 'context' ? 'at the start' : d.via === 'summary' ? 'to summarize' : 'by recall'}${d.documents ? `, from ${d.documents} document(s)` : ''}`,
    'memory.retention': () => d.removed ? `retention rule removed (${d.source} in ${d.scope ?? 'every layer'})` : `retention rule: ${d.source} in ${d.scope ?? 'every layer'} kept ${d.days} day(s)`,
    'memory.expired': () => `${d.count} ${d.source} ${d.count === 1 ? 'memory' : 'memories'} in ${d.scope ?? 'every layer'} removed after ${d.days} day(s)`,
    'route.saved': () => `route saved with ${d.fallbacks} fallback(s)${d.offDevice ? ', one off this computer' : ''}`,
    'route.fallback': () => `moved from ${d.from} to ${d.to}: ${d.reason}`,
    'provider.health': () => `${d.provider} ${d.model} ${d.ok === 'yes' ? 'reachable' : d.ok === 'no' ? 'NOT reachable' : 'not asked'} (${d.ms} ms): ${d.message}`,
    'campaign.saved': () => `campaign ${short(d.campaignId)} ${d.state}`,
    'campaign.piece': () => `campaign piece ${short(d.pieceId)} ${d.state.replace('_', ' ')}`,
    'campaign.proposal': () => `draft proposal for piece ${short(d.pieceId)} ${d.state}`,
    'site.saved': () => `site ${short(d.siteId)} ${d.state.replace('_', ' ')}`,
    'site.task': () => `page task for site ${short(d.siteId)} ${d.state}`,
    'site.checked': () => `site ${short(d.siteId)} checked: ${d.findings} finding(s) on ${d.pages} page(s)`,
    'site.previewed': () => `site ${short(d.siteId)} drawn at ${d.width} wide${d.blank ? ' (blank)' : ''}`,
    'site.exported': () => `site ${short(d.siteId)} copied out: ${d.files} file(s)`,
    'media.production': () => `production ${short(d.productionId)} ${d.state.replace('_', ' ')}`,
    'media.asset': () => `file ${short(d.assetId)} of production ${short(d.productionId)} ${d.state}`,
    'media.proposal': () => `draft proposal for production ${short(d.productionId)} ${d.state}`,
    'ledger.entry': () => `ledger ${d.kind} ${short(d.entryId)} ${d.state}`,
    'ledger.recurring': () => `recurring item ${short(d.recurringId)} ${d.state}`,
    'ledger.price': () => (d.removed ? `price for ${d.provider} ${d.model} removed` : `price for ${d.provider} ${d.model} saved`),
    'mcp.grant': () => `access ${short(d.grantId)} for another program ${d.state}`,
    'mcp.call': () => `access ${short(d.grantId)} called ${d.tool}: ${d.outcome}`,
    'mcp.request': () => `proposal ${short(d.requestId)} from access ${short(d.grantId)} ${d.state}`,
    'crm.contact': () => `contact ${short(d.contactId)} ${d.state}`,
    'crm.stage': () => `contact ${short(d.contactId)} moved from ${d.from} to ${d.to}`,
    'crm.consent': () => `consent for contact ${short(d.contactId)} recorded as ${d.state}`,
    'crm.entry': () => `${d.kind} added to contact ${short(d.contactId)}`,
    'crm.draft': () => (d.state === 'asked' ? `asked for a draft about contact ${short(d.contactId)}${d.offDevice ? ' (allowed off this computer)' : ''}` : d.state === 'filed' ? `draft filed on contact ${short(d.contactId)}` : `draft for contact ${short(d.contactId)} ended without a report`),
    'crm.imported': () => `${d.added} contact(s) imported, ${d.skipped} left out`,
    'plan.saved': () => `plan "${d.title}" saved with ${d.steps} step(s)`,
    'plan.state': () => `plan ${short(d.planId)} is ${d.status}`,
    'plan.step': () => `plan ${short(d.planId)} step ${d.seq} ${d.state}${d.state === 'held' && d.reason ? ': ' + d.reason : ''}`,
    'plan.proposal': () => (d.state === 'asked' ? `asked for a breakdown of plan ${short(d.planId)}` : `breakdown accepted for plan ${short(d.planId)}`),
    'memory.summary': () => `asked for a summary of ${d.count} ${d.scope} ${d.count === 1 ? 'memory' : 'memories'}`,
    'harness.recovered': () => `recovered ${d.tasks} interrupted task(s)`,
    'workflow.saved': () => `workflow "${d.workflow}" ${d.created ? 'created' : `saved (version ${d.version})`}`,
    'workflow.deleted': () => `workflow "${d.workflow}" deleted`,
    'workflow.run': () => `workflow "${d.workflow}" run ${short(d.runId)} is ${d.status} (${d.trigger})${d.reason ? ': ' + d.reason : ''}`,
    'workflow.step': () => `workflow step ${d.step} (${d.kind}) ${d.status}${d.attempt > 1 ? `, try ${d.attempt}` : ''}${d.reason ? ': ' + d.reason : ''}`,
    'workflow.trigger': () => {
      const [one, many] = { file: ['changed file', 'changed files'], commit: ['new commit', 'new commits'], webhook: ['call', 'calls'] }[d.kind] ?? ['event', 'events'];
      const what = d.kind === 'commit' && d.count === 0 ? 'another branch or a rewritten history' : d.count > 1 ? `${d.count} ${many}` : `a ${one}`;
      return `workflow "${d.workflow}" ${{ armed: `now waits for a ${one}`, noticed: `noticed ${what}`, started: `started because of ${what}`, problem: `cannot look for a ${one}: ${d.reason}` }[d.state] ?? d.state}`;
    },
    'workflow.skipped': () => `workflow "${d.workflow}" skipped its ${d.trigger === 'schedule' ? 'scheduled' : 'triggered'} run: ${d.reason}`,
    'git.repo': () => `${d.action === 'import' ? 'imported a repository into' : 'started a repository for'} ${d.project}`,
    'git.commit': () => `commit ${d.sha.slice(0, 7)} in ${d.project} (${d.files} file${d.files === 1 ? '' : 's'}, by ${d.by})`,
    'check.saved': () => `check "${d.check}" ${d.created ? 'added to' : 'changed in'} ${d.project}`,
    'check.deleted': () => `check "${d.check}" removed from ${d.project}`,
    'plugin.changed': () => d.action === 'theme' ? `theme set to ${d.theme}` : `plugin ${d.plugin}${d.version ? ' ' + d.version : ''} ${d.action}`,
    'plugin.run': () => `plugin ${d.plugin} tool ${d.tool}: ${d.outcome}, ${d.ms} ms [${d.by}]`,
    'check.run': () => `check "${d.check}" in ${d.project}: ${d.status}${d.exitCode != null ? ` (exit ${d.exitCode})` : ''}${d.ms != null ? `, ${d.ms} ms` : ''} [${d.by}]`,
  }[e.type];
  return `${new Date(e.at).toISOString().slice(11, 19)}  ${who.padEnd(10)} ${text ? text() : e.type}`;
}

// What the next model call for a task would hold. Reads only.
function taskContext(h, id, out) {
  const t = h.task(id), budget = h.tokenBudget(id);
  const bom = createContextBom({ windowTokens: t.budget.maxTokens });
  // Counted by bytes, as the runner counts before a call.
  const add = (kind, label, value) => bom.addBlock({ kind, label, text: Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)).toString('latin1') });
  let users = 0, replies = 0, results = 0;
  for (const m of h.messages(id)) {
    if (m.role === 'system') add('system', 'system prompt', m.content);
    else if (m.role === 'user') add(users++ ? 'memory' : 'user', users === 1 ? 'goal' : `recalled memory${users > 2 ? ' ' + (users - 1) : ''}`, m.content);
    else if (m.role === 'assistant') add('history', `reply ${++replies}`, m.toolCalls?.length ? m.content + JSON.stringify(m.toolCalls) : m.content);
    else add('history', `result ${++results}: ${m.toolName}`, m.content);
  }
  for (const d of [...tools.definitions(), ...h.plugins.definitions()]) add('tool-schema', `tool definition: ${d.function.name}`, d);
  const report = bom.report();
  out(`Next model call for “${t.title}” (${t.status}). Sizes are estimates in tokens, about 4 bytes each.`);
  for (const b of report.blocks) out(`  ${String(b.tokens).padStart(6)}  ${b.label}`);
  out(`About ${report.usedTokens} tokens in all. Token budget: ${budget.used} of ${budget.max} used, ${Math.max(0, budget.left)} left.`);
  return 0;
}

// plugin validate|new need no world; the rest act on the world's installed plugins.
function pluginDev(sub, rest, o, out) {
  const dir = rest[0];
  if (!dir) throw Error(`Use: plugin ${sub} <folder>`);
  if (sub === 'validate') {
    const files = plugins.readPackage(dir), m = plugins.validate(files);
    out(`${m.name} ${m.version} (${m.id}) is a valid ${plugins.SCHEMA_ID} plugin for LIMINAL OS ${m.compat.app}.`);
    out(`Permissions: ${m.permissions.join(', ') || 'none'}. Adds: ${m.capabilities.join(', ')}. Fingerprint ${plugins.digestOf(files)}`);
    return 0;
  }
  const name = typeof o.name === 'string' ? o.name.trim() : '';
  if (!name) throw Error('Use: plugin new <folder> --name N');
  const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'my-plugin';
  if (fs.existsSync(dir) && fs.readdirSync(dir).length) throw Error('Choose a new or empty folder.');
  fs.mkdirSync(dir, { recursive: true });
  const manifest = { schema: plugins.SCHEMA_ID, id: /^[a-z]/.test(id) ? id : 'p-' + id.slice(0, 28), version: '0.1.0', name: name.slice(0, 40),
    description: 'Describe what this plugin adds.', author: 'You', license: 'MIT', compat: { sdk: 1, app: `>=${plugins.APP_VERSION}` },
    permissions: [], capabilities: ['professions'],
    contributes: { professions: [{ name: 'Surveyor', focus: 'surveying the workspace', instructions: 'Say what this profession should do differently.' }] } };
  fs.writeFileSync(path.join(dir, plugins.MANIFEST), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
  plugins.validate(plugins.readPackage(dir));
  out(`Made ${path.join(dir, plugins.MANIFEST)}. Edit it, check it with: npm run harness -- plugin validate ${dir}\nThe format is in docs/PLUGIN_SDK.md.`);
  return 0;
}

function describePlugin(p) {
  const c = p.contributes, adds = [...c.tools.map(t => `tool ${t.name}`), ...c.professions.map(x => `profession ${x.name}`),
    ...c.workflowTemplates.map(w => `workflow ${w.name}`), ...c.themes.map(t => `theme ${t.name}`)];
  return [`${p.name} ${p.version} (${p.id}) by ${p.author}, ${p.license}`, `  ${p.description}`, `  Adds: ${adds.join(', ') || 'nothing'}`,
    ...(p.permissions.length ? ['  May:', ...p.permissions.map(x => `    - ${x.text}`)] : ['  May: nothing (runs no code)'])];
}

async function pluginCommand(h, sub, rest, o, out) {
  const P = h.plugins;
  const show = (r) => { for (const l of describePlugin(r)) out(l); };
  switch (sub) {
    case 'catalog': {
      for (const c of P.catalog()) {
        if (c.error) { out(`${c.catalogId}: not usable (${c.error})`); continue; }
        out(`${c.catalogId.padEnd(18)} ${c.name} ${c.version}  ·  ${c.change}${c.compatible ? '' : `  (needs LIMINAL OS ${c.compat.app})`}`);
      }
      return 0;
    }
    case 'list': {
      const list = P.list();
      if (!list.length) out('No plugins installed.');
      for (const p of list) out(`${p.id.padEnd(18)} ${p.version.padEnd(8)} ${p.enabled ? 'on ' : 'off'}  ${p.name}${p.note ? `  (${p.note})` : ''}`);
      return 0;
    }
    case 'show': { if (!rest[0]) throw Error('Use: plugin show <id>'); const p = P.info(rest[0]); show(p); out(`  Versions kept: ${p.versions.map(v => v.version).join(', ')}`); return 0; }
    case 'install': {
      const files = o.from ? plugins.readPackage(o.from) : P.catalogPackage(rest[0]);
      const pv = P.preview(files);
      show(pv);
      const r = P.install(files, { digest: pv.digest, source: o.from ? 'folder' : 'catalog' });
      out(`${pv.change === 'update' ? 'Updated' : 'Installed'}; it is ${r.enabled ? 'on' : 'off'}${r.note ? `: ${r.note}` : '.'}`);
      return 0;
    }
    case 'on': case 'off': { if (!rest[0]) throw Error(`Use: plugin ${sub} <id>`); const r = P.enable(rest[0], sub === 'on'); out(`${r.name} is ${r.enabled ? 'on' : 'off'}.`); return 0; }
    case 'remove': { if (!rest[0]) throw Error('Use: plugin remove <id>'); P.remove(rest[0]); out(`Removed ${rest[0]} and its kept versions.`); return 0; }
    case 'rollback': { if (!rest[1]) throw Error('Use: plugin rollback <id> <version>'); const r = P.rollback(rest[0], rest[1]); out(`${r.name} is back at ${r.version}; it is ${r.enabled ? 'on' : 'off'}${r.note ? `: ${r.note}` : '.'}`); return 0; }
    case 'run': {
      if (!rest[1] || (o.input === undefined) === (o.file === undefined)) throw Error('Use: plugin run <id> <tool> --input T | --file F');
      let input;
      if (o.file !== undefined) {
        const st = fs.statSync(o.file);
        if (!st.isFile() || st.size > plugins.LIMITS.input) throw Error(`Give a file of at most ${plugins.LIMITS.input / 1024} KB.`);
        input = fs.readFileSync(o.file);
      } else input = Buffer.from(o.input, 'utf8');
      const r = await P.run(rest[0], rest[1], input, { by: 'user' });
      out(r.text);
      return 0;
    }
    case 'theme': {
      if (o.none) { P.setTheme(null); out('Back to the default colours.'); return 0; }
      if (!rest[0]) { for (const t of P.themes()) out(`${t.key.padEnd(28)} ${t.name} (${t.plugin})`); out(`Current: ${P.theme()?.key ?? 'default'}`); return 0; }
      out(`Theme set to ${P.setTheme(rest[0]).name}.`);
      return 0;
    }
    default: throw Error('Use: plugin catalog|list|show|install|on|off|remove|rollback|run|theme  (validate and new take a folder)');
  }
}

// Says how the worker link came up. The work that waited for it (hold) goes on now, link or no link.
function linkUp(h, out, error) {
  h.workers.release();
  const s = h.workers.status();
  if (error) out(`Worker link not opened: ${error}`);
  else if (s.listening) out(`Worker link open on ${s.host}:${s.port} (encrypted). Make join codes with: workers enroll, or POST /v1/workers/enroll`);
}
function workerLine(w) {
  const where = w.online ? `online, ${w.running} running, load ${w.load}` : w.status === 'revoked' ? 'revoked' : `offline${w.lastSeenAt ? ', last seen ' + new Date(w.lastSeenAt).toISOString().replace('T', ' ').slice(0, 16) + ' UTC' : ''}`;
  return `${w.name.padEnd(16)} ${(w.platform.os + '/' + w.platform.arch).padEnd(14)} ${where}. Offers: ${w.offers.join(', ') || 'nothing yet'}${w.models.length ? ` (${w.models.join(', ')})` : ''}`;
}
async function workersCommand(h, sub = 'list', rest, o, out) {
  const W = h.workers;
  const named = (name) => byName(W.list(), name, 'worker');
  switch (sub) {
    case 'list': {
      const s = W.status(), saved = s.saved;
      out(saved ? `Worker link: ${saved.host}:${saved.port}, opened by 'run --watch' and 'serve'.` : 'Worker link: off. Turn it on with: workers listen');
      const list = W.list();
      if (!list.length) out('No workers enrolled.');
      for (const w of list) out(workerLine(w));
      return 0;
    }
    case 'jobs': {
      const list = W.recent({ limit: 30 });
      if (!list.length) out('No worker jobs yet.');
      for (const j of list) out(`${new Date(j.createdAt).toISOString().slice(11, 19)} ${j.status.padEnd(9)} ${j.offers.padEnd(18)} ${j.worker || '-'}${j.attempts > 1 ? ` (${j.attempts} tries)` : ''}${j.ms != null ? ` ${j.ms} ms` : ''}${j.error ? '  — ' + j.error : ''}`);
      return 0;
    }
    case 'listen': {
      const host = o.host || '127.0.0.1', port = whole(o.port, 'port') ?? workers.DEFAULT_PORT;
      const known = workers.addresses();
      const hit = known.find(a => a.address === host);
      if (!hit) throw Error(`${host} is not an address of this computer. Choose one of: ${known.map(a => a.address).join(', ')}`);
      if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('--port is 1 to 65535.');
      h.run("INSERT INTO settings VALUES('workers.listen',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", JSON.stringify({ host, port }));
      out(`The worker link will open on ${host}:${port} when this world runs ('run --watch' or 'serve').`);
      if (hit.lan) out('That address is on your network: other machines there can reach the link. Only machines with a join code or a worker key get past its encryption.');
      return 0;
    }
    case 'off': { h.run("DELETE FROM settings WHERE key='workers.listen'"); out('The worker link stays off. A world already running keeps its link until it stops.'); return 0; }
    case 'enroll': {
      const runner = new Runner(h);
      if (!runner.start()) throw Error(`This world is running in process ${runner.owner}. Make the join code there: in the Relay Tower, or POST /v1/workers/enroll to its API.`);
      try {
        const saved = W.saved() || { host: '127.0.0.1', port: workers.DEFAULT_PORT };
        await W.listen({ ...saved, remember: false });
        const { code, expiresAt } = W.enroll();
        out(`On the worker machine run:\n\n  liminal-worker join ${code}\n\nThe code works once, until ${new Date(expiresAt).toISOString().slice(11, 19)} UTC. Waiting… (Ctrl+C stops)`);
        const before = new Set(W.list().map(w => w.id));
        const got = await new Promise((resolve) => {
          const off = h.events.on((e) => { if (e.type === 'worker.enrolled' && !before.has(e.data.worker)) { off(); clearTimeout(t); resolve(e.data.name); } });
          const t = setTimeout(() => { off(); resolve(null); }, expiresAt - Date.now() + 1000);
          process.once('SIGINT', () => { off(); clearTimeout(t); resolve(null); });
        });
        if (!got) { out('No worker used the code.'); return 1; }
        out(`Enrolled "${got}". It connects when this world runs ('run --watch' or 'serve').`);
        return 0;
      } finally { await W.unlisten({ forget: false }); runner.close(); }
    }
    case 'revoke': { if (!rest[0]) throw Error('Use: workers revoke <name>'); const w = W.revoke(named(rest[0]).id); out(`Revoked ${w.name}. Its key no longer opens the link.`); return 0; }
    case 'remove': { if (!rest[0]) throw Error('Use: workers remove <name>'); const w = named(rest[0]); W.forget(w.id); out(`Removed ${w.name} from the list.`); return 0; }
    default: throw Error('Use: workers list | jobs | listen | off | enroll | revoke <name> | remove <name>');
  }
}

// `mcp serve`: what another program starts to read this world. Standard output carries messages and
// nothing else, so everything meant for a person goes to standard error, and a refusal ends the process.
async function mcpServe(dir, rest) {
  const secret = mcp.takeSecret();
  if (rest.length) throw Error(`Use: mcp serve --dir <world folder>. The secret is read from ${mcp.VARIABLE} and never from the command line.`);
  if (!fs.existsSync(path.join(dir, 'harness.db'))) throw Error('There is no world in that folder.');
  const h = new Harness(dir, { attach: true });
  try {
    const id = h.comms.authenticate(secret);
    if (!id) throw Error('This secret opens nothing here. It may be wrong, or the access was revoked or has ended. "mcp grants" lists them.');
    await mcp.serve(h, id, { input: process.stdin, output: process.stdout, error: process.stderr });
    return 0;
  } finally { h.close(); }
}

// mcp grant|grants|revoke|calls: what another program on this computer may read (the Communications Tower)
// mcp requests|approve|deny: what it proposes, and the owner's decision
function mcpCommand(h, sub = 'grants', rest, o, print) {
  const out = (text) => print(visible(text)), c = h.comms;
  const covers = (g) => (g.allProjects ? 'all projects' : `project ${g.projectName ?? '(gone)'}`);
  const state = (g) => ({ clock: 'refused (the clock was set back)', shut: 'refused (its project is gone, or its record is damaged)' }[g.state] ?? g.state);
  switch (sub) {
    case 'grant': {
      if (!o.name || !o.can || (o.project === undefined) === !o['all-projects']) throw Error('Use: mcp grant --name N --can LIST (--project N | --all-projects) [--days N]. "help" lists what --can takes.');
      const { grant, secret } = c.create({ name: o.name, capabilities: o.can.split(',').map((x) => x.trim()).filter(Boolean),
        ...(o.project === undefined ? { allProjects: true } : { projectId: byName(h.projects(), o.project, 'project').id }), ...(o.days === undefined ? {} : { days: whole(o.days, 'days') }) });
      const words = new Map(c.view().capabilities.map((x) => [x.id, x]));
      out(`Access “${grant.name}” is open for ${covers(grant)}${grant.expiresAt === null ? ', until you revoke it' : `, until ${when(grant.expiresAt)}`}. ID: ${grant.id}`);
      for (const id of grant.capabilities) out(`  ${words.get(id).label}: ${words.get(id).words}`);
      out('What it reads goes to the other program, and from there wherever that program sends it.');
      out('The secret is shown only now. Whoever has it can read what is listed above:');
      out(`  ${secret}`);
      out('Settings for a program that starts tool servers itself:');
      // As JSON writes it: what a terminal would obey stands in a folder's name as its code, and a program reads the same name.
      print(JSON.stringify({ mcpServers: { 'liminal-os': mcp.settings(h.folder, secret) } }, null, 2).replace(HIDDEN, (c) => c.replace(/[^]/g, (u) => '\\u' + u.charCodeAt(0).toString(16).padStart(4, '0'))));
      return 0;
    }
    case 'grants': {
      const list = c.grants();
      if (!list.length) out('No other program has access. "mcp grant" makes one.');
      for (const g of list) {
        out(`${short(g.id)}  ${state(g).padEnd(8)} ${g.name} · ${covers(g)} · ${g.capabilities.join(', ')}`);
        out(`          made ${when(g.createdAt)} · ${g.expiresAt === null ? 'no end date' : `ends ${when(g.expiresAt)}`} · ${g.lastUsedAt === null ? 'never tried' : `last tried ${when(g.lastUsedAt)}`}${g.revokedAt === null ? '' : ` · revoked ${when(g.revokedAt)}`}`);
      }
      return 0;
    }
    case 'revoke': {
      const want = rest[0], list = c.grants();
      if (!want) throw Error('Use: mcp revoke <id or name>. "mcp grants" prints them.');
      const exact = list.filter((g) => g.id === want), named = list.filter((g) => g.name === want && g.status === 'active'), begins = /^[0-9a-f-]{4,}$/.test(want) ? list.filter((g) => g.id.startsWith(want)) : [];
      const hits = exact.length ? exact : [...new Set([...named, ...begins])];
      if (hits.length !== 1) throw Error(hits.length ? 'More than one access fits that. Give the whole id.' : 'No such access.');
      if (hits[0].status === 'revoked') { out(`Access “${hits[0].name}” was already revoked.`); return 0; }
      out(`Access “${c.revoke(hits[0].id).name}” is revoked. Its next call is refused.`);
      return 0;
    }
    case 'calls': {
      const list = c.calls();
      if (!list.length) out('No other program has called yet.');
      for (const x of list) out(`${when(x.at)}  ${x.outcome.padEnd(8)} ${x.tool.padEnd(22)} ${x.grantName ?? short(x.grantId)}${x.bytes ? ` · ${size(x.bytes)}` : ''}`);
      return 0;
    }
    case 'requests': {
      if (rest[0] !== undefined && rest[0] !== 'decided') throw Error('Use: mcp requests, or mcp requests decided');
      const list = c.requests({ status: rest[0] ?? 'pending' });
      if (!list.length) out(rest[0] ? 'No proposal has been decided yet.' : 'No other program has proposed anything that waits.');
      for (const r of list) {
        out(`${r.id}  ${r.client} proposes ${r.what} · ${when(r.at)}`);
        if (r.ending) { out(`  ${r.summary}`); out(`  ${r.ending}`); continue; }
        out('  This is text written by an outside client:');
        // Each line of a long text stands under a mark, so none can pass for a line of this command's own.
        for (const f of r.fields) if (f.long) { out(`  ${f.label}:`); for (const l of f.text.split('\n')) out(`  | ${l}`); } else out(`  ${f.label}: ${f.text}`);
        if (r.hidden) out(`  ${r.hidden} character(s) in it do not show, or show as something else. They are printed as \\u{...} codes and would be kept as they are.`);
        out(r.canApprove ? `  mcp approve ${r.id} --sha ${r.mark.slice(0, 16)} | mcp deny ${r.id}` : `  ${r.why} (mcp deny ${r.id})`);
      }
      return 0;
    }
    case 'approve': case 'deny': {
      const yes = sub === 'approve';
      if (!rest[0]) throw Error(yes ? 'Use: mcp approve <id> --sha HASH. "mcp requests" prints both.' : 'Use: mcp deny <id>. "mcp requests" prints them.');
      const hits = c.requests().filter((r) => r.id === rest[0] || (/^[0-9a-f-]{8,}$/.test(rest[0]) && r.id.startsWith(rest[0])));
      if (hits.length > 1) throw Error('More than one proposal fits that. Give the whole id.');
      // An approval names what was read, by the hash that was printed with it. Without it, or when it reads
      // differently now, nothing is decided. One that cannot be approved has no hash: decide() says why.
      const x = hits[0];
      if (yes && x?.canApprove && o.sha === undefined) throw Error(`Use: mcp approve ${x.id} --sha HASH. HASH is what "mcp requests" prints beside it, so that you approve what you read and nothing else.`);
      if (yes && x && o.sha !== undefined && !(o.sha.length >= 16 && x.mark.startsWith(o.sha))) throw Error('This is not what you were shown any more, so nothing was decided. Read it again with "mcp requests".');
      const r = c.decide(x?.id ?? rest[0], sub, yes ? x?.mark ?? null : undefined);
      out(`${r.summary}`); out(r.ending);
      return r.status === (sub === 'deny' ? 'denied' : 'done') ? 0 : 1;
    }
    default: throw Error('Use: mcp grant | grants | revoke <id or name> | calls | requests | approve <id> --sha HASH | deny <id> (see help)');
  }
}

async function runQueued(h, { watch = false, out = console.log } = {}) {
  const runner = new Runner(h, { claudeExecutable: () => findExecutable('claude', true) });
  runner.onProblem = out;
  if (watch) h.workers.hold('Its worker link is being opened. The task waits for it.'); // see linkUp
  if (!runner.start()) throw Error(`Another process (pid ${runner.owner}) is running this world. Use that one, or stop it first.`);
  const off = h.events.on(e => out(line(h, e)));
  try {
    if (watch) {
      linkUp(h, out, await h.workers.resume());
      out('Watching. Ctrl+C stops (open tasks go back to the queue).');
      // The runner's own clock lets a program end when nothing else is under way. Here it is what keeps
      // this one: with no agent at work it is all there is to wait for.
      runner.timer.ref();
      await new Promise(resolve => { process.once('SIGINT', resolve); process.once('SIGTERM', resolve); });
      return 0;
    }
    await runner.idle();
    // A workflow step waiting to retry: wait for it rather than leave the run half done.
    for (let due = h.automation.nextRetryAt(); due != null; due = h.automation.nextRetryAt()) {
      await new Promise(resolve => setTimeout(resolve, Math.min(Math.max(0, due - Date.now()), 120000) + 50));
      runner.schedule();
      await runner.idle();
    }
    const waiting = h.approvals(), gates = h.automation.waiting();
    for (const a of waiting) out(`\nWaiting for you: ${visible(a.summary)}\n  npm run harness -- approve ${a.id}   (or deny)`);
    for (const g of gates) out(`\nWaiting for you: ${g.workflow} · ${g.title}: ${g.prompt}\n  npm run harness -- workflow approve ${g.runId} ${g.step}   (or deny)`);
    if (waiting.length || gates.length) return 3;
    return h.tasks({ limit: 20 }).some(t => t.status === 'failed') ? 1 : 0;
  } finally { off(); runner.close(); }
}

async function smoke(o, out) {
  const config = providerFrom(o);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-smoke-'));
  const h = new Harness(dir);
  try {
    const label = providers.label(config);
    out(`Smoke test with ${label}${config.kind === 'scripted' ? ' — this proves the plumbing only, not a model' : ''}`);
    const project = h.createProject({ name: 'Smoke' });
    fs.writeFileSync(path.join(project.workspace, 'notes.txt'), 'Colony log, day 1.\nThe first crop planted in the dream colony is moonbeans.\n');
    const agent = h.createAgent({ name: 'Oracle', profession: 'Oracle', provider: config });
    const task = h.createTask({ projectId: project.id, agentId: agent.id, title: 'Read the log',
      goal: 'Use the read_file tool to read notes.txt, then answer in one sentence: what is the first crop? Do not write any file.',
      budget: { maxSteps: 6, maxTokens: 40000 } });
    await runQueued(h, { out });
    const t = h.task(task.id);
    const steps = h.events.list({ taskId: task.id, limit: 1000 });
    const read = steps.some(e => e.type === 'step.tool' && e.data.tool === 'read_file' && e.data.outcome === 'ok');
    const counted = steps.filter(e => e.type === 'step.model');
    const real = counted.length > 0 && counted.every(e => !e.data.estimated);
    const answered = t.status === 'done' && /moonbean/i.test(t.result || '');
    out(`\nTask ${t.status}. Steps ${t.usage.steps}, tokens ${t.usage.tokensIn} in / ${t.usage.tokensOut} out${t.usage.estimated ? ' (partly estimated)' : ''}.`);
    out(`  read notes.txt with a tool: ${read ? 'yes' : 'NO'}`);
    out(`  answer names the crop:     ${answered ? 'yes' : 'NO'}${t.result ? ' — "' + t.result.slice(0, 160).replace(/\s+/g, ' ') + '"' : ''}`);
    out(`  token counts from provider: ${config.kind === 'scripted' ? 'not applicable (scripted)' : real ? 'yes' : 'no (estimated)'}`);
    if (t.error) out(`  error: ${t.error}`);
    const pass = read && answered;
    out(pass ? 'SMOKE PASSED' : 'SMOKE FAILED');
    return pass ? 0 : 1;
  } finally {
    h.close();
    if (o.keep) out(`World kept at ${dir}`); else fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function main(argv, out = console.log) {
  const { values: o, positionals: [cmd, sub, ...rest] } = parseArgs({ args: argv, options: OPTIONS, allowPositionals: true, strict: true });
  if (o['observer-port'] !== undefined && cmd !== 'serve') throw Error('--observer-port is available only with serve.');
  if (!cmd || cmd === 'help') { out(HELP); return 0; }
  if (cmd === 'smoke') return smoke(o, out);
  if (cmd === 'plugin' && (sub === 'validate' || sub === 'new')) return pluginDev(sub, rest, o, out);
  const dir = o.dir || process.env.LIMINAL_HARNESS_DIR;
  if (!dir) throw Error('Give --dir <world folder> or set LIMINAL_HARNESS_DIR.');
  if (cmd === 'mcp' && sub === 'serve') return mcpServe(dir, rest);
  // Retention rules delete for good. A one-shot command does not apply them by opening the world:
  // `run` does (it is the command that works, like the app), a finished task does, and `memory expire` does.
  // Another process may be running this world: opening it here recovers nothing. `run`, `serve` and
  // `workers enroll` do, after they got the running lock.
  const h = new Harness(dir, { attach: true, expire: cmd === 'run' });
  try {
    switch (cmd) {
      case 'status': {
        const s = h.state();
        if (o.json) { out(JSON.stringify(s, null, 2)); return 0; }
        out(`World ${h.folder} (schema ${s.schema})`);
        out('Agents:'); for (const a of s.agents) out(`  ${a.name.padEnd(12)} ${a.profession.padEnd(10)} ${a.state.padEnd(12)} ${a.providerLabel}`);
        out('Projects:'); for (const p of s.projects) out(`  ${p.name}  (${p.workspace})`);
        out('Tasks:'); for (const t of s.tasks) out(`  ${short(t.id)}  ${t.status.padEnd(9)} ${t.title}${t.error ? '  — ' + t.error : ''}`);
        out('Waiting for you:'); for (const a of s.approvals) out(`  ${a.id}  ${visible(a.summary.split('\n')[0])}`);
        for (const g of s.automation.approvals) out(`  workflow ${g.workflow} · ${g.title} (workflow approve ${g.runId} ${g.step})`);
        for (const r of h.comms.requests()) out(visible(`  ${r.client} proposes ${r.what} (mcp requests)`));
        return 0;
      }
      case 'agent': {
        if (sub === 'list') { for (const a of h.agents()) out(`${a.id}  ${a.name} (${a.profession}) ${a.providerLabel}`); return 0; }
        if (sub === 'export') {
          if (!o.out) throw Error('Use: agent export --out F [--agent N]');
          const card = h.identityCard(o.agent === undefined ? undefined : byName(h.agents(), o.agent, 'agent').id);
          try { fs.writeFileSync(o.out, JSON.stringify(card, null, 2), { encoding: 'utf8', flag: 'wx', mode: 0o600 }); }
          catch (e) { if (e.code === 'EEXIST') throw Error(`${o.out} already exists; choose a new file name.`); throw e; }
          const n = card.identities.length;
          out(`Exported ${n} ${n === 1 ? 'identity' : 'identities'} to ${o.out}. Identity only: no provider, permissions, memory or task history.`);
          return 0;
        }
        if (sub === 'import') {
          if (!o.from) throw Error('Use: agent import --from F [--agent N] [--profession P] --provider K');
          const rows = readGodotCard(readCrewFile(o.from)).identities;
          if (rows.length > 1 && o.agent === undefined)
            throw Error(`This file holds ${rows.length} travelers (${rows.map(r => r.name).join(', ')}). Choose one with --agent N.`);
          const row = o.agent === undefined ? rows[0] : byName(rows, o.agent, 'traveler in this file');
          const a = h.adoptIdentity(row, { profession: o.profession, provider: providerFrom(o, h) });
          out(`Took in ${a.name} from the Godot edition as ${a.profession}, using ${a.providerLabel}. Same ID: ${a.id}. Identity only: no permissions, memory or history came with them.`);
          return 0;
        }
        if (sub !== 'add') throw Error('Use: agent add …, agent list, agent export --out F or agent import --from F');
        const a = h.createAgent({ name: o.name, profession: o.profession, provider: providerFrom(o, h) });
        out(`Added ${a.name}, ${a.profession}, using ${a.providerLabel}.`);
        return 0;
      }
      case 'project': {
        if (sub !== 'add') throw Error('Use: project add --name N');
        const p = h.createProject({ name: o.name });
        out(`Added project ${p.name}. Its workspace is ${p.workspace}`);
        return 0;
      }
      case 'task': {
        if (sub === 'context') {
          if (!rest[0]) throw Error('Use: task context <task id>');
          return taskContext(h, rest[0], out);
        }
        if (sub !== 'add') throw Error('Use: task add --project N --agent N --title T --goal G, or task context <task id>');
        const budget = {};
        if (o['max-steps'] !== undefined) budget.maxSteps = whole(o['max-steps'], 'max-steps');
        if (o['max-tokens'] !== undefined) budget.maxTokens = whole(o['max-tokens'], 'max-tokens');
        const t = h.createTask({ projectId: byName(h.projects(), o.project, 'project').id, agentId: byName(h.agents(), o.agent, 'agent').id, title: o.title, goal: o.goal, budget,
          ...(o.priority === undefined ? {} : { priority: o.priority }) });
        out(`Queued ${t.id} "${t.title}". Start it with: npm run harness -- run`);
        return 0;
      }
      case 'priority': {
        const level = rest[0];
        if (!sub || !level) throw Error('Use: priority <task id> low|normal|high');
        const t = h.setPriority(sub, level);
        out(`"${t.title}" is now ${t.priority} priority.`);
        return 0;
      }
      case 'department': {
        if (sub === 'list') { for (const d of h.departments()) out(`${d.name}: ${h.agents().filter(a => a.departmentId === d.id).map(a => a.name).join(', ') || 'no agents'}`); return 0; }
        if (sub !== 'add') throw Error('Use: department add --name N or department list');
        out(`Added department ${h.createDepartment({ name: o.name }).name}.`);
        return 0;
      }
      case 'org': return orgCommand(h, sub, rest, o, out);
      case 'hr': return hrCommand(h, sub, rest, o, out);
      case 'treasury': return treasuryCommand(h, sub, rest, o, out);
      case 'academy': return academyCommand(h, sub, rest, o, out);
      case 'library': return libraryCommand(h, sub, rest, o, out);
      case 'plan': return planCommand(h, sub, rest, o, out);
      case 'models': return modelsCommand(h, sub, rest, o, out);
      case 'crm': return crmCommand(h, sub, rest, o, out);
      case 'ledger': return ledgerCommand(h, sub, rest, o, out);
      case 'campaign': return await campaignCommand(h, sub, rest, o, out);
      case 'site': return siteCommand(h, sub, rest, o, out);
      case 'media': return await mediaCommand(h, sub, rest, o, out);
      case 'mcp': return mcpCommand(h, sub, rest, o, out);
      case 'integrations': return integrationsCommand(h, sub, o, out);
      case 'approvals': {
        if (sub === 'history') { const list = h.office.history(50); if (!list.length) out('Nothing has been decided yet.'); for (const d of list) out(`${new Date(d.at).toISOString().slice(0, 16).replace('T', ' ')}  ${d.status.padEnd(8)} ${d.agentName}${d.scripted ? ' (scripted, not AI)' : ''} · ${d.tool} · ${d.taskTitle}`); return 0; }
        if (sub === 'show') {
          if (!rest[0]) throw Error('Use: approvals show <id>');
          const w = h.office.whole(rest[0]);
          // The path is one line whatever it holds, and no line of the file can pass for a line of this command's own.
          const where = visible(w.path).replace(/\n/g, '\\u{a}'), n = hidden(w.content) + hidden(w.path) + (w.path.match(/\n/g) ?? []).length;
          out(`${w.status === 'pending' ? 'Waiting' : w.status}: write ${w.bytes} bytes (${w.characters} characters) to ${where}. The whole file, each line under a mark:`);
          for (const l of visible(w.content).split('\n')) out(`  | ${l}`);
          if (n) out(`${n} control character(s) in it are printed as \\u{...} codes, so that the terminal does not obey them. The file would be written with them as they are.`);
          return 0;
        }
        if (sub !== undefined && sub !== 'list') throw Error('Use: approvals [history] | approvals show <id>');
        const q = h.office.queue();
        if (!q.items.length) out('Nothing is waiting for you.');
        for (const x of q.items) out(x.kind === 'call' ? `${x.id}  ${x.agentName}${x.scripted ? ' (scripted, not AI)' : ''} (level ${x.level}) wants to ${x.tool} · ${x.taskTitle}${x.plan ? ` · plan step ${x.plan.seq}` : ''}  (approve ${x.id} | deny ${x.id})`
          : x.kind === 'mcp' ? visible(`${x.id}  ${x.client}, an outside client, proposes ${x.summary}  (read it whole with "mcp requests", which prints how to approve it | mcp deny ${x.id})`)
          : `workflow "${x.workflow}" waits at "${x.title}"  (workflow approve ${x.runId} ${x.stepId})`);
        return 0;
      }
      case 'assign': {
        const a = byName(h.agents(), o.agent, 'agent');
        const d = o.department === 'none' ? null : byName(h.departments(), o.department, 'department');
        h.assignDepartment(a.id, d?.id ?? null);
        out(d ? `${a.name} is in ${d.name}.` : `${a.name} is in no department.`);
        return 0;
      }
      case 'board': {
        const b = h.board({ projectId: o.project ? byName(h.projects(), o.project, 'project').id : null,
          departmentId: o.department ? byName(h.departments(), o.department, 'department').id : null });
        for (const [col, list] of Object.entries(b)) {
          out(`${col} (${list.length})`);
          for (const t of list) out(`  ${short(t.id)}  ${t.priority.padEnd(6)} ${t.title}`);
        }
        return 0;
      }
      case 'usage': {
        const u = h.usage(), names = (list) => Object.fromEntries(list.map(x => [x.id, x.name]));
        const show = (title, rows, name) => {
          out(title);
          for (const [id, e] of Object.entries(rows)) out(`  ${(name[id] ?? (id === 'none' ? '(none)' : short(id))).padEnd(16)} ${e.tasks} tasks (${e.done} done) · ${e.tokensIn} in, ${e.tokensOut} out${e.estimated ? ' (some estimated)' : ''} · ${e.modelSeconds} s`);
        };
        show('Agents', u.agents, names(h.agents())); show('Departments (current membership)', u.departments, names(h.departments())); show('Projects', u.projects, names(h.projects()));
        out('Treasury · historical department at dispatch (recorded steps only; cost unknown)');
        const ledger = u.historicalLedger;
        if (!ledger.available) { out(ledger.reason); return 0; }
        const line = (name, e) => out(`  ${name}: ${e.reportedTokensIn}/${e.reportedTokensOut} reported in/out · ${e.estimatedTokensIn}/${e.estimatedTokensOut} estimated in/out · ${e.reportedSteps + e.estimatedSteps} model steps · ${e.scriptedSteps} scripted (not AI)`);
        for (const e of ledger.rows) line(e.attribution === 'legacy' ? 'Unknown historical department' : e.attribution === 'unassigned' ? 'No department at dispatch' : `${e.departmentName} (${short(e.departmentId)})`, e);
        line('Total (all entries)', ledger.totals);
        if (ledger.omittedDepartments) out(`  ${ledger.omittedDepartments} older groups not listed; included in totals.`);
        if (ledger.unreadableSteps) out(`  ${ledger.unreadableSteps} unreadable recorded steps excluded; report incomplete.`);
        return 0;
      }
      case 'memory': return memoryCommand(h, sub, rest, o, out);
      case 'workflow': return workflowCommand(h, sub, rest, o, out);
      case 'repo': return await repoCommand(h, sub, rest, o, out);
      case 'check': return await checkCommand(h, sub, rest, o, out);
      case 'plugin': return await pluginCommand(h, sub, rest, o, out);
      case 'workers': return await workersCommand(h, sub, rest, o, out);
      case 'run': return await runQueued(h, { watch: o.watch, out });
      case 'approve': case 'deny': {
        if (!sub) throw Error(`Use: ${cmd} <approval id>`);
        const a = h.decide(sub, cmd === 'approve' ? 'approved' : 'denied');
        out(`${a.status === 'approved' ? 'Approved' : 'Denied'}: ${visible(a.summary.split('\n')[0])}. Continue with: npm run harness -- run`);
        return 0;
      }
      case 'cancel': {
        if (!sub) throw Error('Use: cancel <task id>');
        const ids = h.cancelTask(sub);
        out(`Cancelled ${ids.length} task(s).`);
        return 0;
      }
      case 'show': {
        if (!sub) throw Error('Use: show <task id>');
        const t = h.task(sub);
        out(JSON.stringify({ ...t, messages: h.messages(sub) }, null, 2));
        return 0;
      }
      case 'events': {
        for (const e of h.events.list({ after: whole(o.after, 'after') ?? 0, limit: 1000, taskId: o.task || null })) out(`${String(e.id).padStart(5)} ${line(h, e)}`);
        return 0;
      }
      case 'serve': {
        const port = whole(o.port, 'port') ?? 0;
        const observerPort = whole(o['observer-port'], 'observer-port');
        if (port > 65535 || (observerPort !== undefined && observerPort > 65535))
          throw Error('Ports must be between 0 and 65535.');
        if (port !== 0 && observerPort === port) throw Error('Choose a separate observer port.');
        const runner = new Runner(h, { claudeExecutable: () => findExecutable('claude', true) });
        let api, observer, off;
        runner.onProblem = out;
        h.workers.hold('Its worker link is being opened. The task waits for it.'); // see linkUp
        if (!runner.start()) throw Error(`Another process (pid ${runner.owner}) is running this world.`);
        try {
          const { file, token } = ensureToken(h.folder);
          api = await serve({ token, routes: routes(h, runner), hooks: hookRoute(h), port });
          if (observerPort !== undefined) {
            const scope = ensureToken(h.folder, 'observer-token');
            if (scope.token === token) throw Error('Observer and control tokens must be different.');
            observer = await serve({ token: scope.token, routes: observerRoutes(h, runner), port: observerPort });
            out(`Read-only CORE observer on http://127.0.0.1:${observer.port}/v1/core-summary; token in ${scope.file}`);
          }
          linkUp(h, out, await h.workers.resume());
          out(`Harness API on http://127.0.0.1:${api.port}/v1/state — send "Authorization: Bearer <token>"; the token is in ${file}`);
          const hooks = h.automation.hooksListening();
          out(hooks ? `${hooks} ${hooks === 1 ? 'workflow listens' : 'workflows listen'} for calls on http://127.0.0.1:${api.port}/v1/hooks/<workflow id>, each with its own secret` : 'No workflow listens for calls (workflow trigger, workflow hook)');
          off = h.events.on(e => out(line(h, e)));
          await new Promise(resolve => { process.once('SIGINT', resolve); process.once('SIGTERM', resolve); });
        } finally {
          off?.(); runner.close(); await observer?.close(); await api?.close();
        }
        return 0;
      }
      default: throw Error(`Unknown command "${cmd}". Run: npm run harness -- help`);
    }
  } finally { h.close(); }
}

if (require.main === module) {
  main(process.argv.slice(2)).then(code => { process.exitCode = code; }, (e) => { console.error('Error: ' + visible(String(e.message || e))); process.exitCode = 1; });
}

module.exports = { main, line };
