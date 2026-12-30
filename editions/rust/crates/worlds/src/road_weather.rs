//! road_weather.gd (3D): whether an answer about the weather can be shown over the road, in the numbers of
//! Open-Meteo. The request itself is left out: no place in this edition's 3D rooms asks anybody for the
//! weather, and their rain is scenery.
use liminal_base::Value;

const CODES: [i64; 28] = [0, 1, 2, 3, 45, 48, 51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 71, 73, 75, 77, 80, 81, 82, 85, 86, 95, 96, 99];
pub const OFFLINE: &str = "Offline · simulated rain · device clock";

/// A sample is whole, possible, and no older than half an hour. `now` is in seconds.
pub fn valid(sample: &Value, now: i64) -> bool {
    let n = |k: &str| sample.get(k).filter(|v| v.is_number()).and_then(Value::as_f64).filter(|v| v.is_finite());
    let (Some(time), Some(code), Some(warm), Some(clouds), Some(wet), Some(wind), Some(from), Some(day)) = (n("time"), n("weather_code"), n("temperature_2m"), n("cloud_cover"), n("precipitation"), n("wind_speed_10m"), n("wind_direction_10m"), n("is_day")) else { return false };
    code.fract() == 0.0 && CODES.contains(&(code as i64)) && (day == 0.0 || day == 1.0) && (0.0..=100.0).contains(&clouds) && (0.0..500.0).contains(&wet) && warm.abs() <= 100.0
        && (0.0..=500.0).contains(&wind) && (0.0..=360.0).contains(&from) && time <= now as f64 + 300.0 && time >= now as f64 - 1800.0
}
#[cfg(test)]
mod tests {
    use super::*;
    use liminal_base::json;
    #[test]
    fn only_a_whole_and_fresh_sample_is_shown() {
        const NOW: i64 = 1_797_000_000;
        let good = json!({"time": NOW - 900, "weather_code": 63, "temperature_2m": 11.5, "cloud_cover": 92, "precipitation": 1.2, "wind_speed_10m": 14, "wind_direction_10m": 250, "is_day": 1});
        assert!(valid(&good, NOW) && valid(&good, NOW + 900) && !valid(&good, NOW + 901));
        for (k, v) in [("time", json!(NOW + 301)), ("time", json!("now")), ("weather_code", json!(63.5)), ("weather_code", json!(4)), ("temperature_2m", json!(101)), ("cloud_cover", json!(-1)), ("cloud_cover", json!(100.5)), ("precipitation", json!(500)), ("precipitation", json!(-0.1)),
            ("wind_speed_10m", json!(501)), ("wind_direction_10m", json!(361)), ("is_day", json!(2)), ("is_day", json!(true)), ("is_day", Value::Null)] {
            let mut bad = good.clone();
            bad[k] = v;
            assert!(!valid(&bad, NOW), "{k}: {}", bad[k]);
        }
        assert!(!valid(&json!({}), NOW) && !valid(&Value::Null, NOW) && !valid(&json!([1]), NOW));
    }
}
