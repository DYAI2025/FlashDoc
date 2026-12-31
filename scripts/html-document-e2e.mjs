#!/usr/bin/env node
/**
 * I07 / FLAS-30: HTML reading document and HTML source are two actions.
 * Files are made by the packed extension and opened in a fresh browser.
 * Usage: node scripts/html-document-e2e.mjs <extracted-zip-dir>
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, launchExtension, servePages, createChecks, sleep } from './lib/browser.mjs';

const { check, state } = createChecks();
const A = fs.readFileSync(new URL('./fixtures/release-check.html', import.meta.url), 'utf8');
const D = `<ol start="7"><li>Sieben<ul><li>Innen A<ol><li>Tief 1</li></ol></li><li>Innen B</li></ul></li><li>Acht</li></ol>
<ul><li><input type="checkbox" checked> Fertig</li><li><input type="checkbox"> Offen</li></ul>
<table><tr><th>A|B</th><th>Leer</th><th>C</th></tr><tr><td colspan="2">Über zwei</td><td>eins<br>zwei</td></tr><tr><td rowspan="2">Tief</td><td></td><td>x</td></tr><tr><td>y</td><td>z</td></tr></table>
<p>Zeile eins<br>Zeile zwei</p><p><a href="mailto:a@example.org">Mail</a> <a href="https://example.org/a_(b)?q=1&amp;r=&quot;2&quot;">Klammern</a> <a href="/relativ">Relativ</a></p>`;
const SOURCE = '<!doctype html>\n<h1 onclick="alert(1)">Titel</h1>\n\t<script>document.title = "ausgeführt";</script>\n<p>a &amp; b   c</p>';
const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const HEADINGS = (n) => Array.from({ length: n }, (_, i) => `<h${2 + (i % 2)}>Kapitel ${i % 3}</h${2 + (i % 2)}><p>Text ${i}</p>`).join('');
const WIDE = `<h2>Breit</h2><table><tr>${Array.from({ length: 14 }, (_, i) => `<th>Spalte-${i}</th>`).join('')}</tr><tr>${Array.from({ length: 14 }, (_, i) => `<td>Wert-${i}-lang</td>`).join('')}</tr></table><pre><code>${'codewort '.repeat(60)}</code></pre><p>${'wortohneleerzeichen'.repeat(20)}</p><ul><li>Liste<pre>${'tief '.repeat(80)}</pre></li></ul>`;
const site = await servePages({
  '/a': `<!doctype html><html lang="de"><meta charset="utf-8"><title>Seitentitel</title><main id="a">${A}</main><main id="d">${D}</main></html>`,
  '/g': `<!doctype html><meta charset="utf-8"><title>G</title><main id="g"><p onclick="alert(1)">Vorher <a href="javascript:alert(1)">Falle</a> <a href="/pfad?x=1">Relativ</a></p><img src="/bild.png" alt="Ein Bild"><form action="/senden"><button>Knopf</button></form><iframe src="/rahmen"></iframe><style>p{color:red}</style><p>&lt;script&gt;alert("x")&lt;/script&gt; &amp;amp; "Zitat"</p></main>`,
  '/s': `<!doctype html><meta charset="utf-8"><title>S</title><pre id="s">${escape(SOURCE)}</pre>`,
  '/h3': `<!doctype html><meta charset="utf-8"><title>H</title><main id="h">${HEADINGS(3)}</main>`,
  '/h6': `<!doctype html><meta charset="utf-8"><title>H</title><main id="h">${HEADINGS(6)}</main>`,
  '/w': `<!doctype html><meta charset="utf-8"><title>W</title><main id="w">${WIDE}</main>`,
  '/he': '<!doctype html><html lang="he" dir="rtl"><meta charset="utf-8"><title>T</title><main id="he"><h2>שלום עולם</h2><p>זוהי פסקה בעברית עם מספיק מילים כדי לזהות את השפה.</p></main></html>'
});
const ext = await launchExtension(process.argv[2] || '.');
const { ctx, sw } = ext;
const page = await ctx.newPage();
const save = async (url, id, format) => {
  await page.goto(site.origin + url);
  await page.evaluate((i) => getSelection().selectAllChildren(document.getElementById(i)), id);
  const files = await ext.captureDownloads(() => sw.evaluate(async ({ url, format }) => {
    const tab = (await chrome.tabs.query({})).find((t) => t.url === url);
    await globalThis.__flashDoc.onContextMenuClicked({ menuItemId: 'flashdoc-' + format, selectionText: '', frameId: 0 }, tab);
  }, { url: site.origin + url, format }), { settle: 60 });
  return files[0].filename;
};

// A second, clean browser: what a reader sees who gets the file.
const reader = await chromium.launch();
const readerContext = await reader.newContext({ viewport: { width: 1280, height: 900 } });
const view = await readerContext.newPage();
const requests = [];
view.on('request', (r) => requests.push(r.url()));
let dialogs = 0; view.on('dialog', (d) => { dialogs++; d.dismiss(); });
const open = async (file) => { requests.length = 0; await view.goto(pathToFileURL(file).href); await sleep(150); return requests.filter((u) => u !== pathToFileURL(file).href); };
const run = async (name, fn) => { console.log('\n== ' + name); try { await fn(); } catch (error) { check(name, false, error.message.split('\n')[0]); } };

await run('A: complete semantic document', async () => {
  const file = await save('/a', 'a', 'html-document');
  check('the file is called .html', /\.html$/.test(file), file);
  check('UTF-8 without BOM, doctype first', fs.readFileSync(file).subarray(0, 15).toString() === '<!doctype html>');
  const extra = await open(file);
  const dom = await view.evaluate(() => ({
    mode: document.compatMode, charset: document.characterSet, lang: document.documentElement.lang, title: document.title,
    viewport: document.querySelector('meta[name=viewport]')?.content,
    rows: [...document.querySelectorAll('tr')].map((r) => [...r.cells].map((c) => c.tagName + (c.scope ? '@' + c.scope : '') + ':' + c.textContent)),
    thead: document.querySelectorAll('thead tr').length, link: document.querySelector('a')?.href, start: document.querySelector('ol')?.start, items: [...document.querySelectorAll('ol > li')].map((l) => l.textContent),
    code: document.querySelector('pre > code')?.textContent, quote: document.querySelector('blockquote')?.textContent, strong: document.querySelector('strong')?.textContent,
    order: [...document.querySelector('main').children].map((e) => (e.querySelector('table') ? 'TABLE' : e.tagName)), nav: document.querySelectorAll('nav').length
  }));
  check('standards mode, UTF-8, language, title, viewport', dom.mode === 'CSS1Compat' && dom.charset === 'UTF-8' && dom.lang === 'de' && dom.title === 'Release-Check für die mobile App' && /width=device-width/.test(dom.viewport), JSON.stringify(dom));
  check('table with column headers and joined rows', dom.thead === 1 && dom.rows[0].join() === 'TH@col:Gerät,TH@col:Version,TH@col:Ergebnis' && dom.rows[2].join() === 'TD:iPhone 15,TD:2.4.0,TD:Offen', JSON.stringify(dom.rows));
  check('link target, list from 3, code, quote, bold', dom.link === 'https://example.org/leitfaden' && dom.start === 3 && dom.items.length === 2 && dom.code === 'npm run test:mobile -- --device ios' && dom.quote === 'Die Freigabe wartet auf den zweiten Test.' && dom.strong === 'zwei Geräte', JSON.stringify(dom));
  check('order of blocks', dom.order.join() === 'H2,P,TABLE,BLOCKQUOTE,H3,OL,PRE', dom.order.join());
  check('no contents list for two headings, no request', dom.nav === 0 && extra.length === 0, extra.join());
  if (process.env.FD_SHOT) await view.screenshot({ path: process.env.FD_SHOT });
});

await run('B and D: partial selection and difficult structure', async () => {
  await page.goto(site.origin + '/a');
  await page.evaluate(() => { document.querySelector('tbody tr:nth-child(2) td').id = 'zelle'; });
  await page.evaluate(() => getSelection().selectAllChildren(document.getElementById('zelle')));
  const [b] = await ext.captureDownloads(() => sw.evaluate(async (u) => { const tab = (await chrome.tabs.query({})).find((t) => t.url === u); await globalThis.__flashDoc.onContextMenuClicked({ menuItemId: 'flashdoc-html-document', selectionText: '', frameId: 0 }, tab); }, site.origin + '/a'));
  await open(b.filename);
  check('B: only the marked cell', await view.evaluate(() => document.body.innerText.trim()) === 'iPhone 15');
  await open(await save('/a', 'd', 'html-document'));
  const d = await view.evaluate(() => {
    const [table] = document.querySelectorAll('table');
    return { cells: [...table.rows].map((r) => [...r.cells].map((c) => `${c.innerText}/${c.colSpan}x${c.rowSpan}`)), start: document.querySelector('ol').start,
      depth: document.querySelectorAll('ol > li > ul > li > ol > li').length, tasks: [...document.querySelectorAll('ul')].at(-1).innerText, br: document.querySelectorAll('p br').length,
      links: [...document.querySelectorAll('a')].map((a) => a.getAttribute('href')), controls: document.querySelectorAll('input,button,form').length };
  });
  check('merged and empty cells keep their place', JSON.stringify(d.cells) === JSON.stringify([['A|B/1x1', 'Leer/1x1', 'C/1x1'], ['Über zwei/2x1', 'eins\nzwei/1x1'], ['Tief/1x2', '/1x1', 'x/1x1'], ['y/1x1', 'z/1x1']]), JSON.stringify(d.cells));
  check('nested list from 7, task state, line break', d.start === 7 && d.depth === 1 && /☑\s*Fertig[\s\S]*☐\s*Offen/.test(d.tasks) && d.br === 1 && d.controls === 0, JSON.stringify(d));
  check('link targets are complete', d.links.join('|') === `mailto:a@example.org|https://example.org/a_(b)?q=1&r=%222%22|${site.origin}/relativ`, d.links.join('|'));
});

await run('G: nothing active, nothing loaded', async () => {
  const before = site.requests.length;
  const file = await save('/g', 'g', 'html-document');
  const served = site.requests.length;
  const extra = await open(file);
  const g = await view.evaluate(() => ({
    active: document.querySelectorAll('script,iframe,object,embed,form,input,button,img,link,base,svg,video,audio').length,
    handlers: [...document.querySelectorAll('*')].flatMap((e) => e.getAttributeNames()).filter((n) => /^on/.test(n)), links: [...document.querySelectorAll('a')].map((a) => a.getAttribute('href')),
    text: document.body.innerText, csp: document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.content || ''
  }));
  check('no active element, handler or script link', g.active === 0 && g.handlers.length === 0 && !g.links.some((l) => /^javascript/i.test(l)), JSON.stringify(g));
  check('literal markup stays text', g.text.includes('<script>alert("x")</script> &amp; "Zitat"') && dialogs === 0, g.text);
  check('image is named, not loaded; zero requests on opening', g.text.includes('Ein Bild') && extra.length === 0 && site.requests.length === served && served > before, extra.join());
  check('a policy forbids scripts and loading', /default-src 'none'/.test(g.csp), g.csp);
});

await run('Reading layout', async () => {
  const file = await save('/w', 'w', 'html-document');
  for (const width of [320, 1280]) {
    await view.setViewportSize({ width, height: 800 }); await open(file);
    const m = await view.evaluate(() => ({ page: document.documentElement.scrollWidth, view: innerWidth, size: parseFloat(getComputedStyle(document.querySelector('p')).fontSize),
      boxes: [...document.querySelectorAll('pre, [role=region]')].map((e) => [e.scrollWidth > e.clientWidth, getComputedStyle(e).overflowX, e.tabIndex, Boolean(e.getAttribute('aria-label') || e.tagName === 'PRE')]) }));
    check(`${width} px: no sideways page scroll, table and code scroll inside and by keyboard`, m.page <= m.view && m.size >= 15 && m.boxes.length === 3 && m.boxes.filter(([scrolls]) => scrolls).length >= (width === 320 ? 3 : 1) && m.boxes.every(([, x, tab, name]) => x === 'auto' && tab === 0 && name), JSON.stringify(m));
    if (process.env.FD_SHOT) await view.screenshot({ path: process.env.FD_SHOT.replace('.png', `-${width}.png`) });
  }
  const pdf = path.join(os.tmpdir(), 'flashdoc-print.pdf');
  await view.pdf({ path: pdf, format: 'A4' });
  const { createRequire } = await import('node:module');
  const { parsePdf } = createRequire(import.meta.url)('./lib/parsers.cjs');
  const print = (await parsePdf(fs.readFileSync(pdf))).pages.flatMap((p) => p.items.map((i) => i.str)).join('').replace(/\s/g, '');
  const width = (await parsePdf(fs.readFileSync(pdf))).pages[0].size[2];
  const right = Math.max(...(await parsePdf(fs.readFileSync(pdf))).pages.flatMap((p) => p.items.filter((i) => i.str.trim()).map((i) => i.x + i.width)));
  check('print holds every table value and all code inside the page', Array.from({ length: 14 }, (_, i) => `Wert-${i}-lang`).every((v) => print.includes(v)) && print.split('codewort').length === 61 && right <= width, JSON.stringify({ right, width }));
  await view.setViewportSize({ width: 1280, height: 900 });
  await open(await save('/h3', 'h', 'html-document'));
  const three = await view.evaluate(() => document.querySelectorAll('nav').length);
  await open(await save('/h6', 'h', 'html-document'));
  const six = await view.evaluate(() => { const links = [...document.querySelectorAll('nav a')]; return { n: links.length, ok: links.every((a, i) => document.getElementById(decodeURIComponent(a.hash.slice(1))) === document.querySelectorAll('main :is(h2,h3)')[i] && a.textContent === document.querySelectorAll('main :is(h2,h3)')[i].textContent), unique: new Set(links.map((a) => a.hash)).size, label: document.querySelector('nav')?.getAttribute('aria-label') }; });
  check('contents list from four headings on, unique targets also for equal titles', three === 0 && six.n === 6 && six.ok && six.unique === 6 && six.label, JSON.stringify({ three, six }));
  await open(await save('/he', 'he', 'html-document'));
  check('Hebrew: language and direction', await view.evaluate(() => document.documentElement.lang === 'he' && document.documentElement.dir === 'rtl'));
});

await run('Source stays source', async () => {
  const read = async (url, id, format) => fs.readFileSync(await save(url, id, format), 'utf8');
  const source = await read('/s', 's', 'html');
  check('html source is saved character by character', source === SOURCE, JSON.stringify(source));
  check('smart save of marked source gives the same source', await read('/s', 's', 'auto') === SOURCE);
  const doc = await save('/s', 's', 'html-document');
  await open(doc);
  check('explicit document of source shows it as text, runs nothing', await view.evaluate((s) => document.querySelector('pre code')?.textContent === s && document.title !== 'ausgeführt', SOURCE) && dialogs === 0);
});

await run('Stored menu choice', async () => {
  const offer = (stored, offered) => sw.evaluate(async ({ stored, offered }) => {
    await chrome.storage.sync.remove(['contextMenuFormats', 'offeredFormats']);
    if (stored) await chrome.storage.sync.set({ contextMenuFormats: stored });
    if (offered) await chrome.storage.sync.set({ offeredFormats: offered });
    await globalThis.__flashDoc.offerNewFormats();
    return (await chrome.storage.sync.get('contextMenuFormats')).contextMenuFormats || null;
  }, { stored, offered });
  const old = ['auto', 'txt', 'md', 'docx', 'json', 'js', 'ts', 'py', 'html', 'css', 'xml', 'sql', 'sh', 'yaml', 'csv', 'pdf', 'label', 'saveas'];
  check('everything was switched on: the new format appears', (await offer(old))?.includes('html-document'));
  check('an own choice stays as it is', JSON.stringify(await offer(['md', 'pdf'])) === '["md","pdf"]');
  check('switched off after the offer: stays off', !(await offer(old, ['html-document', 'json-document'])).includes('html-document'));
  check('nothing stored: the default list is used, nothing is written', await offer() === null);
});

await reader.close(); await ext.close(); site.close();
console.log(`\n${state.passed} passed, ${state.failures} failed`);
process.exit(state.failures ? 1 : 0);
