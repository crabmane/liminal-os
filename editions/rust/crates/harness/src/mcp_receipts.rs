//! One local lookup of receipt evidence over the Model Context Protocol, from both of its ends: the
//! read-only server over ONE profile named by the caller (`scripts/mcp-receipts.js`), and the client
//! that asks it (`src/core/mcp-client.js`). No listeners, external calls, private notes, source content
//! or model routes.
//!
//! The original starts its server as a second process. This edition's program is one file, so the
//! server runs on a thread of its own and the two speak over the same kind of pipe, with the same
//! messages and the same limits of time and size.
use crate::comms::{NoAnswer, Said};
use crate::mcp_wire::{serve_lines, Session, VERSIONS};
use liminal_base::{fail, files, js, json, Db, Fail, Res, Value};
use std::io::{BufRead, BufReader, Read, Write};
use std::path::Path;
use std::sync::mpsc;
use std::time::Duration;

const LIMIT: usize = 32_768;
const MOST: u64 = 64_000;
const TIME: Duration = Duration::from_millis(3500);

fn safe(id: &Value, payload: &str, counts: bool) -> Res<Value> {
    let p = js::read(payload)?;
    let whole = |k: &str| p[k].is_null() || p[k].as_array().is_some_and(|l| l.iter().all(|x| !x.is_null()));
    if p.is_null() || (counts && !(whole("before") && whole("after"))) { fail!("This receipt cannot be read."); }
    let known = |k: &str, l: &[&str]| p[k].as_str().filter(|v| l.contains(v)).unwrap_or("unknown").to_owned();
    let mut out = json!({ "id": id, "mode": known("mode", &["scripted-offline", "scheduled-offline", "local-ollama", "local-model-attempt", "workflow-offline", "workflow-graph"]), "status": known("status", &["review", "choice", "blocked"]) });
    if counts {
        let n = |k: &str, there: bool| p[k].as_array().map_or(0, |l| l.iter().filter(|x| x["exists"] == there).count());
        for (k, v) in [("brokenBefore", n("before", false).into()), ("checkedAfter", n("after", true).into()), ("patchAvailable", p["patch"].is_string().into())] { out[k] = v; }
    }
    Ok(out)
}
/// The receipts of one profile, as two tools that only read.
pub fn session(db: &Db) -> Session<'_> {
    let tools = || Ok(vec![json!({ "name": "receipt_list", "description": "Read up to 20 receipt IDs and their verification status in this profile.", "inputSchema": { "type": "object", "properties": {}, "additionalProperties": false } }),
        json!({ "name": "receipt_evidence", "description": "Read counts and status from one receipt; no file contents or patch.", "inputSchema": { "type": "object", "properties": { "id": { "type": "integer", "minimum": 1 } }, "required": ["id"], "additionalProperties": false } })]);
    let no = |text: &str| Ok(Said { text: text.into(), is_error: true });
    Session::new(json!({ "name": "liminal-receipts", "version": "0.3.0" }), "", tools, move |name, args, _| {
        let given = args.as_object().map_or(0, |m| m.len());
        let row = |r: &liminal_base::Map<String, Value>, counts| safe(&r["id"], r["payload"].as_str().unwrap_or(""), counts);
        let text = match name {
            "receipt_list" if given == 0 => js::stringify(&db.all("SELECT id,payload FROM receipts ORDER BY id DESC LIMIT 20", &[])?.iter().map(|r| row(r, false)).collect::<Res<Vec<_>>>()?.into()),
            "receipt_evidence" if given == 1 && js::safe_int(&args["id"]).is_some_and(|n| n >= 1) => match db.get("SELECT id,payload FROM receipts WHERE id=?", &[args["id"].clone()])? { Some(r) => js::stringify(&row(&r, true)?), None => return no("Receipt not found in this profile.") },
            "receipt_list" | "receipt_evidence" => return no("These arguments are not allowed for this tool."),
            _ => return Err(NoAnswer::Unknown),
        };
        Ok(Said { text, is_error: false })
    })
}
/// The profile's own database, opened for reading only.
pub fn open(profile: &Path) -> Res<Db> {
    let file = std::path::absolute(profile)?.join("mall.db");
    if files::real(&file)? != file || !std::fs::symlink_metadata(&file)?.is_file() { fail!("Expected a real local receipt database."); }
    Db::read_only(&file)
}

/// The handshake, the list and one call, as a client of any server that offers `receipt_evidence`.
fn lookup(input: impl Read, mut output: impl Write, receipt: i64) -> Option<Value> {
    let mut lines = BufReader::new(input.take(MOST + 1)).lines();
    let mut read = 0;
    let mut ask = |id: i64, method: &str, params: Option<Value>, first: Option<&str>| -> Option<Value> {
        if let Some(note) = first { writeln!(output, "{}", json!({ "jsonrpc": "2.0", "method": note })).ok()?; }
        let mut m = json!({ "jsonrpc": "2.0", "id": id, "method": method });
        if let Some(p) = params { m["params"] = p; }
        writeln!(output, "{}", js::stringify(&m)).ok()?;
        let line = lines.next()?.ok()?;
        read += line.len() as u64 + 1;
        if read > MOST { return None; }
        let mut r = js::parse(&line)?;
        (r["jsonrpc"] == "2.0" && r["id"] == id && !js::truthy(&r["error"])).then(|| r["result"].take())
    };
    let hello = ask(1, "initialize", Some(json!({ "protocolVersion": VERSIONS[1], "capabilities": {}, "clientInfo": { "name": "liminal-desktop", "version": "0.3.1" } })), None)?;
    if hello["protocolVersion"] != VERSIONS[1] { return None; }
    if !ask(2, "tools/list", None, Some("notifications/initialized"))?["tools"].as_array()?.iter().any(|t| t["name"] == "receipt_evidence") { return None; }
    let said = ask(3, "tools/call", Some(json!({ "name": "receipt_evidence", "arguments": { "id": receipt } })), None)?;
    if js::truthy(&said["isError"]) { return None; }
    let value = js::parse(said["content"][0]["text"].as_str()?)?;
    (value["id"] == receipt && ["brokenBefore", "checkedAfter"].iter().all(|k| value[*k].as_f64().is_some_and(|n| n.fract() == 0.0))).then_some(value)
}
/// Looks up one receipt of a profile, once the owner approved exactly that.
pub fn evidence(profile: &Path, receipt: &Value, approved: bool) -> Res<Value> {
    let Some(receipt) = js::safe_int(receipt).filter(|r| approved && profile.is_absolute() && *r >= 1) else { fail!("Approve one local receipt lookup.") };
    let ((theirs, to_them), (ours, to_us)) = (std::io::pipe()?, std::io::pipe()?);
    let folder = profile.to_owned();
    let server = std::thread::spawn(move || { if let Ok(db) = open(&folder) { serve_lines(&session(&db), theirs, to_us, std::io::sink(), LIMIT); } });
    let (done, answer) = mpsc::channel();
    std::thread::spawn(move || { let _ = done.send(lookup(ours, to_them, receipt)); });
    let found = answer.recv_timeout(TIME);
    // Settled only once the server has let go of the profile, unless it is what does not answer.
    if found.is_ok() { let _ = server.join(); }
    found.ok().flatten().ok_or_else(|| Fail::new("The bundled MCP server did not return verified receipt evidence."))
}
