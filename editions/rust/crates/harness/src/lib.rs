//! The agent runtime of the native edition, ported from src/harness. It has no window: the app drives
//! it over one harness.db per world. Every state it reports comes from a typed, persisted event.
#![forbid(unsafe_code)]
pub mod autonomy;
pub mod avatar;
pub mod classes;
pub mod db;
pub mod events;
pub mod index;
mod memory;
mod pattern;
pub mod providers;
pub mod runner;
pub mod tools;

pub use index::{Harness, How};
pub use runner::Runner;
