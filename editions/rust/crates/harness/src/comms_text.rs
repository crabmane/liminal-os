//! Which tasks and files no road to another program may name. Rust counterpart of part of
//! `src/harness/comms-text.js`; what makes a record's text ready for such a program moves with the
//! Communications Tower.
use crate::fold::fold;
use crate::index::{maybe, Harness};
use liminal_base::{js, Res};

/// The tasks no road may show, as a table to select from: each task that was handed a contact's record
/// or is filed on one, and each summary of a memory layer that is not served; then all tasks below
/// those (they were handed the text on) and all above (they were handed the answer).
const HIDDEN: &str = "WITH RECURSIVE held(id) AS (
    SELECT task_id FROM crm_draft_tasks UNION SELECT task_id FROM crm_entries WHERE task_id IS NOT NULL
    UNION SELECT task_id FROM memory_summaries WHERE scope IN ('agent','department')),
  below(id) AS (SELECT id FROM held UNION SELECT t.id FROM tasks t JOIN below b ON t.parent_id=b.id),
  above(id) AS (SELECT id FROM held UNION SELECT t.parent_id FROM tasks t JOIN above a ON t.id=a.id WHERE t.parent_id IS NOT NULL),
  hidden(id) AS (SELECT id FROM below UNION SELECT id FROM above)";

pub(crate) fn hidden_task(h: &Harness, id: &str) -> Res<bool> { h.has(&format!("{HIDDEN} SELECT 1 AS x FROM hidden WHERE id=?"), &[id.into()]) }
fn parts(p: &str) -> String { p.replace('\\', "/").split('/').filter(|x| !x.is_empty() && *x != ".").collect::<Vec<_>>().join("/") }
/// One spelling for a path, however a task or a client wrote it: some disks do not tell upper from lower case.
pub(crate) fn flat(p: &str) -> String { fold(&parts(p)) }
/// What the hidden tasks of a project wrote, as paths from its folder. A file's name can say whom a
/// task was about, so whatever could carry one to a road that is open leaves these out as well.
pub(crate) fn hidden_files(h: &Harness, project: &str) -> Res<Vec<String>> {
    Ok(h.rows(&format!("{HIDDEN} SELECT c.args FROM tool_calls c JOIN tasks t ON t.id=c.task_id WHERE t.project_id=?1 AND c.risk<>'read' AND c.state IN ('running','done','error') AND c.task_id IN (SELECT id FROM hidden)"), &[project.into()])?
        .iter().filter_map(|r| js::parse(&maybe(r, "args")?)?["path"].as_str().map(parts)).collect())
}
/// The commits that hidden tasks made. A commit's subject can say whom a task was about, like a file's name.
pub(crate) fn hidden_commits(h: &Harness) -> Res<Vec<String>> {
    Ok(h.rows(&format!("{HIDDEN} SELECT CASE WHEN json_valid(data) THEN json_extract(data,'$.sha') END AS sha FROM events WHERE type='git.commit' AND task_id IN (SELECT id FROM hidden)"), &[])?
        .iter().filter_map(|r| maybe(r, "sha")).filter(|s| !s.is_empty()).collect())
}
