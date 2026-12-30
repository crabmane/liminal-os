// Writes crates/worlds/src/classes.rs: the Unicode classes that the Godot editions' own patterns name.
//   node editions/rust/godot-cases/classes.mjs
// The engine brings its own tables, so record_engine.gd writes the same ranges as the engine sees them
// and the test `engine_as_recorded` holds these to those.
import fs from 'node:fs';
const JOINS = ['Arabic', 'Syriac', 'Mongolian', 'Nko', 'Mandaic', 'Adlam', 'Devanagari', 'Bengali', 'Gurmukhi', 'Gujarati', 'Oriya', 'Tamil', 'Telugu', 'Kannada', 'Malayalam', 'Sinhala', 'Khmer', 'Myanmar', 'Tibetan'];
const scx = (n) => `\\p{scx=${n}}`;
const CLASSES = { CC: '\\p{Cc}', CF: '\\p{Cf}', CN: '\\p{Cn}', CO: '\\p{Co}', L: '\\p{L}', M: '\\p{M}', N: '\\p{N}', ND: '\\p{Nd}', P: '\\p{P}', PO: '\\p{Po}', SK: '\\p{Sk}', SM: '\\p{Sm}', SO: '\\p{So}', ZS: '\\p{Zs}',
  ARABIC: scx('Arabic'), HAN: scx('Han'), LATIN: scx('Latin'), JOINS: JOINS.map(scx).join('') };
let out = `//! The Unicode ${process.versions.unicode} classes named by the patterns of exact_text.gd and community_layout.gd, as ranges.
//! Written by godot-cases/classes.mjs. A script counts with its extensions, as PCRE2 reads \`\\p{Arabic}\`.

pub type Class = &'static [(u32, u32)];
pub fn has(class: Class, c: char) -> bool {
    let c = c as u32;
    class.binary_search_by(|(a, b)| if *b < c { std::cmp::Ordering::Less } else if *a > c { std::cmp::Ordering::Greater } else { std::cmp::Ordering::Equal }).is_ok()
}
/// Each class by the name record_engine.gd gives it.
pub const ALL: &[(&str, Class)] = &[${Object.keys(CLASSES).map((k) => `("${k}", ${k})`).join(', ')}];
`;
for (const [name, set] of Object.entries(CLASSES)) {
  const re = new RegExp(`[${set}]`, 'u'), ranges = [];
  for (let c = 0, from = -1; c <= 0x110000; c++) {
    const yes = c < 0x110000 && !(c >= 0xd800 && c <= 0xdfff) && re.test(String.fromCodePoint(c));
    if (yes && from < 0) from = c;
    if (!yes && from >= 0) { ranges.push(`(0x${from.toString(16)}, 0x${(c - 1).toString(16)})`); from = -1; }
  }
  out += `pub const ${name}: Class = &[`;
  for (let i = 0; i < ranges.length; i += 12) out += (ranges.length > 12 ? '\n    ' : '') + ranges.slice(i, i + 12).join(', ') + (ranges.length > 12 ? ',' : '');
  out += (ranges.length > 12 ? '\n' : '') + '];\n';
}
fs.writeFileSync(new URL('../crates/worlds/src/classes.rs', import.meta.url), out);
