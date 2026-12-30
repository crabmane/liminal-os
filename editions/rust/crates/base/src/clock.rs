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
    /// Moves a fixed clock. The system clock is left alone.
    pub fn set(&self, ms: i64) { if let Some(at) = &self.0 { at.store(ms, Ordering::SeqCst); } }
    /// A moment as this computer's calendar and wall clock show it.
    pub fn local(&self, ms: i64) -> Zoned { Timestamp::from_millisecond(ms).unwrap_or(Timestamp::UNIX_EPOCH).to_zoned_datetime(self.1.clone()) }
    /// The same wall-clock time some days later, whatever the clocks do in between.
    pub fn days_later(&self, ms: i64, days: i64) -> i64 {
        self.local(ms).checked_add(days.days()).map_or(ms + days * 86_400_000, |z| z.timestamp().as_millisecond())
    }
    pub fn stopwatch(&self) -> Stopwatch { Stopwatch(self.0.is_none().then(Instant::now)) }
}

pub struct Stopwatch(Option<Instant>);
impl Stopwatch {
    /// Elapsed milliseconds to two decimals, the way receipts record it. A fixed clock measures 0.
    pub fn ms(&self) -> f64 { self.0.map_or(0.0, |t| (t.elapsed().as_secs_f64() * 100_000.0).round() / 100.0) }
}
