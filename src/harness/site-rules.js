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
// - Character references: every numeric one and the HTML 4 names are read. A name outside that
//   set is counted as written: "&notin;" is one character here and "&NotEqual;" is ten.
// - checkStyle reads a stylesheet file and checkSvg an SVG file, with the same caps.

const RULES_VERSION = 2;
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
// The HTML 4 names, as runs of names from one code point up ("-" skips a code point). The six
// before them are here because they spell a quote, a tab, a line break, a colon or a slash:
// without them "java&Tab;script&colon;" and "&sol;&sol;host" would read as harmless text.
const NAMED = (() => {
  const table = { apos: '\'', Tab: '\t', NewLine: '\n', colon: ':', sol: '/', bsol: '\\' };
  const runs = '22 quot|26 amp|3c lt|3e gt|152 OElig oelig|160 Scaron scaron|178 Yuml|192 fnof|2c6 circ|2dc tilde'
    + '|a0 nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest'
    + ' Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig'
    + ' agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml'
    + '|391 Alpha Beta Gamma Delta Epsilon Zeta Eta Theta Iota Kappa Lambda Mu Nu Xi Omicron Pi Rho - Sigma Tau Upsilon Phi Chi Psi Omega'
    + '|3b1 alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho sigmaf sigma tau upsilon phi chi psi omega|3d1 thetasym upsih|3d6 piv'
    + '|2002 ensp emsp|2009 thinsp|200c zwnj zwj lrm rlm|2013 ndash mdash|2018 lsquo rsquo sbquo - ldquo rdquo bdquo - dagger Dagger bull|2026 hellip|2030 permil|2032 prime Prime|2039 lsaquo rsaquo|203e oline|2044 frasl|20ac euro'
    + '|2111 image|2118 weierp|211c real|2122 trade|2135 alefsym|2190 larr uarr rarr darr harr|21b5 crarr|21d0 lArr uArr rArr dArr hArr'
    + '|2200 forall - part exist - empty - nabla isin notin - ni|220f prod - sum minus|2217 lowast|221a radic|221d prop infin|2220 ang|2227 and or cap cup int|2234 there4|223c sim|2245 cong|2248 asymp'
    + '|2260 ne equiv|2264 le ge|2282 sub sup nsub - sube supe|2295 oplus - otimes|22a5 perp|22c5 sdot|2308 lceil rceil lfloor rfloor|27e8 lang rang|25ca loz|2660 spades|2663 clubs|2665 hearts diams';
  for (const run of runs.split('|')) {
    const [start, ...names] = run.split(' ');
    names.forEach((name, k) => { if (name !== '-') table[name] = String.fromCodePoint(parseInt(start, 16) + k); });
  }
  return Object.freeze(table);
})();
const LONGEST = Math.max(...Object.keys(NAMED).map((name) => name.length));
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
      while (j <= amp + LONGEST && (LETTER(s.charCodeAt(j)) || (s.charCodeAt(j) >= 48 && s.charCodeAt(j) <= 57))) j++;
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
function scan(html, xml) {
  const tokens = [], from = [], to = [];
  const n = html.length;
  const ends = finder(html, '-->'), endsBang = finder(html, '--!>');
  let line = 1, counted = 0;
  let split = false; // the last tag ran into the end of the text before its ">"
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
      if (j >= n) { split = true; break; }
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
    if (end || !(RAW.has(name) || RCDATA.has(name)) || (xml && selfClosing)) return j; // in an XML file "/>" ends any element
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
  return { tokens, from, to, split };
}

const tokenize = (html) => scan(typeof html === 'string' ? html : '').tokens;

// ---- what the rules read ----

const UNSAFE = /[\x00-\x1f\x7f-\x9f\u061c\u200e\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g; // control characters, and the ones that reorder text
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

const folderOf = (file) => file.split('/').slice(0, -1).filter((s) => s && s !== '.');
// The file a local address lands on: a folder of the site stands for its index.html.
const landing = (at, site) => (at.exact || site.has(at.path) || !site.isFolder(at.path) ? at.path : at.path + '/index.html');
// What is wrong with a local address, as a sentence. null: it leads to a file of the site.
function missing(value, folder, site, shown) {
  const at = locate(tidy(value), folder);
  if (!at) return null;
  if (at.bad === 'escape') return `An address has a malformed % escape: ${shown()}.`;
  if (at.bad) return `An address points outside the site folder: ${shown()}.`;
  const path = landing(at, site);
  return site.has(path) ? null : `An address points at a file that is not in the site (${plain(path, QUOTE)}): ${shown()}.`;
}

// Line numbers for places that are asked for in order, as in the tokenizer.
const liner = (text) => { let line = 1, counted = 0; return (at) => { for (; counted < at; counted++) if (text.charCodeAt(counted) === 10) line++; return line; }; };
// Findings in the order of the page, each with its group, and no more than MAX_FINDINGS of them.
function listed(found) {
  found.sort((a, b) => a.line - b.line || ORDER.get(a.rule) - ORDER.get(b.rule));
  return found.slice(0, MAX_FINDINGS).map(({ rule, line, text }) => ({ rule, group: RULES[ORDER.get(rule)].group, line, text }));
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

// The address that starts at j in a style rule: a quoted one up to its quote, a bare one up to a
// space, a bracket or a semicolon. whole: its end was found, so it is all of the address.
function cssAddress(css, j) {
  while (j < css.length && css.charCodeAt(j) <= 32) j++;
  const q = css.charCodeAt(j), quoted = q === 34 || q === 39;
  if (quoted) { j++; while (j < css.length && css.charCodeAt(j) <= 32) j++; }
  const rest = css.slice(j, j + 2 * ADDRESS);
  let stop = quoted ? rest.indexOf(String.fromCharCode(q)) : -1;
  if (stop < 0) stop = rest.search(/["')\s;]/);
  const addr = stop < 0 ? rest : rest.slice(0, stop);
  return { addr, whole: stop >= 0, end: j + addr.length + (quoted && stop >= 0 ? 1 : 0) };
}

// The addresses a style rule names, in their order: url(…), @import "…", and the strings of an
// image-set(…), which -webkit-image-set(…) ends in. each(address, where it was found, whole).
function cssAddresses(css, each) {
  const mark = /url\(|@import|image-set\(/gi;
  for (let hit = mark.exec(css); hit; hit = mark.exec(css)) {
    let j = mark.lastIndex;
    if (hit[0].length > 7) {
      // Read to the bracket that closes the image-set, so that no part of it is read twice.
      for (let depth = 1; j < css.length && depth;) {
        const c = css.charCodeAt(j);
        const url = c === 40 && css.slice(j - 3, j).toLowerCase() === 'url';
        if (c === 40) depth++; else if (c === 41) depth--;
        if (url || c === 34 || c === 39) { const a = cssAddress(css, url ? j + 1 : j); each(a.addr, url ? j - 3 : j, a.whole); j = Math.max(a.end, j + 1); } else j++;
      }
      mark.lastIndex = j;
      continue;
    }
    while (j < css.length && css.charCodeAt(j) <= 32) j++;
    const q = css.charCodeAt(j);
    if (hit[0].length > 4 && q !== 34 && q !== 39) continue; // @import url(…): the url( is found by itself
    const a = cssAddress(css, j);
    each(a.addr, hit.index, a.whole);
  }
}

// The host a form would send to, as a browser reads the address.
function hostOf(addr) {
  try { return new URL(addr, 'http://site.invalid/').host || addr; } catch { return addr; }
}

const HEAD = new Set(['html', 'head', 'title', 'meta', 'link', 'style', 'script', 'base', 'template', 'noscript']);
const LINKS = new Set(['a', 'area', 'link']); // an href that is somewhere to go, not something to load
// The attributes that make a browser fetch a file, and what a finding calls that file.
const FETCHES = new Map([
  ['img', [['src', 'An image']]], ['script', [['src', 'A script']]], ['iframe', [['src', 'A frame']]], ['source', [['src', 'A media source']]],
  ['video', [['src', 'A video'], ['poster', 'A video poster']]], ['audio', [['src', 'A sound']]], ['track', [['src', 'A text track']]],
  ['embed', [['src', 'An embedded object']]], ['object', [['data', 'An embedded object']]], ['input', [['src', 'An image button']]],
  ...['image', 'use', 'feimage'].map((name) => [name, [['href', 'A part of an SVG picture'], ['xlink:href', 'A part of an SVG picture']]]),
]);
const SVG_LOADS = new Set(['image', 'use', 'feimage']);
const DATA_SCRIPTS = new Set(['application/json', 'text/plain', 'text/template', 'text/x-template', 'text/html']); // a browser runs none of these
const ROBOTS = new Set(['robots', 'googlebot', 'bingbot']);
const MAX_FRAMES = 20; // how many frames with a document of their own get a sentence each
const LOADING_RELS = new Set(['stylesheet', 'icon', 'preload', 'modulepreload', 'manifest', 'prefetch']);
const UNLABELLED_INPUTS = new Set(['hidden', 'submit', 'reset', 'button', 'image']);
const SCRIPT_TEXT = 'This page has a script. The preview draws pages with scripts off, so what the script changes is not in the picture.';
const loadText = (what, addr) => `${what} would load from outside the site (${plain(addr, ADDRESS)}). The preview does not load it, and a visitor's browser would.`;

function check(html, options) {
  const given = options && typeof options === 'object' ? options : {};
  const page = typeof given.page === 'string' && given.page ? given.page : 'index.html';
  const whole = typeof html === 'string' ? html : '';
  const source = firstBytes(whole);
  const cut = source.length < whole.length;
  const limits = [];
  if (cut) limits.push(`Only the first ${MAX_BYTES / 1024} KB of this page were read, so make the page smaller to have all of it checked.`);
  const { tokens, from, to, split } = scan(source);
  if (cut && split) tokens.pop(); // a tag the cut went through says nothing about the page
  const site = siteOf(Array.isArray(given.files) ? given.files : [], page);
  const folder = folderOf(page);
  const here = [...folder, page.split('/').pop()].join('/');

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

  const local = (k, line, value) => { const text = missing(value, folder, site, () => quote(k)); if (text) add('local-links', line, text); };
  const loads = (line, what, value) => { const addr = tidy(value); if (outside(addr)) add('external-resource', line, loadText(what, addr)); };
  let frames = 0;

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
        cssAddresses(t.text, (addr, hit) => {
          if (!outside(addr)) return;
          for (; at < hit; at++) if (t.text.charCodeAt(at) === 10) row++;
          add('external-resource', row, loadText('A style rule', addr));
        });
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
    const href = val('href'), jump = tidy(href || ''), hash = jump.indexOf('#');
    if (jump.length > 1 && hash === 0) jumps.push({ k, line, to: jump.slice(1) });
    else if ((name === 'a' || name === 'area') && hash > 0 && hash < jump.length - 1) {
      // The page's own file before the "#" is the same jump, written the long way.
      const at = locate(jump, folder);
      if (at && !at.bad && landing(at, site) === here) jumps.push({ k, line, to: jump.slice(hash + 1) });
    }

    const type = name === 'script' ? said('type').split(';')[0].trim().toLowerCase() : '';
    const handled = Object.keys(attrs).some((key) => key.startsWith('on')) || SCRIPT_ADDRESSES.some((key) => scripted(val(key) || ''));
    if (DATA_SCRIPTS.has(type) && !handled) add('script', line, `This page has a script element that holds data (type ${type}). A browser does not run it, but check that it is what you mean.`);
    else if (handled || (name === 'script' && !ldJson(said('type')))) add('script', line, SCRIPT_TEXT);
    if (val('style')) cssAddresses(val('style'), (addr) => { if (outside(addr)) add('external-resource', line, loadText('A style rule', addr)); });
    for (const [key, what] of FETCHES.get(name) || []) {
      const value = val(key);
      if (value === null || (name === 'input' && said('type').toLowerCase() !== 'image')) continue;
      loads(line, what, value);
      local(k, line, value);
    }
    if (val('background') !== null) { loads(line, 'A background image', val('background')); local(k, line, val('background')); }
    if (LINKS.has(name) && href !== null) local(k, line, href);
    if (name === 'img' || name === 'source') {
      for (const one of candidates(val('srcset') || '')) { loads(line, name === 'img' ? 'An image' : 'A media source', one); local(k, line, one); }
    }
    const action = tidy(val(name === 'form' ? 'action' : 'formaction') || '');
    if ((SCHEME.test(action) || OTHER_HOST.test(action)) && !scripted(action)) add('form-action', line, `This form sends what is typed to ${plain(hostOf(action), ADDRESS)}.`);
    else if (action) local(k, line, action);
    // A frame with a document of its own: that document is not part of what was read.
    const framed = name === 'iframe' || name === 'embed' ? val('src') : name === 'object' ? val('data') : null;
    if ((name === 'iframe' && val('srcdoc') !== null) || /^data:/i.test(tidy(framed || ''))) {
      if (++frames <= MAX_FRAMES) limits.push(`A frame on line ${line} carries its own document, which was not read.`);
    }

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
        else if (rels.some((rel) => rel === 'dns-prefetch' || rel === 'preconnect') && outside(jump)) {
          add('external-resource', line, `A link element names another host (${plain(jump, ADDRESS)}). The preview does not contact it, and a visitor's browser would ask for that name or connect to it.`);
        }
        if (rels.includes('canonical')) {
          if (++canonicals > 1) add('canonical', line, `The page has more than one canonical address: ${quote(k)}.`);
          if (!/^https?:\/\/[^\\/]/i.test(tidy(href || ''))) add('canonical', line, `The canonical address is not a full http or https address: ${quote(k)}.`);
        }
        break;
      }
      case 'meta': {
        const kind = said('name').toLowerCase(), property = said('property').toLowerCase(), content = val('content') || '';
        if (said('http-equiv').toLowerCase() === 'refresh') add('meta-refresh', line, 'This page asks the browser to load another address by itself.');
        const robots = ROBOTS.has(kind) ? content.split(',').map((token) => token.trim().toLowerCase()).find((token) => token === 'noindex' || token === 'none') : null;
        if (robots) add('robots-noindex', line, `This page asks search engines not to list it (${robots}). Keep that only if you mean it.`);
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

    // A label on something inside a link or a button names that link or button, and not itself.
    if (said('aria-label') || said('title')) named++;
    f.named = named;
    // A browser takes "/>" as the end only inside SVG and MathML.
    if (VOID.has(name) || (t.selfClosing && (foreign || name === 'svg' || name === 'math'))) { close(f); continue; }
    if (name === 'table') tables.push(f);
    stack.push(f);
    open.set(name, (open.get(name) || 0) + 1);
  }
  // What the page never closed. Of a cut page, the part that was not read may close it.
  if (!cut) while (stack.length) close(stack.pop());
  if (frames > MAX_FRAMES) limits.push(`${frames - MAX_FRAMES} more frames carry their own documents, which were not read.`);

  // Of a cut page, the id that a reference names may be in the part that was not read.
  for (const r of cut ? [] : refs) {
    if (ids.has(r.ref)) continue;
    add('aria-reference', r.line, r.key === 'for'
      ? `A label names the id "${plain(r.ref, 40)}", and no element has that id: ${quote(r.k)}.`
      : `An ${r.key} attribute names the id "${plain(r.ref, 40)}", and no element has that id: ${quote(r.k)}.`);
  }
  const targets = new Map(); // one lookup for each target, however many links name it
  for (const j of cut ? [] : jumps) {
    if (!targets.has(j.to)) {
      let decoded = j.to;
      try { decoded = decodeURIComponent(j.to); } catch { /* looked up as written */ }
      // A browser scrolls to the top for "#top" when nothing has that id.
      targets.set(j.to, j.to.toLowerCase() === 'top' || [j.to, decoded].some((id) => ids.has(id) || anchors.has(id)));
    }
    if (!targets.get(j.to)) add('fragment-target', j.line, `A link points at "#${plain(j.to, 40)}", and nothing on the page has that id: ${quote(j.k)}.`);
  }
  for (const c of fields) if (!(c.id && (cut || labelled.has(c.id)))) add('control-label', c.line, `A form field has no label, aria-label or title: ${quote(c.k)}.`);

  const lacks = (rule, text) => { if (!cut) add(rule, 1, text); }; // what a cut page lacks may be in the part that was not read
  if (!htmlSeen) lacks('html-lang', 'The page has no html element, so it does not name its language.');
  if (!h1) lacks('one-h1', 'The page has no h1 heading.');
  if (!mains) lacks('main-landmark', 'The page has no main part.');
  if (!viewports) lacks('viewport-zoom', 'The page has no viewport line, so phones draw it zoomed out.');

  const heads = titles.filter((x) => x.head);
  if (!titles.length) lacks('title', 'The page has no title in its head.');
  for (const x of titles) if (!x.head) add('title', x.line, `A title is outside the head: ${quote(x.k)}.`);
  for (const x of heads.slice(1)) add('title', x.line, `The page has more than one title: ${quote(x.k)}.`);
  if (heads.length) {
    const text = squeeze(heads[0].text);
    if (!text) add('title', heads[0].line, `The page title is empty: ${quote(heads[0].k)}.`);
    if (count(text) > 60) add('title-length', heads[0].line, `The page title has ${count(text)} characters, which is more than 60: ${quote(heads[0].k)}.`);
  }
  if (!descriptions.length) lacks('meta-description', 'The page has no meta description.');
  for (const x of descriptions.slice(1)) add('meta-description', x.line, `The page has more than one meta description: ${quote(x.k)}.`);
  if (descriptions.length) {
    const first = descriptions[0], text = first.text.trim();
    if (!text) add('meta-description', first.line, `The meta description is empty: ${quote(first.k)}.`);
    if (count(text) > 160) add('meta-description-length', first.line, `The meta description has ${count(text)} characters, which is more than 160: ${quote(first.k)}.`);
  }
  for (const key of ['og:title', 'og:description']) if (!og.has(key)) lacks('open-graph', `The page has no ${key} meta element.`);
  if (based) limits.push('This page has a base element, which changes where its addresses point, and the addresses were read as if it were not there.');

  const failed = new Set(found.map((x) => x.rule));
  // Of a cut page a rule has passed only when nothing in the part that was not read can fail it.
  const decided = new Set(cut ? [] : RULES.map((r) => r.id));
  if (cut && htmlSeen) decided.add('html-lang'); // only the first html element is asked for a language
  if (cut && !inHead) decided.add('title-length'); // only the first title of the head is measured
  if (cut && descriptions.length) decided.add('meta-description-length'); // only the first description is measured
  const rest = RULES.filter((r) => !failed.has(r.id)).map((r) => r.id);
  return {
    rulesVersion: RULES_VERSION, page, findings: listed(found), total: found.length, cut,
    passed: rest.filter((id) => decided.has(id)), notRead: rest.filter((id) => !decided.has(id)), limits,
  };
}

// A stylesheet file: what it would load from another site, and the local files it names that
// the site does not have. Its addresses are read against the stylesheet's own folder.
function checkStyle(css, options) {
  const given = options && typeof options === 'object' ? options : {};
  const file = typeof given.file === 'string' && given.file ? given.file : 'style.css';
  const whole = typeof css === 'string' ? css : '';
  const source = firstBytes(whole), cut = source.length < whole.length;
  const limits = cut ? [`Only the first ${MAX_BYTES / 1024} KB of this stylesheet were read, so make the file smaller to have all of it checked.`] : [];
  const site = siteOf(Array.isArray(given.files) ? given.files : [], file);
  const folder = folderOf(file), lineAt = liner(source), found = [];
  cssAddresses(source, (addr, at, ended) => {
    const shown = () => plain(source.slice(at, at + 2 * QUOTE).split('\n')[0], QUOTE);
    if (outside(addr)) return found.push({ rule: 'external-resource', line: lineAt(at), text: loadText('A style rule', addr) });
    // An address that the end of the file cut short names no file yet.
    const text = ended ? missing(addr, folder, site, shown) : null;
    if (text) found.push({ rule: 'local-links', line: lineAt(at), text });
  });
  return { rulesVersion: RULES_VERSION, file, findings: listed(found), total: found.length, cut, limits };
}

// An SVG file: what in it would run, and what it would load from another site. It is read with
// the tokenizer of the page, with "/>" as the end of any element.
function checkSvg(svg, options) {
  const given = options && typeof options === 'object' ? options : {};
  const file = typeof given.file === 'string' && given.file ? given.file : 'image.svg';
  const whole = typeof svg === 'string' ? svg : '';
  const source = firstBytes(whole), cut = source.length < whole.length;
  const limits = cut ? [`Only the first ${MAX_BYTES / 1024} KB of this picture were read, so make the file smaller to have all of it checked.`] : [];
  if (/<!entity/i.test(source)) limits.push('This picture declares entities of its own, which were read as written and not put in their places.');
  const { tokens, from, to, split } = scan(source, true);
  if (cut && split) tokens.pop();
  const found = [];
  const quote = (k) => plain(source.slice(from[k], Math.min(to[k], from[k] + 2 * QUOTE)), QUOTE);
  const styled = (css, lineOf) => cssAddresses(css, (addr, at) => { if (outside(addr)) found.push({ rule: 'external-resource', line: lineOf(at), text: loadText('A style rule', addr) }); });
  for (let k = 0; k < tokens.length; k++) {
    const t = tokens[k], before = tokens[k - 1];
    if (t.type === 'text' && before && before.type === 'start' && before.name === 'style' && !before.selfClosing) {
      const lineAt = liner(t.text);
      styled(t.text, (at) => t.line + lineAt(at) - 1);
    }
    if (t.type !== 'start') continue;
    const { name, attrs, line } = t;
    const val = (key) => (Object.hasOwn(attrs, key) ? attrs[key] : null);
    if (name === 'script') found.push({ rule: 'script', line, text: `This picture has a script element: ${quote(k)}.` });
    else if (Object.keys(attrs).some((key) => key.startsWith('on'))) found.push({ rule: 'script', line, text: `This picture has an element with an attribute that holds a script: ${quote(k)}.` });
    else if (SCRIPT_ADDRESSES.some((key) => scripted(val(key) || ''))) found.push({ rule: 'script', line, text: `This picture has an address that runs a script: ${quote(k)}.` });
    for (const [key, what] of SVG_LOADS.has(name) ? FETCHES.get(name) : []) {
      const addr = tidy(val(key) || '');
      if (outside(addr)) found.push({ rule: 'external-resource', line, text: loadText(what, addr) });
    }
    if (val('style')) styled(val('style'), () => line);
  }
  return { rulesVersion: RULES_VERSION, file, findings: listed(found), total: found.length, cut, limits };
}

module.exports = { RULES_VERSION, RULES, SAYS, MAX_BYTES, check, checkStyle, checkSvg, tokenize };
