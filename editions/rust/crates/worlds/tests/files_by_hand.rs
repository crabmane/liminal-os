//! What the Godot edition's own tests say of files somebody chose, by hand. Each test names its source
//! under editions/godot/tests. Files are made in a folder of the test's own under the system's temp.
use liminal_base::{js, json, Value};
use liminal_worlds::scoped_text::{self as files, Sought};
use liminal_worlds::{atlas::Atlas, concourse::{self, Concourse}, crew_card, custom_crew as crew, profile::Profile, session_capture as capture};
use std::{fs, path::{Path, PathBuf}};

struct Temp(PathBuf);
impl Temp {
    fn new(name: &str) -> Self { let p = std::env::temp_dir().join(format!("liminal-worlds-{name}-{}", std::process::id())); let _ = fs::remove_dir_all(&p); fs::create_dir_all(&p).unwrap(); Self(p) }
    fn put(&self, name: &str, bytes: impl AsRef<[u8]>) -> String { let p = self.0.join(name); fs::create_dir_all(p.parent().unwrap()).unwrap(); fs::write(&p, bytes).unwrap(); told(&p) }
    fn at(&self, name: &str) -> String { told(&self.0.join(name)) }
}
impl Drop for Temp { fn drop(&mut self) { let _ = fs::remove_dir_all(&self.0); } }
fn told(p: &Path) -> String { p.to_str().unwrap().replace('\\', "/") }
fn no<T>(r: liminal_base::Res<T>) -> String { r.err().expect("a refusal").0 }
fn cs(s: &str) -> Vec<char> { s.chars().collect() }
fn place(at: Option<usize>) -> i64 { at.map_or(-1, |i| i as i64) }
fn word(word: &str) -> Sought<'_> { Sought { word, ..Default::default() } }
fn pattern(word: &str) -> Sought<'_> { Sought { word, as_pattern: true, ..Default::default() } }
fn cut(v: &Value) -> (String, u64, u64, u64, u64) { let n = |k: &str| v[k].as_u64().unwrap(); (v["text"].as_str().unwrap().into(), n("first"), n("last"), n("of"), n("swapped")) }
const FEW: &str = "Type at least 2 characters besides ? and * in a pattern. Nothing was opened.";
const NO_MARK: &str = "Type a ? or a * in a pattern, or look for the word with one of the other buttons. Nothing was opened.";
const CLOSED: &str = "This folder could not be opened.";
const UNREAD: &str = "This file could not be opened.";

/// dead_signal_folder_stage.gd: _lines_edges, _word_edges
#[test]
fn a_found_line_is_cut_and_made_safe_to_show() {
    let r = |s: &str, n: usize| s.repeat(n);
    let wide = r("a", 200) + " PIN " + &r("b", 195);
    for (line, text, first, last, of) in [
        ("  \tpin\twith tab  \r".to_owned(), "pin with tab".to_owned(), 1, 12, 12),
        (wide, r("a", 29) + " PIN " + &r("b", 86), 172, 291, 400),
        ("pin".to_owned() + &r("c", 150), "pin".to_owned() + &r("c", 117), 1, 120, 153),
        (r("d", 150) + "pin", r("d", 117) + "pin", 34, 153, 153),
        (r("e", 117) + "pin", r("e", 117) + "pin", 1, 120, 120),
        (r("f", 118) + "pin", r("f", 117) + "pin", 2, 121, 121),
        (r("x", 140) + "Pin" + &r("y", 140) + "pin", r("x", 30) + "Pin" + &r("y", 87), 111, 230, 286),
    ] { assert_eq!(cut(&files::found_line(&line, word("pin"))), (text, first, last, of, 0)); }
    let phrase = "the longest phrase a search may be given";
    assert_eq!(cut(&files::found_line(&(r("z", 300) + &phrase.to_uppercase()), word(phrase))), (r("z", 80) + &phrase.to_uppercase(), 221, 340, 340, 0));
    for code in [1, 8, 10, 11, 12, 13, 27, 31, 127, 133, 159, 0x61C, 0x200E, 0x200F, 0x2028, 0x2029, 0x202A, 0x202B, 0x202C, 0x202D, 0x202E, 0x2066, 0x2067, 0x2068, 0x2069] {
        assert_eq!(cut(&files::found_line(&format!("pin{}end", char::from_u32(code).unwrap()), word("pin"))), ("pin·end".into(), 1, 7, 7, 1), "{code:x}");
    }
    for code in [32, 126, 160, 0xB7, 0x61B, 0x61D, 0x200B, 0x200D, 0x2010, 0x2027, 0x202F, 0x2065, 0x206A, 0x5D0, 0x1F600] {
        let line = format!("pin{}end", char::from_u32(code).unwrap());
        assert_eq!(cut(&files::found_line(&line, word("pin"))), (line.clone(), 1, 7, 7, 0), "{code:x}");
    }
    let wide = "pinned ".to_owned() + &r("q", 200) + " PIN " + &r("r", 100);
    assert_eq!(cut(&files::found_line(&wide, Sought { as_word: true, ..word("pin") })), (r("q", 29) + " PIN " + &r("r", 86), 179, 298, 312, 0));
    assert_eq!(cut(&files::found_line(&wide, word("pin"))), ("pinned ".to_owned() + &r("q", 113), 1, 120, 312, 0));
    let wide = "partly ".to_owned() + &r("z", 150) + " a1b " + &r("y", 150);
    let near = (r("z", 29) + " a1b " + &r("y", 86), 129, 248, 312, 0);
    for s in [pattern("a?b"), Sought { as_word: true, ..pattern("a?b") }, Sought { other: "a1b", ..word("yyyy") }, Sought { other: "yyyy", ..word("a1b") }, Sought { other: "a?b", ..pattern("y??y") }, Sought { other: "a1b", as_word: true, ..word("yyyy") }, Sought { other: "qzq", ..word("a1b") }] {
        assert_eq!(cut(&files::found_line(&wide, s)), near, "{s:?}");
    }
    assert_eq!(cut(&files::found_line(&wide, word("yyyy"))), (r("z", 25) + " a1b " + &r("y", 90), 133, 252, 312, 0));
    assert_eq!(cut(&files::found_line(&(r("x", 200) + "open the door"), pattern("open*door"))), (r("x", 107) + "open the door", 94, 213, 213, 0));
    assert_eq!(cut(&files::found_line(&wide, pattern("a\\?b*"))).1, 1);
    assert_eq!(cut(&files::found_line(&wide.replace("a1b", "a?b"), pattern("a\\?b*"))).1, 129);
    let line = "lamp ".to_owned() + &r("z", 150) + " lamp";
    let at = |s: Sought| cut(&files::found_line(&line, s)).1;
    assert_eq!((at(Sought { as_word: true, place: "end", ..word("lamp") }), at(Sought { as_word: true, ..word("lamp") }), at(Sought { place: "start", ..word("lamp") })), (41, 1, 1));
}

/// dead_signal_folder_stage.gd: _word_edges, _pattern_edges, _literal_edges, _either_edges, _place_edges
#[test]
fn a_word_and_a_pattern_are_found_where_they_stand() {
    for (line, needle, at) in [
        ("art", "art", 0), ("the art.", "art", 4), ("start", "art", -1), ("arts", "art", -1), ("art_2", "art", -1), ("art9", "art", -1), ("9art", "art", -1), ("_art", "art", -1),
        ("art-house", "art", 0), ("(art)", "art", 1), ("start art", "art", 6), ("cart art_ art", "art", 10), ("\u{00e9}art", "art", -1), ("art\u{00e9}", "art", -1),
        ("art\u{4e2d}", "art", -1), ("\u{4e2d} art \u{4e2d}", "art", 2), ("cafe\u{0301} art", "art", 6), ("art\u{0301}", "art", -1), ("art\u{2019}s", "art", 0), ("art's", "art", 0),
        ("art\u{1F600}", "art", 0), ("\u{1F600}art", "art", 1), ("f(x)", "f(", 0), ("of(x)", "f(", -1), ("y = f(x)", "f(", 4), ("of(f(x))", "f(", 3), ("a.md", ".md", 1), ("a.mdx", ".md", -1),
        ("a.mdx a.md", ".md", 7), ("a--b", "--", 1), ("the needle is", "the needle", 0), ("bathe needle", "the needle", -1), ("the needles", "the needle", -1), ("ar", "art", -1),
        ("", "art", -1), ("art", "", -1), ("ba-a-a", "a-a", 3), ("21.1.1", "1.1", 3), ("v21.1.1 and 1.1", "1.1", 4),
    ] { assert_eq!(place(files::whole_word_at(line, needle)), at, "{needle} in {line}"); }
    for c in ['0', '9', 'A', 'Z', 'a', 'z', '_', '\u{e9}', '\u{3a3}', '\u{5d0}', '\u{661}', '\u{4e2d}', '\u{301}'] { assert!(files::word_character(c), "{c}"); }
    for c in ['\t', '\n', ' ', '\'', '(', '-', '.', '/', ':', '@', '[', '`', '{', '\u{7f}', '\u{a0}', '\u{2019}', '\u{2028}', '\u{1f600}'] { assert!(!files::word_character(c), "{c:?}"); }
    for (line, typed, at) in [
        ("cat", "c?t", 0), ("ct", "c?t", -1), ("coat", "c?t", -1), ("a cat", "c?t", 2), ("cart", "c??t", 0), ("cat", "c??t", -1), ("cat", "?at", 0), ("at", "?at", -1), (" at", "?at", 0),
        ("cat", "ca?", 0), ("ca", "ca?", -1), ("aab", "a?b", 0), ("aaab", "a?b", 1), ("abcabd", "ab?d", -1), ("abcabxd", "ab?d", 3), ("coat", "c*t", 0), ("ct", "c*t", 0), ("tac", "c*t", -1),
        ("cat", "*cat", 0), ("a cat", "*cat", 2), ("cat", "cat*", 0), ("cat", "c**t", 0), ("cat", "*c*a*t*", 0), ("xaxbxaxc", "a*c", 1), ("ab ab", "b*a", 1), ("ba", "a*b", -1),
        ("aba", "ab*ba", -1), ("abba", "ab*ba", 0), ("key = 12", "key*1?", 0), ("key = 1", "key*1?", -1), ("caf\u{00e9}", "caf?", 0), ("cafe\u{0301}", "cafe?", 0),
        ("\u{4e2d}\u{6587}\u{5b57}", "\u{4e2d}?\u{5b57}", 0), ("a?b", "a?b", 0), ("bxa", "a*b?", -1), ("bxab", "a*b?", -1), ("bxabx", "a*b?", 2), ("what*ever", "what*ever", 0),
        ("whatever", "what*ever", 0), ("what", "what*ever", -1), ("", "c?t", -1), ("cat", "*", -1), ("cat", "**", -1),
        ("c?t", "c\\?t*", 0), ("cat", "c\\?t*", -1), ("a cat, a c?t", "c\\?t*", 9), ("what*ever", "what\\*e?er", 0), ("whatever", "what\\*e?er", -1), ("a\\b", "a\\\\?*", 0),
        ("a\\", "a\\\\?*", -1), ("a\\b", "a\\\\b*", 0), ("a/b", "a\\\\b*", -1), ("a\\\\b", "a\\\\\\\\b*", 0), ("a\\b", "a\\\\\\\\b*", -1), ("a\\\\b", "a\\\\?b", 0), ("a\\b", "a\\\\?b", -1),
        ("\\?", "\\\\\\?*", 0), ("\\x", "\\\\\\?*", -1), ("1? to 2?", "\\?*\\?", 1), ("1? to 2", "\\?*\\?", -1), ("**", "\\*\\*?", -1), ("**!", "\\*\\*?", 0), ("x*y", "?\\*?", 0),
        ("xyz", "?\\*?", -1), ("a?b?c", "\\?*\\?*c", 1), ("?=x", "\\?=?", 0), ("x=x", "\\?=?", -1), ("?=", "\\?=?", -1), ("c?t", "c?t", 0), ("cat", "c?t", 0), ("what*ever", "what*ever", 0),
        ("whatever", "what*ever", 0),
    ] { assert_eq!(place(files::pattern_at(&cs(line), &cs(typed), "")), at, "{typed} in {line}"); }
    assert_eq!(files::pattern_at(&cs(&"a".repeat(8000)), &cs(&("a*".repeat(19) + "b")), ""), None);
    assert_eq!(files::pattern_at(&cs(&("a".repeat(8000) + "b")), &cs(&("a?".repeat(19) + "b")), ""), Some(7962));
    for (line, a, b, as_word, as_pattern, at) in [
        ("a cat and a dog", "dog", "cat", false, false, 2), ("a cat and a dog", "cat", "dog", false, false, 2), ("a cat and a dog", "dog", "", false, false, 12),
        ("a cat and a dog", "cow", "dog", false, false, 12), ("a cat and a dog", "dog", "cow", false, false, 12), ("a cat and a dog", "cow", "pig", false, false, -1),
        ("concat", "cat", "con", false, false, 0), ("concat", "cat", "con", true, false, -1), ("concat cat", "cat", "con", true, false, 7), ("concat cat", "con", "cat", true, false, 7),
        ("a cat and a dog", "d?g", "c?t", false, true, 2), ("a cat and a dog", "d*g", "x?z", false, true, 8), ("a cat and a dog", "x?z", "q*q", false, true, -1),
        ("a cat and a dog", "dog", "c?t", false, false, 12), ("concat", "c?t", "", true, true, 3), ("concat", "qzq", "c?t", true, true, 3),
        ("a cat and a c?t", "c\\?t*", "d\\?g*", false, true, 12), ("a d?g and a c?t", "c\\?t*", "d\\?g*", false, true, 2), ("a dog and a cat", "c\\?t*", "d\\?g*", false, true, -1), ("a dog and a c?t", "d?g", "c\\?t*", false, true, 2),
    ] { assert_eq!(place(files::either_at(&cs(line), &cs(a), &cs(b), as_word, as_pattern, "")), at, "{a} or {b} in {line}"); }
    for (line, needle, as_word, start, end) in [
        ("lamp", "lamp", false, 0, 0), ("lamps", "lamp", false, 0, -1), ("headlamp", "lamp", false, -1, 4), ("a lamp b", "lamp", false, -1, -1), ("lam", "lamp", false, -1, -1),
        ("", "lamp", false, -1, -1), ("lamplamp", "lamp", false, 0, 4), ("lamp", "lamp", true, 0, 0), ("lamps lamp", "lamp", true, -1, 6), ("lamp headlamp", "lamp", true, 0, -1),
        ("headlamp", "lamp", true, -1, -1), ("a lamp.", "lamp.", true, -1, 2), (".lamp x", ".lamp", true, 0, -1), ("aaa", "aa", false, 0, 1), ("aa aaa", "aa", true, 0, -1),
    ] { for (at, side) in [(start, "start"), (end, "end")] { assert_eq!(place(files::either_at(&cs(line), &cs(needle), &[], as_word, false, side)), at, "{needle} at the {side} of {line}"); } }
    for (line, typed, start, end) in [
        ("cat", "c?t", 0, 0), ("a cat", "c?t", -1, 2), ("cats", "c?t", 0, -1), ("cat cot", "c?t", 0, 4), ("cat and dog", "c?t*dog", 0, 0), ("a cat and dog", "c?t*dog", -1, 2),
        ("cat dog x", "c?t*dog", 0, -1), ("cat dog x dog", "c?t*dog", 0, 0), ("a cat x", "*c?t", 2, -1), ("a cat x", "c?t*", -1, 2), ("a cat", "*c?t", 2, 2), ("cat a", "c?t*", 0, 0),
        ("abcab", "ab*ab", 0, 0), ("abab", "ab*ab", 0, 0), ("aba", "ab*ba", -1, -1), ("ab", "?b", 0, 0), ("b", "?b", -1, -1), ("what? a?", "\\?*a\\?", -1, 4), ("a?b", "a\\?*", 0, 0),
        ("x a?", "*a\\?", 2, 2), ("x a?.", "*a\\?", 2, -1), ("x a* b", "x?a\\*", 0, -1), ("b x a*", "x?a\\*", -1, 2),
    ] { for (at, side) in [(start, "start"), (end, "end")] { assert_eq!(place(files::pattern_at(&cs(line), &cs(typed), side)), at, "{typed} at the {side} of {line}"); } }
    for (line, a, b, side, at) in [("lamp by the door", "door", "lamp", "start", 0), ("lamp by the door", "door", "lamp", "end", 12), ("a lamp by the door", "or", "door", "end", 14), ("a lamp by a door.", "door", "lamp", "end", -1)] {
        assert_eq!(place(files::either_at(&cs(line), &cs(a), &cs(b), false, false, side)), at);
    }
}

/// dead_signal_folder_stage.gd: _pattern_edges, _literal_edges, _either_refused
#[test]
fn what_may_be_typed_and_what_is_wrong_with_the_rest() {
    let (stray, none, few) = ("In a pattern a \\ goes just before a ?, a * or another \\, to look for that character itself. Nothing was opened.",
        "No ? or * in this pattern stands for other characters. Type one with no \\ before it, or look for the characters as they are with one of the other buttons, where a \\ is only itself. Nothing was opened.",
        "Type at least 2 characters besides the ? and * that stand for other characters. A ?, a * or a \\ with a \\ before it counts as one. Nothing was opened.");
    for (fault, typed) in [
        ("", vec!["c?t", "c*t", "ab*", "?ab", "a?b*c", "c\\?t*", "\\?\\?*", "a\\\\?", "a\\\\?b*", "\\\\\\?*", "x?\\*?", "a*b"]),
        (NO_MARK, vec!["cat", ""]), (FEW, vec!["?", "*", "a?", "*a*", "?*?*", "a*", "??"]),
        (stray, vec!["a\\b*", "ab*\\", "\\a?b", "c\\?t\\", "a\\\\\\b*"]), (none, vec!["c\\?t", "a\\\\b", "\\*\\*", "\\\\"]), (few, vec!["\\?*", "?\\*", "\\\\*", "*\\?*", "?\\*?"]),
    ] { for t in typed { assert_eq!(files::pattern_fault(t), fault, "{t}"); } }
    let long = "x".repeat(41);
    let (line, one) = ("Type the word on one line. Nothing was opened.", "Type 2 to 40 characters to look for. Nothing was opened.");
    let (other_line, other_one) = ("Type the second word on one line, or leave its box empty. Nothing was opened.", "Type 2 to 40 characters in the second box, or leave it empty. Nothing was opened.");
    let same = "The second box holds the same as the first. Type something else in it, or leave it empty. Nothing was opened.";
    let other_pattern = "The second box has to hold a pattern too, with a ? or a * and at least 2 other characters, or nothing. Nothing was opened.";
    for (a, b, said) in [("cat", "cat", same), ("cat", " CAT ", same), ("Open Door", "open door", same), ("cat", "a", other_one), ("cat", &long, other_one), ("cat", "two\nlines", other_line), ("cat", "two\rlines", other_line),
        ("a", "door", one), ("a", "b", one), (&long, "door", one), ("two\nlines", "door", line), ("", "a", one), ("", " ", one), ("", "two\nlines", line)] {
        assert_eq!(no(files::search_selected_tree("/nowhere", Sought { other: b, ..word(a) }, false)), said, "{a:?} {b:?}");
    }
    for (a, b, said) in [("c?t", "dog", other_pattern), ("c?t", "a*", other_pattern), ("c?t", "**", other_pattern), ("c?t", " C?T ", same), ("c?t", "a", other_one), ("c?t", "d?g\nx", other_line),
        ("cat", "d?g", NO_MARK), ("?*", "d?g", FEW), ("a", "d?g", one), ("", "dog", NO_MARK), ("", "a*", FEW), ("cat", "a", NO_MARK), ("cat", "dog", NO_MARK), ("?*", "?*", FEW)] {
        assert_eq!(no(files::search_listed_file("/nowhere", "", "x.gd", Sought { other: b, ..pattern(a) })), said, "{a:?} {b:?}");
    }
    assert!(no(files::typed_words("c?t", "d\\og*", true)).starts_with("The second box has to hold a pattern too, or nothing. In a pattern a"));
}

/// dead_signal_folder_stage.gd: _guarded, _refused, _tree_*, _large_edges; dead_signal_folder_smoke.py
#[test]
fn a_folder_is_listed_by_name_and_nothing_leads_out_of_it() {
    let t = Temp::new("folder");
    let site = t.at("site");
    for n in ["app.gd", "README.TXT", "my notes.md", "notes.md", "sub/inner.gd", "sub/deeper/leaf.md", "pkg.gd/inner.gd"] { t.put(&format!("site/{n}"), format!("# {n}\n")); }
    for n in ["data.json", "photo.png", ".hidden.gd", ".cache/x.gd"] { t.put(&format!("site/{n}"), "x\n"); }
    t.put("outside/secret.gd", "# secret\n");
    #[cfg(unix)]
    for (to, at) in [("outside/secret.gd", "site/link.gd"), ("missing", "site/dangling.md"), ("outside", "site/linkdir"), ("outside/secret.gd", "site/sub/out.gd")] { std::os::unix::fs::symlink(t.0.join(to), t.0.join(at)).unwrap(); }
    let links = if cfg!(unix) { 3 } else { 0 };
    let top = files::list_selected_folder(&(site.clone() + "/"), "").unwrap();
    assert_eq!((top.files.clone(), top.folders.clone(), top.links, top.other), (["README.TXT", "app.gd", "my notes.md", "notes.md"].map(String::from).to_vec(), ["pkg.gd", "sub"].map(String::from).to_vec(), links, 2));
    for inside in ["..", "sub/..", "sub/../..", "../outside", "sub/.secret", "sub\\..", "sub//deeper", "/sub", "sub/", "sub/deeper/", "missing", "app.gd", "linkdir", "sub/out.gd", "a/b/c/d/e/f/g/h/i"] {
        assert_eq!(no(files::list_selected_folder(&site, inside)), CLOSED, "{inside}");
        assert_eq!(no(files::read_listed_source(&site, inside, "inner.gd")), UNREAD, "{inside}");
    }
    for name in ["", "..", ".env", ".hidden.gd", "sub/inner.gd", "../outside/secret.gd", "sub\\inner.gd", "link.gd", "dangling.md", "missing.gd", "sub"] { assert_eq!(no(files::read_listed_source(&site, "", name)), UNREAD, "{name}"); }
    assert_eq!(no(files::read_listed_source(&site, "", "data.json")), "Choose one non-hidden file with a supported text extension.");
    assert_eq!(no(files::read_listed_source(&site, "sub", "out.gd")), UNREAD);
    assert_eq!(files::read_listed_source(&site, "sub/deeper", "leaf.md").unwrap().name, "sub/deeper/leaf.md");
    let tree = files::list_selected_tree(&site).unwrap();
    assert_eq!(tree.value()["rows"], json!([{"inside": "", "files": ["README.TXT", "app.gd", "my notes.md", "notes.md"]}, {"inside": "pkg.gd", "files": ["inner.gd"]}, {"inside": "sub", "files": ["inner.gd"]}, {"inside": "sub/deeper", "files": ["leaf.md"]}]));
    assert_eq!((tree.files, tree.stopped, tree.not_entered), (7, "", 0));
    let hidden = "Choose one non-hidden folder.";
    for (path, said) in [("field site".into(), hidden), ("res://src".into(), hidden), ("user://".into(), hidden), (t.at("site/.cache"), hidden), (t.at("missing"), CLOSED), (t.at("site/app.gd"), CLOSED)] {
        assert_eq!((no(files::list_selected_folder(&path, "")), files::list_selected_tree(&path).err().unwrap().0), (said.into(), said.into()), "{path}");
    }
    // Eight folders down and no further, 24 subfolders offered, 64 names listed, 2,000 names looked at.
    t.put("chain/d1/d2/d3/d4/d5/d6/d7/d8/d9/f9.gd", "x\n");
    let deep = files::list_selected_folder(&t.at("chain"), "d1/d2/d3/d4/d5/d6/d7/d8").unwrap();
    assert_eq!((deep.folders.len(), deep.too_deep, deep.more_folders), (0, 1, 0));
    assert_eq!(files::list_selected_tree(&t.at("chain")).unwrap().too_deep, 1);
    for i in 0..27 { fs::create_dir_all(t.0.join(format!("wide/w{i:02}"))).unwrap(); }
    for i in 0..67 { t.put(&format!("wide/s{i:02}.gd"), "needle\n"); }
    let wide = files::list_selected_folder(&t.at("wide"), "").unwrap();
    assert_eq!((wide.files.len(), wide.more, wide.folders.len(), wide.more_folders), (64, 3, 24, 3));
    let found = files::search_selected_tree(&t.at("wide"), word("needle"), true).unwrap();
    assert_eq!((&found["read"], &found["shown"], &found["rows"][0]["hits"][63]["unlisted"], &found["rows"][0]["hits"][64]["unlisted"]), (&json!(67), &json!(64), &json!(false), &json!(true)));
    assert_eq!(found["rows"].as_array().unwrap().len(), 28);
    for i in 0..2001 { t.put(&format!("crowded/n{i}.txt"), ""); }
    assert_eq!(no(files::list_selected_folder(&t.at("crowded"), "")), "This folder holds more than 2,000 names. Choose a smaller folder.");
}

/// dead_signal_folder_stage.gd: _either_edges, _literal_edges, _place_edges, _large_*, _every_*
#[test]
fn a_search_counts_lines_and_shows_them_only_when_asked() {
    let t = Temp::new("search");
    t.put("ends/edge.md", b"lamp by the door\n  lamp, indented\nthe old lamp\nthe old lamp  \t\x1b\nlamps in a row\na row of headlamp\nlamp\nthe lamp is off\nLAMP and Lamp\nclamp the lamp.\n\nla\nlamplight, then a lamp by it\nlamp on a headlamp\n");
    t.put("ends/big.md", "lamp\n".repeat(13200));
    t.put("ends/.hidden.md", "lamp\n");
    t.put("ends/low/crlf.py", "lamp = 1\r\n# a lamp\r\n");
    t.put("ends/low/long.txt", format!("lamp {} lamp\n{} lamp {} a lamp\n", "z".repeat(150), "y".repeat(150), "y".repeat(30)));
    for (side, lines) in [("", 16), ("start", 9), ("end", 9)] {
        let f = files::search_selected_tree(&t.at("ends"), Sought { place: side, ..word("lamp") }, false).unwrap();
        assert_eq!((&f["place"], &f["lines"], &f["matched"], &f["read"], &f["unread"]), (&json!(side), &json!(lines), &json!(3), &json!(3), &json!(1)));
        assert!(f.get("shown").is_none() && f["rows"][0]["hits"][0].get("shown").is_none());
    }
    t.put("glob/shapes.md", "cat\ncut\ncoat\nct\nThe CAT sat.\nconcat(a, b)\nc t\nat the end   \nthe end.\n");
    t.put("glob/code.gd", "func open_door(key):\ndoor_open = true\n# opened the door\n");
    t.put("glob/big.md", "cat cut coat\n".repeat(5100));
    t.put("glob/low/crlf.py", "x = cat\r\ny = 2\r\n");
    t.put("glob/low/notes.txt", "typed c?t as it is\nwhat*ever works\ncount 12 to 24\na court order\na?b was typed\n");
    let both = files::search_selected_tree(&t.at("glob"), Sought { other: " DOOR ", ..word(" Cat ") }, false).unwrap();
    assert_eq!([&both["word"], &both["other"], &both["lines"], &both["matched"], &both["read"], &both["unread"]].map(|v| v.clone()), [json!("Cat"), json!("DOOR"), json!(7), json!(3), json!(4), json!(1)]);
    assert_eq!(both["rows"][0]["unread"], json!([{"name": "big.md", "error": "This file is larger than the 64 KiB search limit."}]));
    let f = files::search_selected_tree(&t.at("glob"), pattern("end?"), true).unwrap();
    assert_eq!(f["rows"][0]["hits"], json!([{"name": "shapes.md", "lines": 1, "at": [9], "large": false, "unlisted": false, "shown": [{"text": "the end.", "first": 1, "last": 8, "of": 8, "swapped": 0, "number": 9}]}]));
    // One byte apart on each side of the 8 KiB a review opens and the 64 KiB a search looks through.
    for (name, bytes) in [("a_fit.md", b"short 1\n".repeat(1).into_iter().chain(b"padding\n".repeat(1022)).chain(*b"beacon\n\n").collect::<Vec<u8>>()), ("b_over.md", [b"padding\n".repeat(1023), b"beacon by".to_vec()].concat()),
        ("c_full.txt", [b"beacon\n".to_vec(), b"padding\n".repeat(8190), b"beacon by".to_vec()].concat()), ("d_past.md", [b"padding\n".repeat(8191), b"beacon by".to_vec()].concat()), ("f_bad.py", [b"beacon\n".repeat(1500), b"\xff\n".to_vec()].concat())] { t.put(&format!("large/{name}"), bytes); }
    let f = files::search_selected_tree(&t.at("large"), word("beacon"), false).unwrap();
    let hits: Vec<(&str, u64, bool)> = f["rows"][0]["hits"].as_array().unwrap().iter().map(|h| (h["name"].as_str().unwrap(), h["lines"].as_u64().unwrap(), h["large"] == true)).collect();
    assert_eq!(hits, [("a_fit.md", 1, false), ("b_over.md", 1, true), ("c_full.txt", 2, true)]);
    assert_eq!(f["rows"][0]["unread"].as_array().unwrap().len(), 2);
    let every = files::search_listed_file(&t.at("large"), "", "c_full.txt", word("beacon")).unwrap();
    assert_eq!((&every["of"], &every["large"], &every["shown"][1]["number"], &every["shown"][1]["text"]), (&json!(8192), &json!(true), &json!(8192), &json!("beacon by")));
    // Four MiB in all: the file that does not fit is not read and says so.
    for i in 0..65 { t.put(&format!("total/f{i:02}.txt"), [b"pin\n".to_vec(), vec![b'x'; 65532]].concat()); }
    let f = files::search_selected_tree(&t.at("total"), word("pin"), false).unwrap();
    assert_eq!((&f["read"], &f["rows"][0]["unread"][0]["error"]), (&json!(64), &json!("This file is larger than what is left of the 4 MiB one search reads.")));
}

/// abyssal_document_parts_stage.gd: _limits
#[test]
fn a_long_document_is_cut_at_line_ends() {
    let t = Temp::new("parts");
    let shape = |name: &str, text: &str| {
        let v = files::read_selected_document_parts(&t.put(name, text)).unwrap();
        let parts = v["parts"].as_array().unwrap().clone();
        assert_eq!(parts.iter().map(|p| p["text"].as_str().unwrap()).collect::<String>(), text);
        assert_eq!((&v["bytes"], &v["sha256"], &v["name"]), (&json!(text.len()), &json!(js::sha256(text)), &json!(name)));
        (parts.iter().map(|p| (p["first_line"].as_u64().unwrap(), p["last_line"].as_u64().unwrap(), p["bytes"].as_u64().unwrap(), p["inside"] == true)).collect::<Vec<_>>(), v["lines"].as_u64().unwrap(), v["cuts"].as_u64().unwrap())
    };
    assert_eq!(shape("one.txt", "a\nb"), (vec![(1, 2, 3, false)], 2, 0));
    assert_eq!(shape("full.txt", &"x".repeat(32768)), (vec![(1, 1, 32768, false)], 1, 0));
    assert_eq!(shape("over.txt", &"x".repeat(32769)), (vec![(1, 1, 32768, false), (1, 1, 1, true)], 1, 1));
    assert_eq!(shape("lines.md", &"seven c\n".repeat(5000)), (vec![(1, 4096, 32768, false), (4097, 5000, 7232, false)], 5000, 0));
    // The letter of two bytes that would be split goes to the next part whole; a space in the second half is the better place.
    assert_eq!(shape("wide.txt", &format!("a{}\nend", "\u{e9}".repeat(20000))).0, [(1, 1, 32767, false), (1, 2, 7238, true)]);
    assert_eq!(shape("words.txt", &format!("{} {}", "w".repeat(20000), "v".repeat(20000))).0, [(1, 1, 20001, false), (1, 1, 20000, true)]);
    assert_eq!(shape("early.txt", &format!("{} {}", "w".repeat(100), "v".repeat(40000))).0, [(1, 1, 32768, false), (1, 1, 7333, true)]);
    assert_eq!(files::read_selected_document_parts(&t.put("max.txt", "abcdefg\n".repeat(262144))).unwrap()["parts"].as_array().unwrap().len(), 64);
    assert_eq!(no(files::read_selected_document_parts(&t.put("past.txt", "x".repeat(2097153)))), "This file is larger than the 2 MiB limit for a file read in parts.");
    assert_eq!(no(files::read_selected_document_parts("relative.txt")), "Choose one non-hidden file with a supported text extension.");
    assert_eq!(no(files::read_selected_document(&t.at("max.txt"))), "This file is larger than the 32 KiB Archive limit.");
    assert_eq!(no(files::read_selected(&t.at("lines.md"))), "This file is larger than the 8 KiB review limit.");
    assert_eq!(no(files::read_selected_bundle(&t.put("b.json", " ".repeat(6145)))), "This file is larger than the 6 KiB bundle limit.");
}

/// crew_card_smoke.py, crew_card_export_smoke.py
#[test]
fn a_crew_file_carries_ids_and_names_only() {
    let t = Temp::new("card");
    let (ada, bo) = ("0a1b2c3d-1111-4222-8333-0123456789ab", "ffffffff-1111-4222-8333-0123456789ab");
    let card = json!({"format": "liminal-identity/1", "edition": "electron", "exportedAt": "2026-12-30T12:00:00.000Z", "identities": [{"id": ada, "name": "Ada", "profession": "Cartographer"}, {"id": bo, "name": "Bo Li", "profession": "Engineer"}]});
    let text = js::stringify(&card);
    let path = t.put("crew.json", &text);
    let read = crew_card::read_selected(&path).unwrap();
    assert_eq!(read[0], json!({"id": "crew-0a1b2c3d1111422283330123456789ab", "electron_id": ada, "name": "Ada", "profession": "Cartographer"}));
    assert_eq!(crew_card::electron_id(read[1]["id"].as_str().unwrap()), bo);
    let not_utf8 = "Choose a nonempty UTF-8 text file.";
    for (path, said) in [(t.put("crew.txt", &text), "Choose an Electron crew file (.json)."), (t.put(".crew.json", &text), "Choose one non-hidden file with a supported text extension."), ("files/crew.json".into(), "Choose one non-hidden file with a supported text extension."),
        (t.at("missing.json"), UNREAD), (t.put("large.json", format!("{text:8193}")), "This file is larger than the 8 KiB review limit."), (t.put("nul.json", format!("{text}\0")), "Choose a small UTF-8 text file."),
        (t.put("latin1.json", b"\"\xe9\""), not_utf8), (t.put("blank.json", " \n"), not_utf8), (t.put("bom.json", format!("\u{feff}{text}")), not_utf8), (t.put("words.json", "Ada, Bo Li"), "Not a supported Electron crew file.")] {
        assert_eq!(no(crew_card::read_selected(&path)), said, "{path}");
    }
    let whole = |edit: &dyn Fn(&mut Value)| { let mut c = card.clone(); edit(&mut c); no(crew_card::read(&js::stringify(&c))) };
    let refused = "Not a supported Electron crew file.";
    for (key, value) in [("format", json!("liminal-identity/2")), ("edition", json!("godot")), ("permissions", json!({})), ("exportedAt", json!("yesterday")), ("exportedAt", json!(1)), ("identities", json!({"0": {}}))] { assert_eq!(whole(&|c| c[key] = value.clone()), refused, "{key}"); }
    assert_eq!(whole(&|c| { c.as_object_mut().unwrap().remove("exportedAt"); }), refused);
    assert_eq!(whole(&|c| c["identities"] = json!([])), "This crew file names nobody.");
    assert_eq!(whole(&|c| c["identities"] = json!(vec![json!({}); 17])), "This crew file names more than 16 identities. Export fewer from Electron with --agent.");
    let row = |key: &str, value: Value| whole(&|c| c["identities"][0][key] = value.clone());
    let bad = "This crew file contains an invalid entry.";
    assert_eq!((whole(&|c| c["identities"] = json!(["Ada"])), row("provider", json!("ollama")), row("name", json!(7)), row("id", json!(7))), (bad.into(), bad.into(), bad.into(), bad.into()));
    for id in [ada.to_uppercase(), "crew-0a1b2c3d1111422283330123456789ab".into(), ada.replacen('-', "", 1) + "-", format!("g{}", &ada[1..]), bo.into()] { assert_eq!(row("id", json!(id)), "This crew file contains an identity whose ID cannot be used here.", "{id}"); }
    for name in ["".into(), "A".repeat(65), "\u{e9}".repeat(33), "Ada\nJune".into(), " Ada".into(), "Ada\u{202e}".into()] { assert_eq!(row("name", json!(name)), "This crew file contains a name this edition cannot hold: one line, up to 64 UTF-8 bytes."); }
    for job in ["C".repeat(41), "a\tb".into(), "".into()] { assert_eq!(row("profession", json!(job)), "This crew file contains a profession this edition cannot show."); }

    // One traveler on this roster, reviewed and then changed.
    let mut p = Profile::new();
    let id = crew::create(&mut p, "Vesper \"V\"").unwrap();
    let at = "2026-12-30T12:00:00.000Z";
    let seen = crew_card::preview_export(&p, &id, at).unwrap();
    let text = seen["json"].as_str().unwrap();
    assert_eq!(text, format!("{{\n  \"format\": \"liminal-identity/1\",\n  \"edition\": \"godot\",\n  \"exportedAt\": \"{at}\",\n  \"identities\": [\n    {{\n      \"id\": \"{}\",\n      \"name\": \"Vesper \\\"V\\\"\"\n    }}\n  ]\n}}", crew_card::electron_id(&id)));
    crew_card::may_save(&p, &id, text).unwrap();
    assert_eq!(no(crew_card::may_save(&p, &id, &(text.to_owned() + "\n"))), crew_card::STALE);
    crew::rename(&mut p, &id, "Vesper").unwrap();
    assert_eq!(no(crew_card::may_save(&p, &id, text)), crew_card::STALE);
    assert_eq!(no(crew_card::preview_export(&p, "june", at)), "Only a traveler on this roster can be exported.");
    p.read_only = true;
    assert_eq!(no(crew_card::may_save(&p, &id, text)), "Only the writer of a readable profile can export a traveler.");
}

/// session_capture_smoke.gd
#[test]
fn a_capture_is_counted_as_the_desktop_counts_it() {
    let shared = js::parse(&fs::read_to_string(Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../godot/tests/fixtures/capture-parity.json")).unwrap()).unwrap();
    let cases = shared["cases"].as_array().unwrap();
    assert!(cases.len() > 30);
    for c in cases { assert_eq!(capture::count(c["text"].as_str().unwrap().as_bytes(), c["tool"].as_str().unwrap()).unwrap_or_else(|e| json!({"error": e.0})), c["found"], "{}", c["name"]); }
    let line = "{\"type\":\"error\"}\n";
    let count = |s: &[u8]| capture::count(s, "codex");
    assert_eq!(count(line.repeat(5000).as_bytes()).unwrap()["totalEvents"], 5000);
    let limit = "The transcript exceeds the line or record limit.";
    assert_eq!(no(count(line.repeat(5001).as_bytes())), limit);
    let long = |n: usize| format!("{{\"type\":\"error\",\"text\":\"{}\"}}", "x".repeat(n - 26));
    assert_eq!((long(131072).len(), count(long(131072).as_bytes()).unwrap()["totalEvents"].clone(), no(count(long(131073).as_bytes()))), (131072, json!(1), limit.into()));
    assert_eq!(no(count(&[line.as_bytes(), b"\xff\n"].concat())), "The transcript is not UTF-8 on line 2.");
    assert_eq!(no(count(b"{\"type\":\"error\"}\0")), "Invalid JSONL record on line 1.");
    assert_eq!(no(capture::count(line.as_bytes(), "other")), "Choose Claude Code or Codex.");
    let t = Temp::new("capture");
    let good = t.put("good.jsonl", line);
    assert_eq!(capture::read(&good, "codex").unwrap()["totalEvents"], 1);
    for path in [t.put("good.txt", line), "good.jsonl".into(), "user://capture-smoke/good.jsonl".into()] { assert_eq!(no(capture::read(&path, "codex")), "Choose one local .jsonl file."); }
    assert_eq!(no(capture::read(&t.at("none.jsonl"), "codex")), UNREAD);
    assert_eq!(no(capture::read(&t.put("large.jsonl", "\n".repeat(1048577)), "codex")), "The transcript exceeds the 1 MiB limit.");
    #[cfg(unix)]
    { std::os::unix::fs::symlink(&good, t.0.join("link.jsonl")).unwrap(); assert!(no(capture::read(&t.at("link.jsonl"), "codex")).starts_with("This is a link")); }
}

/// concourse_smoke.gd
#[test]
fn the_service_concourse_can_be_walked_and_read() {
    let mut hall = Concourse::new();
    let d = hall.data.clone();
    assert_eq!((&d["status"], d["cell_m"].as_f64(), d["grid_m"].as_f64()), (&json!("proposed"), Some(1.0), Some(2.0)));
    assert_eq!(d["palette"], json!({"ceramic": "#B8B3A4", "concrete": "#777B78", "steel": "#586D65", "fluorescent": "#D2CBB1", "tactile": "#A79859", "shadow": "#202628"}));
    let zones: Vec<(&str, [i64; 4], f64)> = d["zones"].as_array().unwrap().iter().map(|z| (z["id"].as_str().unwrap(), concourse::area(&z["rect"]), z["ceiling_m"].as_f64().unwrap())).collect();
    assert_eq!(zones.iter().map(|(id, [_, _, w, h], up)| (*id, w * h, *up)).collect::<Vec<_>>(), [("access_corridor", 48, 2.8), ("service_bend", 18, 2.8), ("platform_overlook", 96, 3.6)]);
    let all = || (-4..24).flat_map(|y| (-4..24).map(move |x| (x, y)));
    // As many cells as the three areas together, so no two zones overlap.
    assert_eq!(all().filter(|q| hall.open(*q)).count(), 162);
    let [vx, vy, vw, vh] = concourse::area(&d["void"]);
    let [ox, oy, ow, oh] = zones[2].1;
    assert_eq!((vx, vy, vw), (ox, oy + oh, ow));
    for q in all().filter(|(x, y)| (vx..vx + vw).contains(x) && (vy..vy + vh).contains(y)) { assert!(!hall.open(q) && hall.path(q).is_empty(), "{q:?}"); }
    let props = d["props"].as_array().unwrap();
    let of = |asset: &str| props.iter().filter(|p| p["asset"] == asset).collect::<Vec<_>>();
    assert!(props.iter().all(|p| concourse::KIT.contains(&p["asset"].as_str().unwrap())) && of("dw_bench_01").len() == 2);
    assert_eq!(concourse::area(&of("dw_tactile_2m")[0]["rect"]), [ox, oy + oh - 1, ow, 1]);
    assert_eq!((concourse::cell(&of("dw_railing_2m")[0]["a"]), concourse::cell(&of("dw_railing_2m")[0]["b"])), ((vx, vy), (vx + vw, vy)));
    let (a, b) = (concourse::cell(&of("dw_shutter_01")[0]["a"]), concourse::cell(&of("dw_shutter_01")[0]["b"]));
    assert!(a.0 == ox && b.0 == ox && (a.1..b.1).all(|y| !hall.open((ox - 1, y))));
    let zone = |h: &Concourse, q| h.zone_at(q).unwrap()["id"].as_str().unwrap().to_owned();
    let stand = |h: &Concourse, id| h.stand(id).unwrap();
    assert_eq!((zone(&hall, hall.tile), zone(&hall, stand(&hall, "directory")), zone(&hall, stand(&hall, "sign"))), ("access_corridor".into(), "access_corridor".into(), "service_bend".into()));
    for goal in [stand(&hall, "directory"), stand(&hall, "sign"), (ox, oy + oh - 1), stand(&hall, "return")] {
        let way = hall.path(goal);
        assert!(way.last() == Some(&goal) && way.iter().all(|q| hall.open(*q)), "{goal:?}");
        hall.tile = goal;
    }
    let atlas = Atlas::new();
    let listed = hall.read("directory", &atlas);
    assert!(listed[1].lines().enumerate().all(|(i, l)| l.starts_with(&format!("{:02}  ", i + 1))) && listed[1].lines().count() == 12 && !listed.concat().contains("13"));
    assert_eq!(hall.read("sign", &atlas)[1], "SERVICE ACCESS — PLATFORM 13 →");
    assert!(hall.read("return", &atlas).is_empty() && hall.read("", &atlas).is_empty());
    assert_eq!((hall.in_reach(stand(&hall, "sign")), hall.nearest(stand(&hall, "sign")), hall.in_reach((ox, oy + oh - 1))), ("sign", "sign", ""));
}
