//! Counting one exported session file (session_capture_panel.gd): how many records of each kind it holds,
//! how many ended well, and the first and last time. The file is read once, at a press, by its typed path.
//! Nothing of it is shown or kept but the counts, and neither program is started.
use super::*;
use liminal_base::Value;
use liminal_worlds::session_capture as counts;

/// The counts as lines of plain text.
pub fn told(x: &Value) -> Vec<String> {
    let ended = x.get("errorResults").is_some();
    let kinds: Vec<String> = x["events"].as_object().into_iter().flatten().map(|(k, v)| format!("{k}: {}", word(v))).collect();
    let mut out = vec![format!("{} · {} · {} unrecognized", if ended { "Claude Code" } else { "Codex" }, plural(n(x, "totalEvents"), "record", "records"), n(x, "unknownEvents")), kinds.join(" · ")];
    out.push(if n(x, "timestampCount") == 0 { "No supported UTC timestamps in this file.".into() } else { format!("{} to {} ({})", s(x, "firstTimestamp"), s(x, "lastTimestamp"), plural(n(x, "timestampCount"), "timestamped record", "timestamped records")) });
    if ended { out.push(format!("{} · {}", plural(n(x, "successfulResults"), "successful result record", "successful result records"), plural(n(x, "errorResults"), "error result record", "error result records"))); }
    out
}
#[derive(Default)]
pub struct Capture { form: Form, found: Vec<String> }
impl Tool for Capture {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        c.door(ui, "Back to the railway", "railway");
        quiet(ui, "Name a file that Claude Code or Codex wrote out as JSON lines. No prompt, answer, name, path or ID from the file is shown or kept. A file may hold up to 1 MiB and 5,000 lines.");
        let tool = self.form.pick(ui, true, "Written by", &options([("claude", "Claude Code"), ("codex", "Codex")]), "claude");
        let path = self.form.line(ui, true, "Whole path of the session file (.jsonl)", 1000, "", "/…/session.jsonl");
        if main_button(ui, !path.trim().is_empty(), "Read and count this file", "Read and count this file") {
            self.found = match counts::read(path.trim(), &tool) { Ok(x) => { *c.say = "Counted. Nothing from the file was kept.".into(); told(&x) } Err(e) => vec![e.0] };
        }
        for l in &self.found { ui.label(l); }
    }
}
