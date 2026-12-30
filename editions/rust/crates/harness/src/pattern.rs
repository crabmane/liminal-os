//! JavaScript regular expressions for the few places where a stored or shown text depends on one
//! (secret masking above all). The patterns in tools.rs are the original's own, so what is hidden
//! there is hidden here. Backtracks on a heap stack, so no input can exhaust the thread's own.
//! Knows only what those patterns use; `new` panics on anything else, and the tests build them all.
use liminal_base::js::is_space;

#[derive(Clone, Debug)]
enum Item { Range(char, char), Class(char) }
#[derive(Clone, Debug)]
struct Set { not: bool, items: Vec<Item>, fold: bool }
impl Set {
    fn has(&self, c: char) -> bool {
        let one = |c: char| self.items.iter().any(|i| match i {
            Item::Range(a, b) => (*a..=*b).contains(&c),
            Item::Class('d') => c.is_ascii_digit(),
            Item::Class('w') => word(c),
            Item::Class('s') => is_space(c),
            Item::Class('S') => !is_space(c),
            Item::Class('L') => c.is_alphabetic(),
            Item::Class(_) => !matches!(c, '\n' | '\r' | '\u{2028}' | '\u{2029}'),
        });
        (one(c) || self.fold && (one(c.to_ascii_lowercase()) || one(c.to_ascii_uppercase()))) != self.not
    }
}
fn word(c: char) -> bool { c.is_ascii_alphanumeric() || c == '_' }

#[derive(Clone, Debug)]
enum Op {
    /// One character from a set, `min` to `max` times, as many as possible first unless lazy.
    Run(Set, usize, usize, bool),
    /// Jumps are relative. The first is tried first.
    Split(isize, isize), Jmp(isize), Save(usize), Start, End, Word, Back(usize),
    Ahead(bool, Vec<Op>), Behind(Set),
}
enum Undo { Goto(usize, usize), Fewer(usize, usize, usize), More(usize, usize, usize), Slot(usize, Option<usize>) }

pub struct Pattern { ops: Vec<Op>, groups: usize }
/// Where the whole match (0) and each group sit, in characters.
pub struct Found(Vec<Option<usize>>);
impl Found {
    pub fn at(&self, group: usize) -> Option<(usize, usize)> { Some((self.0[group * 2]?, self.0[group * 2 + 1]?)) }
    pub fn text(&self, group: usize, s: &[char]) -> String { self.at(group).map_or(String::new(), |(a, b)| s[a..b].iter().collect()) }
}

struct Parser<'a> { s: Vec<char>, i: usize, groups: usize, fold: bool, src: &'a str }
impl Parser<'_> {
    fn peek(&self) -> Option<char> { self.s.get(self.i).copied() }
    fn eat(&mut self, t: &str) -> bool {
        let t: Vec<char> = t.chars().collect();
        let yes = self.s[self.i..].starts_with(&t);
        if yes { self.i += t.len(); }
        yes
    }
    fn next(&mut self) -> char { let Some(c) = self.peek() else { panic!("pattern ends early: {}", self.src) }; self.i += 1; c }
    fn alternatives(&mut self) -> Vec<Op> {
        let mut out = self.sequence();
        if self.eat("|") {
            let rest = self.alternatives();
            out.insert(0, Op::Split(1, out.len() as isize + 2));
            out.push(Op::Jmp(rest.len() as isize + 1));
            out.extend(rest);
        }
        out
    }
    fn sequence(&mut self) -> Vec<Op> {
        let mut out = Vec::new();
        while !matches!(self.peek(), None | Some('|' | ')')) { let piece = self.piece(); out.extend(piece); }
        out
    }
    fn piece(&mut self) -> Vec<Op> {
        let mut body = match self.next() {
            '^' => return vec![Op::Start],
            '$' => return vec![Op::End],
            '(' if self.eat("?=") => { let b = self.close(); return vec![Op::Ahead(true, b)]; }
            '(' if self.eat("?!") => { let b = self.close(); return vec![Op::Ahead(false, b)]; }
            '(' if self.eat("?<=") => {
                let b = self.close();
                let [Op::Run(set, 1, 1, _)] = &b[..] else { panic!("only one character can be looked back at: {}", self.src) };
                return vec![Op::Behind(set.clone())];
            }
            '(' if self.eat("?:") => self.close(),
            '(' => {
                self.groups += 1;
                let n = self.groups;
                let mut b = vec![Op::Save(n * 2)];
                b.extend(self.close());
                b.push(Op::Save(n * 2 + 1));
                b
            }
            '[' => vec![Op::Run(self.set(), 1, 1, true)],
            '\\' => match self.next() {
                'b' => return vec![Op::Word],
                c if c.is_ascii_digit() => vec![Op::Back(c as usize - '0' as usize)],
                c => { let i = self.escape(c); vec![self.one(i)] }
            },
            '.' => vec![self.one(Item::Class('.'))],
            c => vec![self.one(Item::Range(c, c))],
        };
        let (min, max) = match self.peek() {
            Some('*') => (0, usize::MAX), Some('+') => (1, usize::MAX), Some('?') => (0, 1),
            Some('{') if self.s.get(self.i + 1).is_some_and(char::is_ascii_digit) => {
                self.i += 1;
                let min = self.count();
                let max = if self.eat(",") { if self.peek() == Some('}') { usize::MAX } else { self.count() } } else { min };
                (min, max)
            }
            _ => return body,
        };
        self.i += 1;
        let lazy = self.eat("?");
        if let [Op::Run(_, a, b, greedy)] = &mut body[..] { (*a, *b, *greedy) = (min, max, !lazy); return body; }
        assert!(!lazy, "a lazy group is not known here: {}", self.src);
        let mut out: Vec<Op> = std::iter::repeat_n(&body, min).flatten().cloned().collect();
        let len = body.len() as isize;
        if max == usize::MAX { out.push(Op::Split(1, len + 2)); out.extend(body); out.push(Op::Jmp(-len - 1)); }
        else { for left in (1..=(max - min) as isize).rev() { out.push(Op::Split(1, left * (len + 1))); out.extend(body.iter().cloned()); } }
        out
    }
    fn close(&mut self) -> Vec<Op> { let b = self.alternatives(); assert_eq!(self.next(), ')', "{}", self.src); b }
    fn count(&mut self) -> usize { let mut n = 0; while let Some(d) = self.peek().and_then(|c| c.to_digit(10)) { n = n * 10 + d as usize; self.i += 1; } n }
    fn one(&self, i: Item) -> Op { Op::Run(Set { not: false, items: vec![i], fold: self.fold }, 1, 1, true) }
    fn escape(&mut self, c: char) -> Item {
        let c = match c {
            'n' => '\n', 't' => '\t', 'r' => '\r',
            'd' | 'w' | 's' | 'S' => return Item::Class(c),
            'p' => { assert!(self.eat("{L}"), "{}", self.src); return Item::Class('L'); }
            'u' => { let hex: String = (0..4).map(|_| self.next()).collect(); u32::from_str_radix(&hex, 16).ok().and_then(char::from_u32).expect("a character") }
            c if c.is_ascii_alphanumeric() => panic!("\\{c} is not known here: {}", self.src),
            c => c,
        };
        Item::Range(c, c)
    }
    fn set(&mut self) -> Set {
        let not = self.eat("^");
        let mut items = Vec::new();
        while !self.eat("]") {
            let c = self.next();
            let first = if c == '\\' { let e = self.next(); self.escape(e) } else { Item::Range(c, c) };
            if let (Item::Range(a, _), Some('-')) = (&first, self.peek()) {
                if self.s.get(self.i + 1).is_some_and(|c| *c != ']') { self.i += 1; let b = self.next(); items.push(Item::Range(*a, b)); continue; }
            }
            items.push(first);
        }
        Set { not, items, fold: self.fold }
    }
}

impl Pattern {
    pub fn new(src: &str) -> Self { Self::build(src, false) }
    /// The `i` flag, for ASCII letters.
    pub fn any_case(src: &str) -> Self { Self::build(src, true) }
    fn build(src: &str, fold: bool) -> Self {
        let mut p = Parser { s: src.chars().collect(), i: 0, groups: 0, fold, src };
        let ops = p.alternatives();
        assert_eq!(p.i, p.s.len(), "unbalanced pattern: {src}");
        Self { ops, groups: p.groups }
    }
    /// The first match that begins at `from` or later.
    pub fn find(&self, s: &[char], from: usize) -> Option<Found> {
        (from..=s.len()).find_map(|at| {
            let mut slots = vec![None; (self.groups + 1) * 2];
            let end = matches(&self.ops, s, at, &mut slots)?;
            (slots[0], slots[1]) = (Some(at), Some(end));
            Some(Found(slots))
        })
    }
    pub fn test(&self, s: &str) -> bool { self.find(&s.chars().collect::<Vec<_>>(), 0).is_some() }
    pub fn all(&self, s: &[char]) -> Vec<Found> {
        let (mut out, mut from) = (Vec::new(), 0);
        while let Some(f) = (from <= s.len()).then(|| self.find(s, from)).flatten() {
            let (a, b) = f.at(0).expect("a match");
            from = if a == b { b + 1 } else { b };
            out.push(f);
        }
        out
    }
    /// `s.replace(/…/g, …)`.
    pub fn replace(&self, s: &str, with: impl Fn(&Found, &[char]) -> String) -> String {
        let chars: Vec<char> = s.chars().collect();
        let (mut out, mut from) = (String::with_capacity(s.len()), 0);
        for f in self.all(&chars) {
            let (a, b) = f.at(0).expect("a match");
            out.extend(&chars[from..a]);
            out.push_str(&with(&f, &chars));
            from = b;
        }
        out.extend(&chars[from..]);
        out
    }
}
fn matches(ops: &[Op], s: &[char], at: usize, slots: &mut Vec<Option<usize>>) -> Option<usize> {
    let (mut pc, mut i) = (0, at);
    let mut undo: Vec<Undo> = Vec::new();
    let go = |pc: usize, by: isize| (pc as isize + by) as usize;
    loop {
        let Some(op) = ops.get(pc) else { return Some(i) };
        let ok = match op {
            Op::Run(set, min, max, greedy) => {
                let most = if *greedy { *max } else { *min };
                let n = s[i..].iter().take(most).take_while(|c| set.has(**c)).count();
                if n >= *min {
                    if *greedy { if n > *min { undo.push(Undo::Fewer(pc, i + min, i + n)); } } else if max > min { undo.push(Undo::More(pc, i + n, max - min)); }
                    i += n; pc += 1; true
                } else { false }
            }
            Op::Split(a, b) => { undo.push(Undo::Goto(go(pc, *b), i)); pc = go(pc, *a); true }
            Op::Jmp(a) => { pc = go(pc, *a); true }
            Op::Save(n) => { undo.push(Undo::Slot(*n, slots[*n])); slots[*n] = Some(i); pc += 1; true }
            Op::Start => { pc += 1; i == 0 }
            Op::End => { pc += 1; i == s.len() }
            Op::Word => { pc += 1; (i > 0 && word(s[i - 1])) != s.get(i).is_some_and(|c| word(*c)) }
            Op::Behind(set) => { pc += 1; i > 0 && set.has(s[i - 1]) }
            Op::Ahead(want, inner) => { pc += 1; matches(inner, s, i, &mut slots.clone()).is_some() == *want }
            Op::Back(n) => {
                pc += 1;
                let said = slots[n * 2].zip(slots[n * 2 + 1]).map_or(&s[..0], |(a, b)| &s[a..b]);
                let same = s[i..].starts_with(said);
                if same { i += said.len(); }
                same
            }
        };
        if ok { continue; }
        loop {
            match undo.pop()? {
                Undo::Slot(n, was) => slots[n] = was,
                Undo::Goto(to, back) => { (pc, i) = (to, back); break; }
                Undo::Fewer(op, least, had) => {
                    if had - 1 > least { undo.push(Undo::Fewer(op, least, had - 1)); }
                    (pc, i) = (op + 1, had - 1);
                    break;
                }
                Undo::More(op, had, left) => {
                    let Op::Run(set, ..) = &ops[op] else { unreachable!("only a run asks for more") };
                    if !s.get(had).is_some_and(|c| set.has(*c)) { continue; }
                    if left > 1 { undo.push(Undo::More(op, had + 1, left - 1)); }
                    (pc, i) = (op + 1, had + 1);
                    break;
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn patterns_match_as_in_javascript() {
        let get = |p: &str, s: &str| Pattern::new(p).find(&s.chars().collect::<Vec<_>>(), 0).map(|f| f.text(0, &s.chars().collect::<Vec<_>>()));
        for (p, s, want) in [("a|ab", "ab", Some("a")), ("(?:a|ab)$", "ab", Some("ab")), ("(a+)b\\1", "aabaa", Some("aabaa")), ("a[\\s\\S]*?b", "a\nxbb", Some("a\nxb")), ("x{2,3}", "xxxxx", Some("xxx")),
            ("(?:ab){1,2}c", "ababc", Some("ababc")), ("\\bkey\\b", "monkey key", Some("key")), ("(?!foo)[a-z]+", "foo", Some("oo")), ("[^a-c-]+", "a-d", Some("d")), ("(?<=[\"'])x", "yx'x", Some("x")), ("a{", "a{", Some("a{")), ("z", "a", None)] {
            assert_eq!(get(p, s).as_deref(), want, "{p}");
        }
        assert_eq!(Pattern::new("([a-z])([A-Z])").replace("camelCaseName", |f, s| format!("{} {}", f.text(1, s), f.text(2, s))), "camel Case Name");
        assert!(!Pattern::new("^(?:a\\.)*b$").test(&"a.".repeat(100_000)), "a long line is no danger to the stack");
    }
}
