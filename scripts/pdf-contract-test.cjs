#!/usr/bin/env node
/**
 * PDF contract: files from the productive createBlob(), read back with pdf.js.
 * Run: FLASHDOC_TEST_DEPS=<dir>/node_modules node scripts/pdf-contract-test.cjs [extension-dir] [--write <dir>]
 *
 * --write stores the generated PDFs for the visual check.
 * Evidence class: integration (Node, chrome.* stubbed), NOT browser evidence.
 */
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const { loadWorker } = require('./lib/load-worker.cjs');
const { parsePdf } = require('./lib/parsers.cjs');
const { createContract } = require('./lib/contract.cjs');

const args = process.argv.slice(2);
const writeAt = args.indexOf('--write');
const writeTo = writeAt < 0 ? null : path.resolve(args.splice(writeAt, 2)[1]);
const root = path.resolve(args[0] || path.join(__dirname, '..'));
const contract = createContract('PDF contract: ' + root);
const test = contract.test;

const squash = (text) => text.normalize('NFC').replace(/\s+/g, '');
const strip = (html) => html.replace(/<[^>]+>/g, '\n').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const allText = (pdf) => squash(pdf.pages.flatMap((p) => p.items.map((i) => i.str)).join(''));
const FOOTER = /^\d+ \/ \d+$/;
const body = (page) => page.rows.filter((r) => !FOOTER.test(r.text));

(async () => {
  const { flashDoc, context } = await loadWorker(root);
  if (writeTo) fs.mkdirSync(writeTo, { recursive: true });
  const pdf = async (name, html, text = strip(html)) => {
    const { blob, mimeType } = await flashDoc.createBlob(text, 'pdf', html);
    assert.equal(mimeType, 'application/pdf');
    const bytes = Buffer.from(await blob.arrayBuffer());
    if (writeTo) fs.writeFileSync(path.join(writeTo, name + '.pdf'), bytes);
    const parsed = await parsePdf(bytes);
    parsed.bytes = bytes;
    return parsed;
  };
  // Nothing may leave the page margins, on any page.
  const assertInside = (doc) => {
    for (const [n, page] of doc.pages.entries()) {
      const [, , width, height] = page.size;
      for (const item of page.items) {
        assert.ok(item.x >= 40 && item.x + item.width <= width - 40, `page ${n + 1}: "${item.str.slice(0, 60)}" spans ${item.x.toFixed(1)} to ${(item.x + item.width).toFixed(1)}`);
        assert.ok(item.y >= 25 && item.y <= height - 40, `page ${n + 1}: "${item.str.slice(0, 60)}" at y ${item.y.toFixed(1)}`);
      }
    }
  };
  // Different lines must not be printed over each other.
  const assertNoOverlap = (doc) => {
    for (const [n, page] of doc.pages.entries()) {
      const items = page.items.filter((i) => i.str.trim());
      for (let a = 0; a < items.length; a++) for (let b = a + 1; b < items.length; b++) {
        const [p, q] = [items[a], items[b]];
        const x = Math.min(p.x + p.width, q.x + q.width) - Math.max(p.x, q.x);
        const y = Math.min(p.y + p.height * 0.7, q.y + q.height * 0.7) - Math.max(p.y, q.y);
        assert.ok(x < 1 || y < 1, `page ${n + 1}: "${p.str.slice(0, 40)}" overlaps "${q.str.slice(0, 40)}"`);
      }
    }
  };

  // ---- F: several pages ---------------------------------------------------
  const longUrl = 'https://example.org/' + Array.from({ length: 40 }, (_, i) => `abschnitt-${i}`).join('/') + '?a=1&b=2';
  const unbroken = 'x'.repeat(200) + 'y'.repeat(200);
  const codeLines = Array.from({ length: 90 }, (_, i) => (i % 9 === 4 ? '' : `${' '.repeat((i % 4) * 2)}zeile_${i}(argument_${i});`));
  codeLines[7] = 'const lang = "' + 'abcdefghi '.repeat(30) + '";';
  const rows = Array.from({ length: 80 }, (_, i) => `<tr><td>Gerät ${i}</td><td>2.4.${i}</td><td>Ergebnis ${i} mit etwas mehr Text, damit die Zelle umbricht und zwei Zeilen braucht</td></tr>`).join('');
  const sections = Array.from({ length: 30 }, (_, i) => `<h3>Abschnitt ${i}</h3><p>${`Satz ${i} füllt die Seite. `.repeat(7 + (i % 5))}</p>`).join('');
  const longHtml = `<h1>Mehrseitiges Muster</h1><p>Adresse: <a href="${longUrl.replace(/&/g, '&amp;')}">${longUrl.replace(/&/g, '&amp;')}</a></p><p>${unbroken}</p>${sections}`
    + `<table><thead><tr><th>Name</th><th>Version</th><th>Notiz</th></tr></thead><tbody>${rows}</tbody></table>`
    + `<h2>Code</h2><pre><code>${codeLines.join('\n')}</code></pre><p>Schlusswort</p>`;
  const long = await pdf('mehrseitig', longHtml);
  test('F/three or more A4 pages with page numbers', () => {
    assert.ok(long.pages.length >= 3, String(long.pages.length));
    long.pages.forEach((page, i) => {
      assert.deepEqual(page.size.map(Math.round), [0, 0, 595, 842]);
      assert.equal(page.rows.at(-1).text, `${i + 1} / ${long.pages.length}`);
    });
  });
  test('F/no character is lost or cut off', () => {
    const found = allText({ pages: long.pages.map((p) => ({ items: p.items.filter((i) => !FOOTER.test(i.str)) })) });
    for (const part of [longUrl, unbroken, codeLines[7], 'Schlusswort', ...codeLines, ...Array.from({ length: 80 }, (_, i) => `Gerät ${i}`)]) {
      assert.ok(found.includes(squash(part)), 'missing: ' + part.slice(0, 80));
    }
  });
  test('F/text stays inside the margins', () => assertInside(long));
  test('F/lines do not overlap', () => assertNoOverlap(long));
  test('F/table header is repeated on every page with rows', () => {
    const pages = long.pages.filter((p) => p.rows.some((r) => /^Gerät \d+ /.test(r.text)));
    assert.ok(pages.length >= 2, 'table must span pages');
    for (const page of pages) {
      const header = page.rows.findIndex((r) => r.text === 'Name Version Notiz');
      const first = page.rows.findIndex((r) => /^Gerät \d+ /.test(r.text));
      assert.ok(header >= 0 && header < first, JSON.stringify(page.lines.slice(0, 4)));
    }
  });
  test('F/row cells stay on one line and are not split between pages', () => {
    const lines = long.lines;
    for (let i = 0; i < 80; i++) assert.ok(lines.some((l) => l.startsWith(`Gerät ${i} 2.4.${i} Ergebnis ${i} `)), 'row ' + i);
    for (const page of long.pages) {
      const starts = page.rows.filter((r) => /^Gerät \d+ /.test(r.text)).length;
      const ends = page.rows.filter((r) => /braucht$/.test(r.text)).length;
      assert.equal(starts, ends);
    }
  });
  test('F/no heading at the end of a page', () => {
    for (const page of long.pages) assert.doesNotMatch(body(page).at(-1).text, /^(Abschnitt \d+|Code)$/);
  });
  test('F/code keeps indentation and blank lines', () => {
    const items = long.pages.flatMap((p) => p.items).filter((i) => /zeile_\d+\(/.test(i.str));
    for (const [i, line] of codeLines.entries()) {
      if (!line || i === 7) continue;
      const indent = line.length - line.trimStart().length;
      const item = items.find((entry) => entry.str === line.trimStart());
      assert.ok(item, `line ${i}: ${JSON.stringify(line)}`);
      // pdf.js reports leading blanks as their own item, so measure the offset.
      const left = items.find((entry) => entry.str.startsWith('zeile_0(')).x;
      assert.ok(Math.abs(item.x - left - indent * item.width / item.str.length) < 0.1, `indentation of line ${i}`);
    }
    const page = long.pages.find((p) => p.items.some((i) => i.str.includes('zeile_10(')));
    const y = (n) => page.items.find((i) => i.str.includes(`zeile_${n}(`)).y;
    assert.ok(Math.abs((y(12) - y(14)) - 2 * (y(11) - y(12))) < 0.5, 'blank line must stay');
  });
  test('F/a link over several lines is clickable on every line', () => {
    const links = long.links.filter((l) => l.url === longUrl);
    assert.ok(links.length >= 4, String(links.length));
    assert.equal(links.length, long.links.length);
  });

  const tall = await pdf('ueberhohe-zeile', `<p>Vorher</p><table><thead><tr><th>Feld</th><th>Wert</th></tr></thead><tbody><tr><td>Kurz</td><td>1</td></tr><tr><td>Lang</td><td>${Array.from({ length: 700 }, (_, i) => `Wort${i}`).join(' ')} ${'Füllwort '.repeat(900)}Zellenende</td></tr><tr><td>Danach</td><td>2</td></tr></tbody></table>`);
  test('F/a row higher than a page continues readably', () => {
    assert.ok(tall.pages.length >= 2);
    const found = allText(tall);
    for (let i = 0; i < 700; i++) assert.ok(found.includes('Wort' + i), 'Wort' + i);
    assert.ok(found.includes('Zellenende'));
    assert.ok(tall.lines.includes('Danach 2'));
    for (const page of tall.pages) assert.ok(page.lines.includes('Feld Wert'), 'header on every page');
    for (const page of tall.pages.slice(1)) assert.ok(page.rows[1].text.startsWith('… '), 'continued cells are marked: ' + page.rows[1].text.slice(0, 40));
    assertInside(tall); assertNoOverlap(tall);
  });
  const wide = await pdf('breite-tabelle', `<table><tr>${Array.from({ length: 16 }, (_, i) => `<th>Spalte ${i}</th>`).join('')}</tr>${Array.from({ length: 5 }, (_, r) => `<tr>${Array.from({ length: 16 }, (_, c) => `<td>Wert-${r}-${c}</td>`).join('')}</tr>`).join('')}</table>`);
  test('F/a very wide table keeps every value with its column', () => {
    for (let r = 0; r < 5; r++) for (let c = 0; c < 16; c++) assert.ok(wide.lines.includes(`Spalte ${c} Wert-${r}-${c}`), `Wert-${r}-${c} in ${JSON.stringify(wide.lines.slice(0, 6))}`);
    assertInside(wide); assertNoOverlap(wide);
  });
  const medium = await pdf('sieben-spalten', `<table><tr>${Array.from({ length: 7 }, (_, i) => `<th>Kopf ${i}</th>`).join('')}</tr><tr>${Array.from({ length: 7 }, (_, i) => `<td>Zelle ${i} mit längerem Inhalt zum Umbruch</td>`).join('')}</tr></table>`);
  test('F/seven columns stay a table', () => {
    assert.ok(medium.lines.includes('Kopf 0 Kopf 1 Kopf 2 Kopf 3 Kopf 4 Kopf 5 Kopf 6'), JSON.stringify(medium.lines));
    assertInside(medium); assertNoOverlap(medium);
  });

  // ---- Characters ---------------------------------------------------------
  const samples = {
    umlaut: 'Größe über Öl, Ärger, naïve façade', euro: 'Preis 12,50 € „Zitat“ – Strich — …', arrow: 'A → B ← C ⇒ D ↔ E', check: '✓ erledigt ✔ ☑ ☐ ✗ ✅ ❌',
    greek: 'Ελληνικά αβγδω ΑΒΓΔΩ', cyrillic: 'Привет мир', japanese: '日本語のテキスト、カタカナと漢字。', math: '∑ ≤ ≥ ≠ ∞ √2 × ÷ ½', box: '┌─┬─┐ │ └─┘',
    emoji: '😀 🚀 👍 🎉 📄', hebrew: 'שלום עולם', combining: 'e\u0301 Z\u030C'
  };
  const chars = await pdf('zeichen', Object.values(samples).map((s) => `<p>${s}</p>`).join(''));
  for (const [name, sample] of Object.entries(samples)) {
    test(`Characters/${name} can be extracted unchanged`, () => {
      // Items in file order: this is what copying from a reader returns.
      assert.ok(allText(chars).includes(squash(sample)), `${sample} in ${allText(chars)}`);
    });
  }
  test('Characters/covered text has no notice', () => assert.doesNotMatch(chars.lines.join('\n'), /U\+/));
  test('Characters/bold, italic, heading, table and code cover the same characters', async () => {
    const doc = await pdf('zeichen-stile', `<h2>日本 → ✓ 😀</h2><p><b>日本 → ✓ 😀</b> <i>日本 → ✓ 😀</i></p><table><tr><th>→ 日</th><th>b</th></tr><tr><td>✓ 本</td><td>😀</td></tr></table><pre>日本 → ✓ 😀\n│ ├── ü</pre>`);
    const found = allText(doc);
    assert.equal(found.split(squash('日本 → ✓ 😀')).length - 1, 4);
    assert.ok(found.includes('│├──ü'));
    assert.doesNotMatch(found, /U\+/);
  });
  test('Characters/uncovered characters are named and announced at the top', async () => {
    const doc = await pdf('nicht-abgedeckt', '<p>Text नमस्ते Ende</p>');
    assert.match(doc.text, /\[U\+0928\]/);
    const notice = doc.lines.findIndex((l) => /U\+0928/.test(l));
    assert.ok(notice >= 0 && notice < doc.lines.findIndex((l) => l.startsWith('Text ')), JSON.stringify(doc.lines));
    assert.match(doc.lines.slice(0, 3).join(' '), /Markdown/);
    assert.match(doc.text, /Ende/, 'text after an unknown character must survive');
  });
  test('Characters/no silent ASCII replacement', async () => {
    const doc = await pdf('ersatz', '<p>─ ═ → ← • … “x” ‚y‘ ™</p>');
    assert.equal(squash(doc.lines[0]), squash('─ ═ → ← • … “x” ‚y‘ ™'));
  });
  test('Characters/invisible characters neither print nor raise the notice', async () => {
    const doc = await pdf('unsichtbar', '<p>a\u200Bb\u00ADc\uFEFFd ❤\uFE0F 👩\u200D💻</p>', 'a\u200Bb\u00ADc\uFEFFd ❤\uFE0F 👩\u200D💻');
    assert.equal(squash(doc.lines[0]), 'abcd❤👩💻');
  });
  test('Hebrew/runs from right to left and keeps numbers and Latin words readable', async () => {
    const doc = await pdf('hebraeisch', '<p>גרסה 2.4.0 של FlashDoc זמינה</p>');
    const items = doc.pages[0].items.filter((i) => i.str.trim());
    const x = (needle) => items.find((i) => i.str.includes(needle)).x;
    assert.ok(x('גרסה') > x('2.4.0') && x('2.4.0') > x('FlashDoc') && x('FlashDoc') > x('זמינה'), JSON.stringify(items.map((i) => [i.str, Math.round(i.x)])));
    const right = Math.max(...items.map((i) => i.x + i.width));
    assert.ok(right > 520, 'right-aligned, got ' + right);
  });

  test('Hebrew/list marker stands on the right', async () => {
    const doc = await pdf('hebraeische-liste', '<ol start="3"><li>שלום</li></ol>');
    const x = (part) => doc.pages[0].items.find((i) => i.str.includes(part)).x;
    assert.ok(x('3.') > x('שלום'));
  });
  test('Hebrew/order of words, numbers and signs matches the Unicode algorithm', () => {
    // Expected values from python-bidi 0.7.0, an independent implementation.
    for (const [text, rtl, expected] of JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'bidi-cases.json'), 'utf8'))) {
      const chars = [...text];
      assert.equal(context.FlashDocPdf.visualOrder(chars, rtl).order.map((i) => chars[i]).join(''), expected, JSON.stringify([text, rtl]));
    }
  });

  // ---- D: structure -------------------------------------------------------
  const d = await pdf('struktur', `<ol start="7"><li>Sieben<ul><li>Innen A<ol><li>Tief 1</li><li>Tief 2</li></ol></li><li>Innen B</li></ul></li><li>Acht<p>Zweiter Absatz</p></li></ol>
    <ul><li><input type="checkbox" checked> Fertig</li><li><input type="checkbox"> Offen</li></ul>
    <blockquote><p>Zitat eins</p><ul><li>Punkt im Zitat</li></ul><pre>code im zitat</pre></blockquote>
    <table><tr><th>A</th><th>B</th><th>C</th></tr><tr><td colspan="2">Über zwei Spalten</td><td>c1</td></tr><tr><td rowspan="2">Über zwei Zeilen</td><td>b2</td><td>Zeile 1<br>Zeile 2</td></tr><tr><td>b3</td><td></td></tr></table>
    <p>x<sup>2</sup> H<sub>2</sub>O <u>unter</u> <s>weg</s> <code>inline()</code></p><hr>
    <p><a href="https://example.org/a_(b)?q=ü&amp;x=1#t">Klammern</a> <a href="mailto:a@example.org">Mail</a></p>`);
  test('D/nested list numbers, depth and check marks', () => {
    for (const line of ['7. Sieben', '• Innen A', '1. Tief 1', '2. Tief 2', '• Innen B', '8. Acht', 'Zweiter Absatz', '☑ Fertig', '☐ Offen']) {
      assert.ok(d.lines.some((l) => l.replace(/^[◦▪]/, '•') === line), `${line} in ${JSON.stringify(d.lines)}`);
    }
    const x = (text) => d.pages[0].items.find((i) => i.str.startsWith(text)).x;
    assert.ok(x('Sieben') < x('Innen A') && x('Innen A') < x('Tief 1'));
    assert.ok(Math.abs(x('Zweiter Absatz') - x('Acht')) < 0.5, 'second paragraph belongs to the item');
  });
  test('D/every list counts for itself and other blocks have no marker', async () => {
    const doc = await pdf('listen', '<ul><li>Punkt</li></ul><ol><li>eins</li><li>zwei</li></ol><p>Absatz</p><ol><li>neu</li></ol><ol start="7"><li>Eins<p>Absatz im Punkt</p></li></ol>');
    assert.deepEqual(doc.lines, ['• Punkt', '1. eins', '2. zwei', 'Absatz', '1. neu', '7. Eins', 'Absatz im Punkt']);
  });
  test('D/merged cells keep their place', () => {
    const at = (text) => d.pages[0].items.find((i) => i.str === text);
    assert.ok(d.lines.includes('A B C'));
    assert.ok(Math.abs(at('c1').x - at('C').x) < 0.5, 'c1 below C');
    assert.ok(Math.abs(at('b2').x - at('B').x) < 0.5 && Math.abs(at('b3').x - at('B').x) < 0.5, 'b2, b3 below B');
    assert.equal(d.text.split('Über zwei Spalten').length, 2);
    assert.ok(at('Zeile 1').y > at('Zeile 2').y);
  });
  test('D/link targets with brackets, umlauts and mail addresses', () => {
    assert.deepEqual(d.links.map((l) => l.url), ['https://example.org/a_(b)?q=%C3%BC&x=1#t', 'mailto:a@example.org']);
  });
  test('D/inside margins, no overlap', () => { assertInside(d); assertNoOverlap(d); });

  // ---- E: plain text ------------------------------------------------------
  const plain = 'KEINE ERFUNDENE ÜBERSCHRIFT\n\n- Punkt\n  eingerückt   mit Abstand\n\n**roh** <b>';
  const e = await pdf('reiner-text', '', plain);
  test('E/plain text is printed as marked', () => {
    assert.deepEqual(e.lines, ['KEINE ERFUNDENE ÜBERSCHRIFT', '- Punkt', 'eingerückt mit Abstand', '**roh** <b>']);
    const x = (word) => e.pages[0].items.find((i) => i.str.startsWith(word)).x;
    assert.ok(x('eingerückt') - x('- Punkt') > 4, 'indentation stays');
    assert.ok(e.pages[0].items.some((i) => i.str.trim() === '' && i.width > 7), 'three blanks stay three blanks');
    const sizes = new Set(e.pages[0].items.filter((i) => i.str.trim()).map((i) => i.height.toFixed(1)));
    assert.equal(sizes.size, 1, 'one font size, no invented heading');
  });

  // ---- Seeded random documents --------------------------------------------
  test('Random/60 documents keep all text inside the page without overlap', async () => {
    let seed = Number(process.env.FLASHDOC_SEED || 1);
    const random = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
    const pick = (list) => list[random(list.length)];
    let id = 0;
    let words = [];
    const word = () => { words.push(pick(['Wort', 'länger-zusammengesetzt', '2.4.0', '→', '日本語', 'שלום', '😀', 'x'.repeat(1 + random(90)), 'https://example.org/a/b?c=d']) + 'q' + id++ + 'q'); return words[words.length - 1]; };
    const inline = (n) => Array.from({ length: 1 + random(n) }, () => { const w = word(); return pick([w, w, `<b>${w}</b>`, `<i>${w}</i>`, `<code>${w}</code>`, `<a href="https://example.org/">${w}</a>`, `<s>${w}</s>`, w + '<br>']); }).join(' ');
    const block = (depth) => {
      const kind = random(depth > 3 ? 3 : 8);
      if (kind < 2) return `<p>${inline(40)}</p>`;
      if (kind === 2) return ((level) => `<h${level}>${inline(8)}</h${level}>`)(1 + random(6));
      if (kind === 3) return `<pre>${Array.from({ length: 1 + random(30) }, () => ' '.repeat(random(9)) + word()).join('\n')}</pre>`;
      if (kind === 4) return `<blockquote>${block(depth + 1)}${block(depth + 1)}</blockquote>`;
      if (kind === 5) {
        const columns = 1 + random(14);
        return `<table>${Array.from({ length: 2 + random(12) }, (_, y) => `<tr>${Array.from({ length: columns }, () => (y ? `<td${random(12) ? '' : ' rowspan="2"'}>${inline(random(9) ? 5 : 150)}</td>` : `<th>${inline(2)}</th>`)).join('')}</tr>`).join('')}</table>`;
      }
      const tag = pick(['ul', 'ol']);
      return `<${tag}>${Array.from({ length: 1 + random(6) }, () => `<li>${inline(12)}${random(3) ? '' : block(depth + 1)}</li>`).join('')}</${tag}>`;
    };
    for (let n = 0; n < Number(process.env.FLASHDOC_RUNS || 60); n++) {
      const from = id; const start = seed;
      words = [];
      const html = Array.from({ length: 1 + random(6) }, () => block(0)).join('');
      const doc = await pdf('zufall', html);
      doc.tables = html.includes('<table');
      try {
        const found = allText({ pages: doc.pages.map((p) => ({ items: p.items.filter((i) => !FOOTER.test(i.str)) })) });
        const count = (text) => { const all = {}; for (const char of text) all[char] = (all[char] || 0) + 1; return all; };
        if (doc.tables) {
          // Rows may continue on the next page between other cells, and column
          // names repeat. So every character must be there at least as often.
          const have = count(found);
          for (const [char, times] of Object.entries(count(squash(words.join(''))))) assert.ok(have[char] >= times, `${char}: ${have[char]} of ${times}`);
        } else for (let i = from; i < id; i++) assert.equal(found.split(`q${i}q`).length, 2, `word ${i}`);
        assertInside(doc); assertNoOverlap(doc);
      } catch (error) { error.message = `document ${n}, seed ${start}: ${error.message}`; throw error; }
    }
  });

  // ---- File ---------------------------------------------------------------
  test('File/small documents stay small and embed their fonts', async () => {
    const doc = await pdf('klein', '<h1>Titel</h1><p>Text mit <b>fett</b>.</p>');
    assert.ok(doc.bytes.length < 80000, String(doc.bytes.length));
    assert.doesNotMatch(doc.bytes.toString('latin1'), /\/BaseFont \/(Helvetica|Times|Courier)/);
  });
  test('File/no print action, script or automatic opening', () => {
    assert.doesNotMatch(long.bytes.toString('latin1'), /\/(JavaScript|JS|OpenAction \d|Launch|AutoPrint|Named)/);
  });
  test('File/the same input gives the same content twice', async () => {
    const [a, b] = [await pdf('klein', '<p>gleich → 日</p>'), await pdf('klein', '<p>gleich → 日</p>')];
    assert.deepEqual(a.lines, b.lines);
    assert.equal(a.bytes.length, b.bytes.length);
  });
  // ---- Defects found by the review of the first delivery -------------------
  const words = (from, to) => Array.from({ length: to - from }, (_, i) => `w${from + i}`).join(' ');
  test('Review/a list item whose first table row is higher than a page is printed completely, once', async () => {
    const doc = await pdf('punkt-mit-hoher-zeile', `<ol start="5"><li><table><tr><td>L</td><td>${words(0, 3000)}</td></tr></table></li></ol>`);
    const found = doc.pages.flatMap((p) => p.items.map((i) => i.str)).join(' ').match(/w\d+/g);
    assert.equal(found.length, 3000);
    assert.equal(new Set(found).size, 3000);
    assert.equal(doc.lines.filter((line) => /^5\./.test(line)).length, 1);
    assertInside(doc);
  });
  test('Review/a list number appears once when the header of its table is repeated', async () => {
    const doc = await pdf('punkt-mit-tabelle', `<ol start="5"><li><table><tr><th>A</th><th>B</th></tr>${Array.from({ length: 90 }, (_, i) => `<tr><td>K${i}</td><td>V${i}</td></tr>`).join('')}</table></li><li>six</li></ol>`);
    assert.ok(doc.pages.length > 2);
    assert.equal(doc.lines.filter((line) => /^5\./.test(line)).length, 1);
    assert.equal(doc.lines.filter((line) => /\bA\s+B\b/.test(line)).length, doc.pages.length);
  });
  const wideRow = (row) => Array.from({ length: 11 }, (_, i) => `<td>value-${row}-${i + 1}-unbreakable</td>`).join('');
  test('Review/a wide table names the merged heading for each of its columns and repeats a cell that covers rows', async () => {
    const doc = await pdf('breite-tabelle-verbunden', `<table><thead><tr><th>Name</th><th colspan="2">Umsatz</th>${Array.from({ length: 9 }, (_, i) => `<th>Col${i}</th>`).join('')}</tr></thead><tbody><tr><td rowspan="2">REGION NORD</td>${wideRow("a")}</tr><tr>${wideRow("b")}</tr></tbody></table>`);
    assert.equal(doc.lines.filter((line) => /^Name\s+REGION NORD/.test(line)).length, 2, doc.lines.join('\n'));
    for (const row of 'ab') for (const column of [1, 2]) assert.ok(doc.lines.some((line) => new RegExp(`^Umsatz\\s+value-${row}-${column}-`).test(line)), doc.lines.join('\n'));
    assert.ok(!doc.lines.some((line) => /^3\s/.test(line)));
  });
  test('Review/a merged heading is one cell', () => {
    const { gridOf, fromSelection } = context.FlashDocDocument;
    const { columns } = gridOf(fromSelection({ html: '<table><tr><th>N</th><th colspan="2">U</th><th>X</th></tr><tr><td>1</td><td>2</td><td>3</td></tr></table>' }).blocks[0]);
    assert.equal(columns[2], null);
    assert.equal(columns[3], 'X');
  });
  test('Review/deep nesting stays readable on the page', async () => {
    for (const [name, open, close, depth] of [['liste', '<ul><li>L', '</li></ul>', 40], ['zitat', '<blockquote><p>Q</p>', '</blockquote>', 60]]) {
      const doc = await pdf('tief-' + name, open.repeat(depth) + '<p>deepest text here</p>' + close.repeat(depth));
      assert.ok(doc.lines.some((line) => line.includes('deepest text here')), name + ': ' + doc.lines.slice(-6).join(' / '));
      assertInside(doc);
    }
  });
  test('Review/combining marks sit on their letter and stay next to it in the text', async () => {
    const doc = await pdf('zeichen-mit-akzent', '<h1>שָׁלוֹם עֲלֵיכֶם</h1><p>x̄ = 5, n̈ und p̂ sowie X̄ sind</p><p>é und ä</p>');
    const items = doc.pages[0].items;
    // Each pointed letter is written on its own, so its marks can be placed.
    for (const letter of 'שעלכ') assert.ok(items.some((item) => [...item.str].filter((char) => /\p{L}/u.test(char)).join('') === letter), JSON.stringify(items.map((i) => i.str)));
    for (const [base, mark] of [['x', '\u0304'], ['n', '\u0308'], ['p', '\u0302']]) {
      const at = items.findIndex((item) => item.str.normalize('NFD').includes(mark) && (item.str.includes(base) || items[items.indexOf(item) - 1]?.str.endsWith(base)));
      assert.ok(at >= 0, `${base} with its mark: ${JSON.stringify(items.map((i) => i.str))}`);
      if (items[at].str.includes(base)) continue;
      const letter = items[at - 1];
      const right = letter.x + letter.width;
      assert.ok(items[at].x < right && items[at].x > right - 10, `${base}: letter ends at ${right}, mark at ${items[at].x}`);
    }
    assert.ok(allText(doc).includes(squash('x̄ = 5, n̈ und p̂ sowie X̄ sind')), allText(doc));
    assertInside(doc);
  });
  test('File/label PDF still works', async () => {
    const { blob } = await flashDoc.createBlob('Zeile eins\nZeile zwei', 'label', '');
    const label = await parsePdf(Buffer.from(await blob.arrayBuffer()));
    assert.deepEqual(label.lines, ['Zeile eins', 'Zeile zwei']);
    assert.deepEqual(label.pages[0].size.map(Math.round), [0, 0, 252, 79]);
  });

  const { failed } = await contract.run();
  process.exit(failed ? 1 : 0);
})().catch((error) => { console.error('FATAL', error); process.exit(1); });
