// Shared Chromium harness: real extension, real pages, real files on disk.
import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require_ = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require_('playwright')); }
catch {
  if (!process.env.FLASHDOC_PW_ROOT) { console.error('playwright not found; set FLASHDOC_PW_ROOT'); process.exit(1); }
  ({ chromium } = createRequire(path.join(process.env.FLASHDOC_PW_ROOT, 'x.js'))('playwright'));
}

export { chromium };
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function until(fn, label, timeout = 10000) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) { last = await fn(); if (last) return last; await sleep(60); }
  throw new Error('Timed out: ' + label);
}

export function createChecks() {
  const state = { failures: 0, passed: 0 };
  return {
    state,
    check(name, cond, detail = '') {
      if (cond) { state.passed++; console.log('  ✓ ' + name); }
      else { state.failures++; console.error('  ✗ ' + name + ' ' + String(detail).slice(0, process.env.FD_ALL ? 6000 : 500)); }
    }
  };
}

// pages: { '/path': html }
export async function servePages(pages) {
  const requests = [];
  const server = http.createServer((req, res) => {
    requests.push(req.url);
    const body = pages[req.url.split('?')[0]];
    res.setHeader('content-type', 'text/html; charset=utf-8');
    if (body === undefined) { res.statusCode = 404; res.end('not found'); return; }
    res.end(body);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { origin: `http://127.0.0.1:${server.address().port}`, requests, close: () => server.close() };
}

export async function launchExtension(extDir, { lang = 'en-US', headless = true, settings = {}, args = [], beforeLaunch = () => {} } = {}) {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flashdoc-profile-'));
  const downloadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flashdoc-downloads-'));
  // Chrome's own download handling (real names, "uniquify") instead of the
  // automation override, which renames everything to "download.*".
  fs.mkdirSync(path.join(userDataDir, 'Default'));
  fs.writeFileSync(path.join(userDataDir, 'Default', 'Preferences'), JSON.stringify({ download: { default_directory: downloadDir, prompt_for_download: false } }));
  beforeLaunch(downloadDir);
  const ctx = await chromium.launchPersistentContext(userDataDir, {
    channel: process.env.FLASHDOC_PW_CHANNEL || 'chromium',
    // Without a UTF-8 locale Chrome on Linux refuses every file name with an umlaut.
    env: { ...process.env, LC_ALL: 'C.UTF-8' },
    headless, ignoreDefaultArgs: ['--disable-extensions'],
    args: ['--enable-unsafe-extension-debugging', `--lang=${lang}`, ...args],
    ...(headless ? {} : { viewport: null })
  });
  const cdp = await ctx.browser().newBrowserCDPSession();
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'default' });
  await cdp.send('Extensions.loadUnpacked', { path: path.resolve(extDir) });
  let [sw] = ctx.serviceWorkers();
  if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: 15000 });
  const extId = new URL(sw.url()).host;
  const allSettings = { privacyMode: 'off', showFloatingButton: true, selectionThreshold: 1, ...settings };
  await sw.evaluate(async (values) => {
    await globalThis.__flashDoc.ready;
    await chrome.storage.sync.set(values);
    await globalThis.__flashDoc.loadSettings();
    await globalThis.__flashDoc.updateContentScriptRegistration();
  }, allSettings);
  const downloads = () => sw.evaluate(async () => (await chrome.downloads.search({ orderBy: ['startTime'] }))
    .map((d) => ({ id: d.id, state: d.state, error: d.error || null, filename: d.filename, mime: d.mime, bytes: d.fileSize })));
  return {
    ctx, cdp, sw, extId, userDataDir, downloadDir, downloads,
    files: () => fs.readdirSync(downloadDir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && !/crdownload$/.test(f.name)).map((f) => path.join(f.parentPath || f.path, f.name)),
    // Runs an action and returns every download it caused, after they settled.
    async captureDownloads(action, { expected = 1, settle = 350 } = {}) {
      const before = new Set((await downloads()).map((d) => d.id));
      await action();
      const fresh = async () => (await downloads()).filter((d) => !before.has(d.id));
      if (expected > 0) await until(async () => { const f = await fresh(); return f.length >= expected && f.every((d) => d.state !== 'in_progress'); }, 'download');
      await sleep(settle); // a duplicate would show up here
      return fresh();
    },
    tabIdFor: (url) => sw.evaluate(async (u) => (await chrome.tabs.query({})).find((t) => t.url === u)?.id, url),
    async close() { await ctx.close(); fs.rmSync(userDataDir, { recursive: true, force: true }); fs.rmSync(downloadDir, { recursive: true, force: true }); }
  };
}
