'use strict';
// The Web Studio's static page rules. Under test: every rule has a page that passes it and a page
// it finds, with the finding on the right line; the tokenizer reads what a browser reads at the
// edges; a hostile or broken page costs no more than its size and never throws; and what the
// report says of a page stays inside what was read.
const test = require('node:test');
const assert = require('node:assert/strict');
const { RULES_VERSION, RULES, SAYS, MAX_BYTES, check, checkStyle, checkSvg, tokenize } = require('../src/harness/site-rules');

const IDS = RULES.map((r) => r.id);
const GROUP = new Map(RULES.map((r) => [r.id, r.group]));
const of = (out, id) => out.findings.filter((f) => f.rule === id);
const lines = (out, id) => of(out, id).map((f) => f.line);
const names = (html) => tokenize(html).map((t) => (t.type === 'start' || t.type === 'end' ? `${t.type}:${t.name}` : `${t.type}:${t.text}`));
const long = (n) => 'a'.repeat(n);
// Quick on this machine, or at least in proportion to the size. A shared machine can be many times slower
// for a moment, and a limit in milliseconds then measures the machine. On any machine a quarter of the text
// has to cost about a quarter of the time; it costs a sixteenth when the time grows with the square.
const timed = (work) => { const at = performance.now(); work(); return performance.now() - at; };
function quick(what, limit, run, make, n) {
  const all = make(n);
  if (timed(() => run(all)) < limit) return;
  const best = (text) => Math.min(...[1, 2, 3].map(() => timed(() => run(text)))), part = best(make(n / 4)), whole = best(all);
  assert.ok(whole < limit || whole < part * 8, `${what}: ${Math.round(whole)} ms, and ${Math.round(part)} ms for a quarter of it`);
}

// For every rule: pages it passes, and pages it finds something in with the lines of what it finds.
const SITE = ['index.html', 'style.css', 'img/a.png', 'about/index.html'];
const CASES = {
  'html-lang': {
    ok: ['<html lang="en">', '<html lang="en"><body><html><p>a second html tag adds nothing'],
    bad: [['<!doctype html>\n<html>', [2]], ['<p>no html element</p>', [1]], ['<html lang=" ">', [1]]],
  },
  'img-alt': {
    ok: ['<img alt="" src="a.png">', '<map><area alt="Shop" href="#"></map>', '<input type="image" alt="Go">'],
    bad: [['<p>\n<img src="hero.png">', [2]], ['<map>\n\n<area href="#">', [3]], ['<input type=IMAGE src="go.png">', [1]]],
  },
  'control-label': {
    ok: ['<label for="n">Name</label><input id="n">', '<input id="late"><label for="late">Late</label>', '<label>Name <input></label>', '<input aria-label="Name">',
      '<select aria-labelledby="x"></select><p id="x">Size</p>', '<textarea title="Note"></textarea>',
      '<input type="hidden"><input type="submit"><input type="reset"><input type="button" value="Go"><input type="image" alt="Go">'],
    bad: [['<form>\n<input type="text">', [2]], ['<select></select>', [1]], ['<label for="other">X</label>\n<textarea id="mine"></textarea>', [2]], ['<input placeholder="Name" aria-label=" ">', [1]]],
  },
  'button-name': {
    ok: ['<button>Send</button>', '<button aria-label="Close"></button>', '<button title="Close"></button>', '<button aria-labelledby="x"></button><i id="x">Close</i>',
      '<button><img alt="Search" src="s.png"></button>', '<input type="button" value="Go">', '<input type="button" aria-label="Go">'],
    bad: [['<p>\n<button></button>', [2]], ['<button><img alt="" src="s.png"></button>', [1]], ['<button> <span></span> </button>', [1]], ['<input type="button">', [1]],
      ['<button><script>draw()</script></button>', [1]], ['<p>before</p><button>', [1]]],
  },
  'link-name': {
    ok: ['<a href="a.html">About</a>', '<a href="a.html" aria-label="About"></a>', '<a href="a.html" title="About"></a>', '<a href="a.html" aria-labelledby="x"></a><i id="x">About</i>',
      '<a href="a.html"><img alt="About" src="a.png"></a>', '<a href="a.html"><svg><title>Home</title></svg></a>', '<a>no address, so not a link</a><a></a>', '<a href="a.html" />About</a>'],
    bad: [['<nav>\n<a href="a.html"></a>', [2]], ['<a href="a.html"><img src="a.png" alt=""></a>', [1]], ['<a href="a.html"><i class="icon"></i></a>\n<a href="b.html">&nbsp;</a>', [1, 2]],
      ['<p>before</p><a href="x">', [1]], ['<svg><a href="x"/><text>Label</text></svg>', [1]]],
  },
  'one-h1': {
    ok: ['<h1>One</h1><h2>Two</h2>'],
    bad: [['<h2>None</h2>', [1]], ['<h1>A</h1>\n<h1>B</h1>\n<h1>C</h1>', [2, 3]]],
  },
  'heading-order': {
    ok: ['<h1>A</h1><h2>B</h2><h3>C</h3><h2>D</h2><h3>E</h3><h1>F</h1>', '<h3>The first heading sets the level</h3><h4>x</h4>'],
    bad: [['<h1>A</h1>\n<h2>B</h2>\n<h4>C</h4>', [3]], ['<h1>A</h1><h3>B</h3>\n<h6>C</h6>', [1, 2]]],
  },
  'duplicate-id': {
    ok: ['<p id="a"></p><p id="b"></p><p id="A"></p><p id=""></p><p id=""></p>'],
    bad: [['<p id="a"></p>\n<p id="a"></p>\n<b id="a"></b>', [2, 3]]],
  },
  'aria-reference': {
    ok: ['<input aria-labelledby="a b" aria-describedby="c" aria-controls="d"><i id="a"></i><i id="b"></i><i id="c"></i><i id="d"></i><label for="e"></label><input id="e">', '<p aria-labelledby=""></p>'],
    bad: [['<i id="a"></i>\n<input aria-labelledby="a gone">', [2]], ['<p aria-describedby="x">', [1]], ['<p>\n\n<button aria-controls="menu">M</button>', [3]], ['<label for="nowhere">N</label>', [1]]],
  },
  'tabindex-positive': {
    ok: ['<div tabindex="0"></div><div tabindex="-1"></div><div tabindex="x"></div>'],
    bad: [['<p>\n<div tabindex="3"></div>', [2]], ['<a href="x" tabindex=" +1 ">x</a>', [1]]],
  },
  'viewport-zoom': {
    ok: ['<meta name="viewport" content="width=device-width, initial-scale=1">', '<meta name="viewport" content="width=device-width, maximum-scale=5, user-scalable=yes">'],
    bad: [['<p>no viewport line</p>', [1]], ['<head>\n<meta name="viewport" content="width=device-width, user-scalable=no">', [2]], ['<meta name=viewport content="user-scalable = 0">', [1]],
      ['<meta name="VIEWPORT" content="initial-scale=1; maximum-scale=1.0">', [1]]],
  },
  'iframe-title': {
    ok: ['<iframe title="Map" src="map.html"></iframe>'],
    bad: [['<p>\n<iframe src="map.html"></iframe>', [2]], ['<iframe title=" "></iframe>', [1]]],
  },
  'table-headers': {
    ok: ['<table><tr><th>Name</th></tr><tr><td>A</td></tr></table>', '<table role="presentation"><tr><td>A</td></tr></table>', '<table role="none"><tr><td></td></tr></table>',
      '<img alt="" src="a.png"><table><tr></img><th>Name</th></tr></table>'],
    bad: [['<div>\n<table><tr><td>A</td></tr></table>', [2]], ['<table><tr><td>\n<table><tr><th>inner</th></tr></table>\n</td></tr></table>', [1]],
      ['<table><tr><th>outer</th><td>\n<table><tr><td>inner</td></tr></table></td></tr></table>', [2]], ['<table><tr><td>never closed', [1]],
      ['<table><tr><td>\n<table><tr><td>inner</td></tr></table>\n</td></tr><tr><th>outer, after the inner one closed</th></tr></table>', [2]]],
  },
  'main-landmark': {
    ok: ['<main>Text</main>', '<div role="main">Text</div>', '<main role="main">Text</main>'],
    bad: [['<div>no main part</div>', [1]], ['<main></main>\n<div role="main"></div>', [2]]],
  },
  title: {
    ok: ['<head><title>Home</title></head>', '<!doctype html><title>No head tag</title><p>text', '<head><title>Home</title></head><body><svg><title>Logo</title></svg></body>',
      '<head><meta charset="utf-8"></head>\n<title>After the head closed</title>\n<body><p>text',
      '<html lang="en"><head><meta charset="utf-8"><base target="_top"><link rel="icon" href="img/a.png"><style>p{}</style><script type="application/ld+json">{}</script>'
      + '<noscript><link rel="stylesheet" href="style.css"></noscript><template></template>\n<title>Last in the head</title></head>'],
    bad: [['<p>no title</p>', [1]], ['<head>\n<title>  </title>', [2]], ['<head><title>A</title>\n<title>B</title></head>', [2]], ['<head></head><body>\n<title>Late</title>', [2]],
      ['<p>text</p>\n<title>After text</title>', [2]], ['<html lang="en">\nSome words\n<title>After words</title>', [3]], ['<head></head></html>\n<title>Late</title>', [2]],
      ['<head><title>Home</title></head><body><svg/>\n<title>Late</title>', [2]]],
  },
  'title-length': {
    ok: [`<title>${long(60)}</title>`, `<title>  ${'😀'.repeat(60)}\n</title>`],
    bad: [[`<head>\n<title>${long(61)}</title>`, [2]]],
  },
  'meta-description': {
    ok: ['<meta name="description" content="What this page is about.">'],
    bad: [['<p>no description</p>', [1]], ['<meta name="description" content="A">\n<meta name="Description" content="B">', [2]], ['<head>\n<meta name="description" content="">', [2]]],
  },
  'meta-description-length': {
    ok: [`<meta name="description" content="${long(160)}">`, `<meta name="description" content=" ${'😀'.repeat(160)} ">`],
    bad: [[`<head>\n<meta name="description" content="${long(161)}">`, [2]]],
  },
  canonical: {
    ok: ['<link rel="stylesheet" href="style.css">', '<link rel="canonical" href="https://example.com/">', '<link rel="CANONICAL" href="HTTP://example.com/a">'],
    bad: [['<head>\n<link rel="canonical" href="/about.html">', [2]], ['<link rel="canonical" href="https://a.example/">\n<link rel="canonical" href="https://b.example/">', [2]],
      ['<link rel="canonical">', [1]], ['<link rel=canonical href="//example.com/">', [1]],
      ['<link rel="canonical" href="ftp://example.com/">', [1]], ['<link rel="canonical" href="mailto:a@example.com">', [1]], ['<link rel="alternate canonical" href="about.html">', [1]]],
  },
  'robots-noindex': {
    ok: ['<meta name="robots" content="index, follow">'],
    bad: [['<head>\n<meta name="robots" content="NOINDEX, nofollow">', [2]]],
  },
  'open-graph': {
    ok: ['<meta property="og:title" content="T"><meta property="og:description" content="D">', '<meta property="OG:Title" content="T"><meta property="og:description" content="D">'],
    bad: [['<p>neither</p>', [1, 1]], ['<meta property="og:title" content="T">', [1]], ['<head>\n<meta property="og:title" content="">\n<meta property="og:description" content="D">', [2]],
      ['<meta property="og:title" content="T">\n<meta property="og:title" content=" ">\n<meta property="og:description" content="D">', [2]]],
  },
  'local-links': {
    ok: ['<link rel="stylesheet" href="style.css"><img src="img/a.png"><a href="about/">About</a><a href="about">About</a><a href="/img/a.png">Picture</a>'
      + '<a href="https://example.com/x">out</a><a href="mailto:a@example.com">mail</a><a href="tel:+1">call</a><img src="data:image/png;base64,AAAA"><script src="//cdn.example/x.js"></script>'
      + '<a href="#part">part</a><a href="">this page</a><a href="?page=2">next</a><a href="index.html">home</a><img srcset="img/a.png 1x, /img/a.png 2x">'],
    bad: [['<p>\n<img src="missing.png">', [2]], ['<a href="about/team.html">Team</a>', [1]], ['<picture><source srcset="img/a.png 1x, img/b.png 2x"></picture>', [1]],
      ['<script src="app.js"></script>\n<video src="a.mp4"></video>\n<audio src="a.mp3"></audio>\n<iframe src="frame.html"></iframe>\n<link href="print.css">', [1, 2, 3, 4, 5]], ['<a href="IMG/a.png">case</a>', [1]], ['<video controls>\n<source src="missing.webm"></video>', [2]]],
  },
  'fragment-target': {
    ok: ['<a href="#part">Go</a><h2 id="part">Part</h2>', '<a href="#">Top</a>', '<a href="#old">Go</a><a name="old"></a>', '<a href="#top">Top</a>', '<a href="#caf%C3%A9">Go</a><p id="café"></p>',
      '<a href="other.html#gone">Another page</a>'],
    bad: [['<p>\n<a href="#gone">Go</a>', [2]], ['<h2 id="Part"></h2><a href="#part">Go</a>', [1]]],
  },
  'json-ld': {
    ok: ['<script type="application/ld+json">{"@context":"https://schema.org","@type":"Person"}</script>', '<script type="application/ld+json; charset=utf-8">[]</script>', '<script>not { json</script>'],
    bad: [['<head>\n<script type="application/ld+json">{"a": }</script>', [2]], ['<script type="application/ld+json"></script>', [1]], ['<script type="Application/LD+JSON">{\'a\': 1}</script>', [1]]],
  },
  'img-size': {
    ok: ['<img src="a.png" alt="" width="640" height="480">'],
    bad: [['<p>\n<img src="a.png" alt="" width="640">', [2]], ['<img alt="" width="100%" height="auto">', [1]], ['<img alt="" width="1.5" height="2">', [1]]],
  },
  'external-resource': {
    ok: ['<a href="https://example.com/">An ordinary link</a><link rel="canonical" href="https://example.com/"><link rel="alternate" href="https://example.com/feed">'
      + '<link rel="stylesheet" href="style.css"><img src="a.png"><p style="background: url(img/bg.png)">x</p><style>p { background: url("img/bg.png") } @import "print.css";</style>', '<style>@import https://x.example/unquoted.css;</style>'],
    bad: [['<p>\n<img src="https://cdn.example/a.png">', [2]], ['<script src="//cdn.example/a.js"></script>', [1]], ['<iframe src="HTTP://example.com/" title="x"></iframe>', [1]],
      ['<video src="https://v.example/a.mp4"></video>\n<audio src="https://v.example/a.mp3"></audio>', [1, 2]], ['<picture><source srcset="https://i.example/a.webp 1x, b.webp 2x"></picture>', [1]], ['<audio controls>\n<source src="https://v.example/a.ogg"></audio>', [2]],
      ['<object data="https://o.example/x"></object>\n<embed src="https://o.example/y">', [1, 2]],
      ...['stylesheet', 'shortcut icon', 'preload', 'modulepreload', 'manifest', 'PREFETCH'].map((rel) => [`<link rel="${rel}" href="https://f.example/x">`, [1]]),
      ['<p style="background:url( \'https://i.example/bg.png\' )">x</p>', [1]],
      ['<style>\nbody { color: red }\n.hero { background: URL(//i.example/bg.png) }\n@import "https://f.example/a.css";\n</style>', [3, 4]],
      ['<img src="\\\\other.example\\a.png">', [1]], ['<img src=" &#104;ttps://x.example/a.png">', [1]]],
  },
  script: {
    ok: ['<script type="application/ld+json">{}</script><a href="page.html" title="on the page">x</a><p data-onclick="y" class="on">text</p>'],
    bad: [['<p>\n<script>draw()</script>', [2]]],
  },
  'form-action': {
    ok: ['<form action="send.php"></form><form></form><form action="/contact"></form><form action="javascript:void(0)"></form>'],
    bad: [['<p>\n<form action="https://collect.example/x">', [2]], ['<form action="//collect.example/x">', [1]], ['<form action="mailto:a@example.com">', [1]],
      ['<form action="send.php">\n<button formaction="https://other.example/">Go</button></form>', [2]]],
  },
  'meta-refresh': {
    ok: ['<meta http-equiv="content-type" content="text/html">'],
    bad: [['<head>\n<meta http-equiv="Refresh" content="0; url=https://example.com/">', [2]]],
  },
};

const GOOD_FILES = ['index.html', 'css/style.css', 'favicon.ico', 'img/storefront.jpg', 'about/index.html', 'thanks.html'];
const GOOD = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Harbor Street Bakery</title>
  <meta name="description" content="Fresh bread and pastries baked every morning on Harbor Street.">
  <link rel="canonical" href="https://harborstreet.example/">
  <meta property="og:title" content="Harbor Street Bakery">
  <meta property="og:description" content="Fresh bread and pastries baked every morning.">
  <link rel="stylesheet" href="css/style.css">
  <link rel="icon" href="favicon.ico">
  <script type="application/ld+json">
  { "@context": "https://schema.org", "@type": "Bakery", "name": "Harbor Street Bakery" }
  </script>
</head>
<body>
  <!-- <script src="https://old.example/tracker.js"></script> -->
  <header>
    <nav aria-label="Sections">
      <a href="#menu">Menu</a>
      <a href="#visit">Visit</a>
      <a href="about/">About us</a>
      <a href="https://maps.example/harbor-street">Map</a>
    </nav>
  </header>
  <main>
    <h1>Harbor Street Bakery</h1>
    <img src="img/storefront.jpg" alt="The bakery's front window" width="800" height="450">
    <h2 id="menu">Menu</h2>
    <table>
      <tr><th>Item</th><th>Price</th></tr>
      <tr><td>Sourdough loaf</td><td>6.00</td></tr>
    </table>
    <h2 id="visit">Visit</h2>
    <h3>Write to us</h3>
    <form action="thanks.html" method="get">
      <label for="name">Your name</label>
      <input id="name" name="name" type="text">
      <label>Message <textarea name="message"></textarea></label>
      <label for="topic">Topic</label>
      <select id="topic" name="topic"><option>Order</option><option>Other</option></select>
      <button type="submit">Send</button>
    </form>
  </main>
  <footer><p>Open every day, 7 to 3. <a href="mailto:hello@harborstreet.example">Write to us</a></p></footer>
</body>
</html>
`;

test('the module gives the rule list, the limit and the sentence about what the rules are', () => {
  assert.equal(RULES_VERSION, 2);
  assert.equal(MAX_BYTES, 512 * 1024);
  assert.equal(SAYS, 'These are named static rules. A page that passes them is not thereby accessible, and nothing here measures contrast, keyboard use, screen readers, speed or search ranking.');
  assert.deepEqual(RULES.map((r) => `${r.group} ${r.id}`), [
    'accessibility html-lang', 'accessibility img-alt', 'accessibility control-label', 'accessibility button-name', 'accessibility link-name', 'accessibility one-h1',
    'accessibility heading-order', 'accessibility duplicate-id', 'accessibility aria-reference', 'accessibility tabindex-positive', 'accessibility viewport-zoom',
    'accessibility iframe-title', 'accessibility table-headers', 'accessibility main-landmark',
    'seo title', 'seo title-length', 'seo meta-description', 'seo meta-description-length', 'seo canonical', 'seo robots-noindex', 'seo open-graph', 'seo local-links',
    'seo fragment-target', 'seo json-ld', 'seo img-size',
    'safety external-resource', 'safety script', 'safety form-action', 'safety meta-refresh',
  ]);
  for (const r of RULES) {
    assert.deepEqual(Object.keys(r), ['id', 'group', 'title']);
    assert.match(r.title, /^[A-Z][^—.]{5,58}$/, `${r.id} has a short plain title`);
    assert.doesNotMatch(r.title, /\b(secure|safe|compliant|accessible)\b/i);
  }
  assert.ok(Object.isFrozen(RULES) && RULES.every(Object.isFrozen));
});

test('every rule has a page that passes it and a page it finds', () => {
  assert.deepEqual(Object.keys(CASES).sort(), [...IDS].sort());
  for (const id of IDS) assert.ok(CASES[id].ok.length && CASES[id].bad.length, `${id} has both cases`);
});

for (const id of IDS) {
  test(`${id}: passes the pages that keep the rule, and finds the others on the right line`, () => {
    const { ok, bad } = CASES[id] || { ok: [], bad: [] };
    for (const html of ok) {
      const out = check(html, { files: SITE });
      assert.deepEqual(of(out, id), [], `nothing to find in ${html.slice(0, 90)}`);
      assert.ok(out.passed.includes(id));
    }
    for (const [html, at] of bad) {
      const out = check(html, { files: SITE });
      assert.deepEqual(lines(out, id), at, `the lines found in ${html.slice(0, 90)}`);
      assert.ok(!out.passed.includes(id));
      for (const f of of(out, id)) {
        assert.deepEqual(Object.keys(f), ['rule', 'group', 'line', 'text']);
        assert.equal(f.group, GROUP.get(id));
        assert.match(f.text, /^[A-Z0-9][^—]*\.$/, 'a plain sentence');
      }
    }
  });
}

test('a complete one-page site has nothing to find and passes every rule', () => {
  const out = check(GOOD, { page: 'index.html', files: GOOD_FILES });
  assert.deepEqual(out, { rulesVersion: 2, page: 'index.html', findings: [], total: 0, cut: false, passed: IDS, notRead: [], limits: [] });
});

test('a finding names the element, quotes at most 80 characters, and has no control characters', () => {
  assert.equal(of(check('<img src="hero.png">'), 'img-alt')[0].text, 'An image has no alt attribute: <img src="hero.png">.');
  const wide = of(check(`<img src="${long(300)}.png">`), 'img-alt')[0].text;
  const quoted = wide.slice('An image has no alt attribute: '.length, -1);
  assert.equal(quoted.length, 80);
  assert.equal(quoted, `<img src="${long(69)}…`);
  const odd = of(check('<img\n\tsrc="a\u0000b\u001b[31m.png"\r\ndata-x="\u202egnp.exe">'), 'img-alt')[0].text;
  assert.doesNotMatch(odd, /[\x00-\x1f\x7f-\x9f\u202e]/);
  assert.equal(odd, 'An image has no alt attribute: <img  src="a b [31m.png"  data-x=" gnp.exe">.');
  // A cut never leaves half of a character behind.
  const pair = of(check(`<img src="${long(68)}😀😀😀">`), 'img-alt')[0].text;
  assert.ok(pair.endsWith(`${long(68)}….`));
  // Ids, paths and hosts from the page are cut and cleaned the same way.
  const id = `i\u0007\u202e${long(60)}`;
  const hostile = check(`<p id="${id}"></p><p id="${id}" aria-describedby="${id}x"></p><label for="${id}y"></label><a href="#${id}z">go</a>`
    + `<a href="${long(200)}.html">far</a><form action="https://${long(300)}.example/"></form>`).findings;
  for (const rule of ['duplicate-id', 'aria-reference', 'fragment-target', 'local-links', 'form-action']) assert.ok(hostile.some((f) => f.rule === rule), rule);
  for (const { text } of hostile) {
    assert.doesNotMatch(text, /[\x00-\x1f\x7f-\x9f\u202e]/);
    assert.ok(text.length < 330, text);
  }
});

test('a title finding says which way the title is wrong', () => {
  const says = (html) => of(check(html), 'title').map((f) => `${f.line} ${f.text}`);
  assert.deepEqual(says('<p>text</p>'), ['1 The page has no title in its head.']);
  assert.deepEqual(says('<head><title>A</title>\n<title>B</title></head>'), ['2 The page has more than one title: <title>.']);
  assert.deepEqual(says('<head>\n<title> </title></head>'), ['2 The page title is empty: <title>.']);
  assert.deepEqual(says('<body><p>text</p>\n<title>Late</title>'), ['2 A title is outside the head: <title>.']);
});

test('an element that cannot hold anything is closed where it stands', () => {
  for (const name of ['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']) {
    const out = check(`<${name}><table><tr></${name}><th>Name</th></tr></table>`);
    assert.deepEqual(of(out, 'table-headers'), [], `a stray </${name}> closes nothing`);
  }
});

test('findings come by line, then in the order of the rule list', () => {
  const out = check('<html>\n<body>\n<img src="https://x.example/a.png">\n<h1>A</h1><h1>B</h1>\n<img src="a.png">', { files: ['a.png'] });
  const order = out.findings.map((f) => [f.line, IDS.indexOf(f.rule)]);
  assert.deepEqual(order, [...order].sort((a, b) => a[0] - b[0] || a[1] - b[1]));
  assert.deepEqual(out.findings.filter((f) => f.line === 3).map((f) => f.rule), ['img-alt', 'img-size', 'external-resource']);
  assert.deepEqual(out.findings.filter((f) => f.line > 3).map((f) => `${f.line} ${f.rule}`), ['4 one-h1', '5 img-alt', '5 img-size']);
  assert.deepEqual(out.passed, IDS.filter((id) => !out.findings.some((f) => f.rule === id)));
});

test('the tokenizer reads names, attributes, comments and the doctype as a browser does', () => {
  assert.deepEqual(tokenize('<!DOCTYPE html><DIV Class="A" ID=main hidden data-x=\'1\'>Hi</DIV>'), [
    { type: 'doctype', text: 'html', line: 1 },
    { type: 'start', name: 'div', attrs: { class: 'A', id: 'main', hidden: '', 'data-x': '1' }, selfClosing: false, line: 1 },
    { type: 'text', text: 'Hi', line: 1 },
    { type: 'end', name: 'div', line: 1 },
  ]);
  // A ">" inside quotes does not end the tag, the first of two attributes wins, and values are decoded.
  assert.deepEqual(tokenize('<a title="a > b" href=\'x>y\' HREF="second" alt = "Tom &amp; Jerry&#39;s &lt;&gt;&quot;&apos;&nbsp;&#x41;&#66">')[0].attrs,
    { title: 'a > b', href: 'x>y', alt: 'Tom & Jerry\'s <>"\'\u00a0AB' });
  assert.deepEqual(tokenize('<p a=b/c d=1/>')[0], { type: 'start', name: 'p', attrs: { a: 'b/c', d: '1/' }, selfClosing: false, line: 1 });
  assert.deepEqual(tokenize('<input disabled value = unquoted required>')[0].attrs, { disabled: '', value: 'unquoted', required: '' });
  // Void elements, with and without the closing slash.
  assert.deepEqual(tokenize('<br><br/><img src="a.png" /><hr / >').map((t) => [t.name, t.selfClosing]), [['br', false], ['br', true], ['img', true], ['hr', false]]);
  // Comments, including one that holds tags and the forms a browser also closes.
  assert.deepEqual(names('a<!-- <b>not a tag</b> -->b<!---->c<!-->d<!--->e<!-- x --!>f<!-- - -- >g'), ['text:a', 'comment: <b>not a tag</b> ', 'text:b', 'comment:', 'text:c', 'comment:', 'text:d', 'comment:', 'text:e',
    'comment: x ', 'text:f', 'comment: - -- >g']);
  assert.deepEqual(names('<!-- a --!>b-->c<!-- d -->e--!>'), ['comment: a ', 'text:b-->c', 'comment: d ', 'text:e--!>']);
  assert.deepEqual(names('<?xml version="1.0"?><![CDATA[x]]><!x></>y</ z>'), ['comment:?xml version="1.0"?', 'comment:[CDATA[x]]', 'comment:x', 'text:y', 'comment: z']);
  // What is not a reference stays as written.
  assert.deepEqual(names('AT&T &amp &unknown; &#; &#x; &#0; &#xD800; &#1114112; &Tab;|&NewLine;|&colon;&sol;&bsol;'), ['text:AT&T &amp &unknown; &#; &#x; \ufffd \ufffd \ufffd \t|\n|:/\\']);
  // Names that would be found on every object are attributes like any other.
  const odd = tokenize('<p __proto__="x" constructor="y" toString>')[0].attrs;
  assert.deepEqual(Object.keys(odd), ['__proto__', 'constructor', 'tostring']);
  assert.equal(Object.getPrototypeOf(odd), Object.prototype);
  assert.equal({}.x, undefined);
  // Only A to Z are lowered: a Kelvin sign is not the letter k.
  assert.equal(tokenize('<lin\u212a rel=x>')[0].name, 'lin\u212a');
});

test('script and style are text as written, title and textarea are text with references decoded', () => {
  assert.deepEqual(names('<script>if (a</div>b && "<p>") { x = "&amp;" }</script><p>'), ['start:script', 'text:if (a</div>b && "<p>") { x = "&amp;" }', 'end:script', 'start:p']);
  assert.deepEqual(names('<STYLE>a > b { content: "</p>&lt;" }</sTyLe >x'), ['start:style', 'text:a > b { content: "</p>&lt;" }', 'end:style', 'text:x']);
  assert.deepEqual(names('<script></scripty></script>'), ['start:script', 'text:</scripty>', 'end:script']);
  assert.deepEqual(names('<title>Tom &amp; Jerry &lt;b&gt; <b></title>'), ['start:title', 'text:Tom & Jerry <b> <b>', 'end:title']);
  assert.deepEqual(names('<textarea><p>&quot;x&quot;</p></textarea>'), ['start:textarea', 'text:<p>"x"</p>', 'end:textarea']);
  assert.deepEqual(names('<iframe><a href="x"></iframe><xmp><b></xmp><noembed><i></noembed><noframes><u></noframes>'), ['start:iframe', 'text:<a href="x">', 'end:iframe', 'start:xmp', 'text:<b>', 'end:xmp',
    'start:noembed', 'text:<i>', 'end:noembed', 'start:noframes', 'text:<u>', 'end:noframes']);
  // Never closed: the rest of the page is its text.
  assert.deepEqual(names('<script>a<b</p>'), ['start:script', 'text:a<b</p>']);
  assert.deepEqual(names('<p>a &amp; b &lt; c</p>'), ['start:p', 'text:a & b < c', 'end:p']);
});

test('every token carries the line it starts on', () => {
  const page = '<!doctype html>\n<html>\n<head>\n  <title>\nTwo lines</title>\n</head>\n<body\n  class="x"\n>\n<!-- a\ncomment -->\n<p>one\ntwo</p><script>\n1\n</script>\r\n<img>';
  assert.deepEqual(tokenize(page).filter((t) => t.type !== 'text' || t.text.trim()).map((t) => `${t.line} ${t.type} ${t.name || ''}`.trim()), [
    '1 doctype', '2 start html', '3 start head', '4 start title', '4 text', '5 end title', '6 end head', '7 start body', '10 comment', '12 start p', '12 text', '13 end p',
    '13 start script', '13 text', '15 end script', '16 start img',
  ]);
  const out = check(page);
  assert.deepEqual(lines(out, 'html-lang'), [2]);
  assert.deepEqual(lines(out, 'script'), [13]);
  assert.deepEqual(lines(out, 'img-alt'), [16]);
});

test('a broken page is read to its end and nothing throws', () => {
  assert.deepEqual(tokenize('<p>text<img src="a.png" alt="unclosed').at(-1), { type: 'start', name: 'img', attrs: { src: 'a.png', alt: 'unclosed' }, selfClosing: false, line: 1 });
  assert.deepEqual(names('a < b <'), ['text:a < b <']);
  assert.deepEqual(names('<'), ['text:<']);
  assert.deepEqual(names('</'), ['text:</']);
  assert.deepEqual(names('x<!--'), ['text:x', 'comment:']);
  assert.deepEqual(names('<!doctype'), ['doctype:']);
  assert.deepEqual(names('<a'), ['start:a']);
  assert.deepEqual(names('</a'), ['end:a']);
  assert.deepEqual(names('<p \u0000a\u0000="\u0000">\u0000</p>'), ['start:p', 'text:\u0000', 'end:p']);
  assert.deepEqual(tokenize(''), []);
  for (const odd of [undefined, null, 7, {}, ['<p>']]) {
    assert.deepEqual(tokenize(odd), []);
    assert.equal(check(odd).findings.length, check('').findings.length);
  }
  assert.equal(check('<p>', null).page, 'index.html');
  assert.equal(check('<a href="x.html">x</a>', { page: 7, files: 'x.html' }).page, 'index.html');
  assert.deepEqual(lines(check('<a href="x.html">x</a>', { files: [null, 7, 'x.html'] }), 'local-links'), []);
  // A list entry that is not a string is no file name, however it would print.
  assert.deepEqual(lines(check('<a href="img">x</a>', { files: [['img/a.png'], { toString: () => 'img/b.png' }] }), 'local-links'), [1]);
  // Every way of cutting a page short, and the same with a NUL byte put in.
  const page = `${GOOD}<svg><a href="x"/><title>t</title></svg><table><th></table><style>a{b:url(http://x.example/)}</style><img srcset="a 1x,b,, c(1,2) 2x" style="x:url('//y')">`
    + '<base href="/"><a href="%zz">z</a><form action="//h">&#x110000;&#xZ;&';
  for (let cut = 0; cut <= page.length; cut++) {
    const part = page.slice(0, cut);
    assert.doesNotThrow(() => { check(part); check(`${part}\u0000`); tokenize(part); }, `cut at ${cut}`);
  }
  const big = `<div class="row" data-x='${'\u0000'.repeat(1000)}'>${'word < and > & '.repeat(60)}</div>\n`.repeat(2800);
  assert.ok(Buffer.byteLength(big) > 5 * 1024 * 1024);
  assert.equal(tokenize(big).length, 2800 * 4);
  assert.equal(check(big).rulesVersion, 2);
});

test('a hostile page costs time in proportion to its size', () => {
  const N = 300000;
  const hostile = (n) => ({
    'less-than signs': '<'.repeat(n),
    'double quotes': '"'.repeat(n),
    'a quote never closed in a tag': `<a href="${'"'.repeat(n).replace(/"/g, 'x')}`,
    'tags that each open a quote': '<a b="'.repeat(n / 6),
    'tags that each open a single quote': '<a b=\''.repeat(n / 6),
    'quotes in the place of attribute names': '<a "'.repeat(n / 4),
    'comments never closed': '<!--'.repeat(n / 4),
    'comments closed the other way': '<!-- --!>'.repeat(n / 9),
    'comments, with one odd end far away': `${'<!--x-->'.repeat(n / 8)}--!>`,
    ampersands: '&'.repeat(n),
    'references never ended': '&#'.repeat(n / 2) + '&#x'.repeat(n / 3),
    'end tags of nothing': '</'.repeat(n / 2) + '</>'.repeat(n / 3),
    'a script that looks closed': `<script>${'</scrip'.repeat(n / 7)}`,
    'elements never closed': '<a href=x><table><button><svg>'.repeat(n / 30),
    'end tags far from their start': '<div>'.repeat(n / 10) + '</p>'.repeat(n / 10),
    'spaces after url(': `<style>${`url(${' '.repeat(50)}`.repeat(n / 54)}</style><p style="${'url( '.repeat(n / 5)}">`,
    'a srcset of commas': `<img srcset="${','.repeat(n)}x"><img srcset="${'a,, '.repeat(n / 4)}">`,
    'one long address': `<a href="${'../'.repeat(n / 3)}">x</a><img src="${'%41'.repeat(n / 3)}">`,
    'spaces in a viewport line': `<meta name="viewport" content="${' '.repeat(n)}=${' '.repeat(n)}">`,
    'many ids named at once': `<p aria-labelledby="${'x '.repeat(n / 2)}">`,
    'line breaks': '\n<p>\n'.repeat(n / 5),
    'structured data nested very deep': `<script type="application/ld+json">${'['.repeat(n)}`,
    'references in one attribute': `<a href="${'&#106;&colon;&amp;'.repeat(n / 18)}">x</a>`,
  });
  for (const [what, page] of Object.entries(hostile(N))) {
    assert.ok(page.length >= N * 0.9, `${what} is a large page`);
    const make = (n) => (n === N ? page : hostile(n)[what]);
    quick(`tokenize with ${what}`, 1000, tokenize, make, N);
    quick(`check with ${what}`, 1000, check, make, N);
  }
});

test('at most 200 findings are listed, each of them a real one, and total counts them all', () => {
  const img = '<img alt="" src="a.png" width="1" height="1">\n';
  const page = (n, end = '') => `<html lang="en">\n${img.repeat(n)}${end}`;
  // With no file list every image is a finding, on top of what a page this bare always gets.
  const bare = check(page(0), { files: [] }).findings.length;
  assert.ok(bare > 0 && bare < 20);
  for (const n of [199 - bare, 200 - bare]) {
    const out = check(page(n), { files: [] });
    assert.deepEqual([out.findings.length, out.total], [bare + n, bare + n]);
  }
  const fine = check(page(260, '<script>late()</script>'), { files: ['a.png'] });
  assert.deepEqual([fine.findings.length, fine.total], [bare + 1, bare + 1]);
  const over = check(page(260, '<script>late()</script>'), { files: [] });
  assert.deepEqual([over.findings.length, over.total], [200, bare + 260 + 1]);
  // The 200th is the finding that stands there, and no note is written over it.
  assert.deepEqual(over.findings[199], { rule: 'local-links', group: 'seo', line: 201 - bare,
    text: 'An address points at a file that is not in the site (a.png): <img alt="" src="a.png" width="1" height="1">.' });
  assert.ok(over.findings.every((f) => !f.text.includes('left out')));
  // The script is past the 200th finding, and its rule still does not count as passed.
  assert.deepEqual(lines(over, 'script'), []);
  assert.ok(!over.passed.includes('script') && !over.passed.includes('local-links'));
  assert.deepEqual(over.passed, fine.passed.filter((id) => id !== 'local-links'));
  assert.deepEqual([over.cut, over.notRead], [false, []]);
});

test('a page over the size limit is read up to the limit, and the report says what was not read', () => {
  const SAID = ['Only the first 512 KB of this page were read, so make the page smaller to have all of it checked.'];
  const head = '<html lang="en"><h1>T</h1>';
  const tail = '<script>late()</script><h1>second</h1>';
  const fits = head + ' '.repeat(MAX_BYTES - head.length - tail.length) + tail;
  assert.equal(Buffer.byteLength(fits), MAX_BYTES);
  const whole = check(fits);
  assert.deepEqual([whole.limits, whole.cut, whole.notRead], [[], false, []]);
  assert.deepEqual([lines(whole, 'script').length, lines(whole, 'one-h1').length], [1, 1]);
  assert.deepEqual([check(`${fits}x`).limits, check(`${fits}x`).cut], [SAID, true]);
  // What is past the limit is not read: no finding comes from it, and a rule it could fail has
  // not passed. Nor is the page said to lack what the part not read may hold.
  const past = check(head + ' '.repeat(MAX_BYTES - head.length) + tail);
  assert.deepEqual([past.limits, past.cut, past.findings], [SAID, true, []]);
  assert.deepEqual(past.passed, ['html-lang', 'title-length']);
  assert.deepEqual(past.notRead, IDS.filter((id) => !past.passed.includes(id)));
  // The head decides little: the language, the length of its title, the length of a description.
  const pad = ' '.repeat(MAX_BYTES);
  const full = check(`<html><head><title>${long(70)}</title><meta name="description" content="A page."></head><body><p>x</p>${pad}`);
  assert.deepEqual(full.findings.map((f) => f.rule), ['html-lang', 'title-length']);
  assert.deepEqual(full.passed, ['meta-description-length']);
  assert.deepEqual(full.notRead, IDS.filter((id) => !['html-lang', 'title-length', 'meta-description-length'].includes(id)));
  assert.deepEqual(check(`<html lang="en"><head><title>T</title>${pad}`).passed, ['html-lang']);
  assert.deepEqual(check(`<p>x</p>${pad}`).passed, ['title-length']);
  // An id, a label or a target may be in the part not read. A field with no id cannot get a label there.
  const refs = '<html lang="en"><a href="#contact">Contact</a><label for="mail">Mail</label><p aria-describedby="note">x</p><input id="late">';
  assert.deepEqual(['fragment-target', 'aria-reference', 'control-label'].map((id) => lines(check(refs), id).length), [1, 2, 1]);
  assert.deepEqual(check(`${refs}${pad}<p id="contact">c</p><input id="mail"><p id="note">n</p><label for="late">Late</label>`).findings, []);
  assert.deepEqual(check(`<input name="q">${pad}`).findings.map((f) => f.rule), ['control-label']);
  // What is still open at the cut may be closed in the part not read.
  assert.deepEqual(check(`<a href="index.html">${pad}Home</a>`).findings, []);
  assert.deepEqual(check(`<script type="application/ld+json">{"name": "${long(MAX_BYTES)}"}</script>`).findings, []);
  // The limit is exact: a script tag is found when all eight of its characters are inside it,
  // and a tag the cut went through is not read as a tag.
  const ending = (bytes) => check(`${' '.repeat(MAX_BYTES - bytes)}<script>late()</script>`);
  assert.deepEqual(lines(ending(8), 'script'), [1]);
  assert.deepEqual(lines(ending(7), 'script'), []);
  const img = '<img src="img/a.png" alt="A photo of the quay" width="10" height="10">';
  for (const kept of [5, 20, img.length - 1]) assert.deepEqual(check(' '.repeat(MAX_BYTES - kept) + img, { files: SITE }).findings, [], `${kept} characters of an image tag`);
  assert.deepEqual(check(`${' '.repeat(MAX_BYTES - 7)}<img x>y`).findings.map((f) => f.rule), ['img-alt', 'img-size']);
  // The limit counts bytes, not characters.
  const wide = head + 'é'.repeat(MAX_BYTES / 2) + tail;
  assert.ok(wide.length < MAX_BYTES && Buffer.byteLength(wide) > MAX_BYTES);
  assert.deepEqual(check(wide).limits, SAID);
  assert.deepEqual(lines(check(wide), 'script'), []);
  // A character is never cut in two: three bytes are left here, and the next character needs four.
  const cutAt = (spaces) => checkStyle(`${' '.repeat(spaces)}url(https://x.test/😀😀😀)`).findings[0].text;
  assert.ok(cutAt(MAX_BYTES - 22).includes('(https://x.test/)'));
  assert.ok(cutAt(MAX_BYTES - 23).includes('(https://x.test/😀)'));
  assert.deepEqual(check('<p>x</p>'.repeat(700000)).limits, SAID);
});

test('local addresses are followed from the page\'s folder to a file of the site', () => {
  const files = ['index.html', 'style.css', 'about/team.html', 'about/img/a.png', 'about/docs/index.html', 'about/img/a b.png', 'about/100%.txt', 'top.css'];
  const at = (address, opts = { page: 'about/team.html', files }) => of(check(`<link rel="stylesheet" href="${address}">`, opts), 'local-links').map((f) => f.text);
  for (const good of ['../style.css', './img/a.png?x=1#y', 'docs/', 'docs', 'img/a%20b.png', 'team.html', '', '#part', '?q=1', '/about/img/a.png', '../about/./img/../img/a.png', '..', '../',
    '100%25.txt', 'img\\a.png', ' \n../sty\tle.css ', 'https://example.com/a.css', 'HTTP://example.com/', '//example.com/a.css', 'mailto:a@example.com', 'tel:+123', 'data:text/css,a%7B%7D']) {
    assert.deepEqual(at(good), [], `${JSON.stringify(good)} leads to a file`);
  }
  const quote = (address) => `<link rel="stylesheet" href="${address}">.`;
  assert.deepEqual(at('../../outside.css'), [`An address points outside the site folder: ${quote('../../outside.css')}`]);
  assert.deepEqual(at('/../top.css'), [`An address points outside the site folder: ${quote('/../top.css')}`]);
  assert.deepEqual(at('..%2F..%2Foutside.css'), [`An address points outside the site folder: ${quote('..%2F..%2Foutside.css')}`]);
  assert.deepEqual(at('%2e%2e/%2e%2e/outside.css'), [`An address points outside the site folder: ${quote('%2e%2e/%2e%2e/outside.css')}`]);
  assert.deepEqual(at('%zz'), [`An address has a malformed % escape: ${quote('%zz')}`]);
  assert.deepEqual(at('img/a%2.png'), [`An address has a malformed % escape: ${quote('img/a%2.png')}`]);
  assert.deepEqual(at('img/%ff.png'), [`An address has a malformed % escape: ${quote('img/%ff.png')}`]);
  assert.deepEqual(at('img/a b.png'), []);
  assert.deepEqual(at('style.css'), [`An address points at a file that is not in the site (about/style.css): ${quote('style.css')}`]);
  assert.deepEqual(at('img/'), [`An address points at a file that is not in the site (about/img/index.html): ${quote('img/')}`]);
  assert.deepEqual(at('img'), [`An address points at a file that is not in the site (about/img/index.html): ${quote('img')}`]);
  assert.deepEqual(at('img/a%2520b.png'), [`An address points at a file that is not in the site (about/img/a%20b.png): ${quote('img/a%2520b.png')}`]);
  assert.deepEqual(at('do'), [`An address points at a file that is not in the site (about/do): ${quote('do')}`]);
  assert.deepEqual(at('/'), []);
  assert.deepEqual(at('/', { page: 'about/team.html', files: ['about/team.html'] }), [`An address points at a file that is not in the site (index.html): ${quote('/')}`]);
  // The page is a file of the site even when the list leaves it out, and the default page is index.html.
  assert.deepEqual(at('team.html', { page: 'about/team.html', files: [] }), []);
  assert.deepEqual(at('index.html', {}), []);
  assert.deepEqual(lines(check('<a href="./">home</a><a href="index.html">home</a><a href="/">home</a>'), 'local-links'), []);
  // A file wins over a folder of the same name, and an odd spelling of the page's own path changes nothing.
  assert.deepEqual(at('docs', { page: 'about/team.html', files: ['about/docs', 'about/docs/x.html'] }), []);
  assert.deepEqual(at('../style.css', { page: './about//team.html', files }), []);
  // Each candidate of a srcset is an address of its own.
  const set = check('<img srcset="img/a.png 1x, img/missing.png 2x,../../out.png 3x, https://x.example/a.png 4x, img/a%20b.png" sizes="(min-width: 1px) 1px, 2px">', { page: 'about/team.html', files });
  assert.deepEqual(of(set, 'local-links').map((f) => f.text.split(':')[0]), ['An address points at a file that is not in the site (about/img/missing.png)', 'An address points outside the site folder']);
  assert.equal(of(set, 'external-resource').length, 1);
  const commas = check('<img alt="" srcset="img/a.png, img/a%20b.png 2x (1, 2), team.html 3x">', { page: 'about/team.html', files });
  assert.deepEqual(of(commas, 'local-links'), []);
  // A base element moves every address, and the report says the addresses were read without it.
  assert.deepEqual(check('<base href="https://other.example/"><img src="a.png">', { files: ['a.png'] }).limits,
    ['This page has a base element, which changes where its addresses point, and the addresses were read as if it were not there.']);
  assert.deepEqual(check('<base target="_blank"><img src="a.png">', { files: ['a.png'] }).limits, []);
});

test('scripts are found as tags, as attributes that start with on, and as javascript: addresses', () => {
  const TEXT = 'This page has a script. The preview draws pages with scripts off, so what the script changes is not in the picture.';
  const found = (html) => of(check(html), 'script').map((f) => { assert.equal(f.text, TEXT); return f.line; });
  for (const bad of ['<a href="JaVaScRiPt:alert(1)">x</a>', '<a href=" javascript:x">x</a>', '<a href="java\nscript:x">x</a>', '<a href="\tjava\r\nscr\tipt:x">x</a>', '<button onclick="go()">Go</button>',
    '<script src="app.js"></script>', '<script>draw()</script>', '<SCRIPT type="module">x</SCRIPT>', '<body ONLOAD=x()>', '<img src=x onerror=x()>',
    '<iframe src="javascript:x"></iframe>', '<a href="&#106;avascript:x">x</a>', '<a href="&#x6A&#97vascript:x">x</a>', '<a href="java&Tab;script&colon;x">x</a>', '<a href="\u0001\u001f javascript:x">x</a>',
    '<svg><a xlink:href="javascript:x"><text>x</text></a></svg>', '<form action="javascript:x()"></form>', '<button formaction="JAVASCRIPT:x()">x</button>', '<object data="javascript:x"></object>',
    '<svg><script>x()</script></svg>', '<p onclick>x</p>', '<p onsomethingnew="x()">x</p>', '<p on="tap:x">x</p>', '<script']) {
    assert.deepEqual(found(bad), [1], `${JSON.stringify(bad)} has a script`);
  }
  for (const fine of ['<script type="application/ld+json">{"name": "<script>alert(1)</script>"}', '<script type=" Application/LD+JSON ; charset=utf-8">{}</script>', '<a href="javascript.html">x</a>',
    '<a href="about:blank#javascript:">x</a>', '<a href="x" title="javascript:x" data-href="javascript:x">x</a>', '<p data-on="x" x-onclick="y" class="onclick">x</p>', '<!-- <script>old()</script> -->',
    '<textarea><script>shown()</script></textarea>', '<title><script>shown()</script></title>', '<p>javascript:x and onclick="x" and &lt;script&gt;</p>', '<a href="java&amp;Tab;script:x">x</a>']) {
    assert.deepEqual(found(fine), [], `${JSON.stringify(fine)} has no script`);
  }
  // One finding for each place, on its own line.
  assert.deepEqual(found('<script>a()</script>\n<p onclick="b()" onmouseover="c()">x</p>\n<a href="javascript:d()" onclick="e()">x</a>\n<script type="application/ld+json">{}</script>'), [1, 2, 3]);
  assert.ok(check('<script type="application/ld+json">{}</script>').passed.includes('script'));
});

test('what would load from another site, and where a form sends, is named in the finding', () => {
  const load = (html) => of(check(html), 'external-resource').map((f) => f.text);
  const TAIL = ' The preview does not load it, and a visitor\'s browser would.';
  assert.deepEqual(load('<img src="https://cdn.example/a.png">'), [`An image would load from outside the site (https://cdn.example/a.png).${TAIL}`]);
  assert.deepEqual(load('<script src="//cdn.example/a.js"></script>'), [`A script would load from outside the site (//cdn.example/a.js).${TAIL}`]);
  assert.deepEqual(load('<link rel="stylesheet" href="https://f.example/a.css">'), [`A linked file would load from outside the site (https://f.example/a.css).${TAIL}`]);
  assert.deepEqual(load('<style>@import url("https://f.example/a.css");</style>'), [`A style rule would load from outside the site (https://f.example/a.css).${TAIL}`]);
  assert.deepEqual(load('<style>@import\n  \'//f.example/b.css\' screen;</style>'), [`A style rule would load from outside the site (//f.example/b.css).${TAIL}`]);
  const far = load(`<img src="https://cdn.example/${long(300)}\u0007.png">`)[0];
  assert.equal(far, `An image would load from outside the site (https://cdn.example/${long(120 - 21)}…).${TAIL}`);
  assert.deepEqual(load('<a href="https://example.com/">link</a><img src="http.png"><img src="/local//a.png"><link rel="stylesheet" href="https.css"><p style="--x: \'url(\'">x</p>'), []);
  const sends = (html) => of(check(html), 'form-action').map((f) => f.text);
  assert.deepEqual(sends('<form action="https://collect.example/x?y=1">'), ['This form sends what is typed to collect.example.']);
  assert.deepEqual(sends('<form action="//collect.example:8443/x">'), ['This form sends what is typed to collect.example:8443.']);
  assert.deepEqual(sends('<form action="https://bank.example@collect.example/x">'), ['This form sends what is typed to collect.example.']);
  assert.deepEqual(sends('<form action=" HTTPS:\\\\collect.example\\x">'), ['This form sends what is typed to collect.example.']);
  assert.deepEqual(sends('<form action="mailto:a@example.com">'), ['This form sends what is typed to mailto:a@example.com.']);
  assert.deepEqual(sends('<form action="https://">'), ['This form sends what is typed to https://.']);
  assert.deepEqual(sends('<form action="send.php?to=https://x.example/">'), []);
});

const SENTENCE = /^[A-Z0-9][^\u2014]*\.$/;

test('the slowest page a reviewer found stays quick', () => {
  const links = (n) => '<a href=#%>'.repeat(n), most = Math.floor(MAX_BYTES / 11);
  quick('check with links to a malformed fragment', 1500, check, links, most);
  const out = check(links(most));
  assert.ok(out.total > 40000 && out.findings.length === 200);
});

test('the HTML 4 names of characters are read, and any other name stays as written', () => {
  const text = (html) => tokenize(html)[0].text;
  assert.equal(text('&mdash;&ndash;&hellip;&nbsp;&copy;&middot;&lsquo;&rsquo;&ldquo;&rdquo;&euro;&trade;'), '\u2014\u2013\u2026\u00a0\u00a9\u00b7\u2018\u2019\u201c\u201d\u20ac\u2122');
  assert.equal(text('&frac12;&sup2;&there4;&thetasym;&Alpha;&omega;&yuml;&diams;&quot;&apos;'), '\u00bd\u00b2\u2234\u03d1\u0391\u03c9\u00ff\u2666"\'');
  const written = '&NotEqual; &unknown; &mdash &frac12x; &thetasyms; &12; &;';
  assert.equal(text(written), written);
  const title = 'Quay Bakery &mdash; bread &amp; cakes &middot; Caf&eacute; on the quay';
  assert.deepEqual(lines(check(`<html lang="en"><head><title>${title}</title></head>`), 'title-length'), []);
  assert.match(of(check(`<title>${'&eacute;'.repeat(61)}</title>`), 'title-length')[0].text, /^The page title has 61 characters/);
  assert.deepEqual(lines(check('<a href="caf&eacute;.html">Caf\u00e9</a>', { files: ['caf\u00e9.html'] }), 'local-links'), []);
});

test('the Arabic letter mark is replaced in what a finding quotes', () => {
  const out = check('<img src="a\u061cb.png">', { files: [] });
  assert.ok(out.findings.length > 2);
  for (const f of out.findings) assert.ok(!f.text.includes('\u061c'), f.text);
  assert.ok(of(out, 'img-alt')[0].text.includes('<img src="a b.png">'));
});

test('every attribute that fetches a file is read, for another site and for a missing file', () => {
  const R = 'https://cdn.example/x';
  const from = (html) => of(check(html, { files: SITE }), 'external-resource').map((f) => { assert.match(f.text, SENTENCE); return f.text.split(' would load')[0]; });
  const part = 'A part of an SVG picture';
  for (const [html, what] of [[`<video poster="${R}"></video>`, 'A video poster'], [`<video src="${R}"></video>`, 'A video'], [`<track src="${R}">`, 'A text track'],
    [`<input type="image" alt="Go" src="${R}">`, 'An image button'], [`<svg><image href="${R}"/></svg>`, part], [`<svg><image xlink:href="${R}"/></svg>`, part],
    ['<svg><use href="//cdn.example/s.svg#a"/></svg>', part], [`<svg><filter><feImage xlink:href="${R}"/></filter></svg>`, part], [`<svg><filter><feImage href="${R}"/></filter></svg>`, part],
    [`<table background="${R}"><tr><th>x</th></tr></table>`, 'A background image'], [`<p background="${R}">x</p>`, 'A background image'], [`<object data="${R}"></object>`, 'An embedded object'],
    [`<p style="background: image-set('${R}' 1x)">x</p>`, 'A style rule'], [`<style>a { background: -webkit-image-set("${R}" 1x, url(img/a.png) 2x) }</style>`, 'A style rule'],
    [`<style>a { background: image-set(url(${R}) 1x) }</style>`, 'A style rule']]) {
    assert.deepEqual(from(html), [what], html);
  }
  // An input that is not an image button does not fetch its src.
  assert.deepEqual(from(`<input type="text" aria-label="Name" src="${R}">`), []);
  const gone = (html) => lines(check(html, { files: SITE }), 'local-links');
  for (const html of ['<video poster="missing.jpg"></video>', '<form action="missing.html"></form>', '<map name="m"><area alt="x" href="missing.html"></map>', '<object data="missing.svg"></object>',
    '<track src="missing.vtt">', '<input type="image" alt="Go" src="missing.png">', '<svg><image href="missing.png"/></svg>', '<svg><use xlink:href="missing.svg#a"/></svg>', '<body background="missing.png">',
    '<button formaction="missing.html">Go</button>', '<embed src="missing.swf">']) {
    assert.deepEqual(gone(html), [1], html);
  }
  for (const html of ['<video poster="img/a.png"></video>', '<form action="about/"></form>', '<form action=""></form>', '<form action="?q=1"></form>', '<object data="img/a.png"></object>',
    '<svg><use href="#icon"/></svg>', '<input type="text" aria-label="Name" src="missing.png">', '<map name="m"><area alt="x" href="about/"></map>']) {
    assert.deepEqual(gone(html), [], html);
  }
});

test('a link to this page by its own file name is a jump into the page', () => {
  const at = (html, page) => lines(check(html, { files: SITE, page }), 'fragment-target');
  for (const href of ['index.html#missing', './#missing', '/index.html?x=1#missing', '#missing']) assert.deepEqual(at(`<a href="${href}">x</a>`), [1], href);
  for (const href of ['index.html#missing', './#missing', '../about/#missing', '../about#missing', '/about/index.html#missing']) assert.deepEqual(at(`<a href="${href}">x</a>`, 'about/index.html'), [1], href);
  assert.deepEqual(at('<map name="m"><area alt="x" href="index.html#missing"></map>'), [1]);
  // The target is there, the link leads to another page, or it names no place in the page.
  for (const href of ['index.html#here', 'about/#missing', 'style.css#missing', 'index.html#', 'index.html#top', 'https://example.org/index.html#missing']) assert.deepEqual(at(`<a href="${href}">x</a><p id="here">y</p>`), [], href);
  assert.deepEqual(at('<a href="../index.html#missing">x</a>', 'about/index.html'), []);
});

test('a link that has the browser look up another host or connect to it is named', () => {
  const said = (addr) => `A link element names another host (${addr}). The preview does not contact it, and a visitor's browser would ask for that name or connect to it.`;
  assert.match(said('x'), SENTENCE);
  for (const [html, addr] of [['<link rel="dns-prefetch" href="//fonts.example">', '//fonts.example'], ['<link rel="preconnect" href="https://fonts.example" crossorigin>', 'https://fonts.example'],
    ['<link rel="PRECONNECT dns-prefetch" href=" http://fonts.example ">', 'http://fonts.example']]) {
    assert.deepEqual(of(check(html), 'external-resource').map((f) => f.text), [said(addr)]);
  }
  for (const html of ['<link rel="preconnect" href="/">', '<link rel="dns-prefetch" href="">', '<link rel="author" href="https://fonts.example">']) assert.deepEqual(lines(check(html), 'external-resource'), [], html);
});

test('a script element that holds data is reported in words of its own', () => {
  const RUNS = 'This page has a script. The preview draws pages with scripts off, so what the script changes is not in the picture.';
  const said = (html) => of(check(html), 'script').map((f) => f.text);
  for (const type of ['application/json', 'text/plain', 'text/template', 'text/x-template', 'text/html']) {
    const text = `This page has a script element that holds data (type ${type}). A browser does not run it, but check that it is what you mean.`;
    assert.match(text, SENTENCE);
    assert.deepEqual(said(`<script type=" ${type.toUpperCase()} ; x=1"><p>{"a": 1}</p></script>`), [text]);
  }
  for (const html of ['<script type="module">x</script>', '<script type="importmap">{}</script>', '<script type="speculationrules">{}</script>', '<script type="application/json" onload="x()">{}</script>',
    '<script type="text/javascript">x()</script>', '<script>x()</script>']) {
    assert.deepEqual(said(html), [RUNS], html);
  }
  assert.ok(!check('<script type="application/json">{}</script>').passed.includes('script'));
});

test('a label on something inside a link or a button names that link or button', () => {
  const bare = (html) => [...lines(check(html), 'link-name'), ...lines(check(html), 'button-name')];
  for (const html of ['<a href="a.html"><svg aria-label="Home"></svg></a>', '<a href="a.html"><span title="Home"></span></a>', '<button><i class="icon" aria-label="Close"></i></button>',
    '<button><svg><title>Close</title></svg></button>', '<a href="a.html"><span><b title="Deep"></b></span></a>', '<button><img alt="" title="Close" src="x.png" width="1" height="1"></button>']) {
    assert.deepEqual(bare(html), [], html);
  }
  // An empty label names nothing, and neither does a label that is not inside.
  for (const html of ['<a href="a.html"><span title=" "></span></a>', '<button><i aria-label=""></i></button>', '<p title="Before"></p><a href="a.html"></a>', '<a href="a.html"></a><p title="After"></p>',
    '<button><i class="icon"></i></button>']) {
    assert.deepEqual(bare(html), [1], html);
  }
});

test('a robots line is read word by word, for the robots that are named', () => {
  const said = (word) => `This page asks search engines not to list it (${word}). Keep that only if you mean it.`;
  const at = (html) => of(check(html), 'robots-noindex').map((f) => f.text);
  assert.deepEqual(at('<meta name="robots" content="none">'), [said('none')]);
  assert.deepEqual(at('<meta name="googlebot" content="noindex">'), [said('noindex')]);
  assert.deepEqual(at('<meta name="BingBot" content="follow , NoIndex">'), [said('noindex')]);
  for (const html of ['<meta name="robots" content="noimageindex, nosnippet">', '<meta name="robots" content="max-snippet:-1, nonesuch">', '<meta name="description" content="noindex">',
    '<meta name="otherbot" content="noindex">', '<meta name="robots" content="index, follow">']) {
    assert.deepEqual(at(html), [], html);
  }
});

test('a frame that carries a document of its own is named among the limits', () => {
  const said = (line) => `A frame on line ${line} carries its own document, which was not read.`;
  const out = check(['<iframe title="a" srcdoc="<script>x()</script>"></iframe>', '<iframe title="b" src=" data:text/html,x"></iframe>', '<object data="DATA:text/html,x"></object>', '<embed src="data:text/html,x">',
    '<iframe title="c" src="about/"></iframe><object data="img/a.png"></object>'].join('\n'), { files: SITE });
  assert.deepEqual(out.limits, [said(1), said(2), said(3), said(4)]);
  assert.deepEqual(lines(out, 'script'), []);
  assert.deepEqual(check('<iframe title="c" src="about/"></iframe>', { files: SITE }).limits, []);
  const many = check('<iframe title="t" srcdoc="x"></iframe>\n'.repeat(25));
  assert.deepEqual([many.limits.length, many.limits[19], many.limits[20]], [21, said(20), '5 more frames carry their own documents, which were not read.']);
});

test('a stylesheet file is checked for what it loads and for the files it names', () => {
  const css = ['@import "base.css";', '@import url("https://cdn.example/a.css");', 'a { background: url(img/a.png) }', 'b { background: url("../img/gone file.png") }',
    'c { background: image-set("https://cdn.example/b.png" 1x, url(//cdn.example/c.png) 2x, "img/none.png" 3x) }', 'd { background: -webkit-image-set(url(img/a.png) 1x) }',
    'e { fill: url(#paint); background: url(data:image/png;base64,AAAA) }'].join('\n');
  const out = checkStyle(css, { file: 'css/site.css', files: ['css/base.css', 'css/img/a.png', 'index.html'] });
  assert.deepEqual(Object.keys(out), ['rulesVersion', 'file', 'findings', 'total', 'cut', 'limits']);
  assert.deepEqual([out.rulesVersion, out.file, out.total, out.cut, out.limits], [2, 'css/site.css', 5, false, []]);
  assert.deepEqual(out.findings.map((f) => [f.rule, f.group, f.line]),
    [['external-resource', 'safety', 2], ['local-links', 'seo', 4], ['local-links', 'seo', 5], ['external-resource', 'safety', 5], ['external-resource', 'safety', 5]]);
  assert.equal(out.findings[1].text, 'An address points at a file that is not in the site (img/gone file.png): url("../img/gone file.png") }.');
  assert.equal(out.findings[2].text, 'An address points at a file that is not in the site (css/img/none.png): "img/none.png" 3x) }.');
  assert.deepEqual(out.findings.slice(3).map((f) => f.text.split('(')[1].split(')')[0]), ['https://cdn.example/b.png', '//cdn.example/c.png']);
  for (const f of out.findings) { assert.deepEqual(Object.keys(f), ['rule', 'group', 'line', 'text']); assert.match(f.text, SENTENCE); }
  // The same caps as a page, and nothing throws.
  const many = checkStyle('a { background: url(https://cdn.example/a.png) }\n'.repeat(250));
  assert.deepEqual([many.findings.length, many.total, many.file], [200, 250, 'style.css']);
  const big = checkStyle(`${' '.repeat(MAX_BYTES)}a { background: url(https://cdn.example/a.png) }`);
  assert.deepEqual([big.findings, big.cut, big.limits], [[], true, ['Only the first 512 KB of this stylesheet were read, so make the file smaller to have all of it checked.']]);
  // An address that the end of the file cut short names no file yet.
  assert.deepEqual(checkStyle('a { background: url(img/a.pn').findings, []);
  for (const odd of [undefined, null, 7, {}, []]) assert.deepEqual(checkStyle(odd, odd).findings, []);
  assert.equal(checkStyle('a {}', { file: 3, files: 'x' }).file, 'style.css');
  const odd = (n) => ['url('.repeat(n / 4), 'image-set('.repeat(n / 10), 'image-set("'.repeat(n / 11), '@import "'.repeat(n / 9), `image-set(${'\'a\''.repeat(n / 3)}`];
  quick('checkStyle with hostile stylesheets', 1500, (sheets) => sheets.forEach((sheet) => checkStyle(sheet)), odd, 480000);
});

test('an SVG file is checked for what would run and for what it loads', () => {
  const svg = ['<svg xmlns="http://www.w3.org/2000/svg" onload="go()">', '<script href="a.js"/>', '<image href="https://cdn.example/a.png"/>', '<use xlink:href="//cdn.example/s.svg#a"/>',
    '<filter><feImage href="http://cdn.example/f.png"/></filter>', '<a href="javascript:go()"><text>x</text></a>', '<rect style="fill: url(https://cdn.example/p.svg#p)"/>', '<style>', 'rect { fill: url(#local) }',
    'circle { fill: url("https://cdn.example/q.svg#q") }', '</style>', '<script>go()</script>', '<image href="local.png"/><use href="#a"/><a href="https://example.org/">x</a>', '</svg>'].join('\n');
  const out = checkSvg(svg, { file: 'img/logo.svg' });
  assert.deepEqual(Object.keys(out), ['rulesVersion', 'file', 'findings', 'total', 'cut', 'limits']);
  assert.deepEqual(out.findings.map((f) => [f.rule, f.line]), [['script', 1], ['script', 2], ['external-resource', 3], ['external-resource', 4], ['external-resource', 5], ['script', 6],
    ['external-resource', 7], ['external-resource', 10], ['script', 12]]);
  assert.deepEqual([out.rulesVersion, out.file, out.total, out.cut, out.limits], [2, 'img/logo.svg', 9, false, []]);
  assert.deepEqual(of(out, 'script').map((f) => f.text), ['This picture has an element with an attribute that holds a script: <svg xmlns="http://www.w3.org/2000/svg" onload="go()">.',
    'This picture has a script element: <script href="a.js"/>.', 'This picture has an address that runs a script: <a href="javascript:go()">.', 'This picture has a script element: <script>.']);
  for (const f of out.findings) { assert.deepEqual(Object.keys(f), ['rule', 'group', 'line', 'text']); assert.equal(f.group, 'safety'); assert.match(f.text, SENTENCE); }
  assert.deepEqual(checkSvg('<svg><circle r="1"/><image href="a.png"/><style>a { fill: url(#a) }</style></svg>').findings, []);
  assert.deepEqual(checkSvg('<!DOCTYPE svg [<!ENTITY x "y">]><svg/>').limits, ['This picture declares entities of its own, which were read as written and not put in their places.']);
  // The same caps as a page, and nothing throws.
  const many = checkSvg('<g onclick="x()"/>\n'.repeat(250));
  assert.deepEqual([many.findings.length, many.total, many.file], [200, 250, 'image.svg']);
  // A tag the cut went through is not read as a tag.
  const big = checkSvg(`${' '.repeat(MAX_BYTES - 7)}<script>x()</script>`);
  assert.deepEqual([big.findings, big.cut, big.limits], [[], true, ['Only the first 512 KB of this picture were read, so make the file smaller to have all of it checked.']]);
  assert.deepEqual(checkSvg(`${' '.repeat(MAX_BYTES - 8)}<script>x()</script>`).findings.map((f) => f.rule), ['script']);
  for (const odd of [undefined, null, 7, {}, []]) assert.deepEqual(checkSvg(odd, odd).findings, []);
});
