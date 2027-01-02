//! The weather outside, over the maps: the newest reading of the place the owner chose, and the light of
//! its sun. Nothing is asked and nothing is sent until a place was chosen and allowed; then the rounded
//! place goes to Open-Meteo about every fifteen minutes while the window is open. Counterpart of
//! `src/ui/weather.mjs`; the place and its reading are kept by `liminal_core::weather`.
use crate::session::Desk;
use eframe::egui::{pos2, vec2, Color32, Mesh, Painter, Rect};
use liminal_base::{fail, js, json, Res, Value};
use liminal_core::weather::{Point, Station};
use liminal_harness::providers::Stop;
use liminal_harness::weather::{forecast, forecast_from};

const ASK: &str = "weather:ask";
const SAFE: &str = "Safe mode is on. Restart the app to use live weather.";
const MINUTE: i64 = 60_000;

pub fn condition(s: &Value) -> &'static str {
    let (code, mm) = (s["code"].as_i64().unwrap_or(-1), s["mm"].as_f64().unwrap_or(0.0));
    match code {
        95.. => "Thunderstorm", 71 | 73 | 75 | 77 | 85 | 86 => "Snow", 56 | 57 | 66 | 67 => "Freezing rain", 51..=59 => "Drizzle", 60.. => "Rain",
        _ if mm > 0.0 => "Rain", 45.. => "Fog", 0 => "Clear", 1 => "Mostly clear", 2 => "Partly cloudy", _ => "Overcast",
    }
}
/// Dawn and dusk are the half hours around the sun's rise and set there.
pub fn phase(s: &Value, now: i64) -> &'static str {
    for d in s["solar"].as_array().into_iter().flatten() {
        let (Some(rise), Some(set)) = (d[0].as_i64(), d[1].as_i64()) else { continue };
        if (now - rise).abs() < 30 * MINUTE { return "dawn"; }
        if (now - set).abs() < 30 * MINUTE { return "dusk"; }
        if now >= rise && now < set { return "day"; }
    }
    if s["day"] == true || s["day"] == 1 { "day" } else { "night" }
}
/// What of a reading is drawn.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Air { pub label: &'static str, pub fall: &'static str, pub drift: f64, pub mist: f64, pub strength: f64, pub clouds: f64 }
pub fn air(s: &Value) -> Air {
    let n = |k: &str| s[k].as_f64().unwrap_or(0.0);
    let label = condition(s);
    Air { label, fall: if label == "Snow" { "snow" } else if n("code") >= 51.0 || n("mm") > 0.0 { "rain" } else { "dry" }, drift: -(n("direction").to_radians()).sin() * (n("wind") * 2.5).min(120.0),
        mist: if label == "Fog" { 0.26 } else { n("clouds") * 0.000_85 }, strength: (0.18 + n("mm") * 0.15).min(0.65), clouds: n("clouds") }
}

/// What this run knows of the weather. It belongs to the profile, not to a world.
#[derive(Default)]
pub struct Sky { station: Option<Station>, state: Value, next: i64, /** What is over the maps now, if a reading is fresh. */ pub now: Option<Air>, /** The light where the owner said they are. */ pub light: Option<&'static str>, /** A few words for the top bar; nothing when no place is chosen. */ pub short: Option<String>, pub words: String, #[cfg(test)] pub service: Option<String> }
impl Sky {
    fn station(&mut self, root: &std::path::Path, clock: &liminal_base::Clock) -> &mut Station { self.station.get_or_insert_with(|| Station::open(root, clock.clone())) }
    pub fn point(&self) -> Option<(f64, f64)> { Some((self.state["point"]["lat"].as_f64()?, self.state["point"]["lon"].as_f64()?)) }
    /// Reads the state again. True when something to be seen changed.
    fn paint(&mut self, d: &liminal_base::Clock, held: bool) -> bool {
        let (now, s, was) = (d.now(), self.state["sample"].clone(), (self.now, self.light, self.words.clone()));
        let fresh = s["time"].as_i64().is_some_and(|t| now - t <= 30 * MINUTE && t - now <= 5 * MINUTE);
        (self.now, self.light) = if fresh { (Some(air(&s)), Some(phase(&s, now))) } else { (None, None) };
        let status = self.state["status"].as_str().unwrap_or("off");
        (self.short, self.words) = if let (true, Some(a)) = (fresh, self.now) {
            let c = s["celsius"].as_f64().unwrap_or(0.0);
            let short = format!("{} · {}°F", a.label, js::num_text(js::round(c * 1.8 + 32.0)));
            let words = format!("{} · {short} / {}°C · wind {} mph · {} device time · Open-Meteo", if status == "cached" { "Cached" } else { "Current model" }, js::num_text(c), js::num_text(js::round(s["wind"].as_f64().unwrap_or(0.0) * 0.621_371)), d.local(s["time"].as_i64().unwrap_or(0)).strftime("%-I:%M %p"));
            (Some(if status == "cached" { format!("Cached · {short}") } else { short }), words)
        } else if self.point().is_some() {
            let short = if status == "connecting" { "Connecting…" } else { "Weather offline" };
            (Some(short.into()), format!("{short} · device clock · retrying automatically"))
        } else { (None, if held { "Weather held by safe mode · device clock" } else { "Weather off · device clock" }.into()) };
        was != (self.now, self.light, self.words.clone())
    }
}
/// Asks when it is time to, and takes in what came back. Called while the window is open.
pub fn tend(d: &mut Desk) {
    if d.look || d.safe { d.sky.paint(&d.clock.clone(), d.safe); return; }
    let (root, clock, now) = (d.root.clone(), d.clock.clone(), d.clock.now());
    let back = d.back(ASK);
    let out = d.out(ASK);
    let st = d.sky.station(&root, &clock);
    if let Some(r) = back { let r = r.unwrap_or_default(); st.answered(r["number"].as_u64().unwrap_or(0), r["body"].as_str().map(str::as_bytes)); d.sky.next = 0; }
    else if now < d.sky.next && d.sky.next - now <= 15_000 { if d.sky.paint(&clock, false) { d.stamp += 1; } return; }
    let st = d.sky.station(&root, &clock);
    let mut v = st.view();
    if let Some(q) = st.request() {
        let service = { #[cfg(test)] { d.sky.service.clone() } #[cfg(not(test))] { None::<String> } };
        let (n, address) = (q.number, q.address);
        let sent = d.errand(ASK, move || {
            let stop = Stop::default();
            let body = service.map_or_else(|| forecast(&address, &stop), |s| forecast_from(&s, &address, &stop));
            Ok(json!({ "number": n, "body": body.map(|b| String::from_utf8_lossy(&b).into_owned()) }))
        });
        if sent.is_err() { d.sky.station(&root, &clock).answered(n, None); }
    } else if v["pending"] == true && !out {
        // The question was let go with the world it was asked from: it counts as failed.
        let st = d.sky.station(&root, &clock);
        st.answered(st.asked(), None);
        v = st.view();
    }
    d.sky.next = now + if v["pending"] == true { 1000 } else { 15_000 };
    d.sky.state = v;
    if d.sky.paint(&clock, false) { d.stamp += 1; }
}
/// The rounded place that would be sent, for the question before it is.
pub fn place(lat: &str, lon: &str) -> Res<Point> {
    let n = |t: &str, most: f64| t.trim().parse::<f64>().ok().filter(|n| n.is_finite() && n.abs() <= most);
    let (Some(lat), Some(lon)) = (n(lat, 90.0), n(lon, 180.0)) else { fail!("Latitude must be between −90 and 90 and longitude between −180 and 180.") };
    liminal_core::weather::grid(&js::num(lat), &js::num(lon))
}
/// Keeps the place, after the owner's own yes to it. Only now is anything asked of the service.
pub fn enable(d: &mut Desk, p: Point) -> Res<String> {
    d.may()?;
    if d.safe { fail!("{SAFE}"); }
    let (root, clock) = (d.root.clone(), d.clock.clone());
    let v = p.json();
    d.sky.station(&root, &clock).enable(&v["lat"], &v["lon"], |_| true)?;
    d.sky.next = 0;
    tend(d);
    Ok("Live weather is on.".into())
}
pub fn disable(d: &mut Desk) -> Res<String> {
    d.may()?;
    if d.safe { fail!("{SAFE}"); }
    let (root, clock) = (d.root.clone(), d.clock.clone());
    d.sky.state = d.sky.station(&root, &clock).disable()?;
    d.sky.paint(&clock, false);
    Ok("Live weather is off, and the place is forgotten.".into())
}

/// Mist, and rain or snow, over a map. `t` is in seconds; it stands still where less motion is chosen.
pub fn draw(p: &Painter, rect: Rect, a: &Air, t: f64) {
    let p = p.with_clip_rect(rect);
    let mut mesh = Mesh::default();
    let (top, clear) = (Color32::from_rgba_unmultiplied(185, 203, 217, (a.mist * 255.0) as u8), Color32::from_rgba_unmultiplied(185, 203, 217, 0));
    let low = rect.top() + rect.height() * 0.86;
    for (x, y, c) in [(rect.left(), rect.top(), top), (rect.right(), rect.top(), top), (rect.right(), low, clear), (rect.left(), low, clear)] { mesh.colored_vertex(pos2(x, y), c); }
    mesh.add_triangle(0, 1, 2); mesh.add_triangle(0, 2, 3);
    p.add(mesh);
    if a.fall == "dry" { return; }
    let snow = a.fall == "snow";
    let k = (t / if snow { 5.0 } else { 1.0 }).fract() as f32;
    let ink = if snow { Color32::WHITE } else { Color32::from_rgb(0xd0, 0xe4, 0xef) }.gamma_multiply(a.strength as f32);
    // Two sheets that repeat every so many points: each falls a whole number of its own heights a turn.
    for (w, h, x, y, size) in [(77.0f32, 120.0f32, 17.0f32, 25.0f32, if snow { 2.0 } else { 6.0 }), (113.0, 60.0, 53.0, if snow { 39.0 } else { 27.0 }, if snow { 1.5 } else { 5.0 })] {
        let (dx, dy) = ((a.drift as f32 * k).rem_euclid(w), k * 120.0 % h);
        for i in -1..=(rect.width() / w) as i32 { for j in -1..=(rect.height() / h) as i32 {
            let at = pos2(rect.left() + i as f32 * w + x + dx, rect.top() + j as f32 * h + y + dy);
            if snow { p.circle_filled(at, size, ink); } else { p.line_segment([at, at + vec2(a.drift as f32 * 0.05, size * 2.0)], (1.0, ink)); }
        } }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use liminal_base::replay::{run, Stage, Subject};
    struct Original;
    impl Subject for Original {
        fn open(_: &Stage) -> Res<Self> { Ok(Self) }
        fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
            let text = |i: usize| a[i].as_str().unwrap_or("");
            Ok(match op {
                "routine" => { let h = a[1].as_i64().unwrap_or(0) as i8; json!({ "district": crate::panels::off_duty_place(text(0), text(2), h), "doing": crate::panels::off_duty(text(0), text(2), h) }) }
                "condition" => condition(&a[0]).into(),
                "phase" => phase(&a[0], a[1].as_i64().unwrap_or(0)).into(),
                // The last digits of a sine are the machine's own, so the drift is told to a thousandth.
                "air" => { let x = air(&a[0]); json!({ "label": x.label, "fall": x.fall, "drift": js::num(js::round(x.drift * 1000.0) / 1000.0), "mist": js::num(js::round(x.mist * 1e6) / 1e6), "strength": js::num(js::round(x.strength * 1e6) / 1e6), "clouds": js::num(x.clouds) }) }
                "station" => crate::panels::station_state(&a[0]).into(),
                _ => fail!("No such call {op}"),
            })
        }
    }
    #[test] fn the_living_mall_answers_as_recorded() { assert_eq!(run::<Original>(include_str!("../cases/living-mall.json")), 5); }
}
