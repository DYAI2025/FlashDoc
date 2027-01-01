#!/usr/bin/env node
/**
 * I09 / FLAS-14 + FLAS-18: settings are made on the options page like a user
 * does it; what counts is the finished file on disk.
 * Usage: node scripts/names-source-e2e.mjs <extracted-zip-dir>
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { launchExtension, servePages, createChecks, sleep, until } from './lib/browser.mjs';

const { parsePdf, readZip } = createRequire(import.meta.url)('./lib/parsers.cjs');
const { check, state } = createChecks();
const A = fs.readFileSync(new URL('./fixtures/release-check.html', import.meta.url), 'utf8');
const html = (title, body) => `<!doctype html><html lang="de"><meta charset="utf-8"><title>${title}</title>${body}</html>`;
const site = await servePages({
  '/quelle': html('Seitentitel: Über uns?', `<main id="a">${A}</main><p id="p">Nur ein Absatz ohne Überschrift.</p><pre id="js">const a = 1;\nconst b = () => a;</pre>`),
  '/rahmen': html('Außen', '<iframe src="/innen?token=innen"></iframe>'),
  '/innen': html('Innen', '<p id="p">Text im Rahmen.</p>')
});
const ext = await launchExtension(process.argv[2] || '.');
const { ctx, sw } = ext;
const options = await ctx.newPage();
const errors = []; options.on('pageerror', (e) => errors.push(e.message));
options.on('dialog', (d) => d.accept());
await options.goto(`chrome-extension://${ext.extId}/options.html`);
const page = await ctx.newPage();
for (const p of [options, page]) p.setDefaultTimeout(4000);
const URL_A = site.origin + '/quelle?token=GEHEIM#stelle';
await page.goto(URL_A);

const apply = async (section, changes) => {
  await options.bringToFront();
  for (const [id, value] of Object.entries(changes)) {
    const field = options.locator('#' + id);
    const kind = await field.evaluate((e) => e.type);
    if (kind === 'checkbox') { if (await field.isChecked() !== value) { await field.focus(); await options.keyboard.press('Space'); } }
    else if (kind === 'select-one') await field.selectOption(value);
    else await field.fill(value);
  }
  await options.click(`[data-save-section="${section}"]`);
  await until(() => sw.evaluate(async (c) => { const s = await chrome.storage.sync.get(Object.keys(c)); return Object.entries(c).every(([k, v]) => s[k] === v) && Object.entries(c).every(([k, v]) => globalThis.__flashDoc.settings[k] === v); }, changes), 'setting ' + JSON.stringify(changes));
};
const select = (id) => page.evaluate((i) => getSelection().selectAllChildren(document.getElementById(i)), id);
const menu = async (item, url = URL_A, frameId = 0) => (await ext.captureDownloads(() => sw.evaluate(async ({ url, item, frameId }) => {
  const tab = (await chrome.tabs.query({})).find((t) => t.url === url);
  await globalThis.__flashDoc.onContextMenuClicked({ menuItemId: 'flashdoc-' + item, selectionText: '', frameId }, tab);
}, { url, item, frameId }), { settle: 60 }))[0].filename;
const relative = (file) => path.relative(ext.downloadDir, file).replace(/ \(\d+\)(?=\.\w+$)/, '');
const preview = () => options.evaluate(() => ['preview-folder', 'preview-filename', 'preview-ext'].map((id) => document.getElementById(id).textContent).join(''));
const plain = async (file) => (/\.pdf$/.test(file) ? JSON.stringify(await parsePdf(fs.readFileSync(file))) : /\.docx$/.test(file) ? Object.values(readZip(fs.readFileSync(file))).join('') : fs.readFileSync(file, 'utf8'));
const run = async (name, fn) => { console.log('\n== ' + name); try { await fn(); } catch (error) { check(name, false, error.message.split('\n')[0]); } };
const DOCUMENTS = ['md', 'txt', 'html-document', 'json-document', 'pdf', 'docx'];
const SECRETS = ['GEHEIM', 'token', 'stelle'];

await run('Options page works as a whole', async () => {
  check('no script error while loading', errors.length === 0, errors.join());
  check('new installs keep the source off', await options.locator('#sourcePolicy').inputValue() === 'never');
});

await run('Preview and requested path are the same', async () => {
  await select('a');
  const DIGITS = /\d{4}-\d\d-\d\d|\d\d-\d\d-\d\d/g;
  for (const changes of [
    { namingPattern: 'timestamp', folderPath: 'FlashDocs/', organizeByType: true },
    { namingPattern: 'custom', customPattern: 'notizen/{date}-{type}', organizeByType: false },
    { namingPattern: 'custom', customPattern: 'Bericht: "Q1" <100%>.md', folderPath: '../../etc//./x/' },
    { namingPattern: 'custom', customPattern: 'CON', folderPath: 'C:\\Daten\\aux' },
    { namingPattern: 'custom', customPattern: '...', folderPath: 'a.lnk/.b' },
    { namingPattern: 'custom', customPattern: 'x'.repeat(400), folderPath: 'FlashDocs' }
  ]) {
    await apply('storage', changes);
    const shown = await preview();
    const saved = relative(await menu('md'));
    check(`${JSON.stringify(changes).slice(0, 90)} -> ${shown.slice(0, 60)}`, shown.replace(DIGITS, '#') === saved.replace(DIGITS, '#') && !saved.startsWith('..'), `${shown} | ${saved}`);
  }
});

await run('Title pattern', async () => {
  await apply('storage', { namingPattern: 'title', folderPath: 'FlashDocs/', organizeByType: false });
  check('the preview shows an example title', /^FlashDocs\/\d{4}-\d\d-\d\d_\d\d-\d\d-\d\d \S.*\.md$/.test(await preview()), await preview());
  await select('a');
  const now = new Date();
  const name = path.basename(await menu('md'));
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}`;
  check('local time and marked heading', name.startsWith(day) && / Release-Check für die mobile App( \(\d+\))?\.md$/.test(name), name);
  await page.evaluate(() => { const h = document.querySelector('#a h2'); getSelection().setBaseAndExtent(h.firstChild, 8, document.querySelector('#a table'), 0); });
  const cut = path.basename(await menu('md'));
  check('a heading marked only in part is no title', /^flashdoc_[\d_-]+( \(\d+\))?\.md$/.test(cut), cut);
  await select('p');
  const none = path.basename(await menu('md'));
  check('without heading and source: time alone, no page title', /^flashdoc_[\d_-]+( \(\d+\))?\.md$/.test(none), none);
});

await run('Two files of the same name are both kept', async () => {
  await apply('storage', { namingPattern: 'custom', customPattern: 'gleich', folderPath: 'doppelt', organizeByType: false });
  await select('p');
  const files = [await menu('md'), await menu('md')];
  check('Chrome numbers the second one', path.basename(files[0]) === 'gleich.md' && path.basename(files[1]) === 'gleich (1).md' && files.every((f) => fs.existsSync(f)), files.join());
});

await run('Shortcut with source is made on the options page', async () => {
  await options.bringToFront();
  await options.fill('#new-shortcut-name', 'Recherche');
  await options.selectOption('#new-shortcut-format', 'md');
  await options.setChecked('#new-shortcut-source', true);
  await options.click('#add-shortcut');
  const stored = await until(() => sw.evaluate(async () => (await chrome.storage.sync.get('categoryShortcuts')).categoryShortcuts?.[0]), 'shortcut');
  check('stored with its choice and named in the list', stored.source === true && /Recherche_save\.md/.test(await options.locator('#shortcut-list').innerText()) && /ource/.test(await options.locator('#shortcut-list').innerText()), await options.locator('#shortcut-list').innerText());
});
const shortcut = 'shortcut-' + await sw.evaluate(async () => (await chrome.storage.sync.get('categoryShortcuts')).categoryShortcuts?.[0]?.id);
const wanted = [URL_A.split('?')[0], 'Seitentitel'];

await run('Never: no format carries the source, not even the shortcut', async () => {
  await apply('storage', { namingPattern: 'timestamp', folderPath: 'nie', organizeByType: false });
  await select('p');
  for (const item of [...DOCUMENTS, 'html', shortcut]) {
    const text = await plain(await menu(item));
    check(item, /Absatz/.test(text) && ![...wanted, '/quelle', ...SECRETS].some((word) => text.includes(word)), text.slice(-300));
  }
});

await run('Explicit: only the action that asks for it', async () => {
  await apply('source', { sourcePolicy: 'explicit' });
  await select('p');
  check('plain md stays without', !(await plain(await menu('md'))).includes('/quelle'));
  const text = await plain(await menu(shortcut));
  check('the shortcut carries it', wanted.every((word) => text.includes(word)) && !SECRETS.some((word) => text.includes(word)), text);
});

await run('Always: every document, cleaned', async () => {
  await apply('source', { sourcePolicy: 'always' });
  await select('p');
  for (const item of DOCUMENTS) {
    const text = await plain(await menu(item));
    check(item, wanted.every((word) => text.includes(word)) && !SECRETS.some((word) => text.includes(word)), text.slice(-400));
  }
  await apply('storage', { namingPattern: 'title' });
  const name = path.basename(await menu('md'));
  check('the page title may name the file now', / Seitentitel - Über uns\.md$/.test(name), name);
});

await run('Code and data stay as marked, and FlashDoc says so', async () => {
  await sw.evaluate(() => { globalThis.__notes = []; const create = chrome.notifications.create.bind(chrome.notifications); chrome.notifications.create = (...a) => { globalThis.__notes.push(a.at(-1).message); return create(...a); }; });
  await select('js');
  const code = await plain(await menu('js'));
  const said = await until(() => sw.evaluate(() => globalThis.__notes.at(-1)), 'notification');
  check('code unchanged', code.trim() === 'const a = 1;\nconst b = () => a;', code);
  check('the message names the missing source', /source/i.test(said), said);
  await apply('source', { sourceInCode: true });
  const commented = await plain(await menu('js'));
  check('with the explicit choice as comment', commented.startsWith('// ') && commented.includes(wanted[0]) && commented.trim().endsWith('const b = () => a;'), commented);
});

await run('Embedded page: its own address, not the title of the outer page', async () => {
  await page.goto(site.origin + '/rahmen');
  const frame = page.frames()[1];
  await frame.waitForSelector('#p');
  await frame.evaluate(() => getSelection().selectAllChildren(document.getElementById('p')));
  const frameId = await sw.evaluate(async (url) => { const tab = (await chrome.tabs.query({})).find((t) => t.url === url); return (await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, func: () => location.pathname })).find((r) => r.result === '/innen').frameId; }, page.url());
  const text = await plain(await menu('md', page.url(), frameId));
  check('address of the frame, no title', text.includes(site.origin + '/innen') && !text.includes('Außen') && !text.includes('token'), text);
});

await run('Backup carries the new settings', async () => {
  const data = await options.evaluate(async () => { const saved = await SyncManager.exportSyncData(); await chrome.storage.sync.set({ sourcePolicy: 'never', privacyPatterns: [] }); saved.data.privacyPatterns = ['*://bank.example/*']; await SyncManager.importSyncData(saved); return chrome.storage.sync.get(['sourcePolicy', 'sourceInCode', 'privacyPatterns']); });
  check('source choice and privacy patterns survive', data.sourcePolicy === 'always' && data.sourceInCode === true && data.privacyPatterns.length === 1, JSON.stringify(data));
});

await ext.close(); site.close();
console.log(`\n${state.passed} passed, ${state.failures} failed`);
process.exit(state.failures ? 1 : 0);
