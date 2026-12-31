#!/usr/bin/env node
/**
 * I09 / FLAS-18: where a selection came from, only when the policy says so.
 * Usage: node scripts/source-contract-test.cjs [extension-dir]
 */
process.env.TZ = 'Europe/Berlin';
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const { loadWorker } = require('./lib/load-worker.cjs');
const { parseMarkdown, findAll, nodeText, parsePdf, readDocx, readZip, depsRequire } = require('./lib/parsers.cjs');
const { createContract } = require('./lib/contract.cjs');

const root = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const { test, run } = createContract('Source contract: ' + root);
const A = fs.readFileSync(path.join(__dirname, 'fixtures', 'release-check.html'), 'utf8');
const URL_IN = 'https://nutzer:geheim@example.org/pfad/seite?token=abc#stelle';
const URL_OUT = 'https://example.org/pfad/seite';
const TITLE = 'Leitfaden [Entwurf] | *Firma*';
const NOW = new Date('2026-12-31T11:05:09.123Z');

let worker;
const load = async () => (worker ||= await loadWorker(root));
const describe = async (input) => (await load()).context.FlashDocSource.describe({ now: NOW, ...input });
const source = () => describe({ url: URL_IN, title: TITLE });
const make = async (format, { text = 'Ein Satz.', html = '<p>Ein Satz.</p>', from, ...options } = {}) =>
  (await load()).flashDoc.createBlob(text, format, html, { source: from === undefined ? await source() : from, ...options });
const bytes = async (output) => Buffer.from(await output.blob.arrayBuffer());
const string = async (...args) => (await bytes(await make(...args))).toString('utf8');

test('only cleaned, allowed metadata', async () => {
  assert.deepEqual({ ...await source() }, { title: TITLE, url: URL_OUT, domain: 'example.org', retrievedAt: '2026-12-31T12:05:09+01:00' });
  assert.deepEqual({ ...await describe({ url: 'file:///home/ich/privat.html', title: 'T' }) }, { title: 'T', retrievedAt: '2026-12-31T12:05:09+01:00' });
  for (const url of ['about:blank', 'chrome-extension://abc/x', 'data:text/html,x', 'kaputt', null]) assert.equal((await describe({ url })).url, undefined);
  assert.equal((await describe({ url: URL_IN, title: ' a\n\u202eb\t ' })).title, 'a b');
});
test('Markdown: a separate block after the content', async () => {
  const md = await string('md');
  assert.ok(md.startsWith('Ein Satz.\n\n---\n\n'), md);
  const tree = await parseMarkdown(md);
  assert.deepEqual(tree.children.map((n) => n.type), ['paragraph', 'thematicBreak', 'paragraph']);
  const [link] = findAll(tree, 'link');
  assert.equal(link.url, URL_OUT);
  assert.equal(nodeText(link), TITLE);
  assert.ok(/example\.org/.test(nodeText(tree.children[2])) && /2026/.test(nodeText(tree.children[2])));
});
test('Markdown source with an open code fence keeps the source outside of it', async () => {
  const text = 'Text\n\n```js\nconst a = 1;';
  const tree = await parseMarkdown(await string('md', { text, html: '' }));
  assert.equal(findAll(tree, 'link')[0]?.url, URL_OUT);
  assert.equal(findAll(tree, 'code')[0].value, 'const a = 1;');
});
test('PDF: readable and clickable', async () => {
  const pdf = await parsePdf(await bytes(await make('pdf', { text: '', html: A })));
  assert.ok(pdf.text.includes('Leitfaden') && pdf.text.includes('example.org'), pdf.text);
  assert.ok(pdf.pages.flatMap((p) => p.links).some((l) => (l.url || l) === URL_OUT), JSON.stringify(pdf.pages.map((p) => p.links)));
});
test('HTML document: link in a block of its own', async () => {
  const html = await string('html-document');
  assert.ok(html.includes(`href="${URL_OUT}"`) && /<hr>/.test(html), html.slice(-600));
  assert.ok(/<title>Ein Satz\.<\/title>/.test(html));
});
test('DOCX: text and hyperlink', async () => {
  const file = await bytes(await make('docx'));
  assert.ok(readDocx(file).text.includes('Leitfaden [Entwurf]'));
  const rels = readZip(file)['word/_rels/document.xml.rels'].toString('utf8');
  assert.ok(rels.includes(URL_OUT), rels);
});
test('TXT: plain lines with the full address', async () => {
  assert.ok(new RegExp(`^Ein Satz\\.\\n\\n---\\n[^\\n]*${TITLE.replace(/[[\]|*]/g, '\\$&')}\\n${URL_OUT}\\n[^\\n]*2026[^\\n]*\\n$`).test(await string('txt')), await string('txt'));
});
test('JSON document: an own field, valid by the schema', async () => {
  const Ajv = depsRequire('ajv/dist/2020');
  const validate = new (Ajv.default || Ajv)({ strict: true }).compile(JSON.parse(fs.readFileSync(path.join(root, 'export', 'document.schema.json'), 'utf8')));
  const doc = JSON.parse(await string('json-document'));
  assert.ok(validate(doc), JSON.stringify(validate.errors));
  assert.deepEqual(doc.source, { title: TITLE, url: URL_OUT, domain: 'example.org', retrievedAt: '2026-12-31T12:05:09+01:00' });
  assert.equal(doc.blocks.length, 1);
});
test('nothing cleaned out appears anywhere', async () => {
  for (const format of ['md', 'txt', 'html-document', 'json-document', 'docx', 'pdf']) {
    const file = await bytes(await make(format));
    const text = format === 'pdf' ? JSON.stringify(await parsePdf(file)) : format === 'docx' ? Object.values(readZip(file)).join('') : file.toString('utf8');
    for (const secret of ['nutzer', 'geheim', 'token', 'stelle']) assert.ok(!text.includes(secret), format + ' ' + secret);
  }
});
test('switched off: byte for byte as without the feature', async () => {
  for (const format of ['md', 'txt', 'html-document', 'json-document', 'html', 'js']) {
    const file = await string(format, { from: null });
    assert.equal(file, (await bytes(await (await load()).flashDoc.createBlob('Ein Satz.', format, '<p>Ein Satz.</p>'))).toString('utf8'));
    assert.ok(!file.includes('example.org') && !file.includes('Leitfaden'), format);
  }
});
test('data, HTML source and code stay as marked, and the result says so', async () => {
  for (const [format, text] of [['json', '1'], ['html', '<p>x</p>'], ['js', 'a();'], ['py', 'x = 1'], ['sh', '#!/bin/sh\nls'], ['csv', 'a,b']]) {
    const output = await make(format, { text, html: '' });
    assert.equal(output.sourceSkipped, true, format);
    if (format !== 'json') assert.equal((await bytes(output)).toString('utf8'), text);
  }
  assert.ok(!(await make('md')).sourceSkipped);
});
test('code with a source comment only on explicit choice', async () => {
  const code = async (format, text, from) => string(format, { text, html: '', from, sourceInCode: true });
  assert.ok(/^\/\/ .*Leitfaden.*\n\/\/ https:\/\/example\.org\/pfad\/seite\n\/\/ .*2026.*\n\n'use strict';$/.test(await code('js', "'use strict';")), await code('js', "'use strict';"));
  assert.ok((await code('py', 'x = 1')).startsWith('# '));
  assert.ok((await code('sql', 'SELECT 1;')).startsWith('-- '));
  assert.ok(/^#!\/bin\/sh\n# /.test(await code('sh', '#!/bin/sh\nls')) && (await code('sh', '#!/bin/sh\nls')).endsWith('\n\nls'));
  assert.ok(/^<\?xml version="1\.0"\?>\n<!-- /.test(await code('xml', '<?xml version="1.0"?>\n<a/>')));
  assert.ok((await code('css', 'a{}')).startsWith('/* '));
  const evil = await describe({ url: 'https://example.org/a', title: 'x */ alert(1) --> <b> \n\u2028 y' });
  // Every line is a closed comment: without the comments only the code is left.
  assert.equal((await code('css', 'a{}', evil)).replace(/\/\*.*?\*\//g, '').trim(), 'a{}');
  assert.equal((await code('xml', '<a/>', evil)).replace(/<!--.*?-->/g, '').trim(), '<a/>');
  assert.equal((await code('js', 'x', evil)).split(/[\n\u2028\u2029]/).filter((line) => line && line !== 'x').every((line) => line.startsWith('// ')), true);
  for (const [format, text] of [['json', '1\n'], ['html', '<p>x</p>'], ['csv', 'a,b']]) assert.equal(await code(format, text.trim() || text), text);
});
run().then(({ failed }) => process.exit(failed ? 1 : 0));
