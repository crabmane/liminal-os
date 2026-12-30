//! The station as data and as drawings, without a window: `geo` is where everything stands and who
//! can walk where, `art` is the 2D picture as a list of shapes, `canvas` paints that list into
//! pixels, and `solid` is the same station as 3D solids. Both views read the same scene.
#![forbid(unsafe_code)]
pub mod art;
pub mod canvas;
pub mod geo;
pub mod hood;
pub mod solid;
pub mod sprites;
