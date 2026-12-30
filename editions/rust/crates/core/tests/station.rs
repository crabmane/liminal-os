//! The small station modules and the Station Board against what the original JavaScript answered.
use liminal_base::replay::{run, Stage, Subject};
use liminal_base::{json, Db, Map, Res, Value};
use liminal_core::station_board as board;
use liminal_core::{activity_heatmap::Heatmap, black_box::{redact, BlackBox}, focus_cave::FocusCave, mall_hours::MallHours, post_office::PostOffice, quest_board::QuestBoard};

fn s(v: &Value) -> &str { v.as_str().unwrap_or("") }
struct Modules { quest: QuestBoard, post: PostOffice, cave: FocusCave, heat: Heatmap, hours: MallHours, black: BlackBox }
impl Subject for Modules {
    fn open(_: &Stage) -> Res<Self> { Ok(Self { quest: QuestBoard::default(), post: PostOffice::default(), cave: FocusCave::default(), heat: Heatmap::default(), hours: MallHours::new(None)?, black: BlackBox::new(None)? }) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        let v = |i: usize| a.get(i).unwrap_or(&Value::Null);
        let (t, x) = (s(v(0)), v(1));
        Ok(match op {
            "quest.addQuest" => self.quest.add_quest(s(&v(0)["title"]), s(&v(0)["eventKind"]), v(0)["subject"].as_str())?,
            "quest.recordEvent" => self.quest.record_event(v(0))?,
            "quest.setBacklog" => self.quest.set_backlog(v(0))?,
            "quest.boss" => self.quest.boss(),
            "quest.list" => self.quest.list().into(),
            "post.subscribe" => self.post.subscribe(t, s(x))?.into(),
            "post.unsubscribe" => self.post.unsubscribe(t, s(x))?.into(),
            "post.subscribers" => self.post.subscribers(t)?.into(),
            "post.publish" => self.post.publish(t, s(&x["body"]), x["at"].as_i64())?,
            "post.confirm" => self.post.confirm(t, s(x), s(v(2)), v(3).as_bool())?,
            "post.inbox" => self.post.inbox(t)?.into(),
            "post.summary" => self.post.summary(t)?,
            "cave.start" => self.cave.start(s(&v(0)["goal"]), s(&v(0)["host"]), v(0)["now"].as_i64())?,
            "cave.checkIn" => self.cave.check_in(t, s(&x["who"]), x["now"].as_i64(), x["note"].as_str())?,
            "cave.end" => self.cave.end(t, &x["goalMet"], x["now"].as_i64())?,
            "cave.list" => self.cave.list().into(),
            "cave.summary" => self.cave.summary(),
            "heat.registerZone" => self.heat.register_zone(t, x["covered"].as_bool())?,
            "heat.record" => self.heat.record(t, x.as_i64())?,
            "heat.snapshot" => self.heat.snapshot(v(0)["from"].as_i64(), v(0)["to"].as_i64())?,
            "hours.new" => { self.hours = MallHours::new(v(0)["maxAgeMs"].as_f64())?; Value::Null }
            "hours.register" => self.hours.register(t, x.as_str())?,
            "hours.report" => self.hours.report(t, x.get("open"), x["at"].as_i64(), x["source"].as_str())?,
            "hours.view" => self.hours.view(t, x.as_i64()),
            "hours.board" => self.hours.board(v(0).as_i64().unwrap_or(0)).into(),
            "box.new" => { self.black = BlackBox::new(v(0)["maxEntries"].as_i64())?; Value::Null }
            "box.record" => self.black.record(s(&v(0)["command"]), &v(0)["exitCode"], v(0)["session"].as_str(), v(0)["at"].as_i64())?,
            "box.search" => self.black.search(t)?.into(),
            "box.summary" => self.black.summary(),
            "box.redact" => redact(t).into(),
            _ => panic!("no call {op}"),
        })
    }
}
struct Board(Db);
impl Subject for Board {
    fn open(x: &Stage) -> Res<Self> {
        let db = Db::open(&x.dir.join("harness.db"))?;
        db.exec("CREATE TABLE IF NOT EXISTS agents(id TEXT, name TEXT); CREATE TABLE IF NOT EXISTS tasks(id TEXT, status TEXT); CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY, at INTEGER, type TEXT, agent_id TEXT, task_id TEXT, data TEXT); CREATE TABLE IF NOT EXISTS check_runs(name TEXT, command TEXT, status TEXT, exit_code INTEGER, started_at INTEGER); CREATE TABLE IF NOT EXISTS workflows(id TEXT, name TEXT, schedule TEXT, enabled INTEGER, next_run_at INTEGER)")?;
        Ok(Self(db))
    }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        let h = &self.0;
        let rows = || a[0].as_array().expect("rows").iter().map(|r| r.as_object().expect("row").clone()).collect::<Vec<_>>();
        let named = |l: &[(&str, &str)]| Value::Object(l.iter().map(|(k, v)| ((*k).to_owned(), (*v).into())).collect::<Map<_, _>>());
        Ok(match op {
            "lists" => json!({"kinds": named(&board::KINDS), "topics": named(&board::TOPICS), "places": board::PLACES.iter().map(|p| json!([p.0, p.1, p.2])).collect::<Vec<_>>()}),
            "questBoard" => board::quests(h, &rows())?,
            "focusCave" => board::focus(h, &rows())?,
            "blackBox" => board::black_box(h, s(&a[0]), a.get(1).and_then(|o| o["limit"].as_i64()).unwrap_or(200))?,
            "heatmap" => board::heatmap(h, a[0].as_i64().unwrap_or(0))?,
            "hours" => board::hours(h, a[0].as_i64().unwrap_or(0), &a[1]["running"], a[1]["workers"].as_array().expect("workers"))?.into(),
            "letter" => board::letter(&a[0], |id| (id == "a1").then(|| "Ada".into())).map_or(Value::Null, |(topic, body)| json!([topic, body])),
            _ => panic!("no call {op}"),
        })
    }
}
#[test] fn the_small_modules_answer_as_recorded() { assert_eq!(run::<Modules>(include_str!("../../../cases/station-modules.json")), 6); }
#[test] fn the_board_answers_as_recorded() { assert_eq!(run::<Board>(include_str!("../../../cases/station-board.json")), 8); }
