#!/usr/bin/env node
/**
 * I01-I04: difficult pages -> captured structure -> Markdown, in a real page.
 * The capture code of the given extension directory runs in Chromium and the
 * result goes through the shipped document model and Markdown renderer.
 * "«" and "»" in a fixture mark where the selection starts and ends.
 * Usage: node scripts/capture-cases-e2e.mjs [extension-dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { chromium, createChecks } from './lib/browser.mjs';

const { loadWorker } = createRequire(import.meta.url)('./lib/load-worker.cjs');
const root = path.resolve(process.argv[2] || '.');
const { check, state } = createChecks();
const { flashDoc } = await loadWorker(root);
const browser = await chromium.launch({ channel: process.env.FLASHDOC_PW_CHANNEL || 'chromium' });
const page = await browser.newPage();
await page.route('**/*', (route) => (route.request().url() === 'http://site.test/' ? route.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' }) : route.abort()));
await page.goto('http://site.test/');
await page.addScriptTag({ content: fs.readFileSync(path.join(root, 'selection-payload.js'), 'utf8') });

async function capture(html) {
  const marked = html.includes('«') ? html : `<p id="edge-a">«</p>${html}<p id="edge-b">»</p>`;
  return page.evaluate((body) => {
    document.body.innerHTML = body;
    const range = document.createRange();
    for (const [mark, set] of [['«', 'setStart'], ['»', 'setEnd']]) {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let node; while ((node = walker.nextNode()) && !node.data.includes(mark));
      const at = node.data.indexOf(mark);
      node.deleteData(at, 1);
      range[set](node, at);
    }
    const selection = getSelection(); selection.removeAllRanges(); selection.addRange(range);
    const started = performance.now();
    const { text, html: result } = globalThis.FlashDocSelection.captureFromWindow(window);
    return { text, html: result, ms: performance.now() - started };
  }, marked);
}
const render = async (payload, format) => (await (await flashDoc.createBlob(payload.text, format, payload.html)).blob.text()).trim();
async function md(name, html, expected) {
  const payload = await capture(html);
  const out = await render(payload, 'md');
  check(name, expected instanceof RegExp ? expected.test(out) : out === expected, JSON.stringify({ out, payload }));
  return payload;
}
const table = (...lines) => lines.map((cells, i) => `| ${cells.join(' | ')} |` + (i === 0 ? '\n|' + ' --- |'.repeat(cells.length) : '')).join('\n');

console.log('\n== Partly selected tables keep the columns');
const quarters = (a, b) => `<h2>Umsatz</h2><table><thead><tr><th></th><th>${a}Q1</th><th>Q2</th></tr></thead><tbody><tr><td>Nord</td><td>10</td><td>20</td></tr><tr><td>Süd</td><td>30</td><td>40${b}</td></tr></tbody></table>`;
await md('start beside an empty corner cell', quarters('«', '»'), table(['', 'Q1', 'Q2'], ['Nord', '10', '20'], ['Süd', '30', '40']));
await md('start at the end of the heading above', quarters('', '»').replace('Umsatz', 'Umsatz«'), table(['', 'Q1', 'Q2'], ['Nord', '10', '20'], ['Süd', '30', '40']));
await md('start and end inside rows', '<table><tr><td>Ann</td><td>«Lead</td><td>111</td></tr><tr><td>Bob</td><td>Dev</td><td>222</td></tr><tr><td>Cy</td><td>QA»</td><td>333</td></tr></table>',
  table(['', '', ''], ['', 'Lead', '111'], ['Bob', 'Dev', '222'], ['Cy', 'QA', '']));
await md('start below a cell that covers several rows', '<table><tr><td rowspan="3">Obst</td><td>Apfel</td><td>1</td></tr><tr><td>«Birne</td><td>2</td></tr><tr><td>Feige</td><td>3</td></tr><tr><td>Gemüse</td><td>Lauch</td><td>4»</td></tr></table>',
  table(['', '', ''], ['', 'Birne', '2'], ['', 'Feige', '3'], ['Gemüse', 'Lauch', '4']));
await md('columns outside the selection add nothing', '<table><tr><td>A</td><td>«b</td><td>c»</td><td>D</td></tr></table>', table(['', ''], ['b', 'c']));
await md('a single cell is no table', '<table><tr><td>A</td><td>«b»</td></tr></table>', 'b');
await md('a triple click brings no neighbour', '<table><tr><td>«Alpha</td><td>»Beta</td></tr></table>', 'Alpha');
await md('non-selectable line numbers are no column', '<table><tr><td style="user-select:none">1</td><td>«a</td><td>b</td></tr><tr><td style="user-select:none">2</td><td>c</td><td>d»</td></tr></table>', table(['', ''], ['a', 'b'], ['c', 'd']));
await md('a hidden row and an empty cell', '<table><tr><th>«A</th><th>B</th></tr><tr style="display:none"><td>x</td><td>y</td></tr><tr><td>1</td><td></td></tr><tr><td></td><td>2»</td></tr></table>', table(['A', 'B'], ['1', ''], ['', '2']));

console.log('\n== Visible text only, and all of it');
const chat = '<style>.row{user-select:none}.msg{user-select:text}</style><div class="row"><b>Ann 10:01</b><div class="msg">«Hello there</div></div><div class="row"><b>Bob</b><div class="msg">Second message</div></div><p>Footer note»</p>';
const chatPayload = await md('selectable text inside a non-selectable area', chat, 'Hello there\n\nSecond message\n\nFooter note');
check('... also in the text file', /Hello there\s+Second message\s+Footer note/.test(await render(chatPayload, 'txt')), await render(chatPayload, 'txt'));
await md('visible text inside a hidden area', '<p>«Start</p><div style="visibility:hidden">no <p style="visibility:visible">shown</p></div><p>end»</p>', 'Start\n\nshown\n\nend');
await md('a hidden checkbox and hidden images are no content', '<p>«Intro</p><div><input type="checkbox" style="display:none"><h2>Contents</h2></div><p>Logo <img alt="Light" src="a.png"><img alt="Dark" src="b.png" style="display:none"><img alt="Gone" src="c.png" style="visibility:hidden"> x»</p>', 'Intro\n\n## Contents\n\nLogo ![Light](http://site.test/a.png) x');

console.log('\n== Styles of the page');
await md('styled list items stay in the list', '<ol><li style="font-weight:700">Eins</li><li>Zwei</li><li style="text-decoration:line-through">Drei</li><li>Vier</li></ol>', '1. **Eins**\n2. Zwei\n3. ~~Drei~~\n4. Vier');
await md('the same with a class', '<style>.d{text-decoration:line-through}.s{font-weight:700}</style><ul><li class="d">Milch</li><li class="s">Brot</li><li>Salz</li></ul>', '- ~~Milch~~\n- **Brot**\n- Salz');
await md('bold only where the page shows bold', '<b style="font-weight:normal"><p><span style="font-weight:700">Fett</span><span style="font-weight:400"> normal </span><span style="font-style:italic">kursiv</span></p><ul><li><p>a</p></li></ul></b>', '**Fett** normal *kursiv*\n\n- a');
await md('elements laid out as blocks start a new line', '<style>my-item,my-t{display:block}</style><my-t>Summe</my-t><my-item>Äpfel 3</my-item><my-item>7 Birnen</my-item><center>Titel</center><center>Unter</center><fieldset><legend>Adresse</legend>Weg 1</fieldset>',
  'Summe\n\nÄpfel 3\n\n7 Birnen\n\nTitel\n\nUnter\n\nAdresse\n\nWeg 1');
await md('labels of a drawing stay apart', '<svg width="90" height="40"><text y="15">2023</text><text y="35">2024</text></svg>', '2023\n\n2024');
await md('code lines laid out as blocks', '<pre><code><span style="display:block">a = 1</span><span style="display:block">  b = 2</span></code></pre>', '```\na = 1\n  b = 2\n```');
await md('code lines in a grid are not doubled', '<pre><code style="display:grid"><span>a = 1</span>\n<span> </span>\n<span>b = 2</span></code></pre>', /^```\na = 1\n ?\nb = 2\n```$/);
await md('a drop cap stays in its word', '<p><span style="float:left;font-size:40px">E</span>s war <b>einmal</b></p>', 'Es war **einmal**');
await md('a badge stays in its sentence', '<div>Preis <span style="position:absolute;top:0;right:0">neu</span> 10</div>', 'Preis neu 10');

console.log('\n== Numbers as shown on the page');
await md('part of a list that counts down', '<ol reversed><li>c</li><li>«b</li><li>a»</li></ol>', /^2\. b\n+1[.)] a$/);
await md('hidden items are not counted', '<ol><li style="display:none">weg</li><li>«eins</li><li>zwei»</li></ol>', '1. eins\n2. zwei');
{
  const { ms } = await capture('<ol>' + '<li>Punkt</li>'.repeat(3000) + '</ol>');
  check('3000 numbered items are captured quickly', ms < 600, ms + ' ms');
}

console.log('\n== White space the page keeps');
const python = 'def f(x):\n    if x:\n        return  1\n\nprint(f(2))';
await md('indented text with preserved blanks', `<p>Frage:</p><div style="white-space:pre-wrap">${python}</div>`, 'Frage:\n\n```\ndef f(x):\n    if x:\n        return  1\n```\n\nprint(f(2))');
await md('a code element laid out as a block', '<code style="display:block;white-space:pre">a:\n  b:\n    - c</code>', '```\na:\n  b:\n    - c\n```');
await md('repeated blanks in a sentence', '<p style="white-space:pre-wrap">a   b <b>c  d</b></p>', 'a\u00a0\u00a0 b **c\u00a0 d**');
await md('ordinary text collapses as before', '<p>a   b\n   c</p>', 'a b c');
await md('line breaks without indentation stay text', '<div style="white-space:pre-line">eins\nzwei</div>', 'eins  \nzwei');

console.log('\n== Formulas');
await md('a fraction and a power', '<p>Wert <math><mfrac><mi>1</mi><mn>2</mn></mfrac></math> und <math><msup><mn>10</mn><mn>6</mn></msup></math> und <math><mfrac><mrow><mi>a</mi><mo>+</mo><mi>b</mi></mrow><msqrt><mi>x</mi></msqrt></mfrac></math>.</p>', 'Wert 1/2 und 10<sup>6</sup> und (a+b)/√(x).');
const katex = '<style>.katex-mathml{position:absolute;clip:rect(1px,1px,1px,1px);width:1px;height:1px;overflow:hidden}</style>';
const formula = '<span class="katex"><span class="katex-mathml"><math><semantics><mrow><mi>E</mi><mo>=</mo><mi>m</mi><msup><mi>c</mi><mn>2</mn></msup></mrow><annotation encoding="application/x-tex">E=mc^2</annotation></semantics></math></span><span class="katex-html" aria-hidden="true"><span>E</span><span>=</span><span>mc</span><span>2</span></span></span>';
await md('a typeset formula appears once in its sentence', `${katex}<p>Energie ist ${formula}, wie <strong>bekannt</strong>.</p>`, 'Energie ist `E=mc^2`, wie **bekannt**.');
await md('... also when the selection ends with it', `${katex}<p>«Energie ist ${formula.replace('<span>2</span>', '<span>2»</span>')}, wie</p>`, 'Energie ist `E=mc^2`');

await browser.close();
console.log(`\n${state.passed} passed, ${state.failures} failed`);
process.exit(state.failures ? 1 : 0);
