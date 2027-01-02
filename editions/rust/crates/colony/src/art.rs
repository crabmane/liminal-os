//! The buildings of the flat map: `ART` of src/ui/colony-map.mjs, one function per district, drawn back
//! to front on the island already laid down.
#![allow(clippy::too_many_arguments)]
use crate::js::upto;
use crate::paint::*;

fn mall(g: &Sheet, d: &At) {
    let a = prism(g, d, -3.6, -3.6, 7.2, 3.0, 15.0, 0xd2c9ec, 0.0, None);
    lights(g, a.w, a.s, 15.0, 8.0, 2.0, 0xffe7a3, 3.0);
    let sign = lerp(a.w, a.s, 0.5); rect(g, sign[0] - 9.0, sign[1] - 21.0, 18.0, 5.0, 0xff7fc8, Ink { class: "colony-neon", ..INK });
    prism(g, d, -3.2, -3.3, 6.4, 2.4, 3.0, 0x63d2c8, 15.0, Some(0x8fe9df));
    dome(g, pt(d, 0.0, -2.1, 18.0), 13.0, 0x8fe9df, 0xe2fffb, 0.4);
    palm(g, pt(d, -3.3, 1.2, 0.0)); palm(g, pt(d, 3.2, 0.4, 0.0));
    let f = pt(d, 0.2, 1.9, 0.0);
    oval(g, f[0], f[1], 11.0, 5.5, 0xc9c0e6, INK); oval(g, f[0], f[1], 8.5, 4.0, 0x4f9fe0, INK); oval(g, f[0], f[1] - 0.5, 4.0, 2.0, 0xaeeaff, INK);
    rect(g, f[0] - 1.0, f[1] - 9.0, 2.0, 8.0, 0xe8fbff, Ink { opacity: 0.9, ..INK });
    let k = prism(g, d, 2.0, 2.2, 1.6, 1.2, 6.0, 0xffb86b, 0.0, None); lights(g, k.w, k.s, 6.0, 2.0, 1.0, 0xfff3c9, 0.0);
}

fn archive(g: &Sheet, d: &At) {
    prism(g, d, -3.6, -3.4, 6.8, 5.0, 3.0, 0x8d83b3, 0.0, None);
    let a = prism(g, d, -3.1, -3.0, 5.8, 3.6, 16.0, 0xaca1d0, 3.0, None);
    for i in upto(0.0, 7.0) { let [x, y] = lerp(a.w, a.s, (i + 0.5) / 7.0); rect(g, x - 1.0, y - 14.0, 2.0, 13.0, 0xefe8ff, INK); }
    let door = lerp(a.w, a.s, 0.5); rect(g, door[0] - 2.0, door[1] - 9.0, 4.0, 8.0, 0x2b2350, INK);
    lights(g, a.s, a.e, 16.0, 3.0, 2.0, 0xffe7a3, 1.0);
    prism(g, d, -3.4, -3.3, 6.4, 4.2, 3.0, 0x6f6699, 19.0, Some(0x7d74a8));
    prism(g, d, -2.2, -2.3, 4.0, 2.2, 4.0, 0x8a80b6, 22.0, Some(0xa59bd0));
    for (u, v, h) in [(-2.9, 2.6, 9.0), (-1.7, 3.2, 7.0), (-0.5, 2.7, 11.0)] {
        let [x, y] = pt(d, u, v, 0.0);
        face(g, [[x, y - h], [x + 3.0, y - h / 2.0], [x, y], [x - 3.0, y - h / 2.0]], 0x9ff0ff, Ink { opacity: 0.9, class: "colony-glow", ..INK });
        face(g, [[x, y - h], [x + 3.0, y - h / 2.0], [x, y]], 0xe2fdff, Ink { opacity: 0.7, ..INK });
    }
    let s = pt(d, 2.7, 2.2, 0.0);
    rect(g, s[0] - 0.5, s[1] - 12.0, 1.0, 12.0, 0x8a90b8, INK); rect(g, s[0] - 6.0, s[1] - 19.0, 5.0, 7.0, 0xfff2cf, INK); rect(g, s[0] + 1.0, s[1] - 19.0, 5.0, 7.0, 0xffe3a1, INK); rect(g, s[0] - 1.0, s[1] - 19.0, 2.0, 7.0, 0x7a5a3f, INK);
}

fn observatory(g: &Sheet, d: &At) {
    let a = prism(g, d, -2.3, -2.3, 4.6, 4.6, 17.0, 0x8492bb, 0.0, None);
    lights(g, a.w, a.s, 17.0, 4.0, 2.0, 0xffe7a3, 1.0); lights(g, a.s, a.e, 17.0, 4.0, 2.0, 0xffd27a, 2.0);
    let c = pt(d, 0.0, 0.0, 17.0);
    dome(g, c, 23.0, 0xe3eaf8, 0xffffff, 0.92);
    face(g, [[c[0] + 2.0, c[1] - 24.0], [c[0] + 7.0, c[1] - 22.0], [c[0] + 12.0, c[1] - 2.0], [c[0] + 5.0, c[1] - 2.0]], 0x1c2140, INK);
    stroke(g, [c[0] + 7.0, c[1] - 12.0], [c[0] + 25.0, c[1] - 33.0], 0x4a5278, 4.0, INK); stroke(g, [c[0] + 7.0, c[1] - 12.0], [c[0] + 25.0, c[1] - 33.0], 0x9aa6d0, 1.4, INK);
    rect(g, c[0] + 23.0, c[1] - 36.0, 4.0, 4.0, 0xbfe8ff, Ink { class: "colony-glow", ..INK });
    let b = prism(g, d, 2.5, 1.3, 1.6, 1.6, 7.0, 0x6a789f, 0.0, None); lights(g, b.w, b.s, 7.0, 1.0, 1.0, 0x7dffb0, 0.0);
    let s = pt(d, -3.3, 2.0, 0.0);
    rect(g, s[0] - 0.5, s[1] - 9.0, 1.0, 9.0, 0x8a90b8, INK); oval(g, s[0] - 1.0, s[1] - 11.0, 6.0, 3.5, 0xcfd8ee, INK); oval(g, s[0] - 1.0, s[1] - 11.0, 3.0, 1.6, 0x8a96b8, INK);
}

fn industrial(g: &Sheet, d: &At) {
    for (u, v, h) in [(-3.7, -3.7, 36.0), (-1.9, -3.9, 29.0)] {
        let p = prism(g, d, u, v, 1.0, 1.0, h, 0x7d6a68, 0.0, None);
        rect(g, p.top[0] - 5.0, p.top[1] + 5.0, 10.0, 2.0, 0xd9534f, Ink { opacity: 0.9, ..INK });
        for i in upto(0.0, 3.0) { oval(g, p.top[0] + 3.0 + i * 5.0, p.top[1] - 5.0 - i * 7.0, 4.0 + i * 1.6, 3.0 + i, 0xb9b3c4, Ink { opacity: 0.5 - 0.12 * i, class: "colony-smoke", ..INK }); }
    }
    let a = prism(g, d, -3.5, -2.2, 6.2, 3.8, 13.0, 0x8a6f5d, 0.0, None);
    lights(g, a.w, a.s, 13.0, 7.0, 1.0, 0xffb25a, 0.0); lights(g, a.s, a.e, 13.0, 4.0, 1.0, 0xff9440, 0.0);
    for i in upto(0.0, 3.0) { prism(g, d, -3.5 + i * 2.1, -2.2, 1.3, 3.8, 4.0, 0xa3856f, 13.0, Some(0xb89a82)); }
    let t = prism(g, d, 2.1, 2.0, 1.8, 1.8, 10.0, 0x9aa3ad, 0.0, None); oval(g, t.top[0], t.top[1], 8.5, 4.2, 0xc4ccd4, INK);
    stroke(g, [t.w[0] + 3.0, t.w[1] - 6.0], lerp(a.s, a.e, 0.2), 0xc9783f, 2.0, INK);
    prism(g, d, -2.8, 2.5, 1.2, 1.2, 6.0, 0xc98a4a, 0.0, None); prism(g, d, -1.4, 2.9, 1.0, 1.0, 4.0, 0xa8703a, 0.0, None);
}

fn residential(g: &Sheet, d: &At) {
    let house = |u: f64, v: f64, wall: u32, roof: u32, h: f64| {
        let p = prism(g, d, u, v, 1.9, 1.9, h, wall, 0.0, None);
        prism(g, d, u - 0.2, v - 0.2, 2.3, 2.3, 2.0, roof, h, None); prism(g, d, u + 0.4, v + 0.4, 1.1, 1.1, 3.0, light(roof, 0.12), h + 2.0, None);
        let [x, y] = lerp(p.w, p.s, 0.5); rect(g, x - 1.0, y - 6.0, 2.0, 3.0, 0xffe7a3, INK);
        let q = lerp(p.s, p.e, 0.5); rect(g, q[0] - 1.0, q[1] - 5.0, 2.0, 4.0, 0x3a2f4a, INK);
    };
    house(-3.7, -3.7, 0xd7c7b3, 0xc9665a, 8.0);
    let a = prism(g, d, 1.4, -3.6, 2.3, 2.3, 22.0, 0xb98f7a, 0.0, None); lights(g, a.w, a.s, 22.0, 2.0, 4.0, 0xffe7a3, 1.0); lights(g, a.s, a.e, 22.0, 2.0, 4.0, 0xffd27a, 3.0);
    house(-0.9, -3.6, 0xcfd6e8, 0x5a86c9, 8.0); house(-3.7, -0.8, 0xe2d2b0, 0x5aa87a, 8.0);
    let plaza = pt(d, 0.2, 0.2, 0.0); oval(g, plaza[0], plaza[1], 13.0, 6.5, 0x6b8577, INK); lamp(g, plaza, 0xffe7a3, 11.0);
    house(1.8, 0.2, 0xe6c9c0, 0xb85a7a, 8.0); house(-3.3, 2.1, 0xd9d2e8, 0xc98a5a, 8.0);
    tree(g, pt(d, 3.6, -1.2, 0.0), 0x3f9a62, 1.0); tree(g, pt(d, -0.2, 3.4, 0.0), 0x4fae6c, 0.9); tree(g, pt(d, 2.8, 3.2, 0.0), 0x3f9a62, 0.8);
}

fn botanical(g: &Sheet, d: &At) {
    let big = pt(d, -1.0, -1.7, 0.0);
    tree(g, [big[0] - 6.0, big[1] + 2.0], 0x3f9a62, 1.1); tree(g, [big[0] + 7.0, big[1] + 3.0], 0x58b874, 1.0);
    dome(g, big, 22.0, 0xc8f7d6, 0xeafff0, 0.32);
    let small = pt(d, 2.6, -2.6, 0.0); tree(g, [small[0], small[1] + 2.0], 0x58b874, 0.8); dome(g, small, 12.0, 0xc8f7d6, 0xeafff0, 0.34);
    let pond = pt(d, -1.4, 2.6, 0.0);
    oval(g, pond[0], pond[1], 14.0, 6.5, 0x3f8fc7, INK); oval(g, pond[0] - 2.0, pond[1] - 1.0, 8.0, 3.0, 0x8fd8ff, INK);
    let lip = lerp(pt(d, -4.5, 4.5, 0.0), pt(d, 4.5, 4.5, 0.0), 0.26);
    face(g, [[pond[0] - 9.0, pond[1] + 3.0], [pond[0] - 2.0, pond[1] + 5.0], [lip[0] + 4.0, lip[1]], [lip[0] - 3.0, lip[1]]], 0x6fc3f2, INK);
    rect(g, lip[0] - 3.0, lip[1], 7.0, 38.0, 0xa9e4ff, Ink { opacity: 0.85, class: "colony-fall", ..INK }); rect(g, lip[0] - 1.0, lip[1], 2.0, 38.0, 0xeafaff, Ink { opacity: 0.8, ..INK });
    oval(g, lip[0], lip[1] + 39.0, 9.0, 3.5, 0xeafaff, Ink { opacity: 0.55, ..INK });
    let cherry = pt(d, 2.9, 1.5, 0.0);
    rect(g, cherry[0] - 1.0, cherry[1] - 9.0, 2.0, 9.0, 0x5a3f33, INK); oval(g, cherry[0], cherry[1] - 13.0, 9.0, 7.0, 0xf08fbd, INK); oval(g, cherry[0] - 2.0, cherry[1] - 15.0, 6.0, 4.5, 0xffbfdc, INK);
    for (dx, dy) in [(-8.0, -6.0), (6.0, -3.0), (9.0, -9.0)] { rect(g, cherry[0] + dx, cherry[1] + dy, 2.0, 2.0, 0xffd3e8, INK); }
    tree(g, pt(d, -3.6, 0.6, 0.0), 0x3f9a62, 0.9); tree(g, pt(d, 0.9, 3.4, 0.0), 0x58b874, 0.8);
    for i in upto(0.0, 3.0) { let [x, y] = pt(d, 0.6 + i * 0.9, 0.3 + i * 0.2, 0.0); rect(g, x - 4.0, y - 2.0, 8.0, 2.0, 0x7ad08f, INK); rect(g, x - 2.0, y - 4.0, 2.0, 2.0, 0xffe08a, INK); }
}

fn midnight(g: &Sheet, d: &At) {
    let a = prism(g, d, -3.1, -3.1, 2.5, 2.5, 32.0, 0x2f2950, 0.0, None);
    lights(g, a.w, a.s, 32.0, 3.0, 6.0, 0x7fe9ff, 1.0); lights(g, a.s, a.e, 32.0, 3.0, 6.0, 0xff6fd8, 2.0);
    rect(g, a.top[0] - 1.0, a.top[1] - 8.0, 2.0, 8.0, 0x8a90b8, INK); rect(g, a.top[0] - 1.5, a.top[1] - 10.0, 3.0, 2.0, 0xff6fd8, Ink { class: "colony-glow", ..INK });
    let b = prism(g, d, 0.1, -3.0, 2.8, 2.3, 19.0, 0x352e5a, 0.0, None);
    lights(g, b.s, b.e, 19.0, 2.0, 4.0, 0xffd27a, 3.0);
    let v = lerp(b.w, b.s, 0.3); rect(g, v[0] - 2.0, v[1] - 17.0, 4.0, 13.0, 0xff6fd8, Ink { class: "colony-neon", ..INK }); rect(g, v[0] - 1.0, v[1] - 16.0, 2.0, 11.0, 0xffd3f3, INK);
    let c = prism(g, d, -3.1, 0.3, 3.3, 2.4, 10.0, 0x3a3160, 0.0, None);
    let s = lerp(c.w, c.s, 0.5);
    rect(g, s[0] - 9.0, s[1] - 9.0, 18.0, 6.0, NONE, Ink { stroke: Some(0x7fe9ff), width: 1.2, class: "colony-neon", ..INK });
    for i in upto(0.0, 3.0) { rect(g, s[0] - 6.0 + i * 5.0, s[1] - 7.0, 3.0, 2.0, 0x7fe9ff, INK); }
    let door = lerp(c.s, c.e, 0.5); rect(g, door[0] - 1.5, door[1] - 7.0, 3.0, 6.0, 0xffb86b, INK);
    let k = prism(g, d, 1.2, 1.1, 1.6, 1.6, 7.0, 0x40376b, 0.0, None); rect(g, k.top[0] - 3.0, k.top[1] - 1.0, 6.0, 2.0, 0x7fe9ff, Ink { class: "colony-glow", ..INK });
    lamp(g, pt(d, -0.4, 3.0, 0.0), 0x7fe9ff, 12.0); lamp(g, pt(d, 3.0, -0.2, 0.0), 0xff6fd8, 12.0);
}

fn backrooms(g: &Sheet, d: &At) {
    let wall = 0xe4ca60;
    prism(g, d, -3.5, -3.5, 7.0, 0.4, 10.0, wall, 0.0, None); prism(g, d, -3.5, -3.5, 0.4, 7.0, 10.0, wall, 0.0, None);
    prism(g, d, -1.3, -3.1, 0.4, 3.8, 10.0, wall, 0.0, None); prism(g, d, -3.1, -0.7, 2.6, 0.4, 10.0, wall, 0.0, None);
    for (u, v) in [(-2.6, -2.4), (0.3, -2.6), (-2.4, 1.2), (1.6, 0.8)] {
        let p = prism(g, d, u, v, 1.1, 1.1, 1.0, 0xfffbe0, 17.0, Some(0xffffff)); oval(g, p.top[0], p.top[1] + 18.0, 9.0, 4.5, 0xfff3a8, Ink { opacity: 0.22, ..INK });
    }
    prism(g, d, 1.1, -3.1, 0.4, 4.6, 10.0, wall, 0.0, None); prism(g, d, -1.3, 1.4, 2.6, 0.4, 10.0, wall, 0.0, None);
    prism(g, d, 1.1, 1.9, 2.4, 0.4, 10.0, wall, 0.0, None); prism(g, d, 2.9, -1.0, 0.4, 3.2, 10.0, wall, 0.0, None);
    let exit = pt(d, 2.2, 1.9, 7.0); rect(g, exit[0] - 4.0, exit[1] - 4.0, 8.0, 4.0, 0x3fd07f, Ink { class: "colony-glow", ..INK });
    let door = pt(d, -0.1, 1.6, 0.0); rect(g, door[0] - 2.0, door[1] - 8.0, 4.0, 8.0, 0x6b5a1f, INK);
}

fn hypernet(g: &Sheet, d: &At) {
    let st = prism(g, d, -3.4, -3.4, 6.6, 2.2, 10.0, 0x55679a, 0.0, None);
    lights(g, st.w, st.s, 10.0, 7.0, 1.0, 0xffe7a3, 3.0);
    prism(g, d, -3.7, -3.7, 7.2, 3.0, 2.0, 0x8fb8ff, 12.0, Some(0xb6d2ff));
    let ring = pt(d, -5.6, 0.9, 10.0);
    oval(g, ring[0], ring[1], 6.0, 12.0, 0x7fe9ff, Ink { opacity: 0.22, class: "colony-portal", ..INK }); oval(g, ring[0], ring[1], 6.0, 12.0, NONE, Ink { stroke: Some(0xbfe8ff), width: 2.0, ..INK });
    for v in [0.5, 1.3] {
        stroke(g, pt(d, -8.0, v, 1.0), pt(d, 8.0, v, 1.0), 0x1d2748, 3.0, INK); stroke(g, pt(d, -8.0, v, 1.0), pt(d, 8.0, v, 1.0), 0x9fb6ea, 1.0, Ink { class: "colony-flow", dash: "3 4", ..INK });
    }
    let t = prism(g, d, -3.0, 0.3, 5.4, 1.2, 7.0, 0xe6ecff, 2.0, Some(0xffffff));
    lights(g, t.w, t.s, 7.0, 7.0, 1.0, 0x4fc8ff, 0.0);
    let stripe = [t.w[0], t.w[1] - 1.5]; let end = [t.s[0], t.s[1] - 1.5]; stroke(g, stripe, end, 0x5f7fe0, 1.5, INK);
    prism(g, d, 2.4, 0.3, 1.0, 1.2, 5.0, 0xc5d3ff, 2.0, Some(0xe6ecff));
    prism(g, d, -3.5, 2.0, 6.6, 1.2, 2.0, 0x6b7aa6, 0.0, None);
    let far = pt(d, 5.6, 0.9, 10.0);
    oval(g, far[0], far[1], 6.0, 12.0, 0x7fe9ff, Ink { opacity: 0.22, class: "colony-portal", ..INK }); oval(g, far[0], far[1], 6.0, 12.0, NONE, Ink { stroke: Some(0xbfe8ff), width: 2.0, ..INK });
    let sig = pt(d, 3.4, 2.9, 0.0); rect(g, sig[0] - 0.5, sig[1] - 11.0, 1.0, 11.0, 0x8a90b8, INK); rect(g, sig[0] - 1.5, sig[1] - 14.0, 3.0, 3.0, 0x7dffb0, Ink { class: "colony-glow", ..INK });
}

/// Lit windows on the wall whose foot runs a -> b.
fn lights(g: &Sheet, a: Point, b: Point, h: f64, cols: f64, rows: f64, color: u32, skip: f64) {
    for r in upto(0.0, rows) { for c in upto(0.0, cols) {
        if skip != 0.0 && (r * 3.0 + c * 5.0 + skip) % 4.0 == 0.0 { continue; }
        let [x, y] = lerp(a, b, (c + 0.5) / cols);
        rect(g, x - 1.0, y - (r + 0.55) * h / rows - 1.5, 2.0, 3.0, color, INK);
    } }
}

fn nexus(g: &Sheet, d: &At) {
    prism(g, d, -4.4, -4.4, 8.8, 8.8, 6.0, 0x5d5599, 0.0, Some(0x6c64a8));
    let post = |u: f64, v: f64| { let p = prism(g, d, u, v, 0.6, 0.6, 18.0, 0x9a92d2, 6.0, None); rect(g, p.top[0] - 1.5, p.top[1] - 3.0, 3.0, 3.0, 0x7fe9ff, Ink { class: "colony-glow", ..INK }); };
    post(-4.7, -4.7); post(4.1, -4.7); post(-4.7, 4.1);
    let c = pt(d, 0.0, 0.0, 6.0);
    oval(g, c[0], c[1], 36.0, 18.0, 0x2b2658, INK);
    oval(g, c[0], c[1], 36.0, 18.0, NONE, Ink { stroke: Some(0x7fe9ff), width: 1.2, opacity: 0.8, ..INK });
    let cube = &g.float();
    oval(cube, c[0], c[1] - 2.0, 12.0, 5.0, 0x7fe9ff, Ink { opacity: 0.28, ..INK });
    prism(cube, d, -1.3, -1.3, 2.6, 2.6, 17.0, 0x8ff3ff, 15.0, Some(0xe3fdff));
    dome(g, c, 32.0, 0x9fdcff, 0xd8f6ff, 0.26);
    post(4.1, 4.1);
    for t in [0.2, 0.5, 0.8] { let [x, y] = lerp(pt(d, -4.4, 4.4, 0.0), pt(d, 4.4, 4.4, 0.0), t); rect(g, x - 1.0, y - 4.0, 2.0, 2.0, 0x7fe9ff, INK); }
}
fn engineering(g: &Sheet, d: &At) {
    let a = prism(g, d, -3.3, -3.3, 3.0, 3.0, 34.0, 0x5878be, 0.0, None);
    lights(g, a.w, a.s, 34.0, 3.0, 6.0, 0xcfeaff, 1.0); lights(g, a.s, a.e, 34.0, 3.0, 6.0, 0x8fc4ff, 2.0);
    stroke(g, a.top, [a.top[0], a.top[1] - 13.0], 0xaab6e0, 1.0, INK); rect(g, a.top[0] - 1.0, a.top[1] - 15.0, 2.0, 2.0, 0xff6b6b, Ink { class: "colony-glow", ..INK });
    let b = prism(g, d, 0.4, -2.9, 2.8, 3.0, 22.0, 0x4a62a3, 0.0, None);
    lights(g, b.w, b.s, 22.0, 3.0, 4.0, 0xbfe3ff, 2.0); lights(g, b.s, b.e, 22.0, 3.0, 4.0, 0x8fc4ff, 1.0);
    let c = prism(g, d, -2.9, 0.5, 3.6, 2.4, 11.0, 0x6f89c9, 0.0, None);
    lights(g, c.w, c.s, 11.0, 4.0, 2.0, 0xfff0b8, 3.0);
    let r = prism(g, d, 1.9, 1.5, 1.2, 1.6, 8.0, 0x2f3a5e, 0.0, None); lights(g, r.w, r.s, 8.0, 1.0, 3.0, 0x7dffb0, 0.0);
    let s = pt(d, 0.4, 2.9, 0.0);
    rect(g, s[0] - 0.5, s[1] - 12.0, 1.0, 12.0, 0x8a90b8, INK); rect(g, s[0] - 11.0, s[1] - 22.0, 22.0, 11.0, 0x141a36, Ink { stroke: Some(0x6fb0ff), width: 1.0, ..INK });
    g.words([s[0], s[1] - 14.0], "</>", 0x9fd4ff, "middle", "isle-sign");
}
fn dreamscape(g: &Sheet, d: &At) {
    let puff = |u: f64, v: f64, s: f64| { let [x, y] = pt(d, u, v, 0.0); oval(g, x, y - 3.0, 10.0 * s, 4.5 * s, 0xffd9f3, INK); oval(g, x - 5.0 * s, y - 6.0, 6.0 * s, 4.0 * s, 0xfff0fb, INK); oval(g, x + 5.0 * s, y - 5.0, 5.0 * s, 3.5 * s, 0xffe6f8, INK); };
    puff(-2.9, -2.9, 1.0); puff(2.8, -1.6, 0.8);
    g.add(Form::Moon(pt(d, 3.4, -3.4, 46.0)), 0xfff3c4, Ink { class: "colony-glow", ..INK });
    for i in upto(0.0, 3.0) { prism(g, d, -1.4 + i * 0.3, 0.4 + i * 0.7, 2.8 - i * 0.6, 0.7, 2.0, 0xe9c9f2, i * -2.0 + 4.0, None); }
    let base = pt(d, 0.0, -0.9, 0.0);
    oval(g, base[0], base[1], 13.0, 6.0, 0x8f6fb0, INK);
    oval(g, base[0], base[1] - 22.0, 13.0, 21.0, 0x7fe9ff, Ink { opacity: 0.34, class: "colony-portal", ..INK });
    oval(g, base[0], base[1] - 22.0, 13.0, 21.0, NONE, Ink { stroke: Some(0xfff0fb), width: 3.0, ..INK });
    oval(g, base[0], base[1] - 22.0, 9.0, 15.0, NONE, Ink { stroke: Some(0xffa6e8), width: 1.4, opacity: 0.9, ..INK });
    let shards = &g.float();
    prism(shards, d, 2.4, 1.5, 0.9, 0.9, 7.0, 0x9fe8ff, 16.0, None); prism(shards, d, -3.3, 0.8, 0.8, 0.8, 6.0, 0xffe08a, 22.0, None); prism(shards, d, -2.0, -3.4, 0.7, 0.7, 5.0, 0xc7a6ff, 34.0, None);
    puff(-2.4, 2.6, 0.9);
}
pub(crate) fn art(id: &str, g: &Sheet, d: &At) {
    match id {
        "nexus" => nexus(g, d), "mall" => mall(g, d), "engineering" => engineering(g, d), "archive" => archive(g, d), "observatory" => observatory(g, d), "industrial" => industrial(g, d),
        "residential" => residential(g, d), "botanical" => botanical(g, d), "midnight" => midnight(g, d), "dreamscape" => dreamscape(g, d), "backrooms" => backrooms(g, d), "hypernet" => hypernet(g, d),
        _ => {}
    }
}
