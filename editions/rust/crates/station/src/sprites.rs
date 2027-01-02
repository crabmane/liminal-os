//! Original bitmap sprites (src/ui/sprites.mjs). Each character is one pixel of two units; '.' is clear.
use std::borrow::Cow;

#[derive(Clone, Debug)]
pub struct Sprite { pub colors: Vec<(u8, u32)>, pub rows: Vec<Cow<'static, str>> }
pub fn sprite(name: &str) -> Option<Sprite> {
    let (colors, rows): (&[(u8, u32)], &[&'static str]) = match name {
        "actor" => (&[(b'k', 0x251d35), (b'p', 0x6b526c), (b'm', 0xad7f97), (b'l', 0xe5b6b6), (b'W', 0xffe2ca), (b'v', 0x384155), (b'e', 0xb8f8ed), (b'c', 0x83718c), (b'C', 0xbca0b7), (b'b', 0x443e58), (b't', 0x574661)], &[
            "....kkkkkkk.....",
            "...kWWWWWWmk....",
            "..kWllllllmpk...",
            "..klvvvvvvmpk...",
            "..klvevvevmpk...",
            "..klvvvvvvmpk...",
            "..kmmmmmmmpk....",
            "...kkkkkkk......",
            "....kllCk.......",
            "...kllCtckk.....",
            "..kCllCccpmk....",
            "..kCllCtckkk....",
            "..kkCctck.......",
            "...kbbbbk.......",
            "...kbbkbk.......",
            "...ktk.ktkk.....",
            "...kkk.kkkk.....",
        ]),
        "cabinet" => (&[(b'k', 0x1d183a), (b'p', 0x64478c), (b'P', 0x9459b7), (b'l', 0xe49af3), (b'n', 0x322951), (b'b', 0x2e617f), (b'C', 0x58cfe9), (b'W', 0xd9f9ed), (b'A', 0xffdb92), (b'm', 0xb05191)], &[
            "....kkkkkkkk....",
            "...kPlPlPlPpk...",
            "..kPllllllllpk..",
            "..kPnnnnnnnnpk..",
            "..kPnCCCCCCnpk..",
            "..kPnCCWWWbnpk..",
            "..kPnCWWCCbnpk..",
            "..kPnbbbbbbnpk..",
            "..kPnnnnnnnnpk..",
            "..kPmAApmmpPpk..",
            ".kPllWWmPppPpk..",
            ".kPPmmmmpppPpk..",
            "..kPpnnnpppPpk..",
            "..kPpnAnnppPpk..",
            "..kPpnnnpppPpk..",
            "..kPPppppppPpk..",
            "...kkkkkkkkkk...",
        ]),
        "blossom" => (&[(b'k', 0x4f2d58), (b'd', 0x895375), (b'p', 0xb45f96), (b'P', 0xdc81b7), (b'H', 0xffc2d7), (b'w', 0xffe1e8), (b'b', 0x8f616e), (b'B', 0xbd8a87)], &[
            "..........w.........",
            "........HPHH........",
            ".....ppPPwHPpp......",
            "....PdPHHHPpPPp.....",
            "...PPPHwPPPpHHPp....",
            ".ppHwPPPHHPppPPp....",
            "PPPPPHHPPPPHPHwHP...",
            "pPPHwPPPHpPPPHHPp...",
            "kpPPPHpPpPPHPPppk...",
            ".kpPPPppPPPPpPPp....",
            "..kpPppbdpPPpppk....",
            "...kkkpBbppppk......",
            ".....kkBbk..........",
            ".......Bbk..........",
            "......bBbk..........",
            "......bBbk..........",
            ".....bbBbk..........",
            ".....kkkkk..........",
        ]),
        "fern" => (&[(b'k', 0x233a3c), (b'd', 0x35615e), (b'm', 0x488b78), (b'L', 0x81b18d), (b'h', 0xb7d28f), (b'p', 0x8d7084), (b'S', 0xcab0af)], &[
            ".......h.......",
            "..L....L.......",
            "...Lm..L..Lh...",
            "....Lm.L.mL....",
            "hLL..mmm.md....",
            "..Lmmmmmmmm....",
            "...m.mLdmm.LL..",
            "....mmLmd..m...",
            "....d.mdm......",
            "...kSSSSSSk....",
            "...kpSSSSpk....",
            "....kppppk.....",
            "....kppppk.....",
            ".....kkkk......",
        ]),
        "spark" => (&[(b'w', 0xe2faff), (b'c', 0x85deee), (b'b', 0x4bafdb), (b'd', 0x67bdd9)], &[
            "........w........",
            ".......wcw.......",
            "........c........",
            "..w.....b.....w..",
            "..c..w..d..w..c..",
            ".b..c...d...c..b.",
            ".d..b...c...b..d.",
            "b...d...b...d...b",
            "d..b....b....b..d",
            "...d....d....d...",
            "....c..w.w..c....",
            ".....dbbdbbd.....",
        ]),
        "sofa" => (&[(b'k', 0x352940), (b'p', 0xa65c87), (b'P', 0xe5a0ac), (b'q', 0x7c5375), (b'l', 0xffc9af), (b'b', 0x5c475a)], &[
            "....kkkkkkkkkk......",
            "...kPPPPPPPPPPk.....",
            "..kPllllllllPqk.....",
            "..kPPPPPPPPPqk......",
            ".kkPPPPPPPPPqkk.....",
            "kPqkpppppppqkkPk....",
            "kPpqkppppppkqPqk....",
            "kqPqqkkkkkkqpPqk....",
            ".kkqqPPPPPPqqqk.....",
            "...kbbbbbbbbbk......",
            "...kk.......kk......",
        ]),
        "lamp" => (&[(b'k', 0x352940), (b'p', 0x8b605a), (b'P', 0xd69d71), (b'l', 0xffd799), (b'w', 0xfff0be), (b'b', 0x65506c)], &[
            ".......kkk.......",
            "......klwlk......",
            ".....kllwllk.....",
            "....kpllwllpk....",
            "...kplllwlllpk...",
            "...kkPPPPPPPkk...",
            "......kPbk.......",
            "......kPbk.......",
            "......kPbk.......",
            ".....kbPPbk......",
            "....kkkkkkkk.....",
        ]),
        "filecase" => (&[(b'k', 0x372e43), (b'p', 0x795565), (b'P', 0xb18075), (b'l', 0xe9aa8a), (b'w', 0xffdd9d), (b'b', 0x6a5264)], &[
            "....kkkkkkkk....",
            "...klllllllpk...",
            "..kPPPPPPPPppk..",
            "..kPkkkkkkPppk..",
            "..kPppwwppPppk..",
            "..kPPPPPPPPppk..",
            "..kPkkkkkkPppk..",
            "..kPppwwppPppk..",
            "..kPPPPPPPPppk..",
            "...kbbbbbbbbk...",
            "....kkkkkkkk....",
        ]),
        "coordinator" => (&[(b'k', 0x231a33), (b's', 0xf0c3b0), (b'e', 0x2b2440), (b'm', 0xb8707e), (b'H', 0x3b2c55), (b'J', 0x7b5bc4), (b'L', 0xe9d7ff), (b'P', 0x3d3559), (b'A', 0xffd69f)], &[
            "....kkkkkk....",
            "...kHHHHHHk...",
            "..kAAAAAAAAk..",
            "..kHssssssHk..",
            "..ksesssseHk..",
            ".Akssssssssk..",
            ".AAkssmmssk...",
            "....kkkkkk....",
            "...kJJJJJJk...",
            "..kJJJLLJJJk..",
            ".kJkJJLLJJkJk.",
            ".kskJJJJJJksk.",
            "..k.kJJJJk.k..",
            "....kPPPPk....",
            "....kPkkPk....",
            "....kPkkPk....",
            "...kkk..kkk...",
        ]),
        "builder" => (&[(b'k', 0x231a33), (b's', 0xf0c3b0), (b'e', 0x2b2440), (b'm', 0xb8707e), (b'H', 0x5d3b2e), (b'J', 0xd9874a), (b'L', 0xffe08a), (b'P', 0x4a3d52), (b'Y', 0xffc94d)], &[
            "...kkkkkkkk...",
            "..kYYYYYYYYk..",
            ".kYYYYYYYYYYk.",
            "..kHssssssHk..",
            "..ksesssseHk..",
            "..kssssssssk..",
            "...kssmmssk...",
            "....kkkkkk....",
            "...kJJJJJJk...",
            "..kJJJLLJJJk..",
            ".kJkJJLLJJkJk.",
            ".kskJJJJJJksk.",
            "..k.kJJJJk.k..",
            "....kPPPPk....",
            "....kPkkPk....",
            "....kPkkPk....",
            "...kkk..kkk...",
        ]),
        "reviewer" => (&[(b'k', 0x231a33), (b's', 0xf0c3b0), (b'e', 0x2b2440), (b'm', 0xb8707e), (b'H', 0x7d2f55), (b'J', 0xc4577f), (b'L', 0xffd1e0), (b'P', 0x45304d), (b'G', 0xbdf4ff)], &[
            "....kkkkkk....",
            "...kHHHHHHk...",
            "..kHHHHHHHHk..",
            "..kHssssssHk..",
            "..kGeGGGeGHk..",
            "..kssssssssk..",
            "...kssmmssk...",
            "....kkkkkk....",
            "...kJJJJJJk...",
            "..kJJJLLJJJk..",
            ".kJkJJLLJJkJk.",
            ".kskJJJJJJksk.",
            "..k.kJJJJk.k..",
            "....kPPPPk....",
            "....kPkkPk....",
            "....kPkkPk....",
            "...kkk..kkk...",
        ]),
        "researcher" => (&[(b'k', 0x231a33), (b's', 0xf0c3b0), (b'e', 0x2b2440), (b'm', 0xb8707e), (b'H', 0x2f4a4a), (b'J', 0x3f8f87), (b'L', 0xc9f3e6), (b'P', 0x2f3f4c), (b'B', 0xffb76b)], &[
            "....kkkkkk....",
            "...kHHHHHHk...",
            "..kHHHHHHHHk..",
            "..kHssssssHk..",
            "..ksesssseHk..",
            "..kssssssssk..",
            "...kssmmssk...",
            "....kkkkkk....",
            "...kJJJJJJk...",
            "..kJJJLLJJJk..",
            ".kJkJJLLJJkBBk",
            ".kskJJJJJJBBBk",
            "..k.kJJJJkkkk.",
            "....kPPPPk....",
            "....kPkkPk....",
            "....kPkkPk....",
            "...kkk..kkk...",
        ]),
        _ => return None,
    };
    Some(Sprite { colors: colors.to_vec(), rows: rows.iter().map(|r| Cow::Borrowed(*r)).collect() })
}
pub fn crew_sprite(role: &str) -> &'static str { match role { "Builder" => "builder", "Reviewer" => "reviewer", "Researcher" => "researcher", _ => "coordinator" } }

/// How an agent looks: parts by name and colours as `#rrggbb` (src/harness/avatar.js).
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Avatar { pub body: String, pub hair: String, pub accessory: String, pub skin: String, pub hair_color: String, pub outfit: String }
pub fn hex(s: &str) -> Option<u32> { (s.len() == 7 && s.starts_with('#') && s[1..].bytes().all(|c| c.is_ascii_hexdigit())).then(|| u32::from_str_radix(&s[1..], 16).ok()).flatten() }
const BASE: [&str; 17] = [
    "....kkkkkk....", "...kHHHHHHk...", "..kHHHHHHHHk..", "..kHssssssHk..", "..ksesssseHk..", "..kssssssssk..", "...kssmmssk...", "....kkkkkk....", "...kJJJJJJk...",
    "..kJJJLLJJJk..", ".kJkJJLLJJkJk.", ".kskJJJJJJksk.", "..k.kJJJJk.k..", "....kPPPPk....", "....kPkkPk....", "....kPkkPk....", "...kkk..kkk...",
];
pub fn avatar(a: &Avatar) -> Sprite {
    let mut rows: Vec<String> = std::iter::once("..............").chain(BASE).map(str::to_owned).collect();
    let hair: &[(usize, &str)] = match a.hair.as_str() {
        "none" => &[(1, "....kkkkkk...."), (2, "...kssssssk..."), (3, "..kssssssssk.."), (4, "..kssssssssk.."), (5, "..ksessssesk..")],
        "long" => &[(4, "..kHssssssHk.."), (5, "..kHesssseHk.."), (6, ".kHssssssssHk."), (7, ".kHkssmmsskHk."), (8, ".kHHkkkkkkHHk."), (9, ".kHkJJJJJJkHk.")],
        "bun" => &[(0, ".....kHHk.....")],
        "spiky" => &[(0, "..kHk.kHk.kHk."), (1, "...kHHHHHHk...")],
        "swept" => &[(2, "...kHHHHHHHk.."), (3, "..kHHHHHHHHHk."), (4, "..kHHHssssHk..")],
        _ => &[],
    };
    for (i, r) in hair { rows[*i] = (*r).to_owned(); }
    let gear: &[(usize, usize, &str)] = match a.accessory.as_str() {
        "glasses" => &[(5, 3, "GeGGGeG")], "visor" => &[(5, 3, "VVVVVVV")], "headband" => &[(3, 3, "RRRRRRRR")],
        "hat" => &[(0, 4, "kkkkkk"), (1, 3, "kTTTTTTk"), (2, 1, "kTTTTTTTTTTk")], "antenna" => &[(0, 6, "Yk")], "sparkle" => &[(0, 11, "Y"), (1, 10, "Y"), (1, 12, "Y")],
        _ => &[],
    };
    for (r, c, text) in gear { rows[*r].replace_range(*c..c + text.len(), text); }
    let robot = a.body == "robot";
    let outfit = hex(&a.outfit).unwrap_or(0x1fa39a);
    let light = [16, 8, 0].iter().fold(0, |n, s| n << 8 | (f64::from(outfit >> s & 255) * 0.55 + 255.0 * 0.45 + 0.5).floor() as u32);
    let colors = vec![(b'k', 0x231a33), (b's', hex(&a.skin).unwrap_or(0xf0c3b0)), (b'e', if robot { 0x7cf3ff } else { 0x2b2440 }), (b'm', if robot { 0x4b5563 } else { 0xb8707e }),
        (b'H', hex(&a.hair_color).unwrap_or(0x2b2118)), (b'J', outfit), (b'L', light), (b'P', 0x3d3559), (b'G', 0xbdf4ff), (b'V', 0x7cf3ff), (b'R', 0xff6b6b), (b'T', 0x4b3f72), (b'Y', 0xffd166)];
    Sprite { colors, rows: rows.into_iter().map(Cow::Owned).collect() }
}
/// A rectangle of pixels, in units.
pub type Run = (f64, f64, f64, f64);
/// The sprite at (x, y) as one list of same-colour runs per colour, in the order colours first appear.
pub fn stamp(s: &Sprite, x: f64, y: f64, flip: bool) -> Vec<(u32, Vec<Run>)> {
    let snap = |v: f64| (v / 2.0 + 0.5).floor() * 2.0;
    let (x, y) = (snap(x), snap(y));
    let width = s.rows.iter().map(|r| r.len()).max().unwrap_or(0);
    let mut out: Vec<(u32, Vec<Run>)> = Vec::new();
    for (r, row) in s.rows.iter().enumerate() {
        let mut px: Vec<u8> = row.bytes().chain(std::iter::repeat(b'.')).take(width).collect();
        if flip { px.reverse(); }
        let mut c = 0;
        while c < width {
            let end = (c + 1..width).find(|&e| px[e] != px[c]).unwrap_or(width);
            if let Some((_, ink)) = s.colors.iter().find(|(k, _)| *k == px[c]) {
                let run = (x + 2.0 * c as f64, y + 2.0 * r as f64, 2.0 * (end - c) as f64, 2.0);
                match out.iter_mut().find(|(i, _)| i == ink) { Some((_, runs)) => runs.push(run), None => out.push((*ink, vec![run])) }
            }
            c = end;
        }
    }
    out
}
