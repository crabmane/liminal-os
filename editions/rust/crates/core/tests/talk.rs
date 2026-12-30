//! The weather outside and talking to the crew, against what the original JavaScript answered.
use liminal_base::replay::{run, Stage, Subject};
use liminal_base::{js, json, Res, Value};
use liminal_core::colony::Colony;
use liminal_core::crew_chat::{self as chat, Desk};
use liminal_core::weather::{grid, reading, Point, Station};

struct Sky { station: Station, answer: Value, asked: Vec<Value> }
impl Sky {
    /// Hands over the answer the case set, as whoever sends the request would.
    fn settle(&mut self) {
        let Some(r) = self.station.request() else { return };
        let body = match &self.answer { Value::Null => None, Value::String(s) => Some(s.clone()), v => Some(js::stringify(v)) };
        self.station.answered(r.number + 1, body.as_deref().map(str::as_bytes)); // of no request of ours
        self.station.answered(r.number, body.as_deref().map(str::as_bytes));
        self.asked.push(r.address.into());
    }
}
impl Subject for Sky {
    fn open(x: &Stage) -> Res<Self> { Ok(Self { station: Station::open(&x.dir, x.clock.clone()), answer: Value::Null, asked: Vec::new() }) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        let v = |i: usize| a.get(i).unwrap_or(&Value::Null);
        let got = match op {
            "grid" => grid(v(0), v(1))?.json(),
            "reading" => reading(v(0), a[1].as_i64().expect("time"))?,
            "answer" => { self.answer = match a.get(1) { Some(n) => a[0].as_str().expect("text").repeat(n.as_u64().expect("times") as usize).into(), None => a[0].clone() }; Value::Null }
            "asked" => std::mem::take(&mut self.asked).into(),
            "enable" => { let mut shown = None; let view = self.station.enable(v(0), v(1), |p: Point| { shown = Some(p.json()); v(2) != false })?; json!([shown, view]) }
            "view" => self.station.view(),
            "disable" => self.station.disable()?,
            _ => panic!("no call {op}"),
        };
        self.settle();
        Ok(got)
    }
}
struct Crew(Colony);
impl Subject for Crew {
    fn open(x: &Stage) -> Res<Self> { Colony::open(&x.dir, x.clock.clone()).map(Self) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        let text = |v: &Value| v.as_str().unwrap_or("").to_owned();
        let some = |i: usize| a.get(i).filter(|v| !v.is_null());
        Ok(match op {
            "message" => chat::message(&a[0])?.into(),
            "persona" => chat::persona(&a[0], some(1), some(2)).into(),
            "turns" => {
                let history: Vec<Value> = a[0].as_array().expect("history").iter().flat_map(|h| std::iter::repeat_n(json!({"who": h[0], "text": h[1]}), h[2].as_u64().unwrap_or(1) as usize)).collect();
                chat::turns(&history, &text(&a[1]), &" ".repeat(some(2).map_or(0, |n| n.as_u64().expect("size") as usize))).into()
            }
            "transcript" => chat::transcript(&text(&a[0]), a[1].as_array().expect("messages")).into(),
            "claude" => {
                let model = text(&a[1]["model"]);
                let args = chat::claude_args("be Ada", &model)?;
                json!([chat::claude_reply(text(&a[0]).as_bytes(), &text(&a[1]["err"]), a[1]["code"].as_i64().map(|c| c as i32), &model)?, args])
            }
            "talk" => {
                let how = &a[1];
                let summary = json!({"profiles": [{"id": "s1", "label": "Ada", "role": "Builder"}, {"id": "s2", "label": "Bo \"the\" é", "role": "Reviewer"}],
                    "sessions": [{"id": "x", "staff": "s1", "title": "Old", "status": "done", "history": []}, {"id": "y", "staff": "s1", "title": "Verify docs", "status": "review", "history": []}], "receipts": []});
                let desk = Desk { colony: &self.0, project: (how["none"] != true).then_some("p1"), summary: &summary, staff: &how["staff"] };
                let asked = desk.ask(&a[0], how["paused"] == true, how["claude"] == true)?;
                let claude = asked.route == "claude-code";
                let reply = if claude {
                    let out = json!({"type": "result", "subtype": "success", "is_error": false, "result": how["reply"], "modelUsage": {"claude-sonnet-5": {}}});
                    chat::claude_reply(js::stringify(&out).as_bytes(), "", Some(0), &asked.model)?
                } else { json!({"model": asked.model, "text": how["reply"]}) };
                let mut got = desk.keep(&asked, &reply, how["late"] != true)?;
                got["sent"] = if claude { json!([]) } else { json!([{"model": asked.model, "system": asked.system, "messages": asked.messages}]) };
                got["input"] = claude.then(|| chat::transcript(&asked.label, &asked.messages)).into();
                got
            }
            _ => panic!("no call {op}"),
        })
    }
}
#[test] fn the_weather_answers_as_recorded() { assert_eq!(run::<Sky>(include_str!("../../../cases/weather.json")), 5); }
#[test] fn the_crew_answers_as_recorded() { assert_eq!(run::<Crew>(include_str!("../../../cases/crew-chat.json")), 6); }
