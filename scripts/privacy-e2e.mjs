#!/usr/bin/env node
/**
 * I02 / FLAS-10: marked content must not outlive the export.
 * Unique markers are followed through console, storage, sync, page DOM,
 * network and output, before and after a worker restart.
 * Usage: node scripts/privacy-e2e.mjs <extracted-zip-dir>
 */
import fs from 'node:fs';
import path from 'node:path';
import { launchExtension, servePages, createChecks, sleep, until } from './lib/browser.mjs';

const { check, state } = createChecks();
const MARK = 'MARKERq7x';
const site = await servePages({
  '/m': `<!doctype html><meta charset="utf-8"><title>TITLE${MARK}</title><p id="one">${MARK} first secret line</p><p id="two">SECOND${MARK} other text</p><div id="body"><p>Heading</p><p>BODY${MARK} only in the file</p></div>`
});
const URL_MARK = site.origin + '/m?token=URL' + MARK;
const ext = await launchExtension(process.argv[2] || '.', { settings: { namingPattern: 'firstline' } });
const { ctx, extId } = ext;
let sw = ext.sw;

const external = [];
ctx.on('request', (r) => { if (!/^(chrome-extension|blob|data|chrome|about|devtools):/.test(r.url()) && !r.url().startsWith(site.origin)) external.push(r.url()); });
const pageConsole = [];
ctx.on('console', (m) => pageConsole.push(m.text()));
const recordWorkerConsole = (worker) => worker.evaluate(() => {
  globalThis.__log = [];
  for (const level of ['log', 'info', 'warn', 'error', 'debug']) {
    const original = console[level].bind(console);
    console[level] = (...args) => {
      globalThis.__log.push(args.map((a) => a instanceof Error ? a.name + a.message + a.stack : typeof a === 'string' ? a : JSON.stringify(a)).join(' '));
      original(...args);
    };
  }
});
await recordWorkerConsole(sw);
const storage = (worker) => worker.evaluate(async () => JSON.stringify({ local: await chrome.storage.local.get(null), sync: await chrome.storage.sync.get(null), session: await chrome.storage.session.get(null) }));

const page = await ctx.newPage();
await page.goto(URL_MARK);
await page.waitForSelector('.flashdoc-floating', { state: 'attached' });
const select = (sel) => page.evaluate((s) => { const r = document.createRange(); r.selectNodeContents(document.querySelector(s)); const g = getSelection(); g.removeAllRanges(); g.addRange(r); }, sel);
const menu = (worker, format) => worker.evaluate(async ({ url, format }) => {
  const tab = (await chrome.tabs.query({})).find((t) => t.url === url);
  globalThis.__flashDoc.onContextMenuClicked({ menuItemId: 'flashdoc-' + format, selectionText: '', frameId: 0 }, tab);
}, { url: URL_MARK, format });

console.log('\n== Marker trace');
for (const format of ['md', 'txt', 'docx', 'pdf', 'label', 'auto']) {
  await select('#one');
  const files = await ext.captureDownloads(() => menu(sw, format), { settle: 100 });
  check(`${format}: the output holds the marked content`, files.length === 1 && files[0].bytes > 0 && (!/^(md|txt|auto)$/.test(format) || fs.readFileSync(files[0].filename, 'utf8').includes(MARK)), JSON.stringify(files));
}
await select('#one'); await sleep(300);
await ext.captureDownloads(() => page.evaluate(() => document.querySelector('.flashdoc-fab-option[data-format="md"]').click()));
await sleep(600);
let dump = await storage(sw);
check('storage, sync and session hold no content, title, file name or URL', !new RegExp(MARK, 'i').test(dump), dump);
const log = await sw.evaluate(() => globalThis.__log);
check('worker console holds no content, file name or URL', !log.some((l) => new RegExp(MARK, 'i').test(l)), log.filter((l) => new RegExp(MARK, 'i').test(l)).join(' || '));
check('page console holds no content', !pageConsole.some((l) => new RegExp(MARK, 'i').test(l)), pageConsole.filter((l) => new RegExp(MARK, 'i').test(l)).join(' || '));
const tooltip = await page.evaluate(() => document.querySelector('.flashdoc-fab-counter').title);
check('page tooltip does not expose the last file name to the site', !new RegExp(MARK, 'i').test(tooltip), tooltip);
check('no outgoing request besides the test page', external.length === 0 && site.requests.every((u) => u.startsWith('/m?') || u === '/favicon.ico'), JSON.stringify({ external, r: site.requests }));

console.log('\n== Repeat uses the current selection');
await select('#two');
{
  const popup = await ctx.newPage();
  await popup.goto(`chrome-extension://${extId}/popup.html`);
  await popup.waitForFunction(() => !document.getElementById('repeat-action-btn').classList.contains('hidden'));
  check('popup shows no stored content or file name', !new RegExp(MARK, 'i').test(await popup.evaluate(() => document.body.innerText)), '');
  await page.bringToFront();
  const files = await ext.captureDownloads(() => popup.evaluate(() => document.getElementById('repeat-action-btn').click()));
  const text = files[0] ? fs.readFileSync(files[0].filename, 'utf8') : '';
  check('repeat saves the new selection, once', files.length === 1 && text.includes('SECOND') && !text.includes('first secret'), JSON.stringify({ files, text }));
  await popup.close();
}

console.log('\n== Chrome\'s own download list');
const hiddenPages = () => sw.evaluate(async () => (await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] })).length);
{
  await select('#body');
  for (const format of ['md', 'pdf', 'docx', 'html-document', 'label']) await ext.captureDownloads(() => menu(sw, format), { settle: 50 });
  const list = await sw.evaluate(async () => (await chrome.downloads.search({})).map((d) => [d.url, d.finalUrl]));
  check('every entry has a blob address, none carries the file', list.length > 5 && list.flat().every((url) => url.startsWith(`blob:chrome-extension://${extId}/`)), [...new Set(list.flat().map((u) => u.slice(0, 60)))].join(' | '));
  await until(async () => await hiddenPages() === 0, 'hidden page closed').catch(() => {});
  check('the hidden page is closed when nothing is being saved', await hiddenPages() === 0);

  const files = await ext.captureDownloads(() => sw.evaluate(() => Promise.all(['A', 'B', 'C', 'D', 'E'].map((c) => globalThis.__flashDoc.handleSave('Parallel ' + c.repeat(5000), 'txt', null, {})))), { expected: 5 });
  const contents = files.map((f) => fs.readFileSync(f.filename, 'utf8'));
  check('five saves at once: five complete files, none mixed up', files.length === 5 && ['A', 'B', 'C', 'D', 'E'].every((c) => contents.includes('Parallel ' + c.repeat(5000))), JSON.stringify(files));
  await until(async () => await hiddenPages() === 0, 'hidden page closed').catch(() => {});
  check('... and the hidden page is closed again', await hiddenPages() === 0);

  const big = 'Zeile mit Umlaut ä\n'.repeat(1200000);
  const [large] = await ext.captureDownloads(() => sw.evaluate(() => { globalThis.__flashDoc.handleSave('Zeile mit Umlaut ä\n'.repeat(1200000), 'txt', null, {}); }));
  check('a file of more than 20 MB arrives complete', large?.bytes === Buffer.byteLength(big), JSON.stringify(large));

  // A file is released when Chrome has it, even while another one is waiting.
  const released = await sw.evaluate(async () => {
    const waiting = await globalThis.__flashDoc.prepareDownloadUrl(new Blob(['waiting']));
    const done = await globalThis.__flashDoc.prepareDownloadUrl(new Blob(['done']));
    const readable = (url) => fetch(url).then((r) => r.ok, () => false);
    const before = [await readable(waiting.url), await readable(done.url)];
    await done.revoke();
    // The worker only posts the request; the page may carry it out a moment later.
    for (let i = 0; i < 40 && await readable(done.url); i++) await new Promise((r) => setTimeout(r, 50));
    const between = [await readable(waiting.url), await readable(done.url)];
    await waiting.revoke();
    return { before, between, after: await readable(waiting.url) };
  });
  check('a saved file is released while another one still waits', JSON.stringify(released) === JSON.stringify({ before: [true, true], between: [true, false], after: false }), JSON.stringify(released));

  // The worker was stopped between the end of a download and its own notes.
  await sw.evaluate(() => chrome.storage.session.set({ pendingDownloads: { 999999: { type: 'md' } } }));
  await ext.captureDownloads(() => menu(sw, 'md'));
  await until(async () => await hiddenPages() === 0, 'hidden page closed').catch(() => {});
  check('a left-over note of an old download does not keep the page open', await hiddenPages() === 0);
  await sw.evaluate(() => chrome.storage.session.remove('pendingDownloads'));

  // SIMULATED: Chrome refuses the hidden page.
  const refused = await sw.evaluate(async () => {
    const create = chrome.offscreen?.createDocument;
    if (!create) return null;
    chrome.offscreen.createDocument = async () => { throw new Error('refused'); };
    const before = (await chrome.downloads.search({})).length;
    const answer = await globalThis.__flashDoc.handleSave('Text', 'txt', null, {});
    chrome.offscreen.createDocument = create;
    return { success: answer.success, code: answer.code, fresh: (await chrome.downloads.search({})).length - before };
  });
  check('no hidden page: a reported failure, never a data address instead (SIMULATED)', refused?.success === false && refused.code === 'errorRender' && refused.fresh === 0, JSON.stringify(refused));
  const [after] = await ext.captureDownloads(() => menu(sw, 'md'));
  check('... and the next save works', after?.state === 'complete' && fs.readFileSync(after.filename, 'utf8').includes('BODY' + MARK), JSON.stringify(after));
}

console.log('\n== Blocked page');
{
  const blocked = await ctx.newPage();
  await blocked.goto('chrome://version').catch(() => {});
  await blocked.bringToFront();
  const files = await ext.captureDownloads(() => sw.evaluate(() => { globalThis.__flashDoc.getSelectionAndSave('md'); }), { expected: 0 });
  check('blocked page: no file and no fallback to another tab', files.length === 0, JSON.stringify(files));
  await blocked.close(); await page.bringToFront();
}

console.log('\n== Upgrade and worker restart');
await sw.evaluate(async (mark) => {
  await chrome.storage.local.set({ stats: { totalFiles: 41, todayFiles: 1, todaysDate: '2026-01-01', lastFile: mark + '.md', lastTimestamp: 5, lastAction: { type: 'md', contentPreview: mark + ' old preview', prefix: null } } });
}, MARK);
// Stop the worker for real; the next event has to start it again.
await sw.evaluate(() => chrome.offscreen?.createDocument({ url: 'offscreen.html', reasons: ['BLOBS'], justification: 'left over' }));
const helper = await ctx.newPage();
await helper.goto(`chrome-extension://${extId}/options.html`);
const session = await ctx.newCDPSession(helper);
await session.send('ServiceWorker.enable');
await session.send('ServiceWorker.stopAllWorkers');
await sleep(500);
const leftOver = () => helper.evaluate(async () => (await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] })).length);
check('(a hidden page is left over from the stopped worker)', await leftOver() === 1);
await helper.evaluate(() => chrome.runtime.sendMessage({ action: 'nothing' }).catch(() => {}));
await until(async () => await leftOver() === 0, 'left-over page closed', 3000).catch(() => {});
check('a restarted worker closes it, without a save', await leftOver() === 0);
await page.bringToFront(); await select('#two'); await sleep(350);
const before = ext.files().length;
await page.evaluate(() => document.querySelector('.flashdoc-fab-option[data-format="md"]').click());
await until(() => ext.files().length > before, 'save after restart');
await sleep(600);
check('after a worker restart one click still writes one file', ext.files().length === before + 1, String(ext.files().length - before));
dump = await helper.evaluate(async () => JSON.stringify({ local: await chrome.storage.local.get(null), sync: await chrome.storage.sync.get(null) }));
check('old previews and file names are deleted on upgrade, counters stay', !new RegExp(MARK, 'i').test(dump) && JSON.parse(dump).local.stats.totalFiles === 42, dump);

await ext.ctx.close(); site.close();
{
  // What Chrome really wrote to the disk. base64 has three forms per text.
  const folder = path.join(ext.userDataDir, 'Default');
  const history = Buffer.concat(fs.readdirSync(folder).filter((f) => f.startsWith('History')).map((f) => fs.readFileSync(path.join(folder, f)))).toString('latin1');
  const forms = [0, 1, 2].map((shift) => Buffer.from('x'.repeat(shift) + 'BODY' + MARK).toString('base64').slice(shift ? 4 : 0, -4));
  check('the history file on the disk lists the downloads', history.includes(`blob:chrome-extension://${extId}/`), String(history.length));
  check('... and holds no content, neither plain nor encoded', !/data:[\w/+.-]+[^\s]{0,20};base64,/.test(history) && ![`BODY${MARK}`, ...forms].some((form) => history.includes(form)), forms.filter((form) => history.includes(form)).join());
}
await ext.close();
console.log(`\n${state.passed} passed, ${state.failures} failed`);
process.exit(state.failures ? 1 : 0);
