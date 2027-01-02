//! Letters for the signs, plates and notes of a room (src/core/home/letters.mjs): three dots wide and
//! five high. A letter there is no picture for is an empty frame.
use crate::pieces::BARE;

/// Each letter is five digits, one a row from the top, each the row's three dots as a number from 0 to 7.
fn rows(c: char) -> [u8; 5] {
    let n = match c {
        'A' => 25755, 'B' => 65656, 'C' => 34443, 'D' => 65556, 'E' => 74647, 'F' => 74644, 'G' => 34553, 'H' => 55755, 'I' => 72227, 'J' => 11152, 'K' => 55655, 'L' => 44447, 'M' => 57755, 'N' => 65555, 'O' => 25552, 'P' => 65644, 'Q' => 25563, 'R' => 65655,
        'S' => 34216, 'T' => 72222, 'U' => 55557, 'V' => 55552, 'W' => 55775, 'X' => 55255, 'Y' => 55222, 'Z' => 71247,
        '0' => 75557, '1' => 26227, '2' => 61247, '3' => 61216, '4' => 55711, '5' => 74616, '6' => 34757, '7' => 71122, '8' => 75757, '9' => 75716, '.' => 2, ',' => 24, '!' => 22202, '?' => 61202, '\'' | '’' => 22000, '-' => 700, ':' => 2020, ';' => 2024, '/' => 11244,
        '&' => 25253, '+' => 2720, '#' => 57575, '*' => 5250, '(' => 12221, ')' => 42224, '"' => 55000, '=' => 7070, '_' => 7, '%' => 51245, '<' => 12421, '>' => 42124, '♥' => 57720, ' ' => 0, _ => 75557,
    };
    [n / 10000 % 10, n / 1000 % 10, n / 100 % 10, n / 10 % 10, n % 10].map(|d: u32| d as u8)
}
/// Capitals without their marks. A Korean syllable falls apart into its two or three letters, as the original's does.
fn plain(text: &str) -> Vec<char> {
    text.chars().flat_map(|c| {
        if ('\u{300}'..='\u{36f}').contains(&c) { return vec![]; }
        if ('\u{ac00}'..='\u{d7a3}').contains(&c) { return vec![c; if (c as u32 - 0xac00) % 28 == 0 { 2 } else { 3 }]; }
        match BARE.iter().find(|b| c > '\u{7f}' && b.1.contains(c)) { Some((to, _)) => to.chars().collect(), None => vec![c] }
    }).flat_map(char::to_uppercase).collect()
}
/// Words over as many lines as let the letters be largest on a board `w` by `h`: the size of a dot, and the
/// lines. A letter counts as long as JavaScript has it, so the original's lines break in the same places.
fn lines(text: &str, w: f64, h: f64) -> (f64, Vec<Vec<u16>>) {
    let all: Vec<u16> = plain(text).into_iter().collect::<String>().encode_utf16().collect();
    let words: Vec<&[u16]> = all.split(|c| *c == 32).filter(|w| !w.is_empty()).collect();
    let mut best: Option<(f64, Vec<Vec<u16>>)> = None;
    for wide in words.iter().map(|w| w.len().min(12)).max().unwrap_or(1).max(1)..=60 {
        let mut out = vec![vec![]];
        for word in &words {
            for part in word.chunks(wide) {
                let last = out.last_mut().expect("there is always a line");
                if last.is_empty() { *last = part.to_vec(); } else if last.len() + 1 + part.len() <= wide { last.push(32); last.extend(part); } else { out.push(part.to_vec()); }
            }
        }
        let cols = out.iter().map(Vec::len).max().unwrap_or(0) as f64 * 4.0 - 1.0;
        let dot = (w / cols).min(h / (out.len() as f64 * 6.0 - 1.0));
        let one = out.len() == 1;
        if best.as_ref().is_none_or(|b| dot > b.0 + 1e-9) { best = Some((dot, out)); }
        if one { break; }
    }
    best.unwrap_or((0.0, vec![]))
}
/// `[x, y, width, height]` for every run of dots, x from the middle of the board, y from its foot.
pub fn letter_rects(text: &str, w: f64, h: f64) -> Vec<[f64; 4]> {
    if liminal_base::js::trim(text).is_empty() { return vec![]; }
    let (dot, out) = lines(text, w, h);
    let high = (out.len() as f64 * 6.0 - 1.0) * dot;
    let mut rects = vec![];
    for (n, line) in out.iter().enumerate() {
        let (left, top) = (-(line.len() as f64 * 4.0 - 1.0) * dot / 2.0, h / 2.0 + high / 2.0 - n as f64 * 6.0 * dot);
        for (i, ch) in char::decode_utf16(line.iter().copied()).enumerate() {
            for (r, row) in rows(ch.unwrap_or('\u{fffd}')).into_iter().enumerate() {
                let mut c = 0;
                while c < 3 {
                    if row & (4 >> c) == 0 { c += 1; continue; }
                    let mut e = c;
                    while e < 3 && row & (4 >> e) != 0 { e += 1; }
                    rects.push([left + (i * 4 + c) as f64 * dot, top - (r + 1) as f64 * dot, (e - c) as f64 * dot, dot]);
                    c = e;
                }
            }
        }
    }
    rects
}
