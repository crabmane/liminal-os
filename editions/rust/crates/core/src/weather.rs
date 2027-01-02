//! The weather outside (src/core/weather.js): a rounded place, kept only after the person said yes, and
//! the newest reading for it. Not here: the request itself. `view` says when one is due, `request` is
//! its address, and whoever sends it (the harness's `weather::forecast`) hands the answer back to `answered`; it must follow no redirect,
//! send no cookie, give up after ten seconds and write the connection down. No address, name or error
//! of the provider's reaches the view.
use liminal_base::{fail, files, js, json, Clock, Res, Value};
use std::fs;
use std::path::{Path, PathBuf};

const FILE: &str = "weather-location.json";
const MINUTE: i64 = 60_000;
/// The most an answer may hold.
pub const MAX_ANSWER: usize = 32_768;
const CODES: [i64; 28] = [0, 1, 2, 3, 45, 48, 51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 71, 73, 75, 77, 80, 81, 82, 85, 86, 95, 96, 99];

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Point { pub lat: f64, pub lon: f64 }
impl Point { pub fn json(self) -> Value { json!({"lat": js::num(self.lat), "lon": js::num(self.lon)}) } }
fn between(v: &Value, a: f64, b: f64) -> Option<f64> { v.as_f64().filter(|n| (a..=b).contains(n)) }

/// The place to a tenth of a degree, about eleven kilometres.
pub fn grid(lat: &Value, lon: &Value) -> Res<Point> {
    let (Some(lat), Some(lon)) = (between(lat, -90.0, 90.0), between(lon, -180.0, 180.0)) else { fail!("Check latitude and longitude.") };
    let near = |f: f64| js::fixed(f, 1).parse().unwrap_or(f);
    Ok(Point { lat: near(lat), lon: near(lon) })
}
/// What a forecast says about now, or a refusal when any of it could not be true.
pub fn reading(data: &Value, now: i64) -> Res<Value> {
    let (c, s) = (&data["current"], now as f64 / 1000.0);
    let read = || {
        let code = js::safe_int(&c["weather_code"]).filter(|n| CODES.contains(n))?;
        let day = js::safe_int(&c["is_day"]).filter(|n| (0..=1).contains(n))?;
        let time = between(&c["time"], s - 1800.0, s + 300.0)?;
        let [celsius, clouds, wind, direction, mm] = [("temperature_2m", -100.0, 100.0), ("cloud_cover", 0.0, 100.0), ("wind_speed_10m", 0.0, 500.0), ("wind_direction_10m", 0.0, 360.0), ("precipitation", 0.0, 500.0)].map(|(k, a, b)| between(&c[k], a, b).map(js::num));
        let solar: Vec<Value> = (0..2).filter_map(|i| {
            let rise = between(&data["daily"]["sunrise"][i], time - 86_400.0, time + 172_800.0)?;
            let set = between(&data["daily"]["sunset"][i], rise + 1.0, rise + 86_400.0)?;
            Some(json!([js::num(rise * 1000.0), js::num(set * 1000.0)]))
        }).collect();
        Some(json!({"time": js::num(time * 1000.0), "code": code, "day": day == 1, "celsius": celsius?, "clouds": clouds?, "wind": wind?, "direction": direction?, "mm": mm?, "solar": solar}))
    };
    match read() { Some(r) => Ok(r), None => fail!("Invalid weather data.") }
}
/// A request that is due. The number goes back with its answer, so an answer to an older one is let go.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Request { pub number: u64, pub address: String }
pub struct Station { file: PathBuf, clock: Clock, point: Option<Point>, sample: Option<Value>, status: &'static str, due: i64, number: u64, active: bool, waiting: Option<Request> }
impl Station {
    /// Off unless a readable saved choice says otherwise.
    pub fn open(dir: &Path, clock: Clock) -> Self {
        let file = dir.join(FILE);
        let point = files::read_lossy(&file).ok().and_then(|t| js::parse(&t)).filter(|p| p["enabled"] == true && p["version"].as_f64() == Some(1.0)).and_then(|p| grid(&p["lat"], &p["lon"]).ok());
        Self { file, clock, point, sample: None, status: if point.is_some() { "connecting" } else { "off" }, due: 0, number: 0, active: false, waiting: None }
    }
    /// `{point, sample, status, pending}`. Looking is what makes a request due.
    pub fn view(&mut self) -> Value {
        let now = self.clock.now();
        if self.sample.as_ref().is_some_and(|s| between(&s["time"], (now - 30 * MINUTE) as f64, (now + 5 * MINUTE) as f64).is_none()) { self.sample = None; self.status = "offline"; self.due = 0; }
        if let Some(p) = self.point.filter(|_| !self.active && (now >= self.due || self.due - now > 15 * MINUTE)) {
            self.active = true;
            self.number += 1;
            self.waiting = Some(Request { number: self.number, address: format!("https://api.open-meteo.com/v1/forecast?latitude={}&longitude={}&current=weather_code%2Ctemperature_2m%2Ccloud_cover%2Cprecipitation%2Cwind_speed_10m%2Cwind_direction_10m%2Cis_day&daily=sunrise%2Csunset&timeformat=unixtime&timezone=auto&forecast_days=2", js::num_text(p.lat), js::num_text(p.lon)) });
        }
        json!({"point": self.point.map(Point::json), "sample": self.sample, "status": self.status, "pending": self.active})
    }
    /// The number of the last request.
    pub fn asked(&self) -> u64 { self.number }
    /// The request to send now, once.
    pub fn request(&mut self) -> Option<Request> { self.waiting.take() }
    /// The body of a good answer, or nothing when the request failed.
    pub fn answered(&mut self, number: u64, body: Option<&[u8]>) {
        if !self.active || number != self.number { return; }
        self.active = false;
        let now = self.clock.now();
        let read = body.filter(|b| b.len() <= MAX_ANSWER).and_then(|b| js::parse(&String::from_utf8_lossy(b))).and_then(|d| reading(&d, now).ok());
        match read {
            Some(s) => { self.sample = Some(s); self.status = "current"; self.due = now + 15 * MINUTE; }
            None => { self.status = if self.sample.is_some() { "cached" } else { "offline" }; self.due = now + 3 * MINUTE; }
        }
    }
    /// Asks `confirm` about the rounded place, and keeps it only on a yes.
    pub fn enable(&mut self, lat: &Value, lon: &Value, confirm: impl FnOnce(Point) -> bool) -> Res<Value> {
        let next = grid(lat, lon)?;
        if self.point.is_some() { fail!("Disconnect weather before changing locations."); }
        if confirm(next) {
            if let Some(dir) = self.file.parent() { fs::create_dir_all(dir)?; }
            files::replace(&self.file, &js::stringify(&json!({"version": 1, "enabled": true, "lat": js::num(next.lat), "lon": js::num(next.lon)})))?;
            self.point = Some(next);
            self.status = "connecting";
            self.due = 0;
        }
        Ok(self.view())
    }
    pub fn disable(&mut self) -> Res<Value> {
        (self.point, self.sample, self.active, self.waiting, self.status) = (None, None, false, None, "off");
        match fs::remove_file(&self.file) { Err(e) if !files::missing(&e) => return Err(e.into()), _ => {} }
        Ok(self.view())
    }
}
