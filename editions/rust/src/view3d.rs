//! The cameras of the 3D view (src/ui/city/math.mjs, camera.mjs, walk.mjs): looking down on the
//! station from the same side as the 2D picture, and walking in it.
use liminal_station::geo::OpenWorld;
use liminal_station::solid::TILE;

/// Column by column, as WebGL and wgpu read it.
pub type Mat = [[f32; 4]; 4];
type V3 = [f32; 3];
fn mul(a: &Mat, b: &Mat) -> Mat { std::array::from_fn(|c| std::array::from_fn(|r| (0..4).map(|k| a[k][r] * b[c][k]).sum())) }
fn unit(v: V3) -> V3 { let l = v.iter().map(|x| x * x).sum::<f32>().sqrt().max(1e-9); v.map(|x| x / l) }
fn cross(a: V3, b: V3) -> V3 { [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]] }
fn dot(a: V3, b: V3) -> f32 { a[0] * b[0] + a[1] * b[1] + a[2] * b[2] }
pub fn look_at(eye: V3, target: V3) -> Mat {
    let z = unit([eye[0] - target[0], eye[1] - target[1], eye[2] - target[2]]);
    let x = unit(cross([0.0, 1.0, 0.0], z));
    let y = cross(z, x);
    [[x[0], y[0], z[0], 0.0], [x[1], y[1], z[1], 0.0], [x[2], y[2], z[2], 0.0], [-dot(x, eye), -dot(y, eye), -dot(z, eye), 1.0]]
}
pub fn ortho(half_w: f32, half_h: f32, near: f32, far: f32) -> Mat { [[1.0 / half_w, 0.0, 0.0, 0.0], [0.0, 1.0 / half_h, 0.0, 0.0], [0.0, 0.0, -2.0 / (far - near), 0.0], [0.0, 0.0, -(far + near) / (far - near), 1.0]] }
pub fn perspective(fovy: f32, aspect: f32, near: f32, far: f32) -> Mat {
    let (f, nf) = (1.0 / (fovy / 2.0).tan(), 1.0 / (near - far));
    [[f / aspect, 0.0, 0.0, 0.0], [0.0, f, 0.0, 0.0], [0.0, 0.0, (far + near) * nf, -1.0], [0.0, 0.0, 2.0 * far * near * nf, 0.0]]
}
#[derive(Clone, Debug)]
pub struct Eye { pub view_proj: Mat, pub at: V3, pub fog_from: V3, pub fog_scale: f32, pub pitch: f32, dir: V3, right: V3, up: V3, half: Option<(f32, f32)>, tan: (f32, f32) }
impl Eye {
    /// A world point on the picture, from -1 to 1 right and up. None behind the camera.
    pub fn project(&self, p: V3) -> Option<(f32, f32)> {
        let c: [f32; 4] = std::array::from_fn(|r| self.view_proj[0][r] * p[0] + self.view_proj[1][r] * p[1] + self.view_proj[2][r] * p[2] + self.view_proj[3][r]);
        (c[3] > 1e-4).then(|| (c[0] / c[3], c[1] / c[3]))
    }
    /// Where a point of the picture meets the floor, as a tile.
    pub fn tile_at(&self, nx: f32, ny: f32) -> Option<(i32, i32)> {
        let add = |a: V3, b: V3, k: f32| [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
        let (from, dir) = match self.half {
            Some((w, h)) => (add(add(self.at, self.right, nx * w), self.up, ny * h), self.dir),
            None => (self.at, add(add(self.dir, self.right, nx * self.tan.0), self.up, ny * self.tan.1)),
        };
        if dir[1] >= -1e-6 { return None; }
        let t = -from[1] / dir[1];
        (t < 2000.0).then(|| (((from[0] + dir[0] * t) / TILE).floor() as i32, ((from[2] + dir[2] * t) / TILE).floor() as i32))
    }
}
/// Looking down: the focus tile in the middle, turned by `yaw`, `half` metres above and below it.
pub fn overseer(focus: (f64, f64), yaw: f32, tilt: f32, half: f32, aspect: f32) -> Eye {
    let target = [focus.0 as f32 * TILE, 0.0, focus.1 as f32 * TILE];
    let toward = [yaw.sin() * tilt.cos(), tilt.sin(), yaw.cos() * tilt.cos()];
    let at = [0, 1, 2].map(|i| target[i] + toward[i] * 300.0);
    let view = look_at(at, target);
    eye(mul(&ortho(half * aspect, half, 1.0, 700.0), &view), &view, at, target, (18.0 / half).clamp(0.12, 0.6), 0.0, Some((half * aspect, half)), (0.0, 0.0))
}
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Walker { pub x: f32, pub z: f32, pub yaw: f32, pub pitch: f32 }
impl Walker {
    pub fn eye(&self, aspect: f32) -> Eye {
        let (at, cp) = ([self.x, 1.7, self.z], self.pitch.cos());
        let dir = [-self.yaw.sin() * cp, self.pitch.sin(), -self.yaw.cos() * cp];
        let view = look_at(at, [at[0] + dir[0], at[1] + dir[1], at[2] + dir[2]]);
        let fov = 70f32.to_radians();
        let t = (fov / 2.0).tan();
        eye(mul(&perspective(fov, aspect, 0.1, 400.0), &view), &view, at, at, 1.0, self.pitch, None, (t * aspect, t))
    }
    pub fn tile(&self) -> (i32, i32) { ((self.x / TILE).floor() as i32, (self.z / TILE).floor() as i32) }
    /// One step of `ahead` and `side` metres. It slides along what it meets and never enters a tile
    /// that cannot be walked in the 2D picture either.
    pub fn step(&mut self, world: &OpenWorld, ahead: f32, side: f32) {
        const BODY: f32 = 0.3;
        let (s, c) = self.yaw.sin_cos();
        let free = |x: f32, z: f32| [(-BODY, -BODY), (BODY, -BODY), (-BODY, BODY), (BODY, BODY)].iter().all(|(a, b)| world.walkable(((x + a) / TILE).floor() as i32, ((z + b) / TILE).floor() as i32));
        let (dx, dz) = (-s * ahead + c * side, -c * ahead - s * side);
        if free(self.x + dx, self.z) { self.x += dx; }
        if free(self.x, self.z + dz) { self.z += dz; }
    }
}
#[allow(clippy::too_many_arguments)]
fn eye(view_proj: Mat, v: &Mat, at: V3, fog_from: V3, fog_scale: f32, pitch: f32, half: Option<(f32, f32)>, tan: (f32, f32)) -> Eye {
    let axis = |i: usize| [v[0][i], v[1][i], v[2][i]];
    Eye { view_proj, at, fog_from, fog_scale, pitch, dir: axis(2).map(|x| -x), right: axis(0), up: axis(1), half, tan }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_tile_is_found_where_it_is_drawn() {
        let walker = Walker { x: 11.0, z: 17.0, yaw: 0.7, pitch: -0.4 };
        for e in [overseer((5.5, 5.5), std::f32::consts::FRAC_PI_4, 0.52, 14.0, 1.6), walker.eye(1.6)] {
            for t in [(5, 8), (3, 4), (4, 6), (2, 7)] {
                let Some((x, y)) = e.project([(t.0 as f32 + 0.5) * TILE, 0.0, (t.1 as f32 + 0.5) * TILE]) else { continue };
                if x.abs() < 1.0 && y.abs() < 1.0 { assert_eq!(e.tile_at(x, y), Some(t)); }
            }
        }
    }
    #[test]
    fn a_walker_never_enters_what_cannot_be_walked() {
        let world = OpenWorld::new("after-hours", "local");
        let mut w = Walker { x: 11.0, z: 17.0, yaw: 0.0, pitch: 0.0 };
        let start = w;
        for i in 0..4000 { w.yaw = (i / 60) as f32 * 1.9; w.step(&world, 0.07, 0.02); let t = w.tile(); assert!(world.walkable(t.0, t.1), "{t:?}"); }
        assert_ne!(w, start);
    }
}
