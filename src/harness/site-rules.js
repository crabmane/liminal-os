'use strict';
// Static checks of one HTML page for the Web Studio: named rules about accessibility, about what
// a search engine reads, and about what the page would load or run. Pure functions: no files, no
// network, no other module of the project.
//
// The app has no HTML parser at runtime, so the page is read by a small tokenizer of its own. It
// splits a page into tags, text and comments the way a browser does, and it does not build the
// tree a browser builds: one tag is "inside" another when it sits between that one's start and
// end tags.
// - Page content, file names and addresses are untrusted. Every loop only moves forward and no
//   pattern can back up over the input, so a hostile page costs time in proportion to its size.
// - What a finding quotes from the page is cut short and has its control characters replaced.
// - A finding says what the markup has. SAYS is the most the whole report may claim.
// - Inline SVG and MathML, and what a noscript element holds, are read like the rest of the page.
//   A browser reads those by other rules, so a page built to hide a tag there can hide it.

const RULES_VERSION = 1;
const MAX_BYTES = 512 * 1024;
const MAX_FINDINGS = 200;
const QUOTE = 80;
const ADDRESS = 120;
const SAYS = 'These are named static rules. A page that passes them is not thereby accessible, and nothing here measures contrast, keyboard use, screen readers, speed or search ranking.';

const group = (name, rows) => rows.map(([id, title]) => Object.freeze({ id, group: name, title }));
const RULES = Object.freeze([
  ...group('accessibility', [
    ['html-lang', 'The page names its language'],
    ['img-alt', 'Images have an alt attribute'],
    ['control-label', 'Form fields have a name'],
    ['button-name', 'Buttons have a name'],
    ['link-name', 'Links have a name'],
    ['one-h1', 'One main heading'],
    ['heading-order', 'No heading level is skipped'],
    ['duplicate-id', 'No id is used twice'],
    ['aria-reference', 'Every id a label or ARIA attribute names exists'],
    ['tabindex-positive', 'No tabindex above 0'],
    ['viewport-zoom', 'The viewport line allows zoom'],
    ['iframe-title', 'Frames have a title'],
    ['table-headers', 'Tables have header cells'],
    ['main-landmark', 'One main part'],
  ]),
  ...group('seo', [
    ['title', 'One page title'],
    ['title-length', 'A title of at most 60 characters'],
    ['meta-description', 'One page description'],
    ['meta-description-length', 'A description of at most 160 characters'],
    ['canonical', 'At most one canonical address, given in full'],
    ['robots-noindex', 'Search engines may list the page'],
    ['open-graph', 'A title and a description for shared links'],
    ['local-links', 'Local addresses point at files of the site'],
    ['fragment-target', 'Links into the page have a target'],
    ['json-ld', 'Structured data parses'],
    ['img-size', 'Images give their width and height'],
  ]),
  ...group('safety', [
    ['external-resource', 'Nothing loads from outside the site'],
    ['script', 'No scripts'],
    ['form-action', 'Forms send to the site itself'],
    ['meta-refresh', 'No automatic move to another address'],
  ]),
]);
const ORDER = new Map(RULES.map((r, k) => [r.id, k]));

// ---- the tokenizer ----

const RAW = new Set(['script', 'style', 'xmp', 'iframe', 'noembed', 'noframes']); // text as written
const RCDATA = new Set(['title', 'textarea']); // text, with character references
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
// The names past the first six are here because they spell a tab, a line break, a colon or a
// slash: without them "java&Tab;script&colon;" and "&sol;&sol;host" would read as harmless text.
const NAMED = Object.freeze({ amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'', nbsp: '\u00a0', Tab: '\t', NewLine: '\n', colon: ':', sol: '/', bsol: '\\' });
const SPACE = (c) => c === 32 || c === 9 || c === 10 || c === 12 || c === 13;
const LETTER = (c) => (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
// Only A to Z change, as in a browser: toLowerCase() alone would also turn the Kelvin sign into k.
const lower = (s) => (/[^\x00-\x7f]/.test(s) ? s.replace(/[A-Z]/g, (c) => c.toLowerCase()) : s.toLowerCase());

// Character references: the named ones above and every numeric one, with or without its ";".
function decode(s) {
  let amp = s.indexOf('&');
  if (amp < 0) return s;
  const out = [];
  let done = 0;
  while (amp >= 0) {
    let j = amp + 1, char = null;
    if (s.charCodeAt(j) === 35) {
      const hex = (s.charCodeAt(j + 1) | 32) === 120;
      j += hex ? 2 : 1;
      let code = 0, digits = 0;
      for (; j < s.length; j++, digits++) {
        const c = s.charCodeAt(j);
        const d = c >= 48 && c <= 57 ? c - 48 : hex && (c | 32) >= 97 && (c | 32) <= 102 ? (c | 32) - 87 : -1;
        if (d < 0) break;
        if (code <= 0x10ffff) code = code * (hex ? 16 : 10) + d;
      }
      if (digits) {
        if (s.charCodeAt(j) === 59) j++;
        char = code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff) ? '\ufffd' : String.fromCodePoint(code);
      }
    } else {
      while (j < amp + 9 && LETTER(s.charCodeAt(j))) j++;
      const name = s.slice(amp + 1, j);
      if (s.charCodeAt(j) === 59 && Object.hasOwn(NAMED, name)) { char = NAMED[name]; j++; }
    }
    if (char === null) { amp = s.indexOf('&', amp + 1); continue; } // not a reference: the "&" stays as it is
    out.push(s.slice(done, amp), char);
    done = j;
    amp = s.indexOf('&', j);
  }
  out.push(s.slice(done));
  return out.join('');
}

// A search that is asked for later and later places, and never looks at the same text twice.
const finder = (text, mark) => { let last = -2; return (at) => (last === -1 || last >= at ? last : (last = text.indexOf(mark, at))); };

// Tokens, and for each one where it starts and ends in the page.
function scan(html) {
  const tokens = [], from = [], to = [];
  const n = html.length;
  const ends = finder(html, '-->'), endsBang = finder(html, '--!>');
  let line = 1, counted = 0;
  const lineAt = (at) => { for (; counted < at; counted++) if (html.charCodeAt(counted) === 10) line++; return line; };
  const put = (token, a, b) => { token.line = lineAt(a); tokens.push(token); from.push(a); to.push(b); };
  const text = (a, b, raw) => { if (b > a) put({ type: 'text', text: raw ? html.slice(a, b) : decode(html.slice(a, b)) }, a, b); };
  const comment = (lt, a, b, next) => { put({ type: 'comment', text: html.slice(a, b) }, lt, next); return next; };
  // Markup a browser treats as a comment: everything up to the next ">".
  const bogus = (lt, a) => { const gt = html.indexOf('>', a); return gt < 0 ? comment(lt, a, n, n) : comment(lt, a, gt, gt + 1); };

  function tag(lt, at, end) {
    let j = at;
    for (; j < n; j++) { const c = html.charCodeAt(j); if (SPACE(c) || c === 47 || c === 62) break; }
    const name = lower(html.slice(at, j));
    const attrs = {};
    let selfClosing = false;
    for (;;) {
      for (; j < n; j++) { const c = html.charCodeAt(j); if (c === 47) selfClosing = html.charCodeAt(j + 1) === 62; else if (!SPACE(c)) break; }
      if (j >= n) break;
      if (html.charCodeAt(j) === 62) { j++; break; }
      const a = j++; // a first "=" belongs to the name
      for (; j < n; j++) { const c = html.charCodeAt(j); if (SPACE(c) || c === 47 || c === 62 || c === 61) break; }
      const key = lower(html.slice(a, j));
      while (j < n && SPACE(html.charCodeAt(j))) j++;
      let value = '';
      if (html.charCodeAt(j) === 61) {
        j++;
        while (j < n && SPACE(html.charCodeAt(j))) j++;
        const q = html.charCodeAt(j);
        if (q === 34 || q === 39) {
          const close = html.indexOf(html[j], j + 1);
          value = html.slice(j + 1, close < 0 ? n : close);
          j = close < 0 ? n : close + 1;
        } else {
          const b = j;
          for (; j < n; j++) { const c = html.charCodeAt(j); if (SPACE(c) || c === 62) break; }
          value = html.slice(b, j);
        }
      }
      // defineProperty, so that an attribute named __proto__ is one more attribute.
      if (!end && !Object.hasOwn(attrs, key)) Object.defineProperty(attrs, key, { value: decode(value), enumerable: true, writable: true, configurable: true });
    }
    put(end ? { type: 'end', name } : { type: 'start', name, attrs, selfClosing }, lt, j);
    if (end || !(RAW.has(name) || RCDATA.has(name))) return j;
    // Everything up to this element's own end tag is its text, whatever it looks like.
    let e = j;
    for (;;) {
      e = html.indexOf('</', e);
      if (e < 0) { e = n; break; }
      const after = e + 2 + name.length, c = html.charCodeAt(after);
      if (lower(html.slice(e + 2, after)) === name && (after >= n || SPACE(c) || c === 47 || c === 62)) break;
      e += 2;
    }
    text(j, e, RAW.has(name));
    return e;
  }

  let i = 0, loose = 0; // loose: where the text not yet put out starts
  while (i < n) {
    const lt = html.indexOf('<', i);
    if (lt < 0) break;
    const c = html.charCodeAt(lt + 1), d = html.charCodeAt(lt + 2);
    const markup = LETTER(c) || c === 33 || c === 63 || (c === 47 && lt + 2 < n);
    if (!markup) { i = lt + 1; continue; } // a "<" by itself is text
    text(loose, lt, false);
    if (LETTER(c)) i = tag(lt, lt + 1, false);
    else if (c === 47) i = LETTER(d) ? tag(lt, lt + 2, true) : d === 62 ? lt + 3 : bogus(lt, lt + 2);
    else if (c === 63) i = bogus(lt, lt + 1);
    else if (html.startsWith('--', lt + 2)) {
      const a = lt + 4;
      const e1 = ends(a), e2 = endsBang(a);
      if (html.charCodeAt(a) === 62) i = comment(lt, a, a, a + 1);
      else if (html.startsWith('->', a)) i = comment(lt, a, a, a + 2);
      else if (e1 < 0 && e2 < 0) i = comment(lt, a, n, n);
      else if (e2 < 0 || (e1 >= 0 && e1 < e2)) i = comment(lt, a, e1, e1 + 3);
      else i = comment(lt, a, e2, e2 + 4);
    } else if (html.slice(lt + 2, lt + 9).toLowerCase() === 'doctype') {
      const gt = html.indexOf('>', lt + 9);
      put({ type: 'doctype', text: html.slice(lt + 9, gt < 0 ? n : gt).trim() }, lt, gt < 0 ? n : gt + 1);
      i = gt < 0 ? n : gt + 1;
    } else i = bogus(lt, lt + 2);
    loose = i;
  }
  text(loose, n, false);
  return { tokens, from, to };
}

const tokenize = (html) => scan(typeof html === 'string' ? html : '').tokens;

// ---- what the rules read ----

const UNSAFE = /[\x00-\x1f\x7f-\x9f\u200e\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g; // control characters, and the ones that reorder text
// Text from the page, fit to stand in a sentence: cut, and with nothing that moves the cursor.
function plain(s, max) {
  const t = s.slice(0, max * 2).replace(UNSAFE, ' ');
  if (t.length <= max) return t;
  const high = t.charCodeAt(max - 2);
  return t.slice(0, high >= 0xd800 && high <= 0xdbff ? max - 2 : max - 1) + '…';
}

// The longest start of the page that fits MAX_BYTES as UTF-8, without cutting a character in two.
function firstBytes(html) {
  if (html.length * 3 <= MAX_BYTES) return html;
  let bytes = 0, i = 0;
  while (i < html.length) {
    const c = html.charCodeAt(i), next = html.charCodeAt(i + 1);
    const pair = c >= 0xd800 && c <= 0xdbff && next >= 0xdc00 && next <= 0xdfff;
    const size = pair ? 4 : c < 0x80 ? 1 : c < 0x800 ? 2 : 3;
    if (bytes + size > MAX_BYTES) break;
    bytes += size;
    i += pair ? 2 : 1;
  }
  return i < html.length ? html.slice(0, i) : html;
}

// An address as a browser takes it: tabs and line breaks dropped, spaces and control characters
// around it trimmed.
function tidy(value) {
  const s = value.replace(/[\t\n\r]/g, '');
  let a = 0, b = s.length;
  while (a < b && s.charCodeAt(a) <= 32) a++;
  while (b > a && s.charCodeAt(b - 1) <= 32) b--;
  return s.slice(a, b);
}
const SCHEME = /^[a-z][a-z0-9+.-]*:/i;
const OTHER_HOST = /^[\\/]{2}/; // a browser reads a backslash here as a slash
const outside = (addr) => /^https?:/i.test(addr) || OTHER_HOST.test(addr);
const scripted = (value) => tidy(value).slice(0, 11).toLowerCase() === 'javascript:';
const SCRIPT_ADDRESSES = Object.freeze(['href', 'src', 'xlink:href', 'action', 'formaction', 'data']);
const WHOLE = /^[0-9]+$/;
const words = (value) => value.split(/\s+/).filter(Boolean);
const ldJson = (type) => type.split(';')[0].trim().toLowerCase() === 'application/ld+json';
const squeeze = (s) => s.replace(/\s+/g, ' ').trim();
const count = (s) => { let c = 0; for (const _ of s) c++; return c; };

// Where a local address leads inside the site. null: not a local address, or this page itself.
function locate(addr, folder) {
  if (SCHEME.test(addr) || OTHER_HOST.test(addr)) return null;
  let p = addr;
  for (const mark of ['#', '?']) { const at = p.indexOf(mark); if (at >= 0) p = p.slice(0, at); }
  if (!p) return null;
  // Decoded once and as a whole, the way the preview does before it looks for the file: an
  // escaped slash or an escaped ".." counts as the real one.
  try { p = decodeURIComponent(p.replace(/\\/g, '/')); } catch { return { bad: 'escape' }; }
  const parts = p.split('/');
  const segments = p.startsWith('/') ? [] : folder.slice();
  for (const part of parts) {
    if (part === '' || part === '.') continue;
    if (part !== '..') segments.push(part);
    else if (!segments.length) return { bad: 'outside' };
    else segments.pop();
  }
  const last = parts[parts.length - 1];
  const path = segments.join('/');
  if (last === '' || last === '.' || last === '..') return { path: path ? path + '/index.html' : 'index.html', exact: true };
  return { path, exact: false };
}

// The files of the site. A folder is known by a file under it, found in the sorted list, so a
// very deep file name never costs a list of all its folders.
function siteOf(files, page) {
  const all = new Set(files.filter((f) => typeof f === 'string'));
  all.add(page);
  let sorted = null;
  const isFolder = (p) => {
    sorted ??= [...all].sort();
    const under = p + '/';
    let lo = 0, hi = sorted.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (sorted[mid] < under) lo = mid + 1; else hi = mid; }
    return lo < sorted.length && sorted[lo].startsWith(under);
  };
  return { has: (p) => all.has(p), isFolder };
}

// The candidates of a srcset: an address, then what follows it up to the next comma.
function candidates(srcset) {
  const out = [], n = srcset.length;
  let i = 0;
  while (i < n) {
    while (i < n && (SPACE(srcset.charCodeAt(i)) || srcset.charCodeAt(i) === 44)) i++;
    const a = i;
    while (i < n && !SPACE(srcset.charCodeAt(i))) i++;
    let b = i;
    if (b > a && srcset.charCodeAt(b - 1) === 44) {
      while (b > a && srcset.charCodeAt(b - 1) === 44) b--;
    } else {
      for (let depth = 0; i < n; i++) { const c = srcset.charCodeAt(i); if (c === 40) depth++; else if (c === 41 && depth) depth--; else if (c === 44 && !depth) break; }
    }
    if (b > a) out.push(srcset.slice(a, b));
  }
  return out;
}

// What a style rule would load from another site: url(http…) and @import "http…".
function cssLoads(css, each) {
  const mark = /url\(|@import/gi;
  for (let hit = mark.exec(css); hit; hit = mark.exec(css)) {
    let j = mark.lastIndex;
    while (j < css.length && css.charCodeAt(j) <= 32) j++;
    const q = css.charCodeAt(j);
    if (q === 34 || q === 39) { j++; while (j < css.length && css.charCodeAt(j) <= 32) j++; }
    else if (hit[0].length > 4) continue; // @import url(…): the url( is found by itself
    const rest = css.slice(j, j + 2 * ADDRESS);
    const stop = rest.search(/["')\s;]/);
    const addr = stop < 0 ? rest : rest.slice(0, stop);
    if (outside(addr)) each(addr, hit.index);
  }
}

// The host a form would send to, as a browser reads the address.
function hostOf(addr) {
  try { return new URL(addr, 'http://site.invalid/').host || addr; } catch { return addr; }
}

const HEAD = new Set(['html', 'head', 'title', 'meta', 'link', 'style', 'script', 'base', 'template', 'noscript']);
const LOCAL = new Map([['a', 'href'], ['link', 'href'], ['img', 'src'], ['script', 'src'], ['source', 'src'], ['video', 'src'], ['audio', 'src'], ['iframe', 'src']]);
const LOADS = new Map([['img', ['src', 'An image']], ['script', ['src', 'A script']], ['iframe', ['src', 'A frame']], ['source', ['src', 'A media source']],
  ['video', ['src', 'A video']], ['audio', ['src', 'A sound']], ['embed', ['src', 'An embedded object']], ['object', ['data', 'An embedded object']]]);
const LOADING_RELS = new Set(['stylesheet', 'icon', 'preload', 'modulepreload', 'manifest', 'prefetch']);
const UNLABELLED_INPUTS = new Set(['hidden', 'submit', 'reset', 'button', 'image']);
const SCRIPT_TEXT = 'This page has a script. The preview draws pages with scripts off, so what the script changes is not in the picture.';
const loadText = (what, addr) => `${what} would load from outside the site (${plain(addr, ADDRESS)}). The preview does not load it, and a visitor's browser would.`;

function check(html, options) {
  const given = options && typeof options === 'object' ? options : {};
  const page = typeof given.page === 'string' && given.page ? given.page : 'index.html';
  const whole = typeof html === 'string' ? html : '';
  const source = firstBytes(whole);
  const limits = [];
  if (source.length < whole.length) limits.push(`Only the first ${MAX_BYTES / 1024} KB of this page were read, so make the page smaller to have all of it checked.`);
  const { tokens, from, to } = scan(source);
  const site = siteOf(Array.isArray(given.files) ? given.files : [], page);
  const folder = page.split('/').slice(0, -1).filter((s) => s && s !== '.');

  const found = [];
  const add = (rule, line, text) => { found.push({ rule, line, text }); };
  const quote = (k) => plain(source.slice(from[k], Math.min(to[k], from[k] + 2 * QUOTE)), QUOTE);

  const ids = new Set(), anchors = new Set(), labelled = new Set();
  const refs = [], jumps = [], fields = []; // judged at the end, when every id is known
  const titles = [], descriptions = [], og = new Set();
  const stack = [], open = new Map(), tables = [];
  let named = 0; // goes up with each text and each image that has alt text: a link compares it at its two ends
  let inHead = true, htmlSeen = false, based = false;
  let h1 = 0, level = 0, mains = 0, viewports = 0, canonicals = 0;

  const local = (k, line, value) => {
    const at = locate(tidy(value), folder);
    if (!at) return;
    if (at.bad === 'escape') return add('local-links', line, `An address has a malformed % escape: ${quote(k)}.`);
    if (at.bad) return add('local-links', line, `An address points outside the site folder: ${quote(k)}.`);
    const path = at.exact || site.has(at.path) || !site.isFolder(at.path) ? at.path : at.path + '/index.html';
    if (!site.has(path)) add('local-links', line, `An address points at a file that is not in the site (${plain(path, QUOTE)}): ${quote(k)}.`);
  };
  const loads = (line, what, value) => { const addr = tidy(value); if (outside(addr)) add('external-resource', line, loadText(what, addr)); };

  const close = (f) => {
    if (tables[tables.length - 1] === f) tables.pop();
    if (f.table && !f.th) add('table-headers', f.line, `A table has no header cells: ${quote(f.k)}.`);
    if (f.wants === 'link-name' && named === f.named) add('link-name', f.line, `A link has no text, aria-label or title: ${quote(f.k)}.`);
    if (f.wants === 'button-name' && named === f.named) add('button-name', f.line, `A button has no text, aria-label or title: ${quote(f.k)}.`);
    if (f.title) titles.push(f);
    if (f.ld) { try { JSON.parse(f.text); } catch { add('json-ld', f.line, `A JSON-LD block does not parse as JSON: ${quote(f.k)}.`); } }
  };
  const shut = (name) => {
    if (!open.get(name)) return;
    for (;;) {
      const f = stack.pop();
      open.set(f.name, open.get(f.name) - 1);
      close(f);
      if (f.name === name) return;
    }
  };

  for (let k = 0; k < tokens.length; k++) {
    const t = tokens[k];
    const top = stack[stack.length - 1];
    if (t.type === 'text') {
      if (top && (top.title || top.ld)) top.text = t.text;
      if (top && top.name === 'style') {
        let at = 0, row = t.line;
        cssLoads(t.text, (addr, hit) => { for (; at < hit; at++) if (t.text.charCodeAt(at) === 10) row++; add('external-resource', row, loadText('A style rule', addr)); });
      }
      if (!(top && RAW.has(top.name)) && t.text.trim()) { named++; if (!(top && RCDATA.has(top.name))) inHead = false; }
      continue;
    }
    if (t.type === 'end') {
      // Not after </head>: a browser still puts a title that follows it into the head.
      if (t.name === 'body' || t.name === 'html') inHead = false;
      shut(t.name);
      continue;
    }
    if (t.type !== 'start') continue;

    const { name, attrs, line } = t;
    const val = (key) => (Object.hasOwn(attrs, key) ? attrs[key] : null);
    const said = (key) => (val(key) || '').trim();
    const foreign = Boolean(open.get('svg') || open.get('math'));
    const f = { name, k, line };
    if (inHead && !HEAD.has(name)) inHead = false;

    if (name === 'html' && !htmlSeen) {
      htmlSeen = true;
      if (!said('lang')) add('html-lang', line, `The html element has no lang attribute: ${quote(k)}.`);
    }
    const id = val('id');
    if (id && ids.has(id)) add('duplicate-id', line, `The id "${plain(id, 40)}" is used more than once: ${quote(k)}.`);
    if (id) ids.add(id);
    for (const key of ['aria-labelledby', 'aria-describedby', 'aria-controls']) for (const ref of words(said(key))) refs.push({ k, line, key, ref });
    if (parseInt(said('tabindex'), 10) > 0) add('tabindex-positive', line, `An element has a tabindex above 0: ${quote(k)}.`);
    if (name === 'main' || words(said('role').toLowerCase()).includes('main')) {
      if (++mains > 1) add('main-landmark', line, `The page has more than one main part: ${quote(k)}.`);
    }
    const href = val('href'), jump = tidy(href || '');
    if (jump.length > 1 && jump.startsWith('#')) jumps.push({ k, line, to: jump.slice(1) });

    const runs = (name === 'script' && !ldJson(said('type')))
      || Object.keys(attrs).some((key) => key.startsWith('on'))
      || SCRIPT_ADDRESSES.some((key) => scripted(val(key) || ''));
    if (runs) add('script', line, SCRIPT_TEXT);
    if (val('style')) cssLoads(val('style'), (addr) => add('external-resource', line, loadText('A style rule', addr)));
    if (LOADS.has(name)) loads(line, LOADS.get(name)[1], val(LOADS.get(name)[0]) || '');
    if (LOCAL.has(name) && val(LOCAL.get(name)) !== null) local(k, line, val(LOCAL.get(name)));
    if (name === 'img' || name === 'source') {
      for (const one of candidates(val('srcset') || '')) { loads(line, name === 'img' ? 'An image' : 'A media source', one); local(k, line, one); }
    }
    const action = tidy(val(name === 'form' ? 'action' : 'formaction') || '');
    if ((SCHEME.test(action) || OTHER_HOST.test(action)) && !scripted(action)) add('form-action', line, `This form sends what is typed to ${plain(hostOf(action), ADDRESS)}.`);

    const labelable = name === 'select' || name === 'textarea' || (name === 'input' && !UNLABELLED_INPUTS.has(said('type').toLowerCase()));
    if (labelable && !(open.get('label') || said('aria-label') || said('aria-labelledby') || said('title'))) fields.push({ k, line, id });

    switch (name) {
      case 'img':
        if (val('alt') === null) add('img-alt', line, `An image has no alt attribute: ${quote(k)}.`);
        if (said('alt')) named++;
        if (!WHOLE.test(said('width')) || !WHOLE.test(said('height'))) add('img-size', line, `An image has no width and height given as whole numbers: ${quote(k)}.`);
        break;
      case 'area':
        if (val('alt') === null) add('img-alt', line, `An area of an image map has no alt attribute: ${quote(k)}.`);
        break;
      case 'input':
        if (said('type').toLowerCase() === 'image' && val('alt') === null) add('img-alt', line, `An image button has no alt attribute: ${quote(k)}.`);
        if (said('type').toLowerCase() === 'button' && !said('value') && !said('aria-label')) add('button-name', line, `A button has no value or aria-label: ${quote(k)}.`);
        break;
      case 'button':
        if (!(said('aria-label') || said('aria-labelledby') || said('title'))) f.wants = 'button-name';
        break;
      case 'a':
        if (val('name')) anchors.add(val('name'));
        if (href !== null && !(said('aria-label') || said('aria-labelledby') || said('title'))) f.wants = 'link-name';
        break;
      case 'label':
        if (said('for')) { labelled.add(said('for')); refs.push({ k, line, key: 'for', ref: said('for') }); }
        break;
      case 'h1': case 'h2': case 'h3': case 'h4': case 'h5': case 'h6': {
        const now = Number(name[1]);
        if (now === 1 && ++h1 > 1) add('one-h1', line, `The page has more than one h1 heading: ${quote(k)}.`);
        if (level && now > level + 1) add('heading-order', line, `A heading jumps from level ${level} to level ${now}: ${quote(k)}.`);
        level = now;
        break;
      }
      case 'iframe':
        if (!said('title')) add('iframe-title', line, `A frame has no title: ${quote(k)}.`);
        break;
      case 'table':
        f.table = !words(said('role').toLowerCase()).some((role) => role === 'presentation' || role === 'none');
        break;
      case 'th':
        if (tables.length) tables[tables.length - 1].th = true;
        break;
      case 'title':
        // An SVG picture has a title of its own, which is not the page's.
        if (!foreign) { f.title = true; f.head = inHead; f.text = ''; }
        break;
      case 'script':
        if (ldJson(said('type'))) { f.ld = true; f.text = ''; }
        break;
      case 'base':
        based = based || href !== null;
        break;
      case 'link': {
        const rels = words(said('rel').toLowerCase());
        if (rels.some((rel) => LOADING_RELS.has(rel))) loads(line, 'A linked file', href || '');
        if (rels.includes('canonical')) {
          if (++canonicals > 1) add('canonical', line, `The page has more than one canonical address: ${quote(k)}.`);
          if (!/^https?:\/\/[^\\/]/i.test(tidy(href || ''))) add('canonical', line, `The canonical address is not a full http or https address: ${quote(k)}.`);
        }
        break;
      }
      case 'meta': {
        const kind = said('name').toLowerCase(), property = said('property').toLowerCase(), content = val('content') || '';
        if (said('http-equiv').toLowerCase() === 'refresh') add('meta-refresh', line, 'This page asks the browser to load another address by itself.');
        if (kind === 'robots' && content.toLowerCase().includes('noindex')) add('robots-noindex', line, 'This page asks search engines not to list it (noindex). Keep that only if you mean it.');
        if (kind === 'description') descriptions.push({ k, line, text: content });
        if (property === 'og:title' || property === 'og:description') {
          og.add(property);
          if (!content.trim()) add('open-graph', line, `The ${property} meta element has no content: ${quote(k)}.`);
        }
        if (kind === 'viewport') {
          viewports++;
          const set = content.replace(/\s+/g, '').toLowerCase();
          const max = set.indexOf('maximum-scale=');
          if (set.includes('user-scalable=no') || set.includes('user-scalable=0') || (max >= 0 && parseFloat(set.slice(max + 14, max + 40)) < 2)) {
            add('viewport-zoom', line, `The viewport line keeps people from zooming in: ${quote(k)}.`);
          }
        }
        break;
      }
    }

    // A browser takes "/>" as the end only inside SVG and MathML.
    f.named = named;
    if (VOID.has(name) || (t.selfClosing && (foreign || name === 'svg' || name === 'math'))) { close(f); continue; }
    if (name === 'table') tables.push(f);
    stack.push(f);
    open.set(name, (open.get(name) || 0) + 1);
  }
  while (stack.length) close(stack.pop()); // what the page never closed

  for (const r of refs) {
    if (ids.has(r.ref)) continue;
    add('aria-reference', r.line, r.key === 'for'
      ? `A label names the id "${plain(r.ref, 40)}", and no element has that id: ${quote(r.k)}.`
      : `An ${r.key} attribute names the id "${plain(r.ref, 40)}", and no element has that id: ${quote(r.k)}.`);
  }
  for (const j of jumps) {
    let decoded = j.to;
    try { decoded = decodeURIComponent(j.to); } catch { /* looked up as written */ }
    const there = [j.to, decoded].some((id) => ids.has(id) || anchors.has(id));
    // A browser scrolls to the top for "#top" when nothing has that id.
    if (!there && j.to.toLowerCase() !== 'top') add('fragment-target', j.line, `A link points at "#${plain(j.to, 40)}", and nothing on the page has that id: ${quote(j.k)}.`);
  }
  for (const c of fields) if (!(c.id && labelled.has(c.id))) add('control-label', c.line, `A form field has no label, aria-label or title: ${quote(c.k)}.`);

  if (!htmlSeen) add('html-lang', 1, 'The page has no html element, so it does not name its language.');
  if (!h1) add('one-h1', 1, 'The page has no h1 heading.');
  if (!mains) add('main-landmark', 1, 'The page has no main part.');
  if (!viewports) add('viewport-zoom', 1, 'The page has no viewport line, so phones draw it zoomed out.');

  const heads = titles.filter((x) => x.head);
  if (!titles.length) add('title', 1, 'The page has no title in its head.');
  for (const x of titles) if (!x.head) add('title', x.line, `A title is outside the head: ${quote(x.k)}.`);
  for (const x of heads.slice(1)) add('title', x.line, `The page has more than one title: ${quote(x.k)}.`);
  if (heads.length) {
    const text = squeeze(heads[0].text);
    if (!text) add('title', heads[0].line, `The page title is empty: ${quote(heads[0].k)}.`);
    if (count(text) > 60) add('title-length', heads[0].line, `The page title has ${count(text)} characters, which is more than 60: ${quote(heads[0].k)}.`);
  }
  if (!descriptions.length) add('meta-description', 1, 'The page has no meta description.');
  for (const x of descriptions.slice(1)) add('meta-description', x.line, `The page has more than one meta description: ${quote(x.k)}.`);
  if (descriptions.length) {
    const first = descriptions[0], text = first.text.trim();
    if (!text) add('meta-description', first.line, `The meta description is empty: ${quote(first.k)}.`);
    if (count(text) > 160) add('meta-description-length', first.line, `The meta description has ${count(text)} characters, which is more than 160: ${quote(first.k)}.`);
  }
  for (const key of ['og:title', 'og:description']) if (!og.has(key)) add('open-graph', 1, `The page has no ${key} meta element.`);
  if (based) limits.push('This page has a base element, which changes where its addresses point, and the addresses were read as if it were not there.');

  found.sort((a, b) => a.line - b.line || ORDER.get(a.rule) - ORDER.get(b.rule));
  const failed = new Set(found.map((x) => x.rule));
  const findings = found.slice(0, MAX_FINDINGS).map(({ rule, line, text }) => ({ rule, group: RULES[ORDER.get(rule)].group, line, text }));
  // The rules that passed are worked out from every finding, the listed and the left out.
  if (found.length > MAX_FINDINGS) findings[MAX_FINDINGS - 1].text = `${found.length - MAX_FINDINGS + 1} more findings were left out of this list, and the rules listed as passed are still correct.`;
  return { rulesVersion: RULES_VERSION, page, findings, passed: RULES.filter((r) => !failed.has(r.id)).map((r) => r.id), limits };
}

module.exports = { RULES_VERSION, RULES, SAYS, MAX_BYTES, check, tokenize };
