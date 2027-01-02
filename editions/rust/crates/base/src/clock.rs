//! Time as the stores see it. A fixed clock makes a recorded case repeat exactly.
use jiff::{tz::TimeZone, Timestamp, ToSpan, ZonedDateTime as Zoned};
use std::sync::atomic::{AtomicI64, Ordering};
use std::sync::Arc;
use std::time::{Instant, SystemTime, UNIX_EPOCH};

#[derive(Clone)]
pub struct Clock(Option<Arc<AtomicI64>>, TimeZone);

impl Clock {
    pub fn system() -> Self { Self(None, TimeZone::system()) }
    /// Stands still until it is set, in the zone the recorded cases were made in.
    pub fn fixed(ms: i64) -> Self { Self(Some(Arc::new(AtomicI64::new(ms))), TimeZone::get("America/Chicago").unwrap_or(TimeZone::UTC)) }
    /// Milliseconds since 1970, like `Date.now()`.
    pub fn now(&self) -> i64 {
        match &self.0 {
            Some(at) => at.load(Ordering::SeqCst),
            None => SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as i64),
        }
    }
    /// Whether time passes by itself: a fixed clock stands still.
    pub fn ticking(&self) -> bool { self.0.is_none() }
    /// Moves a fixed clock. The system clock is left alone.
    pub fn set(&self, ms: i64) { if let Some(at) = &self.0 { at.store(ms, Ordering::SeqCst); } }
    /// A moment as this computer's calendar and wall clock show it.
    pub fn local(&self, ms: i64) -> Zoned { Timestamp::from_millisecond(ms).unwrap_or(Timestamp::UNIX_EPOCH).to_zoned_datetime(self.1.clone()) }
    /// The same wall-clock time some days later, whatever the clocks do in between.
    pub fn days_later(&self, ms: i64, days: i64) -> i64 {
        self.local(ms).checked_add(days.days()).map_or(ms + days * 86_400_000, |z| z.timestamp().as_millisecond())
    }
    /// `new Date().toISOString()`: universal time, always with milliseconds.
    pub fn iso(&self) -> String { iso(self.now()) }
    pub fn stopwatch(&self) -> Stopwatch { Stopwatch(self.0.is_none().then(Instant::now)) }
}

/// `new Date(ms).toISOString()`.
pub fn iso(ms: i64) -> String { Timestamp::from_millisecond(ms).unwrap_or(Timestamp::UNIX_EPOCH).strftime("%Y-%m-%dT%H:%M:%S.%3fZ").to_string() }
/// `new Date(ms).toISOString()` over all the time JavaScript knows; nothing where it throws "Invalid time value".
pub fn iso_of(ms: f64) -> Option<String> {
    let ms = Some(ms.trunc()).filter(|ms| ms.abs() <= 8.64e15)? as i64;
    // Days to a date in the Gregorian calendar, counted in eras of 400 years that begin in March.
    let (days, rest) = (ms.div_euclid(86_400_000) + 719_468, ms.rem_euclid(86_400_000));
    let (era, doe) = (days.div_euclid(146_097), days.rem_euclid(146_097));
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let (day, month) = (doy - (153 * mp + 2) / 5 + 1, if mp < 10 { mp + 3 } else { mp - 9 });
    let year = yoe + era * 400 + i64::from(month <= 2);
    let year = if (0..=9999).contains(&year) { format!("{year:04}") } else { format!("{}{:06}", if year < 0 { '-' } else { '+' }, year.abs()) };
    Some(format!("{year}-{month:02}-{day:02}T{:02}:{:02}:{:02}.{:03}Z", rest / 3_600_000, rest / 60_000 % 60, rest / 1000 % 60, rest % 1000))
}
/// The milliseconds of a text that `iso` would write, and of nothing else.
pub fn from_iso(text: &str) -> Option<i64> { text.parse::<Timestamp>().ok().map(|t| t.as_millisecond()).filter(|ms| iso(*ms) == text) }

pub struct Stopwatch(Option<Instant>);
impl Stopwatch {
    /// Elapsed milliseconds to two decimals, the way receipts record it. A fixed clock measures 0.
    pub fn ms(&self) -> f64 { self.0.map_or(0.0, |t| (t.elapsed().as_secs_f64() * 100_000.0).round() / 100.0) }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn times_are_written_as_javascript_writes_them() {
        for (ms, text) in [(0, "1970-01-01T00:00:00.000Z"), (1_767_000_000_007, "2025-12-29T09:20:00.007Z"), (-62_135_596_800_000, "0001-01-01T00:00:00.000Z"), (-1, "1969-12-31T23:59:59.999Z")] {
            assert_eq!((iso(ms).as_str(), from_iso(text), iso_of(ms as f64).as_deref()), (text, Some(ms), Some(text)));
        }
        for (ms, text) in [(8.64e15, Some("+275760-09-13T00:00:00.000Z")), (-8.64e15, Some("-271821-04-20T00:00:00.000Z")), (8.64e15 + 1.0, None), (f64::NAN, None), (951_782_400_000.9, Some("2000-02-29T00:00:00.000Z")), (253_402_300_800_000.0, Some("+010000-01-01T00:00:00.000Z"))] { assert_eq!(iso_of(ms).as_deref(), text); }
        for text in ["2025-02-29T00:00:00.000Z", "2025-01-01T24:00:00.000Z", "2025-01-01T23:59:60.000Z", "2025-01-01T00:00:00Z", "2025-01-01 00:00:00.000Z", "x"] { assert_eq!(from_iso(text), None, "{text}"); }
    }
}
