//! The colony map as data and as drawings, without a window: `data` is the districts and their routes,
//! `scene` the 3D scenery as lists of instances for the station's renderer, with `pen` and `landmarks`
//! behind it.
#![forbid(unsafe_code)]
pub mod data;
pub mod js;
pub mod landmarks;
pub mod pen;
pub mod paint;
pub mod scene;
pub mod view;
