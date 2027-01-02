//! Crew files against what the original answered.
use super::*;
use liminal_harness::identity::{read_crew_file, read_godot_card, Card};

struct Desk(World);
fn card(c: Card) -> Value { json!({ "exportedAt": c.exported_at, "identities": c.identities }) }
impl Subject for Desk {
    fn open(x: &Stage) -> Res<Self> { Ok(Self(World::open(x, How::default())?)) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        let (h, dir) = (&self.0.h, self.0.dir.clone());
        let at = |i: usize| dir.join(s(a, i));
        Ok(match op {
            "read" => card(read_godot_card(s(a, 0))?),
            "readLong" => card(read_godot_card(&(s(a, 0).to_owned() + &" ".repeat(a[1].as_u64().expect("count") as usize)))?),
            "file" => read_crew_file(&at(0), s(a, 1))?.into(),
            "fileLong" => read_crew_file(&at(0), s(a, 1))?.len().into(),
            "fill64" => { std::fs::write(at(0), "x".repeat(a[1].as_u64().expect("count") as usize))?; Value::Null }
            "bytes" => { let hex = s(a, 1); std::fs::write(at(0), (0..hex.len()).step_by(2).map(|i| u8::from_str_radix(&hex[i..i + 2], 16).expect("hex")).collect::<Vec<_>>())?; Value::Null }
            "link" => { link(&at(0).to_string_lossy(), &at(1))?; Value::Null }
            "identityCard" => h.identity_card(a.first().and_then(Value::as_str))?,
            "adoptIdentity" => h.adopt_identity(&a[0], &a[1])?.to_json(),
            "identityRefusal" => json!(h.identity_refusal(&a[0])?),
            _ => self.0.call(op, a)?,
        })
    }
}
#[test] fn crew_files_answer_as_recorded() { assert_eq!(run::<Desk>(include_str!("../../../../cases/harness-identity.json")), if cfg!(unix) { 5 } else { 4 }); }
