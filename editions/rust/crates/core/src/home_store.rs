//! The owner's own room for one world (src/core/home-store.js): the room, its pictures and notes, the
//! PC's settings and which tasks were asked for from its chat, in the world's `housing.db`. Every change
//! is one transaction, with a bounded history to step back and forth in. A saved room this code cannot
//! read is refused and left as it is. Nothing here starts work or reaches a model.
use crate::home::{self, ideas};
use crate::layout::LayoutStore;
use liminal_base::{fail, ids, js, json, Clock, Db, Fail, Map, Res, Value};
use std::rc::Rc;

pub const STEPS: i64 = 80;
const TALKS: i64 = 400;
type Row = Map<String, Value>;

fn parsed(row: &Row, key: &str) -> Res<Value> {
    // The original quotes its JavaScript engine here, which words it differently for every kind of damage.
    row[key].as_str().and_then(js::parse).ok_or_else(|| Fail::new("it is not valid JSON"))
}
fn saved_room(row: &Row) -> Res<Value> { home::valid_room(&parsed(row, "room")?) }
/// The number in an id such as `p12`.
fn number(id: &Value, letter: char, what: &str) -> Res<i64> {
    let n = id.as_str().and_then(|s| s.strip_prefix(letter)).filter(|n| (1..=6).contains(&n.len()) && !n.starts_with('0') && n.bytes().all(|c| c.is_ascii_digit()));
    n.and_then(|n| n.parse().ok()).ok_or_else(|| Fail::new(format!("That {what} is not here any more.")))
}

/// Where pictures or notes are kept: the letter of their ids, how many there may be, and how a row is written.
struct Shelf { letter: char, what: &'static str, most: i64, full: &'static str, count: &'static str, update: &'static str, insert: &'static str }
const PICTURES: Shelf = Shelf { letter: 'p', what: "picture", most: home::MAX_PICTURES, full: "Your album holds 40 pictures. Remove one first.", count: "SELECT COUNT(*) n FROM home_pictures",
    update: "UPDATE home_pictures SET name=?, side=?, dots=?, changed_at=? WHERE id=?", insert: "INSERT INTO home_pictures(name,side,dots,changed_at) VALUES (?,?,?,?)" };
const NOTES: Shelf = Shelf { letter: 'n', what: "note", most: home::MAX_NOTES, full: "The PC keeps 60 notes. Remove one first.", count: "SELECT COUNT(*) n FROM home_notes",
    update: "UPDATE home_notes SET title=?, body=?, changed_at=? WHERE id=?", insert: "INSERT INTO home_notes(title,body,changed_at) VALUES (?,?,?)" };

pub struct HomeStore { layout: Rc<LayoutStore>, clock: Clock }

impl HomeStore {
    pub fn open(layout: Rc<LayoutStore>, clock: Clock) -> Res<Self> {
        let db = layout.db();
        db.exec("
      CREATE TABLE IF NOT EXISTS home_steps (id INTEGER PRIMARY KEY, room TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS home_state (singleton INTEGER PRIMARY KEY CHECK(singleton=1), step INTEGER NOT NULL, desk TEXT NOT NULL, revision INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS home_pictures (id INTEGER PRIMARY KEY, name TEXT NOT NULL, side INTEGER NOT NULL, dots TEXT NOT NULL, changed_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS home_notes (id INTEGER PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL, changed_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS home_talks (task_id TEXT PRIMARY KEY, agent_id TEXT NOT NULL, message TEXT NOT NULL, sent_at TEXT NOT NULL) WITHOUT ROWID;
    ")?;
        if db.get("SELECT 1 FROM home_state", &[])?.is_none() && db.get("SELECT 1 FROM home_steps", &[])?.is_none() {
            db.transaction(|| {
                db.run("INSERT INTO home_steps(id,room) VALUES (1,?)", &[js::stringify(&home::valid_room(&ideas::starter_room()?)?).into()])?;
                db.run("INSERT INTO home_state(singleton,step,desk,revision) VALUES (1,1,?,0)", &[js::stringify(&home::default_desk()).into()])
            })?;
        }
        Ok(Self { layout, clock })
    }
    fn db(&self) -> &Db { self.layout.db() }
    fn row(&self) -> Res<Option<Row>> { self.db().get("SELECT step,desk,revision FROM home_state WHERE singleton=1", &[]) }
    fn step_now(&self) -> Res<Option<i64>> { Ok(self.row()?.and_then(|r| r["step"].as_i64())) }
    /// The step, the revision and the room, checked. Whatever is wrong is answered the same way: nothing
    /// is changed, and starting over is the way back.
    fn read(&self) -> Res<(i64, Value, Value)> {
        let read = || {
            let s = self.row()?;
            let saved = s.as_ref().map(|s| self.db().get("SELECT room FROM home_steps WHERE id=?", &[s["step"].clone()])).transpose()?.flatten();
            let (Some(s), Some(saved)) = (s, saved) else { fail!("its record is missing") };
            Ok((s["step"].as_i64().unwrap_or(0), s["revision"].clone(), saved_room(&saved)?))
        };
        read().map_err(|e: Fail| {
            let why: String = js::head(&e.0, 120).chars().flat_map(|c| std::iter::repeat_n(if (' '..='~').contains(&c) { c } else { '?' }, c.len_utf16())).collect();
            Fail(format!("Your saved room could not be read ({why}). It was left unchanged. \"Start over\" makes a new room; the unreadable one stays in the history."))
        })
    }
    fn desk(&self) -> Value {
        self.row().ok().flatten().and_then(|r| home::valid_desk(&parsed(&r, "desk").ok()?).ok()).unwrap_or_else(home::default_desk)
    }
    /// What the window needs after a change of the room: not the notes and pictures again.
    fn brief(&self) -> Res<Value> {
        let mut out = self.state()?;
        if let Some(m) = out.as_object_mut() { for k in ["pictures", "notes"] { m.shift_remove(k); } }
        Ok(out)
    }
    pub fn state(&self) -> Res<Value> {
        let (step, revision, room) = self.read()?;
        let any = |sql: &str| Ok::<_, Fail>(self.db().get(sql, &[step.into()])?.is_some());
        Ok(json!({"format": home::FORMAT, "room": room, "revision": revision, "desk": self.desk(), "pictures": self.pictures()?, "notes": self.notes()?,
            "canUndo": any("SELECT 1 FROM home_steps WHERE id<? LIMIT 1")?, "canRedo": any("SELECT 1 FROM home_steps WHERE id>? LIMIT 1")?}))
    }
    fn keep(&self, step: i64, room: &Value, quiet: bool) -> Res<()> {
        let (db, body) = (self.db(), Value::from(js::stringify(room)));
        if quiet {
            db.run("UPDATE home_steps SET room=? WHERE id=?", &[body, step.into()])?;
            db.run("UPDATE home_state SET revision=revision+1 WHERE singleton=1", &[])?;
            return Ok(());
        }
        db.run("DELETE FROM home_steps WHERE id>?", &[step.into()])?;
        db.run("INSERT INTO home_steps(id,room) VALUES (?,?)", &[(step + 1).into(), body])?;
        db.run("DELETE FROM home_steps WHERE id<=?", &[(step + 1 - STEPS).into()])?;
        db.run("UPDATE home_state SET step=?, revision=revision+1 WHERE singleton=1", &[(step + 1).into()])?;
        Ok(())
    }
    /// One change of the room, or a list of them that belong together and are undone together.
    pub fn change(&self, ops: &Value) -> Res<Value> {
        let list = ops.as_array().map_or(std::slice::from_ref(ops), Vec::as_slice);
        if list.is_empty() || list.len() > 60 { fail!("Your room takes 1 to 60 changes at a time."); }
        self.db().transaction(|| {
            let (step, _, room) = self.read()?;
            let pictures = self.db().all("SELECT id FROM home_pictures", &[])?;
            let mut next = room.clone();
            for op in list {
                if js::truthy(&op["pic"]) && !pictures.iter().any(|p| op["pic"] == format!("p{}", p["id"])) { fail!("That picture is not in your room's album any more."); }
                next = home::change(&next, op)?;
            }
            if js::stringify(&next) == js::stringify(&room) { return Ok(()); }
            let quiet = list.iter().all(home::is_quiet);
            self.keep(step, &next, quiet)?;
            // A switch is no step, so undo and redo never flip it back: every other step that has the same thing gets it too.
            if quiet {
                let same = |r: &Value, id: &Value| { let part = |room: &Value| room["things"].as_array().and_then(|t| t.iter().find(|t| t["id"] == *id)).map(|t| t["part"].clone()); let now = part(&next); now.is_some() && part(r) == now };
                self.others(step, |r| list.iter().filter(|op| same(&r, &op["id"])).try_fold(r.clone(), |r, op| home::change(&r, op)))?;
            }
            Ok(())
        })?;
        self.brief()
    }
    /// Changes every kept step but this one, where the change means something there. A step that cannot be read is left as it is.
    fn others(&self, step: i64, change: impl Fn(Value) -> Res<Value>) -> Res<()> {
        for s in self.db().all("SELECT id,room FROM home_steps WHERE id<>?", &[step.into()])? {
            let Ok(body) = saved_room(&s).and_then(&change).map(|r| Value::from(js::stringify(&r))) else { continue };
            if body != s["room"] { self.db().run("UPDATE home_steps SET room=? WHERE id=?", &[body, s["id"].clone()])?; }
        }
        Ok(())
    }
    /// Steps that have become the same as the one before them are one step: an undo always shows something.
    fn tidy(&self) -> Res<()> {
        let step = self.step_now()?;
        let mut last: Option<Row> = None;
        for s in self.db().all("SELECT id,room FROM home_steps ORDER BY id", &[])? {
            let Some(before) = last.as_ref().filter(|l| l["room"] == s["room"]) else { last = Some(s); continue };
            let here = s["id"].as_i64() == step;
            self.db().run("DELETE FROM home_steps WHERE id=?", &[if here { &before["id"] } else { &s["id"] }.clone()])?;
            if here { last = Some(s); }
        }
        Ok(())
    }
    /// A furnished room to start from. It replaces what is there, as one step that can be undone.
    pub fn idea(&self, id: &Value) -> Res<Value> {
        let Some(made) = ideas::IDEAS.iter().find(|i| *id == i.id) else { fail!("Choose a listed room idea.") };
        self.db().transaction(|| {
            let (step, _, room) = self.read()?;
            let mut new = made.room()?;
            for k in ["name", "me"] { new[k] = room[k].clone(); }
            self.keep(step, &home::valid_room(&new)?, false)
        })?;
        self.brief()
    }
    fn step(&self, back: bool) -> Res<Value> {
        self.db().transaction(|| {
            let ways = self.db().all(if back { "SELECT id,room FROM home_steps WHERE id<? ORDER BY id DESC" } else { "SELECT id,room FROM home_steps WHERE id>? ORDER BY id" }, &[self.step_now()?.unwrap_or(0).into()])?;
            if ways.is_empty() { fail!("There is nothing to {}.", if back { "undo" } else { "redo" }); }
            // A step that cannot be read (a room that was damaged and started over) is passed by.
            let Some(to) = ways.iter().find(|s| saved_room(s).is_ok()) else { fail!("No {} room can be read.", if back { "earlier" } else { "later" }) };
            self.db().run("UPDATE home_state SET step=?, revision=revision+1 WHERE singleton=1", &[to["id"].clone()])
        })?;
        self.brief()
    }
    pub fn undo(&self) -> Res<Value> { self.step(true) }
    pub fn redo(&self) -> Res<Value> { self.step(false) }
    /// A new room in place of what is there, also when what is there cannot be read. Undo brings the old one back.
    pub fn start_over(&self) -> Res<Value> {
        self.db().transaction(|| {
            let db = self.db();
            // Steps that were taken back are given up, as with any change.
            if let Some(now) = self.step_now()?.filter(|n| *n != 0) { db.run("DELETE FROM home_steps WHERE id>?", &[now.into()])?; }
            let next = db.int("SELECT MAX(id) id FROM home_steps", &[])? + 1;
            db.run("INSERT INTO home_steps(id,room) VALUES (?,?)", &[next.into(), js::stringify(&home::valid_room(&home::empty_room())?).into()])?;
            db.run("DELETE FROM home_steps WHERE id<=?", &[(next - STEPS).into()])?;
            db.run("INSERT INTO home_state(singleton,step,desk,revision) VALUES (1,?,?,1) ON CONFLICT(singleton) DO UPDATE SET step=excluded.step, revision=revision+1", &[next.into(), js::stringify(&home::default_desk()).into()])
        })?;
        self.state()
    }
    fn save_desk(&self, desk: &Value) -> Res<()> { self.db().run("UPDATE home_state SET desk=? WHERE singleton=1", &[js::stringify(desk).into()]).map(drop) }
    pub fn set_desk(&self, change: &Value) -> Res<Value> {
        let Some(change) = change.as_object() else { fail!("Those are not the PC's settings.") };
        let mut next = self.desk();
        if let Some(m) = next.as_object_mut() { m.extend(change.clone()); }
        let next = home::valid_desk(&next)?;
        if !next["picture"].is_null() && self.db().get("SELECT 1 FROM home_pictures WHERE id=?", &[number(&next["picture"], 'p', "picture")?.into()])?.is_none() { fail!("That picture is not in your room's album any more."); }
        self.save_desk(&next)?;
        Ok(next)
    }
    // ---- pictures and notes
    pub fn pictures(&self) -> Res<Vec<Value>> {
        Ok(self.db().all("SELECT id,name,side,dots,changed_at FROM home_pictures ORDER BY id", &[])?.iter().map(|p| json!({"id": format!("p{}", p["id"]), "name": p["name"], "side": p["side"], "dots": p["dots"], "changedAt": p["changed_at"]})).collect())
    }
    pub fn notes(&self) -> Res<Vec<Value>> {
        Ok(self.db().all("SELECT id,title,body,changed_at FROM home_notes ORDER BY id", &[])?.iter().map(|n| json!({"id": format!("n{}", n["id"]), "title": n["title"], "text": n["body"], "changedAt": n["changed_at"]})).collect())
    }
    /// Saves a row under the id that `input` names, or a new one while there is room for it. Answers that id.
    fn save(&self, on: &Shelf, input: &Value, values: Vec<Value>) -> Res<Value> {
        self.db().transaction(|| {
            if input["id"].is_null() {
                if self.db().int(on.count, &[])? >= on.most { fail!("{}", on.full); }
                return Ok(format!("{}{}", on.letter, self.db().run(on.insert, &values)?.last_id).into());
            }
            let id = number(&input["id"], on.letter, on.what)?;
            if self.db().run(on.update, &[values, vec![id.into()]].concat())?.changes == 0 { fail!("That {} is not here any more.", on.what); }
            Ok(input["id"].clone())
        })
    }
    pub fn save_picture(&self, input: &Value) -> Res<Value> {
        let p = home::valid_picture(input)?;
        let id = self.save(&PICTURES, input, vec![p.name.into(), p.side.into(), p.dots.into(), self.clock.iso().into()])?;
        Ok(json!({"pictures": self.pictures()?, "id": id}))
    }
    /// A picture that is gone is gone from its frames, in every kept step, and from the desktop too: an
    /// empty frame stays, and never shows a later picture that was given the same number.
    pub fn remove_picture(&self, id: &Value) -> Res<Value> {
        let n = number(id, 'p', "picture")?;
        self.db().transaction(|| {
            if self.db().run("DELETE FROM home_pictures WHERE id=?", &[n.into()])?.changes == 0 { fail!("That picture is not here any more."); }
            self.others(-1, |mut r| {
                for t in r["things"].as_array_mut().into_iter().flatten().filter_map(Value::as_object_mut) { if t.get("pic") == Some(id) { t.shift_remove("pic"); } }
                Ok(r)
            })?;
            self.tidy()?;
            let mut desk = self.desk();
            if desk["picture"] == *id { desk["picture"] = Value::Null; self.save_desk(&desk)?; }
            Ok(())
        })?;
        self.state()
    }
    pub fn save_note(&self, input: &Value) -> Res<Value> {
        let (title, text) = home::valid_note(input)?;
        let id = self.save(&NOTES, input, vec![title.into(), text.into(), self.clock.iso().into()])?;
        Ok(json!({"notes": self.notes()?, "id": id}))
    }
    pub fn remove_note(&self, id: &Value) -> Res<Value> {
        if self.db().run("DELETE FROM home_notes WHERE id=?", &[number(id, 'n', "note")?.into()])?.changes == 0 { fail!("That note is not here any more."); }
        Ok(json!({"notes": self.notes()?}))
    }
    // ---- the chat with the owner's agents
    /// A message to an agent is a task in Command Mode, made there and answered there. Only the owner's
    /// own words are kept here, and which task they became.
    pub fn keep_talk(&self, task: &Value, agent: &Value, message: &Value) -> Res<Vec<Value>> {
        let id = |v: &Value| v.as_str().is_some_and(ids::is_uuid);
        if !id(task) || !id(agent) { fail!("That is not a task of an agent."); }
        if !message.as_str().is_some_and(|m| !js::trim(m).is_empty() && js::len(m) <= home::MAX_MESSAGE) { fail!("A message has 1 to {} characters.", home::MAX_MESSAGE); }
        self.db().transaction(|| {
            self.db().run("INSERT INTO home_talks(task_id,agent_id,message,sent_at) VALUES (?,?,?,?)", &[task.clone(), agent.clone(), message.clone(), self.clock.iso().into()])?;
            self.db().run("DELETE FROM home_talks WHERE task_id NOT IN (SELECT task_id FROM home_talks ORDER BY sent_at DESC LIMIT ?)", &[TALKS.into()])
        })?;
        self.talks(agent)
    }
    pub fn talks(&self, agent: &Value) -> Res<Vec<Value>> {
        if !agent.as_str().is_some_and(ids::is_uuid) { fail!("Choose one of your agents."); }
        let rows = self.db().all("SELECT task_id,message,sent_at FROM home_talks WHERE agent_id=? ORDER BY sent_at DESC, task_id LIMIT 30", std::slice::from_ref(agent))?;
        Ok(rows.iter().rev().map(|t| json!({"taskId": t["task_id"], "message": t["message"], "sentAt": t["sent_at"]})).collect())
    }
    /// Empties one conversation here. The tasks themselves stay in Command Mode's record.
    pub fn forget_talks(&self, agent: &Value) -> Res<()> {
        self.talks(agent)?;
        self.db().run("DELETE FROM home_talks WHERE agent_id=?", std::slice::from_ref(agent)).map(drop)
    }
}
