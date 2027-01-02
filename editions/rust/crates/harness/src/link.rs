//! A full https address, in the one form a browser gives it. Rust counterpart of the `new URL(s)` that
//! the Campaign Desk checks an owner's address with; no other scheme and no user name is taken.
//!
//! A host name in other letters than ASCII is written as a browser writes it (punycode) for the scripts
//! `fold` knows; it does not check a name against the rules for mixed scripts.
use crate::fold::fold;

/// The bytes a part of an address may not hold as they are, beside controls and everything past ASCII.
fn escape(s: &str, not: &[u8]) -> String {
    let mut out = String::with_capacity(s.len());
    for b in s.bytes() { if b <= b' ' || b >= 0x7f || not.contains(&b) { out += &format!("%{b:02X}"); } else { out.push(b as char); } }
    out
}
fn unescape(s: &str) -> Option<String> {
    let b = s.as_bytes();
    let (mut out, mut i) = (Vec::new(), 0);
    while i < b.len() {
        match (b[i] == b'%').then(|| s.get(i + 1..i + 3)).flatten().filter(|h| h.bytes().all(|c| c.is_ascii_hexdigit())).and_then(|h| u8::from_str_radix(h, 16).ok()) { Some(n) => { out.push(n); i += 3; } None => { out.push(b[i]); i += 1; } }
    }
    String::from_utf8(out).ok()
}
/// RFC 3492.
fn punycode(label: &str) -> Option<String> {
    let chars: Vec<u32> = label.chars().map(u32::from).collect();
    let mut out: String = label.chars().filter(char::is_ascii).collect();
    let basic = u32::try_from(out.len()).ok()?;
    if basic > 0 { out.push('-'); }
    let digit = |d: u32| char::from(if d < 26 { b'a' + d as u8 } else { b'0' + (d - 26) as u8 });
    let (mut n, mut delta, mut bias, mut done) = (128u32, 0u32, 72u32, basic);
    while (done as usize) < chars.len() {
        let next = chars.iter().copied().filter(|c| *c >= n).min()?;
        delta = delta.checked_add((next - n).checked_mul(done + 1)?)?;
        n = next;
        for &c in &chars {
            if c < n { delta = delta.checked_add(1)?; }
            if c != n { continue; }
            let (mut q, mut k) = (delta, 36);
            loop {
                let t = k.max(bias + 1).min(bias + 26) - bias;
                if q < t { break; }
                out.push(digit(t + (q - t) % (36 - t)));
                q = (q - t) / (36 - t);
                k += 36;
            }
            out.push(digit(q));
            let mut d = if done == basic { delta / 700 } else { delta / 2 };
            d += d / (done + 1);
            let mut k = 0;
            while d > 455 { d /= 35; k += 36; }
            bias = k + 36 * d / (d + 38);
            delta = 0;
            done += 1;
        }
        delta += 1;
        n += 1;
    }
    Some(format!("xn--{out}"))
}
/// One number of an address written in numbers: plain, octal or hexadecimal.
fn number(s: &str) -> Option<u64> {
    let (digits, base) = match s.strip_prefix("0x") { Some(h) => (h, 16), None if s.len() > 1 && s.starts_with('0') => (&s[1..], 8), None => (s, 10) };
    if digits.is_empty() { return Some(0); }
    digits.bytes().all(|b| (b as char).is_digit(base)).then(|| u64::from_str_radix(digits, base).unwrap_or(u64::MAX))
}
fn numbers(host: &str) -> Option<String> {
    let parts: Vec<u64> = host.strip_suffix('.').unwrap_or(host).split('.').map(|p| if p.is_empty() { None } else { number(p) }).collect::<Option<_>>()?;
    let (last, first) = parts.split_last()?;
    if first.len() > 3 || first.iter().any(|p| *p > 255) || *last >= 256u64.pow(4 - first.len() as u32) { return None; }
    let all = first.iter().enumerate().fold(*last, |n, (i, p)| n + p * 256u64.pow(3 - i as u32));
    Some(std::net::Ipv4Addr::from(all as u32).to_string())
}
fn host(raw: &str) -> Option<String> {
    if let Some(six) = raw.strip_prefix('[') { return six.strip_suffix(']')?.parse::<std::net::Ipv6Addr>().ok().map(|a| {
        // A browser never writes the last part of one as an address in numbers.
        match a.to_ipv4_mapped() { Some(v) => { let [a, b, c, d] = v.octets(); format!("[::ffff:{:x}:{:x}]", u16::from_be_bytes([a, b]), u16::from_be_bytes([c, d])) } None => format!("[{a}]") }
    }); }
    let name = fold(&unescape(raw)?).replace(['\u{ad}', '\u{200b}', '\u{2060}', '\u{feff}'], "").replace('。', ".");
    let name = name.split('.').map(|l| if l.is_ascii() { Some(l.to_owned()) } else { punycode(l) }).collect::<Option<Vec<_>>>()?.join(".");
    if name.is_empty() || name.bytes().any(|b| b <= b' ' || b == 0x7f || b"#/:<>?@[\\]^|%".contains(&b)) { return None; }
    let end = name.strip_suffix('.').unwrap_or(&name).rsplit('.').next().unwrap_or("");
    if !end.is_empty() && (end.bytes().all(|b| b.is_ascii_digit()) || end.starts_with("0x") && number(end).is_some()) { return numbers(&name); }
    Some(name)
}
fn with_port(place: &str) -> Option<(&str, Option<u16>)> {
    let (name, port) = match place.rsplit_once(':') { Some((n, p)) if !p.contains(']') => (n, p), _ => (place, "") };
    let port = if port.is_empty() { None } else { Some(port).filter(|p| p.bytes().all(|b| b.is_ascii_digit()))?.trim_start_matches('0').parse::<u16>().ok().or_else(|| port.bytes().all(|b| b == b'0').then_some(0)).map(Some)? };
    Some((name, port))
}
/// `new URL(addr, 'http://site.invalid/').host`, or the address where that is empty or throws: the host
/// a form of a page would send to.
pub(crate) fn form_host(addr: &str) -> String {
    let slash = |c| c == '/' || c == '\\';
    let two = |s: &str| s.chars().take(2).filter(|c| slash(*c)).count() == 2;
    let read = || -> Option<String> {
        let (scheme, rest) = if two(addr) { ("http".into(), addr) } else { let (s, r) = addr.split_once(':')?; (s.to_ascii_lowercase(), r) };
        let usual = match &*scheme { "http" | "ws" => 80, "https" | "wss" => 443, "ftp" => 21, _ => 0 };
        let special = usual > 0 || scheme == "file";
        if scheme == "http" && !two(rest) { return Some("site.invalid".into()); } // a relative address of the page's own scheme
        let rest = if usual > 0 { rest.trim_start_matches(slash) } else if special && two(rest) { &rest[2..] } else { rest.strip_prefix("//").filter(|_| !special)? };
        let authority = &rest[..rest.find(|c| matches!(c, '/' | '?' | '#') || special && c == '\\').unwrap_or(rest.len())];
        if scheme == "file" { return host(authority).filter(|h| h != "localhost"); }
        let (name, port) = with_port(authority.rsplit_once('@').map_or(authority, |(_, p)| p))?;
        let name = if special || name.starts_with('[') { host(name)? } else if name.bytes().any(|b| b <= b' ' || b"<>@[\\]^|:".contains(&b)) { return None } else { escape(name, b"") };
        Some(match port.filter(|p| *p != usual || !special) { Some(p) => format!("{name}:{p}"), None => name })
    };
    read().filter(|h| !h.is_empty()).unwrap_or_else(|| addr.into())
}
/// The address as a browser writes it; nothing when it is not a full https address.
pub(crate) fn https(raw: &str) -> Option<String> {
    let (scheme, rest) = raw.split_once(':')?;
    if !scheme.eq_ignore_ascii_case("https") { return None; }
    let rest = rest.trim_start_matches(['/', '\\']);
    let (authority, tail) = rest.split_at(rest.find(['/', '\\', '?', '#']).unwrap_or(rest.len()));
    let place = match authority.rsplit_once('@') { Some((who, p)) if who.is_empty() || who == ":" => p, Some(_) => return None, None => authority };
    let (name, port) = with_port(place)?;
    let (before, fragment) = match tail.split_once('#') { Some((b, f)) => (b, Some(f)), None => (tail, None) };
    let (path, query) = match before.split_once('?') { Some((p, q)) => (p, Some(q)), None => (before, None) };
    let mut parts: Vec<String> = Vec::new();
    let steps: Vec<&str> = path.split(['/', '\\']).skip(1).collect();
    for (i, p) in steps.iter().enumerate() {
        let last = i + 1 == steps.len();
        match p.to_ascii_lowercase().replace("%2e", ".").as_str() {
            "." => if last { parts.push(String::new()); },
            ".." => { parts.pop(); if last { parts.push(String::new()); } }
            _ => parts.push(escape(p, b"\"#<>?`{}")),
        }
    }
    let port = port.filter(|p| *p != 443).map_or(String::new(), |p| format!(":{p}"));
    let query = query.map_or(String::new(), |q| format!("?{}", escape(q, b"\"#<>'")));
    let fragment = fragment.map_or(String::new(), |f| format!("#{}", escape(f, b"\"<>`")));
    Some(format!("https://{}{port}/{}{query}{fragment}", host(name)?, parts.join("/")))
}

#[cfg(test)]
#[test] fn a_form_names_the_host_it_sends_to() {
    // Each second value is what `new URL(first, 'http://site.invalid/').host || first` answered in Node 22.
    for (raw, want) in [("https://Example.com/a", "example.com"), ("//evil.example:80/x", "evil.example"), ("\\\\evil.example:8080", "evil.example:8080"), ("http:x", "site.invalid"), ("http:/x", "site.invalid"), ("https:x", "x"), ("https://me:pw@a.example:443/", "a.example"), ("mailto:a@b", "mailto:a@b"),
        ("ftp://x:21/", "x"), ("foo://Bar:9/x", "Bar:9"), ("foo:bar", "foo:bar"), ("foo://a b/", "foo://a b/"), ("https://", "https://"), ("https://a b/", "https://a b/"), ("file:///etc", "file:///etc"), ("file://server/x", "server"), ("data:text/html,x", "data:text/html,x"), ("//münchen.de", "xn--mnchen-3ya.de"), ("https://a:99999/", "https://a:99999/"), ("ws://a:80/", "a"), ("http:\\/a.example", "a.example")] { assert_eq!(form_host(raw), want, "{raw}"); }
}
#[cfg(test)]
#[test] fn an_address_is_written_as_a_browser_writes_it() {
    // Each second value is what `new URL(first).href` answered in Node 22.
    for (raw, want) in [
        ("https://example.com", Some("https://example.com/")),
        ("HTTPS://Example.COM/a b?q=é'\"#f`<", Some("https://example.com/a%20b?q=%C3%A9%27%22#f%60%3C")),
        ("https:example.com", Some("https://example.com/")),
        ("https:/example.com/x", Some("https://example.com/x")),
        ("https:\\\\example.com\\a\\..\\b", Some("https://example.com/b")),
        ("https://user@example.com/", None),
        ("https://:p@example.com", None),
        ("https://@example.com/", Some("https://example.com/")),
        ("https://:@example.com/", Some("https://example.com/")),
        ("https://example.com:443/", Some("https://example.com/")),
        ("https://example.com:8443/x", Some("https://example.com:8443/x")),
        ("https://example.com:/", Some("https://example.com/")),
        ("https://example.com:99999/", None),
        ("https://example.com:0/", Some("https://example.com:0/")),
        ("https://example.com:00080/", Some("https://example.com:80/")),
        ("https://example.com:8a/", None),
        ("https:///", None),
        ("https://", None),
        ("https://münchen.de/straße", Some("https://xn--mnchen-3ya.de/stra%C3%9Fe")),
        ("https://例え.テスト/日本", Some("https://xn--r8jz45g.xn--zckzah/%E6%97%A5%E6%9C%AC")),
        ("https://exa mple.com/", None),
        ("https://exa%20mple.com/", None),
        ("https://%65xample.com/", Some("https://example.com/")),
        ("https://1.2.3.4/", Some("https://1.2.3.4/")),
        ("https://1.2.3/", Some("https://1.2.0.3/")),
        ("https://0x7f.1/", Some("https://127.0.0.1/")),
        ("https://256.1.1.1/", None),
        ("https://1.2.3.4.5/", None),
        ("https://010.1.1.1/", Some("https://8.1.1.1/")),
        ("https://a.1/", None),
        ("https://a.0x1g/", Some("https://a.0x1g/")),
        ("https://[::1]/x", Some("https://[::1]/x")),
        ("https://[2001:DB8:0:0:0:0:0:1]:9/", Some("https://[2001:db8::1]:9/")),
        ("https://[::ffff:1.2.3.4]/", Some("https://[::ffff:102:304]/")),
        ("https://[::1", None),
        ("https://example.com/a/./b/../c/", Some("https://example.com/a/c/")),
        ("https://example.com/a/..", Some("https://example.com/")),
        ("https://example.com/.", Some("https://example.com/")),
        ("https://example.com/%2e%2E/x", Some("https://example.com/x")),
        ("https://example.com/a{b}^|`c", Some("https://example.com/a%7Bb%7D^|%60c")),
        ("https://example.com?x", Some("https://example.com/?x")),
        ("https://example.com#x", Some("https://example.com/#x")),
        ("https://example.com/?", Some("https://example.com/?")),
        ("https://example.com/#", Some("https://example.com/#")),
        ("https://example.com./", Some("https://example.com./")),
        ("https://ex_ample.com/", Some("https://ex_ample.com/")),
        ("https://a..b/", Some("https://a..b/")),
        ("https://ＡＢＣ.com/", Some("https://abc.com/")),
        ("http://example.com", None),
        ("ftp://x", None),
        ("example.com", None),
        ("mailto:x@y", None),
        ("https://a|b.com", None),
        ("https://x.com/%zz%41", Some("https://x.com/%zz%41")),
        ("https://x.com/a//b", Some("https://x.com/a//b")),
        ("https://bücher.example/?ü#ü", Some("https://xn--bcher-kva.example/?%C3%BC#%C3%BC")),
        ("https://1/", Some("https://0.0.0.1/")),
        ("https://a.b.c.123", None),
        ("https://x.com/a?b?c#d#e", Some("https://x.com/a?b?c#d#e")),
    ] { assert_eq!(https(raw).as_deref(), want, "{raw}"); }
}
