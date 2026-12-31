#!/usr/bin/env node
/**
 * I03 / FLAS-27: shared document model v1.
 * Loads the productive module and compares ordered, semantic model values.
 * Usage: node scripts/document-model-test.cjs [extension-dir]
 */
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { createContract } = require('./lib/contract.cjs');

const root = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const context = vm.createContext({ URL });
vm.runInContext(fs.readFileSync(path.join(root, 'export', 'document-model.js'), 'utf8'), context);
// Values cross the vm boundary as JSON, exactly what a renderer may rely on.
const model = (html, text) => JSON.parse(JSON.stringify(context.FlashDocDocument.fromSelection({ html, text: text ?? null })));
const blocks = (html, text) => model(html, text).blocks;
const { test, run } = createContract('Document model v1: ' + root);

const A = fs.readFileSync(path.join(__dirname, 'fixtures', 'release-check.html'), 'utf8');
const EXPECTED_A = {
  schemaVersion: 1,
  blocks: [
    { type: 'heading', level: 2, text: 'Release-Check für die mobile App' },
    { type: 'paragraph', runs: [{ text: 'Vor der Freigabe prüfen wir ' }, { text: 'zwei Geräte', bold: true }, { text: '. Die Kriterien stehen im ' }, { text: 'Testleitfaden', href: 'https://example.org/leitfaden' }, { text: '.' }] },
    { type: 'table', columns: ['Gerät', 'Version', 'Ergebnis'], rows: [['Pixel 8', '2.4.1', 'Bestanden'], ['iPhone 15', '2.4.0', 'Offen']] },
    { type: 'quote', text: 'Die Freigabe wartet auf den zweiten Test.' },
    { type: 'heading', level: 3, text: 'Test wiederholen' },
    { type: 'orderedList', start: 3, items: ['Testgerät verbinden.', 'Prüflauf starten.'] },
    { type: 'code', text: 'npm run test:mobile -- --device ios' }
  ]
};

test('A gives exactly the seven expected blocks', () => assert.deepEqual(model(A), EXPECTED_A));
test('same input gives the same model twice', () => assert.equal(JSON.stringify(model(A)), JSON.stringify(model(A))));
test('B: a cell selection is one paragraph without neighbours', () => {
  assert.deepEqual(blocks('iPhone 15', 'iPhone 15'), [{ type: 'paragraph', runs: [{ text: 'iPhone 15' }] }]);
});
test('missing HTML: plain text keeps order, breaks and indents, no invented structure', () => {
  assert.deepEqual(blocks('', 'TITEL\n\n  eingerückt\tTab\nzweite Zeile\n\n1. eins'), [
    { type: 'paragraph', runs: [{ text: 'TITEL' }] },
    { type: 'paragraph', runs: [{ text: '  eingerückt\tTab\nzweite Zeile' }] },
    { type: 'paragraph', runs: [{ text: '1. eins' }] }]);
});
test('empty input has no blocks', () => assert.deepEqual(blocks('', '  \n '), []));
test('headings 1 to 6 keep their level', () => {
  assert.deepEqual(blocks([1, 2, 3, 4, 5, 6].map((n) => `<h${n}>H${n}</h${n}>`).join('')).map((b) => [b.type, b.level, b.text]),
    [1, 2, 3, 4, 5, 6].map((n) => ['heading', n, 'H' + n]));
});
test('a heading with a link keeps text and runs', () => {
  assert.deepEqual(blocks('<h2>See <a href="https://e.org/x">this</a></h2>'),
    [{ type: 'heading', level: 2, text: 'See this', runs: [{ text: 'See ' }, { text: 'this', href: 'https://e.org/x' }] }]);
});
test('inline styles combine and whitespace collapses like in the browser', () => {
  assert.deepEqual(blocks('<p> a \n <strong>b <em>c</em></strong> <del>d</del> <code>e  f</code> x<sub>2</sub> <u>u</u><br> g </p>')[0].runs, [
    { text: 'a ' }, { text: 'b ', bold: true }, { text: 'c', bold: true, italic: true }, { text: ' ' }, { text: 'd', strikethrough: true }, { text: ' ' },
    { text: 'e f', code: true }, { text: ' x' }, { text: '2', subscript: true }, { text: ' ' }, { text: 'u', underline: true }, { text: '\ng' }]);
});
test('an empty line made of two breaks separates paragraphs, but not a heading', () => {
  assert.deepEqual(blocks('<div>a<br> <br><strong>b</strong><br><br>c</div><h2>x<br><br>y</h2>').map((b) => b.text || b.runs.map((r) => r.text).join('')), ['a', 'b', 'c', 'x y']);
});
test('nested list from 7 keeps start, depth, kind and task state', () => {
  assert.deepEqual(blocks('<ol start="7"><li>sieben<ul><li><input type="checkbox" checked> fertig</li><li><input type="checkbox"> offen<ol><li>tief</li></ol></li></ul></li><li><p>acht</p><p>zweiter Absatz</p></li></ol>'), [
    { type: 'orderedList', start: 7, items: [
      { text: 'sieben', blocks: [{ type: 'unorderedList', items: [
        { text: 'fertig', checked: true },
        { text: 'offen', checked: false, blocks: [{ type: 'orderedList', start: 1, items: ['tief'] }] }] }] },
      { text: 'acht', blocks: [{ type: 'paragraph', runs: [{ text: 'zweiter Absatz' }] }] }] }]);
});
test('a number jump inside a list is kept', () => {
  assert.deepEqual(blocks('<ol><li>a</li><li value="10">b</li><li>c</li></ol>').map((b) => [b.start, b.items]), [[1, ['a']], [10, ['b', 'c']]]);
  assert.deepEqual(blocks('<ol reversed start="3"><li>a</li><li>b</li></ol>').map((b) => [b.start, b.items]), [[3, ['a']], [2, ['b']]]);
});
test('table: empty cells, pipes, line breaks and formatting stay in their cell', () => {
  assert.deepEqual(blocks('<table><tr><th>K</th><th></th></tr><tr><td>a|b</td><td></td></tr><tr><td>1<br>2</td><td><strong>f</strong></td></tr></table>'), [
    { type: 'table', columns: ['K', ''], rows: [['a|b', ''], ['1\n2', { text: 'f', runs: [{ text: 'f', bold: true }] }]] }]);
});
test('table without header claims none', () => {
  assert.deepEqual(blocks('<table><tr><td>a</td><td>b</td></tr></table>'), [{ type: 'table', columns: [], rows: [['a', 'b']] }]);
});
test('merged cells are marked as such, without duplicates', () => {
  assert.deepEqual(blocks('<table><tr><th colspan="2">K</th></tr><tr><td rowspan="2">a</td><td>b</td></tr><tr><td>c</td></tr></table>'), [
    { type: 'table', complex: true, columns: [{ text: 'K', colspan: 2 }], rows: [[{ text: 'a', rowspan: 2 }, 'b'], ['c']] }]);
});
test('blocks inside a cell stay in the cell, one per line', () => {
  assert.deepEqual(blocks('<table><tr><td><p>p1</p><ul><li>x</li><li>y</li></ul></td><td>z</td></tr></table>')[0].rows, [['p1\n• x\n• y', 'z']]);
});
test('a layout table around other tables is not a data table', () => {
  assert.deepEqual(blocks('<table><tr><td><h2>T</h2><table><tr><td>a</td><td>b</td></tr></table></td></tr></table>').map((b) => b.type), ['heading', 'table']);
});
test('a data table keeps its rows when one cell holds another table', () => {
  const [table, ...rest] = blocks('<table><tr><th>Name</th><th>Info</th></tr><tr><td>A</td><td>x<table><tr><td>k</td><td>v</td></tr><tr><td>l</td><td>w</td></tr></table></td></tr><tr><td>C</td><td></td></tr></table>');
  assert.equal(rest.length, 0);
  assert.deepEqual([table.columns, table.rows], [['Name', 'Info'], [['A', 'x\nk | v\nl | w'], ['C', '']]]);
});
test('every kind of line end separates words', () => {
  for (const end of ['\f', '\v', '\u0085', '\u2028', '\u2029']) {
    assert.deepEqual(blocks(null, `a${end}b`), [{ type: 'paragraph', runs: [{ text: 'a\nb' }] }]);
    assert.deepEqual(blocks(`<p>a${end}b</p>`, `a${end}b`), [{ type: 'paragraph', runs: [{ text: 'a b' }] }]);
  }
});
test('blanks the page shows are kept, indented lines become code, the rest is unchanged', () => {
  const keep = (inner, tag = 'div') => blocks(`<${tag} style="white-space:pre-wrap">${inner}</${tag}>`);
  assert.deepEqual(keep('a<br>  b<br><br>    c<br>  d<br><br>e  f'), [{ type: 'code', text: 'a\n  b\n\n    c\n  d' }, { type: 'paragraph', runs: [{ text: 'e  f' }] }]);
  assert.deepEqual(keep('a  b<br>  c <i>d</i>'), [{ type: 'paragraph', runs: [{ text: 'a  b\n  c ' }, { text: 'd', italic: true }] }]);
  assert.deepEqual(keep('A<br>  B', 'h2'), [{ type: 'heading', level: 2, text: 'A B' }]);
  assert.deepEqual(keep('<p style="white-space:normal">a  b</p>'), [{ type: 'paragraph', runs: [{ text: 'a b' }] }]);
});
test('caption text is not lost', () => {
  assert.deepEqual(blocks('<table><caption>Cap</caption><tr><td>a</td><td>b</td></tr></table>').map((b) => b.type), ['paragraph', 'table']);
});
test('code keeps every blank, tab and line and only a known language', () => {
  assert.deepEqual(blocks('<pre><code class="language-py">def f():\n\n\treturn  "&lt;b&gt;"\n</code></pre><pre>plain</pre>'), [
    { type: 'code', text: 'def f():\n\n\treturn  "<b>"', language: 'py' }, { type: 'code', text: 'plain' }]);
  assert.equal(blocks('<pre><div>a</div><div>b</div></pre>')[0].text, 'a\nb');
  assert.equal(blocks('<pre>a<br>b</pre>')[0].text, 'a\nb');
});
test('a quote with several blocks keeps them', () => {
  assert.deepEqual(blocks('<blockquote><p>a <strong>b</strong></p><ul><li>c</li></ul></blockquote>'), [{ type: 'quote', blocks: [
    { type: 'paragraph', runs: [{ text: 'a ' }, { text: 'b', bold: true }] }, { type: 'unorderedList', items: ['c'] }] }]);
});
test('rule, sections and definition lists keep order', () => {
  assert.deepEqual(blocks('<section>a<hr>b</section><dl><dt>t</dt><dd>d</dd></dl>').map((b) => b.type + ':' + (b.runs?.[0].text || '')),
    ['paragraph:a', 'rule:', 'paragraph:b', 'paragraph:t', 'paragraph:d']);
});
test('only safe link targets survive, the text always does', () => {
  const runs = blocks('<p><a href="javascript:alert(1)">j</a> <a href="data:text/html,x">d</a> <a href="/rel">r</a> <a href="mailto:a@b.c">m</a> <a href=" JaVa\nscript:x">k</a></p>')[0].runs;
  assert.deepEqual(runs.filter((r) => r.href), [{ text: 'm', href: 'mailto:a@b.c' }]);
  assert.equal(runs.map((r) => r.text).join(''), 'j d r m k');
});
test('relative links resolve only against a given base', () => {
  const doc = context.FlashDocDocument.fromSelection({ html: '<a href="../x?q=1">r</a>', sourceUrl: 'https://e.org/a/b/' });
  assert.equal(doc.blocks[0].runs[0].href, 'https://e.org/a/x?q=1');
});
test('an image keeps its description and address as data', () => {
  assert.deepEqual(blocks('<p>a <img alt="Diagramm" src="https://e.org/i.png"></p>')[0].runs, [{ text: 'a ' }, { text: 'Diagramm', image: 'https://e.org/i.png' }]);
});
test('literal tags in text and ">" in attributes are not markup', () => {
  assert.deepEqual(blocks('<p>use &lt;b&gt; &amp;amp; <a href="https://e.org/?a>b" title="x > y">l</a></p>')[0].runs.map((r) => r.text), ['use <b> &amp; ', 'l']);
});
test('scripts, styles and comments never become text', () => {
  assert.deepEqual(blocks('<style>p{}</style><script>if(a<b){}</script><!-- c > d --><p>x</p>'), [{ type: 'paragraph', runs: [{ text: 'x' }] }]);
});
test('text the HTML does not contain wins over the HTML', () => {
  assert.deepEqual(blocks('<p>only half</p>', 'only half\n\nand the rest'), [{ type: 'paragraph', runs: [{ text: 'only half' }] }, { type: 'paragraph', runs: [{ text: 'and the rest' }] }]);
});
test('upper case by CSS is not a content difference', () => {
  assert.equal(blocks('<h2>Straße</h2>', 'STRASSE')[0].type, 'heading');
});
test('emoji, Hebrew, Japanese and no-break space pass unchanged', () => {
  const t = 'a\u00a0b 👩‍💻 שלום 日本語 → ✓ €';
  assert.equal(blocks(`<p>${t}</p>`)[0].runs[0].text, t);
});
test('unclosed and stray tags lose no text', () => {
  assert.deepEqual(blocks('</div><p>a<strong>b</p>c</table>').map((b) => b.runs.map((r) => r.text).join('')), ['ab', 'c']);
});
test('a large selection is converted quickly', () => {
  const started = process.hrtime.bigint();
  const big = '<table>' + '<tr><td>cell</td><td><strong>x</strong> y</td></tr>'.repeat(20000) + '</table>';
  assert.equal(blocks(big)[0].rows.length, 20000);
  assert.ok(Number(process.hrtime.bigint() - started) / 1e6 < 5000);
});

run().then((r) => process.exit(r.failed ? 1 : 0));
