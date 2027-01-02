//! The air of the city: the hour, the season, the weather and the strange hours (src/core/city/atmosphere.mjs).
//! Worked out from the device clock, the seed and the owner's choices. Nothing is fetched here.
use crate::{data::{self, reals}, districts::CHUNK, generate::Block, hash_text, mix, mixed};
use liminal_base::js::round;

pub const CLOCKS: [&str; 5] = ["local", "dawn", "noon", "dusk", "night"];
pub const WEATHERS: [&str; 6] = ["auto", "clear", "overcast", "rain", "fog", "snow"];
pub const SEASON_CHOICES: [&str; 6] = ["auto", "auto-south", "spring", "summer", "autumn", "winter"];
/// A moment as the device's calendar shows it. `month` counts from 0.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct When { pub year: i64, pub month: i64, pub day: i64, pub hour: i64, pub minute: i64 }
/// The hour the city is lit for: the device clock, or an hour the owner fixed.
pub fn hours_of(clock: &str, at: When) -> f64 { match clock { "dawn" => 6.2, "noon" => 12.0, "dusk" => 18.6, "night" => 23.0, _ => at.hour as f64 + at.minute as f64 / 60.0 } }
/// The season: from the month (northern or southern), or the owner's choice.
pub fn season_of(choice: &str, at: When) -> &'static str {
    if let Some(s) = data::names("seasons").find(|s| *s == choice) { return s; }
    match (at.month + if choice == "auto-south" { 6 } else { 0 }) % 12 { 2..=4 => "spring", 5..=7 => "summer", 8..=10 => "autumn", _ => "winter" }
}
/// How leaves and lawns look in a season, as multipliers of their usual colour.
pub fn season_look(season: &str) -> ([f64; 3], [f64; 3]) {
    let all = data::table("seasonLook");
    let look = all.get(season).unwrap_or(&all["summer"]);
    (reals(&look["leaf"]), reals(&look["grass"]))
}
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Weather { Clear, Overcast, Rain, Fog, Snow }
impl Weather {
    const ALL: [(Self, &'static str, &'static str); 5] = [(Self::Clear, "clear", "Clear"), (Self::Overcast, "overcast", "Overcast"), (Self::Rain, "rain", "Rain"), (Self::Fog, "fog", "Fog"), (Self::Snow, "snow", "Snow")];
    pub fn read(id: &str) -> Option<Self> { Self::ALL.iter().find(|w| w.1 == id).map(|w| w.0) }
    pub fn id(self) -> &'static str { Self::ALL[self as usize].1 }
    pub fn words(self) -> &'static str { Self::ALL[self as usize].2 }
}
/// Weather made up from the seed and the calendar: the same for a day's three-hour slot on every
/// computer, and not a forecast of anything. Kind, strength and wind.
pub fn generated_weather(seed: &str, at: When, season: &str) -> (Weather, f64, f64) {
    let h = mixed(hash_text(&format!("{seed}:weather")), &[at.year * 372 + at.month * 31 + at.day, at.hour / 3]);
    let table = data::table("odds");
    let odds: [f64; 5] = reals(table.get(season).unwrap_or(&table["summer"]));
    let (mut roll, mut kind) = (f64::from(h % 100), Weather::Clear);
    for (o, w) in odds.iter().zip(Weather::ALL) { if roll < *o { kind = w.0; break; } roll -= o; }
    (kind, 0.3 + f64::from((h >> 8) % 60) / 100.0, f64::from((h >> 16) % 41) - 20.0)
}
/// The reading the app holds when its optional live weather is on. A missing number is 0.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct LiveWeather<'a> { pub fall: &'a str, pub mist: f64, pub strength: f64, pub clouds: f64, pub drift: f64 }
#[derive(Clone, Debug, PartialEq)]
pub struct Sky { pub kind: Weather, pub fall: &'static str, pub strength: f64, pub mist: f64, pub clouds: f64, pub wind: f64, pub season: &'static str, pub source: &'static str, pub words: String }
/// The sky over the city now. `choice` is the owner's weather setting.
pub fn sky_of(seed: &str, at: When, choice: &str, season: &'static str, live: Option<LiveWeather>) -> Sky {
    let ((kind, strength, wind), source) = match (Weather::read(choice), live) {
        (Some(kind), _) => ((kind, 0.55, 6.0), "chosen"),
        (None, Some(l)) => {
            let kind = match l.fall { "snow" => Weather::Snow, "rain" => Weather::Rain, _ if l.mist >= 0.2 => Weather::Fog, _ if l.clouds >= 60.0 => Weather::Overcast, _ => Weather::Clear };
            ((kind, ((if l.strength == 0.0 { 0.3 } else { l.strength }).max(0.2) * 1.4).min(1.0), (l.drift / 6.0).clamp(-20.0, 20.0)), "live")
        }
        _ => (generated_weather(seed, at, season), "generated"),
    };
    use Weather::*;
    let fall = match kind { Rain => "rain", Snow => "snow", _ => "dry" };
    let mist = match kind { Fog => 0.5 + strength * 0.5, Rain | Snow => 0.15 + strength * 0.2, Overcast => 0.08, Clear => 0.0 };
    let clouds = match kind { Clear => 0.0, Overcast => 0.7, Fog => 0.6, _ => 0.85 };
    let light = if fall != "dry" && strength < 0.5 { format!("Light {}", kind.id()) } else { kind.words().into() };
    let from = match source { "live" => "live weather", "chosen" => "chosen in City controls", _ => "generated weather, not a forecast" };
    Sky { kind, fall, strength, mist, clouds, wind, season, source, words: format!("{light} · {season} · {from}") }
}
/// The light of an hour, as the renderer takes it.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Env { pub sun: [f64; 3], pub sun_color: [f64; 3], pub ambient: [f64; 3], pub fog: [f64; 3], pub zenith: [f64; 3], pub fog_density: f64, pub night: f64, pub wet: f64 }
pub(crate) fn blend(a: [f64; 3], b: [f64; 3], t: f64) -> [f64; 3] { std::array::from_fn(|i| a[i] + (b[i] - a[i]) * t) }
/// The hour's light under a sky: clouds dim the sun, mist thickens the fog, rain wets the streets.
pub fn weathered(env: Env, sky: &Sky) -> Env {
    if sky.kind == Weather::Clear { return env; }
    let (grey, snow) = ([0.5, 0.52, 0.55].map(|v| v * (0.25 + 0.75 * (1.0 - env.night))), if sky.fall == "snow" { 0.12 } else { 0.0 });
    Env { sun_color: env.sun_color.map(|v| v * (1.0 - 0.55 * sky.clouds)), ambient: env.ambient.map(|v| (v * (1.0 - 0.18 * sky.clouds) + snow * (1.0 - env.night)).min(1.0)),
        fog: blend(env.fog, grey, (sky.clouds * 0.6 + sky.mist * 0.4).min(0.85)), zenith: blend(env.zenith, grey, (sky.clouds * 0.7).min(0.8)), fog_density: env.fog_density * (1.0 + sky.mist * 7.0),
        wet: match sky.fall { "rain" => (0.4 + sky.strength * 0.6).min(1.0), "snow" => 0.15, _ => 0.0 }, ..env }
}
/// Rain or snow in a box about the camera: x, y, z and length per drop. Each drop's place follows from
/// its number and the time, so nothing is remembered between frames.
pub fn precipitation(sky: &Sky, [cx, cy, cz]: [f64; 3], t: f64, count: f64) -> Vec<[f64; 4]> {
    if sky.fall == "dry" || count <= 0.0 { return vec![]; }
    let (snow, span, height) = (sky.fall == "snow", 26.0, 16.0);
    let (speed, n) = (if snow { 1.6 } else { 13.0 }, round(count * (0.35 + sky.strength).min(1.0)) as i32);
    (0..n).map(|i| {
        let h = mix(0x51ed270b, &[i]);
        let part = |v: u32, m: u32| f64::from(v % m) / 100.0;
        let (px, pz, phase) = (part(h, 2600), part(h >> 12, 2600), part(h >> 22, 100));
        let fallen = (phase * height + t * speed * (0.8 + f64::from(h % 7) / 20.0)) % height;
        let sway = if snow { (t * 0.9 + f64::from(i)).sin() * 0.5 } else { 0.0 };
        // The box moves with the camera in whole steps, so walking does not drag the rain along.
        let (mut x, mut z) = ((cx / span).floor() * span + px + sky.wind * 0.02 * fallen + sway, (cz / span).floor() * span + pz);
        x += round((cx - x) / span) * span; z += round((cz - z) / span) * span;
        [x, cy + height * 0.6 - fallen, z, if snow { 0.06 } else { 0.5 + f64::from(h % 5) / 10.0 }]
    }).collect()
}
/// Something strange on a block of the Forgotten District at night. Fiction, and said to be: it is no
/// agent, record or event of the app and is never written anywhere.
#[derive(Clone, Debug, PartialEq)]
pub enum Strange { /** Gone when you come within so many metres. */ Figure { x: i64, z: i64, gone: i64 }, Flicker { building: String, rate: i64 } }
pub const STRANGE_NOTE: &str = "Strange hours are fiction. They are scenery in the Forgotten District at night and change nothing real.";
pub fn strange_at(seed: &str, block: &Block, hours: f64, day: i64) -> Option<Strange> {
    if block.zone != "forgotten" || !(hours >= 20.0 || hours < 5.0) { return None; }
    let h = mixed(hash_text(&format!("{seed}:strange")), &[block.cx, block.cz, day]);
    match h % 5 {
        0 => Some(Strange::Figure { x: block.cx * CHUNK + 4, z: block.cz * CHUNK + 12 + i64::from((h >> 8) % 40), gone: 14 }),
        1 if !block.buildings.is_empty() => Some(Strange::Flicker { building: block.buildings[(h >> 8) as usize % block.buildings.len()].id.clone(), rate: 2 + i64::from((h >> 16) % 4) }),
        _ => None,
    }
}
