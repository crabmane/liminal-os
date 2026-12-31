//! The Cinematic look without a window (src/ui/city/cine): what things are made of, where the light
//! comes from, which lamps count, how much detail a machine gets, the finer shapes, and a block, a
//! room or a person as instances of them. Numbers only; `src/cine.rs` of the app draws them.
//! Sines and roots go through `libm`, so every computer works out the same shapes.
pub mod build;
pub mod detail;
pub mod lamps;
pub mod light;
pub mod materials;
pub mod pathtrace;
pub mod shapes;
pub(crate) fn unit(v: [f64; 3]) -> [f64; 3] { let l = crate::data::hypot(&v); let l = if l == 0.0 { 1.0 } else { l }; v.map(|x| x / l) }
