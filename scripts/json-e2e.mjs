#!/usr/bin/env node
/**
 * I08 / FLAS-31, FLAS-23: JSON data and document JSON in a real browser.
 * Invalid data gives a message with choices, never a file or a wrapper.
 * Usage: node scripts/json-e2e.mjs <extracted-zip-dir>
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { launchExtension, servePages, createChecks, sleep } from './lib/browser.mjs';

const { depsRequire } = createRequire(import.meta.url)('./lib/parsers.cjs');
const Ajv = depsRequire('ajv/dist/2020');
const root = process.argv[2] || '.';
const validate = new (Ajv.default || Ajv)({ strict: true }).compile(JSON.parse(fs.readFileSync(root + '/export/document.schema.json', 'utf8')));
const { check, state } = createChecks();
const A = fs.readFileSync(new URL('./fixtures/release-check.html', import.meta.url), 'utf8');
const J = '{"id":9007199254740993,"wert":1.2300e+4,"minus":-0,"text":"a  b\\nc","k":1,"k":2}';
const J_OUT = '{\n  "id": 9007199254740993,\n  "wert": 1.2300e+4,\n  "minus": -0,\n  "text": "a  b\\nc",\n  "k": 1,\n  "k": 2\n}\n';
const BAD = '{\n  "a": 1,\n  bad: "x  y"\n}';
const site = await servePages({
  '/': `<!doctype html><meta charset="utf-8"><title>Seitentitel</title><main id="a">${A}</main><pre id="j">${J}</pre><pre id="bad">${BAD}</pre><pre id="cut">{"a":</pre><p id="blank">&nbsp; </p>`
});
const ext = await launchExtension(root);
const { ctx, sw } = ext;
await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: site.origin });
ctx.setDefaultTimeout(4000);
const page = await ctx.newPage();
await page.goto(site.origin + '/');
await page.waitForSelector('.flashdoc-floating', { state: 'attached' });
const save = async (id, format) => {
  await page.evaluate((i) => getSelection().selectAllChildren(document.getElementById(i)), id);
  return sw.evaluate(async ({ url, format }) => {
    const tab = (await chrome.tabs.query({})).find((t) => t.url === url);
    await globalThis.__flashDoc.onContextMenuClicked({ menuItemId: 'flashdoc-' + format, selectionText: '', frameId: 0 }, tab);
  }, { url: site.origin + '/', format });
};
const file = async (action) => { const [f] = await ext.captureDownloads(action, { settle: 60 }); return { name: f.filename, text: fs.readFileSync(f.filename, 'utf8') }; };
const count = () => sw.evaluate(async () => (await chrome.downloads.search({})).length);
const saves = () => sw.evaluate(async () => (await chrome.storage.local.get('stats')).stats?.totalFiles || 0);
const panel = page.locator('#flashdoc-failure');
const button = (act) => panel.locator(`button[data-act="${act}"]`);
const message = () => panel.locator('.message').textContent();
const shown = async () => { await panel.waitFor({ state: 'attached' }); await sleep(80); };
const run = async (name, fn) => { console.log('\n== ' + name); try { await fn(); } catch (error) { check(name, false, error.message.split('\n')[0]); } };

await run('Data', async () => {
  const j = await file(() => save('j', 'json'));
  check('J: numbers, order, escapes and duplicate keys survive', j.text === J_OUT && /\/json\/[^/]+\.json$/.test(j.name), j.text);
  check('smart save of JSON gives the same data', (await file(() => save('j', 'auto'))).text === J_OUT);
});

await run('Document', async () => {
  const a = await file(() => save('a', 'json-document'));
  const doc = JSON.parse(a.text);
  check('A: valid by the schema, .json in the json folder', validate(doc) && /\/json\/[^/]+\.json$/.test(a.name), JSON.stringify(validate.errors) + a.name);
  check('A: columns, row, link, start, quote, code', doc.schemaVersion === 1 && doc.blocks[2].columns.join() === 'Gerät,Version,Ergebnis' && doc.blocks[2].rows[1].join() === 'iPhone 15,2.4.0,Offen'
    && doc.blocks[1].runs.some((r) => r.href === 'https://example.org/leitfaden') && doc.blocks[5].start === 3 && doc.blocks[3].text === 'Die Freigabe wartet auf den zweiten Test.' && doc.blocks[6].text === 'npm run test:mobile -- --device ios', a.text);
  check('no source, page title or HTML', !a.text.includes(site.origin) && !a.text.includes('Seitentitel') && !/<\/?\w+>/.test(a.text));
});

await run('Invalid data', async () => {
  const before = await count(); const counted = await saves();
  await save('bad', 'json'); await shown();
  check('no file, not counted', await count() === before && await saves() === counted);
  check('the message says what is wrong and where', /JSON/.test(await message()) && /3/.test(await message()), await message());
  const acts = await panel.locator('button').evaluateAll((list) => list.map((b) => b.dataset.act));
  check('choices: copy, text, document, close; no pointless retry', acts.join() === 'text,document,copy,close', acts.join());
  check('every choice has a name', (await panel.locator('button').allTextContents()).every((t) => t.trim().length > 1));
  await button('copy').click(); await sleep(150);
  check('copy for correcting: exactly the marked text', await page.evaluate(() => navigator.clipboard.readText()) === BAD);
  await page.locator('#flashdoc-failure').waitFor({ state: 'detached' });

  await save('bad', 'json'); await shown();
  const text = await file(() => button('text').click());
  check('as text: exactly the marked text, .txt', text.text === BAD && text.name.endsWith('.txt'), JSON.stringify(text));
  await panel.waitFor({ state: 'detached' });

  await save('bad', 'json'); await shown();
  const doc = await file(() => button('document').click());
  check('as document: only after this choice', validate(JSON.parse(doc.text)) && doc.text.includes('bad: \\"x  y\\"'), doc.text);
  await panel.waitFor({ state: 'detached' });

  await save('cut', 'json'); await shown();
  await button('close').click();
  await page.evaluate((good) => { document.getElementById('cut').textContent = good; }, '{"a":1}');
  check('corrected on the page and saved again', (await file(() => save('cut', 'json'))).text === '{\n  "a": 1\n}\n' && !await panel.count());
});

await run('Nothing marked', async () => {
  const before = await count(); const counted = await saves();
  for (const format of ['json', 'json-document']) { await save('blank', format); await sleep(150); }
  check('no file, no success', await count() === before && await saves() === counted);
});

await ext.close(); site.close();
console.log(`\n${state.passed} passed, ${state.failures} failed`);
process.exit(state.failures ? 1 : 0);
