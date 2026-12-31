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
const key = (...keys) => { for (const k of keys) { execFileSync('xdotool', ['key', '--clearmodifiers', k]); execFileSync('sleep', ['0.12']); } };
// Observes which entries the extension creates, in order.
const items = () => sw.evaluate(async () => {
  const original = chrome.contextMenus.create.bind(chrome.contextMenus);
  const seen = [];
  chrome.contextMenus.create = (item, cb) => { if (item.parentId === 'flashdoc-parent' && item.type !== 'separator') seen.push(item.id); return original(item, cb); };
  globalThis.__flashDoc.setupContextMenus();
  await new Promise((r) => setTimeout(r, 400));
  chrome.contextMenus.create = original;
  return seen;
});

const page = await ctx.newPage();
await page.goto(site.origin + '/a');
await page.waitForSelector('.flashdoc-floating', { state: 'attached' });
await page.bringToFront();
await sw.evaluate(() => {
  globalThis.__native = [];
  chrome.contextMenus.onClicked.addListener((info) => globalThis.__native.push({ id: info.menuItemId, frameId: info.frameId }));
});

async function nativeSave(select, format) {
  await select();
  await sleep(500);
  const order = await items();
  const index = order.indexOf('flashdoc-' + format);
  if (index < 0) throw new Error('menu item missing: ' + format + ' in ' + order);
  return ext.captureDownloads(async () => {
    const box = await page.evaluate(() => { const r = getSelection().getRangeAt(0).getClientRects()[0]; return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await page.mouse.click(box.x, box.y, { button: 'right' });
    await sleep(500);
    // "Inspect" is last, FlashDoc is directly above it.
    key('Up', 'Up', 'Right', ...Array(index).fill('Down'));
    if (process.env.FD_SHOT) execFileSync('import', ['-window', 'root', process.env.FD_SHOT]);
    key('Return');
  });
}

for (const format of ['md', 'pdf', 'txt']) {
  const clicksBefore = await sw.evaluate(() => globalThis.__native.length);
  const files = await nativeSave(() => page.locator('tbody tr:nth-child(2) td:first-child').click({ clickCount: 3 }), format);
  const clicks = (await sw.evaluate(() => globalThis.__native)).slice(clicksBefore);
  check(`native right click -> ${format}: exactly one menu event and one finished file`,
    clicks.length === 1 && clicks[0].id === 'flashdoc-' + format && files.length === 1 && files[0].state === 'complete', JSON.stringify({ clicks, files }));
  if (format === 'md') check('native md holds only the clicked cell', fs.readFileSync(files[0].filename, 'utf8').trim() === 'iPhone 15', fs.readFileSync(files[0].filename, 'utf8'));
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
  key('Return');
  await until(async () => await finished() === done + 1, 'dialog after worker stop', 5000);
  await until(async () => await count() === counted + 1, 'count after worker stop', 3000).catch(() => {});
  await sleep(400);
  check('worker stopped while the dialog is open: one file, counted once', await finished() === done + 1 && await count() === counted + 1, `${await count()} after ${counted}`);
  const toasts = await page.evaluate(() => globalThis.__toasts);
  check('... and the page asks to check the downloads first, not to reload', toasts.some((text) => /check your downloads/i.test(text)) && !toasts.some((text) => /reload/i.test(text)), JSON.stringify(toasts));
}

await ext.close();
site.close();
console.log(`\n${state.passed} passed, ${state.failures} failed`);
process.exit(state.failures ? 1 : 0);
