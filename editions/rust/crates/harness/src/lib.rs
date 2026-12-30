//! The agent runtime of the native edition, ported from src/harness. It has no window: the app drives
//! it over one harness.db per world. Every state it reports comes from a typed, persisted event.
#![forbid(unsafe_code)]
pub mod avatar;
pub mod db;
pub mod events;
mod pattern;
pub mod providers;
pub mod tools;
