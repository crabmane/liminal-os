//! How much detail the Cinematic look asks of a machine, decided from how long its frames take
//! (cine/detail.mjs). It starts at a guess, goes down a step when frames are late for a second or so,
//! and up a step only after a good while of frames that were early. A step that turned out too much is
//! tried once more, and after that not again until the city is opened anew, so the picture does not
//! swing between two steps. When even the lowest step stays under 22 frames a second for four seconds,
//! `too_much` says so: "Automatic" then goes back to a lighter look. Times in, a step out.
const LATE: f64 = 1.0 / 40.0;
const EARLY: f64 = 1.0 / 57.0;
const TOO_LATE: f64 = 1.0 / 22.0;
const TOO_LONG: f64 = 4.0;
pub const STEPS: usize = 4;
#[derive(Clone, Debug)]
pub struct Detail { too_long: f64, soon: f64, crawl: f64, level: usize, top: usize, last: usize, late: f64, early: f64, warm: f64, stuck: f64 }
impl Detail {
    /// `screen` is the time between two frames of the screen itself: on one that shows 30 a second, 30 is on time.
    pub fn new(steps: usize, start: usize, screen: f64) -> Self {
        let beat = (1.0f64 / 23.0).min(if screen > 0.0 { screen } else { 1.0 / 60.0 });
        Self { too_long: LATE.max(beat * 1.3), soon: EARLY.max(beat) * 1.12, crawl: TOO_LATE.max(beat * 1.3), level: start, top: steps - 1, last: start, late: 0.0, early: 0.0, warm: 0.0, stuck: 0.0 }
    }
    pub fn level(&self) -> usize { self.level }
    pub fn top(&self) -> usize { self.top }
    pub fn too_much(&self) -> bool { self.stuck > TOO_LONG }
    /// `dt` is the seconds since the frame before. Returns the step to draw the next frame at.
    pub fn frame(&mut self, dt: f64) -> usize {
        if dt.is_nan() || dt <= 0.0 { return self.level; }
        if self.warm < 0.6 { self.warm += dt.min(0.1); return self.level; } // the first frames of a step make its pictures and shaders
        if dt > self.too_long { self.late += dt.min(0.5); self.early = 0.0; }
        else { self.late = (self.late - dt * 1.5).max(0.0); self.early = if dt < self.soon { self.early + dt } else { (self.early - dt * 2.0).max(0.0) }; }
        if self.level == 0 { self.stuck = if dt > self.crawl { self.stuck + dt.min(0.5) } else { (self.stuck - dt * 2.0).max(0.0) }; }
        let to = if self.late > 1.1 && self.level > 0 { if self.level > self.last { self.top = self.level - 1; } self.level - 1 } else if self.early > 5.0 && self.level < self.top { self.level + 1 } else { return self.level };
        self.last = self.level; self.level = to; self.late = 0.0; self.early = 0.0; self.warm = 0.0;
        to
    }
}
fn has(name: &str, parts: &[&str]) -> bool { let n = name.to_lowercase(); parts.iter().any(|p| n.contains(p)) }
/// Whether a renderer's own name says it draws with the processor, or with the stand-in for a graphics
/// card that a virtual machine has. Nothing when it says nothing.
pub fn draws_in_software(name: &str) -> Option<bool> { (!name.is_empty()).then(|| has(name, &["swiftshader", "llvmpipe", "softpipe", "software", "basic render", "warp", "paravirtual", "svga3d", "svga 3d", "virtualbox", "parallels", "virgl", "virtio"])) }
/// Whether "Automatic" should try the Cinematic look here: on a graphics card that says its name and is
/// not one of the small ones in boards and phones, which would only spend ten seconds finding out that
/// it is too much. By name the look can be asked for on those too.
pub fn worth_trying(name: &str) -> bool { draws_in_software(name) == Some(false) && !has(name, &["v3d", "videocore", "mali", "powervr", "vivante", "tegra"]) }
/// The time between two frames of the screen, from the last few dozen frame times: the lower quarter of
/// them, so that a few late ones do not count. Nothing without enough to go by.
pub fn beat_of(times: &[f64]) -> Option<f64> { let mut t = times.to_vec(); t.sort_by(f64::total_cmp); (t.len() >= 12).then(|| t[t.len() / 4]) }
