//! The cameras of the 3D view (src/ui/city/math.mjs, camera.mjs, walk.mjs): looking down on the
//! station from the same side as the 2D picture, and walking in it.
use liminal_station::geo::OpenWorld;
use liminal_station::solid::TILE;

/// Column by column, as WebGL and wgpu read it.
pub type Mat = [[f32; 4]; 4];
pub type V3 = [f32; 3];
pub fn mul(a: &Mat, b: &Mat) -> Mat { std::array::from_fn(|c| std::array::from_fn(|r| (0..4).map(|k| a[k][r] * b[c][k]).sum())) }
fn unit(v: V3) -> V3 { let l = v.iter().map(|x| x * x).sum::<f32>().sqrt().max(1e-9); v.map(|x| x / l) }
fn cross(a: V3, b: V3) -> V3 { [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]] }
fn dot(a: V3, b: V3) -> f32 { a[0] * b[0] + a[1] * b[1] + a[2] * b[2] }
pub fn look_at(eye: V3, target: V3) -> Mat { look_up(eye, target, [0.0, 1.0, 0.0]) }
pub fn look_up(eye: V3, target: V3, up: V3) -> Mat {
    let z = unit([eye[0] - target[0], eye[1] - target[1], eye[2] - target[2]]);
    let x = unit(cross(up, z));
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
    /// An eye from a matrix worked out elsewhere, column by column with WebGL's depth from -1 to 1 (the
    /// shader turns that into wgpu's 0 to 1). It draws and projects; it does not know where a ray meets
    /// the floor, since only its maker knows that.
    pub fn from_matrix(m: [f32; 16], at: V3, fog_from: V3, fog_scale: f32, pitch: f32) -> Self {
        Self { view_proj: std::array::from_fn(|c| std::array::from_fn(|r| m[c * 4 + r])), at, fog_from, fog_scale, pitch, dir: [0.0; 3], right: [0.0; 3], up: [0.0; 3], half: None, tan: (0.0, 0.0) }
    }
    /// The way it looks.
    pub fn ahead(&self) -> V3 { self.dir }
    /// The matrix as sixteen numbers in a row.
    pub fn flat(&self) -> [f32; 16] { std::array::from_fn(|i| self.view_proj[i / 4][i % 4]) }
    /// A world point on the picture, from -1 to 1 right and up. None behind the camera.
    pub fn project(&self, p: V3) -> Option<(f32, f32)> {
        let c: [f32; 4] = std::array::from_fn(|r| self.view_proj[0][r] * p[0] + self.view_proj[1][r] * p[1] + self.view_proj[2][r] * p[2] + self.view_proj[3][r]);
        (c[3] > 1e-4).then(|| (c[0] / c[3], c[1] / c[3]))
    }
    /// Where a point of the picture meets the floor, as a tile.
    pub fn tile_at(&self, nx: f32, ny: f32) -> Option<(i32, i32)> { self.ground_at(nx, ny).map(|(x, z)| ((x / TILE).floor() as i32, (z / TILE).floor() as i32)) }
    /// Where a point of the picture meets the floor, in metres.
    pub fn ground_at(&self, nx: f32, ny: f32) -> Option<(f32, f32)> {
        let add = |a: V3, b: V3, k: f32| [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
        let (from, dir) = match self.half {
            Some((w, h)) => (add(add(self.at, self.right, nx * w), self.up, ny * h), self.dir),
            None => (self.at, add(add(self.dir, self.right, nx * self.tan.0), self.up, ny * self.tan.1)),
        };
        if dir[1] >= -1e-6 { return None; }
        let t = -from[1] / dir[1];
        (t < 2000.0).then(|| (from[0] + dir[0] * t, from[2] + dir[2] * t))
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
/// The cameras of the city (src/ui/city/camera.mjs): half the picture's height in metres, and the angle of view.
pub const CITY_ZOOM: (f32, f32) = (18.0, 420.0);
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum CityCamera {
    /** Straight down, north up; `half` metres above and below the middle. */ Top { half: f32 },
    /** Down from the south-east. */ Iso { half: f32 },
    /** From the walker's eyes; `base` is the height of what the walker stands on. */ First { yaw: f32, pitch: f32, base: f32 },
    /** From `back` metres behind the walker. */ Third { yaw: f32, pitch: f32, base: f32, back: f32 },
    /** Flying, `y` metres up. */ Free { y: f32, yaw: f32, pitch: f32 },
}
/// The city's camera at (x, z). `far` is how far the city is loaded, `fov` the angle of view in degrees.
pub fn city_eye(camera: CityCamera, (x, z): (f32, f32), aspect: f32, far: f32, fov: f32) -> Eye {
    if let CityCamera::Top { half } | CityCamera::Iso { half } = camera {
        const UP: f32 = 700.0;
        let (half, target) = (half.clamp(CITY_ZOOM.0, CITY_ZOOM.1), [x, 0.0, z]);
        let (at, up) = if let CityCamera::Top { .. } = camera { ([x, UP, z], [0.0, 0.0, -1.0]) } else { ([x + UP * 0.577, UP * 0.577, z + UP * 0.577], [0.0, 1.0, 0.0]) };
        let view = look_up(at, target, up);
        return eye(mul(&ortho(half * aspect, half, 1.0, 2.0 * UP), &view), &view, at, target, (20.0 / half).clamp(0.04, 0.3), 0.0, Some((half * aspect, half)), (0.0, 0.0));
    }
    let (yaw, pitch) = match camera { CityCamera::First { yaw, pitch, .. } | CityCamera::Third { yaw, pitch, .. } | CityCamera::Free { yaw, pitch, .. } => (yaw, pitch.clamp(-1.45, 1.45)), _ => (0.0, 0.0) };
    let dir = [yaw.sin() * pitch.cos(), pitch.sin(), -yaw.cos() * pitch.cos()];
    let ahead = |at: V3| [0, 1, 2].map(|i| at[i] + dir[i]);
    let (at, target) = match camera {
        CityCamera::Third { base, back, .. } => ([x - dir[0] * back, (base + 3.6 - dir[1] * back * 0.6).max(base + 0.6), z - dir[2] * back], [x, base + 1.5, z]),
        CityCamera::Free { y, .. } => ([x, y, z], ahead([x, y, z])),
        CityCamera::First { base, .. } => ([x, base + 1.7, z], ahead([x, base + 1.7, z])),
        _ => ([x, 1.7, z], [x, 1.7, z - 1.0]),
    };
    let (view, fov) = (look_at(at, target), fov.clamp(50.0, 100.0).to_radians());
    let t = (fov / 2.0).tan();
    eye(mul(&perspective(fov, aspect, 0.25, far), &view), &view, at, at, 1.0, pitch, None, (t * aspect, t))
}
/// Eyes anywhere, for the 3D rooms: walls are closer there than the city's camera can see. `fov` is in degrees.
pub fn eyes(at: V3, yaw: f32, pitch: f32, aspect: f32, far: f32, fov: f32) -> Eye {
    let (view, fov) = (look_at(at, [at[0] + yaw.sin() * pitch.cos(), at[1] + pitch.sin(), at[2] - yaw.cos() * pitch.cos()]), fov.to_radians());
    let t = (fov / 2.0).tan();
    eye(mul(&perspective(fov, aspect, 0.06, far), &view), &view, at, at, 1.0, pitch, None, (t * aspect, t))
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
    fn the_city_s_cameras_find_the_ground_where_it_is_drawn() {
        for c in [CityCamera::Top { half: 70.0 }, CityCamera::Iso { half: 70.0 }, CityCamera::Free { y: 40.0, yaw: 0.8, pitch: -0.9 }, CityCamera::Third { yaw: 0.3, pitch: -0.4, base: 0.0, back: 6.0 }] {
            let e = city_eye(c, (132.0, 260.0), 1.6, 288.0, 70.0);
            let mut met = 0;
            for (x, z) in [(132.0, 260.0), (140.0, 250.0), (120.0, 244.0), (150.0, 230.0)] {
                let Some((nx, ny)) = e.project([x, 0.0, z]).filter(|p| p.0.abs() < 1.0 && p.1.abs() < 1.0) else { continue };
                let (gx, gz) = e.ground_at(nx, ny).unwrap_or_else(|| panic!("{c:?} sees no ground at {nx},{ny}"));
                assert!((gx - x).abs() < 0.1 && (gz - z).abs() < 0.1, "{c:?}: {gx},{gz} for {x},{z}");
                met += 1;
            }
            assert!(met > 0, "{c:?} shows none of the points");
        }
    }
    #[test]
    fn a_matrix_from_elsewhere_projects_the_same() {
        let e = city_eye(CityCamera::Iso { half: 50.0 }, (10.0, 20.0), 1.5, 300.0, 70.0);
        let f = Eye::from_matrix(e.flat(), e.at, e.fog_from, e.fog_scale, e.pitch);
        assert_eq!(e.project([12.0, 3.0, 18.0]), f.project([12.0, 3.0, 18.0]));
        assert_eq!(f.ground_at(0.0, 0.0), None);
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
