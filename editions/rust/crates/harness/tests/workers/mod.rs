//! Workers without their link, against what the original answered.
use super::*;
use liminal_harness::workers::{clean_caps, clean_name, clean_reply, forget_state, join_code, parse_join, read_state, run_job, Join, STATE_FILE};

struct Tower(World);
fn hexed(k: [u8; 32]) -> Value { k.iter().map(|b| format!("{b:02x}")).collect::<String>().into() }
impl Subject for Tower {
    fn open(x: &Stage) -> Res<Self> { Ok(Self(World::open(x, How::default())?)) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        let (h, dir) = (&self.0.h, self.0.dir.clone());
        let admit = |said: &Value, at: &str| h.admit_worker(said, at).map(|(id, name, key)| json!({ "workerId": id, "name": name, "key": hexed(key) }));
        Ok(match op {
            "joinCode" => join_code(&Join { host: s1(&a[0], "host"), port: a[0]["port"].as_u64().expect("port") as u16, id: s1(&a[0], "id"), key: s1(&a[0], "key") }).into(),
            "parseJoin" => { let j = parse_join(s(a, 0))?; json!({ "host": j.host, "port": j.port, "id": j.id, "key": j.key }) }
            "cleanName" => clean_name(s(a, 0))?.into(),
            "cleanCaps" => clean_caps(&a[0]),
            "cleanReply" => clean_reply(&a[0], s(a, 1))?,
            "admit" => admit(&a[0], s(a, 1))?,
            "many" => { for i in 0..a[0].as_u64().expect("count") { admit(&json!({ "name": format!("w{i}"), "platform": { "os": "linux", "arch": "x64", "release": "6.1.0-rc+1", "cpus": 8, "memMB": 16000, "node": "v22.1.0" } }), "")?; } Value::Null }
            "key" => hexed(h.worker_key(s(a, 0), a[1].as_i64().expect("generation"))?),
            "workers.list" => h.workers()?.into(),
            "workers.status" => h.workers_status()?,
            "workers.revoke" => h.revoke_worker(s(a, 0))?,
            "workers.forget" => h.forget_worker(s(a, 0))?,
            "workers.recent" => h.worker_jobs(a.first().and_then(|o| o["limit"].as_i64()).unwrap_or(30))?.into(),
            #[cfg(unix)]
            "keep" => {
                let file = dir.join(STATE_FILE);
                let _ = std::fs::remove_file(&file);
                std::fs::write(&file, s(a, 0))?;
                std::fs::set_permissions(&file, std::os::unix::fs::PermissionsExt::from_mode(a[1].as_u64().expect("mode") as u32))?;
                Value::Null
            }
            "state" => json!(read_state(&dir.join(STATE_FILE)).map_err(|e| liminal_base::Fail(e.0.replace(&*dir.to_string_lossy(), "<profile>")))?),
            "forget" => forget_state(&dir)?.into(),
            "job" => {
                let asked = RefCell::new(Value::Null);
                let got = run_job(&a[0], &a[1], &a[2], &providers::Stop::default(), &providers::Keys::default(), |r| {
                    asked.replace(json!({ "config": r.config, "timeoutMs": r.timeout_ms, "max": r.max_output_tokens, "messages": r.messages.len(), "tools": r.tools.len() }));
                    let cut = r.messages[0]["content"] == "cut";
                    Ok(providers::Reply { text: "Hi.".into(), calls: vec![providers::Asked { id: "c".into(), name: "n".into(), arguments: Some(json!({})) }], model: "m".into(), usage: providers::Tokens { input: 1, output: 2, estimated: false }, truncated: cut, protocol_error: cut.then(|| "One JSON object.".into()) })
                });
                match got { Ok(r) => json!([r, asked.into_inner()]), Err(d) => json!(["declined", d.text, d.retry]) }
            }
            _ => self.0.call(op, a)?,
        })
    }
}
#[test] fn workers_answer_as_recorded() { assert_eq!(run::<Tower>(include_str!("../../../../cases/harness-workers.json")), if cfg!(unix) { 5 } else { 4 }); }
