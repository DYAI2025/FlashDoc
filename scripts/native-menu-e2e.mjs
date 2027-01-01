#!/usr/bin/env node
/**
 * Native right click: real mouse, real OS-level key events, real context menu.
 * No worker handler is called by this script. Needs a display and xdotool:
 *   xvfb-run -a -s "-screen 0 1280x900x24" node scripts/native-menu-e2e.mjs <dir>
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { launchExtension, servePages, createChecks, sleep, until } from './lib/browser.mjs';

const { check, state } = createChecks();
const fixture = fs.readFileSync(new URL('./fixtures/release-check.html', import.meta.url), 'utf8');
const site = await servePages({ '/a': `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>Fixture</title></head><body style="font-size:16px"><main id="a">${fixture}</main></body></html>` });
const ext = await launchExtension(process.argv[2] || '.', { headless: false });
const { ctx, sw } = ext;
const key = (...keys) => { for (const k of keys) { execFileSync('xdotool', ['key', '--clearmodifiers', k]); execFileSync('sleep', [k === 'Right' ? '0.5' : '0.12']); } };
// The keys that lead to an entry of the real menu: first level, or inside "More formats".
const keysTo = async (id) => {
  const { first, more } = await sw.evaluate(() => globalThis.__flashDoc.menuLayout());
  const enter = await entering();
  if (first.includes(id)) return [...enter, ...Array(first.indexOf(id)).fill('Down')];
  const index = more.flat().indexOf(id);
  if (index < 0) throw new Error('menu item missing: ' + id);
  return [...enter, ...Array(first.length).fill('Down'), 'Right', ...Array(index).fill('Down')];
};
// Depending on where the pointer is, Chrome opens a submenu with or without
// marking its first entry. Measured once per menu and place: does Return act?
const measured = new Map();
async function entering() {
  const menu = JSON.stringify([await sw.evaluate(() => globalThis.__flashDoc.menuLayout().first), await place()]);
  if (!measured.has(menu)) {
    await rightClick([]);
    await sleep(800);
    const acted = await sw.evaluate(() => globalThis.__native.length) > 0;
    if (!acted) key('Escape', 'Escape', 'Escape');
    measured.set(menu, acted ? [] : ['Down']);
  }
  return measured.get(menu);
}

const page = await ctx.newPage();
await page.goto(site.origin + '/a');
await page.waitForSelector('.flashdoc-floating', { state: 'attached' });
await page.bringToFront();
await sw.evaluate(() => {
  globalThis.__native = [];
  chrome.contextMenus.onClicked.addListener((info) => globalThis.__native.push({ id: info.menuItemId, frameId: info.frameId }));
});

const place = () => page.evaluate(() => { const r = getSelection().getRangeAt(0).getClientRects()[0]; return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
async function rightClick(path) {
  await sw.evaluate(() => { globalThis.__native.length = 0; });
  const box = await place();
  await page.mouse.click(box.x, box.y, { button: 'right' });
  await sleep(500);
  // "Inspect" is last, FlashDoc is directly above it.
  key('Up', 'Up', 'Right', ...path);
  if (process.env.FD_SHOT) execFileSync('import', ['-window', 'root', process.env.FD_SHOT]);
  key('Return');
}

async function nativeSave(select, format, options) {
  await select(); await sleep(500);
  const path = await keysTo(format);
  await select(); await sleep(500);
  return ext.captureDownloads(() => rightClick(path), options);
}

for (const format of ['md', 'pdf', 'txt']) {
  const files = await nativeSave(() => page.locator('tbody tr:nth-child(2) td:first-child').click({ clickCount: 3 }), format);
  const clicks = await sw.evaluate(() => globalThis.__native.splice(0));
  check(`native right click -> ${format}: exactly one menu event and one finished file`,
    clicks.length === 1 && clicks[0].id === 'flashdoc-' + format && files.length === 1 && files[0].state === 'complete', JSON.stringify({ clicks, files }));
  if (format === 'md') check('native md holds only the clicked cell', fs.readFileSync(files[0].filename, 'utf8').trim() === 'iPhone 15', fs.readFileSync(files[0].filename, 'utf8'));
}

// ---- Copying and the favourite, in the real menu ----------------------------
await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: site.origin });
const row = () => page.evaluate(() => getSelection().selectAllChildren(document.querySelector('table')));
for (const [type, wanted] of [['copy-md', '| iPhone 15 | 2.4.0 | Offen |'], ['copy-txt', 'iPhone 15\t2.4.0\tOffen'], ['copy-code', '```']]) {
  await page.evaluate(() => navigator.clipboard.writeText('LEER'));
  const files = await nativeSave(row, type, { expected: 0, settle: 500 });
  const text = (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n');
  check(`native right click -> ${type}: on the clipboard, no file`, files.length === 0 && text.includes(wanted), JSON.stringify([files, text]));
}
await sw.evaluate(async () => { await chrome.storage.sync.set({ favoriteAction: 'csv' }); await globalThis.__flashDoc.loadSettings(); globalThis.__flashDoc.setupContextMenus(); });
await sleep(400);
{
  const files = await nativeSave(row, 'csv');
  check('native right click -> favourite: first entry, no further question', (await sw.evaluate(() => globalThis.__flashDoc.menuLayout().first[0])) === 'csv' && (await sw.evaluate(() => globalThis.__native.length)) === 1 && files.length === 1 && /\.csv$/.test(files[0].filename), JSON.stringify(files));
}

// ---- Real save dialog -------------------------------------------------------
await sw.evaluate(() => {
  globalThis.__notes = [];
  const create = chrome.notifications.create.bind(chrome.notifications);
  chrome.notifications.create = (...args) => { globalThis.__notes.push(args[args.length - 1].message); return create(...args); };
});
const helper = await ctx.newPage();
await helper.goto(`chrome-extension://${ext.extId}/options.html`);
const count = () => helper.evaluate(async () => (await chrome.storage.local.get('stats')).stats?.totalFiles || 0);
const windows = () => execFileSync('sh', ['-c', 'xdotool search --onlyvisible --name "." 2>/dev/null | sort || true']).toString().trim().split('\n');
const startSaveAs = async () => {
  await page.bringToFront();
  await page.locator('tbody tr:nth-child(2) td:first-child').click({ clickCount: 3 });
  await sleep(400);
  const before = windows();
  await page.evaluate(() => document.querySelector('.flashdoc-fab-option[data-format="saveas"]').click());
  const dialog = await until(() => windows().find((id) => id && !before.includes(id)), 'save dialog', 5000);
  execFileSync('xdotool', ['windowfocus', dialog]);
  await sleep(300);
};
const finished = () => helper.evaluate(async () => (await chrome.downloads.search({ state: 'complete' })).length);
{
  const files = ext.files().length; const counted = await count();
  await startSaveAs();
  key('Escape'); await sleep(700);
  const said = await sw.evaluate(() => globalThis.__notes.splice(0));
  check('cancelled dialog: no file, not counted, no failure panel, said as cancelled', ext.files().length === files && await count() === counted
    && await page.locator('#flashdoc-failure').count() === 0 && said.length === 1 && /cancelled/i.test(said[0]), JSON.stringify(said));
}
{
  const done = await finished(); const counted = await count();
  await startSaveAs();
  key('Return');
  await until(async () => await finished() === done + 1, 'confirmed dialog', 5000); await sleep(400);
  check('confirmed dialog: one file, counted once', await finished() === done + 1 && await count() === counted + 1);
}
{
  const done = await finished(); const counted = await count();
  await startSaveAs();
  await page.evaluate(() => {
    globalThis.__toasts = [];
    new MutationObserver(() => { const text = document.querySelector('.flashdoc-toast')?.textContent; if (text) globalThis.__toasts.push(text); }).observe(document.body, { childList: true, subtree: true, characterData: true });
  });
  const cdp = await ctx.newCDPSession(helper);
  await cdp.send('ServiceWorker.enable'); await cdp.send('ServiceWorker.stopAllWorkers'); await sleep(500);
  const old = new Set(ext.files());
  key('Return');
  await until(async () => await finished() === done + 1, 'dialog after worker stop', 5000);
  await until(async () => await count() === counted + 1, 'count after worker stop', 3000).catch(() => {});
  await sleep(400);
  check('worker stopped while the dialog is open: one file, counted once', await finished() === done + 1 && await count() === counted + 1, `${await count()} after ${counted}`);
  const [saved] = ext.files().filter((file) => !old.has(file));
  check('... the file has its content', Boolean(saved) && fs.statSync(saved).size > 0, saved);
  check('... and the page that held it is closed', await helper.evaluate(async () => (await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] })).length) === 0);
  const toasts = await page.evaluate(() => globalThis.__toasts);
  check('... and the page asks to check the downloads first, not to reload', toasts.some((text) => /check your downloads/i.test(text)) && !toasts.some((text) => /reload/i.test(text)), JSON.stringify(toasts));
}

await ext.close();
site.close();
console.log(`\n${state.passed} passed, ${state.failures} failed`);
process.exit(state.failures ? 1 : 0);
