#!/usr/bin/env node
/**
 * I06 / FLAS-23, FLAS-26: what the user is told matches what is on the disk.
 * Folder and download failures are real Chrome failures. Render and clipboard
 * failures are injected and marked SIMULATED.
 * Usage: node scripts/save-states-e2e.mjs <extracted-zip-dir> [part/parts]
 * "1/2" and "2/2" run disjoint halves, for example at the same time.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { launchExtension, servePages, createChecks, sleep, until } from './lib/browser.mjs';

const { parseMarkdown, nodeText, findAll, parsePdf } = createRequire(import.meta.url)('./lib/parsers.cjs');
const { check, state } = createChecks();
const MARK = 'MARKERq7x';
const fixture = fs.readFileSync(new URL('./fixtures/release-check.html', import.meta.url), 'utf8');
const site = await servePages({
  '/p': `<!doctype html><meta charset="utf-8"><title>P</title><main id="a">${fixture}</main><p id="one">${MARK} erste Zeile</p>`,
  '/hides-empty-boxes': `<!doctype html><style>div:empty,section:empty,p:empty{display:none}</style><p id="one">${MARK} erste Zeile</p>`,
  '/dialog': `<!doctype html><p>Seite</p><dialog><p id="one">${MARK} erste Zeile</p></dialog><script>document.querySelector('dialog').showModal()</script>`,
  '/inner': `<!doctype html><p id="one">${MARK} geheim</p>`,
  '/outer': '<!doctype html><p>Seite</p><iframe width="600" height="300"></iframe>',
  '/other': '<!doctype html><title>O</title><p>andere Seite</p>'
});
const URL_P = site.origin + '/p';
// A really full disk: a tiny file system inside the download folder. Chrome
// has its own view of mounts, so it is mounted before the start. Needs root,
// or sudo without a password as on CI runners.
const asRoot = (...args) => (process.getuid() === 0 ? execFileSync(args[0], args.slice(1)) : execFileSync('sudo', ['-n', ...args]));
// A file stands where the folder should be: a real write failure.
const BLOCKED = { folderPath: 'blocked/', organizeByType: false };
let disk = '';
const ext = await launchExtension(process.argv[2] || '.', { args: ['--host-resolver-rules=MAP *.test 127.0.0.1'], beforeLaunch(downloadDir) {
  fs.writeFileSync(path.join(downloadDir, 'blocked'), '');
  disk = path.join(downloadDir, 'voll');
  fs.mkdirSync(disk);
  asRoot('mount', '-t', 'tmpfs', '-o', 'size=64k,mode=777', 'tmpfs', disk);
} });
const { ctx, extId } = ext;
await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: site.origin });

const helper = await ctx.newPage();
await helper.goto(`chrome-extension://${extId}/options.html`);
let sw = ext.sw;
const prepareWorker = () => sw.evaluate(() => {
  globalThis.__notes = []; globalThis.__log = [];
  const create = chrome.notifications.create.bind(chrome.notifications);
  chrome.notifications.create = (...args) => { globalThis.__notes.push(args[args.length - 1].message); return create(...args); };
  for (const level of ['log', 'info', 'warn', 'error']) {
    const original = console[level].bind(console);
    console[level] = (...args) => { globalThis.__log.push(args.map((a) => a instanceof Error ? a.name + a.message + a.stack : typeof a === 'string' ? a : JSON.stringify(a)).join(' ')); original(...args); };
  }
});
await prepareWorker();
const notes = () => sw.evaluate(() => globalThis.__notes.splice(0));
const totalFiles = () => helper.evaluate(async () => (await chrome.storage.local.get('stats')).stats?.totalFiles || 0);
const setting = (values) => sw.evaluate(async (v) => { await chrome.storage.sync.set(v); await globalThis.__flashDoc.loadSettings(); }, values);

ctx.setDefaultTimeout(4000);
let page = await ctx.newPage();
const open = async (url = URL_P) => { await page.goto(url); await page.waitForSelector('.flashdoc-floating', { state: 'attached' }); await page.bringToFront(); };
await open();
const select = async (sel) => {
  await page.evaluate((s) => { const r = document.createRange(); r.selectNodeContents(document.querySelector(s)); const g = getSelection(); g.removeAllRanges(); g.addRange(r); }, sel);
  await sleep(350);
};
const menu = (format) => sw.evaluate(async ({ url, format }) => {
  const tab = (await chrome.tabs.query({})).find((t) => t.url === url);
  globalThis.__flashDoc.onContextMenuClicked({ menuItemId: 'flashdoc-' + format, selectionText: '', frameId: 0 }, tab);
}, { url: URL_P, format });
const fab = (format) => page.evaluate((f) => document.querySelector(`.flashdoc-fab-option[data-format="${f}"]`).click(), format);
const panel = () => page.locator('#flashdoc-failure');
const button = (name) => page.locator(`#flashdoc-failure [data-act="${name}"]`);
const panelText = async () => (await panel().count()) ? page.evaluate(() => document.getElementById('flashdoc-failure').shadowRoot.textContent) : '';
const waitPanel = () => panel().waitFor({ state: 'attached', timeout: 6000 }).then(() => true, () => false);
const noPanel = () => panel().waitFor({ state: 'detached', timeout: 4000 }).then(() => true, () => false);
const toast = () => page.evaluate(() => document.querySelector('.flashdoc-toast')?.textContent || '');
const completed = async () => (await helper.evaluate(async () => (await chrome.downloads.search({ state: 'complete' })).length));
const fillDisk = async () => {
  fs.writeFileSync(path.join(disk, 'x'), Buffer.alloc(60 * 1024));
  try { fs.writeFileSync(path.join(disk, 'y'), Buffer.alloc(8 * 1024)); } catch { /* full now */ }
  await setting({ folderPath: 'voll/' });
};
const freeDisk = () => { for (const name of fs.readdirSync(disk)) fs.rmSync(path.join(disk, name), { recursive: true }); };
// SIMULATED renderer; the module object itself is frozen.
const replaceRenderer = (mode) => sw.evaluate(({ mode, mark }) => {
  globalThis.__pdf ||= FlashDocPdf;
  const real = globalThis.__pdf;
  globalThis.FlashDocPdf = mode === 'real' ? real : { ...real, render: async (...args) => {
    if (mode === 'fail') throw new Error('cannot draw ' + mark);
    await new Promise((resolve) => setTimeout(resolve, mode));
    return real.render(...args);
  } };
}, { mode, mark: MARK });
const [part, parts] = (process.argv[3] || '1/1').split('/').map(Number);
let index = 0;
const section = async (name, fn) => {
  if (index++ % parts !== part - 1) return;
  console.log('\n== ' + name);
  try { await fn(); } catch (error) { check(name, false, error.message.split('\n')[0]); }
  freeDisk();
  await setting({ folderPath: 'FlashDocs/', showNotifications: true });
  await open(); await notes();
};

await section('Reference case A and partial selection B, files from the browser', async () => {
  await select('#a');
  const [md] = await ext.captureDownloads(() => menu('md'), { settle: 100 });
  const tree = await parseMarkdown(fs.readFileSync(md.filename, 'utf8'));
  const rows = findAll(tree, 'tableRow').map((r) => r.children.map(nodeText));
  check('A md: iPhone 15 belongs to 2.4.0 and Offen, list starts at 3', rows.some((r) => r.join('|') === 'iPhone 15|2.4.0|Offen') && findAll(tree, 'list')[0]?.start === 3, JSON.stringify(rows));
  const [pdf] = await ext.captureDownloads(() => menu('pdf'), { settle: 100 });
  const parsed = await parsePdf(fs.readFileSync(pdf.filename));
  const text = JSON.stringify(parsed);
  const items = parsed.pages[0].items; const at = (s) => items.find((i) => i.str.trim() === s);
  check('A pdf: same row, link annotation, list from 3', at('iPhone 15') && at('iPhone 15').y === at('2.4.0').y && at('2.4.0').y === at('Offen').y && text.includes('https://example.org') && items.some((i) => i.str.trim() === '3.'), items.map((i) => i.str).join('|'));
  await select('tbody tr:nth-child(2) td:first-child');
  for (const format of ['md', 'pdf']) {
    const [file] = await ext.captureDownloads(() => menu(format), { settle: 100 });
    const body = fs.readFileSync(file.filename);
    const content = format === 'md' ? body.toString().trim() : (await parsePdf(body)).pages.flatMap((p) => p.items.map((i) => i.str)).join('').trim();
    check(`B ${format}: only the marked cell`, content === 'iPhone 15', content);
  }
});

await section('Completed', async () => {
  await select('#one'); await notes();
  const before = await totalFiles();
  await ext.captureDownloads(() => fab('md'));
  await until(async () => (await toast()).length, 'toast');
  const said = await notes();
  check('one message, counted once, no failure panel', said.length === 1 && !/error|❌/i.test(said[0]) && await totalFiles() === before + 1 && !await panel().count(), JSON.stringify(said));
  check('the page is not told the marked text or file name', !/MARKER|flashdoc_/i.test(await toast()), await toast());
});

for (const [name, start] of [['context menu', () => menu('pdf')], ['page button', () => fab('md')]]) {
  await section(`Interrupted by Chrome, then retried: ${name}`, async () => {
    await select('#one'); await fillDisk();
    const before = await totalFiles(); const done = await completed();
    const files = await ext.captureDownloads(start);
    check('Chrome really interrupted one download', files.length === 1 && files[0].state === 'interrupted', JSON.stringify(files));
    check('failure is shown with retry, copy and close', await waitPanel() && await button('retry').count() === 1 && await button('copy').count() === 1 && await button('close').count() === 1, await panelText());
    const said = await notes();
    check('no success message and no count', !said.some((m) => / saved\.|saved as/i.test(m)) && !/saved/i.test(await toast()) && await totalFiles() === before, JSON.stringify({ said, toast: await toast() }));
    check('panel does not put the marked text into the page', !(await panelText()).includes(MARK));
    freeDisk();
    await page.evaluate(() => document.getElementById('flashdoc-failure').shadowRoot.querySelector('[data-act="retry"]').click());
    await sleep(500);
    check('a click made by the page is ignored', await completed() === done);
    const again = await ext.captureDownloads(async () => { await button('retry').dblclick(); }, { settle: 500 });
    check('retry writes exactly one file, also on a double click', again.length === 1 && again[0].state === 'complete' && again[0].bytes > 0, JSON.stringify(again));
    if (again[0]?.filename.endsWith('.md')) check('retried file holds the marked text', fs.readFileSync(again[0].filename, 'utf8').includes(MARK));
    check('panel is gone after success, counted once', await noPanel() && await totalFiles() === before + 1);
  });
}

await section('Not accepted by Chrome (cause SIMULATED, refusal real)', async () => {
  // FlashDoc repairs every path itself now, so a bad one has to be slipped in.
  await select('#one');
  await sw.evaluate(() => { const real = globalThis.FlashDocNames; globalThis.__names = real; globalThis.FlashDocNames = { ...real, resolve: (...args) => ({ ...real.resolve(...args), path: '../ausserhalb/x.md' }) }; });
  const files = await ext.captureDownloads(() => fab('md'), { expected: 0, settle: 600 });
  await sw.evaluate(() => { globalThis.FlashDocNames = globalThis.__names; });
  check('no download, failure is shown', files.length === 0 && await waitPanel(), JSON.stringify(files));
});

await section('Render failure (SIMULATED)', async () => {
  await select('#one');
  await replaceRenderer('fail');
  const files = await ext.captureDownloads(() => menu('pdf'), { expected: 0, settle: 600 });
  const said = await notes();
  check('no file, failure is shown, the library message is not', files.length === 0 && await waitPanel() && !(await panelText() + said).includes(MARK) && !/cannot draw/.test(await panelText() + said), await panelText() + said);
  await replaceRenderer('real');
  await button('copy').click();
  check('copy as text puts the selection on the clipboard and closes', await noPanel() && (await page.evaluate(() => navigator.clipboard.readText())).trim() === `${MARK} erste Zeile`);
});

await section('Clipboard refused (SIMULATED)', async () => {
  await select('#one'); await setting(BLOCKED); await fab('md'); await waitPanel();
  await sw.evaluate(async (url) => {
    const tab = (await chrome.tabs.query({})).find((t) => t.url === url);
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => {
      navigator.clipboard.writeText = async () => { throw new DOMException('x', 'NotAllowedError'); };
      document.execCommand = () => false;
    } });
  }, URL_P);
  const before = await panelText();
  await button('copy').click(); await sleep(300);
  check('panel stays, says so and still offers retry', await panel().count() === 1 && await panelText() !== before && await button('retry').isEnabled(), await panelText());
});

await section('Selection is dropped', async () => {
  const fail = async () => { await select('#one'); await setting(BLOCKED); await fab('md'); return waitPanel(); };
  await fail(); await button('close').click();
  check('on close', await noPanel());
  await fail(); await page.evaluate(() => history.pushState({}, '', '/p?neu=1'));
  check('on navigation inside the page', await noPanel());
  // A tab change needs a visible window: native-menu-e2e.mjs.
  await open();
  await fail(); await page.goto(site.origin + '/other'); await page.goBack(); await sleep(400);
  check('on leaving and coming back', await noPanel());
});

await section('Failure after the tab was left', async () => {
  await select('#one'); await setting(BLOCKED);
  await replaceRenderer(900);
  await menu('pdf'); await sleep(200);
  await page.goto(site.origin + '/other');
  await sleep(1400);
  const said = await notes();
  check('nothing is offered on the next page, a notification explains', await panel().count() === 0 && said.length === 1, JSON.stringify(said));
  await replaceRenderer('real');
});

await section('Blocked page and empty selection', async () => {
  const blocked = await ctx.newPage();
  await blocked.goto('chrome://version'); await blocked.bringToFront();
  let files = await ext.captureDownloads(() => sw.evaluate(() => { globalThis.__flashDoc.getSelectionAndSave('md'); }), { expected: 0 });
  const restricted = await notes();
  await setting({ showNotifications: false });
  await ext.captureDownloads(() => sw.evaluate(() => { globalThis.__flashDoc.getSelectionAndSave('md'); }), { expected: 0 });
  const badge = await sw.evaluate(async () => { const [tab] = await chrome.tabs.query({ active: true, currentWindow: true }); return chrome.action.getBadgeText({ tabId: tab.id }); });
  check('with notifications off the icon marks the failure', badge === '!' && (await notes()).length === 0, badge);
  await blocked.close(); await setting({ showNotifications: true }); await open();
  files = files.concat(await ext.captureDownloads(() => sw.evaluate(() => { globalThis.__flashDoc.getSelectionAndSave('md'); }), { expected: 0 }));
  const empty = await notes();
  check('no file, one message each, and the reasons differ', files.length === 0 && restricted.length === 1 && empty.length === 1 && restricted[0] !== empty[0], JSON.stringify({ restricted, empty }));
});

await section('Slow save from the popup', async () => {
  await select('#one');
  await replaceRenderer(5600);
  const popup = await ctx.newPage(); await popup.goto(`chrome-extension://${extId}/popup.html`); await page.bringToFront();
  const seen = [];
  const files = await ext.captureDownloads(async () => {
    await popup.evaluate(() => document.querySelector('[data-action="pdf"]').click());
    for (let i = 0; i < 12; i++) { await sleep(500); seen.push(await popup.evaluate(() => document.body.innerText)); }
  });
  check('no error is shown while the worker is still busy', files.length === 1 && files[0].state === 'complete' && !seen.some((t) => /unavailable|try again/i.test(t)), String(files.length));
  await replaceRenderer('real');
  await popup.close();
});

await section('Pages that could hide or block the message', async () => {
  await open(site.origin + '/hides-empty-boxes');
  await select('#one'); await setting(BLOCKED); await fab('md'); await waitPanel();
  const size = await page.evaluate(() => { const box = document.getElementById('flashdoc-failure')?.getBoundingClientRect(); return box ? [box.width, box.height] : null; });
  check('a page rule for empty boxes does not hide it', size?.[0] > 200 && size[1] > 80, JSON.stringify(size));

  await open(site.origin + '/dialog');
  await select('#one'); await setting(BLOCKED); await fab('md'); await waitPanel();
  await button('close').click({ timeout: 1500 }).catch(() => {});
  check('it can be used while a dialog of the page is open', await noPanel());
  await select('#one'); await fab('md'); await waitPanel();
  await page.evaluate(() => document.querySelector('dialog').close()); await sleep(200);
  check('it stays when the page closes its dialog', await button('close').isVisible());
  await button('close').click({ timeout: 1500 }).catch(() => {});
  check('... and still works', await noPanel());
});

await section('Copy as text on a page without https', async () => {
  const port = new URL(site.origin).port;
  await page.goto(`http://top.test:${port}/outer`);
  await page.evaluate((src) => {
    globalThis.__seen = [];
    const look = (root) => new MutationObserver((changes) => changes.forEach((change) => change.addedNodes.forEach((node) => {
      globalThis.__seen.push(node.value || node.textContent || '');
      if (node.shadowRoot) look(node.shadowRoot);
    }))).observe(root, { childList: true, subtree: true });
    look(document);
    const attach = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (init) { const root = attach.call(this, init); look(root); return root; };
    addEventListener('copy', (event) => { globalThis.__seen.push(event.clipboardData.getData('text/plain')); Promise.resolve().then(() => globalThis.__seen.push(event.clipboardData.getData('text/plain'))); }, true);
    document.querySelector('iframe').src = src;
  }, `http://inner.test:${port}/inner`);
  const inner = await until(() => page.frames().find((frame) => frame.url().endsWith('/inner')), 'inner frame');
  await inner.waitForSelector('.flashdoc-floating', { state: 'attached' });
  await inner.evaluate(() => getSelection().selectAllChildren(document.querySelector('#one')));
  await sleep(350); await setting(BLOCKED);
  await inner.evaluate(() => document.querySelector('.flashdoc-fab-option[data-format="md"]').click());
  await waitPanel();
  check('no clipboard interface on this page', await page.evaluate(() => navigator.clipboard === undefined));
  await page.evaluate(() => { for (const root of [document.getElementById('flashdoc-failure').shadowRoot]) new MutationObserver((changes) => changes.forEach((c) => c.addedNodes.forEach((n) => globalThis.__seen.push(n.value || n.textContent)))).observe(root, { childList: true, subtree: true }); });
  await button('copy').click(); await sleep(300);
  const seen = await page.evaluate(() => globalThis.__seen);
  check('scripts of the outer page never see the marked text', !seen.some((value) => value.includes(MARK)), JSON.stringify(seen));
  await page.goto(URL_P); await page.bringToFront();
  const clipboard = await page.evaluate(() => navigator.clipboard.readText());
  check('the text of the inner frame is on the clipboard', clipboard.trim() === `${MARK} geheim`, clipboard);
});

await section('A stored file stays a success when the counter fails (SIMULATED)', async () => {
  await select('#one');
  await sw.evaluate(() => { const area = chrome.storage.local; const set = area.set.bind(area); globalThis.__restore = () => { area.set = set; }; area.set = async () => { throw new Error('IO error'); }; });
  const files = await ext.captureDownloads(() => fab('md'), { settle: 500 });
  await sw.evaluate(() => globalThis.__restore());
  check('one file, no failure panel, no error message', files.length === 1 && !await panel().count() && !/could not/.test((await notes()).join() + await toast()), await panelText());
});

await section('Diagnostics and worker restart', async () => {
  await select('#one'); await setting(BLOCKED); await fab('md'); await waitPanel();
  const log = await sw.evaluate(() => globalThis.__log);
  check('worker console holds no marked content', !log.some((l) => l.includes(MARK)), log.filter((l) => l.includes(MARK)).join());
  const dump = await helper.evaluate(async () => JSON.stringify([await chrome.storage.local.get(null), await chrome.storage.sync.get(null), await chrome.storage.session.get(null)]));
  check('storage holds no marked content', !dump.includes(MARK), dump);
  await setting({ folderPath: 'FlashDocs/' });
  const session = await ctx.newCDPSession(helper);
  await session.send('ServiceWorker.enable'); await session.send('ServiceWorker.stopAllWorkers'); await sleep(500);
  const before = ext.files().length; const count = await totalFiles();
  await button('retry').click();
  await until(() => ext.files().length > before, 'file after restart'); await sleep(500);
  check('retry works once after a worker restart', ext.files().length === before + 1 && await totalFiles() === count + 1 && await noPanel(), String(ext.files().length - before));
  sw = ctx.serviceWorkers().at(-1); await prepareWorker();
});

asRoot('umount', '-l', disk);
await ext.close(); site.close();
console.log(`\n${state.passed} passed, ${state.failures} failed`);
process.exit(state.failures ? 1 : 0);
