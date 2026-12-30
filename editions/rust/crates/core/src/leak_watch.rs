//! Watches the app's own memory from one sample a minute, three hours kept (src/core/leak-watch.js).
//! "Rising" needs both a ratio and an amount, so a small app that doubles, or a large one that wobbles,
//! is not called a leak.
use liminal_base::{js, json, Value};
use std::collections::VecDeque;

pub const KEEP: usize = 180;
const NEEDED: usize = 60;
const SPAN: usize = 20;
const MB: f64 = 300.0;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Sample { pub at: i64, pub app_mb: f64, pub processes: Option<u32>, pub open_handles: Option<u32> }
#[derive(Default)]
pub struct LeakWatch(VecDeque<Sample>);
fn median(list: impl Iterator<Item = f64>) -> f64 {
    let mut s: Vec<f64> = list.collect();
    s.sort_by(f64::total_cmp);
    let m = s.len() / 2;
    if s.len() % 2 == 1 { s[m] } else { (s[m - 1] + s[m]) / 2.0 }
}
impl LeakWatch {
    pub fn add(&mut self, s: Sample) {
        if !s.app_mb.is_finite() { return; }
        self.0.push_back(s);
        if self.0.len() > KEEP { self.0.pop_front(); }
    }
    pub fn samples(&self) -> impl Iterator<Item = &Sample> { self.0.iter() }
    /// `{state, line}`: collecting, steady or rising.
    pub fn verdict(&self) -> Value {
        let n = self.0.len();
        if n < NEEDED { return json!({"state": "collecting", "line": format!("Not enough readings yet ({n} of {NEEDED}, one a minute).")}); }
        let (first, last) = (median(self.0.iter().take(SPAN).map(|s| s.app_mb)), median(self.0.iter().skip(n - SPAN).map(|s| s.app_mb)));
        let mb = |f: f64| js::num_text(js::round(f));
        if last > first * 1.5 && last - first > MB { json!({"state": "rising", "line": format!("The app’s memory has grown from {} MB to {} MB.", mb(first), mb(last))}) }
        else { json!({"state": "steady", "line": format!("The app’s memory is about {} MB and not rising.", mb(last))}) }
    }
}
