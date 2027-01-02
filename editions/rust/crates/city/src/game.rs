//! Lamp Round, the Arcade's one game (src/core/city/game.mjs). A lamplighter walks a small grid of street
//! corners; a lamp is lit by walking onto it and burns for a number of moves; the round is won when every
//! lamp is lit at once. It reads nothing of the app, saves nothing and calls nothing. No clock.
use crate::{hash_text, mix, Rng};
use liminal_base::js;

/// Rounds made from one seed; after the last, the first comes again.
pub const LAMP_ROUNDS: i64 = 12;
pub const LAMP_DIRS: [(&str, i64, i64); 4] = [("north", 0, -1), ("south", 0, 1), ("west", -1, 0), ("east", 1, 0)];
type At = (i64, i64);
/// `way` is one way to win, kept so that every round is known to be winnable; no player is shown it.
#[derive(Clone, Debug, PartialEq)]
pub struct Round { pub round: i64, pub size: i64, pub burn: i64, pub start: At, pub lamps: Vec<At>, pub way: Vec<&'static str> }
/// Where the lamplighter stands, what each lamp has left (0 is dark) and the moves made.
#[derive(Clone, Debug, PartialEq)]
pub struct Game { pub round: Round, pub at: At, pub left: Vec<i64>, pub moves: i64, pub won: bool }

pub fn lamp_round(seed: &str, round: i64) -> Round {
    let n = round.rem_euclid(LAMP_ROUNDS);
    let (size, want) = (4 + n / 3, 3 + n as usize / 2);
    let mut r = Rng::new(mix(hash_text(&format!("{seed}:lamp-round")), &[n as i32]));
    let mut draw = |n: usize| r.below(n);
    // A walk that never crosses itself; the lamps stand on it, the first at its start and the last at its end.
    let mut path: Vec<(At, &'static str)> = Vec::new();
    for _ in 0..60 {
        if path.len() >= want * 2 - 1 { break; }
        let mut at = { let x = draw(size as usize) as i64; (x, draw(size as usize) as i64) };
        let mut walk = vec![(at, "")];
        while walk.len() < want * 2 + 1 {
            let open: Vec<_> = LAMP_DIRS.iter().filter(|d| { let p = (at.0 + d.1, at.1 + d.2); p.0 >= 0 && p.1 >= 0 && p.0 < size && p.1 < size && !walk.iter().any(|w| w.0 == p) }).collect();
            if open.is_empty() { break; }
            let d = open[draw(open.len())];
            at = (at.0 + d.1, at.1 + d.2);
            walk.push((at, d.0));
        }
        if walk.len() > path.len() { path = walk; }
    }
    let (last, count) = (path.len() - 1, want.min(path.len()));
    let mut picks = std::collections::BTreeSet::from([0, last]);
    let mut i = 1;
    while picks.len() < count { picks.insert(js::round((i * last) as f64 / (count - 1) as f64) as usize); i += 1; }
    let lamps = picks.iter().map(|i| path[*i].0).collect();
    // The lamplighter starts on a corner off the walk where there is one.
    let free: Vec<At> = (0..size).flat_map(|y| (0..size).map(move |x| (x, y))).filter(|p| !path.iter().any(|w| w.0 == *p)).collect();
    let (head, start) = (path[0].0, if free.is_empty() { path[0].0 } else { free[draw(free.len())] });
    let steps = |n: i64, more: &'static str, less: &'static str| std::iter::repeat_n(if n > 0 { more } else { less }, n.unsigned_abs() as usize);
    let reach = steps(head.0 - start.0, "east", "west").chain(steps(head.1 - start.1, "south", "north"));
    // A lamp that burns two moves longer than the walk takes leaves room for a way of one's own. The way
    // to the walk's start may light lamps early, so the way kept is cut at the move that wins.
    let mut made = Round { round: n, size, burn: last as i64 + 3, start, lamps, way: Vec::new() };
    let mut game = Game::start(made.clone());
    for d in reach.chain(path.iter().skip(1).map(|p| p.1)) { if game.won { break; } game.step(d); made.way.push(d); }
    made
}
impl Game {
    pub fn start(round: Round) -> Self { Self { at: round.start, left: vec![0; round.lamps.len()], moves: 0, won: false, round } }
    /// One move. Walking off the grid, or moving after the round is won, changes nothing. Lamps burn down
    /// one with every move made; the lamp walked onto is lit afresh. Answers whether it was a move.
    pub fn step(&mut self, dir: &str) -> bool {
        let Some(d) = LAMP_DIRS.iter().find(|d| d.0 == dir).filter(|_| !self.won) else { return false };
        let at = (self.at.0 + d.1, self.at.1 + d.2);
        if at.0 < 0 || at.1 < 0 || at.0 >= self.round.size || at.1 >= self.round.size { return false; }
        for (n, lamp) in self.left.iter_mut().zip(&self.round.lamps) { *n = if *lamp == at { self.round.burn } else { (*n - 1).max(0) }; }
        self.at = at; self.moves += 1; self.won = self.left.iter().all(|n| *n > 0);
        true
    }
    /// The game in words, for the line under the grid and for a screen reader.
    pub fn words(&self) -> String {
        let Self { round, at, left, moves, won } = self;
        let (lit, total) = (left.iter().filter(|n| **n > 0).count(), round.lamps.len());
        if *won { return format!("Round {} is won in {moves} moves: all {total} lamps are lit at once.", round.round + 1); }
        let dark = round.lamps.iter().zip(left).filter(|(_, n)| **n == 0).map(|(l, _)| (l.0 - at.0, l.1 - at.1)).min_by_key(|(x, z)| x.abs() + z.abs());
        let toward = dark.map_or(String::new(), |(x, z)| {
            let ways: Vec<_> = [(x, "east", "west"), (z, "south", "north")].iter().filter(|w| w.0 != 0).map(|w| format!("{} {}", w.0.abs(), if w.0 > 0 { w.1 } else { w.2 })).collect();
            format!(" The nearest dark lamp is {}.", if ways.is_empty() { "under you".into() } else { ways.join(" and ") })
        });
        let fading = left.iter().filter(|n| **n > 0).min().filter(|n| **n <= 2).map_or(String::new(), |n| format!(" A lamp goes out in {n} {}.", if *n == 1 { "move" } else { "moves" }));
        format!("You are at column {}, row {} of {}. {lit} of {total} lamps lit.{toward}{fading}", at.0 + 1, at.1 + 1, round.size)
    }
}
