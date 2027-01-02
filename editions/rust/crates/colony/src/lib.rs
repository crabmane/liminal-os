//! The colony map as data and as drawings, without a window. `data` is the twelve districts and their
//! routes; `scene` the 3D scenery as lists of instances for the station's renderer, with `pen` and
//! `landmarks` behind it; `view` the 3D camera and the hand on it; `paint` the flat map, whose
//! buildings are in `art`. Both maps read the same districts, crew and ride.
#![forbid(unsafe_code)]
mod art;
pub mod data;
pub mod js;
pub mod landmarks;
pub mod paint;
pub mod pen;
pub mod scene;
pub mod view;
