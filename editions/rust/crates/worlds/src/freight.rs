//! freight.gd (3D): Roofline Express, a cargo ride between four roofs. It is a game: cargo and time last
//! for the visit, and nothing is saved, scored or sent. Here are how the shuttle moves, where it may
//! land and what is told; the roofs, the shuttle, the camera and the keys themselves are left out.
//! Places are kept in the engine's 32 bits, time and limits in 64, so a flight ends on the same tick.

/// A place or a speed: east, up, south.
pub type V3 = [f32; 3];
pub const PADS: [V3; 4] = [[0.0, 0.0, 24.0], [-23.0, 0.0, -8.0], [19.0, 0.0, -23.0], [24.0, 0.0, 13.0]];
pub const NAMES: [&str; 4] = ["Mall", "Print works", "Hotel", "Cold store"];
/// How far out the shuttle may fly, how near the middle of a pad it has to land, and how it stands there.
pub const LIMIT: f64 = 33.0;
pub const RADIUS: f64 = 4.2;
pub const TOUCHDOWN: f64 = 0.65;
pub const CRUISE: f64 = 7.0;
pub const CONTROLS: &str = "Space lift · WASD steer · Shift descend · P pilot assist\nR restart · Tab pause · Esc exit to mall";

fn length(v: V3) -> f32 { (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).sqrt() }
fn sub(a: V3, b: V3) -> V3 { std::array::from_fn(|i| a[i] - b[i]) }
fn limited(v: V3, most: f32) -> V3 { let l = length(v); if l > 0.0 && most < l { v.map(|n| n / l * most) } else { v } }
fn toward(from: V3, to: V3, by: f32) -> V3 {
    let gap = sub(to, from);
    let l = length(gap);
    if l <= by || l < 0.00001 { to } else { std::array::from_fn(|i| from[i] + gap[i] / l * by) }
}
fn flat(a: V3, b: V3) -> f64 { let (x, z) = (a[0] - b[0], a[2] - b[2]); f64::from((x * x + z * z).sqrt()) }

#[derive(Clone, Debug, PartialEq)]
pub struct Flight { pub at: V3, pub velocity: V3, /** The pad it flies to, counted from 1; 4 is the way home. */ pub stop: usize, pub elapsed: f64, pub airborne: bool, pub assisted: bool, pub finished: bool, pub paused: bool }
impl Default for Flight { fn default() -> Self { Self::new() } }
impl Flight {
    pub fn new() -> Self { Self { at: [PADS[0][0], TOUCHDOWN as f32, PADS[0][2]], velocity: [0.0; 3], stop: 1, elapsed: 0.0, airborne: false, assisted: false, finished: false, paused: false } }
    /// The pilot assist, on or off. It cannot be changed while the ride is paused or over.
    pub fn assist(&mut self) { if !self.paused && !self.finished { self.assisted = !self.assisted; } }
    pub fn pause(&mut self) { self.paused = !self.paused; }
    /// One tick with the keys that are held. Any of them takes the shuttle back from the assist.
    pub fn steer(&mut self, held: V3, delta: f64) {
        if self.paused || self.finished { return; }
        if held != [0.0; 3] { self.assisted = false; }
        self.fly(held, delta);
    }
    pub fn fly(&mut self, axis: V3, delta: f64) {
        if self.finished || self.paused { return; }
        let target = PADS[self.stop % PADS.len()];
        let mut offset = sub(target, self.at);
        offset[1] = 0.0;
        let mut desired = limited(axis, 1.0);
        for (n, by) in desired.iter_mut().zip([12.0, 6.0, 12.0]) { *n *= by; }
        if self.assisted {
            let altitude = if f64::from(length(offset)) < 1.4 { TOUCHDOWN - 0.3 } else { CRUISE };
            desired = limited(offset.map(|n| n * 1.5), 10.0);
            desired[1] = ((altitude - f64::from(self.at[1])) * 2.0).clamp(-4.0, 4.0) as f32;
        }
        if !self.airborne {
            if desired[1] <= 0.0 { return; }
            self.airborne = true;
        }
        self.elapsed += delta;
        self.velocity = toward(self.velocity, desired, (22.0 * delta) as f32);
        let mut next: V3 = std::array::from_fn(|i| self.at[i] + self.velocity[i] * delta as f32);
        for (i, low, high) in [(0, -LIMIT, LIMIT), (2, -LIMIT, LIMIT), (1, TOUCHDOWN, 16.0)] { next[i] = f64::from(next[i]).clamp(low, high) as f32; }
        // Hover support prevents landing off the marked roofs.
        if f64::from(next[1]) <= TOUCHDOWN {
            if flat(next, target) <= RADIUS && length([self.velocity[0], 0.0, self.velocity[2]]) < 2.0 {
                self.velocity = [0.0; 3];
                self.airborne = false;
                self.assisted = false;
                self.stop += 1;
                self.finished = self.stop > PADS.len();
            } else {
                self.velocity[1] = self.velocity[1].max(0.0);
            }
        }
        self.at = next;
    }
    /// Whether there is still cargo on board: the last way is flown empty.
    pub fn loaded(&self) -> bool { self.stop < PADS.len() }
    pub fn readout(&self) -> String { format!("ROOFLINE EXPRESS   /   SIMULATION      {} / 4     {:.1} s", self.stop - 1, self.elapsed) }
    pub fn guidance(&self) -> String {
        if self.finished { return "Route complete. R to fly again.".into(); }
        if self.paused { return "Paused. Tab to resume.".into(); }
        let to = self.stop % PADS.len();
        format!("{}  {} · {:.1} m away · height {:.1} m\nLand slowly on amber. White is your shuttle.", if self.assisted { "ASSIST" } else { "MANUAL" }, NAMES[to], flat(PADS[to], self.at), f64::from(self.at[1]) - TOUCHDOWN)
    }
}
