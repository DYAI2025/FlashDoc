#!/usr/bin/env node
/**
 * Second review of I02 and I09: what a setting promises has to reach the tabs
 * that are already open, and a backup has to bring back what it was made from.
 * Usage: node scripts/settings-reach-e2e.mjs <extracted-zip-dir>
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launchExtension, servePages, createChecks, sleep, until } from './lib/browser.mjs';

const { check, state } = createChecks();
const page_ = (body) => `<!doctype html><html lang="en"><meta charset="utf-8"><title>T</title>${body}</html>`;
const P = '<p id="m" style="font:20px serif">0123456789</p><p id="n" style="font:20px serif">Ein ganzer Absatz zum Markieren.</p>';
const site = await servePages({
  '/ok': page_(P), '/bank/konto': page_(P),
  '/late': page_(P + '<iframe id="f"></iframe>'),
  '/outer': page_('<iframe src="/bank/rahmen"></iframe>'), '/bank/rahmen': page_('<iframe srcdoc="<p>Geheimer Kontostand im inneren Rahmen</p>"></iframe>')
});
const ext = await launchExtension(process.argv[2] || '.', { settings: { selectionThreshold: 10 } });
const { ctx, sw } = ext;
const options = await ctx.newPage();
options.on('dialog', (d) => d.accept());
const errors = []; options.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const openOptions = async () => { await options.goto(`chrome-extension://${ext.extId}/options.html`); await sleep(250); };
await openOptions();
const page = await ctx.newPage();
for (const p of [options, page]) p.setDefaultTimeout(4000);
const UI = '[class*="flashdoc-"]';
const goto = async (url) => { await page.bringToFront(); await page.goto(site.origin + url); await sleep(300); };
const apply = async (section, act) => { await options.bringToFront(); await act(); await options.click(`[data-save-section="${section}"]`); await sleep(350); await page.bringToFront(); };
const mode = (value) => apply('privacy', () => options.selectOption('#privacyMode', value));
const drag = async (id = 'n') => {
  const box = await page.evaluate((i) => { const r = document.createRange(); r.selectNodeContents(document.getElementById(i)); const b = r.getBoundingClientRect(); return { x: b.left, y: b.top + b.height / 2, w: b.width }; }, id);
  await page.mouse.click(700, 500); await sleep(250);
  await page.mouse.move(box.x + 1, box.y); await page.mouse.down(); await page.mouse.move(box.x + box.w + 6, box.y, { steps: 4 }); await page.mouse.up(); await sleep(400);
};
const visible = () => page.evaluate((ui) => [...document.querySelectorAll(ui)].filter((e) => /^flashdoc-(floating|contextual|highlight|corner-ball)$/.test(e.className)).map((e) => e.className), UI);
const press = () => page.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'S', ctrlKey: true, shiftKey: true, bubbles: true })));
const run = async (name, fn) => { console.log('\n== ' + name); try { await fn(); } catch (error) { check(name, false, error.message.split('\n')[0]); } };
const importFile = async (content) => {
  await options.bringToFront();
  const file = path.join(os.tmpdir(), `flashdoc-import-${process.pid}.json`);
  fs.writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content));
  const [chooser] = await Promise.all([options.waitForEvent('filechooser'), options.click('#import-sync-btn')]);
  await chooser.setFiles(file); await sleep(500); fs.rmSync(file);
  return options.locator('#status-message').textContent();
};
const stored = () => sw.evaluate(() => chrome.storage.sync.get(null));

await run('"Always on" reaches open tabs', async () => {
  await goto('/ok');
  await drag();
  check('control: the page shows button and chip', (await visible()).includes('flashdoc-contextual'), (await visible()).join());
  await mode('on');
  await drag();
  check('no button, no chip, nothing read', (await visible()).length === 0, (await visible()).join());
  await mode('off'); await mode('on'); await drag();
  check('also the second time', (await visible()).length === 0, (await visible()).join());
  check('the page key saves nothing', (await ext.captureDownloads(press, { expected: 0, settle: 500 })).length === 0);
  await mode('off'); await drag();
  check('off again: works, one file for one key', (await visible()).includes('flashdoc-floating') && (await ext.captureDownloads(press, { settle: 700 })).length === 1);
});

await run('Smart mode', async () => {
  await apply('privacy', async () => { await options.selectOption('#privacyMode', 'smart'); await options.fill('#new-pattern-input', '*://127.0.0.1:*/bank*'); await options.click('#add-pattern-btn'); });
  await goto('/ok');
  check('control: allowed address', (await visible()).includes('flashdoc-floating'));
  await page.evaluate(() => history.pushState({}, '', '/bank/konto')); await sleep(500); await drag();
  check('stops when the page changes to a blocked address', (await visible()).length === 0, (await visible()).join());
  await page.evaluate(() => history.pushState({}, '', '/ok')); await sleep(500);
  check('and starts again', (await visible()).join() === 'flashdoc-floating', (await visible()).join());
  await goto('/outer'); await sleep(400);
  const inner = page.frames().find((f) => f.url() === 'about:srcdoc');
  check('a frame inside a blocked frame is blocked', inner && await inner.evaluate((ui) => document.querySelectorAll(ui).length, UI) === 0, inner ? 'FlashDoc runs in it' : 'frame missing');
  await goto('/late');
  await page.evaluate(() => { document.getElementById('f').src = '/ok'; }); await sleep(900);
  check('a frame loaded later works', await page.frames()[1].evaluate(() => document.querySelectorAll('.flashdoc-floating').length) === 1);
  await page.evaluate(() => { document.getElementById('f').src = '/bank/konto'; }); await sleep(900);
  check('unless it is blocked', await page.frames()[1].evaluate((ui) => [...document.querySelectorAll(ui)].length, UI) === 0);
  await mode('off');
});

await run('Backup', async () => {
  const good = { exportedAt: 1, version: '3.0', data: { privacyMode: 'on', folderPath: 'Sicher/' } };
  await goto('/ok');
  check('import is done', /2/.test(await importFile(good)));
  await page.bringToFront(); await drag();
  check('imported "always on" reaches the open tab', (await visible()).length === 0, (await visible()).join());
  await importFile({ data: { privacyMode: 'off' } });
  const before = JSON.stringify(await stored());
  for (const [name, content] of Object.entries({
    'wrong kinds': { data: { contextMenuFormats: null, privacyPatterns: '*://x/*', categoryShortcuts: {} } }, 'unknown mode': { data: { privacyMode: 'weird', folderPath: 'X/' } },
    'broken shortcut': { data: { categoryShortcuts: [{ id: 'a' }] } }, 'foreign file': { data: { foo: 1 } }, 'text': { data: 'x' }, 'list': [1], 'no JSON': 'hallo'
  })) {
    const message = await importFile(content);
    check(`${name}: refused, nothing changed`, /not a FlashDoc/i.test(message) && JSON.stringify(await stored()) === before, message);
  }
  await sw.evaluate(() => chrome.storage.sync.clear()); // a fresh profile stores nothing
  await options.bringToFront();
  const [download] = await Promise.all([ext.captureDownloads(() => options.click('#export-sync-btn'), { expected: 0, settle: 900 })]);
  const file = download[0]?.filename || ext.files().find((f) => /flashdoc.*\.json$/i.test(f));
  const backup = JSON.parse(fs.readFileSync(file, 'utf8'));
  await apply('storage', async () => { await options.fill('#folderPath', 'Other/'); await options.selectOption('#namingPattern', 'date'); }).catch(async () => { await sw.evaluate(() => chrome.storage.sync.set({ folderPath: 'Other/', namingPattern: 'title' })); });
  await importFile(backup);
  const after = await stored();
  check('settings that were at their default come back', after.folderPath === 'FlashDocs/' && after.namingPattern === 'timestamp', JSON.stringify([after.folderPath, after.namingPattern, backup]));
});

await run('Reset', async () => {
  await goto('/ok');
  await apply('interface', async () => { await options.evaluate(() => { const box = document.getElementById('showFloatingButton'); if (box.checked) box.click(); }); });
  check('control: button is off', !(await visible()).includes('flashdoc-floating'), (await visible()).join());
  await options.bringToFront(); await options.click('#reset-defaults'); await sleep(500); await page.bringToFront();
  check('open tabs take over the reset', (await visible()).includes('flashdoc-floating'));
  await sw.evaluate(async () => { const { contextMenuFormats: f } = await chrome.storage.sync.get('contextMenuFormats'); await chrome.storage.sync.set({ contextMenuFormats: f.filter((x) => x !== 'json-document') }); await globalThis.__flashDoc.offerNewFormats(); });
  check('a format switched off afterwards stays off', !(await stored()).contextMenuFormats.includes('json-document'));
});

await run('Interface', async () => {
  for (const position of ['top-left', 'top-right', 'bottom-left', 'bottom-right']) {
    await sw.evaluate((p) => chrome.storage.sync.set({ buttonPosition: p, categoryShortcuts: Array.from({ length: 10 }, (_, i) => ({ id: 's' + i, name: 'Projekt' + i, format: 'md' })) }), position);
    await goto('/ok');
    await page.click('.flashdoc-fab-icon'); await sleep(450);
    const box = await page.evaluate(() => {
      const menu = document.querySelector('.flashdoc-fab-menu'); const seen = [];
      for (const option of menu.querySelectorAll('.flashdoc-fab-option')) { option.scrollIntoView({ block: 'nearest' }); const b = option.getBoundingClientRect(); const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); seen.push(b.top >= 0 && b.left >= 0 && b.right <= innerWidth && b.bottom <= innerHeight && option.contains(hit)); }
      return seen;
    });
    check(`${position}: all 16 entries of the menu can be clicked`, box.length === 16 && box.every(Boolean), JSON.stringify(box));
  }
  await goto('/ok'); await page.locator('#m').click({ clickCount: 3 }); await sleep(400);
  check('exactly the minimum length is enough', (await visible()).includes('flashdoc-contextual'), (await visible()).join());
  await sw.evaluate(() => chrome.storage.sync.set({ enableContextMenu: false, showCornerBall: true, enableSmartDetection: false }));
  await goto('/ok'); await drag();
  check('type highlight switched off: no highlight', !(await visible()).includes('flashdoc-highlight'), (await visible()).join());
  await page.click('.flashdoc-ball-icon'); await sleep(700); // long enough to see it vanish again
  check('the corner ball works without the context menu', (await visible()).includes('flashdoc-contextual'), (await visible()).join());
});

await run('Options and popup', async () => {
  await sw.evaluate(async () => { await chrome.storage.sync.set({ enableContextMenu: true, categoryShortcuts: [] }); const stats = { ...globalThis.__flashDoc.stats, totalFiles: 12, todayFiles: 5, todaysDate: '2020-01-01', lastTimestamp: Date.now() - 2 * 864e5 }; globalThis.__flashDoc.stats = stats; await chrome.storage.local.set({ stats, formatUsage: { txt: 12 }, lastSyncTimestamp: Date.now() - 6e5 }); });
  errors.length = 0;
  await openOptions();
  check('recommendations appear after files were saved', /Plain text/.test(await options.locator('#recommendations-list').textContent()) && !errors.length, errors.join() + (await options.locator('#recommendations-list').textContent()).replace(/\s+/g, ' '));
  check('the time of the last sync is shown', !/never/i.test(await options.locator('#sync-time').textContent()), await options.locator('#sync-time').textContent());
  await options.fill('#new-shortcut-name', 'Übersicht'); await options.click('#add-shortcut'); await sleep(300);
  check('a prefix keeps its umlaut', (await stored()).categoryShortcuts?.[0]?.name === 'Übersicht', JSON.stringify((await stored()).categoryShortcuts));
  const count = (await stored()).contextMenuFormats?.length;
  await options.evaluate(() => document.querySelectorAll('#contextMenuFormatsGrid input, [name="contextMenuFormats"]').forEach((b) => { b.checked = false; }));
  await options.click('[data-save-section="contextmenu"]'); await sleep(200);
  check('no format ticked: a message, nothing changed', /at least one/i.test(await options.locator('#status-message').textContent()) && (await stored()).contextMenuFormats?.length === count, await options.locator('#status-message').textContent());
  await options.evaluate(() => chrome.storage.sync.set({ showFormatRecommendations: false })); await openOptions();
  check('recommendations switched off: the panel is gone', !(await options.locator('#recommendations-list').isVisible()));
  const popup = await ctx.newPage(); await popup.goto(`chrome-extension://${ext.extId}/popup.html`); await sleep(400);
  check('popup: files of an earlier day are not "today"', (await popup.locator('#today-files').textContent()).trim() === '0', await popup.locator('#today-files').textContent());
  await popup.close();
});

await run('Preset import', async () => {
  const send = async (preset) => {
    await openOptions(); await options.click('#preset-import'); await options.fill('#import-textarea', typeof preset === 'string' ? preset : JSON.stringify(preset)); await options.click('#import-confirm'); await sleep(300);
    return { open: await options.locator('#import-modal').evaluate((d) => d.open), inside: await options.locator('#import-modal [role="alert"]').textContent().catch(() => ''), message: await options.locator('#status-message').textContent(), count: (await stored()).floatingButtonPresets?.length || 0 };
  };
  const md = { type: 'format', format: 'md' };
  for (const [name, preset] of Object.entries({ 'no JSON': 'x', 'one slot': { name: 'Kurz', slots: [md] }, 'texts as slots': { name: 'Quatsch', slots: ['a', 'b', 'c', 'd', 'e'] } })) {
    const result = await send(preset);
    check(`${name}: refused, with the message inside the dialog`, result.open && result.inside.trim() && result.count === 0, JSON.stringify(result));
  }
  const result = await send({ name: 'Büro', slots: [{ type: 'shortcut', shortcutId: 'gibt-es-nicht' }, md, md, md, md] });
  check('a slot that cannot be taken over is named', result.count === 1 && /Büro/.test(result.message) && /1/.test(result.message) && /empty/.test(result.message), JSON.stringify(result));
});

await run('Counter', async () => {
  await sw.evaluate(async () => { await chrome.storage.sync.set({ privacyMode: 'off', enableSmartDetection: true }); });
  await goto('/ok');
  const second = await ctx.newPage(); await second.goto(site.origin + '/ok'); await sleep(400);
  const start = await sw.evaluate(() => globalThis.__flashDoc.stats.totalFiles);
  await ext.captureDownloads(async () => {
    for (let i = 0; i < 12; i++) { const p = i % 2 ? page : second; await p.evaluate(() => { getSelection().selectAllChildren(document.getElementById('n')); document.querySelector('.flashdoc-fab-option[data-format="txt"]').click(); }); await sleep(30); }
  }, { expected: 12, settle: 900 });
  const total = await sw.evaluate(async () => (await chrome.storage.local.get('stats')).stats.totalFiles);
  check('12 quick saves from two tabs count as 12', total - start === 12, `${start} -> ${total}`);
});

await ext.close(); site.close();
console.log(`\n${state.passed} passed, ${state.failures} failed`);
process.exit(state.failures ? 1 : 0);
