#!/usr/bin/env node
/**
 * Second review of I07-I09: columns, printing, direction and the source of
 * difficult pages. Every case is a finished file made by the extension.
 * Usage: node scripts/content-edge-e2e.mjs <extracted-zip-dir>
 */
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { chromium, launchExtension, createChecks, sleep, until } from './lib/browser.mjs';

const { parsePdf } = createRequire(import.meta.url)('./lib/parsers.cjs');
const { check, state } = createChecks();
const LONG = 'The identifier of the device that sends the values. It has to be known to the server before the first call. Unknown devices are refused with a message that names the reason.';
const TOKEN = 'x'.repeat(395) + 'ENDE';
const doc = (body, title = '<title>Seite</title>') => `<!doctype html><html lang="en"><meta charset="utf-8">${title}${body}</html>`;
const P = '<p id="m">Nur ein Absatz.</p>';
const pages = {
  '/head': doc(`<div id="m"><table><thead><tr><th rowspan="2">Region</th><th colspan="2">2024</th></tr><tr><th>H1</th><th>H2</th></tr></thead><tbody><tr><td>North</td><td>1</td><td>2</td></tr></tbody></table></div>
    <div id="n"><table><tr><th rowspan="2">Year</th><th colspan="2">Population</th><th rowspan="2">Note</th></tr><tr><th>Urban</th><th>Rural</th></tr><tr><td>2020</td><td>5</td><td>6</td><td>ok</td></tr></table></div>`),
  '/group': doc(`<div id="m"><table><thead><tr><th rowspan="2">Name</th><th>Q1</th><th>Q2</th></tr></thead><tbody><tr><td>Ann</td><td>1</td><td>2</td></tr></tbody></table></div>
    <div id="n"><table><tbody><tr><td rowspan="0">Red</td><td>Ann</td></tr><tr><td>Bob</td></tr></tbody><tbody><tr><td>Blue</td><td>Cid</td></tr></tbody></table></div>`),
  '/lists': doc(`<div id="m"><ol start="98">${Array.from({ length: 7 }, (_, i) => `<li>Entry ${98 + i}</li>`).join('')}</ol></div><div id="n"><ol><li>שלום עולם</li><li>two</li></ol><p>English text around the list keeps the document in English, left to right.</p></div>`),
  '/params': doc(`<div id="m"><table><tr><th>Parameter</th><th>Type</th><th>Required</th><th>Description</th></tr><tr><td>deviceIdentifier</td><td>string</td><td>yes</td><td>${LONG} ${LONG}</td></tr></table></div>
    <div id="n"><table><tr><th>Parameter</th><th>Type</th><th>Required</th></tr><tr><td>${TOKEN}</td><td>string</td><td>yes</td></tr></table></div>`),
  '/links': doc('<p id="m">Siehe <a href="#sec">Sprung</a>, <a href="">selbst</a> und <a href="/andere?id=5">andere</a>.</p>'),
  '/he': '<!doctype html><html lang="he" dir="rtl"><meta charset="utf-8"><title>T</title><div id="m"><p>זוהי פסקה בעברית עם מספיק מילים כדי לזהות את השפה של המסמך כולו.</p><p>Hello world (v2).</p><blockquote>Use C++.</blockquote></div></html>',
  '/notitle': doc(P, ''), '/blank': doc(P, '<title>  </title>'), '/ü ber/': doc(P, ''),
  '/echt': doc(P, '<title>TCP/IP</title>'), '/shop;jsessionid=8F3A': doc(P), '/p/svg---4f2a1c': doc('<pre id="m">&lt;svg xmlns="http://www.w3.org/2000/svg"&gt;&lt;/svg&gt;</pre>', '<title>A --- B</title>'),
  '/auth': doc(P, '<title>Geschützt</title>'), '/rahmen': doc('<iframe srcdoc="<p id=m>Text im Rahmen.</p>"></iframe>', '<title>Außen</title>'),
  '/kopf': doc('<h2 id="m"><span>Kapitel Eins</span></h2><p>Text danach.</p>'),
  '/a': doc('<p id="m">Alter Text von Seite A.</p><a id="go" href="/b">weiter</a><script>go.onclick = (e) => { e.preventDefault(); history.pushState({}, "", "/b"); document.title = "Seite B"; m.outerHTML = "<p id=m>Neuer Text von Seite B.</p>"; };</script>', '<title>Seite A</title>')
};
const server = http.createServer((req, res) => {
  const name = decodeURIComponent(req.url.split('?')[0]);
  res.setHeader('content-type', name === '/raw.md' ? 'text/plain; charset=utf-8' : 'text/html; charset=utf-8');
  if (name === '/auth' && !req.headers.authorization) { res.statusCode = 401; res.setHeader('www-authenticate', 'Basic realm="x"'); res.end(); return; }
  if (name === '/raw.md') { res.end('Nur Text.'); return; }
  if (!(name in pages)) { res.statusCode = 404; res.end(); return; }
  res.end(pages[name]);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const host = `127.0.0.1:${server.address().port}`;
const origin = 'http://' + host;

const ext = await launchExtension(process.argv[2] || '.');
const { ctx, sw } = ext;
const page = await ctx.newPage();
page.setDefaultTimeout(5000);
const settings = (values) => sw.evaluate(async (v) => { await chrome.storage.sync.set(v); await globalThis.__flashDoc.loadSettings(); }, values);
const capture = async (type, { frameId = 0, source = false, prefix = null } = {}) => (await ext.captureDownloads(() => sw.evaluate(async ({ type, frameId, source, prefix }) => {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (frameId === 'child') frameId = (await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, func: () => 1 })).find((r) => r.frameId).frameId;
  const { selection } = await globalThis.__flashDoc.captureFromTab(tab, frameId);
  globalThis.last = await globalThis.__flashDoc.saveSelection(selection, type, tab, { source, prefix });
}, { type, frameId, source, prefix }), { settle: 40 }))[0].filename;
const select = (id, target = page) => target.evaluate((i) => (document.getElementById(i) ? getSelection().selectAllChildren(document.getElementById(i)) : getSelection().selectAllChildren(document.body)), id);
const save = async (url, id, type, options) => { await page.goto(origin + url); await select(id); return capture(type, options); };
const text = (file) => fs.readFileSync(file, 'utf8');

const reader = await chromium.launch({ channel: process.env.FLASHDOC_PW_CHANNEL || 'chromium' });
const view = await reader.newPage({ viewport: { width: 900, height: 900 } });
const open = async (file) => { await view.goto(pathToFileURL(file).href); };
// The reader puts blanks between letters, so words are compared line by line without them.
const printed = async () => (await parsePdf(await view.pdf({ format: 'A4', preferCSSPageSize: true }))).text.split('\n').map((line) => line.replace(/\s+/g, ''));
const run = async (name, fn) => { console.log('\n== ' + name); try { await fn(); } catch (error) { check(name, false, error.message.split('\n')[0]); } };
const left = (labels) => view.evaluate((l) => l.map((label) => Math.round([...document.querySelectorAll('td,th')].find((c) => c.textContent === label)?.getBoundingClientRect().left)), labels);

await run('Columns of the HTML document', async () => {
  await open(await save('/head', 'm', 'html-document'));
  let [h1, one, h2, two] = await left(['H1', '1', 'H2', '2']);
  check('second header row stands above its values', h1 === one && h2 === two, [h1, one, h2, two].join());
  await open(await save('/head', 'n', 'html-document'));
  [h1, one, h2, two] = await left(['Urban', '5', 'Rural', '6']);
  check('also without <thead>', h1 === one && h2 === two, [h1, one, h2, two].join());
  check('data rows stay data', await view.evaluate(() => document.querySelectorAll('tbody tr').length === 1 && document.querySelectorAll('tbody th').length === 0));
  const first = text(await save('/group', 'm', 'md'));
  check('a header cell ends with the header', /\| Name \| Q1 \| Q2 \|\n\| --- \| --- \| --- \|\n\| Ann \| 1 \| 2 \|/.test(first), first);
  const second = text(await save('/group', 'n', 'md'));
  check('a cell ends with its group of rows', /\| Blue \| Cid \|/.test(second) && !/\|  \| Blue/.test(second), second);
});

await run('Printed HTML document', async () => {
  await open(await save('/lists', 'm', 'html-document'));
  const lefts = await view.evaluate(() => { const li = document.querySelector('ol'); const s = getComputedStyle(li); const c = document.createElement('canvas').getContext('2d'); c.font = s.font; return { pad: parseFloat(s.paddingInlineStart), need: c.measureText('104. ').width }; });
  check('three-digit list numbers have room', lefts.pad >= lefts.need, JSON.stringify(lefts));
  await open(await save('/lists', 'n', 'html-document'));
  const rtl = await view.evaluate(() => { const li = document.querySelector('li[dir]'); const ol = li?.parentElement; return ol ? parseFloat(getComputedStyle(ol).paddingRight) : 0; });
  check('numbers of right-to-left items have room', rtl >= 20, String(rtl));
  await open(await save('/params', 'm', 'html-document'));
  let pdf = await printed();
  check('words of an ordinary table stay whole', ['Parameter', 'Required', 'string', 'deviceIdentifier'].every((w) => pdf.some((line) => line.includes(w))), pdf.join('|').slice(0, 400));
  await open(await save('/params', 'n', 'html-document'));
  pdf = await printed();
  check('a very long word is printed completely, the rest whole', (pdf.join('').match(/x/g) || []).length === 395 && ['Required', 'string', 'yes'].every((w) => pdf.some((line) => line.includes(w))), pdf.join('|').slice(0, 600));
});

await run('Direction and links', async () => {
  await open(await save('/he', 'm', 'html-document'));
  const dirs = await view.evaluate(() => [...document.querySelectorAll('main p, main .text, main blockquote > *')].map((e) => [e.textContent.slice(0, 12), getComputedStyle(e).direction]));
  check('English inside a Hebrew document reads left to right', dirs.length >= 3 && dirs.every(([t, d]) => d === (/^[A-Z]/.test(t) ? 'ltr' : 'rtl')), JSON.stringify(dirs));
  for (const format of ['md', 'html-document', 'json-document']) {
    const out = text(await save('/links?session=GEHEIM&u=ben', 'm', format));
    check(`${format}: a link to the page itself does not carry its parameters`, !out.includes('GEHEIM') && out.includes('Sprung') && out.includes('/andere?id=5'), out.slice(0, 900));
  }
  const plain = text(await save('/links', 'm', 'md'));
  check('without parameters the jump stays a link', plain.includes(`[Sprung](${origin}/links#sec)`), plain);
});

await settings({ sourcePolicy: 'always', namingPattern: 'title', organizeByType: false, sourceInCode: true });
await run('Source of pages without a title', async () => {
  for (const url of ['/notitle?token=GEHEIM&mail=a@b.de#stelle', '/blank?token=GEHEIM', '/%C3%BC%20ber/?q=%20a%C3%BC&t=GEHEIM', '/raw.md?token=GEHEIM', '/notitle?token=GEHEIM%2Fx+y']) {
    for (const format of ['md', 'json-document']) {
      const file = await save(url, 'm', format);
      check(`${format} ${url.slice(0, 26)}: neither file nor name holds the parameters`, !/GEHEIM|a@b/.test(text(file) + path.basename(file)) && text(file).includes(origin), path.basename(file) + text(file));
    }
  }
  check('a real title with a slash stays', text(await save('/echt', 'm', 'md')).includes('[TCP/IP]'));
  const shop = text(await save('/shop;jsessionid=8F3A?x=1', 'm', 'md'));
  check('no session id in the path', shop.includes('/shop)') && !shop.includes('8F3A'), shop);
});

await run('Source as comment and in frames', async () => {
  for (const format of ['xml', 'css']) {
    const file = await save('/p/svg---4f2a1c', 'm', format);
    const out = text(file);
    if (format === 'css') { check('css: address and title unchanged', out.includes('/p/svg---4f2a1c') && out.includes('A --- B'), out); continue; }
    let valid = true; try { execFileSync('python3', ['-I', '-c', 'import sys,xml.dom.minidom as m; m.parse(sys.argv[1])', file], { stdio: 'pipe' }); } catch { valid = false; }
    const url = /<!-- (http\S+) -->/.exec(out)?.[1];
    check('xml: valid, and the address still leads to the page', valid && url && (await fetch(url)).status === 200, out);
  }
  await page.goto(origin + '/rahmen');
  await select('m', page.frames()[1]);
  const frame = text(await capture('md', { frameId: 'child' }));
  check('text in a frame without an address names the page around it', frame.includes(origin + '/rahmen'), frame);
  await save('/echt', 'm', 'label');
  check('label: says that the source was left out', (await sw.evaluate(() => globalThis.last.message)).includes('no place for the source'), await sw.evaluate(() => globalThis.last.message));
});

await run('Page opened with login data', async () => {
  await page.goto(`http://nutzer:geheim@${host}/auth?x=1`);
  await select('m');
  const file = await capture('md');
  check('title is there, login data is not', text(file).includes('[Geschützt]') && !/geheim@|nutzer/.test(text(file) + file), text(file));
});

await run('Select all', async () => {
  await settings({ sourcePolicy: 'never', namingPattern: 'timestamp' });
  for (const url of ['/raw.md', '/echt']) {
    await page.goto(origin + url);
    await page.waitForSelector('.flashdoc-fab-icon', { state: 'attached' });
    await page.keyboard.press('Control+a');
    for (const format of ['txt', 'md', 'csv']) {
      const out = text(await capture(format)).trim();
      check(`${format} of ${url}: only the page, no text of FlashDoc`, /^(```\n)?(Nur Text\.|Nur ein Absatz\.)(\n```)?$/.test(out), JSON.stringify(out));
    }
  }
  await settings({ sourcePolicy: 'always', namingPattern: 'title' });
});

await run('Heading marked by dragging', async () => {
  await page.goto(origin + '/kopf');
  await page.evaluate(() => { const t = document.querySelector('#m span').firstChild; getSelection().setBaseAndExtent(t, 0, t, t.length); });
  const file = await capture('md');
  check('a completely marked heading is a heading', text(file).startsWith('## Kapitel Eins\n') && /Kapitel Eins/.test(path.basename(file)), path.basename(file) + text(file));
  await page.evaluate(() => { const t = document.querySelector('#m span').firstChild; getSelection().setBaseAndExtent(t, 0, t, 7); });
  check('a part of it is plain text', text(await capture('md')).startsWith('Kapitel\n'));
});

await run('Page changes its address while text is marked', async () => {
  await page.goto(origin + '/a');
  await page.waitForSelector('.flashdoc-fab-icon', { state: 'attached' });
  await select('m');
  await page.waitForSelector('.flashdoc-fab-icon.active');
  await page.evaluate(() => { document.getElementById('go').click(); });
  await sleep(400);
  const before = (await ext.downloads()).length;
  await page.evaluate(() => document.querySelector('.flashdoc-fab-icon').click());
  await sleep(700);
  const files = (await ext.downloads()).slice(before).map((d) => text(d.filename));
  check('text of the old page is never saved as text of the new one', files.every((f) => !(f.includes('Alter Text') && f.includes('Seite B'))), files.join());
  check('nothing is marked any more, so nothing is saved', files.length === 0, files.join());
});

await run('Shortcut with source while the source is switched off', async () => {
  await settings({ sourcePolicy: 'never', namingPattern: 'timestamp' });
  const file = await save('/echt', 'm', 'md', { source: true, prefix: 'Research' });
  const message = await sw.evaluate(() => globalThis.last.message);
  check('no source is written, and the message says so', !text(file).includes(origin) && /source/i.test(message), message);
});

await reader.close(); await ext.close(); server.close();
console.log(`\n${state.passed} passed, ${state.failures} failed`);
process.exit(state.failures ? 1 : 0);
