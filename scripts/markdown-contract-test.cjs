#!/usr/bin/env node
/**
 * I04 / FLAS-28: Markdown files, produced by the productive createBlob() and
 * read back with an independent GFM parser. Cases A, B, D, E.
 * Usage: FLASHDOC_TEST_DEPS=... node scripts/markdown-contract-test.cjs [extension-dir]
 */
const assert = require('assert/strict');
const path = require('path');
const { loadWorker } = require('./lib/load-worker.cjs');
const { parseMarkdown, nodeText, findAll } = require('./lib/parsers.cjs');
const { createContract } = require('./lib/contract.cjs');

const root = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const { test, run } = createContract('Markdown contract: ' + root);
const strip = (node) => JSON.parse(JSON.stringify(node, (key, value) => (key === 'position' ? undefined : value)));

(async () => {
  const { flashDoc } = await loadWorker(root);
  const md = async (html, text = '') => (await flashDoc.createBlob(text, 'md', html)).blob.text();
  const parsed = async (html, text) => parseMarkdown(await md(html, text));
  const rows = (table) => table.children.map((row) => row.children.map(nodeText));

  test('table cells keep pipes, backticks, blanks and breaks in place', async () => {
    const source = await md('<table><tr><th>K|1</th><th></th></tr><tr><td>a | b</td><td></td></tr><tr><td><code>x|`y`</code></td><td>1<br>2</td></tr></table>');
    const [table] = findAll(await parseMarkdown(source), 'table');
    assert.deepEqual(table.children.map((r) => r.children.length), [2, 2, 2]);
    assert.deepEqual(rows(table).slice(0, 2), [['K|1', ''], ['a | b', '']]);
    assert.deepEqual(findAll(table, 'inlineCode').map((c) => c.value), ['x|`y`']);
    assert.match(source, /1<br>2/);
  });
  test('a table without header gets an empty header, no invented one', async () => {
    const [table] = findAll(await parsed('<table><tr><td>a</td><td>b</td></tr></table>'), 'table');
    assert.deepEqual(rows(table), [['', ''], ['a', 'b']]);
  });
  test('merged cells: values stay in their column once, and a note names them', async () => {
    const tree = await parsed('<table><tr><th>A</th><th>B</th><th>C</th></tr><tr><td rowspan="2">a</td><td colspan="2">wide</td></tr><tr><td>b</td><td>c</td></tr></table>');
    assert.deepEqual(rows(findAll(tree, 'table')[0]), [['A', 'B', 'C'], ['a', 'wide', ''], ['', 'b', 'c']]);
    const note = tree.children[1];
    assert.equal(note.type, 'paragraph');
    assert.ok(nodeText(note).includes('a') && nodeText(note).includes('wide'), nodeText(note));
  });
  test('a link right after "!" stays a link and the "!" stays text', async () => {
    for (const html of ['<p>Heureka!<sup><a href="https://e.org/x#1">[1]</a></sup> x</p>', '<p>Achtung!<a href="https://e.org/a">Details</a> <b>x</b></p>', '<p><b>Oh!</b><a href="https://e.org/a">y</a></p>', '<p>\\!<a href="https://e.org/a">y</a></p>']) {
      const tree = await parsed(html);
      assert.equal(findAll(tree, 'image').length, 0, html);
      assert.equal(findAll(tree, 'link').length, 1, html);
      assert.ok(nodeText(tree).includes('!'), nodeText(tree));
    }
  });
  test('web addresses written as text stay usable', async () => {
    for (const url of ['https://uni.de/~mueller/index_neu.html', 'https://de.wikipedia.org/wiki/Python_(Programmiersprache)', 'https://e.org/*a*/_b_/~~c~~/d', 'https://e.org/a[1]=2&b=3', 'http://e.org/a_b_?x=_y_z', 'https://e.org/?a=1&copy=2', 'www.uni.de/~mueller']) {
      const tree = await parsed(`<p>Siehe ${url.replace(/&/g, '&amp;')} und <b>x</b></p>`);
      const links = findAll(tree, 'link');
      assert.equal(links.length, 1, url);
      assert.deepEqual([links[0].url.replace(/^http:\/\/www/, 'www'), nodeText(links[0])], [url, url]);
      assert.ok(nodeText(tree).startsWith(`Siehe ${url} und`), nodeText(tree));
      assert.equal(findAll(tree, 'emphasis').length + findAll(tree, 'delete').length, 0, url);
    }
    for (const [text, url] of [['(https://e.org/~a).', 'https://e.org/~a'], ['"https://e.org/~a"', 'https://e.org/~a'], ['*https://e.org/~a*', 'https://e.org/~a']]) {
      const tree = await parsed(`<p>x ${text} <b>y</b></p>`);
      assert.equal(findAll(tree, 'link')[0]?.url, url, text);
      assert.equal(nodeText(tree).trim(), `x ${text} y`);
    }
  });
  test('an empty first item in a nested list invents no heading and keeps the list', async () => {
    for (const tag of ['ul', 'ol']) {
      const tree = await parsed(`<ul><li>Titel<${tag}><li></li><li>b</li></${tag}></li></ul>`);
      assert.equal(findAll(tree, 'heading').length, 0, tag);
      assert.deepEqual(findAll(tree, 'list').map((list) => list.children.length), [1, 2], tag);
    }
  });
  test('an oversized colspan adds no columns', async () => {
    const [table] = findAll(await parsed('<table><tr><td>a</td><td>b</td></tr><tr><td colspan="99">all</td></tr></table>'), 'table');
    assert.deepEqual(table.children.map((r) => r.children.length), [2, 2, 2]);
  });
  test('nested list from 7 with task state and a second paragraph', async () => {
    const tree = await parsed('<ol start="7"><li>sieben<ul><li><input type="checkbox" checked> fertig</li><li><input type="checkbox"> offen</li></ul></li><li><p>acht</p><p>mehr</p></li></ol>');
    const [outer, inner] = findAll(tree, 'list');
    assert.deepEqual([outer.ordered, outer.start, outer.children.length], [true, 7, 2]);
    assert.deepEqual(inner.children.map((i) => [i.checked, nodeText(i)]), [[true, 'fertig'], [false, 'offen']]);
    assert.deepEqual(outer.children[1].children.map(nodeText), ['acht', 'mehr']);
  });
  test('deep nesting under a two-digit number keeps its depth', async () => {
    const tree = await parsed('<ol start="10"><li>a<ol><li>b<ul><li>c</li></ul></li></ol></li></ol>');
    const lists = findAll(tree, 'list');
    assert.deepEqual(lists.map((l) => [l.ordered, l.start ?? null]), [[true, 10], [true, 1], [false, null]]);
    assert.equal(findAll(lists[1], 'list').length, 2);
  });
  test('neighbouring lists stay separate lists with their own start', async () => {
    const tree = await parsed('<ol><li>a</li><li value="10">b</li></ol><ul><li>c</li></ul><ul><li>d</li></ul>');
    assert.deepEqual(findAll(tree, 'list').map((l) => [l.start ?? null, nodeText(l)]), [[1, 'a'], [10, 'b'], [null, 'c'], [null, 'd']]);
  });
  test('code with blank lines, tabs and three backticks stays byte-identical', async () => {
    const code = 'a\n\n\tb  \n```\n````x\n  c';
    const tree = await parsed(`<pre><code class="language-js">${code}</code></pre>`);
    assert.deepEqual(tree.children.map((n) => [n.type, n.lang, n.value]), [['code', 'js', code]]);
  });
  test('code without a language hint claims none', async () => {
    assert.equal(findAll(await parsed('<p>x</p><pre>const a = 1;</pre>'), 'code')[0].lang, null);
  });
  test('code inside a list item stays in the item', async () => {
    const tree = await parsed('<ul><li>run<pre>a\n\nb</pre></li><li><pre>only</pre></li></ul>');
    assert.deepEqual(findAll(tree, 'listItem').map((i) => findAll(i, 'code').map((c) => c.value)), [['a\n\nb'], ['only']]);
  });
  test('mixed emphasis survives, also in the middle of a word', async () => {
    const tree = await parsed('<p>a<strong>b</strong>c <strong>d <em>e</em></strong> <strong><em>f</em></strong><em> g </em>h <del>i</del></p>');
    assert.deepEqual(findAll(tree, 'strong').map(nodeText), ['b', 'd e', 'f']);
    assert.deepEqual(findAll(tree, 'emphasis').map(nodeText).sort(), ['e', 'f', 'g']);
    assert.deepEqual(findAll(tree, 'delete').map(nodeText), ['i']);
    assert.equal(nodeText(tree).replace(/\s+/g, ' '), 'abc d e f g h i');
  });
  test('emphasis next to punctuation is not lost', async () => {
    const source = await md('<p>x<strong>"y"</strong>z</p>');
    const tree = await parseMarkdown(source);
    assert.ok(findAll(tree, 'strong').length === 1 || /<strong>"y"<\/strong>/.test(source), source);
  });
  test('sub- and superscript keep their meaning', async () => {
    assert.match(await md('<p>x<sup>2</sup> H<sub>2</sub>O</p>'), /x<sup>2<\/sup> H<sub>2<\/sub>O/);
  });
  test('links with brackets, blanks and formatting keep text and target', async () => {
    const tree = await parsed('<p><a href="https://e.org/a_(b)?x=1&amp;y=2">[t] <strong>f</strong></a> <a href="mailto:a@b.c">m</a></p>');
    assert.deepEqual(findAll(tree, 'link').map((l) => [nodeText(l), l.url]), [['[t] f', 'https://e.org/a_(b)?x=1&y=2'], ['m', 'mailto:a@b.c']]);
  });
  const LITERAL = ['# no heading', '1. no list', '- no list', '+ no', '> no quote', '* star *x* _y_ __z__', '`tick` ~~del~~', '<b>tag</b> &amp; &copy;', '[a](b) ![i](j)', 'a | b\n--- | ---', '===', '---', 'back\\slash \\* x', '    four spaces', 'snake_case_name 2 * 3 * 4', '[x]: http://e.org', '1) no', '~~~', '\tTab'];
  for (const text of LITERAL) {
    test('literal text stays text: ' + JSON.stringify(text), async () => {
      const escaped = text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
      const tree = await parsed(`<p><strong>vor</strong></p><p>${escaped.replace(/\n/g, '<br>')}</p>`);
      // GFM links a bare web address by itself, the text stays the same.
      const types = new Set(['root', 'paragraph', 'text', 'strong', 'break', ...(text.includes('http') ? ['link'] : [])]);
      const seen = []; const walk = (n) => { seen.push(n.type); (n.children || []).forEach(walk); }; walk(tree);
      const got = tree.children.slice(1).map((p) => p.children.map((c) => (c.type === 'break' ? '\n' : nodeText(c))).join('')).join('\n');
      assert.ok(seen.every((t) => types.has(t)), JSON.stringify(strip(tree)));
      assert.equal(got, text.replace(/[ \t]+/g, ' ').trim());
    });
  }
  test('quote with list and code keeps them inside', async () => {
    const [quote] = findAll(await parsed('<blockquote><p>q</p><ul><li>l</li></ul><pre>c\n\nd</pre></blockquote>'), 'blockquote');
    assert.deepEqual(quote.children.map((c) => c.type), ['paragraph', 'list', 'code']);
    assert.equal(quote.children[2].value, 'c\n\nd');
  });
  test('rule is a rule, not a heading underline', async () => {
    assert.deepEqual((await parsed('<p>a</p><hr><p>b</p>')).children.map((c) => c.type), ['paragraph', 'thematicBreak', 'paragraph']);
  });
  test('heading keeps level, link and trailing #', async () => {
    const tree = await parsed('<h4>C # <a href="https://e.org">l</a> #</h4><h1><strong>B</strong></h1>');
    assert.deepEqual(tree.children.map((h) => [h.type, h.depth, nodeText(h)]), [['heading', 4, 'C # l #'], ['heading', 1, 'B']]);
  });

  const SOURCE = '# Titel\n\n* a\n* b\n\n```js\nx  =  1\n```\n\n| a | b |\n|---|---|\n| 1 | 2 |\n';
  const attr = SOURCE.replace(/</g, '&lt;');
  test('Markdown source from a text field is saved unchanged', async () => assert.equal(await md('', SOURCE), SOURCE));
  test('Markdown source shown in <pre> is saved unchanged, not fenced again', async () => assert.equal((await md(`<pre>${attr}</pre>`, SOURCE)).trim(), SOURCE.trim()));
  test('Markdown source shown line by line is saved unchanged, not escaped', async () => {
    assert.equal((await md(`<div>${attr.replace(/\n/g, '<br>')}</div>`, SOURCE)).trim(), SOURCE.trim());
  });
  test('plain text without a title gets none', async () => {
    const text = 'Ein kurzer Satz\n\nnoch einer';
    assert.equal((await md('', text)).trim(), text);
  });
  test('the file ends with exactly one line break', async () => assert.match(await md('<p>x</p>'), /[^\n]\n$/));

  const result = await run();
  process.exit(result.failed ? 1 : 0);
})().catch((error) => { console.error(error); process.exit(1); });
