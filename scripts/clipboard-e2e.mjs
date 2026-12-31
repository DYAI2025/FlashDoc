#!/usr/bin/env node
/**
 * I11 / FLAS-17: copy instead of save, read back from the real clipboard.
 * Usage: node scripts/clipboard-e2e.mjs <extracted-zip-dir>
 */
import fs from 'node:fs';
import { launchExtension, servePages, createChecks, sleep } from './lib/browser.mjs';

const { check, state } = createChecks();
const A = fs.readFileSync(new URL('./fixtures/release-check.html', import.meta.url), 'utf8');
const C = '<ol start="7"><li>sieben<ul><li>innen</li></ul></li><li>acht</li></ol><pre><code class="language-js">function f() {\n\n    return `x`;\n}</code></pre><blockquote><p>Zitat</p></blockquote>';
const doc = (body) => `<!doctype html><html lang="de"><meta charset="utf-8"><title>Prüfseite</title><body>${body}</body></html>`;
const site = await servePages({ '/a': doc(`<main id="m">${A}</main>`), '/c': doc(`<main id="m">${C}</main>`), '/k': doc('<pre id="m">\tif x:\n\n\t    y = "ä€𝄞"\n</pre>'), '/frame': doc('<p>außen</p><iframe src="/a" width="900" height="500"></iframe>') });
const ext = await launchExtension(process.argv[2] || '.', { args: ['--host-resolver-rules=MAP unsicher.test 127.0.0.1'], settings: { sourcePolicy: 'explicit', showNotifications: false } });
const { ctx, sw } = ext;
const page = await ctx.newPage(); page.setDefaultTimeout(4000);
await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: site.origin });
const reader = await ctx.newPage(); await reader.goto(site.origin + '/a');
const clipboard = async () => { await reader.bringToFront(); const t = await reader.evaluate(() => navigator.clipboard.readText()); await page.bringToFront(); return t.replace(/\r\n/g, '\n'); };
const clear = async () => { await reader.bringToFront(); await reader.evaluate(() => navigator.clipboard.writeText('LEER')); await page.bringToFront(); };
const set = (values) => sw.evaluate((v) => chrome.storage.sync.set(v).then(() => globalThis.__flashDoc.loadSettings()), values);
const mark = (target = page) => target.evaluate(() => getSelection().selectAllChildren(document.getElementById('m')));
// The handler of the right-click menu. The real menu is in native-menu-e2e.mjs.
const menu = (id, frameId = 0) => sw.evaluate(async ([menuItemId, url, frame]) => { const tab = (await chrome.tabs.query({})).find((t) => t.url === url); await globalThis.__flashDoc.onContextMenuClicked({ menuItemId: 'flashdoc-' + menuItemId, frameId: frame }, tab); }, [id, page.url(), frameId]);
const none = async (act) => (await ext.captureDownloads(act, { expected: 0, settle: 350 })).length;
const saved = async (act) => fs.readFileSync((await ext.captureDownloads(act))[0].filename, 'utf8');
const run = async (name, fn) => { console.log('\n== ' + name); try { await fn(); } catch (error) { check(name, false, error.message.split('\n')[0]); } };
const visit = async (url) => { await page.bringToFront(); await page.goto(url.startsWith('http') ? url : site.origin + url); await page.waitForSelector('.flashdoc-floating', { state: 'attached' }); await mark(); await sleep(300); };
const CODE = { '/k': '```\n\tif x:\n\n\t    y = "ä€𝄞"\n```\n' };

// Counts what is really written: every injected write that reports success.
await sw.evaluate(() => {
  globalThis.__writes = 0;
  const original = chrome.scripting.executeScript.bind(chrome.scripting);
  chrome.scripting.executeScript = async (job) => { const result = await original(job); if (/FlashDocClipboard/.test(String(job.func))) globalThis.__writes += result.filter((r) => r.result === true).length; return result; };
});
const writes = () => sw.evaluate(() => globalThis.__writes);

for (const url of ['/a', '/c', '/k']) await run('Right-click menu, ' + url, async () => {
  await visit(url);
  const file = await saved(() => menu('md'));
  await clear(); const before = await writes();
  check('copy Markdown: no file', await none(() => menu('copy-md')) === 0);
  check('copy Markdown: the same as the file', await clipboard() === file, await clipboard());
  check('written once', await writes() === before + 1, String(await writes() - before));
  await clear(); await menu('copy-txt');
  const plain = await clipboard();
  const wanted = { '/a': ['Pixel 8\t2.4.1\tBestanden', '\n\n'], '/c': ['7. sieben\n   - innen\n8. acht', 'function f() {\n\n    return `x`;\n}'], '/k': ['\tif x:\n\n\t    y = "ä€𝄞"'] }[url];
  check('copy plain text: paragraphs and structure, no markup', wanted.every((w) => plain.includes(w)) && !/\*\*|\]\(|^#|```/m.test(plain), plain);
  await clear(); await menu('copy-code');
  const code = await clipboard();
  check('copy code block: exactly the marked text in a fence', CODE[url] ? code === CODE[url] : /^```+\n[\s\S]*\n```+\n$/.test(code), JSON.stringify(code));
  await clear(); await menu('copy-source');
  const signed = await clipboard();
  check('copy with source: content plus title and address', signed.startsWith(file.trimEnd()) && signed.includes(site.origin + url) && signed.includes('Prüfseite'), signed.slice(-300));
});

await run('Buttons beside the marked text', async () => {
  await visit('/a');
  const file = await saved(() => menu('md'));
  for (const type of ['copy-md', 'copy-txt', 'copy-code', 'copy-source']) {
    await clear(); await menu(type); const byMenu = await clipboard();
    await clear(); const before = await writes();
    await mark(); await page.locator('h1,h2').first().hover(); await page.evaluate(() => document.querySelector('#m').dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: 200, clientY: 200 }))); await sleep(100);
    const button = page.locator(`.flashdoc-contextual [data-format="${type}"]`);
    check(`${type}: named button`, Boolean((await button.getAttribute('aria-label'))?.trim()));
    const files = await none(() => button.click());
    const stamp = (t) => t.replace(/\d{1,4}[./-]\d{1,2}[./-]\d{2,4}.*$/gm, '');
    check(`${type}: same text as from the menu, one write, no file`, stamp(await clipboard()) === stamp(byMenu) && byMenu.length > 20 && files === 0 && await writes() === before + 1, await clipboard());
  }
  check('Markdown is the file again', file.length > 100);
  const toast = await page.locator('.flashdoc-toast').textContent();
  check('success is visible in the page', /clipboard/i.test(toast), toast);
  const kept = await sw.evaluate(async () => JSON.stringify([await chrome.storage.local.get(null), await chrome.storage.sync.get(null)]));
  check('nothing copied is stored', !/Pixel|iPhone|Freigabe/.test(kept));
});

await run('Embedded page', async () => {
  await page.goto(site.origin + '/frame'); await sleep(500);
  const frame = page.frames()[1]; await frame.locator('h1,h2').first().click(); await mark(frame); await sleep(200);
  const frameId = await sw.evaluate(async (url) => { const tab = (await chrome.tabs.query({})).find((t) => t.url === url); return (await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, func: () => location.pathname })).find((r) => r.result === '/a').frameId; }, page.url());
  await clear(); await frame.locator('h1,h2').first().click(); await mark(frame); await menu('copy-md', frameId);
  check('text of the inner page is copied', (await clipboard()).includes('Pixel 8'), await clipboard());
});

await run('Source switched off', async () => {
  await set({ sourcePolicy: 'never', floatingButtonSlots: ['copy-source', 'copy-md', 'txt', 'md', 'pdf'].map((format) => ({ type: 'format', format })) });
  await visit('/a'); await clear();
  await page.evaluate(() => document.querySelector('#m').dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: 200, clientY: 200 }))); await sleep(100);
  check('no button for it in the copy row', await page.locator('.flashdoc-ctx-copy [data-format="copy-source"]').count() === 0 && await page.locator('.flashdoc-ctx-copy [data-format]').count() === 4);
  await page.locator('.flashdoc-contextual [data-slot-index="0"]').click(); await sleep(300);
  const toast = await page.locator('.flashdoc-toast').textContent();
  check('an own button copies without source and says so', !(await clipboard()).includes(site.origin) && /switched off/.test(toast), toast);
  await set({ sourcePolicy: 'always' });
  await visit('/a'); await clear(); const file = await saved(() => menu('md')); await menu('copy-md');
  const stamp = (t) => t.replace(/\d{1,4}[./-]\d{1,2}[./-]\d{2,4}.*$/gm, '');
  check('always: file and clipboard carry the same source', stamp(await clipboard()) === stamp(file) && file.includes(site.origin));
  await set({ sourcePolicy: 'explicit' });
});

const cdp = await ctx.newCDPSession(page);
const permission = (setting) => cdp.send('Browser.setPermission', { origin: site.origin, permission: { name: 'clipboard-write' }, setting });
// The second way of copying cannot be refused by a setting, so it is switched off in the extension's world.
const refuseBoth = (off) => sw.evaluate(async ([url, on]) => { const tab = (await chrome.tabs.query({})).find((t) => t.url === url); await chrome.scripting.executeScript({ target: { tabId: tab.id }, args: [on], func: (value) => { if (value) document.execCommand = () => false; else delete document.execCommand; } }); }, [page.url(), off]);
await run('Copy refused by the browser (second way SIMULATED)', async () => {
  try {
    await visit('/a'); await clear(); await permission('denied');
    check('refused interface only: copied in the other way, no message', await none(() => menu('copy-md')) === 0 && await page.locator('#flashdoc-failure').count() === 0);
    await refuseBoth(true);
    const files = await none(() => menu('copy-md')); await sleep(200);
    const panel = page.locator('#flashdoc-failure');
    check('both refused: a message offers copying, no file is saved', files === 0 && await panel.count() === 1 && await panel.locator('[data-act="copy"]').isVisible(), `${files} ${await panel.count()}`);
    const shown = await panel.locator('.message').textContent();
    check('the message names the reason', /blocked/i.test(shown), shown);
    await permission('granted'); await clear();
    await panel.locator('[data-act="copy"]').click(); await sleep(400);
    check('its button copies the same Markdown, not the bare text', /\| Pixel 8 \| 2\.4\.1 \|/.test(await clipboard()), await clipboard());
  } finally { await permission('granted'); }
});

await run('Page without https', async () => {
  await visit(site.origin.replace('127.0.0.1', 'unsicher.test') + '/a'); await clear();
  check('control: the page has no clipboard interface', await page.evaluate(() => navigator.clipboard === undefined));
  await menu('copy-md');
  check('from the menu', (await clipboard()).includes('| Pixel 8 | 2.4.1 |'), await clipboard());
  await clear();
  await page.evaluate(() => document.querySelector('#m').dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: 200, clientY: 200 }))); await sleep(100);
  await page.locator('.flashdoc-ctx-copy [data-format="copy-txt"]').click(); await sleep(300);
  check('from the button', (await clipboard()).includes('Pixel 8\t2.4.1'), await clipboard());
});

await run('Favourite in the options', async () => {
  const options = await ctx.newPage(); options.setDefaultTimeout(4000);
  await options.goto(`chrome-extension://${ext.extId}/options.html`); await sleep(500);
  const first = () => sw.evaluate(() => globalThis.__flashDoc.menuLayout().first);
  const names = await options.locator('#favoriteAction option').allTextContents();
  check('every ticked entry can be chosen, all with a name', names.length === 25 && names.every((n) => n.trim() && !/__MSG|contextMenu_/.test(n)), String(names));
  await options.locator('#favoriteAction').focus(); await options.keyboard.type('Copy as plain'); 
  await options.locator('[data-save-section="contextmenu"]').press('Enter'); await sleep(500);
  check('chosen with the keyboard, first in the menu at once', (await first())[0] === 'copy-txt', String(await first()));
  await options.locator('input[name="contextMenuFormats"][value="copy-txt"]').uncheck();
  check('an entry that is switched off cannot stay the favourite', await options.locator('#favoriteAction').inputValue() !== 'copy-txt' && await options.locator('#favoriteAction option[value="copy-txt"]').count() === 0);
  await options.reload(); await sleep(500);
  check('stored', await options.locator('#favoriteAction').inputValue() === 'copy-txt');
  await options.close(); await visit('/a'); await clear();
  await sw.evaluate(() => { globalThis.__notes = []; });
  await menu((await first())[0]);
  check('the favourite acts without a question', (await clipboard()).includes('Pixel 8\t2.4.1'));
});

await run('Favourite that cannot be shown', async () => {
  await set({ sourcePolicy: 'never', favoriteAction: 'copy-source' });
  const options = await ctx.newPage(); await options.goto(`chrome-extension://${ext.extId}/options.html`); await sleep(500);
  const shown = await options.locator('#favoriteAction').inputValue(); const [first] = await sw.evaluate(() => globalThis.__flashDoc.menuLayout().first);
  check('the options show the entry that is first in the menu', shown === first && await options.locator('#favoriteAction option[value="copy-source"]').count() === 0, `${shown} ${first}`);
  await options.close(); await set({ sourcePolicy: 'explicit', favoriteAction: 'copy-txt' });
});

await run('Narrow window', async () => {
  await page.setViewportSize({ width: 320, height: 600 });
  for (const dir of ['ltr', 'rtl']) {
    await visit('/a'); await page.evaluate((d) => { document.documentElement.dir = d; getSelection().selectAllChildren(document.querySelector('td')); document.querySelector('td').dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: 200, clientY: 200 })); }, dir); await sleep(500);
    const out = await page.locator('.flashdoc-contextual button').evaluateAll((all) => all.map((b) => [b.textContent.trim(), b.getBoundingClientRect()]).filter(([, r]) => r.width && (r.left < 0 || r.right > innerWidth)).map(([name, r]) => `${name} ${Math.round(r.left)}-${Math.round(r.right)}`));
    check(`${dir}: every button beside the text is inside`, out.length === 0, String(out));
  }
  await page.setViewportSize({ width: 1280, height: 720 });
});

await run('Nothing marked', async () => {
  await visit('/a'); await page.evaluate(() => getSelection().removeAllRanges()); await clear(); const before = await writes();
  await menu('copy-md');
  check('nothing is written', await clipboard() === 'LEER' && await writes() === before);
});

await run('Menu after a restart and when switched off', async () => {
  const helper = await ctx.newPage(); await helper.goto(`chrome-extension://${ext.extId}/options.html`); await sleep(400);
  // Chrome has no list of entries, but it says whether one exists. Ids are unique, so one parent is one tree.
  const exists = (ids) => helper.evaluate((all) => Promise.all(all.map((id) => new Promise((done) => chrome.contextMenus.update('flashdoc-' + id, {}, () => done(!chrome.runtime.lastError))))), ids);
  const worker = await ctx.newCDPSession(helper);
  await worker.send('ServiceWorker.enable'); await worker.send('ServiceWorker.stopAllWorkers'); await sleep(500);
  await helper.evaluate(() => chrome.runtime.sendMessage({ action: 'getStats' })); await sleep(600);
  const ids = ['parent', 'copy-txt', 'md', 'copy-md', 'pdf', 'more', 'csv', 'saveas'];
  check('after a restart all entries are there', (await exists(ids)).every(Boolean), String(await exists(ids)));
  const change = async (on) => { await helper.locator('#enableContextMenu').focus(); await helper.keyboard.press('Space'); await helper.locator('[data-save-section="interface"]').click(); await sleep(600); };
  await change(false);
  check('switched off: no entry is left, so nothing can be saved or copied', !(await exists(ids)).some(Boolean), String(await exists(ids)));
  await change(true);
  check('switched on again: all entries are back', (await exists(ids)).every(Boolean), String(await exists(ids)));
  await helper.close();
});

await ext.close(); site.close();
console.log(`\n${state.passed} passed, ${state.failures} failed`);
process.exit(state.failures ? 1 : 0);
