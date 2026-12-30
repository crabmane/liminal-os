// The static checks of the Web Studio. The pages are those the original's own test asks about
// (test/site-rules.test.js), one of each kind, kept in lib/site-pages.json and named here by their place
// there, and a few that pass a size limit.
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
const rules = createRequire(import.meta.url)('../../src/harness/site-rules.js');
const pages = JSON.parse(fs.readFileSync(new URL('./lib/site-pages.json', import.meta.url), 'utf8'));
// A long page is said as [text, how often] pieces. A report keeps its findings and the rules it did not
// pass; the whole of it, and the tokens of a page, are kept as a digest.
const text = (x) => (typeof x === 'string' ? x : x.map(([s, n]) => s.repeat(n)).join(''));
const sha = (r) => createHash('sha256').update(JSON.stringify(r)).digest('hex');
const kept = (r) => (Array.isArray(r) ? [r.length, sha(r)] : [sha(r), r.total, ...r.findings.slice(0, 8).map((f) => f.rule + ' ' + f.line + ' ' + f.text), ...r.limits]);
const long = [[[['<img src=//x.y alt>é\n', 30000]]], [[['<html lang=en><title>t</title><body>', 1], ['é ', 300000], ['<img', 1]]], [[['<p ', 60000], ['a=1 ', 5000]]], [[['<!--', 1], ['<!-- --!', 100000]]], [[['<iframe srcdoc=x title=y></iframe>\n', 24]]]];
export default {
  open: () => null,
  call(_, op, a) { if (op === 'page') { const [f, html, how] = pages[a[0]]; return kept(rules[f](html, how)); } return op === 'rules' ? [rules.RULES_VERSION, rules.SAYS, rules.MAX_BYTES, rules.RULES] : kept(rules[op](text(a[0]), a[1])); },
  cases: [
    { name: 'the list of rules', steps: [['rules']] },
    ...['check', 'tokenize', 'checkStyle', 'checkSvg'].map((f) => ({ name: 'what the original test asks of ' + f, steps: pages.flatMap((p, i) => (p[0] === f ? [['page', [i]]] : [])) })),
    { name: 'long pages and files', steps: [...long.map((a) => ['check', a]), ['checkStyle', [[['a{b:url(//x.y/é)}\n', 40000]], {}]], ['checkSvg', [[['<!ENTITY x><svg>', 1], ['<use href=//x/y/>\n', 40000]], {}]]] },
  ],
};
