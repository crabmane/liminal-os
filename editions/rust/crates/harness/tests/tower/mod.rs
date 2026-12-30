//! The Communications Tower against what the original answered: accesses, every road of a client, its
//! proposals and the owner's decisions.
use liminal_base::replay::{run, Stage, Subject};
use liminal_base::{js, json, Clock, Res, Value};
use liminal_harness::comms::{restore_comms, NoAnswer, Said};
use liminal_harness::{Harness, How};
use super::World;

struct Tower { w: World, secrets: Vec<String> }
fn s(a: &[Value], i: usize) -> &str { a.get(i).and_then(Value::as_str).unwrap_or("") }
fn v(a: &[Value], i: usize) -> &Value { a.get(i).unwrap_or(&Value::Null) }
fn said(r: Result<Said, NoAnswer>) -> Value {
    match r { Ok(Said { text, is_error: false }) => json!({ "text": text }), Ok(Said { text, .. }) => json!({ "text": text, "isError": true }), Err(e) => json!({ "refused": e.code().unwrap_or("failed"), "message": e.to_string() }) }
}
/// A long text is recorded by its length, its digest and its end.
fn short(v: Value) -> Value {
    match v {
        Value::String(t) if js::len(&t) > 1500 => { let units: Vec<u16> = t.encode_utf16().collect(); json!(["long", units.len(), js::sha256(&t), String::from_utf16_lossy(&units[units.len() - 150..])]) }
        Value::Array(l) => l.into_iter().map(short).collect(),
        Value::Object(m) => m.into_iter().map(|(k, x)| (k, short(x))).collect::<liminal_base::Map<_, _>>().into(),
        v => v,
    }
}
fn comms(h: &Harness, f: &str, a: &[Value]) -> Res<Value> {
    Ok(match f {
        "normalize" => h.normalize_grant(&a[0])?,
        "create" => h.create_grant(&a[0])?.grant.to_json(),
        "grants" => h.grants()?.iter().map(|g| g.to_json()).collect(),
        "grant" => h.grant(s(a, 0))?.to_json(),
        "revoke" => h.revoke_grant(s(a, 0))?.to_json(),
        "check" => match h.grant_opens(s(a, 0), a.get(1).and_then(Value::as_str)) {
            Ok(g) if a.len() < 3 || g.project_id.is_none() || g.project_id.as_deref() == a[2].as_str() => g.to_json(),
            Err(NoAnswer::Failed(e)) => return Err(e),
            _ => return Err(liminal_base::Fail(NoAnswer::Refused.to_string())),
        },
        "calls" => h.client_calls(a.first().and_then(Value::as_i64).unwrap_or(100))?.into(),
        "view" => h.comms_view()?,
        "requests" => h.proposals(v(a, 0)["status"].as_str().unwrap_or("pending"))?.into(),
        "waiting" => h.proposals_waiting()?.into(),
        "decide" => h.decide_proposal(s(a, 0), s(a, 1), a.get(2).map(|m| m.as_str().unwrap_or("")))?,
        "call" => match h.client_call(s(a, 0), s(a, 1), &a[2]) { Err(e) => return Err(liminal_base::Fail(e.to_string())), r => said(r) },
        "tools" => h.grant_tools(s(a, 0))?.into(),
        _ => panic!("no {f}"),
    })
}
impl Tower {
    fn answer(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        let (h, dir) = (&self.w.h, &self.w.dir);
        let asked = |a: &[Value]| said(h.client_call(s(a, 0), s(a, 1), v(a, 2)));
        Ok(match op {
            "comms.open" => {
                let made = h.create_grant(&a[0])?;
                let whole = made.secret.strip_prefix("lmcp_").is_some_and(|t| t.len() == 43 && t.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_'));
                self.secrets.push(made.secret);
                json!({ "grant": made.grant.to_json(), "whole": whole })
            }
            "comms.openMany" => {
                let most = a[1].as_u64().expect("times");
                for n in 0..most { let mut x = a[0].clone(); x["name"] = format!("n{n}").into(); if let Err(e) = h.create_grant(&x) { return Ok(json!([n, e.0])); } }
                json!([most])
            }
            "comms.auth" => { let secret = a[0].as_u64().map(|n| self.secrets[n as usize].clone() + s(a, 1)).or_else(|| a[0].as_str().map(Into::into)); h.authenticate_grant(secret.as_deref())?.into() }
            "comms.ask" => asked(a),
            "comms.asks" => {
                let mut seen = liminal_base::Map::new();
                for _ in 0..a[1].as_u64().expect("times") {
                    let r = asked(a[0].as_array().expect("a call"));
                    let k = r["message"].as_str().map_or_else(|| format!("{}{}", if r["isError"] == true { "! " } else { "" }, r["text"].as_str().unwrap_or("")), Into::into);
                    let n = seen.get(&k).and_then(Value::as_i64).unwrap_or(0) + 1;
                    seen.insert(k, n.into());
                }
                seen.into()
            }
            "comms.repeat" => { let mut args = a[2].clone(); args[s(a, 3)] = s(a, 4).repeat(a[5].as_u64().expect("times") as usize).into(); asked(&[a[0].clone(), a[1].clone(), args]) }
            "fillText" => { let (piece, n) = (s(a, 1), a[2].as_u64().expect("size") as usize); std::fs::write(dir.join(s(a, 0)), &piece.repeat(n.div_ceil(piece.len()))[..n])?; Value::Null }
            // Another process that has the same world open.
            "comms.elsewhere" => { let o = Harness::open(&dir.join("world"), self.w.clock.clone(), How { attach: true, ..How::default() })?; comms(&o, s(a, 0), &a[1..])? }
            "comms.restore" => { restore_comms(h.db(), Clock::now(&self.w.clock))?; Value::Null }
            #[cfg(unix)]
            "link" => { std::os::unix::fs::symlink(s(a, 1), dir.join(s(a, 0)))?; Value::Null }
            "hardLink" => { std::fs::hard_link(dir.join(s(a, 1)), dir.join(s(a, 0)))?; Value::Null }
            // The database refuses every write while this one call is made.
            "refusing" => {
                h.db().exec("PRAGMA query_only=1")?;
                let r = self.answer(s(a, 0), a[1].as_array().expect("arguments"));
                self.w.h.db().exec("PRAGMA query_only=0")?;
                r?
            }
            "office.view" => h.approval_view()?,
            _ => match op.strip_prefix("comms.") { Some(f) => comms(h, f, a)?, None => self.w.call(op, a)? },
        })
    }
}
impl Subject for Tower {
    fn open(x: &Stage) -> Res<Self> { Ok(Self { w: World::open(x, How::default())?, secrets: vec![] }) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> { self.answer(op, a).map(short) }
}
#[cfg(unix)] // a case makes a link
#[test] fn accesses_and_their_roads_answer_as_recorded() { assert_eq!(run::<Tower>(include_str!("../../../../cases/harness-comms.json")), 9); }
#[cfg(unix)]
#[test] fn proposals_answer_as_recorded() { assert_eq!(run::<Tower>(include_str!("../../../../cases/harness-clients.json")), 7); }
