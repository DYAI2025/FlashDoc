#!/usr/bin/env node
/**
 * Chrome lets users allow an extension only "on click". The real menu and the
 * real shortcut must still save then. Needs a display and xdotool:
 *   xvfb-run -a -s "-screen 0 1280x900x24" node scripts/on-click-access-e2e.mjs <dir>
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { launchExtension, servePages, createChecks, sleep } from './lib/browser.mjs';

const { check, state } = createChecks();
const fixture = fs.readFileSync(new URL('./fixtures/release-check.html', import.meta.url), 'utf8');
const html = `<!doctype html><meta charset="utf-8"><title>On click</title><body><main id="a">${fixture}</main>`;
const site = await servePages({ '/menu': html, '/shortcut': html });
const ext = await launchExtension(process.argv[2] || '.', { headless: false });
const { ctx, sw } = ext;
const key = (...keys) => { for (const k of keys) { execFileSync('xdotool', ['key', '--clearmodifiers', k]); execFileSync('sleep', ['0.35']); } };

const settings = await ctx.newPage();
await settings.goto('chrome://extensions');
await settings.evaluate((extensionId) => chrome.developerPrivate.updateExtensionConfiguration({ extensionId, hostAccess: 'ON_CLICK' }), new URL(sw.url()).host);
await sleep(500);
check('(access to pages is limited to "on click")', await sw.evaluate(() => chrome.permissions.contains({ origins: ['<all_urls>'] })) === false);

for (const how of ['menu', 'shortcut']) {
  const page = await ctx.newPage();
  await page.goto(`${site.origin}/${how}`);
  await page.bringToFront();
  await sleep(500);
  check(`${how}: FlashDoc is not in the page before the action`, await page.evaluate(() => !document.querySelector('.flashdoc-floating')));
  await page.evaluate(() => { const r = document.createRange(); r.selectNodeContents(document.querySelector('#a')); getSelection().removeAllRanges(); getSelection().addRange(r); });
  const box = await page.locator('#a h1, #a h2').first().boundingBox();
  const files = await ext.captureDownloads(async () => {
    if (how === 'menu') { await page.mouse.click(box.x + 20, box.y + box.height / 2, { button: 'right' }); await sleep(900); key('Up', 'Up', 'Right', 'Return'); } else key('ctrl+shift+s');
  });
  check(`${how}: the marked text is saved`, files.length === 1 && fs.statSync(files[0].filename).size > 200, JSON.stringify(files.map((f) => f.filename)));
}

await ext.close();
site.close();
console.log(`\n${state.passed} passed, ${state.failures} failed`);
process.exit(state.failures ? 1 : 0);
