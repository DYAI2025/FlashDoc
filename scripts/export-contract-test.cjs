#!/usr/bin/env node
/**
 * Export contract: produced files, read back with independent parsers.
 * Run: FLASHDOC_TEST_DEPS=<dir>/node_modules node scripts/export-contract-test.cjs [extension-dir]
 *
 * Runs the productive createBlob() of the given extension directory (default:
 * this checkout; pass an extracted ZIP to check the packed artifact).
 * Evidence class: integration (Node, chrome.* stubbed), NOT browser evidence.
 */
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const { loadWorker } = require('./lib/load-worker.cjs');
const { parseMarkdown, nodeText, findAll, parsePdf, readDocx } = require('./lib/parsers.cjs');
const { createContract } = require('./lib/contract.cjs');

const root = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const contract = createContract('Export contract: ' + root);
const test = contract.test;

// Case A: full Release-Check selection. The text mirrors Selection.toString().
const A = {
  html: fs.readFileSync(path.join(__dirname, 'fixtures', 'release-check.html'), 'utf8'),
  text: ['Release-Check für die mobile App', '', 'Vor der Freigabe prüfen wir zwei Geräte. Die Kriterien stehen im Testleitfaden.', '',
    'Gerät\tVersion\tErgebnis', 'Pixel 8\t2.4.1\tBestanden', 'iPhone 15\t2.4.0\tOffen', '',
    'Die Freigabe wartet auf den zweiten Test.', '', 'Test wiederholen', '', 'Testgerät verbinden.', 'Prüflauf starten.', '',
    'npm run test:mobile -- --device ios'].join('\n')
};
// Case B: only the device name is selected.
const B = { text: 'iPhone 15', html: 'iPhone 15' };
const NEIGHBOURS = ['Pixel', '2.4', 'Offen', 'Bestanden', 'Gerät', 'Version', 'Ergebnis'];

(async () => {
  const { flashDoc } = await loadWorker(root);
  const produce = async (input, format) => Buffer.from(await (await flashDoc.createBlob(input.text, format, input.html)).blob.arrayBuffer());
  const produceText = async (input, format) => (await produce(input, format)).toString('utf8');

  // ---- Case A, Markdown -------------------------------------------------
  const mdA = await parseMarkdown(await produceText(A, 'md'));
  test('A/md table has 3 columns and 2 data rows in order', () => {
    const tables = findAll(mdA, 'table');
    assert.equal(tables.length, 1);
    assert.deepEqual(tables[0].children.map((r) => r.children.map(nodeText)), [
      ['Gerät', 'Version', 'Ergebnis'], ['Pixel 8', '2.4.1', 'Bestanden'], ['iPhone 15', '2.4.0', 'Offen']]);
  });
  test('A/md link keeps its target', () => {
    assert.deepEqual(findAll(mdA, 'link').map((l) => [nodeText(l), l.url]), [['Testleitfaden', 'https://example.org/leitfaden']]);
  });
  test('A/md ordered list starts at 3', () => {
    const lists = findAll(mdA, 'list');
    assert.equal(lists.length, 1);
    assert.equal(lists[0].start, 3);
    assert.deepEqual(lists[0].children.map(nodeText), ['Testgerät verbinden.', 'Prüflauf starten.']);
  });
  test('A/md quote is a blockquote', () => {
    assert.deepEqual(findAll(mdA, 'blockquote').map(nodeText), ['Die Freigabe wartet auf den zweiten Test.']);
  });
  test('A/md code is a separate block', () => {
    assert.deepEqual(findAll(mdA, 'code').map((c) => c.value), ['npm run test:mobile -- --device ios']);
    assert.equal(findAll(mdA, 'inlineCode').length, 0);
  });
  test('A/md headings and bold survive', () => {
    assert.deepEqual(findAll(mdA, 'heading').map((h) => [h.depth, nodeText(h)]), [[2, 'Release-Check für die mobile App'], [3, 'Test wiederholen']]);
    assert.deepEqual(findAll(mdA, 'strong').map(nodeText), ['zwei Geräte']);
  });

  // ---- Case A, PDF ------------------------------------------------------
  const pdfA = await parsePdf(await produce(A, 'pdf'));
  test('A/pdf table rows are readable on one line each', () => {
    for (const row of ['Gerät Version Ergebnis', 'Pixel 8 2.4.1 Bestanden', 'iPhone 15 2.4.0 Offen']) {
      assert.ok(pdfA.lines.includes(row), `missing row "${row}" in ${JSON.stringify(pdfA.lines)}`);
    }
  });
  test('A/pdf link is a clickable annotation', () => {
    assert.deepEqual(pdfA.links.map((l) => l.url), ['https://example.org/leitfaden']);
  });
  test('A/pdf list numbers are 3 and 4', () => {
    assert.ok(pdfA.lines.includes('3. Testgerät verbinden.'), JSON.stringify(pdfA.lines));
    assert.ok(pdfA.lines.includes('4. Prüflauf starten.'), JSON.stringify(pdfA.lines));
  });
  test('A/pdf prose, quote and code text is extractable', () => {
    for (const s of ['Release-Check für die mobile App', 'Die Freigabe wartet auf den zweiten Test.', 'npm run test:mobile -- --device ios']) {
      assert.ok(pdfA.text.includes(s), s);
    }
  });

  // ---- Case B, partial selection ----------------------------------------
  test('B/md contains exactly the selected text', async () => {
    assert.equal((await produceText(B, 'md')).trim(), 'iPhone 15');
  });
  test('B/md without HTML invents no heading and repeats nothing', async () => {
    assert.equal((await produceText({ text: B.text, html: '' }, 'md')).trim(), 'iPhone 15');
  });
  for (const format of ['md', 'txt', 'html', 'html-document', 'json-document', 'docx', 'pdf']) {
    test(`B/${format} contains no neighbouring cell`, async () => {
      const bytes = await produce(B, format);
      const text = format === 'docx' ? readDocx(bytes).text : format === 'pdf' ? (await parsePdf(bytes)).text
        // The content only: the field name "schemaVersion" is no neighbour.
        : format === 'json-document' ? JSON.stringify(JSON.parse(bytes.toString('utf8')).blocks) : bytes.toString('utf8');
      assert.ok(text.includes('iPhone 15'), text);
      for (const word of NEIGHBOURS) assert.ok(!text.includes(word), `neighbour "${word}" leaked: ${text}`);
    });
  }

  test('B/json: a marked word is no JSON data, so no file is made', async () => {
    await assert.rejects(produce(B, 'json'), (error) => error.code === 'errorJson');
  });

  const result = await contract.run();
  process.exit(result.failed ? 1 : 0);
})().catch((error) => { console.error(error); process.exit(1); });
