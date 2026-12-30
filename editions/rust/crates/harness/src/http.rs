//! One request over HTTP/1.1, as `fetch` makes it for `src/harness/providers.js` and `models.js`: no
//! redirect is followed, no proxy is used, and the whole exchange has one time limit. A connection
//! carries one request. Plain HTTP and TLS share this code; certificates are checked by the system.
use crate::providers::Stop;
use rustls::pki_types::ServerName;
use rustls::{ClientConfig, ClientConnection, StreamOwned};
use rustls_platform_verifier::BuilderVerifierExt;
use std::io::{ErrorKind, Read, Write};
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr, TcpStream, ToSocketAddrs};
use std::sync::{Arc, LazyLock};
use std::time::{Duration, Instant};

/// How often a wait looks whether it was stopped.
const LOOK: Duration = Duration::from_millis(50);
/// The limits `fetch` has of its own: to connect, for the first line of an answer, and between two parts of it.
const CONNECT: Duration = Duration::from_secs(10);
const QUIET: Duration = Duration::from_secs(300);
const MAX_HEAD: usize = 16 * 1024;

pub(crate) struct Ask<'a> { pub url: &'a str, pub method: &'a str, /** Name and value, in Latin-1. */ pub headers: &'a [(&'a str, Vec<u8>)], pub body: Option<&'a str>, pub timeout: Duration }
/// Why no answer, or no whole answer, was had. A failure carries a short code for the connection log.
#[derive(Debug, PartialEq, Eq)]
pub(crate) enum Miss { Stopped, Late, Failed(&'static str), /** The answer is larger than was allowed. */ Large }

/// The parts of an address that `providers::endpoint_url` has read and written.
pub(crate) struct Place<'a> { pub tls: bool, /** The name or number alone. */ pub name: &'a str, pub port: u16, /** With the port, unless it is the usual one. */ pub host: &'a str, pub path: &'a str }
pub(crate) fn place(url: &str) -> Option<Place<'_>> {
    let (scheme, rest) = url.split_once("://")?;
    let tls = match scheme { "http" => false, "https" => true, _ => return None };
    let cut = rest.find(['/', '?', '#']).unwrap_or(rest.len());
    let (host, path) = rest.split_at(cut);
    let (name, port) = match host.rsplit_once(':') { Some((n, p)) if !p.contains(']') => (n, p.parse().ok()?), _ => (host, if tls { 443 } else { 80 }) };
    Some(Place { tls, name: name.trim_start_matches('[').trim_end_matches(']'), port, host, path: if path.is_empty() { "/" } else { path } })
}
/// `new URL(url).origin`.
pub(crate) fn origin(url: &str) -> &str { let from = url.find("://").map_or(0, |i| i + 3); &url[..url[from..].find('/').map_or(url.len(), |i| from + i)] }

static TLS: LazyLock<Option<Arc<ClientConfig>>> = LazyLock::new(|| {
    let mut c = ClientConfig::builder_with_provider(Arc::new(rustls::crypto::aws_lc_rs::default_provider())).with_safe_default_protocol_versions().ok()?.with_platform_verifier().ok()?.with_no_client_auth();
    c.alpn_protocols = vec![b"http/1.1".to_vec()];
    Some(Arc::new(c))
});

enum Line { Plain(TcpStream), Tls(Box<StreamOwned<ClientConnection, TcpStream>>) }
impl Read for Line { fn read(&mut self, b: &mut [u8]) -> std::io::Result<usize> { match self { Line::Plain(s) => s.read(b), Line::Tls(s) => s.read(b) } } }
impl Write for Line {
    fn write(&mut self, b: &[u8]) -> std::io::Result<usize> { match self { Line::Plain(s) => s.write(b), Line::Tls(s) => s.write(b) } }
    fn flush(&mut self) -> std::io::Result<()> { match self { Line::Plain(s) => s.flush(), Line::Tls(s) => s.flush() } }
}
/// The clock and the stop of one exchange.
struct Watch<'a> { stop: &'a Stop, end: Instant }
impl Watch<'_> {
    fn check(&self) -> Result<Duration, Miss> {
        if self.stop.stopped() { return Err(Miss::Stopped); }
        self.end.checked_duration_since(Instant::now()).filter(|d| !d.is_zero()).ok_or(Miss::Late)
    }
    /// Does one read or write, again and again while it has to wait.
    fn wait<T>(&self, quiet: &'static str, mut f: impl FnMut() -> std::io::Result<T>) -> Result<T, Miss> {
        let from = Instant::now();
        loop {
            self.check()?;
            match f() {
                Ok(v) => return Ok(v),
                Err(e) if matches!(e.kind(), ErrorKind::WouldBlock | ErrorKind::TimedOut | ErrorKind::Interrupted) => if from.elapsed() > QUIET { return Err(Miss::Failed(quiet)); },
                Err(e) => return Err(Miss::Failed(code(&e))),
            }
        }
    }
}
fn code(e: &std::io::Error) -> &'static str {
    match e.kind() {
        ErrorKind::ConnectionRefused => "ECONNREFUSED", ErrorKind::ConnectionReset => "ECONNRESET", ErrorKind::BrokenPipe => "EPIPE", ErrorKind::HostUnreachable => "EHOSTUNREACH", ErrorKind::NetworkUnreachable => "ENETUNREACH",
        ErrorKind::InvalidData => "ERR_TLS", ErrorKind::UnexpectedEof => "UND_ERR_SOCKET", _ => "ERROR",
    }
}
fn connect(p: &Place<'_>, w: &Watch<'_>) -> Result<Line, Miss> {
    // "localhost" is this computer whatever a name server says.
    let to: Vec<SocketAddr> = if p.name == "localhost" { vec![(IpAddr::V4(Ipv4Addr::LOCALHOST), p.port).into(), (IpAddr::V6(Ipv6Addr::LOCALHOST), p.port).into()] }
        else { (p.name, p.port).to_socket_addrs().map_err(|_| Miss::Failed("ENOTFOUND"))?.collect() };
    let mut last = Miss::Failed("ENOTFOUND");
    for a in to {
        let left = w.check()?;
        match TcpStream::connect_timeout(&a, left.min(CONNECT)) {
            Ok(s) => {
                s.set_read_timeout(Some(LOOK)).and_then(|()| s.set_write_timeout(Some(LOOK))).and_then(|()| s.set_nodelay(true)).map_err(|e| Miss::Failed(code(&e)))?;
                w.check()?; // a task stopped while this waited is not sent
                if !p.tls { return Ok(Line::Plain(s)); }
                let (Some(config), Ok(name)) = (TLS.clone(), ServerName::try_from(p.name.to_owned())) else { return Err(Miss::Failed("ERR_TLS")) };
                return ClientConnection::new(config, name).map(|c| Line::Tls(Box::new(StreamOwned::new(c, s)))).map_err(|_| Miss::Failed("ERR_TLS"));
            }
            Err(e) if e.kind() == ErrorKind::TimedOut => last = if left > CONNECT { Miss::Failed("UND_ERR_CONNECT_TIMEOUT") } else { Miss::Late },
            Err(e) => last = Miss::Failed(code(&e)),
        }
    }
    Err(last)
}

/// How the end of an answer is known.
enum Body { Length(u64), Chunks, Close }
pub(crate) struct Answer<'a> { pub status: u16, /** The length it said it has. */ pub length: Option<i64>, body: Body, line: Line, ahead: Vec<u8>, watch: Watch<'a> }

/// Sends the request and reads the answer's first lines.
pub(crate) fn send<'s>(a: &Ask<'_>, stop: &'s Stop) -> Result<Answer<'s>, Miss> {
    let watch = Watch { stop, end: Instant::now() + a.timeout };
    watch.check()?;
    let p = place(a.url).ok_or(Miss::Failed("ERR_INVALID_URL"))?;
    let mut out = format!("{} {} HTTP/1.1\r\nhost: {}\r\nconnection: close\r\naccept: */*\r\naccept-encoding: identity\r\nuser-agent: liminal-os\r\n", a.method, p.path, p.host).into_bytes();
    for (name, value) in a.headers { out.extend(name.bytes().chain(*b": ").chain(value.iter().copied()).chain(*b"\r\n")); }
    if let Some(b) = a.body { out.extend(format!("content-length: {}\r\n", b.len()).bytes()); }
    out.extend(b"\r\n");
    out.extend(a.body.unwrap_or("").bytes());
    let mut line = connect(&p, &watch)?;
    let mut sent = 0;
    while sent < out.len() {
        match watch.wait("UND_ERR_HEADERS_TIMEOUT", || line.write(&out[sent..])) {
            Ok(0) | Err(Miss::Failed("EPIPE" | "ECONNRESET")) => break, // it may have answered before it closed
            Ok(n) => sent += n,
            Err(e) => return Err(e),
        }
    }
    if sent == out.len() { watch.wait("UND_ERR_HEADERS_TIMEOUT", || line.flush())?; }
    let mut held = Vec::new();
    loop {
        let end = loop {
            // A greeting from another protocol (an SSH banner, say) is a parse failure
            // in Node's fetch, even if the peer stays open. A valid HTTP prefix can
            // span several reads.
            if !b"HTTP/".starts_with(&held) && !held.starts_with(b"HTTP/") { return Err(Miss::Failed("ERROR")); }
            if let Some(i) = held.windows(4).position(|w| w == b"\r\n\r\n") { break i; }
            if held.len() > MAX_HEAD { return Err(Miss::Failed("UND_ERR_HEADERS_OVERFLOW")); }
            if more(&mut line, &mut held, &watch, "UND_ERR_HEADERS_TIMEOUT")? == 0 { return Err(Miss::Failed(if held.is_empty() { "UND_ERR_SOCKET" } else { "HPE_INVALID_EOF_STATE" })); }
        };
        let head: Vec<u8> = held.drain(..end + 4).collect();
        let (status, body, length) = first_lines(&head[..end]).ok_or(Miss::Failed("ERROR"))?;
        if matches!(status, 100 | 101) { return Err(Miss::Failed("UND_ERR_SOCKET")); } // answers to what was never asked
        if status < 200 { continue; }
        return Ok(Answer { status, length, body, line, ahead: held, watch });
    }
}
fn more(line: &mut Line, held: &mut Vec<u8>, w: &Watch<'_>, quiet: &'static str) -> Result<usize, Miss> {
    let mut part = [0; 16 * 1024];
    let n = w.wait(quiet, || line.read(&mut part))?;
    held.extend(&part[..n]);
    Ok(n)
}
/// The status, how the body ends, and the length the answer said. Nothing when it is not HTTP.
fn first_lines(head: &[u8]) -> Option<(u16, Body, Option<i64>)> {
    let text: String = head.iter().map(|b| *b as char).collect();
    let mut lines = text.split("\r\n");
    let first = lines.next()?.strip_prefix("HTTP/1.").filter(|l| l.starts_with(['0', '1']))?.get(1..)?.strip_prefix(' ')?;
    let status = first.split(' ').next().filter(|s| s.len() == 3)?.parse().ok().filter(|s| *s >= 100)?;
    let (mut length, mut chunks) = (None, false);
    for l in lines {
        let (name, value) = l.split_once(':')?;
        if name.is_empty() || !name.bytes().all(|b| b.is_ascii_alphanumeric() || b"!#$%&'*+-.^_`|~".contains(&b)) { return None; }
        let value = value.trim_matches([' ', '\t']);
        if name.eq_ignore_ascii_case("content-length") {
            if length.is_some() || value.is_empty() || !value.bytes().all(|b| b.is_ascii_digit()) { return None; }
            length = Some(value.parse::<u64>().ok()?);
        }
        if name.eq_ignore_ascii_case("transfer-encoding") { chunks = value.rsplit(',').next().is_some_and(|v| v.trim_matches([' ', '\t']).eq_ignore_ascii_case("chunked")); }
    }
    if chunks && length.is_some() { return None; }
    let body = if matches!(status, 204 | 304) { Body::Length(0) } else if chunks { Body::Chunks } else { length.map_or(Body::Close, Body::Length) };
    Some((status, body, length.and_then(|n| i64::try_from(n).ok())))
}
impl Answer<'_> {
    pub fn ok(&self) -> bool { (200..300).contains(&self.status) }
    fn more(&mut self) -> Result<usize, Miss> { more(&mut self.line, &mut self.ahead, &self.watch, "UND_ERR_BODY_TIMEOUT") }
    /// The whole body. One that ends early, or runs on past `max` bytes, is refused.
    pub fn read(mut self, max: usize) -> Result<Vec<u8>, Miss> {
        const CUT: Miss = Miss::Failed("UND_ERR_SOCKET");
        match self.body {
            Body::Length(n) => {
                while (self.ahead.len() as u64) < n {
                    if self.ahead.len() > max { return Err(Miss::Large); }
                    if self.more()? == 0 { return Err(CUT); }
                }
                self.ahead.truncate(usize::try_from(n).map_err(|_| Miss::Large)?);
            }
            Body::Close => while self.more()? > 0 { if self.ahead.len() > max { return Err(Miss::Large); } },
            Body::Chunks => {
                let mut out = Vec::new();
                loop {
                    let line = self.line_of()?;
                    let size = line.split(';').next().map(|s| s.trim_end_matches([' ', '\t'])).filter(|s| !s.is_empty() && s.len() < 16 && s.bytes().all(|b| b.is_ascii_hexdigit())).and_then(|s| usize::from_str_radix(s, 16).ok()).ok_or(CUT)?;
                    if size == 0 { while !self.line_of()?.is_empty() {} return Ok(out); }
                    let whole = size.checked_add(2).ok_or(CUT)?;
                    while self.ahead.len() < whole {
                        if out.len() + self.ahead.len() > max + 2 { return Err(Miss::Large); }
                        if self.more()? == 0 { return Err(CUT); }
                    }
                    if self.ahead[size..whole] != *b"\r\n" { return Err(CUT); }
                    out.extend(self.ahead.drain(..whole).take(size));
                    if out.len() > max { return Err(Miss::Large); }
                }
            }
        }
        if self.ahead.len() > max { return Err(Miss::Large); }
        Ok(self.ahead)
    }
    fn line_of(&mut self) -> Result<String, Miss> {
        loop {
            if let Some(i) = self.ahead.windows(2).position(|w| w == b"\r\n") { let l: Vec<u8> = self.ahead.drain(..i + 2).collect(); return Ok(l[..i].iter().map(|b| *b as char).collect()); }
            if self.ahead.len() > MAX_HEAD || self.more()? == 0 { return Err(Miss::Failed("UND_ERR_SOCKET")); }
        }
    }
}
