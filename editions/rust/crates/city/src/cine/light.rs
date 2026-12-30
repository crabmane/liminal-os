//! Where the Cinematic look's light comes from at an hour of the day (cine/light.mjs): the sun or the
//! moon, how strong it is and what colour the air leaves of it.
use super::unit;
use crate::{atmosphere::Sky, data::hypot};
use libm::{cos, exp, pow, sin, sqrt};
use std::f64::consts::PI;

const GROUND: f64 = 6.36e6;
const TOP: f64 = 6.46e6;
const RAYLEIGH: [f64; 3] = [5.8e-6, 13.5e-6, 33.1e-6];
const OZONE: [f64; 3] = [0.65e-6, 1.88e-6, 0.085e-6];
pub const SUN_POWER: f64 = 20.0;
/// What is left of white light that comes through the air from direction `d` down to the street.
pub fn through_air(d: [f64; 3], mist: f64) -> [f64; 3] {
    if d[1] <= -0.1 { return [0.0; 3]; }
    let up = GROUND + 200.0;
    let b = up * d[1];
    let far = -b + sqrt(b * b - (up * up - TOP * TOP));
    let mie = 4.5e-6 * (1.0 + mist * 5.0);
    let (mut r, mut m) = (0.0, 0.0);
    for i in 0..32 {
        let part = |v: f64| { let v = v / 32.0; v * v };
        let i = f64::from(i);
        let (t, dt) = (far * part(i + 0.5), far * (part(i + 1.0) - part(i)));
        let y = (hypot(&[d[0] * t, up + d[1] * t]) - GROUND).max(0.0);
        r += exp(-y / 8000.0) * dt; m += exp(-y / 1300.0) * dt;
    }
    let low = ((d[1] + 0.04) / 0.08).clamp(0.0, 1.0);
    std::array::from_fn(|i| exp(-(RAYLEIGH[i] * r + mie * 1.1 * m + OZONE[i] * r)) * low)
}
/// The sun over the city: up in the east at six, in the south at noon, no higher than 52 degrees, and
/// down in the west at eighteen, so there is always a side of the street in the shade.
pub fn sun_at(hours: f64) -> [f64; 3] { let a = (hours - 6.0) / 12.0 * PI; let up = sin(a); unit([cos(a) * 1.02, up * 0.86, up.max(-0.2) * 0.62 + 0.16]) }
pub fn moon() -> [f64; 3] { unit([-0.52, 0.62, 0.42]) }
/// Everything the shaders need to light an hour under a sky, or under a clear one.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Light { pub sun: [f64; 3], pub moon: [f64; 3], pub day: f64, pub night: f64, pub clouds: f64, pub mist: f64, /** The way to the sun or the moon, whichever throws the shadows. */ pub from: [f64; 3], pub light: [f64; 3], pub sun_power: [f64; 3], pub sun_light: [f64; 3],
    pub soft: f64, pub haze: f64, pub haze_fall: f64, pub see_far: f64, pub lift: f64, pub wet: f64, pub snow: f64 }
pub fn light_at(hours: f64, sky: Option<&Sky>) -> Light {
    let (clouds, mist) = sky.map_or((0.0, 0.0), |s| (s.clouds.clamp(0.0, 1.0), s.mist.clamp(0.0, 1.0)));
    let (sun, moon) = (sun_at(hours), moon());
    let day = ((sun[1] + 0.07) / 0.17).clamp(0.0, 1.0);
    let night = 1.0 - day;
    let cover = pow(1.0 - (clouds * 1.12).min(1.0), 1.4);
    let white = through_air(sun, mist);
    let by_sun = sun[1] > 0.015;
    let falls = |kind| sky.filter(|s| s.fall == kind).map_or(0.0, |s| (0.55 + s.strength * 0.5).min(1.0));
    let snowing = sky.is_some_and(|s| s.fall == "snow");
    Light { sun, moon, day, night, clouds, mist, from: if by_sun { sun } else { moon }, light: if by_sun { white.map(|v| v * SUN_POWER * cover) } else { [0.16, 0.20, 0.30].map(|v| v * (1.0 - 0.8 * clouds) * night) },
        sun_power: [SUN_POWER; 3], sun_light: white.map(|v| v * SUN_POWER * (1.0 - 0.55 * clouds)), soft: 0.012 + 0.10 * clouds, haze: 0.0011 + 0.0011 * night + mist * 0.012, haze_fall: 0.030 - 0.012 * mist, see_far: 900.0 / (1.0 + mist * 9.0),
        lift: 1.0 + day * (0.30 * clouds + if snowing { 0.30 } else { 0.0 }), wet: falls("rain"), snow: falls("snow") }
}
