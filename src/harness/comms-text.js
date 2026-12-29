'use strict';
// Text on its way to another program (comms.js, proposals.js): what an answer may say, how the text
// of a record is made ready for it, and which tasks and files no road may name.
const tools = require('./tools');

// Only a sentence made with say() reaches a client. Any other error is answered with a fixed line,
// because the text of an error can hold a path, an address or a name.
const say = (text) => Object.assign(Error(text), { said: true });
const NO_PROJECT = 'There is no such project here.';

// Keys are taken out before anything is measured or cut, so that a cut never leaves half of one.
const clean = (text) => tools.redact(String(text ?? '')).replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*$/, '[redacted secret]');
const whole = (text, max) => { const s = text.slice(0, max); return /[\ud800-\udbff]$/.test(s) ? s.slice(0, -1) : s; };
const oneLine = (text, max = 200) => { const s = clean(text).replace(/\s+/g, ' ').trim(); return s.length > max ? whole(s, max) + '…' : s; };

// The tasks no road may show, as a table to select from. They are: each task that was handed a
// contact's record or is filed on one, and each summary of a memory layer that is not served; then
// all tasks below those (they were handed the text on) and all above (they were handed the answer).
const HIDDEN = `WITH RECURSIVE held(id) AS (
    SELECT task_id FROM crm_draft_tasks UNION SELECT task_id FROM crm_entries WHERE task_id IS NOT NULL
    UNION SELECT task_id FROM memory_summaries WHERE scope IN ('agent','department')),
  below(id) AS (SELECT id FROM held UNION SELECT t.id FROM tasks t JOIN below b ON t.parent_id=b.id),
  above(id) AS (SELECT id FROM held UNION SELECT t.parent_id FROM tasks t JOIN above a ON t.id=a.id WHERE t.parent_id IS NOT NULL),
  hidden(id) AS (SELECT id FROM below UNION SELECT id FROM above)`;
const hiddenTask = (h, id) => !!h.get(`${HIDDEN} SELECT 1 AS x FROM hidden WHERE id=?`, id);
// One spelling for a path, however a task or a client wrote it: some disks do not tell upper from lower case.
const flat = (p) => p.replace(/\\/g, '/').split('/').filter((x) => x && x !== '.').join('/').normalize('NFC').toLowerCase();
// What the hidden tasks of a project wrote, as paths from its folder. A file's name can say whom a
// task was about, so whatever could carry one to a road that is open leaves these out as well (watch.js).
function hiddenFiles(h, projectId) {
  const out = [];
  for (const r of h.all(`${HIDDEN} SELECT c.args FROM tool_calls c JOIN tasks t ON t.id=c.task_id WHERE t.project_id=?1 AND c.risk<>'read' AND c.state IN ('running','done','error') AND c.task_id IN (SELECT id FROM hidden)`, projectId)) {
    try { const x = JSON.parse(r.args).path; if (typeof x === 'string') out.push(x.replace(/\\/g, '/').split('/').filter((p) => p && p !== '.').join('/')); } catch {}
  }
  return out;
}
// The commits that hidden tasks made. A commit's subject can say whom a task was about, like a file's name.
const hiddenCommits = (h) => h.all(`${HIDDEN} SELECT CASE WHEN json_valid(data) THEN json_extract(data,'$.sha') END AS sha FROM events WHERE type='git.commit' AND task_id IN (SELECT id FROM hidden)`).map((r) => r.sha).filter(Boolean);

module.exports = { say, clean, whole, oneLine, NO_PROJECT, HIDDEN, hiddenTask, flat, hiddenFiles, hiddenCommits };
