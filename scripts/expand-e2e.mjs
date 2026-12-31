#!/usr/bin/env node
/**
 * I12 / FLAS-22: the selection grows only when the user asks for it, sees it
 * and accepts it.
 * Usage: node scripts/expand-e2e.mjs <extracted-zip-dir>
 */
import fs from 'node:fs';
import { launchExtension, servePages, createChecks, sleep } from './lib/browser.mjs';

const { check, state } = createChecks();
const A = fs.readFileSync(new URL('./fixtures/release-check.html', import.meta.url), 'utf8');
const doc = (body) => `<!doctype html><html lang="de"><meta charset="utf-8"><title>Prüfseite</title><body>${body}</body></html>`;
const ARTICLE = `<nav><h2>Menü</h2><a href="/x">Start</a></nav>
<article><h1>Titel</h1><p id="intro">Einleitung mit <b id="b">Betonung</b> hier.</p>
<section><header><h2>Erster Teil</h2></header><p id="p1">Text eins.</p><h3>Unterpunkt</h3><p id="p2">Text zwei.</p>
<ul id="outer"><li>außen<ol start="4"><li id="li">innen vier</li><li>innen fünf</li></ol></li><li>außen zwei</li></ul></section>
<section><span>Rubrik</span><h2>Zweiter Teil</h2><p id="p3">Text drei.</p><p hidden>GEHEIM</p><pre id="pre"><code>def f():

    return <span id="one">1</span></code></pre><div id="div">Nur ein <i id="i">Kasten</i></div></section>
</article><aside><h2>Werbung</h2><p>Anzeige</p></aside><footer>Impressum</footer>`;
const site = await servePages({
  '/a': doc(`<main>${A}</main>`), '/article': doc(ARTICLE), '/frame': doc('<h1>außen</h1><iframe src="/a" width="900" height="600"></iframe>'),
  '/big': doc(`<h2>Groß</h2><p id="p">klein</p><p>${'Wort '.repeat(60000)}</p>`), '/plain': doc('<textarea id="t">nur ein Feld</textarea>'),
  '/dialog': doc(`<dialog id="d"><p id="p">im <b id="b">Dialog</b> Text</p></dialog><script>d.showModal()</script>`),
  '/parts': doc(`<main><h2>Kapitel</h2><p id="p1">Davor.</p><aside>Merke: Kasten.</aside><p id="p2">Danach.</p><blockquote><p>Zitat.</p><footer>Jana Muster</footer></blockquote><p>Schluss.</p><h2>Nächstes</h2><p>x</p></main><aside>Werbung</aside><footer>Impressum</footer>`),
  '/loose': doc(`<div><h1>Artikel</h1><p id="p">Kurz.</p></div><aside>Werbung</aside><footer>Impressum</footer><script type="application/json">${'x'.repeat(250000)}</script>`),
  '/ends': doc(`<main><h1>Buch</h1><h2>Eins</h2><p id="e1">Letzter Satz.</p><h2>Zwei</h2><blockquote><p>a</p><p id="e2">Ende Zitat.</p></blockquote><p>b</p><ul><li>c</li><li id="e3">Letzter Punkt.</li></ul><p>d</p></main>`),
  '/clock': doc(`<h1>T</h1><p>Jetzt: <span id="c">0</span></p><p id="p">Worte</p><script>setInterval(() => { c.textContent = Number(c.textContent) + 1; }, 50)</script>`),
  '/hot': doc(`<h2>H</h2><p id="p">Ein <b id="b">Wort</b> hier.</p><script>window.seen = []; document.addEventListener('keydown', (e) => { seen.push(e.key); if (e.key === 's') e.preventDefault(); if (/^( |Enter)$/.test(e.key) && !e.target.closest('button')) { e.preventDefault(); document.title = 'weiter'; } }, true); document.addEventListener('paste', (e) => { seen.push('paste'); e.preventDefault(); });</script>`),
  '/zoom': doc(`<style>html { zoom: 1.5 }</style><p>x</p><p id="p">Ein <b id="b">Wort</b> hier.</p>`),
  '/high': doc('<iframe src="/a" width="900" height="2500"></iframe>'), '/low': doc('<iframe src="/article" width="600" height="250"></iframe>')
});
const ext = await launchExtension(process.argv[2] || '.', { settings: { showNotifications: false } });
const { ctx, sw } = ext;
const page = await ctx.newPage(); page.setDefaultTimeout(4000);
const panel = page.locator('#flashdoc-expand');
const act = (name) => panel.locator(`[data-act="${name}"]`).click();
const level = (kind) => panel.locator(`[data-kind="${kind}"]`);
const kinds = () => panel.locator('[data-kind]').evaluateAll((all) => all.map((b) => b.dataset.kind));
const active = () => panel.locator('[data-kind][aria-checked="true"]').getAttribute('data-kind');
const marked = (target = page) => target.evaluate(() => getSelection().toString().replace(/\s+/g, ' ').trim());
const select = (selector, target = page) => target.evaluate((s) => getSelection().selectAllChildren(document.querySelector(s)), selector);
const cell = 'tbody tr:nth-child(2) td:first-child';
const menu = (id, frameId = 0) => sw.evaluate(async ([menuItemId, url, frame]) => { const tab = (await chrome.tabs.query({})).find((t) => t.url === url); await globalThis.__flashDoc.onContextMenuClicked({ menuItemId: 'flashdoc-' + menuItemId, frameId: frame }, tab); }, [id, page.url(), frameId]);
const save = async () => fs.readFileSync((await ext.captureDownloads(() => menu('md')))[0].filename, 'utf8').trim();
const visit = async (path) => { await page.bringToFront(); await page.goto(site.origin + path); await page.waitForSelector('.flashdoc-floating', { state: 'attached' }); };
const open = async (path, selector) => { await visit(path); await select(selector); await menu('expand'); await panel.locator('[data-act="cancel"]').waitFor(); };
const accept = async (path, selector, kind) => { await open(path, selector); await level(kind).first().click(); await act('accept'); await sleep(50); return marked(); };
const run = async (name, fn) => { console.log('\n== ' + name); try { await fn(); } catch (error) { check(name, false, error.message.split('\n')[0]); } };

await run('One cell, then the whole table', async () => {
  await visit('/a'); await select(cell);
  check('saving alone takes only the marked words', await save() === 'iPhone 15');
  const none = await ext.captureDownloads(() => menu('expand'), { expected: 0 });
  check('the preview saves nothing and leaves the selection', none.length === 0 && await marked() === 'iPhone 15' && await panel.count() === 1, await marked());
  check('row, table and section are offered, from small to large', JSON.stringify(await kinds()) === '["selection","row","table","section"]', String(await kinds()));
  await level('table').click();
  const box = await panel.locator('.area').boundingBox(); const table = await page.locator('table').boundingBox();
  check('the frame on the page is the table', ['x', 'y', 'width', 'height'].every((k) => Math.abs(box[k] - table[k]) <= 6), JSON.stringify([box, table]));
  const text = await panel.locator('.message').textContent();
  check('name and size are written out', /table/i.test(text) && /\d+ characters/.test(text), text);
  check('still only the words are marked', await marked() === 'iPhone 15');
  await page.keyboard.press('Escape');
  check('Escape: closed, the words are still marked', await panel.count() === 0 && await marked() === 'iPhone 15', await marked());
  check('... and saved', await save() === 'iPhone 15');
  await menu('expand'); await level('table').click(); await act('accept'); await sleep(100);
  const file = await save();
  check('accepted: header and both rows, nothing else', file === '| Gerät | Version | Ergebnis |\n| --- | --- | --- |\n| Pixel 8 | 2.4.1 | Bestanden |\n| iPhone 15 | 2.4.0 | Offen |', file);
  await page.evaluate(() => getSelection().removeAllRanges()); await select(cell); await menu('expand'); await level('row').click(); await act('accept');
  const row = await save();
  check('one row alone', /iPhone 15/.test(row) && /Offen/.test(row) && !/Pixel|Gerät/.test(row), row);
});

await run('Every kind of element', async () => {
  for (const [selector, kind, wanted] of [
    ['#b', 'paragraph', 'Einleitung mit Betonung hier.'], ['#i', 'paragraph', 'Nur ein Kasten'], ['#li', 'list', 'innen vier innen fünf'],
    ['#p2', 'section', 'Unterpunkt Text zwei. außen innen vier innen fünf außen zwei'],
    ['#p1', 'section', 'Erster Teil Text eins. Unterpunkt Text zwei. außen innen vier innen fünf außen zwei'],
    ['#one', 'code', 'def f(): return 1'], ['#p3', 'section', 'Zweiter Teil Text drei. def f(): return 1 Nur ein Kasten']]) {
    const text = await accept('/article', selector, kind);
    check(`${selector} -> ${kind}`, text === wanted, text);
  }
  await open('/article', '#li'); await level('list').last().click(); await act('accept');
  check('the outer list with its numbers', await save() === '- außen\n\n  4. innen vier\n  5. innen fünf\n- außen zwei', await save());
  await open('/article', '#one'); await level('code').click(); await act('accept');
  check('code with indent and blank line', await save() === '```\ndef f():\n\n    return 1\n```', await save());
  await open('/article', '#p3'); await level('section').last().click(); await act('accept');
  const all = await marked();
  check('the widest section ends with the article: no menu, advert, footer', all.startsWith('Titel') && all.endsWith('Nur ein Kasten') && !/Menü|Werbung|Impressum/.test(all), all);
  check('hidden text stays out', !/GEHEIM/.test(await save()));
});

await run('One level up and down, keyboard only', async () => {
  await open('/a', cell);
  check('starts one level above the selection', await active() === 'row');
  await act('wider'); check('up', await active() === 'table');
  await act('narrower'); await act('narrower'); check('down to the selection', await active() === 'selection' && await panel.locator('[data-act="narrower"]').isDisabled());
  await level('selection').focus(); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight');
  check('arrow keys', await active() === 'table');
  for (let i = 0; i < 6 && await panel.evaluate((h) => h.shadowRoot.activeElement?.dataset.act) !== 'accept'; i++) await page.keyboard.press('Tab');
  await page.keyboard.press('Enter'); await sleep(100);
  check('Tab and Enter accept', (await marked()).startsWith('Gerät') && await panel.count() === 0, await marked());
});

await run('The page changes during the preview', async () => {
  await open('/a', cell); await level('table').click();
  await page.evaluate(() => document.querySelector('tbody').insertAdjacentHTML('beforeend', '<tr><td>Neu</td><td>1</td><td>x</td></tr>'));
  await act('accept'); await sleep(100);
  const text = await panel.locator('.message').textContent();
  check('not taken over, the page has changed', await panel.count() === 1 && await marked() === 'iPhone 15' && /changed/i.test(text), text);
  await act('accept'); await sleep(50);
  check('taken over after the second look', (await marked()).includes('Neu'), await marked());
  await open('/a', cell); await level('table').click(); await page.evaluate(() => document.querySelector('main').replaceChildren('weg')); await act('accept'); await sleep(100);
  check('table gone: nothing is marked instead', !/Gerät|weg/.test(await marked()), await marked());
  await page.keyboard.press('Escape');
});

await run('Limits', async () => {
  await open('/big', '#p'); await level('section').click();
  const text = await panel.locator('.message').textContent();
  check('too large: said, not taken over', /too large/i.test(text) && await active() !== 'section', text);
  await act('accept'); await sleep(50); check('the smaller level is taken', await marked() === 'klein', await marked());
  await visit('/plain'); await page.locator('#t').selectText(); await menu('expand'); await sleep(200);
  check('text field: a message instead of a guess', /nothing around/i.test(await panel.locator('.message').textContent()) && await panel.locator('[data-act="accept"]').count() === 0);
  await page.keyboard.press('Escape');
  await open('/dialog', '#b'); await act('accept'); check('inside a modal dialog', await marked() === 'im Dialog Text', await marked());
  await visit('/a'); await page.evaluate(() => getSelection().removeAllRanges()); await menu('expand'); await sleep(200);
  check('nothing marked: only a message', await panel.locator('[data-kind]').count() === 0);
});

await run('Notes, quotes and adverts in a chapter', async () => {
  const whole = 'Kapitel Davor. Merke: Kasten. Danach. Zitat. Jana Muster Schluss.';
  for (const id of ['#p1', '#p2']) { const text = await accept('/parts', id, 'section'); check(`${id}: the chapter up to the next heading`, text === whole, text); }
  await open('/loose', '#p'); await level('section').click();
  const text = await panel.locator('.message').textContent();
  check('data in scripts does not count', !/too large/i.test(text), text);
  await act('accept'); const words = await marked();
  check('advert and imprint after the text stay out', words === 'Artikel Kurz.', words.slice(0, 80));
});

await run('Marked by a triple click', async () => {
  for (const [id, kind, name] of [['#e1', 'section', /Eins/], ['#e2', 'quote', /./], ['#e3', 'list', /./]]) {
    await visit('/ends'); await page.locator(id).click({ clickCount: 3 }); await sleep(100); await menu('expand'); await panel.locator('[data-act="cancel"]').waitFor();
    const text = await panel.locator('.message').textContent();
    check(`last part of a ${kind}: that ${kind} comes next`, await active() === kind && name.test(text), `${await kinds()} ${text}`);
    await page.keyboard.press('Escape');
  }
});

await run('Nothing taken away from the user', async () => {
  await visit('/plain'); await page.evaluate(() => { const t = document.querySelector('#t'); t.focus(); t.setSelectionRange(4, 7); });
  await menu('expand'); await sleep(200); await page.keyboard.press('Escape'); await page.keyboard.type('X');
  check('Escape: the place in the text field is kept', await page.locator('#t').inputValue() === 'nur X Feld', await page.locator('#t').inputValue());
  await visit('/a'); await page.evaluate(() => getSelection().removeAllRanges()); await menu('expand'); await sleep(200);
  await select(cell); await menu('expand'); await sleep(200);
  check('opened again with a new selection', (await kinds()).includes('row') && await marked() === 'iPhone 15', String(await kinds()));
  await page.keyboard.press('Escape');
  await open('/clock', '#p'); await level('section').click(); await sleep(200);
  await act('accept'); await sleep(300);
  check('text that keeps changing: asked once', await panel.count() === 1 && await marked() === 'Worte');
  await act('accept'); await sleep(50);
  check('... then taken', /^T Jetzt: \d+ Worte$/.test(await marked()), await marked());
});

await run('Pages with their own keys, zoom, small and tall frames', async () => {
  for (const key of ['Space', 'Enter']) {
    await open('/hot', '#b'); await panel.locator('[data-act="accept"]').focus(); await page.keyboard.press(key); await sleep(100);
    check(`${key} presses the button, not the page's shortcut`, await panel.count() === 0 && await marked() === 'Ein Wort hier.' && await page.title() !== 'weiter', await page.title());
  }
  await open('/zoom', '#b');
  const [frame, part] = [await panel.locator('.area').boundingBox(), await page.locator('#p').boundingBox()];
  check('zoomed page: the frame is on the part', ['x', 'y', 'width', 'height'].every((k) => Math.abs(frame[k] - part[k]) <= 8), JSON.stringify([frame, part]));
  for (const [path, inner, selector] of [['/high', '/a', cell], ['/low', '/article', '#li']]) {
    await page.goto(site.origin + path); await sleep(500);
    const target = page.frames()[1]; await select(selector, target);
    const frameId = await sw.evaluate(async ([url, name]) => { const tab = (await chrome.tabs.query({})).find((t) => t.url === url); return (await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, func: () => location.pathname })).find((r) => r.result === name).frameId; }, [page.url(), inner]);
    await menu('expand', frameId); await sleep(400);
    const boxes = await Promise.all(['.message', '[data-act="accept"]'].map((s) => target.locator('#flashdoc-expand').locator(s).boundingBox()));
    const edge = await page.locator('iframe').boundingBox();
    const [top, bottom] = [Math.max(0, edge.y), Math.min(page.viewportSize().height, edge.y + edge.height)];
    check(`${path}: name and size are in sight`, boxes[0].y >= top && boxes[0].y + boxes[0].height <= bottom, JSON.stringify([boxes, top, bottom]));
    check('... and so is the button', boxes[1].y >= top && boxes[1].y + boxes[1].height <= bottom, JSON.stringify(boxes[1]));
    await target.locator('#flashdoc-expand').locator('[data-act="accept"]').click();
    check('... and the button can be reached', await target.locator('#flashdoc-expand').count() === 0);
  }
});

await run('Embedded page', async () => {
  await page.goto(site.origin + '/frame'); await sleep(500);
  const frame = page.frames()[1]; await frame.locator(cell).click(); await select(cell, frame);
  const frameId = await sw.evaluate(async (url) => { const tab = (await chrome.tabs.query({})).find((t) => t.url === url); return (await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, func: () => location.pathname })).find((r) => r.result === '/a').frameId; }, page.url());
  await menu('expand', frameId);
  const inside = frame.locator('#flashdoc-expand'); await inside.locator('[data-act="cancel"]').waitFor();
  while (!await inside.locator('[data-act="wider"]').isDisabled()) await inside.locator('[data-act="wider"]').click();
  await inside.locator('[data-act="accept"]').click();
  check('stays inside its page', /^Release-Check/.test(await marked(frame)) && await marked() === '', await marked(frame));
});

await run('Button beside the marked text', async () => {
  await visit('/a'); await page.locator(cell).click({ clickCount: 3 }); await sleep(600);
  await page.locator('.flashdoc-contextual [data-act="expand"]').click(); await panel.locator('[data-act="cancel"]').waitFor();
  await level('table').click(); await sleep(400);
  check('a click in the preview: the focus follows, the save buttons do not come back', await page.locator('.flashdoc-contextual').count() === 0 && await panel.evaluate((h) => h.shadowRoot.activeElement?.dataset.kind) === 'table', String(await page.locator('.flashdoc-contextual').count()));
  await act('accept'); await sleep(300);
  check('the save buttons come back for the new selection', await page.locator('.flashdoc-contextual').count() === 1);
  const [file] = await ext.captureDownloads(() => page.locator('.flashdoc-contextual [data-format="md"]').first().click());
  check('and save the table', /Pixel 8/.test(fs.readFileSync(file.filename, 'utf8')));
  await sw.evaluate(() => chrome.storage.sync.set({ contextMenuFormats: ['md', 'pdf'] })); await visit('/a'); await page.locator(cell).click({ clickCount: 3 }); await sleep(600);
  check('switched off: no button', await page.locator('.flashdoc-contextual').count() === 1 && await page.locator('.flashdoc-contextual [data-act="expand"]').count() === 0);
});

await ext.close(); site.close();
console.log(`\n${state.passed} passed, ${state.failures} failed`);
process.exit(state.failures ? 1 : 0);
