//! What a window that draws a page of a site may ask for and is handed, ported from
//! src/desktop/site-preview.js. A page is untrusted: every request is refused unless it is for the picture
//! being drawn, named by a random token that lives for that picture only, and the only files it is handed are
//! the ones `site_files::resolve` finds inside the site's folder, each with a policy that names the same token.
//! The window itself is not here: this edition has no web view. Whoever brings one keeps scripts, the network,
//! permissions, downloads and navigation off as the original does, looks up no names, and draws a flat picture
//! once more before calling it blank.
use crate::site_files::{self, LIMITS};
use crate::web_studio::{Draw, VIEWPORTS};
use liminal_base::{fail, ids, Res};
use std::path::PathBuf;

pub const SCHEME: &str = "liminal-site";
/// Between the end of loading and the picture, and the longest a picture may take.
pub const SETTLE_MS: u64 = 250;
pub const TIMEOUT_MS: u64 = 10_000;
pub const PNG_MAX: usize = 4 * 1024 * 1024;
pub const SLOW: &str = "The page took too long to draw and was stopped.";
pub const CLOSED: &str = "The preview was closed before the page was drawn. Ask for the picture again.";
pub const UNLOADED: &str = "The page could not be loaded, so there is no picture of it. Check the page and try again.";
pub const TOO_LARGE: &str = "The picture is too large to keep.";

/// One picture while it is drawn.
#[derive(Debug)]
pub struct Showing { pub url: String, pub width: i64, pub height: i64, pub served: i64, pub blocked: i64, token: String, workspace: PathBuf, folder: String }
/// An answer to the window. It also carries `x-content-type-options: nosniff` and `cache-control: no-store`.
#[derive(Debug)]
pub struct Reply { pub status: u16, pub kind: Option<&'static str>, pub policy: String, pub body: Option<Vec<u8>> }

/// The content policy of every answer; without a picture being drawn, nothing at all is allowed.
pub fn policy(token: Option<&str>) -> String {
    match token {
        Some(t) => format!("default-src 'none'; img-src {SCHEME}://{t} data:; style-src {SCHEME}://{t} 'unsafe-inline'; font-src {SCHEME}://{t}; media-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'"),
        None => "default-src 'none'; form-action 'none'; base-uri 'none'".into(),
    }
}
/// One colour everywhere, of four bytes a pixel: nothing was drawn, or the page really is one flat colour.
pub fn flat(pixels: &[u8]) -> bool { pixels.len() < 4 || pixels.chunks(4).skip(1).all(|p| p.len() < 3 || p[..3] == pixels[..3]) }

fn path_of(rel: &str) -> String {
    let plain = |b: u8| b.is_ascii_alphanumeric() || b"-_.!~*'()/".contains(&b);
    rel.bytes().fold("/".to_owned(), |mut out, b| { if plain(b) { out.push(b as char) } else { out += &format!("%{b:02X}") } out })
}
/// The host and the path of an address of the preview's own scheme, with `.` and `..` taken out as a browser does.
fn parts(url: &str) -> Option<(String, String)> {
    let url: String = url.trim_matches(|c: char| c <= ' ').chars().filter(|c| !matches!(c, '\t' | '\n' | '\r')).collect();
    let (scheme, rest) = url.split_once("://")?;
    if !scheme.eq_ignore_ascii_case(SCHEME) { return None; }
    let rest = &rest[..rest.find(['?', '#']).unwrap_or(rest.len())];
    let (host, path) = rest.split_at(rest.find('/').unwrap_or(rest.len()));
    let mut out: Vec<&str> = Vec::new();
    let steps: Vec<&str> = path.split('/').skip(1).collect();
    for (i, step) in steps.iter().enumerate() {
        let last = i + 1 == steps.len();
        match step.to_ascii_lowercase().replace("%2e", ".").as_str() { "." => if last { out.push("") }, ".." => { out.pop(); if last { out.push("") } } _ => out.push(step) }
    }
    Some((host.rsplit('@').next().unwrap_or("").into(), if path.is_empty() { String::new() } else { format!("/{}", out.join("/")) }))
}

impl Showing {
    /// Refuses a width no page is drawn at and a page that is not one of this site, before any window is made.
    pub fn new(d: &Draw<'_>) -> Res<Self> {
        let Some((width, height)) = VIEWPORTS.iter().find(|v| v.0 == d.width).copied() else { fail!("A page is drawn 375, 768 or 1280 pixels wide. Choose one of those widths.") };
        let file = site_files::resolve(d.workspace, d.folder, &path_of(d.page), &LIMITS).filter(|f| { let n = f.rel.to_ascii_lowercase(); n.ends_with(".html") || n.ends_with(".htm") });
        let Some(file) = file else { fail!("That is not a page of this site. Choose one of the pages the site lists.") };
        let token = ids::hex(16);
        Ok(Self { url: format!("{SCHEME}://{token}{}", path_of(&file.rel)), width, height, served: 0, blocked: 0, token, workspace: d.workspace.into(), folder: d.folder.into() })
    }
    /// Asked for every request of the window, whatever its scheme. A refused one is counted.
    pub fn allows(&mut self, url: &str) -> bool {
        let mine = url.strip_prefix(SCHEME).and_then(|r| r.strip_prefix("://")).and_then(|r| r.strip_prefix(&self.token)).is_some_and(|r| r.starts_with('/'));
        if !mine { self.blocked += 1; }
        mine
    }
    /// A navigation, a redirect or a new window: never followed, and counted.
    pub fn stay(&mut self) { self.blocked += 1; }
    /// Serves one file of the site being drawn. Anything else is a file that is not there.
    pub fn answer(&mut self, method: &str, url: &str) -> Reply {
        let policy = policy(Some(&self.token));
        let file = parts(url).filter(|(host, _)| method == "GET" && *host == self.token).and_then(|(_, path)| site_files::resolve(&self.workspace, &self.folder, &path, &LIMITS));
        match file.and_then(|f| Some((f.kind, site_files::read(&f.abs, LIMITS.file).ok()?))) {
            Some((kind, body)) => { self.served += 1; Reply { status: 200, kind: Some(kind), policy, body: Some(body) } }
            None => Reply { status: 404, kind: None, policy, body: None },
        }
    }
}
