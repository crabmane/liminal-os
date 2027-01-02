//! The blocks behind the colony's four gates (src/core/colony-expansion.js). Their shape is drawn
//! again from the seed every time and never saved; what is saved is which were visited, which rooms
//! were surveyed and what the owner named them.
use liminal_base::{fail, js, json, Db, Res, Value};

const SIZE: usize = 32;
/// Part of the saved identity, since the shape is drawn again from it.
const VERSION: i64 = 1;
pub const MAX_BLOCK: i64 = 4095;
const GATES: [(&str, &str, &str, &str, [&str; 2]); 4] = [
    ("N", "Skylight Galleries", "Planetarium", "#b9d4ed", ["Experiment studio", "Public exhibition"]),
    ("E", "Freight Annex", "Service railway", "#e7a675", ["Project team bay", "Shared automation lab"]),
    ("S", "Lower Concourse", "Flooded food court", "#6fe0d1", ["Commuter interchange", "Water garden"]),
    ("W", "After Hours", "Midnight arcade", "#dca6ff", ["Housing bay", "Cinema and case room"]),
];

pub fn generate_wing(seed: &Value, side: &Value, block: &Value) -> Res<Value> {
    let gate = GATES.iter().find(|g| side == g.0);
    let (Some(seed), Some((side, name, landmark, color, uses)), Some(block)) = (seed.as_str().filter(|s| !s.is_empty() && js::len(s) <= 32), gate, js::safe_int(block).filter(|b| (0..=MAX_BLOCK).contains(b))) else { fail!("Invalid gate block.") };
    let digest = js::sha256(js::stringify(&json!([seed, side, block, 0, VERSION])));
    let byte = |i: usize| usize::from_str_radix(&digest[i * 2..i * 2 + 2], 16).unwrap_or(0);
    let mut tiles = [[b'#'; SIZE]; SIZE];
    let hall = 14 + byte(0) % 5;
    // Each threshold is centered. Its joining corridor and through path are carved first.
    for row in &mut tiles { row[hall] = b'.'; }
    for y in [1, 30] { tiles[y][hall.min(16)..=hall.max(16)].fill(b'.'); }
    tiles[0][hall] = b'#';
    tiles[31][hall] = b'#';
    tiles[0][16] = b'R';
    tiles[31][16] = b'X';
    let mut rooms = Vec::new();
    for i in 0..6 {
        let (left, y) = (i % 2 == 0, 4 + i / 2 * 9);
        let (x, w, h) = (if left { 2 } else { 21 } + byte(2 + i) % 3, 5 + byte(8 + i) % 3, 4 + byte(14 + i) % 3);
        let (dy, door) = (y + h / 2, if left { x + w } else { x - 1 });
        for row in &mut tiles[y..y + h] { row[x..x + w].fill(if i == 0 { b'L' } else { b',' }); }
        tiles[dy][door.min(hall)..=door.max(hall)].fill(b'.');
        tiles[dy][door] = b'D';
        rooms.push(json!({"id": i, "x": x, "y": y, "w": w, "h": h, "door": [door, dy], "label": if i == 0 { (*landmark).to_owned() } else { format!("Bay {i}") }}));
    }
    let tiles: Vec<String> = tiles.iter().map(|r| String::from_utf8_lossy(r).into_owned()).collect();
    Ok(json!({"version": VERSION, "size": SIZE, "block": block, "side": side, "name": name, "landmark": landmark, "color": color, "uses": uses, "rooms": rooms, "tiles": tiles, "back": [16, 0], "out": [16, 31]}))
}

// Match the original Unicode Other rule, including unassigned scalar values.
include!("colony_name_other.rs");

fn other(c: char) -> bool {
    let cp = c as u32;
    let i = OTHER_RANGES.partition_point(|&(_, end)| end < cp);
    OTHER_RANGES.get(i).is_some_and(|&(start, _)| start <= cp)
}

pub struct ColonyExpansion<'a>(&'a Db);
impl<'a> ColonyExpansion<'a> {
    pub fn of(db: &'a Db) -> Res<Self> {
        db.exec("CREATE TABLE IF NOT EXISTS gate_block (
      seed TEXT NOT NULL, side TEXT NOT NULL CHECK(side IN ('N','E','S','W')),
      block INTEGER NOT NULL CHECK(block BETWEEN 0 AND 4095), version INTEGER NOT NULL CHECK(version=1),
      discoveries INTEGER NOT NULL DEFAULT 0 CHECK(discoveries BETWEEN 0 AND 63),
      PRIMARY KEY(seed,side,block,version));
      CREATE TABLE IF NOT EXISTS gate_bay (
        seed TEXT NOT NULL, side TEXT NOT NULL, block INTEGER NOT NULL, version INTEGER NOT NULL,
        room INTEGER NOT NULL CHECK(room BETWEEN 1 AND 5), name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 40),
        use INTEGER NOT NULL CHECK(use IN (0,1)), PRIMARY KEY(seed,side,block,version,room));")?;
        Ok(Self(db))
    }
    /// A block as it stands. `discover` also marks it visited.
    pub fn open(&self, seed: &Value, side: &Value, block: &Value, discover: bool) -> Res<Value> {
        let mut w = generate_wing(seed, side, block)?;
        let k = [seed.clone(), side.clone(), block.clone(), json!(VERSION)];
        if discover { self.0.run("INSERT OR IGNORE INTO gate_block(seed,side,block,version) VALUES(?,?,?,?)", &k)?; }
        let record = self.0.get("SELECT discoveries FROM gate_block WHERE seed=? AND side=? AND block=? AND version=?", &k)?;
        let seen = record.as_ref().and_then(|r| r["discoveries"].as_i64()).unwrap_or(0);
        let updates = self.0.all("SELECT room,name,use FROM gate_bay WHERE seed=? AND side=? AND block=? AND version=?", &k)?;
        for (i, r) in w["rooms"].as_array_mut().into_iter().flatten().enumerate() {
            let saved = updates.iter().find(|u| u["room"] == i);
            r["discovered"] = (seen & 1 << i != 0).into();
            r["name"] = saved.map_or_else(|| r["label"].clone(), |u| u["name"].clone());
            r["use"] = saved.map_or(Value::Null, |u| u["use"].clone());
        }
        w["visited"] = record.is_some().into();
        Ok(w)
    }
    /// `input` is `{action: visit | discover | build, side, block, room, name, use}`.
    pub fn change(&self, seed: &Value, input: &Value) -> Res<Value> {
        const ALLOWED: [(&str, &[&str]); 3] = [("visit", &["action", "side", "block"]), ("discover", &["action", "side", "block", "room"]), ("build", &["action", "side", "block", "room", "name", "use"])];
        let Some((action, _)) = input.as_object().and_then(|m| ALLOWED.iter().find(|(a, keys)| m.get("action").is_some_and(|v| v == a) && m.keys().all(|k| keys.contains(&k.as_str())))) else { fail!("Choose a gate action.") };
        let (side, block) = (&input["side"], &input["block"]);
        if *action == "visit" { return self.open(seed, side, block, true); }
        let w = self.open(seed, side, block, false)?;
        let Some(room) = js::safe_int(&input["room"]).filter(|r| w["visited"] == true && (0..=5).contains(r)) else { fail!("Visit this block first and choose a room.") };
        let k = [seed.clone(), side.clone(), block.clone(), json!(VERSION)];
        if *action == "discover" {
            self.0.run("UPDATE gate_block SET discoveries=discoveries|? WHERE seed=? AND side=? AND block=? AND version=?", &[&[json!(1 << room)][..], &k].concat())?;
        } else {
            let name = js::trim(input["name"].as_str().unwrap_or(""));
            let usage = js::safe_int(&input["use"]).filter(|u| [0, 1].contains(u));
            let Some(usage) = usage.filter(|_| room != 0 && w["rooms"][room as usize]["discovered"] == true && !name.is_empty() && js::len(name) <= 40 && !name.chars().any(other)) else { fail!("Survey a bay first. Enter a 1–40 character name and choose a use.") };
            self.0.run("INSERT INTO gate_bay(seed,side,block,version,room,name,use) VALUES(?,?,?,?,?,?,?)
      ON CONFLICT(seed,side,block,version,room) DO UPDATE SET name=excluded.name,use=excluded.use", &[&k[..], &[json!(room), json!(name), json!(usage)]].concat())?;
        }
        self.open(seed, side, block, false)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn colony_name_other_matches_original_unicode_scalar_digest() {
        assert!(OTHER_RANGES.windows(2).all(|w| w[0].1 < w[1].0));
        let bytes: Vec<u8> = (0..=0x10ffff).filter_map(char::from_u32)
            .map(|c| u8::from(other(c))).collect();
        assert_eq!(bytes.len(), 0x110000 - 0x800);
        assert_eq!(js::sha256(&bytes), OTHER_SCALAR_DIGEST);
        assert!(other('\u{0378}'));
        assert!(other('\u{10ffff}'));
        assert!(!other('🌃'));
        assert!(!other('\u{2028}'));
    }
}
