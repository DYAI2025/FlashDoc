#!/usr/bin/env node
/**
 * FLAS-23: the selection kept after a failure is dropped when the tab changes.
 * Playwright normally keeps every page "visible", so Chromium is started here
 * without those defaults. Needs a display:
 *   xvfb-run -a node scripts/tab-change-e2e.mjs <extracted-zip-dir>
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, servePages, createChecks, sleep, until } from './lib/browser.mjs';

const { check, state } = createChecks();
const site = await servePages({ '/p': '<!doctype html><title>P</title><p id="one">Nur kurz behalten</p>', '/q': '<!doctype html><title>Q</title>' });
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'flashdoc-profile-'));
// A file stands where the folder should be: a real write failure.
const downloads = path.join(profile, 'downloads');
fs.mkdirSync(path.join(profile, 'Default')); fs.mkdirSync(downloads);
fs.writeFileSync(path.join(downloads, 'blocked'), '');
fs.writeFileSync(path.join(profile, 'Default', 'Preferences'), JSON.stringify({ download: { default_directory: downloads, prompt_for_download: false } }));
const browser = spawn(process.env.FLASHDOC_CHROMIUM || chromium.executablePath(), [
  `--user-data-dir=${profile}`, '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', '--no-sandbox', '--password-store=basic',
  '--disable-features=DisableLoadExtensionCommandLineSwitch', `--load-extension=${path.resolve(process.argv[2] || '.')}`, 'about:blank'
], { stdio: 'ignore' });
try {
  const portFile = path.join(profile, 'DevToolsActivePort');
  await until(() => fs.existsSync(portFile) && fs.readFileSync(portFile, 'utf8').includes('\n'), 'browser start');
  const client = await chromium.connectOverCDP('http://127.0.0.1:' + fs.readFileSync(portFile, 'utf8').split('\n')[0], { noDefaults: true });
  const [ctx] = client.contexts();
  const sw = await until(() => ctx.serviceWorkers().find((w) => w.url().endsWith('service-worker.js')), 'extension');
  await sw.evaluate(async () => { await globalThis.__flashDoc.ready; await chrome.storage.sync.set({ folderPath: 'blocked/', organizeByType: false, privacyMode: 'off' }); await globalThis.__flashDoc.loadSettings(); });
  const open = (url) => sw.evaluate(async (u) => (await chrome.tabs.create({ url: u, active: true })).id, url);
  const show = (id) => sw.evaluate((i) => chrome.tabs.update(i, { active: true }), id);
  // Everything below runs through the extension, not through page emulation.
  const inTab = (id, func) => sw.evaluate(async ({ id, body }) => {
    const [r] = await chrome.scripting.executeScript({ target: { tabId: id }, func: { visible: () => document.visibilityState, panel: () => Boolean(document.getElementById('flashdoc-failure')), select: () => getSelection().selectAllChildren(document.getElementById('one')) }[body] });
    return r.result;
  }, { id, body: func });
  const p = await open(site.origin + '/p'); const q = await open(site.origin + '/q'); await show(p); await sleep(700);
  const save = () => sw.evaluate(async (id) => { const tab = await chrome.tabs.get(id); await globalThis.__flashDoc.onContextMenuClicked({ menuItemId: 'flashdoc-md', selectionText: '', frameId: 0 }, tab); }, p);
  await inTab(p, 'select'); await save();
  check('the failure keeps the selection in its own tab', await inTab(p, 'panel') && await inTab(p, 'visible') === 'visible');
  await show(q); await sleep(500);
  check('a tab change hides the page and drops the selection', await inTab(p, 'visible') === 'hidden' && !await inTab(p, 'panel'));
  await save();
  check('a failure in a hidden tab keeps nothing there', !await inTab(p, 'panel'));
  await client.close();
} catch (error) { check('run', false, error.message); }
browser.kill();
await sleep(500);
site.close(); fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
console.log(`\n${state.passed} passed, ${state.failures} failed`);
process.exit(state.failures ? 1 : 0);
