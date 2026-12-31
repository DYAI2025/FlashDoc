#!/usr/bin/env node
/**
 * Native right click: real mouse, real OS-level key events, real context menu.
 * No worker handler is called by this script. Needs a display and xdotool:
 *   xvfb-run -a -s "-screen 0 1280x900x24" node scripts/native-menu-e2e.mjs <dir>
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { launchExtension, servePages, createChecks, sleep } from './lib/browser.mjs';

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

await ext.close(); site.close();
console.log(`\n${state.passed} passed, ${state.failures} failed`);
process.exit(state.failures ? 1 : 0);
