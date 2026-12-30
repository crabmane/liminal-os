//! The owner's own room as it is seen (src/core/home/finish.mjs and letters.mjs, src/ui/home/plan.mjs
//! and scene.mjs). What may be in a room, and what is saved, is `liminal_core::home`; this crate only
//! turns a room into flat rectangles, a small picture of dots and lists of solids. Pure: no window, no
//! file and no graphics card.
#![forbid(unsafe_code)]
pub mod finish;
pub mod letters;
pub mod pieces;
pub mod plan;
pub mod programs;
pub mod room;
pub mod scene;
pub mod talk;
