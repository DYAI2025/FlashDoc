#!/usr/bin/env node
/**
 * Property test with a fixed seed: random documents full of markup characters
 * -> productive Markdown renderer -> independent GFM parser. Block kinds, list
 * starts, table shape, code bytes and all visible text must come back.
 * Usage: FLASHDOC_TEST_DEPS=... node scripts/markdown-roundtrip-contract-test.cjs [extension-dir] [documents]
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { parseMarkdown } = require('./lib/parsers.cjs');

const root = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const total = Number(process.argv[3] || 1500);
const context = vm.createContext({ URL });
for (const file of ['document-model.js', 'render-markdown.js']) vm.runInContext(fs.readFileSync(path.join(root, 'export', file), 'utf8'), context);
const { FlashDocDocument, FlashDocMarkdown } = context;

let seed = 20261231;
const random = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const int = (n) => Math.floor(random() * n);
const pick = (list) => list[int(list.length)];
const WORDS = ['alpha', 'Größe', '2.4.0', '*', '**', '_', '__x__', 'a_b', '`', '``', '~~', '#', '1.', '2)', '-', '+', '>', '<b>', '</p>', '&amp;', '&', '|', '||', '\\', '\\|', '[x]', '[a](b)', '![', '"q"', '(p)', '=', '---', '===', ':--', '$x$', 'שלום', '日本', '👩‍💻', '!', '*a*', 'x*y*z', '<!--', ':', '...', '\\\\', '~', '^', '{}', 'C#'];
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const words = (n = 1 + int(5)) => Array.from({ length: n }, () => pick(WORDS)).join(pick([' ', ' ', ' ', '']));
const inlineHtml = () => Array.from({ length: 1 + int(4) }, () => {
  const t = esc(words());
  return pick([t, t, `<strong>${t}</strong>`, `<em>${t}</em>`, `<del>${t}</del>`, `<strong>${t} <em>${esc(words(1))}</em></strong>`, `<code>${t}</code>`, `<a href="https://e.org/${int(9)}">${t}</a>`, `<sup>${t}</sup>`, '<br>']);
}).join(pick([' ', '', ' ']));
const listHtml = (depth) => { const tag = pick(['ol', 'ul']); return `<${tag}${tag === 'ol' ? ` start="${int(120)}"` : ''}>${Array.from({ length: 1 + int(3) }, () => `<li>i${inlineHtml()}${depth && random() < 0.3 ? listHtml(depth - 1) : ''}${random() < 0.1 ? `<pre>${esc(codeText())}</pre>` : ''}</li>`).join('')}</${tag}>`; };
const codeText = () => 'c' + Array.from({ length: 1 + int(4) }, () => pick(['', '  ', '\t']) + words()).join(pick(['\n', '\n\n'])) + pick(['', '\n```\nx', '\n````']);
const tableHtml = () => { const w = 2 + int(3); const row = (tag) => `<tr>${Array.from({ length: w }, () => `<${tag}>${random() < 0.15 ? '' : inlineHtml()}</${tag}>`).join('')}</tr>`; return `<table>${random() < 0.7 ? row('th') : ''}${row('td')}${row('td')}</table>`; };
const blockHtml = () => pick([() => `<p>${inlineHtml()}</p>`, () => `<p>${inlineHtml()}</p>`, () => `<h${1 + int(6)}>h${inlineHtml()}</h${1}>`, () => listHtml(2), tableHtml, () => `<blockquote><p>${inlineHtml()}</p>${random() < 0.3 ? listHtml(0) : ''}</blockquote>`, () => `<pre>${esc(codeText())}</pre>`, () => '<hr>'])();

// Both sides reduced to the same comparable form.
const clean = (text) => text.replace(/\s+/g, '');
const fromModel = (blocks) => blocks.flatMap((b) => {
  const text = (v) => clean(FlashDocDocument.runsOf(v).map((r) => r.text).join(''));
  if (b.type === 'heading') return [`h${b.level}:${text(b)}`];
  if (b.type === 'paragraph') return [`p:${text(b)}`];
  if (b.type === 'rule') return ['rule'];
  if (b.type === 'code') return ['code:' + b.text];
  if (b.type === 'quote') return ['quote[', ...fromModel(b.blocks || [{ type: 'paragraph', runs: FlashDocDocument.runsOf(b) }]), ']'];
  if (b.type === 'table') { const g = FlashDocDocument.gridOf(b); return ['table:' + JSON.stringify([g.columns, ...g.rows].map((r) => r.map((c) => (c === null ? '' : text(c)))))]; }
  return [`${b.type === 'orderedList' ? 'ol' + b.start : 'ul'}[`, ...b.items.flatMap((i) => ['li', ...(text(i) ? ['p:' + text(i)] : []), ...fromModel(i.blocks || [])]), ']'];
});
const htmlText = (n) => (n.type === 'html' ? (/^<\/?(sup|sub|u|strong|em|del|br|code)>$/.test(n.value) ? '' : `HTML(${n.value})`) : n.type === 'break' ? '' : n.value !== undefined ? n.value : (n.children || []).map(htmlText).join(''));
const fromTree = (nodes) => nodes.flatMap((n) => {
  const text = () => clean(htmlText(n));
  switch (n.type) {
    case 'heading': return [`h${n.depth}:${text()}`];
    case 'paragraph': return [`p:${text()}`];
    case 'thematicBreak': return ['rule'];
    case 'code': return ['code:' + n.value];
    case 'blockquote': return ['quote[', ...fromTree(n.children), ']'];
    case 'table': return ['table:' + JSON.stringify(n.children.map((r) => r.children.map((c) => clean(htmlText(c)))))];
    case 'list': return [`${n.ordered ? 'ol' + n.start : 'ul'}[`, ...n.children.flatMap((i) => ['li', ...fromTree(i.children)]), ']'];
    default: return [`${n.type}:${text()}`];
  }
});

(async () => {
  let failed = 0;
  for (let i = 0; i < total; i++) {
    const html = Array.from({ length: 1 + int(4) }, blockHtml).join('') + '<p>end</p>';
    const doc = FlashDocDocument.fromSelection({ html });
    const source = FlashDocMarkdown.render(doc);
    const expected = JSON.stringify(fromModel(doc.blocks));
    const actual = JSON.stringify(fromTree((await parseMarkdown(source)).children));
    if (expected === actual) continue;
    if (++failed <= 6) console.log(`  ✗ document ${i}\n    html:     ${html.slice(0, 500)}\n    expected: ${expected.slice(0, 400)}\n    actual:   ${actual.slice(0, 400)}\n    source:   ${JSON.stringify(source).slice(0, 400)}`);
  }
  console.log(`\n${total - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
