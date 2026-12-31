// Loads the PRODUCTIVE service-worker.js (including its real importScripts
// libraries) into an isolated Node context. Only the chrome.* boundary is
// stubbed, so createBlob() here is the same code path the browser runs.
// Evidence class of anything proven through this loader: integration, not
// browser evidence.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function chromeStub(overrides = {}) {
  const calls = { downloads: [], menus: [], notifications: [], localWrites: [], syncWrites: [], console: [] };
  const event = () => ({ addListener() {}, removeListener() {} });
  const area = (initial, log) => {
    let data = { ...initial };
    return {
      async get(keys) {
        if (keys === null || keys === undefined) return { ...data };
        const wanted = Array.isArray(keys) ? keys : typeof keys === 'string' ? [keys] : Object.keys(keys);
        return Object.fromEntries(wanted.filter((k) => k in data).map((k) => [k, data[k]]));
      },
      async set(values) { log.push(JSON.parse(JSON.stringify(values))); data = { ...data, ...values }; },
      async remove(keys) { for (const k of [].concat(keys)) delete data[k]; },
      dump: () => ({ ...data })
    };
  };
  const chrome = {
    runtime: {
      onMessage: event(), onInstalled: { addListener(run) { calls.installed = run; } }, onStartup: event(), lastError: null,
      getURL: (p) => 'chrome-extension://test/' + p, getManifest: () => ({ version: '0' })
    },
    contextMenus: {
      onClicked: event(),
      removeAll(cb) { calls.menus.length = 0; if (cb) cb(); },
      create(item) { calls.menus.push(item); }
    },
    commands: { onCommand: event() },
    tabs: { create: async () => ({}), onUpdated: event(), onRemoved: event(), onActivated: event(), query: async () => [], sendMessage: async () => {} },
    downloads: {
      onChanged: event(),
      async download(options) { calls.downloads.push(options); return calls.downloads.length; },
      async search() { return []; }
    },
    notifications: { create(...args) { calls.notifications.push(args); }, onButtonClicked: event(), onClosed: event(), onClicked: event(), clear() {} },
    scripting: {
      async executeScript() { return []; }, async registerContentScripts() {},
      async unregisterContentScripts() {}, async getRegisteredContentScripts() { return []; }
    },
    storage: { sync: area(overrides.sync || {}, calls.syncWrites), local: area(overrides.local || {}, calls.localWrites), onChanged: event() },
    action: { setBadgeText: async () => {}, setBadgeBackgroundColor: async () => {} },
    i18n: { getMessage: () => '', getUILanguage: () => 'en' }
  };
  return { chrome, calls };
}

async function loadWorker(root = path.join(__dirname, '..', '..'), overrides = {}) {
  const { chrome, calls } = chromeStub(overrides);
  const record = (level) => (...args) => calls.console.push({ level, args });
  const sandbox = {
    chrome, Blob, URL, URLSearchParams, TextEncoder, TextDecoder, btoa, atob, setTimeout, clearTimeout, Intl,
    fetch: async (url) => {
      const prefix = 'chrome-extension://test/';
      if (!String(url).startsWith(prefix)) throw new Error('Network access is not allowed in tests: ' + url);
      const bytes = fs.readFileSync(path.join(root, String(url).slice(prefix.length)));
      return { ok: true, status: 200, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), text: async () => bytes.toString('utf8') };
    },
    setInterval: () => 0, clearInterval() {}, navigator: { userAgent: 'node', language: 'en' },
    console: { log: record('log'), info: record('info'), debug: record('debug'), warn: record('warn'), error: record('error') }
  };
  sandbox.self = sandbox;
  sandbox.globalThis = sandbox;
  const context = vm.createContext(sandbox);
  sandbox.importScripts = (...files) => {
    for (const file of files) {
      const full = path.join(root, file);
      vm.runInContext(fs.readFileSync(full, 'utf8'), context, { filename: full });
    }
  };
  const main = path.join(root, 'service-worker.js');
  vm.runInContext(fs.readFileSync(main, 'utf8'), context, { filename: main });
  const flashDoc = sandbox.__flashDoc;
  if (!flashDoc) throw new Error('service-worker.js did not expose __flashDoc');
  await flashDoc.ready;
  return { flashDoc, context: sandbox, calls, chrome };
}

module.exports = { loadWorker };
