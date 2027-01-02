//! Text on its way to another program (comms.rs, proposals.rs): what an answer may say, how the text
//! of a record is made ready for it, and which tasks and files no road may name. Rust counterpart of
//! `src/harness/comms-text.js`.
use crate::fold::fold;
use crate::index::{maybe, Harness};
use crate::tools;
use liminal_base::pattern::Pattern;
use liminal_base::{js, Fail, Res};
use std::sync::LazyLock;

/// Why a call of a client was not answered as asked. Only a sentence made as `Say` reaches a client:
/// the text of any other error can hold a path, an address or a name.
pub(crate) enum Not { Say(String), Refused, Other(Fail) }
impl From<Fail> for Not { fn from(e: Fail) -> Self { Self::Other(e) } }
pub(crate) type Told<T> = Result<T, Not>;
macro_rules! say { ($($t:tt)*) => { return Err($crate::comms_text::Not::Say(format!($($t)*))) } }
pub(crate) use say;
pub(crate) const NO_PROJECT: &str = "There is no such project here.";

/// Keys are taken out before anything is measured or cut, so that a cut never leaves half of one.
pub(crate) fn clean(text: &str) -> String {
    static KEY: LazyLock<Pattern> = LazyLock::new(|| Pattern::new("-----BEGIN [A-Z ]*PRIVATE KEY-----"));
    let s = tools::redact(text);
    if !s.contains("-----BEGIN ") { return s; }
    let chars: Vec<char> = s.chars().collect();
    match KEY.find(&chars, 0).and_then(|f| f.at(0)) { Some((a, _)) => chars[..a].iter().collect::<String>() + "[redacted secret]", None => s }
}
pub(crate) fn whole(text: &str, max: usize) -> &str { js::head(text, max) }
/// `text.replace(/\s+/g, ' ')`.
pub(crate) fn flow(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut space = false;
    for c in text.chars() { if js::is_space(c) { if !space { out.push(' '); } space = true; } else { out.push(c); space = false; } }
    out
}
pub(crate) fn one_line(text: &str, max: usize) -> String { let s = flow(&clean(text)); let s = js::trim(&s); if js::len(s) > max { format!("{}…", whole(s, max)) } else { s.into() } }
/// `n.toLocaleString('en-US')`.
pub(crate) fn grouped(n: i64) -> String {
    let d = n.unsigned_abs().to_string();
    let mut out = String::from(if n < 0 { "-" } else { "" });
    for (i, c) in d.chars().enumerate() { if i > 0 && (d.len() - i) % 3 == 0 { out.push(','); } out.push(c); }
    out
}
/// The system's code at the start of a file error's words.
pub(crate) fn code(e: &Fail) -> Option<&str> { e.0.split_once(':').map(|p| p.0).filter(|c| c.len() > 1 && c.starts_with('E') && c.bytes().all(|b| b.is_ascii_uppercase())) }

/// The tasks no road may show, as a table to select from: each task that was handed a contact's record
/// or is filed on one, and each summary of a memory layer that is not served; then all tasks below
/// those (they were handed the text on) and all above (they were handed the answer).
pub(crate) const HIDDEN: &str = "WITH RECURSIVE held(id) AS (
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
