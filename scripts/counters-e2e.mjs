#!/usr/bin/env node
/**
 * I14 / FLAS-8: accepted, finished, chosen automatically and confirmed by a
 * person are four different things. FlashDoc counts the second and third and
 * claims nothing about the fourth.
 * Usage: node scripts/counters-e2e.mjs <extracted-zip-dir>
 */
import { launchExtension, servePages, createChecks, sleep } from './lib/browser.mjs';

const { check, state } = createChecks();
const site = await servePages({ '/geheim': '<!doctype html><title>Geheimtitel</title><p id="m">Kontrollwort im Absatz</p>' });
const ext = await launchExtension(process.argv[2] || '.', { settings: { showNotifications: false } });
const { ctx, sw } = ext;
const page = await ctx.newPage(); await page.goto(site.origin + '/geheim');
const options = await ctx.newPage(); options.setDefaultTimeout(4000);
const select = () => page.evaluate(() => getSelection().selectAllChildren(document.getElementById('m')));
const save = async (type, expected = 1) => { await page.bringToFront(); await select(); return ext.captureDownloads(() => sw.evaluate(async ([t, url]) => { const tab = (await chrome.tabs.query({})).find((one) => one.url === url); await globalThis.__flashDoc.onContextMenuClicked({ menuItemId: 'flashdoc-' + t, frameId: 0 }, tab); }, [type, page.url()]), { expected }); };
const local = (key) => sw.evaluate((k) => chrome.storage.local.get(k).then((all) => all[k]), key);
const shown = async () => { await options.bringToFront(); await options.goto(`chrome-extension://${ext.extId}/options.html`); await sleep(400); return options.locator('#recommendations-list').innerText(); };
const claims = /accura|correct|right \(|100 ?%.*detect/i;
const run = async (name, fn) => { console.log('\n== ' + name); try { await fn(); } catch (error) { check(name, false, error.message.split('\n')[0]); } };

await run('Nothing confirmed, nothing claimed', async () => {
  const text = await shown();
  check('no count, no rate at the start', !/%|accura|\b0 times/i.test(text), text);
  for (let i = 0; i < 6; i++) await save('auto');
  await save('md');
  const count = await local('detectionAccuracy');
  check('six chosen automatically, the seventh was the user\'s choice', count?.total === 6, JSON.stringify(count));
  check('nothing is stored as correct', !('correct' in (count || {})), JSON.stringify(count));
  const after = await shown();
  check('shown as a count', /automatically[^\n]*\b6\b|\b6\b[^\n]*automatically/i.test(after), after);
  check('... and said that it is not a measure of correctness', /not measured/i.test(after) && !claims.test(after), after);
});
await run('Started, cancelled, repeated', async () => {
  const before = await local('detectionAccuracy');
  // SIMULATED: the user closes the "save as" window. The real one is in save-states-e2e.mjs.
  await sw.evaluate(() => { globalThis.__download = globalThis.__flashDoc.downloadFile; globalThis.__flashDoc.downloadFile = async function () { const error = new Error('x'); throw error; }; });
  await save('auto', 0);
  await sw.evaluate(() => { globalThis.__flashDoc.downloadFile = globalThis.__download; });
  check('a file that never came is not counted', (await local('detectionAccuracy')).total === before.total && (await local('stats')).totalFiles === 7);
  await page.keyboard.press('Escape'); await save('auto');
  check('the repeated try counts once', (await local('detectionAccuracy')).total === before.total + 1 && (await local('stats')).totalFiles === 8);
});
await run('Counters from an earlier version', async () => {
  await sw.evaluate(() => chrome.storage.local.set({ detectionAccuracy: { total: 9, correct: 9 }, formatUsage: { md: 30, pdf: 10 }, stats: { totalFiles: 3, todayFiles: 0, lastTimestamp: null, lastAction: null } }));
  const text = await shown();
  check('the old count is kept, its rate is not shown', /\b9\b/.test(text) && !claims.test(text), text);
  check('no share above 100 %', [...text.matchAll(/(\d+) ?%/g)].every((m) => Number(m[1]) <= 100) && /75 ?%/.test(text), text);
  await sw.evaluate(() => globalThis.__flashDoc.loadStats?.()); await save('auto');
  check('the next save drops the invented value', JSON.stringify(await local('detectionAccuracy')) === '{"total":10}', JSON.stringify(await local('detectionAccuracy')));
});
await run('Switched off, and what is stored', async () => {
  await sw.evaluate(() => chrome.storage.sync.set({ trackDetectionAccuracy: false }).then(() => globalThis.__flashDoc.loadSettings()));
  await save('auto');
  check('switched off: not counted', (await local('detectionAccuracy')).total === 10);
  const all = await sw.evaluate(async () => JSON.stringify([await chrome.storage.local.get(null), await chrome.storage.sync.get(null), await chrome.storage.session.get(null)]));
  check('no content, title or address in the counters', !/Kontrollwort|Geheimtitel|geheim/.test(all), all.slice(0, 200));
});

await ext.close(); site.close();
console.log(`\n${state.passed} passed, ${state.failures} failed`);
process.exit(state.failures ? 1 : 0);
