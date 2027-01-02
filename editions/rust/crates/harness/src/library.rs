//! The library: documents on the shelves of agents, departments, projects and the colony. A
//! document's text is kept whole, with its last earlier wordings; what agents are handed are its
//! parts, which are memories. Rust counterpart of `src/harness/library.js`.
use crate::check::{from_one, id, stamp, untrusted, untrusted_with};
use crate::events::About;
use crate::index::{maybe, text, whole, Harness, Row};
use crate::memory::{chunks, clean_title, fields, one_of, plain_text, table, words, MAX_MEMORIES, SCOPES, TITLE_MAX};
use crate::tools;
use liminal_base::{fail, ids, js, json, Db, Res, Value};
use std::collections::{HashMap, HashSet};

pub const KINDS: &[&str] = &["reference", "policy", "procedure", "report", "research", "contract", "brand", "note"];
const VIAS: &[&str] = &["context", "recall", "summary"];
const DOCUMENTS: i64 = 500;
const REVISIONS: i64 = 5;
const BYTES: usize = 1024 * 1024;
const PARTS: usize = 400;
const ALL_BYTES: i64 = 64 * 1024 * 1024;
const RECENT: i64 = 100;

/// A document's text as it is stored, and whether a secret in it was masked.
fn text_of(v: Option<&Value>) -> Res<(String, bool)> {
    let v = v.and_then(Value::as_str).unwrap_or("");
    if js::trim(v).is_empty() { fail!("The document is empty."); }
    if v.len() > BYTES { fail!("A document may be at most {} KB.", BYTES / 1024); }
    if v.contains('\0') { fail!("That looks like a binary file, not text."); }
    let raw = plain_text(v);
    let body = tools::redact(&raw);
    let masked = body != raw;
    Ok((body, masked))
}
fn kind_of(v: &Value) -> Res<&str> { match one_of(Some(v), KINDS) { Some(k) => Ok(k), None => fail!("A document type is one of: {}.", KINDS.join(", ")) } }
fn part_title(name: &str, i: usize, n: usize) -> String { if n > 1 { js::head(&format!("{name} · part {} of {n}", i + 1), TITLE_MAX).into() } else { name.into() } }

/// Whether a text is these parts in this order, whatever space stands between and inside them.
fn made(text: &str, parts: &[String]) -> bool {
    let whole = words(text);
    let mut rest = whole.as_str();
    for p in parts {
        let q = words(p);
        match rest.strip_prefix(q.as_str()).or_else(|| rest.strip_prefix(' ').and_then(|r| r.strip_prefix(q.as_str()))) { Some(r) => rest = r, None => return false }
    }
    rest.is_empty()
}
fn space(t: &str) -> usize { t.len() - t.trim_start_matches(js::is_space).len() }
/// Where a part ends when it stands at the start of `t`, whatever space is between its words.
fn stands(t: &str, part: &str) -> Option<usize> {
    let mut at = 0;
    for (i, w) in part.split(js::is_space).filter(|w| !w.is_empty()).enumerate() {
        if i > 0 { let gap = space(&t[at..]); if gap == 0 { return None; } at += gap; }
        at += t[at..].strip_prefix(w).map(|_| w.len())?;
    }
    Some(at)
}
fn find(t: &str, from: usize, part: &str) -> Option<usize> {
    let first = part.split(js::is_space).find(|w| !w.is_empty())?;
    t[from..].char_indices().map(|(i, _)| from + i).find(|i| t[*i..].starts_with(first) && stands(&t[*i..], part).is_some())
}
/// The document's text after its parts changed: what was not touched stays as it was written. Where
/// that cannot be told, the parts are joined.
fn rebuilt(text: &str, parts: &[String], count: usize) -> String {
    follow(text, parts, count).filter(|t| made(t, parts)).unwrap_or_else(|| parts.join("\n\n"))
}
fn follow(text: &str, parts: &[String], count: usize) -> Option<String> {
    if parts.len() > count || parts.iter().any(|p| js::trim(p).is_empty()) { return None; }
    let edit = parts.len() == count; // otherwise a part was removed
    let (mut out, mut at, mut changed, mut i) = (String::new(), 0, 0, 0);
    while i < parts.len() {
        let lead = space(&text[at..]);
        if let Some(n) = stands(&text[at + lead..], &parts[i]) { out.push_str(&text[at..at + lead + n]); at += lead + n; i += 1; continue; }
        changed += 1;
        if changed > count + 1 { return None; }
        if edit {
            if changed > 1 { return None; } // one part is edited at a time
            let k = match parts.get(i + 1) { Some(next) => find(text, at, next)?, None => text.len() };
            let old = &text[at..k];
            let lead = space(old);
            let tail = if old.len() > lead { &old[old.trim_end_matches(js::is_space).len()..] } else { "" };
            out.push_str(&old[..lead]);
            out.push_str(&parts[i]);
            out.push_str(tail);
            at = k;
            i += 1;
        } else {
            at = find(text, at, &parts[i])?; // this part stands here: it is taken on the next turn
            out.truncate(out.trim_end_matches(js::is_space).len());
            if !out.is_empty() { out.push_str("\n\n"); }
        }
    }
    let rest = &text[at..];
    if edit && !js::trim(rest).is_empty() { return None; }
    out.push_str(&rest[rest.trim_end_matches(js::is_space).len()..]);
    Some(out)
}

/// Which documents to list. All of it is optional.
#[derive(Clone, Copy, Default)]
pub struct Shelf<'a> { pub scope: Option<&'a str>, pub owner: Option<&'a str>, pub kind: Option<&'a str> }

impl Harness {
    fn document_row(&self, id: &str) -> Res<Row> { match self.row("SELECT * FROM library_documents WHERE id=?", &[id.into()])? { Some(r) => Ok(r), None => fail!("No such document.") } }
    fn document_shape(&self, r: &Row) -> Res<Value> {
        Ok(json!({ "id": r["id"], "scope": r["scope"], "ownerId": r["owner_id"], "ownerName": self.owner_name(&text(r, "scope"), maybe(r, "owner_id"))?, "name": r["name"], "kind": r["kind"], "revision": r["revision"], "parts": r["parts"], "bytes": r["bytes"], "sha256": r["sha256"], "createdAt": r["created_at"], "updatedAt": r["updated_at"],
            "retrievals": self.db().int("SELECT COUNT(*) n FROM memory_uses WHERE document_id=?", &[r["id"].clone()])? }))
    }
    /// One document with its text and what is kept of its earlier wordings.
    pub fn document(&self, id: &str) -> Res<Value> {
        let r = self.document_row(id)?;
        let mut out = self.document_shape(&r)?;
        out["body"] = r["body"].clone();
        out["revisions"] = self.rows("SELECT revision, name, sha256, bytes, changed_at FROM library_revisions WHERE document_id=? ORDER BY revision DESC", &[id.into()])?.iter().map(|v| json!({ "revision": v["revision"], "name": v["name"], "sha256": v["sha256"], "bytes": v["bytes"], "at": v["changed_at"] })).collect();
        Ok(out)
    }
    /// The text of one wording, the present one included.
    pub fn document_wording(&self, id: &str, revision: &Value) -> Res<Value> {
        let d = self.document_row(id)?;
        let n = js::safe_int(revision);
        let r = if n == Some(whole(&d, "revision")) { Some(d) } else { n.map(|n| self.row("SELECT revision, name, body FROM library_revisions WHERE document_id=? AND revision=?", &[id.into(), n.into()])).transpose()?.flatten() };
        match r { Some(r) => Ok(json!({ "revision": r["revision"], "name": r["name"], "body": r["body"] })), None => fail!("That wording is not kept.") }
    }
    pub fn documents(&self, shelf: Shelf<'_>) -> Res<Value> {
        if shelf.scope.is_some_and(|s| !SCOPES.contains(&s)) { fail!("A shelf is agent, department, project or colony."); }
        if let Some(k) = shelf.kind { kind_of(&k.into())?; }
        let owner = match (shelf.scope, shelf.owner.filter(|o| !o.is_empty())) { (Some(s), Some(o)) if s != "colony" => self.memory_owner(Some(s), Some(o))?, _ => None };
        let list = self.rows(&format!("SELECT * FROM library_documents WHERE (?1 IS NULL OR scope=?1) AND (?2 IS NULL OR owner_id=?2) AND (?3 IS NULL OR kind=?3) ORDER BY updated_at DESC, id LIMIT {DOCUMENTS}"), &[shelf.scope.into(), owner.into(), shelf.kind.into()])?.iter().map(|r| self.document_shape(r)).collect::<Res<Vec<_>>>()?;
        Ok(json!({ "documents": list, "kinds": KINDS, "limits": { "documents": DOCUMENTS, "kb": BYTES / 1024, "revisions": REVISIONS }, "total": self.document_count()?, "loose": self.db().int("SELECT COUNT(*) n FROM memories WHERE source='document' AND document_id IS NULL", &[])? }))
    }
    fn document_count(&self) -> Res<i64> { self.db().int("SELECT COUNT(*) n FROM library_documents", &[]) }
    fn document_named(&self, scope: Option<&str>, owner: Option<&str>, name: &str) -> Res<Option<Row>> { self.row("SELECT * FROM library_documents WHERE scope=? AND owner_id IS ? AND lower(name)=lower(?) ORDER BY created_at LIMIT 1", &[scope.into(), owner.into(), name.into()]) }
    fn library_bytes(&self) -> Res<i64> { self.db().int("SELECT (SELECT COALESCE(SUM(bytes),0) FROM library_documents) + (SELECT COALESCE(SUM(bytes),0) FROM library_revisions) AS n", &[]) }
    fn library_room(&self, bytes: i64, parts: usize, freed: i64) -> Res<()> {
        if parts > PARTS { fail!("A document may make at most {PARTS} memories."); }
        if self.memory_count()? - freed + parts as i64 > MAX_MEMORIES { fail!("A world holds at most {MAX_MEMORIES} memories. Delete or consolidate some first."); }
        if self.library_bytes()? + bytes > ALL_BYTES { fail!("The library holds at most {} MB of text with its earlier wordings. Remove a document first.", ALL_BYTES / (1024 * 1024)); }
        Ok(())
    }
    fn write_parts(&self, document: &str, scope: &Value, owner: &Value, name: &str, list: &[String]) -> Res<Vec<Value>> {
        list.iter().enumerate().map(|(i, body)| Ok(self.new_memory(&json!({ "scope": scope, "ownerId": owner, "title": part_title(name, i, list.len()), "body": body, "source": "document", "sourceRef": name }), Some(document))?["id"].clone())).collect()
    }
    fn drop_parts(&self, id: &Value) -> Res<()> { for sql in ["DELETE FROM memory_versions WHERE memory_id IN (SELECT id FROM memories WHERE document_id=?)", "DELETE FROM memories WHERE document_id=?"] { self.run(sql, std::slice::from_ref(id))?; } Ok(()) }
    fn drop_document(&self, id: &Value) -> Res<()> { for sql in ["DELETE FROM library_revisions WHERE document_id=?", "DELETE FROM library_documents WHERE id=?"] { self.run(sql, std::slice::from_ref(id))?; } Ok(()) }
    fn keep_wording(&self, d: &Row) -> Res<()> {
        self.run("INSERT OR REPLACE INTO library_revisions(document_id,revision,name,body,sha256,bytes,changed_at) VALUES(?,?,?,?,?,?,?)", &["id", "revision", "name", "body", "sha256", "bytes", "updated_at"].map(|k| d[k].clone()))?;
        self.run("DELETE FROM library_revisions WHERE document_id=? AND revision<=?", &[d["id"].clone(), (whole(d, "revision") - REVISIONS).into()])
    }
    fn with_parts(&self, id: &str, parts: Vec<Value>, redacted: bool) -> Res<Value> {
        let mut out = self.document(id)?;
        out["ids"] = parts.into();
        out["redacted"] = redacted.into();
        Ok(out)
    }

    pub fn add_document(&self, input: &Value) -> Res<Value> {
        let Some(m) = fields(input, &["scope", "ownerId", "name", "kind", "text"]) else { fail!("Invalid document.") };
        let said = |k: &str| m.get(k).and_then(Value::as_str);
        let scope = said("scope");
        let owner = self.memory_owner(scope, said("ownerId"))?;
        let name = tools::redact(&clean_title(m.get("name"))?);
        let kind = m.get("kind").filter(|k| !k.is_null()).map_or(Ok("reference"), kind_of)?;
        let (body, redacted) = text_of(m.get("text"))?;
        let list = chunks(&body);
        if list.is_empty() { fail!("The document is empty."); }
        if self.document_named(scope, owner.as_deref(), &name)?.is_some() { fail!("This shelf already has a document named “{name}”. Revise that one, or choose another name."); }
        if self.document_count()? >= DOCUMENTS { fail!("The library holds at most {DOCUMENTS} documents. Remove one first."); }
        self.library_room(body.len() as i64, list.len(), 0)?;
        let (id, at) = (ids::uuid(), self.now());
        let parts = self.events.transaction(|| {
            self.run("INSERT INTO library_documents(id,scope,owner_id,name,kind,body,sha256,bytes,parts,revision,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,1,?,?)",
                &[id.as_str().into(), scope.into(), owner.clone().into(), name.as_str().into(), kind.into(), body.as_str().into(), js::sha256(&body).into(), body.len().into(), list.len().into(), at.into(), at.into()])?;
            let parts = self.write_parts(&id, &scope.into(), &owner.clone().into(), &name, &list)?;
            self.events.append("memory.ingested", json!({ "scope": scope, "document": name, "count": list.len(), "redacted": redacted }), About::default())?;
            Ok(parts)
        })?;
        self.with_parts(&id, parts, redacted)
    }
    /// A new text or name is a new wording: the earlier one is kept and the parts are written again.
    pub fn revise_document(&self, id: &str, input: &Value) -> Res<Value> {
        let Some(m) = fields(input, &["name", "kind", "text"]) else { fail!("Invalid document change.") };
        let d = self.document_row(id)?;
        let had = |k: &str| text(&d, k);
        let name = m.get("name").map_or_else(|| Ok(had("name")), |v| clean_title(Some(v)).map(|t| tools::redact(&t)))?;
        let kind = m.get("kind").map_or_else(|| Ok(had("kind")), |v| kind_of(v).map(Into::into))?;
        let (body, redacted) = m.get("text").map_or_else(|| Ok((had("body"), false)), |v| text_of(Some(v)))?;
        let wording = body != had("body") || name != had("name");
        if !wording && kind == had("kind") { return self.with_parts(id, Vec::new(), false); }
        if name.to_lowercase() != had("name").to_lowercase() && self.document_named(d["scope"].as_str(), d["owner_id"].as_str(), &name)?.is_some() { fail!("This shelf already has a document named “{name}”."); }
        let list = chunks(&body);
        if list.is_empty() { fail!("The document is empty."); }
        let revision = whole(&d, "revision");
        if wording {
            let falls = self.db().int("SELECT COALESCE(SUM(bytes),0) n FROM library_revisions WHERE document_id=? AND revision<=?", &[id.into(), (revision - REVISIONS).into()])?;
            self.library_room(body.len() as i64 - falls, list.len(), whole(&d, "parts"))?;
        }
        let (at, next) = (self.now(), revision + i64::from(wording));
        let parts = self.events.transaction(|| {
            let mut parts = Vec::new();
            if wording {
                self.keep_wording(&d)?;
                self.drop_parts(&d["id"])?;
                parts = self.write_parts(id, &d["scope"], &d["owner_id"], &name, &list)?;
            }
            self.run("UPDATE library_documents SET name=?, kind=?, body=?, sha256=?, bytes=?, parts=?, revision=?, updated_at=? WHERE id=?",
                &[name.as_str().into(), kind.as_str().into(), body.as_str().into(), js::sha256(&body).into(), body.len().into(), list.len().into(), next.into(), at.into(), id.into()])?;
            self.events.append("library.revised", json!({ "scope": d["scope"], "document": name, "kind": kind, "revision": next, "count": list.len(), "redacted": redacted }), About::default())?;
            Ok(parts)
        })?;
        self.with_parts(id, parts, redacted)
    }
    /// Adds a document, or revises the one of that name on the same shelf.
    pub fn file_document(&self, input: &Value) -> Res<Value> {
        let owner = self.memory_owner(input["scope"].as_str(), input["ownerId"].as_str())?;
        match self.document_named(input["scope"].as_str(), owner.as_deref(), &tools::redact(&clean_title(input.get("name"))?))? {
            Some(d) => self.revise_document(&text(&d, "id"), &if input["kind"].is_null() { json!({ "text": input["text"] }) } else { json!({ "text": input["text"], "kind": input["kind"] }) }),
            None => self.add_document(&json!({ "scope": input["scope"], "ownerId": input["ownerId"], "name": input["name"], "text": input["text"], "kind": input["kind"] })),
        }
    }
    /// Files the documents taken in before there was a library, where the owner asks. One whose name
    /// is taken or that is too large stays loose. Returns how many were filed and how many left.
    pub fn adopt_documents(&self) -> Res<(usize, usize)> {
        let groups = self.rows("SELECT scope, owner_id, source_ref, MIN(created_at) AS c, MAX(updated_at) AS u FROM memories WHERE source='document' AND document_id IS NULL AND source_ref IS NOT NULL AND trim(source_ref)<>'' GROUP BY scope, owner_id, source_ref ORDER BY c", &[])?;
        self.events.transaction(|| {
            let (mut filed, mut left) = (0, 0);
            for g in &groups {
                let rows = self.rows("SELECT id, body FROM memories WHERE source='document' AND document_id IS NULL AND scope=? AND owner_id IS ? AND source_ref=? ORDER BY n", &["scope", "owner_id", "source_ref"].map(|k| g[k].clone()))?;
                let (name, body) = (text(g, "source_ref"), rows.iter().map(|r| text(r, "body")).collect::<Vec<_>>().join("\n\n"));
                let fits = clean_title(g.get("source_ref")).is_ok_and(|t| t == name) && !js::trim(&body).is_empty() && body.len() <= BYTES && rows.len() <= PARTS && self.document_named(g["scope"].as_str(), g["owner_id"].as_str(), &name)?.is_none()
                    && self.document_count()? < DOCUMENTS && self.library_bytes()? + body.len() as i64 <= ALL_BYTES;
                if !fits { left += 1; continue; }
                let id = ids::uuid();
                self.run("INSERT INTO library_documents(id,scope,owner_id,name,kind,body,sha256,bytes,parts,revision,created_at,updated_at) VALUES(?,?,?,?,'reference',?,?,?,?,1,?,?)",
                    &[id.as_str().into(), g["scope"].clone(), g["owner_id"].clone(), name.as_str().into(), body.as_str().into(), js::sha256(&body).into(), body.len().into(), rows.len().into(), g["c"].clone(), g["u"].clone()])?;
                for r in &rows { self.run("UPDATE memories SET document_id=? WHERE id=?", &[id.as_str().into(), r["id"].clone()])?; }
                self.events.append("library.filed", json!({ "scope": g["scope"], "document": name, "count": rows.len() }), About::default())?;
                filed += 1;
            }
            Ok((filed, left))
        })
    }
    /// Removed for good, with its parts and earlier wordings. Returns how many parts it had.
    pub fn remove_document(&self, id: &str) -> Res<i64> {
        let d = self.document_row(id)?;
        self.events.transaction(|| {
            self.drop_parts(&d["id"])?;
            self.drop_document(&d["id"])?;
            self.events.append("library.removed", json!({ "scope": d["scope"], "document": d["name"], "count": d["parts"] }), About::default())
        })?;
        Ok(whole(&d, "parts"))
    }
    /// A part was edited or deleted in the archive: the document's text follows, as a new wording.
    pub(crate) fn follow_parts(&self, document: &str) -> Res<()> {
        let Some(d) = self.row("SELECT * FROM library_documents WHERE id=?", &[document.into()])? else { return Ok(()) };
        let parts: Vec<String> = self.rows("SELECT body FROM memories WHERE document_id=? ORDER BY n", &[document.into()])?.iter().map(|r| text(r, "body")).collect();
        if parts.is_empty() {
            self.drop_document(&d["id"])?;
            return self.events.append("library.removed", json!({ "scope": d["scope"], "document": d["name"], "count": 0 }), About::default()).map(|_| ());
        }
        let count = whole(&d, "parts") as usize;
        let body = rebuilt(&text(&d, "body"), &parts, count);
        if d["body"] == body.as_str() && parts.len() == count { return Ok(()); }
        self.keep_wording(&d)?;
        self.run("UPDATE library_documents SET body=?, sha256=?, bytes=?, parts=?, revision=revision+1, updated_at=? WHERE id=?", &[body.as_str().into(), js::sha256(&body).into(), body.len().into(), parts.len().into(), self.now().into(), document.into()])?;
        self.events.append("library.revised", json!({ "scope": d["scope"], "document": d["name"], "kind": d["kind"], "revision": whole(&d, "revision") + 1, "count": parts.len(), "redacted": false }), About::default()).map(|_| ())
    }
    /// The documents of a layer that is being emptied; its memories are removed by the caller.
    pub(crate) fn clear_shelf(&self, scope: &str, owner: Option<&str>) -> Res<()> {
        let of = [scope.into(), owner.into()];
        for d in self.rows("SELECT name, parts FROM library_documents WHERE scope=? AND owner_id IS ? ORDER BY created_at, id", &of)? { self.events.append("library.removed", json!({ "scope": scope, "document": d["name"], "count": d["parts"] }), About::default())?; }
        self.run("DELETE FROM library_revisions WHERE document_id IN (SELECT id FROM library_documents WHERE scope=? AND owner_id IS ?)", &of)?;
        self.run("DELETE FROM library_documents WHERE scope=? AND owner_id IS ?", &of)
    }

    /// Records what a task was given, in the caller's transaction.
    pub(crate) fn record_uses(&self, task: &str, agent: &str, hits: &[Value], via: &str) -> Res<usize> {
        if !VIAS.contains(&via) || hits.is_empty() { return Ok(0); }
        let (at, mut documents) = (self.now(), HashSet::new());
        for m in hits {
            let document = &m["documentId"];
            let revision = if let Some(d) = document.as_str() { documents.insert(d); self.db().value("SELECT revision FROM library_documents WHERE id=?", std::slice::from_ref(document))? } else { Value::Null };
            self.run("INSERT INTO memory_uses(task_id,agent_id,memory_id,version,document_id,revision,via,at) VALUES(?,?,?,?,?,?,?,?)", &[task.into(), agent.into(), m["id"].clone(), m["version"].clone(), document.clone(), revision, via.into(), at.into()])?;
        }
        self.events.append("library.retrieved", json!({ "via": via, "count": hits.len(), "documents": documents.len() }), About::task(agent, task))?;
        Ok(hits.len())
    }
    fn uses(&self, rest: &str, args: &[Value]) -> Res<Vec<Value>> {
        Ok(self.rows(&format!("SELECT u.*, m.title, m.version AS current, d.name AS document, d.kind, d.revision AS doc_revision, t.title AS task, a.name AS agent FROM memory_uses u LEFT JOIN memories m ON m.id=u.memory_id LEFT JOIN library_documents d ON d.id=u.document_id
            LEFT JOIN tasks t ON t.id=u.task_id LEFT JOIN agents a ON a.id=u.agent_id {rest}"), args)?.iter().map(|r| {
            let gone = r["title"].is_null();
            let state = if gone { "gone" } else if r["current"] != r["version"] || !r["document_id"].is_null() && r["doc_revision"] != r["revision"] { "changed" } else { "current" };
            json!({ "memoryId": r["memory_id"], "title": r["title"], "version": r["version"], "current": if gone { Value::Null } else { r["current"].clone() }, "via": r["via"], "at": r["at"], "taskId": r["task_id"], "task": r["task"], "agentId": r["agent_id"], "agent": r["agent"],
                "documentId": r["document_id"], "document": r["document"], "kind": r["kind"], "revision": r["revision"], "currentRevision": r["doc_revision"], "state": state })
        }).collect())
    }
    /// Every memory a task was given, and whether it still says the same.
    pub fn memories_cited(&self, task: &str) -> Res<Vec<Value>> {
        if task.is_empty() { fail!("Choose a task."); }
        self.uses("WHERE u.task_id=? ORDER BY u.n", &[task.into()])
    }
    pub fn recent_retrievals(&self, limit: i64) -> Res<Vec<Value>> { self.uses(&format!("ORDER BY u.n DESC LIMIT {}", limit.clamp(1, RECENT)), &[]) }
}

/// For a restored backup: keeps the documents this file would have written, whose parts are their
/// text. The parts of any other stay as loose memories.
pub fn restore_library(db: &Db) -> Res<()> {
    let mut kept = HashMap::<String, i64>::new();
    let mut names = HashSet::new();
    for (r, bad) in untrusted(db, "SELECT rowid AS rid, * FROM library_documents ORDER BY created_at, id")? {
        let (scope, name, body) = (text(&r, "scope"), text(&r, "name"), text(&r, "body"));
        let shaped = !bad && (kept.len() as i64) < DOCUMENTS && id(&r["id"]).is_some() && SCOPES.contains(&scope.as_str()) && KINDS.contains(&text(&r, "kind").as_str()) && r["name"].is_string() && clean_title(r.get("name")).is_ok_and(|t| t == name)
            && r["body"].is_string() && !js::trim(&body).is_empty() && body.len() <= BYTES && !body.contains('\0') && from_one(&r["revision"]) && stamp(&r["created_at"]) && stamp(&r["updated_at"]);
        let owned = shaped && match table(&scope) { None => r["owner_id"].is_null(), Some(t) => r["owner_id"].is_string() && db.get(&format!("SELECT 1 FROM {t} WHERE id=?"), &[r["owner_id"].clone()])?.is_some() };
        let mut parts = Vec::new();
        if owned {
            db.run("UPDATE memories SET document_id=NULL WHERE document_id=? AND (source<>'document' OR scope<>? OR owner_id IS NOT ?)", &[r["id"].clone(), r["scope"].clone(), r["owner_id"].clone()])?;
            parts = untrusted_with(db, "SELECT body FROM memories WHERE document_id=? ORDER BY n", &[r["id"].clone()])?;
        }
        let bodies: Vec<String> = parts.iter().filter_map(|(p, _)| maybe(p, "body")).collect();
        let ok = !parts.is_empty() && bodies.len() == parts.len() && made(&body, &bodies) && names.insert(js::stringify(&json!([r["scope"], r["owner_id"], name.to_ascii_lowercase()])));
        if !ok {
            if r["id"].is_string() { for sql in ["UPDATE memories SET document_id=NULL WHERE document_id=?", "DELETE FROM library_revisions WHERE document_id=?"] { db.run(sql, &[r["id"].clone()])?; } }
            db.run("DELETE FROM library_documents WHERE rowid=?", &[r["rid"].clone()])?;
            continue;
        }
        db.run("UPDATE library_documents SET sha256=?, bytes=?, parts=? WHERE rowid=?", &[js::sha256(&body).into(), body.len().into(), parts.len().into(), r["rid"].clone()])?;
        kept.insert(text(&r, "id"), whole(&r, "revision"));
    }
    db.exec("UPDATE memories SET document_id=NULL WHERE document_id IS NOT NULL AND document_id NOT IN (SELECT id FROM library_documents)")?;
    for (v, bad) in untrusted(db, "SELECT rowid AS rid, document_id, revision, name, body, changed_at FROM library_revisions")? {
        let body = text(&v, "body");
        let ok = !bad && kept.get(&text(&v, "document_id")).is_some_and(|now| js::safe_int(&v["revision"]).is_some_and(|n| n >= 1 && n < *now && n > now - REVISIONS - 1)) && v["name"].is_string() && clean_title(v.get("name")).is_ok_and(|t| v["name"] == t.as_str()) && v["body"].is_string() && body.len() <= BYTES && stamp(&v["changed_at"]);
        if ok { db.run("UPDATE library_revisions SET sha256=?, bytes=? WHERE rowid=?", &[js::sha256(&body).into(), body.len().into(), v["rid"].clone()])?; } else { db.run("DELETE FROM library_revisions WHERE rowid=?", &[v["rid"].clone()])?; }
    }
    for (u, bad) in untrusted(db, "SELECT rowid AS rid, * FROM memory_uses")? {
        let ok = !bad && u["task_id"].is_string() && u["agent_id"].is_string() && db.get("SELECT 1 FROM tasks WHERE id=? AND agent_id=?", &[u["task_id"].clone(), u["agent_id"].clone()])?.is_some() && u["memory_id"].is_string() && from_one(&u["version"]) && one_of(u.get("via"), VIAS).is_some() && stamp(&u["at"])
            && if u["document_id"].is_null() { u["revision"].is_null() } else { u["document_id"].is_string() && from_one(&u["revision"]) };
        if !ok { db.run("DELETE FROM memory_uses WHERE rowid=?", &[u["rid"].clone()])?; }
    }
    Ok(())
}
