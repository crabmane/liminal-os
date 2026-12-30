//! What the programs of the PC work out, without a window: the drawing of Pixel Pad, the puzzle of Night
//! Floor, the addresses and colours of the Hypernet, and the wallpapers (src/ui/home/pc.mjs and apps).
use crate::pieces::SCHEMES;
use liminal_base::js::round;
use std::f64::consts::PI;

// ---- Pixel Pad: a picture is the room's own kind, a square of dots with one character each
pub type Dot = (i32, i32);
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Tool { #[default] Pen, Line, Box, Solid, Fill, Eraser, Pick }
impl Tool { /** A tool that is drawn from one end to the other. */ pub fn shaped(self) -> bool { matches!(self, Self::Line | Self::Box | Self::Solid) } }
pub fn blank(side: usize) -> String { ".".repeat(side * side) }
fn points((mut x, mut y): Dot, to: Dot) -> Vec<Dot> {
    let (dx, dy, sx, sy) = ((to.0 - x).abs(), -(to.1 - y).abs(), if x < to.0 { 1 } else { -1 }, if y < to.1 { 1 } else { -1 });
    let (mut out, mut err) = (vec![], dx + dy);
    loop {
        out.push((x, y));
        if (x, y) == to { return out; }
        let e = 2 * err;
        if e >= dy { err += dy; x += sx; }
        if e <= dx { err += dx; y += sy; }
    }
}
/// One stroke of a tool from one dot to another. The mirror does the same on the other half.
pub fn paint(dots: &str, side: usize, tool: Tool, from: Dot, to: Dot, ink: char, mirror: bool) -> String {
    let (mut cells, n, mark) = (dots.as_bytes().to_vec(), side as i32, if tool == Tool::Eraser { b'.' } else { ink as u8 });
    let at = |x: i32, y: i32| (y * n + x) as usize;
    if tool == Tool::Fill {
        for x in [Some(to.0), mirror.then_some(n - 1 - to.0)].into_iter().flatten() {
            let (was, mut todo) = (cells[at(x, to.1)], vec![(x, to.1)]);
            if was == mark { continue; }
            while let Some((a, b)) = todo.pop() {
                if a < 0 || b < 0 || a >= n || b >= n || cells[at(a, b)] != was { continue; }
                cells[at(a, b)] = mark;
                todo.extend([(a + 1, b), (a - 1, b), (a, b + 1), (a, b - 1)]);
            }
        }
    } else {
        let hit = if matches!(tool, Tool::Box | Tool::Solid) {
            let (a, b, c, d) = (from.0.min(to.0), from.0.max(to.0), from.1.min(to.1), from.1.max(to.1));
            (c..=d).flat_map(|y| (a..=b).map(move |x| (x, y))).filter(|(x, y)| tool == Tool::Solid || *x == a || *x == b || *y == c || *y == d).collect()
        } else { points(from, to) };
        for (x, y) in hit { cells[at(x, y)] = mark; if mirror { cells[at(n - 1 - x, y)] = mark; } }
    }
    cells.into_iter().map(char::from).collect()
}
/// A new size keeps the drawing in the middle. A smaller one cuts the edges.
pub fn resize(dots: &str, side: usize, next: usize) -> String {
    let (n, shift, old) = (side as i32, (next as i32 - side as i32) / 2, dots.as_bytes());
    (0..(next * next) as i32).map(|i| { let (x, y) = (i % next as i32 - shift, i / next as i32 - shift); if x >= 0 && y >= 0 && x < n && y < n { char::from(old[(y * n + x) as usize]) } else { '.' } }).collect()
}
/// Undo and redo over whole values.
#[derive(Clone, Debug, Default)]
pub struct Steps<T> { past: Vec<T>, pub now: T, ahead: Vec<T> }
impl<T: Clone> Steps<T> {
    pub fn new(now: T) -> Self { Self { past: vec![], now, ahead: vec![] } }
    pub fn push(&mut self, v: T) { self.past.push(std::mem::replace(&mut self.now, v)); if self.past.len() > 100 { self.past.remove(0); } self.ahead.clear(); }
    pub fn undo(&mut self) { if let Some(v) = self.past.pop() { self.ahead.push(std::mem::replace(&mut self.now, v)); } }
    pub fn redo(&mut self) { if let Some(v) = self.ahead.pop() { self.past.push(std::mem::replace(&mut self.now, v)); } }
    pub fn can_undo(&self) -> bool { !self.past.is_empty() }
    pub fn can_redo(&self) -> bool { !self.ahead.is_empty() }
}

// ---- Night Floor: five floors of five windows; pressing one switches it and the ones beside it
pub const FLOOR: usize = 5;
/// Which windows are lit, one bit each.
pub type Board = u32;
/// The name of a shift and the fewest presses it may take.
pub const SHIFTS: [(&str, &str, usize, usize); 3] = [("short", "Short shift", 3, 4), ("normal", "Normal shift", 6, 8), ("long", "Long shift", 10, 13)];
pub fn press(board: Board, i: usize) -> Board {
    let (x, y) = (i % FLOOR, i / FLOOR);
    let mut m = 1 << i;
    if x > 0 { m |= 1 << (i - 1); }
    if x < FLOOR - 1 { m |= 1 << (i + 1); }
    if y > 0 { m |= 1 << (i - FLOOR); }
    if y < FLOOR - 1 { m |= 1 << (i + FLOOR); }
    board ^ m
}
/// The fewest presses that darken every window, or none when nothing can. Once the top row is chosen every
/// later row is forced, so trying all 32 top rows tries every answer there is.
pub fn solve(board: Board) -> Option<Vec<usize>> {
    let mut best: Option<Vec<usize>> = None;
    for top in 0..1u32 << FLOOR {
        let (mut now, mut way) = (board, vec![]);
        for i in 0..FLOOR * FLOOR { if if i < FLOOR { top >> i & 1 } else { now >> (i - FLOOR) & 1 } == 1 { way.push(i); now = press(now, i); } }
        if now == 0 && best.as_ref().is_none_or(|b| way.len() < b.len()) { best = Some(way); }
    }
    best
}
/// Made by pressing from dark, so it can always be put out. `rand` gives numbers from 0 up to 1.
pub fn make(shift: usize, mut rand: impl FnMut() -> f64) -> Board {
    let (_, _, min, max) = SHIFTS[shift];
    loop {
        let want = min + (rand() * (max - min + 1) as f64) as usize;
        let (mut free, mut board): (Vec<usize>, Board) = ((0..FLOOR * FLOOR).collect(), 0);
        for _ in 0..want { let i = (rand() * free.len() as f64) as usize; board = press(board, free.remove(i)); }
        if solve(board).is_some_and(|w| (min..=max).contains(&w.len())) { return board; }
    }
}
/// A stream of numbers that is the same for the same seed, 0 up to 1.
pub fn stream(seed: u32) -> impl FnMut() -> f64 { let mut s = u64::from(seed); move || { s = (s * 1_664_525 + 1_013_904_223) & 0xffff_ffff; s as f64 / 4_294_967_296.0 } }

// ---- the Hypernet: pages made on this computer
pub fn hash(text: &str) -> u32 { text.chars().fold(2_166_136_261, |n: u32, c| (n ^ c as u32).wrapping_mul(16_777_619)) }
/// The colours of someone's page.
pub fn scheme(id: &str) -> [u32; 4] { SCHEMES[hash(id) as usize % SCHEMES.len()] }
/// A page name for each of the crew, from their label. Two alike get numbers.
pub fn slugs<'a>(labels: impl IntoIterator<Item = &'a str>) -> Vec<String> {
    let mut seen: Vec<(String, usize)> = vec![];
    labels.into_iter().map(|l| {
        let mut base = String::new();
        for c in l.to_lowercase().trim().chars() { if c.is_whitespace() || c == '/' { if !base.ends_with('-') || base.is_empty() { base.push('-'); } } else { base.push(c); } }
        if base.is_empty() { base = "someone".into(); }
        let n = match seen.iter_mut().find(|s| s.0 == base) { Some(s) => { s.1 += 1; s.1 } None => { seen.push((base.clone(), 1)); 1 } };
        if n > 1 { format!("{base}-{n}") } else { base }
    }).collect()
}
/// What was typed, as an address: the front part may be left off.
pub fn address(text: &str) -> String {
    let low = text.trim().to_lowercase();
    let rest = low.strip_prefix("hyper:").map_or(low.as_str(), |r| r.trim_start_matches('/')).trim_end_matches('/').split_whitespace().collect::<Vec<_>>().join("-");
    format!("hyper://{}", if rest.is_empty() { "home" } else { &rest })
}
/// The strip over someone's page, 24 by 3 squares, the same on both sides: the number of a colour of the scheme, or none.
pub fn banner(seed: &str) -> Vec<Option<usize>> {
    let mut n = hash(seed);
    let half: Vec<u32> = (0..36).map(|_| { n = n.wrapping_mul(1_103_515_245).wrapping_add(12_345); (n >> 16) % 5 }).collect();
    (0..72).map(|i: usize| { let (x, y) = (i % 24, i / 24); let v = half[y * 12 + x.min(23 - x)]; (v > 2).then(|| v as usize - 1) }).collect()
}

// ---- wallpapers: painted small and shown large and hard-edged
struct Paper { w: i64, h: i64, px: Vec<[u8; 3]> }
impl Paper {
    fn rect(&mut self, x: i64, y: i64, w: i64, h: i64, c: u32) { self.mix(x, y, w, h, c, 255.0); }
    fn mix(&mut self, x: i64, y: i64, w: i64, h: i64, c: u32, a: f64) {
        let c = crate::room::bytes(c);
        for r in y.max(0)..(y + h).min(self.h) { for q in x.max(0)..(x + w).min(self.w) { let p = &mut self.px[(r * self.w + q) as usize]; for n in 0..3 { p[n] = round(f64::from(p[n]) + (c[n] - f64::from(p[n])) * a / 255.0) as u8; } } }
    }
    fn bands(&mut self, y1: f64, colors: &[u32]) {
        let h = y1 / colors.len() as f64;
        for (i, c) in colors.iter().enumerate() {
            let top = round(i as f64 * h) as i64;
            self.rect(0, top, self.w, h.ceil() as i64 + 1, *c);
            if i > 0 { for x in (0..self.w).step_by(2) { self.rect(x, top - 1, 1, 1, *c); self.rect(x + 1, top - 2, 1, 1, *c); } }
        }
    }
    fn disc(&mut self, cx: i64, cy: i64, r: i64, c: u32, gap: impl Fn(i64) -> bool) { for y in -r..=r { if gap(y) { continue; } let w = ((r * r - y * y) as f64).sqrt() as i64; self.rect(cx - w, cy + y, w * 2 + 1, 1, c); } }
}
/// A wallpaper `w` by `h` dots, three bytes each. `t` counts the moments of one that moves.
pub fn wallpaper(id: &str, w: usize, h: usize, t: i64) -> Vec<[u8; 3]> {
    let mut g = Paper { w: w as i64, h: h as i64, px: vec![[0; 3]; w * h] };
    let (iw, ih, fw, fh, area) = (g.w, g.h, w as f64, h as f64, (w * h) as f64);
    let at = |v: f64| v.floor() as i64;
    let near = |v: f64| round(v) as i64;
    match id {
        "skyline" => {
            let mut r = stream(7);
            g.bands(fh, &[0x0b0a1c, 0x100e29, 0x171238, 0x221746, 0x341d52, 0x4d2557]);
            for i in 0..(area / 260.0).ceil() as i64 { let (x, y) = (at(r() * fw), at(r() * fh * 0.55)); g.rect(x, y, 1, 1, if (i + t) % 41 != 0 { 0x8b86b8 } else { 0xf6f0e2 }); }
            let (mx, my) = (near(fw * 0.8), near(fh * 0.18));
            g.disc(mx, my, near(fh * 0.07).max(5), 0xf6e9c8, |_| false);
            for (dx, dy, size) in [(-4, -2, 0.018), (3, 4, 0.012), (2, -5, 0.008)] { g.disc(mx + dx, my + dy, near(fh * size).max(1), 0xdcc595, |_| false); }
            for (base, tall, body, lit, share) in [(0.78, 0.34, 0x261b48, 0x9a78ad, 0.14), (1.0, 0.42, 0x0a0816, 0xf2c14e, 0.2)] {
                let mut x = -3;
                while x < iw {
                    let bw = 8 + at(r() * 14.0);
                    let top = at(fh * base) - at(fh * (0.1 + r() * tall));
                    g.rect(x, top, bw, ih - top, body);
                    if r() < 0.3 { g.rect(x + (bw >> 1), top - 4, 1, 4, body); }
                    let mut wy = top + 2;
                    while wy < ih - 2 {
                        let mut wx = x + 2;
                        while wx < x + bw - 2 { let on = r() < share; let blink = r() < 0.02 && (t >> 3) % 2 != 0; if on != blink { g.rect(wx, wy, 1, 2, lit); } wx += 3; }
                        wy += 4;
                    }
                    x += bw + 1;
                }
            }
        }
        "dunes" => {
            g.bands(fh * 0.7, &[0x1c0e24, 0x32132e, 0x551b33, 0x7d2a34, 0xa84333, 0xcf6b37]);
            g.disc(near(fw * 0.62), near(fh * 0.5), near(fh * 0.17), 0xf7b554, |_| false);
            let mut r = stream(3);
            for _ in 0..(fw / 8.0).ceil() as i64 { let (x, y) = (at(r() * fw), at(r() * fh * 0.25)); g.rect(x, y, 1, 1, 0xf9c5a0); }
            for (base, amp, freq, shift, light, dark) in [(0.62, 0.06, 2.1, 1.0, 0x8c3b33, 0x732e30), (0.72, 0.09, 1.3, 4.0, 0x5c2230, 0x4a1a2b), (0.86, 0.08, 1.7, 2.0, 0x2c1022, 0x200b1a)] {
                for x in 0..iw { let a = (x as f64 / fw) * PI * 2.0 * freq + shift; let y = near(fh * (base + amp * a.sin() + amp * 0.3 * (a * 2.7).sin())); g.rect(x, y, 1, ih - y, if a.cos() > 0.0 { light } else { dark }); }
            }
        }
        "grid" => {
            let hz = near(fh * 0.58);
            g.bands(hz as f64, &[0x0a0820, 0x140d31, 0x241143, 0x3d1650, 0x661c58]);
            let mut r = stream(11);
            for _ in 0..(area / 500.0).ceil() as i64 { let (x, y) = (at(r() * fw), at(r() * hz as f64 * 0.6)); g.rect(x, y, 1, 1, 0xa8c6f5); }
            let sr = near(fh * 0.22);
            g.disc(iw >> 1, hz - 1, sr, 0xf48b6a, |y| y > 0 || (y as f64 > -sr as f64 * 0.6 && (y + 200) % 4 == 0));
            g.disc(iw >> 1, hz - 1, near(sr as f64 * 0.62), 0xf2c14e, |y| y as f64 > -sr as f64 * 0.2 || (y + 200) % 4 == 0);
            g.rect(0, hz, iw, ih - hz, 0x0c0819); g.rect(0, hz, iw, 1, 0x7a3fa0);
            for i in -14..=14 { for y in hz + 1..ih { g.rect(near(fw / 2.0 + (i * (y - hz + 3) * iw) as f64 / 260.0), y, 1, 1, 0x7a3fa0); } }
            for i in 0..9 { let d = (f64::from(i) + (t % 6) as f64 / 6.0) / 9.0; g.rect(0, hz + near(d * d * (ih - hz) as f64), iw, 1, 0x7a3fa0); }
        }
        "rain" => {
            g.bands(fh, &[0x0a1020, 0x0e172c, 0x121f38, 0x16263f, 0x1a2b42]);
            let mut r = stream(5);
            for i in 0..46 { let (x, y, s) = (at(r() * fw), at(fh * (0.5 + r() * 0.45)), 2 + at(r() * 4.0)); let c = [0x5a4a2c, 0x24505a, 0x4c2a4e, 0x2c3f6b][i % 4]; g.rect(x, y + 1, s + 2, s, c); g.rect(x + 1, y, s, s + 2, c); }
            for _ in 0..(area / 190.0).ceil() as i64 { let (x, v) = (at(r() * fw), 2 + at(r() * 3.0)); let y = (at(r() * fh) + t * v) % ih; g.rect(x, y, 1, 2 + v, if v > 3 { 0x4f6d93 } else { 0x2f4668 }); }
            for x in [near(fw * 0.33), near(fw * 0.67)] { g.rect(x, 0, 2, ih, 0x05070f); }
            g.rect(0, near(fh * 0.3), iw, 2, 0x05070f);
        }
        "static" => {
            g.rect(0, 0, iw, ih, 0x121019);
            let mut r = stream(100 + (t % 8) as u32);
            for i in 0..(area / 6.0).ceil() as usize { let (x, y) = (at(r() * fw), at(r() * fh)); g.rect(x, y, 1, 1, [0x221e2e, 0x2f2a3e, 0x433c58, 0x0a0810][i % 4]); }
            for k in 0..3 { g.mix(0, (k * near(fh / 3.0) + t * 2) % ih, iw, 5, 0xffffff, 10.0); }
        }
        _ => { g.rect(0, 0, iw, ih, 0x17141f); for y in (0..ih).step_by(4) { for x in ((y >> 2) % 2 * 2..iw).step_by(4) { g.rect(x, y, 1, 1, 0x1d1927); } } }
    }
    g.px
}
