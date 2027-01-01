#!/usr/bin/env node
/**
 * I08 / FLAS-31: JSON data keeps its tokens, document JSON follows its schema.
 * Tokens are compared with an own scanner, never by comparing parsed values:
 * parsing loses big integers, exponents, -0, escapes and duplicate keys.
 * Usage: node scripts/json-contract-test.cjs [extension-dir]
 */
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const { loadWorker } = require('./lib/load-worker.cjs');
const { depsRequire } = require('./lib/parsers.cjs');
const { createContract } = require('./lib/contract.cjs');

const root = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const { test, run } = createContract('JSON contract: ' + root);
const A = fs.readFileSync(path.join(__dirname, 'fixtures', 'release-check.html'), 'utf8');
const J = '{"id":9007199254740993,"wert":1.2300e+4,"minus":-0,"text":"a  b\\nc","k":1,"k":2}';

let worker;
const load = async () => (worker ||= (await loadWorker(root)).flashDoc);
const blobText = async (text, format, html = '') => (await (await load()).createBlob(text, format, html)).blob.text();
const data = (text) => blobText(text, 'json');
const documentJson = async (html, text) => blobText(text ?? html.replace(/<[^>]+>/g, ''), 'json-document', html);
// Strings as a whole, everything else without white space.
const tokens = (text) => text.match(/"(?:[^"\\]|\\.)*"|[{}[\],:]|[^\s{}[\],:"]+/g) || [];
const rejects = async (text) => assert.rejects(data(text), (error) => error.code === 'errorJson', JSON.stringify(text));

test('J keeps every token, order and duplicate key', async () => {
  const out = await data(J);
  assert.deepEqual(tokens(out), tokens(J));
  assert.equal(out, '{\n  "id": 9007199254740993,\n  "wert": 1.2300e+4,\n  "minus": -0,\n  "text": "a  b\\nc",\n  "k": 1,\n  "k": 2\n}\n');
});
test('scalars and empty containers', async () => {
  for (const [text, out] of [['null', 'null'], ['false', 'false'], ['true', 'true'], ['[]', '[]'], ['{}', '{}'], ['[ ]', '[]'], ['{\n}', '{}'], ['"x"', '"x"'], ['""', '""'], ['0', '0'], ['-1E-7', '-1E-7'],
    ['[{}, []]', '[\n  {},\n  []\n]'], [' 1 ', '1'], ['"\\u00e4\\/ä😀 {[,:]}"', '"\\u00e4\\/ä😀 {[,:]}"']]) assert.equal(await data(text), out + '\n');
});
test('white space of web pages counts outside strings only', async () => {
  assert.equal(await data('\ufeff{\r\n\u00a0\u00a0"a\u00a0b":\t1}'), '{\n  "a\u00a0b": 1\n}\n');
});
test('invalid data is an error, never a file', async () => {
  for (const text of ['{bad}', '[1,]', '{"a":1,}', '{"a" 1}', '{"a":}', '[1 2]', '01', '1.', '.5', '+1', '1e', '-', 'NaN', 'nul', 'True', "{'a':1}", '"a', '"a\nb"', '"\t"', '"\\x"', '"\\u12g4"', '[', '{', ']', '[1]]', '{"a":1]', '1 2', '{}{}', '// x\n1', '[1,,2]', '{1:2}', '{"a":1 "b":2}', 'text']) await rejects(text);
});
test('the error names line and column', async () => {
  await assert.rejects(data('{\n  "a": 1,\n  bad\n}'), (error) => error.line === 3 && error.column === 3);
  await assert.rejects(data('[1,'), (error) => error.line === 1 && error.column === 4);
});
test('agrees with JSON.parse on 20000 mutated inputs and keeps all tokens', async () => {
  let seed = 7;
  const random = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  const pick = (list) => list[random(list.length)];
  const value = (depth) => {
    const kind = random(depth > 4 ? 4 : 6);
    if (kind < 2) return pick(['0', '-0', '1.50', '2E+3', '-7e-2', '12345678901234567890']);
    if (kind === 2) return pick(['true', 'false', 'null']);
    if (kind === 3) return pick(['""', '"a b"', '"\\"\\\\"', '"\\u0041"', '"{,}"', '"ä\\n"']);
    const gap = () => pick(['', ' ', '\n', '\t ']);
    const parts = Array.from({ length: random(4) }, () => (kind === 4 ? '' : `${pick(['"k"', '"k"', '"x y"'])}${gap()}:${gap()}`) + value(depth + 1));
    return (kind === 4 ? '[' : '{') + gap() + parts.join(gap() + ',' + gap()) + gap() + (kind === 4 ? ']' : '}');
  };
  let valid = 0;
  for (let i = 0; i < 20000; i++) {
    let text = value(0);
    if (random(2)) { const at = random(text.length + 1); text = text.slice(0, at) + pick(['', ',', '"', '}', ']', '0', '-', '.', 'e', '\\', ' ', ':', '\n']) + text.slice(at + random(2)); }
    let parsed; let ok = true;
    try { parsed = JSON.parse(text); } catch { ok = false; }
    let out = null;
    try { out = await data(text); } catch (error) { assert.equal(error.code, 'errorJson'); }
    assert.equal(out !== null, ok, JSON.stringify(text));
    if (ok) { valid++; assert.deepEqual(tokens(out), tokens(text)); assert.deepEqual(JSON.parse(out), parsed); }
  }
  assert.ok(valid > 5000, String(valid));
});
test('indents exactly like JSON.stringify when nothing is lost by parsing', async () => {
  const value = { a: [1, { b: [] }, [[], {}]], c: { d: null, 'e f': 'x' } };
  assert.equal(await data(JSON.stringify(value)), JSON.stringify(value, null, 2) + '\n');
});
test('deep nesting does not overflow', async () => { assert.equal(tokens(await data('['.repeat(3000) + ']'.repeat(3000))).length, 6000); });

// ---- Document mode ---------------------------------------------------------
const validator = () => {
  const Ajv = depsRequire('ajv/dist/2020');
  const schema = JSON.parse(fs.readFileSync(path.join(root, 'export', 'document.schema.json'), 'utf8'));
  const validate = new (Ajv.default || Ajv)({ strict: true, allErrors: true }).compile(schema);
  return (value) => { assert.ok(validate(value), JSON.stringify(validate.errors)); return value; };
};
test('A: columns, rows, link, start 3, quote and code', async () => {
  const doc = validator()(JSON.parse(await documentJson(A)));
  assert.deepEqual(Object.keys(doc), ['schemaVersion', 'blocks']);
  assert.equal(doc.schemaVersion, 1);
  assert.deepEqual(doc.blocks.map((b) => b.type), ['heading', 'paragraph', 'table', 'quote', 'heading', 'orderedList', 'code']);
  assert.deepEqual(doc.blocks[2].columns, ['Gerät', 'Version', 'Ergebnis']);
  assert.deepEqual(doc.blocks[2].rows[1], ['iPhone 15', '2.4.0', 'Offen']);
  assert.equal(doc.blocks[1].runs.find((r) => r.href).href, 'https://example.org/leitfaden');
  assert.equal(doc.blocks[5].start, 3);
});
test('difficult structure is valid too, and holds no page HTML', async () => {
  const html = `<ol start="7"><li>Sieben<ul><li><input type="checkbox" checked> x</li></ul><p>Absatz</p></li></ol><ol start="0" reversed><li>n</li></ol><table><tr><td colspan="2"><b>f</b></td></tr><tr><td></td><td rowspan="2">r<br>s</td></tr><tr><td><ul><li>z</li></ul></td></tr></table><blockquote><p>q</p><pre><code class="language-js">a &lt; b</code></pre></blockquote><hr><p><i>i</i><u>u</u><s>s</s><sub>1</sub><sup>2</sup><code>c</code><img src="https://example.org/b.png" alt="Bild"></p><dl><dt>t</dt><dd>d</dd></dl>`;
  const text = await documentJson(html);
  validator()(JSON.parse(text));
  assert.ok(!/<\/?(ol|li|table|td|p|b)\b/.test(text));
});
test('plain text and JSON source become a document only on explicit choice', async () => {
  const check = validator();
  check(JSON.parse(await documentJson('', 'nur Text\n\nzweiter')));
  const wrapped = check(JSON.parse(await documentJson('', J)));
  assert.ok(JSON.stringify(wrapped).includes('9007199254740993'));
  assert.ok(!(await data(J)).includes('schemaVersion'));
});
test('the schema refuses wrong documents', () => {
  const check = validator();
  for (const bad of [{}, { schemaVersion: 2, blocks: [] }, { schemaVersion: 1, blocks: [{ type: 'neu' }] }, { schemaVersion: 1, blocks: [{ type: 'heading', level: 7, text: 'x' }] },
    { schemaVersion: 1, blocks: [], html: '<p>' }, { schemaVersion: 1, blocks: [{ type: 'orderedList', items: ['x'] }] }, { schemaVersion: 1, blocks: [{ type: 'paragraph', runs: [{ text: 'x', href: 'javascript:alert(1)' }] }] }]) {
    assert.throws(() => check(bad), undefined, JSON.stringify(bad));
  }
});
run().then(({ failed }) => process.exit(failed ? 1 : 0));
