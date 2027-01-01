#!/usr/bin/env node
/**
 * I01 / FLAS-6, FLAS-7: what exactly is captured, from which frame, how often.
 * Usage: node scripts/selection-e2e.mjs <extracted-zip-dir>
 */
import fs from 'node:fs';
import path from 'node:path';
import { launchExtension, servePages, createChecks, sleep, until } from './lib/browser.mjs';

const extDir = process.argv[2] || '.';
const { check, state } = createChecks();
const releaseCheck = fs.readFileSync(new URL('./fixtures/release-check.html', import.meta.url), 'utf8');
const page_ = (body, title = 'Fixture') => `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>${title}</title></head><body>${body}</body></html>`;
const site = await servePages({
  '/a': page_(`<main id="a">${releaseCheck}</main>`),
  '/edge': page_(`
    <pre id="code"><code class="language-py">def f():\n\n    return 1\n</code></pre>
    <ol id="steps" start="5"><li>five</li><li id="six">six</li><li id="seven">seven</li></ol>
    <p id="hidden">visible <span style="display:none">HIDDENMARK</span>text <span style="user-select:none">NOSELECT</span>end</p>
    <p id="rel">see <a href="/docs/page?x=1">docs</a> now</p>
    <table><tbody><tr><td id="cell">Alpha</td><td>NEIGHBOUR</td></tr></tbody></table>
    <p id="event" onclick="alert(1)" data-secret="ATTRMARK" style="color:red">plain <b class="ATTRMARK" onclick="alert(1)" style="color:red">bold</b></p>
    <textarea id="ta">textarea secret line\nsecond line</textarea>
    <div id="wrap" style="white-space:pre-wrap">line one\nline two</div>`),
  '/child': page_('<p id="c">Child frame text</p>'),
  '/frames': page_('<p id="p">Parent stale text</p><iframe id="f" src="/child" width="400" height="200"></iframe><iframe id="g" src="/child" width="400" height="100"></iframe>')
});
const ext = await launchExtension(extDir);
const { ctx, sw, extId } = ext;

await sw.evaluate(() => {
  globalThis.__saves = [];
  const fd = globalThis.__flashDoc;
  const original = fd.saveSelection.bind(fd);
  fd.saveSelection = (selection, type, tab, options) => { globalThis.__saves.push({ ...selection, type }); return original(selection, type, tab, options); };
});
const saves = () => sw.evaluate(() => globalThis.__saves);
const page = await ctx.newPage();

// Selects like a user: node contents, or a character range inside one text node.
const select = (target, sel, chars) => target.evaluate(({ sel, chars }) => {
  const el = document.querySelector(sel);
  const range = document.createRange();
  if (chars) {
    const text = document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode();
    range.setStart(text, chars[0]); range.setEnd(text, chars[1]);
  } else range.selectNodeContents(el);
  const s = getSelection(); s.removeAllRanges(); s.addRange(range);
}, { sel, chars });

// The five entry points. Context menu and keyboard call the registered worker
// handlers directly; the native menu is covered by native-menu-e2e.mjs.
async function openPopup() {
  const popup = await ctx.newPage();
  await popup.goto(`chrome-extension://${extId}/popup.html`);
  await popup.waitForFunction(() => document.querySelector('.status-text')?.textContent.length > 0);
  await sleep(150);
  await page.bringToFront();
  return popup;
}
const entries = {
  async contextMenu(format, frameId = 0) {
    const text = await page.evaluate(() => getSelection().toString());
    await sw.evaluate(async ({ url, format, text, frameId }) => {
      const tab = (await chrome.tabs.query({})).find((t) => t.url === url);
      globalThis.__flashDoc.onContextMenuClicked({ menuItemId: 'flashdoc-' + format, selectionText: text, frameId }, tab);
    }, { url: page.url(), format, text, frameId });
  },
  keyboard: (format) => sw.evaluate((f) => { globalThis.__flashDoc.getSelectionAndSave(f); }, format),
  async popup(format) {
    const popup = await openPopup();
    await popup.evaluate((f) => document.querySelector(`.action-card[data-action="${f}"]`).click(), format);
    await sleep(300); await popup.close();
  },
  async floating(format) {
    await sleep(350);
    await page.evaluate((f) => document.querySelector(`.flashdoc-fab-option[data-format="${f}"]`).click(), format);
  },
  async repeat() {
    const popup = await openPopup();
    await popup.waitForFunction(() => !document.getElementById('repeat-action-btn').classList.contains('hidden'));
    await popup.evaluate(() => document.getElementById('repeat-action-btn').click());
    await sleep(300); await popup.close();
  }
};
const run = async (name, format = 'md', expected = 1, ...rest) => {
  const count = (await saves()).length;
  const files = await ext.captureDownloads(() => entries[name](format, ...rest), { expected });
  return { files, saves: (await saves()).slice(count) };
};

console.log('\n== Five entry points, full (A) and partial (B) selection');
await page.goto(site.origin + '/a');
await page.waitForSelector('.flashdoc-floating', { state: 'attached' });
for (const [label, sel] of [['A', '#a'], ['B', 'tbody tr:nth-child(2) td:first-child']]) {
  const seen = [];
  for (const name of Object.keys(entries)) {
    await page.bringToFront(); await select(page, sel);
    try {
      const { files, saves: s } = await run(name);
      check(`${label} ${name}: one action, one completed file`, files.length === 1 && s.length === 1 && files[0].state === 'complete', JSON.stringify({ files, n: s.length }));
      seen.push(fs.readFileSync(files[0].filename, 'utf8'));
    } catch (e) { check(`${label} ${name}: one action, one completed file`, false, e.message); }
  }
  check(`${label}: all five paths write the identical file`, seen.length === 5 && new Set(seen).size === 1, JSON.stringify(seen));
  if (label === 'B') check('B: file holds only the selected words', seen.every((t) => t.trim() === 'iPhone 15'), JSON.stringify(seen));
}

console.log('\n== Empty selection');
await page.evaluate(() => getSelection().removeAllRanges());
await sleep(350);
for (const name of Object.keys(entries)) {
  const { files, saves: s } = await run(name, 'md', 0);
  check(`empty ${name}: nothing is saved`, files.length === 0, JSON.stringify(s));
}
for (const [name, format] of [['popup', 'smart'], ['popup', 'code'], ['floating', 'smart'], ['floating', 'saveas']]) {
  const { files } = await run(name, format, 0);
  check(`empty ${name}/${format}: no page title, URL or page source is saved instead`, files.length === 0, JSON.stringify(files));
}

console.log('\n== Capture fidelity');
await page.goto(site.origin + '/edge');
await page.waitForSelector('.flashdoc-floating', { state: 'attached' });
await page.evaluate(() => {
  const box = document.createElement('div'); box.id = 'css';
  box.innerHTML = '<p>x <span style="font-weight:700">cssbold</span> <span style="font-style:italic">cssit</span> <button>BTNTEXT</button></p>'
    + '<div style="display:flex"><span>flexa</span><span>flexb</span></div><span style="display:block">blk1</span><span style="display:block">blk2</span>'
    + '<details><summary>SUM</summary>CLOSEDTEXT<p>CLOSEDP</p></details><svg width="90" height="20"><text y="15">SVGTEXT</text></svg>';
  document.body.appendChild(box);
});
const captured = async (sel, chars, via = 'contextMenu') => {
  await page.bringToFront(); await select(page, sel, chars);
  return (await run(via, 'txt')).saves[0];
};
{
  const h = (await captured('#css')).html;
  check('bold and italic set by CSS survive as formatting', /<strong>(<span>)?cssbold/.test(h) && /<em>(<span>)?cssit/.test(h), h);
  check('spans laid out as blocks do not run together', !/blk1(<\/span>)?(<span>)?blk2/.test(h) && !/flexa(<\/span>)?(<span>)?flexb/.test(h), h);
  check('visible button and SVG text is kept, a collapsed section is not', h.includes('BTNTEXT') && h.includes('SVGTEXT') && h.includes('SUM') && !/CLOSED/.test(h), h);
}
for (const via of ['contextMenu', 'floating', 'popup']) {
  let s = await captured('#code code', null, via);
  check(`${via}: selection inside <pre> stays code with blank line and indent`, /<pre/.test(s.html) && s.html.includes('def f():\n\n    return 1') && /language-py/.test(s.html), JSON.stringify(s));
  s = await captured('#hidden', null, via);
  check(`${via}: invisible and non-selectable content is not exported`, !/HIDDENMARK|NOSELECT/.test(s.html), s.html);
  s = await captured('#rel', null, via);
  check(`${via}: relative content link is resolved against the page`, s.html.includes(`href="${site.origin}/docs/page?x=1"`), s.html);
  s = await captured('#event', null, via);
  check(`${via}: page attributes and handlers are dropped`, !/ATTRMARK|onclick|style=/.test(s.html) && /<b>bold<\/b>/.test(s.html), s.html);
  s = await captured('#wrap', null, via);
  check(`${via}: pre-wrap line breaks survive`, /line one<br>line two/.test(s.html), s.html);
  await page.bringToFront();
  await page.evaluate(() => {
    const r = document.createRange();
    r.setStart(document.querySelector('#six').firstChild, 0); r.setEnd(document.querySelector('#seven').firstChild, 5);
    const g = getSelection(); g.removeAllRanges(); g.addRange(r);
  });
  s = (await run(via, 'txt')).saves[0];
  check(`${via}: steps 6 and 7 of a list from 5 keep their numbers`, /<ol start="6"><li>six<\/li><li>seven<\/li><\/ol>/.test(s.html), s.html);
  await page.bringToFront();
  await page.evaluate(() => {
    const r = document.createRange(); const c = document.querySelector('#cell');
    r.setStart(c.firstChild, 0); r.setEnd(c.nextElementSibling, 0); // what a triple click produces
    const g = getSelection(); g.removeAllRanges(); g.addRange(r);
  });
  s = (await run(via, 'txt')).saves[0];
  check(`${via}: triple-clicked cell brings no neighbour and no empty cell`, !/NEIGHBOUR|<td><\/td>/.test(s.html) && s.html.includes('Alpha'), s.html);
}
await page.bringToFront();
await page.evaluate(() => { const t = document.querySelector('#ta'); t.focus(); t.setSelectionRange(0, 8); });
{
  const { saves: s } = await run('contextMenu', 'txt');
  check('text field: only the marked characters, no field content', s[0]?.text === 'textarea' && s[0].html === '', JSON.stringify(s));
}

console.log('\n== Frames');
await page.goto(site.origin + '/frames');
await sleep(800);
const child = page.frames().find((f) => f.url().endsWith('/child'));
await select(page, '#p');
await child.click('#c', { clickCount: 3 });
for (const name of ['keyboard', 'popup']) {
  const { saves: s } = await run(name, 'txt').catch((e) => ({ saves: [{ text: e.message }] }));
  check(`${name}: active child frame wins over stale parent selection`, s[0]?.text.trim() === 'Child frame text' && s[0].frameId > 0, JSON.stringify(s));
}
await child.evaluate(() => getSelection().removeAllRanges());
{
  const { files } = await run('keyboard', 'txt', 0);
  check('keyboard: empty active frame does not fall back to a neighbour frame', files.length === 0, JSON.stringify(files));
}
await select(child, '#c');
await page.click('#p', { clickCount: 3 });
{
  const { saves: s } = await run('keyboard', 'txt').catch((e) => ({ saves: [{ text: e.message }] }));
  check('keyboard: active top frame wins over stale child selection', s[0]?.text.trim() === 'Parent stale text' && s[0].frameId === 0, JSON.stringify(s));
}

console.log('\n== One action stays one action');
await page.goto(site.origin + '/a');
await page.waitForSelector('.flashdoc-floating', { state: 'attached' });
const id = await ext.tabIdFor(page.url());
for (let i = 0; i < 3; i++) {
  await sw.evaluate(async (tabId) => { await globalThis.__flashDoc.injectContentScript(tabId); await chrome.tabs.sendMessage(tabId, { action: 'activateOnPage' }).catch(() => {}); }, id);
}
await select(page, 'blockquote');
{
  const { files, saves: s } = await run('floating', 'md');
  check('three activations: one button, one save', files.length === 1 && s.length === 1 && await page.evaluate(() => document.querySelectorAll('.flashdoc-floating').length) === 1, JSON.stringify({ files, s }));
}

await ext.close(); site.close();
console.log(`\n${state.passed} passed, ${state.failures} failed`);
process.exit(state.failures ? 1 : 0);
